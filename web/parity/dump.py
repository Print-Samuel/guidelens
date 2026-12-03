import json, sys, random
import pathlib
ROOT=pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'src')); sys.path.insert(0,str(ROOT/'tests'))
from guidelens.fasta import read_fasta, extract_region, revcomp
from guidelens.guides import find_guides
from guidelens.scoring import design_score, gc_fraction
from guidelens.offtargets import scan_genome, summarise
from guidelens.ranking import classify, explain, sort_key, Thresholds
from guidelens.enzymes import spanning_enzymes
from guidelens.genotype import cut_index, build_assay
from guidelens.pcr import tm_nn, plan_pcr
from guidelens.cloning import PRESETS, design_oligos, custom_vector
from guidelens.vectorscan import scan_slot, vector_from_sequence
G=str(ROOT/'data'/'example_genome.fa')
out={}
seq=extract_region(G,'chr1',1000,3000)
gs=find_guides('chr1',seq,offset=999,in_genome=True)
for g in gs:
    g.gc=gc_fraction(g.seq); g.design_score,g.reasons,g.flags=design_score(g.seq,'u6')
    g.rflp=sorted(e.name for e in spanning_enzymes(seq,cut_index(g.start-1-999,g.strand)))
hits=scan_genome(read_fasta(G),gs,3); sums=summarise(gs,hits,3)
rows=[(g,s,classify(g,s)) for g,s in zip(gs,sums)]
rows.sort(key=lambda r:sort_key(*r))
out['guides']=[dict(id=g.guide_id,locus=g.locus,seq=g.seq,design=g.design_score,reasons=g.reasons,rflp=g.rflp,tier=t,spec=round(s.specificity,6),counts={str(k):v for k,v in s.counts.items()},notes=explain(g,s)) for g,s,t in rows]
chroms=dict(read_fasta(G))
asy=[]
for g,s,t in rows:
    if t!='recommended' or not g.rflp: continue
    ctx_lo=max(1,g.start-500); ctx_hi=min(len(chroms['chr1']),g.end+500)
    ctx=chroms['chr1'][ctx_lo-1:ctx_hi]
    a=build_assay(g.guide_id,g.seq,g.locus,ctx,ctx_lo,chroms,'onetaq')
    asy.append(dict(id=g.guide_id,fwd=a.pair.fwd.seq,rev=a.pair.rev.seq,amp=len(a.amplicon_seq),start=a.amplicon_start_1based,
        enzyme=a.chosen.enzyme.name if a.chosen else None,wt=a.chosen.wt if a.chosen else None,ed=a.chosen.edited if a.chosen else None,
        anneal=a.pcr.anneal_c,ext=a.pcr.extend_s,warn=a.pcr.warnings+a.pair.warnings,hits=[a.pair.fwd.genome_hits,a.pair.fwd.end3_hits,a.pair.rev.genome_hits,a.pair.rev.end3_hits],
        score=a.pair.score))
    if len(asy)>=4: break
out['assays']=asy
prim=["ATGCCTGAGTCAGGATCCAT","CCTTGAGGCATCAATGCTCA","CGTTGACCTAGGATCC","GCGCGCGCGCGCGCGCGCGC","TACCTGACTGGAAGTGTGGACCAA"]
out['tm']=[tm_nn(p) for p in prim]
pl=plan_pcr(prim[0],prim[1],900,'phusion','plasmid')
out['plan']=dict(anneal=pl.anneal_c,ext=pl.extend_s,cycles=pl.cycles,warn=pl.warnings,steps=pl.steps)
pl2=plan_pcr(prim[0],"GGTTCAAGCTTCAATGGATC",1500,'q5','genomic')
out['plan2']=dict(anneal=pl2.anneal_c,ext=pl2.extend_s,warn=pl2.warnings,steps=pl2.steps)
out['oligos']=[design_oligos(s,PRESETS['phee401e']).__dict__ for s in ("TACCTGATCGGATACCTGAC","GACCTGATCGGATACCTGAC","GGGTCTCAGGATACCTGACA")]
# vectors
from test_vectorscan import _vector
vs=[]
for l,r,e in (("ATTG","GTTT","BsaI"),("CACC","AAAC","BsmBI"),("CACC","AAAC","BsaI")):
    seqv=_vector(l,r,e,seed=7)
    rep=scan_slot(seqv,e); v,_=vector_from_sequence(seqv,e)
    vs.append(dict(seq=seqv,enz=e,left=rep.left_overhang,right=rep.right_overhang,removed=rep.removed_bp,fwd=v.fwd_tail,rev=v.rev_tail,skips=v.rev_skips_first,g=v.g_mode))
out['vectors']=vs
json.dump(out,open(sys.argv[1],'w'))
print('dumped',len(out['guides']),'guides',len(asy),'assays')
