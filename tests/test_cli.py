import csv
import os
import tempfile
from pathlib import Path

from guidelens.cli import main

DATA = Path(__file__).resolve().parent.parent / "data" / "example_genome.fa"


def _out():
    d = tempfile.mkdtemp()
    return os.path.join(d, "r.html"), os.path.join(d, "r.tsv")


def test_region_run_writes_html_and_tsv_with_ranked_rows():
    html, tsv = _out()
    assert main(["--genome", str(DATA), "--region", "chr1:1000-1226", "--out", html, "--tsv", tsv]) == 0
    text = Path(html).read_text()
    assert "guidelens guide report" in text and "Research and educational use" in text
    rows = list(csv.DictReader(open(tsv), delimiter="\t"))
    assert len(rows) >= 20 and rows[0]["tier"] == "recommended" and rows[-1]["tier"] == "avoid"
    by_seq = {r["protospacer"]: r for r in rows}
    assert by_seq["GTCAAGCTAGCTAGGATCCA"]["tier"] == "avoid"          # multi-copy
    assert "multi-copy" in by_seq["GTCAAGCTAGCTAGGATCCA"]["notes"]
    assert by_seq["GACCTGATCGGATACCTGAC"]["offtargets_1mm"] == "1"
    order = [r["tier"] for r in rows]
    assert order == sorted(order, key=["recommended", "usable", "avoid"].index)


def test_target_fasta_without_genome_skips_the_off_target_search():
    fd, target = tempfile.mkstemp(suffix=".fa")
    os.close(fd)
    Path(target).write_text(">t\nTTTTGACCTGATCGGATACCTGACTGGACAC\n")
    html, tsv = _out()
    assert main(["--target", target, "--out", html, "--tsv", tsv]) == 0
    row = list(csv.DictReader(open(tsv), delimiter="\t"))[0]
    assert row["specificity"] == "n/a" and "not searched" in Path(html).read_text()


def test_top_limits_rows():
    html, tsv = _out()
    assert main(["--genome", str(DATA), "--region", "chr1:1000-1226", "--out", html, "--tsv", tsv, "--top", "3"]) == 0
    assert len(list(csv.DictReader(open(tsv), delimiter="\t"))) == 3


def test_errors_are_clean(capsys=None):
    html, _ = _out()
    assert main(["--region", "chr1:1-100", "--out", html]) == 2                              # needs --genome
    assert main(["--genome", str(DATA), "--region", "chr1:1-5000000", "--out", html]) == 2    # past the end
    assert main(["--genome", str(DATA), "--region", "nope:1-100", "--out", html]) == 2        # unknown sequence
    assert main(["--genome", "missing.fa", "--region", "chr1:1-100", "--out", html]) == 2
    assert main(["--genome", str(DATA), "--region", "chr1:1-100", "--max-mismatches", "9", "--out", html]) == 2
    assert main(["--genome", str(DATA), "--region", "chr1:1-20", "--out", html]) == 2          # no guide fits
