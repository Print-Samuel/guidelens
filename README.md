# kerf

> Kerf was called guidelens until v0.4.2.

Transparent CRISPR/Cas9 guide-RNA design for plant genomes. Give it a gene region (or a sequence) and a
genome FASTA, and it lists every SpCas9 guide (20 nt + NGG, both strands), scores how easy each one is
to use, searches the whole genome for off-target sites, and ranks the guides into three tiers with the
reasons written next to each one. Standard library only, no dependencies.

It is an educational and portfolio project. It is not a replacement for established tools such as CRISPOR
or CHOPCHOP: check any shortlisted guide with one of them before ordering oligos.

## Try it with synthetic examples

All the example data is invented: no real lab, plasmid or organism is behind it, so you can use it in screenshots and demos freely.

- **Example genome** (`data/example_genome.fa`): two random chromosomes, 4.2 kb. *Guides* tab → *Load a worked example*.
- **Example vector** (`examples/vector_synthetic.fa`): an invented 2 kb plasmid with a BsaI guide slot (overhangs ATTG / GTTT). *Guides* tab → vector *Read from my vector FASTA* → *Load a synthetic vector*.
- **Example primers** (`examples/oligos_synthetic.csv`): four invented primers (`oDEMO_001`…`004`, two pairs that really anneal on the example genome) plus the public M13F. *Primers* tab → *Load a small example*.
- **PCR lab example**: *Load a synthetic example* fills `oDEMO_001` + `oDEMO_002` (577 bp on the example genome) and runs the calculation and the genome check.
- **Gel example**: *Load a synthetic example* draws three invented lanes.

From the terminal: `kerf --genome data/example_genome.fa --region chr1:800-2400` works the same way with the example genome. A test (`test_no_lab_identifiers_in_repo`) fails if any identifier from a private lab notebook ever lands in the repository.

## v0.11.x

**UI:** all dropdowns are now custom (animated panel, keyboard and type-ahead support, opens upward when there is no room below), number fields have − / + buttons with press-and-hold acceleration (ArrowUp/Down, Shift = ×10), and the species box is a searchable list grouped into plants and bacteria. The native controls stay underneath, so nothing else changes (`web/ui.js`, test `tests/e2e_ui.py`).

**Verification pass (0.11.1):** manufacturer ranges re-checked against NEB pages (Q5, Phusion, OneTaq cycles 25–35, Golden Gate temperatures: BsmAI and BtgZI notes added). Bacterial genome lookup now uses Ensembl's documented `info/genomes/accession/` endpoint. Still NOT verified live: Ensembl Bacteria responses for *Agrobacterium* (name is a candidate list), AarI/non-NEB Golden Gate cycling, Agro colony-PCR timing, Phusion >6 kb extension.


- **Editable thermocycler** in the PCR lab: initial denaturation, cycles, denature / anneal / extend, final extension, hold and a 2-step switch. Every value gets a verdict (ok / possible but unusual / likely to fail / cannot run) against the manufacturers' routine-PCR tables (NEB Q5 M0491, NEB/Thermo Phusion, NEB OneTaq M0480), and links to the manufacturer's guide. Ranges per kb are judged with a 5-20 s floor for amplicons under 1 kb. These are the manufacturers' general guidelines, not a guarantee for your primers.
- **Spanish mode** now translates PCR notes, guide-score explanations, the editing report and the multiplex notes. `tests/scan_es.py` fails if English text shows up in Spanish mode.
- **Stage selector** in the PCR lab (Arabidopsis plant / E. coli colony / Agrobacterium colony). In the two bacterial stages the template is the plasmid, so the genome check is replaced by a pointer to the clone simulator, OneTaq is preselected and the first step defaults to 2 min at 94 °C (NEB: 2-5 min for colony PCR). Agrobacterium-specific cycling is not verified: strain, antibiotics and lysis are up to your lab. New "Agrobacterium" step in My workflow.
- **Bacterial gene search** (Guides tab): write `ecoli` or `agrobacterium` in the Species box and a gene symbol or locus tag (lacZ, virD2). It asks Ensembl Bacteria through the same REST server as the plant search, for the reference strains K-12 MG1655 and C58. Tested with mocked answers (including refusing an id that belongs to another genome); not yet run live: the E. coli species name is confirmed from the Ensembl Bacteria address, the Agrobacterium name is tried from several candidates, and you can paste the exact name into the box.
- PCR lab stages now: Arabidopsis plant, purified plasmid, E. coli colony, Agrobacterium colony. Each has a short sourced note; changing the stage recalculates the results. The clone simulator can send its colony-PCR primers and band size straight to the lab.
- **Grouped top bar** (Design / Lab / My work) that fits at 360 px and does not cut the last tab.

## Use it in the browser (no terminal)

`docs/index.html` is a single self-contained page: paste a sequence, optionally load a genome, and get the ranked guides,
the oligos for your vector, the digest-genotyping assay with a simulated gel, and the PCR programme. Nothing is uploaded; it runs
in your browser. Open the file directly, or host the `docs/` folder with GitHub Pages (Settings, Pages, branch `main`, folder `/docs`).

The page runs `web/kerf_core.js`, a line-by-line port of this package. A test (`tests/test_web_parity.py`, needs Node) checks that it gives
the same guides, scores, specificities, enzymes, primers, PCR programmes and vector overhangs as the Python code on the example data.
After editing the JavaScript or the template, rebuild the page with `python web/build.py`.

Limits of the browser version: a whole plant genome (about 120 MB for Arabidopsis) is held in memory and the scan runs on the page's main thread,
so large genomes will be slow and have not been timed; the Python command line is the better choice for that.

## Install and try it

Python 3.9 or newer.

```bash
git clone https://github.com/Print-Samuel/kerf.git
cd kerf
pip install -e ".[dev]"
pytest -q
kerf --genome data/example_genome.fa --region chr1:1000-1226 --out guides.html --tsv guides.tsv
```

The example genome is synthetic (random sequence with a few planted near-copies of a guide), so you can
see what the off-target search finds. Open `guides.html` in a browser.

## Use it on a real genome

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

## From guide to bench: oligos and PCR conditions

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

## Genotype the edit with a digest (the part other guide tools leave to you)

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

## Use your own vector: read the cloning slot from its sequence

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

## v0.10.0: genome PCR check, projects, report, support

- **In silico PCR on the genome (with mismatches).** For the genotyping primers of a guide, and for any primer pair in the PCR lab tab: it finds every place each primer can bind (up to 0 to 3 mismatches, last 4 nt of the 3' end always exact), pairs sites that face each other within the size you set, and says "one band", "more than one band", "no band" or "wrong product". Search is exact for the mismatch limit (pigeonhole seeds). About 3 s on a 100 Mb genome. Limits: it counts mismatches but does not model Tm of the mismatched duplex, bulges or 3' end mismatches; it needs the genome loaded in the Guides tab.
- **Projects tab.** Create projects (name, species or gene, notes) and save reports into them. **There is no account or server**: data is stored in your own browser (`localStorage`) and moves with a JSON backup (export and import; importing the same backup twice does not duplicate). Everything read from a backup file is re-validated and shown escaped. A real login (shared across devices) needs a server and is not part of the page.
- **Editing report.** The old protocol sheet is now the report: project and author, guide, oligos, programmes, genotyping primers, digest, in silico PCR result, multiplex plan and the expected gel. Print or save as PDF with the browser's print dialog, download as Markdown, copy as text, or save it into a project.
- **Support** block in "How it works": a GitHub star link. The Ko-fi tip button points to ko-fi.com/kerf_crispr; a GitHub Sponsors button appears only if a link is set in `SUPPORT` (top of the Projects code in `web/app.js`).
- These features (gel links, report, projects, multiplex, in silico PCR) exist only in the web page, not in the Python CLI.
- **Ensembl gene search** was tested from the live GitHub Pages site by the author and works.
- `DOMINIO.md` explains how to put the page on a short domain.
- Audit: `web/audit_matrix.js` (every Type IIS enzyme, polymerase, template, ladder, agarose %, odd inputs: no NaN, only clear errors) and `tests/e2e_matrix.py` (every tab x language x theme x width: no errors or sideways scroll).

## v0.9.0: gel links, protocol sheet, two guides in one vector

- **View on gel.** The genotyping assay, the colony PCR and the deletion plan each have a "View on gel" button. It fills the gel simulator with the expected lanes (wild type, heterozygote, edited), picks the tightest marker that spans the bands and the agarose % that resolves them best (preferring the percentages whose range is verified), and draws it. If no agarose % resolves every band it says so.
- **Protocol sheet.** In a guide's detail, "Report & protocol" opens a printable page: guide, oligos, Golden Gate programme, genotyping primers, PCR programme, digest (enzyme, temperature, expected sizes) and the expected gel. Print, or copy it as plain text if the viewer blocks printing. Each programme says whether it is verified or heuristic.
- **Two guides, one vector (Insert tab).** Four-primer PCR on pCBC-DT1T2 (Xing et al. 2014, BMC Plant Biol 14:327) followed by BsaI Golden Gate into a vector with ATTG/GTTT overhangs (pHEE401E, pKSE401, pHSE401 type).
  - **What is verified:** the primer layout reproduces, base for base, two published four-primer sets (a PLOS ONE 2021 sweet-basil paper and a UMass thesis); the free base after GGTCTC in DT2-BsR differs between papers and does not affect cutting. The ~626 bp product is the size reported in two papers for this primer set.
  - **What is not:** the original supplementary primer table could not be read, and the template sequence is behind an Addgene login, so the cassette map is a schematic and there is no GenBank export for this mode. Primer concentrations are not given because no verified source was found. Only the first-U6 / second-U6 pairing for two guides is implemented (three or more guides use other templates).
- Tests: `tests/e2e_gel_links.py`, `tests/e2e_sheet.py`, `tests/e2e_multiplex.py` and new core checks in `web/lab_check.js`.

## Look and feel (v0.8.0)

Blue stays the main accent and green (a plant leaf) is the second one: step numbers, alternate icons, the live badge, focus and hover tints, sample bands in the gel. The home page now moves: an animated DNA helix with a scanning line, a drifting gradient background, a ticker of the enzymes the page knows, a glow that follows the cursor on cards, staggered reveal on scroll, a travelling line over the weekly steps, and bands that migrate down the gel when it is drawn. Everything respects `prefers-reduced-motion` (animations off, content visible), and the helix stops drawing when the tab is hidden or you leave the home view.

## Gel simulator (v0.7.0)

The **Gel simulator** tab shows where your bands should run next to a molecular-weight marker. Pick a marker and an agarose percentage, type one lane per line (`WT: 600`, `edited: 600, 380, 220`) or use the PCR lab amplicon size, and it draws the gel and says between which marker bands each fragment runs.

- Markers: GeneRuler 1 kb, 1 kb Plus, 100 bp and 50 bp, Invitrogen 100 bp and 1 Kb Plus, NEB 1 kb Plus, 100 bp and 50 bp (tables pasted from NEB's product pages; the 500/517 doublet is drawn as one band) and Promega 100 bp have their band lists and reference bands copied from the manufacturers' product sheets (Thermo MAN0013004, MAN0013047, MAN0012997, MAN0013016; Invitrogen MAN0001291 and the 1 Kb Plus sheet; Promega). The NEB 1 kb ladder is not included yet: I only have its range.
- The gel rescales to what is on it: the largest and smallest bands (marker or sample) always reach the top and bottom, log-linear in between, so a smaller marker stretches the gel instead of piling bands at the end. The agarose percentage is drawn as a shaded window where it resolves best. The windows for 0.8, 1.0 and 1.2 % TAE follow Invitrogen's table; 1.5, 2 and 3 % are typical values, not from a datasheet. Treat positions as orientative: voltage, buffer, stain and loading shift real gels.

## Tests and what is still unverified (v0.7.1)

`pytest` runs 72+ checks: unit and parity tests, REBASE verification of the enzyme table (needs Biopython), `tests/test_contratests.py` (bad CLI input must fail with a one-line reason), and, if Playwright is installed, `tests/e2e_web.py` and `tests/e2e_flows.py`, which drive every tab of `docs/index.html` in headless Chromium (happy paths, bad input, ES/EN, light/dark, a 390 px mobile width, offline gene search). The core contratests live in `web/lab_check.js`.

Corrected in this round: BsmAI is now 37 °C (NEB's current product page; older NEB data give 55 °C as the optimum), and AarI's reaction notes say it needs its activating oligonucleotide (Thermo: 0.5 µM, in the AarI buffer).

Still not verified: Golden Gate programmes for Eco31I, BpiI, AarI, BspMI, BsmAI, BtgZI and BsmFI (they are adapted from NEB's and flagged `verified: false`; a published plant MoClo protocol uses 26 × (37 °C 3 min, 16 °C 4 min) for BpiI and BsaI); AarI's cycling; SmaI (NEB lists 37 °C and suggests 25 °C for digests longer than 1 h; Thermo uses 30 °C and Promega 25 °C); and (before v0.10) the live Ensembl REST call, which could not be reached from the build environment (it is only tested against mocked responses).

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

## Checked how

- 25 automated tests, run on every push with GitHub Actions.
- The off-target search is compared with an independent brute-force search (every 23-mer, both strands)
  on random genomes with planted sites, at 2, 3 and 4 mismatches.
- The mismatch weights match the published vector (as given in the CRISPRseek documentation), and the
  score formula is pinned by tests with hand-computed values.
- Speed, measured on a 25 Mb synthetic genome with 200 guides: 10 s at 3 mismatches, 23 s at 4, about
  120 MB of memory. A 120 Mb genome should take a few minutes; that figure is an estimate, not a measurement
  on a real genome, where repeats add candidate sites.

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

MIT. Built by Samuel Ubiedo Cerqueira.

## What the web page adds in v0.4

The page (`docs/index.html`, one file, no install) now has seven tabs: guides with a locus map, **Insert & cloning**
(Golden Gate primers with BsaI/BsmBI/BbsI tails, NEB amounts and programmes, a simulated clone with colony-PCR bands and a diagnostic
digest, knock-in and two-guide deletion planning), **Primers & stock** (import your own primer list as CSV/TSV/FASTA, match it to a sequence,
list what is missing, universal sequencing primers), **PCR lab** (annealing, extension, cycles from template copies, GC advice, thermal profile)
and a workflow checklist.

Every recommendation is tagged by origin: copied from an NEB protocol, from a paper, a rule of thumb, or not verified.
Not verified, and therefore not given as a number: plasmid-donor arm lengths for Arabidopsis knock-in, a universal "best insert size",
and the BbsI Golden Gate programme (adapted from NEB's BsaI/BsmBI ones). The cycle estimate from template amount is a heuristic anchored on
NEB's statement that about 10^4 copies are visible after 25-30 cycles. Genes cannot be fetched by name from the page (no network access):
paste the genomic sequence. Checks for the new functions: `web/lab_check.js` (run by `tests/test_web_lab.py`).

## Gene search by name (v0.4.1)

In the Guides tab, type an Arabidopsis locus (`AT1G01040`), a symbol or an Ensembl ID. The page calls the Ensembl REST API
(`lookup/id` or `lookup/symbol` with `expand=1`, then `sequence/region`) for the gene model and the genomic sequence, oriented like the gene,
and then shows where each cut falls (CDS exon and codon, UTR or intron), draws exons on the locus map and can filter guides to the coding sequence.
It works only where the browser may call `rest.ensembl.org` (a normal web address such as GitHub Pages, not a sandboxed preview).
It was tested against mocked Ensembl responses and then, by the author, against the live service from the GitHub Pages site (it works). Check the first gene
you load against the Ensembl page.

## GenBank export of the simulated clone (v0.4.2)

The Insert & cloning tab, and the guide detail when the vector is read from a FASTA, can export the simulated Golden Gate product as an annotated GenBank file
(inserted sequence or gRNA, the two overhang junctions, and the colony-PCR primers). Open it in Benchling or SnapGene to compare with your sequencing.
Backbone features are not annotated because a bare FASTA has none: copy them from your own map. Checked by reading the file back (sequence, feature coordinates, primer strands).


### Performance (v0.6.3)
The web page runs the genome work (reading the FASTA, the off-target scan, primer checks against the genome) in a Web Worker, so the page stays responsive; if the browser refuses workers it falls back to the main thread. The scan uses integer-coded blocks instead of strings (same hits in the same order; a test compares it with the previous version). On a synthetic 30 Mb genome the longest main-thread block went from 4.3 s to under 0.1 s and the design step from 14 s to 5 s.
