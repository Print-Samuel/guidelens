from kerf.enzymes import ENZYMES, find_sites

COMP = dict(A="T", T="A", C="G", G="C", R="Y", Y="R", K="M", M="K", S="S", W="W", B="V", V="B", D="H", H="D", N="N")


def test_every_enzyme_is_an_iupac_palindrome():
    assert len(ENZYMES) == 142
    for name, e in ENZYMES.items():
        assert "".join(COMP[c] for c in reversed(e.site)) == e.site, name
        assert 0 <= e.cut <= len(e.site), name


def test_degenerate_sites_are_found():
    assert find_sites("AAGGTACCAA", ENZYMES["BanI"]) == [2]
    assert find_sites("TTGTCGACAA", ENZYMES["AccI"]) == [2]
    assert find_sites("AAGCCTTTTTGGCAA", ENZYMES["BglI"]) == [2]
