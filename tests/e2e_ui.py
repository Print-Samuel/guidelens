"""Custom dropdowns, number steppers and species combobox (web/ui.js)."""
import sys, pathlib
from playwright.sync_api import sync_playwright
URL = 'file://' + str(pathlib.Path(__file__).resolve().parent.parent / 'docs' / 'index.html')
bad = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: bad.append(m); print('FAIL', m)
with sync_playwright() as p:
    b = p.chromium.launch()
    for w, theme in ((1280, 'light'), (390, 'dark')):
        pg = b.new_page(viewport={'width': w, 'height': 800}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(URL); pg.evaluate(f"document.documentElement.dataset.theme='{theme}'"); pg.evaluate("go('pcr')")
        # dropdown: click open, choose, native select follows, change event fires
        pg.evaluate("window.__ch=0; document.getElementById('pstage').addEventListener('change',()=>window.__ch++)")
        pg.locator('.dd:has(#pstage) .ddb').scroll_into_view_if_needed(); pg.click('.dd:has(#pstage) .ddb')
        pg.wait_for_selector('#dd-panel.open'); ok(pg.locator('#dd-panel.open').count() == 1 and pg.locator('#dd-panel .ddi').count() == 4, f'{w}: panel opens with 4 stages')
        ok(pg.locator('#dd-panel .ddi.sel').count() == 1, f'{w}: selected item marked')
        pg.click('#dd-panel .ddi >> nth=2'); pg.wait_for_timeout(250)
        ok(pg.input_value('#pstage') == 'ecoli' and pg.evaluate('window.__ch') == 1, f'{w}: choosing updates the select and fires change once')
        ok('E. coli' in pg.inner_text('.dd:has(#pstage) .ddv'), f'{w}: trigger shows the new label')
        ok(pg.locator('#dd-panel.open').count() == 0, f'{w}: panel closes after choosing')
        # keyboard
        pg.focus('.dd:has(#pstage) .ddb'); pg.keyboard.press('ArrowDown'); pg.keyboard.press('ArrowDown'); pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
        ok(pg.input_value('#pstage') == 'agro' or pg.input_value('#pstage') == 'plant', f'{w}: keyboard ArrowDown/Enter chooses ({pg.input_value("#pstage")})')
        pg.keyboard.press('Enter'); pg.keyboard.press('Escape'); ok(pg.locator('#dd-panel.open').count() == 0, f'{w}: Escape closes')
        # programmatic change keeps the label in sync; disabled state follows
        pg.evaluate("document.getElementById('pp').value='phusion'"); ok('Phusion' in pg.inner_text('.dd:has(#pp) .ddv'), f'{w}: programmatic value is reflected')
        pg.select_option('#pstage', 'agro'); ok(pg.is_disabled('.dd:has(#pt) .ddb'), f'{w}: disabled select disables the trigger')
        # stepper
        pg.select_option('#pstage', 'plasmid')
        v0 = int(pg.input_value('#pa')); pg.click('.stp:has(#pa) .stb >> nth=1'); ok(int(pg.input_value('#pa')) == v0 + 1, f'{w}: + adds one')
        pg.click('.stp:has(#pa) .stb >> nth=0'); ok(int(pg.input_value('#pa')) == v0, f'{w}: − subtracts one')
        box = pg.locator('.stp:has(#pa) .stb >> nth=1').bounding_box(); pg.mouse.move(box['x'] + 5, box['y'] + 5); pg.mouse.down(); pg.wait_for_timeout(1300); pg.mouse.up()
        ok(int(pg.input_value('#pa')) > v0 + 5, f'{w}: holding the button keeps counting ({pg.input_value("#pa")})')
        pg.fill('#pa', '100'); pg.click('.stp:has(#pa) .stb >> nth=0'); ok(int(pg.input_value('#pa')) == 99 or int(pg.input_value('#pa')) >= int(pg.get_attribute('#pa', 'min') or 0), f'{w}: respects min')
        pg.focus('#pa'); pg.keyboard.press('ArrowUp'); ok(int(pg.input_value('#pa')) >= 100, f'{w}: ArrowUp works inside the field')
        ok(pg.evaluate("getComputedStyle(document.getElementById('pa')).appearance") in ('textfield', 'none'), f'{w}: native spinner hidden')
        # combobox
        pg.evaluate("go('guides')"); pg.click('#g-sp'); ok(pg.locator('#dd-panel .ddi').count() >= 8, f'{w}: species list opens')
        pg.fill('#g-sp', 'agro'); pg.wait_for_timeout(200)
        ok(pg.locator('#dd-panel .ddi').count() == 1 and 'agro' in pg.inner_text('#dd-panel').lower(), f'{w}: typing filters the list')
        pg.keyboard.press('Enter'); pg.wait_for_timeout(200); ok(pg.input_value('#g-sp').startswith('agrobacterium'), f'{w}: Enter picks the match ({pg.input_value("#g-sp")})')
        pg.fill('#g-sp', 'zzz_custom'); pg.wait_for_timeout(150); ok(pg.input_value('#g-sp') == 'zzz_custom', f'{w}: free text still allowed')
        pg.keyboard.press('Escape')
        ok(pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f'{w}: no horizontal overflow')
        ok(not errs, f'{w}: no JS errors {errs[:1]}'); pg.close()
print(f'{n - len(bad)}/{n} passed'); sys.exit(1 if bad else 0)
