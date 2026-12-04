"""Printable protocol sheet: content, copy, close, print isolation, language, missing-assay case."""
import os, sys
from playwright.sync_api import sync_playwright
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'docs', 'index.html'))
res, errs = [], []
def rec(n, ok, i=''): res.append(ok); print(('PASS ' if ok else 'FAIL ') + n + (' | ' + str(i)[:200] if i else ''))
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1200, 'height': 900}); ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=None) if False else None
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append('console: ' + m.text))
    def view(v): (pg.click(f'#tabs .grp:has(.menu [data-view={v}]) .gbtn') if pg.locator(f'#tabs .menu [data-view={v}]').count() else None); pg.click(f'#tabs button[data-view={v}]'); pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)"); pg.wait_for_timeout(250)
    pg.goto(URL); pg.wait_for_timeout(500)
    view('guides'); pg.click('#ex'); pg.wait_for_timeout(1500); pg.click('#go'); pg.wait_for_function("document.querySelectorAll('#tbody tr[data-i]').length>0", timeout=60000)
    pg.click('#tbody tr[data-i] >> nth=0')
    # 1. opened before the assay is ready: must not crash and must say so
    pg.click('#sheet-open'); pg.wait_for_timeout(300)
    early = pg.inner_text('#sheet-body'); rec('sheet opens at any time', 'Editing report' in early and 'NaN' not in early and 'undefined' not in early, early[:60].replace('\n', ' '))
    pg.keyboard.press('Escape'); rec('Escape closes the sheet', pg.locator('#sheet.hidden').count() == 1)
    pg.wait_for_function("!document.querySelector('#detail').innerText.includes('Designing primers')", timeout=60000)
    # 2. full sheet
    pg.click('#sheet-open'); pg.wait_for_timeout(300)
    body = pg.inner_text('#sheet-body'); html = pg.inner_html('#sheet-body')
    for k in ['GUIDE', 'OLIGOS TO ORDER', 'GENOTYPING PCR', 'amplicon', 'Made with Kerf']: rec(f'sheet has "{k}"', k.lower() in body.lower())
    rec('sheet: no NaN/undefined/[object', not any(x in body for x in ['NaN', 'undefined', '[object']))
    rec('sheet: gel embedded', '<svg' in html and 'Expected gel' in html)
    rec('sheet: oligos have the vector tails', 'ATTG' in body and 'AAAC' in body)
    g = pg.evaluate("document.querySelector('#detail h2').innerText.split(' ')[0]"); rec('sheet: contains the selected guide sequence', g in body, g)
    rec('sheet covers the screen', pg.evaluate("getComputedStyle(document.querySelector('#sheet')).position") == 'fixed')
    # 3. copy as text
    pg.evaluate("window.__copied=null; navigator.clipboard.writeText = t => { window.__copied = t; return Promise.resolve(); }; 0"); pg.click('#sheet-copy'); pg.wait_for_timeout(200)
    c = pg.evaluate('window.__copied'); rec('copy as text: plain text with all sections', bool(c) and '== Guide ==' in c and '== Genotyping PCR ==' in c and '<' not in c.split('== Genotyping PCR ==')[0], (c or '')[:50])
    # 4. print: only the sheet shows
    pg.evaluate("window.__printed=0; window.print = () => { window.__printed++; window.__vis = [document.querySelector('#tabs'), document.querySelector('#sheet-body'), document.querySelector('.sheet-bar')].map(e => e ? e.getClientRects().length > 0 : null) }; 0")
    pg.emulate_media(media='print'); pg.click('#sheet-print'); pg.wait_for_timeout(200)
    vis = pg.evaluate('window.__vis'); rec('print: called once', pg.evaluate('window.__printed') == 1)
    rec('print: tabs hidden, sheet visible, toolbar hidden', vis and vis[0] is False and vis[1] is True and vis[2] is False, vis)
    pg.emulate_media(media='screen'); pg.evaluate("window.dispatchEvent(new Event('afterprint'))"); pg.wait_for_timeout(100)
    rec('print: page restored after printing', not pg.evaluate("document.body.classList.contains('printing-sheet')"))
    # 5. blocked print -> message, no stuck state
    pg.evaluate("window.print = () => { throw new Error('blocked') }; 0"); pg.click('#sheet-print'); pg.wait_for_timeout(200)
    rec('blocked print: explains and recovers', 'blocked' in pg.inner_text('#toast').lower() or 'bloqueada' in pg.inner_text('#toast').lower())
    rec('blocked print: no stuck print mode', not pg.evaluate("document.body.classList.contains('printing-sheet')"))
    # 6. close button, body scroll restored
    pg.click('#sheet-close'); rec('close button hides it and unlocks scroll', pg.locator('#sheet.hidden').count() == 1 and pg.evaluate("document.body.style.overflow") == '')
    # 7. other guide -> its own sequence; Spanish
    n = pg.locator('#tbody tr[data-i]').count()
    if n > 1:
        pg.click('#tbody tr[data-i] >> nth=1'); pg.wait_for_function("!document.querySelector('#detail').innerText.includes('Designing primers')", timeout=60000)
        g2 = pg.evaluate("document.querySelector('#detail h2').innerText.split(' ')[0]"); pg.click('#sheet-open'); pg.wait_for_timeout(300)
        rec('second guide: sheet follows the new guide', g2 in pg.inner_text('#sheet-body') and g2 != g, g2); pg.click('#sheet-close')
    pg.click('#l-es'); pg.wait_for_timeout(200); lab = pg.inner_text('#sheet-open'); rec('Spanish label on the button', 'informe' in lab.lower(), lab); pg.click('#l-en')
    # 8. polymerase change updates the sheet
    pg.select_option('#apol', 'q5'); pg.wait_for_function("!document.querySelector('#detail').innerText.includes('Designing primers')", timeout=60000); pg.wait_for_timeout(300)
    pg.click('#sheet-open'); pg.wait_for_timeout(200); rec('sheet uses the selected polymerase', 'polymerase q5' in pg.inner_text('#sheet-body').lower(), '')
    rec('no JS errors', not [e for e in errs if 'Failed to load resource' not in e and 'ERR_' not in e and 'CORS' not in e], ' ; '.join(errs[:3]))
    b.close()
print(sum(res), 'ok', len(res) - sum(res), 'fail'); sys.exit(0 if all(res) else 1)
