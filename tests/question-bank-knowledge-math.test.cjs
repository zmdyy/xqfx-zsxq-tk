'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const base=path.join(__dirname,'..');
const win={katex:require('../katex.min.js'),JSZip:require('../jszip.min.js')};
const ctx={window:win,console,atob,Uint8Array,Promise,Date,Map,Set};
for(const p of ['data/knowledge/concept-assessment-data.js','data/knowledge/concept-assessment.js','mathml2omml.js','question-bank/math-content.js','question-bank/paper-layout.js','question-bank/word-export.js','question-bank/quality-diagnostics.js','question-bank/quality-review-v2.js','question-bank/quality-export.js','question-bank/bank-version-update.js'])vm.runInNewContext(fs.readFileSync(path.join(base,p),'utf8'),ctx,{filename:p});
const A=win.PhysicsConceptAssessment,M=win.PhysicsMathContent,R=win.PhysicsQualityReview,U=win.PhysicsBankVersionUpdate;
const catalog=A.getCatalog(),known=new Set(catalog.concepts.map(c=>c.concept_id));
for(const entry of catalog.aliases)for(const id of entry.concept_ids)assert.ok(known.has(id),entry.source+' targets an existing concept');
const c1=catalog.concepts[0],c2=catalog.concepts[1];
const q={id:'task',stem:'（1）计算\n（2）作图',tags:[c1.name,c2.name],type:'综合题'};A.annotate(q);
q.knowledgeMappingV1.parts=[{concept_ids:[c1.concept_id],primary_concept_id:c1.concept_id,assessment_ids:['calculate']},{concept_ids:[c2.concept_id],primary_concept_id:c2.concept_id,assessment_ids:['draw']}];
assert.ok(A.matches(q,{primary:c1.concept_id,assessment:'calculate'}));
assert.ok(!A.matches(q,{primary:c1.concept_id,assessment:'draw'}),'another subquestion cannot supply the requested method');
assert.ok(!A.matches(q,{primary:c1.concept_id,related:c2.concept_id,relation:'both'}),'parallel tasks are not a cross-concept task');
assert.ok(M.validate('面积9cm²、重力G₁').length===0,'a symbol and unit power are not missing equations');
assert.ok(M.validate('\\(\\frac{1}{2}\\)').length===0);
assert.ok(M.validate('\\(25\\mathrm{℃}＝25℃\\)').length===0);
assert.ok(!M.mathml('25\\mathrm{℃}＝25℃').includes('℃'),'Celsius exports as a native degree sign and C');
assert.ok(M.mathml('50％').includes('%'),'full-width percent is normalized inside math');
assert.ok(M.validate('\\(x_1_2\\)').length>0,'double subscript rejected');
assert.ok(M.validate('\\)错误\\(').length>0,'reversed delimiters rejected');
assert.ok(M.validate('\\(\\)').length>0,'empty math rejected');
assert.equal(M.validate(M.preview('前文'+('a'.repeat(595))+'\\(\\frac{1}{2}\\)',600)).length,0,'preview never cuts an equation');
const wordNode=(localName,children=[],textContent='',attrs={})=>({localName,children,textContent,getAttribute:key=>attrs[key]??null});
const underlined=wordNode('r',[wordNode('rPr',[wordNode('u',[],'',{'w:val':'single'})]),wordNode('t',[],'   ')]);
assert.equal(M.fromWordNode(underlined),'______','underlined Word whitespace survives import as a visible blank');
const normal=wordNode('r',[wordNode('t',[],'   ')]);assert.equal(M.fromWordNode(normal),'   ','ordinary spacing is not rewritten during import');

const run=(...children)=>wordNode('r',children);
const fld=kind=>wordNode('fldChar',[],'',{'w:fldCharType':kind});
const instruction=s=>wordNode('instrText',[],s);
const script=(s,align,kind='instrText')=>run(wordNode('rPr',[wordNode('vertAlign',[],'',{'w:val':align})]),wordNode(kind,[],s));
const eq=wordNode('p',[run(fld('begin')),run(instruction(' eq \\f(120 N,40')),run(instruction('×')),run(instruction('10')),script('－','superscript'),script('4','superscript'),run(instruction('m')),script('2','superscript'),run(instruction(') ')),run(fld('end'))]);
const fixedPressure='\\(\\frac{120\\,N}{40\\times\\,10^{-4}m^{2}}\\)';
const oldPressure='\\(\\frac{120\\,N}{40\\times\\,10^{-}^{4}m^{2}}\\)';
assert.equal(M.fromWordNode(eq),fixedPressure,'adjacent Word superscript runs are one exponent');
assert.equal(M.repairText(oldPressure),fixedPressure,'already imported signed exponent repaired');
assert.equal(M.validate(oldPressure).length,0,'legacy signed exponent can be rendered and exported');
assert.equal(M.repairTex('R_{0}_{\\text{大}}'),'R_{0\\text{大}}');
assert.equal(M.fromWordNode(wordNode('p',[run(wordNode('t',[],'10')),script('－','superscript','t'),script('4','superscript','t')])),'10⁻⁴');
assert.ok(M.validate('\\(x^{2}^{3}\\)').length>0,'arbitrary chained exponents must still fail');

const a={id:'a',stem:'电路如图所示，判断正确的选项',images:[{contentHash:'sourceA'}]},b={...a,id:'b',images:[{contentHash:'sourceB'}]};
const pair={verdict:'different',signatures:{a:R.signature(a,'duplicate'),b:R.signature(b,'duplicate')}};a.duplicatePairsV1={'a|b':pair};
assert.ok(R.pairDecision(a,b));b.images=[{contentHash:'changed'}];assert.ok(!R.pairDecision(a,b),'changing the peer invalidates a pair verdict');
const candidates=win.PhysicsQualityDiagnostics.duplicateCandidates([
 {id:'base',stem:'abcdefghijklmnopqrst'},
 {id:'at-threshold',stem:'abcdefghijklmnopqrxy'},
 {id:'below-threshold',stem:'abcdefghijklmnopqxyz'},
 {id:'formula-a',stem:'10. 已知 R_{0} 是定值电阻，求出开关闭合后的电流大小。'},
 {id:'formula-b',stem:'11. 已知 R₀ 是定值电阻，求出开关闭合后的电流大小。'}
]);
assert.equal(candidates.get('base').length,1);
assert.equal(candidates.get('base')[0].id,'at-threshold');
assert.equal(candidates.get('base')[0].score,90);
assert.equal(candidates.get('formula-a')[0].id,'formula-b');
assert.equal(candidates.get('formula-a')[0].score,100);
const accepted={id:'accepted',stem:'某物体重力G₁',answer:'2N',type:'填空题',tags:[],images:[],answerImages:[],qualityReviewV1:{formula:{status:'dismissed',reviewedAt:'2026-10-12'}}};
accepted.qualityReviewV1.formula.signature=R.signature(accepted,'formula');
assert.equal(R.audit(accepted,'formula').status,'dismissed');assert.equal(R.audit({...accepted,answer:'3N'},'formula').status,'stale');
const saved={...accepted,review:'approved',revision:2,qualityFixes:[{field:'stem',before:'old'}]};
assert.equal(U.compare([saved],[structuredClone(saved)]).conflicts.length,0,'reimport of a repaired approved question does not conflict');
assert.equal(U.compare([saved],[structuredClone(saved)]).updates.length,0);
const changed={...saved,stem:'不同内容',revision:3,qualityFixes:[]};assert.equal(U.compare([saved],[changed]).conflicts.length,1,'teacher-approved content remains protected');
const safe={...saved,stem:'数学恢复',revision:3,qualityFixes:[{field:'stem',before:saved.stem}]};assert.equal(U.compare([saved],[safe]).updates[0].next.qualityReviewV1.formula.status,'awaitingAcceptance');
(async()=>{
 const blob=await win.PhysicsWordExport.createDocx({items:[{stem:'面积9cm²，重力G₁；\\(p=\\frac{F}{S}\\)\n量 | 数值\n质量 | 2',answer:'\\(F_{\\text{浮}}=2\\,\\mathrm N\\)',images:[],answerImages:[]}],feedback:false});
 const zip=await win.JSZip.loadAsync(await blob.arrayBuffer()),xml=await zip.file('word/document.xml').async('text');
 assert.match(xml,/<m:f>/,'native editable fraction exported');assert.match(xml,/<m:sSub>/,'native label subscript exported');
 assert.match(xml,/w:vertAlign w:val="superscript"/);assert.match(xml,/w:vertAlign w:val="subscript"/);assert.match(xml,/<w:tbl>/,'source data become a real table');
 assert.ok(!xml.includes('altChunk'));assert.ok(!xml.includes('\\frac'));
 const events=[{id:'pair-event',action:'resolved',dim:'duplicate',pairId:'a|b',verdict:'different',signatures:pair.signatures}];
 const result=await win.PhysicsQualityExport.create([{id:'a',qualityReviewEventsV2:events},{id:'b',qualityReviewEventsV2:events}],[],'V5');
 assert.equal(result.count,1,'shared pair event exported once');
 const excel=await win.JSZip.loadAsync(await result.blob.arrayBuffer()),rels=await excel.file('xl/_rels/workbook.xml.rels').async('text'),ids=[...rels.matchAll(/ Id="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length,'worksheet and styles relationship IDs are unique');assert.equal(ids.length,5);
 console.log('PASS: canonical aliases, same-task filters, math validation, duplicate-pair invalidation, audit signatures, protected/idempotent import, native DOCX and four-sheet XLSX');
})().catch(e=>{console.error(e);process.exitCode=1});
