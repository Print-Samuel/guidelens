# Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file.
"""PAM-aware off-target search with the position-weighted MIT score of Hsu et al. (2013).

Search: a whole-genome pass over every NGG site on both strands. Candidate guides are indexed by
the blocks of their sequence (pigeonhole principle): a site with at most k mismatches must match
at least one of k+1 blocks exactly, so a dictionary lookup per block finds every candidate and only
those are compared base by base. The result is exact for the chosen mismatch limit.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

from .fasta import revcomp
from .guides import GUIDE_LEN, SITE_LEN, Guide

# Mismatch weights by position, 5' (PAM-distal, position 1) to 3' (PAM-proximal, position 20),
# as published in Hsu et al. 2013 and used as the default in CRISPRseek.
WEIGHTS = (0.0, 0.0, 0.014, 0.0, 0.0, 0.395, 0.317, 0.0, 0.389, 0.079,
           0.445, 0.508, 0.613, 0.851, 0.732, 0.828, 0.615, 0.804, 0.685, 0.583)

_SITE = re.compile(r"(?=([ACGT]{20})[ACGT]GG)")


def mit_site_score(mismatches: Sequence[int]) -> float:
    """Likelihood (0-100) that a site with these mismatch positions (0-based, 5' -> 3') is cut.

    score = 100 * prod(1 - w[p]) * 1 / (((19 - d) / 19) * 4 + 1) * 1 / n^2
    with n the number of mismatches and d the mean distance between consecutive mismatches
    (the second factor applies from two mismatches on)."""
    n = len(mismatches)
    if n == 0:
        return 100.0
    s1 = 1.0
    for p in mismatches:
        s1 *= 1.0 - WEIGHTS[p]
    s2 = 1.0
    if n > 1:
        d = (mismatches[-1] - mismatches[0]) / (n - 1)
        s2 = 1.0 / (((19 - d) / 19) * 4 + 1)
    return 100.0 * s1 * s2 / (n * n)


def specificity(site_scores: Iterable[float]) -> float:
    """Guide specificity 0-100: 10000 / (100 + sum of off-target scores)."""
    return 10000.0 / (100.0 + sum(site_scores))


@dataclass
class Hit:
    guide_index: int
    chrom: str
    start: int          # 1-based leftmost base of the 23-nt site, forward coordinates
    strand: str
    mismatches: Tuple[int, ...]
    site: str           # protospacer as read 5' -> 3' on the strand it lies on
    score: float


@dataclass
class OffTargetSummary:
    counts: Dict[int, int] = field(default_factory=dict)  # mismatches -> number of off-target sites
    score_sum: float = 0.0
    specificity: float = 100.0
    best: List[Hit] = field(default_factory=list)          # highest-scoring off-targets
    extra_perfect: int = 0                                  # perfect matches beyond the intended site


def _blocks(n_blocks: int) -> List[Tuple[int, int]]:
    size, extra = divmod(GUIDE_LEN, n_blocks)
    out, start = [], 0
    for b in range(n_blocks):
        end = start + size + (1 if b < extra else 0)
        out.append((start, end))
        start = end
    return out


def _build_index(guides: Sequence[Guide], blocks: Sequence[Tuple[int, int]]):
    tables: List[Dict[str, List[int]]] = [{} for _ in blocks]
    for gi, g in enumerate(guides):
        for b, (s, e) in enumerate(blocks):
            tables[b].setdefault(g.seq[s:e], []).append(gi)
    return tables


def scan_genome(chroms: Iterable[Tuple[str, str]], guides: Sequence[Guide], max_mismatches: int = 3) -> List[Hit]:
    """Every NGG site within `max_mismatches` of any guide (the intended site included)."""
    if not 0 <= max_mismatches <= 5:
        raise ValueError("max_mismatches must be between 0 and 5")
    blocks = _blocks(max_mismatches + 1)
    tables = _build_index(guides, blocks)
    gseqs = [g.seq for g in guides]
    hits: List[Hit] = []
    for name, seq in chroms:
        length = len(seq)
        for strand, s in (("+", seq), ("-", revcomp(seq))):
            for m in _SITE.finditer(s):
                proto = m.group(1)
                tried = None
                for b, (bs, be) in enumerate(blocks):
                    cands = tables[b].get(proto[bs:be])
                    if not cands:
                        continue
                    for gi in cands:
                        if tried is None:
                            tried = set()
                        elif gi in tried:
                            continue
                        tried.add(gi)
                        gs = gseqs[gi]
                        mm = [k for k in range(GUIDE_LEN) if gs[k] != proto[k]]
                        if len(mm) <= max_mismatches:
                            j = m.start()
                            start = j + 1 if strand == "+" else length - j - SITE_LEN + 1
                            hits.append(Hit(gi, name, start, strand, tuple(mm), proto, mit_site_score(mm)))
    return hits


def summarise(guides: Sequence[Guide], hits: Sequence[Hit], max_mismatches: int, keep: int = 3,
              target_in_genome: bool = True) -> List[OffTargetSummary]:
    """Per-guide off-target summary. The intended site is not counted as an off-target: for a
    guide with genome coordinates it is the hit at those coordinates; for a guide taken from a
    separate target sequence, one perfect match is assumed to be the intended site unless
    `target_in_genome` is False, in which case every perfect match counts as an off-target."""
    per: List[List[Hit]] = [[] for _ in guides]
    for h in hits:
        per[h.guide_index].append(h)
    out = []
    for g, gh in zip(guides, per):
        gh = sorted(gh, key=lambda h: (-h.score, h.chrom, h.start))
        perfect = [h for h in gh if not h.mismatches]
        skip = None
        if g.in_genome:
            for h in perfect:
                if h.chrom == g.chrom and h.start == g.start and h.strand == g.strand:
                    skip = h
                    break
        elif perfect and target_in_genome:
            skip = perfect[0]
        others = [h for h in gh if h is not skip]
        s = OffTargetSummary(counts={k: 0 for k in range(max_mismatches + 1)})
        for h in others:
            s.counts[len(h.mismatches)] += 1
        s.score_sum = sum(h.score for h in others)
        s.specificity = specificity(h.score for h in others)
        s.best = others[:keep]
        s.extra_perfect = s.counts[0]
        out.append(s)
    return out
