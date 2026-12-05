# Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file.
"""Read the Golden Gate cloning slot of a vector straight from its sequence.

Instead of trusting a hard-coded preset, give kerf the vector FASTA (for example exported from
Benchling): it finds the Type IIS sites, reads the two 4-nt overhangs they leave, warns if the enzyme also
cuts elsewhere, and builds the oligo tails from them. Cut patterns checked against NEB: BsaI GGTCTC(1/5),
BsmBI CGTCTC(1/5), BbsI GAAGAC(2/6).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Tuple

from .cloning import Vector
from .fasta import read_fasta, revcomp

TYPE_IIS: Dict[str, Tuple[str, int, int]] = {
    "BsaI": ("GGTCTC", 1, 5),
    "BsmBI": ("CGTCTC", 1, 5),
    "BbsI": ("GAAGAC", 2, 6),
}


@dataclass
class SlotReport:
    enzyme: str
    length: int
    forward_sites: List[int]            # 0-based start of the site on the top strand
    reverse_sites: List[int]            # 0-based start of the top-strand match of the reverse-complemented site
    left_overhang: str = ""             # 5' overhang left on the upstream vector end (top-strand reading)
    right_overhang: str = ""            # 5' overhang left on the downstream vector end (top-strand reading)
    removed_bp: int = 0                 # size of the piece released between the two cuts
    problems: List[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return bool(self.left_overhang and self.right_overhang) and not self.problems


def _sites(seq: str, motif: str) -> List[int]:
    n = len(seq)
    ext = seq + seq[: len(motif) - 1]
    out, i = [], ext.find(motif)
    while i != -1 and i < n:
        out.append(i)
        i = ext.find(motif, i + 1)
    return out


def scan_slot(seq: str, enzyme: str = "BsaI") -> SlotReport:
    """Analyse a circular vector sequence for an outward-pointing pair of Type IIS sites."""
    if enzyme not in TYPE_IIS:
        raise ValueError(f"enzyme must be one of {sorted(TYPE_IIS)}")
    seq = seq.upper()
    motif, c1, c2 = TYPE_IIS[enzyme]
    n = len(seq)
    fwd = _sites(seq, motif)
    rev = _sites(seq, revcomp(motif))
    rep = SlotReport(enzyme, n, fwd, rev)
    if not fwd and not rev:
        rep.problems.append(f"no {enzyme} site found: either the slot is already used (a finished clone, as expected after a "
                            "successful Golden Gate) or this is not a vector for that enzyme")
        return rep
    if len(fwd) + len(rev) != 2 or len(fwd) != 1:
        where = ", ".join([f"{p + 1}(+)" for p in fwd] + [f"{p + 1}(-)" for p in rev]) or "none"
        rep.problems.append(f"expected exactly one {enzyme} site on each strand (two in total); found {len(fwd) + len(rev)}: {where}. "
                            "Extra sites would cut the vector elsewhere during Golden Gate.")
        if not (fwd and rev):
            return rep
    s, t = fwd[0], rev[0]
    ext = seq + seq
    ml = len(motif)
    rep.right_overhang = ext[s + ml + c1: s + ml + c2]
    rep.left_overhang = ext[(t - c2) % n: (t - c2) % n + (c2 - c1)] if t - c2 >= 0 else ext[t - c2 + n: t - c2 + n + (c2 - c1)]
    left_cut = (t - c2) % n                     # top-strand cut left of the slot
    right_cut = s + ml + c1                     # top-strand cut right of the slot
    if t < s:
        rep.removed_bp = right_cut - left_cut
    else:
        rep.problems.append("the two sites do not point outward from a single slot (the sites would stay in the backbone "
                            "and be recut); this vector does not look like a guide-insertion slot")
    return rep


def vector_from_sequence(seq: str, enzyme: str = "BsaI", name: str = "from-sequence") -> Tuple[Vector, SlotReport]:
    rep = scan_slot(seq, enzyme)
    if not rep.ok:
        raise ValueError("; ".join(rep.problems) or "no cloning slot found")
    left, right = rep.left_overhang, rep.right_overhang
    if left.endswith("G"):
        # the overhang's last G is the guide's transcription-start G (as in pHEE401E)
        tail, skips, gmode = left[:-1], True, "replace"
    else:
        tail, skips, gmode = left, False, "none"
    vec = Vector(name=name, enzyme=f"{enzyme} (Golden Gate)", fwd_tail=tail, rev_tail=revcomp(right),
                 rev_skips_first=skips, g_mode=gmode, verified=False,
                 source=f"overhangs read from your vector sequence ({enzyme} {TYPE_IIS[enzyme][0]}"
                        f"({TYPE_IIS[enzyme][1]}/{TYPE_IIS[enzyme][2]}), NEB); left {left}, right {right}")
    return vec, rep


def vector_from_fasta(path: str, enzyme: str = "BsaI", record: str = "") -> Tuple[Vector, SlotReport]:
    recs = list(read_fasta(path))
    if not recs:
        raise ValueError(f"no sequence in {path}")
    if record:
        recs = [r for r in recs if r[0] == record]
        if not recs:
            raise ValueError(f"record {record!r} not found in {path}")
    name, seq = recs[0]
    return vector_from_sequence(seq, enzyme, name)


# ---------------------------------------------------------------- in-silico PCR on a plasmid
def predict_products(seq: str, fwd: str, rev: str, min_match: int = 18, max_bp: int = 5000) -> List[Tuple[int, int, int]]:
    """Products (start, end, size) a primer pair would give on a circular plasmid.
    A primer binds where its 3'-terminal `min_match` nt (or the whole primer if shorter) match exactly; 5' tails are
    allowed. Mismatches near the 3' end are not modelled, so treat a missing product with caution."""
    if len(fwd) < 10 or len(rev) < 10:
        raise ValueError("primers must be at least 10 nt long")
    seq = seq.upper()
    n = len(seq)
    ext = seq + seq[:max_bp]

    def hits(primer: str, strand: str) -> List[int]:
        k = min(min_match, len(primer))
        probe = primer.upper()[-k:] if strand == "+" else revcomp(primer.upper()[-k:])
        out, i = [], ext.find(probe)
        while i != -1 and i < n:
            out.append(i)
            i = ext.find(probe, i + 1)
        return out

    k_f, k_r = min(min_match, len(fwd)), min(min_match, len(rev))
    products = []
    for f in hits(fwd, "+"):
        f_start = f + k_f - len(fwd)                 # where the whole primer would start
        for r in hits(rev, "-"):
            r_end = r + k_r + (len(rev) - k_r)        # end (exclusive) of the whole reverse primer
            size = (r_end - f_start) % n or n
            if r >= f and size <= max_bp:
                products.append((f_start % n, r_end % n, size))
    return sorted(set(products), key=lambda p: p[2])
