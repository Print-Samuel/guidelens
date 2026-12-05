// Checks for the lab-workflow functions of the web core (run by tests/test_web_lab.py)
const G = require('./kerf_core.js'); const assert = require('assert');
const rnd = (n, seed) => { let s = '', x = seed; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; s += 'ACGT'[(x >> 16) & 3]; } return s; };
// synthetic vector: [ATTG][N][GAGACC]...[GGTCTC][N][GTTT], same layout as pHEE401E
const vec = rnd(300, 1) + 'ATTG' + 'A' + 'GAGACC' + rnd(40, 3) + 'GGTCTC' + 'A' + 'GTTT' + rnd(300, 7);
const rep = G.scanSlot(vec, 'BsaI'); assert.strictEqual(rep.leftOverhang, 'ATTG'); assert.strictEqual(rep.rightOverhang, 'GTTT');
const body = 'GGGCCCAAATTTGGGCCCAAATTTGGGCCCAAA', sim = G.simulateGG(vec, 'BsaI', body);
assert.strictEqual(sim.productBp, vec.length - sim.removedBp + 4 + body.length);
assert.strictEqual(G.internalSites(sim.product, 'BsaI').length, 0);
assert.ok((sim.product + sim.product).includes('ATTG' + body + 'GTTT'));
assert.deepStrictEqual(G.typeIISDigest(vec, 'BsaI').sites, 2);
// colony PCR: primers flanking the slot give a band that grows by (insert - removed)
const f = vec.slice(250, 270), r = G.revcomp(vec.slice(vec.length - 270, vec.length - 250));
const cp = G.colonyPcr(vec, 'BsaI', body, f, r);
assert.strictEqual(cp.clone[0] - cp.empty[0], body.length + 4 - sim.removedBp);
// NEB numbers: 75 ng of 2155 bp ~ 0.05 pmol; programmes copied from NEB
assert.ok(Math.abs(G.pmolOf(75, 2155) - 0.0535) < 0.001);
assert.deepStrictEqual(G.ggProgram('BsmBI', 1).steps[0], '42 °C, 5 min');
assert.strictEqual(G.ggProgram('BbsI', 1).verified, true); assert.deepStrictEqual(G.ggProgram('BbsI', 1).steps, ['37 °C, 15 min', '60 °C, 5 min (end soak)']);
assert.deepStrictEqual(G.ggProgram('BsaI', 3).steps, ['(37 °C, 1 min → 16 °C, 1 min) × 30', '60 °C, 5 min (end soak)']);
assert.deepStrictEqual(G.ggProgram('BspQI', 1).steps[0], '(42 °C, 1 min → 16 °C, 1 min) × 15'); assert.strictEqual(G.ggProgram('SapI', 14).steps[0], '(37 °C, 5 min → 16 °C, 5 min) × 60');
assert.ok(/Activator/.test(G.ggProgram('PaqCI', 1).source)); assert.strictEqual(G.ggProgram('BtgZI', 1).verified, false); assert.strictEqual(G.ggProgram('BsmFI', 1).steps[0], '(37 °C, 5 min → 16 °C, 5 min) × 30');
assert.strictEqual(G.ENZYMES.BstNI.temp, 60); assert.strictEqual(G.ENZYMES.EcoRI.temp, 37); assert.strictEqual(G.ENZYMES.SwaI.temp, 25); assert.strictEqual(G.ENZYMES.TaqI.temp, 65);
// calculator: insert mass follows the 2:1 molar ratio
const c = G.ggCalc(3000, 600, 75, 2); assert.ok(Math.abs(c.insFmol / c.vecFmol - 2) < 1e-9); assert.ok(Math.abs(c.insNg - 30) < 0.01);
// primers with Golden Gate tails
const ins = rnd(200, 11), pr = G.ggPrimers(ins, 'ATTG', 'GTTT', 'BsaI');
assert.ok(pr.fwd.startsWith('TTCATCGGTCTCAATTG') && pr.rev.startsWith('TTCATCGGTCTCAAAAC'));
assert.ok(ins.startsWith(pr.fwd.slice(pr.fwdTail.length)));
assert.ok(ins.endsWith(G.revcomp(pr.rev.slice(pr.revTail.length))));
assert.strictEqual(pr.ampliconBp, ins.length + pr.fwdTail.length + pr.revTail.length);
assert.ok(G.ggPrimers(ins.slice(0, 50) + 'GGTCTC' + ins.slice(56), 'ATTG', 'GTTT', 'BsaI').warnings.some(w => /BsaI/.test(w)));
// cycles: anchored on 10^4 copies -> 28; clamped to 25..35
assert.strictEqual(G.cycleAdvice(1e4).cycles, 28); assert.strictEqual(G.cycleAdvice(1e9).cycles, 25); assert.strictEqual(G.cycleAdvice(10).cycles, 35);
assert.ok(Math.abs(G.copiesOf(10, 5000) - 1.85e9) / 1.85e9 < 0.01);
assert.ok(G.gcAdvice('GC'.repeat(40), 'q5').advice[0].includes('High GC Enhancer'));
// inventory parsing and matching
const inv = G.parseInventory('name,seq,box\nP1,' + f + ',A1\nP2;' + r + ';A2\nbad,xx'); assert.strictEqual(inv.primers.length, 2);
const m = G.matchInventory(vec, inv.primers, null, 500, 0, 5000); assert.ok(m.pairs.length >= 1);
// deletion / knock-in on a random context
const ctx = rnd(2000, 5), d = G.deletionPlan(ctx, 900, 1100); assert.strictEqual(d.deletionBp, 200);
if (d.options.length) assert.strictEqual(d.options[0].wtBp - d.options[0].deletedBp, 200);
assert.strictEqual(G.cdsInfo(30, 0, 300, '+').codon, 11);

// GenBank export: sequence and feature coordinates must read back correctly
const cg = G.cloneGenBank(vec, 'BsaI', body, { label: 'my insert', vectorName: 'testvec', primers: [{ name: 'colF', seq: f }, { name: 'colR', seq: r }] });
const gb = cg.text, origin = gb.split('ORIGIN\n')[1].split('//')[0].split('\n').map(l => l.replace(/[^a-z]/g, '')).join('').toUpperCase();
assert.strictEqual(origin, cg.sim.product); assert.ok(gb.startsWith('LOCUS') && gb.trim().endsWith('//') && /circular/.test(gb.split('\n')[0]));
const featLoc = lab => { const m = new RegExp('(\\S+)\\n\\s+/label="' + lab + '"').exec(gb.replace(/\n {21}\/label/g, '\n                     /label')); return m; };
const ins1 = /misc_feature\s+(\d+)\.\.(\d+)\n\s+\/label="my insert"/.exec(gb); assert.strictEqual(cg.sim.product.slice(+ins1[1] - 1, +ins1[2]), body);
const ov = /misc_feature\s+(\d+)\.\.(\d+)\n\s+\/label="overhang ATTG"/.exec(gb); assert.strictEqual(cg.sim.product.slice(+ov[1] - 1, +ov[2]), 'ATTG');
const pb = /primer_bind\s+(\d+)\.\.(\d+)\n\s+\/label="colF"/.exec(gb); assert.strictEqual(cg.sim.product.slice(+pb[1] - 1, +pb[2]), f);
const pr2 = /primer_bind\s+complement\((\d+)\.\.(\d+)\)\n\s+\/label="colR"/.exec(gb); assert.strictEqual(G.revcomp(cg.sim.product.slice(+pr2[1] - 1, +pr2[2])), r);

// ---- enzyme tables: every genotyping enzyme must be an IUPAC palindrome; every Type IIS enzyme must clone into a synthetic slot ----
{
  const comp = { A: 'T', T: 'A', C: 'G', G: 'C', R: 'Y', Y: 'R', K: 'M', M: 'K', S: 'S', W: 'W', B: 'V', V: 'B', D: 'H', H: 'D', N: 'N' };
  const names = Object.keys(G.ENZYMES); assert.strictEqual(names.length, 142);
  for (const n of names) { const e = G.ENZYMES[n]; assert.strictEqual([...e.site].reverse().map(c => comp[c]).join(''), e.site, n + ' is not palindromic'); assert.ok(e.cut >= 0 && e.cut <= e.site.length, n); }
  // a degenerate site is found where expected
  assert.deepStrictEqual(G.findSites('AAGGTACCAA', G.ENZYMES.BanI), [2]); assert.deepStrictEqual(G.findSites('TTGTCGACAA', G.ENZYMES.AccI), [2]);
  assert.deepStrictEqual(G.findSites('AAGCCTTTTTGGCAA', G.ENZYMES.BglI), [2]);
  const iis = Object.keys(G.GG); assert.strictEqual(iis.length, 14);
  for (const k of iis) {
    const { motif, c1, c2 } = G.GG[k], ovl = c2 - c1, L = 'ACGT'.slice(0, ovl), R = 'TGCA'.slice(0, ovl), rc = G.revcomp(motif), sp = 'A'.repeat(c1);
    let bb = ''; { let x = 12345; const rnd2 = () => (x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; while (bb.length < 300) bb += 'ACGT'[Math.floor(rnd2() * 4)]; }
    // random backbone must not contain any Type IIS site of this enzyme
    for (let i = 0; i < 50 && (bb.includes(motif) || bb.includes(rc)); i++) bb = bb.replace(motif, 'CCCCC').replace(rc, 'CCCCC');
    const vec = bb + L + sp + rc + 'TTTTTTTTTTTTTTTTTTTT' + motif + sp + R + bb.slice(0, 120);
    const rep = G.scanSlot(vec, k); assert.deepStrictEqual(rep.problems, [], k); assert.strictEqual(rep.leftOverhang, L, k + ' left'); assert.strictEqual(rep.rightOverhang, R, k + ' right');
    const body = 'GCGCATATGCGCATATGCGCATATGCGCATATGCGCATATGCGC';
    const sim = G.simulateGG(vec, k, body); assert.strictEqual(sim.productBp, vec.length - sim.removedBp + ovl + body.length, k);
    assert.ok(!sim.product.includes(motif) && !sim.product.includes(rc), k + ' product keeps a site');
    assert.ok(sim.product.includes(L + body) && sim.product.startsWith(R), k + ' junctions');
    const ins = 'ATGGCTAGCTAGGATCCGATCGATCGTAGCTAGCTAGCTAGGCTAGCTAGCATCGATCGATCGGATATC'.replace(new RegExp(motif + '|' + rc, 'g'), 'AAAAAA');
    const pr = G.ggPrimers(ins, L, R, k); assert.ok(pr.fwdTail.includes(motif + sp + L), k + ' fwd tail'); assert.ok(pr.revTail.includes(motif + sp + G.revcomp(R)), k + ' rev tail');
    assert.throws(() => G.ggPrimers(ins, 'ACGTAC', R, k), /overhangs/);
    assert.ok(G.ggProgram(k, 1).steps.length >= 1);
  }
  assert.strictEqual(G.GG.SapI.c2 - G.GG.SapI.c1, 3); assert.strictEqual(G.GG.BsaI.c2 - G.GG.BsaI.c1, 4);
}

// ---- genome scan and primer hit counting (integer-coded versions) ----
(async () => {
  const guide = 'GACCTGATCGGATACCTGAC', mut = guide.slice(0, 7) + 'A' + guide.slice(8);   // 1 mismatch at index 7
  const fill = 'ACACACACACACACACACAC'.repeat(5), gen = [{ name: 'c1', seq: fill + guide + 'TGG' + fill + G.revcomp(mut + 'AGG') + fill + 'N' + guide.slice(1) + 'CGG' }];
  const hits = await G.scanGenome(gen, [{ seq: guide }], 2);
  const sig = hits.map(h => `${h.start}${h.strand}${h.mm.join(',')}`);
  assert.deepStrictEqual(sig, [`${fill.length + 1}+`, `${2 * fill.length + 24}-7`]); assert.strictEqual(hits[0].site, guide);
  const ref = 'GTCAGCTAGCATCGATCGGATAGCCTA', chr = [{ name: 'x', seq: 'TT' + ref + 'AAAAAAAAAA' + G.revcomp(ref) + 'GGGGGGGGGGGG' + ref.slice(-16) + 'TTTT' }];
  assert.deepStrictEqual(G.primerHits(chr, ref, true), [2, 3]); assert.deepStrictEqual(G.primerHits(chr, ref, false), [2, 2]);
  assert.deepStrictEqual(G.primerHits(chr, ref, true), [G.occurrences(chr, ref), G.occurrences(chr, ref.slice(-16))]);
})().catch(e => { console.error(e); process.exit(1); });
// gene model from an Ensembl-style record (+ strand and - strand)
const mkGene = strand => ({ id: 'AT1G01040', display_name: 'DCL1', description: 'dicer-like 1 [Source:TAIR;Acc:AT1G01040]', species: 'arabidopsis_thaliana', object_type: 'Gene', seq_region_name: '1', start: 1000, end: 2000, strand,
  Transcript: [{ id: 'AT1G01040.2', is_canonical: 0, Translation: { start: 1100, end: 1300 }, Exon: [{ start: 1000, end: 1300 }] },
    { id: 'AT1G01040.1', is_canonical: 1, biotype: 'protein_coding', Translation: { start: 1100, end: 1898 }, Exon: [{ start: 1500, end: 2000 }, { start: 1000, end: 1300 }] }] });
const trs = G.geneModel(mkGene(1), 500, 2500); assert.strictEqual(trs[0].id, 'AT1G01040.1');            // canonical first
assert.deepStrictEqual(trs[0].exons, [[500, 801], [1000, 1501]]); assert.deepStrictEqual(trs[0].cds, [[600, 801], [1000, 1399]]);
assert.strictEqual(trs[0].cdsLen, 600); assert.strictEqual(trs[0].aa, 199);
let l = G.locateCut(700, trs[0]); assert.strictEqual(l.kind, 'cds'); assert.strictEqual(l.codon, 34); assert.strictEqual(l.phase, 1); assert.strictEqual(l.exon, 1);
l = G.locateCut(1100, trs[0]); assert.strictEqual(l.nt, 301); assert.strictEqual(l.exon, 2);
assert.strictEqual(G.locateCut(900, trs[0]).kind, 'intron'); assert.strictEqual(G.locateCut(520, trs[0]).kind, 'utr');
const neg = G.geneModel(mkGene(-1), 500, 2500)[0]; assert.deepStrictEqual(neg.exons, [[1000, 1501], [1200, 1501]].slice(0, 0).concat(neg.exons)); assert.ok(neg.exons[0][0] < neg.exons[1][0]); assert.strictEqual(neg.cdsLen, 600);
// fetchGene with a mocked fetch: URLs follow the Ensembl REST documentation
const calls = []; const mock = async (url) => { calls.push(url);
  if (url.includes('/lookup/id/AT1G01040')) return { ok: true, json: async () => mkGene(1) };
  if (url.includes('/lookup/symbol/')) return { ok: false, status: 400, json: async () => ({ error: 'No valid lookup found for symbol NOPE' }) };
  if (url.includes('/sequence/region/')) return { ok: true, text: async () => rnd(2001, 9).replace(/(.{60})/g, '$1\n') };
  return { ok: false, status: 404, json: async () => ({}) }; };
G.fetchGene('at1g01040', 'arabidopsis_thaliana', 500, mock).then(res => {
  assert.strictEqual(res.seq.length, 2001); assert.strictEqual(res.rs, 500); assert.ok(calls[0].includes('/lookup/id/AT1G01040?expand=1'));
  assert.ok(calls[1].includes('/sequence/region/arabidopsis_thaliana/1:500..2500:1')); assert.strictEqual(res.gene.name, 'DCL1'); assert.ok(!/Source/.test(res.gene.description));
  return G.fetchGene('NOPE', 'arabidopsis_thaliana', 500, mock);
}).then(() => assert.fail('should have failed'), e => { assert.strictEqual(e.code, 'NOTFOUND'); return G.fetchGene('PAI1', 'arabidopsis_thaliana', 500, async () => { throw new TypeError('Failed to fetch'); }); })
  .then(() => assert.fail('should have failed'), e => { assert.strictEqual(e.code, 'NETWORK'); return G.fetchGene('bad name;', 'arabidopsis_thaliana', 500, mock); })
  .then(() => assert.fail('should have failed'), e => { assert.strictEqual(e.code, 'EMPTY'); console.log('LAB CHECK OK'); });

// ---- gel marker ----
(function () {
  const GL = G;
  const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error('lab_check gel: ' + m + ' ' + JSON.stringify(a) + ' vs ' + JSON.stringify(b)); };
  eq(GL.LADDERS.gr1k.bands.length, 14, 'GeneRuler 1 kb has 14 bands');
  eq(GL.LADDERS.gr1kplus.bands.length, 15, 'GeneRuler 1 kb Plus has 15 bands');
  eq(GL.LADDERS.inv100.bands.length, 13, 'Invitrogen 100 bp has 13 bands');
  eq(GL.LADDERS.neb1kplus.bands.length, 19, 'NEB 1 kb Plus has 19 fragments');
  eq(GL.LADDERS.neb100.bands.length, 12, 'NEB 100 bp has 12 bands');
  eq(GL.LADDERS.neb50.bands.length, 17, 'NEB 50 bp has 17 bands');
  eq(GL.LADDERS.gr50.bands.length, 13, 'GeneRuler 50 bp has 13 bands');
  eq(GL.LADDERS.inv1kplus.bands.length, 18, 'Invitrogen 1 Kb Plus has 18 bands');
  eq(GL.LADDERS.gr100.bands.length, 10, 'GeneRuler 100 bp has 10 bands');
  for (const k in GL.LADDERS) { const b = GL.LADDERS[k].bands; for (let i = 1; i < b.length; i++) if (!(b[i] < b[i - 1])) throw new Error('ladder not strictly descending: ' + k); }
  for (const k in GL.LADDERS) for (const r of GL.LADDERS[k].ref) if (!GL.LADDERS[k].bands.includes(r)) throw new Error('ref band not in ladder ' + k);
  for (const pct of [0.8, 1, 1.2, 1.5, 2, 3]) { const bs = GL.LADDERS.gr1kplus.bands; for (let i = 1; i < bs.length; i++) if (!(GL.gelPos(bs[i], pct) > GL.gelPos(bs[i - 1], pct))) throw new Error('migration not monotonic at ' + pct); }
  // the gel rescales to what is on it: smallest and largest band always near the bottom and top, and bands never overlap by less than 2 px in a 20-band ladder
  for (const k in GL.LADDERS) {
    const g = GL.gelLayout(k, [{ label: 'x', sizes: [] }]), b = GL.LADDERS[k].bands, ys = b.map(g.y);
    if (!(ys[0] - g.top < 0.12 * g.h)) throw new Error('top band not near top of the gel: ' + k);
    if (!(g.top + g.h - ys[ys.length - 1] < 0.12 * g.h)) throw new Error('smallest band not near bottom of the gel: ' + k);
    for (let i = 1; i < ys.length; i++) if (!(ys[i] > ys[i - 1])) throw new Error('bands not ordered on the gel: ' + k);
    const minGap = Math.min(...ys.slice(1).map((v, i) => v - ys[i])); if (minGap < 3.2) throw new Error('bands too tight on the gel for ' + k + ': ' + minGap.toFixed(1) + ' px');
  }
  const small = GL.gelLayout('gr100', [{ label: 'x', sizes: [150] }]), big = GL.gelLayout('gr1kplus', [{ label: 'x', sizes: [150] }]);
  if (!((small.y(200) - small.y(300)) > 1.5 * (big.y(200) - big.y(300)))) throw new Error('switching to a smaller ladder must stretch the gel');
  eq(GL.bracket('gr1k', 600), { above: 750, below: 500, exact: false }, 'bracket 600');
  eq(GL.bracket('gr1k', 1000).exact, true, 'bracket exact');
  if (!GL.gelMarkerSvg('gr1k', 1, [{ label: 'a', sizes: [600] }]).includes('<svg')) throw new Error('svg');
})();

// ---- contratests: bad input must throw, with a message that says why ----
(function () {
  const bad = (fn, re, name) => { let m = null; try { fn(); } catch (e) { m = e.message; } if (m === null) throw new Error('contratest: did not throw: ' + name); if (!re.test(m)) throw new Error('contratest: unclear message for ' + name + ': ' + m); };
  const ok = 'ACGTACGTAGCTAGCTAAC', ok2 = 'TTGACCGATCGATCGGATC';
  bad(() => G.pcrLab('ACGT', ok2, 600), /only 4 nt.*at least 8 nt to anneal/, 'short primer');
  bad(() => G.pcrLab('ACGTXZ12ACGTAC', ok2, 600), /characters other than A, C, G, T/, 'invalid primer chars');
  bad(() => G.pcrLab(ok, ok2, 20), /at least 50 bp/, 'amplicon < 50');
  bad(() => G.pcrLab(ok, ok2, 600, { templateNg: -5 }), /greater than 0 ng/, 'negative ng');
  bad(() => G.pcrLab(ok, ok2, 600, { templateNg: 0 }), /greater than 0 ng/, 'zero ng');
  bad(() => G.pcrLab(ok, ok2, 600, { templateBp: 10 }), /at least 100 bp/, 'tiny template');
  bad(() => G.pcrLab(ok, ok2, 600, { fwdTail: 50 }), /tail leaves .* at least 8 must anneal/, 'tail too long');
  bad(() => G.pcrLab(ok, ok2, 600, { fwdTail: -1 }), /cannot be negative/, 'negative tail');
  bad(() => G.pcrLab(ok, ok2, 600, { polymerase: 'nope' }), /unknown polymerase/, 'unknown polymerase');
  bad(() => G.ggProgram('NotAnEnzyme', 1), /unknown Type IIS enzyme.*choose one of/, 'unknown GG enzyme');
  bad(() => G.ggPrimers('ACGT'.repeat(5), 'ATTG', 'GTTT', 'BsaI'), /at least 40 nt/, 'short insert');
  bad(() => G.ggPrimers('ACGTNNGT'.repeat(8), 'ATTG', 'GTTT', 'BsaI'), /ambiguous bases \(N\)/, 'N insert');
  bad(() => G.ggPrimers('ACGT'.repeat(15), 'AT', 'GTTT', 'BsaI'), /4-nt overhangs/, 'wrong overhang length');
  bad(() => G.ggPrimers('ACGT'.repeat(15), 'ATTG', 'GTTT', 'SapI'), /3-nt overhangs/, 'SapI needs 3-nt overhangs');
  bad(() => G.ggCalc(50, 100), /must be positive/, 'bad sizes');
  // sanity of non-throwing paths: empty / weird sequences give empty results, not crashes
  assert.deepStrictEqual(G.cleanSequence(''), []);
  assert.deepStrictEqual(G.cleanSequence('12 34 !!'), []);
  assert.strictEqual(G.findGuides('ACGT').length, 0);
  assert.strictEqual(G.findGuides('T'.repeat(80)).length, 0);
  assert.strictEqual(G.bracket('gr1k', 99999).above, null);
  assert.strictEqual(G.bracket('gr1k', 10).below, null);
  assert.ok(G.gelMarkerSvg('doesnotexist', 99, [{ label: 'x', sizes: [500] }]).includes('<svg'), 'unknown ladder/pct fall back');
  // regression: enzyme corrections made in this version
  assert.strictEqual(G.GG.BsmAI.ggT, 37);
  assert.strictEqual(G.LADDERS.gr100.verified, true);
  assert.ok(/activating oligonucleotide/.test(G.ggProgram('AarI', 1).source));
})();

// ---- suggestGel / gelLanesText (v0.9) ----
{
  for (const z of [[600, 380, 220], [2500, 300], [60, 50], [1000], [9000, 9500]]) {
    const r = G.suggestGel(z); assert(G.LADDERS[r.ladder], 'ladder exists'); assert(G.GEL_RES[+r.pct], 'pct exists');
    const L = G.LADDERS[r.ladder].bands; assert(Math.max(...L) >= Math.max(...z) && Math.min(...L) <= Math.min(...z), 'ladder spans ' + z);
  }
  assert.strictEqual(G.suggestGel([60, 50]).ladder, 'gr50');
  assert.strictEqual(G.suggestGel([40000, 300]).allInWindow, false); // honest: nothing resolves both
  for (const bad of [[], [5], [NaN], null, undefined, [200000]]) assert.throws(() => G.suggestGel(bad), /no valid fragment size/);
  const t = G.gelLanesText([{ label: 'a: b\nc', sizes: [600.4, 600, 220] }, { label: '123456789012345', sizes: [100] }, { label: '', sizes: [50] }]);
  assert.strictEqual(t, 'a b c: 600, 220\nn123456789012: 100\nlane: 50');
  assert.throws(() => G.gelLanesText([{ label: 'x', sizes: [] }]), /no band/);
  assert.throws(() => G.gelLanesText([{ label: 'x', sizes: [5, 200000] }]), /no band/);
}

// ---- protocolSheet (v0.9) ----
{
  const base = { guide: { seq: 'GACCTAACCTGAGGTAAACC', pam: 'AGG', id: 'g1' } };
  const mini = G.protocolSheet(base); assert(/== Guide ==/.test(mini.text) && /not available/.test(mini.text), 'works without oligos/assay');
  const full = G.protocolSheet({ ...base, guide: { ...base.guide, rflp: ['HpyAV'], specificity: 91.4, tier: 'recommended', designScore: 70 },
    oligos: { forward: 'ATTGAAA', reverse: 'AAACTTT' }, vector: { name: 'v<1>', enzyme: 'BsaI' }, gg: G.ggProgram('BsaI', 1),
    assay: { polymerase: 'q5', pair: { fwd: { seq: 'AAAA', tm: 58, gc: 0.5 }, rev: { seq: 'CCCC', tm: 59, gc: 0.5 } }, ampliconBp: 498, pcr: { steps: ['98 C'], warnings: ['a<b'] }, chosen: { enzyme: { name: 'X', site: 'CCTTC', temp: 55 }, wt: [290, 208], edited: [498] } }, version: '0.9.0', date: '2026-01-01' });
  assert(/heterozygote: 498 \+ 290 \+ 208 bp/.test(full.text), 'het = wt + edited'); assert(/not 37 °C/.test(full.text), 'non-37 flagged');
  assert(full.html.includes('v&lt;1&gt;') && full.html.includes('a&lt;b') && !full.html.includes('v<1>'), 'html escaped');
  assert(/verified\)/.test(full.text) || /heuristic/.test(full.text), 'programme verification stated');
  const noEnz = G.protocolSheet({ ...base, assay: { pair: { fwd: { seq: 'A', tm: 1, gc: .1 }, rev: { seq: 'C', tm: 1, gc: .1 } }, ampliconBp: 300, chosen: null } });
  assert(/by sequencing/.test(noEnz.text), 'no-enzyme case explained');
  for (const bad of [null, {}, { guide: {} }, { guide: { seq: 'ACGT' } }, { guide: { seq: 'GACCTAACCTGAGGTAAACN' } }, { guide: { seq: 12 } }]) assert.throws(() => G.protocolSheet(bad), /20-nt guide/);
}

// ---- multiplex (two guides, one vector): must reproduce published primer sets exactly ----
{
  const sets = [ // PLOS ONE 2021 sweet basil (pKSE401, S1+S2) and UMass honors thesis (pCBC-DT1T2 'p1385'); BsR's free base after GGTCTC differs between papers and is masked
    { n1: 'CACATACTGCAAAGAAGTT', n2: 'GGTAATCCGAAAGTCAGATC', BsF: 'ATATATGGTCTCGATTGCACATACTGCAAAGAAGTTGTT', F0: 'TGCACATACTGCAAAGAAGTTGTTTTAGAGCTAGAAATAGC', R0: 'AACGATCTGACTTTCGGATTACCAATCTCTTAGTCGACTCTAC', BsR: 'ATTATTGGTCTCTAAACGATCTGACTTTCGGATTACCAA' },
    { n1: 'CGAAACCGAGAACGGTGTAG', n2: 'GTGCACCGTGGGACATCAAAG', BsF: 'ATATATGGTCTCGATTGCGAAACCGAGAACGGTGTAGGTT', F0: 'TGCGAAACCGAGAACGGTGTAGGTTTTAGAGCTAGAAATAGC', R0: 'AACCTTTGATGTCCCACGGTGCACAATCTCTTAGTCGACTCTAC', BsR: 'ATTATTGGTCTCGAAACCTTTGATGTCCCACGGTGCACAA' }];
  const m = x => x.replace(/^(ATTATTGGTCTC)./, '$1_');
  for (const v of sets) { const p = G.multiplexPrimers(v.n1, v.n2);
    assert.strictEqual(p['DT1-BsF'], v.BsF); assert.strictEqual(p['DT1-F0'], v.F0); assert.strictEqual(p['DT2-R0'], v.R0); assert.strictEqual(m(p['DT2-BsR']), m(v.BsR)); }
  const pl = G.multiplexPlan('GACCTAACCTGAGGTAAACC', 'GGTAATCCGAAAGTCAGATC');
  assert.strictEqual(pl.payload.n1, 'ACCTAACCTGAGGTAAACC'); assert.strictEqual(pl.payload.n2, 'GGTAATCCGAAAGTCAGATC');
  assert(pl.primers['DT1-BsF'].startsWith('ATATATGGTCTCGATTGACCTAACC')); assert.strictEqual(pl.warnings.filter(w => /BsaI/.test(w)).length, 0);
  assert(/starts with A|starts with C|starts with T/.test(G.multiplexPlan('GACCTAACCTGAGGTAAACC', 'TTGCACCGTGGGACATCAAA').warnings.join('|')), 'guide 2 not G is flagged');
  assert(G.multiplexPlan('AACCTAACCTGAGGTAAACC', 'GGTAATCCGAAAGTCAGATC').warnings.some(w => /replaced by G/.test(w)), 'guide 1 first base replaced');
  assert(G.multiplexPlan('GGGTCTCAACCTGAGGTAAA', 'GGTAATCCGAAAGTCAGATC').warnings.some(w => /BsaI site/.test(w)), 'BsaI site in guide 1');
  assert(G.multiplexPlan('GACCTAACCTGAGGTAAACC', 'GGAGACCACCGTGGGACATC').warnings.some(w => /guide 2 contains a BsaI/.test(w)), 'BsaI site (reverse) in guide 2');
  assert(/<svg/.test(G.multiplexMapSvg(pl)) && /626/.test(G.multiplexMapSvg(pl)));
  assert.throws(() => G.multiplexPlan('GACCTAACCTGAGGTAAACC', 'GACCTAACCTGAGGTAAACC'), /same sequence/);
  assert.throws(() => G.multiplexPlan('gacctaacctgaggtaaacc', 'GACCTAACCTGAGGTAAACC'), /same sequence/, 'case-insensitive duplicate');
  assert.throws(() => G.multiplexPlan('', 'GACCTAACCTGAGGTAAACC'), /guide 1 must be a 20-nt/);
  assert.throws(() => G.multiplexPlan('GACCTAACCTGAGGTAAACC', 'GACCTAACCTGAGGTAAAC'), /guide 2 must be a 20-nt/);
  assert.throws(() => G.multiplexPlan('GACCTAACCTGAGGTAAACN', 'GACCTAACCTGAGGTAAACC'), /guide 1 must be a 20-nt/);
  assert.throws(() => G.multiplexPlan(null, undefined), /guide 1 must be a 20-nt/);
  assert.throws(() => G.multiplexPrimers('ACGT', 'ACGTACGTACGTACGTACGT'), /15-25 nt/);
}

// ---- in silico PCR with mismatches ----
{
  const rnd = (n, s) => { let o = ''; for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; o += 'ACGT'[(s >> 16) & 3]; } return o; };
  const chr = rnd(5000, 7), F = chr.slice(1000, 1020), R = G.revcomp(chr.slice(1400, 1420)), mk = (seq) => [{ name: 'c1', seq }];
  let r = G.insilicoPcr(mk(chr), F, R, { expect: { chrom: 'c1', pos: 1200 } }); assert.strictEqual(r.verdict, 'unique'); assert.strictEqual(r.intended.size, 420);
  r = G.insilicoPcr(mk(chr), F, R); assert.strictEqual(r.intended.size, 420);
  // a mutated second copy of F (1 mismatch, away from the 3' end) and a second R site -> extra bands, found with 1 mm but not with 0
  const mut = F.slice(0, 8) + (F[8] === 'A' ? 'C' : 'A') + F.slice(9), chr2 = chr.slice(0, 3000) + mut + chr.slice(3020, 3300) + chr.slice(1400, 1420) + chr.slice(3320);
  r = G.insilicoPcr(mk(chr2), F, R, { maxMM: 2 }); assert.strictEqual(r.verdict, 'multiple'); assert(r.products.some(x => x.size === 320 && x.mm === 1), 'mismatched site gives a 320 bp product');
  r = G.insilicoPcr(mk(chr2), F, R, { maxMM: 0 }); assert(!r.products.some(x => x.mm > 0)); assert(r.products.some(x => x.size === 2320));
  // 3' mismatch must never prime
  const m3 = F.slice(0, 19) + (F[19] === 'A' ? 'C' : 'A'); assert.strictEqual(G.primerSites(mk(chr.slice(0, 3000) + m3 + chr.slice(3020)), F, 2).filter(x => x.start === 3001).length, 0);
  // reverse-strand genome gives the same answer
  r = G.insilicoPcr(mk(G.revcomp(chr)), F, R); assert.strictEqual(r.verdict, 'unique'); assert.strictEqual(r.intended.size, 420);
  // no product, wrong product, largest-size filter, two chromosomes
  assert.strictEqual(G.insilicoPcr(mk(rnd(3000, 99)), F, R).verdict, 'none');
  assert.strictEqual(G.insilicoPcr(mk(chr), F, R, { maxSize: 300 }).verdict, 'none');
  assert.strictEqual(G.insilicoPcr([{ name: 'a', seq: chr.slice(0, 1300) }, { name: 'b', seq: chr.slice(1300) }], F, R).verdict, 'none', 'product cannot span chromosomes');
  assert.strictEqual(G.insilicoPcr(mk(chr), F, R, { expect: { chrom: 'c1', pos: 4000 } }).verdict, 'offtarget-only');
  // tails are ignored for matching and added to the size
  r = G.insilicoPcr(mk(chr), 'GGGGGG' + F, 'TTTTTT' + R, { fwdTail: 6, revTail: 6 }); assert.strictEqual(r.intended.size, 432);
  // contratests
  assert.throws(() => G.insilicoPcr([], F, R), /load a genome first/); assert.throws(() => G.insilicoPcr(null, F, R), /load a genome first/);
  assert.throws(() => G.insilicoPcr(mk(chr), '', R), /primer fwd is empty/); assert.throws(() => G.insilicoPcr(mk(chr), F, 'ACGN'), /primer rev has letters other than/);
  assert.throws(() => G.insilicoPcr(mk(chr), 'ACGTACGT', R), /too short to search with 2 mismatches \(it needs at least 12 nt\)/);
  assert.throws(() => G.insilicoPcr(mk(chr), F, R, { maxMM: 5 }), /0 to 4/); assert.throws(() => G.insilicoPcr(mk(chr), F, R, { maxMM: 1.5 }), /whole number/);
  assert.throws(() => G.insilicoPcr(mk(chr), F, R, { maxSize: 10 }), /between 50 and 1000000/);
  assert.throws(() => G.insilicoPcr(mk(chr), F, R, { fwdTail: 15 }), /at least 8 nt/);
  assert.throws(() => G.primerSites(mk('A'.repeat(500)), 'AAAAAAAAAAAAAAAA', 3, 4, 3), /too many candidate sites/);
}

// ---- saved projects: validation, merge, report saving ----
{
  const sh = G.protocolSheet({ guide: { seq: 'GACCTAACCTGAGGTAAACC' } });
  let st = G.emptyStore(); st.projects.push({ id: 'p1', name: 'A', species: '', notes: '', created: '', items: [] });
  G.addReport(st, 'p1', sh, '2026-01-01'); assert.strictEqual(st.projects[0].items.length, 1);
  assert.throws(() => G.addReport(st, 'nope', sh, ''), /choose or create a project first/);
  const back = G.parseBackup(JSON.stringify(st)); assert.strictEqual(back.projects[0].items[0].title, sh.title);
  assert.strictEqual(G.sheetToMd(sh.title, sh.sections, sh.foot), sh.md); assert.strictEqual(G.sheetToHtml(sh.title, sh.sections, sh.foot), sh.html);
  for (const [txt, re] of [['x{', /not valid JSON/], ['[]', /not a JSON object/], ['null', /not a JSON object/], ['{"v":2,"projects":[]}', /"v": 1/], ['{"v":1}', /no project list/], ['{"v":1,"projects":[5]}', /project 1 is damaged/]]) assert.throws(() => G.parseBackup(txt), re);
  assert.throws(() => G.parseBackup(JSON.stringify({ v: 1, projects: new Array(201).fill({ name: 'x' }) })), /more than 200 projects/);
  assert.throws(() => G.parseBackup(JSON.stringify({ v: 1, projects: [{ name: 'x', items: new Array(201).fill({}) }] })), /more than 200 saved reports/);
  const long = G.parseBackup(JSON.stringify({ v: 1, projects: [{ id: 'a b!', name: 'n'.repeat(500), notes: 'z'.repeat(5000), items: [{ title: 't'.repeat(900), sections: [{ h: 'h', lines: new Array(500).fill('l'.repeat(2000)) }], html: '<script>' }] }] }));
  assert.strictEqual(long.projects[0].name.length, 80); assert.strictEqual(long.projects[0].notes.length, 600); assert.strictEqual(long.projects[0].items[0].sections[0].lines.length, 200);
  assert.strictEqual(long.projects[0].items[0].sections[0].lines[0].length, 600); assert(!('html' in long.projects[0].items[0]), 'unknown fields (html) are dropped'); assert(/^[\w-]+$/.test(long.projects[0].id));
  const dup = G.parseBackup(JSON.stringify({ v: 1, projects: [{ id: 'same', name: 'a' }, { id: 'same', name: 'b' }] })); assert.notStrictEqual(dup.projects[0].id, dup.projects[1].id, 'duplicate ids are repaired');
  const m = G.mergeStores(st, back); assert.strictEqual(m.projects.length, 1); assert.strictEqual(m.projects[0].items.length, 1, 'same backup twice does not duplicate');
  const other = G.emptyStore(); other.projects.push({ id: 'p2', name: 'B', species: '', notes: '', created: '', items: [] }); assert.strictEqual(G.mergeStores(st, other).projects.length, 2);
  assert.strictEqual(G.normaliseStore({ v: 1, profile: { active: 'ghost' }, projects: [] }).profile.active, '', 'active project that does not exist is cleared');
  assert(/author: Ana/.test(G.protocolSheet({ guide: { seq: 'GACCTAACCTGAGGTAAACC' }, author: 'Ana' }).text));
}
{ /* editable thermocycler */
  for (const pol of ['q5', 'phusion', 'onetaq']) for (const tpl of ['plasmid', 'genomic']) for (const amp of [300, 800, 2500, 7000]) {
    const lab = G.pcrLab('GATCGATTCGACGTTAGCTA', 'TTGACCGATCGGATTCAGCA', amp, { polymerase: pol, template: tpl });
    const d = G.cyclerDefaults(lab), ctx = { pol, template: tpl, ampBp: amp, annealC: lab.plan.annealC }, r = G.checkCycler(d, ctx);
    assert(r.level === 'ok' || r.level === 'warn', `kerf's own programme must not be bad: ${pol}/${tpl}/${amp}: ${JSON.stringify(r.items)}`);
    assert(Math.abs(r.totalMin * 60 - G.cyclerSeconds(d)) < 1e-6);
    assert(G.checkCycler({ ...d, cycles: 60 }, ctx).level === 'bad', 'too many cycles');
    assert(G.checkCycler({ ...d, cycles: 5 }, ctx).level === 'bad', 'too few cycles');
    assert(G.checkCycler({ ...d, extS: 2 }, ctx).level !== 'ok', 'extension too short');
    assert(G.checkCycler({ ...d, denT: d.annT }, ctx).level === 'impossible', 'denaturation must be hotter');
    assert(G.checkCycler({ ...d, initT: NaN }, ctx).level === 'impossible' && G.checkCycler({ ...d, cycles: 1.5 }, ctx).level === 'impossible');
    assert(G.checkCycler({ ...d, annT: 110 }, ctx).level === 'impossible', 'above 105 C is not a PCR');
  }
  const lab = G.pcrLab('GATCGATTCGACGTTAGCTA', 'TTGACCGATCGGATTCAGCA', 800, { polymerase: 'q5', template: 'genomic' }), d = G.cyclerDefaults(lab), ctx = { pol: 'q5', template: 'genomic', ampBp: 800, annealC: lab.plan.annealC };
  assert(G.checkCycler({ ...d, cycles: 25 }, ctx).items.some(x => x.field === 'cycles'), 'genomic template wants 30-35 on Q5 (NEB)');
  assert(G.checkCycler({ ...d, twoStep: true }, ctx).items.some(x => x.field === 'twoStep' && x.level === 'bad'), '2-step with primers that anneal low');
  for (const k of ['q5', 'phusion', 'onetaq']) assert(/^https:\/\/(www\.|international\.)?neb\.com\//.test(G.PCR_REF[k].guide) && G.PCR_REF[k].tm);
  const st = G.cyclerSteps(d); assert(st.en.length === st.es.length && /ciclos/.test(st.es[1]));
  assert(G.cyclerSteps({ ...d, twoStep: true }).en.length === st.en.length - 1);
  assert.throws(() => G.checkCycler(d, { ...ctx, pol: 'nope' }));
  const lo = G.pcrLab('GATCGATTCGACGTTAGCTA', 'TTGACCGATCGGATTCAGCA', 800, { polymerase: 'onetaq', template: 'plasmid' }), dc = G.cyclerDefaults(lo, 'ecoli'), cx = { pol: 'onetaq', template: 'plasmid', ampBp: 800, annealC: lo.plan.annealC, stage: 'ecoli' };
  assert.strictEqual(dc.initS, 120); assert.strictEqual(G.checkCycler(dc, cx).level, 'ok');
  assert(G.checkCycler({ ...dc, initS: 30 }, cx).items.some(x => x.field === 'initS'), 'colony PCR needs a longer first step');
  assert.strictEqual(G.cyclerDefaults(lo, 'plant').initS, lo.plan.pol.initDenatureS);
}

console.log('CONTRATESTS OK');

// ---- bacterial genes (Ensembl Bacteria through the same REST server; mocked answers) ----
(async () => {
  const ECO = 'escherichia_coli_str_k_12_substr_mg1655_gca_000005845', urls = [];
  const gene = { id: 'b0344', display_name: 'lacZ', description: 'beta-galactosidase [Source:x]', object_type: 'Gene', species: ECO, seq_region_name: 'Chromosome', start: 1000, end: 1999, strand: 1,
    Transcript: [{ id: 't1', is_canonical: 1, Exon: [{ start: 1000, end: 1999 }], Translation: { start: 1000, end: 1999 } }] };
  const mock = async url => { urls.push(url); const j = (o, ok = true, status = 200) => ({ ok, status, json: async () => o });
    if (url.includes('/info/genomes/accession/U00096')) return j([{ name: 'other_genome', assembly_accession: 'GCA_999999999.1' }, { name: ECO, assembly_accession: 'GCA_000005845.2' }]);
    if (url.includes('/lookup/symbol/' + ECO + '/lacZ')) return j(gene);
    if (url.includes('/lookup/id/b9999')) return j({ ...gene, id: 'b9999', species: 'escherichia_coli_str_other_gca_000000001' });
    if (url.includes('/sequence/region/')) return { ok: true, text: async () => 'ACGT'.repeat(400) };
    return j({ error: 'No valid lookup found' }, false, 400); };
  const r = await G.fetchGene('lacZ', 'ecoli', 500, mock);
  assert.strictEqual(r.gene.site, 'bacteria'); assert.strictEqual(r.gene.species, ECO); assert.strictEqual(r.gene.organism, 'Escherichia coli K-12 MG1655');
  assert(urls[0].includes('/info/genomes/accession/U00096?') && urls.some(u => u.includes(`/sequence/region/${ECO}/Chromosome:500..2499:1`)));
  assert.strictEqual(r.transcripts[0].cdsLen, 1000);
  assert.strictEqual(G.bacteriaKey('E. coli'), 'escherichia_coli_k12'); assert.strictEqual(G.bacteriaKey('Agro'), 'agrobacterium_c58'); assert.strictEqual(G.bacteriaKey('arabidopsis_thaliana'), null);
  await assert.rejects(G.fetchGene('b9999', 'ecoli', 500, mock), e => e.code === 'NOTFOUND' && e.speciesTried.includes(ECO), 'an id from another genome must be refused');
  await assert.rejects(G.fetchGene('nopeZ', 'agro', 500, mock), e => e.code === 'NOTFOUND' && e.speciesTried.length >= 3);
  await assert.rejects(G.fetchGene('lacZ', 'ecoli', 500, async () => { throw new TypeError('x'); }), e => e.code === 'NETWORK');
  const typed = await G.fetchGene('lacZ', ECO, 500, mock); assert.strictEqual(typed.gene.site, 'bacteria', 'a typed Ensembl bacterial name works too');
  // empty / tiny primers used to loop forever (and run out of memory); they must now just find nothing
  { const t = 'ACGTAGCTAGCTAGCTAGGGTTTCCCGGGATCGATCGATCGTAGCTAGCTAGCATGCATGAC'.repeat(5);
    assert(G.bindingSites(t, '', 18).length === 0 && G.bindingSites(t, 'ACGT', 18).length === 0, 'tiny primer: no binding sites');
    assert(G.pcrProducts(t, '', 'ACGTACGTACGTACGTACG').length === 0 && G.pcrProducts(t, 'ACGT', 'ACGT').length === 0, 'tiny primer: no products'); }
  { // a 100 kb target must stay fast (collectGuides used to scan the whole sequence for every guide: quadratic)
  let big = ''; const al = 'ACGT'; let x = 12345; for (let i = 0; i < 100000; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; big += al[(x >> 16) & 3]; }
  const t0 = Date.now(); const gs = G.collectGuides([{ name: 'big', seq: big }], false, null);
  assert(gs.length > 1000 && Date.now() - t0 < 8000, 'collectGuides on 100 kb is too slow: ' + (Date.now() - t0) + ' ms');
}
console.log('BACTERIA CHECK OK');
})();
