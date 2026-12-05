# Changelog

Newest first. Kerf was called guidelens until v0.4.2.

## v1.0.0

First stable release. Final review before release, no new features:

- **Fixed (performance):** guide design on large targets was quadratic (20 kb took 40 s, 50 kb did not finish); it now takes 0.2 s for 20 kb and about 7 s for a 200 kb target including drawing the table. Result is identical (checked on 7,400 guides). Regression test in `web/lab_check.js`.
- **Fixed (hang):** `pcrProducts` / `bindingSites` looped forever on an empty primer; primers under 10 nt are now refused (page, CLI and Python API with a clear message).
- **Fixed (CLI):** binary, corrupt `.gz` or negative `--top` inputs give one readable line instead of a traceback.
- **Licence:** changed from MIT to PolyForm Noncommercial 1.0.0 (free for non-commercial use; commercial use by permission).
- **Accessibility:** every label is now linked to its field (screen readers announce it), custom dropdowns carry the field's name, the three fixed `aria-label`s follow the language, and plain links in text use the theme colour (the contact email was nearly unreadable on the dark theme).
- **New tests:** `tests/e2e_xss.py` (hostile text in every input and in imported backups is shown as text, never run) and `tests/e2e_fuzz.py` (odd inputs on every tab: no page error, no frozen page).
- Review of privacy and security: no secrets, personal data or lab data in the repository or the page.

## v0.11.x

**Feedback and authorship:** suggestions / bug-report form (pre-filled GitHub issue, issue templates), footer copyright, meta tags, GenBank comment, copyright header in source files (no watermark or overlay on screen, print or images). Fixed: support buttons and the vector note stayed in the wrong language after switching language (new test `tests/scan_en.py`).

**UI:** all dropdowns are now custom (animated panel, keyboard and type-ahead support, opens upward when there is no room below), number fields have − / + buttons with press-and-hold acceleration (ArrowUp/Down, Shift = ×10), and the species box is a searchable list grouped into plants and bacteria. The native controls stay underneath, so nothing else changes (`web/ui.js`, test `tests/e2e_ui.py`).

**Verification pass (0.11.1):** manufacturer ranges re-checked against NEB pages (Q5, Phusion, OneTaq cycles 25–35, Golden Gate temperatures: BsmAI and BtgZI notes added). Bacterial genome lookup now uses Ensembl's documented `info/genomes/accession/` endpoint. Still NOT verified live: Ensembl Bacteria responses for *Agrobacterium* (name is a candidate list), AarI/non-NEB Golden Gate cycling, Agro colony-PCR timing, Phusion >6 kb extension.


- **Editable thermocycler** in the PCR lab: initial denaturation, cycles, denature / anneal / extend, final extension, hold and a 2-step switch. Every value gets a verdict (ok / possible but unusual / likely to fail / cannot run) against the manufacturers' routine-PCR tables (NEB Q5 M0491, NEB/Thermo Phusion, NEB OneTaq M0480), and links to the manufacturer's guide. Ranges per kb are judged with a 5-20 s floor for amplicons under 1 kb. These are the manufacturers' general guidelines, not a guarantee for your primers.
- **Spanish mode** now translates PCR notes, guide-score explanations, the editing report and the multiplex notes. `tests/scan_es.py` fails if English text shows up in Spanish mode.
- **Stage selector** in the PCR lab (Arabidopsis plant / E. coli colony / Agrobacterium colony). In the two bacterial stages the template is the plasmid, so the genome check is replaced by a pointer to the clone simulator, OneTaq is preselected and the first step defaults to 2 min at 94 °C (NEB: 2-5 min for colony PCR). Agrobacterium-specific cycling is not verified: strain, antibiotics and lysis are up to your lab. New "Agrobacterium" step in My workflow.
- **Bacterial gene search** (Guides tab): write `ecoli` or `agrobacterium` in the Species box and a gene symbol or locus tag (lacZ, virD2). It asks Ensembl Bacteria through the same REST server as the plant search, for the reference strains K-12 MG1655 and C58. Tested with mocked answers (including refusing an id that belongs to another genome); not yet run live: the E. coli species name is confirmed from the Ensembl Bacteria address, the Agrobacterium name is tried from several candidates, and you can paste the exact name into the box.
- PCR lab stages now: Arabidopsis plant, purified plasmid, E. coli colony, Agrobacterium colony. Each has a short sourced note; changing the stage recalculates the results. The clone simulator can send its colony-PCR primers and band size straight to the lab.
- **Grouped top bar** (Design / Lab / My work) that fits at 360 px and does not cut the last tab.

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

## Performance (v0.6.3)
The web page runs the genome work (reading the FASTA, the off-target scan, primer checks against the genome) in a Web Worker, so the page stays responsive; if the browser refuses workers it falls back to the main thread. The scan uses integer-coded blocks instead of strings (same hits in the same order; a test compares it with the previous version). On a synthetic 30 Mb genome the longest main-thread block went from 4.3 s to under 0.1 s and the design step from 14 s to 5 s.

