"""'View on gel' buttons (assay, colony PCR, deletion) hand the right lanes to the gel simulator, with no errors."""
import os, sys
from playwright.sync_api import sync_playwright
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'docs', 'index.html'))
res, errs = [], []
def rec(n, ok, i=''): res.append(ok); print(('PASS ' if ok else 'FAIL ') + n + (' | ' + str(i)[:200] if i else ''))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1200, 'height': 900})
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append('console: ' + m.text))
    def view(v): (pg.click(f'#tabs .grp:has(.menu [data-view={v}]) .gbtn') if pg.locator(f'#tabs .menu [data-view={v}]').count() else None); pg.click(f'#tabs button[data-view={v}]'); pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)"); pg.wait_for_timeout(250)
    def t(sel):
        try: return pg.inner_text(sel).strip()
        except Exception: return ''
    def gel_ok(name, min_lanes):
        pg.wait_for_timeout(500)
        on = pg.evaluate("document.querySelector('#view-gel').classList.contains('on')")
        lanes = pg.input_value('#gel-lanes').split('\n'); out = t('#gel-out')
        rec(f'{name}: gel view opened', on)
        rec(f'{name}: lanes filled ({len(lanes)})', len(lanes) >= min_lanes and all(':' in l for l in lanes), lanes)
        rec(f'{name}: gel drawn without error', 'svg' in pg.inner_html('#gel-out') and pg.locator('#gel-out .note.err').count() == 0 and 'NaN' not in pg.inner_html('#gel-out'), out[:80])
        return lanes
    pg.goto(URL); pg.wait_for_timeout(500)
    view('guides'); pg.click('#ex'); pg.wait_for_timeout(1500); pg.click('#go'); pg.wait_for_function("document.querySelectorAll('#tbody tr[data-i]').length>0", timeout=60000)
    # find a guide whose assay has an enzyme (has the button)
    got = False
    for i in range(min(8, pg.locator('#tbody tr[data-i]').count())):
        view('guides'); pg.click(f'#tbody tr[data-i] >> nth={i}')
        pg.wait_for_function("!document.querySelector('#detail').innerText.includes('Designing primers')", timeout=60000)
        if pg.locator('#gel-assay').count(): got = True; break
    rec('assay: a guide with a digest has the button', got)
    if got:
        pg.click('#gel-assay'); lanes = gel_ok('assay', 4)
        rec('assay: lane names are clean', all(len(l.split(':')[0]) <= 12 for l in lanes))
    # deletion: needs a longer region than the example so primers can flank both cuts
    import random; r0 = random.Random(11); long_seq = ''.join(r0.choice('ACGT') for _ in range(2200))
    view('guides'); pg.fill('#target', '>long\n' + long_seq); pg.click('#go'); pg.wait_for_function("typeof state!=='undefined' && state && state.rows && state.rows.length>3 && state.rows[0].g.chrom==='long'", timeout=60000)
    view('insert'); pg.click('#insmode button[data-m=del]'); pg.wait_for_timeout(300)
    import re
    sel = pg.locator('#m-del select'); txt = sel.nth(0).locator('option').all_inner_texts()
    pos = [int(m.group(1)) if (m := re.search(r' (\d+)[+-] ', x)) else -1 for x in txt]
    ia = next((i for i, v in enumerate(pos) if 800 <= v <= 1000), None); ib = next((i for i, v in enumerate(pos) if 1200 <= v <= 1400), None)
    rec('deletion: mid-region guides exist', ia is not None and ib is not None, (ia, ib))
    if ia is not None and ib is not None:
        sel.nth(0).select_option(index=ia); sel.nth(1).select_option(index=ib); pg.click('#del-go'); pg.wait_for_timeout(2000)
    if pg.locator('#gel-del').count():
        pg.click('#gel-del'); gel_ok('deletion', 3)
    else: rec('deletion: button present (primers found)', False, t('#del-out')[-120:])
    # colony PCR
    view('insert'); pg.click('#insmode button[data-m=gg]'); pg.click('#gg-ex'); pg.wait_for_timeout(300)
    r = random.Random(5); rnd = lambda n: ''.join(r.choice('ACGT') for _ in range(n))
    vec = rnd(300) + 'ATTG' + 'A' + 'GAGACC' + rnd(40) + 'GGTCTC' + 'A' + 'GTTT' + rnd(300)
    while 'GGTCTC' in vec[:300] or 'GAGACC' in vec[:300] or 'GGTCTC' in vec[-300:] or 'GAGACC' in vec[-300:]: vec = rnd(300) + vec[300:]
    pg.fill('#gg-vec', '>v\n' + vec); pg.select_option('#gg-enz', 'BsaI'); pg.wait_for_timeout(300); pg.fill('#gg-L', 'ATTG'); pg.fill('#gg-R', 'GTTT'); pg.click('#gg-go'); pg.wait_for_timeout(600)
    if pg.locator('#cp-go').count():
        pg.fill('#cp-f', vec[260:280]); pg.fill('#cp-r', ''.join({'A':'T','C':'G','G':'C','T':'A'}[c] for c in reversed(vec[-280:-260]))); pg.click('#cp-go'); pg.wait_for_timeout(400)
        if pg.locator('#gel-cp').count(): pg.click('#gel-cp'); gel_ok('colony PCR', 1)
        else: rec('colony PCR: button present', False, t('#cp-out')[:120])
    else: rec('colony PCR: panel present', False, t('#gg-out')[:120])
    # contra: button with no bands must explain, not crash
    pg.evaluate("go('insert')")
    msg = pg.evaluate("(()=>{viewInGel([{label:'x',sizes:[]}]); return document.getElementById('toast').textContent})()")
    rec('empty lanes: clear message', 'no band' in msg.lower() or 'ninguna banda' in msg.lower(), msg)
    msg = pg.evaluate("(()=>{viewInGel([{label:'x',sizes:[5, 200000]}]); return document.getElementById('toast').textContent})()")
    rec('out-of-range sizes: clear message', 'no valid fragment size' in msg or 'ningún' in msg.lower() or 'fragment' in msg.lower(), msg)
    rec('no JS errors', not [e for e in errs if 'Failed to load resource' not in e and 'ERR_' not in e and 'CORS' not in e], ' ; '.join(errs[:3]))
    b.close()
print(sum(res), 'ok', len(res) - sum(res), 'fail'); sys.exit(0 if all(res) else 1)
