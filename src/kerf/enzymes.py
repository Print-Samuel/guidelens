# Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file.
"""Restriction enzymes used to genotype Cas9 edits by PCR + digestion.

A Cas9 cut is repaired with small insertions/deletions that usually destroy a restriction site lying
across the cut. Only palindromic (or interrupted-palindromic) NEB recognition sites are included
(`/` marks the top-strand cut), so searching the top strand finds every site.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Dict, List

IUPAC = {"A": "A", "C": "C", "G": "G", "T": "T", "W": "[AT]", "N": "[ACGT]", "R": "[AG]", "Y": "[CT]", "S": "[CG]", "K": "[GT]", "M": "[AC]",
         "B": "[CGT]", "D": "[AGT]", "H": "[ACT]", "V": "[ACG]"}

# name -> site with '/' at the top-strand cut (NEB recognition specificities)
_TABLE = {
    "AluI": "AG/CT", "BamHI": "G/GATCC", "BfaI": "C/TAG", "BglII": "A/GATCT", "BstNI": "CC/WGG", "ClaI": "AT/CGAT",
    "DdeI": "C/TNAG", "EcoRI": "G/AATTC", "EcoRV": "GAT/ATC", "HaeIII": "GG/CC", "HhaI": "GCG/C",
    "HindIII": "A/AGCTT", "HinfI": "G/ANTC", "MspI": "C/CGG", "PstI": "CTGCA/G", "SacI": "GAGCT/C",
    "ScaI": "AGT/ACT", "SphI": "GCATG/C", "SspI": "AAT/ATT", "StuI": "AGG/CCT", "XhoI": "C/TCGAG",
    "AvaII": "G/GWCC", "Sau96I": "G/GNCC", "ApaLI": "G/TGCAC", "HinP1I": "G/CGC", "AatII": "GACGT/C",
    "AccI": "GT/MKAC", "AclI": "AA/CGTT", "AfeI": "AGC/GCT", "AflII": "C/TTAAG", "AflIII": "A/CRYGT",
    "AgeI": "A/CCGGT", "AhdI": "GACNNN/NNGTC", "AleI": "CACNN/NNGTG", "AlwNI": "CAGNNN/CTG", "ApaI": "GGGCC/C",
    "ApoI": "R/AATTY", "AscI": "GG/CGCGCC", "AseI": "AT/TAAT", "AsiSI": "GCGAT/CGC", "AvrII": "C/CTAGG",
    "BanI": "G/GYRCC", "BanII": "GRGCY/C", "BclI": "T/GATCA", "BglI": "GCCNNNN/NGGC", "BmtI": "GCTAG/C",
    "BsaAI": "YAC/GTR", "BsaBI": "GATNN/NNATC", "BsaHI": "GR/CGYC", "BsaJI": "C/CNNGG", "BsaWI": "W/CCGGW",
    "BsiEI": "CGRY/CG", "BsiHKAI": "GWGCW/C", "BsiWI": "C/GTACG", "BspEI": "T/CCGGA", "BspHI": "T/CATGA",
    "BsrFI": "R/CCGGY", "BsrGI": "T/GTACA", "BssHII": "G/CGCGC", "BstBI": "TT/CGAA", "BstEII": "G/GTNACC",
    "BstUI": "CG/CG", "BstXI": "CCANNNNN/NTGG", "BstYI": "R/GATCY", "BstZ17I": "GTA/TAC", "Bsu36I": "CC/TNAGG",
    "BtgI": "C/CRYGG", "Cac8I": "GCN/NGC", "CviKI-1": "RG/CY", "CviQI": "G/TAC", "DpnII": "/GATC",
    "DraI": "TTT/AAA", "DraIII": "CACNNN/GTG", "DrdI": "GACNNNN/NNGTC", "EagI": "C/GGCCG", "Eco53kI": "GAG/CTC",
    "EcoNI": "CCTNN/NNNAGG", "EcoO109I": "RG/GNCCY", "FatI": "/CATG", "FseI": "GGCCGG/CC", "FspI": "TGC/GCA",
    "HaeII": "RGCGC/Y", "HincII": "GTY/RAC", "HpaI": "GTT/AAC", "Hpy166II": "GTN/NAC", "Hpy188I": "TCN/GA",
    "Hpy188III": "TC/NNGA", "HpyCH4III": "ACN/GT", "HpyCH4IV": "A/CGT", "HpyCH4V": "TG/CA", "KasI": "G/GCGCC",
    "KpnI": "GGTAC/C", "MfeI": "C/AATTG", "MluCI": "/AATT", "MluI": "A/CGCGT", "MscI": "TGG/CCA", "MseI": "T/TAA",
    "MslI": "CAYNN/NNRTG", "NaeI": "GCC/GGC", "NarI": "GG/CGCC", "NciI": "CC/SGG", "NcoI": "C/CATGG",
    "NdeI": "CA/TATG", "NheI": "G/CTAGC", "NlaIII": "CATG/", "NotI": "GC/GGCCGC", "NruI": "TCG/CGA",
    "NsiI": "ATGCA/T", "NspI": "RCATG/Y", "PacI": "TTAAT/TAA", "PciI": "A/CATGT", "PflFI": "GACN/NNGTC",
    "PflMI": "CCANNNN/NTGG", "PmeI": "GTTT/AAAC", "PmlI": "CAC/GTG", "PpuMI": "RG/GWCCY", "PshAI": "GACNN/NNGTC",
    "PsiI": "TTA/TAA", "PspGI": "/CCWGG", "PspOMI": "G/GGCCC", "PspXI": "VC/TCGAGB", "PvuI": "CGAT/CG",
    "PvuII": "CAG/CTG", "RsaI": "GT/AC", "SacII": "CCGC/GG", "SalI": "G/TCGAC", "SbfI": "CCTGCA/GG",
    "ScrFI": "CC/NGG", "SexAI": "A/CCWGGT", "SfoI": "GGC/GCC", "SmaI": "CCC/GGG", "SnaBI": "TAC/GTA",
    "SpeI": "A/CTAGT", "StyI": "C/CWWGG", "SwaI": "ATTT/AAAT", "TaqI": "T/CGA", "TfiI": "G/AWTC",
    "Tsp45I": "/GTSAC", "XbaI": "T/CTAGA", "XmaI": "C/CCGGG", "XmnI": "GAANN/NNTTC", "ZraI": "GAC/GTC",
}


# NEB "Activity at 37 °C for restriction enzymes with alternate incubation temperatures": optimum when it is not 37 °C
# (TaqI: NEB lists TaqI-v2 at 65 °C)
_TEMPS = {"BsaBI": 60, "BsaJI": 60, "BsaWI": 60, "BsiEI": 60, "BsiHKAI": 65, "BsiWI": 55, "BstBI": 65, "BstNI": 60, "BstUI": 60, "BstYI": 60, "CviQI": 25, "FatI": 55, "PspGI": 75, "SwaI": 25, "TaqI": 65, "TfiI": 65, "Tsp45I": 65}


@dataclass(frozen=True)
class Enzyme:
    name: str
    site: str       # recognition sequence, IUPAC (A C G T W N)
    cut: int        # cut position inside the site (bases to the left of the cut)
    regex: "re.Pattern"
    temp: int = 37  # incubation temperature (°C): NEB's list of enzymes with an optimum other than 37 °C, else 37

    @property
    def length(self) -> int:
        return len(self.site)


def _build() -> Dict[str, Enzyme]:
    out: Dict[str, Enzyme] = {}
    for name, spec in _TABLE.items():
        cut = spec.index("/")
        site = spec.replace("/", "")
        rx = re.compile("(?=(" + "".join(IUPAC[c] for c in site) + "))")
        out[name] = Enzyme(name, site, cut, rx, _TEMPS.get(name, 37))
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
