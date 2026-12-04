# Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file.
"""Find SpCas9 candidate guides (20-nt protospacer followed by an NGG PAM) on both strands."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import List

from .fasta import revcomp

GUIDE_LEN = 20
SITE_LEN = GUIDE_LEN + 3  # protospacer + PAM

# Zero-width look-aheads so overlapping sites are all found.
_FWD = re.compile(r"(?=([ACGT]{20})([ACGT]GG))")
_REV = re.compile(r"(?=(CC[ACGT])([ACGT]{20}))")


@dataclass
class Guide:
    guide_id: str
    seq: str            # 20-nt protospacer, written 5' -> 3' as it pairs with the target
    pam: str            # 3-nt PAM, 5' -> 3'
    chrom: str
    start: int          # 1-based, leftmost base of the 23-nt site on the forward strand
    end: int
    strand: str         # '+' or '-'
    in_genome: bool = True   # coordinates refer to the genome being searched
    gc: float = 0.0
    design_score: int = 100
    reasons: List[str] = field(default_factory=list)
    flags: List[str] = field(default_factory=list)
    rflp: List[str] = field(default_factory=list)   # enzymes whose site spans the Cas9 cut (digest genotyping)

    @property
    def locus(self) -> str:
        return f"{self.chrom}:{self.start}-{self.end}({self.strand})"


def find_guides(chrom: str, seq: str, offset: int = 0, in_genome: bool = True) -> List[Guide]:
    """All NGG-PAM guides in `seq`. `offset` is the 0-based position of seq[0] on `chrom`."""
    found: List[Guide] = []
    for m in _FWD.finditer(seq):
        i = m.start()
        found.append(Guide("", m.group(1), m.group(2), chrom, offset + i + 1, offset + i + SITE_LEN, "+", in_genome))
    for m in _REV.finditer(seq):
        i = m.start()
        found.append(Guide("", revcomp(m.group(2)), revcomp(m.group(1)), chrom, offset + i + 1, offset + i + SITE_LEN, "-", in_genome))
    found.sort(key=lambda g: (g.start, g.strand))
    for n, g in enumerate(found, 1):
        g.guide_id = f"g{n:03d}"
    return found
