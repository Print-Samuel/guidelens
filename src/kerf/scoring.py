# Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file.
"""Transparent design rules for a guide, each with the reason it was applied.

These are hand-written design heuristics, not a trained model. They say a guide is easy or
awkward to use, and why. They have not been validated here against measured cutting efficiency.
"""
from __future__ import annotations

from typing import List, Tuple

PROMOTERS = ("u6", "u3", "none")


def gc_fraction(seq: str) -> float:
    return (seq.count("G") + seq.count("C")) / len(seq)


def has_hairpin(seq: str, k: int = 5, min_loop: int = 3) -> bool:
    """True if a k-mer is followed, after a loop of at least `min_loop` bases, by its reverse
    complement, i.e. the guide can fold back on itself with a stem of k base pairs."""
    comp = {"A": "T", "C": "G", "G": "C", "T": "A"}
    for i in range(len(seq) - k + 1):
        rc = "".join(comp[b] for b in reversed(seq[i:i + k]))
        if rc in seq[i + k + min_loop:]:
            return True
    return False


def design_score(seq: str, promoter: str = "u6") -> Tuple[int, List[str], List[str]]:
    """Return (score 0-100, reasons, flags). Higher is easier to use; every deduction is listed."""
    if promoter not in PROMOTERS:
        raise ValueError(f"promoter must be one of {PROMOTERS}")
    score, reasons, flags = 100, [], []

    gc = gc_fraction(seq)
    pct = f"{100 * gc:.0f}%"
    if gc < 0.30 or gc > 0.80:
        score -= 25
        reasons.append(f"GC content {pct} is outside 30-80% (-25)")
        flags.append("gc_extreme")
    elif gc < 0.40 or gc > 0.70:
        score -= 10
        reasons.append(f"GC content {pct} is outside the 40-70% sweet spot (-10)")

    if promoter in ("u6", "u3") and "TTTT" in seq:
        score -= 40
        reasons.append("contains TTTT, which terminates transcription from U6/U3 (RNA polymerase III) promoters (-40)")
        flags.append("pol3_terminator")

    if "GGGG" in seq:
        score -= 15
        reasons.append("contains a GGGG run (-15)")

    if promoter == "u6" and seq[0] != "G":
        score -= 10
        reasons.append("does not start with G, which U6 transcription prefers; add a G (-10)")
    elif promoter == "u3" and seq[0] != "A":
        score -= 10
        reasons.append("does not start with A, which U3 transcription prefers; add an A (-10)")

    if has_hairpin(seq):
        score -= 10
        reasons.append("can fold back on itself (a 5-bp stem) (-10)")

    return max(score, 0), reasons, flags
