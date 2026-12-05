/* Copyright (c) 2026 Samuel Ubiedo Cerqueira. Kerf: https://github.com/Print-Samuel/kerf. Licensed under the licence in the repository's LICENSE file. */
/* Kerf UI layer: custom dropdowns, number steppers and a species combobox.
   The native <select>/<input> stay in the DOM (visually hidden or restyled), so value, events,
   disabled and programmatic changes keep working for the rest of the app. */
(function () {
  const CHEV = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const CHECK = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="m2.5 6.3 2.2 2.2 4.8-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const MINUS = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 6h7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const PLUS = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 6h7M6 2.5v7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const fire = (node, type) => node.dispatchEvent(new Event(type, { bubbles: true }));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- shared floating panel ---------- */
  const panel = el('div', 'ddp'); panel.setAttribute('role', 'listbox'); panel.id = 'dd-panel';
  let cur = null; // { anchor, trigger, items, active, pick, onClose, typed, typedAt }
  let closeTimer = 0;
  document.body.appendChild(panel);

  function place() {
    if (!cur) return;
    if (!document.body.contains(cur.anchor)) { closePanel(true); return; }
    const r = cur.anchor.getBoundingClientRect(), vh = innerHeight, vw = innerWidth;
    const w = Math.max(r.width, 180);
    panel.style.minWidth = w + 'px'; panel.style.width = ''; // content can grow, never smaller than the field
    panel.style.maxHeight = '';
    const natural = Math.min(panel.scrollHeight, 300);
    const below = vh - r.bottom - 12, above = r.top - 12;
    const up = natural > below && above > below;
    const mh = Math.max(120, Math.min(300, up ? above : below));
    panel.style.maxHeight = mh + 'px';
    const h = Math.min(natural, mh);
    let left = Math.min(Math.max(8, r.left), vw - Math.max(w, panel.offsetWidth) - 8);
    panel.style.left = left + 'px';
    panel.style.top = (up ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
    panel.classList.toggle('up', up);
  }

  function render() {
    panel.innerHTML = '';
    cur.items.forEach((it, i) => {
      if (it.header) { panel.appendChild(el('div', 'ddg', esc(it.text))); return; }
      const d = el('div', 'ddi' + (it.selected ? ' sel' : '') + (it.disabled ? ' dis' : '') + (i === cur.active ? ' act' : ''));
      d.setAttribute('role', 'option'); d.dataset.i = i;
      d.setAttribute('aria-selected', it.selected ? 'true' : 'false');
      d.innerHTML = `<span class="ddt1">${esc(it.text)}${it.sub ? `<span class="dds">${esc(it.sub)}</span>` : ''}</span><span class="ddk">${it.selected ? CHECK : ''}</span>`;
      panel.appendChild(d);
    });
    if (!cur.items.some(x => !x.header)) panel.appendChild(el('div', 'dde', esc(cur.empty || '—')));
  }

  function openPanel(cfg) {
    clearTimeout(closeTimer);
    if (cur && cur.anchor !== cfg.anchor) closePanel(true);
    cur = Object.assign({ active: -1, typed: '', typedAt: 0 }, cfg);
    if (cur.active < 0) cur.active = cur.items.findIndex(x => x.selected && !x.header && !x.disabled);
    render(); panel.style.visibility = ''; place();
    requestAnimationFrame(() => { if (!cur) return; panel.classList.add('open'); cur.trigger.setAttribute('aria-expanded', 'true'); cur.anchor.classList.add('open'); scrollActive(true); });
  }
  function refreshPanel(items) { if (!cur) return; cur.items = items; cur.active = Math.min(cur.active, items.length - 1); render(); place(); }
  function closePanel(now) {
    if (!cur) return;
    const c = cur; cur = null;
    panel.classList.remove('open'); c.trigger.setAttribute('aria-expanded', 'false'); c.anchor.classList.remove('open');
    if (c.onClose) c.onClose();
    if (now || reduce()) { panel.innerHTML = ''; return; }
    closeTimer = setTimeout(() => { if (!cur) panel.innerHTML = ''; }, 170);
  }
  function scrollActive(center) {
    const a = panel.querySelector('.ddi.act') || (center && panel.querySelector('.ddi.sel')); if (!a) return;
    const top = a.offsetTop, bot = top + a.offsetHeight;
    if (center) panel.scrollTop = Math.max(0, top - panel.clientHeight / 2 + a.offsetHeight / 2);
    else if (top < panel.scrollTop) panel.scrollTop = top - 4; else if (bot > panel.scrollTop + panel.clientHeight) panel.scrollTop = bot - panel.clientHeight + 4;
  }
  function move(dir) {
    if (!cur) return; const n = cur.items.length; if (!n) return;
    let i = cur.active;
    for (let k = 0; k < n; k++) { i = (i + dir + n) % n; const it = cur.items[i]; if (!it.header && !it.disabled) break; }
    cur.active = i; panel.querySelectorAll('.ddi').forEach(d => d.classList.toggle('act', +d.dataset.i === i)); scrollActive(false);
  }
  function pickActive() { if (!cur || cur.active < 0) return false; const it = cur.items[cur.active]; if (!it || it.header || it.disabled) return false; const p = cur.pick; closePanel(); p(it); return true; }
  panel.addEventListener('pointermove', e => { const d = e.target.closest('.ddi'); if (!d || !cur || d.classList.contains('dis')) return; const i = +d.dataset.i; if (i !== cur.active) { cur.active = i; panel.querySelectorAll('.ddi').forEach(x => x.classList.toggle('act', x === d)); } });
  panel.addEventListener('pointerdown', e => e.preventDefault()); // keep focus on the field
  panel.addEventListener('click', e => { const d = e.target.closest('.ddi'); if (!d || !cur || d.classList.contains('dis')) return; cur.active = +d.dataset.i; const it = cur.items[cur.active], p = cur.pick, tr = cur.trigger; closePanel(); p(it); try { tr.focus({ preventScroll: true }); } catch (x) { } });
  document.addEventListener('pointerdown', e => { if (cur && !panel.contains(e.target) && !cur.anchor.contains(e.target)) closePanel(); }, true);
  addEventListener('resize', place); addEventListener('scroll', e => { if (cur && !panel.contains(e.target)) place(); }, true);
  addEventListener('blur', () => closePanel());
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && cur) { closePanel(); } });

  /* ---------- <select> ---------- */
  function selItems(sel) {
    const out = []; let idx = -1;
    [...sel.children].forEach(ch => {
      if (ch.tagName === 'OPTGROUP') { out.push({ header: true, text: ch.label }); [...ch.children].forEach(o => { idx++; out.push({ text: o.textContent, idx, disabled: o.disabled || ch.disabled, selected: o.selected }); }); }
      else if (ch.tagName === 'OPTION') { idx++; out.push({ text: ch.textContent, idx, disabled: ch.disabled, selected: ch.selected }); }
    });
    return out;
  }
  const selDesc = { value: Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value'), selectedIndex: Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex') };

  function enhanceSelect(sel) {
    if (sel.dataset.ui || sel.multiple || sel.size > 1) return;
    sel.dataset.ui = '1';
    const inline = sel.style.display === 'inline-block' || sel.style.width === 'auto';
    const wrap = el('span', 'dd' + (inline ? ' dd-inline' : ''));
    const trig = el('button', 'ddb'); trig.type = 'button';
    trig.setAttribute('aria-haspopup', 'listbox'); trig.setAttribute('aria-expanded', 'false');
    const syncLab = () => { const a = sel.getAttribute('aria-label'); if (a) trig.setAttribute('aria-label', a); }; syncLab();
    new MutationObserver(syncLab).observe(sel, { attributes: true, attributeFilter: ['aria-label'] });
    const val = el('span', 'ddv'), chev = el('span', 'ddc', CHEV);
    trig.append(val, chev);
    if (sel.style.padding) { trig.style.padding = sel.style.padding; trig.style.paddingRight = '28px'; trig.style.fontSize = '13px'; }
    sel.parentNode.insertBefore(wrap, sel); wrap.append(trig, sel);
    sel.classList.add('dd-native'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
    const sync = () => {
      const o = sel.options[sel.selectedIndex];
      val.textContent = o ? o.textContent : ''; trig.title = val.textContent; val.classList.toggle('ph', !o || !o.value);
      trig.disabled = sel.disabled; wrap.classList.toggle('dis', sel.disabled);
      const hide = sel.hidden || sel.style.display === 'none'; wrap.style.display = hide ? 'none' : '';
      if (cur && cur.trigger === trig) refreshPanel(selItems(sel));
    };
    ['value', 'selectedIndex'].forEach(p => Object.defineProperty(sel, p, { configurable: true, get() { return selDesc[p].get.call(this); }, set(v) { selDesc[p].set.call(this, v); sync(); } }));
    new MutationObserver(sync).observe(sel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'style', 'label'] });
    sel.addEventListener('change', sync); sel.addEventListener('focus', () => trig.focus());
    const open = () => { if (sel.disabled) return; openPanel({ anchor: wrap, trigger: trig, items: selItems(sel), pick: it => { if (it.idx !== sel.selectedIndex) { selDesc.selectedIndex.set.call(sel, it.idx); sync(); fire(sel, 'input'); fire(sel, 'change'); } else sync(); } }); };
    trig.addEventListener('click', () => { cur && cur.trigger === trig ? closePanel() : open(); });
    trig.addEventListener('keydown', e => {
      const isOpen = cur && cur.trigger === trig;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!isOpen) open(); else move(e.key === 'ArrowDown' ? 1 : -1); }
      else if ((e.key === 'Enter' || e.key === ' ') && !(e.key === ' ' && isOpen && cur.typed)) { e.preventDefault(); if (!isOpen) open(); else if (!pickActive()) closePanel(); }
      else if (e.key === 'Home' || e.key === 'End') { if (isOpen) { e.preventDefault(); cur.active = e.key === 'Home' ? -1 : cur.items.length; move(e.key === 'Home' ? 1 : -1); } }
      else if (e.key === 'Tab') closePanel();
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { // type-ahead
        const items = isOpen ? cur.items : selItems(sel); const now = Date.now();
        const st = isOpen ? cur : (trig._ta = trig._ta || { typed: '', typedAt: 0 });
        st.typed = (now - st.typedAt > 700 ? '' : st.typed) + e.key.toLowerCase(); st.typedAt = now;
        const i = items.findIndex(x => !x.header && !x.disabled && x.text.toLowerCase().startsWith(st.typed));
        if (i >= 0) { if (isOpen) { cur.active = i; panel.querySelectorAll('.ddi').forEach(d => d.classList.toggle('act', +d.dataset.i === i)); scrollActive(false); } else { selDesc.selectedIndex.set.call(sel, items[i].idx); sync(); fire(sel, 'input'); fire(sel, 'change'); } }
      }
    });
    sync();
  }

  /* ---------- <input type=number> ---------- */
  function enhanceNumber(inp) {
    if (inp.dataset.ui || inp.closest('.stp')) return;
    inp.dataset.ui = '1';
    const wrap = el('span', 'stp');
    ['width', 'maxWidth', 'minWidth', 'marginTop', 'marginLeft', 'marginRight', 'marginBottom', 'flex'].forEach(p => { if (inp.style[p]) { wrap.style[p] = inp.style[p]; inp.style[p] = ''; } });
    const dec = el('button', 'stb', MINUS), inc = el('button', 'stb', PLUS);
    dec.type = inc.type = 'button'; dec.tabIndex = inc.tabIndex = -1;
    dec.setAttribute('aria-label', '−'); inc.setAttribute('aria-label', '+');
    inp.parentNode.insertBefore(wrap, inp); wrap.append(dec, inp, inc);
    const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
    const stepOf = () => { const s = parseFloat(inp.step); return s > 0 ? s : 1; };
    const dp = x => { const s = String(x); const i = s.indexOf('.'); return i < 0 ? 0 : s.length - i - 1; };
    const bounds = () => { const v = num(inp.value, NaN), mn = num(inp.min, -Infinity), mx = num(inp.max, Infinity); dec.disabled = inp.disabled || (isFinite(v) && v <= mn); inc.disabled = inp.disabled || (isFinite(v) && v >= mx); wrap.classList.toggle('dis', inp.disabled); wrap.style.display = (inp.hidden || inp.style.display === 'none') ? 'none' : ''; };
    const bump = (dir, mult) => {
      const st = stepOf() * (mult || 1), mn = num(inp.min, -Infinity), mx = num(inp.max, Infinity);
      let v = num(inp.value, NaN);
      if (!isFinite(v)) v = isFinite(mn) ? mn : 0; else v = v + dir * st;
      v = Math.min(mx, Math.max(mn, v)); v = +v.toFixed(Math.max(dp(stepOf()), dp(num(inp.value, 0)), 0));
      if (String(v) !== inp.value) { nativeSet.call(inp, String(v)); fire(inp, 'input'); fire(inp, 'change'); }
      bounds();
    };
    const nativeSet = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    const nativeGet = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').get;
    Object.defineProperty(inp, 'value', { configurable: true, get() { return nativeGet.call(this); }, set(v) { nativeSet.call(this, v); bounds(); } });
    let t1 = 0, t2 = 0, n = 0;
    const stop = () => { clearTimeout(t1); clearInterval(t2); n = 0; };
    [[dec, -1], [inc, 1]].forEach(([b, dir]) => {
      b.addEventListener('pointerdown', e => { if (b.disabled || e.button > 0) return; e.preventDefault(); bump(dir); n = 0; t1 = setTimeout(() => { t2 = setInterval(() => { n++; bump(dir, n > 30 ? 25 : n > 14 ? 5 : 1); }, 70); }, 380); });
      ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(ev => b.addEventListener(ev, stop));
      b.addEventListener('click', e => e.preventDefault());
    });
    inp.addEventListener('input', bounds); inp.addEventListener('change', bounds);
    inp.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); bump(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey ? 10 : 1); } });
    new MutationObserver(bounds).observe(inp, { attributes: true, attributeFilter: ['disabled', 'min', 'max', 'step', 'hidden', 'style'] });
    bounds();
  }

  /* ---------- species combobox (input + datalist) ---------- */
  function enhanceCombo(inp) {
    if (inp.dataset.ui || !inp.getAttribute('list')) return;
    const dl = document.getElementById(inp.getAttribute('list')); if (!dl) return;
    inp.dataset.ui = '1'; inp.removeAttribute('list'); inp.autocomplete = 'off';
    inp.setAttribute('role', 'combobox'); inp.setAttribute('aria-expanded', 'false'); inp.setAttribute('aria-haspopup', 'listbox');
    const wrap = el('span', 'dd combo'); const chev = el('button', 'ddc ddc-btn', CHEV); chev.type = 'button'; chev.tabIndex = -1; chev.setAttribute('aria-hidden', 'true');
    inp.parentNode.insertBefore(wrap, inp); wrap.append(inp, chev);
    const es = () => document.documentElement.lang === 'es';
    const items = (all) => {
      const q = inp.value.trim().toLowerCase().replace(/[\s.]+/g, '_');
      const opts = [...dl.options].map(o => ({ text: o.value, sub: o.label && o.label !== o.value ? o.label : '', bact: !!(o.label && o.label !== o.value) }));
      const f = (all || !q) ? opts : opts.filter(o => (o.text + ' ' + o.sub).toLowerCase().replace(/[\s.]+/g, '_').includes(q));
      const out = []; [[false, es() ? 'Plantas' : 'Plants'], [true, es() ? 'Bacterias (E. coli y Agrobacterium)' : 'Bacteria (E. coli and Agrobacterium)']].forEach(([b, h]) => {
        const g = f.filter(o => o.bact === b); if (g.length) { out.push({ header: true, text: h }); g.forEach(o => out.push({ text: o.text, sub: o.sub, selected: o.text === inp.value })); }
      }); return out;
    };
    const pick = it => { inp.value = it.text; fire(inp, 'input'); fire(inp, 'change'); };
    const open = (all) => { const it = items(all); if (cur && cur.trigger === inp) { refreshPanel(it); return; } openPanel({ anchor: wrap, trigger: inp, items: it, pick, active: -1, empty: es() ? 'Sin coincidencias: se usará lo que escribas' : 'No match: what you type will be used' }); };
    chev.addEventListener('pointerdown', e => { e.preventDefault(); if (cur && cur.trigger === inp) closePanel(); else { inp.focus(); open(true); } });
    inp.addEventListener('click', () => { if (!(cur && cur.trigger === inp)) open(true); });
    inp.addEventListener('input', () => { if (document.activeElement !== inp) { if (cur && cur.trigger === inp) closePanel(); return; } open(false); if (cur) { cur.active = cur.items.findIndex(x => !x.header); render(); place(); } });
    inp.addEventListener('keydown', e => {
      const isOpen = cur && cur.trigger === inp;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!isOpen) open(true); else move(e.key === 'ArrowDown' ? 1 : -1); }
      else if (e.key === 'Enter' && isOpen && cur.active >= 0) { e.preventDefault(); pickActive(); }
      else if (e.key === 'Tab') closePanel();
    });
    inp.addEventListener('blur', () => setTimeout(() => { if (cur && cur.trigger === inp && document.activeElement !== inp) closePanel(); }, 120));
  }

  /* ---------- scan + observe ---------- */
  function scan(root) {
    (root || document).querySelectorAll('select:not([data-ui])').forEach(enhanceSelect);
    (root || document).querySelectorAll('input[type=number]:not([data-ui])').forEach(enhanceNumber);
    (root || document).querySelectorAll('input[list]:not([data-ui])').forEach(enhanceCombo);
    nameControls(root || document);
  }
  // Accessibility: the page's labels sit next to their field without a for= link, so link them here (aria-labelledby follows language changes).
  let labN = 0;
  function nameControls(root) {
    root.querySelectorAll('label:not([for])').forEach(lab => {
      if (lab.dataset.lab || lab.querySelector('input,select,textarea')) return;
      let n = lab.nextElementSibling, ctl = null;
      for (let i = 0; n && i < 2 && !ctl; i++, n = n.nextElementSibling) ctl = n.matches('input:not([type=hidden]),select,textarea') ? n : n.querySelector('input:not([type=hidden]),select,textarea');
      if (!ctl) return;
      lab.dataset.lab = '1'; if (!lab.id) lab.id = 'lab-' + (++labN);
      const targets = [ctl]; if (ctl.tagName === 'SELECT') { const b = ctl.parentNode.querySelector('.ddb'); if (b) targets.push(b); }
      targets.forEach(t => { if (!t.getAttribute('aria-label') && !t.getAttribute('aria-labelledby')) t.setAttribute('aria-labelledby', lab.id); });
    });
  }
  let raf = 0; new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; scan(); }); }).observe(document.body, { childList: true, subtree: true });
  scan();
})();
