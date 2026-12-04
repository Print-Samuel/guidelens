import os, subprocess, sys, pytest
pytest.importorskip("playwright.sync_api")


def test_web_e2e():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_web.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL")) or r.stderr[-800:]


def test_web_flows():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_flows.py")], capture_output=True, text=True, timeout=400)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL")) or r.stderr[-800:]
