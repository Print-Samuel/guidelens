# Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file.
"""Phase 1: turn a protospacer into the two oligos to order for a given cloning vector.

Only pHEE401E has been checked against a published protocol (Bio-protocol prep2280, Wang et al. 2015).
Any other vector is described by the user with `Vector(...)` / the --fwd-tail, --rev-tail options:
kerf does not guess overhangs it has not verified.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import List, Optional, Tuple

from .fasta import revcomp

G_MODES = ("replace", "add", "none")


@dataclass(frozen=True)
class Vector:
    name: str
    enzyme: str
    fwd_tail: str            # 5' tail of the forward oligo, put before the 20-nt protospacer
    rev_tail: str            # 5' tail of the reverse oligo
    rev_skips_first: bool    # True: reverse oligo pairs only with nt 2-20 (nt 1 sits in the fwd overhang)
    g_mode: str              # "replace": first nt forced to G; "add": extra G before it; "none"
    verified: bool
    source: str
    notes: str = ""

    def __post_init__(self):
        if self.g_mode not in G_MODES:
            raise ValueError(f"g_mode must be one of {G_MODES}")
        for t in (self.fwd_tail, self.rev_tail):
            if set(t) - set("ACGT"):
                raise ValueError("tails must contain only A, C, G, T")


PRESETS = {
    "phee401e": Vector(
        name="pHEE401E", enzyme="BsaI (Golden Gate)",
        fwd_tail="ATT", rev_tail="AAAC", rev_skips_first=True, g_mode="replace", verified=True,
        source="Bio-protocol prep2280 (forward ATTG-N19 with first protospacer nt changed to G; "
               "reverse AAAC-reverse complement of the 19 nt); Wang et al. 2015, Genome Biol 16:144",
        notes="U6-26 promoter; Cas9 under the EC1.2 egg-cell promoter; hygromycin selection in plants.",
    ),
}


def custom_vector(fwd_tail: str, rev_tail: str, rev_skips_first: bool = False, g_mode: str = "none",
                  name: str = "custom", enzyme: str = "user-defined") -> Vector:
    return Vector(name=name, enzyme=enzyme, fwd_tail=fwd_tail.upper(), rev_tail=rev_tail.upper(),
                  rev_skips_first=rev_skips_first, g_mode=g_mode, verified=False,
                  source="defined by the user; kerf has not checked these overhangs")


@dataclass
class OligoPair:
    guide_id: str
    protospacer: str
    inserted: str            # protospacer as it will be transcribed (after any G change)
    forward: str
    reverse: str
    notes: List[str]


def design_oligos(protospacer: str, vector: Vector, guide_id: str = "guide") -> OligoPair:
    seq = protospacer.upper()
    if len(seq) != 20 or set(seq) - set("ACGT"):
        raise ValueError(f"protospacer must be 20 nt of A/C/G/T, got {protospacer!r}")
    notes: List[str] = []
    if vector.g_mode == "replace":
        inserted = "G" + seq[1:]
        if seq[0] != "G":
            notes.append(f"first nucleotide changed {seq[0]}->G for U6 transcription; it will mismatch the genome "
                         "at position 1 (PAM-distal end; weight 0 in the MIT specificity matrix used by kerf)")
    elif vector.g_mode == "add":
        inserted = seq if seq[0] == "G" else "G" + seq
        if seq[0] != "G":
            notes.append("extra 5' G added before the protospacer (21-nt guide, first G does not match the genome)")
    else:
        inserted = seq
        if seq[0] != "G":
            notes.append("guide does not start with G; check that your promoter does not need it")
    forward = vector.fwd_tail + inserted
    paired = inserted[1:] if vector.rev_skips_first else inserted
    reverse = vector.rev_tail + revcomp(paired)
    if "GGTCTC" in seq or "GAGACC" in seq:
        if "BsaI" in vector.enzyme:
            notes.append("protospacer contains a BsaI site (GGTCTC): it would be cut during Golden Gate, choose another guide")
    if not vector.verified:
        if vector.source.startswith("overhangs read"):
            notes.append("overhangs were read from your vector sequence: check them against your protocol before ordering")
        else:
            notes.append("vector overhangs were supplied by the user and not verified by kerf")
    return OligoPair(guide_id, seq, inserted, forward, reverse, notes)


def check_annealed_duplex(pair: OligoPair, vector: Vector) -> Tuple[str, str]:
    """Return the two overhangs that the annealed duplex presents (5' overhang of each strand)."""
    paired = pair.inserted[1:] if vector.rev_skips_first else pair.inserted
    fwd_overhang = pair.forward[: len(pair.forward) - len(paired)]
    rev_overhang = pair.reverse[: len(pair.reverse) - len(paired)]
    return fwd_overhang, rev_overhang


def read_guides_tsv(path: str, tiers: Optional[Tuple[str, ...]] = ("recommended",), top: int = 0) -> List[Tuple[str, str]]:
    import csv
    out: List[Tuple[str, str]] = []
    with open(path, newline="") as fh:
        for row in csv.DictReader(fh, delimiter="\t"):
            if tiers and row.get("tier") not in tiers:
                continue
            out.append((row["guide_id"], row["protospacer"]))
    return out[:top] if top else out
