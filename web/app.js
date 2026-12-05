/* Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file. */
const EXAMPLE_GENOME = `__EXAMPLE_GENOME__`;
const EXAMPLE_VECTOR = `__EXAMPLE_VECTOR__`;
// Synthetic demo primers: two pairs that anneal on the invented example genome (chr1 ~1100-1680 and ~3000-3570).
const DEMO = { F1: 'CATGCGCTAATTTTCAGACTCG', R1: 'GGCACTATACACTCCTAGGTAC', F2: 'GGTACGTACCTCTACATGTAAG', R2: 'GATTCTAGCACCCGGCATGGAC' };
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let lang = 'es', ginfo = null, state = null;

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
  [/annealing capped at the extension temperature \((\d+) C\): consider a two-step programme/, 'anillamiento limitado a la temperatura de extensión ($1 °C): considera un programa en dos pasos'],
  [/Initial denaturation/, 'Desnaturalización inicial'], [/(\d+) cycles of:/, '$1 ciclos de:'], [/denature /, 'desnaturalizar '], [/anneal   /, 'anillar    '], [/extend   /, 'extender   '],
  [/Final extension and hold: follow your polymerase manual \(not set by kerf\)/, 'Extensión final y mantenimiento: sigue el manual de tu polimerasa (kerf no lo fija)'],
  [/\(enzyme inactivation\)/, '(inactivación de la enzima)'],
  [/\(end soak\)/, '(paso final, «end soak»)'],
  [/NEB NEBridge Ligase Master Mix protocol guidelines \(M1100\) for (\S+), (\d+) fragments \(vector \+ (\d+) inserts?\)\. It is written for the Master Mix: with another ligase mix follow its manual\.(.*)$/, 'Guía de NEB para la NEBridge Ligase Master Mix (M1100) con $1, $2 fragmentos (vector + $3 inserto/s). Está escrita para la Master Mix: con otra mezcla de ligasa sigue su manual.$4'],
  [/ Add PaqCI Activator \(20 µM\): 0\.5 µl for up to 6 fragments, 1\.25 µl for 7 or more \(NEB, 1:1 pmol:U with the enzyme\)\./, ' Añade PaqCI Activator (20 µM): 0,5 µl hasta 6 fragmentos y 1,25 µl con 7 o más (NEB, 1:1 pmol:U con la enzima).'],
  [/^GC (\d+)%: the standard Q5 buffer is reliable up to about 65% GC \(NEB\)\./, 'GC $1%: el tampón estándar de Q5 es fiable hasta ~65% de GC (NEB).'],
  [/^GC (\d+)%: NEB advises adding Q5 High GC Enhancer.*$/, 'GC $1%: NEB aconseja añadir Q5 High GC Enhancer (1x) por encima de ~65% de GC (sirve hasta ~80%); hasta un 2% de DMSO también puede ayudar.'],
  [/^GC (\d+)%: AT-rich target\..*$/, 'GC $1%: molde rico en AT. No añadas el Q5 High GC Enhancer (NEB: puede inhibir con moldes ricos en AT).'],
  [/^GC (\d+)%: for OneTaq.*$/, 'GC $1%: con OneTaq NEB sugiere su tampón GC (hasta ~65% de GC) y el High GC Enhancer por encima.'],
  [/^GC (\d+)%: standard OneTaq buffer\./, 'GC $1%: tampón estándar de OneTaq.'],
  [/^Heuristic: anchored on NEB.*$/, 'Heurística: anclada en NEB (unas 10^4 copias visibles tras 25–30 ciclos) y ~90% de eficiencia por ciclo. Rango de NEB para Q5: 25–35 ciclos, 30–35 para amplicones genómicos. Demasiados ciclos aumentan errores y fondo.'],
  [/^NEB: 75 ng of destination plasmid.*$/, 'NEB: 75 ng de plásmido de destino e insertos en proporción molar 2:1 (inserto:vector), 20 µL, 1–2 µL de mezcla enzimática NEB; conversión pmol = ng × 1000 / (pb × 650).'],
  [/^Tails: .*$/, 'Colas: relleno (pad) + sitio de la enzima + espaciador + extremo (3 o 4 nt según la enzima). La Tm se calcula solo sobre la parte que hibrida con el molde. El relleno y el espaciador son elecciones habituales, no de una fuente.'],
  [/^NEB BsaI-HFv2 protocol.*$/, 'Protocolo NEB BsaI-HFv2 (E1601 / R3733), programa cíclico para ensamblajes complejos; también sirve para un solo inserto, solo que más lento que un programa corto de un paso.'],
  [/^NEB E1602 protocol \(BsmBI-v2\), (.*)$/, 'Protocolo NEB E1602 (BsmBI-v2), $1'],
  [/^give the two (\d+)-nt overhangs as A\/C\/G\/T \((\w+) leaves \d+-nt overhangs\)$/, 'indica los dos extremos de $1 nt con A/C/G/T ($2 deja extremos de $1 nt)'],
  [/^unknown Type IIS enzyme: (\w+).*$/, 'enzima tipo IIS desconocida: $1'],
  [/^adapted from the NEB BsaI\/BsmBI cycling programmes \(this tool has no verified programme for (\w+); (\d+) °C is the digestion temperature NEB or Thermo list for it, but confirm both with your supplier's manual\)\.(.*)$/, 'adaptado de los programas cíclicos de NEB para BsaI/BsmBI (esta herramienta no tiene un programa verificado para $1; $2 °C es la temperatura de digestión que indican NEB o Thermo, pero confirma ambos en el manual de tu proveedor).$3'],
  [/^Short ssDNA donors:.*$/, 'Donantes cortos de ssDNA: en un estudio de patata con RNP (PMC12491282) se compararon brazos de 30, 50 y 97 nt con una inserción de 6 pb (sitio BamHI); la mayor frecuencia de inserción dirigida vino del donante ssDNA con brazos de 30 nt (24,9% de las lecturas). Una especie, un locus y una inserción muy pequeña: úsalo como punto de partida, no como regla.'],
  [/^Plasmid \/ T-DNA donors in Arabidopsis:.*$/, 'Donantes plásmido / T-DNA en Arabidopsis: hay trabajos publicados de gene targeting (Miki et al. 2018; Li et al. 2024, BMC Biol 22:6). kerf no pudo verificar una longitud de brazo recomendada en las fuentes a las que llegó, así que no da cifra. Consulta esos artículos para ver las longitudes que usaron.'],
  [/^An indel that is not a multiple of 3.*$/, 'Una indel que no sea múltiplo de 3 cambia el marco de lectura. Para knockouts suele preferirse un corte en la primera mitad de la CDS, antes de dominios importantes (heurística general, no una regla medida).'],
  [/^Cas9 cuts can be repaired.*$/, 'Los cortes de Cas9 se reparan a menudo con indels pequeñas en cada unión, así que la deleción suele ser la distancia entre cortes ± unos pocos pb. La banda delecionada es una estimación.']
];

/* v0.11: translations of core-generated texts */
ES_FIX.push(
  [/Annealing 0-2 C below the lowest primer Tm \(taken as (-?\d+) C here\); NEB says it often falls at 50-60 C\./, 'Anillamiento 0–2 °C por debajo de la Tm más baja de los cebadores (aquí se toma $1 °C); NEB indica que suele quedar entre 50 y 60 °C.'],
  [/Extension at 68-72 C per NEB guidelines \((\d+) C chosen\); 1 min per kb\. Recommended by NEB for colony PCR\./, 'Extensión a 68–72 °C según las pautas de NEB (se eligen $1 °C); 1 min por kb. Recomendado por NEB para PCR de colonia.'],
  [/NEB guideline: 1\.5-2\.0 mM Mg2\+ is typically optimal for OneTaq\./, 'Pauta de NEB: 1,5–2,0 mM de Mg2+ suele ser lo óptimo para OneTaq.'],
  [/^0\.05-1\.0 uM each primer\.$/, '0,05–1,0 µM de cada cebador.'],
  [/^0\.5 uM each primer; 20-40 nt; 40-60% GC\.$/, '0,5 µM de cada cebador; 20–40 nt; 40–60% de GC.'],
  [/template (.+?) of (genomic|plasmid)( DNA)? per 50 uL reaction \(NEB (\w+) protocol\)/, (m, a, k, d, e) => `molde ${a} de ${k === 'genomic' ? 'ADN genómico' : 'plásmido'} por reacción de 50 µL (protocolo de NEB para ${e})`],
  [/Extension time = (\d+) s per kb x (\d+) bp \((complex\/genomic|simple\/plasmid) template, NEB guideline\)\./, (m, a, b, t) => `Tiempo de extensión = ${a} s por kb × ${b} pb (molde ${t.startsWith('complex') ? 'complejo/genómico' : 'simple/plásmido'}, pauta de NEB).`],
  [/Cycle number (\d+) is inside the ([\d-]+) range of NEB's (\w+) protocol; chosen by template type, not optimised\./, 'Número de ciclos $1: dentro del rango $2 del protocolo de NEB para $3; elegido según el tipo de molde, no optimizado.'],
  [/Cycle number (\d+) is outside the ([\d-]+) range of NEB's (\w+) protocol/, 'Número de ciclos $1: fuera del rango $2 del protocolo de NEB para $3'],
  [/Tm computed with SantaLucia 1998 at (\d+) mM Na\+ and (\d+) nM primer; Mg2\+ not modelled\. Check with the NEB Tm calculator and, if in doubt, run a temperature gradient\./, 'Tm calculada con SantaLucia 1998 a $1 mM de Na+ y $2 nM de cebador; el Mg2+ no se modela. Compruébala con la calculadora de Tm de NEB y, si dudas, haz un gradiente de temperatura.'],
  [/Annealing = lower primer Tm \+ 3 C, using the NEB Tm calculator \(NEB Q5 protocol\)\. Guidelines page: 0-3 C above\./, 'Anillamiento = Tm más baja de los cebadores + 3 °C, con la calculadora de Tm de NEB (protocolo Q5 de NEB). Página de pautas: 0–3 °C por encima.'],
  [/Q5 master mix is supplied with Mg2\+ in the buffer; for single reagents NEB gives 0\.5-1\.0 mM Mg2\+ above the total dNTP concentration\./, 'La mezcla Q5 trae Mg2+ en el tampón; con reactivos sueltos NEB indica 0,5–1,0 mM de Mg2+ por encima de la concentración total de dNTP.'],
  [/NEB guideline: 0\.5-1\.0 mM Mg2\+ above the total dNTP concentration\. Thermo's own Phusion manual may give different values: check it\./, 'Pauta de NEB: 0,5–1,0 mM de Mg2+ por encima de la concentración total de dNTP. El manual de Phusion de Thermo puede dar otros valores: compruébalo.'],
  [/Values here are NEB's general guideline for Q5\/Phusion, not the Thermo manual\./, 'Los valores son la pauta general de NEB para Q5/Phusion, no el manual de Thermo.'],
  [/^does not start with G, which U6 transcription prefers; add a G \(-10\)$/, 'no empieza por G, que es lo que prefiere la transcripción de U6; añade una G (−10)'],
  [/GC content (\d+)% is outside the 40-70% sweet spot \(-10\)/, 'el contenido en GC ($1%) está fuera del rango óptimo 40–70% (−10)'],
  [/^specificity (\d+) is below 80$/, 'especificidad $1 por debajo de 80'],
  [/^Bio-protocol prep2280 \(forward ATTG-N19 with the first protospacer nt changed to G; reverse AAAC \+ reverse complement of the 19 nt\); (.*)$/, 'Bio-protocol prep2280 (directo ATTG-N19 con el primer nt del protoespaciador cambiado a G; inverso AAAC + complementario inverso de los 19 nt); $1'],
  [/^UC Davis \(the Guelph list gives it without the first G\)$/, 'UC Davis (la lista de Guelph lo da sin la primera G)'],
  [/^Python CLI \+ this page share the same logic.*$/, 'La CLI de Python y esta página comparten la misma lógica (portada línea a línea y comprobada con resultados idénticos). Licencia PolyForm Noncommercial 1.0.0 · gratis para uso no comercial (investigación, docencia, personal); para uso comercial escribe a kerfcrispr@gmail.com.'],
  [/^(\d+) cycles of:$/, '$1 ciclos de:'],
  [/^Final extension and hold: follow your polymerase manual \(not set by kerf\)$/, 'Extensión final y mantenimiento: sigue el manual de tu polimerasa (kerf no los fija)'],
  [/^Product size is the ~626 bp reported for this primer set with BsaI vectors \(two papers\); it moves by a few nt with the target lengths\. The mix uses two outer primers \(BsF, BsR\) and two inner ones \(F0, R0\) that carry the targets\./, 'El tamaño del producto es el de ~626 pb descrito para este conjunto de cebadores con vectores BsaI (dos artículos); varía unos pocos nt según la longitud de las dianas. La mezcla usa dos cebadores externos (BsF, BsR) y dos internos (F0, R0) que llevan las dianas.'],
  [/^source: /, 'fuente: '],
  [/NEB NEBridge Ligase Master Mix protocol guidelines \((\w+)\) for (\S+), (\d+) fragments \(vector \+ (\d+) inserts?\)\. It is written for the Master Mix: with another ligase mix follow its manual\./, 'Pautas del protocolo NEBridge Ligase Master Mix de NEB ($1) para $2, $3 fragmentos (vector + $4 inserto/s). Está escrito para la Master Mix: con otra mezcla de ligasa sigue su manual.'],
  [/^Digest of the PCR product$/, 'Digestión del producto de PCR'],
  [/incubate at (\d+) °C \(not 37 °C\)/, 'incubar a $1 °C (no a 37 °C)'],
  [/incubate at (\d+) °C \(usual value: confirm it on the product sheet\)/, 'incubar a $1 °C (valor habitual: confírmalo en la ficha del producto)'],
  [/\) spans the Cas9 cut/, ') abarca el corte de Cas9'],
  [/^settings: up to (\d+) mismatches, exact 3' end of (\d+) nt, products up to (\d+) bp$/, 'ajustes: hasta $1 mismatches, extremo 3\' exacto de $2 nt, productos de hasta $3 pb'],
  [/^binding sites: fwd (\d+), rev (\d+)$/, 'sitios de unión: directo $1, inverso $2'],
  [/^no enzyme gives a clean digest for this guide: genotype the amplicon by sequencing$/, 'ninguna enzima da una digestión limpia para esta guía: genotipa el amplicón por secuenciación'],
  [/^Made with Kerf( v[\d.]+)?( · [\d-]+)?\. Sizes are simulated: confirm edited plants by sequencing\. Temperatures marked "usual value" or "heuristic" are not verified\./, 'Hecho con Kerf$1$2. Los tamaños son simulados: confirma las plantas editadas por secuenciación. Las temperaturas marcadas como «valor habitual» o «heurístico» no están verificadas.'],
  [/^Editing report · guide /, 'Informe de edición · guía '],
  [/^Golden Gate programme \(verified\)$/, 'Programa Golden Gate (verificado)'],
  [/^Golden Gate programme \(heuristic: not from a verified protocol\)$/, 'Programa Golden Gate (heurístico: no procede de un protocolo verificado)'],
  [/^In silico PCR on the loaded genome$/, 'PCR in silico sobre el genoma cargado'],
  [/^Oligos to order \(guide cloning\)$/, 'Oligos a pedir (clonación de la guía)'],
  [/^Project$/, 'Proyecto'], [/^Guide$/, 'Guía'],
  [/^(author|name): /, (m, k) => (k === 'author' ? 'autor: ' : 'nombre: ')],
  [/^tier (\S+) · design score (\S+)/, 'categoría $1 · puntuación de diseño $2'],
  [/^sequence 5'-/, 'secuencia 5\'-'], [/^locus /, 'locus '],
  [/^forward 5'-/, 'directo 5\'-'], [/^reverse 5'-/, 'inverso 5\'-'],
  [/^vector: /, 'vector: '], [/^protospacer as transcribed: /, 'protoespaciador tal como se transcribe: ']
);
ES_FIX.push(
  [/adapted from the NEB BsaI\/BsmBI cycling programmes \(this tool has no verified programme for (\w+); (\d+) °C is the working temperature chosen for it here: confirm both with your supplier's manual\)\./, 'adaptado de los programas cíclicos de NEB para BsaI/BsmBI (esta herramienta no tiene un programa verificado para $1; $2 °C es la temperatura de trabajo elegida aquí: confirma ambos con el manual de tu proveedor).'],
  [/NEB lists 55 °C as BsmAI's reaction temperature \(about 50% activity at 37 °C\), so a 37 °C programme digests more slowly; BcoDI is NEB's 37 °C isoschizomer\./, 'NEB indica 55 °C como temperatura de reacción de BsmAI (aprox. 50% de actividad a 37 °C), así que un programa a 37 °C digiere más despacio; BcoDI es el isoesquizómero de NEB que trabaja a 37 °C.'],
  [/NEB lists 60 °C for BtgZI \(50% activity at 37 °C\); the ligase works in the 16 °C steps, not at 60 °C\./, 'NEB indica 60 °C para BtgZI (50% de actividad a 37 °C); la ligasa trabaja en los pasos de 16 °C, no a 60 °C.'],
  [/A plant Golden Gate paper \(Plants 2021, 10:2542\) uses AarI at 37 °C with a 0\.5 µM activating oligonucleotide; its cycling differs from this programme\./, 'Un artículo de Golden Gate en plantas (Plants 2021, 10:2542) usa AarI a 37 °C con 0,5 µM de oligonucleótido activador; su programa de ciclos difiere de este.'],
  [/ ?AarI needs its activating oligonucleotide in the reaction \(Thermo: 0\.5 µM final, in the AarI buffer\); the amount and cycling here are not from a verified protocol\./, ' AarI necesita su oligonucleótido activador en la reacción (Thermo: 0,5 µM finales, en el tampón de AarI); la cantidad y los ciclos de aquí no proceden de un protocolo verificado.']
);

const tx = s => (lang === 'es' ? ES_FIX.reduce((a, [r, t]) => a.replace(r, t), s) : s);
const warnList = ws => ws.length ? `<div class="note">${ws.map(w => '⚠ ' + esc(tx(w))).join('<br>')}</div>` : '';
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 1600); }
function copyText(text) { try { navigator.clipboard.writeText(text).then(() => toast(T('Copied', 'Copiado')), () => toast(T('Select and copy by hand', 'Selecciona y copia a mano'))); } catch (e) { toast(T('Select and copy by hand', 'Selecciona y copia a mano')); } }
function setLang(l) {
  lang = l; document.documentElement.lang = l; store.set('gl_lang', l);
  $('l-en').classList.toggle('on', l === 'en'); $('l-es').classList.toggle('on', l === 'es');
  document.querySelectorAll('[data-en]').forEach(el => { el.innerHTML = el.getAttribute('data-' + l); });
  try { fbApplyTemplate(); } catch (e) { /* form not built yet */ }
  document.querySelectorAll('[data-aria-en]').forEach(el => el.setAttribute('aria-label', el.getAttribute('data-aria-' + l)));
  document.querySelectorAll('option[data-en]').forEach(el => { el.textContent = el.getAttribute('data-' + l); });
  if (typeof renderRoute === 'function') { renderRoute(); refreshInsert(); refreshPrimers(); renderUniversal(); }
  try { stageTexts(); $('g-sp').dispatchEvent(new Event('input')); } catch (e) { /* page still loading */ }
  try { renderSupport(); updateVector(); } catch (e) { /* page still loading */ }
  startCounters(true);
}
$('l-en').onclick = () => setLang('en'); $('l-es').onclick = () => setLang('es');
function setTheme(t) { document.documentElement.setAttribute('data-theme', t); store.set('gl_theme', t); }
$('theme').onclick = () => { const cur = document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light'); setTheme(cur === 'dark' ? 'light' : 'dark'); };
const VIEWS = ['home', 'guides', 'insert', 'primers', 'pcr', 'gel', 'projects', 'route', 'about'];
function closeMenus() { document.querySelectorAll('#tabs .grp').forEach(g => { g.classList.remove('open'); g.querySelector('.gbtn').setAttribute('aria-expanded', 'false'); }); }
document.querySelectorAll('#tabs .gbtn').forEach(btn => btn.addEventListener('click', e => { e.stopPropagation(); const g = btn.parentNode, was = g.classList.contains('open'); closeMenus(); if (!was) { g.classList.add('open'); btn.setAttribute('aria-expanded', 'true'); } }));
document.addEventListener('click', closeMenus); document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });
function go(v) {
  VIEWS.forEach(u => $('view-' + u).classList.toggle('on', u === v));
  document.querySelectorAll('#tabs button[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  document.querySelectorAll('#tabs .grp').forEach(g => g.querySelector('.gbtn').classList.toggle('on', !!g.querySelector('[data-view="' + v + '"]'))); closeMenus();
  if (v === 'insert') refreshInsert(); if (v === 'primers') refreshPrimers(); if (v === 'route') renderRoute(); if (v === 'projects') renderProjects();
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
/* ---------- live layer: DNA helix, enzyme ticker, pointer glow ---------- */
document.documentElement.classList.add('js');
const reduceMotion = matchMedia('(prefers-reduced-motion:reduce)').matches;
function buildHelix() {
  const svg = $('helix'); if (!svg) return;
  const W = 300, H = 380, N = 56, RUNGS = 18, NS = 'http://www.w3.org/2000/svg', mk = (t, at) => { const e = document.createElementNS(NS, t); for (const k in at) e.setAttribute(k, at[k]); svg.appendChild(e); return e; };
  const sA = mk('path', { fill: 'none', stroke: 'var(--accent)', 'stroke-width': 5, 'stroke-linecap': 'round', opacity: .9 }), sB = mk('path', { fill: 'none', stroke: 'var(--leaf)', 'stroke-width': 5, 'stroke-linecap': 'round', opacity: .9 });
  const rungs = [], ends = [];
  for (let k = 0; k < RUNGS; k++) { rungs.push(mk('line', { stroke: 'var(--muted)', 'stroke-width': 2.2, 'stroke-linecap': 'round' })); ends.push([mk('circle', { r: 4 }), mk('circle', { r: 4 })]); }
  const scan = mk('rect', { x: 20, width: W - 40, height: 3, rx: 1.5, fill: 'var(--leaf)', opacity: 0 });
  function frame(t) {
    const ph = t / 1400, amp = 82, cx = W / 2; let dA = '', dB = '';
    for (let i = 0; i <= N; i++) { const y = 16 + i * (H - 32) / N, a = i / N * Math.PI * 3 + ph; dA += (i ? 'L' : 'M') + (cx + amp * Math.sin(a)).toFixed(1) + ',' + y.toFixed(1); dB += (i ? 'L' : 'M') + (cx - amp * Math.sin(a)).toFixed(1) + ',' + y.toFixed(1); }
    sA.setAttribute('d', dA); sB.setAttribute('d', dB);
    const sy = ((t / 38) % (H + 60)) - 30; scan.setAttribute('y', sy.toFixed(1)); scan.setAttribute('opacity', (.55 * Math.sin(Math.PI * Math.min(1, Math.max(0, (sy + 30) / (H + 60))))).toFixed(2));
    for (let k = 0; k < RUNGS; k++) {
      const y = 28 + k * (H - 56) / (RUNGS - 1), a = (y - 16) / (H - 32) * Math.PI * 3 + ph, x1 = cx + amp * Math.sin(a), x2 = cx - amp * Math.sin(a), near = Math.abs(y - sy) < 16, z = Math.cos(a);
      const L = rungs[k]; L.setAttribute('x1', x1.toFixed(1)); L.setAttribute('x2', x2.toFixed(1)); L.setAttribute('y1', y.toFixed(1)); L.setAttribute('y2', y.toFixed(1));
      L.setAttribute('stroke', near ? 'var(--leaf)' : 'var(--muted)'); L.setAttribute('opacity', (near ? 1 : .22 + .3 * (z + 1) / 2).toFixed(2)); L.setAttribute('stroke-width', near ? 3.4 : 2.2);
      const [c1, c2] = ends[k]; c1.setAttribute('cx', x1.toFixed(1)); c1.setAttribute('cy', y.toFixed(1)); c2.setAttribute('cx', x2.toFixed(1)); c2.setAttribute('cy', y.toFixed(1));
      c1.setAttribute('fill', 'var(--accent)'); c2.setAttribute('fill', 'var(--leaf)'); c1.setAttribute('r', (3.2 + 1.6 * (z + 1) / 2).toFixed(1)); c2.setAttribute('r', (3.2 + 1.6 * (1 - z) / 2).toFixed(1));
    }
  }
  frame(0); if (reduceMotion) return;
  let raf = 0; const loop = t => { if (document.hidden || !$('view-home').classList.contains('on')) { raf = 0; return; } frame(t); raf = requestAnimationFrame(loop); };
  const start = () => { if (!raf) raf = requestAnimationFrame(loop); };
  document.addEventListener('visibilitychange', start); document.querySelectorAll('[data-view],[data-go]').forEach(el => el.addEventListener('click', () => setTimeout(start, 80))); start();
}
function buildTicker() {
  const t = $('ticker'); if (!t) return; const tip = Object.keys(GL.GG), plain = Object.keys(GL.ENZYMES).filter(n => !tip.includes(n)).sort(() => 0).slice(0, 60);
  const html = [...tip.map(n => `<span class="g">${n}</span>`), ...plain.map(n => `<span>${n}</span>`)].join('');
  t.innerHTML = html + html;
}
document.addEventListener('pointermove', e => { const c = e.target.closest && e.target.closest('.fcard'); if (!c) return; const r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px'); });

/* ---------- heavy work runs off the main thread (a Web Worker holds the genome) ---------- */
function makeApi(GL) {
  let genome = null;
  const info = () => genome ? { count: genome.length, bp: genome.reduce((a, c) => a + c.seq.length, 0), names: genome.slice(0, 6).map(c => c.name) } : null;
  async function parseStream(file, progress) {
    let stream = file.stream();
    const gz = /\.gz$/i.test(file.name); if (gz && typeof DecompressionStream !== 'undefined') stream = stream.pipeThrough(new DecompressionStream('gzip'));
    const dec = new TextDecoder(), reader = stream.getReader(), recs = []; let name = null, chunks = [], rest = '', read = 0, lastP = 0;
    const push = () => { if (name !== null) recs.push({ name, seq: chunks.join('').toUpperCase().replace(/[^ACGT]/g, 'N') }); };
    const feed = text => { for (let line of text.split('\n')) { line = line.trim(); if (!line) continue;
      if (line[0] === '>') { push(); const h = line.slice(1).trim(); name = h ? h.split(/\s+/)[0] : ''; chunks = []; } else if (name !== null) chunks.push(line); } };
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      read += value.length; const txt = rest + dec.decode(value, { stream: true }), cut = txt.lastIndexOf('\n');
      if (cut < 0) { rest = txt; continue; } rest = txt.slice(cut + 1); feed(txt.slice(0, cut));
      if (progress && !gz && read - lastP > 4e6) { lastP = read; progress(read / file.size); }
    }
    feed(rest + dec.decode()); push(); return recs;
  }
  return {
    ping: async () => 'pong',
    async loadFile(file, progress) { genome = await parseStream(file, progress); return info(); },
    async loadText(text) { genome = GL.parseFasta(text); return info(); },
    async clear() { genome = null; return null; },
    async context(a) { const rec = genome.find(x => x.name === a.chrom), lo = Math.max(1, a.lo), hi = Math.min(rec.seq.length, a.hi); return { ctx: rec.seq.slice(lo - 1, hi), ctxStart: lo }; },
    async design(a, progress) {
      let records = a.records, region = null;
      if (a.regionTxt) {
        if (!genome) throw new Error('A region needs a genome loaded (see "Optional: genome").');
        const m = /^([^:\s]+):([\d,]+)-([\d,]+)$/.exec(a.regionTxt); if (!m) throw new Error('Region must look like Chr1:1000-3000.');
        const s = +m[2].replace(/,/g, ''), e = +m[3].replace(/,/g, ''), rec = genome.find(r => r.name === m[1]);
        if (!rec) throw new Error(`Sequence ${m[1]} not found in the genome.`); if (s < 1 || s > e || e > rec.seq.length) throw new Error('Region is outside the sequence.');
        records = [{ name: m[1], seq: rec.seq.slice(s - 1, e) }]; region = { chrom: m[1], offset: s - 1 };
      }
      const guides = GL.collectGuides(records, a.promoter, region);
      if (!guides.length) throw new Error('No NGG guides found in the target.');
      let rows, scanned = 0;
      if (genome) {
        progress && progress({ phase: 'scan', n: guides.length, p: 0 });
        const order = guides.map((g, i) => i).sort((x, y) => guides[y].designScore - guides[x].designScore || guides[x].start - guides[y].start);
        const scanIdx = order.slice(0, 500).sort((x, y) => x - y), scanGuides = scanIdx.map(i => guides[i]);
        const hits = await GL.scanGenome(genome, scanGuides, a.maxMm, p => progress && progress({ phase: 'scan', n: guides.length, p }));
        const sums = GL.summarise(scanGuides, hits, a.maxMm, 3, true);
        const keep = scanIdx.map((gi, k) => ({ g: guides[gi], s: sums[k] }));
        rows = GL.rankRows(keep.map(x => x.g), keep.map(x => x.s)); scanned = scanIdx.length < guides.length ? guides.length : 0;
      } else rows = GL.rankRows(guides, null);
      return { rows, records, region, scanned, hadGenome: !!genome };
    },
    async buildAssay(a) { return GL.buildAssay(a.g, a.ctx, a.ctxStart, genome, a.pol); },
    async knockinPlan(a) { return GL.knockinPlan(a.ctx, a.cutLocal, a.ins, a.al, a.ar, genome); },
    async deletionPlan(a) { return GL.deletionPlan(a.ctx, a.ca, a.cb, genome); },
    async insilicoPcr(a) { if (!genome) throw new Error('Load a genome first (Guides tab, "Optional: genome").'); return GL.insilicoPcr(genome, a.fwd, a.rev, a.opts); }
  };
}
const Heavy = (() => {
  const local = makeApi(GL), pending = new Map(); let worker = null, seq = 0, mode = 'worker', ready;
  const fallback = why => { mode = 'local'; try { worker && worker.terminate(); } catch (e) { /* nothing to do */ } worker = null; pending.forEach(p => p.reject(new Error(why))); pending.clear(); };
  ready = new Promise(res => {
    try {
      const code = document.getElementById('core-src').textContent + '\n' + makeApi.toString() +
        '\nconst __api = makeApi(self.GL); self.onmessage = async e => { const { id, fn, arg } = e.data; try { const r = await __api[fn](arg, p => self.postMessage({ id, progress: p })); self.postMessage({ id, result: r }); } catch (err) { self.postMessage({ id, error: err.message }); } };';
      worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
      worker.onmessage = e => { const d = e.data, p = pending.get(d.id); if (!p) return; if (d.progress !== undefined) { p.onProgress && p.onProgress(d.progress); return; } pending.delete(d.id); d.error ? p.reject(new Error(d.error)) : p.resolve(d.result); };
      worker.onerror = () => { fallback('worker failed'); res(); };
      const id = ++seq; pending.set(id, { resolve: () => res(), reject: () => res() }); worker.postMessage({ id, fn: 'ping' });
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); fallback('worker did not start'); res(); } }, 2500);
    } catch (e) { mode = 'local'; res(); }
  });
  return {
    get mode() { return mode; },
    async call(fn, arg, onProgress) {
      await ready;
      if (mode === 'local') return local[fn](arg, onProgress);
      return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject, onProgress }); worker.postMessage({ id, fn, arg }); });
    }
  };
})();

/* ---------- files ---------- */
async function readFile(file) {
  if (file.name.endsWith('.gz') && 'DecompressionStream' in window) return await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return await file.text();
}
$('tfile').onchange = async e => { if (e.target.files[0]) $('target').value = await readFile(e.target.files[0]); };
$('vfile').onchange = async e => { if (e.target.files[0]) { $('vtext').value = await readFile(e.target.files[0]); updateVector(); } };
$('gfile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  $('ginfo').textContent = 'Reading genome...'; $('go').disabled = true;
  try { ginfo = await Heavy.call('loadFile', f, p => { $('ginfo').textContent = `Reading genome... ${(100 * p).toFixed(0)}%`; });
    $('ginfo').textContent = `${ginfo.count} sequence(s), ${(ginfo.bp / 1e6).toFixed(2)} Mb loaded: ${ginfo.names.join(', ')}${ginfo.count > 6 ? '...' : ''}`;
  } catch (err) { ginfo = null; $('ginfo').textContent = 'Could not read the genome: ' + err.message; }
  $('go').disabled = false;
};
async function loadExampleGenome() {
  const recs = GL.parseFasta(EXAMPLE_GENOME); ginfo = await Heavy.call('loadText', EXAMPLE_GENOME);
  $('ginfo').textContent = `Example genome loaded (${recs.length} synthetic sequences, ${(recs.reduce((a, c) => a + c.seq.length, 0) / 1e3).toFixed(1)} kb). Not a real organism.`;
  return recs;
}
$('ex').onclick = async () => {
  const recs = await loadExampleGenome();
  $('target').value = '>example_target (chr1:800-2400 of the synthetic example genome)\n' + recs.find(r => r.name === 'chr1').seq.slice(799, 2400).replace(/(.{70})/g, '$1\n');
  $('region').value = '';
};
$('vex').onclick = () => {
  $('vsel').value = 'fasta'; $('vsel').dispatchEvent(new Event('change', { bubbles: true }));
  $('vtext').value = EXAMPLE_VECTOR; $('vtext').dispatchEvent(new Event('input', { bubbles: true }));
};
$('p-ex').onclick = async () => {
  const recs = await loadExampleGenome(); const chr1 = recs.find(r => r.name === 'chr1').seq;
  const rc = s => s.split('').reverse().map(c => ({ A: 'T', C: 'G', G: 'C', T: 'A' }[c])).join('');
  const i = chr1.indexOf(DEMO.F1), j = chr1.indexOf(rc(DEMO.R1)) + DEMO.R1.length;
  $('pstage').value = 'plant'; $('pstage').dispatchEvent(new Event('change', { bubbles: true }));
  $('pf').value = DEMO.F1; $('pr').value = DEMO.R1; $('p-amp').value = chr1.slice(i, j); $('pa').value = j - i;
  $('pgo').click();
};
$('gel-ex').onclick = () => { $('gel-lanes').value = 'WT: 600\nedited: 600, 380, 220\nempty vector: 250'; $('gel-go').click(); };


/* ---------- vector ---------- */
let currentVector = null;
function updateVector() {
  const v = $('vsel').value;
  $('vfasta').classList.toggle('hidden', v !== 'fasta'); $('vcustom').classList.toggle('hidden', v !== 'custom'); $('venzbox').classList.toggle('hidden', v !== 'fasta');
  const box = $('vstatus'); box.innerHTML = ''; currentVector = null;
  try {
    if (v === 'phee401e') { currentVector = GL.PRESETS.phee401e; box.innerHTML = `<div class="note ok">${esc(tx(currentVector.source))}</div>`; }
    else if (v === 'custom') {
      const f = $('cf').value.trim().toUpperCase(), r = $('cr').value.trim().toUpperCase();
      if (f || r) { if (/[^ACGT]/.test(f + r) || !f || !r) throw new Error("Tails must be A/C/G/T and both filled in."); currentVector = { name: 'custom', enzyme: 'user-defined', fwdTail: f, revTail: r, revSkipsFirst: $('cs').checked, gMode: $('cg').value, verified: false, source: 'defined by the user; kerf has not checked these overhangs' }; }
    } else {
      const recs = GL.cleanSequence($('vtext').value); if (!recs.length) return;
      const enz = $('venz').value, rep = GL.scanSlot(recs[0].seq, enz);
      let html = `<div class="note ${GL.slotOk(rep) ? 'ok' : 'err'}"><b>${esc(recs[0].name)}</b>: ${rep.length} bp. Sites: + strand [${rep.forwardSites.map(p => p + 1)}], − strand [${rep.reverseSites.map(p => p + 1)}].`;
      if (rep.leftOverhang) html += ` Overhangs (top-strand reading): left <code>${rep.leftOverhang}</code>, right <code>${rep.rightOverhang}</code>; piece released ${rep.removedBp} bp.`;
      for (const p of rep.problems) html += `<br>⚠ ${esc(p)}`;
      box.innerHTML = html + '</div>';
      if (GL.slotOk(rep)) currentVector = GL.vectorFromSequence(recs[0].seq, enz, recs[0].name).vec;
    }
  } catch (err) { box.innerHTML = `<div class="note err">${esc(err.message)}</div>`; }
}
['vsel', 'venz', 'vtext', 'cf', 'cr', 'cg', 'cs'].forEach(id => $(id).addEventListener('input', updateVector));
updateVector();

/* ---------- design ---------- */
function showMsg(html, cls = '') { $('msg').innerHTML = html ? `<div class="note ${cls}">${html}</div>` : ''; }
let badLetters = 0;
$('go').onclick = async () => {
  badLetters = 0; showMsg(''); $('results').classList.add('hidden'); $('detail').classList.add('hidden');
  try {
    const promoter = $('promoter').value, maxMm = +$('mm').value, regionTxt = $('region').value.trim();
    let records = null;
    if (regionTxt) { if (!ginfo) throw new Error('A region needs a genome loaded (see "Optional: genome").'); }
    else {
      records = GL.cleanSequence($('target').value); if (!records.length) throw new Error('Paste a target sequence first (or load the example).');
      const raw = $('target').value.split('\n').filter(l => !l.startsWith('>')).join('').replace(/[^A-Za-z]/g, ''), odd = (raw.match(/[^ACGTNacgtn]/g) || []).length;
      if (odd) badLetters = odd;
      if (records.reduce((a, r) => a + r.seq.length, 0) < 23) throw new Error('The sequence is too short.');
    }
    $('go').disabled = true; $('status').textContent = 'Finding guides...';
    const t0 = Date.now();
    const res = await Heavy.call('design', { records, regionTxt, promoter, maxMm }, p => {
      $('status').textContent = `Searching ${p.n} guides across the genome... ${(100 * p.p).toFixed(0)}% · ${Math.round((Date.now() - t0) / 1000)} s`;
      $('bar').style.display = 'block'; $('barfill').style.width = (100 * p.p).toFixed(0) + '%';
    });
    state = { rows: res.rows, records: res.records, region: res.region, maxMm: res.hadGenome ? maxMm : null, promoter, scanned: res.scanned };
    $('bar').style.display = 'none'; $('status').textContent = '';
    if (state.scanned) showMsg(`Only the 500 best-designed of ${state.scanned} guides were searched against the genome.`);
    else if (badLetters) showMsg(`${badLetters} letter${badLetters > 1 ? 's' : ''} other than A/C/G/T/N ${badLetters > 1 ? 'were' : 'was'} read as N: guides cannot include them.`, 'warn');
    else if (!res.hadGenome) showMsg('No genome loaded: guides are ranked by design rules only, without an off-target search.');
    renderResults();
  } catch (err) { showMsg(esc(err.message) + (badLetters ? ` ${badLetters} letter${badLetters > 1 ? 's' : ''} other than A/C/G/T/N ${badLetters > 1 ? 'were' : 'was'} read as N, and no guide can include an N.` : ''), 'err'); $('bar').style.display = 'none'; $('status').textContent = ''; }
  $('go').disabled = false;
};

function visibleRows() {
  const ok = { recommended: $('f-rec').checked, usable: $('f-use').checked, avoid: $('f-avoid').checked };
  const v = state.rows.filter(r => ok[r.tier] && (!$('f-rflp').checked || r.g.rflp.length) && (!$('f-cds').checked || !geneActive() || (cutKind(r.g) === 'cds')));
  if ($('f-first').checked) v.sort((a, b) => GL.TIER_ORDER[a.tier] - GL.TIER_ORDER[b.tier] || (b.g.rflp.length > 0) - (a.g.rflp.length > 0)); // stable: keeps the ranking inside each group
  return v;
}
function renderResults() {
  const rows = state.rows, c = { recommended: 0, usable: 0, avoid: 0 }; rows.forEach(r => c[r.tier]++);
  const rf = rows.filter(r => r.g.rflp.length && r.tier === 'recommended').length;
  $('summary').innerHTML = `<div><b>${c.recommended}</b>Recommended</div><div><b>${c.usable}</b>Usable</div><div><b>${c.avoid}</b>Avoid</div><div><b>${rf}</b>Recommended + digest-genotypable</div>`;
  const vis = visibleRows();
  $('tbody').innerHTML = vis.map((r, i) => {
    const g = r.g, s = r.s, ot = s ? Object.entries(s.counts).map(([k, v]) => `${k}mm: ${v}`).join(', ') : '<span class="small">not searched</span>';
    return `<tr data-i="${state.rows.indexOf(r)}"><td><span class="pill ${r.tier}">${r.tier}</span></td><td class="mono">${g.seq} <span class="small">${g.pam}</span><br><span class="small">${g.id}</span></td><td class="small">${esc(GL.locus(g))}${geneBadge(g)}</td><td>${(100 * g.gc).toFixed(0)}%</td><td>${g.designScore}</td><td>${s ? s.specificity.toFixed(0) : 'n/a'}</td><td class="small">${ot}</td><td>${g.rflp.map(e => `<span class="enz">${e}</span>`).join('') || `<span class="small">${T('none', 'ninguna')}</span>`}</td><td>${r.notes.length ? `<ul class="n">${r.notes.map(n => `<li>${esc(tx(n))}</li>`).join('')}</ul>` : `<span class="small">${T('no concerns', 'sin problemas')}</span>`}</td></tr>`;
  }).join('') || `<tr><td colspan="9" class="small">${T('No guides match the filters.', 'Ninguna guía cumple los filtros.')}</td></tr>`;
  document.querySelectorAll('#tbody tr[data-i]').forEach(tr => tr.onclick = () => selectGuide(+tr.dataset.i));
  $('results').classList.remove('hidden'); $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
['f-rec', 'f-use', 'f-avoid', 'f-rflp', 'f-first', 'f-cds'].forEach(id => $(id).onchange = () => state && renderResults());

function download(name, text) {
  // Some viewers block downloads, so the table is also shown with a Copy button.
  let box = $('export'); if (!box) { box = document.createElement('div'); box.id = 'export'; box.className = 'card'; box.style.margin = '12px 0'; $('results').appendChild(box); }
  box.innerHTML = `<h3>${esc(name)}</h3><textarea id="exta" readonly style="min-height:110px;white-space:pre">${esc(text)}</textarea><div class="actions" style="margin-top:8px"><button class="btn ghost" id="excopy">Copy</button>${window.self === window.top ? '<button class="btn ghost" id="exdl">Download file</button>' : ''}<span class="small">Paste into a spreadsheet or your oligo order form.</span></div>`;
  $('excopy').onclick = () => { $('exta').select(); try { navigator.clipboard.writeText(text).then(() => { $('excopy').textContent = 'Copied'; }, () => { document.execCommand('copy'); }); } catch (e) { document.execCommand('copy'); } };
  if ($('exdl')) $('exdl').onclick = () => { try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/tab-separated-values' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); } catch (e) {} };
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
$('dl-tsv').onclick = () => {
  if (!state || !state.rows) return;
  const head = ['tier', 'guide_id', 'locus', 'strand', 'protospacer', 'pam', 'gc_percent', 'design_score', 'specificity', 'offtargets_by_mismatch', 'digest_enzymes', 'notes'];
  const lines = [head.join('\t')].concat(state.rows.map(r => [r.tier, r.g.id, GL.locus(r.g), r.g.strand, r.g.seq, r.g.pam, (100 * r.g.gc).toFixed(0), r.g.designScore, r.s ? r.s.specificity.toFixed(0) : 'n/a', r.s ? Object.entries(r.s.counts).map(([k, v]) => `${k}:${v}`).join(',') : 'n/a', r.g.rflp.join(','), r.notes.join('; ')].join('\t')));
  download('kerf_guides.tsv', lines.join('\n') + '\n');
};
$('dl-order').onclick = () => {
  if (!state || !state.rows) return;
  if (!currentVector) return showMsg('Choose a valid vector first (step 2).', 'err');
  const best = state.rows.filter(r => r.tier !== 'avoid').slice(0, 5), lines = ['guide_id\toligo\tsequence_5to3\tlength'];
  for (const r of best) { const o = GL.designOligos(r.g.seq, currentVector, r.g.id); lines.push(`${r.g.id}\t${r.g.id}_F\t${o.forward}\t${o.forward.length}`, `${r.g.id}\t${r.g.id}_R\t${o.reverse}\t${o.reverse.length}`); }
  download('kerf_order_sheet.tsv', lines.join('\n') + '\n');
};

/* ---------- detail ---------- */
function copyBtn(text) { return `<button class="copy" onclick="try{navigator.clipboard.writeText('${text}')}catch(e){};this.textContent='copied';setTimeout(()=>this.textContent='copy',900)">copy</button>`; }
function planHtml(plan) {
  return `<pre>${esc(plan.steps.map(tx).join('\n'))}</pre>` + (plan.warnings.length ? `<div class="note">${plan.warnings.map(w => '⚠ ' + esc(tx(w))).join('<br>')}</div>` : '') + `<details><summary>Notes and sources</summary><ul class="n">${plan.notes.map(n => `<li>${esc(tx(n))}</li>`).join('')}</ul></details>`;
}
/* ---------- saved projects (browser storage, with JSON backup) ---------- */
const kstore = (() => {
  let data = null, ok = true;
  try { const k = '__kerf_t'; localStorage.setItem(k, '1'); localStorage.removeItem(k); } catch (e) { ok = false; }
  const load = () => { if (data) return data; try { const t = ok ? localStorage.getItem('kerf.v1') : null; data = t ? GL.parseBackup(t) : GL.emptyStore(); } catch (e) { data = GL.emptyStore(); } return data; };
  const save = () => { if (!ok) return false; try { localStorage.setItem('kerf.v1', JSON.stringify(data)); return true; } catch (e) { ok = false; return false; } };
  return { load, save, set: d => { data = d; return save(); }, get ok() { return ok; } };
})();
function download(name, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain' })), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const fileSafe = x => String(x || 'kerf').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'kerf';
const today = () => new Date().toISOString().slice(0, 10);

/* ---------- printable protocol sheet / editing report ---------- */
let sheetCur = null, sheetCtx = null;
function activeProject() { const d = kstore.load(); return d.projects.find(p => p.id === d.profile.active) || null; }
function buildSheet() {
  const { r, g, vec } = sheetCtx, a = app.sel && app.sel.row === r ? app.sel.assay : null;
  let oligos = null, gg = null;
  if (vec) { try { oligos = GL.designOligos(g.seq, vec, g.id); } catch (e) { oligos = null; }
    const en = String(vec.enzyme || '').match(/^[A-Za-z0-9]+/); if (en) { try { gg = GL.ggProgram(en[0], 1); } catch (e) { gg = null; } } }
  const polEl = $('apol'), pj = activeProject(), d0 = kstore.load();
  const pair = a ? a.pair.fwd.seq + '/' + a.pair.rev.seq : '';
  const sh = GL.protocolSheet({ guide: { seq: g.seq, pam: g.pam, id: g.id, locus: GL.locus(g), tier: r.tier, designScore: g.designScore, specificity: r.s ? r.s.specificity : null, rflp: g.rflp },
    oligos, vector: vec ? { name: vec.name, enzyme: vec.enzyme } : null, gg,
    assay: a ? { polymerase: polEl ? polEl.value : '', pair: a.pair, ampliconBp: a.ampliconSeq.length, pcr: a.pcr, chosen: a.chosen } : null,
    isp: a && lastIsp && lastIsp.key === pair ? lastIsp.r : null, multiplex: lastMx && lastMx.seqs.includes(g.seq) ? lastMx.plan : null,
    project: pj ? { name: pj.name, species: pj.species, notes: pj.notes } : null, author: d0.profile.name,
    version: GL.VERSION, date: today(), tr: lang === 'es' ? tx : null });
  let html = sh.html;
  if (a && a.chosen) { const c = a.chosen;
    const gel = GL.gelLanesSvg([{ label: T('wild type', 'silvestre'), sizes: c.wt }, { label: T('heterozyg.', 'heterocigoto'), sizes: [...c.wt, ...c.edited] }, { label: T('edited', 'editado'), sizes: c.edited }]);
    html = html.replace('<p class="foot">', `<h2>${T('Expected gel (simulation)', 'Gel esperado (simulación)')}</h2><div class="gel">${gel}</div><p class="foot">`); }
  return { sh, html, hasAssay: !!a };
}
function fillSheetProjects() {
  const d = kstore.load(), sel = $('sheet-proj');
  sel.innerHTML = `<option value="">${T('No project', 'Sin proyecto')}</option>` + d.projects.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('') + `<option value="__new">${T('+ New project...', '+ Nuevo proyecto...')}</option>`;
  sel.value = d.profile.active || '';
}
function showSheet() {
  const b = buildSheet(); sheetCur = b.sh; $('sheet-body').innerHTML = b.html;
  $('sheet-hint').textContent = b.hasAssay ? '' : T('The genotyping assay was not ready, so this sheet has no PCR section.', 'El ensayo de genotipado no estaba listo, así que la hoja no incluye la PCR.');
}
function openSheet(r, g, vec) {
  try {
    sheetCtx = { r, g, vec }; fillSheetProjects(); showSheet();
    $('sheet').classList.remove('hidden'); $('sheet').scrollTop = 0; document.body.style.overflow = 'hidden';
  } catch (e) { toast(esc(tx(e.message))); }
}
function closeSheet() { $('sheet').classList.add('hidden'); document.body.style.overflow = ''; }
$('sheet-close').onclick = closeSheet;
$('sheet-copy').onclick = () => copyText(sheetCur ? sheetCur.text : '');
$('sheet-md').onclick = () => { if (!sheetCur) return; download(fileSafe(sheetCur.title) + '.md', sheetCur.md, 'text/markdown'); };
$('sheet-proj').onchange = () => {
  const sel = $('sheet-proj'), d = kstore.load();
  if (sel.value === '__new') { closeSheet(); go('projects'); $('pj-new-name').focus(); return; }
  d.profile.active = sel.value; kstore.save(); showSheet();
};
$('sheet-save').onclick = () => {
  try {
    const d = kstore.load(); if (!d.profile.active) throw new Error(T('choose or create a project first', 'elige o crea primero un proyecto'));
    GL.addReport(d, d.profile.active, sheetCur, today()); const ok = kstore.save();
    toast(ok ? T('Saved in your project.', 'Guardado en tu proyecto.') : T('Saved for this session only: this browser does not allow storing data. Export a backup from the Projects tab.', 'Guardado solo en esta sesión: este navegador no permite almacenar datos. Exporta una copia desde Proyectos.'));
  } catch (e) { toast(esc(tx(e.message))); }
};
$('sheet-print').onclick = () => {
  document.body.classList.add('printing-sheet');
  const done = () => document.body.classList.remove('printing-sheet'); window.addEventListener('afterprint', done, { once: true });
  try { window.print(); } catch (e) { done(); toast(T('Printing is blocked here: use Download .md or Copy as text, or open the page in its own tab.', 'Aquí está bloqueada la impresión: usa Descargar .md o Copiar como texto, o abre la página en su propia pestaña.')); }
  setTimeout(done, 4000);
};
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('sheet').classList.contains('hidden')) closeSheet(); });

/* ---------- Projects tab ---------- */
let pjOpen = null;
function renderProjects() {
  const d = kstore.load();
  $('pj-where').className = 'note' + (kstore.ok ? '' : ' err');
  $('pj-where').textContent = kstore.ok ? T('There is no account or server: your projects are saved only in this browser, on this device. Export a backup now and then (and to move to another device).', 'No hay cuenta ni servidor: tus proyectos se guardan solo en este navegador, en este dispositivo. Exporta una copia de vez en cuando (y para pasarlos a otro dispositivo).')
    : T('This browser (or viewer) does not allow saving data, so projects last only until you close the page. Export a backup before leaving.', 'Este navegador (o visor) no permite guardar datos, así que los proyectos duran solo hasta cerrar la página. Exporta una copia antes de salir.');
  if (document.activeElement !== $('pj-name')) $('pj-name').value = d.profile.name;
  $('pj-list').innerHTML = d.projects.length ? d.projects.map(p => `<section class="panel" data-pid="${esc(p.id)}"><h2>${esc(p.name)} ${d.profile.active === p.id ? `<span class="tag v">${T('active', 'activo')}</span>` : ''}</h2>
    <p class="small">${esc(p.species)}${p.species && p.created ? ' · ' : ''}${esc(p.created)}</p>${p.notes ? `<p>${esc(p.notes)}</p>` : ''}
    <div class="actions"><button class="btn ghost" data-act="activate">${T('Make active', 'Hacer activo')}</button><button class="btn ghost" data-act="delp">${T('Delete project', 'Borrar proyecto')}</button></div>
    ${p.items.length ? `<table><tr><th>${T('Saved report', 'Informe guardado')}</th><th>${T('Date', 'Fecha')}</th><th></th></tr>${p.items.map(it => `<tr data-iid="${esc(it.id)}"><td>${esc(it.title)}</td><td>${esc(it.ts)}</td><td><button class="btn ghost" data-act="view">${T('View', 'Ver')}</button> <button class="btn ghost" data-act="md">.md</button> <button class="btn ghost" data-act="deli">${T('Delete', 'Borrar')}</button></td></tr>`).join('')}</table>` : `<p class="small">${T('No saved reports yet. Open a guide, press "Protocol sheet" and "Save to project".', 'Aún no hay informes guardados. Abre una guía, pulsa "Hoja de protocolo" y "Guardar en proyecto".')}</p>`}</section>`).join('')
    : `<div class="note">${T('No projects yet. Create one above.', 'Aún no hay proyectos. Crea uno arriba.')}</div>`;
}
$('pj-list').onclick = e => {
  const btn = e.target.closest('button[data-act]'); if (!btn) return;
  const pe = btn.closest('[data-pid]'), d = kstore.load(), p = d.projects.find(x => x.id === pe.dataset.pid); if (!p) return;
  const ie = btn.closest('[data-iid]'), it = ie && p.items.find(x => x.id === ie.dataset.iid), act = btn.dataset.act;
  if (act === 'activate') { d.profile.active = p.id; kstore.save(); }
  else if (act === 'view' && it) { sheetCur = { title: it.title, sections: it.sections, foot: it.foot, md: GL.sheetToMd(it.title, it.sections, it.foot), text: it.sections.reduce((a, x) => a + `== ${x.h} ==\n${x.lines.join('\n')}\n\n`, it.title + '\n\n') + it.foot };
    sheetCtx = null; $('sheet-body').innerHTML = GL.sheetToHtml(it.title, it.sections, it.foot); fillSheetProjects(); $('sheet-hint').textContent = T('Saved report (read only).', 'Informe guardado (solo lectura).'); $('sheet').classList.remove('hidden'); document.body.style.overflow = 'hidden'; return; }
  else if (act === 'md' && it) download(fileSafe(p.name + '-' + it.title) + '.md', GL.sheetToMd(it.title, it.sections, it.foot), 'text/markdown');
  else if (act === 'deli' || act === 'delp') { if (btn.dataset.sure !== '1') { btn.dataset.sure = '1'; btn.textContent = T('Sure? Click again', '¿Seguro? Pulsa otra vez'); setTimeout(() => { btn.dataset.sure = ''; renderProjects(); }, 4000); return; }
    if (act === 'delp') { d.projects = d.projects.filter(x => x !== p); if (d.profile.active === p.id) d.profile.active = ''; } else p.items = p.items.filter(x => x !== it); kstore.save(); }
  renderProjects();
};
$('pj-create').onclick = () => {
  const m = $('pj-msg'), name = $('pj-new-name').value.trim();
  try {
    if (!name) throw new Error(T('give the project a name', 'ponle un nombre al proyecto'));
    const d = kstore.load(); if (d.projects.length >= 200) throw new Error(T('there are already 200 projects: delete some first', 'ya hay 200 proyectos: borra alguno primero'));
    const p = { id: GL.newId(), name: name.slice(0, 80), species: $('pj-new-sp').value.trim().slice(0, 80), notes: $('pj-new-notes').value.trim().slice(0, 600), created: today(), items: [] };
    d.projects.push(p); d.profile.active = p.id; const ok = kstore.save();
    $('pj-new-name').value = $('pj-new-sp').value = $('pj-new-notes').value = ''; m.innerHTML = ok ? '' : `<div class="note err">${T('Created, but this browser does not allow storing data: export a backup before leaving.', 'Creado, pero este navegador no permite guardar datos: exporta una copia antes de salir.')}</div>`; renderProjects();
  } catch (e) { m.innerHTML = `<div class="note err">${esc(tx(e.message))}</div>`; }
};
$('pj-name').oninput = () => { const d = kstore.load(); d.profile.name = $('pj-name').value.slice(0, 60); kstore.save(); };
$('pj-export').onclick = () => download('kerf-backup-' + today() + '.json', JSON.stringify(kstore.load(), null, 1), 'application/json');
$('pj-import').onchange = async e => {
  const f = e.target.files[0], m = $('pj-msg'); e.target.value = ''; if (!f) return;
  try {
    if (f.size > 5e6) throw new Error(T('the file is larger than 5 MB: it is not a Kerf backup', 'el archivo pesa más de 5 MB: no es una copia de Kerf'));
    const inc = GL.parseBackup(await f.text()), merged = GL.mergeStores(kstore.load(), inc); kstore.set(merged);
    m.innerHTML = `<div class="note">${T('Imported', 'Importado')}: ${inc.projects.length} ${T('projects', 'proyectos')}.</div>`; renderProjects();
  } catch (err) { m.innerHTML = `<div class="note err">${esc(tx(err.message))}</div>`; }
};
const SUPPORT = { repo: 'https://github.com/Print-Samuel/kerf', sponsors: '', kofi: 'https://ko-fi.com/kerf_crispr', other: '' };
function renderSupport() {
  const L = [`<a class="btn" href="${SUPPORT.repo}" target="_blank" rel="noopener">★ ${T('Star on GitHub', 'Dar una estrella en GitHub')}</a>`];
  if (SUPPORT.sponsors) L.push(`<a class="btn ghost" href="${SUPPORT.sponsors}" target="_blank" rel="noopener">${T('Sponsor on GitHub', 'Patrocinar en GitHub')}</a>`);
  if (SUPPORT.kofi) L.push(`<a class="btn ghost" href="${SUPPORT.kofi}" target="_blank" rel="noopener">${T('Leave a tip', 'Dejar una propina')}</a>`);
  $('support-links').innerHTML = L.join(' ');
}
renderSupport();
/* ---------- guide detail ---------- */
const app = { sel: null, pasteVec: '' };
async function ctxFor(gs) {
  gs = [].concat(gs); const g0 = gs[0];
  if (state.region && ginfo) return Heavy.call('context', { chrom: g0.chrom, lo: Math.min(...gs.map(g => g.start)) - 600, hi: Math.max(...gs.map(g => g.end)) + 600 });
  return { ctx: state.records.find(x => x.name === g0.chrom).seq, ctxStart: 1 };
}
const cutLocalOf = (g, ctxStart) => GL.cutAfter(g.start, g.strand) - ctxStart + 1;
/* ---------- in silico PCR on the loaded genome ---------- */
function ispControls(id) {
  return `<div class="isp-box" id="${id}-box"><div class="row" style="align-items:end"><div><label>${T('Mismatches allowed', 'Mismatches permitidos')}</label><select id="${id}-mm"><option>0</option><option>1</option><option selected>2</option><option>3</option></select></div><div><label>${T('Largest product (bp)', 'Producto máximo (pb)')}</label><input id="${id}-max" type="number" value="5000" min="50"></div><div><button type="button" class="btn ghost" id="${id}" data-en="Check on the genome" data-es="Comprobar en el genoma">${T('Check on the genome', 'Comprobar en el genoma')}</button></div></div><div id="${id}-out"></div></div>`;
}
function ispRender(r) {
  const cls = r.verdict === 'unique' ? 'ok' : r.verdict === 'none' ? 'err' : 'warn';
  let h = `<div class="note ${cls === 'ok' ? '' : cls}"><b>${{ unique: T('One band', 'Una banda'), multiple: T('More than one band', 'Más de una banda'), none: T('No band', 'Ninguna banda'), 'offtarget-only': T('Wrong product', 'Producto equivocado') }[r.verdict]}</b>: ${esc(tx(r.say))}</div>`;
  h += `<p class="small">${T('Binding sites', 'Sitios de unión')}: fwd ${r.sitesFwd.length} · rev ${r.sitesRev.length} (${T('exact 3\' end of 4 nt, up to', 'extremo 3\' exacto de 4 nt, hasta')} ${r.settings.maxMM} mismatches).</p>`;
  if (r.products.length) h += `<table class="tbl"><tr><th>${T('Product', 'Producto')}</th><th>bp</th><th>mm</th><th>${T('Where', 'Dónde')}</th></tr>${r.products.slice(0, 12).map(x => `<tr><td>${x === r.intended ? T('expected', 'esperado') : T('extra', 'extra')}</td><td>${x.size}</td><td>${x.mm}</td><td class="mono">${esc(x.chrom)}:${x.start}-${x.end}</td></tr>`).join('')}</table>${r.products.length > 12 ? `<p class="small">+${r.products.length - 12} ${T('more', 'más')}</p>` : ''}`;
  return h;
}
function ispBind(id, getArgs) {
  $(id).onclick = async () => {
    const out = $(id + '-out'); out.innerHTML = `<p class="small">${T('Searching the genome...', 'Buscando en el genoma...')}</p>`;
    try {
      if (!ginfo) throw new Error(T('Load a genome first (Guides tab, "Optional: genome").', 'Carga primero un genoma (pestaña Guías, "Opcional: genoma").'));
      const a = getArgs(), r = await Heavy.call('insilicoPcr', { fwd: a.fwd, rev: a.rev, opts: { maxMM: +$(id + '-mm').value, maxSize: +$(id + '-max').value, expect: a.expect, fwdTail: a.fwdTail, revTail: a.revTail } });
      lastIsp = { key: a.fwd + '/' + a.rev, r }; out.innerHTML = ispRender(r);
    } catch (e) { out.innerHTML = `<div class="note err">${esc(tx(e.message))}</div>`; }
  };
}
let lastIsp = null, lastMx = null;
/* ---------- hand a set of lanes to the gel simulator ---------- */
function viewInGel(lanes) {
  try {
    const ok = lanes.filter(l => l.sizes && l.sizes.length);
    if (!ok.length) throw new Error(T('There is no band to show on a gel.', 'No hay ninguna banda que mostrar en un gel.'));
    const sg = GL.suggestGel(ok.flatMap(l => l.sizes));
    $('gel-lanes').value = GL.gelLanesText(ok); $('gel-ladder').value = sg.ladder; $('gel-pct').value = sg.pct;
    go('gel'); $('gel-go').click();
    if (!sg.allInWindow) toast(T('Some bands fall outside the resolving range of any agarose %: check the table.', 'Alguna banda queda fuera del rango de resolución de cualquier % de agarosa: revisa la tabla.'));
  } catch (e) { toast(esc(tx(e.message))); }
}
const gelBtn = id => `<button type="button" class="btn ghost" id="${id}" style="margin-top:6px" data-en="View on gel" data-es="Ver en gel">${T('View on gel', 'Ver en gel')}</button>`;

async function selectGuide(i) {
  const r = state.rows[i], g = r.g;
  document.querySelectorAll('#tbody tr').forEach(tr => tr.classList.toggle('sel', +tr.dataset.i === i));
  const d = $('detail'); d.classList.remove('hidden');
  let oligo = `<p class="small">${T('Choose a valid vector in step 2 to get oligos.', 'Elige un vector válido en el paso 2 para obtener los oligos.')}</p>`;
  if (currentVector) { try { const o = GL.designOligos(g.seq, currentVector, g.id);
    const inserted = o.inserted[0] !== g.seq[0] ? `<span class="mm">${o.inserted[0]}</span>${o.inserted.slice(1)}` : o.inserted;
    oligo = `<div class="seqline"><span class="lab">forward</span><span class="mono">5'-${o.forward}-3'</span>${copyBtn(o.forward)}</div><div class="seqline"><span class="lab">reverse</span><span class="mono">5'-${o.reverse}-3'</span>${copyBtn(o.reverse)}</div><p class="small">Vector: ${esc(currentVector.name)} · ${T('transcribed guide', 'guía transcrita')} ${inserted}</p>` + o.notes.map(n => `<div class="note">${esc(n)}</div>`).join('');
  } catch (e) { oligo = `<div class="note err">${esc(e.message)}</div>`; } }
  d.innerHTML = `<h2>${g.seq} <span class="small">${g.pam} · ${esc(GL.locus(g))}</span></h2><span class="pill ${r.tier}">${r.tier}</span> <span class="small">design ${g.designScore}${r.s ? ' · specificity ' + r.s.specificity.toFixed(0) : ''}</span> <button type="button" class="btn ghost" id="sheet-open" style="margin-left:8px" data-en="Report &amp; protocol" data-es="Informe y protocolo">${T('Report & protocol', 'Informe y protocolo')}</button>
  <div id="map" style="margin-top:10px"></div><div id="cdsbox"></div>
  <div class="detail two" style="margin-top:12px"><div class="card"><h3>${T('Oligos to order', 'Oligos para pedir')}</h3>${oligo}</div><div class="card" id="assay"><h3>${T('Genotyping assay', 'Ensayo de genotipado')}</h3><p class="small">${T('Designing primers...', 'Diseñando cebadores...')}</p></div></div><div id="gclone"></div>`;
  d.scrollIntoView({ behavior: 'smooth', block: 'start' });
  markDone('guide');
  try {
    if ($('vsel').value === 'fasta' && currentVector) {
      const rec = GL.cleanSequence($('vtext').value)[0], enz = $('venz').value, rep = GL.scanSlot(rec.seq, enz);
      if (GL.slotOk(rep)) {
        const o = GL.designOligos(g.seq, currentVector, g.id), body = o.forward.slice(rep.leftOverhang.length), lab = `gRNA_${g.id}`;
        const cg = GL.cloneGenBank(rec.seq.toUpperCase(), enz, body, { label: lab, vectorName: rec.name, name: `${rec.name}_${g.id}`.slice(0, 20), note: `protospacer ${o.inserted} as transcribed` });
        $('gclone').innerHTML = `<div class="card" style="margin-top:14px"><h3>${T('Clone with this guide', 'Clon con esta guía')}</h3><p class="small">${T('Simulated product of annealing the two oligos into', 'Producto simulado de hibridar los dos oligos en')} ${esc(rec.name)}: ${cg.sim.productBp} bp (${T('vector', 'vector')} ${cg.sim.emptyBp} bp, ${cg.sim.removedBp} bp ${T('removed', 'eliminados')}).</p><div id="gb-guide"></div></div>`;
        exportBox($('gb-guide'), `${rec.name}_${g.id}.gb`, cg.text);
      }
    }
  } catch (e) { /* the clone map is optional */ }
  await new Promise(r => setTimeout(r, 20));
  const { ctx, ctxStart } = await ctxFor(g), cutLocal = cutLocalOf(g, ctxStart);
  const cdsS = +$('cds-s').value, cdsE = +$('cds-e').value;
  if (geneActive()) {
    const loc = GL.locateCut(cutLocal, curTranscript()), ex = cutText(loc);
    $('cdsbox').innerHTML = `<div class="note ${loc.kind === 'cds' ? 'ok' : ''}">${ex}${loc.kind === 'cds' ? ' <span class="tag h">heur.</span><br><span class="small">' + esc(T('An indel that is not a multiple of 3 shifts the frame. A cut in the first half of the CDS, upstream of important domains, is usually preferred for knockouts (general heuristic, not a measured rule).', 'Una indel que no sea múltiplo de 3 cambia el marco de lectura. Para knockouts suele preferirse un corte en la primera mitad de la CDS, antes de dominios importantes (heurística general, no una regla medida).')) + '</span>' : ''}</div>`;
  } else if (cdsS && cdsE && !state.region) {
    const ci = GL.cdsInfo(cutLocal, cdsS - 1, cdsE, $('cds-str').value);
    $('cdsbox').innerHTML = ci.inside ? `<div class="note ok">${T('The cut falls', 'El corte cae')} <b>${esc(ci.where)}</b> · nt ${ci.nt} ${T('of', 'de')} ${ci.cdsLen} (${ci.fractionPct.toFixed(0)}%) <span class="tag h">heur.</span><br><span class="small">${esc(tx(ci.note))}</span></div>` : `<div class="note">${esc(ci.note)}</div>`;
  }
  const box = $('assay'); app.sel = { row: r, ctx, ctxStart, cutLocal, assay: null };
  const render = async (pol) => {
    try {
      box.innerHTML = `<h3>${T('Genotyping assay', 'Ensayo de genotipado')}</h3><p class="small">${T('Designing primers and checking them against the genome...', 'Diseñando cebadores y comprobándolos en el genoma...')}</p>`;
      const a = await Heavy.call('buildAssay', { g, ctx, ctxStart, pol }), p = a.pair; app.sel.assay = a;
      let h = `<h3>${T('Genotyping assay', 'Ensayo de genotipado')}</h3><div class="actions" style="margin:0 0 8px"><label class="small" style="margin:0">${T('Polymerase', 'Polimerasa')}</label><select id="apol" style="width:auto"><option value="onetaq">OneTaq</option><option value="q5">Q5</option><option value="phusion">Phusion</option></select></div>`;
      h += `<p class="small">${T('Amplicon', 'Amplicón')} ${a.ampliconSeq.length} bp · ${T('starts at', 'empieza en')} ${a.ampliconStart1}.</p>`;
      for (const [nm, c] of [['fwd', p.fwd], ['rev', p.rev]]) h += `<div class="seqline"><span class="lab">${nm}</span><span class="mono">5'-${c.seq}-3'</span>${copyBtn(c.seq)}<span class="small">Tm ${c.tm.toFixed(1)} · GC ${(100 * c.gc).toFixed(0)}%${c.genomeHits >= 0 ? ' · ' + T('genome copies', 'copias en el genoma') + ' ' + c.genomeHits : ''}</span></div>`;
      if (a.chosen) { const o = a.chosen;
        h += `<p><b>${o.enzyme.name}</b> <span class="small">(${T('site', 'sitio')} ${o.enzyme.site}) ${T('spans the Cas9 cut.', 'abarca el corte de Cas9.')}</span><br><span class="small">${T('Incubate at', 'Incubar a')} <b>${o.enzyme.temp} °C</b> ${o.enzyme.temp !== 37 ? T('(not 37 °C: this is the optimum NEB lists)', '(no es 37 °C: es el óptimo que indica NEB)') : T('(usual NEB value; confirm it on the product page)', '(valor habitual de NEB; confírmalo en la ficha del producto)')}</span><br>${T('Wild type', 'Silvestre')}: <b>${o.wt.join(' + ')}</b> bp · ${T('edited (site lost)', 'editado (sitio perdido)')}: <b>${o.edited.join(' + ')}</b> bp${o.note ? ` <span class="small">(${esc(o.note)})</span>` : ''}</p>${GL.gelLanesSvg([{ label: T('undigested', 'sin digerir'), sizes: [a.ampliconSeq.length] }, { label: 'WT + ' + o.enzyme.name, sizes: o.wt }, { label: T('edited', 'editado'), sizes: o.edited }])}`;
        h += gelBtn('gel-assay');
        const alt = a.options.slice(1, 4).map(x => x.enzyme.name).join(', '); if (alt) h += `<p class="small">${T('Alternatives', 'Alternativas')}: ${alt}</p>`;
      } else h += `<div class="note">${T('No enzyme in the list gives a clean digest for this guide. Genotype the amplicon by sequencing, or pick a guide marked digest-genotypable.', 'Ninguna enzima de la lista da una digestión limpia para esta guía. Genotipa el amplicón por secuenciación o elige una guía marcada como genotipable por digestión.')}</div>`;
      h += `<h3 style="margin-top:12px">${T('PCR programme', 'Programa de PCR')}</h3>` + planHtml(a.pcr) + warnList(p.warnings);
      h += `<p class="small">${T('The gel is a simulation. Confirm edited plants by sequencing.', 'El gel es una simulación. Confirma las plantas editadas por secuenciación.')}</p>`;
      h += `<h3 style="margin-top:14px">${T('Do the primers give one band on the genome?', '¿Dan los cebadores una sola banda en el genoma?')}</h3>` + ispControls('isp-a');
      box.innerHTML = h; const sel = $('apol'); sel.value = pol; sel.onchange = () => render(sel.value);
      ispBind('isp-a', () => ({ fwd: p.fwd.seq, rev: p.rev.seq, expect: state && state.region ? { chrom: g.chrom, pos: g.start } : undefined }));
      if ($('gel-assay') && a.chosen) $('gel-assay').onclick = () => { const o = a.chosen, n = a.ampliconSeq.length;
        viewInGel([{ label: T('undigested', 'sin cortar'), sizes: [n] }, { label: T('wild type', 'silvestre'), sizes: o.wt }, { label: T('heterozyg.', 'heterocigoto'), sizes: [...o.wt, ...o.edited] }, { label: T('edited', 'editado'), sizes: o.edited }]); };
      // locus map around the amplicon
      const lo = Math.max(0, a.pair.amplicon[0] - 40), hi = Math.min(ctx.length, a.pair.amplicon[1] + 40);
      const gl = state.rows.filter(x => x.g.chrom === g.chrom && x.g.start - ctxStart >= lo && x.g.end - ctxStart + 1 <= hi).map(x => ({ start: x.g.start - ctxStart - lo, end: x.g.end - ctxStart + 1 - lo, strand: x.g.strand, tier: x.tier, id: x.g.id, label: `${x.g.seq} ${x.g.pam} · ${x.tier}` + (x.g.rflp.length ? ' · ' + x.g.rflp.join('/') : '') }));
      const cds = !geneActive() && cdsS && cdsE && !state.region ? [Math.max(0, cdsS - 1 - lo), Math.min(hi - lo, cdsE - lo)] : null;
      const exons = geneActive() ? featureBoxes(lo, hi) : [];
      $('map').innerHTML = `<div class="small">${T('Locus map: arrows are guides (green recommended, amber usable, red avoid), the dashed line is this cut, black triangles are primers.', 'Mapa del locus: las flechas son guías (verde recomendada, ámbar usable, rojo evitar), la línea discontinua es este corte y los triángulos negros son los cebadores.')}</div>` +
        GL.locusSvg({ len: hi - lo, offset1: ctxStart + lo, guides: gl, cut: cutLocal - lo, primers: [{ start: p.fwd.start - lo, end: p.fwd.end - lo, strand: '+' }, { start: p.rev.start - lo, end: p.rev.end - lo, strand: '-' }], amplicon: [a.pair.amplicon[0] - lo, a.pair.amplicon[1] - lo], enzymes: a.chosen ? [{ name: a.chosen.enzyme.name, pos: cutLocal - lo }] : [], cds, exons });
    } catch (err) { box.innerHTML = `<h3>${T('Genotyping assay', 'Ensayo de genotipado')}</h3><div class="note err">${esc(err.message)}</div>`; }
  };
  $('sheet-open').onclick = () => openSheet(r, g, currentVector);
  await render('onetaq');
}


/* ---------- route (checklist) ---------- */
const ROUTE = [
  ['guide', 'Choose a guide', 'Elegir una guía', 'In the Guides tab, click the guide you like.', 'En la pestaña Guías, haz clic en la guía que te guste.', 'guides'],
  ['order', 'Order oligos (and primers)', 'Pedir oligos (y cebadores)', 'Check your stock first: Primers & stock.', 'Mira antes tu stock: Cebadores y stock.', 'primers'],
  ['anneal', 'Anneal the guide oligos or amplify the insert', 'Hibridar los oligos de la guía o amplificar el inserto', 'Insert & cloning has primers and amounts.', 'Inserto y clonaje tiene cebadores y cantidades.', 'insert'],
  ['gg', 'Golden Gate and transform E. coli', 'Golden Gate y transformar E. coli', 'Use the NEB programme for your enzyme.', 'Usa el programa de NEB para tu enzima.', 'insert'],
  ['colony', 'Colony PCR', 'PCR de colonias', 'The clone simulator tells you which bands mean success.', 'El simulador de clon te dice qué bandas indican éxito.', 'insert'],
  ['seq', 'Sequence the clone', 'Secuenciar el clon', 'Universal primers are in Primers & stock.', 'Los cebadores universales están en Cebadores y stock.', 'primers'],
  ['agro', 'Move the clone into Agrobacterium and check the colony', 'Pasar el clon a Agrobacterium y comprobar la colonia', 'Strain and antibiotics depend on your lab. Check colonies by PCR with stage "Agrobacterium" in the PCR lab.', 'La cepa y los antibióticos dependen de tu laboratorio. Comprueba colonias por PCR con la etapa «Agrobacterium» en el Laboratorio PCR.', 'pcr'],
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
function exportBox(el, filename, text) {
  el.innerHTML = `<div class="actions"><button class="btn ghost" data-a="copy">${T('Copy GenBank', 'Copiar GenBank')}</button><button class="btn ghost" data-a="dl">${T('Download', 'Descargar')} ${esc(filename)}</button></div><details><summary>${T('Show text', 'Ver texto')}</summary><textarea readonly style="min-height:140px;white-space:pre">${esc(text)}</textarea></details>`;
  el.querySelector('[data-a=copy]').onclick = () => copyText(text);
  el.querySelector('[data-a=dl]').onclick = () => { try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast(T('Download started (if nothing happens, use Copy)', 'Descarga iniciada (si no pasa nada, usa Copiar)')); } catch (e) { toast(T('Download blocked here: use Copy', 'Descarga bloqueada aquí: usa Copiar')); } };
}

function seqLine(label, seq, extra = '') { return `<div class="seqline"><span class="lab">${label}</span><span class="mono">5'-${seq}-3'</span>${copyBtn(seq)}<span class="small">${extra}</span></div>`; }
function tagHtml(kind) { return { v: '<span class="tag v">NEB</span>', l: '<span class="tag l">lit.</span>', h: '<span class="tag h">heur.</span>', u: '<span class="tag u">?</span>' }[kind]; }
function needGuide(box) { box.innerHTML = `<div class="note">${T('Choose a guide first (Guides tab) so I know where the cut is.', 'Elige primero una guía (pestaña Guías) para saber dónde está el corte.')} <button class="btn ghost" data-go2="guides">${T('Go to Guides', 'Ir a Guías')}</button></div>`; box.querySelector('[data-go2]').onclick = () => go('guides'); }

/* ---------- insert & cloning ---------- */
document.querySelectorAll('#insmode button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#insmode button').forEach(x => x.classList.toggle('on', x === b));
  for (const m of ['gg', 'ki', 'del', 'mx']) $('m-' + m).classList.toggle('hidden', m !== b.dataset.m);
  refreshInsert();
});
function readFileInto(inputId, areaId, after) { $(inputId).onchange = async e => { if (e.target.files[0]) { $(areaId).value = await readFile(e.target.files[0]); after && after(); } }; }
readFileInto('gg-vfile', 'gg-vec', () => scanGG());
let ggSlot = null;
function scanGG() {
  const box = $('gg-slot'); ggSlot = null; box.innerHTML = '';
  const recs = GL.cleanSequence($('gg-vec').value); if (!recs.length) return;
  const enz = $('gg-enz').value, rep = GL.scanSlot(recs[0].seq, enz); { const ov = GL.GG[enz].c2 - GL.GG[enz].c1; $('gg-L').maxLength = ov; $('gg-R').maxLength = ov; }
  box.innerHTML = `<div class="note ${GL.slotOk(rep) ? 'ok' : 'err'}"><b>${esc(recs[0].name)}</b>: ${rep.length} bp. ${GL.slotOk(rep) ? T('Slot found. Overhangs read: left', 'Ranura encontrada. Extremos leídos: izquierdo') + ` <code>${rep.leftOverhang}</code>, ${T('right', 'derecho')} <code>${rep.rightOverhang}</code>; ${T('piece released', 'fragmento liberado')} ${rep.removedBp} bp.` : rep.problems.map(p => '⚠ ' + esc(p)).join('<br>')}</div>`;
  if (GL.slotOk(rep)) { ggSlot = { seq: recs[0].seq.toUpperCase(), rep, enz, name: recs[0].name }; if (!$('gg-L').value) $('gg-L').placeholder = rep.leftOverhang; if (!$('gg-R').value) $('gg-R').placeholder = rep.rightOverhang; }
}
['gg-vec', 'gg-enz'].forEach(id => $(id).addEventListener('input', scanGG));
$('gg-ex').onclick = () => { $('gg-ins').value = 'ATGGCTAGCTAGGATCCGATCGATCGTAGCTAGCTAGCTAGGCTAGCTAGCATCGATCGATCGGATATCGCGCGATATAGCGCGTAGCTAGCTAGAAATTTGGGCCCGCTAGCATCGTAGCGGGATCTAGTAGCTAGTCGATCGAGGAGTCGATGCTAGTCGA'; { const ov = GL.GG[$('gg-enz').value].c2 - GL.GG[$('gg-enz').value].c1; $('gg-L').value = ov === 4 ? 'ATTG' : 'ATTG'.slice(0, ov); $('gg-R').value = ov === 4 ? 'GTTT' : 'GTTT'.slice(0, ov); } toast(T('Example loaded: set your own vector for the simulation', 'Ejemplo cargado: pon tu vector para la simulación')); };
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
    if (ins.seq.length < 40) throw new Error(T(`The insert is ${ins.seq.length} nt; it must be at least 40 nt.`, `El inserto tiene ${ins.seq.length} nt; debe tener al menos 40 nt.`));
    if (/N/.test(ins.seq)) throw new Error(T('The insert contains N or non-ACGT letters: replace them with real bases.', 'El inserto contiene N u otras letras que no son ACGT: sustitúyelas por bases reales.'));
    const L = ($('gg-L').value || (ggSlot ? ggSlot.rep.leftOverhang : '')).toUpperCase(), R = ($('gg-R').value || (ggSlot ? ggSlot.rep.rightOverhang : '')).toUpperCase();
    if (!L || !R) throw new Error(T('Give the two overhangs, or load a vector so they can be read.', 'Indica los dos extremos, o carga un vector para que se lean solos.'));
    const pr = GL.ggPrimers(ins.seq, L, R, enz), prog = GL.ggProgram(enz, 1);
    const vecBp = ggSlot ? ggSlot.seq.length : 0;
    let h = `<section class="panel reveal in"><h2>${T('2. Primers with Golden Gate ends', '2. Cebadores con extremos Golden Gate')}</h2><p class="sub">${T('Amplify the insert with these. Capital letters are not used: the first part is the tail, the rest binds your template.', 'Amplifica el inserto con estos. La primera parte es la cola; el resto hibrida con tu molde.')}</p>`;
    h += seqLine('fwd', pr.fwd, `Tm ${pr.fwdTm.toFixed(1)} °C · GC ${(100 * pr.fwdGc).toFixed(0)}% · ${T('tail', 'cola')} ${pr.fwdTail.length} nt`) + seqLine('rev', pr.rev, `Tm ${pr.revTm.toFixed(1)} °C · GC ${(100 * pr.revGc).toFixed(0)}% · ${T('tail', 'cola')} ${pr.revTail.length} nt`);
    h += `<p class="small">${T('PCR product', 'Producto de PCR')}: <b>${pr.ampliconBp} bp</b> · ${T('insert', 'inserto')} ${pr.insertBp} bp. <span class="tag h">heur.</span> ${esc(tx(pr.note))}</p>${warnList(pr.warnings)}`;
    h += `<div class="actions"><button class="btn ghost" id="gg-copy-order">${T('Copy order list', 'Copiar lista de pedido')}</button><button class="btn ghost" id="gg-to-pcr">${T('Plan this PCR →', 'Planificar esta PCR →')}</button></div></section>`;
    // calculator
    h += `<section class="panel reveal in"><h2>${T('3. Amounts for the reaction', '3. Cantidades para la reacción')}</h2>`;
    if (vecBp) {
      const c = GL.ggCalc(vecBp, pr.ampliconBp, 75, 2);
      h += `<div class="kpis"><div><small>${T('Vector', 'Vector')} ${tagHtml('v')}</small><b>${c.vecNg} ng</b><small>${c.vecFmol.toFixed(1)} fmol · ${vecBp} bp</small></div><div><small>${T('PCR product (2:1)', 'Producto de PCR (2:1)')} ${tagHtml('v')}</small><b>${c.insNg.toFixed(1)} ng</b><small>${c.insFmol.toFixed(1)} fmol · ${pr.ampliconBp} bp</small></div><div><small>${T('Total volume', 'Volumen total')}</small><b>20 µL</b><small>${T('1–2 µL NEB enzyme mix', '1–2 µL de mezcla enzimática NEB')}</small></div></div><p class="small">${esc(tx(c.note))}</p>`;
    } else h += `<div class="note">${T('Load a vector above to get exact amounts (75 ng of vector is the NEB starting point).', 'Carga un vector arriba para ver las cantidades exactas (75 ng de vector es el punto de partida de NEB).')}</div>`;
    h += `<h3 style="margin-top:14px">${T('Programme', 'Programa')} ${tagHtml(prog.verified ? 'v' : 'h')}</h3><pre>${esc(prog.steps.map(tx).join('\n'))}</pre><p class="small">${esc(tx(prog.source))}</p></section>`;
    // simulation
    h += `<section class="panel reveal in"><h2>${T('4. Simulated clone', '4. Clon simulado')}</h2>`;
    if (ggSlot) {
      const g = GL.slotGeometry(ggSlot.seq, enz), sim = GL.simulateGG(ggSlot.seq, enz, ins.seq), dg0 = GL.typeIISDigest(ggSlot.seq, enz), dg1 = GL.typeIISDigest(sim.product, enz);
      h += `<div class="kpis"><div><small>${T('Empty vector', 'Vector vacío')}</small><b>${sim.emptyBp} bp</b></div><div><small>${T('Correct clone', 'Clon correcto')}</small><b>${sim.productBp} bp</b></div><div><small>${T('Removed from the vector', 'Eliminado del vector')}</small><b>${sim.removedBp} bp</b></div></div>`;
      const fl = flankingUniversal(g);
      h += `<h3>${T('Colony PCR', 'PCR de colonias')}</h3><p class="small">${T('Pick two primers that flank the slot. Universal ones that already bind your vector near the slot:', 'Elige dos cebadores que flanqueen la ranura. Universales que ya se unen a tu vector cerca de la ranura:')} ${fl.f.length || fl.r.length ? [...fl.f, ...fl.r].map(x => `<span class="gchip">${esc(x.u.name)} ${x.strand}</span>`).join(' ') : T('none found', 'ninguno')}</p>`;
      h += `<div class="row"><div><label>Forward 5'→3'</label><input id="cp-f" class="mono" type="text" value="${fl.f[0] ? fl.f[0].u.seq : ''}"></div><div><label>Reverse 5'→3'</label><input id="cp-r" class="mono" type="text" value="${fl.r[0] ? fl.r[0].u.seq : ''}"></div></div><div class="actions"><button class="btn" id="cp-go">${T('Simulate the gel', 'Simular el gel')}</button></div><div id="cp-out"></div>`;
      h += `<h3 style="margin-top:14px">${T('Diagnostic digest', 'Digestión diagnóstica')} (${enz})</h3><div class="note ok">${T('Empty vector', 'Vector vacío')}: ${dg0.sites} ${T('sites', 'sitios')} → ${dg0.fragments.join(' + ')} bp. ${T('Correct clone', 'Clon correcto')}: ${dg1.sites} ${T('sites', 'sitios')} → ${dg1.fragments.join(' + ')} bp.<br><span class="small">${dg1.sites === 0 ? T('The clone loses both sites, so it resists a digest with the enzyme: a quick way to tell clones from uncut vector.', 'El clon pierde los dos sitios, así que resiste la digestión con la enzima: una forma rápida de distinguir clones de vector sin cortar.') : T('The clone still has sites: check the insert for internal sites.', 'El clon aún tiene sitios: revisa el inserto por sitios internos.')}</span></div>`;
      h += `<h3 style="margin-top:14px">${T('Map for Benchling / SnapGene', 'Mapa para Benchling / SnapGene')}</h3><p class="small">${T('Annotated GenBank of the simulated clone (insert, junctions and colony-PCR primers). Backbone features are not annotated: copy them from your own map.', 'GenBank anotado del clon simulado (inserto, uniones y cebadores de colonias). Las características del vector no se anotan: cópialas de tu mapa.')}</p><div id="gb-box"></div>`;
      out.dataset.sim = '1';
      app.gg = { vec: ggSlot.seq, enz, ins: ins.seq };
    } else h += `<div class="note">${T('Load a vector with a Golden Gate slot to simulate the clone and the colony-PCR bands.', 'Carga un vector con una ranura Golden Gate para simular el clon y las bandas de la PCR de colonias.')}</div>`;
    h += '</section>';
    out.innerHTML = h; markDone('anneal');
    if ($('gb-box')) { const nm = (ins.name || 'insert').split(/\s/)[0]; exportBox($('gb-box'), `${nm}_clone.gb`, GL.cloneGenBank(ggSlot.seq, enz, ins.seq, { label: nm, vectorName: ggSlot.name, name: nm + '_clone' }).text); }
    $('gg-copy-order').onclick = () => copyText(`ggF\t${pr.fwd}\nggR\t${pr.rev}`);
    $('gg-to-pcr').onclick = () => { $('pf').value = pr.fwd; $('pr').value = pr.rev; $('pa').value = pr.ampliconBp; $('p-amp').value = ''; $('pft').value = pr.fwdTail.length; $('prt').value = pr.revTail.length; go('pcr'); setStage('plasmid'); $('pgo').click(); };
    if ($('cp-go')) $('cp-go').onclick = () => {
      try {
        const f = $('cp-f').value.trim().toUpperCase(), r = $('cp-r').value.trim().toUpperCase(); if (!f || !r) throw new Error(T('Give both colony-PCR primers.', 'Indica los dos cebadores de la PCR de colonias.'));
        const cp = GL.colonyPcr(app.gg.vec, app.gg.enz, app.gg.ins, f, r);
        $('cp-out').innerHTML = GL.gelLanesSvg([{ label: T('empty vector', 'vector vacío'), sizes: cp.empty }, { label: T('correct clone', 'clon correcto'), sizes: cp.clone }]) + `<p class="small">${T('Empty vector', 'Vector vacío')}: ${cp.empty.join(', ') || T('no product', 'sin producto')} bp · ${T('clone', 'clon')}: ${cp.clone.join(', ') || T('no product', 'sin producto')} bp. ${T('Products above 6 kb are ignored (unlikely in a colony PCR).', 'Se ignoran productos de más de 6 kb (poco probables en PCR de colonias).')}</p>`;
        $('cp-out').insertAdjacentHTML('beforeend', gelBtn('gel-cp')); $('gel-cp').onclick = () => viewInGel([{ label: T('empty', 'vacío'), sizes: cp.empty }, { label: T('clone', 'clon'), sizes: cp.clone }]);
        if (cp.clone.length === 1) {
          $('cp-out').insertAdjacentHTML('beforeend', `<div class="actions"><button class="btn ghost" id="cp-pcr-ecoli">${T('Plan this colony PCR (E. coli)', 'Planificar esta PCR de colonia (E. coli)')}</button><button class="btn ghost" id="cp-pcr-agro">${T('Same primers on Agrobacterium', 'Los mismos cebadores en Agrobacterium')}</button></div>`);
          const toLab = st => { $('pf').value = f; $('pr').value = r; $('pa').value = cp.clone[0]; $('p-amp').value = ''; $('pft').value = 0; $('prt').value = 0; go('pcr'); setStage(st); $('pgo').click(); };
          $('cp-pcr-ecoli').onclick = () => toLab('ecoli'); $('cp-pcr-agro').onclick = () => toLab('agro');
        } else $('cp-out').insertAdjacentHTML('beforeend', `<p class="small">${T('The correct clone gives more than one band, so choose the size yourself in the PCR lab.', 'El clon correcto da más de una banda, así que elige tú el tamaño en el Laboratorio PCR.')}</p>`);
        markDone('colony'); exportBox($('gb-box'), `${(ins.name || 'insert').split(/\s/)[0]}_clone.gb`, GL.cloneGenBank(app.gg.vec, app.gg.enz, app.gg.ins, { label: (ins.name || 'insert').split(/\s/)[0], vectorName: ggSlot.name, name: 'clone', primers: [{ name: 'colony_F', seq: f }, { name: 'colony_R', seq: r }] }).text);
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
  if (!rows.length) { $('mx-sel').innerHTML = `<div class="note">${T('Design guides first (Guides tab).', 'Diseña primero las guías (pestaña Guías).')}</div>`; $('del-sel').innerHTML = `<div class="note">${T('Design guides first (Guides tab).', 'Diseña primero las guías (pestaña Guías).')} <button class="btn ghost" id="del-gg">${T('Go to Guides', 'Ir a Guías')}</button></div>`; $('del-gg').onclick = () => go('guides'); return; }
  const opt = r => `<option value="${state.rows.indexOf(r)}">${r.g.id} · ${r.g.seq} ${r.g.pam} · ${r.g.start}${r.g.strand} · ${r.tier}</option>`;
  const prevA = $('del-a') ? $('del-a').value : '', prevB = $('del-b') ? $('del-b').value : '';
  $('del-sel').innerHTML = `<div class="row"><div><label>${T('Guide on the left', 'Guía de la izquierda')}</label><select id="del-a">${rows.map(opt).join('')}</select></div><div><label>${T('Guide on the right', 'Guía de la derecha')}</label><select id="del-b">${rows.map(opt).join('')}</select></div></div>`;
  if (prevA) $('del-a').value = prevA; if (prevB) $('del-b').value = prevB; else if (rows.length > 1) $('del-b').selectedIndex = rows.length - 1;
  const m1 = $('mx-a') ? $('mx-a').value : '', m2 = $('mx-b') ? $('mx-b').value : '';
  $('mx-sel').innerHTML = `<div class="row"><div><label>${T('Guide 1 (first U6 promoter)', 'Guía 1 (primer promotor U6)')}</label><select id="mx-a">${rows.map(opt).join('')}</select></div><div><label>${T('Guide 2 (second U6 promoter)', 'Guía 2 (segundo promotor U6)')}</label><select id="mx-b">${rows.map(opt).join('')}</select></div></div>`;
  if (m1) $('mx-a').value = m1; if (m2) $('mx-b').value = m2; else if (rows.length > 1) $('mx-b').selectedIndex = 1;
}
$('mx-go').onclick = () => {
  const out = $('mx-out'); if (!$('mx-a')) { out.innerHTML = `<div class="note err">${T('Design guides first (Guides tab).', 'Diseña primero las guías (pestaña Guías).')}</div>`; return; }
  try {
    const a = state.rows[+$('mx-a').value].g, b = state.rows[+$('mx-b').value].g, pl = GL.multiplexPlan(a.seq, b.seq);
    let h = `<section class="panel reveal in"><h2>${T('Four primers', 'Cuatro cebadores')} ${tagHtml('l')}</h2>`;
    h += Object.entries(pl.primers).map(([k, v]) => seqLine(k, v, `${v.length} nt`)).join('');
    h += `<div class="actions"><button class="btn ghost" id="mx-copy">${T('Copy order list', 'Copiar lista de pedido')}</button></div>`;
    h += `<p class="small">${T('Template', 'Molde')}: ${esc(pl.template)} · ${T('product', 'producto')} ≈ <b>${pl.amplicon} bp</b> · ${T('BsaI overhangs', 'extremos BsaI')} ${pl.overhangs.join(' / ')}. ${esc(tx(pl.note))}</p>${warnList(pl.warnings.map(tx))}`;
    h += `<div class="note">${tagHtml('l')} ${T('The primer layout was rebuilt from published sets of this scheme (it reproduces two of them exactly); the original supplementary table could not be read, and the template plasmid sequence is behind a login, so the map below is a schematic and there is no GenBank export.', 'La estructura de los cebadores se reconstruyó a partir de conjuntos publicados de este esquema (reproduce exactamente dos de ellos); no se pudo leer la tabla suplementaria original y la secuencia del plásmido molde está tras un login, así que el mapa es un esquema y no hay exportación GenBank.')}</div>`;
    h += `<div class="actions">${gelBtn('gel-mx')}</div>${GL.multiplexMapSvg(pl)}</section>`;
    h += `<section class="panel reveal in"><h2>${T('Golden Gate into the vector', 'Golden Gate en el vector')} ${tagHtml(pl.gg.verified ? 'v' : 'h')}</h2><pre>${esc(pl.gg.steps.map(tx).join('\n'))}</pre><p class="small">${esc(tx(pl.gg.source))}</p><p class="small">${T('Run the PCR first, clean it up, then use it as the insert (about 2:1 insert:vector, as in the Insert tab). The Plan-a-PCR tab can size the reaction with the two inner primers, F0 and R0.', 'Haz primero la PCR, límpiala y úsala como inserto (aprox. 2:1 inserto:vector, como en la pestaña Inserto). La pestaña Planificar PCR puede dimensionar la reacción con los dos cebadores internos, F0 y R0.')}</p></section>`;
    out.innerHTML = h; observeReveal(); lastMx = { plan: pl, seqs: [a.seq, b.seq] };
    $('mx-copy').onclick = () => copyText(Object.entries(pl.primers).map(([k, v]) => `${k}_${a.id}_${b.id}\t${v}`).join('\n'));
    $('gel-mx').onclick = () => viewInGel([{ label: T('cassette PCR', 'PCR casete'), sizes: [pl.amplicon] }]);
  } catch (e) { $('mx-out').innerHTML = `<div class="note err">${esc(tx(e.message))}</div>`; }
};
function bandsFor(label, sizes) { return { label, sizes }; }
$('ki-go').onclick = async () => {
  const out = $('ki-out'); if (!app.sel) { needGuide(out); return; }
  try {
    const ins = +$('ki-ins').value, al = +$('ki-al').value, ar = +$('ki-ar').value, type = $('ki-type').value;
    const k = await Heavy.call('knockinPlan', { ctx: app.sel.ctx, cutLocal: app.sel.cutLocal, ins, al, ar });
    let h = `<section class="panel reveal in"><h2>${T('Your donor', 'Tu donante')}</h2><div class="kpis"><div><small>${T('Left arm', 'Brazo izquierdo')}</small><b>${al} nt</b></div><div><small>${T('Insert', 'Inserto')}</small><b>${ins} bp</b></div><div><small>${T('Right arm', 'Brazo derecho')}</small><b>${ar} nt</b></div><div><small>${T('Total donor', 'Donante total')}</small><b>${k.donorBp} nt</b></div></div>`;
    h += `<h3>${T('What the literature says', 'Qué dice la bibliografía')}</h3>`;
    const adv = type === 'ssdna' ? [GL.ADVICE.ssdna, GL.ADVICE.plasmid] : [GL.ADVICE.plasmid, GL.ADVICE.ssdna];
    h += adv.map(a => `<div class="note">${tagHtml(a.level === 'literature' ? 'l' : 'u')} ${esc(tx(a.text))}</div>`).join('');
    h += `<div class="note">${tagHtml('h')} ${T('Place the insertion at the cut site: the break is where repair happens.', 'Coloca la inserción en el sitio de corte: la reparación ocurre donde está la rotura.')}</div>${warnList(k.warnings)}</section>`;
    h += `<section class="panel reveal in"><h2>${T('Genotyping the knock-in', 'Genotipado del knock-in')}</h2>`;
    if (k.options.length) { const o = k.options[0], p = o.pair;
      h += seqLine('fwd', p.fwd.seq, `Tm ${p.fwd.tm.toFixed(1)}`) + seqLine('rev', p.rev.seq, `Tm ${p.rev.tm.toFixed(1)}`) + GL.gelLanesSvg([bandsFor(T('wild type', 'silvestre'), [o.wtBp]), bandsFor(T('heterozygote', 'heterocigoto'), [o.editedBp, o.wtBp]), bandsFor(T('knock-in', 'knock-in'), [o.editedBp])]) +
        `<p class="small">${T('Wild type', 'Silvestre')} ${o.wtBp} bp · ${T('with the insertion', 'con la inserción')} ${o.editedBp} bp. ${ins < 15 ? T('A small insertion will not separate on an agarose gel: digest with a site you add in the insert, or sequence.', 'Una inserción pequeña no se separa en un gel de agarosa: digiere con un sitio que añadas en el inserto, o secuencia.') : ''}</p>${warnList(p.warnings)}`;
    } else h += `<div class="note">${T('No primer pair found around the cut.', 'No se encontró pareja de cebadores alrededor del corte.')}</div>`;
    out.innerHTML = h + '</section>'; observeReveal();
  } catch (e) { out.innerHTML = `<div class="note err">${esc(tx(e.message))}</div>`; }
};
$('del-go').onclick = async () => {
  const out = $('del-out'); if (!$('del-a')) { refreshInsert(); return; }
  try {
    const a = state.rows[+$('del-a').value].g, b = state.rows[+$('del-b').value].g; if (a === b) throw new Error(T('Choose two different guides.', 'Elige dos guías distintas.'));
    const { ctx, ctxStart } = await ctxFor([a, b]), ca = cutLocalOf(a, ctxStart), cb = cutLocalOf(b, ctxStart), d = await Heavy.call('deletionPlan', { ctx, ca, cb });
    let h = `<section class="panel reveal in"><h2>${T('Expected deletion', 'Deleción esperada')}</h2><div class="kpis"><div><small>${T('Between the cuts', 'Entre los cortes')}</small><b>${d.deletionBp} bp</b></div><div><small>${T('Cut A', 'Corte A')}</small><b>${ctxStart + Math.min(ca, cb)}</b></div><div><small>${T('Cut B', 'Corte B')}</small><b>${ctxStart + Math.max(ca, cb)}</b></div></div><p class="small">${esc(tx(d.note))}</p>${warnList(d.warnings)}`;
    if (d.options.length) { const o = d.options[0], p = o.pair; const lo = Math.max(0, p.amplicon[0] - 40), hi = Math.min(ctx.length, p.amplicon[1] + 40);
      h += `<h3>${T('Genotyping primers (flank both cuts)', 'Cebadores de genotipado (flanquean ambos cortes)')}</h3>` + seqLine('fwd', p.fwd.seq, `Tm ${p.fwd.tm.toFixed(1)}`) + seqLine('rev', p.rev.seq, `Tm ${p.rev.tm.toFixed(1)}`) +
        GL.gelLanesSvg([bandsFor(T('wild type', 'silvestre'), [o.wtBp]), bandsFor(T('heterozygote', 'heterocigoto'), [o.wtBp, o.deletedBp]), bandsFor(T('deletion', 'deleción'), [o.deletedBp])]) +
        `<p class="small">${T('Wild type', 'Silvestre')} ${o.wtBp} bp · ${T('deleted allele', 'alelo delecionado')} ≈ ${o.deletedBp} bp.</p>` +
        gelBtn('gel-del') +
        GL.locusSvg({ len: hi - lo, offset1: ctxStart + lo, guides: [a, b].map(g => ({ start: g.start - ctxStart - lo, end: g.end - ctxStart + 1 - lo, strand: g.strand, tier: state.rows.find(r => r.g === g).tier, label: g.seq })), cut: null, primers: [{ start: p.fwd.start - lo, end: p.fwd.end - lo, strand: '+' }, { start: p.rev.start - lo, end: p.rev.end - lo, strand: '-' }], amplicon: [p.amplicon[0] - lo, p.amplicon[1] - lo] }) + warnList(p.warnings);
    } else h += `<div class="note">${T('No primer pair found around both cuts.', 'No se encontró pareja de cebadores alrededor de ambos cortes.')}</div>`;
    out.innerHTML = h + '</section>'; observeReveal();
    if ($('gel-del') && d.options.length) $('gel-del').onclick = () => { const o = d.options[0]; viewInGel([{ label: T('wild type', 'silvestre'), sizes: [o.wtBp] }, { label: T('heterozyg.', 'heterocigoto'), sizes: [o.wtBp, o.deletedBp] }, { label: T('deletion', 'deleción'), sizes: [o.deletedBp] }]); };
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
$('inv-file').onchange = async e => { const fs = [...e.target.files]; if (!fs.length) return; const parts = []; for (const f of fs) parts.push(await readFile(f)); $('inv-text').value = parts.join('\n'); loadInventory($('inv-text').value); };
$('inv-ex').onclick = () => { $('inv-text').value = 'name,sequence,box\noDEMO_001,' + DEMO.F1 + ',A1\noDEMO_002,' + DEMO.R1 + ',A2\noDEMO_003,' + DEMO.F2 + ',A3\noDEMO_004,' + DEMO.R2 + ',A4\nM13F,GTAAAACGACGGCCAGT,B1'; loadInventory($('inv-text').value); };
$('inv-clear').onclick = () => { $('inv-text').value = ''; inventory = []; store.del('gl_inv'); $('inv-info').textContent = ''; $('pm-out').innerHTML = ''; };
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
    GL.UNIVERSAL.map(u => { const bs = vecSeq ? GL.bindingSites(vecSeq, u.seq, 15) : []; return `<tr><td><b>${esc(u.name)}</b></td><td class="mono">${u.seq} ${copyBtn(u.seq)}</td><td class="small">${esc(u.use)}</td><td class="small">${GL.tmNN(u.seq).toFixed(1)}</td>${vecSeq ? `<td class="small">${bs.length ? bs.slice(0, 3).map(b => `${b.start + 1}(${b.strand})`).join(', ') : '—'}</td>` : ''}<td class="small">${esc(tx(u.source))}</td></tr>`; }).join('') + '</tbody></table></div>';
}
$('pm-seq').addEventListener('change', renderUniversal); $('gg-vec').addEventListener('change', renderUniversal);

/* ---------- PCR lab ---------- */
$('pt').onchange = () => { const gen = $('pt').value === 'genomic'; $('p-bp').value = gen ? 135000000 : 6000; $('p-ng').value = gen ? 50 : 10; $('p-genome-hint').textContent = gen ? T('Genome size set to about 135 Mb (Arabidopsis, approximate): edit it for another species.', 'Tamaño del genoma fijado en ~135 Mb (Arabidopsis, aproximado): edítalo para otra especie.') : ''; };
$('p-fromguide').onclick = () => {
  if (!app.sel || !app.sel.assay) { toast(T('Select a guide first (Guides tab)', 'Selecciona antes una guía (pestaña Guías)')); return; }
  const a = app.sel.assay; $('pf').value = a.pair.fwd.seq; $('pr').value = a.pair.rev.seq; $('pa').value = a.ampliconSeq.length; $('p-amp').value = a.ampliconSeq; $('pft').value = 0; $('prt').value = 0; setStage('plant'); $('pgo').click();
};

/* ---------- gel simulator ---------- */
(function () {
  const lad = $('gel-ladder'), pct = $('gel-pct');
  Object.entries(GL.LADDERS).forEach(([k, v]) => lad.insertAdjacentHTML('beforeend', `<option value="${k}">${v.name}${v.verified ? '' : ' *'}</option>`));
  Object.keys(GL.GEL_RES).forEach(p => pct.insertAdjacentHTML('beforeend', `<option value="${p}"${p === '1' ? ' selected' : ''}>${(+p).toFixed(1)} %</option>`));
  function parse() {
    return $('gel-lanes').value.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 8).map((l, i) => {
      const m = l.match(/^([^:\d][^:]*):(.*)$/), label = (m ? m[1] : T('sample ', 'muestra ') + (i + 1)).trim().slice(0, 12), nums = (m ? m[2] : l).match(/\d+(\.\d+)?/g) || [];
      return { label, sizes: nums.map(Number).filter(n => n >= 10 && n <= 100000).sort((x, y) => y - x) };
    });
  }
  function run() {
    const lanes = parse(), key = lad.value, p = +pct.value, L = GL.LADDERS[key], w = GL.GEL_RES[p];
    const fail = m => { $('gel-out').innerHTML = `<div class="note err">${m}</div>`; };
    if (!lanes.length) return fail(T('Add at least one lane (for example  WT: 600).', 'Añade al menos un carril (por ejemplo  WT: 600).'));
    const empty = lanes.filter(l => !l.sizes.length);
    if (empty.length) return fail(T(`Lane "${esc(empty[0].label)}" has no valid size: use numbers between 10 and 100000 bp (for example  ${esc(empty[0].label)}: 600, 250).`, `El carril "${esc(empty[0].label)}" no tiene ningún tamaño válido: usa números entre 10 y 100000 pb (por ejemplo  ${esc(empty[0].label)}: 600, 250).`));
    let h = GL.gelMarkerSvg(key, p, lanes);
    const rows = lanes.flatMap(l => l.sizes.map(b => { const r = GL.bracket(key, b); return `<tr><td>${l.label}</td><td>${b} bp</td><td>${r.exact ? T('same size as a marker band', 'mismo tamaño que una banda del marcador') : (r.above && r.below ? `${T('between', 'entre')} ${r.below} ${T('and', 'y')} ${r.above} bp` : r.above ? `${T('below the smallest band (', 'por debajo de la banda menor (')}${r.above})` : `${T('above the largest band (', 'por encima de la banda mayor (')}${r.below})`)}</td><td>${b < w[0] || b > w[1] ? T('outside the best resolution range', 'fuera del rango de mejor resolución') : ''}</td></tr>`; }));
    if (rows.length) h += `<div class="scroll" style="margin-top:8px"><table><thead><tr><th>${T('Lane', 'Carril')}</th><th>${T('Size', 'Tamaño')}</th><th>${T('Runs', 'Corre')}</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
    h += `<p class="small">${T('Marker band sizes come from the manufacturer\'s product sheet', 'Los tamaños del marcador proceden de la hoja del fabricante')}${L.verified ? '' : T(' (here the range and band count are confirmed but the individual sizes are inferred)', ' (aquí se confirman el rango y el número de bandas, pero los tamaños concretos son inferidos)')}. ${T('Resolving ranges: 0.8, 1.0 and 1.2 % follow Invitrogen\'s TAE table; the others are typical values, not from a datasheet.', 'Rangos de resolución: 0,8, 1,0 y 1,2 % siguen la tabla TAE de Invitrogen; el resto son valores típicos, no de una hoja técnica.')} ${T('Bright bars are the reference bands.', 'Las barras más gruesas son las bandas de referencia.')}</p>`;
    $('gel-out').innerHTML = h; note();
  }
  $('gel-go').onclick = run; lad.onchange = pct.onchange = run;
  $('gel-pcr').onclick = () => { const n = $('pa').value; $('gel-lanes').value = (T('amplicon', 'amplicón') + ': ' + n); run(); };
  $('gel-lanes').value = 'WT: 600\nedited: 600, 380, 220';
  const note = () => $('gel-note').textContent = T('Tip: pick the gel % so your bands fall inside the resolving range.', 'Consejo: elige el % de agarosa para que tus bandas caigan dentro del rango de resolución.');
})();
$('pgo').onclick = () => {
  const out = $('pout');
  try {
    const f = $('pf').value.replace(/\s/g, '').toUpperCase(), r = $('pr').value.replace(/\s/g, '').toUpperCase(); if (!f || !r) throw new Error(T('Enter both primers.', 'Introduce los dos cebadores.'));
    const ampTxt = GL.cleanSequence($('p-amp').value)[0], amp = ampTxt ? ampTxt.seq : +$('pa').value;
    const lab = GL.pcrLab(f, r, amp, { polymerase: $('pp').value, template: $('pt').value, templateNg: +$('p-ng').value, templateBp: +$('p-bp').value, fwdTail: +$('pft').value || 0, revTail: +$('prt').value || 0, stage: $('pstage').value });
    const p = lab.plan, pol = p.pol, gc = lab.gc;
    let h = `<section class="panel reveal in"><div class="kpis">
      <div><small>${T('Annealing', 'Anillamiento')} ${tagHtml('v')}</small><span class="big" id="k-ta">${Math.round(p.annealC)}</span> °C<small>${lab.twoStep ? T('≥ 72 °C: a 2-step programme is possible', '≥ 72 °C: es posible un programa de 2 pasos') : T('lowest Tm', 'Tm más baja') + ' ' + Math.min(p.fwd.tm, p.rev.tm).toFixed(1) + ' °C ' + (pol.taOffset >= 0 ? '+' : '−') + ' ' + Math.abs(pol.taOffset)}</small></div>
      <div><small>${T('Extension', 'Extensión')} ${tagHtml('v')}</small><span class="big">${p.extendS}</span> s<small>${pol.extendC} °C · ${p.ampliconBp} bp</small></div>
      <div><small>${T('Cycles', 'Ciclos')} ${tagHtml('h')}</small><span class="big">${lab.cycles}</span><small>${esc(T('from ' + Math.round(lab.copies).toLocaleString('en') + ' template copies', 'con ' + Math.round(lab.copies).toLocaleString('es') + ' copias de molde'))}</small></div>
      <div><small>${T('Run time (no ramps)', 'Duración (sin rampas)')}</small><span class="big">${Math.round(lab.totalMin)}</span> min<small>${esc(pol.label)}</small></div></div>`;
    h += lab.cycles !== lab.rawCycles ? `<p class="small">${T('The estimate was', 'La estimación era')} ${lab.rawCycles} ${T('cycles; it is clamped to the NEB range.', 'ciclos; se limita al rango de NEB.')}</p>` : '';
    h += `<h3>${T('Thermal profile', 'Perfil térmico')}</h3>${GL.thermalSvg(lab)}`;
    h += `<div class="detail two" style="margin-top:12px"><div class="card" id="cy"></div>
      <div class="card"><h3>${T('If it does not work first time', 'Si no funciona a la primera')}</h3><p class="small">${T('Run a gradient around the computed temperature', 'Haz un gradiente alrededor de la temperatura calculada')} ${tagHtml('h')}</p><div class="chips">${lab.gradient.map(t => `<span class="gchip">${t} °C</span>`).join('')}</div>` + (gc ? `<p style="margin-top:12px"><b>GC ${gc.gc.toFixed(0)}%</b> ${tagHtml('v')}<br>${gc.advice.map(a => esc(tx(a))).join('<br>')}</p>` : `<p class="small" style="margin-top:12px">${T('Paste the amplicon sequence to get GC-specific advice.', 'Pega la secuencia del amplicón para recibir consejos según el GC.')}</p>`) + `</div></div>`;
    h += `<p class="small">${esc(tx(lab.cycleNote))}</p>${warnList(lab.warnings)}<details><summary>${T('Notes and sources', 'Notas y fuentes')}</summary><ul class="n">${p.notes.map(n => `<li>${esc(tx(n))}</li>`).join('')}</ul></details></section>`;
    out.innerHTML = h; cyclerUi(lab, amp); markDone('geno'); observeReveal();
  } catch (e) { out.innerHTML = `<div class="note err">${esc(tx(e.message))}</div>`; }
};

/* ---------- stage: where the template is (plant genome / E. coli colony / Agrobacterium colony / purified plasmid) ---------- */
const STAGE_NOTE = {
  plant: ['Template: genomic DNA from the plant. This is the stage where the genome you loaded in the Guides tab is the right one to check against.', 'Molde: ADN genómico de la planta. Es la etapa en la que el genoma que cargaste en la pestaña Guías es el correcto para comprobar.'],
  plasmid: ['Template: purified plasmid (miniprep or a vector stock), for example to amplify an insert. Use a high-fidelity polymerase if the product will be cloned.', 'Molde: plásmido purificado (miniprep o un stock de vector), por ejemplo para amplificar un inserto. Usa una polimerasa de alta fidelidad si el producto se va a clonar.'],
  ecoli: ['Template: a bacterial colony in E. coli carrying your plasmid. NEB: touch a colony, resuspend it in water and use about 1 µL, because too many cells inhibit the reaction. Start with a 2-5 min step at 94 °C to lyse the cells.', 'Molde: una colonia de E. coli con tu plásmido. NEB: toca una colonia, resuspéndela en agua y usa aproximadamente 1 µL, porque demasiadas células inhiben la reacción. Empieza con 2-5 min a 94 °C para lisar las células.'],
  agro: ['Template: a colony of Agrobacterium carrying your binary plasmid. Use very little material (excess inhibits the PCR); a crude alkaline lysate has been used as template (protocols.io, Grusky and Dervinis 2025). Cycling times for Agrobacterium are not verified here: the OneTaq colony-PCR programme is only a starting point. Strain and antibiotic selection depend on your lab and vector.', 'Molde: una colonia de Agrobacterium con tu plásmido binario. Usa muy poco material (el exceso inhibe la PCR); se ha usado un lisado alcalino crudo como molde (protocols.io, Grusky y Dervinis 2025). Los tiempos para Agrobacterium no están verificados aquí: el programa de PCR de colonia con OneTaq es solo un punto de partida. La cepa y la selección con antibióticos dependen de tu laboratorio y del vector.']
};
function stageApply() {
  const st = $('pstage').value, bact = st === 'ecoli' || st === 'agro';
  if (bact) { $('pt').value = 'plasmid'; $('pp').value = 'onetaq'; }
  else { $('pt').value = st === 'plant' ? 'genomic' : 'plasmid'; if ($('pp').value === 'onetaq') $('pp').value = 'q5'; }
  $('pt').disabled = bact; $('pt').onchange();
  $('p-isp-ui').classList.toggle('hidden', st !== 'plant'); $('p-isp-off').classList.toggle('hidden', st === 'plant');
  stageTexts();
}
function stageTexts() {
  const st = $('pstage').value;
  $('p-isp-off').textContent = st !== 'plant' ? T('In this stage the template is a plasmid, not the Arabidopsis genome you loaded, so the genome check does not apply. To see the bands from a colony, use the clone simulator in Insert & cloning (it works on your vector sequence).', 'En esta etapa el molde es un plásmido, no el genoma de Arabidopsis que cargaste, así que la comprobación en el genoma no aplica. Para ver las bandas de una colonia usa el simulador de clon en Inserto y clonaje (trabaja sobre la secuencia de tu vector).') : '';
  $('p-stage-note').textContent = T(STAGE_NOTE[st][0], STAGE_NOTE[st][1]);
}
function setStage(st) { $('pstage').value = st; stageApply(); }
$('pstage').onchange = () => { stageApply(); if ($('pout').innerHTML.trim() && $('pf').value.trim() && $('pr').value.trim()) $('pgo').click(); }; stageApply();

/* ---------- editable thermocycler ---------- */
const CY_FIELDS = [['initT', 'initS', 'Initial denaturation', 'Desnaturalización inicial'], ['denT', 'denS', 'Denaturation', 'Desnaturalización'], ['annT', 'annS', 'Annealing', 'Anillamiento'], ['extT', 'extS', 'Extension', 'Extensión'], ['finT', 'finS', 'Final extension', 'Extensión final']];
function cyclerUi(lab, amp) {
  const box = $('cy'), ampBp = typeof amp === 'string' ? amp.length : amp, ctx = { pol: lab.plan.pol.key, template: $('pt').value, ampBp, annealC: lab.plan.annealC, stage: $('pstage').value };
  const base = GL.cyclerDefaults(lab, $('pstage').value); let cfg = Object.assign({}, base);
  const ref = GL.PCR_REF[ctx.pol], ICON = { ok: '✓', warn: '!', bad: '✗', impossible: '⛔' };
  const LV = { ok: T('Looks fine', 'Todo en orden'), warn: T('Possible, but outside the usual range', 'Posible, pero fuera del rango habitual'), bad: T('Likely to fail or give a poor result', 'Probable que falle o salga mal'), impossible: T('Cannot run: fix the marked values', 'No se puede ejecutar: corrige los valores marcados') };
  box.innerHTML = `<h3>${T('Thermocycler', 'Termociclador')}</h3><p class="small">${T('Edit it like on the machine. Each value is checked against ' + ref.name + ' (' + ref.maker + ').', 'Edítalo como en el aparato. Cada valor se compara con ' + ref.name + ' (' + ref.maker + ').')}</p>
  <div class="cy-grid"><span class="cy-h"></span><span class="cy-h">°C</span><span class="cy-h">${T('time (s)', 'tiempo (s)')}</span><span class="cy-h"></span>
  ${CY_FIELDS.map(([t, sec, en, es]) => `<label class="cy-l" for="cy-${t}">${T(en, es)}</label><input id="cy-${t}" type="number" step="any" inputmode="decimal"><input id="cy-${sec}" type="number" step="any" inputmode="decimal"><span class="cy-s" id="cy-m-${t}"></span>`).join('')}
  <label class="cy-l" for="cy-cycles">${T('Cycles', 'Ciclos')}</label><input id="cy-cycles" type="number" step="1"><span></span><span class="cy-s" id="cy-m-cycles"></span>
  <label class="cy-l" for="cy-holdT">${T('Hold', 'Mantener')}</label><input id="cy-holdT" type="number" step="any"><span></span><span class="cy-s" id="cy-m-holdT"></span></div>
  <label class="check" style="margin:8px 0"><input type="checkbox" id="cy-two"><span>${T('2-step (anneal and extend together)', '2 pasos (anillar y extender juntos)')}</span></label>
  <div id="cy-verdict" role="status"></div><div id="cy-msgs"></div><pre id="cy-pre"></pre>
  <div class="actions" style="margin-top:0"><button class="btn ghost" id="cy-copy">${T('Copy programme', 'Copiar programa')}</button><button class="btn ghost" id="cy-reset">${T('Reset to kerf values', 'Volver a los valores de kerf')}</button></div>
  <p class="small">${T('Manufacturer guide', 'Guía del fabricante')}: <a href="${ref.guide}" target="_blank" rel="noopener">${esc(ref.name)} ↗</a> · <a href="${ref.tm}" target="_blank" rel="noopener">${T('NEB Tm calculator', 'Calculadora de Tm de NEB')} ↗</a></p>`;
  const ids = ['initT', 'initS', 'denT', 'denS', 'annT', 'annS', 'extT', 'extS', 'finT', 'finS', 'cycles', 'holdT'];
  const fill = () => { for (const k of ids) $('cy-' + k).value = cfg[k]; $('cy-two').checked = cfg.twoStep; };
  const run = () => {
    for (const k of ids) { const v = $('cy-' + k).value; cfg[k] = v === '' ? NaN : +v; } cfg.twoStep = $('cy-two').checked;
    for (const k of ['annT', 'annS']) $('cy-' + k).disabled = cfg.twoStep;
    const r = GL.checkCycler(cfg, ctx), by = {};
    for (const it of r.items) (by[it.field] = by[it.field] || []).push(it);
    for (const k of ids.concat(['twoStep'])) { const el = $('cy-' + k); if (el) el.classList.remove('cy-ok', 'cy-warn', 'cy-bad', 'cy-impossible'); }
    document.querySelectorAll('#cy [id^=cy-m-]').forEach(e => { e.textContent = ''; e.className = 'cy-s'; });
    const rank = { ok: 0, warn: 1, bad: 2, impossible: 3 };
    for (const [f, its] of Object.entries(by)) { const lv = its.reduce((a, x) => rank[x.level] > rank[a] ? x.level : a, 'ok'); const pair = { initS: 'initT', denS: 'denT', annS: 'annT', extS: 'extT', finS: 'finT' }[f] || f;
      const m = $('cy-m-' + pair); if (m) { m.textContent = ICON[lv]; m.className = 'cy-s cy-' + lv; m.title = its.map(x => lang === 'es' ? x.es : x.en).join(' | '); }
      const el = $('cy-' + f); if (el) el.classList.add('cy-' + lv); }
    $('cy-verdict').className = 'cy-verdict cy-' + r.level;
    $('cy-verdict').innerHTML = `<b>${ICON[r.level]} ${LV[r.level]}</b>${isFinite(r.totalMin) ? ` · ${Math.round(r.totalMin)} min` : ''}`;
    $('cy-msgs').innerHTML = r.items.length ? `<ul class="n">${r.items.map(x => `<li class="cy-${x.level}">${ICON[x.level]} ${esc(lang === 'es' ? x.es : x.en)}</li>`).join('')}</ul>` : '';
    const st = r.level === 'impossible' ? null : GL.cyclerSteps(cfg); $('cy-pre').textContent = st ? st[lang === 'es' ? 'es' : 'en'].join('\n') : '—';
    box._steps = st;
  };
  fill(); run();
  box.addEventListener('input', run);
  $('cy-reset').onclick = () => { cfg = Object.assign({}, base); fill(); run(); };
  $('cy-copy').onclick = () => { if (box._steps) copyText(box._steps[lang === 'es' ? 'es' : 'en'].join('\n')); else toast(T('Fix the marked values first.', 'Corrige antes los valores marcados.')); };
}


/* ---------- gene by name (Ensembl) ---------- */
app.gene = null; app.tIdx = 0;
$('g-sp-list').innerHTML = GL.PLANT_SPECIES.map(s => `<option value="${s}">`).join('') + Object.entries(GL.BACTERIA).map(([k, b]) => `<option value="${k}" label="${b.label}">`).join('');
$('g-sp').addEventListener('input', () => { const k = GL.bacteriaKey($('g-sp').value); $('g-q').placeholder = k ? GL.BACTERIA[k].example : 'AT1G01040'; $('g-sp-hint').textContent = k ? T('Bacterial genome from Ensembl Bacteria (reference strain: ' + GL.BACTERIA[k].label + '). Use a gene symbol (' + GL.BACTERIA[k].example + ') or a locus tag. Your own strain (DH5α, GV3101...) differs from the reference in places: check the primers against your own sequence.', 'Genoma bacteriano de Ensembl Bacteria (cepa de referencia: ' + GL.BACTERIA[k].label + '). Usa un símbolo de gen (' + GL.BACTERIA[k].example + ') o un locus tag. Tu cepa (DH5α, GV3101...) difiere de la de referencia en algunos sitios: comprueba los cebadores con tu propia secuencia.') : ''; });
const geneActive = () => !!(app.gene && state && !state.region && state.records[0] && state.records[0].seq === app.gene.seq);
const curTranscript = () => app.gene ? app.gene.transcripts[app.tIdx] : null;
function cutKind(g) { return GL.locateCut(cutLocalOf(g, 1), curTranscript()).kind; }
function cutText(loc) {
  if (loc.kind === 'cds') return `${T('The cut falls in the CDS', 'El corte cae en la CDS')}: exon ${loc.exon}/${loc.nExons}, ${T('codon', 'codón')} ${loc.codon}${loc.phase ? ' (' + T('inside the codon', 'dentro del codón') + ')' : ''} · nt ${loc.nt} ${T('of', 'de')} ${loc.cdsLen} (${loc.fractionPct.toFixed(0)}%)${loc.edge < 10 ? ' · ' + T('close to an exon edge', 'cerca del borde de un exón') : ''}`;
  if (loc.kind === 'utr') return `${T('The cut falls in a UTR (exon', 'El corte cae en una UTR (exón')} ${loc.exon}): ${T('it will not disrupt the protein directly', 'no alterará la proteína directamente')}.`;
  if (loc.kind === 'intron') return `${T('The cut falls in an intron', 'El corte cae en un intrón')}${loc.edge != null ? ' (' + loc.edge + ' ' + T('bp from the nearest exon edge', 'pb del borde de exón más cercano') + ')' : ''}.`;
  return '';
}
function geneBadge(g) {
  if (!geneActive()) return '';
  const l = GL.locateCut(cutLocalOf(g, 1), curTranscript());
  const txt = l.kind === 'cds' ? `CDS · exon ${l.exon} · ${T('codon', 'codón')} ${l.codon}` : l.kind === 'utr' ? 'UTR' : l.kind === 'intron' ? T('intron', 'intrón') : '';
  return txt ? `<br><span class="tag ${l.kind === 'cds' ? 'v' : 'h'}" style="margin:0">${txt}</span>` : '';
}
function featureBoxes(lo, hi) {
  const tr = curTranscript(); if (!tr) return [];
  const out = []; for (const [a, b] of tr.exons) { const A = Math.max(a, lo) - lo, B = Math.min(b, hi) - lo; if (B > A) out.push([A, B, false]); }
  for (const [a, b] of tr.cds) { const A = Math.max(a, lo) - lo, B = Math.min(b, hi) - lo; if (B > A) out.push([A, B, true]); }
  return out;
}
function geneErrText(e) {
  if (e.code === 'NETWORK') return T('The browser could not reach Ensembl. This usually means the page is open inside a viewer that blocks internet calls (for example the Claude preview), or you are offline. Open it from your GitHub Pages address or from the downloaded file.', 'El navegador no pudo conectar con Ensembl. Suele pasar si la página está abierta dentro de un visor que bloquea llamadas a internet (por ejemplo la vista previa de Claude) o si no hay conexión. Ábrela desde tu dirección de GitHub Pages o desde el archivo descargado.') + (e.detail ? ` (${e.detail})` : '');
  if (e.code === 'NOTFOUND' && e.speciesTried) return T('Ensembl Bacteria did not return that gene. Check the gene symbol or locus tag. If you are sure it exists, Ensembl may name this strain differently: open the strain on bacteria.ensembl.org and paste its name from the address bar (for example escherichia_coli_str_k_12_substr_mg1655_gca_000005845) into the Species box.', 'Ensembl Bacteria no devolvió ese gen. Revisa el símbolo o el locus tag. Si estás seguro de que existe, puede que Ensembl llame a esta cepa de otra forma: abre la cepa en bacteria.ensembl.org y pega su nombre de la barra de direcciones (por ejemplo escherichia_coli_str_k_12_substr_mg1655_gca_000005845) en la casilla Especie.') + ` (${e.speciesTried.join(', ')})`;
  if (e.code === 'NOTFOUND') return T('Ensembl does not know that gene in this species: check the spelling and the species name.', 'Ensembl no conoce ese gen en esta especie: revisa la ortografía y el nombre de la especie.') + ` (${e.message})`;
  if (e.code === 'EMPTY') return T('Type a gene name or locus (letters, digits, _ . -).', 'Escribe un nombre de gen o locus (letras, números, _ . -).');
  return T('Ensembl answered with an error', 'Ensembl respondió con un error') + ': ' + e.message;
}
function renderGeneCard() {
  const G0 = app.gene, box = $('g-card'); if (!G0) { box.innerHTML = ''; $('f-cds-box').classList.add('hidden'); return; }
  const g = G0.gene, tr = curTranscript(), url = `https://${g.site === 'bacteria' ? 'bacteria' : 'plants'}.ensembl.org/${g.species.charAt(0).toUpperCase() + g.species.slice(1)}/Gene/Summary?g=${encodeURIComponent(g.id)}`;
  box.innerHTML = `<div class="note ok"><b>${esc(g.name)}</b> · ${esc(g.id)} · ${esc(g.chr)}:${g.start}-${g.end} (${g.strand > 0 ? '+' : '−'})<br><span class="small">${esc(g.description)}</span><br>
   <span class="small">${T('Transcript', 'Transcrito')}: <select id="g-tr" style="width:auto;display:inline-block;padding:3px 8px">${G0.transcripts.map((t, i) => `<option value="${i}">${t.id}${t.canonical ? ' (canonical)' : ''} · ${t.exons.length} exons · ${t.aa > 0 ? t.aa + ' aa' : 'non-coding'}</option>`).join('')}</select> · <a href="${url}" target="_blank" rel="noopener" style="color:var(--accent)">Ensembl Plants ↗</a></span><br>
   <span class="small">${T('The sequence below is oriented like the gene (5′→3′ of the transcript) with', 'La secuencia de abajo está orientada como el gen (5′→3′ del transcrito) con')} ${G0.flank} bp ${T('of flank on each side. Source: ' + (g.site === 'bacteria' ? 'Ensembl Bacteria' : 'Ensembl Plants') + '.', 'de flanco a cada lado. Fuente: ' + (g.site === 'bacteria' ? 'Ensembl Bacteria' : 'Ensembl Plants') + '.')}</span></div>`;
  $('g-tr').value = app.tIdx; $('g-tr').onchange = () => { app.tIdx = +$('g-tr').value; if (state && geneActive()) renderResults(); };
  $('f-cds-box').classList.remove('hidden');
}
$('g-go').onclick = async () => {
  const st = $('g-status'); st.textContent = T('Asking Ensembl...', 'Preguntando a Ensembl...'); $('g-go').disabled = true;
  try {
    const res = await GL.fetchGene($('g-q').value, $('g-sp').value.trim().toLowerCase(), Math.min(5000, Math.max(100, +$('g-flank').value || 500)));
    app.gene = res; app.tIdx = 0; state = null; $('results').classList.add('hidden'); $('detail').classList.add('hidden');
    const g = res.gene; $('target').value = `>${g.id} ${g.name} ${g.chr}:${res.rs}-${res.re}(${g.strand > 0 ? '+' : '-'}) ${g.species} Ensembl\n` + res.seq.replace(/(.{70})/g, '$1\n');
    $('region').value = ''; renderGeneCard(); st.textContent = `${res.seq.length} bp`;
    toast(T('Gene loaded. Now press "Design guides".', 'Gen cargado. Ahora pulsa «Diseñar guías».'));
  } catch (e) { st.textContent = ''; $('g-card').innerHTML = `<div class="note err">${esc(geneErrText(e))}</div>`; }
  $('g-go').disabled = false;
};
$('g-q').addEventListener('keydown', e => { if (e.key === 'Enter') $('g-go').click(); });

/* ---------- start ---------- */
/* ---------- drop zones ---------- */
function fmtSize(n) { return n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' kB'; }
document.querySelectorAll('label.drop').forEach(z => {
  const inp = z.querySelector('input'), nm = z.querySelector('.dname');
  const exts = inp.accept.split(',').map(s => s.trim().toLowerCase());
  inp.addEventListener('change', () => { const fs = [...inp.files]; nm.textContent = fs.length ? (fs.length > 1 ? fs.length + ' ' + T('files', 'archivos') : fs[0].name + ' · ' + fmtSize(fs[0].size)) : ''; z.classList.toggle('has', fs.length > 0); });
  ['dragenter', 'dragover'].forEach(ev => z.addEventListener(ev, e => { e.preventDefault(); z.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => z.addEventListener(ev, e => { e.preventDefault(); z.classList.remove('over'); }));
  z.addEventListener('drop', e => {
    const fs = [...e.dataTransfer.files].filter(f => exts.some(x => f.name.toLowerCase().endsWith(x)));
    if (!fs.length) { toast(T('That file type is not accepted here.', 'Ese tipo de archivo no se admite aquí.')); return; }
    const dt = new DataTransfer(); (inp.multiple ? fs : [fs[0]]).forEach(f => dt.items.add(f)); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
  });
});
window.addEventListener('dragover', e => e.preventDefault()); window.addEventListener('drop', e => e.preventDefault());

['venz', 'gg-enz'].forEach(id => { $(id).innerHTML = Object.entries(GL.GG).map(([k, v]) => `<option value="${k}">${k}${v.alias ? ' (= ' + v.alias + ')' : ''}</option>`).join(''); });
(function init() {
  const th = store.get('gl_theme'); if (th) setTheme(th);
  const sl = store.get('gl_lang'); lang = sl || ((navigator.language || 'es').toLowerCase().startsWith('en') ? 'en' : 'es');
  const inv = store.get('gl_inv'); if (inv) { $('inv-text').value = inv; loadInventory(inv, false); }
  buildHelix(); buildTicker(); setLang(lang); renderRoute(); renderUniversal(); refreshInsert(); refreshPrimers(); observeReveal(); startCounters();
})();


$('p-isp-ui').innerHTML = ispControls('isp-p'); ispBind('isp-p', () => ({ fwd: $('pf').value, rev: $('pr').value, fwdTail: +$('pft').value || 0, revTail: +$('prt').value || 0 }));

/* ---- suggestions / bug reports: pre-filled GitHub issue, no data leaves the page until the user clicks ---- */
// One short template per report type, so the email arrives with only what is needed (swapped only while the box is untouched).
const FB_TPL = {
  bug: { en: 'What I did (tab, buttons, values):\n\nWhat happened:\n\nWhat I expected:\n', es: 'Qué hice (pestaña, botones, valores):\n\nQué pasó:\n\nQué esperaba:\n' },
  data: { en: 'Where (tab and field):\n\nKerf says:\n\nThe source says (link):\n', es: 'Dónde (pestaña y campo):\n\nKerf dice:\n\nLa fuente dice (enlace):\n' },
  idea: { en: 'What I would like Kerf to do:\n\nWhy (what it solves in my work):\n', es: 'Qué me gustaría que hiciera Kerf:\n\nPor qué (qué problema resuelve en mi trabajo):\n' },
  question: { en: '', es: '' }
};
let fbLast = '';
function fbApplyTemplate() {
  const box = $('fb-body'), cur = box.value;
  const isTpl = !cur.trim() || Object.values(FB_TPL).some(t => cur === t.en || cur === t.es);
  if (!isTpl) return;
  const t = (FB_TPL[$('fb-type').value] || FB_TPL.question)[lang]; box.value = t; fbLast = t;
}
function fbBrowser() {
  const u = navigator.userAgent, m = /(Edg|Firefox|Chrome|Version)\/(\d+)/.exec(u), os = /Windows|Mac OS X|Android|iPhone|iPad|Linux/.exec(u);
  const name = !m ? 'browser' : m[1] === 'Edg' ? 'Edge' : m[1] === 'Version' ? 'Safari' : m[1];
  return name + (m ? ' ' + m[2] : '') + (os ? ', ' + os[0] : '');
}
function fbCompose() {
  const type = $('fb-type').value, label = { bug: 'bug', idea: 'enhancement', data: 'data', question: 'question' }[type];
  const kind = { bug: 'Bug', idea: 'Suggestion', data: 'Value or protocol looks wrong', question: 'Question' }[type];
  const view = (document.querySelector('.view.on') || {}).id || '';
  const title = ($('fb-title').value.trim() || kind).slice(0, 120);
  const env = `\n\n-- Kerf v${GL.VERSION} · ${lang} · ${view.replace('view-', '')} · ${fbBrowser()}`;
  const raw = $('fb-body').value, untouched = Object.values(FB_TPL).some(t => raw === t.en || raw === t.es);
  const body = ((untouched ? '' : raw.trim()) || '(describe it here)').slice(0, 3000) + env;
  const url = `${GL.PROVENANCE.repo}/issues/new?labels=${encodeURIComponent(label)}&title=${encodeURIComponent('[' + kind + '] ' + title)}&body=${encodeURIComponent(body.slice(0, 5500))}`;
  const mail = `mailto:${GL.PROVENANCE.email}?subject=${encodeURIComponent('Kerf: ' + '[' + kind + '] ' + title)}&body=${encodeURIComponent(body.slice(0, 1800)).replace(/%0A/g, '%0D%0A')}`;
  return { title: '[' + kind + '] ' + title, body, url, mail };
}
$('fb-type').addEventListener('change', fbApplyTemplate);
fbApplyTemplate();
$('fb-mail').onclick = () => { const r = fbCompose(); window.location.href = r.mail; $('fb-note').innerHTML = T('If your email app did not open, copy the text and write to', 'Si no se abrió tu aplicación de correo, copia el texto y escribe a') + ` <a href="mailto:${GL.PROVENANCE.email}">${GL.PROVENANCE.email}</a>.`; };
$('fb-go').onclick = () => { const r = fbCompose(); window.open(r.url, '_blank', 'noopener'); $('fb-note').textContent = T('Opened GitHub in a new tab: press "Submit new issue" there. If nothing opened, use "Copy as text".', 'Se ha abierto GitHub en otra pestaña: pulsa "Submit new issue" allí. Si no se abrió nada, usa "Copiar como texto".'); };
$('fb-copy').onclick = async () => { const r = fbCompose(); const txt = r.title + '\n\n' + r.body; try { await navigator.clipboard.writeText(txt); $('fb-note').textContent = T('Copied.', 'Copiado.'); } catch (e) { $('fb-body').value = txt; $('fb-note').textContent = T('Could not use the clipboard: the text is in the box, copy it from there.', 'No se pudo usar el portapapeles: el texto está en la caja, cópialo de ahí.'); } };
$('foot-fb').onclick = e => { e.preventDefault(); go('about'); setTimeout(() => $('feedback').scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); };
