"""Contratests: bad input must fail, and the message must say why (one line, no traceback)."""
import subprocess, sys, os, pytest

SRC = os.path.join(os.path.dirname(__file__), "..", "src")
ENV = dict(os.environ, PYTHONPATH=SRC)


def kerf(*args):
    r = subprocess.run([sys.executable, "-m", "kerf", *args], capture_output=True, text=True, env=ENV)
    return r.returncode, r.stderr.strip().splitlines()[-1] if r.stderr.strip() else ""


@pytest.fixture
def fa(tmp_path):
    short, empty = tmp_path / "short.fa", tmp_path / "empty.fa"
    short.write_text(">a\nACGT\n"); empty.write_text("")
    return short, empty


def test_missing_file(tmp_path):
    code, msg = kerf("--target", str(tmp_path / "nope.fa"))
    assert code != 0 and "does not exist" in msg and "Errno" not in msg


def test_folder_instead_of_file(tmp_path):
    code, msg = kerf("--target", str(tmp_path))
    assert code != 0 and "folder" in msg


def test_empty_and_short_target(fa):
    for f in fa:
        code, msg = kerf("--target", str(f))
        assert code != 0 and "at least 23 nt" in msg


def test_region_errors(fa):
    short, _ = fa
    assert "needs --genome" in kerf("--region", "Chr1:5-9")[1]
    assert "expected NAME:START-END" in kerf("--region", "nonsense", "--genome", str(short))[1]
    assert "not found" in kerf("--region", "Chr9:1-100", "--genome", str(short))[1]
    assert "start (900) must be >= 1 and <= end (100)" in kerf("--region", "a:900-100", "--genome", str(short))[1]


def test_mismatch_limit(fa):
    assert "between 0 and 5" in kerf("--target", str(fa[0]), "--max-mismatches", "9")[1]


def test_pcr_errors():
    ok = ["--rev", "TTGACCGATCGATCGGATC"]
    assert "only 4 nt" in kerf("pcr", "--fwd", "ACGT", *ok, "--amplicon-bp", "600")[1]
    assert "at least 50 bp" in kerf("pcr", "--fwd", "ACGTACGTAGCTAGCTAAC", *ok, "--amplicon-bp", "20")[1]
    assert "characters other than A, C, G, T" in kerf("pcr", "--fwd", "ACGTXZ12ACGTAC", *ok, "--amplicon-bp", "600")[1]


def test_vector_missing_file(tmp_path):
    assert "does not exist" in kerf("vector", "--fasta", str(tmp_path / "x.fa"))[1]


def test_binary_file_is_explained(tmp_path):
    b = tmp_path / "bin.fa"; b.write_bytes(bytes(range(128, 256)) * 20)
    code, msg = kerf("--target", str(b))
    assert code != 0 and "not a text FASTA" in msg and "codec" not in msg


def test_corrupt_gzip_is_explained(tmp_path):
    g = tmp_path / "bad.fa.gz"; g.write_text("not gzip")
    code, msg = kerf("--genome", str(g), "--region", "chr1:1-100")
    assert code != 0 and "gzip" in msg and "Traceback" not in msg


def test_negative_top(tmp_path):
    t = tmp_path / "t.fa"; t.write_text(">a\n" + "ACGTAGCTAGCTAGGGTTTCCCGGGATCGATCGATCGTAGCT" * 2 + "\n")
    code, msg = kerf("--target", str(t), "--top", "-3")
    assert code != 0 and "--top" in msg


@pytest.mark.parametrize("fwd,rev", [("ACGT", "ACGT"), ("", "ACGTACGTACGTACGTACGT")])
def test_ispcr_rejects_tiny_primers(tmp_path, fwd, rev):
    f = tmp_path / "v.fa"; f.write_text(">v\n" + "ACGTAGCTAGCTAGGGTTTCCCGGGATCGATCGATCGTAGCT" * 3 + "\n")
    code, msg = kerf("ispcr", "--fasta", str(f), "--fwd", fwd, "--rev", rev)
    assert code != 0 and "10 nt" in msg
