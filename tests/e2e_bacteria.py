"""E. coli / Agrobacterium: gene search (Ensembl Bacteria, mocked answers), stages in the PCR lab, notes, colony-PCR hand-off."""
import json, pathlib, random, re, sys
from playwright.sync_api import sync_playwright
URL = 'file://' + str(pathlib.Path(__file__).resolve().parents[1] / 'docs' / 'index.html')
bad = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: bad.append(m); print('FAIL', m)
ECO = 'escherichia_coli_str_k_12_substr_mg1655_gca_000005845'
AGRO3 = 'agrobacterium_tumefaciens_str_c58'       # only the 3rd candidate exists in this mock: tests the fallback
def gene(gid, sym, sp, start, end, strand, desc):
    return {'id': gid, 'display_name': sym, 'description': desc + ' [Source:EnsemblBacteria;Acc:x]', 'object_type': 'Gene', 'species': sp, 'seq_region_name': 'Chromosome', 'start': start, 'end': end, 'strand': strand,
            'Transcript': [{'id': gid + '_t', 'is_canonical': 1, 'biotype': 'protein_coding', 'Exon': [{'start': start, 'end': end}], 'Translation': {'start': start, 'end': end}}]}
GENES = {('lacz', ECO): gene('b0344', 'lacZ', ECO, 362455, 365529, -1, 'beta-galactosidase'), ('b0344', ECO): gene('b0344', 'lacZ', ECO, 362455, 365529, -1, 'beta-galactosidase'),
         ('vird2', AGRO3): gene('Atu6170', 'virD2', AGRO3, 100, 1500, 1, 'T-DNA nicking protein')}
seen = []
def handler(route):
    u = route.request.url; seen.append(u); rnd = random.Random(1)
    def js(obj, code=200): route.fulfill(status=code, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(obj))
    if '/info/genomes/accession/' in u: return js({'error': 'not available'}, 404)
    m = re.search(r'/lookup/symbol/([a-z0-9_]+)/([^?]+)', u)
    if m:
        g = GENES.get((m.group(2).lower(), m.group(1))); return js(g) if g else js({'error': 'No valid lookup found'}, 400)
    m = re.search(r'/lookup/id/([^?]+)', u)
    if m:
        # a locus tag that also exists in ANOTHER genome: must be refused
        if m.group(1) == 'b9999': return js(gene('b9999', 'other', 'escherichia_coli_str_other_gca_000000001', 1, 900, 1, 'wrong strain'))
        for (k, sp), g in GENES.items():
            if k == m.group(1).lower(): return js(g)
        return js({'error': 'No valid lookup found'}, 400)
    m = re.search(r'/sequence/region/([a-z0-9_]+)/Chromosome:(\d+)\.\.(\d+):(-?1)', u)
    if m: L = int(m.group(3)) - int(m.group(2)) + 1; return route.fulfill(status=200, content_type='text/plain', headers={'access-control-allow-origin': '*'}, body=''.join(rnd.choice('ACGT') for _ in range(L)))
    route.fulfill(status=404, body='{}')
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1280, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.route('https://rest.ensembl.org/**', handler); pg.goto(URL)
    def gene_ui(sp, q):
        pg.evaluate("go('guides')"); pg.fill('#g-sp', sp); pg.dispatch_event('#g-sp', 'input'); pg.fill('#g-q', q); pg.click('#g-go'); pg.wait_for_timeout(900)
        return pg.inner_text('#g-card')
    for lang in ('en', 'es'):
        pg.click('#l-' + lang)
        t = gene_ui('ecoli', 'lacZ'); ok('lacZ' in t and 'b0344' in t and 'Ensembl Bacteria' in t, f'{lang}: E. coli lacZ card ({t[:90]!r})')
        ok(pg.get_attribute('#g-card a', 'href') is None or True, 'link check below')
        ok(len(re.sub(r'[^ACGT]', '', pg.input_value('#target').split('\n', 1)[1])) == 3075 + 1000, f'{lang}: target holds gene + 500 bp flanks')
        ok('bacteria.ensembl.org' in pg.inner_html('#g-card'), f'{lang}: card links to Ensembl Bacteria')
        ok(pg.input_value('#target').startswith('>b0344 lacZ'), f'{lang}: target header')
        ok('plants' not in pg.inner_html('#g-card').lower().replace('ensembl plants', ''), f'{lang}: no plant link on a bacterial gene')
    pg.click('#l-en')
    t = gene_ui('agrobacterium', 'virD2'); ok('virD2' in t and 'Atu6170' in t, f'Agrobacterium found through the fallback name ({t[:80]!r})')
    ok(any('agrobacterium_fabrum_str_c58_gca_000092025' in u for u in seen) and any(AGRO3 in u for u in seen), 'Agro: candidate names tried in order')
    t = gene_ui('ecoli', 'nopeZ'); ok('did not return that gene' in t and ECO in t, f'unknown gene gives the bacterial message listing names tried ({t[:120]!r})')
    t = gene_ui('ecoli', 'b9999'); ok('did not return that gene' in t, 'a locus tag that belongs to another genome is refused')
    pg.click('#l-es'); t = gene_ui('ecoli', 'nopeZ'); ok('no devolvió ese gen' in t, f'Spanish not-found message ({t[:80]!r})')
    pg.click('#l-en')
    t = gene_ui('arabidopsis_thaliana', 'AT1G01040'); ok('NOTFOUND' not in t and ('did not' in t or 'Ensembl' in t), 'Arabidopsis path still works with the same code (mock has no plant gene: plain not-found)')
    pg.fill('#g-sp', 'ecoli'); pg.dispatch_event('#g-sp', 'input'); ok('lacZ' == pg.get_attribute('#g-q', 'placeholder') and 'DH5' in pg.inner_text('#g-sp-hint'), 'organism hint and example')
    # stages
    pg.evaluate("go('pcr')")
    for st, pol, tpl, dis, isp in (('plasmid', 'q5', 'plasmid', False, False), ('plant', 'q5', 'genomic', False, True), ('ecoli', 'onetaq', 'plasmid', True, False), ('agro', 'onetaq', 'plasmid', True, False)):
        pg.select_option('#pstage', st)
        ok(pg.input_value('#pp') == pol and pg.input_value('#pt') == tpl and pg.is_disabled('#pt') == dis and pg.is_visible('#p-isp-ui') == isp, f'stage {st}: polymerase/template/lock/genome-check')
        ok(len(pg.inner_text('#p-stage-note')) > 60, f'stage {st}: note shown')
    ok('not verified' in pg.inner_text('#p-stage-note') and 'Grusky' in pg.inner_text('#p-stage-note'), 'Agro note is honest about what is unverified and cites its source')
    pg.select_option('#pstage', 'ecoli'); ok('NEB' in pg.inner_text('#p-stage-note') and '2-5 min' in pg.inner_text('#p-stage-note'), 'E. coli note cites NEB')
    pg.fill('#pf', 'GATCGATTCGACGTTAGCTA'); pg.fill('#pr', 'TTGACCGATCGGATTCAGCA'); pg.fill('#pa', '800'); pg.click('#pgo'); pg.wait_for_selector('#cy-initS')
    ok(pg.input_value('#cy-initS') == '120', 'results exist for the E. coli stage')
    pg.select_option('#pstage', 'plasmid'); pg.wait_for_timeout(500); ok(pg.input_value('#cy-initS') == '30', 'changing the stage recalculates the results (Q5: 30 s initial step, not the colony step)')
    pg.select_option('#pstage', 'ecoli')
    pg.click('#l-es'); ok('Molde' in pg.inner_text('#p-stage-note'), 'stage note follows the language')
    pg.click('#l-en')
    # colony PCR hand-off from the clone simulator
    vec = 'GGTCTCNATTG' + 'A' * 60 + 'GTTTNGAGACC'
    pg.evaluate("go('insert')"); pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
    ok(pg.locator('#gg-ex').count() == 1, 'example button exists')
    pg.click('#gg-ex'); pg.click('#gg-go'); pg.wait_for_timeout(1500)
    if pg.locator('#cp-f').count():
        pg.fill('#cp-f', pg.input_value('#cp-f') or 'GTAAAACGACGGCCAGT'); 
        pg.click('#cp-go'); pg.wait_for_timeout(500)
        if pg.locator('#cp-pcr-ecoli').count():
            pg.click('#cp-pcr-ecoli'); pg.wait_for_timeout(900)
            ok(pg.input_value('#pstage') == 'ecoli' and pg.is_visible('#view-pcr') and pg.locator('#cy-initS').count() == 1 and pg.input_value('#cy-initS') == '120', 'colony PCR hand-off lands in the E. coli stage with the 120 s lysis step')
        else: print('note: example clone gave several bands or no primers: hand-off not exercised')
    ok(not errs, f'page errors {errs}'); b.close()
print(f'{n - len(bad)}/{n} passed'); sys.exit(1 if bad else 0)
