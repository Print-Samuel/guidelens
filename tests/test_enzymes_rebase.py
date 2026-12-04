"""Cross-check the enzyme tables against REBASE data shipped with Biopython (optional: skipped if Biopython or Node is missing)."""
import json, shutil, subprocess
from pathlib import Path

from kerf.enzymes import _TABLE

ROOT = Path(__file__).resolve().parent.parent


def _look(rest_dict, name):
    for k in (name, name.replace("-", "_")):
        if k in rest_dict:
            return rest_dict[k]


def test_genotyping_enzymes_match_rebase():
    try:
        from Bio.Restriction.Restriction_Dictionary import rest_dict
    except ImportError:
        return
    for name, spec in _TABLE.items():
        d = _look(rest_dict, name); assert d, name
        cut = spec.index("/")
        assert d["site"] == spec.replace("/", ""), name
        assert d["fst5"] == cut and d["fst3"] == -cut, name


def test_type_iis_enzymes_match_rebase():
    node = shutil.which("node")
    try:
        from Bio.Restriction.Restriction_Dictionary import rest_dict
    except ImportError:
        return
    if not node:
        return
    out = subprocess.run([node, "-e", "console.log(JSON.stringify(require('./web/kerf_core.js').GG))"], capture_output=True, text=True, cwd=ROOT).stdout
    for name, v in json.loads(out).items():
        d = _look(rest_dict, name); assert d, name
        assert (d["site"], d["fst5"] - d["size"], d["fst3"]) == (v["motif"], v["c1"], v["c2"]), name
