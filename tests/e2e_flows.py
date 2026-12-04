"""Full user flows in headless Chromium (needs playwright): design -> guide -> assay/primers -> insert/KI/deletion -> PCR -> gel, themes, mobile, offline gene search."""
import os, sys
from playwright.sync_api import sync_playwright
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'docs', 'index.html'))
res, errs = [], []
def rec(n, ok, i=''): res.append(ok); print(('PASS ' if ok else 'FAIL ') + n + (' | ' + str(i)[:160] if i else ''))
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1200, 'height': 900})
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append('console: ' + m.text))
    def view(v): (pg.click(f'#tabs .grp:has(.menu [data-view={v}]) .gbtn') if pg.locator(f'#tabs .menu [data-view={v}]').count() else None); pg.click(f'#tabs button[data-view={v}]'); pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)"); pg.wait_for_timeout(250)
    def t(sel):
        try: return pg.inner_text(sel).strip()
        except Exception: return ''
    pg.goto(URL); pg.wait_for_timeout(500)
    # design with the example
    view('guides'); pg.click('#ex'); pg.wait_for_timeout(1500); pg.click('#go'); pg.wait_for_function("document.querySelectorAll('#tbody tr[data-i]').length>0", timeout=60000)
    n = pg.locator('#tbody tr[data-i]').count(); rec('design: guides listed', n > 5, n)
    rec('design: summary counts', 'Recommended' in t('#summary'), t('#summary')[:60].replace('\n', ' '))
    pg.click('#tbody tr[data-i] >> nth=0'); pg.wait_for_function("document.querySelector('#detail').innerText.length>200 && !document.querySelector('#detail').innerText.includes('Designing primers')", timeout=30000)
    d = t('#detail'); rec('guide detail: oligos/primers/assay shown', all(k in d for k in ['ATTG', 'AAAC']) and ('°C' in d), d[:80].replace('\n', ' '))
    rec('guide detail: no NaN/undefined', not any(x in d for x in ['NaN', 'undefined', '[object']))
    for f in ['f-avoid', 'f-rflp']: pg.click('#' + f)
    pg.wait_for_timeout(400); rec('filters re-render without error', pg.locator('#tbody tr').count() >= 1)
    # export buttons
    rec('export buttons present', pg.locator('#dl-tsv').count() == 1 and pg.locator('#dl-order').count() == 1)
    # knock-in & deletion with designed guides
    view('insert'); pg.click('#insmode button[data-m=ki]'); pg.wait_for_timeout(300); pg.click('#ki-go'); pg.wait_for_timeout(2500)
    k = t('#ki-out'); rec('knock-in plan renders', len(k) > 100 and 'NaN' not in k and 'undefined' not in k, k[:90].replace('\n', ' '))
    pg.click('#insmode button[data-m=del]'); pg.wait_for_timeout(300)
    sel = pg.locator('#m-del select'); rec('deletion: two guide selectors', sel.count() >= 2, sel.count())
    if sel.count() >= 2:
        opts = sel.nth(1).locator('option').count(); sel.nth(1).select_option(index=min(opts - 1, 5)); pg.click('#del-go'); pg.wait_for_timeout(2500)
        dd = t('#m-del'); rec('deletion plan renders', 'NaN' not in dd and 'undefined' not in dd and len(dd) > 200, dd[-100:].replace('\n', ' '))
    pg.click('#insmode button[data-m=gg]'); pg.click('#gg-ex'); pg.wait_for_timeout(300)
    for enz in ['BsaI', 'BsmBI', 'BbsI', 'SapI', 'AarI', 'PaqCI', 'Eco31I']:
        try: pg.select_option('#gg-enz', enz)
        except Exception: continue
        pg.fill('#gg-L', 'ATT' if enz in ('SapI', 'BspQI') else 'ATTG'); pg.fill('#gg-R', 'GTT' if enz in ('SapI', 'BspQI') else 'GTTT'); pg.click('#gg-go'); pg.wait_for_timeout(500)
        o = t('#gg-out'); rec(f'GG with {enz}', 'NaN' not in o and 'undefined' not in o and len(o) > 200, (pg.locator('#gg-out .note.err').all_inner_texts() or [''])[0])
    # PCR -> gel
    view('pcr'); pg.fill('#pf', 'ACGTACGTAGCTAGCTAAC'); pg.fill('#pr', 'TTGACCGATCGATCGGATC'); pg.fill('#pa', '812'); pg.click('#pgo'); pg.wait_for_timeout(400)
    for pol in ['q5', 'phusion', 'onetaq']:
        for tpl in ['plasmid', 'genomic']:
            pg.select_option('#pp', pol); pg.select_option('#pt', tpl); pg.click('#pgo'); pg.wait_for_timeout(200)
            o = t('#pout'); rec(f'PCR {pol}/{tpl}', 'NaN' not in o and 'undefined' not in o and '°C' in o)
    view('gel'); pg.click('#gel-pcr'); pg.wait_for_timeout(500); g = t('#gel-out'); rec('gel: amplicon size carried over', '812 bp' in g, g[-160:].replace('\n', ' '))
    # theme + language + mobile
    pg.click('#theme'); pg.wait_for_timeout(200); th = pg.evaluate("document.documentElement.getAttribute('data-theme')"); rec('theme toggles', th in ('dark', 'light'), th)
    pg.click('#l-es'); view('gel'); rec('ES switch', 'Simulador' in t('.view.on'))
    pg.click('#l-en')
    pg.set_viewport_size({'width': 390, 'height': 800})
    for v in ['home', 'guides', 'insert', 'primers', 'pcr', 'gel', 'route', 'about']:
        try: view(v)
        except Exception:
            pg.evaluate(f"go('{v}')")
        w = pg.evaluate("document.documentElement.scrollWidth"); rec(f'mobile no horizontal overflow: {v}', w <= 400, w)
    pg.set_viewport_size({'width': 1200, 'height': 900})
    # gene search with no network: clear message
    view('guides'); pg.fill('#g-q', 'AT1G01010'); pg.click('#g-go'); pg.wait_for_function("document.querySelector('#g-card').innerText.length>0", timeout=30000)
    gm = t('#g-card'); rec('gene search offline: explains why', ('reach Ensembl' in gm or 'Ensembl' in gm) and 'undefined' not in gm, gm[:150])
    pg.fill('#g-q', '!!'); pg.click('#g-go'); pg.wait_for_timeout(800); gm = t('#g-card'); rec('gene search: invalid name explained', 'letters, digits' in gm, gm[:120])
    # route checklist persists
    view('route'); rec('route checklist has items', pg.locator('#view-route input[type=checkbox]').count() > 3)
    rec('no JS errors in whole flow', not [e for e in errs if 'Failed to load resource' not in e and 'ERR_' not in e and 'CORS' not in e], ' ; '.join(errs[:3]))
    b.close()
print(sum(res), 'ok', len(res) - sum(res), 'fail'); sys.exit(0 if all(res) else 1)
