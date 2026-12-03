import os, random, tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

from guidelens.cli import main
from guidelens.enzymes import ENZYMES, IUPAC, cut_positions, find_sites, fragments, spanning_enzymes
from guidelens.fasta import revcomp
from guidelens.genotype import (cut_after, cut_index, design_primers, digest_options, gel_svg, parse_locus)
from guidelens.guides import find_guides
from guidelens.pcr import tm_nn

DATA = Path(__file__).resolve().parent.parent / "data" / "example_genome.fa"


def _rand(n, seed):
    r = random.Random(seed)
    return "".join(r.choice("ACGT") for _ in range(n))


def _expand(site):
    out = [""]
    for c in site:
        out = [o + b for o in out for b in "ACGT" if b in IUPAC[c].strip("[]")]
    return out


def test_all_sites_are_palindromic_so_top_strand_search_is_enough():
    for e in ENZYMES.values():
        for s in _expand(e.site):
            assert revcomp(s) in _expand(e.site), e.name


def test_known_sites_and_cuts():
    assert (ENZYMES["EcoRI"].site, ENZYMES["EcoRI"].cut) == ("GAATTC", 1)
    assert (ENZYMES["HaeIII"].site, ENZYMES["HaeIII"].cut) == ("GGCC", 2)
    assert (ENZYMES["PstI"].site, ENZYMES["PstI"].cut) == ("CTGCAG", 5)
    seq = "AAGAATTCAAAGGCCTT"
    assert cut_positions(seq, ENZYMES["EcoRI"]) == [3]
    assert fragments(len(seq), cut_positions(seq, ENZYMES["HaeIII"])) == [13, 4]
    assert find_sites("GGATTC", ENZYMES["HinfI"]) == [1]       # G A N T C with N = T? GATTC -> start 1
    assert find_sites("CCAGG", ENZYMES["BstNI"]) == [0] and find_sites("CCCGG", ENZYMES["BstNI"]) == []


def test_cas9_cut_is_three_bp_from_the_pam_on_both_strands():
    # + strand: protospacer nt 1-20 then NGG; cut between nt 17 and 18
    core = "ACGTACGTACGTACGTAC" + "GC"  # arbitrary 20 nt
    ctx = "T" * 30 + core + "TGG" + "T" * 30
    g = [x for x in find_guides("c", ctx) if x.strand == "+" and x.seq == core][0]
    ci = cut_index(g.start - 1, "+")
    assert ctx[ci:ci + 3] == core[17:] and ctx[ci - 17:ci] == core[:17]
    assert cut_after(g.start, "+") == ci            # 1-based base before the cut == 0-based cut index
    # - strand: same site written as reverse complement
    rc = revcomp(ctx)
    gm = [x for x in find_guides("c", rc) if x.strand == "-" and x.seq == core][0]
    cm = cut_index(gm.start - 1, "-")
    # the 3 protospacer nt next to the PAM (nt 18-20) lie between the PAM and the cut; nt 1-17 are on the other side
    pam_start = gm.start - 1
    assert rc[pam_start:pam_start + 3] == "CCA"
    assert cm - pam_start == 6 and rc[pam_start + 3:cm] == revcomp(core[17:]) and rc[cm:cm + 17] == revcomp(core[:17])
    assert cut_after(gm.start, "-") == cm


def test_site_across_the_cut_is_detected_on_both_strands():
    core = "ACGTACGTACGTACG" + "GAATT"     # protospacer nt 16-20 = GAATT
    ctx = "T" * 30 + core + "CGG" + "T" * 30  # ...GAATT + C(first PAM nt) -> GAATTC covers nt 16-21, spans cut at 17|18
    assert "GAATTC" in ctx
    g = [x for x in find_guides("c", ctx) if x.strand == "+" and x.seq == core][0]
    names = [e.name for e in spanning_enzymes(ctx, cut_index(g.start - 1, "+"))]
    assert "EcoRI" in names
    rc = revcomp(ctx)
    gm = [x for x in find_guides("c", rc) if x.strand == "-" and x.seq == core][0]
    assert "EcoRI" in [e.name for e in spanning_enzymes(rc, cut_index(gm.start - 1, "-"))]
    far = "T" * 30 + "GAATTC" + "T" * 60                       # site nowhere near a cut
    assert not spanning_enzymes(far, 80)


def test_digest_edited_allele_loses_only_the_site_across_the_cut():
    amp = "A" * 100 + "GAATTC" + "T" * 100 + "GGCC" + "C" * 90      # one EcoRI, one HaeIII
    opts = {o.enzyme.name: o for o in digest_options(amp, 103)}
    o = opts["EcoRI"]
    assert sum(o.wt) == len(amp) == sum(o.edited)
    assert o.wt == [101, len(amp) - 101] and o.edited == [len(amp)]
    assert "HaeIII" not in opts


def test_primer_design_flanks_cut_and_respects_limits():
    ctx = _rand(1400, 5)
    cut = 700
    pairs = design_primers(ctx, cut)
    assert pairs
    for p in pairs:
        assert p.fwd.end <= cut - 130 + 24 and p.rev.start >= cut + 130 - 1
        assert abs(p.fwd.tm - p.rev.tm) <= 2
        assert abs(tm_nn(p.fwd.seq) - p.fwd.tm) < 1e-9
        assert ctx[p.fwd.start:p.fwd.end] == p.fwd.seq and revcomp(ctx[p.rev.start:p.rev.end]) == p.rev.seq
        assert 260 <= p.amplicon[1] - p.amplicon[0] <= 800


def test_genome_check_flags_repeated_primer_sites():
    ctx = _rand(1400, 5)
    best = design_primers(ctx, 700)[0]
    other = _rand(5000, 9) + ctx[best.fwd.start - 5:best.fwd.end + 5] + _rand(5000, 11)
    pairs = design_primers(ctx, 700, {"a": ctx, "b": other})
    assert pairs
    flagged = design_primers(ctx, 700, {"a": ctx, "b": other}, top=12)
    assert any(any("times in the genome" in w for w in p.warnings) for p in flagged)
    clean = design_primers(ctx, 700, {"a": ctx})
    assert all(c.genome_hits == 1 for p in clean for c in (p.fwd, p.rev))
    assert pairs[0].fwd.seq != best.fwd.seq or pairs[0].warnings == []


def test_gel_svg_is_valid_xml_with_five_lanes():
    amp = "A" * 100 + "GAATTC" + "T" * 100 + "GGCC" + "C" * 90
    svg = gel_svg(len(amp), digest_options(amp, 103)[0])
    root = ET.fromstring(svg)
    assert root.tag.endswith("svg") and svg.count('rx="3" fill="#1d2127"') == 5


def test_parse_locus():
    assert parse_locus("Chr1:1004-1026(+)") == ("Chr1", 1004, 1026, "+")
    try:
        parse_locus("nonsense")
    except ValueError:
        return
    raise AssertionError


def test_cli_require_rflp_and_genotype_end_to_end():
    d = tempfile.mkdtemp()
    tsv, html = os.path.join(d, "g.tsv"), os.path.join(d, "g.html")
    assert main(["--genome", str(DATA), "--region", "chr1:1000-3000", "--require-rflp", "--out", html, "--tsv", tsv]) == 0
    import csv
    rows = list(csv.DictReader(open(tsv), delimiter="\t"))
    assert rows and all(r["digest_enzymes"] for r in rows)
    out, primers = os.path.join(d, "geno.html"), os.path.join(d, "p.tsv")
    assert main(["genotype", "--genome", str(DATA), "--from-tsv", tsv, "--top", "2", "--out", out, "--tsv", primers]) == 0
    page = Path(out).read_text()
    assert "Genotyping assays" in page and "<svg" in page and "Screening design" in page
    assert len(Path(primers).read_text().strip().splitlines()) == 5      # header + 2 guides x 2 primers
    assert main(["genotype", "--genome", str(DATA), "--from-tsv", tsv, "--tiers", "nonexistent", "--out", out]) == 2
