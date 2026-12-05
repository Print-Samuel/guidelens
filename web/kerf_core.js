/* Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file. */
/* kerf core: a line-by-line port of the Python package so the web page gives the same results.
   Pure functions, no DOM. Works in the browser (window.GL) and in Node (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GL = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = '1.0.0';
  const PROVENANCE = { name: 'Kerf', author: 'Samuel Ubiedo Cerqueira', year: 2026, repo: 'https://github.com/Print-Samuel/kerf', email: 'kerfcrispr@gmail.com' };
  const COMP = { A: 'T', C: 'G', G: 'C', T: 'A', N: 'N' };
  function revcomp(s) { let o = ''; for (let i = s.length - 1; i >= 0; i--) o += COMP[s[i]] || 'N'; return o; }
  function gcFraction(s) { let n = 0; for (const c of s) if (c === 'G' || c === 'C') n++; return n / s.length; }

  /* ---------- FASTA ---------- */
  function parseFasta(text) {
    const recs = []; let name = null, chunks = [];
    const push = () => { if (name !== null) recs.push({ name, seq: chunks.join('').toUpperCase().replace(/[^ACGT]/g, 'N') }); };
    for (let line of text.split(/\r?\n/)) {
      line = line.trim(); if (!line) continue;
      if (line[0] === '>') { push(); const h = line.slice(1).trim(); name = h ? h.split(/\s+/)[0] : ''; chunks = []; }
      else if (name !== null) chunks.push(line);
    }
    push();
    return recs;
  }
  function cleanSequence(text) { // plain pasted sequence or FASTA -> [{name, seq}]
    if (text.includes('>')) return parseFasta(text);
    const seq = text.replace(/[^A-Za-z]/g, '').toUpperCase().replace(/[^ACGT]/g, 'N');
    return seq ? [{ name: 'target', seq }] : [];
  }

  /* ---------- design score ---------- */
  function hasHairpin(seq, k = 5, minLoop = 3) {
    for (let i = 0; i + k <= seq.length; i++) {
      const rc = revcomp(seq.slice(i, i + k));
      if (seq.slice(i + k + minLoop).includes(rc)) return true;
    }
    return false;
  }
  function designScore(seq, promoter = 'u6') {
    let score = 100; const reasons = [], flags = [];
    const gc = gcFraction(seq), pct = Math.round(100 * gc).toString() + '%';
    const pctPy = (100 * gc).toFixed(0) + '%';
    if (gc < 0.30 || gc > 0.80) { score -= 25; reasons.push(`GC content ${pctPy} is outside 30-80% (-25)`); flags.push('gc_extreme'); }
    else if (gc < 0.40 || gc > 0.70) { score -= 10; reasons.push(`GC content ${pctPy} is outside the 40-70% sweet spot (-10)`); }
    if ((promoter === 'u6' || promoter === 'u3') && seq.includes('TTTT')) {
      score -= 40; reasons.push('contains TTTT, which terminates transcription from U6/U3 (RNA polymerase III) promoters (-40)'); flags.push('pol3_terminator');
    }
    if (seq.includes('GGGG')) { score -= 15; reasons.push('contains a GGGG run (-15)'); }
    if (promoter === 'u6' && seq[0] !== 'G') { score -= 10; reasons.push('does not start with G, which U6 transcription prefers; add a G (-10)'); }
    else if (promoter === 'u3' && seq[0] !== 'A') { score -= 10; reasons.push('does not start with A, which U3 transcription prefers; add an A (-10)'); }
    if (hasHairpin(seq)) { score -= 10; reasons.push('can fold back on itself (a 5-bp stem) (-10)'); }
    return { score: Math.max(score, 0), reasons, flags };
  }

  /* ---------- guides ---------- */
  function findGuides(chrom, seq, offset = 0, inGenome = true) {
    const found = []; let re = /(?=([ACGT]{20})([ACGT]GG))/g, m;
    while ((m = re.exec(seq))) { const i = m.index; found.push({ seq: m[1], pam: m[2], chrom, start: offset + i + 1, end: offset + i + 23, strand: '+', inGenome }); re.lastIndex = i + 1; }
    re = /(?=(CC[ACGT])([ACGT]{20}))/g;
    while ((m = re.exec(seq))) { const i = m.index; found.push({ seq: revcomp(m[2]), pam: revcomp(m[1]), chrom, start: offset + i + 1, end: offset + i + 23, strand: '-', inGenome }); re.lastIndex = i + 1; }
    found.sort((a, b) => a.start - b.start || (a.strand < b.strand ? -1 : a.strand > b.strand ? 1 : 0));
    found.forEach((g, n) => { g.id = 'g' + String(n + 1).padStart(3, '0'); });
    return found;
  }
  const locus = g => `${g.chrom}:${g.start}-${g.end}(${g.strand})`;

  /* ---------- off-targets (MIT score, pigeonhole scan) ---------- */
  const WEIGHTS = [0.0, 0.0, 0.014, 0.0, 0.0, 0.395, 0.317, 0.0, 0.389, 0.079, 0.445, 0.508, 0.613, 0.851, 0.732, 0.828, 0.615, 0.804, 0.685, 0.583];
  function mitSiteScore(mm) {
    const n = mm.length; if (n === 0) return 100.0;
    let s1 = 1.0; for (const p of mm) s1 *= 1.0 - WEIGHTS[p];
    let s2 = 1.0;
    if (n > 1) { const d = (mm[n - 1] - mm[0]) / (n - 1); s2 = 1.0 / (((19 - d) / 19) * 4 + 1); }
    return 100.0 * s1 * s2 / (n * n);
  }
  const specificity = scores => { let t = 0; for (const s of scores) t += s; return 10000.0 / (100.0 + t); };
  function makeBlocks(nb) {
    const size = Math.floor(20 / nb), extra = 20 % nb, out = []; let start = 0;
    for (let b = 0; b < nb; b++) { const end = start + size + (b < extra ? 1 : 0); out.push([start, end]); start = end; }
    return out;
  }
  const tick = () => new Promise(r => setTimeout(r, 0));
  // Genome scan: the sequence is turned into 2-bit codes (A0 C1 G2 T3, anything else 4) and guides are looked up by integer block keys
  // (pigeonhole: with k mismatches allowed, at least one of k+1 blocks matches exactly). Same hits, same order as the string version.
  const CODE = new Uint8Array(256).fill(4); CODE[65] = 0; CODE[67] = 1; CODE[71] = 2; CODE[84] = 3;
  async function scanGenome(chroms, guides, maxMm = 3, onProgress) {
    const blocks = makeBlocks(maxMm + 1), nb = blocks.length;
    const gcodes = guides.map(g => { const a = new Uint8Array(20); for (let k = 0; k < 20; k++) a[k] = CODE[g.seq.charCodeAt(k)]; return a; });
    const tables = blocks.map(() => new Map());
    gcodes.forEach((a, gi) => blocks.forEach(([s, e], b) => { let key = 0; for (let k = s; k < e; k++) key = key * 4 + a[k]; const t = tables[b]; const l = t.get(key); if (l) l.push(gi); else t.set(key, [gi]); }));
    const hits = [], total = chroms.reduce((a, c) => a + c.seq.length, 0); let done = 0, lastYield = Date.now();
    const W = 1 << 21, LET = 'ACGT', site = new Uint8Array(20), tried = new Int32Array(guides.length).fill(-1); let stamp = 0;
    for (const { name, seq } of chroms) {
      for (let pos = 0; pos < seq.length; pos += W) {
        const sub = seq.slice(pos, pos + W + 22), n = sub.length, c = new Uint8Array(n);
        for (let i = 0; i < n; i++) c[i] = CODE[sub.charCodeAt(i)];
        const last = Math.min(W, n - 22);   // start positions j with j + 23 <= n and j < W
        for (let strand = 0; strand < 2; strand++) {
          for (let j = 0; j < last; j++) {
            let acc = 0;
            if (strand === 0) { if (c[j + 21] !== 2 || c[j + 22] !== 2) continue; for (let k = 0; k <= 20; k++) acc |= c[j + k]; if (acc & 4) continue; for (let k = 0; k < 20; k++) site[k] = c[j + k]; }
            else { if (c[j] !== 1 || c[j + 1] !== 1) continue; for (let k = 2; k <= 22; k++) acc |= c[j + k]; if (acc & 4) continue; for (let k = 0; k < 20; k++) site[k] = 3 - c[j + 22 - k]; }
            stamp++;
            for (let b = 0; b < nb; b++) {
              let key = 0; for (let k = blocks[b][0], e = blocks[b][1]; k < e; k++) key = key * 4 + site[k];
              const cands = tables[b].get(key); if (!cands) continue;
              for (let q = 0; q < cands.length; q++) {
                const gi = cands[q]; if (tried[gi] === stamp) continue; tried[gi] = stamp;
                const ga = gcodes[gi]; let nm = 0; for (let k = 0; k < 20; k++) if (ga[k] !== site[k]) { nm++; if (nm > maxMm) break; }
                if (nm > maxMm) continue;
                const mm = []; for (let k = 0; k < 20; k++) if (ga[k] !== site[k]) mm.push(k);
                let proto = ''; for (let k = 0; k < 20; k++) proto += LET[site[k]];
                hits.push({ gi, chrom: name, start: pos + j + 1, strand: strand === 0 ? '+' : '-', mm, site: proto, score: mitSiteScore(mm) });
              }
            }
          }
        }
        done += Math.min(W, seq.length - pos);
        if (onProgress && Date.now() - lastYield > 80) { onProgress(done / total); await tick(); lastYield = Date.now(); }
      }
    }
    if (onProgress) onProgress(1);
    return hits;
  }
  function summarise(guides, hits, maxMm, keep = 3, targetInGenome = true) {
    const per = guides.map(() => []); hits.forEach(h => per[h.gi].push(h));
    return guides.map((g, i) => {
      const gh = per[i].slice().sort((a, b) => (b.score - a.score) || (a.chrom < b.chrom ? -1 : a.chrom > b.chrom ? 1 : 0) || (a.start - b.start));
      const perfect = gh.filter(h => h.mm.length === 0); let skip = null;
      if (g.inGenome) skip = perfect.find(h => h.chrom === g.chrom && h.start === g.start && h.strand === g.strand) || null;
      else if (perfect.length && targetInGenome) skip = perfect[0];
      const others = gh.filter(h => h !== skip), counts = {};
      for (let k = 0; k <= maxMm; k++) counts[k] = 0;
      others.forEach(h => { counts[h.mm.length]++; });
      return { counts, specificity: specificity(others.map(h => h.score)), best: others.slice(0, keep), extraPerfect: counts[0] };
    });
  }

  /* ---------- ranking ---------- */
  const TH = { designGood: 80, designMin: 60, specGood: 80, specMin: 50 };
  function classify(g, s) {
    if (g.flags.includes('pol3_terminator') || g.designScore < TH.designMin) return 'avoid';
    if (s) {
      if (s.extraPerfect > 0 || s.specificity < TH.specMin) return 'avoid';
      if (g.designScore >= TH.designGood && s.specificity >= TH.specGood) return 'recommended';
      return 'usable';
    }
    return g.designScore >= TH.designGood ? 'recommended' : 'usable';
  }
  function explain(g, s) {
    const out = g.reasons.slice();
    if (s) {
      if (s.extraPerfect) out.push(`${s.extraPerfect} other perfect match(es) in the genome (multi-copy target)`);
      if (s.specificity < TH.specMin) out.push(`specificity ${s.specificity.toFixed(0)} is below ${TH.specMin.toFixed(0)}`);
      else if (s.specificity < TH.specGood) out.push(`specificity ${s.specificity.toFixed(0)} is below ${TH.specGood.toFixed(0)}`);
    }
    return out;
  }
  const TIER_ORDER = { recommended: 0, usable: 1, avoid: 2 };
  const sortKey = (g, s, tier) => [TIER_ORDER[tier], -(s ? s.specificity : 0), -g.designScore, g.start];
  function cmpArr(a, b) { for (let i = 0; i < a.length; i++) { if (a[i] < b[i]) return -1; if (a[i] > b[i]) return 1; } return 0; }

  /* ---------- restriction enzymes ---------- */
  const IUPAC = { A: 'A', C: 'C', G: 'G', T: 'T', W: '[AT]', N: '[ACGT]', R: '[AG]', Y: '[CT]', S: '[CG]', K: '[GT]', M: '[AC]', B: '[CGT]', D: '[AGT]', H: '[ACT]', V: '[ACG]' };
  const ENZ_TABLE = {
    AluI: 'AG/CT', BamHI: 'G/GATCC', BfaI: 'C/TAG', BglII: 'A/GATCT', BstNI: 'CC/WGG', ClaI: 'AT/CGAT',
    DdeI: 'C/TNAG', EcoRI: 'G/AATTC', EcoRV: 'GAT/ATC', HaeIII: 'GG/CC', HhaI: 'GCG/C', HindIII: 'A/AGCTT',
    HinfI: 'G/ANTC', MspI: 'C/CGG', PstI: 'CTGCA/G', SacI: 'GAGCT/C', ScaI: 'AGT/ACT', SphI: 'GCATG/C',
    SspI: 'AAT/ATT', StuI: 'AGG/CCT', XhoI: 'C/TCGAG', AvaII: 'G/GWCC', Sau96I: 'G/GNCC', ApaLI: 'G/TGCAC',
    HinP1I: 'G/CGC', AatII: 'GACGT/C', AccI: 'GT/MKAC', AclI: 'AA/CGTT', AfeI: 'AGC/GCT', AflII: 'C/TTAAG',
    AflIII: 'A/CRYGT', AgeI: 'A/CCGGT', AhdI: 'GACNNN/NNGTC', AleI: 'CACNN/NNGTG', AlwNI: 'CAGNNN/CTG',
    ApaI: 'GGGCC/C', ApoI: 'R/AATTY', AscI: 'GG/CGCGCC', AseI: 'AT/TAAT', AsiSI: 'GCGAT/CGC', AvrII: 'C/CTAGG',
    BanI: 'G/GYRCC', BanII: 'GRGCY/C', BclI: 'T/GATCA', BglI: 'GCCNNNN/NGGC', BmtI: 'GCTAG/C', BsaAI: 'YAC/GTR',
    BsaBI: 'GATNN/NNATC', BsaHI: 'GR/CGYC', BsaJI: 'C/CNNGG', BsaWI: 'W/CCGGW', BsiEI: 'CGRY/CG',
    BsiHKAI: 'GWGCW/C', BsiWI: 'C/GTACG', BspEI: 'T/CCGGA', BspHI: 'T/CATGA', BsrFI: 'R/CCGGY', BsrGI: 'T/GTACA',
    BssHII: 'G/CGCGC', BstBI: 'TT/CGAA', BstEII: 'G/GTNACC', BstUI: 'CG/CG', BstXI: 'CCANNNNN/NTGG',
    BstYI: 'R/GATCY', BstZ17I: 'GTA/TAC', Bsu36I: 'CC/TNAGG', BtgI: 'C/CRYGG', Cac8I: 'GCN/NGC', 'CviKI-1': 'RG/CY',
    CviQI: 'G/TAC', DpnII: '/GATC', DraI: 'TTT/AAA', DraIII: 'CACNNN/GTG', DrdI: 'GACNNNN/NNGTC', EagI: 'C/GGCCG',
    Eco53kI: 'GAG/CTC', EcoNI: 'CCTNN/NNNAGG', EcoO109I: 'RG/GNCCY', FatI: '/CATG', FseI: 'GGCCGG/CC',
    FspI: 'TGC/GCA', HaeII: 'RGCGC/Y', HincII: 'GTY/RAC', HpaI: 'GTT/AAC', Hpy166II: 'GTN/NAC', Hpy188I: 'TCN/GA',
    Hpy188III: 'TC/NNGA', HpyCH4III: 'ACN/GT', HpyCH4IV: 'A/CGT', HpyCH4V: 'TG/CA', KasI: 'G/GCGCC',
    KpnI: 'GGTAC/C', MfeI: 'C/AATTG', MluCI: '/AATT', MluI: 'A/CGCGT', MscI: 'TGG/CCA', MseI: 'T/TAA',
    MslI: 'CAYNN/NNRTG', NaeI: 'GCC/GGC', NarI: 'GG/CGCC', NciI: 'CC/SGG', NcoI: 'C/CATGG', NdeI: 'CA/TATG',
    NheI: 'G/CTAGC', NlaIII: 'CATG/', NotI: 'GC/GGCCGC', NruI: 'TCG/CGA', NsiI: 'ATGCA/T', NspI: 'RCATG/Y',
    PacI: 'TTAAT/TAA', PciI: 'A/CATGT', PflFI: 'GACN/NNGTC', PflMI: 'CCANNNN/NTGG', PmeI: 'GTTT/AAAC',
    PmlI: 'CAC/GTG', PpuMI: 'RG/GWCCY', PshAI: 'GACNN/NNGTC', PsiI: 'TTA/TAA', PspGI: '/CCWGG', PspOMI: 'G/GGCCC',
    PspXI: 'VC/TCGAGB', PvuI: 'CGAT/CG', PvuII: 'CAG/CTG', RsaI: 'GT/AC', SacII: 'CCGC/GG', SalI: 'G/TCGAC',
    SbfI: 'CCTGCA/GG', ScrFI: 'CC/NGG', SexAI: 'A/CCWGGT', SfoI: 'GGC/GCC', SmaI: 'CCC/GGG', SnaBI: 'TAC/GTA',
    SpeI: 'A/CTAGT', StyI: 'C/CWWGG', SwaI: 'ATTT/AAAT', TaqI: 'T/CGA', TfiI: 'G/AWTC', Tsp45I: '/GTSAC',
    XbaI: 'T/CTAGA', XmaI: 'C/CCGGG', XmnI: 'GAANN/NNTTC', ZraI: 'GAC/GTC',
  };
  // NEB 'Activity at 37 °C for restriction enzymes with alternate incubation temperatures': optimum when it is not 37 °C (TaqI: NEB lists TaqI-v2 at 65 °C)
  const ENZ_TEMP = { BsaBI: 60, BsaJI: 60, BsaWI: 60, BsiEI: 60, BsiHKAI: 65, BsiWI: 55, BstBI: 65, BstNI: 60, BstUI: 60, BstYI: 60, CviQI: 25, FatI: 55, PspGI: 75, SwaI: 25, TaqI: 65, TfiI: 65, Tsp45I: 65 };
  const ENZYMES = {};
  for (const [name, spec] of Object.entries(ENZ_TABLE)) {
    const cut = spec.indexOf('/'), site = spec.replace('/', '');
    ENZYMES[name] = { name, site, cut, length: site.length, temp: ENZ_TEMP[name] || 37, src: [...site].map(c => IUPAC[c]).join('') };
  }
  function findSites(seq, e) {
    const re = new RegExp('(?=' + e.src + ')', 'g'), out = []; let m;
    while ((m = re.exec(seq))) { out.push(m.index); re.lastIndex = m.index + 1; }
    return out;
  }
  function fragments(len, cuts) {
    const pts = [0, ...cuts.filter(c => c > 0 && c < len).sort((a, b) => a - b), len];
    const out = []; for (let i = 1; i < pts.length; i++) out.push(pts[i] - pts[i - 1]); return out;
  }
  function spanningEnzymes(seq, cutBefore) {
    const out = [], all = Object.values(ENZYMES), L = Math.max(...all.map(e => e.length));
    // Only a window around the cut matters: any site that spans the cut lies fully inside it (keeps big targets linear).
    const lo = Math.max(0, cutBefore - L), win = seq.slice(lo, cutBefore + L);
    for (const e of all) if (findSites(win, e).some(s => s + lo < cutBefore && cutBefore < s + lo + e.length)) out.push(e);
    return out;
  }
  const cutAfter = (start, strand) => strand === '+' ? start + 16 : start + 5;
  const cutIndex = (site0, strand) => strand === '+' ? site0 + 17 : site0 + 6;

  /* ---------- cloning: oligos and vector reading ---------- */
  const PRESETS = {
    phee401e: { name: 'pHEE401E', enzyme: 'BsaI (Golden Gate)', fwdTail: 'ATT', revTail: 'AAAC', revSkipsFirst: true, gMode: 'replace', verified: true,
      source: 'Bio-protocol prep2280 (forward ATTG-N19 with the first protospacer nt changed to G; reverse AAAC + reverse complement of the 19 nt); Wang et al. 2015, Genome Biol 16:144' }
  };
  function designOligos(proto, vec, guideId = 'guide') {
    const seq = proto.toUpperCase();
    if (seq.length !== 20 || /[^ACGT]/.test(seq)) throw new Error('protospacer must be 20 nt of A/C/G/T');
    const notes = []; let inserted;
    if (vec.gMode === 'replace') { inserted = 'G' + seq.slice(1); if (seq[0] !== 'G') notes.push(`first nucleotide changed ${seq[0]}->G for U6 transcription; it will mismatch the genome at position 1 (PAM-distal end; weight 0 in the MIT specificity matrix used by kerf)`); }
    else if (vec.gMode === 'add') { inserted = seq[0] === 'G' ? seq : 'G' + seq; if (seq[0] !== 'G') notes.push('extra 5\' G added before the protospacer (21-nt guide, first G does not match the genome)'); }
    else { inserted = seq; if (seq[0] !== 'G') notes.push('guide does not start with G; check that your promoter does not need it'); }
    const forward = vec.fwdTail + inserted;
    const reverse = vec.revTail + revcomp(vec.revSkipsFirst ? inserted.slice(1) : inserted);
    if ((seq.includes('GGTCTC') || seq.includes('GAGACC')) && vec.enzyme.includes('BsaI')) notes.push('protospacer contains a BsaI site (GGTCTC): it would be cut during Golden Gate, choose another guide');
    if (!vec.verified) notes.push(vec.source.startsWith('overhangs read') ? 'overhangs were read from your vector sequence: check them against your protocol before ordering' : 'vector overhangs were supplied by the user and not verified by kerf');
    return { guideId, protospacer: seq, inserted, forward, reverse, notes };
  }
  function circSites(seq, motif) {
    const n = seq.length, ext = seq + seq.slice(0, motif.length - 1), out = []; let i = ext.indexOf(motif);
    while (i !== -1 && i < n) { out.push(i); i = ext.indexOf(motif, i + 1); }
    return out;
  }
  function scanSlot(seq, enzyme = 'BsaI') {
    seq = seq.toUpperCase(); const [motif, c1, c2] = TYPE_IIS[enzyme], n = seq.length;
    const fwd = circSites(seq, motif), rev = circSites(seq, revcomp(motif));
    const rep = { enzyme, length: n, forwardSites: fwd, reverseSites: rev, leftOverhang: '', rightOverhang: '', removedBp: 0, problems: [] };
    if (!fwd.length && !rev.length) { rep.problems.push(`no ${enzyme} site found: either the slot is already used (a finished clone, as expected after a successful Golden Gate) or this is not a vector for that enzyme`); return rep; }
    if (fwd.length + rev.length !== 2 || fwd.length !== 1) {
      const where = [...fwd.map(p => `${p + 1}(+)`), ...rev.map(p => `${p + 1}(-)`)].join(', ') || 'none';
      rep.problems.push(`expected exactly one ${enzyme} site on each strand (two in total); found ${fwd.length + rev.length}: ${where}. Extra sites would cut the vector elsewhere during Golden Gate.`);
      if (!(fwd.length && rev.length)) return rep;
    }
    const s = fwd[0], t = rev[0], ext = seq + seq, ml = motif.length;
    rep.rightOverhang = ext.slice(s + ml + c1, s + ml + c2);
    const lo = ((t - c2) % n + n) % n; rep.leftOverhang = ext.slice(lo, lo + (c2 - c1));
    if (t < s) rep.removedBp = s + ml + c1 - lo;
    else rep.problems.push('the two sites do not point outward from a single slot (the sites would stay in the backbone and be recut); this vector does not look like a guide-insertion slot');
    return rep;
  }
  const slotOk = r => !!(r.leftOverhang && r.rightOverhang) && r.problems.length === 0;
  function vectorFromSequence(seq, enzyme = 'BsaI', name = 'from-sequence') {
    const rep = scanSlot(seq, enzyme);
    if (!slotOk(rep)) throw new Error(rep.problems.join('; ') || 'no cloning slot found');
    const L = rep.leftOverhang, R = rep.rightOverhang, [m, c1, c2] = TYPE_IIS[enzyme];
    const g = L.endsWith('G');
    return { vec: { name, enzyme: `${enzyme} (Golden Gate)`, fwdTail: g ? L.slice(0, -1) : L, revTail: revcomp(R), revSkipsFirst: g, gMode: g ? 'replace' : 'none', verified: false,
      source: `overhangs read from your vector sequence (${enzyme} ${m}(${c1}/${c2}), NEB); left ${L}, right ${R}` }, rep };
  }

  /* ---------- Tm and PCR ---------- */
  const NN = { AA: [-7.9, -22.2], TT: [-7.9, -22.2], AT: [-7.2, -20.4], TA: [-7.2, -21.3], CA: [-8.5, -22.7], TG: [-8.5, -22.7], GT: [-8.4, -22.4], AC: [-8.4, -22.4],
    CT: [-7.8, -21.0], AG: [-7.8, -21.0], GA: [-8.2, -22.2], TC: [-8.2, -22.2], CG: [-10.6, -27.2], GC: [-9.8, -24.4], GG: [-8.0, -19.9], CC: [-8.0, -19.9] };
  function tmNN(seq, naMM = 50.0, primerNM = 500.0) {
    seq = seq.toUpperCase();
    if (seq.length < 8 || /[^ACGT]/.test(seq)) throw new Error('primer must be at least 8 nt of A/C/G/T');
    let dh = 0, ds = 0;
    for (let i = 0; i + 1 < seq.length; i++) { const [h, s] = NN[seq[i] + seq[i + 1]]; dh += h; ds += s; }
    for (const end of [seq[0], seq[seq.length - 1]]) { const [h, s] = (end === 'G' || end === 'C') ? [0.1, -2.8] : [2.3, 4.1]; dh += h; ds += s; }
    const self = seq === revcomp(seq); if (self) ds += -1.4;
    ds += 0.368 * (seq.length - 1) * Math.log(naMM / 1000.0);
    const c = primerNM * 1e-9 / (self ? 1 : 4);
    return dh * 1000.0 / (ds + 1.987 * Math.log(c)) - 273.15;
  }
  const POLYMERASES = {
    q5: { key: 'q5', label: 'Q5 High-Fidelity (NEB)', taOffset: 3.0, denatureC: 98, initDenatureS: 30, cycleDenatureS: 10, annealS: 20, extendC: 72, sPerKbSimple: 15, sPerKbComplex: 30,
      mgNote: 'Q5 master mix is supplied with Mg2+ in the buffer; for single reagents NEB gives 0.5-1.0 mM Mg2+ above the total dNTP concentration.', primerNote: '0.5 uM each primer; 20-40 nt; 40-60% GC.',
      notes: ['Annealing = lower primer Tm + 3 C, using the NEB Tm calculator (NEB Q5 protocol). Guidelines page: 0-3 C above.'] },
    phusion: { key: 'phusion', label: 'Phusion (NEB guideline values)', taOffset: 3.0, denatureC: 98, initDenatureS: 30, cycleDenatureS: 10, annealS: 20, extendC: 72, sPerKbSimple: 15, sPerKbComplex: 30,
      mgNote: "NEB guideline: 0.5-1.0 mM Mg2+ above the total dNTP concentration. Thermo's own Phusion manual may give different values: check it.", primerNote: '0.05-1.0 uM each primer.',
      notes: ["Values here are NEB's general guideline for Q5/Phusion, not the Thermo manual."] },
    onetaq: { key: 'onetaq', label: 'OneTaq (NEB)', taOffset: -1.0, denatureC: 94, initDenatureS: 30, cycleDenatureS: 15, annealS: 30, extendC: 68, sPerKbSimple: 60, sPerKbComplex: 60,
      mgNote: 'NEB guideline: 1.5-2.0 mM Mg2+ is typically optimal for OneTaq.', primerNote: '0.05-1.0 uM each primer.',
      notes: ['Annealing 0-2 C below the lowest primer Tm (taken as -1 C here); NEB says it often falls at 50-60 C.', 'Extension at 68-72 C per NEB guidelines (68 C chosen); 1 min per kb. Recommended by NEB for colony PCR.'] }
  };
  const TEMPLATE_NOTE = { plasmid: 'template 1 pg-10 ng of plasmid per 50 uL reaction (NEB Q5 protocol)', genomic: 'template 1 ng-1 ug of genomic DNA per 50 uL reaction (NEB Q5 protocol)' };
  function analysePrimer(name, seq, tail = 0, naMM = 50, primerNM = 500) {
    seq = seq.toUpperCase();
    if (/[^ACGT]/.test(seq)) throw new Error(`primer ${name} has characters other than A, C, G, T`);
    if (!(tail >= 0)) throw new Error(`primer ${name}: the 5' tail cannot be negative`);
    if (tail === 0 && seq.length < 8) throw new Error(`primer ${name} is only ${seq.length} nt: it needs at least 8 nt to anneal`);
    if (tail > seq.length - 8) throw new Error(`primer ${name}: a ${tail}-nt tail leaves ${Math.max(0, seq.length - tail)} annealing nt of ${seq.length}; at least 8 must anneal`);
    const part = seq.slice(tail), tm = tmNN(part, naMM, primerNM), gc = gcFraction(part), w = [];
    if (!(tm >= 50 && tm <= 72)) w.push(`Tm ${tm.toFixed(1)} C is outside NEB's 50-72 C`);
    if (!(seq.length >= 20 && seq.length <= 40)) w.push(`length ${seq.length} nt is outside NEB's 20-40 nt`);
    if (!(gc >= 0.40 && gc <= 0.60)) w.push(`GC ${(100 * gc).toFixed(0)}% is outside 40-60%`);
    if (part.length >= 10 && hasHairpin(part, 4, 3)) w.push('possible hairpin (4-bp stem) in the annealing part (heuristic)');
    return { name, seq, annealingPart: part, tm, gc, warnings: w };
  }
  function dimerWarning(a, b) {
    for (const [x, y] of [[a, b], [b, a]]) { const end = x.seq.slice(-4); if (y.seq.includes(revcomp(end))) return `3' end of ${x.name} (${end}) can pair with ${y.name}: possible primer-dimer (heuristic)`; }
    return '';
  }
  function planPcr(fwd, rev, ampliconBp, polymerase = 'q5', template = 'plasmid', fwdTail = 0, revTail = 0, naMM = 50, primerNM = 500) {
    const pol = POLYMERASES[polymerase]; if (!pol) throw new Error('unknown polymerase');
    if (!(template in TEMPLATE_NOTE)) throw new Error('template must be plasmid or genomic');
    if (!(ampliconBp >= 50)) throw new Error('amplicon size must be at least 50 bp');
    const f = analysePrimer('fwd', fwd, fwdTail, naMM, primerNM), r = analysePrimer('rev', rev, revTail, naMM, primerNM);
    const warnings = [...f.warnings.map(x => 'fwd: ' + x), ...r.warnings.map(x => 'rev: ' + x)];
    if (Math.abs(f.tm - r.tm) > 5) warnings.push(`primer Tms differ by ${Math.abs(f.tm - r.tm).toFixed(1)} C (NEB: within 5 C)`);
    const d = dimerWarning(f, r); if (d) warnings.push(d);
    let anneal = Math.min(f.tm, r.tm) + pol.taOffset;
    if (anneal > pol.extendC) { anneal = pol.extendC; warnings.push(`annealing capped at the extension temperature (${pol.extendC} C): consider a two-step programme`); }
    const perKb = template === 'genomic' ? pol.sPerKbComplex : pol.sPerKbSimple;
    const extend = Math.max(10, Math.ceil(perKb * ampliconBp / 1000.0)), cycles = template === 'genomic' ? 30 : 25;
    const steps = [`Initial denaturation: ${pol.denatureC} C, ${pol.initDenatureS} s`, `${cycles} cycles of:`, `   denature ${pol.denatureC} C, ${pol.cycleDenatureS} s`,
      `   anneal   ${Math.round(anneal)} C, ${pol.annealS} s`, `   extend   ${pol.extendC} C, ${extend} s`, 'Final extension and hold: follow your polymerase manual (not set by kerf)'];
    const notes = [...pol.notes, pol.mgNote, pol.primerNote, TEMPLATE_NOTE[template],
      `Extension time = ${perKb} s per kb x ${ampliconBp} bp (${template === 'genomic' ? 'complex/genomic' : 'simple/plasmid'} template, NEB guideline).`,
      `Cycle number ${cycles} is inside the 25-35 range of NEB's Q5 protocol; chosen by template type, not optimised.`,
      `Tm computed with SantaLucia 1998 at ${naMM} mM Na+ and ${primerNM} nM primer; Mg2+ not modelled. Check with the NEB Tm calculator and, if in doubt, run a temperature gradient.`];
    return { pol, template, ampliconBp, fwd: f, rev: r, annealC: anneal, extendS: extend, cycles, warnings, steps, notes };
  }

  /* ---------- genotyping assay ---------- */
  function basicOk(seq) {
    if (seq.includes('N') || /(A{5}|C{5}|G{4}|T{5})/.test(seq)) return false;
    const gc = gcFraction(seq); if (!(gc >= 0.40 && gc <= 0.60)) return false;
    let clamp = 0; for (const b of seq.slice(-5)) if (b === 'G' || b === 'C') clamp++;
    if (clamp > 3) return false;
    return !hasHairpin(seq, 4, 3);
  }
  function candidates(ctx, lo, hi, forward, targetTm) {
    const out = [];
    for (let start = Math.max(lo, 0); start < Math.min(hi, ctx.length); start++) {
      for (const L of [20, 22, 24]) {
        const end = start + L; if (end > ctx.length) continue;
        const seq = forward ? ctx.slice(start, end) : revcomp(ctx.slice(start, end));
        if (!basicOk(seq)) continue;
        const tm = tmNN(seq); if (Math.abs(tm - targetTm) > 3) continue;
        const gc = gcFraction(seq);
        out.push({ seq, start, end, tm, gc, score: Math.abs(tm - targetTm) + Math.abs(gc - 0.5) * 4, genomeHits: -1, end3Hits: -1 });
      }
    }
    out.sort((a, b) => a.score - b.score);
    return out.slice(0, 25);
  }
  function occurrences(chroms, kmer) {
    let total = 0;
    for (const pat of new Set([kmer, revcomp(kmer)])) for (const { seq } of chroms) { let i = seq.indexOf(pat); while (i !== -1) { total++; i = seq.indexOf(pat, i + 1); } }
    return total;
  }
  // Same numbers as occurrences(ref) and occurrences(3' 16-mer) but with one pass over the genome: whole-primer hits are the 3' 16-mer hits that extend to the whole primer.
  function primerHits(chroms, ref, isF) {
    const k = 16, end = isF ? ref.slice(-k) : ref.slice(0, k), rcEnd = revcomp(end), rr = revcomp(ref), offF = isF ? ref.length - k : 0, offR = isF ? 0 : ref.length - k;
    let whole = 0, end3 = 0;
    for (const pat of new Set([end, rcEnd])) for (const { seq } of chroms) {
      let i = seq.indexOf(pat);
      while (i !== -1) {
        end3++;
        if (pat === end && i - offF >= 0 && seq.startsWith(ref, i - offF)) whole++;
        if (pat === rcEnd && ref !== rr && i - offR >= 0 && seq.startsWith(rr, i - offR)) whole++;
        i = seq.indexOf(pat, i + 1);
      }
    }
    return [whole, end3];
  }
  function designPrimersAround(ctx, lo, hi, chroms = null, targetAmplicon = 500, margin = [130, 380], targetTm = 60.0, top = 3) {
    // lo/hi: positions (cut-before indices) that the amplicon must span; lo === hi for a single cut
    const fwd = candidates(ctx, lo - margin[1], lo - margin[0], true, targetTm);
    const rev = candidates(ctx, hi + margin[0], hi + margin[1], false, targetTm);
    const pairs = [];
    for (const f of fwd) for (const r of rev) {
      if (Math.abs(f.tm - r.tm) > 2) continue;
      const size = r.end - f.start;
      pairs.push({ fwd: f, rev: r, amplicon: [f.start, r.end], score: f.score + r.score + Math.abs(size - targetAmplicon) / 100, warnings: [] });
    }
    pairs.sort((a, b) => a.score - b.score);
    let chosen = pairs.slice(0, chroms ? 12 : top);
    if (chroms) {
      const cache = new Map();
      for (const p of chosen) {
        for (const [c, isF] of [[p.fwd, true], [p.rev, false]]) {
          if (!cache.has(c.seq)) { const ref = ctx.slice(c.start, c.end); cache.set(c.seq, primerHits(chroms, ref, isF)); }
          [c.genomeHits, c.end3Hits] = cache.get(c.seq);
        }
        for (const [name, c] of [['fwd', p.fwd], ['rev', p.rev]]) {
          if (c.genomeHits > 1) { p.score += 3 * (c.genomeHits - 1); p.warnings.push(`${name}: whole primer found ${c.genomeHits} times in the genome`); }
          else if (c.end3Hits > 1) { p.score += 1.5 * (c.end3Hits - 1); p.warnings.push(`${name}: its 3' 16-mer is found ${c.end3Hits} times in the genome`); }
        }
      }
      chosen.sort((a, b) => a.score - b.score); chosen = chosen.slice(0, top);
    }
    return chosen;
  }
  const designPrimers = (ctx, cutBefore, chroms = null, targetAmplicon = 500, margin = [130, 380], targetTm = 60.0, top = 3) =>
    designPrimersAround(ctx, cutBefore, cutBefore, chroms, targetAmplicon, margin, targetTm, top);
  function digestOptions(amp, cutLocal) {
    const n = amp.length, opts = [];
    for (const e of spanningEnzymes(amp, cutLocal)) {
      const sites = findSites(amp, e), cuts = sites.map(s => s + e.cut);
      const lost = sites.filter(s => s < cutLocal && cutLocal < s + e.length).map(s => s + e.cut);
      const wt = fragments(n, cuts), edited = fragments(n, cuts.filter(c => !lost.includes(c)));
      const small = Math.min(...wt); let score = 3 * (sites.length - 1);
      if (small < 60) score += 4;
      const sizes = wt.slice().sort((a, b) => a - b);
      for (let i = 1; i < sizes.length; i++) if (sizes[i] < sizes[i - 1] * 1.12) score += 2;
      if (wt.length === edited.length) score += 50;
      const note = [];
      if (sites.length > 1) note.push(`${sites.length} sites in the amplicon`);
      if (small < 60) note.push(`smallest fragment ${small} bp`);
      if (JSON.stringify(wt.slice().sort((a, b) => a - b)) === JSON.stringify(edited.slice().sort((a, b) => a - b))) note.push('no visible difference');
      opts.push({ enzyme: e, sitesInAmplicon: sites.length, wt, edited, score, note: note.join('; ') });
    }
    opts.sort((a, b) => (a.score - b.score) || (a.enzyme.name < b.enzyme.name ? -1 : 1));
    return opts;
  }
  function gelSvg(ampBp, opt, dark = true) {
    const W = 430, H = 300, top = 36, bot = 270, lo = Math.log10(40), hi = Math.log10(Math.max(1200, ampBp * 1.2));
    const y = bp => top + (hi - Math.log10(Math.max(bp, 40))) / (hi - lo) * (bot - top);
    const name = opt.enzyme.name, uniq = Array.from(new Set([...opt.wt, ...opt.edited])).sort((a, b) => b - a);
    const lanes = [['M', [100, 200, 300, 500, 750, 1000], ''], ['WT\nuncut', [ampBp], ''], ['WT\n+' + name, opt.wt, ''], ['het\n+' + name, uniq, 'het'], ['edited\n+' + name, opt.edited, '']];
    let p = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Simulated agarose gel for ${name}"><rect width="${W}" height="${H}" rx="8" fill="#15181d"/>`;
    lanes.forEach(([label, bands, kind], k) => {
      const x = 30 + k * 76;
      p += `<rect x="${x}" y="${top - 8}" width="56" height="${bot - top + 16}" rx="3" fill="#1d2127"/>`;
      label.split('\n').forEach((line, ln) => { p += `<text x="${x + 28}" y="${16 + 11 * ln}" text-anchor="middle" font-size="9.5" fill="#aab4c0" font-family="system-ui,sans-serif">${line}</text>`; });
      for (const bp of bands) {
        let op = k === 0 ? 0.9 : Math.min(1.0, 0.35 + bp / Math.max(ampBp, 1) * 0.65);
        if (kind === 'het' && (opt.wt.includes(bp)) !== (opt.edited.includes(bp))) op = Math.min(op, 0.6);
        p += `<rect x="${x + 4}" y="${(y(bp) - 1.8).toFixed(1)}" width="48" height="3.6" rx="1.5" fill="#d7e3f4" opacity="${op.toFixed(2)}"/>`;
        if (k === 0) p += `<text x="${x - 3}" y="${(y(bp) + 3).toFixed(1)}" text-anchor="end" font-size="8" fill="#7d8896" font-family="system-ui,sans-serif">${bp}</text>`;
        else if (k === 1 || k === 2 || k === 4) p += `<text x="${x + 53}" y="${(y(bp) + 3).toFixed(1)}" text-anchor="start" font-size="7.5" fill="#8fa0b3" font-family="system-ui,sans-serif">${bp}</text>`;
      }
    });
    return p + '</svg>';
  }
  function buildAssay(guide, ctx, ctxStart1, chroms, polymerase = 'onetaq') {
    const cutLocal = cutAfter(guide.start, guide.strand) - ctxStart1 + 1;
    const pairs = designPrimers(ctx, cutLocal, chroms);
    if (!pairs.length) throw new Error(`${guide.id}: no primer pair found around the cut (the sequence needs about 400 bp on each side of the cut, and not too repetitive)`);
    const pair = pairs[0], [a0, a1] = pair.amplicon, amp = ctx.slice(a0, a1), opts = digestOptions(amp, cutLocal - a0);
    const chosen = opts.length && opts[0].score < 50 ? opts[0] : null;
    return { guide, pair, ampliconSeq: amp, ampliconStart1: ctxStart1 + a0, options: opts, chosen, pcr: planPcr(pair.fwd.seq, pair.rev.seq, amp.length, polymerase, 'genomic') };
  }

  /* ---------- whole pipeline on a target ---------- */
  function collectGuides(records, promoter, region) {
    let guides = [];
    for (const r of records) guides = guides.concat(findGuides(r.name, r.seq, region && region.chrom === r.name ? region.offset : 0, !!region));
    if (!region) guides.forEach((g, n) => { g.id = 'g' + String(n + 1).padStart(3, '0'); });
    for (const g of guides) {
      const d = designScore(g.seq, promoter); g.gc = gcFraction(g.seq); g.designScore = d.score; g.reasons = d.reasons; g.flags = d.flags;
      const rec = records.find(r => r.name === g.chrom), off = region && region.chrom === g.chrom ? region.offset : 0;
      g.rflp = spanningEnzymes(rec.seq, cutIndex(g.start - 1 - off, g.strand)).map(e => e.name).sort();
    }
    return guides;
  }
  function rankRows(guides, summaries) {
    const rows = guides.map((g, i) => ({ g, s: summaries ? summaries[i] : null }));
    rows.forEach(r => { r.tier = classify(r.g, r.s); r.notes = explain(r.g, r.s); });
    rows.sort((a, b) => cmpArr(sortKey(a.g, a.s, a.tier), sortKey(b.g, b.s, b.tier)));
    return rows;
  }

  /* ---------- lab workflow: insert design, Golden Gate, inventory, PCR lab (v0.4) ---------- */
  // Type IIS enzymes for Golden Gate: motif (top strand), c1/c2 = cut positions after the site on the top/bottom strand (NEB notation, e.g. GGTCTC(1/5)).
  // overhang length = c2 - c1. ggT = cycling temperature of the digestion step. 'alias' marks isoschizomers (same site and cut). 'neb' = the enzyme is covered by NEB's Golden Gate protocol (NEBridge Ligase Master Mix, M1100), whose programmes are used as published.
  const GG = {
    BsaI:  { motif: 'GGTCTC',  c1: 1,  c2: 5,  ggT: 37, neb: true,  kit: 'BsaI-HFv2' },
    BsmBI: { motif: 'CGTCTC',  c1: 1,  c2: 5,  ggT: 42, neb: true,  kit: 'BsmBI-v2' },
    BbsI:  { motif: 'GAAGAC',  c1: 2,  c2: 6,  ggT: 37, neb: true,  kit: 'BbsI-HF' },
    Eco31I: { motif: 'GGTCTC', c1: 1,  c2: 5,  ggT: 37, neb: false, kit: 'Eco31I', alias: 'BsaI' },
    Esp3I: { motif: 'CGTCTC',  c1: 1,  c2: 5,  ggT: 37, neb: true,  kit: 'Esp3I', alias: 'BsmBI' },
    BpiI:  { motif: 'GAAGAC',  c1: 2,  c2: 6,  ggT: 37, neb: false, kit: 'BpiI', alias: 'BbsI' },
    SapI:  { motif: 'GCTCTTC', c1: 1,  c2: 4,  ggT: 37, neb: true,  kit: 'SapI' },
    BspQI: { motif: 'GCTCTTC', c1: 1,  c2: 4,  ggT: 42, neb: true,  kit: 'BspQI', alias: 'SapI' },
    PaqCI: { motif: 'CACCTGC', c1: 4,  c2: 8,  ggT: 37, neb: true,  kit: 'PaqCI', activator: true },
    AarI:  { motif: 'CACCTGC', c1: 4,  c2: 8,  ggT: 37, neb: false, kit: 'AarI', alias: 'PaqCI', activator: true, note: 'A plant Golden Gate paper (Plants 2021, 10:2542) uses AarI at 37 °C with a 0.5 µM activating oligonucleotide; its cycling differs from this programme.' },
    BspMI: { motif: 'ACCTGC',  c1: 4,  c2: 8,  ggT: 37, neb: false, kit: 'BspMI' },
    BsmAI: { motif: 'GTCTC',   c1: 1,  c2: 5,  ggT: 37, neb: false, kit: 'BsmAI', note: "NEB lists 55 °C as BsmAI's reaction temperature (about 50% activity at 37 °C), so a 37 °C programme digests more slowly; BcoDI is NEB's 37 °C isoschizomer." },
    BtgZI: { motif: 'GCGATG',  c1: 10, c2: 14, ggT: 60, neb: false, kit: 'BtgZI', note: 'NEB lists 60 °C for BtgZI (50% activity at 37 °C); the ligase works in the 16 °C steps, not at 60 °C.' },
    BsmFI: { motif: 'GGGAC',   c1: 10, c2: 14, ggT: 37, neb: false, kit: 'BsmFI' }
  };
  const TYPE_IIS = {}; for (const [k, v] of Object.entries(GG)) TYPE_IIS[k] = [v.motif, v.c1, v.c2];
  // NEB Golden Gate programmes. 'verified' = copied from an NEB protocol page; others are adapted and said so.
  function ggProgram(enzyme, nInserts = 1) {
    const e = GG[enzyme]; if (!e) throw new Error('unknown Type IIS enzyme: ' + enzyme + ' (choose one of ' + Object.keys(GG).join(', ') + ')');
    const T = e.ggT, frags = nInserts + 1, end = '60 °C, 5 min (end soak)';
    const act = enzyme === 'AarI' ? ' AarI needs its activating oligonucleotide in the reaction (Thermo: 0.5 µM final, in the AarI buffer); the amount and cycling here are not from a verified protocol.' : e.activator ? ' Add PaqCI Activator (20 µM): 0.5 µl for up to 6 fragments, 1.25 µl for 7 or more (NEB, 1:1 pmol:U with the enzyme).' : '';
    if (e.neb) {
      // NEB 'NEBridge Ligase Master Mix protocol guidelines' (M1100): BbsI-HF, BsaI-HFv2, Esp3I, PaqCI, SapI at 37 °C; BsmBI-v2 and BspQI at 42 °C
      if (enzyme === 'BsmBI' && nInserts === 1) return { steps: ['42 °C, 5 min', '60 °C, 5 min (enzyme inactivation)'], verified: true, source: 'NEB E1602 protocol (BsmBI-v2), 1 insert' };
      let steps;
      if (frags === 2) steps = T === 37 ? ['37 °C, 15 min', end] : [`(${T} °C, 1 min → 16 °C, 1 min) × 15`, end];
      else if (frags <= 6) steps = [`(${T} °C, 1 min → 16 °C, 1 min) × 30`, end];
      else steps = [`(${T} °C, 5 min → 16 °C, 5 min) × ${frags >= 14 ? 60 : 30}`, end];
      return { steps, verified: true, source: `NEB NEBridge Ligase Master Mix protocol guidelines (M1100) for ${e.kit}, ${frags} fragments (vector + ${nInserts} insert${nInserts > 1 ? 's' : ''}). It is written for the Master Mix: with another ligase mix follow its manual.${act}` };
    }
    return { steps: [`(${T} °C, 5 min → 16 °C, 5 min) × 30`, '60 °C, 5 min'], verified: false,
      source: `adapted from the NEB BsaI/BsmBI cycling programmes (this tool has no verified programme for ${enzyme}; ${T} °C is the working temperature chosen for it here: confirm both with your supplier's manual).${e.note ? ' ' + e.note : ''}${act}` };
  }
  // NEB: pmol = ng x 1000 / (bp x 650)
  const pmolOf = (ng, bp) => ng * 1000 / (bp * 650);
  const ngOf = (pmol, bp) => pmol * bp * 650 / 1000;
  function ggCalc(vectorBp, insertBp, vecNg = 75, ratio = 2, nInserts = 1) {
    if (!(vectorBp > 100 && insertBp > 0 && vecNg > 0 && ratio > 0)) throw new Error('sizes and amounts must be positive');
    const vecPmol = pmolOf(vecNg, vectorBp), insPmol = vecPmol * ratio, insNg = ngOf(insPmol, insertBp);
    const w = [];
    if (insertBp < 100) w.push('very short insert: weigh nothing, work in molar terms (e.g. annealed oligos at about 2x the vector in fmol) and check your own protocol');
    return { vecNg, vecFmol: vecPmol * 1000, insFmol: insPmol * 1000, insNg, ratio, warnings: w,
      note: 'NEB: 75 ng of destination plasmid and inserts at a 2:1 molar ratio (insert:vector), 20 µL, 1–2 µL NEB enzyme mix; conversion pmol = ng × 1000 / (bp × 650).' };
  }

  function internalSites(seq, enzyme) {
    const e = GG[enzyme], s = seq.toUpperCase(), out = [];
    for (const [m, strand] of [[e.motif, '+'], [revcomp(e.motif), '-']]) { let i = s.indexOf(m); while (i !== -1) { out.push({ pos: i + 1, strand }); i = s.indexOf(m, i + 1); } }
    return out.sort((a, b) => a.pos - b.pos);
  }
  const PAD = 'TTCATC';
  function annealingPart(seq, forward, targetTm = 60, minLen = 18, maxLen = 32) {
    const s = forward ? seq : revcomp(seq); // for the reverse primer take the 3' end of the insert, reverse-complemented
    let best = null;
    for (let L = minLen; L <= Math.min(maxLen, s.length); L++) {
      const p = s.slice(0, L); if (/[^ACGT]/.test(p)) continue; const tm = tmNN(p), gc = gcFraction(p);
      const pen = Math.abs(tm - targetTm) + (gc < 0.4 || gc > 0.6 ? 3 : 0) + (/G$|C$/.test(p) ? 0 : 0.3);
      if (!best || pen < best.pen) best = { p, tm, gc, pen };
    }
    return best;
  }
  // Primers that add Golden Gate ends to an insert: pad + site + spacer (c1 nt) + overhang (c2-c1 nt) + annealing part
  function ggPrimers(insert, left, right, enzyme = 'BsaI', pad = PAD, targetTm = 60) {
    const e = GG[enzyme]; if (!e) throw new Error('unknown Type IIS enzyme: ' + enzyme + ' (choose one of ' + Object.keys(GG).join(', ') + ')');
    insert = insert.toUpperCase().replace(/[^ACGTN]/g, '');
    left = left.toUpperCase(); right = right.toUpperCase();
    if (insert.length < 40) throw new Error('the insert (or the region to amplify) must be at least 40 nt');
    if (/[^ACGT]/.test(insert)) throw new Error('the insert has ambiguous bases (N): resolve them first');
    const ovl = e.c2 - e.c1; if (left.length !== ovl || right.length !== ovl || /[^ACGT]/.test(left + right)) throw new Error(`give the two ${ovl}-nt overhangs as A/C/G/T (${enzyme} leaves ${ovl}-nt overhangs)`);
    const w = [], nSp = e.c1; // the spacer must be as long as the distance from the site to the cut
    const sp = 'A'.repeat(nSp);
    const f = annealingPart(insert, true, targetTm), r = annealingPart(insert.slice(-40), false, targetTm);
    if (!f || !r) throw new Error('could not find annealing parts: the ends of the insert contain ambiguous bases');
    const ft = pad + e.motif + sp + left, rt = pad + e.motif + sp + revcomp(right);
    const fwd = ft + f.p, rev = rt + r.p;
    const sites = {}; for (const k of Object.keys(GG)) sites[k] = internalSites(insert, k);
    if (sites[enzyme].length) w.push(`the insert contains ${sites[enzyme].length} ${enzyme} site(s) at ${sites[enzyme].map(x => x.pos + x.strand).join(', ')}: it would be cut during assembly. Change the enzyme or mutate the site silently.`);
    const pal = x => x === revcomp(x);
    if (pal(left) || pal(right)) w.push('an overhang is palindromic: it can ligate to itself (NEB overhang-fidelity tools help to pick better ones)');
    if (left === right) w.push('both overhangs are identical');
    const fa = analysePrimer('fwd', fwd, ft.length), ra = analysePrimer('rev', rev, rt.length);
    w.push(...fa.warnings.map(x => 'fwd: ' + x).filter(x => !/length/.test(x)), ...ra.warnings.map(x => 'rev: ' + x).filter(x => !/length/.test(x)));
    const d = Math.abs(fa.tm - ra.tm); if (d > 3) w.push(`annealing Tm differ by ${d.toFixed(1)} °C`);
    return { enzyme, fwd, rev, fwdTail: ft, revTail: rt, fwdTm: fa.tm, revTm: ra.tm, fwdGc: fa.gc, revGc: ra.gc, insertBp: insert.length, ampliconBp: insert.length + ft.length + rt.length,
      sites, warnings: w, note: `Tails: ${pad} (pad, so the enzyme can cut near the end) + ${e.motif} + ${sp} (spacer) + overhang. The annealing Tm is computed on the part that binds the template only. Pad and spacer are conventional choices, not from a source.` };
  }

  // Simulate the product of a Golden Gate into a vector slot (circular), top strand
  function slotGeometry(vec, enzyme) {
    vec = vec.toUpperCase(); const [m, c1, c2] = TYPE_IIS[enzyme], n = vec.length, rep = scanSlot(vec, enzyme);
    if (!slotOk(rep)) throw new Error(rep.problems.join('; ') || 'no cloning slot found');
    const s = rep.forwardSites[0], t = rep.reverseSites[0], lo = ((t - c2) % n + n) % n, rightTop = (s + m.length + c1) % n;
    return { vec, n, rep, lo, rightTop, L: rep.leftOverhang, R: rep.rightOverhang };
  }
  function simulateGG(vec, enzyme, insertBody) {
    const g = slotGeometry(vec, enzyme), ext = g.vec + g.vec;
    const removed = ((g.rightTop - g.lo) % g.n + g.n) % g.n, keep = g.n - removed;
    const backbone = ext.slice(g.rightTop, g.rightTop + keep);
    const product = backbone + g.L + insertBody.toUpperCase();
    return { product, backbone, left: g.L, right: g.R, removedBp: removed, emptyBp: g.n, productBp: product.length };
  }
  function pcrProducts(template, fwd, rev, circular = true, minMatch = 18, maxSize = 20000) {
    if (typeof template !== 'string' || typeof fwd !== 'string' || typeof rev !== 'string' || fwd.length < 10 || rev.length < 10) return []; // a very short or empty primer binds everywhere and would never end
    template = template.toUpperCase(); const n = template.length, ext = circular ? template + template.slice(0, Math.min(n, maxSize)) : template;
    const hits = (primer, rc) => { const p = rc ? revcomp(primer) : primer, k = Math.min(minMatch, p.length), key = rc ? p.slice(0, k) : p.slice(-k), out = []; let i = ext.indexOf(key);
      while (i !== -1) { if (i < n || !circular) out.push(rc ? i : i + k); i = ext.indexOf(key, i + 1); } return out; };
    // forward 3' end at hits (end index); reverse: its 3' end revcomp starts at hit (start index)
    const fEnds = hits(fwd, false), rStarts = hits(rev, true), prods = [];
    for (const fe of fEnds) {
      const k = Math.min(minMatch, fwd.length), fs = fe - k;   // start of the matched 3' part of fwd
      // extend 5' as far as the primer matches exactly
      let ext5 = 0; while (ext5 < fwd.length - k && fs - ext5 - 1 >= 0 && ext[fs - ext5 - 1] === fwd[fwd.length - k - ext5 - 1]) ext5++;
      for (const rs of rStarts) { const kr = Math.min(minMatch, rev.length); const rEnd = rs + kr; // end of the rc 3' part
        let size = rEnd - (fs - ext5); if (size <= 0 && circular) size += n; if (size > 0 && size <= maxSize) prods.push({ size: size + (fwd.length - k - ext5) + (rev.length - kr), fwdEnd: fe, revStart: rs }); }
    }
    return prods;
  }

  // Which bands will a colony PCR give with an empty vector and with the correct clone?
  function colonyPcr(vec, enzyme, insertBody, fwdPrimer, revPrimer) {
    const sim = simulateGG(vec, enzyme, insertBody);
    const keep = x => x.map(p => p.size).filter(z => z <= 6000).sort((a, b) => a - b);
    return { empty: keep(pcrProducts(vec, fwdPrimer, revPrimer)), clone: keep(pcrProducts(sim.product, fwdPrimer, revPrimer)), sim };
  }
  function digestSizes(seq, enzymeName, circular = true) {
    const e = ENZYMES[enzymeName]; if (!e) throw new Error('unknown enzyme ' + enzymeName);
    seq = seq.toUpperCase(); const n = seq.length, cuts = findSites(seq, e).map(s => s + e.cut).sort((a, b) => a - b);
    if (!cuts.length) return [n];
    if (!circular) return fragments(n, cuts).sort((a, b) => b - a);
    const out = []; for (let i = 0; i < cuts.length; i++) out.push(i + 1 < cuts.length ? cuts[i + 1] - cuts[i] : cuts[0] + n - cuts[i]);
    return out.sort((a, b) => b - a);
  }

  /* ---------- insert-size and knock-in advice ---------- */
  function deletionPlan(ctx, cutA, cutB, chroms = null) {
    if (cutA > cutB) [cutA, cutB] = [cutB, cutA];
    const del = cutB - cutA, w = [];
    if (del < 20) w.push('the two cuts are very close: the deleted piece is tiny and a normal gel will not show it. Use guides farther apart or sequence the amplicon.');
    if (del > 3000) w.push('deletions above about 3 kb will not amplify the wild-type allele with a short extension: use two PCRs (one flanking pair, one with an inside primer).');
    const pairs = designPrimersAround(ctx, cutA, cutB, chroms, Math.min(del + 600, 2500), [130, 400]);
    const out = pairs.map(p => { const wt = p.amplicon[1] - p.amplicon[0]; return { pair: p, wtBp: wt, deletedBp: wt - del }; });
    return { deletionBp: del, options: out, warnings: w, note: 'Cas9 cuts can be repaired with small indels at each junction, so the deletion is usually the cut-to-cut distance ± a few bp. The deleted band is an estimate.' };
  }
  const ADVICE = {
    goldengate: { level: 'practical', text: 'Golden Gate inserts: NEB uses amplicons or precloned fragments at 2:1 molar insert:vector. The tool cannot give a verified "optimal" length: use the primer builder for the exact fragment and the calculator for the amounts.' },
    ssdna: { level: 'literature', text: 'Short ssDNA donors: in a potato RNP study (Plant Biotechnol J / PMC12491282) arms of 30, 50 and 97 nt were compared with a 6-bp insertion (BamHI site); the highest targeted insertion frequency came from the ssDNA donor with 30-nt arms (24.9% of reads). One plant, one locus and a very small insertion: use it as a starting point, not as a rule.' },
    plasmid: { level: 'unverified', text: 'Plasmid / T-DNA donors in Arabidopsis: published gene-targeting work exists (Miki et al. 2018; Li et al. 2024, BMC Biol 22:6). kerf could not verify a recommended arm length in the sources it reached, so it does not give a number. Check those papers for the arm lengths they used.' }
  };
  function knockinPlan(ctx, cut, insertBp, armLeft, armRight, chroms = null) {
    const pairs = designPrimersAround(ctx, cut, cut, chroms, 500, [130, 380]);
    const donor = armLeft + insertBp + armRight;
    const out = pairs.map(p => { const wt = p.amplicon[1] - p.amplicon[0]; return { pair: p, wtBp: wt, editedBp: wt + insertBp }; });
    const w = []; if (armLeft < 20 || armRight < 20) w.push('arms below 20 nt are unlikely to work');
    return { donorBp: donor, options: out, warnings: w, advice: [ADVICE.ssdna, ADVICE.plasmid] };
  }
  function cdsInfo(cutBefore, cdsStart, cdsEnd, strand = '+') {
    // positions are 0-based indices in the same sequence; cutBefore is the index of the base after the cut
    if (!(cdsEnd > cdsStart) || (cdsEnd - cdsStart) % 3 !== 0) return { inside: false, note: 'the CDS must span a multiple of 3 nt' };
    if (cutBefore <= cdsStart || cutBefore >= cdsEnd) return { inside: false, note: 'the cut is outside the CDS you gave' };
    const len = cdsEnd - cdsStart, off = strand === '+' ? cutBefore - cdsStart : cdsEnd - cutBefore, codon = Math.floor(off / 3) + 1, phase = off % 3;
    return { inside: true, nt: off, codon, phase, fractionPct: 100 * off / len, cdsLen: len,
      where: phase === 0 ? `between codon ${codon - 1 || 'start'} and ${codon}` : `inside codon ${codon} (after nt ${phase})`,
      note: 'An indel that is not a multiple of 3 shifts the frame. A cut in the first half of the CDS, upstream of important domains, is usually preferred for knockouts (general heuristic, not a measured rule).' };
  }

  /* ---------- primer inventory ---------- */
  function parseInventory(text) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean), out = [], skipped = [];
    if (lines[0] && lines[0][0] === '>') { for (const r of parseFasta(text)) out.push({ name: r.name, seq: r.seq.toUpperCase(), info: '' }); return { primers: out, skipped }; }
    for (const l of lines) {
      const delim = ['\t', ';', ','].map(d => [d, l.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
      const cells = l.split(delim).map(c => c.trim().replace(/^"|"$/g, ''));
      const si = cells.findIndex(c => /^[ACGTUNRYKMSWBDHVacgtunrykmswbdhv\s-]{12,}$/.test(c) && /^[ACGTacgt\s-]+$/.test(c));
      if (si < 0) { if (!/^(name|id|primer)/i.test(l)) skipped.push(l.slice(0, 60)); continue; }
      const seq = cells[si].toUpperCase().replace(/[\s-]/g, ''), name = cells.find((c, i) => i !== si && c) || 'primer' + (out.length + 1);
      out.push({ name, seq, info: cells.filter((c, i) => i !== si && c !== name).join(' · ') });
    }
    return { primers: out, skipped };
  }
  function bindingSites(template, primer, minMatch = 18) {
    if (typeof template !== 'string' || typeof primer !== 'string' || primer.length < 10) return []; // an empty or tiny primer would match everywhere and loop forever
    template = template.toUpperCase(); const out = [], k = Math.min(minMatch, primer.length);
    for (const [strand, p] of [['+', primer], ['-', revcomp(primer)]]) {
      const key = strand === '+' ? p.slice(-k) : p.slice(0, k); let i = template.indexOf(key);
      while (i !== -1) {
        let start, end;
        if (strand === '+') { end = i + k; start = end - k; let j = 0; while (j < p.length - k && start - j - 1 >= 0 && template[start - j - 1] === p[p.length - k - j - 1]) j++; start -= j; }
        else { start = i; end = i + k; let j = 0; while (j < p.length - k && end + j < template.length && template[end + j] === p[k + j]) j++; end += j; }
        out.push({ strand, start, end, annealing: end - start }); i = template.indexOf(key, i + 1);
      }
    }
    return out;
  }
  function matchInventory(template, primers, span = null, targetAmplicon = 500, minMargin = 100, maxAmplicon = 2000, minMatch = 18) {
    const fw = [], rv = [];
    for (const pr of primers) { if (/[^ACGT]/.test(pr.seq) || pr.seq.length < 15) continue;
      for (const b of bindingSites(template, pr.seq, minMatch)) { const part = template.slice(b.start, b.end), tm = part.length >= 8 ? tmNN(b.strand === '+' ? part : part) : 0;
        (b.strand === '+' ? fw : rv).push({ primer: pr, ...b, tm, tails: pr.seq.length - b.annealing }); } }
    const pairs = [];
    for (const f of fw) for (const r of rv) {
      const size = r.end - f.start; if (size < 80 || size > maxAmplicon) continue;
      if (span && !(f.end <= span[0] - minMargin && r.start >= span[1] + minMargin)) continue;
      pairs.push({ fwd: f, rev: r, amplicon: size, dTm: Math.abs(f.tm - r.tm), score: Math.abs(size - targetAmplicon) / 100 + Math.abs(f.tm - r.tm) / 2 + (f.tails + r.tails > 0 ? 0.3 : 0) });
    }
    pairs.sort((a, b) => a.score - b.score);
    return { forward: fw.length, reverse: rv.length, pairs: pairs.slice(0, 10) };
  }
  // Sequencing primers from sequencing-core pages (sequences differ between sources: check yours against your vector)
  const UNIVERSAL = [
    { name: 'M13F(-21)', seq: 'GTAAAACGACGGCCAGT', use: 'pUC / pGEM / TOPO-type vectors', source: 'UC Davis DNA Sequencing; Univ. of Utah core' },
    { name: 'M13R', seq: 'CAGGAAACAGCTATGAC', use: 'pUC / pGEM / TOPO-type vectors', source: 'UC Davis DNA Sequencing; Univ. of Utah core' },
    { name: 'T7 promoter', seq: 'TAATACGACTCACTATAGGG', use: 'T7-driven vectors (pET, pGEM...)', source: 'UC Davis; Univ. of Guelph; Western (UWO)' },
    { name: 'T7 terminator', seq: 'GCTAGTTATTGCTCAGCGG', use: 'pET-type vectors', source: 'UC Davis; Univ. of Guelph; Western (UWO)' },
    { name: 'T3', seq: 'ATTAACCCTCACTAAAGGGA', use: 'pBluescript-type vectors', source: 'Univ. of Guelph; Western (UWO); Yale Keck' },
    { name: 'SP6', seq: 'GATTTAGGTGACACTATAG', use: 'pGEM-type vectors', source: 'UC Davis (the Guelph list gives it without the first G)' },
    { name: 'CMV-F', seq: 'CGCAAATGGGCGGTAGGCGTG', use: 'CMV-promoter vectors', source: 'UC Davis' },
    { name: 'BGH-R', seq: 'TAGAAGGCACAGTCGAGG', use: 'pcDNA3-type vectors', source: 'UC Davis; Univ. of Guelph' },
    { name: 'DsRed1-C', seq: 'AGCTGGACATCACCTCCCACAACG', use: 'DsRed fusions', source: 'Western (UWO) core' }
  ];

  /* ---------- PCR laboratory ---------- */
  const AVOGADRO = 6.022e23;
  const copiesOf = (ng, bp) => ng * 1e-9 * AVOGADRO / (bp * 650);
  function cycleAdvice(copies, polymerase = 'q5', template = 'plasmid') {
    // Anchor: NEB states that about 10^4 target copies are needed to see a product in 25-30 cycles.
    // Each extra 2x fewer copies costs about one cycle at ~90% efficiency (heuristic, labelled as such).
    const effGain = Math.log(1.9);
    let c = 28 + Math.log(1e4 / copies) / effGain; c = Math.round(c);
    const lo = 25, hi = 35, w = [];
    let cycles = Math.min(hi, Math.max(lo, c));
    if (c > hi) w.push(`with only ${copies < 1 ? copies.toExponential(1) : Math.round(copies).toLocaleString('en')} template copies even ${hi} cycles may not be enough: use more template, or a nested / second round PCR`);
    if (c < lo && template === 'genomic') cycles = 30;
    if (template === 'genomic' && cycles < 30) cycles = 30;
    return { cycles, rawEstimate: c, copies, warnings: w, note: 'Heuristic: anchored on NEB (about 10^4 copies visible after 25–30 cycles) and ~90% efficiency per cycle. NEB range for Q5: 25–35 cycles, 30–35 for genomic amplicons. Too many cycles raise errors and background.' };
  }
  function gcAdvice(amplicon, polymerase) {
    const gc = 100 * gcFraction(amplicon.toUpperCase()), out = [];
    if (polymerase === 'q5' || polymerase === 'phusion') {
      if (gc > 65) out.push(`GC ${gc.toFixed(0)}%: NEB advises adding Q5 High GC Enhancer (1x) above about 65% GC (works up to ~80%); up to 2% DMSO may also help.`);
      else if (gc < 35) out.push(`GC ${gc.toFixed(0)}%: AT-rich target. Do not add the Q5 High GC Enhancer (NEB: it can be inhibitory on AT-rich templates).`);
      else out.push(`GC ${gc.toFixed(0)}%: the standard Q5 buffer is reliable up to about 65% GC (NEB).`);
    } else {
      if (gc > 65) out.push(`GC ${gc.toFixed(0)}%: for OneTaq NEB suggests its GC buffer (up to ~65% GC) and the High GC Enhancer beyond that.`);
      else out.push(`GC ${gc.toFixed(0)}%: standard OneTaq buffer.`);
    }
    return { gc, advice: out };
  }
  function gradientRange(annealC, step = 2, n = 6) { // heuristic: centred on the computed temperature
    const start = annealC - step * (n - 1) / 2; return Array.from({ length: n }, (_, i) => Math.round((start + i * step) * 10) / 10);
  }
  function pcrLab(fwd, rev, amplicon, opts = {}) {
    const o = Object.assign({ polymerase: 'q5', template: 'plasmid', templateNg: 10, templateBp: 5000, fwdTail: 0, revTail: 0 }, opts);
    if (!(o.templateNg > 0)) throw new Error('template amount must be greater than 0 ng');
    if (!(o.templateBp >= 100)) throw new Error('template size must be at least 100 bp');
    const ampBp = typeof amplicon === 'string' ? amplicon.length : amplicon;
    const plan = planPcr(fwd, rev, ampBp, o.polymerase, o.template, o.fwdTail, o.revTail);
    const copies = copiesOf(o.templateNg, o.templateBp), cy = cycleAdvice(copies, o.polymerase, o.template);
    const gc = typeof amplicon === 'string' ? gcAdvice(amplicon, o.polymerase) : null;
    const twoStep = plan.annealC >= 72 && plan.pol.key !== 'onetaq';
    const cyc = plan.pol.cycleDenatureS + plan.pol.annealS + plan.extendS, total = plan.pol.initDenatureS + cy.cycles * (twoStep ? plan.pol.cycleDenatureS + plan.extendS : cyc);
    const warnings = [...plan.warnings, ...cy.warnings];
    return { plan, copies, cycles: cy.cycles, cycleNote: cy.note, rawCycles: cy.rawEstimate, gc, twoStep, gradient: gradientRange(plan.annealC), totalMin: total / 60, warnings };
  }
  function thermalSvg(lab, dark = false) {
    const p = lab.plan, pol = p.pol, W = 640, H = 230, x0 = 46, y0 = 18, pw = W - x0 - 14, ph = H - y0 - 40;
    const cyc = lab.twoStep ? [[pol.denatureC, pol.cycleDenatureS], [pol.extendC, p.extendS]] : [[pol.denatureC, pol.cycleDenatureS], [Math.round(p.annealC), pol.annealS], [pol.extendC, p.extendS]];
    const pts = [[pol.denatureC, pol.initDenatureS]]; const show = 3;
    for (let i = 0; i < show; i++) pts.push(...cyc); pts.push(['gap', 0]); pts.push(...cyc); pts.push([pol.extendC, 120], [4, 60]);
    // time scaling: compress long steps with a sqrt so short ones stay visible
    const dur = s => Math.sqrt(s) + 3, tot = pts.reduce((a, q) => a + (q[0] === 'gap' ? 10 : dur(q[1])), 0);
    const ys = c => y0 + ph * (1 - (c - 0) / 100);
    let x = x0, d = '', labels = '';
    for (const [c, s] of pts) {
      if (c === 'gap') { x += pw * 10 / tot; d += ' M' + x.toFixed(1) + ',' + ys(pts[1][0]).toFixed(1); labels += `<text x="${(x - pw * 5 / tot).toFixed(1)}" y="${y0 + ph / 2}" text-anchor="middle" font-size="20" fill="var(--muted)">…</text>`; continue; }
      const w = pw * dur(s) / tot, y = ys(c).toFixed(1); d += (d ? 'L' : 'M') + x.toFixed(1) + ',' + y + ' L' + (x + w).toFixed(1) + ',' + y + ' ';
      if (w > 22) labels += `<text x="${(x + w / 2).toFixed(1)}" y="${(+y - 6).toFixed(1)}" text-anchor="middle" font-size="10.5" fill="var(--ink)">${Math.round(c)}°</text>`;
      x += w;
    }
    let grid = ''; for (const c of [0, 25, 50, 75, 100]) grid += `<line x1="${x0}" x2="${W - 14}" y1="${ys(c)}" y2="${ys(c)}" stroke="var(--line)"/><text x="${x0 - 6}" y="${ys(c) + 4}" text-anchor="end" font-size="10.5" fill="var(--muted)">${c}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" class="thermal" role="img" aria-label="PCR thermal profile">${grid}<path class="trace" d="${d}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linejoin="round" pathLength="1"/>${labels}` +
      `<text x="${x0}" y="${H - 18}" font-size="11" fill="var(--muted)">denature · ${lab.twoStep ? 'anneal+extend (2-step)' : 'anneal · extend'} ×${lab.cycles} cycles · final extension · hold (time axis compressed)</text><text x="12" y="${y0 + ph / 2}" font-size="11" fill="var(--muted)" transform="rotate(-90 12 ${y0 + ph / 2})">°C</text></svg>`;
  }


  function typeIISDigest(seq, enzyme) {
    const [m, c1, c2] = TYPE_IIS[enzyme]; seq = seq.toUpperCase(); const n = seq.length, cuts = [];
    for (const p of circSites(seq, m)) cuts.push((p + m.length + c1) % n);
    for (const p of circSites(seq, revcomp(m))) cuts.push(((p - c2) % n + n) % n);
    cuts.sort((a, b) => a - b);
    if (!cuts.length) return { sites: 0, fragments: [n] };
    const fr = cuts.map((c, i) => (i + 1 < cuts.length ? cuts[i + 1] - c : cuts[0] + n - c));
    return { sites: cuts.length, fragments: fr.sort((a, b) => b - a) };
  }
  const LADDER = [3000, 2000, 1500, 1000, 750, 500, 250, 100];
  function gelLanesSvg(lanes, opts = {}) {
    // lanes: [{label, sizes:[bp...], note}] ; log scale; the marker is illustrative (not a specific commercial ladder)
    const all = lanes.flatMap(l => l.sizes), hi = Math.max(3000, ...all) * 1.1, lo = Math.min(100, ...all) * 0.8, W = 120 + 96 * lanes.length, H = 250, top = 22, h = H - top - 26;
    const y = s => top + h * (Math.log10(hi) - Math.log10(s)) / (Math.log10(hi) - Math.log10(lo));
    let s = `<rect x="0" y="0" width="${W}" height="${H}" rx="12" fill="var(--gelbg)"/>`;
    s += LADDER.filter(b => b <= hi && b >= lo).map(b => `<rect x="14" y="${y(b) - 1.5}" width="38" height="3" rx="1.5" fill="var(--gelband)" opacity=".55"/><text x="58" y="${y(b) + 3.5}" font-size="9.5" fill="var(--gelink)" opacity=".8">${b}</text>`).join('');
    let d = 0;
    lanes.forEach((l, i) => {
      const x = 118 + 96 * i;
      s += `<text x="${x + 24}" y="14" text-anchor="middle" font-size="10.5" fill="var(--gelink)">${l.label}</text><rect x="${x}" y="${top - 4}" width="48" height="6" rx="2" fill="var(--gelink)" opacity=".18"/>`;
      for (const b of l.sizes) { s += `<g class="band" style="animation-delay:${(d += 0.08).toFixed(2)}s"><rect x="${x}" y="${y(b) - 2.5}" width="48" height="5" rx="2.5" fill="var(--gelband)"/><text x="${x + 52}" y="${y(b) + 3.5}" font-size="9.5" fill="var(--gelink)">${b}</text></g>`; }
      if (!l.sizes.length) s += `<text x="${x + 24}" y="${top + h / 2}" text-anchor="middle" font-size="10" fill="var(--gelink)" opacity=".6">no band</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" class="gel2" role="img" aria-label="simulated gel">${s}</svg>`;
  }


  /* ---------- gel with a commercial marker ----------
     Band lists copied from the manufacturers' product sheets (Thermo Fisher MAN0013004, MAN0013047, MAN0001291; Promega 100 bp).
     verified:false = range and band count confirmed but the individual sizes are inferred. (Thermo MAN0012997 for GeneRuler 100 bp, MAN0013016 for 50 bp; Invitrogen 1 Kb Plus sheet.) */
  const LADDERS = {
    gr1k: { name: 'GeneRuler 1 kb (Thermo)', bands: [10000, 8000, 6000, 5000, 4000, 3500, 3000, 2500, 2000, 1500, 1000, 750, 500, 250], ref: [6000, 3000, 1000], verified: true },
    gr1kplus: { name: 'GeneRuler 1 kb Plus (Thermo)', bands: [20000, 10000, 7000, 5000, 4000, 3000, 2000, 1500, 1000, 700, 500, 400, 300, 200, 75], ref: [5000, 1500, 500], verified: true },
    inv100: { name: '100 bp DNA Ladder (Invitrogen)', bands: [2000, 1500, 1200, 1000, 900, 800, 700, 600, 500, 400, 300, 200, 100], ref: [2000, 1500, 600], verified: true },
    prom100: { name: '100 bp DNA Ladder (Promega)', bands: [1500, 1000, 900, 800, 700, 600, 500, 400, 300, 200, 100], ref: [500], verified: true },
    neb1kplus: { name: '1 kb Plus DNA Ladder (NEB N3200)', bands: [10002, 8001, 6001, 5001, 4001, 3001, 2017, 1517, 1200, 1000, 900, 800, 700, 600, 500, 400, 300, 200, 100], ref: [3001, 1000, 500], verified: true }, // table from NEB; the 500 band is the 500/517 doublet, drawn as one band
    neb100: { name: '100 bp DNA Ladder (NEB N3231)', bands: [1517, 1200, 1000, 900, 800, 700, 600, 500, 400, 300, 200, 100], ref: [1000, 500], verified: true }, // 500/517 doublet drawn as one band
    neb50: { name: '50 bp DNA Ladder (NEB N3236)', bands: [1350, 916, 766, 700, 650, 600, 550, 500, 450, 400, 350, 300, 250, 200, 150, 100, 50], ref: [500, 200], verified: true },
    gr50: { name: 'GeneRuler 50 bp (Thermo)', bands: [1000, 900, 800, 700, 600, 500, 400, 300, 250, 200, 150, 100, 50], ref: [500, 250], verified: true },
    inv1kplus: { name: '1 Kb Plus DNA Ladder (Invitrogen)', bands: [15000, 10000, 8000, 7000, 6000, 5000, 4000, 3000, 2000, 1500, 1000, 850, 650, 500, 400, 300, 200, 100], ref: [1500], verified: true },
    gr100: { name: 'GeneRuler 100 bp (Thermo)', bands: [1000, 900, 800, 700, 600, 500, 400, 300, 200, 100], ref: [500], verified: true }
  };
  // Resolving window (bp) per agarose %, TAE. 0.8/1.0/1.2 % are Invitrogen's recommendation table; the others are typical values (not from a datasheet).
  const GEL_RES = { 0.8: [800, 10000, true], 1.0: [400, 8000, true], 1.2: [300, 7000, true], 1.5: [200, 3000, false], 2.0: [100, 2000, false], 3.0: [50, 1000, false] };
  // Position 0 = top of the resolving window, 1 = bottom; log-linear inside the window and compressed outside it (large and small fragments bunch up).
  function gelPos(bp, pct) {
    const w = GEL_RES[pct] || GEL_RES[1.0], a = Math.log10(w[0]), b = Math.log10(w[1]);
    let t = (b - Math.log10(bp)) / (b - a);
    if (t < 0) t *= 0.35; else if (t > 1) t = 1 + (t - 1) * 0.35;
    return t;
  }
  // The gel is rescaled to whatever is on it: the largest and smallest band (marker or sample) always reach the top and bottom, log-linear in between.
  function gelLayout(ladderKey, lanes, H = 460, top = 34, bottom = 18) {
    const L = LADDERS[ladderKey] || LADDERS.gr1k, all = L.bands.concat(...lanes.map(l => l.sizes));
    const hi = Math.max(...all) * 1.08, lo = Math.min(...all) / 1.08, h = H - top - bottom, span = Math.log10(hi) - Math.log10(lo);
    return { L, hi, lo, top, h, H, y: bp => top + h * (Math.log10(hi) - Math.log10(Math.min(hi, Math.max(lo, bp)))) / span };
  }
  function gelMarkerSvg(ladderKey, pct, lanes) {
    const g = gelLayout(ladderKey, lanes), { L, y, top, h, H } = g, W = 150 + 92 * (lanes.length + 1), w = GEL_RES[pct] || GEL_RES[1.0];
    let s = `<rect x="0" y="0" width="${W}" height="${H}" rx="12" fill="var(--gelbg)"/>`;
    // shaded window where this agarose % resolves best
    if (w[1] >= g.lo && w[0] <= g.hi) { const y0 = y(Math.min(w[1], g.hi)), y1 = y(Math.max(w[0], g.lo)); s += `<rect x="96" y="${y0.toFixed(1)}" width="${W - 108}" height="${Math.max(2, y1 - y0).toFixed(1)}" rx="4" fill="var(--gelleaf,#5fd39a)" opacity=".07"/><text x="${W - 14}" y="${(y0 + 11).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--gelleaf,#5fd39a)" opacity=".75">${pct} % resolves ${w[0]}–${w[1]} bp best</text>`; }
    s += `<text x="${W - 12}" y="14" text-anchor="end" font-size="10" fill="var(--gelink)" opacity=".7">${pct} % agarose · TAE</text>`;
    s += `<text x="68" y="14" text-anchor="middle" font-size="10.5" fill="var(--gelink)">M</text><rect x="44" y="${top - 8}" width="48" height="6" rx="2" fill="var(--gelink)" opacity=".18"/>`;
    let lastY = -99;
    for (const b of L.bands) { // descending size = ascending y; keep labels at least 10 px apart
      const r = L.ref.includes(b), ly = Math.max(y(b), lastY + 10); lastY = ly;
      s += `<rect x="44" y="${(y(b) - (r ? 2.5 : 1.5)).toFixed(1)}" width="48" height="${r ? 5 : 3}" rx="1.5" fill="var(--gelband)" opacity="${r ? 0.95 : 0.55}"/><text x="38" y="${(ly + 3.3).toFixed(1)}" text-anchor="end" font-size="9" fill="var(--gelink)" opacity="${r ? 1 : 0.8}"${r ? ' font-weight="600"' : ''}>${b}</text>`;
    }
    lanes.forEach((l, i) => {
      const x = 130 + 92 * i; let d = 0;
      s += `<text x="${x + 24}" y="14" text-anchor="middle" font-size="10.5" fill="var(--gelink)">${l.label}</text><rect x="${x}" y="${top - 8}" width="48" height="6" rx="2" fill="var(--gelink)" opacity=".18"/>`;
      for (const b of l.sizes) s += `<g class="band" style="animation-delay:${(d += 0.08).toFixed(2)}s"><rect x="${x}" y="${(y(b) - 2.5).toFixed(1)}" width="48" height="5" rx="2.5" fill="var(--gelleaf,#5fd39a)"/><text x="${x + 52}" y="${(y(b) + 3.5).toFixed(1)}" font-size="9.5" fill="var(--gelink)">${b}</text></g>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" class="gel2" role="img" aria-label="gel with ${L.name}">${s}</svg>`;
  }
  // Which marker bands bracket a fragment (for the "runs between" line)
  function bracket(ladderKey, bp) {
    const b = (LADDERS[ladderKey] || LADDERS.gr1k).bands.slice().sort((p, q) => q - p);
    const up = b.filter(x => x >= bp), dn = b.filter(x => x < bp);
    return { above: up.length ? up[up.length - 1] : null, below: dn.length ? dn[0] : null, exact: b.includes(bp) };
  }

  // Pick marker and agarose % for a set of fragment sizes (bp). Prefers percentages with verified resolving ranges.
  function suggestGel(sizes) {
    const z = (sizes || []).map(Number).filter(n => Number.isFinite(n) && n >= 10 && n <= 100000);
    if (!z.length) throw new Error('no valid fragment size (10 to 100000 bp) to put on a gel');
    const mn = Math.min(...z), mx = Math.max(...z);
    let pct = null, best = Infinity;
    for (const k of ['1', '1.2', '0.8', '1.5', '2', '3']) {
      const w = GEL_RES[k]; if (!w) continue;
      const miss = Math.max(0, Math.log10(w[0]) - Math.log10(mn)) + Math.max(0, Math.log10(mx) - Math.log10(w[1]));
      if (miss < best - 1e-9) { best = miss; pct = k; }
    }
    // tightest ladder that still spans the sizes (least unused range); if none spans them, the widest one
    let ladder = null, cost = Infinity, widest = null, wr = 0;
    for (const [k, L] of Object.entries(LADDERS)) {
      const hi = Math.max(...L.bands), lo = Math.min(...L.bands), r = Math.log10(hi / lo);
      if (r > wr) { wr = r; widest = k; }
      if (hi >= mx && lo <= mn) { const c = r - Math.log10(mx / mn); if (c < cost) { cost = c; ladder = k; } }
    }
    ladder = ladder || widest;
    return { ladder, pct: String(pct), allInWindow: best === 0 };
  }
  // Turn lanes into the text format of the gel tab ("name: size, size"), labels clean and at most 12 characters.
  function gelLanesText(lanes) {
    return lanes.map(l => {
      const lab = String(l.label || 'lane').replace(/[:\n\r]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 12) || 'lane';
      const sz = [...new Set((l.sizes || []).map(n => Math.round(Number(n))).filter(n => n >= 10 && n <= 100000))].sort((a, b) => b - a);
      if (!sz.length) throw new Error(`lane "${lab}" has no band between 10 and 100000 bp`);
      return `${/^\d/.test(lab) ? 'n' + lab : lab}: ${sz.join(', ')}`.slice(0, 200);
    }).join('\n');
  }

  const escHtml = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function sheetToHtml(title, S, foot) { return '<h1>' + escHtml(title) + '</h1>' + S.map(x => '<h2>' + escHtml(x.h) + '</h2><ul>' + x.lines.map(l => '<li>' + escHtml(l) + '</li>').join('') + '</ul>').join('') + '<p class="foot">' + escHtml(foot) + '</p>'; }
  function sheetToMd(title, S, foot) { return ['# ' + title, ''].concat(...S.map(x => ['## ' + x.h, ...x.lines.map(l => '- ' + l), ''])).concat('_' + foot + '_', '').join('\n'); }

  /* ---------- saved projects (kept in the browser; backup/restore as JSON). Everything read from a file is re-validated and only ever shown escaped. ---------- */
  const STORE_LIMITS = { projects: 200, items: 200, sections: 40, lines: 200, text: 600, line: 600 };
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  const clip = (x, n) => String(x == null ? '' : x).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);
  function emptyStore() { return { v: 1, profile: { name: '', active: '' }, projects: [] }; }
  function normaliseStore(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('this is not a Kerf backup file (it is not a JSON object)');
    if (o.v !== 1) throw new Error('this is not a Kerf backup file (missing "v": 1)');
    if (!Array.isArray(o.projects)) throw new Error('this is not a Kerf backup file (no project list)');
    if (o.projects.length > STORE_LIMITS.projects) throw new Error('the backup has more than ' + STORE_LIMITS.projects + ' projects');
    const seen = new Set(), uid = id => { let x = clip(id, 40).replace(/[^\w-]/g, ''); if (!x || seen.has(x)) x = newId(); seen.add(x); return x; };
    const projects = o.projects.map((p, i) => {
      if (!p || typeof p !== 'object') throw new Error('project ' + (i + 1) + ' is damaged');
      const items = Array.isArray(p.items) ? p.items : []; if (items.length > STORE_LIMITS.items) throw new Error('project ' + (i + 1) + ' has more than ' + STORE_LIMITS.items + ' saved reports');
      return { id: uid(p.id), name: clip(p.name, 80) || 'Untitled', species: clip(p.species, 80), notes: clip(p.notes, STORE_LIMITS.text), created: clip(p.created, 30),
        items: items.map(it => ({ id: uid(it && it.id), ts: clip(it && it.ts, 30), title: clip(it && it.title, 200) || 'Report',
          sections: (Array.isArray(it && it.sections) ? it.sections : []).slice(0, STORE_LIMITS.sections).map(sc => ({ h: clip(sc && sc.h, 120), lines: (Array.isArray(sc && sc.lines) ? sc.lines : []).slice(0, STORE_LIMITS.lines).map(l => clip(l, STORE_LIMITS.line)) })),
          foot: clip(it && it.foot, 400) })) };
    });
    const active = clip(o.profile && o.profile.active, 40).replace(/[^\w-]/g, '');
    return { v: 1, profile: { name: clip(o.profile && o.profile.name, 60), active: projects.some(p => p.id === active) ? active : '' }, projects };
  }
  function parseBackup(text) { let o; try { o = JSON.parse(text); } catch (e) { throw new Error('this is not a Kerf backup file (it is not valid JSON)'); } return normaliseStore(o); }
  function mergeStores(a, b) {   // b into a: same project id keeps the union of reports; names never overwrite
    const out = normaliseStore(JSON.parse(JSON.stringify(a))), inc = normaliseStore(JSON.parse(JSON.stringify(b)));
    for (const p of inc.projects) { const q = out.projects.find(x => x.id === p.id); if (!q) out.projects.push(p); else for (const it of p.items) if (!q.items.some(x => x.id === it.id)) q.items.push(it); }
    return normaliseStore(out);
  }
  function addReport(store, projectId, sh, ts) {
    const p = store.projects.find(x => x.id === projectId); if (!p) throw new Error('choose or create a project first');
    if (p.items.length >= STORE_LIMITS.items) throw new Error('this project already has ' + STORE_LIMITS.items + ' reports: delete some first');
    p.items.push({ id: newId(), ts: ts || '', title: clip(sh.title, 200), sections: sh.sections.map(x => ({ h: x.h, lines: x.lines.slice() })), foot: sh.foot }); return store;
  }

  /* ---------- printable protocol sheet (pure: returns structured sections, plain text and HTML) ---------- */
  function protocolSheet(d) {
    if (!d || !d.guide || !/^[ACGT]{20}$/.test(String(d.guide.seq || '').toUpperCase())) throw new Error('the protocol sheet needs a 20-nt guide sequence (A/C/G/T)');
    const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const g = d.guide, S = [], num = (v, n = 1) => (Number.isFinite(+v) ? (+v).toFixed(n) : '?');
    if ((d.project && (d.project.name || d.project.species || d.project.notes)) || d.author) S.push({ h: 'Project', lines: [d.author && 'author: ' + d.author, d.project && d.project.name && 'name: ' + d.project.name, d.project && d.project.species && 'species / target: ' + d.project.species, d.project && d.project.notes && 'notes: ' + d.project.notes].filter(Boolean) });
    const L = ['sequence 5\'-' + g.seq.toUpperCase() + '-3\' + PAM ' + (g.pam || '?')];
    if (g.locus) L.push('locus ' + g.locus);
    L.push('tier ' + (g.tier || '?') + ' · design score ' + (g.designScore ?? '?') + (g.specificity != null ? ' · specificity ' + num(g.specificity, 0) : ''));
    if (g.rflp && g.rflp.length) L.push('cut-site loss detectable with: ' + g.rflp.join(', '));
    S.push({ h: 'Guide', lines: L });
    if (d.oligos) {
      const o = d.oligos, ol = ['forward 5\'-' + o.forward + '-3\'', 'reverse 5\'-' + o.reverse + '-3\''];
      if (o.inserted) ol.push('protospacer as transcribed: ' + o.inserted);
      if (d.vector && d.vector.name) ol.push('vector: ' + d.vector.name + (d.vector.enzyme ? ' (' + d.vector.enzyme + ')' : ''));
      S.push({ h: 'Oligos to order (guide cloning)', lines: ol });
    }
    if (d.gg) S.push({ h: 'Golden Gate programme (' + (d.gg.verified ? 'verified' : 'heuristic: not from a verified protocol') + ')', lines: d.gg.steps.concat(d.gg.source ? ['source: ' + d.gg.source] : []) });
    const a = d.assay;
    if (a && a.pair) {
      const pl = ['polymerase ' + (a.polymerase || '?'), 'fwd 5\'-' + a.pair.fwd.seq + '-3\' · Tm ' + num(a.pair.fwd.tm) + ' °C · GC ' + num(100 * a.pair.fwd.gc, 0) + '%',
        'rev 5\'-' + a.pair.rev.seq + '-3\' · Tm ' + num(a.pair.rev.tm) + ' °C · GC ' + num(100 * a.pair.rev.gc, 0) + '%', 'amplicon ' + a.ampliconBp + ' bp'];
      S.push({ h: 'Genotyping PCR', lines: pl.concat(a.pcr && a.pcr.steps ? a.pcr.steps : [], (a.pcr && a.pcr.warnings || []).map(w => 'warning: ' + w)) });
      if (a.chosen) {
        const c = a.chosen, hz = [...c.wt, ...c.edited].sort((x, y) => y - x);
        S.push({ h: 'Digest of the PCR product', lines: [c.enzyme.name + ' (site ' + c.enzyme.site + ') spans the Cas9 cut', 'incubate at ' + c.enzyme.temp + ' °C' + (c.enzyme.temp !== 37 ? ' (not 37 °C)' : ' (usual value: confirm it on the product sheet)'),
          'wild type: ' + c.wt.join(' + ') + ' bp', 'heterozygote: ' + hz.join(' + ') + ' bp', 'edited (site lost): ' + c.edited.join(' + ') + ' bp'] });
      } else S.push({ h: 'Digest of the PCR product', lines: ['no enzyme gives a clean digest for this guide: genotype the amplicon by sequencing'] });
    } else S.push({ h: 'Genotyping PCR', lines: ['not available (no primer pair or the assay was not computed)'] });
    if (d.isp) { const r = d.isp; S.push({ h: 'In silico PCR on the loaded genome', lines: [r.say, 'settings: up to ' + r.settings.maxMM + ' mismatches, exact 3\' end of ' + r.settings.strict3 + ' nt, products up to ' + r.settings.maxSize + ' bp', 'binding sites: fwd ' + r.sitesFwd.length + ', rev ' + r.sitesRev.length].concat(r.products.slice(0, 8).map(x => (x.intended ? 'product ' : 'extra ') + x.size + ' bp, ' + x.mm + ' mm, ' + x.chrom + ':' + x.start + '-' + x.end)) }); }
    if (d.multiplex) { const m = d.multiplex; S.push({ h: 'Two guides in one vector (multiplex)', lines: ['template: ' + m.template, 'product about ' + m.amplicon + ' bp; BsaI overhangs ' + m.overhangs.join(' / ')].concat(Object.entries(m.primers).map(([k, v]) => k + ' 5\'-' + v + '-3\''), m.warnings.map(w => 'warning: ' + w), ['primer layout rebuilt from published sets of this scheme; template sequence not checked']) }); }
    const foot = 'Made with Kerf' + (d.version ? ' v' + d.version : '') + (d.date ? ' · ' + d.date : '') + '. Sizes are simulated: confirm edited plants by sequencing. Temperatures marked "usual value" or "heuristic" are not verified.';
    const title = 'Editing report · guide ' + (g.id || g.seq.toUpperCase());
    const tr = typeof d.tr === 'function' ? d.tr : null;
    if (tr) { S.forEach(x => { x.h = tr(x.h); x.lines = x.lines.map(tr); }); }
    const text = [tr ? tr(title) : title, ''].concat(...S.map(x => ['== ' + x.h + ' ==', ...x.lines, ''])).concat(tr ? tr(foot) : foot).join('\n');
    const T2 = tr ? tr(title) : title, F2 = tr ? tr(foot) : foot;
    const html = sheetToHtml(T2, S, F2);
    const md = sheetToMd(T2, S, F2);
    return { title: T2, sections: S, text, html, md, foot: F2 };
  }

  /* ---------- two guides in one vector (Xing et al. 2014, BMC Plant Biol 14:327) ----------
     PCR on pCBC-DT1T2 (Addgene #50590, dicots) with four primers, then BsaI Golden Gate into a BsaI vector with ATTG/GTTT overhangs
     (pHEE401E, pKSE401, pHSE401 type). Primer layout reconstructed from published sets of the same scheme (BRI1, HSP23.5, SHMT9, ObDMR1 papers),
     not read from the original supplementary table: the free base after GGTCTC differs between papers and does not matter (BsaI cuts after it). */
  const MX = { template: 'pCBC-DT1T2 (Addgene #50590, dicots; pCBC-MT1T2 for monocots)', ampliconNominal: 626, overhangL: 'ATTG', overhangR: 'GTTT',
    scaffold: 'GTTTTAGAGCTAGAAATAGC', u629: 'AATCTCTTAGTCGACTCTAC' };
  function multiplexPrimers(n1, n2) {
    const ok = x => /^[ACGT]{15,25}$/.test(x);
    if (!ok(n1) || !ok(n2)) throw new Error('each target needs 15-25 nt of A/C/G/T');
    const r2 = revcomp(n2);
    return { 'DT1-BsF': 'ATATATGGTCTCGATTG' + n1 + 'GTT', 'DT1-F0': 'TG' + n1 + MX.scaffold, 'DT2-R0': 'AAC' + r2 + MX.u629, 'DT2-BsR': 'ATTATTGGTCTCGAAAC' + r2 + 'AA' };
  }
  function multiplexPlan(g1, g2) {
    const clean = (x, nm) => { const v = String(x || '').toUpperCase(); if (!/^[ACGT]{20}$/.test(v)) throw new Error(nm + ' must be a 20-nt guide of A/C/G/T'); return v; };
    const a = clean(g1, 'guide 1'), b = clean(g2, 'guide 2');
    if (a === b) throw new Error('guide 1 and guide 2 are the same sequence: choose two different guides');
    const n1 = a.slice(1), n2 = b, w = [];
    if (a[0] !== 'G') w.push('guide 1 starts with ' + a[0] + ': the vector\'s ATTG supplies the first G, so the first base is replaced by G (as in the single-guide oligos)');
    if (b[0] !== 'G') w.push('guide 2 starts with ' + b[0] + ': it is transcribed from the second U6 promoter; a 5\' G is the usual choice (heuristic, not verified for this promoter)');
    for (const [nm, x] of [['guide 1', n1], ['guide 2', n2]]) if (/GGTCTC|GAGACC/.test(x)) w.push(nm + ' contains a BsaI site (GGTCTC): BsaI would cut inside the cassette');
    const pr = multiplexPrimers(n1, n2), prog = ggProgram('BsaI', 1);
    return { primers: pr, payload: { n1, n2 }, amplicon: MX.ampliconNominal, template: MX.template, overhangs: [MX.overhangL, MX.overhangR], gg: prog, warnings: w,
      note: 'Product size is the ~626 bp reported for this primer set with BsaI vectors (two papers); it moves by a few nt with the target lengths. The mix uses two outer primers (BsF, BsR) and two inner ones (F0, R0) that carry the targets.' };
  }
  // schematic, not to scale: the template sequence is not public without a login, so the cassette is drawn as parts
  function multiplexMapSvg(plan) {
    const parts = [['vector', 'var(--muted,#888)'], ['ATTG', '#6b7'], ['guide 1', '#e9a23b'], ['scaffold', '#4a8'], ['U6-26 term.', '#889'], ['U6-29 promoter', '#6b7'], ['guide 2', '#e9a23b'], ['GTTT', '#6b7'], ['vector', 'var(--muted,#888)']];
    const w = [80, 50, 90, 80, 90, 120, 90, 50, 80], gap = 3; let x = 8, s = '';
    parts.forEach((p, i) => { s += `<rect x="${x}" y="24" width="${w[i]}" height="34" rx="6" fill="${p[1]}" opacity=".85"/><text x="${x + w[i] / 2}" y="46" text-anchor="middle" font-size="11" fill="#fff" font-family="system-ui,sans-serif">${p[0]}</text>`; x += w[i] + gap; });
    const bs = `<text x="8" y="14" font-size="11" fill="currentColor" font-family="system-ui,sans-serif">BsaI Golden Gate: cassette ≈ ${plan.amplicon} bp (not to scale)</text>`;
    return `<svg viewBox="0 0 ${x + 8} 72" width="100%" role="img" aria-label="Two-guide cassette">${bs}${s}</svg>`;
  }

  /* ---------- in silico PCR on a loaded genome, with mismatches ----------
     A primer binds where it matches with at most maxMM mismatches and an exact 3' end (the last strict3 nt).
     Seeds: with maxMM mismatches at least one of maxMM+1 equal chunks of the primer is exact, so every site is found. */
  function primerSites(chroms, primer, maxMM = 2, strict3 = 4, cap = 4e6) {
    const p = String(primer || '').toUpperCase().replace(/\s/g, '');
    if (!/^[ACGT]+$/.test(p)) throw new Error('primer must contain only A, C, G, T');
    if (!Number.isInteger(maxMM) || maxMM < 0 || maxMM > 4) throw new Error('mismatches must be a whole number from 0 to 4');
    const L = p.length, k = Math.floor(L / (maxMM + 1));
    if (k < 4) throw new Error(`primer of ${L} nt is too short to search with ${maxMM} mismatches (it needs at least ${4 * (maxMM + 1)} nt)`);
    if (strict3 >= L) strict3 = L - 1;
    const rp = revcomp(p), out = new Map(); let checked = 0;
    for (const { name, seq } of chroms) {
      for (const strand of ['+', '-']) {
        const q = strand === '+' ? p : rp;                     // what the genome (+ strand) must look like
        for (let c = 0; c <= maxMM; c++) {
          const o = c * k, chunk = q.slice(o, o + k);
          let j = seq.indexOf(chunk);
          while (j !== -1) {
            if (++checked > cap) throw new Error('too many candidate sites: lower the number of mismatches or use a longer primer');
            const st = j - o;
            if (st >= 0 && st + L <= seq.length) {
              let mm = 0; const pos = [];
              for (let i = 0; i < L; i++) if (seq[st + i] !== q[i]) { mm++; pos.push(strand === '+' ? i : L - 1 - i); if (mm > maxMM) break; }
              if (mm <= maxMM) {
                const bad3 = pos.some(i => i >= L - strict3);   // positions are in primer coordinates, 3' end = high index
                if (!bad3) { const key = name + ':' + st + strand; if (!out.has(key)) out.set(key, { chrom: name, start: st + 1, end: st + L, strand, mm, mmPos: pos.sort((a, b) => a - b) }); }
              }
            }
            j = seq.indexOf(chunk, j + 1);
          }
        }
      }
    }
    return [...out.values()].sort((a, b) => a.mm - b.mm || (a.chrom < b.chrom ? -1 : a.chrom > b.chrom ? 1 : a.start - b.start));
  }
  function insilicoPcr(chroms, fwd, rev, o = {}) {
    const maxMM = o.maxMM ?? 2, maxSize = o.maxSize ?? 5000, strict3 = o.strict3 ?? 4, fT = o.fwdTail || 0, rT = o.revTail || 0;
    if (!Array.isArray(chroms) || !chroms.length) throw new Error('load a genome first (Guides tab, "Optional: genome")');
    if (!Number.isInteger(maxSize) || maxSize < 50 || maxSize > 1e6) throw new Error('maximum product size must be between 50 and 1000000 bp');
    const clean = (x, nm) => { const v = String(x || '').toUpperCase().replace(/\s/g, ''); if (!v) throw new Error(`primer ${nm} is empty`); if (!/^[ACGT]+$/.test(v)) throw new Error(`primer ${nm} has letters other than A, C, G, T`); return v; };
    const F = clean(fwd, 'fwd'), R = clean(rev, 'rev');
    if (fT < 0 || rT < 0 || fT > F.length - 8 || rT > R.length - 8) throw new Error('a 5\' tail must leave at least 8 nt of primer that anneals');
    const sf = primerSites(chroms, F.slice(fT), maxMM, strict3).map(x => ({ ...x, primer: 'fwd' })), sr = primerSites(chroms, R.slice(rT), maxMM, strict3).map(x => ({ ...x, primer: 'rev' }));
    const all = sf.concat(sr), plus = all.filter(x => x.strand === '+'), minus = all.filter(x => x.strand === '-'), prods = [];
    const byChrom = new Map(); for (const b of minus) { if (!byChrom.has(b.chrom)) byChrom.set(b.chrom, []); byChrom.get(b.chrom).push(b); }
    for (const arr of byChrom.values()) arr.sort((x, y) => x.end - y.end);
    for (const a of plus) {
      const arr = byChrom.get(a.chrom); if (!arr) continue;
      let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].end < a.start + 1) lo = m + 1; else hi = m; }
      for (let i = lo; i < arr.length; i++) {
        const b = arr[i], size = b.end - a.start + 1 + (a.primer === 'fwd' ? fT : rT) + (b.primer === 'fwd' ? fT : rT);
        if (b.end - a.start + 1 > maxSize) break;
        if (prods.length >= 20000) throw new Error('more than 20000 possible products: the primers bind in repeats, so they will not give a clean band');
        prods.push({ chrom: a.chrom, start: a.start, end: b.end, size, pair: a.primer + '+' + b.primer, mm: a.mm + b.mm, intended: a.primer !== b.primer });
      }
    }
    prods.sort((x, y) => x.mm - y.mm || x.size - y.size);
    let hit = null;
    if (o.expect) hit = prods.find(x => x.intended && x.chrom === o.expect.chrom && x.start <= o.expect.pos && x.end >= o.expect.pos) || null;
    else hit = prods.find(x => x.intended && x.mm === 0) || null;
    const extra = prods.filter(x => x !== hit);
    const verdict = !prods.length ? 'none' : !hit ? 'offtarget-only' : extra.length ? 'multiple' : 'unique';
    const say = { none: 'no product: the primers do not amplify anything in this genome with these settings', 'offtarget-only': 'the expected product is not formed, but other products are: do not use this pair',
      multiple: `${1 + extra.length} products: the expected one (${hit && hit.size} bp) plus ${extra.length} more (${extra.slice(0, 4).map(x => x.size + ' bp, ' + x.mm + ' mm').join('; ')}${extra.length > 4 ? '; ...' : ''}): expect extra bands`, unique: `a single band of ${hit && hit.size} bp (${hit && hit.mm} mismatches in total)` }[verdict];
    return { verdict, say, intended: hit, products: prods, sitesFwd: sf, sitesRev: sr, settings: { maxMM, strict3, maxSize } };
  }

  /* ---------- editable thermocycler: manufacturer ranges and a checker ----------
     Ranges are the routine-PCR tables of the manufacturers' own protocols (NEB M0491 Q5, NEB M0530 / Thermo Phusion, NEB M0480 OneTaq).
     Times that depend on length are judged per kb. "ok" = inside the range (times with 20% tolerance), "warn" = outside but possible,
     "bad" = likely to fail or give the wrong product, "impossible" = cannot be run (or makes no sense). */
  const PCR_REF = {
    q5: { name: 'Q5 High-Fidelity (NEB)', maker: 'NEB', guide: 'https://www.neb.com/protocols/2013/12/13/pcr-using-q5-high-fidelity-dna-polymerase-m0491', tm: 'https://tmcalculator.neb.com/', twoStepFrom: 72,
      init: { T: [98, 98], S: [30, 180] }, cycles: [25, 35], cyclesGenomic: [30, 35], den: { T: [98, 98], S: [5, 10] }, ann: { T: [50, 72], S: [10, 30] }, ext: { T: [72, 72], plasmid: [10, 15], genomic: [20, 30], plasmidLong: [20, 30], genomicLong: [30, 50] }, fin: { T: [72, 72], S: [120, 120] }, hold: [4, 10], defFin: [72, 120] },
    phusion: { name: 'Phusion High-Fidelity', maker: 'NEB / Thermo', guide: 'https://international.neb.com/Protocols/0001/01/01/pcr-protocol-m0530', tm: 'https://tmcalculator.neb.com/', twoStepFrom: 72, maxPerKb: 60,
      init: { T: [98, 98], S: [30, 180] }, cycles: [25, 35], cyclesGenomic: [25, 35], den: { T: [98, 98], S: [5, 10] }, ann: { T: [45, 72], S: [10, 30] }, ext: { T: [72, 72], plasmid: [15, 15], genomic: [30, 30], plasmidLong: [15, 60], genomicLong: [30, 60] /* NEB gives no >6 kb figure for Phusion; only Thermo's ceiling of 1 min/kb */ }, fin: { T: [72, 72], S: [300, 600] }, hold: [4, 10], defFin: [72, 300] },
    onetaq: { name: 'OneTaq (NEB)', maker: 'NEB', guide: 'https://international.neb.com/protocols/2012/10/11/onetaqdnapolymerasem0480', tm: 'https://tmcalculator.neb.com/', twoStepFrom: 68,
      init: { T: [94, 94], S: [30, 240] }, cycles: [25, 35], cyclesGenomic: [25, 35], den: { T: [94, 94], S: [15, 30] }, ann: { T: [45, 68], S: [15, 60] }, ext: { T: [68, 68], plasmid: [60, 60], genomic: [60, 60], plasmidLong: [60, 60], genomicLong: [60, 60] }, fin: { T: [68, 68], S: [300, 600] /* 5 min (M0480, M0509) or 10 min (Hot Start M0481) */ }, hold: [4, 10], defFin: [68, 300] }
  };
  function cyclerDefaults(lab, stage) {
    const pol = lab.plan.pol, ref = PCR_REF[pol.key] || PCR_REF.q5, colony = stage === 'ecoli' || stage === 'agro';
    return { initT: pol.denatureC, initS: colony && pol.key === 'onetaq' ? 120 : pol.initDenatureS, cycles: lab.cycles, denT: pol.denatureC, denS: pol.cycleDenatureS, annT: Math.round(lab.plan.annealC), annS: pol.annealS,
      extT: pol.extendC, extS: lab.plan.extendS, twoStep: !!lab.twoStep, finT: ref.defFin[0], finS: ref.defFin[1], holdT: 4 };
  }
  function checkCycler(cfg, ctx) {
    const ref = PCR_REF[ctx.pol]; if (!ref) throw new Error('unknown polymerase: ' + ctx.pol);
    const out = [], add = (field, level, en, es) => out.push({ field, level, en, es });
    const num = (k, lo, hi, intOnly) => { const v = cfg[k]; if (typeof v !== 'number' || !Number.isFinite(v)) { add(k, 'impossible', 'enter a number', 'escribe un número'); return false; }
      if (intOnly && !Number.isInteger(v)) { add(k, 'impossible', 'must be a whole number', 'debe ser un número entero'); return false; }
      if (v < lo || v > hi) { add(k, 'impossible', `must be between ${lo} and ${hi}`, `debe estar entre ${lo} y ${hi}`); return false; } return true; };
    const T = ['initT', 'denT', 'annT', 'extT', 'finT'], S = ['initS', 'denS', 'annS', 'extS'];
    let valid = true;
    for (const k of T) { if (k === 'annT' && cfg.twoStep) continue; valid = num(k, 4, 105) && valid; }
    for (const k of S) { if (k === 'annS' && cfg.twoStep) continue; valid = num(k, 1, 3600) && valid; }
    valid = num('finS', 0, 7200) && valid; valid = num('holdT', 0, 40) && valid; valid = num('cycles', 1, 60, true) && valid;
    if (!valid) return { items: out, level: 'impossible', totalMin: NaN, ref };
    const rng = (lo, hi, v, soft) => v >= lo && v <= hi ? 'ok' : (v < lo ? lo - v : v - hi) <= soft ? 'warn' : 'bad';
    const tim = (lo, hi, v) => v >= lo * 0.8 && v <= hi * 1.2 ? 'ok' : v >= lo * 0.5 && v <= hi * 2 ? 'warn' : 'bad';
    const fmt = r => r[0] === r[1] ? r[0] : r[0] + '-' + r[1];
    const judgeT = (k, r, soft, what, whatEs) => { const lv = rng(r[0], r[1], cfg[k], soft); if (lv !== 'ok') add(k, lv, `${ref.maker}: ${fmt(r)} °C for ${what}${lv === 'bad' ? ': too far, expect a poor or failed reaction' : ''}`, `${ref.maker}: ${fmt(r)} °C para ${whatEs}${lv === 'bad' ? ': demasiado lejos, esperable que falle o salga mal' : ''}`); };
    const judgeS = (k, r, what, whatEs) => { const lv = tim(r[0], r[1], cfg[k]); if (lv !== 'ok') add(k, lv, `${ref.maker}: ${fmt(r)} s for ${what}${lv === 'bad' ? (cfg[k] < r[0] ? ': far too short' : ': far too long') : ''}`, `${ref.maker}: ${fmt(r)} s para ${whatEs}${lv === 'bad' ? (cfg[k] < r[0] ? ': muchísimo más corto' : ': muchísimo más largo') : ''}`); };
    judgeT('initT', ref.init.T, 4, 'the initial denaturation', 'la desnaturalización inicial'); judgeS('initS', ref.init.S, 'the initial denaturation', 'la desnaturalización inicial');
    const cr = ctx.template === 'genomic' ? ref.cyclesGenomic : ref.cycles, cl = cfg.cycles >= cr[0] && cfg.cycles <= cr[1] ? 'ok' : cfg.cycles >= 20 && cfg.cycles <= 40 ? 'warn' : 'bad';
    if (cl !== 'ok') add('cycles', cl, `${ref.maker}: ${cr[0]}-${cr[1]} cycles${ctx.template === 'genomic' ? ' for genomic templates' : ''}${cl === 'bad' ? (cfg.cycles < cr[0] ? ': too few, little or no product' : ': too many, smears, extra bands and errors') : ''}`, `${ref.maker}: ${cr[0]}-${cr[1]} ciclos${ctx.template === 'genomic' ? ' con molde genómico' : ''}${cl === 'bad' ? (cfg.cycles < cr[0] ? ': muy pocos, poco o ningún producto' : ': demasiados, mancha, bandas extra y errores') : ''}`);
    if (ctx.stage === 'ecoli' || ctx.stage === 'agro') {
      const w = ctx.stage === 'agro' ? 'Agrobacterium' : 'E. coli';
      if (ctx.pol === 'onetaq') { if (cfg.initS < 120) add('initS', 'warn', `NEB: for colony PCR use 2-5 min at 94 °C at the start to lyse the cells (${w} colony)`, `NEB: en PCR de colonia usa 2-5 min a 94 °C al principio para lisar las células (colonia de ${w})`); else if (cfg.initS > 300) add('initS', 'warn', 'NEB: 2-5 min is recommended for lysing colonies', 'NEB: se recomiendan 2-5 min para lisar colonias'); }
      else add('initS', 'warn', `colony PCR with ${ref.name}: not covered by the manufacturer table used here; NEB documents colony PCR with OneTaq (2-5 min initial step to lyse cells)`, `PCR de colonia con ${ref.name}: no está en la tabla del fabricante usada aquí; NEB documenta la PCR de colonia con OneTaq (2-5 min iniciales para lisar las células)`);
    }
    judgeT('denT', ref.den.T, 4, 'denaturation in the cycles', 'la desnaturalización de los ciclos'); judgeS('denS', ref.den.S, 'denaturation in the cycles', 'la desnaturalización de los ciclos');
    if (cfg.denS > 60) add('denS', 'bad', 'denaturation over 60 s per cycle inactivates the polymerase', 'desnaturalizar más de 60 s por ciclo inactiva la polimerasa');
    if (!cfg.twoStep) {
      judgeT('annT', ref.ann.T, 3, 'annealing', 'el anillamiento'); judgeS('annS', ref.ann.S, 'annealing', 'el anillamiento');
      if (ctx.annealC != null) { const d = cfg.annT - ctx.annealC, a = Math.abs(d), lv = a <= 3 ? 'ok' : a <= 6 ? 'warn' : 'bad';
        if (lv !== 'ok') add('annT', lv, `your primers suggest about ${ctx.annealC.toFixed(0)} °C (heuristic): ${d > 0 ? 'higher, the primers may not bind' : 'lower, extra bands are likely'}`, `tus cebadores sugieren unos ${ctx.annealC.toFixed(0)} °C (heurístico): ${d > 0 ? 'más alto, puede que los cebadores no se unan' : 'más bajo, es probable que salgan bandas extra'}`); }
    } else if (ctx.annealC != null && ctx.annealC < ref.twoStepFrom - 3) add('twoStep', 'bad', `a 2-step programme is for primers that anneal at ${ref.twoStepFrom} °C or more (${ref.maker}); yours suggest about ${ctx.annealC.toFixed(0)} °C, so they would not bind at ${cfg.extT} °C`, `un programa de 2 pasos es para cebadores que anillan a ${ref.twoStepFrom} °C o más (${ref.maker}); los tuyos sugieren unos ${ctx.annealC.toFixed(0)} °C, así que no se unirían a ${cfg.extT} °C`);
    judgeT('extT', ref.ext.T, 4, 'extension', 'la extensión');
    if (cfg.denT <= cfg.extT || (!cfg.twoStep && cfg.denT <= cfg.annT)) add('denT', 'impossible', 'denaturation must be hotter than annealing and extension', 'la desnaturalización debe ser más caliente que el anillamiento y la extensión');
    if (!cfg.twoStep && cfg.annT > cfg.extT + 0.001) add('annT', cfg.annT > cfg.extT + 4 ? 'bad' : 'warn', 'annealing hotter than extension: use a 2-step programme', 'anillamiento más caliente que la extensión: usa un programa de 2 pasos');
    const kb = ctx.ampBp / 1000, long = ctx.ampBp > 6000, key = (ctx.template === 'genomic' ? 'genomic' : 'plasmid') + (long ? 'Long' : ''), pk = cfg.extS / kb, er = ref.ext[key];
    const lo = Math.max(er[0] * kb, 5), hi = Math.max(er[1] * kb, 20), el = tim(lo, hi, cfg.extS); /* under 1 kb the per-kb figure is below a practical minimum, so a floor of 5-20 s applies */
    if (el !== 'ok') add('extS', el, `${ref.maker}: ${fmt(er)} s per kb for this template (you have ${pk.toFixed(0)} s/kb for ${ctx.ampBp} bp)${el === 'bad' ? (cfg.extS < lo ? ': the polymerase will not finish the product' : ': far too long, more non-specific product') : ''}`, `${ref.maker}: ${fmt(er)} s por kb con este molde (tienes ${pk.toFixed(0)} s/kb para ${ctx.ampBp} pb)${el === 'bad' ? (cfg.extS < lo ? ': la polimerasa no llegará a terminar el producto' : ': muchísimo más largo, más producto inespecífico') : ''}`);
    if (ref.maxPerKb && pk > ref.maxPerKb) add('extS', 'bad', `do not exceed ${ref.maxPerKb} s per kb (Thermo, Phusion)`, `no superes ${ref.maxPerKb} s por kb (Thermo, Phusion)`);
    if (cfg.extS < 5) add('extS', 'bad', 'extension under 5 s is too short for any product', 'una extensión de menos de 5 s es demasiado corta para cualquier producto');
    judgeT('finT', ref.fin.T, 4, 'the final extension', 'la extensión final');
    if (cfg.finS === 0) add('finS', 'warn', 'no final extension: ends may be incomplete (fine for a genotyping gel, not for cloning)', 'sin extensión final: los extremos pueden quedar incompletos (vale para un gel de genotipado, no para clonar)');
    else { const lv = tim(ref.fin.S[0], ref.fin.S[1], cfg.finS); if (lv !== 'ok') add('finS', lv === 'bad' && cfg.finS > ref.fin.S[1] ? 'warn' : lv, `${ref.maker}: ${fmt(ref.fin.S)} s for the final extension`, `${ref.maker}: ${fmt(ref.fin.S)} s para la extensión final`); }
    if (cfg.holdT > ref.hold[1]) add('holdT', cfg.holdT > 25 ? 'bad' : 'warn', `${ref.maker}: hold at ${fmt(ref.hold)} °C`, `${ref.maker}: mantener a ${fmt(ref.hold)} °C`);
    const rank = { ok: 0, warn: 1, bad: 2, impossible: 3 }, level = out.reduce((a, x) => rank[x.level] > rank[a] ? x.level : a, 'ok');
    return { items: out, level, totalMin: cyclerSeconds(cfg) / 60, ref };
  }
  function cyclerSeconds(c) { return c.initS + c.cycles * (c.denS + (c.twoStep ? 0 : c.annS) + c.extS) + c.finS; }
  function cyclerSteps(c) {
    const en = [`Initial denaturation: ${c.initT} °C, ${c.initS} s`, `${c.cycles} cycles of:`, `   denature ${c.denT} °C, ${c.denS} s`], es = [`Desnaturalización inicial: ${c.initT} °C, ${c.initS} s`, `${c.cycles} ciclos de:`, `   desnaturalizar ${c.denT} °C, ${c.denS} s`];
    if (!c.twoStep) { en.push(`   anneal   ${c.annT} °C, ${c.annS} s`); es.push(`   anillar    ${c.annT} °C, ${c.annS} s`); }
    en.push(`   extend   ${c.extT} °C, ${c.extS} s`); es.push(`   extender   ${c.extT} °C, ${c.extS} s`);
    en.push(`Final extension: ${c.finT} °C, ${c.finS} s`, `Hold: ${c.holdT} °C`); es.push(`Extensión final: ${c.finT} °C, ${c.finS} s`, `Mantener: ${c.holdT} °C`);
    return { en, es };
  }

  /* ---------- gene lookup by name (Ensembl REST; works only where the browser may call rest.ensembl.org) ---------- */
  const ENSEMBL = 'https://rest.ensembl.org';
  const PLANT_SPECIES = ['arabidopsis_thaliana', 'oryza_sativa', 'solanum_lycopersicum', 'zea_mays', 'glycine_max', 'hordeum_vulgare', 'triticum_aestivum', 'brassica_napus'];
  const isAgi = q => /^AT[1-5CM]G\d{5}(\.\d+)?$/i.test(q);
  async function ensemblJson(fetchFn, url) {
    let r;
    try { r = await fetchFn(url, { headers: { 'Content-Type': 'application/json' } }); }
    catch (e) { const err = new Error('network'); err.code = 'NETWORK'; err.detail = String(e && e.message || e); throw err; }
    if (!r.ok) { let msg = 'HTTP ' + r.status; try { const j = await r.json(); if (j && j.error) msg = j.error; } catch (e) { } const err = new Error(msg); err.code = r.status === 400 || r.status === 404 ? 'NOTFOUND' : 'HTTP'; err.status = r.status; throw err; }
    return r.json();
  }
  // Turn an Ensembl gene record (lookup ... expand=1) + the fetched region into a model in sequence coordinates (0-based, gene orientation)
  function transcriptModel(gene, tr, rs, re) {
    const strand = gene.strand >= 0 ? 1 : -1, idx = x => (strand > 0 ? x - rs : re - x);
    const seg = (a, b) => { const i = idx(a), j = idx(b); return [Math.min(i, j), Math.max(i, j) + 1]; };
    const exons = (tr.Exon || []).map(e => seg(e.start, e.end)).sort((a, b) => a[0] - b[0]);
    let cds = [];
    if (tr.Translation && tr.Translation.start != null) {
      const [c0, c1] = seg(tr.Translation.start, tr.Translation.end);
      cds = exons.map(([a, b]) => [Math.max(a, c0), Math.min(b, c1)]).filter(([a, b]) => b > a);
    }
    const cdsLen = cds.reduce((s, [a, b]) => s + b - a, 0);
    return { id: tr.id, canonical: !!tr.is_canonical, biotype: tr.biotype || '', exons, cds, cdsLen, aa: Math.floor(cdsLen / 3) - (cdsLen % 3 === 0 ? 1 : 0) };
  }
  function geneModel(gene, rs, re) {
    const trs = (gene.Transcript || []).map(t => transcriptModel(gene, t, rs, re));
    trs.sort((a, b) => (b.canonical - a.canonical) || (b.cdsLen - a.cdsLen));
    return trs;
  }
  /* Bacterial genomes served by Ensembl Bacteria through the same REST server. The species name Ensembl uses for the strain is
     "<genus>_<species>_str_<strain>_gca_<accession digits>" (seen in the Ensembl Bacteria address of E. coli K-12 MG1655).
     Only that one is confirmed; the others are candidates tried in order, after the name Ensembl reports for the chromosome's INSDC accession
     (Ensembl itself says bacterial names can change between releases and that the assembly accession is the stable identifier). */
  const BACTERIA = {
    escherichia_coli_k12: { label: 'Escherichia coli K-12 MG1655', short: 'E. coli', gca: 'GCA_000005845', acc: 'U00096', taxid: 511145, example: 'lacZ', names: ['escherichia_coli_str_k_12_substr_mg1655_gca_000005845', 'escherichia_coli_str_k_12_substr_mg1655'] },
    agrobacterium_c58: { label: 'Agrobacterium fabrum (tumefaciens) C58', short: 'Agrobacterium', gca: 'GCA_000092025', acc: 'AE007869', taxid: 176299, example: 'virD2', names: ['agrobacterium_fabrum_str_c58_gca_000092025', 'agrobacterium_tumefaciens_str_c58_gca_000092025', 'agrobacterium_tumefaciens_str_c58', 'agrobacterium_fabrum_str_c58'] }
  };
  const BACTERIA_ALIASES = { ecoli: 'escherichia_coli_k12', 'e. coli': 'escherichia_coli_k12', 'e.coli': 'escherichia_coli_k12', escherichia_coli: 'escherichia_coli_k12', agro: 'agrobacterium_c58', agrobacterium: 'agrobacterium_c58', agrobacterium_tumefaciens: 'agrobacterium_c58', agrobacterium_fabrum: 'agrobacterium_c58', 'a. tumefaciens': 'agrobacterium_c58' };
  const bacteriaKey = sp => { const k = String(sp || '').trim().toLowerCase(); return BACTERIA[k] ? k : (BACTERIA_ALIASES[k] || null); };
  const isBacterialName = sp => /_gca_\d+$/.test(String(sp || '')) || /^(escherichia|agrobacterium|rhizobium)_/.test(String(sp || ''));
  async function fetchGene(query, species = 'arabidopsis_thaliana', flank = 500, fetchFn = (typeof fetch === 'function' ? fetch : null)) {
    if (!fetchFn) throw Object.assign(new Error('no fetch'), { code: 'NETWORK' });
    let q = String(query || '').trim(); if (!q) throw Object.assign(new Error('empty'), { code: 'EMPTY' });
    const bkey = bacteriaKey(species), spIn = bkey ? bkey : String(species || '').trim().toLowerCase();
    if (!/^[A-Za-z0-9_.\-]+$/.test(q) || !/^[a-z0-9_]+$/.test(spIn)) throw Object.assign(new Error('bad characters'), { code: 'EMPTY' });
    // species names to try: for a known bacterium, what Ensembl reports for its assembly accession first, then the candidates
    let cands = [spIn];
    if (bkey) {
      cands = BACTERIA[bkey].names.slice();
      // documented endpoint GET info/genomes/accession/:accession (INSDC accession of the main chromosome); may answer one genome or a list
      try { let info = await ensemblJson(fetchFn, `${ENSEMBL}/info/genomes/accession/${BACTERIA[bkey].acc}?content-type=application/json`);
        if (Array.isArray(info)) info = info.find(x => String(x.assembly_accession || '').startsWith(BACTERIA[bkey].gca)) || null;
        const nm = info && (info.name || info.species || info.url_name); if (nm && /^[a-z0-9_]+$/.test(String(nm).toLowerCase())) cands.unshift(String(nm).toLowerCase()); } catch (e) { if (e.code === 'NETWORK') throw e; }
      cands = [...new Set(cands)];
    }
    let gene = null, usedSp = null, tried = [];
    for (const sp of cands) {
      const byId = async id => ensemblJson(fetchFn, `${ENSEMBL}/lookup/id/${encodeURIComponent(id)}?expand=1;content-type=application/json`);
      const bySymbol = async x => ensemblJson(fetchFn, `${ENSEMBL}/lookup/symbol/${sp}/${encodeURIComponent(x)}?expand=1;content-type=application/json`);
      const order = isAgi(q) ? [() => byId(q.split('.')[0].toUpperCase())] : (/\d/.test(q) && q.length >= 7 ? [() => byId(q), () => bySymbol(q)] : [() => bySymbol(q), () => byId(q)]);
      for (const f of order) { try { const g = await f(); if (g && g.object_type === 'Gene' && (!bkey || cands.includes(g.species))) { gene = g; break; } } catch (e) { if (e.code === 'NETWORK') throw e; tried.push(e.message); } }
      if (gene) { usedSp = gene.species || sp; break; }
    }
    if (!gene) { const err = Object.assign(new Error(tried[0] || 'not found'), { code: 'NOTFOUND' }); if (bkey) err.speciesTried = cands; throw err; }
    const rs = Math.max(1, gene.start - flank), re = gene.end + flank, strand = gene.strand >= 0 ? 1 : -1;
    const url = `${ENSEMBL}/sequence/region/${usedSp}/${gene.seq_region_name}:${rs}..${re}:${strand}?content-type=text/plain`;
    let r; try { r = await fetchFn(url, { headers: { 'Content-Type': 'text/plain' } }); } catch (e) { throw Object.assign(new Error('network'), { code: 'NETWORK', detail: String(e && e.message || e) }); }
    if (!r.ok) throw Object.assign(new Error('sequence HTTP ' + r.status), { code: 'HTTP', status: r.status });
    const seq = (await r.text()).replace(/[^A-Za-z]/g, '').toUpperCase();
    if (!/^[ACGTN]+$/.test(seq) || seq.length < 50) throw Object.assign(new Error('unexpected sequence'), { code: 'HTTP' });
    const bacterial = !!bkey || isBacterialName(usedSp);
    return { gene: { id: gene.id, name: gene.display_name || gene.id, description: (gene.description || '').replace(/\s*\[Source:.*$/, ''), chr: gene.seq_region_name, start: gene.start, end: gene.end, strand, species: usedSp, site: bacterial ? 'bacteria' : 'plants', organism: bkey ? BACTERIA[bkey].label : null },
      seq, rs, re, flank: gene.start - rs, transcripts: geneModel(gene, rs, re) };
  }
  // Where is a cut (index of the base after the cut) relative to the gene model?
  function locateCut(cut, tr) {
    if (!tr) return { kind: 'unknown' };
    const near = (b) => Math.abs(cut - b);
    let acc = 0;
    for (const [a, b] of tr.cds) {
      if (cut > a && cut < b) { const off = acc + cut - a, codon = Math.floor(off / 3) + 1, phase = off % 3; const edge = Math.min(near(a), near(b));
        return { kind: 'cds', nt: off, cdsLen: tr.cdsLen, fractionPct: 100 * off / tr.cdsLen, codon, phase, aa: tr.aa, edge, exon: tr.exons.findIndex(([x, y]) => cut > x && cut < y) + 1, nExons: tr.exons.length }; }
      acc += b - a;
    }
    const ex = tr.exons.findIndex(([x, y]) => cut > x && cut < y);
    if (ex >= 0) return { kind: 'utr', exon: ex + 1, nExons: tr.exons.length };
    const edges = tr.exons.flatMap(([x, y]) => [x, y]); const d = edges.length ? Math.min(...edges.map(near)) : null;
    return { kind: 'intron', edge: d };
  }


  /* ---------- GenBank export ---------- */
  function toGenBank(o) {
    // o: {name, definition, seq, circular, features:[{type,start,end(1-based inclusive),strand,label,note}], comment}
    const seq = o.seq.toLowerCase(), n = seq.length, name = (o.name || 'construct').replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 20);
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], d = new Date();
    const date = `${String(d.getDate()).padStart(2, '0')}-${months[d.getMonth()]}-${d.getFullYear()}`;
    let s = `LOCUS       ${name.padEnd(20)} ${String(n).padStart(7)} bp    DNA     ${o.circular === false ? 'linear  ' : 'circular'} SYN ${date}\n`;
    s += `DEFINITION  ${o.definition || 'Simulated construct.'}\nACCESSION   .\nVERSION     .\nKEYWORDS    .\nSOURCE      synthetic construct\n  ORGANISM  synthetic construct\n            other sequences; artificial sequences.\n`;
    const cm = (o.comment ? o.comment + '\n' : '') + `Made with Kerf v${VERSION} (${PROVENANCE.repo}), (c) ${PROVENANCE.year} ${PROVENANCE.author}.`;
    for (const [i, l] of cm.split('\n').entries()) s += (i ? '            ' : 'COMMENT     ') + l + '\n';
    s += 'FEATURES             Location/Qualifiers\n';
    const q = (k, v) => `                     /${k}="${String(v).replace(/"/g, "'")}"\n`;
    s += `     ${'source'.padEnd(16)}1..${n}\n` + q('organism', 'synthetic construct') + q('mol_type', 'other DNA');
    for (const f of o.features || []) {
      const loc = f.strand < 0 ? `complement(${f.start}..${f.end})` : `${f.start}..${f.end}`;
      s += `     ${f.type.padEnd(16)}${loc}\n` + q('label', f.label) + (f.note ? q('note', f.note) : '');
    }
    s += 'ORIGIN\n';
    for (let i = 0; i < n; i += 60) {
      const chunk = seq.slice(i, i + 60).match(/.{1,10}/g).join(' ');
      s += String(i + 1).padStart(9) + ' ' + chunk + '\n';
    }
    return s + '//\n';
  }
  // Annotated Golden Gate product (backbone features are unknown for a bare FASTA: only what kerf knows is annotated)
  function cloneGenBank(vec, enzyme, body, opts = {}) {
    const sim = simulateGG(vec, enzyme, body), bb = sim.backbone.length, L = sim.left, R = sim.right, label = opts.label || 'insert';
    const feats = [{ type: 'misc_feature', start: 1, end: 4, strand: 1, label: 'overhang ' + R, note: 'right-hand Golden Gate junction (first 4 nt of the backbone piece)' },
      { type: 'misc_feature', start: bb + 1, end: bb + L.length, strand: 1, label: 'overhang ' + L, note: 'left-hand Golden Gate junction' },
      { type: 'misc_feature', start: bb + L.length + 1, end: sim.productBp, strand: 1, label, note: opts.note || 'inserted sequence (between the overhangs)' }];
    for (const p of opts.primers || []) for (const b of bindingSites(sim.product, p.seq, 15)) feats.push({ type: 'primer_bind', start: b.start + 1, end: b.end, strand: b.strand === '+' ? 1 : -1, label: p.name });
    const empty = typeIISDigest(vec, enzyme).sites, now = typeIISDigest(sim.product, enzyme).sites;
    return { text: toGenBank({ name: opts.name || 'kerf_clone', definition: `Simulated ${enzyme} Golden Gate clone: ${label} in ${opts.vectorName || 'vector'}.`, seq: sim.product, circular: true, features: feats,
      comment: `Generated by kerf (simulation, not sequenced).\nBackbone: ${opts.vectorName || 'user vector'} (${vec.length} bp), ${enzyme} sites ${empty} before, ${now} after.\nBackbone features are not annotated: copy them from your own map.\nThe sequence starts at the first base of the backbone piece after the right-hand junction.` }), sim };
  }

  /* ---------- locus map ---------- */
  function locusSvg(o) {
    // o: {len, offset1, guides:[{start,end,strand,tier,label}], cut, primers:[{start,end,strand}], amplicon:[s,e], enzymes:[{name,pos}], cds:[s,e]} all in ctx 0-based indices
    const W = 760, left = 14, right = 14, pw = W - left - right, len = o.len, X = i => left + pw * i / len;
    const color = { recommended: 'var(--good)', usable: 'var(--warn)', avoid: 'var(--bad)' };
    let rows = 0, s = '';
    const axisY = 96;
    s += `<line x1="${left}" x2="${W - right}" y1="${axisY}" y2="${axisY}" stroke="var(--ink)" stroke-width="2"/>`;
    const step = len > 4000 ? 1000 : len > 1500 ? 250 : len > 600 ? 100 : 50;
    for (let p = 0; p <= len; p += step) s += `<line x1="${X(p)}" x2="${X(p)}" y1="${axisY}" y2="${axisY + 5}" stroke="var(--muted)"/><text x="${X(p)}" y="${axisY + 17}" text-anchor="middle" font-size="10" fill="var(--muted)">${(o.offset1 || 1) + p - 1}</text>`;
    for (const [a, b, isCds] of o.exons || []) s += `<rect x="${X(a)}" y="${axisY - (isCds ? 7 : 4)}" width="${Math.max(1.5, X(b) - X(a))}" height="${isCds ? 14 : 8}" rx="2" fill="var(--accent)" opacity="${isCds ? .55 : .3}"><title>${isCds ? 'CDS' : 'UTR'}</title></rect>`;
    if (o.cds) s += `<rect x="${X(o.cds[0])}" y="${axisY - 6}" width="${Math.max(2, X(o.cds[1]) - X(o.cds[0]))}" height="12" rx="3" fill="var(--accent)" opacity=".28"><title>CDS</title></rect>`;
    if (o.amplicon) s += `<rect x="${X(o.amplicon[0])}" y="${axisY + 26}" width="${Math.max(2, X(o.amplicon[1]) - X(o.amplicon[0]))}" height="8" rx="4" fill="var(--accent)" opacity=".35"><title>amplicon ${o.amplicon[1] - o.amplicon[0]} bp</title></rect>`;
    for (const p of o.primers || []) { const a = X(p.start), b = X(p.end), y = axisY + 30; s += p.strand === '+' ? `<path d="M${a},${y - 6} L${b},${y} L${a},${y + 6} Z" fill="var(--ink)"><title>fwd primer</title></path>` : `<path d="M${b},${y - 6} L${a},${y} L${b},${y + 6} Z" fill="var(--ink)"><title>rev primer</title></path>`; }
    const lanes = { '+': [], '-': [] }; const gs = (o.guides || []).slice().sort((a, b) => a.start - b.start);
    for (const g of gs) {
      const L = lanes[g.strand]; let lane = L.findIndex(e => e < g.start - 4); if (lane < 0) { lane = L.length; L.push(0); } L[lane] = g.end;
      const a = X(g.start), b = X(g.end), c = color[g.tier] || 'var(--muted)', y = g.strand === '+' ? axisY - 16 - 11 * Math.min(lane, 5) : axisY + 62 + 11 * Math.min(lane, 5);
      s += `<g class="guide" data-id="${g.id || ''}"><path d="${g.strand === '+' ? `M${a},${y - 4} L${b - 4},${y - 4} L${b},${y} L${b - 4},${y + 4} L${a},${y + 4} Z` : `M${b},${y - 4} L${a + 4},${y - 4} L${a},${y} L${a + 4},${y + 4} L${b},${y + 4} Z`}" fill="${c}" opacity=".9"><title>${g.label || ''}</title></path></g>`;
    }
    const extra = Math.min(lanes['-'].length, 6) * 11;
    for (const e of o.enzymes || []) s += `<text x="${X(e.pos)}" y="${axisY + 46}" text-anchor="middle" font-size="9.5" fill="var(--accent)">${e.name}</text>`;
    if (o.cut != null) s += `<line x1="${X(o.cut)}" x2="${X(o.cut)}" y1="14" y2="${axisY + 8}" stroke="var(--bad)" stroke-width="1.6" stroke-dasharray="4 3"/><text x="${X(o.cut)}" y="10" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--bad)">✂ cut</text>`;
    return `<svg viewBox="0 0 ${W} ${axisY + 74 + extra}" class="locus" role="img" aria-label="locus map">${s}</svg>`;
  }

  return { VERSION, PROVENANCE, revcomp, gcFraction, parseFasta, cleanSequence, hasHairpin, designScore, findGuides, locus, WEIGHTS, mitSiteScore, specificity, scanGenome, summarise,
    classify, explain, sortKey, cmpArr, TIER_ORDER, ENZYMES, findSites, fragments, spanningEnzymes, cutAfter, cutIndex, PRESETS, designOligos, TYPE_IIS, scanSlot, slotOk,
    vectorFromSequence, tmNN, POLYMERASES, analysePrimer, planPcr, designPrimers, designPrimersAround, occurrences, primerHits, digestOptions, gelSvg, buildAssay, collectGuides, rankRows,
    GG, ggProgram, pmolOf, ngOf, ggCalc, internalSites, ggPrimers, slotGeometry, simulateGG, pcrProducts, colonyPcr, digestSizes, deletionPlan, knockinPlan, ADVICE, cdsInfo,
    toGenBank, cloneGenBank, ENSEMBL, PLANT_SPECIES, BACTERIA, bacteriaKey, isAgi, transcriptModel, geneModel, fetchGene, locateCut, typeIISDigest, gelLanesSvg, LADDER, LADDERS, GEL_RES, gelPos, gelLayout, gelMarkerSvg, bracket, PCR_REF, cyclerDefaults, checkCycler, cyclerSeconds, cyclerSteps, primerSites, insilicoPcr, sheetToHtml, sheetToMd, emptyStore, normaliseStore, parseBackup, mergeStores, addReport, newId, suggestGel, gelLanesText, protocolSheet, multiplexPrimers, multiplexPlan, multiplexMapSvg, MX, parseInventory, bindingSites, matchInventory, UNIVERSAL, copiesOf, cycleAdvice, gcAdvice, gradientRange, pcrLab, thermalSvg, locusSvg };
});
