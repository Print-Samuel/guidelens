//@@LANG_TABS
/* ---------- language, theme, router ---------- */
const T = (en, es) => (lang === 'es' ? es : en);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage not available in this viewer */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { } }
};
const ES_FIX = [
  [/possible hairpin \(4-bp stem\) in the annealing part \(heuristic\)/, 'posible horquilla (tallo de 4 pb) en la parte que hibrida (heurístico)'],
  [/Tm ([\d.]+) C is outside NEB's 50-72 C/, 'Tm $1 °C fuera del rango 50–72 °C de NEB'],
  [/length (\d+) nt is outside NEB's 20-40 nt/, 'longitud de $1 nt fuera de 20–40 nt (NEB)'],
  [/GC (\d+)% is outside 40-60%/, 'GC $1% fuera de 40–60%'],
  [/primer Tms differ by ([\d.]+) C \(NEB: within 5 C\)/, 'las Tm de los cebadores difieren en $1 °C (NEB: dentro de 5 °C)'],
  [/annealing Tm differ by ([\d.]+) °C/, 'las Tm de hibridación difieren en $1 °C'],
  [/the insert contains (\d+) (\w+) site\(s\) at ([^:]+): it would be cut during assembly\. Change the enzyme or mutate the site silently\./, 'el inserto contiene $1 sitio(s) de $2 en $3: se cortaría durante el ensamblaje. Cambia de enzima o muta el sitio de forma silenciosa.'],
  [/an overhang is palindromic: it can ligate to itself.*$/, 'un extremo es palindrómico: puede ligarse consigo mismo (las herramientas de fidelidad de NEB ayudan a elegir mejores).'],
  [/both overhangs are identical/, 'los dos extremos son idénticos'],
  [/very short insert:.*$/, 'inserto muy corto: trabaja en términos molares (p. ej. oligos hibridados a ~2x el vector en fmol) y revisa tu protocolo'],
  [/the two cuts are very close:.*$/, 'los dos cortes están muy cerca: la parte eliminada es diminuta y un gel normal no la mostrará. Usa guías más separadas o secuencia el amplicón.'],
  [/deletions above about 3 kb will not amplify.*$/, 'deleciones de más de ~3 kb no amplificarán el alelo silvestre con una extensión corta: usa dos PCR (una con los cebadores externos y otra con un cebador interno).'],
  [/arms below 20 nt are unlikely to work/, 'brazos de menos de 20 nt probablemente no funcionen'],
  [/with only (.+) template copies even 35 cycles may not be enough: use more template, or a nested \/ second round PCR/, 'con solo $1 copias de molde puede que ni 35 ciclos basten: usa más molde o una PCR anidada'],
  [/annealing capped at the extension temperature \((\d+) C\): consider a two-step programme/, 'anillamiento limitado a la temperatura de extensión ($1 °C): considera un programa en dos pasos']
];
const tx = s => (lang === 'es' ? ES_FIX.reduce((a, [r, t]) => a.replace(r, t), s) : s);
const warnList = ws => ws.length ? `<div class="note">${ws.map(w => '⚠ ' + esc(tx(w))).join('<br>')}</div>` : '';
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 1600); }
function copyText(text) { try { navigator.clipboard.writeText(text).then(() => toast(T('Copied', 'Copiado')), () => toast(T('Select and copy by hand', 'Selecciona y copia a mano'))); } catch (e) { toast(T('Select and copy by hand', 'Selecciona y copia a mano')); } }
function setLang(l) {
  lang = l; document.documentElement.lang = l; store.set('gl_lang', l);
  $('l-en').classList.toggle('on', l === 'en'); $('l-es').classList.toggle('on', l === 'es');
  document.querySelectorAll('[data-en]').forEach(el => { el.innerHTML = el.getAttribute('data-' + l); });
  document.querySelectorAll('option[data-en]').forEach(el => { el.textContent = el.getAttribute('data-' + l); });
  if (typeof renderRoute === 'function') { renderRoute(); refreshInsert(); refreshPrimers(); renderUniversal(); }
  startCounters(true);
}
$('l-en').onclick = () => setLang('en'); $('l-es').onclick = () => setLang('es');
function setTheme(t) { document.documentElement.setAttribute('data-theme', t); store.set('gl_theme', t); }
$('theme').onclick = () => { const cur = document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light'); setTheme(cur === 'dark' ? 'light' : 'dark'); };
const VIEWS = ['home', 'guides', 'insert', 'primers', 'pcr', 'route', 'about'];
function go(v) {
  VIEWS.forEach(u => $('view-' + u).classList.toggle('on', u === v));
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  if (v === 'insert') refreshInsert(); if (v === 'primers') refreshPrimers(); if (v === 'route') renderRoute();
  window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(observeReveal, 60); startCounters();
}
document.querySelectorAll('[data-view],[data-go]').forEach(el => el.onclick = () => go(el.dataset.view || el.dataset.go));
$('logo').onclick = () => go('home');
let revealObs = null;
function observeReveal() {
  const els = document.querySelectorAll('.view.on .reveal:not(.in)');
  if (!('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('in')); return; }
  revealObs = revealObs || new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); revealObs.unobserve(e.target); } }), { threshold: .12 });
  els.forEach(e => revealObs.observe(e));
}
function startCounters(force) {
  document.querySelectorAll('.view.on [data-count]').forEach(el => {
    const to = +el.dataset.count; if (el.dataset.done && !force) return; el.dataset.done = 1; let k = 0;
    const tick = () => { k++; el.textContent = Math.round(to * Math.min(1, k / 24)); if (k < 24) requestAnimationFrame(tick); }; tick();
  });
}
document.addEventListener('mousemove', e => {
  if (!$('view-home').classList.contains('on')) return; const x = e.clientX / innerWidth - .5, y = e.clientY / innerHeight - .5;
  document.querySelectorAll('.blob').forEach(b => { const d = +b.dataset.depth || 10; b.style.transform = `translate(${x * d * 3}px,${y * d * 3}px)`; });
});
function buildHelix() {
  const W = 520, H = 330, N = 120, rungs = 16; let p1 = '', p2 = '', r = '';
  const X = i => 20 + i * (W - 40) / N, A = i => i / N * Math.PI * 4;
  for (let i = 0; i <= N; i++) { p1 += (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + (H / 2 + 72 * Math.sin(A(i))).toFixed(1) + ' '; p2 += (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + (H / 2 - 72 * Math.sin(A(i))).toFixed(1) + ' '; }
  for (let k = 1; k < rungs; k++) { const i = k * N / rungs, y = 72 * Math.sin(A(i)); r += `<line class="rung" style="animation-delay:${(0.9 + k * 0.07).toFixed(2)}s" x1="${X(i).toFixed(1)}" x2="${X(i).toFixed(1)}" y1="${(H / 2 + y).toFixed(1)}" y2="${(H / 2 - y).toFixed(1)}" stroke="var(--sun)" stroke-width="3" stroke-linecap="round"/>`; }
  const cx = X(N * 0.56);
  $('helix').innerHTML = `<svg class="helix" viewBox="0 0 ${W} ${H}" role="img" aria-label="DNA with a Cas9 cut"><path class="strand" pathLength="1" d="${p1}" fill="none" stroke="var(--accent)" stroke-width="6" stroke-linecap="round"/><path class="strand" pathLength="1" style="animation-delay:.3s" d="${p2}" fill="none" stroke="var(--clay)" stroke-width="6" stroke-linecap="round"/>${r}` +
    `<line class="glow" x1="${cx}" x2="${cx}" y1="30" y2="${H - 30}" stroke="var(--bad)" stroke-width="2" stroke-dasharray="5 5"/><g class="scissors"><text x="${cx - 16}" y="32" font-size="30" fill="var(--bad)">✂</text></g>` +
    `<rect x="${cx + 12}" y="${H - 54}" width="58" height="24" rx="12" fill="var(--paper)" stroke="var(--line)"/><text x="${cx + 41}" y="${H - 38}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)">PAM NGG</text></svg>`;
}

//@@SELECT_GUIDE
/* ---------- guide detail ---------- */
const app = { sel: null, pasteVec: '' };
function ctxFor(gs) {
  gs = [].concat(gs); const g0 = gs[0];
  if (state.region && genome) { const full = genome.find(x => x.name === g0.chrom).seq, lo = Math.max(1, Math.min(...gs.map(g => g.start)) - 600), hi = Math.min(full.length, Math.max(...gs.map(g => g.end)) + 600); return { ctx: full.slice(lo - 1, hi), ctxStart: lo }; }
  return { ctx: state.records.find(x => x.name === g0.chrom).seq, ctxStart: 1 };
}
const cutLocalOf = (g, ctxStart) => GL.cutAfter(g.start, g.strand) - ctxStart + 1;
async function selectGuide(i) {
  const r = state.rows[i], g = r.g;
  document.querySelectorAll('#tbody tr').forEach(tr => tr.classList.toggle('sel', +tr.dataset.i === i));
  const d = $('detail'); d.classList.remove('hidden');
  let oligo = `<p class="small">${T('Choose a valid vector in step 2 to get oligos.', 'Elige un vector válido en el paso 2 para obtener los oligos.')}</p>`;
  if (currentVector) { try { const o = GL.designOligos(g.seq, currentVector, g.id);
    const inserted = o.inserted[0] !== g.seq[0] ? `<span class="mm">${o.inserted[0]}</span>${o.inserted.slice(1)}` : o.inserted;
    oligo = `<div class="seqline"><span class="lab">forward</span><span class="mono">5'-${o.forward}-3'</span>${copyBtn(o.forward)}</div><div class="seqline"><span class="lab">reverse</span><span class="mono">5'-${o.reverse}-3'</span>${copyBtn(o.reverse)}</div><p class="small">Vector: ${esc(currentVector.name)} · ${T('transcribed guide', 'guía transcrita')} ${inserted}</p>` + o.notes.map(n => `<div class="note">${esc(n)}</div>`).join('');
  } catch (e) { oligo = `<div class="note err">${esc(e.message)}</div>`; } }
  d.innerHTML = `<h2>${g.seq} <span class="small">${g.pam} · ${esc(GL.locus(g))}</span></h2><span class="pill ${r.tier}">${r.tier}</span> <span class="small">design ${g.designScore}${r.s ? ' · specificity ' + r.s.specificity.toFixed(0) : ''}</span>
  <div id="map" style="margin-top:10px"></div><div id="cdsbox"></div>
  <div class="detail two" style="margin-top:12px"><div class="card"><h3>${T('Oligos to order', 'Oligos para pedir')}</h3>${oligo}</div><div class="card" id="assay"><h3>${T('Genotyping assay', 'Ensayo de genotipado')}</h3><p class="small">${T('Designing primers...', 'Diseñando cebadores...')}</p></div></div>`;
  d.scrollIntoView({ behavior: 'smooth', block: 'start' });
  markDone('guide');
  await new Promise(r => setTimeout(r, 20));
  const { ctx, ctxStart } = ctxFor(g), cutLocal = cutLocalOf(g, ctxStart);
  const cdsS = +$('cds-s').value, cdsE = +$('cds-e').value;
  if (cdsS && cdsE && !state.region) {
    const ci = GL.cdsInfo(cutLocal, cdsS - 1, cdsE, $('cds-str').value);
    $('cdsbox').innerHTML = ci.inside ? `<div class="note ok">${T('The cut falls', 'El corte cae')} <b>${esc(ci.where)}</b> · nt ${ci.nt} ${T('of', 'de')} ${ci.cdsLen} (${ci.fractionPct.toFixed(0)}%) <span class="tag h">heur.</span><br><span class="small">${esc(ci.note)}</span></div>` : `<div class="note">${esc(ci.note)}</div>`;
  }
  const box = $('assay'); app.sel = { row: r, ctx, ctxStart, cutLocal, assay: null };
  const render = (pol) => {
    try {
      const a = GL.buildAssay(g, ctx, ctxStart, genome, pol), p = a.pair; app.sel.assay = a;
      let h = `<h3>${T('Genotyping assay', 'Ensayo de genotipado')}</h3><div class="actions" style="margin:0 0 8px"><label class="small" style="margin:0">${T('Polymerase', 'Polimerasa')}</label><select id="apol" style="width:auto"><option value="onetaq">OneTaq</option><option value="q5">Q5</option><option value="phusion">Phusion</option></select></div>`;
      h += `<p class="small">${T('Amplicon', 'Amplicón')} ${a.ampliconSeq.length} bp · ${T('starts at', 'empieza en')} ${a.ampliconStart1}.</p>`;
      for (const [nm, c] of [['fwd', p.fwd], ['rev', p.rev]]) h += `<div class="seqline"><span class="lab">${nm}</span><span class="mono">5'-${c.seq}-3'</span>${copyBtn(c.seq)}<span class="small">Tm ${c.tm.toFixed(1)} · GC ${(100 * c.gc).toFixed(0)}%${c.genomeHits >= 0 ? ' · ' + T('genome copies', 'copias en el genoma') + ' ' + c.genomeHits : ''}</span></div>`;
      if (a.chosen) { const o = a.chosen;
        h += `<p><b>${o.enzyme.name}</b> <span class="small">(${T('site', 'sitio')} ${o.enzyme.site}) ${T('spans the Cas9 cut.', 'abarca el corte de Cas9.')}</span><br>${T('Wild type', 'Silvestre')}: <b>${o.wt.join(' + ')}</b> bp · ${T('edited (site lost)', 'editado (sitio perdido)')}: <b>${o.edited.join(' + ')}</b> bp${o.note ? ` <span class="small">(${esc(o.note)})</span>` : ''}</p>${GL.gelLanesSvg([{ label: T('undigested', 'sin digerir'), sizes: [a.ampliconSeq.length] }, { label: 'WT + ' + o.enzyme.name, sizes: o.wt }, { label: T('edited', 'editado'), sizes: o.edited }])}`;
        const alt = a.options.slice(1, 4).map(x => x.enzyme.name).join(', '); if (alt) h += `<p class="small">${T('Alternatives', 'Alternativas')}: ${alt}</p>`;
      } else h += `<div class="note">${T('No enzyme in the list gives a clean digest for this guide. Genotype the amplicon by sequencing, or pick a guide marked digest-genotypable.', 'Ninguna enzima de la lista da una digestión limpia para esta guía. Genotipa el amplicón por secuenciación o elige una guía marcada como genotipable por digestión.')}</div>`;
      h += `<h3 style="margin-top:12px">${T('PCR programme', 'Programa de PCR')}</h3>` + planHtml(a.pcr) + warnList(p.warnings);
      h += `<p class="small">${T('The gel is a simulation. Confirm edited plants by sequencing.', 'El gel es una simulación. Confirma las plantas editadas por secuenciación.')}</p>`;
      box.innerHTML = h; const sel = $('apol'); sel.value = pol; sel.onchange = () => render(sel.value);
      // locus map around the amplicon
      const lo = Math.max(0, a.pair.amplicon[0] - 40), hi = Math.min(ctx.length, a.pair.amplicon[1] + 40);
      const gl = state.rows.filter(x => x.g.chrom === g.chrom && x.g.start - ctxStart >= lo && x.g.end - ctxStart + 1 <= hi).map(x => ({ start: x.g.start - ctxStart - lo, end: x.g.end - ctxStart + 1 - lo, strand: x.g.strand, tier: x.tier, id: x.g.id, label: `${x.g.seq} ${x.g.pam} · ${x.tier}` + (x.g.rflp.length ? ' · ' + x.g.rflp.join('/') : '') }));
      const cds = cdsS && cdsE && !state.region ? [Math.max(0, cdsS - 1 - lo), Math.min(hi - lo, cdsE - lo)] : null;
      $('map').innerHTML = `<div class="small">${T('Locus map: arrows are guides (green recommended, amber usable, red avoid), the dashed line is this cut, black triangles are primers.', 'Mapa del locus: las flechas son guías (verde recomendada, ámbar usable, rojo evitar), la línea discontinua es este corte y los triángulos negros son los cebadores.')}</div>` +
        GL.locusSvg({ len: hi - lo, offset1: ctxStart + lo, guides: gl, cut: cutLocal - lo, primers: [{ start: p.fwd.start - lo, end: p.fwd.end - lo, strand: '+' }, { start: p.rev.start - lo, end: p.rev.end - lo, strand: '-' }], amplicon: [a.pair.amplicon[0] - lo, a.pair.amplicon[1] - lo], enzymes: a.chosen ? [{ name: a.chosen.enzyme.name, pos: cutLocal - lo }] : [], cds });
    } catch (err) { box.innerHTML = `<h3>${T('Genotyping assay', 'Ensayo de genotipado')}</h3><div class="note err">${esc(err.message)}</div>`; }
  };
  render('onetaq');
}

//@@REST
/* ---------- route (checklist) ---------- */
const ROUTE = [
  ['guide', 'Choose a guide', 'Elegir una guía', 'In the Guides tab, click the guide you like.', 'En la pestaña Guías, haz clic en la guía que te guste.', 'guides'],
  ['order', 'Order oligos (and primers)', 'Pedir oligos (y cebadores)', 'Check your stock first: Primers & stock.', 'Mira antes tu stock: Cebadores y stock.', 'primers'],
  ['anneal', 'Anneal the guide oligos or amplify the insert', 'Hibridar los oligos de la guía o amplificar el inserto', 'Insert & cloning has primers and amounts.', 'Inserto y clonaje tiene cebadores y cantidades.', 'insert'],
  ['gg', 'Golden Gate and transform E. coli', 'Golden Gate y transformar E. coli', 'Use the NEB programme for your enzyme.', 'Usa el programa de NEB para tu enzima.', 'insert'],
  ['colony', 'Colony PCR', 'PCR de colonias', 'The clone simulator tells you which bands mean success.', 'El simulador de clon te dice qué bandas indican éxito.', 'insert'],
  ['seq', 'Sequence the clone', 'Secuenciar el clon', 'Universal primers are in Primers & stock.', 'Los cebadores universales están en Cebadores y stock.', 'primers'],
  ['plant', 'Transform plants and select T1', 'Transformar plantas y seleccionar T1', 'Follow your lab protocol.', 'Sigue el protocolo de tu laboratorio.', null],
  ['geno', 'Genotype by PCR and digest', 'Genotipar por PCR y digestión', 'Conditions in the PCR lab; bands in the guide detail.', 'Condiciones en el Laboratorio PCR; bandas en el detalle de la guía.', 'pcr'],
  ['confirm', 'Confirm edits by sequencing', 'Confirmar las ediciones por secuenciación', 'The gel only screens: sequencing confirms.', 'El gel solo criba: la secuenciación confirma.', null]
];
function routeState() { try { return JSON.parse(store.get('gl_route') || '{}'); } catch (e) { return {}; } }
function markDone(id) { const s = routeState(); if (!s[id]) { s[id] = 1; store.set('gl_route', JSON.stringify(s)); } if (typeof renderRoute === 'function') renderRoute(); }
function renderRoute() {
  const s = routeState(), n = ROUTE.filter(x => s[x[0]]).length, pct = Math.round(100 * n / ROUTE.length), C = 2 * Math.PI * 52;
  $('ring').innerHTML = `<svg class="ring" viewBox="0 0 130 130"><circle cx="65" cy="65" r="52" fill="none" stroke="var(--soft)" stroke-width="12"/><circle cx="65" cy="65" r="52" fill="none" stroke="var(--accent)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - n / ROUTE.length)).toFixed(1)}" transform="rotate(-90 65 65)"/><text x="65" y="72" text-anchor="middle" font-size="26" font-family="var(--serif)" fill="var(--ink)">${n}/${ROUTE.length}</text></svg>`;
  $('ring-n').textContent = pct + '%'; $('ring-t').textContent = pct === 100 ? T('All done. Well done!', 'Todo hecho. ¡Buen trabajo!') : T('steps completed', 'pasos completados');
  $('checks').innerHTML = ROUTE.map(x => `<label class="check ${s[x[0]] ? 'done' : ''}"><input type="checkbox" data-id="${x[0]}" ${s[x[0]] ? 'checked' : ''}><span><b>${lang === 'es' ? x[2] : x[1]}</b><br><span class="small">${lang === 'es' ? x[4] : x[3]}</span>${x[5] ? ` <a href="#" data-goto="${x[5]}" style="color:var(--accent);font-weight:700">→</a>` : ''}</span></label>`).join('');
  document.querySelectorAll('#checks input').forEach(c => c.onchange = () => { const st = routeState(); if (c.checked) st[c.dataset.id] = 1; else delete st[c.dataset.id]; store.set('gl_route', JSON.stringify(st)); renderRoute(); });
  document.querySelectorAll('#checks a[data-goto]').forEach(a => a.onclick = e => { e.preventDefault(); e.stopPropagation(); go(a.dataset.goto); });
}
$('route-reset').onclick = () => { store.del('gl_route'); renderRoute(); };

/* ---------- shared helpers ---------- */
function seqLine(label, seq, extra = '') { return `<div class="seqline"><span class="lab">${label}</span><span class="mono">5'-${seq}-3'</span>${copyBtn(seq)}<span class="small">${extra}</span></div>`; }
function tagHtml(kind) { return { v: '<span class="tag v">NEB</span>', l: '<span class="tag l">lit.</span>', h: '<span class="tag h">heur.</span>', u: '<span class="tag u">?</span>' }[kind]; }
function needGuide(box) { box.innerHTML = `<div class="note">${T('Choose a guide first (Guides tab) so I know where the cut is.', 'Elige primero una guía (pestaña Guías) para saber dónde está el corte.')} <button class="btn ghost" data-go2="guides">${T('Go to Guides', 'Ir a Guías')}</button></div>`; box.querySelector('[data-go2]').onclick = () => go('guides'); }

/* ---------- insert & cloning ---------- */
document.querySelectorAll('#insmode button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#insmode button').forEach(x => x.classList.toggle('on', x === b));
  for (const m of ['gg', 'ki', 'del']) $('m-' + m).classList.toggle('hidden', m !== b.dataset.m);
  refreshInsert();
});
function readFileInto(inputId, areaId, after) { $(inputId).onchange = async e => { if (e.target.files[0]) { $(areaId).value = await readFile(e.target.files[0]); after && after(); } }; }
readFileInto('gg-vfile', 'gg-vec', () => scanGG());
let ggSlot = null;
function scanGG() {
  const box = $('gg-slot'); ggSlot = null; box.innerHTML = '';
  const recs = GL.cleanSequence($('gg-vec').value); if (!recs.length) return;
  const enz = $('gg-enz').value, rep = GL.scanSlot(recs[0].seq, enz);
  box.innerHTML = `<div class="note ${GL.slotOk(rep) ? 'ok' : 'err'}"><b>${esc(recs[0].name)}</b>: ${rep.length} bp. ${GL.slotOk(rep) ? T('Slot found. Overhangs read: left', 'Ranura encontrada. Extremos leídos: izquierdo') + ` <code>${rep.leftOverhang}</code>, ${T('right', 'derecho')} <code>${rep.rightOverhang}</code>; ${T('piece released', 'fragmento liberado')} ${rep.removedBp} bp.` : rep.problems.map(p => '⚠ ' + esc(p)).join('<br>')}</div>`;
  if (GL.slotOk(rep)) { ggSlot = { seq: recs[0].seq.toUpperCase(), rep, enz }; if (!$('gg-L').value) $('gg-L').placeholder = rep.leftOverhang; if (!$('gg-R').value) $('gg-R').placeholder = rep.rightOverhang; }
}
['gg-vec', 'gg-enz'].forEach(id => $(id).addEventListener('input', scanGG));
$('gg-ex').onclick = () => { $('gg-ins').value = 'ATGGCTAGCTAGGATCCGATCGATCGTAGCTAGCTAGCTAGGCTAGCTAGCATCGATCGATCGGATATCGCGCGATATAGCGCGTAGCTAGCTAGAAATTTGGGCCCGCTAGCATCGTAGCGGGATCTAGTAGCTAGTCGATCGAGGAGTCGATGCTAGTCGA'; $('gg-L').value = 'ATTG'; $('gg-R').value = 'GTTT'; toast(T('Example loaded: set your own vector for the simulation', 'Ejemplo cargado: pon tu vector para la simulación')); };
function flankingUniversal(g) {
  const out = [];
  for (const u of GL.UNIVERSAL) for (const b of GL.bindingSites(g.vec, u.seq, 17)) out.push({ u, ...b });
  const f = out.filter(x => x.strand === '+' && x.end <= g.lo && x.end >= g.lo - 900), r = out.filter(x => x.strand === '-' && x.start >= g.rightTop && x.start <= g.rightTop + 900);
  return { f, r };
}
$('gg-go').onclick = () => {
  const out = $('gg-out');
  try {
    const enz = $('gg-enz').value, ins = GL.cleanSequence($('gg-ins').value)[0];
    if (!ins) throw new Error(T('Paste the insert sequence first.', 'Pega primero la secuencia del inserto.'));
    const L = ($('gg-L').value || (ggSlot ? ggSlot.rep.leftOverhang : '')).toUpperCase(), R = ($('gg-R').value || (ggSlot ? ggSlot.rep.rightOverhang : '')).toUpperCase();
    if (!L || !R) throw new Error(T('Give the two 4-nt overhangs, or load a vector so they can be read.', 'Indica los dos extremos de 4 nt, o carga un vector para que se lean solos.'));
    const pr = GL.ggPrimers(ins.seq, L, R, enz), prog = GL.ggProgram(enz, 1);
    const vecBp = ggSlot ? ggSlot.seq.length : 0;
    let h = `<section class="panel reveal in"><h2>${T('2. Primers with Golden Gate ends', '2. Cebadores con extremos Golden Gate')}</h2><p class="sub">${T('Amplify the insert with these. Capital letters are not used: the first part is the tail, the rest binds your template.', 'Amplifica el inserto con estos. La primera parte es la cola; el resto hibrida con tu molde.')}</p>`;
    h += seqLine('fwd', pr.fwd, `Tm ${pr.fwdTm.toFixed(1)} °C · GC ${(100 * pr.fwdGc).toFixed(0)}% · ${T('tail', 'cola')} ${pr.fwdTail.length} nt`) + seqLine('rev', pr.rev, `Tm ${pr.revTm.toFixed(1)} °C · GC ${(100 * pr.revGc).toFixed(0)}% · ${T('tail', 'cola')} ${pr.revTail.length} nt`);
    h += `<p class="small">${T('PCR product', 'Producto de PCR')}: <b>${pr.ampliconBp} bp</b> · ${T('insert', 'inserto')} ${pr.insertBp} bp. <span class="tag h">heur.</span> ${esc(pr.note)}</p>${warnList(pr.warnings)}`;
    h += `<div class="actions"><button class="btn ghost" id="gg-copy-order">${T('Copy order list', 'Copiar lista de pedido')}</button><button class="btn ghost" id="gg-to-pcr">${T('Plan this PCR →', 'Planificar esta PCR →')}</button></div></section>`;
    // calculator
    h += `<section class="panel reveal in"><h2>${T('3. Amounts for the reaction', '3. Cantidades para la reacción')}</h2>`;
    if (vecBp) {
      const c = GL.ggCalc(vecBp, pr.ampliconBp, 75, 2);
      h += `<div class="kpis"><div><small>${T('Vector', 'Vector')} ${tagHtml('v')}</small><b>${c.vecNg} ng</b><small>${c.vecFmol.toFixed(1)} fmol · ${vecBp} bp</small></div><div><small>${T('PCR product (2:1)', 'Producto de PCR (2:1)')} ${tagHtml('v')}</small><b>${c.insNg.toFixed(1)} ng</b><small>${c.insFmol.toFixed(1)} fmol · ${pr.ampliconBp} bp</small></div><div><small>${T('Total volume', 'Volumen total')}</small><b>20 µL</b><small>${T('1–2 µL NEB enzyme mix', '1–2 µL de mezcla enzimática NEB')}</small></div></div><p class="small">${esc(c.note)}</p>`;
    } else h += `<div class="note">${T('Load a vector above to get exact amounts (75 ng of vector is the NEB starting point).', 'Carga un vector arriba para ver las cantidades exactas (75 ng de vector es el punto de partida de NEB).')}</div>`;
    h += `<h3 style="margin-top:14px">${T('Programme', 'Programa')} ${tagHtml(prog.verified ? 'v' : 'h')}</h3><pre>${esc(prog.steps.join('\n'))}</pre><p class="small">${esc(prog.source)}</p></section>`;
    // simulation
    h += `<section class="panel reveal in"><h2>${T('4. Simulated clone', '4. Clon simulado')}</h2>`;
    if (ggSlot) {
      const g = GL.slotGeometry(ggSlot.seq, enz), sim = GL.simulateGG(ggSlot.seq, enz, ins.seq), dg0 = GL.typeIISDigest(ggSlot.seq, enz), dg1 = GL.typeIISDigest(sim.product, enz);
      h += `<div class="kpis"><div><small>${T('Empty vector', 'Vector vacío')}</small><b>${sim.emptyBp} bp</b></div><div><small>${T('Correct clone', 'Clon correcto')}</small><b>${sim.productBp} bp</b></div><div><small>${T('Removed from the vector', 'Eliminado del vector')}</small><b>${sim.removedBp} bp</b></div></div>`;
      const fl = flankingUniversal(g);
      h += `<h3>${T('Colony PCR', 'PCR de colonias')}</h3><p class="small">${T('Pick two primers that flank the slot. Universal ones that already bind your vector near the slot:', 'Elige dos cebadores que flanqueen la ranura. Universales que ya se unen a tu vector cerca de la ranura:')} ${fl.f.length || fl.r.length ? [...fl.f, ...fl.r].map(x => `<span class="chip">${esc(x.u.name)} ${x.strand}</span>`).join(' ') : T('none found', 'ninguno')}</p>`;
      h += `<div class="row"><div><label>Forward 5'→3'</label><input id="cp-f" class="mono" type="text" value="${fl.f[0] ? fl.f[0].u.seq : ''}"></div><div><label>Reverse 5'→3'</label><input id="cp-r" class="mono" type="text" value="${fl.r[0] ? fl.r[0].u.seq : ''}"></div></div><div class="actions"><button class="btn" id="cp-go">${T('Simulate the gel', 'Simular el gel')}</button></div><div id="cp-out"></div>`;
      h += `<h3 style="margin-top:14px">${T('Diagnostic digest', 'Digestión diagnóstica')} (${enz})</h3><div class="note ok">${T('Empty vector', 'Vector vacío')}: ${dg0.sites} ${T('sites', 'sitios')} → ${dg0.fragments.join(' + ')} bp. ${T('Correct clone', 'Clon correcto')}: ${dg1.sites} ${T('sites', 'sitios')} → ${dg1.fragments.join(' + ')} bp.<br><span class="small">${dg1.sites === 0 ? T('The clone loses both sites, so it resists a digest with the enzyme: a quick way to tell clones from uncut vector.', 'El clon pierde los dos sitios, así que resiste la digestión con la enzima: una forma rápida de distinguir clones de vector sin cortar.') : T('The clone still has sites: check the insert for internal sites.', 'El clon aún tiene sitios: revisa el inserto por sitios internos.')}</span></div>`;
      out.dataset.sim = '1';
      app.gg = { vec: ggSlot.seq, enz, ins: ins.seq };
    } else h += `<div class="note">${T('Load a vector with a Golden Gate slot to simulate the clone and the colony-PCR bands.', 'Carga un vector con una ranura Golden Gate para simular el clon y las bandas de la PCR de colonias.')}</div>`;
    h += '</section>';
    out.innerHTML = h; markDone('anneal');
    $('gg-copy-order').onclick = () => copyText(`ggF\t${pr.fwd}\nggR\t${pr.rev}`);
    $('gg-to-pcr').onclick = () => { $('pf').value = pr.fwd; $('pr').value = pr.rev; $('pa').value = pr.ampliconBp; $('p-amp').value = ''; $('pft').value = pr.fwdTail.length; $('prt').value = pr.revTail.length; $('pt').value = 'plasmid'; go('pcr'); $('pgo').click(); };
    if ($('cp-go')) $('cp-go').onclick = () => {
      try {
        const f = $('cp-f').value.trim().toUpperCase(), r = $('cp-r').value.trim().toUpperCase(); if (!f || !r) throw new Error(T('Give both colony-PCR primers.', 'Indica los dos cebadores de la PCR de colonias.'));
        const cp = GL.colonyPcr(app.gg.vec, app.gg.enz, app.gg.ins, f, r);
        $('cp-out').innerHTML = GL.gelLanesSvg([{ label: T('empty vector', 'vector vacío'), sizes: cp.empty }, { label: T('correct clone', 'clon correcto'), sizes: cp.clone }]) + `<p class="small">${T('Empty vector', 'Vector vacío')}: ${cp.empty.join(', ') || T('no product', 'sin producto')} bp · ${T('clone', 'clon')}: ${cp.clone.join(', ') || T('no product', 'sin producto')} bp. ${T('Products above 6 kb are ignored (unlikely in a colony PCR).', 'Se ignoran productos de más de 6 kb (poco probables en PCR de colonias).')}</p>`;
        markDone('colony');
      } catch (e) { $('cp-out').innerHTML = `<div class="note err">${esc(e.message)}</div>`; }
    };
    markDone('gg');
    observeReveal();
  } catch (e) { out.innerHTML = `<div class="note err">${esc(tx(e.message))}</div>`; }
};

function selectedGuideBox() {
  if (!app.sel) return null; const g = app.sel.row.g; return `<div class="note ok">${T('Using guide', 'Usando la guía')} <b class="mono">${g.seq}</b> ${g.pam} · ${esc(GL.locus(g))} · ${T('cut at', 'corte en')} ${app.sel.ctxStart + app.sel.cutLocal}</div>`;
}
function refreshInsert() {
  $('ki-guide').innerHTML = selectedGuideBox() || ''; if (!app.sel) needGuide($('ki-guide'));
  const rows = state ? state.rows.filter(r => r.tier !== 'avoid') : [];
  if (!rows.length) { $('del-sel').innerHTML = `<div class="note">${T('Design guides first (Guides tab).', 'Diseña primero las guías (pestaña Guías).')} <button class="btn ghost" id="del-gg">${T('Go to Guides', 'Ir a Guías')}</button></div>`; $('del-gg').onclick = () => go('guides'); return; }
  const opt = r => `<option value="${state.rows.indexOf(r)}">${r.g.id} · ${r.g.seq} ${r.g.pam} · ${r.g.start}${r.g.strand} · ${r.tier}</option>`;
  const prevA = $('del-a') ? $('del-a').value : '', prevB = $('del-b') ? $('del-b').value : '';
  $('del-sel').innerHTML = `<div class="row"><div><label>${T('Guide on the left', 'Guía de la izquierda')}</label><select id="del-a">${rows.map(opt).join('')}</select></div><div><label>${T('Guide on the right', 'Guía de la derecha')}</label><select id="del-b">${rows.map(opt).join('')}</select></div></div>`;
  if (prevA) $('del-a').value = prevA; if (prevB) $('del-b').value = prevB; else if (rows.length > 1) $('del-b').selectedIndex = rows.length - 1;
}
function bandsFor(label, sizes) { return { label, sizes }; }
$('ki-go').onclick = () => {
  const out = $('ki-out'); if (!app.sel) { needGuide(out); return; }
  try {
    const ins = +$('ki-ins').value, al = +$('ki-al').value, ar = +$('ki-ar').value, type = $('ki-type').value;
    const k = GL.knockinPlan(app.sel.ctx, app.sel.cutLocal, ins, al, ar, genome);
    let h = `<section class="panel reveal in"><h2>${T('Your donor', 'Tu donante')}</h2><div class="kpis"><div><small>${T('Left arm', 'Brazo izquierdo')}</small><b>${al} nt</b></div><div><small>${T('Insert', 'Inserto')}</small><b>${ins} bp</b></div><div><small>${T('Right arm', 'Brazo derecho')}</small><b>${ar} nt</b></div><div><small>${T('Total donor', 'Donante total')}</small><b>${k.donorBp} nt</b></div></div>`;
    h += `<h3>${T('What the literature says', 'Qué dice la bibliografía')}</h3>`;
    const adv = type === 'ssdna' ? [GL.ADVICE.ssdna, GL.ADVICE.plasmid] : [GL.ADVICE.plasmid, GL.ADVICE.ssdna];
    h += adv.map(a => `<div class="note">${tagHtml(a.level === 'literature' ? 'l' : 'u')} ${esc(a.text)}</div>`).join('');
    h += `<div class="note">${tagHtml('h')} ${T('Place the insertion at the cut site: the break is where repair happens.', 'Coloca la inserción en el sitio de corte: la reparación ocurre donde está la rotura.')}</div>${warnList(k.warnings)}</section>`;
    h += `<section class="panel reveal in"><h2>${T('Genotyping the knock-in', 'Genotipado del knock-in')}</h2>`;
    if (k.options.length) { const o = k.options[0], p = o.pair;
      h += seqLine('fwd', p.fwd.seq, `Tm ${p.fwd.tm.toFixed(1)}`) + seqLine('rev', p.rev.seq, `Tm ${p.rev.tm.toFixed(1)}`) + GL.gelLanesSvg([bandsFor(T('wild type', 'silvestre'), [o.wtBp]), bandsFor(T('heterozygote', 'heterocigoto'), [o.editedBp, o.wtBp]), bandsFor(T('knock-in', 'knock-in'), [o.editedBp])]) +
        `<p class="small">${T('Wild type', 'Silvestre')} ${o.wtBp} bp · ${T('with the insertion', 'con la inserción')} ${o.editedBp} bp. ${ins < 15 ? T('A small insertion will not separate on an agarose gel: digest with a site you add in the insert, or sequence.', 'Una inserción pequeña no se separa en un gel de agarosa: digiere con un sitio que añadas en el inserto, o secuencia.') : ''}</p>${warnList(p.warnings)}`;
    } else h += `<div class="note">${T('No primer pair found around the cut.', 'No se encontró pareja de cebadores alrededor del corte.')}</div>`;
    out.innerHTML = h + '</section>'; observeReveal();
  } catch (e) { out.innerHTML = `<div class="note err">${esc(tx(e.message))}</div>`; }
};
$('del-go').onclick = () => {
  const out = $('del-out'); if (!$('del-a')) { refreshInsert(); return; }
  try {
    const a = state.rows[+$('del-a').value].g, b = state.rows[+$('del-b').value].g; if (a === b) throw new Error(T('Choose two different guides.', 'Elige dos guías distintas.'));
    const { ctx, ctxStart } = ctxFor([a, b]), ca = cutLocalOf(a, ctxStart), cb = cutLocalOf(b, ctxStart), d = GL.deletionPlan(ctx, ca, cb, genome);
    let h = `<section class="panel reveal in"><h2>${T('Expected deletion', 'Deleción esperada')}</h2><div class="kpis"><div><small>${T('Between the cuts', 'Entre los cortes')}</small><b>${d.deletionBp} bp</b></div><div><small>${T('Cut A', 'Corte A')}</small><b>${ctxStart + Math.min(ca, cb)}</b></div><div><small>${T('Cut B', 'Corte B')}</small><b>${ctxStart + Math.max(ca, cb)}</b></div></div><p class="small">${esc(d.note)}</p>${warnList(d.warnings)}`;
    if (d.options.length) { const o = d.options[0], p = o.pair; const lo = Math.max(0, p.amplicon[0] - 40), hi = Math.min(ctx.length, p.amplicon[1] + 40);
      h += `<h3>${T('Genotyping primers (flank both cuts)', 'Cebadores de genotipado (flanquean ambos cortes)')}</h3>` + seqLine('fwd', p.fwd.seq, `Tm ${p.fwd.tm.toFixed(1)}`) + seqLine('rev', p.rev.seq, `Tm ${p.rev.tm.toFixed(1)}`) +
        GL.gelLanesSvg([bandsFor(T('wild type', 'silvestre'), [o.wtBp]), bandsFor(T('heterozygote', 'heterocigoto'), [o.wtBp, o.deletedBp]), bandsFor(T('deletion', 'deleción'), [o.deletedBp])]) +
        `<p class="small">${T('Wild type', 'Silvestre')} ${o.wtBp} bp · ${T('deleted allele', 'alelo delecionado')} ≈ ${o.deletedBp} bp.</p>` +
        GL.locusSvg({ len: hi - lo, offset1: ctxStart + lo, guides: [a, b].map(g => ({ start: g.start - ctxStart - lo, end: g.end - ctxStart + 1 - lo, strand: g.strand, tier: state.rows.find(r => r.g === g).tier, label: g.seq })), cut: null, primers: [{ start: p.fwd.start - lo, end: p.fwd.end - lo, strand: '+' }, { start: p.rev.start - lo, end: p.rev.end - lo, strand: '-' }], amplicon: [p.amplicon[0] - lo, p.amplicon[1] - lo] }) + warnList(p.warnings);
    } else h += `<div class="note">${T('No primer pair found around both cuts.', 'No se encontró pareja de cebadores alrededor de ambos cortes.')}</div>`;
    out.innerHTML = h + '</section>'; observeReveal();
  } catch (e) { out.innerHTML = `<div class="note err">${esc(tx(e.message))}</div>`; }
};

/* ---------- primers & stock ---------- */
let inventory = [];
function loadInventory(text, keep = true) {
  const r = GL.parseInventory(text); inventory = r.primers; if (keep) store.set('gl_inv', text);
  $('inv-info').textContent = inventory.length ? `${inventory.length} ${T('primers loaded', 'cebadores cargados')}${r.skipped.length ? ` · ${r.skipped.length} ${T('lines skipped', 'líneas omitidas')}` : ''}` : '';
}
function refreshPrimers() {
  $('pm-source').innerHTML = (app.sel ? selectedGuideBox() : `<div class="small">${T('No guide chosen yet: paste a sequence below.', 'Aún no has elegido guía: pega una secuencia abajo.')}</div>`);
}
$('inv-text').addEventListener('input', () => loadInventory($('inv-text').value));
readFileInto('inv-file', 'inv-text', () => loadInventory($('inv-text').value));
$('inv-ex').onclick = () => { $('inv-text').value = 'name,sequence,box\noEX001,GACCTGATCGGATACCTGAC,A3\noEX002,CCTTGAGGATTCAAGGTCAG,A4\nM13F,GTAAAACGACGGCCAGT,B1'; loadInventory($('inv-text').value); };
$('inv-clear').onclick = () => { $('inv-text').value = ''; inventory = []; store.del('gl_inv'); $('inv-info').textContent = ''; $('pm-out').innerHTML = ''; };
$('inv-fetch').onclick = async () => {
  const u = $('inv-url').value.trim(); if (!u) return;
  try { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); $('inv-text').value = await r.text(); loadInventory($('inv-text').value); toast(T('Loaded', 'Cargado')); }
  catch (e) { toast(T('Could not load: ' + e.message + ' (CORS or sandbox). Download the CSV and open it instead.', 'No se pudo cargar: ' + e.message + ' (CORS o entorno restringido). Descarga el CSV y ábrelo.')); }
};
$('pm-go').onclick = () => {
  const out = $('pm-out');
  try {
    if (!inventory.length) throw new Error(T('Load your primer list first (step 1).', 'Carga primero tu lista de cebadores (paso 1).'));
    let seq = GL.cleanSequence($('pm-seq').value)[0], span = null, label = '';
    if (seq) { seq = seq.seq.toUpperCase(); label = T('your pasted sequence', 'tu secuencia pegada'); }
    else if (app.sel) { seq = app.sel.ctx.toUpperCase(); span = [app.sel.cutLocal, app.sel.cutLocal]; label = T('the guide you selected', 'la guía que elegiste'); }
    else throw new Error(T('Choose a guide or paste a sequence.', 'Elige una guía o pega una secuencia.'));
    const res = GL.matchInventory(seq, inventory, span, +$('pm-amp').value || 500, +$('pm-margin').value || 100);
    let h = `<div class="small" style="margin-top:12px">${T('Matched against', 'Comparado con')} ${label}: ${res.forward} ${T('forward', 'directos')} / ${res.reverse} ${T('reverse binding sites found in your stock.', 'inversos encontrados en tu stock.')}</div>`;
    if (res.pairs.length) {
      h += `<div class="scroll" style="margin-top:8px"><table><thead><tr><th>${T('Forward', 'Directo')}</th><th>${T('Reverse', 'Inverso')}</th><th>${T('Amplicon', 'Amplicón')}</th><th>Tm</th><th>${T('Notes', 'Notas')}</th></tr></thead><tbody>` + res.pairs.map(p => `<tr><td><b>${esc(p.fwd.primer.name)}</b><br><span class="small mono">${p.fwd.primer.seq.length} nt</span></td><td><b>${esc(p.rev.primer.name)}</b><br><span class="small mono">${p.rev.primer.seq.length} nt</span></td><td><b>${p.amplicon} bp</b></td><td class="small">${p.fwd.tm.toFixed(1)} / ${p.rev.tm.toFixed(1)}${p.dTm > 3 ? ' ⚠' : ''}</td><td class="small">${p.fwd.tails + p.rev.tails > 0 ? T('has 5\' tail: ignored for matching', 'tiene cola 5\': ignorada al emparejar') : T('fully matches', 'coincide por completo')}</td></tr>`).join('') + '</tbody></table></div>' + `<p class="small">${T('Exact match of the 3\' end (≥ 18 nt). Mismatches elsewhere are not checked: a fast in-silico PCR on your real template is the safe test.', 'Coincidencia exacta del extremo 3\' (≥ 18 nt). No se comprueban mismatches en otras zonas: una PCR in silico rápida sobre tu molde real es la prueba segura.')}</p>`;
    } else {
      h += `<div class="note">${T('Nothing in your stock fits this region.', 'Nada de tu stock encaja con esta región.')}</div>`;
      if (app.sel && app.sel.assay) { const p = app.sel.assay.pair, g = app.sel.row.g;
        h += `<h3>${T('New primers to order (designed for this cut)', 'Cebadores nuevos para pedir (diseñados para este corte)')}</h3>` + seqLine(g.id + '_gF', p.fwd.seq, `Tm ${p.fwd.tm.toFixed(1)}`) + seqLine(g.id + '_gR', p.rev.seq, `Tm ${p.rev.tm.toFixed(1)}`) + `<div class="actions"><button class="btn ghost" id="pm-order">${T('Copy order list', 'Copiar lista de pedido')}</button></div>`; }
      else h += `<p class="small">${T('Select a guide in the Guides tab to get new primers designed for its cut.', 'Selecciona una guía en la pestaña Guías para obtener cebadores nuevos diseñados para su corte.')}</p>`;
    }
    out.innerHTML = h; markDone('order');
    if ($('pm-order')) $('pm-order').onclick = () => { const p = app.sel.assay.pair, g = app.sel.row.g; copyText(`name\tsequence\n${g.id}_gF\t${p.fwd.seq}\n${g.id}_gR\t${p.rev.seq}`); };
  } catch (e) { out.innerHTML = `<div class="note err">${esc(tx(e.message))}</div>`; }
};
function renderUniversal() {
  let vecSeq = ''; const v = GL.cleanSequence($('gg-vec').value)[0] || GL.cleanSequence($('vtext') ? $('vtext').value : '')[0] || GL.cleanSequence($('pm-seq').value)[0]; if (v) vecSeq = v.seq.toUpperCase();
  $('uni').innerHTML = `<div class="scroll"><table><thead><tr><th>${T('Name', 'Nombre')}</th><th>5'→3'</th><th>${T('Typical use', 'Uso habitual')}</th><th>Tm</th>${vecSeq ? `<th>${T('Binds your sequence', 'Se une a tu secuencia')}</th>` : ''}<th>${T('Source', 'Fuente')}</th></tr></thead><tbody>` +
    GL.UNIVERSAL.map(u => { const bs = vecSeq ? GL.bindingSites(vecSeq, u.seq, 15) : []; return `<tr><td><b>${esc(u.name)}</b></td><td class="mono">${u.seq} ${copyBtn(u.seq)}</td><td class="small">${esc(u.use)}</td><td class="small">${GL.tmNN(u.seq).toFixed(1)}</td>${vecSeq ? `<td class="small">${bs.length ? bs.slice(0, 3).map(b => `${b.start + 1}(${b.strand})`).join(', ') : '—'}</td>` : ''}<td class="small">${esc(u.source)}</td></tr>`; }).join('') + '</tbody></table></div>';
}
$('pm-seq').addEventListener('change', renderUniversal); $('gg-vec').addEventListener('change', renderUniversal);

/* ---------- PCR lab ---------- */
$('pt').onchange = () => { const gen = $('pt').value === 'genomic'; $('p-bp').value = gen ? 135000000 : 6000; $('p-ng').value = gen ? 50 : 10; $('p-genome-hint').textContent = gen ? T('Genome size set to about 135 Mb (Arabidopsis, approximate): edit it for another species.', 'Tamaño del genoma fijado en ~135 Mb (Arabidopsis, aproximado): edítalo para otra especie.') : ''; };
$('p-fromguide').onclick = () => {
  if (!app.sel || !app.sel.assay) { toast(T('Select a guide first (Guides tab)', 'Selecciona antes una guía (pestaña Guías)')); return; }
  const a = app.sel.assay; $('pf').value = a.pair.fwd.seq; $('pr').value = a.pair.rev.seq; $('pa').value = a.ampliconSeq.length; $('p-amp').value = a.ampliconSeq; $('pft').value = 0; $('prt').value = 0; $('pt').value = 'genomic'; $('pt').onchange(); $('pgo').click();
};
$('pgo').onclick = () => {
  const out = $('pout');
  try {
    const f = $('pf').value.replace(/\s/g, '').toUpperCase(), r = $('pr').value.replace(/\s/g, '').toUpperCase(); if (!f || !r) throw new Error(T('Enter both primers.', 'Introduce los dos cebadores.'));
    const ampTxt = GL.cleanSequence($('p-amp').value)[0], amp = ampTxt ? ampTxt.seq : +$('pa').value;
    const lab = GL.pcrLab(f, r, amp, { polymerase: $('pp').value, template: $('pt').value, templateNg: +$('p-ng').value, templateBp: +$('p-bp').value, fwdTail: +$('pft').value || 0, revTail: +$('prt').value || 0 });
    const p = lab.plan, pol = p.pol, gc = lab.gc;
    let h = `<section class="panel reveal in"><div class="kpis">
      <div><small>${T('Annealing', 'Anillamiento')} ${tagHtml('v')}</small><span class="big" id="k-ta">${Math.round(p.annealC)}</span> °C<small>${lab.twoStep ? T('≥ 72 °C: a 2-step programme is possible', '≥ 72 °C: es posible un programa de 2 pasos') : T('lowest Tm', 'Tm más baja') + ' ' + Math.min(p.fwd.tm, p.rev.tm).toFixed(1) + ' °C ' + (pol.taOffset >= 0 ? '+' : '−') + ' ' + Math.abs(pol.taOffset)}</small></div>
      <div><small>${T('Extension', 'Extensión')} ${tagHtml('v')}</small><span class="big">${p.extendS}</span> s<small>${pol.extendC} °C · ${p.ampliconBp} bp</small></div>
      <div><small>${T('Cycles', 'Ciclos')} ${tagHtml('h')}</small><span class="big">${lab.cycles}</span><small>${esc(T('from ' + Math.round(lab.copies).toLocaleString('en') + ' template copies', 'con ' + Math.round(lab.copies).toLocaleString('es') + ' copias de molde'))}</small></div>
      <div><small>${T('Run time (no ramps)', 'Duración (sin rampas)')}</small><span class="big">${Math.round(lab.totalMin)}</span> min<small>${esc(pol.label)}</small></div></div>`;
    h += lab.cycles !== lab.rawCycles ? `<p class="small">${T('The estimate was', 'La estimación era')} ${lab.rawCycles} ${T('cycles; it is clamped to the NEB range.', 'ciclos; se limita al rango de NEB.')}</p>` : '';
    h += `<h3>${T('Thermal profile', 'Perfil térmico')}</h3>${GL.thermalSvg(lab)}`;
    h += `<div class="detail two" style="margin-top:12px"><div class="card"><h3>${T('Programme', 'Programa')}</h3><pre>${esc(lab.twoStep ? p.steps.filter(s => !/anneal/.test(s)).join('\n') : p.steps.join('\n'))}</pre><div class="actions" style="margin-top:0"><button class="btn ghost" id="pcr-copy">${T('Copy programme', 'Copiar programa')}</button></div></div>
      <div class="card"><h3>${T('If it does not work first time', 'Si no funciona a la primera')}</h3><p class="small">${T('Run a gradient around the computed temperature', 'Haz un gradiente alrededor de la temperatura calculada')} ${tagHtml('h')}</p><div class="chips">${lab.gradient.map(t => `<span class="chip">${t} °C</span>`).join('')}</div>` + (gc ? `<p style="margin-top:12px"><b>GC ${gc.gc.toFixed(0)}%</b> ${tagHtml('v')}<br>${gc.advice.map(esc).join('<br>')}</p>` : `<p class="small" style="margin-top:12px">${T('Paste the amplicon sequence to get GC-specific advice.', 'Pega la secuencia del amplicón para recibir consejos según el GC.')}</p>`) + `</div></div>`;
    h += `<p class="small">${esc(lab.cycleNote)}</p>${warnList(lab.warnings)}<details><summary>${T('Notes and sources', 'Notas y fuentes')}</summary><ul class="n">${p.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></details></section>`;
    out.innerHTML = h; $('pcr-copy').onclick = () => copyText(p.steps.join('\n')); markDone('geno'); observeReveal();
  } catch (e) { out.innerHTML = `<div class="note err">${esc(tx(e.message))}</div>`; }
};

/* ---------- start ---------- */
(function init() {
  const th = store.get('gl_theme'); if (th) setTheme(th);
  const sl = store.get('gl_lang'); lang = sl || ((navigator.language || 'es').toLowerCase().startsWith('en') ? 'en' : 'es');
  const inv = store.get('gl_inv'); if (inv) { $('inv-text').value = inv; loadInventory(inv, false); }
  buildHelix(); setLang(lang); renderRoute(); renderUniversal(); refreshInsert(); refreshPrimers(); observeReveal(); startCounters();
})();
