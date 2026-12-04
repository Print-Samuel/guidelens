"""Spanish-mode scan: lists visible text that still looks English, across tabs and result panels."""
import os, re, sys
from playwright.sync_api import sync_playwright
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'docs', 'index.html'))
EN = re.compile(r"\b(the|with|and|your|you|for|from|this|that|are|is|not|use|using|at|of|to|if|it|or|an|be|can|will|may|only|then|each|per|all|when|without|between|after|before|add|set|run|choose|pick|enter|give|needs?|must|should|than|more|less|about|into|over|under|below|above|which|where|what|how|no|yes|any|none|up|down|per|free|hold|cycles?|denature|anneal|extend|initial|final|template|primer|check|load|design|first|second|click|select|paste|upload|file|files|copy|download)\b", re.I)
KEEP = re.compile(r"^(?:[ACGTN\s\-'0-9.,:/()+×%µ°]|Tm|GC|PAM|DNA|PCR|bp|nt|NEB|Q5|OneTaq|Phusion|BsaI|CRISPR|Cas9|Kerf|Ensembl|GitHub|Ko-fi|TAIR|MIT|JSON|Markdown|PDF|TSV|CSV|FASTA|GenBank|Golden Gate|IIS|Type|HF|RFLP|ssDNA|T-DNA|CDS|U6|U3)+$")
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1300, 'height': 900})
    pg.goto(URL); pg.wait_for_timeout(500); pg.click('#l-es'); pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
    def scan(tag):
        txt = pg.evaluate("""() => { const r=[]; const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
          while(w.nextNode()){ const n=w.currentNode, e=n.parentElement; if(!e||!e.offsetParent&&getComputedStyle(e).position!=='fixed') continue; if(e.closest('script,style,.mono,pre,code,.seqline,svg,option,.hidden')) continue;
            const t=n.textContent.trim(); if(t.length>3) r.push(t);} return r; }""")
        for t in txt:
            words = EN.findall(t)
            if len(words) >= 2 and not KEEP.match(t): out.setdefault(t[:140], tag)
    def view(v): pg.evaluate(f"go('{v}')"); pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)"); pg.wait_for_timeout(200)
    for v in pg.evaluate("[...document.querySelectorAll('#tabs button[data-view]')].map(b=>b.dataset.view)"): view(v); scan('tab:' + v)
    view('guides'); pg.click('#ex'); pg.wait_for_timeout(1500); pg.click('#go'); pg.wait_for_function("document.querySelectorAll('#tbody tr[data-i]').length>1", timeout=60000); scan('guides')
    pg.click('#tbody tr[data-i] >> nth=0'); pg.wait_for_function("!document.querySelector('#detail').innerText.includes('Diseñando')&&!document.querySelector('#detail').innerText.includes('Designing')", timeout=60000); pg.wait_for_timeout(500); scan('detail')
    pg.click('#isp-a') if pg.locator('#isp-a').count() else None; pg.wait_for_timeout(1500); scan('isp')
    pg.click('#sheet-open'); pg.wait_for_timeout(300); scan('report'); pg.click('#sheet-close')
    view('insert'); scan('insert-gg')
    pg.click('#gg-ex') if pg.locator('#gg-ex').count() else None; pg.wait_for_timeout(300); pg.click('#gg-go'); pg.wait_for_timeout(1000); scan('gg-result')
    for m in ('ki', 'del', 'mx'):
        pg.click(f'#insmode button[data-m={m}]'); pg.wait_for_timeout(300); scan('mode-' + m); pg.click(f'#{m}-go'); pg.wait_for_timeout(1800); scan('result-' + m)
    view('pcr'); [ (pg.select_option('#pstage', st), pg.wait_for_timeout(100), scan('stage-' + st)) for st in ('plant', 'plasmid', 'ecoli', 'agro') ]; pg.select_option('#pstage', 'plasmid'); pg.fill('#pf', 'GATCGATTCGACGTTAGCTA'); pg.fill('#pr', 'TTGACCGATCGGATTCAGCA'); pg.fill('#pa', '800') if pg.locator('#pa').count() else None; pg.click('#pgo'); pg.wait_for_timeout(1200); scan('pcr-result')
    view('primers'); scan('primers'); view('gel'); pg.click('#gel-go'); pg.wait_for_timeout(500); scan('gel')
    b.close()
# Spanish sentences that legitimately keep English technical terms (proper names, product words)
ALLOW = ('La búsqueda de genes por nombre', 'En esta etapa el molde es un plásmido', 'Molde: ', 'gene targeting', 'Extensión final y mantenimiento', 'La estructura de los cebadores se reconstruyó', "No existe un 'tamaño de inserto óptimo'")
bad = {t: tag for t, tag in out.items() if not any(a in t for a in ALLOW)}
for t, tag in bad.items(): print(f'[{tag}] {t}')
print(len(bad), 'English lines in Spanish mode'); sys.exit(1 if bad else 0)
