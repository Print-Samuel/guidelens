"""Every tab x language x theme x screen width: no JS errors, no sideways scrolling, no NaN/undefined text, nothing cut off."""
import os, sys
from playwright.sync_api import sync_playwright
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'docs', 'index.html'))
bad, n = [], 0
with sync_playwright() as p:
    b = p.chromium.launch()
    for w in (360, 390, 768, 1280):
        pg = b.new_page(viewport={'width': w, 'height': 800}); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(URL); pg.wait_for_timeout(500)
        views = pg.evaluate("[...document.querySelectorAll('#tabs button[data-view]')].map(b=>b.dataset.view)")
        for lang in ('es', 'en'):
            pg.click('#l-' + lang)
            for theme in ('light', 'dark'):
                pg.evaluate(f"document.documentElement.setAttribute('data-theme','{theme}')")
                for v in views:
                    pg.evaluate(f"go('{v}')"); pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)"); pg.wait_for_timeout(120); n += 1
                    sw = pg.evaluate("document.documentElement.scrollWidth"); txt = pg.evaluate("document.querySelector('.view.on').innerText")
                    tag = f'{w}px {lang} {theme} {v}'
                    if sw > w + 2: bad.append(f'{tag}: sideways scroll ({sw}>{w})')
                    if any(x in txt for x in ('NaN', 'undefined', '[object')): bad.append(f'{tag}: bad text')
                    # buttons/labels left empty by missing translations
                    empty = pg.evaluate("[...document.querySelectorAll('.view.on button, .view.on label')].filter(e=>e.offsetParent&&!e.innerText.trim()&&!e.querySelector('svg,input')&&!e.getAttribute('aria-label')).length")
                    if empty: bad.append(f'{tag}: {empty} empty button/label')
        if errs: bad.append(f'{w}px: JS errors {errs[:2]}')
        pg.close()
    b.close()
print(n, 'screens checked;', len(bad), 'problems')
for x in bad[:25]: print(' -', x)
sys.exit(1 if bad else 0)
