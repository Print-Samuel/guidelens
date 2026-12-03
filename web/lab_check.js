// Checks for the lab-workflow functions of the web core (run by tests/test_web_lab.py)
const G = require('./guidelens_core.js'); const assert = require('assert');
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
assert.strictEqual(G.ggProgram('BbsI', 1).verified, false);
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
console.log('LAB CHECK OK');
