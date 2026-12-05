# Kerf

**Transparent CRISPR/Cas9 guide design for plants, from the guide to the bench.** Give it a gene (by name, or as a sequence) and it ranks every SpCas9 guide with the reasons written next to each score, builds the oligos for your vector, plans the Golden Gate cloning in *E. coli*, checks the colony PCR, and shows the expected gel. It runs in your browser (one HTML file, nothing is uploaded) and as a Python command line (standard library only).

> Kerf was called guidelens until v0.4.2.

It is an educational and portfolio project. It is not a replacement for established tools such as CRISPOR or CHOPCHOP: check any shortlisted guide with one of them before ordering oligos. Every recommendation in the page is tagged by origin: copied from a manufacturer's protocol, from a paper, a rule of thumb, or not verified.

## Contents

1. [Quick start](#quick-start)
2. [Try it with synthetic examples](#try-it-with-synthetic-examples)
3. [What the web page does](#what-the-web-page-does)
4. [Command line](#command-line)
5. [How guides are ranked](#how-guides-are-ranked)
6. [What is verified and what is not](#what-is-verified-and-what-is-not)
7. [Feedback and authorship](#feedback-bugs-and-authorship) · [What it does not do](#what-it-does-not-do) · [Roadmap](#roadmap) · [Changelog](CHANGELOG.md) · [Licence](#licence)

## Quick start

**In the browser (no install).** Open `docs/index.html`, or host the `docs/` folder with GitHub Pages (Settings → Pages → branch `main`, folder `/docs`). Press *Load a worked example* in the Guides tab to see everything working.

**On the command line** (Python 3.9+):

```bash
git clone https://github.com/Print-Samuel/kerf.git
cd kerf
pip install -e ".[dev]"
pytest -q
kerf --genome data/example_genome.fa --region chr1:1000-1226 --out guides.html --tsv guides.tsv
```

Open `guides.html` in a browser. The example genome is synthetic (random sequence with a few planted near-copies of a guide), so you can see what the off-target search finds.

## Try it with synthetic examples

All the example data is invented: no real lab, plasmid or organism is behind it, so you can use it in screenshots and demos freely.

| What | Where | In the page |
|---|---|---|
| Example genome: two random chromosomes, 4.2 kb | `data/example_genome.fa` | Guides tab → *Load a worked example* |
| Example vector: an invented 2 kb plasmid with a BsaI guide slot (overhangs ATTG / GTTT) | `examples/vector_synthetic.fa` | Guides tab → vector *Read from my vector FASTA* → *Load a synthetic vector* |
| Example primers: `oDEMO_001`…`004` (two pairs that really anneal on the example genome) plus the public M13F | `examples/oligos_synthetic.csv` | Primers tab → *Load a small example* |
| PCR lab: `oDEMO_001` + `oDEMO_002`, a 577 bp product on the example genome | built in | PCR lab → *Load a synthetic example* |
| Gel: three invented lanes | built in | Gel simulator → *Load a synthetic example* |

A test (`test_no_lab_identifiers_in_repo`) fails if any identifier from a private lab notebook ever lands in the repository.

## What the web page does

`docs/index.html` is a single self-contained page (English and Spanish, light and dark). It runs `web/kerf_core.js`, a line-by-line port of the Python package; `tests/test_web_parity.py` (needs Node) checks that both give the same guides, scores, specificities, enzymes, primers, PCR programmes and vector overhangs. After editing the JavaScript or the template, rebuild with `python web/build.py`.

| Tab | What it gives you |
|---|---|
| **Guides** | Every SpCas9 guide (20 nt + NGG, both strands) with design score, off-target specificity and a tier, a locus map, and the cut position inside the CDS. **Gene search by name** through Ensembl: *Arabidopsis* and other plants (Ensembl Plants), and the reference strains of *E. coli* K-12 MG1655 and *Agrobacterium* C58 (Ensembl Bacteria; write `ecoli` or `agrobacterium` in the Species box). |
| **Insert & cloning** | Golden Gate oligos and primers for 14 Type IIS enzymes, NEB amounts and programmes, a simulated clone with colony-PCR bands and a diagnostic digest, GenBank export, knock-in and two-guide deletion planning, and two guides in one vector (four-primer PCR on pCBC-DT1T2). |
| **Primers & stock** | Import your own primer list (CSV/TSV/FASTA), match it to a sequence, list what is missing, universal sequencing primers. |
| **PCR lab** | Annealing, extension and cycles from template copies, GC advice. A stage selector (Arabidopsis plant, purified plasmid, *E. coli* colony, *Agrobacterium* colony) and an **editable thermocycler** whose every value gets a verdict against the manufacturer's table (Q5, Phusion, OneTaq). In silico PCR with mismatches on the loaded genome. |
| **Gel simulator** | Where your bands run next to 10 markers (GeneRuler, Invitrogen, NEB, Promega) at 0.8–3 % agarose. The genotyping assay, colony PCR and deletion plan each have a *View on gel* button. |
| **Route** | The workflow checklist: *E. coli* cloning, then *Agrobacterium*, then plant transformation. |
| **Projects & report** | Projects saved in your own browser (no account, no server; JSON backup), and a printable editing report with guides, oligos, programmes, genotyping primers, digest and expected gel. |

Genome work (reading the FASTA, the off-target scan, primer checks) runs in a Web Worker so the page stays responsive. A whole plant genome (about 120 MB for *Arabidopsis*) is held in memory, so large genomes are slow in the browser and have not been timed; the command line is the better choice for those. The features gel links, report, projects, multiplex and in silico PCR exist only in the web page, not in the CLI. `DOMINIO.md` explains how to put the page on a short domain; `GUIA.md` is a guide in Spanish.

## Command line

### Use it on a real genome

```bash
# a gene region, with an off-target search over the whole genome
kerf --genome Arabidopsis_thaliana.TAIR10.dna.toplevel.fa.gz --region 5:24800000-24805000 --out ful.html

# a sequence you already have (assumed to be part of the genome)
kerf --genome genome.fa.gz --target my_gene.fa --out guides.html --tsv guides.tsv

# design rules only, no genome needed
kerf --target my_gene.fa --out guides.html
```

Sequence names must match the first word of the FASTA header (for example `Chr1` in TAIR files,
`1` in Ensembl Plants files). Gene coordinates come from TAIR, Araport or Ensembl Plants.

Options: `--max-mismatches 0-5` (default 3), `--promoter u6|u3|none` (default `u6`), `--max-scan N` (search
the genome for the N best-designed guides, default 500), `--top N`, `--target-not-in-genome`.

### From guide to bench: oligos and PCR conditions

```
kerf oligos --from-tsv guides.tsv --top 3 --vector phee401e --tsv order_sheet.tsv
kerf pcr --fwd ATGCC... --rev CCTTG... --amplicon-bp 900 --polymerase q5 --template plasmid
```

`oligos` writes the forward and reverse oligo to order for each recommended guide. The only vector
preset is **pHEE401E** (BsaI, Golden Gate): forward `ATT`+G+N19, reverse `AAAC`+reverse complement of the 19 nt,
with the first protospacer base changed to G as in Bio-protocol prep2280 (Wang et al. 2015). When that
change creates a mismatch with the genome at position 1, the tool says so. Other vectors: `--vector custom
--fwd-tail ... --rev-tail ...`; the output is then marked as unverified, because kerf does not guess overhangs.

`pcr` takes a primer pair and returns Tm (SantaLucia 1998 nearest-neighbour), annealing temperature,
extension time and cycle number for **Q5**, **Phusion** (NEB guideline values) or **OneTaq**, following
NEB's published PCR guidelines (Tm 50-72 C, pair within 5 C, 20-40 nt, 40-60% GC; Q5/Phusion annealing =
lowest Tm + 3 C; 15 s/kb for simple and 30 s/kb for complex templates; OneTaq 1 min/kb). Use `--fwd-tail N`
for 5' nucleotides that do not anneal (enzyme sites), which are left out of the Tm. This also covers building
a second guide by PCR with BsaI-site primers.

Limits: Mg2+ and dNTPs are not in the Tm model, so values can differ by a few degrees from the NEB Tm calculator;
cycle number is chosen by template type, not optimised; final extension is not set; the Golden Gate cycling
programme and oligo annealing programme are not given because they were not verified; pDe-CAS9/pEn-Chimera
overhangs are not included for the same reason. These are starting points for a lab, not validated protocols.

### Genotype the edit with a digest (the part other guide tools leave to you)

Cas9 cuts 3 bp from the PAM, and the repair usually adds or removes a few bases. If a restriction site lies
across that cut, the edited allele loses it, so PCR + digestion tells wild type, heterozygous and edited plants
apart on a gel, with no sequencing and no T7E1 assay. kerf uses this in three places:

```
kerf --genome TAIR10.fa --region Chr1:1000-3000 --tsv guides.tsv      # new column: digest_enzymes
kerf --genome TAIR10.fa --region Chr1:1000-3000 --require-rflp ...    # only guides you can genotype by digest
kerf genotype --genome TAIR10.fa --from-tsv guides.tsv --top 3 --out genotyping.html --tsv primers.tsv
```

`genotype` writes one card per guide: flanking primers (Tm 60 +/- 3 C, 20-24 nt, 40-60% GC, checked for exact copies
of the primer and of its 3' 16-mer in the genome), the best enzyme (fewest sites in the amplicon, no tiny or
merging fragments), expected fragment sizes for wild type and edited alleles, a **simulated gel** (wild type, het,
edited) and the PCR programme from `kerf pcr`. The enzyme list has 142 enzymes with palindromic (or interrupted-palindromic) recognition sites from NEB's table,
degenerate sites such as BanI GGYRCC included. Tests check that every site equals its own reverse complement (which is what makes a top-strand search find all sites) and, where Biopython is installed, that all 142 sites and cut positions, and the 14 Type IIS sites and cut offsets, agree with the REBASE data bundled in Biopython (all of them do).

Limits: the gel is a simulation (log scale, illustrative marker); indels that keep or recreate the site, and large
deletions that remove a primer, give other patterns; the primer check finds exact copies only, not mismatched
binding sites, and does not run an in-silico PCR over the genome; the screen does not replace sequencing of
the plants you keep. Not tested yet on a real *Arabidopsis* gene or at the bench.

### Use your own vector: read the cloning slot from its sequence

Export your vector as FASTA (for example from Benchling) and let kerf read it, instead of trusting a preset:

```
kerf vector --fasta my_vector.fa --enzyme BsaI
kerf oligos --guide GACCTGATCGGATACCTGAC --vector-fasta my_vector.fa
kerf ispcr  --fasta my_vector.fa --fwd PRIMER --rev PRIMER
```

The web page also covers 14 Type IIS enzymes (BsaI, BsmBI, BbsI, SapI, PaqCI, BspMI, BsmAI, BtgZI, BsmFI and the isoschizomers Eco31I, Esp3I, BpiI, BspQI, AarI), with 3-nt or 4-nt overhangs as appropriate; the programmes for BsaI, BsmBI, BbsI, Esp3I, SapI, BspQI and PaqCI follow NEB's Golden Gate guidelines (NEBridge Ligase Master Mix, M1100; PaqCI also needs its activator), and the others are adapted and marked unverified. Genotyping digests show an incubation temperature taken from NEB's list of enzymes whose optimum is not 37 °C (e.g. BstNI 60 °C, TaqI 65 °C, SwaI 25 °C); enzymes not on that list default to 37 °C.

`vector` (command line) finds the BsaI (GGTCTC), BsmBI (CGTCTC) or BbsI (GAAGAC) sites (cut patterns as published by NEB: 1/5, 1/5 and 2/6),
reads the two 4-nt overhangs they leave, and warns if the enzyme cuts anywhere else in the plasmid (extra sites would cut
the vector during Golden Gate) or if the sites do not point outward from one slot. It also tells you when a plasmid has
no sites left, which is what a successful Golden Gate product should look like. `oligos --vector-fasta` builds the oligo
tails from those overhangs. On a pHEE401E-type vector it reproduces the published `ATTG` / `AAAC` oligo design.
`ispcr` predicts the product size of a primer pair on circular plasmids (a 3' end of 18 nt must match exactly; 5' tails
are allowed), so you can compare the colony-PCR band of the right clone with the band of the empty vector before you plate.

Limits: it reads overhangs, it does not design multi-guide arrays; `ispcr` models exact 3' matches only.


## How guides are ranked

**Design score (0-100).** Start at 100 and deduct for each problem. Every deduction is listed in the report.

| Rule | Deduction |
|---|---|
| GC content outside 30-80% | -25 |
| GC content outside 40-70% | -10 |
| `TTTT` in the guide (stops U6/U3 transcription), promoter `u6` or `u3` | -40 |
| `GGGG` run | -15 |
| No 5' G for `u6` (no 5' A for `u3`) | -10 |
| Can fold back on itself (5-bp stem) | -10 |

These are hand-written heuristics, not a trained model.

**Specificity (0-100).** Every NGG site in the genome within the mismatch limit is scored with the
position-weighted MIT score of Hsu et al. (2013), `100 * prod(1 - w[p]) / (((19 - d) / 19) * 4 + 1) / n^2`
(`w` the published mismatch weights, `n` the number of mismatches, `d` the mean distance between them).
The guide's specificity is `10000 / (100 + sum of off-target scores)`; 100 means no off-target found.
The search is exact for the chosen limit: candidates are found by splitting each guide into `k + 1`
blocks (a site with at most `k` mismatches must match one block exactly) and compared base by base.

**Tiers.**

| Tier | Needs |
|---|---|
| Recommended | design >= 80 and specificity >= 80 |
| Usable | passes the minimums but not both targets |
| Avoid | `TTTT` with a U6/U3 promoter, design < 60, specificity < 50, or another perfect match elsewhere |

## What is verified and what is not

**Checked against the source** (see the code comments and the changelog for the exact documents):

- Routine-PCR ranges for **Q5**, **Phusion** and **OneTaq** (cycles, denature / anneal / extension times, final extension, colony-PCR first step) against NEB's and Thermo's pages.
- Golden Gate programmes for **BsaI, BsmBI, BbsI, Esp3I, SapI, BspQI and PaqCI** from NEB's guidelines (NEBridge Ligase Master Mix, M1100; PaqCI also needs its activator).
- The enzyme table (142 palindromic enzymes and 14 Type IIS sites with cut offsets) against the REBASE data bundled in Biopython (needs Biopython; all agree).
- The marker band tables for the NEB, Thermo, Invitrogen and Promega ladders, and the four-primer layout for two guides (reproduced base for base from two published primer sets).
- *E. coli* K-12 MG1655 as the species Ensembl Bacteria uses for `lacZ` (b0344), and the *Agrobacterium* C58 genome accession and taxon.
- Ensembl **plant** gene search, tested live from the GitHub Pages site by the author.

**How the guide ranking was checked:**

- Automated tests run on every push with GitHub Actions (`.github/workflows`): unit and parity tests, and browser tests that drive every tab of the page in headless Chromium.
- The off-target search is compared with an independent brute-force search (every 23-mer, both strands)
  on random genomes with planted sites, at 2, 3 and 4 mismatches.
- The mismatch weights match the published vector (as given in the CRISPRseek documentation), and the
  score formula is pinned by tests with hand-computed values.
- Speed, measured on a 25 Mb synthetic genome with 200 guides: 10 s at 3 mismatches, 23 s at 4, about
  120 MB of memory. A 120 Mb genome should take a few minutes; that figure is an estimate, not a measurement
  on a real genome, where repeats add candidate sites.

**Not verified, and marked as such in the page:**

- Live Ensembl Bacteria answers for *Agrobacterium* (its species name is a list of candidates) and for the `info/genomes/accession` lookup. The bacterial search is tested with mocked answers only.
- Golden Gate cycling for BpiI, Eco31I, AarI, BspMI, BsmAI, BtgZI and BsmFI: adapted from NEB's programmes and flagged `verified: false`. BsmAI runs at 37 °C here, but NEB's own sources disagree (a 55 °C optimum in its Type IIS chart, a 37 °C icon on the product page); BtgZI is a 60 °C enzyme.
- SmaI: NEB accepts 25 or 37 °C (25 °C for digests longer than 1 h); the table has no SmaI entry yet.
- *Agrobacterium* colony-PCR timing, Phusion extension times above 6 kb (NEB gives no figure), the supplementary primer table of the two-guide protocol, and the NEB 1 kb ladder table.
- The design score has not been validated against measured cutting efficiency, and the digest-genotyping assay has not been tested at the bench.

These are starting points for a lab, not validated protocols.

## Feedback, bugs and authorship

- **Suggestions and bug reports:** write to **kerfcrispr@gmail.com**. In the page, *About → Suggestions and bug reports* (or the link in the footer) opens your email app with the message ready, with the Kerf version, language, browser and current tab. Your sequences are never added. If you prefer a public thread you can [open an issue](https://github.com/Print-Samuel/kerf/issues/new/choose); there are templates for bugs, suggestions and "a value or protocol looks wrong" (please link the manufacturer's page or the paper).
- **Authorship:** Kerf is © 2026 Samuel Ubiedo Cerqueira (credit in the page footer, `author` / `generator` meta tags, a copyright line at the top of each source file and a comment in the GenBank export). What others may do with the code is set by the [licence](LICENSE).

## What it does not do

- SpCas9 with NGG only. No Cas12a, no NAG or other non-canonical PAMs in the off-target search.
- The design score has not been validated against measured cutting efficiency, and there is no trained model.
- Off-targets are substitutions only: no insertions or deletions (bulges).
- No gene annotation: it does not know where exons, start codons or domains are. Give it the region you want.
- Specificity uses the MIT score, not the newer CFD score.
- It has not yet been compared with CRISPOR or CHOPCHOP on real plant genes.

## Roadmap

- [x] Oligos with vector overhangs (pHEE401E) and PCR conditions (Q5, Phusion, OneTaq)
- [x] Digest-based genotyping: enzymes across the cut, primers, simulated gel
- [ ] Validate the genotyping assay at the bench on a real Arabidopsis target
- [ ] Compare against CRISPOR and CHOPCHOP on real Arabidopsis genes (agreement on guides and off-target counts)
- [ ] Evaluate the design rules against a published plant guide-efficiency dataset (rank correlation)
- [ ] CFD score and a comparison of rules against a trained model
- [ ] Read a GFF to target exons and report the amino-acid position of the cut
- [ ] Landing page with a live demo, as for [varlens](https://github.com/Print-Samuel/varlens)

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE): free to use, copy and modify for any non-commercial purpose (research, teaching, study, personal projects; non-profit and public research institutions included). Commercial use needs the author's permission: write to kerfcrispr@gmail.com. Built by Samuel Ubiedo Cerqueira.

Versions before 1.0.0 were published under the MIT licence; copies already obtained under MIT keep those terms.
