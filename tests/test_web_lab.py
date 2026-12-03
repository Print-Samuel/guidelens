import shutil, subprocess, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]


def test_web_lab_functions():
    if shutil.which("node") is None:
        return  # the web checks need Node
    r = subprocess.run(["node", str(ROOT / "web" / "lab_check.js")], capture_output=True, text=True)
    assert "LAB CHECK OK" in r.stdout, r.stdout + r.stderr
