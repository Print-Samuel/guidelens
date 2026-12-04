"""End-to-end check of docs/index.html in headless Chromium: every tab, happy paths and contratests. Needs playwright."""
import json,sys
from playwright.sync_api import sync_playwright
import os
URL='file://'+os.path.abspath(os.path.join(os.path.dirname(__file__),'..','docs','index.html'))
res=[]; errs=[]
def rec(name,ok,info=''): res.append((name,ok,info)); print(('PASS ' if ok else 'FAIL ')+name+(' | '+info if info else ''))
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1200,'height':900}); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('pageerror: '+str(e))); pg.on('console',lambda m: m.type=='error' and errs.append('console: '+m.text))
    def fresh():
        pg.goto(URL); pg.wait_for_timeout(500)
    def view(v):
        (pg.click(f'#tabs .grp:has(.menu [data-view={v}]) .gbtn') if pg.locator(f'#tabs .menu [data-view={v}]').count() else None); pg.click(f'#tabs button[data-view={v}]'); pg.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)"); pg.wait_for_timeout(200)
    def txt(sel): 
        try: return pg.inner_text(sel).strip()
        except Exception: return ''
    def errtext(scope=''):
        loc=pg.locator(f'{scope} .note.err'.strip())
        return ' || '.join(loc.all_inner_texts()) if loc.count() else ''
    def anynote():
        loc=pg.locator('#msg .note, .view.on .note.err'); return ' || '.join(loc.all_inner_texts()) if loc.count() else ''
    BAD=('undefined','[object','NaN','null','Error:')
    def expect_err(name,text,must=None):
        ok=bool(text) and not any(x in text for x in BAD) and (must is None or must.lower() in text.lower()) and len(text)<260
        rec(name,ok,text[:220])
    fresh()
    # ---------- happy paths ----------
    view('guides'); pg.click('#ex'); pg.click('#go'); pg.wait_for_timeout(4000)
    n=pg.locator('#guidelist .guide, #results .guide, .glist > *').count()
    body=txt('.view.on')
    rec('guides: example gives guides', 'recommended' in body.lower() or 'recomend' in body.lower() or n>0, f'{len(body)} chars')
    # ---------- contratests: guides ----------
    fresh(); view('guides'); pg.fill('#target',''); pg.click('#go'); pg.wait_for_timeout(500)
    expect_err('guides: empty target',anynote(),'target')
    fresh(); view('guides'); pg.fill('#target','ACGTACGT'); pg.click('#go'); pg.wait_for_timeout(800)
    expect_err('guides: too short',anynote(),'short')
    fresh(); view('guides'); pg.fill('#target','T'*60+'A'*60); pg.click('#go'); pg.wait_for_timeout(800)
    expect_err('guides: no NGG',anynote(),'NGG')
    fresh(); view('guides'); pg.fill('#target','ACGT'*20+'XYZ!!'); pg.click('#go'); pg.wait_for_timeout(800)
    expect_err('guides: invalid characters',anynote(),'read as N')
    fresh(); view('guides'); pg.fill('#region','Chr1:100-900'); pg.click('#go'); pg.wait_for_timeout(800)
    expect_err('guides: region without genome',anynote(),'genome')
    fresh(); view('guides'); pg.click('#ex'); pg.wait_for_timeout(1500); pg.fill('#region','nonsense'); pg.click('#go'); pg.wait_for_timeout(800)
    pg.wait_for_function("document.querySelector('#msg').innerText.length>0",timeout=8000); expect_err('guides: bad region format',anynote(),'Chr1:1000-3000')
    # ---------- PCR ----------
    fresh(); view('pcr'); pg.click('#pgo'); pg.wait_for_timeout(300)
    expect_err('pcr: no primers',errtext('#pout'),'primer')
    fresh(); view('pcr'); pg.fill('#pf','ACGTXZ12ACGT'); pg.fill('#pr','ACGTACGTACGTAC'); pg.click('#pgo'); pg.wait_for_timeout(300)
    expect_err('pcr: invalid chars',errtext('#pout'),'character')
    fresh(); view('pcr'); pg.fill('#pf','ACGT'); pg.fill('#pr','ACGTACGTACGTAC'); pg.click('#pgo'); pg.wait_for_timeout(300)
    expect_err('pcr: primer too short',errtext('#pout'),'at least 8 nt to anneal')
    fresh(); view('pcr'); pg.fill('#pf','ACGTACGTAGCTAGCTAAC'); pg.fill('#pr','TTGACCGATCGATCGGATC'); pg.fill('#pa','20'); pg.click('#pgo'); pg.wait_for_timeout(300)
    expect_err('pcr: amplicon <50',errtext('#pout'),'50')
    fresh(); view('pcr'); pg.fill('#pf','ACGTACGTAGCTAGCTAAC'); pg.fill('#pr','TTGACCGATCGATCGGATC'); pg.fill('#pa','600'); pg.click('#pgo'); pg.wait_for_timeout(400)
    o=txt('#pout'); rec('pcr: valid primers give programme', 'Tm' in o or '°C' in o, o[:100].replace('\n',' '))
    fresh(); view('pcr'); pg.fill('#pf','ACGTACGTAGCTAGCTAAC'); pg.fill('#pr','TTGACCGATCGATCGGATC'); pg.fill('#p-ng','-5'); pg.click('#pgo'); pg.wait_for_timeout(400)
    expect_err('pcr: negative template amount',errtext('#pout'),'0 ng')
    fresh(); view('pcr'); pg.fill('#pf','ACGTACGTAGCTAGCTAAC'); pg.fill('#pr','TTGACCGATCGATCGGATC'); pg.fill('#pft','50'); pg.click('#pgo'); pg.wait_for_timeout(400)
    expect_err('pcr: tail leaves <8 annealing nt',errtext('#pout'),'8')
    # ---------- insert ----------
    fresh(); view('insert'); pg.click('#gg-go'); pg.wait_for_timeout(400)
    expect_err('insert/GG: empty insert',errtext('#gg-out') or anynote(),'insert')
    fresh(); view('insert'); pg.fill('#gg-ins','ACGT'*5); pg.click('#gg-go'); pg.wait_for_timeout(500)
    expect_err('insert/GG: insert <40 nt',errtext('#gg-out') or anynote(),'40')
    fresh(); view('insert'); pg.fill('#gg-ins','ACGTNNGTACGATCGATCGTAGCTAGCTAGCTAGCTAGCATCGATGCATGCATCGATCG'); pg.click('#gg-go'); pg.wait_for_timeout(500)
    expect_err('insert/GG: N in insert',errtext('#gg-out') or anynote(),'ACGT')
    fresh(); view('insert'); pg.click('#gg-ex'); pg.click('#gg-go'); pg.wait_for_timeout(1500)
    o=txt('.view.on'); rec('insert/GG: example works', 'overhang' in o.lower() or 'ATTG' in o, o[:80].replace('\n',' '))
    fresh(); view('insert'); pg.click('#insmode button[data-m=ki]'); pg.click('#ki-go'); pg.wait_for_timeout(600)
    expect_err('insert/KI: no guide chosen',txt('#ki-out'),'Choose a guide')
    fresh(); view('insert'); pg.click('#insmode button[data-m=ki]'); pg.fill('#ki-ins','-3'); pg.click('#ki-go'); pg.wait_for_timeout(600)
    expect_err('insert/KI: negative insert length',txt('#ki-out'),'guide')
    fresh(); view('insert'); pg.click('#insmode button[data-m=del]'); pg.click('#del-go'); pg.wait_for_timeout(600)
    expect_err('insert/DEL: no guides',txt('#m-del')[-120:],'Design guides first')
    # ---------- primers ----------
    fresh(); view('primers'); pg.click('#pm-go'); pg.wait_for_timeout(500)
    expect_err('primers: empty',errtext('.view.on') or anynote())
    fresh(); view('primers'); pg.fill('#inv-text','not a primer list at all'); pg.wait_for_timeout(300)
    o=txt('.view.on'); rec('primers: junk inventory handled', 'undefined' not in o and 'NaN' not in o, o[-120:].replace('\n',' '))
    fresh(); view('primers'); pg.click('#inv-ex'); pg.wait_for_timeout(500); o=txt('.view.on'); rec('primers: example inventory loads', len(o)>200)
    # ---------- gel ----------
    fresh(); view('gel'); pg.fill('#gel-lanes',''); pg.click('#gel-go'); pg.wait_for_timeout(300)
    expect_err('gel: no lanes',errtext('#gel-out'),'at least one lane')
    fresh(); view('gel'); pg.fill('#gel-lanes','WT: 5'); pg.click('#gel-go'); pg.wait_for_timeout(300)
    expect_err('gel: size out of range',errtext('#gel-out'),'10 and 100000')
    fresh(); view('gel'); pg.fill('#gel-lanes','WT: abc'); pg.click('#gel-go'); pg.wait_for_timeout(300)
    expect_err('gel: no numbers',errtext('#gel-out'),'no valid size')
    fresh(); view('gel'); pg.click('#gel-go'); pg.wait_for_timeout(600)
    rec('gel: default renders svg', pg.locator('#gel-out svg').count()==1)
    for k in ['gr1k','gr1kplus','inv100','prom100','gr100','gr50','inv1kplus','neb1kplus','neb100','neb50']:
        for pc in ['0.8','1','1.2','1.5','2','3']:
            pg.select_option('#gel-ladder',k); pg.select_option('#gel-pct',pc)
        rec(f'gel: ladder {k} all %', pg.locator('#gel-out svg').count()==1)
    # ---------- route / about / home / nav ----------
    fresh(); view('route'); rec('route renders', len(txt('.view.on'))>100)
    view('about'); rec('about renders', len(txt('.view.on'))>200)
    view('home'); rec('home: live helix drawn', pg.locator('#helix path').count()==2 and pg.locator('#helix line').count()>=10); rec('home: enzyme ticker filled', pg.locator('#ticker span').count()>100); rec('home: green accent defined', pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--leaf').trim()")!=''); pg.evaluate('window.scrollTo(0,700)'); pg.wait_for_timeout(1500); rec('home: scroll reveal shows cards', pg.evaluate("[...document.querySelectorAll('.fcard')].every(e=>getComputedStyle(e).opacity==='1')")); rec('home renders', len(txt('.view.on'))>100)
    pg.click('#lang button:has-text("ES")') if pg.locator('#lang button:has-text("ES")').count() else None
    for v in ['guides','insert','primers','pcr','gel','route','about']:
        view(v); t=txt('.view.on'); rec(f'ES text in {v}', 'undefined' not in t and len(t)>50)
    rec('no JS errors during run', not errs, ' ; '.join(errs[:3]))
    b.close()
bad=[r for r in res if not r[1]]; print('\n',len(res)-len(bad),'ok',len(bad),'fail')
sys.exit(1 if bad else 0)
