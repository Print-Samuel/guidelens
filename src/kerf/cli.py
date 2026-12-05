# Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file.
"""Command line: design and rank SpCas9 guides for a region or sequence of a plant genome."""
from __future__ import annotations

import argparse
import gzip
import zlib
import sys
from typing import List, Optional, Tuple

import csv

from . import __version__
from .cloning import G_MODES, PRESETS, custom_vector, design_oligos, read_guides_tsv
from .vectorscan import TYPE_IIS, predict_products, scan_slot, vector_from_fasta
from .pcr import POLYMERASES, TEMPLATES, format_plan, plan_pcr
from .fasta import extract_region, parse_region, read_fasta, revcomp
from .enzymes import spanning_enzymes
from .genotype import Assay, build_assay, cut_index, parse_locus, write_assay_html
from .guides import Guide, find_guides
from .offtargets import OffTargetSummary, scan_genome, summarise
from .ranking import Thresholds, classify, sort_key
from .report import write_html, write_tsv
from .scoring import PROMOTERS, design_score, gc_fraction


def _log(msg: str) -> None:
    print(msg, file=sys.stderr)


def _explain(exc: Exception) -> str:
    """One-line reason: a file problem names the file and the cause, not a raw errno."""
    if isinstance(exc, FileNotFoundError):
        return f"cannot read '{exc.filename}': the file does not exist"
    if isinstance(exc, IsADirectoryError):
        return f"cannot read '{exc.filename}': it is a folder, not a FASTA file"
    if isinstance(exc, PermissionError):
        return f"cannot read '{exc.filename}': permission denied"
    if isinstance(exc, UnicodeDecodeError):
        return "the file is not a text FASTA (it contains binary data or an unsupported encoding)"
    if isinstance(exc, (gzip.BadGzipFile, EOFError, zlib.error)):
        return "the file is not a valid gzip file (or it is truncated)"
    return str(exc)


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="kerf", description="Design and rank SpCas9 guides with explainable rules.")
    p.add_argument("--genome", help="genome FASTA (.gz allowed); needed for --region and for the off-target search")
    src = p.add_mutually_exclusive_group(required=True)
    src.add_argument("--region", help="NAME:START-END in the genome, 1-based inclusive (e.g. Chr1:1000-2000)")
    src.add_argument("--target", help="FASTA with the sequence(s) to design guides for")
    p.add_argument("--target-not-in-genome", action="store_true",
                   help="with --target: count every perfect genome match as an off-target (default assumes the target is part of the genome)")
    p.add_argument("--max-mismatches", type=int, default=3, help="off-target search limit, 0-5 (default 3)")
    p.add_argument("--promoter", choices=PROMOTERS, default="u6", help="promoter that drives the guide (default u6)")
    p.add_argument("--max-scan", type=int, default=500, help="search the genome for at most this many best-designed guides (default 500)")
    p.add_argument("--require-rflp", action="store_true",
                   help="keep only guides whose cut can be genotyped by PCR + restriction digest")
    p.add_argument("--top", type=int, default=0, help="only report the best N guides (default all)")
    p.add_argument("--out", default="guides.html", help="HTML report path (default guides.html)")
    p.add_argument("--tsv", help="also write a TSV table")
    p.add_argument("--version", action="version", version=f"kerf {__version__}")
    return p


def _collect(args) -> List[Guide]:
    guides: List[Guide] = []
    context = {}
    if args.region:
        name, start, end = parse_region(args.region)
        seq = extract_region(args.genome, name, start, end)
        guides = find_guides(name, seq, offset=start - 1, in_genome=True)
        context[name] = (seq, start - 1)
    else:
        for name, seq in read_fasta(args.target):
            guides += find_guides(name, seq, in_genome=False)
            context[name] = (seq, 0)
        for n, g in enumerate(guides, 1):
            g.guide_id = f"g{n:03d}"
    for g in guides:
        seq, off = context[g.chrom]
        g.rflp = sorted(e.name for e in spanning_enzymes(seq, cut_index(g.start - 1 - off, g.strand)))
    for g in guides:
        g.gc = gc_fraction(g.seq)
        g.design_score, g.reasons, g.flags = design_score(g.seq, args.promoter)
    return guides


def run(args) -> int:
    if args.region and not args.genome:
        _log("error: --region needs --genome")
        return 2
    if args.top < 0:
        _log("error: --top must be 0 (all guides) or a positive number")
        return 2
    if not 0 <= args.max_mismatches <= 5:
        _log("error: --max-mismatches must be between 0 and 5")
        return 2
    try:
        guides = _collect(args)
    except (ValueError, OSError) as exc:
        _log(f"error: {_explain(exc)}")
        return 2
    if not guides:
        _log("error: no guides found: the target needs at least 23 nt of A/C/G/T containing an NGG PAM (it may be empty, too short, or made of N)")
        return 2
    _log(f"{len(guides)} candidate guides (20 nt + NGG, both strands)")

    summaries: List[Optional[OffTargetSummary]] = [None] * len(guides)
    meta = {"promoter": args.promoter}
    if args.genome:
        order = sorted(range(len(guides)), key=lambda i: (-guides[i].design_score, guides[i].start))
        scan_idx = sorted(order[: args.max_scan])
        if len(scan_idx) < len(guides):
            _log(f"searching the genome for the {len(scan_idx)} best-designed guides (--max-scan)")
        scan_guides = [guides[i] for i in scan_idx]
        _log("scanning the genome (reads the whole file once)...")
        try:
            hits = scan_genome(read_fasta(args.genome), scan_guides, args.max_mismatches)
        except (ValueError, OSError) as exc:
            _log(f"error: {_explain(exc)}")
            return 2
        for i, s in zip(scan_idx, summarise(scan_guides, hits, args.max_mismatches,
                                              target_in_genome=not args.target_not_in_genome)):
            summaries[i] = s
        meta["off-target limit"] = f"{args.max_mismatches} mismatches"
        keep = set(scan_idx)
        pairs = [(g, s) for i, (g, s) in enumerate(zip(guides, summaries)) if i in keep]
    else:
        _log("no --genome given: skipping the off-target search (design rules only)")
        meta["off-targets"] = "not searched"
        pairs = list(zip(guides, summaries))

    t = Thresholds()
    rows: List[Tuple[Guide, Optional[OffTargetSummary], str]] = [(g, s, classify(g, s, t)) for g, s in pairs]
    if args.require_rflp:
        rows = [r for r in rows if r[0].rflp]
        if not rows:
            _log("error: no guide has a restriction site across its cut")
            return 2
    rows.sort(key=lambda r: sort_key(*r))
    if args.top:
        rows = rows[: args.top]
    write_html(rows, args.out, meta)
    if args.tsv:
        write_tsv(rows, args.tsv)
    tiers = {k: sum(1 for r in rows if r[2] == k) for k in ("recommended", "usable", "avoid")}
    _log(f"wrote {args.out}: {tiers['recommended']} recommended, {tiers['usable']} usable, {tiers['avoid']} avoid")
    return 0


def _sub_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="kerf")
    sub = p.add_subparsers(dest="cmd", required=True)
    o = sub.add_parser("oligos", help="oligos to order for a guide, with the overhangs of a cloning vector")
    g = o.add_mutually_exclusive_group(required=True)
    g.add_argument("--guide", help="20-nt protospacer (no PAM)")
    g.add_argument("--from-tsv", help="TSV written by kerf --tsv; uses the recommended guides")
    o.add_argument("--top", type=int, default=0, help="with --from-tsv: only the first N guides")
    o.add_argument("--vector", default="phee401e", help="preset name (phee401e) or 'custom'")
    o.add_argument("--vector-fasta", help="read the overhangs from your vector's FASTA instead of using a preset")
    o.add_argument("--enzyme", choices=sorted(TYPE_IIS), default="BsaI", help="with --vector-fasta (default BsaI)")
    o.add_argument("--record", default="", help="with --vector-fasta: record name if the file has several")
    o.add_argument("--fwd-tail", help="custom vector: 5' tail of the forward oligo")
    o.add_argument("--rev-tail", help="custom vector: 5' tail of the reverse oligo")
    o.add_argument("--rev-skips-first", action="store_true", help="custom vector: reverse oligo omits the complement of nt 1")
    o.add_argument("--g-mode", choices=G_MODES, default="none", help="custom vector: how to get a 5' G (default none)")
    o.add_argument("--tsv", help="write an order sheet (TSV)")
    t = sub.add_parser("genotype", help="primers, digest enzyme, simulated gel and PCR programme to genotype each edit")
    t.add_argument("--genome", required=True, help="genome FASTA (.gz allowed)")
    t.add_argument("--from-tsv", required=True, help="TSV written by kerf --tsv")
    t.add_argument("--top", type=int, default=3, help="number of guides (default 3)")
    t.add_argument("--tiers", default="recommended", help="comma list of tiers to use (default recommended)")
    t.add_argument("--polymerase", choices=sorted(POLYMERASES), default="onetaq")
    t.add_argument("--out", default="genotyping.html")
    t.add_argument("--tsv", help="primer order sheet (TSV)")
    v = sub.add_parser("vector", help="read the Golden Gate slot of a vector FASTA: sites, overhangs, problems")
    v.add_argument("--fasta", required=True)
    v.add_argument("--enzyme", choices=sorted(TYPE_IIS), default="BsaI")
    v.add_argument("--record", default="")
    i = sub.add_parser("ispcr", help="predict the product size of a primer pair on one or more circular plasmids")
    i.add_argument("--fasta", required=True, help="FASTA with one or more plasmids")
    i.add_argument("--fwd", required=True)
    i.add_argument("--rev", required=True)
    i.add_argument("--min-match", type=int, default=18, help="3' nt that must match exactly (default 18)")
    c = sub.add_parser("pcr", help="annealing temperature, extension time and cycles for a primer pair")
    c.add_argument("--fwd", required=True)
    c.add_argument("--rev", required=True)
    c.add_argument("--amplicon-bp", type=int, required=True)
    c.add_argument("--polymerase", choices=sorted(POLYMERASES), default="q5")
    c.add_argument("--template", choices=TEMPLATES, default="plasmid")
    c.add_argument("--fwd-tail", type=int, default=0, help="5' nt of --fwd that do not anneal (e.g. enzyme site)")
    c.add_argument("--rev-tail", type=int, default=0, help="5' nt of --rev that do not anneal")
    c.add_argument("--na-mM", type=float, default=50.0)
    c.add_argument("--primer-nM", type=float, default=500.0)
    c.add_argument("--out", help="also write the plan to this text file")
    return p


def _run_oligos(a) -> int:
    try:
        if a.vector_fasta:
            vec, _ = vector_from_fasta(a.vector_fasta, a.enzyme, a.record)
        elif a.vector == "custom":
            if a.fwd_tail is None or a.rev_tail is None:
                raise ValueError("--vector custom needs --fwd-tail and --rev-tail")
            vec = custom_vector(a.fwd_tail, a.rev_tail, a.rev_skips_first, a.g_mode)
        elif a.vector in PRESETS:
            vec = PRESETS[a.vector]
        else:
            raise ValueError(f"unknown vector {a.vector!r}; presets: {', '.join(PRESETS)} or custom")
        guides = [("guide", a.guide)] if a.guide else read_guides_tsv(a.from_tsv, top=a.top)
        if not guides:
            raise ValueError("no guides to design oligos for")
        pairs = [design_oligos(seq, vec, gid) for gid, seq in guides]
    except (ValueError, OSError, KeyError) as exc:
        _log(f"error: {_explain(exc)}")
        return 2
    print(f"vector: {vec.name} | enzyme: {vec.enzyme} | verified: {'yes' if vec.verified else 'NO'}")
    print(f"source: {vec.source}")
    for p in pairs:
        print(f"\n{p.guide_id}  protospacer {p.protospacer}")
        print(f"  forward 5'-{p.forward}-3'  ({len(p.forward)} nt)")
        print(f"  reverse 5'-{p.reverse}-3'  ({len(p.reverse)} nt)")
        for n in p.notes:
            print(f"  note: {n}")
    if a.tsv:
        with open(a.tsv, "w", newline="") as fh:
            w = csv.writer(fh, delimiter="\t")
            w.writerow(["guide_id", "oligo", "sequence_5to3", "length"])
            for p in pairs:
                w.writerow([p.guide_id, f"{p.guide_id}_F", p.forward, len(p.forward)])
                w.writerow([p.guide_id, f"{p.guide_id}_R", p.reverse, len(p.reverse)])
        _log(f"wrote order sheet {a.tsv}")
    return 0


def _run_genotype(a) -> int:
    import csv as _csv
    try:
        tiers = set(a.tiers.split(","))
        with open(a.from_tsv, newline="") as fh:
            rows = [r for r in _csv.DictReader(fh, delimiter="\t") if r.get("tier") in tiers and r.get("digest_enzymes", "x") != ""]
        # prefer guides that can be genotyped by digestion, keep the file's ranking inside each group
        rows.sort(key=lambda r: 0 if r.get("digest_enzymes") else 1)
        rows = rows[: a.top]
        if not rows:
            raise ValueError("no guides in the requested tiers with a digest enzyme (run kerf with --tsv, tiers: " + a.tiers + ")")
        chroms = dict(read_fasta(a.genome))
        assays: List[Assay] = []
        for r in rows:
            chrom, start, end, strand = parse_locus(r["locus"])
            if chrom not in chroms:
                raise ValueError(f"{chrom} not in {a.genome}")
            lo = max(1, start - 500)
            hi = min(len(chroms[chrom]), end + 500)
            ctx = chroms[chrom][lo - 1:hi]
            assays.append(build_assay(r["guide_id"], r["protospacer"], r["locus"], ctx, lo, chroms, a.polymerase))
    except (ValueError, OSError, KeyError) as exc:
        _log(f"error: {_explain(exc)}")
        return 2
    write_assay_html(assays, a.out)
    for x in assays:
        enz = x.chosen.enzyme.name if x.chosen else "none (use sequencing)"
        print(f"{x.guide_id}: amplicon {len(x.amplicon_seq)} bp, enzyme {enz}")
        print(f"  fwd 5'-{x.pair.fwd.seq}-3'  rev 5'-{x.pair.rev.seq}-3'  anneal {x.pcr.anneal_c:.0f} C")
    if a.tsv:
        with open(a.tsv, "w", newline="") as fh:
            w = _csv.writer(fh, delimiter="\t")
            w.writerow(["guide_id", "oligo", "sequence_5to3", "length"])
            for x in assays:
                w.writerow([x.guide_id, f"{x.guide_id}_geno_F", x.pair.fwd.seq, len(x.pair.fwd.seq)])
                w.writerow([x.guide_id, f"{x.guide_id}_geno_R", x.pair.rev.seq, len(x.pair.rev.seq)])
    _log(f"wrote {a.out}")
    return 0


def _run_vector(a) -> int:
    try:
        recs = [r for r in read_fasta(a.fasta) if not a.record or r[0] == a.record]
        if not recs:
            raise ValueError("no matching record")
    except (ValueError, OSError) as exc:
        _log(f"error: {_explain(exc)}")
        return 2
    code = 0
    for name, seq in recs:
        rep = scan_slot(seq, a.enzyme)
        print(f"{name}: {rep.length} bp, enzyme {a.enzyme} ({TYPE_IIS[a.enzyme][0]})")
        print(f"  sites: + strand {[p + 1 for p in rep.forward_sites]}, - strand {[p + 1 for p in rep.reverse_sites]}")
        if rep.left_overhang:
            print(f"  overhangs (top-strand reading): left {rep.left_overhang}, right {rep.right_overhang}; piece released {rep.removed_bp} bp")
        if rep.ok:
            fwd, rev = ("5'-" + rep.left_overhang[:-1] + "G" + "N" * 19 + "-3'" if rep.left_overhang.endswith("G")
                        else "5'-" + rep.left_overhang + "N" * 20 + "-3'"), None
            print(f"  oligo pattern: forward {fwd}; reverse 5'-{revcomp(rep.right_overhang)}-rc(N)-3'")
        for pr in rep.problems:
            print(f"  PROBLEM: {pr}")
            code = 1
    return code


def _run_ispcr(a) -> int:
    try:
        recs = list(read_fasta(a.fasta))
        if not recs:
            raise ValueError("no sequence in file")
        for p in (a.fwd, a.rev):
            if set(p.upper()) - set("ACGT"):
                raise ValueError("primers must contain only A, C, G, T")
            if len(p) < 10:
                raise ValueError("primers must be at least 10 nt long")
        if a.min_match < 5:
            raise ValueError("--min-match must be at least 5")
    except (ValueError, OSError) as exc:
        _log(f"error: {_explain(exc)}")
        return 2
    for name, seq in recs:
        prods = predict_products(seq, a.fwd, a.rev, a.min_match)
        txt = ", ".join(f"{size} bp ({st + 1}-{(en if en else len(seq))})" for st, en, size in prods) or "no product"
        print(f"{name} ({len(seq)} bp): {txt}")
    return 0


def _run_pcr(a) -> int:
    try:
        plan = plan_pcr(a.fwd, a.rev, a.amplicon_bp, a.polymerase, a.template, a.fwd_tail, a.rev_tail,
                        a.na_mM, a.primer_nM)
    except ValueError as exc:
        _log(f"error: {_explain(exc)}")
        return 2
    text = format_plan(plan)
    print(text)
    if a.out:
        with open(a.out, "w") as fh:
            fh.write(text + "\n")
    return 0


def main(argv: Optional[List[str]] = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if args and args[0] in ("oligos", "pcr", "genotype", "vector", "ispcr"):
        a = _sub_parser().parse_args(args)
        return {"oligos": _run_oligos, "pcr": _run_pcr, "genotype": _run_genotype,
                "vector": _run_vector, "ispcr": _run_ispcr}[a.cmd](a)
    return run(build_parser().parse_args(args))


if __name__ == "__main__":
    sys.exit(main())
