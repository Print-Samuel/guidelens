"""Two guides, one vector: UI flow, copy, gel handoff, and the errors it must give."""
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
    pg.goto(URL); pg.wait_for_timeout(500)
    # before any guide exists
    view('insert'); pg.click('#insmode button[data-m=mx]'); pg.wait_for_timeout(300)
    rec('no guides yet: asks to design first', 'Design guides first' in t('#mx-sel'), t('#mx-sel')[:60])
    pg.click('#mx-go'); pg.wait_for_timeout(200); rec('no guides yet: Design button gives a clear message, no crash', 'Design guides first' in t('#mx-out'), t('#mx-out')[:60])
    view('guides'); pg.click('#ex'); pg.wait_for_timeout(1500); pg.click('#go'); pg.wait_for_function("document.querySelectorAll('#tbody tr[data-i]').length>1", timeout=60000)
    view('insert'); pg.click('#insmode button[data-m=mx]'); pg.wait_for_timeout(300)
    rec('mode shown, other modes hidden', pg.locator('#m-mx.hidden').count() == 0 and pg.locator('#m-gg.hidden').count() == 1 and pg.locator('#m-del.hidden').count() == 1)
    rec('two different guides preselected', pg.input_value('#mx-a') != pg.input_value('#mx-b'))
    pg.click('#mx-go'); pg.wait_for_timeout(500); o = t('#mx-out'); h = pg.inner_html('#mx-out')
    for k in ['DT1-BsF', 'DT1-F0', 'DT2-R0', 'DT2-BsR', '626', 'ATTG', 'GTTT', 'GGTCTC']: rec(f'output has {k}', k in o or k in h)
    rec('output: no NaN/undefined/[object', not any(x in o for x in ['NaN', 'undefined', '[object']))
    rec('output: schematic map drawn', pg.locator('#mx-out svg').count() >= 1)
    rec('output: says it is a schematic and the layout is reconstructed', 'schematic' in o.lower() and 'rebuilt' in o.lower())
    seqs = pg.locator('#mx-out .seqline .mono').all_inner_texts(); rec('4 primer lines, each 5\'-...-3\'', len(seqs) == 4 and all(s.startswith("5'-") for s in seqs), len(seqs))
    # same guide twice
    opts = pg.locator('#mx-a option').count(); pg.select_option('#mx-b', index=0); pg.select_option('#mx-a', index=0); pg.click('#mx-go'); pg.wait_for_timeout(300)
    rec('same guide twice: exact error', 'same sequence' in t('#mx-out .note.err'), t('#mx-out .note.err'))
    pg.select_option('#mx-b', index=1); pg.click('#mx-go'); pg.wait_for_timeout(300)
    # copy list
    pg.evaluate("window.__c=null; navigator.clipboard.writeText = t => { window.__c = t; return Promise.resolve(); }; 0"); pg.click('#mx-copy'); pg.wait_for_timeout(200)
    c = pg.evaluate('window.__c'); rec('copy order list: 4 lines name<TAB>sequence', bool(c) and len(c.strip().split('\n')) == 4 and all('\t' in l for l in c.split('\n')), (c or '')[:80])
    # gel handoff
    pg.click('#gel-mx'); pg.wait_for_timeout(500)
    rec('gel handoff: gel tab with a 626 bp lane', pg.evaluate("document.querySelector('#view-gel').classList.contains('on')") and '626' in pg.input_value('#gel-lanes'), pg.input_value('#gel-lanes'))
    rec('gel handoff: drawn without error', pg.locator('#gel-out .note.err').count() == 0 and 'svg' in pg.inner_html('#gel-out'))
    # Spanish toggle on dynamic button
    view('insert'); pg.click('#l-es'); pg.wait_for_timeout(200); rec('Spanish: mode tab translated', 'un vector' in pg.inner_text('#insmode button[data-m=mx]'), pg.inner_text('#insmode button[data-m=mx]')); pg.click('#l-en')
    # mobile
    pg.set_viewport_size({'width': 390, 'height': 800}); pg.click('#insmode button[data-m=mx]'); pg.wait_for_timeout(200); w = pg.evaluate("document.documentElement.scrollWidth"); rec('mobile: no horizontal overflow', w <= 400, w)
    rec('no JS errors', not [e for e in errs if 'Failed to load resource' not in e and 'ERR_' not in e and 'CORS' not in e], ' ; '.join(errs[:3]))
    b.close()
print(sum(res), 'ok', len(res) - sum(res), 'fail'); sys.exit(0 if all(res) else 1)
