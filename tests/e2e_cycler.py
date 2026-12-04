"""Editable thermocycler (verdicts, links, ES/EN) and grouped top bar (no overflow, menus work)."""
import pathlib, sys
from playwright.sync_api import sync_playwright
URL = 'file://' + str(pathlib.Path(__file__).resolve().parents[1] / 'docs' / 'index.html')
bad = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: bad.append(m); print('FAIL', m)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1280, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(URL)
    for lang in ('en', 'es'):
        pg.click('#l-' + lang); pg.evaluate("go('pcr')")
        pg.fill('#pf', 'GATCGATTCGACGTTAGCTA'); pg.fill('#pr', 'TTGACCGATCGGATTCAGCA'); pg.fill('#pa', '800'); pg.click('#pgo'); pg.wait_for_selector('#cy-initT')
        v = lambda: pg.get_attribute('#cy-verdict', 'class')
        ok('cy-ok' in v(), f'{lang}: defaults are ok ({v()})')
        ok('neb.com' in pg.get_attribute('#cy a', 'href'), f'{lang}: manufacturer link')
        pg.fill('#cy-cycles', '50'); ok('cy-bad' in v(), f'{lang}: 50 cycles is bad')
        ok('cy-bad' in pg.get_attribute('#cy-cycles', 'class'), f'{lang}: cycles field marked')
        pg.fill('#cy-cycles', '30'); pg.fill('#cy-annT', '63'); ok('cy-ok' not in v(), f'{lang}: annealing far from suggestion flagged')
        pg.fill('#cy-annT', '55'); pg.fill('#cy-denT', '50'); ok('cy-impossible' in v(), f'{lang}: denaturation colder than annealing is impossible')
        ok(pg.inner_text('#cy-pre').strip() == '—', f'{lang}: no programme when impossible')
        pg.fill('#cy-denT', '98'); pg.fill('#cy-cycles', '2.5'); ok('cy-impossible' in v(), f'{lang}: fractional cycles impossible')
        pg.click('#cy-reset'); ok('cy-ok' in v(), f'{lang}: reset')
        pg.check('#cy-two'); ok(pg.is_disabled('#cy-annT'), f'{lang}: 2-step disables annealing')
        ok(('anillar' not in pg.inner_text('#cy-pre')) and ('anneal' not in pg.inner_text('#cy-pre')), f'{lang}: 2-step programme has no anneal line')
        pg.uncheck('#cy-two')
        ok(('Desnaturalización inicial' if lang == 'es' else 'Initial denaturation') in pg.inner_text('#cy-pre'), f'{lang}: programme language')
    pg.close()
    pg = b.new_page(viewport={'width': 1280, 'height': 900}); pg.goto(URL); pg.evaluate("go('pcr')")
    pg.select_option('#pstage', 'ecoli')
    ok(pg.input_value('#pp') == 'onetaq' and pg.input_value('#pt') == 'plasmid' and pg.is_disabled('#pt'), 'E. coli stage: OneTaq, plasmid template, locked')
    ok(not pg.is_visible('#p-isp-ui') and pg.is_visible('#p-isp-off'), 'E. coli stage: genome check replaced by explanation')
    pg.fill('#pf', 'GATCGATTCGACGTTAGCTA'); pg.fill('#pr', 'TTGACCGATCGGATTCAGCA'); pg.fill('#pa', '800'); pg.click('#pgo'); pg.wait_for_selector('#cy-initS')
    ok(pg.input_value('#cy-initS') == '120', 'colony stage: initial step defaults to 120 s'); ok('cy-ok' in pg.get_attribute('#cy-verdict', 'class'), 'colony defaults ok')
    pg.fill('#cy-initS', '30'); ok('cy-warn' in pg.get_attribute('#cy-initS', 'class'), 'colony with 30 s initial step is flagged')
    pg.select_option('#pstage', 'agro'); ok(pg.input_value('#pp') == 'onetaq', 'Agrobacterium stage keeps OneTaq')
    pg.select_option('#pstage', 'plant'); ok(not pg.is_disabled('#pt') and pg.input_value('#pp') == 'q5' and pg.is_visible('#p-isp-ui'), 'back to plant stage restores Q5 and the genome check')
    pg.select_option('#pstage', 'plasmid'); pg.click('#pgo'); pg.wait_for_selector('.gchip')
    pos = pg.eval_on_selector_all('.gchip', 'els => els.map(e => getComputedStyle(e).position + "|" + getComputedStyle(e).animationName)')
    ok(len(pos) >= 5 and all(x.startswith('static|') or x.startswith('relative|') for x in pos) and all(x.endswith('none') for x in pos), 'gradient chips are normal inline chips (not the floating hero bubbles)')
    pg.close()
    for w in (360, 390, 768, 1280):
        for lang in ('es', 'en'):
            pg = b.new_page(viewport={'width': w, 'height': 700}); pg.goto(URL); pg.click('#l-' + lang)
            ok(pg.evaluate("document.documentElement.scrollWidth") <= w, f'nav {w}/{lang}: no horizontal overflow')
            ok(pg.evaluate("[...document.querySelectorAll('.nav button')].filter(e=>e.getBoundingClientRect().width).every(e=>e.getBoundingClientRect().right<=window.innerWidth)"), f'nav {w}/{lang}: every button inside the screen')
            for g, view in (('design', 'primers'), ('lab', 'gel'), ('work', 'projects')):
                pg.click(f'[data-group={g}]'); ok(pg.is_visible(f'[data-view={view}]'), f'nav {w}/{lang}: {g} menu opens')
                ok(pg.evaluate(f"(()=>{{const r=document.querySelector('[data-group={g}]').parentNode.querySelector('.menu').getBoundingClientRect();return r.left>=0&&r.right<=window.innerWidth}})()"), f'nav {w}/{lang}: {g} menu on screen')
                pg.click(f'[data-view={view}]'); ok(pg.is_visible(f'#view-{view}'), f'nav {w}/{lang}: {view} opens')
                ok(not pg.is_visible(f'[data-view={view}]'), f'nav {w}/{lang}: menu closed after choosing')
                ok('on' in pg.get_attribute(f'[data-group={g}]', 'class'), f'nav {w}/{lang}: group {g} highlighted')
            pg.click('[data-group=lab]'); pg.keyboard.press('Escape'); ok(not pg.is_visible('[data-view=pcr]'), f'nav {w}/{lang}: Escape closes')
            pg.close()
    ok(not errs, f'page errors: {errs}'); b.close()
print(f'{n - len(bad)}/{n} passed'); sys.exit(1 if bad else 0)
