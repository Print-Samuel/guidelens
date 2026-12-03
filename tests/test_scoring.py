import pytest

from guidelens.ranking import Thresholds, classify, explain
from guidelens.guides import Guide
from guidelens.offtargets import OffTargetSummary
from guidelens.scoring import design_score, gc_fraction, has_hairpin

GOOD = "GACCTGATCGGATACCTGAC"   # 55% GC, starts with G, no runs, no hairpin


def test_a_clean_guide_scores_100_with_no_reasons():
    assert design_score(GOOD) == (100, [], [])
    assert gc_fraction("GGGGCCCCAAAATTTTAAAA") == 0.4


def test_each_rule_deducts_what_it_says_and_explains_itself():
    score, reasons, flags = design_score("GAAAATTTTGATTAGATTAA")     # TTTT, low GC
    assert "pol3_terminator" in flags and "gc_extreme" in flags
    assert score == 100 - 25 - 40
    assert any("TTTT" in r for r in reasons) and any("GC content" in r for r in reasons)


def test_promoter_choice_changes_the_rules():
    seq = "AACCTGATCGGATACCTGAC"                      # no 5' G
    assert design_score(seq, "u6")[0] == 90
    assert design_score(seq, "u3")[0] == 100
    assert design_score(seq, "none")[0] == 100
    tttt = "GACCTGATTTTGATACCTGA"
    assert "pol3_terminator" not in design_score(tttt, "none")[2]
    with pytest.raises(ValueError):
        design_score(GOOD, "t7")


def test_gggg_and_hairpin_rules():
    assert design_score("GACCTGGGGGATACCTGACA")[0] < 100
    assert has_hairpin("GCATGAAAACATGCCCCCCC")          # GCATG ... CATGC, loop of 4
    assert not has_hairpin(GOOD)


def _g(score, flags=()):
    return Guide("g1", GOOD, "TGG", "c", 1, 23, "+", True, 0.5, score, [], list(flags))


def _s(spec, extra=0):
    return OffTargetSummary(counts={0: extra}, specificity=spec, extra_perfect=extra)


def test_classification_tiers():
    t = Thresholds()
    assert classify(_g(100), _s(95)) == "recommended"
    assert classify(_g(100), _s(70)) == "usable"
    assert classify(_g(70), _s(95)) == "usable"
    assert classify(_g(100), _s(40)) == "avoid"
    assert classify(_g(100), _s(95, extra=1)) == "avoid"
    assert classify(_g(50), _s(95)) == "avoid"
    assert classify(_g(100, ["pol3_terminator"]), _s(95)) == "avoid"
    assert classify(_g(100), None) == "recommended"           # no genome: design rules only
    assert classify(_g(70), None) == "usable"
    assert any("multi-copy" in x for x in explain(_g(100), _s(95, extra=1)))
