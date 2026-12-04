"""Synthetic examples: inventory, PCR lab, gel, vector. And no lab identifiers anywhere in the page."""
import sys, pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = 'file://' + str(ROOT / 'docs' / 'index.html')
bad = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: bad.append(m); print('FAIL', m)
html = (ROOT / 'docs' / 'index.html').read_text()
ok('IMF' not in html, 'no lab identifiers (IMF) in the page')
ok('oDEMO_001' in html, 'synthetic primer names present')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1200, 'height': 900}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(URL)
    pg.evaluate("go('primers')"); pg.click('#inv-ex'); pg.wait_for_timeout(300)
    t = pg.inner_text('#view-primers'); v = pg.input_value('#inv-text'); ok('5 primers loaded' in t and 'oDEMO_001' in v and 'M13F' in v and 'IMF' not in v, 'inventory example loads synthetic oligos')
    pg.evaluate("go('pcr')"); pg.click('#p-ex'); pg.wait_for_selector('#cy-initT', timeout=15000)
    ok(pg.input_value('#pf').startswith('CATGCGC') and pg.input_value('#pa') == '577', 'PCR example fills primers and size 577')
    pg.wait_for_timeout(1500); t = pg.inner_text('#view-pcr')
    ok('1 product' in t or '577' in t, 'PCR example gives a result on the example genome')
    pg.evaluate("go('gel')"); pg.click('#gel-ex'); pg.wait_for_timeout(300); ok(pg.locator('#gel-out svg').count() >= 1, 'gel example draws a gel')
    pg.evaluate("go('guides')"); pg.locator('#vex').scroll_into_view_if_needed(timeout=3000) if pg.is_visible('#vex') else None
    pg.select_option('#vsel', 'fasta'); pg.wait_for_selector('#vex'); pg.click('#vex'); pg.wait_for_timeout(400)
    ok(pg.input_value('#vsel') == 'fasta' and 'demo_vector_synthetic' in pg.input_value('#vtext'), 'vector example fills the FASTA box')
    pg.click('#ex'); pg.wait_for_timeout(600)
    ok(not errs, f'no JS errors {errs[:1]}')
    pg.click('#l-es'); pg.evaluate("go('pcr')"); ok('sintético' in pg.inner_text('#p-ex'), 'Spanish label on the PCR example button')
print(f'{n - len(bad)}/{n} passed'); sys.exit(1 if bad else 0)
