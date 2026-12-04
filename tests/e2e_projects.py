"""Projects: create, save a report, persistence across reload, view, download, backup, import (valid and hostile), limits."""
import os, sys, json, tempfile
from playwright.sync_api import sync_playwright
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'docs', 'index.html'))
res, errs = [], []
def rec(n, ok, i=''): res.append(ok); print(('PASS ' if ok else 'FAIL ') + n + (' | ' + str(i)[:200] if i else ''))
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1200, 'height': 900}, accept_downloads=True); pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append('console: ' + m.text))
    def view(v): (pg.click(f'#tabs .grp:has(.menu [data-view={v}]) .gbtn') if pg.locator(f'#tabs .menu [data-view={v}]').count() else None); pg.click(f'#tabs button[data-view={v}]'); pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)"); pg.wait_for_timeout(250)
    def t(sel):
        try: return pg.inner_text(sel).strip()
        except Exception: return ''
    pg.goto(URL); pg.wait_for_timeout(500)
    view('projects'); rec('empty state', 'No projects yet' in t('#pj-list'))
    rec('says where data lives', 'no account or server' in t('#pj-where').lower(), t('#pj-where')[:60])
    pg.click('#pj-create'); rec('empty name: exact error', 'give the project a name' in t('#pj-msg .note.err'), t('#pj-msg'))
    pg.fill('#pj-name', 'Samuel'); pg.fill('#pj-new-name', 'atx1 <b>KO</b>'); pg.fill('#pj-new-sp', 'A. thaliana'); pg.fill('#pj-new-notes', 'first try'); pg.click('#pj-create'); pg.wait_for_timeout(200)
    rec('project created and shown escaped (no HTML injection)', 'atx1 <b>KO</b>' in t('#pj-list') and pg.locator('#pj-list b').count() == 0, t('#pj-list')[:60])
    # save report from a guide
    view('guides'); pg.click('#ex'); pg.wait_for_timeout(1500); pg.click('#go'); pg.wait_for_function("document.querySelectorAll('#tbody tr[data-i]').length>0", timeout=60000)
    pg.click('#tbody tr[data-i] >> nth=0'); pg.wait_for_function("!document.querySelector('#detail').innerText.includes('Designing primers')", timeout=60000)
    pg.click('#sheet-open'); pg.wait_for_timeout(300)
    body = t('#sheet-body'); rec('report includes the project and author', 'atx1' in body and 'author: Samuel' in body and 'A. thaliana' in body, body[:100])
    rec('report title', 'Editing report' in body)
    with pg.expect_download() as d: pg.click('#sheet-md')
    dl = d.value; path = dl.path(); md = open(path).read(); rec('markdown download', dl.suggested_filename.endswith('.md') and md.startswith('# Editing report') and '## Guide' in md, dl.suggested_filename)
    rec('markdown has no HTML tags from the page', '<li>' not in md and '<h2>' not in md)
    pg.click('#sheet-save'); pg.wait_for_timeout(200); rec('save toast', 'Saved' in t('#toast'), t('#toast'))
    pg.click('#sheet-save'); pg.wait_for_timeout(200)
    pg.select_option('#sheet-proj', ''); pg.click('#sheet-save'); pg.wait_for_timeout(200); rec('no project chosen: exact error', 'choose or create a project first' in t('#toast'), t('#toast'))
    pg.click('#sheet-close')
    view('projects'); rec('two reports saved', pg.locator('#pj-list tr[data-iid]').count() == 2, pg.locator('#pj-list tr[data-iid]').count())
    # persistence
    pg.reload(); pg.wait_for_timeout(600); view('projects'); rec('survives reload', pg.locator('#pj-list tr[data-iid]').count() == 2 and pg.input_value('#pj-name') == 'Samuel')
    # view saved
    pg.click('#pj-list tr[data-iid] button[data-act=view] >> nth=0'); pg.wait_for_timeout(200); rec('view saved report', 'Editing report' in t('#sheet-body') and 'Saved report' in t('#sheet-hint'), t('#sheet-hint'))
    pg.click('#sheet-close')
    with pg.expect_download() as d2: pg.click('#pj-list tr[data-iid] button[data-act=md] >> nth=0')
    rec('download saved report as .md', d2.value.suggested_filename.endswith('.md'))
    # backup + import
    with pg.expect_download() as d3: pg.click('#pj-export')
    bk = d3.value.path(); data = json.load(open(bk)); rec('backup is valid JSON with the project', data['v'] == 1 and len(data['projects']) == 1 and len(data['projects'][0]['items']) == 2)
    pg.click('#pj-list button[data-act=delp]'); pg.click('#pj-list button[data-act=delp]'); pg.wait_for_timeout(200); rec('delete needs two clicks, then works', 'No projects yet' in t('#pj-list'))
    pg.set_input_files('#pj-import', bk); pg.wait_for_timeout(400); rec('import restores', pg.locator('#pj-list tr[data-iid]').count() == 2, t('#pj-msg'))
    pg.set_input_files('#pj-import', bk); pg.wait_for_timeout(400); rec('importing the same backup twice does not duplicate', pg.locator('#pj-list tr[data-iid]').count() == 2 and pg.locator('#pj-list section[data-pid]').count() == 1)
    def bad(name, content, exp):
        f = os.path.join(tempfile.mkdtemp(), name); open(f, 'w').write(content); pg.set_input_files('#pj-import', f); pg.wait_for_timeout(400); rec(f'import {name}: "{exp}"', exp in t('#pj-msg .note.err'), t('#pj-msg'))
    bad('a.json', 'not json{', 'not valid JSON'); bad('b.json', '[1,2]', 'not a JSON object'); bad('c.json', '{"v":2,"projects":[]}', 'missing "v": 1'); bad('d.json', '{"v":1}', 'no project list')
    bad('e.json', json.dumps({'v': 1, 'projects': [None]}), 'project 1 is damaged')
    # hostile import: scripts in names/lines must be inert
    evil = {'v': 1, 'profile': {'name': '<img src=x onerror=window.__pwn=1>', 'active': 'x'}, 'projects': [{'id': 'p1', 'name': '<img src=x onerror=window.__pwn=1>', 'species': '', 'notes': '', 'created': '', 'items': [{'id': 'i1', 'ts': '', 'title': '<script>window.__pwn=1</script>', 'sections': [{'h': '<img src=x onerror=window.__pwn=1>', 'lines': ['<svg onload=window.__pwn=1>']}], 'foot': '<b>x</b>', 'html': '<img src=x onerror=window.__pwn=1>'}]}]}
    f = os.path.join(tempfile.mkdtemp(), 'evil.json'); json.dump(evil, open(f, 'w')); pg.set_input_files('#pj-import', f); pg.wait_for_timeout(500)
    pg.click('#pj-list [data-pid="p1"] button[data-act=view]'); pg.wait_for_timeout(400)
    rec('hostile backup: nothing executed', pg.evaluate('window.__pwn') is None and pg.locator('#sheet-body img, #sheet-body svg[onload], #sheet-body script').count() == 0)
    pg.click('#sheet-close')
    # Spanish
    pg.click('#l-es'); pg.wait_for_timeout(200); rec('Spanish tab and note', 'Proyectos' in t('#tabs button[data-view=projects]'), t('#tabs button[data-view=projects]')); pg.click('#l-en')
    # support block
    view('about'); rec('support block with a star link', pg.locator('#support-links a[href*="github.com/Print-Samuel"]').count() == 1, t('#support-links'))
    rec('Ko-fi tip button points to the Ko-fi page', pg.locator('#support-links a[href="https://ko-fi.com/kerf_crispr"][target=_blank][rel~=noopener]').count() == 1, t('#support-links'))
    rec('no empty tip buttons shown', pg.locator('#support-links a[href=""]').count() == 0)
    rec('no JS errors', not [e for e in errs if 'Failed to load resource' not in e and 'ERR_' not in e and 'CORS' not in e], ' ; '.join(errs[:3]))
    # storage blocked
    ctx2 = b.new_context(); pg2 = ctx2.new_page(); pg2.add_init_script("Object.defineProperty(window,'localStorage',{get(){throw new Error('blocked')}})"); e2 = []
    pg2.on('pageerror', lambda e: e2.append(str(e))); pg2.goto(URL); pg2.wait_for_timeout(500); pg2.click('#tabs .grp:has(.menu [data-view=projects]) .gbtn'); pg2.click('#tabs button[data-view=projects]'); pg2.fill('#pj-new-name', 'tmp'); pg2.click('#pj-create'); pg2.wait_for_timeout(300)
    rec('storage blocked: works in memory and warns', 'tmp' in pg2.inner_text('#pj-list') and 'does not allow' in pg2.inner_text('#pj-where'), pg2.inner_text('#pj-where')[:60])
    rec('storage blocked: no JS errors', not e2, e2[:2])
    b.close()
print(sum(res), 'ok', len(res) - sum(res), 'fail'); sys.exit(0 if all(res) else 1)
