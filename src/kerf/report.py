# Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file.
"""Render ranked guides as a self-contained HTML report or a TSV."""
from __future__ import annotations

import csv
import datetime as _dt
from html import escape
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple, Union

from . import __version__
from .guides import Guide
from .offtargets import OffTargetSummary
from .ranking import TIER_LABEL, TIER_ORDER, explain

Row = Tuple[Guide, Optional[OffTargetSummary], str]

_CSS = """
:root{--bg:#fff;--fg:#1c1f24;--muted:#5b6470;--line:#d8dde3;--card:#f6f8fa}
@media (prefers-color-scheme:dark){:root{--bg:#14171b;--fg:#e6e9ed;--muted:#9aa4b1;--line:#2c333b;--card:#1b2026}}
body{font:15px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--fg);margin:0;padding:24px;max-width:1300px;margin-inline:auto}
h1{font-size:22px;margin:0 0 4px}.muted{color:var(--muted)}
.warn{background:var(--card);border:1px solid var(--line);border-left:4px solid #c98a00;padding:10px 14px;border-radius:6px;margin:16px 0}
.summary{display:flex;gap:12px;flex-wrap:wrap;margin:16px 0}
.summary div{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 16px;min-width:130px}
.summary b{font-size:22px;display:block}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%}
th,td{border-bottom:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top}
th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
.tag{display:inline-block;padding:2px 8px;border-radius:99px;font-size:12px;font-weight:600;white-space:nowrap}
.recommended{background:#d1e7dd;color:#0f5132}.usable{background:#fff0c2;color:#664d03}.avoid{background:#f8d7da;color:#842029}
ul{margin:0;padding-left:18px}code{font-family:ui-monospace,monospace;font-size:13px}
"""

_TSV_HEAD = ["tier", "guide_id", "locus", "strand", "protospacer", "pam", "gc_percent", "design_score",
             "specificity", "offtargets_0mm", "offtargets_1mm", "offtargets_2mm", "offtargets_3mm",
             "offtargets_4mm", "offtargets_5mm", "digest_enzymes", "notes"]


def _spec(s: Optional[OffTargetSummary]) -> str:
    return "n/a" if s is None else f"{s.specificity:.0f}"


def write_tsv(rows: Sequence[Row], path: Union[str, Path]) -> None:
    with open(path, "w", newline="") as fh:
        w = csv.writer(fh, delimiter="\t")
        w.writerow(_TSV_HEAD)
        for g, s, tier in rows:
            counts = [str(s.counts.get(k, "")) if s else "n/a" for k in range(6)]
            w.writerow([tier, g.guide_id, g.locus, g.strand, g.seq, g.pam, f"{100 * g.gc:.0f}", g.design_score,
                        _spec(s), *counts, ",".join(g.rflp), "; ".join(explain(g, s))])


def write_html(rows: Sequence[Row], path: Union[str, Path], meta: Dict[str, str]) -> None:
    counts = {t: 0 for t in TIER_ORDER}
    for _, _, tier in rows:
        counts[tier] += 1
    cards = "".join(f"<div><b>{counts[t]}</b>{TIER_LABEL[t]}</div>" for t in TIER_ORDER)
    body: List[str] = []
    for g, s, tier in rows:
        notes = explain(g, s)
        notes_html = "<ul>" + "".join(f"<li>{escape(n)}</li>" for n in notes) + "</ul>" if notes else '<span class="muted">no concerns</span>'
        if s is None:
            ot = '<span class="muted">not searched</span>'
        else:
            parts = [f"{k} mm: {v}" for k, v in sorted(s.counts.items())]
            ot = escape(", ".join(parts))
            if s.best:
                h = s.best[0]
                ot += (f"<br><span class='muted'>closest: {escape(h.chrom)}:{h.start} ({h.strand}), "
                       f"{len(h.mismatches)} mm, score {h.score:.1f}</span>")
        body.append(
            f"<tr><td><span class='tag {tier}'>{TIER_LABEL[tier]}</span></td>"
            f"<td><code>{escape(g.seq)}</code> <span class='muted'>{escape(g.pam)}</span><br>"
            f"<span class='muted'>{escape(g.guide_id)}</span></td>"
            f"<td>{escape(g.locus)}</td><td>{100 * g.gc:.0f}%</td><td>{g.design_score}</td>"
            f"<td>{_spec(s)}</td><td>{ot}</td>"
            f"<td>{escape(', '.join(g.rflp)) if g.rflp else '<span class=muted>none</span>'}</td><td>{notes_html}</td></tr>"
        )
    meta_line = " &middot; ".join(f"{escape(k)}: {escape(v)}" for k, v in meta.items())
    html = f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>kerf report</title><style>{_CSS}</style></head><body>
<h1>kerf guide report</h1>
<p class="muted">kerf {__version__} &middot; {_dt.date.today().isoformat()} &middot; {meta_line}</p>
<div class="warn"><b>Research and educational use.</b> The design score is a set of transparent rules, not a trained
model, and has not been validated here against measured cutting efficiency. Specificity uses the position-weighted
MIT score (Hsu et al. 2013) against NGG sites only. Check shortlisted guides with an independent tool (for example
CRISPOR or CHOPCHOP) before ordering oligos.</div>
<div class="summary">{cards}</div>
<div class="scroll"><table><thead><tr><th>Tier</th><th>Guide (5'&rarr;3') and PAM</th><th>Locus</th><th>GC</th>
<th>Design</th><th>Specificity</th><th>Off-targets</th><th>Digest genotyping</th><th>Notes</th></tr></thead>
<tbody>{''.join(body)}</tbody></table></div><p class="foot" style="color:#667;font-size:12px;margin-top:24px">Made with Kerf v{__version__} (github.com/Print-Samuel/kerf), &copy; 2026 Samuel Ubiedo Cerqueira.</p></body></html>"""
    Path(path).write_text(html, encoding="utf-8")
