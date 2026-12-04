// Combination sweep: every enzyme x polymerase x template x odd input must either give finite numbers or throw a clear one-line message.
const G = require('./kerf_core.js'), assert = require('assert');
let seed = 12345; const rnd = n => { let o = ''; for (let i = 0; i < n; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; o += 'ACGT'[(seed >> 16) & 3]; } return o; };
const bad = [], note = (w, m) => bad.push(w + ': ' + m);
const walk = (x, path, w) => { if (typeof x === 'number' && !Number.isFinite(x)) note(w, 'non-finite at ' + path); else if (typeof x === 'string' && /NaN|undefined|\[object/.test(x)) note(w, 'bad text at ' + path + ': ' + x.slice(0, 60)); else if (x && typeof x === 'object') for (const k of Object.keys(x)) walk(x[k], path + '.' + k, w); };
const stat = {}; const run = (w, f) => { const k = w.split(' ')[0].replace(/#.*/, ''); stat[k] = stat[k] || [0, 0]; try { const r = f(); stat[k][0]++; walk(r, 'result', w); return r; } catch (e) { stat[k][1]++; (globalThis.__msgs ||= {})[k + ': ' + String(e && e.message).slice(0, 110)] = 1 + ((globalThis.__msgs || {})[k + ': ' + String(e && e.message).slice(0, 110)] || 0); if (!(e instanceof Error) || !e.message || e.message.includes('\n') || /undefined|NaN|Cannot read|is not a function|is not iterable/.test(e.message)) note(w, 'unclear error: ' + (e && e.message)); return null; } };
let n = 0;
// 1. Type IIS enzymes: programme, primers, simulated clone, colony PCR, oligos
for (const enz of Object.keys(G.GG)) for (const nIns of [1, 2, 3, 5, 8]) { n++; run(`ggProgram ${enz} x${nIns}`, () => G.ggProgram(enz, nIns)); }
const TIIS = Object.keys(G.GG).filter(e => G.TYPE_IIS[e]);
for (const enz of TIIS) {
  const [site, c1, c2] = G.TYPE_IIS[enz], ov = c2 - c1, rc = G.revcomp;
  for (const [L0, R0] of [['ATTGACGT', 'GTTTACGT'], ['CACCACGT', 'GTTTACGT'], ['TGCCACGT', 'GGCAACGT']]) {
    const L = L0.slice(0, ov), R = R0.slice(0, ov), insert = rnd(180), N = 'A'.repeat(c1); n++;
    const clean = x => { while (new RegExp(site + '|' + rc(site)).test(x)) x = rnd(x.length); return x; };
    const vec = clean(rnd(400)) + L + N + rc(site) + clean(rnd(60)) + site + N + R + clean(rnd(400));
    run(`ggPrimers ${enz} ${L}/${R}`, () => G.ggPrimers(insert, L, R, enz));
    run(`scanSlot ${enz}`, () => G.scanSlot(vec, enz));
    const body = L + insert + R;
    run(`simulateGG ${enz}`, () => G.simulateGG(vec, enz, body));
    run(`colonyPcr ${enz}`, () => G.colonyPcr(vec, enz, body, vec.slice(250, 270), rc(vec.slice(vec.length - 270, vec.length - 250))));
  }
}
// 2. polymerase x template x amount for the PCR lab
const f = 'GATCGATTCGACGTTAGCTA', r = 'TTGACCGATCGGATTCAGCA';
for (const pol of Object.keys(G.POLYMERASES)) for (const tpl of ['plasmid', 'genomic']) for (const amp of [100, 350, 1200, 4000, 9000]) for (const ng of [0.001, 1, 10, 500]) for (const bp of [100, 5000, 1.3e8]) { n++; run(`pcrLab ${pol}/${tpl}/${amp}/${ng}/${bp}`, () => G.pcrLab(f, r, amp, { polymerase: pol, template: tpl, templateNg: ng, templateBp: bp })); }
// 3. Guides and assays on many random sequences, incl. short, repetitive, N-rich, lowercase and with all promoters
const seqs = [rnd(60), rnd(200), rnd(900), rnd(3000), rnd(5000), rnd(2400), 'A'.repeat(500), 'AC'.repeat(1500), rnd(1000).replace(/A/g, 'N'), rnd(2000).toLowerCase(), rnd(800) + 'N'.repeat(100) + rnd(800), 'GGG'.repeat(300)];
for (const [i, sq] of seqs.entries()) {
  const u = sq.toUpperCase().replace(/[^ACGT]/g, 'N');
  let gs = run(`findGuides #${i}`, () => G.findGuides('t', u)) || [];
  const central = gs.filter(g => g.start > 600 && g.start < u.length - 600);
  for (const g of (central.length ? central.slice(0, 8) : gs.slice(0, 3))) {
    n++;
    const a = run(`buildAssay #${i} ${g.id}`, () => G.buildAssay(g, u, 1, [{ name: 't', seq: u }], ['q5', 'phusion', 'onetaq'][i % 3]));
    for (const e of Object.keys(G.PRESETS)) run(`designOligos ${e}`, () => G.designOligos(g.seq, G.PRESETS[e], g.id));
    run(`geneModel-free: locus ${g.id}`, () => G.locus(g));
    if (a) run(`protocolSheet #${i}`, () => G.protocolSheet({ guide: { seq: g.seq, pam: g.pam, id: g.id, locus: G.locus(g), tier: 'x', designScore: g.designScore }, assay: { polymerase: 'q5', pair: a.pair, ampliconBp: a.ampliconSeq.length, pcr: a.pcr, chosen: a.chosen }, version: G.VERSION, date: 'd' }));
    if (a) run(`insilicoPcr #${i}`, () => G.insilicoPcr([{ name: 't', seq: u }], a.pair.fwd.seq, a.pair.rev.seq, { maxMM: i % 4 }));
    if (a) run(`gel #${i}`, () => { const o = a.chosen; if (o) { const sg = G.suggestGel([...o.wt, ...o.edited]); return [G.gelMarkerSvg(sg.ladder, +sg.pct, [{ label: 'x', sizes: o.wt }]), G.gelLanesText([{ label: 'wt', sizes: o.wt }])]; } return null; });
  }
  if (central.length > 3) { n++; run(`deletionPlan #${i}`, () => G.deletionPlan(u, central[0].start, central[central.length - 1].start, [{ name: 't', seq: u }])); run(`knockinPlan #${i}`, () => G.knockinPlan(u, Math.floor(u.length / 2), 800, 500, 500, [{ name: 't', seq: u }])); }
}
// 4. every ladder x every agarose % x odd lane sets
for (const lad of Object.keys(G.LADDERS)) for (const pct of Object.keys(G.GEL_RES)) for (const lanes of [[{ label: 'a', sizes: [100] }], [{ label: 'a', sizes: [100000, 10] }], [{ label: 'a', sizes: [500, 500, 500] }], new Array(8).fill({ label: 'l', sizes: [250, 2000] })]) { n++; run(`gel ${lad}/${pct}`, () => G.gelMarkerSvg(lad, +pct, lanes)); }
// 5. multiplex: every pair from a pool, incl. identical bases at the edges
const pool = ['GACCTAACCTGAGGTAAACC', 'GGTAATCCGAAAGTCAGATC', 'TTTTTTTTTTTTTTTTTTTT', 'GCGCGCGCGCGCGCGCGCGC', 'AGGTCTCAAAAAAAAAAAAA', 'CCCCCCCCCCCCCCCCCCCC'];
for (const a of pool) for (const b of pool) { n++; if (a !== b) run('multiplex', () => G.multiplexPlan(a, b)); else assert.throws(() => G.multiplexPlan(a, b)); }
console.log('combinations tried:', n); if (process.env.MSGS) console.log(globalThis.__msgs); console.log('ok/throws by function:', JSON.stringify(stat));
if (bad.length) { console.log('PROBLEMS (' + bad.length + '):'); [...new Set(bad)].slice(0, 40).forEach(x => console.log(' -', x)); process.exit(1); }
console.log('AUDIT MATRIX OK');
