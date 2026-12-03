import gzip
import os
import tempfile

import pytest

from guidelens.fasta import extract_region, parse_region, read_fasta, revcomp
from guidelens.guides import find_guides


def _tmp(text, suffix=".fa", gz=False):
    fd, path = tempfile.mkstemp(suffix=suffix)
    os.close(fd)
    if gz:
        with gzip.open(path, "wt") as fh:
            fh.write(text)
    else:
        with open(path, "w") as fh:
            fh.write(text)
    return path


def test_revcomp():
    assert revcomp("AACGTN") == "NACGTT"
    assert revcomp(revcomp("GATTACA")) == "GATTACA"


def test_read_fasta_handles_wrapping_case_gzip_and_ambiguity_codes():
    text = ">chr1 first record\nacgt\nRYacg\n\n>chr2\nGGGG\n"
    for gz in (False, True):
        path = _tmp(text, ".fa.gz" if gz else ".fa", gz)
        try:
            assert list(read_fasta(path)) == [("chr1", "ACGTNNACG"), ("chr2", "GGGG")]
        finally:
            os.unlink(path)


def test_parse_region_and_errors():
    assert parse_region("Chr1:1,000-2,000") == ("Chr1", 1000, 2000)
    for bad in ("Chr1", "Chr1:5-2", "Chr1:0-10", "Chr1:a-b"):
        with pytest.raises(ValueError):
            parse_region(bad)


def test_extract_region_is_one_based_inclusive_and_checks_bounds():
    path = _tmp(">a\nACGTACGTAC\n")
    try:
        assert extract_region(path, "a", 2, 4) == "CGT"
        with pytest.raises(ValueError, match="past the end"):
            extract_region(path, "a", 5, 20)
        with pytest.raises(ValueError, match="not found"):
            extract_region(path, "zzz", 1, 2)
    finally:
        os.unlink(path)


def test_find_guides_forward_strand_coordinates():
    proto = "GACCTGATCGGATACCTGAC"
    seq = "TTTT" + proto + "TGG" + "ACAC"
    (g,) = [x for x in find_guides("c", seq) if x.strand == "+"]
    assert (g.seq, g.pam, g.start, g.end) == (proto, "TGG", 5, 27)


def test_find_guides_reverse_strand_reads_the_guide_5_to_3_on_that_strand():
    proto = "GACCTGATCGGATACCTGAC"
    seq = "TTTT" + revcomp(proto + "AGG") + "ACAC"
    (g,) = [x for x in find_guides("c", seq) if x.strand == "-"]
    assert (g.seq, g.pam, g.start, g.end) == (proto, "AGG", 5, 27)


def test_find_guides_offset_ids_and_overlapping_sites():
    seq = "A" * 20 + "TGGGG" + "A" * 5
    forward = [g for g in find_guides("c", seq, offset=100) if g.strand == "+"]
    assert [g.start for g in forward] == [101, 102, 103]     # PAMs TGG, GGG, GGG overlap
    assert [g.guide_id for g in find_guides("c", seq)] == [f"g{n:03d}" for n in range(1, len(find_guides("c", seq)) + 1)]


def test_sites_with_n_are_skipped():
    assert find_guides("c", "A" * 10 + "N" + "A" * 9 + "TGG") == []
