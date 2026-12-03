import random
from pathlib import Path

import pytest

from guidelens.fasta import read_fasta, revcomp
from guidelens.guides import Guide, find_guides
from guidelens.offtargets import WEIGHTS, mit_site_score, scan_genome, specificity, summarise

DATA = Path(__file__).resolve().parent.parent / "data" / "example_genome.fa"


def test_published_weights_have_20_positions_and_seed_is_more_sensitive():
    assert len(WEIGHTS) == 20
    assert WEIGHTS[13] == 0.851 and WEIGHTS[19] == 0.583 and WEIGHTS[0] == 0.0
    assert sum(WEIGHTS[10:]) > sum(WEIGHTS[:10])


def test_mit_site_score_known_values():
    assert mit_site_score([]) == 100.0
    assert mit_site_score([19]) == pytest.approx(41.7)                 # 100 * (1 - 0.583)
    assert mit_site_score([0]) == pytest.approx(100.0)                 # distal mismatch is free
    assert mit_site_score([2, 5]) == pytest.approx(3.414, rel=1e-3)    # 0.986*0.605 * 1/4.368 * 1/4
    assert mit_site_score([13]) < mit_site_score([4])
    assert mit_site_score([10, 11]) < mit_site_score([10, 19])         # adjacent mismatches are tolerated less


def test_specificity_formula():
    assert specificity([]) == 100.0
    assert specificity([100.0]) == pytest.approx(50.0)
    assert specificity([37.2]) == pytest.approx(72.9, abs=0.05)


def _brute(chroms, guide_seq, max_mm):
    """Independent search: compare every 23-mer on both strands to the guide directly."""
    found = set()
    for name, seq in chroms:
        for i in range(len(seq) - 22):
            site = seq[i:i + 23]
            if site[21:] == "GG":
                mm = tuple(k for k in range(20) if site[k] != guide_seq[k])
                if len(mm) <= max_mm:
                    found.add((name, i + 1, "+", mm))
            if site[:2] == "CC":
                proto = revcomp(site[3:])
                mm = tuple(k for k in range(20) if proto[k] != guide_seq[k])
                if len(mm) <= max_mm:
                    found.add((name, i + 1, "-", mm))
    return found


def _random_genome(seed, n_chrom=2, length=4000):
    rng = random.Random(seed)
    return [(f"c{c}", "".join(rng.choice("ACGT") for _ in range(length))) for c in range(n_chrom)]


def _plant(chroms, guide_seq, rng, mismatches, strand, pos):
    name, seq = chroms[0]
    site = list(guide_seq)
    for p in mismatches:
        site[p] = rng.choice([b for b in "ACGT" if b != site[p]])
    site = "".join(site) + "TGG"
    if strand == "-":
        site = revcomp(site)
    chroms[0] = (name, seq[:pos] + site + seq[pos + 23:])


def test_scan_matches_a_brute_force_search_on_random_genomes_with_planted_sites():
    rng = random.Random(7)
    expected_sites = {2: 2, 3: 2, 4: 3}      # the 4-mismatch site only appears at the 4-mismatch limit
    for seed, max_mm in ((1, 2), (2, 3), (3, 4)):
        chroms = _random_genome(seed)
        guide_seq = "GACCTGATCGGATACCTGAC"
        _plant(chroms, guide_seq, rng, [3, 9], "+", 300)
        _plant(chroms, guide_seq, rng, [15], "-", 1500)
        _plant(chroms, guide_seq, rng, [1, 6, 12, 18], "-", 2700)
        guide = Guide("g1", guide_seq, "TGG", "c0", 1, 23, "+")
        hits = scan_genome(chroms, [guide], max_mm)
        got = {(h.chrom, h.start, h.strand, h.mismatches) for h in hits}
        assert got == _brute(chroms, guide_seq, max_mm)
        assert len(got) == expected_sites[max_mm]


def test_scan_with_several_guides_and_zero_mismatches():
    chroms = _random_genome(5)
    guides = find_guides("c0", chroms[0][1][500:900], offset=500)[:6]
    hits = scan_genome(chroms, guides, 0)
    for gi, g in enumerate(guides):
        mine = {(h.chrom, h.start, h.strand) for h in hits if h.guide_index == gi}
        assert mine == {(n, s, st) for n, s, st, mm in _brute(chroms, g.seq, 0)}
        assert (g.chrom, g.start, g.strand) in mine


def test_max_mismatches_is_validated():
    with pytest.raises(ValueError):
        scan_genome([], [], 6)


def test_example_genome_finds_the_planted_off_targets_and_the_multi_copy_guide():
    chroms = list(read_fasta(DATA))
    guides = [g for g in find_guides("chr1", chroms[0][1][999:1226], offset=999)
              if g.seq in ("GACCTGATCGGATACCTGAC", "GTCAAGCTAGCTAGGATCCA")]
    assert len(guides) == 2
    hits = scan_genome(chroms, guides, 3)
    unique, multi = summarise(guides, hits, 3)
    assert unique.counts == {0: 0, 1: 1, 2: 1, 3: 0}
    assert unique.specificity == pytest.approx(72.9, abs=0.1)
    assert unique.best[0].chrom == "chr2" and len(unique.best[0].mismatches) == 1
    assert multi.extra_perfect == 1 and multi.specificity <= 50.0


def test_summarise_skips_one_perfect_match_for_target_fasta_unless_told_otherwise():
    chroms = list(read_fasta(DATA))
    seq = "GTCAAGCTAGCTAGGATCCA"
    g = Guide("g1", seq, "AGG", "mytarget", 1, 23, "+", in_genome=False)
    hits = scan_genome(chroms, [g], 1)
    assert summarise([g], hits, 1)[0].extra_perfect == 1           # two copies, one is the target
    assert summarise([g], hits, 1, target_in_genome=False)[0].extra_perfect == 2
