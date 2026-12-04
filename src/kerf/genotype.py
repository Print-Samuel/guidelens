# Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file.
"""Genotyping assay planner: flanking primers + restriction digest that tells wild type from edited.

Idea: Cas9 cuts 3 bp from the PAM. If a restriction site spans that cut, small indels destroy it, so
PCR + digestion separates wild-type, heterozygous and edited plants on an agarose gel without sequencing.
kerf picks guides that allow this, designs the flanking primers, simulates the gel and the PCR programme.
It is a screening design: confirm edits by Sanger sequencing.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from html import escape
from typing import Dict, List, Optional, Tuple

from . import __version__
from .enzymes import ENZYMES, Enzyme, cut_positions, find_sites, fragments, spanning_enzymes
from .fasta import revcomp
from .pcr import PcrPlan, format_plan, plan_pcr, tm_nn
from .scoring import gc_fraction, has_hairpin

_LOCUS = re.compile(r"^(.+):(\d+)-(\d+)\(([+-])\)$")


def parse_locus(text: str) -> Tuple[str, int, int, str]:
    m = _LOCUS.match(text.strip())
    if not m:
        raise ValueError(f"cannot read locus {text!r}; expected CHR:START-END(+/-)")
    return m.group(1), int(m.group(2)), int(m.group(3)), m.group(4)


def cut_after(start: int, strand: str) -> int:
    """1-based coordinate of the base just before the Cas9 cut (cut lies 3 bp from the PAM).
    `start` is the leftmost base of the 23-nt site (protospacer + PAM) on the forward strand."""
    return start + 16 if strand == "+" else start + 5


def cut_index(site_start0: int, strand: str) -> int:
    """Index i such that the cut falls between seq[i-1] and seq[i], for a 23-nt site starting at 0-based site_start0."""
    return site_start0 + 17 if strand == "+" else site_start0 + 6


# ---------------------------------------------------------------- primers
@dataclass
class PrimerCandidate:
    seq: str
    start: int           # 0-based, on the forward strand of the context
    end: int             # exclusive
    tm: float
    gc: float
    score: float
    genome_hits: int = -1        # exact copies of the whole primer in the genome (both strands)
    end3_hits: int = -1          # copies of its 3' 16-mer in the genome (both strands)


def _basic_ok(seq: str) -> bool:
    if "N" in seq or re.search(r"(A{5}|C{5}|G{4}|T{5})", seq):
        return False
    gc = gc_fraction(seq)
    if not 0.40 <= gc <= 0.60:
        return False
    if sum(1 for b in seq[-5:] if b in "GC") > 3:      # avoid a strong GC clamp
        return False
    return not has_hairpin(seq, k=4, min_loop=3)


def _candidates(ctx: str, lo: int, hi: int, forward: bool, target_tm: float) -> List[PrimerCandidate]:
    out: List[PrimerCandidate] = []
    for start in range(max(lo, 0), min(hi, len(ctx))):
        for L in (20, 22, 24):
            end = start + L
            if end > len(ctx):
                continue
            seq = ctx[start:end] if forward else revcomp(ctx[start:end])
            if not _basic_ok(seq):
                continue
            tm = tm_nn(seq)
            if abs(tm - target_tm) > 3:
                continue
            gc = gc_fraction(seq)
            out.append(PrimerCandidate(seq, start, end, tm, gc, abs(tm - target_tm) + abs(gc - 0.5) * 4))
    out.sort(key=lambda c: c.score)
    return out[:25]


def _occurrences(chroms: Dict[str, str], kmer: str) -> int:
    total = 0
    for pat in {kmer, revcomp(kmer)}:
        for seq in chroms.values():
            i = seq.find(pat)
            while i != -1:
                total += 1
                i = seq.find(pat, i + 1)
    return total


@dataclass
class PrimerPair:
    fwd: PrimerCandidate
    rev: PrimerCandidate
    amplicon: Tuple[int, int]       # [start, end) in the context
    score: float
    warnings: List[str] = field(default_factory=list)


def design_primers(ctx: str, cut_before: int, chroms: Optional[Dict[str, str]] = None, target_amplicon: int = 500,
                   margin: Tuple[int, int] = (130, 380), target_tm: float = 60.0, top: int = 3) -> List[PrimerPair]:
    """Primer pairs that flank the cut with 130-380 bp on each side (amplicon about `target_amplicon`).
    If `chroms` (name -> sequence) is given, primers are checked against the genome."""
    fwd = _candidates(ctx, cut_before - margin[1], cut_before - margin[0], True, target_tm)
    rev = _candidates(ctx, cut_before + margin[0], cut_before + margin[1], False, target_tm)
    # reverse primers: candidate window is on the forward strand; seq already reverse-complemented
    pairs: List[PrimerPair] = []
    for f in fwd:
        for r in rev:
            if abs(f.tm - r.tm) > 2:
                continue
            size = r.end - f.start
            score = f.score + r.score + abs(size - target_amplicon) / 100
            pairs.append(PrimerPair(f, r, (f.start, r.end), score))
    pairs.sort(key=lambda p: p.score)
    chosen = pairs[: (12 if chroms else top)]
    if chroms:
        cache: Dict[str, Tuple[int, int]] = {}
        for p in chosen:
            for c in (p.fwd, p.rev):
                if c.seq not in cache:
                    ref = ctx[c.start:c.end]
                    cache[c.seq] = (_occurrences(chroms, ref), _occurrences(chroms, ref[-16:] if c is p.fwd else ref[:16]))
                c.genome_hits, c.end3_hits = cache[c.seq]
            for name, c in (("fwd", p.fwd), ("rev", p.rev)):
                if c.genome_hits > 1:
                    p.score += 3 * (c.genome_hits - 1)
                    p.warnings.append(f"{name}: whole primer found {c.genome_hits} times in the genome")
                elif c.end3_hits > 1:
                    p.score += 1.5 * (c.end3_hits - 1)
                    p.warnings.append(f"{name}: its 3' 16-mer is found {c.end3_hits} times in the genome")
        chosen.sort(key=lambda p: p.score)
        chosen = chosen[:top]
    return chosen


# ---------------------------------------------------------------- digest
@dataclass
class DigestOption:
    enzyme: Enzyme
    sites_in_amplicon: int
    wt: List[int]          # fragment sizes, wild type
    edited: List[int]      # fragment sizes, allele that lost the site
    score: float
    note: str


def digest_options(amplicon: str, cut_before_local: int) -> List[DigestOption]:
    """Enzymes whose site spans the cut, ranked by how clean the gel pattern is."""
    opts: List[DigestOption] = []
    n = len(amplicon)
    for e in spanning_enzymes(amplicon, cut_before_local):
        sites = find_sites(amplicon, e)
        cuts = [s + e.cut for s in sites]
        lost = [s + e.cut for s in sites if s < cut_before_local < s + e.length]
        wt = fragments(n, cuts)
        edited = fragments(n, [c for c in cuts if c not in lost])
        small = min(wt)
        score = 0.0
        score += 3 * (len(sites) - 1)                    # fewer sites = simpler pattern
        score += 4 if small < 60 else 0                  # tiny fragments run off or are invisible
        sizes = sorted(wt)
        score += sum(2 for a, b in zip(sizes, sizes[1:]) if b < a * 1.12)   # bands that merge
        if len(wt) == len(edited):
            score += 50
        note = []
        if len(sites) > 1:
            note.append(f"{len(sites)} sites in the amplicon")
        if small < 60:
            note.append(f"smallest fragment {small} bp")
        if sorted(wt) == sorted(edited):
            note.append("no visible difference")
        opts.append(DigestOption(e, len(sites), wt, edited, score, "; ".join(note)))
    opts.sort(key=lambda o: (o.score, o.enzyme.name))
    return opts


def gel_svg(amplicon_bp: int, option: DigestOption) -> str:
    """Schematic agarose gel: log-scale migration, band brightness proportional to size (mass)."""
    import math
    W, H, top, bot = 430, 300, 36, 270
    lo, hi = math.log10(40), math.log10(max(1200, amplicon_bp * 1.2))

    def y(bp: float) -> float:
        return top + (hi - math.log10(max(bp, 40))) / (hi - lo) * (bot - top)

    lanes = [("M", [100, 200, 300, 500, 750, 1000], None),
             ("WT\nuncut", [amplicon_bp], None),
             ("WT\n+" + option.enzyme.name, option.wt, None),
             ("het\n+" + option.enzyme.name, sorted(set(option.wt + option.edited), reverse=True), "het"),
             ("edited\n+" + option.enzyme.name, option.edited, None)]
    p = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" '
         f'aria-label="Simulated agarose gel for {escape(option.enzyme.name)}">',
         f'<rect width="{W}" height="{H}" rx="8" fill="#15181d"/>']
    for k, (label, bands, kind) in enumerate(lanes):
        x = 30 + k * 76
        p.append(f'<rect x="{x}" y="{top - 8}" width="56" height="{bot - top + 16}" rx="3" fill="#1d2127"/>')
        for ln, line in enumerate(label.split("\n")):
            p.append(f'<text x="{x + 28}" y="{16 + 11 * ln}" text-anchor="middle" font-size="9.5" fill="#aab4c0" '
                     f'font-family="system-ui,sans-serif">{escape(line)}</text>')
        for bp in bands:
            op = 0.9 if k == 0 else min(1.0, 0.35 + bp / max(amplicon_bp, 1) * 0.65)
            if kind == "het" and (bp in option.wt) != (bp in option.edited):
                op = min(op, 0.6)
            p.append(f'<rect x="{x + 4}" y="{y(bp) - 1.8:.1f}" width="48" height="3.6" rx="1.5" fill="#d7e3f4" opacity="{op:.2f}"/>')
            if k == 0:
                p.append(f'<text x="{x - 3}" y="{y(bp) + 3:.1f}" text-anchor="end" font-size="8" fill="#7d8896" '
                         f'font-family="system-ui,sans-serif">{bp}</text>')
            elif k in (1, 2, 4):
                p.append(f'<text x="{x + 53}" y="{y(bp) + 3:.1f}" text-anchor="start" font-size="7.5" fill="#8fa0b3" '
                         f'font-family="system-ui,sans-serif">{bp}</text>')
    p.append("</svg>")
    return "".join(p)


# ---------------------------------------------------------------- assay
@dataclass
class Assay:
    guide_id: str
    protospacer: str
    locus: str
    pair: PrimerPair
    amplicon_seq: str
    amplicon_start_1based: int
    options: List[DigestOption]
    pcr: PcrPlan
    chosen: Optional[DigestOption]


def build_assay(guide_id: str, protospacer: str, locus: str, ctx: str, ctx_start_1based: int,
                chroms: Optional[Dict[str, str]], polymerase: str = "onetaq") -> Assay:
    chrom, start, end, strand = parse_locus(locus)
    cut_local = cut_after(start, strand) - ctx_start_1based + 1      # cut before this index
    pairs = design_primers(ctx, cut_local, chroms)
    if not pairs:
        raise ValueError(f"{guide_id}: no primer pair found around the cut (region too short or too repetitive)")
    pair = pairs[0]
    a0, a1 = pair.amplicon
    amp = ctx[a0:a1]
    opts = digest_options(amp, cut_local - a0)
    chosen = opts[0] if opts and opts[0].score < 50 else None
    plan = plan_pcr(pair.fwd.seq, pair.rev.seq, len(amp), polymerase, "genomic")
    return Assay(guide_id, protospacer, locus, pair, amp, ctx_start_1based + a0, opts, plan, chosen)


def assay_card(a: Assay) -> str:
    rows = "".join(
        f"<tr><td>{escape(n)}</td><td><code>{escape(c.seq)}</code></td><td>{c.tm:.1f}</td><td>{100 * c.gc:.0f}%</td>"
        f"<td>{'' if c.genome_hits < 0 else f'{c.genome_hits} / {c.end3_hits}'}</td></tr>"
        for n, c in (("fwd", a.pair.fwd), ("rev", a.pair.rev)))
    if a.chosen:
        o = a.chosen
        digest = (f"<p><b>{escape(o.enzyme.name)}</b> (site <code>{escape(o.enzyme.site)}</code>) spans the Cas9 cut. "
                  f"Wild type: {' + '.join(map(str, o.wt))} bp. Edited allele (site lost): {' + '.join(map(str, o.edited))} bp."
                  + (f" <span class='muted'>{escape(o.note)}</span>" if o.note else "") + "</p>" + gel_svg(len(a.amplicon_seq), o))
        others = ", ".join(x.enzyme.name for x in a.options[1:4])
        if others:
            digest += f"<p class='muted'>Alternatives: {escape(others)}</p>"
    else:
        digest = ("<p><b>No enzyme in the list gives a clean digest for this guide.</b> Genotype the amplicon by Sanger "
                  "sequencing, or choose a guide that is marked digest-genotypable.</p>")
    warn = "".join(f"<li>{escape(w)}</li>" for w in a.pair.warnings + a.pcr.warnings)
    return (f"<section><h2>{escape(a.guide_id)} <code>{escape(a.protospacer)}</code> <span class='muted'>{escape(a.locus)}</span></h2>"
            f"<p>Amplicon {len(a.amplicon_seq)} bp, starts at {a.amplicon_start_1based}.</p>"
            f"<table><tr><th></th><th>Primer 5'&rarr;3'</th><th>Tm &deg;C</th><th>GC</th><th>Genome copies (whole / 3' 16-mer)</th></tr>{rows}</table>"
            f"{digest}<pre>{escape(format_plan(a.pcr))}</pre>"
            + (f"<ul class='warn'>{warn}</ul>" if warn else "") + "</section>")


_CARD_CSS = """body{font:15px/1.5 system-ui,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#1c1f24;background:#fff}
section{border:1px solid #d8dde3;border-radius:10px;padding:16px 20px;margin:20px 0}h2{font-size:18px;margin:0 0 6px}
.muted{color:#5b6470;font-weight:400;font-size:13px}table{border-collapse:collapse}td,th{border-bottom:1px solid #d8dde3;padding:4px 10px;text-align:left}
pre{background:#f6f8fa;padding:10px;border-radius:6px;overflow-x:auto;font-size:12.5px}svg{max-width:440px;width:100%;display:block;margin:8px 0}
.warn{color:#842029}.note{background:#f6f8fa;border-left:4px solid #c98a00;padding:10px 14px;border-radius:6px}
@media (prefers-color-scheme:dark){body{background:#14171b;color:#e6e9ed}section{border-color:#2c333b}td,th{border-color:#2c333b}pre,.note{background:#1b2026}.muted{color:#9aa4b1}}"""


def write_assay_html(assays: List[Assay], path: str) -> None:
    body = "".join(assay_card(a) for a in assays)
    html = (f"<!doctype html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
            f"<title>kerf genotyping assays</title><style>{_CARD_CSS}</style></head><body>"
            "<h1>Genotyping assays</h1><div class='note'><b>Screening design, not a validated protocol.</b> The gel is a simulation: "
            "band positions are on a log scale and the marker is illustrative, not a commercial ladder. Indels that keep or recreate the "
            "site, or large deletions that remove a primer, give other patterns. Confirm edited plants by Sanger sequencing. "
            "Primer checks look for exact copies only (no mismatched binding sites, no in-silico PCR across the genome).</div>"
            f"{body}<p class='foot' style='color:#667;font-size:12px'>Made with Kerf v{__version__} (github.com/Print-Samuel/kerf), &copy; 2026 Samuel Ubiedo Cerqueira.</p></body></html>")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(html)
