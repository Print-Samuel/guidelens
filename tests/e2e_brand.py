"""Authorship marks (footer, meta, exports) and the suggestions / bug-report form."""
import sys, pathlib, urllib.parse
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = 'file://' + str(ROOT / 'docs' / 'index.html')
bad = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: bad.append(m); print('FAIL', m)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1200, 'height': 900}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(URL)
    ok(pg.get_attribute('meta[name=author]', 'content') == 'Samuel Ubiedo Cerqueira', 'meta author')
    ok('github.com/Print-Samuel/kerf' in pg.get_attribute('meta[name=generator]', 'content'), 'meta generator names the repo')
    ok('Samuel Ubiedo' in pg.inner_text('footer'), 'footer credit')
    ok(pg.locator('.wm').count() == 0, 'no background watermark')
    # the footer link works
    pg.click('#foot-fb'); pg.wait_for_timeout(500); ok(pg.is_visible('#feedback'), 'footer link opens the feedback section')
    # per-type templates: filled while the box is untouched, swapped on type change, never over the user's own text, always in English
    pg.select_option('#fb-type', 'bug'); t_bug = pg.input_value('#fb-body'); ok('What happened' in t_bug and 'What I expected' in t_bug, 'bug template is short and has the 3 questions')
    pg.select_option('#fb-type', 'data'); t_data = pg.input_value('#fb-body'); ok('Kerf says' in t_data and 'source says' in t_data and t_data != t_bug, 'data template replaces the bug one')
    pg.select_option('#fb-type', 'idea'); ok('What I would like' in pg.input_value('#fb-body'), 'suggestion template')
    pg.click('#l-es'); pg.wait_for_timeout(200); ok('What I would like' in pg.input_value('#fb-body') and 'Qué' not in pg.input_value('#fb-body'), 'template stays in English in Spanish mode'); pg.click('#l-en'); pg.wait_for_timeout(200)
    pg.fill('#fb-body', 'my own text'); pg.select_option('#fb-type', 'bug'); ok(pg.input_value('#fb-body') == 'my own text', 'own text is never overwritten')
    pg.select_option('#fb-type', 'data'); pg.fill('#fb-body', ''); pg.select_option('#fb-type', 'bug'); pg.fill('#fb-title', 'only the template')
    ok('What I did' not in pg.evaluate('fbCompose().body'), 'an untouched template is not sent as if it were the report')
    pg.fill('#fb-title', '')
    pg.select_option('#fb-type', 'data'); pg.fill('#fb-title', 'Q5 extension'); pg.fill('#fb-body', 'Looks too long for 300 bp')
    mail = pg.evaluate("GL.PROVENANCE.email"); ok(mail == 'kerfcrispr@gmail.com', 'provenance email')
    ok('kerfcrispr@gmail.com' in pg.inner_text('#feedback') and 'kerfcrispr@gmail.com' in pg.inner_text('footer'), 'address visible in the section and the footer')
    ml = pg.evaluate('fbCompose().mail'); ok(ml.startswith('mailto:kerfcrispr@gmail.com?subject=') and 'body=' in ml and len(ml) < 2600, 'mailto is well formed and short enough')
    ok(pg.get_attribute('#fb-mail', 'class') == 'btn' and 'ghost' in pg.get_attribute('#fb-go', 'class'), 'email is the primary button')
    pg.select_option('#fb-type', 'data'); pg.fill('#fb-title', 'Q5 extension')
    pg.evaluate("window.__open=null; window.open=(u)=>{window.__open=u; return null}"); pg.click('#fb-go')
    u = pg.evaluate('window.__open'); q = urllib.parse.parse_qs(urllib.parse.urlparse(u).query)
    ok(u.startswith('https://github.com/Print-Samuel/kerf/issues/new?'), 'issue URL points to the repo')
    ok(q['labels'] == ['data'] and q['title'][0].startswith('[Value or protocol looks wrong] Q5 extension'), 'label and title are filled')
    ok('Looks too long for 300 bp' in q['body'][0] and '-- Kerf v' in q['body'][0] and ' · about · ' in q['body'][0], 'body has the text and one compact environment line')
    ok(q['body'][0].strip().count('\n-- ') == 1 and len(q['body'][0].splitlines()[-1]) < 90, 'environment is one short line (no user-agent dump)')
    pg.fill('#fb-body', 'x' * 3000); pg.click('#fb-go'); ok(len(pg.evaluate('window.__open')) < 8000, 'long reports stay under the URL limit')
    # exports carry the mark
    gb = pg.evaluate("GL.toGenBank({name:'t', seq:'ACGTACGTAC', features:[]})"); ok('github.com/Print-Samuel/kerf' in gb and 'Samuel Ubiedo' in gb, 'GenBank export carries the credit in its COMMENT field')
    gel = pg.evaluate("GL.gelLanesSvg([{label:'a', sizes:[600]}])"); ok('github.com' not in gel, 'gel image has no overlay text')
    pg.click('#l-en'); ok('Star on GitHub' in pg.inner_text('#support-links') and 'Leave a tip' in pg.inner_text('#support-links'), 'support buttons follow EN')
    pg.click('#l-es'); ok('Dar una estrella' in pg.inner_text('#support-links'), 'support buttons follow ES'); pg.evaluate("go('about')"); ok('Sugerencias' in pg.inner_text('#feedback'), 'Spanish feedback section')
    ok(not errs, f'no JS errors {errs[:1]}')
html = (ROOT / 'docs' / 'index.html').read_text(); ok('IMF' not in html, 'no lab identifiers')
print(f'{n - len(bad)}/{n} passed'); sys.exit(1 if bad else 0)
