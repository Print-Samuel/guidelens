"""Mirror of scan_es.py: no Spanish text may show in English mode (switch ES -> EN first, so stale renders are caught)."""
import sys, pathlib, re
from playwright.sync_api import sync_playwright
URL = 'file://' + str(pathlib.Path(__file__).resolve().parent.parent / 'docs' / 'index.html')
ES = set("el la los las de del para con una uno un que por en es se al como más pero esto este esta tu tus sus y o no si dejar dar estrella cargar ejemplo pestaña elige usa puedes necesitas cebadores guía guías antes después".split())
bad = []
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1200, 'height': 900}); pg.goto(URL)
    pg.click('#l-es'); pg.click('#l-en')
    for v in ['home', 'guides', 'insert', 'primers', 'pcr', 'gel', 'route', 'projects', 'about']:
        pg.evaluate(f"go('{v}')"); pg.wait_for_timeout(200)
        for t in pg.evaluate("[...document.querySelectorAll('.view.on *')].filter(e=>e.children.length==0&&e.offsetParent!==null).map(e=>e.textContent.trim()).filter(Boolean)"):
            w = re.findall(r"[a-záéíóúñ]+", t.lower())
            if sum(x in ES for x in w) >= 2 and re.search(r"[áéíóúñ]|\b(el|la|los|las|para|una|tu|que)\b", t.lower()): bad.append(f'{v}: {t[:100]}')
for x in bad: print('FAIL', x)
print(f'{len(bad)} Spanish lines in English mode'); sys.exit(1 if bad else 0)
