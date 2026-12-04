"""In silico PCR on the genome: assay button, PCR-tab box, settings, and the errors it must give."""
import os, sys
from playwright.sync_api import sync_playwright
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'docs', 'index.html'))
res, errs = [], []
def rec(n, ok, i=''): res.append(ok); print(('PASS ' if ok else 'FAIL ') + n + (' | ' + str(i)[:220] if i else ''))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1200, 'height': 900})
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append('console: ' + m.text))
    def view(v): (pg.click(f'#tabs .grp:has(.menu [data-view={v}]) .gbtn') if pg.locator(f'#tabs .menu [data-view={v}]').count() else None); pg.click(f'#tabs button[data-view={v}]'); pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)"); pg.wait_for_timeout(250)
    def t(sel):
        try: return pg.inner_text(sel).strip()
        except Exception: return ''
    pg.goto(URL); pg.wait_for_timeout(500)
    view('pcr'); pg.select_option('#pstage', 'plant'); pg.fill('#pf', 'ACGTACGTACGTACGTACGT'); pg.fill('#pr', 'TTGCATTGCATTGCATTGCA'); pg.click('#isp-p'); pg.wait_for_timeout(300)
    rec('no genome: says to load one', 'genome first' in t('#isp-p-out').lower() or 'genoma' in t('#isp-p-out').lower(), t('#isp-p-out'))
    view('guides'); pg.click('#ex'); pg.wait_for_timeout(1500); pg.click('#go'); pg.wait_for_function("document.querySelectorAll('#tbody tr[data-i]').length>0", timeout=60000)
    got = False
    for i in range(min(8, pg.locator('#tbody tr[data-i]').count())):
        view('guides'); pg.click(f'#tbody tr[data-i] >> nth={i}')
        pg.wait_for_function("!document.querySelector('#detail').innerText.includes('Designing primers')", timeout=60000)
        if pg.locator('#isp-a').count(): got = True; break
    rec('assay has the genome check', got)
    if got:
        pg.click('#isp-a'); pg.wait_for_function("document.querySelector('#isp-a-out').innerText.length>10 && !document.querySelector('#isp-a-out').innerText.includes('Searching')", timeout=60000)
        o = t('#isp-a-out'); rec('assay primers: a verdict is shown', any(k in o for k in ['One band', 'More than one band', 'No band', 'Wrong product']), o[:120])
        rec('assay primers: designed primers give one band (they are chosen to be unique)', 'One band' in o, o[:160])
        rec('assay: table has the expected product', 'expected' in o, '')
        for mm in ['0', '1', '3']:
            pg.select_option('#isp-a-mm', mm); pg.click('#isp-a'); pg.wait_for_timeout(1500); o = t('#isp-a-out')
            rec(f'assay: runs with {mm} mismatches, no NaN/undefined', not any(x in o for x in ['NaN', 'undefined', '[object']) and len(o) > 10, o[:70])
        pg.fill('#isp-a-max', '10'); pg.click('#isp-a'); pg.wait_for_timeout(1200); rec('max size 10: exact error', 'between 50 and 1000000' in t('#isp-a-out .note.err'), t('#isp-a-out'))
        pg.fill('#isp-a-max', '5000')
    # region mode: guides are in genome coordinates, so the expected product must be the one over the cut
    view('guides'); pg.fill('#target', ''); pg.fill('#region', 'chr1:700-2600'); pg.click('#go')
    pg.wait_for_function("typeof state!=='undefined' && state && state.region && state.rows.length>0", timeout=60000)
    ok = False
    for i in range(min(8, pg.locator('#tbody tr[data-i]').count())):
        view('guides'); pg.click(f'#tbody tr[data-i] >> nth={i}'); pg.wait_for_function("!document.querySelector('#detail').innerText.includes('Designing primers')", timeout=60000)
        if pg.locator('#isp-a').count(): ok = True; break
    rec('region mode: assay present', ok)
    if ok:
        pg.click('#isp-a'); pg.wait_for_function("document.querySelector('#isp-a-out').innerText.length>10 && !document.querySelector('#isp-a-out').innerText.includes('Searching')", timeout=60000)
        o = t('#isp-a-out'); rec('region mode: one band over the cut', 'One band' in o and 'expected' in o, o[:140])
        pg.click('#sheet-open'); pg.wait_for_timeout(300); rec('report includes the in silico PCR result', 'IN SILICO PCR' in t('#sheet-body').upper() and 'single band' in t('#sheet-body'), t('#sheet-body')[:60]); pg.click('#sheet-close')
    # PCR tab cases
    view('pcr'); pg.select_option('#pstage', 'plant')
    cases = [('', 'TTGCATTGCATTGCATTGCA', 'primer fwd is empty'), ('ACGTNACGTACGTACGTACG', 'TTGCATTGCATTGCATTGCA', 'letters other than A, C, G, T'), ('ACGTACGT', 'TTGCATTGCATTGCATTGCA', 'too short to search with 2 mismatches')]
    for f, r, exp in cases:
        pg.fill('#pf', f); pg.fill('#pr', r); pg.click('#isp-p'); pg.wait_for_timeout(1200)
        rec(f'PCR tab: "{exp}"', exp in t('#isp-p-out .note.err'), t('#isp-p-out')[:120])
    pg.fill('#pf', 'GATCGATCGATCGATCGATC'); pg.fill('#pr', 'CCTAGGCCTAGGCCTAGGCC'); pg.click('#isp-p'); pg.wait_for_timeout(1500)
    rec('PCR tab: random primers give "No band" or a clean verdict', any(k in t('#isp-p-out') for k in ['No band', 'More than one', 'One band', 'Wrong product']), t('#isp-p-out')[:100])
    pg.click('#l-es'); pg.wait_for_timeout(200); rec('Spanish label', 'genoma' in t('#isp-p').lower(), t('#isp-p')); pg.click('#l-en')
    rec('no JS errors', not [e for e in errs if 'Failed to load resource' not in e and 'ERR_' not in e and 'CORS' not in e], ' ; '.join(errs[:3]))
    b.close()
print(sum(res), 'ok', len(res) - sum(res), 'fail'); sys.exit(0 if all(res) else 1)
