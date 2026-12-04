"""Restriction enzymes used to genotype Cas9 edits by PCR + digestion.

A Cas9 cut is repaired with small insertions/deletions that usually destroy a restriction site lying
across the cut. Only palindromic sites checked against NEB's published recognition table are included
(`/` marks the top-strand cut), so searching the top strand finds every site.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Dict, List

IUPAC = {"A": "A", "C": "C", "G": "G", "T": "T", "W": "[AT]", "N": "[ACGT]"}

# name -> site with '/' at the top-strand cut (NEB recognition specificities)
_TABLE = {
    "AluI": "AG/CT", "BamHI": "G/GATCC", "BfaI": "C/TAG", "BglII": "A/GATCT", "BstNI": "CC/WGG",
    "ClaI": "AT/CGAT", "DdeI": "C/TNAG", "EcoRI": "G/AATTC", "EcoRV": "GAT/ATC", "HaeIII": "GG/CC",
    "HhaI": "GCG/C", "HindIII": "A/AGCTT", "HinfI": "G/ANTC", "MspI": "C/CGG", "PstI": "CTGCA/G",
    "SacI": "GAGCT/C", "ScaI": "AGT/ACT", "SphI": "GCATG/C", "SspI": "AAT/ATT", "StuI": "AGG/CCT",
    "XhoI": "C/TCGAG", "AvaII": "G/GWCC", "Sau96I": "G/GNCC", "ApaLI": "G/TGCAC", "HinP1I": "G/CGC",
}


@dataclass(frozen=True)
class Enzyme:
    name: str
    site: str       # recognition sequence, IUPAC (A C G T W N)
    cut: int        # cut position inside the site (bases to the left of the cut)
    regex: "re.Pattern"

    @property
    def length(self) -> int:
        return len(self.site)


def _build() -> Dict[str, Enzyme]:
    out: Dict[str, Enzyme] = {}
    for name, spec in _TABLE.items():
        cut = spec.index("/")
        site = spec.replace("/", "")
        rx = re.compile("(?=(" + "".join(IUPAC[c] for c in site) + "))")
        out[name] = Enzyme(name, site, cut, rx)
    return out


ENZYMES: Dict[str, Enzyme] = _build()


def find_sites(seq: str, enzyme: Enzyme) -> List[int]:
    """0-based start of every recognition site in `seq` (overlapping sites included)."""
    return [m.start() for m in enzyme.regex.finditer(seq)]


def cut_positions(seq: str, enzyme: Enzyme) -> List[int]:
    """Positions p such that the top strand is cut between seq[p-1] and seq[p]."""
    return [s + enzyme.cut for s in find_sites(seq, enzyme)]


def fragments(seq_len: int, cuts: List[int]) -> List[int]:
    """Fragment sizes (top strand) of a linear molecule cut at the given positions."""
    pts = [0] + sorted(c for c in cuts if 0 < c < seq_len) + [seq_len]
    return [b - a for a, b in zip(pts, pts[1:])]


def spanning_enzymes(seq: str, cut_before: int) -> List[Enzyme]:
    """Enzymes with a site covering both bases next to the Cas9 cut (between seq[cut_before-1] and seq[cut_before])."""
    out = []
    for e in ENZYMES.values():
        for s in find_sites(seq, e):
            if s < cut_before < s + e.length:
                out.append(e)
                break
    return out
