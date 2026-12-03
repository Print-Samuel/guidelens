const fs=require('fs'); const GL=require(require('path').join(__dirname,'..','guidelens_core.js'));
const py=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
let bad=0; const eq=(a,b,msg)=>{ if(JSON.stringify(a)!==JSON.stringify(b)){bad++; console.log('MISMATCH',msg,'\n js',JSON.stringify(a).slice(0,300),'\n py',JSON.stringify(b).slice(0,300));}};
(async()=>{
 const recs=GL.parseFasta(fs.readFileSync(require('path').join(__dirname,'..','..','data','example_genome.fa'),'utf8'));
 const chrom=recs.find(r=>r.name==='chr1'); const seq=chrom.seq.slice(999,3000);
 const target=[{name:'chr1',seq}]; const guides=GL.collectGuides(target,'u6',{chrom:'chr1',offset:999});
 const hits=await GL.scanGenome(recs,guides,3); const sums=GL.summarise(guides,hits,3);
 const rows=GL.rankRows(guides,sums);
 const js=rows.map(r=>({id:r.g.id,locus:GL.locus(r.g),seq:r.g.seq,design:r.g.designScore,reasons:r.g.reasons,rflp:r.g.rflp,tier:r.tier,spec:+r.s.specificity.toFixed(6),counts:Object.fromEntries(Object.entries(r.s.counts).map(([k,v])=>[k,v])),notes:r.notes}));
 eq(js.length,py.guides.length,'guide count');
 for(let i=0;i<py.guides.length;i++){ const a=js[i],b=py.guides[i]; eq(a.id+a.locus+a.seq+a.tier,b.id+b.locus+b.seq+b.tier,'order/tier '+i); eq(a.design,b.design,'design '+b.id); eq(a.reasons,b.reasons,'reasons '+b.id); eq(a.rflp,b.rflp,'rflp '+b.id); eq(a.counts,b.counts,'counts '+b.id); if(Math.abs(a.spec-b.spec)>1e-5){bad++;console.log('spec',b.id,a.spec,b.spec);} eq(a.notes,b.notes,'notes '+b.id); }
 // assays
 const full=Object.fromEntries(recs.map(r=>[r.name,r.seq])); const cl=recs;
 let n=0;
 for(const exp of py.assays){
   const r=rows.find(r=>r.g.id===exp.id).g; const lo=Math.max(1,r.start-500), hi=Math.min(chrom.seq.length,r.end+500);
   const ctx=chrom.seq.slice(lo-1,hi); const a=GL.buildAssay(r,ctx,lo,cl,'onetaq');
   const got=dict(a); eq(got.fwd,exp.fwd,'fwd '+exp.id); eq(got.rev,exp.rev,'rev '+exp.id); eq(got.amp,exp.amp,'amp '+exp.id); eq(got.start,exp.start,'start '+exp.id);
   eq(got.enzyme,exp.enzyme,'enz '+exp.id); eq(got.wt,exp.wt,'wt '+exp.id); eq(got.ed,exp.ed,'ed '+exp.id); eq(got.anneal,exp.anneal,'anneal '+exp.id); eq(got.ext,exp.ext,'ext '+exp.id);
   eq(got.warn,exp.warn,'warn '+exp.id); eq(got.hits,exp.hits,'hits '+exp.id); if(Math.abs(a.pair.score-exp.score)>1e-9){bad++;console.log('score',exp.id,a.pair.score,exp.score);} n++;
 }
 function dict(a){return {fwd:a.pair.fwd.seq,rev:a.pair.rev.seq,amp:a.ampliconSeq.length,start:a.ampliconStart1,enzyme:a.chosen?a.chosen.enzyme.name:null,wt:a.chosen?a.chosen.wt:null,ed:a.chosen?a.chosen.edited:null,anneal:a.pcr.annealC,ext:a.pcr.extendS,warn:[...a.pcr.warnings,...a.pair.warnings],hits:[a.pair.fwd.genomeHits,a.pair.fwd.end3Hits,a.pair.rev.genomeHits,a.pair.rev.end3Hits]};}
 // tm & plans
 const prim=["ATGCCTGAGTCAGGATCCAT","CCTTGAGGCATCAATGCTCA","CGTTGACCTAGGATCC","GCGCGCGCGCGCGCGCGCGC","TACCTGACTGGAAGTGTGGACCAA"];
 prim.forEach((p,i)=>{ if(Math.abs(GL.tmNN(p)-py.tm[i])>1e-9){bad++;console.log('tm',p,GL.tmNN(p),py.tm[i]);} });
 const pl=GL.planPcr(prim[0],prim[1],900,'phusion','plasmid'); eq([pl.annealC,pl.extendS,pl.cycles,pl.warnings,pl.steps],[py.plan.anneal,py.plan.ext,py.plan.cycles,py.plan.warn,py.plan.steps],'plan');
 const pl2=GL.planPcr(prim[0],"GGTTCAAGCTTCAATGGATC",1500,'q5','genomic'); eq([pl2.annealC,pl2.extendS,pl2.warnings,pl2.steps],[py.plan2.anneal,py.plan2.ext,py.plan2.warn,py.plan2.steps],'plan2');
 ["TACCTGATCGGATACCTGAC","GACCTGATCGGATACCTGAC","GGGTCTCAGGATACCTGACA"].forEach((s,i)=>{ const o=GL.designOligos(s,GL.PRESETS.phee401e); const p=py.oligos[i]; eq([o.inserted,o.forward,o.reverse,o.notes],[p.inserted,p.forward,p.reverse,p.notes],'oligo '+s); });
 py.vectors.forEach((v,i)=>{ const rep=GL.scanSlot(v.seq,v.enz); const {vec}=GL.vectorFromSequence(v.seq,v.enz); eq([rep.leftOverhang,rep.rightOverhang,rep.removedBp,vec.fwdTail,vec.revTail,vec.revSkipsFirst,vec.gMode],[v.left,v.right,v.removed,v.fwd,v.rev,v.skips,v.g],'vector '+i); });
 console.log(bad?('FAILED '+bad):'PARITY OK', '| guides',js.length,'assays',n,'vectors',py.vectors.length);
 process.exit(bad?1:0);
})();
