"""Hostile input everywhere: nothing the user (or a mocked Ensembl answer, or an imported backup) types may become markup or script."""
import sys, json, pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = 'file://' + str(ROOT / 'docs' / 'index.html')
PAY = ['<img src=x onerror="window.__xss=1">', '"><svg onload="window.__xss=1">', "'</script><script>window.__xss=1</script>", '<details open ontoggle="window.__xss=1">']
bad = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: bad.append(m); print('FAIL', m)
CHECK = "({x: window.__xss === 1, dom: !!document.querySelector('img[src=x], svg[onload], details[ontoggle], [onerror], [onload], [ontoggle], [onclick][data-inj]'), scripts: document.querySelectorAll('script').length})"
SEQ = 'ATGGCTAGCTAGGATCCGATCGATCGTAGCTAGCTAGCTAGGCTAGCTAGCATCGATCGATCGGATATCGCGCGATATAGCGCGTAGCTAGCTAGAAATTTGGGCCCGCTAGCATCGTAGCGGGATCTAGTAGCTAGTCGATCGAGGAGTCGATGCTAGTCGA'
def ens(route):
    u = route.request.url
    p = PAY[0]
    if '/lookup/' in u:
        route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps({'id': 'AT1G01010', 'display_name': p, 'description': p, 'species': 'arabidopsis_thaliana', 'seq_region_name': '1', 'start': 100, 'end': 300, 'strand': 1, 'biotype': p, 'Transcript': [{'id': p, 'display_name': p, 'is_canonical': 1, 'start': 100, 'end': 300, 'Exon': [{'id': 'e1', 'start': 100, 'end': 300}], 'Translation': {'id': p, 'start': 120, 'end': 280, 'length': 53}}]}))
    elif '/sequence/' in u:
        route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps({'seq': SEQ * 2, 'id': p, 'desc': p}))
    else: route.fulfill(status=404, body='{}', headers={'access-control-allow-origin': '*'})
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for pi, pay in enumerate(PAY):
        ctx = b.new_context(viewport={'width': 1300, 'height': 900}); pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.route('**/rest.ensembl.org/**', ens)
        pg.goto(URL); pg.evaluate("window.open = () => null"); base = pg.evaluate("document.querySelectorAll('script').length")
        fasta = f'>{pay} chr\n' + SEQ + '\n'
        pg.evaluate("go('guides')"); pg.click('#ex'); pg.wait_for_timeout(300)
        # 1 hostile names in every textual entry point
        pg.evaluate("""(p) => { const set = (id, v) => { const e = document.getElementById(id); if (e) { e.value = v; e.dispatchEvent(new Event('input', {bubbles: true})); e.dispatchEvent(new Event('change', {bubbles: true})); } };
          document.querySelectorAll('textarea, input[type=text]').forEach(e => { if (!['g-sp'].includes(e.id) && e.id) set(e.id, p + ' ' + e.value.slice(0, 200)); }); }""", pay)
        # 2 sequence boxes get a FASTA with a hostile header
        for tid in ('target', 'vtext', 'p-amp', 'g-q'):
            pg.evaluate("(a) => { const e = document.getElementById(a[0]); if (e) { e.value = a[1]; e.dispatchEvent(new Event('input', {bubbles:true})); } }", [tid, fasta if tid != 'g-q' else pay])
        pg.evaluate("document.getElementById('vsel').value='fasta'; document.getElementById('vsel').dispatchEvent(new Event('change',{bubbles:true}))")
        pg.evaluate("document.getElementById('gel-lanes').value = '" + pay.replace("'", "\\'").replace('\n', ' ') + ": 600, 300'")
        pg.evaluate("document.getElementById('inv-text').value = 'name,sequence,box\\n" + pay.replace("'", "\\'") + ",ACGTACGTACGTACGTAC,A1'")
        # 3 press every button in every view (skip the ones that leave the page)
        for v in ['guides', 'insert', 'primers', 'pcr', 'gel', 'route', 'projects', 'about']:
            pg.evaluate(f"go('{v}')"); pg.wait_for_timeout(120)
            ids = pg.evaluate("[...document.querySelectorAll('.view.on button, .view.on .btn')].map(b => b.id).filter(Boolean)")
            for i in ids:
                if i in ('fb-mail', 'theme'): continue
                try: pg.evaluate("(i) => { const b = document.getElementById(i); if (b && !b.disabled) b.click(); }", i)
                except Exception as e: pass
            pg.wait_for_timeout(150)
        # gene search with hostile Ensembl answers (name, description, transcript ids)
        pg.evaluate("go('guides')"); pg.fill('#g-q', 'AT1G01010'); pg.evaluate("document.getElementById('g-go').click()"); pg.wait_for_timeout(900)
        # projects: hostile project fields, hostile backup
        pg.evaluate("go('projects')")
        pg.fill('#pj-new-name', pay); pg.fill('#pj-new-sp', pay); pg.fill('#pj-new-notes', pay); pg.evaluate("document.getElementById('pj-create').click()"); pg.wait_for_timeout(200)
        backup = {'version': 1, 'projects': [{'id': pay, 'name': pay, 'species': pay, 'notes': pay, 'created': pay, 'items': [{'id': pay, 'ts': pay, 'title': pay, 'foot': pay, 'sections': [{'h': pay, 'lines': [pay]}]}]}], 'profile': {'active': pay, 'author': pay}}
        import tempfile, os
        fd, path = tempfile.mkstemp(suffix='.json'); os.write(fd, json.dumps(backup).encode()); os.close(fd)
        pg.set_input_files('#pj-import', path); os.unlink(path)
        pg.wait_for_timeout(300)
        r = pg.evaluate(CHECK)
        ok(not r['x'], f'payload {pi}: no script ran'); ok(not r['dom'], f'payload {pi}: no injected element in the page'); ok(r['scripts'] == base, f'payload {pi}: no new <script> ({r["scripts"]} vs {base})')
        txt = pg.evaluate("document.body.innerText"); ok(pay[:9] in txt, f'payload {pi}: hostile text was shown as plain text (so the test reached the renderers)')
        # the report / sheet view too
        pg.click('#l-es'); pg.wait_for_timeout(200); r = pg.evaluate(CHECK); ok(not r['x'] and not r['dom'], f'payload {pi}: still clean after switching language')
        ctx.close()
print(f'{n - len(bad)}/{n} passed'); sys.exit(1 if bad else 0)
