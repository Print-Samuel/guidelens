import os, random, tempfile
from pathlib import Path

from guidelens.cli import main
from guidelens.cloning import PRESETS, design_oligos
from guidelens.fasta import revcomp
from guidelens.vectorscan import TYPE_IIS, predict_products, scan_slot, vector_from_sequence


def _rand(n, seed, avoid=("GGTCTC", "GAGACC", "CGTCTC", "GAGACG", "GAAGAC", "GTCTTC")):
    r = random.Random(seed)
    while True:
        s = "".join(r.choice("ACGT") for _ in range(n))
        if not any(a in s for a in avoid):
            return s


def _vector(left="ATTG", right="GTTT", enzyme="BsaI", filler=300, seed=1):
    motif, c1, c2 = TYPE_IIS[enzyme]
    # outward-pointing sites: reverse site on the left of the slot, forward site on the right
    spacer = "C"
    left_part = _rand(500, seed) + left + "A" * (c1 - 1 + 1) + revcomp(motif)
    if c2 - c1 != 4:
        raise AssertionError
    right_part = motif + "A" * c1 + right + _rand(500, seed + 1)
    return left_part[:-len(motif)] + revcomp(motif) + _rand(filler, seed + 2) + right_part


def test_reads_overhangs_from_a_bsai_vector_and_matches_the_published_phee401e_protocol():
    seq = _vector("ATTG", "GTTT")
    rep = scan_slot(seq, "BsaI")
    assert rep.ok and (rep.left_overhang, rep.right_overhang) == ("ATTG", "GTTT")
    vec, _ = vector_from_sequence(seq)
    ref = PRESETS["phee401e"]
    assert (vec.fwd_tail, vec.rev_tail, vec.rev_skips_first, vec.g_mode) == (ref.fwd_tail, ref.rev_tail, ref.rev_skips_first, ref.g_mode)
    g = "TACCTGATCGGATACCTGAC"
    a, b = design_oligos(g, vec), design_oligos(g, ref)
    assert (a.forward, a.reverse) == (b.forward, b.reverse)


def test_other_enzymes_and_non_g_overhang():
    for enz in ("BsmBI", "BsaI"):
        seq = _vector("CACC", "AAAC", enzyme=enz, seed=7)
        rep = scan_slot(seq, enz)
        assert rep.ok and (rep.left_overhang, rep.right_overhang) == ("CACC", "AAAC"), enz
    vec, _ = vector_from_sequence(_vector("CACC", "AAAC"))
    assert vec.fwd_tail == "CACC" and vec.g_mode == "none" and not vec.rev_skips_first and vec.rev_tail == "GTTT"


def test_extra_site_and_finished_clone_are_reported():
    seq = _vector()
    extra = seq[:200] + "GGTCTC" + seq[206:]
    rep = scan_slot(extra, "BsaI")
    assert rep.problems and "found 3" in rep.problems[0]
    done = _rand(2000, 3)
    rep2 = scan_slot(done, "BsaI")
    assert rep2.problems and "already used" in rep2.problems[0] and not rep2.ok
    try:
        vector_from_sequence(done)
    except ValueError:
        pass
    else:
        raise AssertionError


def test_inward_pointing_sites_are_rejected():
    motif = "GGTCTC"
    seq = _rand(400, 1) + motif + "A" + "ATTG" + _rand(200, 2) + revcomp(motif) + _rand(400, 3)
    assert any("outward" in p for p in scan_slot(seq, "BsaI").problems)


def test_site_wrapping_around_the_circular_origin_is_found():
    seq = _vector()
    k = seq.index("GGTCTC")
    rot = seq[k + 3:] + seq[:k + 3]            # the site now straddles the start of the sequence
    assert scan_slot(rot, "BsaI").ok


def test_predicted_pcr_product_sizes_on_circular_plasmids():
    plas = _rand(3000, 9)
    f, r = plas[500:524], revcomp(plas[1100:1124])
    prods = predict_products(plas, "GATC" + f, "TTAA" + r)          # 5' tails do not need to match
    assert [p[2] for p in prods] == [1124 - 500 + 8]
    assert predict_products(plas, f, r)[0][2] == 1124 - 500
    # across the origin
    rot = plas[2000:] + plas[:2000]
    assert predict_products(rot, f, r)[0][2] == 1124 - 500
    assert predict_products(_rand(3000, 10), f, r) == []


def test_cli_vector_ispcr_and_oligos_from_fasta():
    d = tempfile.mkdtemp()
    fa = os.path.join(d, "v.fa")
    seq = _vector()
    Path(fa).write_text(">myvec\n" + "\n".join(seq[i:i + 80] for i in range(0, len(seq), 80)) + "\n")
    assert main(["vector", "--fasta", fa]) == 0
    assert main(["oligos", "--guide", "TACCTGATCGGATACCTGAC", "--vector-fasta", fa]) == 0
    done = os.path.join(d, "d.fa")
    Path(done).write_text(">done\n" + _rand(1000, 5) + "\n")
    assert main(["vector", "--fasta", done]) == 1
    f = seq[100:122]
    assert main(["ispcr", "--fasta", fa, "--fwd", f, "--rev", revcomp(seq[600:622])]) == 0
    assert main(["ispcr", "--fasta", fa, "--fwd", "ACGTN", "--rev", "ACGT"]) == 2
