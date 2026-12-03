"""The web page runs a JavaScript port of this package. Compare both on the example data (needs Node)."""
import os, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def test_javascript_port_gives_the_same_results_as_python():
    node = shutil.which("node")
    if not node:
        return  # Node is optional: the check is skipped where it is not installed
    out = os.path.join(tempfile.mkdtemp(), "py.json")
    subprocess.run([sys.executable, str(ROOT / "web" / "parity" / "dump.py"), out], check=True, cwd=ROOT, capture_output=True)
    res = subprocess.run([node, str(ROOT / "web" / "parity" / "check.js"), out], capture_output=True, text=True)
    assert res.returncode == 0 and "PARITY OK" in res.stdout, res.stdout + res.stderr


def test_built_page_is_in_sync_with_sources():
    core = (ROOT / "web" / "guidelens_core.js").read_text()
    page = (ROOT / "docs" / "index.html").read_text()
    assert core.strip() in page and "const EXAMPLE_GENOME" in page
