"""Odd values in every field, every button pressed in every tab: no JS error, no NaN / undefined / Infinity / [object on screen."""
import sys, pathlib, random
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = 'file://' + str(ROOT / 'docs' / 'index.html')
bad = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: bad.append(m); print('FAIL', m)
NUMS = ['-1', '0', '0.0001', '1e9', '99999999999', 'abc', '', '-0', '1e-9', '3.14159']
TEXTS = ['', ' ', 'ACGT', 'A', 'N' * 60, 'acgtacgtacgtacgtacgt' * 4, '12345', 'ÁÉÍÓÚ ñ ç 日本語 😀', 'ACGT' * 3000, '>x\n' + 'ACGT' * 40, 'GGTCTC' * 5, 'ACGTRYKMSWBDHVN' * 6, '\n\n\n', "'\"`${}<>&"]
BAD = ['NaN', 'undefined', 'Infinity', '[object']
def run(pg, label, setter):
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    for v in ['guides', 'insert', 'primers', 'pcr', 'gel', 'route', 'projects', 'about']:
        pg.evaluate(f"go('{v}')"); pg.wait_for_timeout(60)
        pg.evaluate(setter)
        for _round in range(2):  # second round: buttons that only appear once results exist
            ids = pg.evaluate("[...document.querySelectorAll('.view.on button, .view.on .btn')].filter(b => b.offsetParent !== null).map(b => b.id).filter(Boolean)")
            for i in ids:
                if i in ('fb-mail', 'theme', 'l-en', 'l-es', 'pj-export'): continue
                pg.evaluate("(i) => { const b = document.getElementById(i); if (b && !b.disabled && !/clear|wipe|delete/i.test(i)) { try { b.click(); } catch (e) {} } }", i)
            pg.wait_for_timeout(150)
        pg.wait_for_timeout(120)
        txt = pg.evaluate("[...document.querySelectorAll('.view.on')].map(e => e.innerText).join('\\n')")
        for t in BAD:
            if t in txt:
                k = txt.index(t); ok(False, f'{label} / {v}: "{t}" on screen near: {txt[max(0, k - 60):k + 40]!r}')
    ok(not errs, f'{label}: no JS errors {errs[:2]}')
random.seed(5)
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for lang in ('en', 'es'):
        for k, num in enumerate(NUMS):
            ctx = b.new_context(viewport={'width': 1300, 'height': 900}); pg = ctx.new_page(); pg.on('dialog', lambda d: d.accept()); pg.goto(URL); pg.evaluate("window.open = () => null")
            pg.click(f'#l-{lang}'); pg.evaluate("go('guides')"); pg.click('#ex'); pg.wait_for_timeout(250); pg.click('#vex') if pg.is_visible('#vex') else None
            pg.evaluate("document.getElementById('inv-ex').click()")
            setter = "(() => { document.querySelectorAll('input[type=number]').forEach(e => { e.value = %r; e.dispatchEvent(new Event('input', {bubbles: true})); e.dispatchEvent(new Event('change', {bubbles: true})); }); })()" % num
            run(pg, f'{lang} number={num!r}', setter); ctx.close()
        for k, tx in enumerate(TEXTS):
            ctx = b.new_context(viewport={'width': 1300, 'height': 900}); pg = ctx.new_page(); pg.on('dialog', lambda d: d.accept()); pg.goto(URL); pg.evaluate("window.open = () => null")
            pg.click(f'#l-{lang}'); pg.evaluate("go('guides')"); pg.click('#ex'); pg.wait_for_timeout(250)
            setter = "(() => { const t = %r; document.querySelectorAll('textarea, input[type=text]').forEach(e => { if (e.id && !/^(fb-|pj-|inv-)/.test(e.id) && e.id !== 'g-sp') { e.value = t; e.dispatchEvent(new Event('input', {bubbles: true})); } }); })()" % tx
            run(pg, f'{lang} text#{k}', setter); ctx.close()
print(f'{n - len(bad)}/{n} passed'); sys.exit(1 if bad else 0)
