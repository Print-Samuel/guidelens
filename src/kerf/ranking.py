# Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file.
"""Turn design score and specificity into three plain tiers, with the reasons."""
from __future__ import annotations

from dataclasses import dataclass
from typing import List, Optional

from .guides import Guide
from .offtargets import OffTargetSummary

TIER_ORDER = {"recommended": 0, "usable": 1, "avoid": 2}
TIER_LABEL = {"recommended": "Recommended", "usable": "Usable", "avoid": "Avoid"}


@dataclass(frozen=True)
class Thresholds:
    design_good: int = 80       # recommended needs a design score at least this
    design_min: int = 60        # below this the guide is avoided
    spec_good: float = 80.0     # recommended needs a specificity at least this
    spec_min: float = 50.0      # below this the guide is avoided


def classify(g: Guide, s: Optional[OffTargetSummary], t: Thresholds = Thresholds()) -> str:
    """'recommended', 'usable' or 'avoid'. `s` is None when no genome was searched."""
    if "pol3_terminator" in g.flags or g.design_score < t.design_min:
        return "avoid"
    if s is not None:
        if s.extra_perfect > 0 or s.specificity < t.spec_min:
            return "avoid"
        if g.design_score >= t.design_good and s.specificity >= t.spec_good:
            return "recommended"
        return "usable"
    return "recommended" if g.design_score >= t.design_good else "usable"


def explain(g: Guide, s: Optional[OffTargetSummary], t: Thresholds = Thresholds()) -> List[str]:
    """Every reason the guide is not simply 'recommended'."""
    out = list(g.reasons)
    if s is not None:
        if s.extra_perfect:
            out.append(f"{s.extra_perfect} other perfect match(es) in the genome (multi-copy target)")
        if s.specificity < t.spec_min:
            out.append(f"specificity {s.specificity:.0f} is below {t.spec_min:.0f}")
        elif s.specificity < t.spec_good:
            out.append(f"specificity {s.specificity:.0f} is below {t.spec_good:.0f}")
    return out


def sort_key(g: Guide, s: Optional[OffTargetSummary], tier: str):
    return (TIER_ORDER[tier], -(s.specificity if s else 0.0), -g.design_score, g.start)
