import os, subprocess, sys, pytest
pytest.importorskip("playwright.sync_api")


def test_web_e2e():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_web.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL")) or r.stderr[-800:]


def test_web_flows():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_flows.py")], capture_output=True, text=True, timeout=400)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL")) or r.stderr[-800:]


def test_web_gel_links():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_gel_links.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL")) or r.stderr[-800:]


def test_web_sheet():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_sheet.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL")) or r.stderr[-800:]


def test_web_multiplex():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_multiplex.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL")) or r.stderr[-800:]


def test_web_isp():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_isp.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL") or l.startswith(" -")) or r.stderr[-800:]


def test_web_projects():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_projects.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL") or l.startswith(" -")) or r.stderr[-800:]


def test_web_matrix():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_matrix.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL") or l.startswith(" -")) or r.stderr[-800:]


def test_web_spanish_has_no_english():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "scan_es.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, r.stdout[-1500:]


def test_web_cycler_and_nav():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_cycler.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL")) or r.stderr[-800:]


def test_web_bacteria():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_bacteria.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL")) or r.stderr[-800:]


def test_web_ui_controls():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_ui.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL")) or r.stderr[-800:]


def test_web_synthetic_examples():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_examples.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL")) or r.stderr[-800:]


def test_no_lab_identifiers_in_repo():
    """Nothing that came from a private lab notebook may ship: scan every tracked text file."""
    import pathlib
    root = pathlib.Path(__file__).resolve().parent.parent
    hits = []
    for f in root.rglob("*"):
        if f.is_file() and ".git" not in f.parts and f.suffix in {".py", ".js", ".html", ".md", ".csv", ".fa", ".css", ".toml", ".txt"} and f.name not in {"test_web_e2e.py", "e2e_examples.py", "e2e_brand.py"}:
            if "IMF" in f.read_text(errors="ignore"):
                hits.append(str(f.relative_to(root)))
    assert not hits, hits


def test_web_brand_and_feedback():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_brand.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if l.startswith("FAIL")) or r.stderr[-800:]


def test_web_no_spanish_in_english_mode():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "scan_en.py")], capture_output=True, text=True, timeout=300)
    assert r.returncode == 0, r.stdout[-1500:]


def test_web_xss():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_xss.py")], capture_output=True, text=True, timeout=600)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if "FAIL" in l) or r.stderr[-800:]


def test_web_fuzz():
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), "e2e_fuzz.py")], capture_output=True, text=True, timeout=900)
    assert r.returncode == 0, "\n".join(l for l in r.stdout.splitlines() if "FAIL" in l) or r.stderr[-800:]
