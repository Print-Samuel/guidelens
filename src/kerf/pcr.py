# Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file.
"""Phase 2: primer melting temperature and a PCR programme for a chosen polymerase.

Tm: SantaLucia 1998 unified nearest-neighbour parameters (PNAS 95:1460), salt correction on the
entropy term (0.368 x (N-1) x ln[Na+], same paper). Mg2+ and dNTPs are NOT modelled, so values can
differ by a few degrees from vendor calculators (NEB Tm calculator); use them as a starting point
and confirm with a gradient. Polymerase rules come from NEB's published PCR guidelines.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Dict, List, Tuple

from .scoring import gc_fraction, has_hairpin
from .fasta import revcomp

R = 1.987  # cal / (mol K)

# (dH kcal/mol, dS cal/(mol K)) for 5'XY3'/3'X'Y'5'; SantaLucia 1998, Table 1 (unified).
NN: Dict[str, Tuple[float, float]] = {
    "AA": (-7.9, -22.2), "TT": (-7.9, -22.2),
    "AT": (-7.2, -20.4),
    "TA": (-7.2, -21.3),
    "CA": (-8.5, -22.7), "TG": (-8.5, -22.7),
    "GT": (-8.4, -22.4), "AC": (-8.4, -22.4),
    "CT": (-7.8, -21.0), "AG": (-7.8, -21.0),
    "GA": (-8.2, -22.2), "TC": (-8.2, -22.2),
    "CG": (-10.6, -27.2),
    "GC": (-9.8, -24.4),
    "GG": (-8.0, -19.9), "CC": (-8.0, -19.9),
}
INIT_GC = (0.1, -2.8)     # initiation with terminal G.C pair
INIT_AT = (2.3, 4.1)      # initiation with terminal A.T pair
SYMMETRY_DS = -1.4        # self-complementary duplexes


def tm_nn(seq: str, na_mM: float = 50.0, primer_nM: float = 500.0) -> float:
    """Melting temperature (deg C) of a primer annealed to its perfect complement."""
    seq = seq.upper()
    if len(seq) < 8 or set(seq) - set("ACGT"):
        raise ValueError("primer must be at least 8 nt of A/C/G/T")
    dh = ds = 0.0
    for a, b in zip(seq, seq[1:]):
        h, s = NN[a + b]
        dh += h
        ds += s
    for end in (seq[0], seq[-1]):
        h, s = INIT_GC if end in "GC" else INIT_AT
        dh += h
        ds += s
    self_comp = seq == revcomp(seq)
    if self_comp:
        ds += SYMMETRY_DS
    ds += 0.368 * (len(seq) - 1) * math.log(na_mM / 1000.0)
    c = primer_nM * 1e-9 / (1 if self_comp else 4)
    return dh * 1000.0 / (ds + R * math.log(c)) - 273.15


@dataclass(frozen=True)
class Polymerase:
    key: str
    label: str
    ta_offset: float                 # annealing = lowest Tm + offset
    denature_c: int
    init_denature_s: int
    cycle_denature_s: int
    anneal_s: int
    extend_c: int
    s_per_kb_simple: int
    s_per_kb_complex: int
    mg_note: str
    primer_note: str
    notes: Tuple[str, ...] = ()


POLYMERASES: Dict[str, Polymerase] = {
    "q5": Polymerase(
        "q5", "Q5 High-Fidelity (NEB)", +3.0, 98, 30, 10, 20, 72, 15, 30,
        "Q5 master mix is supplied with Mg2+ in the buffer; for single reagents NEB gives 0.5-1.0 mM Mg2+ above the total dNTP concentration.",
        "0.5 uM each primer; 20-40 nt; 40-60% GC.",
        ("Annealing = lower primer Tm + 3 C, using the NEB Tm calculator (NEB Q5 protocol). Guidelines page: 0-3 C above.",)),
    "phusion": Polymerase(
        "phusion", "Phusion (NEB guideline values)", +3.0, 98, 30, 10, 20, 72, 15, 30,
        "NEB guideline: 0.5-1.0 mM Mg2+ above the total dNTP concentration. Thermo's own Phusion manual may give different values: check it.",
        "0.05-1.0 uM each primer.",
        ("Values here are NEB's general guideline for Q5/Phusion, not the Thermo manual.",)),
    "onetaq": Polymerase(
        "onetaq", "OneTaq (NEB)", -1.0, 94, 30, 15, 30, 68, 60, 60,
        "NEB guideline: 1.5-2.0 mM Mg2+ is typically optimal for OneTaq.",
        "0.05-1.0 uM each primer.",
        ("Annealing 0-2 C below the lowest primer Tm (taken as -1 C here); NEB says it often falls at 50-60 C.",
         "Extension at 68-72 C per NEB guidelines (68 C chosen); 1 min per kb. Recommended by NEB for colony PCR.")),
}

TEMPLATES = ("plasmid", "genomic")
TEMPLATE_NOTE = {
    "plasmid": "template 1 pg-10 ng of plasmid per 50 uL reaction (NEB Q5 protocol)",
    "genomic": "template 1 ng-1 ug of genomic DNA per 50 uL reaction (NEB Q5 protocol)",
}


@dataclass
class PrimerInfo:
    name: str
    seq: str
    annealing_part: str
    tm: float
    gc: float
    warnings: List[str] = field(default_factory=list)


@dataclass
class PcrPlan:
    polymerase: Polymerase
    template: str
    amplicon_bp: int
    fwd: PrimerInfo
    rev: PrimerInfo
    anneal_c: float
    extend_s: int
    cycles: int
    warnings: List[str]
    steps: List[str]
    notes: List[str]


def analyse_primer(name: str, seq: str, tail: int = 0, na_mM: float = 50.0, primer_nM: float = 500.0) -> PrimerInfo:
    seq = seq.upper()
    if set(seq) - set("ACGT"):
        raise ValueError(f"primer {name} has characters other than A, C, G, T")
    if tail < 0:
        raise ValueError(f"primer {name}: the 5' tail cannot be negative")
    if tail == 0 and len(seq) < 8:
        raise ValueError(f"primer {name} is only {len(seq)} nt: it needs at least 8 nt to anneal")
    if tail > len(seq) - 8:
        raise ValueError(f"primer {name}: a {tail}-nt tail leaves {max(0, len(seq) - tail)} annealing nt of {len(seq)}; at least 8 must anneal")
    part = seq[tail:]
    tm = tm_nn(part, na_mM, primer_nM)
    gc = gc_fraction(part)
    w: List[str] = []
    if not 50 <= tm <= 72:
        w.append(f"Tm {tm:.1f} C is outside NEB's 50-72 C")
    if not 20 <= len(seq) <= 40:
        w.append(f"length {len(seq)} nt is outside NEB's 20-40 nt")
    if not 0.40 <= gc <= 0.60:
        w.append(f"GC {100 * gc:.0f}% is outside 40-60%")
    if len(part) >= 10 and has_hairpin(part, k=4, min_loop=3):
        w.append("possible hairpin (4-bp stem) in the annealing part (heuristic)")
    return PrimerInfo(name, seq, part, tm, gc, w)


def _dimer_warning(a: PrimerInfo, b: PrimerInfo) -> str:
    """Heuristic: the last 4 nt at the 3' end of one primer are complementary to a stretch of the other."""
    for x, y in ((a, b), (b, a)):
        end = x.seq[-4:]
        if revcomp(end) in y.seq:
            return f"3' end of {x.name} ({end}) can pair with {y.name}: possible primer-dimer (heuristic)"
    return ""


def plan_pcr(fwd: str, rev: str, amplicon_bp: int, polymerase: str = "q5", template: str = "plasmid",
             fwd_tail: int = 0, rev_tail: int = 0, na_mM: float = 50.0, primer_nM: float = 500.0) -> PcrPlan:
    if polymerase not in POLYMERASES:
        raise ValueError(f"polymerase must be one of {sorted(POLYMERASES)}")
    if template not in TEMPLATES:
        raise ValueError(f"template must be one of {TEMPLATES}")
    if amplicon_bp < 50:
        raise ValueError("amplicon size must be at least 50 bp")
    pol = POLYMERASES[polymerase]
    f = analyse_primer("fwd", fwd, fwd_tail, na_mM, primer_nM)
    r = analyse_primer("rev", rev, rev_tail, na_mM, primer_nM)
    warnings = [f"fwd: {x}" for x in f.warnings]
    warnings += [f"rev: {x}" for x in r.warnings]
    if abs(f.tm - r.tm) > 5:
        warnings.append(f"primer Tms differ by {abs(f.tm - r.tm):.1f} C (NEB: within 5 C)")
    d = _dimer_warning(f, r)
    if d:
        warnings.append(d)
    anneal = min(f.tm, r.tm) + pol.ta_offset
    if anneal > pol.extend_c:
        anneal = float(pol.extend_c)
        warnings.append(f"annealing capped at the extension temperature ({pol.extend_c} C): consider a two-step programme")
    per_kb = pol.s_per_kb_complex if template == "genomic" else pol.s_per_kb_simple
    extend = max(10, math.ceil(per_kb * amplicon_bp / 1000.0))
    cycles = 30 if template == "genomic" else 25
    steps = [
        f"Initial denaturation: {pol.denature_c} C, {pol.init_denature_s} s",
        f"{cycles} cycles of:",
        f"   denature {pol.denature_c} C, {pol.cycle_denature_s} s",
        f"   anneal   {anneal:.0f} C, {pol.anneal_s} s",
        f"   extend   {pol.extend_c} C, {extend} s",
        "Final extension and hold: follow your polymerase manual (not set by kerf)",
    ]
    notes = list(pol.notes) + [pol.mg_note, pol.primer_note, TEMPLATE_NOTE[template],
                               f"Extension time = {per_kb} s per kb x {amplicon_bp} bp "
                               f"({'complex/genomic' if template == 'genomic' else 'simple/plasmid'} template, NEB guideline).",
                               f"Cycle number {cycles} is inside the 25-35 range of NEB's Q5 protocol; chosen by template type, not optimised.",
                               f"Tm computed with SantaLucia 1998 at {na_mM:g} mM Na+ and {primer_nM:g} nM primer; Mg2+ not modelled. "
                               "Check with the NEB Tm calculator and, if in doubt, run a temperature gradient."]
    return PcrPlan(pol, template, amplicon_bp, f, r, anneal, extend, cycles, warnings, steps, notes)


def format_plan(plan: PcrPlan) -> str:
    L = [f"PCR plan - {plan.polymerase.label}, {plan.template} template, amplicon {plan.amplicon_bp} bp", ""]
    for p in (plan.fwd, plan.rev):
        tail = f" (annealing part {len(p.annealing_part)} nt)" if p.annealing_part != p.seq else ""
        L.append(f"{p.name}: 5'-{p.seq}-3'  {len(p.seq)} nt{tail}  Tm {p.tm:.1f} C  GC {100 * p.gc:.0f}%")
    L += ["", "Programme:"] + ["  " + s for s in plan.steps]
    if plan.warnings:
        L += ["", "Warnings:"] + ["  - " + w for w in plan.warnings]
    L += ["", "Notes:"] + ["  - " + n for n in plan.notes]
    return "\n".join(L)
