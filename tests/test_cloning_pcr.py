import math, os, tempfile
from pathlib import Path

from guidelens import pcr
from guidelens.cli import main
from guidelens.cloning import PRESETS, custom_vector, design_oligos, check_annealed_duplex
from guidelens.fasta import revcomp

PH = PRESETS["phee401e"]

# --- phase 1: oligos --------------------------------------------------------
def test_phee401e_guide_starting_with_g():
    p = design_oligos("GACCTGATCGGATACCTGAC", PH)
    assert p.forward == "ATTGACCTGATCGGATACCTGAC"
    assert p.reverse == "AAAC" + revcomp("ACCTGATCGGATACCTGAC")
    assert not p.notes


def test_phee401e_first_nt_replaced_by_g_and_noted():
    p = design_oligos("TACCTGATCGGATACCTGAC", PH)
    assert p.inserted == "GACCTGATCGGATACCTGAC"
    assert p.forward.startswith("ATTG") and len(p.forward) == 23 and len(p.reverse) == 23
    assert any("T->G" in n for n in p.notes)


def test_duplex_is_consistent_with_vector_junctions():
    for s in ("TACCTGATCGGATACCTGAC", "GACCTGATCGGATACCTGAC", "CCCTTTGGGAAACCCAAAGG"):
        p = design_oligos(s, PH)
        # reverse strand read 5'->3' of the bottom oligo pairs with N19 and continues into the scaffold GTTT
        assert revcomp(p.reverse) == p.forward[4:] + "GTTT"
        assert check_annealed_duplex(p, PH) == ("ATTG", "AAAC")


def test_bsai_site_in_guide_is_flagged():
    p = design_oligos("GGGTCTCAGGATACCTGACA", PH)
    assert any("BsaI" in n for n in p.notes)


def test_custom_vector_is_marked_unverified_and_add_mode():
    v = custom_vector("CACC", "AAAC", g_mode="add")
    p = design_oligos("ACCTGATCGGATACCTGACT", v)
    assert p.forward == "CACC" + "G" + "ACCTGATCGGATACCTGACT"
    assert p.reverse == "AAAC" + revcomp("GACCTGATCGGATACCTGACT")
    assert any("not verified" in n for n in p.notes)


def test_bad_protospacer_rejected():
    for bad in ("ACGT", "N" * 20):
        try:
            design_oligos(bad, PH)
        except ValueError:
            continue
        raise AssertionError("expected ValueError")


# --- phase 2: Tm and PCR plan ----------------------------------------------
PUBLISHED_DG37 = {  # Biophys J 92:2000 (2006) Table 1, "unified" column
    "TA": -0.58, "AT": -0.88, "AA": -1.00, "CT": -1.28, "GA": -1.30, "GT": -1.44, "CA": -1.45,
    "GG": -1.84, "CG": -2.17, "GC": -2.24}


def test_nn_table_reproduces_published_free_energies():
    for dinuc, dg in PUBLISHED_DG37.items():
        h, s = pcr.NN[dinuc]
        assert abs((h - 310.15 * s / 1000) - dg) < 0.03, dinuc
    for (h, s), dg in ((pcr.INIT_GC, 0.98), (pcr.INIT_AT, 1.03)):
        assert abs((h - 310.15 * s / 1000) - dg) < 0.03
    assert abs(-310.15 * pcr.SYMMETRY_DS / 1000 - 0.43) < 0.01


def test_tm_matches_hand_calculation():
    seq = "CGTTGACCTAGGATCC"  # 16 nt, not self-complementary
    dh = ds = 0.0
    pairs = ["CG", "GT", "TT", "TG", "GA", "AC", "CC", "CT", "TA", "AG", "GG", "GA", "AT", "TC", "CC"]
    assert len(pairs) == len(seq) - 1
    for d in pairs:
        dh += pcr.NN[d][0]; ds += pcr.NN[d][1]
    dh += 0.1 + 0.1; ds += -2.8 - 2.8          # both ends G.C
    ds += 0.368 * 15 * math.log(0.05)
    expect = dh * 1000 / (ds + 1.987 * math.log(500e-9 / 4)) - 273.15
    assert abs(pcr.tm_nn(seq) - expect) < 1e-9
    assert 40 < expect < 60


def test_tm_properties():
    a = "ATGCCTGAGTCAGGATCC"
    assert abs(pcr.tm_nn(a) - pcr.tm_nn(revcomp(a))) < 1e-9
    assert pcr.tm_nn(a, na_mM=100) > pcr.tm_nn(a, na_mM=50)
    assert pcr.tm_nn("GCGCGCGCGCGCGCGCGCGC") > pcr.tm_nn("ATATATATATATATATATAT")
    assert pcr.tm_nn(a + "GCGC") > pcr.tm_nn(a)


def test_q5_plan_follows_neb_rules():
    f, r = "ATGCCTGAGTCAGGATCCAT", "CCTTGAGGCATCAATGCTCA"
    plan = pcr.plan_pcr(f, r, 1500, "q5", "plasmid")
    lowest = min(plan.fwd.tm, plan.rev.tm)
    assert abs(plan.anneal_c - (lowest + 3)) < 1e-9 or plan.anneal_c == 72
    assert plan.extend_s == math.ceil(15 * 1.5)         # 15 s/kb, simple template
    assert plan.cycles == 25 and 25 <= plan.cycles <= 35
    g = pcr.plan_pcr(f, r, 1500, "q5", "genomic")
    assert g.extend_s == 45                               # 30 s/kb


def test_onetaq_extension_is_one_minute_per_kb_and_ta_below_tm():
    f, r = "ATGCCTGAGTCAGGATCCAT", "CCTTGAGGCATCAATGCTCA"
    p = pcr.plan_pcr(f, r, 2000, "onetaq", "plasmid")
    assert p.extend_s == 120 and p.anneal_c < min(p.fwd.tm, p.rev.tm)


def test_tail_is_excluded_from_tm_and_bad_primers_warn():
    core = "ATGCCTGAGTCAGGATCCAT"
    with_tail = "ATTATTGGTCTCT" + core
    a = pcr.analyse_primer("fwd", with_tail, tail=13)
    assert abs(a.tm - pcr.tm_nn(core)) < 1e-9
    weak = pcr.analyse_primer("x", "ATATATATATAAATTTATAT")
    assert any("Tm" in w for w in weak.warnings) and any("GC" in w for w in weak.warnings)
    p = pcr.plan_pcr(core, "TTTTTTTTTTTTTTTTTTTTTT", 500)
    assert any("within 5 C" in w for w in p.warnings)


def test_primer_dimer_heuristic():
    a = "ATGCCTGAGTCAGGATCCAT"
    b = "GGTTCAAGCTTCAATGGATC"     # its 3' end GATC is palindromic and present in a
    plan = pcr.plan_pcr(a, b, 800)
    assert any("primer-dimer" in w for w in plan.warnings)


# --- CLI ---------------------------------------------------------------------
def test_cli_oligos_and_pcr(capsys=None):
    d = tempfile.mkdtemp()
    tsv = os.path.join(d, "order.tsv")
    assert main(["oligos", "--guide", "TACCTGATCGGATACCTGAC", "--tsv", tsv]) == 0
    rows = Path(tsv).read_text().strip().splitlines()
    assert rows[1].split("\t")[2] == "ATTGACCTGATCGGATACCTGAC"
    out = os.path.join(d, "plan.txt")
    assert main(["pcr", "--fwd", "ATGCCTGAGTCAGGATCCAT", "--rev", "CCTTGAGGCATCAATGCTCA",
                 "--amplicon-bp", "900", "--polymerase", "phusion", "--out", out]) == 0
    assert "Programme" in Path(out).read_text()
    assert main(["oligos", "--guide", "TACCTGATCGGATACCTGAC", "--vector", "nope"]) == 2
    assert main(["pcr", "--fwd", "ACGT", "--rev", "ACGT", "--amplicon-bp", "900"]) == 2


def test_cli_oligos_from_guide_tsv():
    d = tempfile.mkdtemp()
    tsv = os.path.join(d, "g.tsv")
    Path(tsv).write_text("tier\tguide_id\tprotospacer\nrecommended\tg1\tGACCTGATCGGATACCTGAC\navoid\tg2\tTACCTGATCGGATACCTGAC\n")
    order = os.path.join(d, "o.tsv")
    assert main(["oligos", "--from-tsv", tsv, "--tsv", order]) == 0
    assert len(Path(order).read_text().strip().splitlines()) == 3   # header + F/R of the one recommended guide
