const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');const {chromium}=require('playwright');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.SCORE_TEST_BROWSER_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote']});try{const page=await browser.newPage({viewport:{width:1280,height:850}});const files=['jszip.min.js','katex.min.js','mathml2omml.js','question-bank/math-content.js','wrong-question-recommendations.js','ai-practice-diagnostics.js','ai-practice-rules.js','ai-practice-core.js','physics-figures.js','ai-practice-drawing.js','ai-practice-variant.js','question-bank/paper-layout.js','question-bank/word-export.js','ai-practice-preview.js','ai-practice-audit.js','question-bank/workspace.js','question-bank/export-history.js','ai-practice-ui.js'];page.setDefaultTimeout(10000);let calls=0,preparationCalls=0,annotations=0,mutateDuringRequest=false;const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('http://localhost:5500/**',async route=>{const url=new URL(route.request().url());if(url.pathname==='/ai/chat'){const request=route.request().postDataJSON(),p=JSON.parse(request.messages[1].content[0].text);if(p.task==='annotate_score_item'){
 annotations++;
 assert(!/Test A|Test B|source.pdf|studentEvidence|studentAnswer|className/.test(JSON.stringify(request.messages)));
 assert.equal(request.messages[1].content.length,annotations===1?1:2);
 if(mutateDuringRequest)await page.evaluate(()=>{DataPool.batches[1].questionConceptMap['物理/20']={source:'teacher',parts:[{primary_concept_id:'mech_work'}]};});
 await route.fulfill({json:{content:JSON.stringify({target:p.target,confidence:'high',conceptIds:['mech_work'],basis:'求功'})}});return;
}
if(!p.candidates){if(!preparationCalls)assert(await page.locator('[data-original-body] img').isVisible());preparationCalls++;await route.fulfill({json:{content:JSON.stringify({goal:'概念辨析',startingPoint:'concept',taskTypes:['identify'],evidenceKeys:['E1'],basis:['本次与历史成绩'],uncertainty:'不能定位错步',avoidDemands:[]})}});return;}calls++;assert(p.studentEvidence.focus.evidenceKey==='E1');if(!annotations)assert.equal(p.fixedTargets[0].taskContext.task,'INTERNAL_BROWSER_TASK');else assert.equal(p.studentEvidence.exams.length,1);assert(p.result_schema.taskReview);assert(p.result_schema.items[0].alignment);assert(!p.studentEvidence.focus.sourceId);assert(request.messages[0].content.includes('顶层只返回'));if(p.studentEvidence.focus.score===1&&request.messages.length===2){await route.fulfill({json:{content:JSON.stringify(p)}});return;}if(request.messages.length===3){assert(request.messages[2].content.includes(p.studentEvidence.focus.score===0?'evidence_reference':'input_echo'));assert(!request.messages.some(m=>m.role==='assistant'));}
const result={goal:'巩固功的概念',summary:'根据逐次得分安排少量练习，具体错因仍待核对',evidenceKeys:p.studentEvidence.focus.score===0&&request.messages.length===2?['E999']:['E1'],hypotheses:[],uncertainty:'没有学生答案',reason:'练习基础关系',items:[{id:'a',reason:'巩固',minutes:3,suitability:{relation:'same_skill',completeness:'complete',answerConsistency:'consistent',fitsStartingPoint:true,solutionSteps:['依据解析完成作图'],prerequisites:['相应物理概念'],basis:['题干与解析要求一致']}},{id:'b',reason:'应用',minutes:3,suitability:{relation:'same_skill',completeness:'complete',answerConsistency:'consistent',fitsStartingPoint:true,solutionSteps:['依据解析完成作图'],prerequisites:['相应物理概念'],basis:['题干与解析要求一致']}}]};await route.fulfill({json:{content:JSON.stringify({result}),diagnostics:{finishReason:'stop',usage:{total_tokens:300}}}});return;}
if(url.pathname==='/fixture'){await route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;overflow:hidden;font:14px sans-serif}</style></head><body><input data-ai-student="0" type="checkbox" checked><input data-ai-student="1" type="checkbox" checked>'+files.map(f=>'<script src="/'+f+'"></script>').join('')+'</body></html>'});return;}const file=url.pathname.slice(1);if(files.includes(file)){await route.fulfill({contentType:'application/javascript',body:fs.readFileSync(path.join(__dirname,'..',file),'utf8')});return;}await route.abort();});
await page.goto('http://localhost:5500/fixture');await page.evaluate(async()=>{const person=(name,score)=>({name,class:'01',subjects:{物理:{score:60,subScores:{single20:{score,maxScore:3,studentAnswer:'B',correctAnswer:'C',answerColumnPresent:true}}}}}),mapping={'物理/single20':{parts:[{primary_concept_id:'mech_work',score_eligible:true,task_context:{task:'INTERNAL_BROWSER_TASK',task_types:['identify'],evidence:['原题'],image_required:true}}]}},old={id:'old',label:'旧考',questionConceptMap:mapping,uploadedPdfs:[],combinedStudentData:[person('Test A',1),person('Test B',0)]},now={id:'now',label:'本次',questionConceptMap:mapping,uploadedPdfs:[],combinedStudentData:[person('Test A',0),person('Test B',1)]};AiPracticeAudit.configureGraph({version:'fixture',data:[{id:'mech_work',name:'功',prerequisites:[],follow_ups:[]}]},[]);window.DataPool={batches:[old,now],currentBatchId:'now'};
window.AppCore={storage:{
 workspaceId:()=> 'eighth-score',
 workspaceLocalGet:key=>localStorage.getItem(key),
 workspaceLocalSet:(key,value)=>{localStorage.setItem(key,value);return true;}
}};
const openDb=(name,stores)=>new Promise((resolve,reject)=>{
 const r=indexedDB.open(name,1);
 r.onupgradeneeded=()=>stores.forEach(store=>r.result.createObjectStore(store,{keyPath:'id'}));
 r.onsuccess=()=>resolve(r.result);
 r.onerror=()=>reject(r.error);
});
const seed=(db,store,rows)=>new Promise((resolve,reject)=>{
 const tx=db.transaction(store,'readwrite');
 rows.forEach(row=>tx.objectStore(store).put(row));
 tx.oncomplete=resolve;
 tx.onerror=()=>reject(tx.error);
});
const registry=await openDb('PhysicsTrainingBankWorkspaceRegistry',['workspaces']);
await seed(registry,'workspaces',[
 {id:'ninth-bank',grade:'九年级',name:'九年级备考',createdAt:'2026-01-01'},
 {id:'eighth-bank',grade:'八年级',name:'八年级题库',createdAt:'2026-02-01'}
]);
registry.close();
localStorage.setItem('xqfx:bank-last-workspace','ninth-bank');
window.persistBatches=async()=>true;window.getSubjectFullMarksFromInputs=()=>({物理:70});window.expandSubjectFullMarks=x=>x;window.getCanonicalQuestionRefInfo=()=>({kind:'single',major:20,minors:[],majors:[],isSubQuestion:false});window.getErrorMajorKey=()=>20;window.qkNormalizeMappingParts=m=>m.parts;window.qkAnnotationCatalog=()=>[{concept_id:'mech_work',name:'功'}];window.qkNormalizeConceptId=x=>x;window.extractCompleteQuestionTextFromPdf=()=>({text:'原题',fileName:'source.pdf'});window.ScoreUnitRelations={targets:()=>['20']};window.PhysicsConceptAssessment={annotate(){},units:q=>[{concept_ids:['mech_work'],primary_concept_id:'mech_work',assessment_ids:[]}]};window.notebookReviewStatus=()=>true;const canvas=document.createElement('canvas');canvas.width=10;canvas.height=10;window.notebookReviewedSnapshots=async()=>[canvas.toDataURL()];window.showAlert=m=>{throw Error(m)};
const db=await new Promise((yes,no)=>{const r=indexedDB.open('PhysicsTrainingBankV1_ninth-bank',1);r.onupgradeneeded=()=>{for(const s of ['questions','events','settings'])r.result.createObjectStore(s,{keyPath:'id'})};r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error)});await new Promise((yes,no)=>{const tx=db.transaction('questions','readwrite');for(const id of ['a','b'])tx.objectStore('questions').put({id,stem:String.raw`比较 \(x<y\) 与 \(\frac{1}{2}\)。`+'\n'+('Question '+id+' long content line.\n').repeat(id==='a'?70:6)+'STEM_END_'+id,answer:String.raw`解析 \(x<y\)，文字 \(\text{A\&B}\)。`+'\n'+('Answer '+id+' long explanation.\n').repeat(50)+'ANSWER_END_'+id,images:[],answerImages:[],review:'pending',difficulty:'容易',primary_concept_id:'mech_work',concept_ids:['mech_work'],revision:1});tx.oncomplete=yes;tx.onerror=no});
await seed(db,'events',[{id:'ninth-assignment',scoreWorkspaceId:'ninth-score',status:'assigned',date:new Date().toISOString(),className:'01',items:[{id:'a'},{id:'b'}]}]);
db.close();AiPracticeUI.prepare({batchId:'now',subject:'物理',itemName:'single20',groupLabel:'B'},[{name:'Test A',className:'01'},{name:'Test B',className:'01'}]);await AiPracticeUI.start();});
assert.match(await page.locator('[data-scope]').textContent(),/题库：九年级备考/);
await page.locator('[data-preset]').selectOption('glm-5.3-flashx');assert.equal(await page.locator('[data-base]').inputValue(),'https://open.bigmodel.cn/api/paas/v4');assert.equal(await page.locator('[data-model]').inputValue(),'glm-5.3-flashx');assert(await page.locator('[data-vision]').isChecked());await page.locator('[data-key]').fill('GLM-MEMORY-KEY');await page.locator('[data-preset]').selectOption('glm-5.3-flash');assert.equal(await page.locator('[data-model]').inputValue(),'glm-5.3-flash');assert.equal(await page.locator('[data-key]').inputValue(),'GLM-MEMORY-KEY');assert.equal(calls,0);await page.locator('[data-default-config]').click();assert.equal(await page.locator('[data-key]').inputValue(),'');await page.locator('[data-key]').fill('MOCK-KEY');await page.locator('[data-settings] details > summary').click();await page.locator('[data-order-save]').click();await page.locator('[data-run]').click();await page.waitForFunction(()=>DataPool.batches[1].aiPracticeTasks?.[0]?.students.every(s=>s.status==='ready'));assert.equal(await page.evaluate(()=>DataPool.batches[1].aiPracticeTasks[0].bankWorkspaceId),'ninth-bank');assert.equal(calls,4,'invalid citation and input echo each repair once');assert.equal(preparationCalls,2);assert.equal(await page.evaluate(()=>DataPool.batches[1].aiPracticeTasks[0].students[1].aiInput.attemptCount),2);assert(await page.evaluate(()=>DataPool.batches[1].aiPracticeTasks[0].students[1].aiInput.repairs[0].instruction.includes('input_echo')));await page.locator('[data-export]').waitFor({state:'visible'});assert(await page.locator('[data-run]').isHidden());await page.waitForFunction(()=>document.querySelector('[data-cancel]').disabled);assert(await page.locator('[data-results]').textContent().then(t=>t.includes('规则版本')));
const source=page.locator('[data-original-body] img');
await source.waitFor();
await page.locator('[data-zoom-original]').click();
assert(await page.locator('.ai-enlarged img').isVisible());await page.keyboard.press('Escape');
await page.locator('.ai-enlarged').waitFor({state:'detached'});
const rect=await source.boundingBox();
assert(rect.x<(await page.locator('[data-results]').boundingBox()).x);
await page.locator('[data-toggle-original]').click();assert(await source.isHidden());
await page.locator('[data-student="1"]').click();assert(await source.isHidden());
await page.locator('[data-toggle-original]').click();await source.waitFor();
assert.match(await page.locator('.ai-focus').innerText(),/1 \/ 3/);
await page.locator('[data-student="0"]').click();await source.waitFor();
assert.match(await page.locator('.ai-focus').innerText(),/0 \/ 3/);
await page.locator('[data-results] > details > summary').click();assert(await page.locator('.ai-original').isVisible());await page.locator('[data-original-body] img').waitFor();assert(await page.locator('[data-original-body]').textContent().then(t=>t.includes('原题 · single20')));const feedbackCalls=calls;await page.locator('[data-feedback="overall"] > summary').click();await page.locator('[data-feedback="overall"] [data-feedback-verdict]').selectOption('unsuitable');await page.locator('[data-feedback="overall"] [value="target_mismatch"]').check();await page.locator('[data-feedback="overall"] [value="too_hard"]').check();await page.locator('[data-feedback="overall"] [data-feedback-note]').fill('Test A：建议同技能的更短基础题');await page.locator('[data-feedback="overall"] [data-feedback-save]').click();await page.waitForFunction(()=>DataPool.batches[1].aiPracticeTasks[0].students[0].teacherFeedback?.length===1);assert.equal(calls,feedbackCalls);assert(!(await page.locator('[data-export]').isDisabled()));await page.locator('[data-results] > details > summary').click();
assert(!(await page.locator('[data-results]').textContent()).includes('INTERNAL_BROWSER_TASK'));const results=page.locator('[data-results]'),paper=page.locator('[data-print-preview]');let box=await results.boundingBox();assert(box&&box.height>100);assert(await results.evaluate(el=>el.scrollHeight>el.clientHeight));const top=await page.locator('[data-close]').evaluate(el=>el.getBoundingClientRect().top);await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.wheel(0,650);await page.waitForFunction(()=>document.querySelector('[data-results]').scrollTop>100);assert.equal(await page.locator('[data-close]').evaluate(el=>el.getBoundingClientRect().top),top,'toolbar stays in view while question body scrolls');
await page.locator('[data-preview]').click();await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('已显示'));assert(await source.isVisible());box=await paper.boundingBox();assert(box&&box.height>100);assert(await paper.evaluate(el=>el.scrollHeight>el.clientHeight));await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.wheel(0,650);await page.waitForFunction(()=>document.querySelector('[data-print-preview]').scrollTop>100);await paper.focus();await page.keyboard.press('End');await page.waitForFunction(()=>{const e=document.querySelector('[data-print-preview]');return e.scrollTop+e.clientHeight>=e.scrollHeight-5});assert(await paper.textContent().then(t=>t.includes('ANSWER_END_b')));assert.equal(await page.locator('[data-close]').evaluate(el=>el.getBoundingClientRect().top),top);
await page.setViewportSize({width:700,height:700});await page.locator('[data-review-view]').click();await page.locator('[data-preview]').click();await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('已显示'));await page.waitForFunction(()=>{const el=document.querySelector('[data-print-preview]');return !el.hidden&&el.clientHeight>80&&el.scrollHeight>el.clientHeight});assert(await source.isVisible());assert((await source.boundingBox()).y<(await paper.boundingBox()).y);const before=calls;const [download]=await Promise.all([page.waitForEvent('download'),page.locator('[data-export]').click()]);assert(!download.suggestedFilename().includes('校对稿'));
await page.waitForFunction(async()=>{const bank=await PhysicsBankWorkspace.readForPractice('ninth-bank');return bank.events.some(e=>e.kind==='practice-word-export');});
const exportRecord=await page.evaluate(async()=>{const bank=await PhysicsBankWorkspace.readForPractice('ninth-bank');return bank.events.find(e=>e.kind==='practice-word-export');});
assert.equal(exportRecord.source,'ai');assert.equal(exportRecord.exam.id,'now');assert.equal(exportRecord.scoreWorkspaceId,'eighth-score');
assert.equal(exportRecord.items.length,2);assert.equal(exportRecord.recipients.length,2);assert.deepEqual(exportRecord.recipients.map(p=>p.itemIds),[['a','b'],['a','b']]);assert.equal(await page.locator('[data-q-review],[data-item-review],[data-review-panel]').count(),0);assert.equal(await page.locator('.feedback-slot:not([hidden]) .feedback').count(),2);assert(await paper.textContent().then(t=>t.includes('学生反馈表')&&t.includes('核对后：')));assert.equal(calls,before);await page.locator('[data-close]').click();await page.locator('dialog').waitFor({state:'detached'});await page.evaluate(()=>AiPracticeUI.start());assert.equal(calls,before,'reopen must use saved results even with a live API key');assert(await page.locator('[data-run]').isDisabled());assert(await page.locator('[data-results]').textContent().then(t=>t.includes('STEM_END_a')));const report=await page.evaluate(()=>AiPracticeUI.reasonReport());assert.equal(report.students.length,2);assert.equal(report.students[0].items[0].reason,'巩固');assert.equal(report.students[0].targets.parts[0].taskContext.task,'INTERNAL_BROWSER_TASK');assert.equal(report.teacherReviews[0].feedback[0].reasons.length,2);assert(report.teacherReviews[0].originalQuestion.images.length);assert.equal(report.students[0].teacherFeedback[0].verdict,'unsuitable');assert(JSON.stringify(report).includes('[已隐藏]：建议同技能'));assert(!JSON.stringify(report).includes('Test A'));assert(!JSON.stringify(report).includes('MOCK-KEY'));await page.locator('[data-close]').click();await page.locator('dialog').waitFor({state:'detached'});await page.evaluate(()=>{document.querySelector('[data-ai-student="1"]').checked=false;return AiPracticeUI.start()});assert.equal(calls,before,'subset selection also reuses saved results');assert(await page.locator('[data-run]').isDisabled());await page.locator('[data-close]').click();await page.locator('dialog').waitFor({state:'detached'});await page.evaluate(()=>{DataPool.batches[0].combinedStudentData[0].subjects.物理.subScores.single20.score=2;return AiPracticeUI.start()});assert.equal(calls,before,'stale evidence never triggers automatic regeneration');assert(await page.locator('[data-run]').textContent().then(t=>t.includes('1人')));assert(await page.locator('[data-results]').textContent().then(t=>t.includes('以下保留旧结果')));const guarded=await page.evaluate(async()=>{const saved=mml2omml;window.mml2omml=()=>'<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><m:r><m:t>x<y</m:t></m:r></m:oMath>';try{await PhysicsWordExport.createDocx({plans:[{student:{name:'Test',className:'01'},items:[{id:'guard',q:{},stem:String.raw`比较 \(x<y\)`,answer:'answer',images:[],answerImages:[]}]}],feedback:false});return 'not-guarded'}catch(e){return e.code}finally{window.mml2omml=saved}});assert.equal(guarded,'docx_xml','invalid formula XML must fail before download');
// Real dialog with synthetic paper, two classes and a mocked provider.
await page.locator('[data-close]').click();
await page.locator('dialog').waitFor({state:'detached'});
await page.setViewportSize({width:1280,height:850});
await page.evaluate(async()=>{
 const b=DataPool.batches[1];b.questionConceptMap={};b.aiPracticeTasks=[];
 b.combinedStudentData[1].class='02';
 localStorage.removeItem('scorePracticeOrder');
 window.extractCompleteQuestionTextFromPdf=()=>({text:'20. 物体在水平拉力作用下前进，求拉力做的功。'});
 window.notebookReviewStatus=()=>false;
 window.qkQuestionNo=(subject,title,header)=>subject+'/'+(header?'20':title);
 window.persistBatches=async()=>!window.failStorage;
 document.querySelector('[data-ai-student="1"]').checked=true;
 AiPracticeUI.prepare({batchId:'now',subject:'物理',itemName:'single20',scoreHeader:'物理_20（3分）'},
   [{name:'Test A',className:'01'},{name:'Test B',className:'02'}]);
 await AiPracticeUI.start();
});
assert.equal(annotations,0);
assert.match(await page.locator('[data-scope]').innerText(),/仅本次成绩.*自动补标/);
const runDialog=async()=>{
 await page.locator('[data-run]').click();
 await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.startsWith('已生成 ')&&document.querySelector('[data-cancel]').disabled);
};
await page.evaluate(()=>{window.failStorage=true;});
await runDialog();
assert.equal(annotations,1);
assert.deepEqual(await page.evaluate(()=>DataPool.batches[1].questionConceptMap),{});
await page.evaluate(()=>{window.failStorage=false;window.extractCompleteQuestionTextFromPdf=()=>({text:'如图所示，求功。'});});
await runDialog();
assert.equal(annotations,1,'no paid requests for missing essential image');
await page.evaluate(()=>{window.notebookReviewStatus=()=>true;});
mutateDuringRequest=true;
await runDialog();
assert.equal(annotations,2);
assert.equal(await page.evaluate(()=>DataPool.batches[1].questionConceptMap['物理/20'].source),'teacher');
await page.evaluate(()=>{DataPool.batches[1].questionConceptMap={};});
mutateDuringRequest=false;
await runDialog();
assert.equal(annotations,3,'only one request for two students in different classes');
const annotated=await page.evaluate(()=>DataPool.batches[1].questionConceptMap['物理/20']);
assert.equal(annotated.source,'practice_ai');assert.equal(annotated.exam_id,'now');
assert.equal(annotated.parts[0].score_eligible,false);
assert.equal(annotated.parts[0].primary_concept_id,'mech_work');
assert(!JSON.stringify(annotated).includes('MOCK-KEY'));
assert.deepEqual(await page.evaluate(()=>DataPool.batches[1].aiPracticeTasks.at(-1).students.map(s=>s.status)),['ready','ready']);
await page.locator('[data-close]').click();await page.locator('dialog').waitFor({state:'detached'});
await page.evaluate(async()=>{DataPool.batches[1].aiPracticeTasks=[];await AiPracticeUI.start();});
await runDialog();
assert.equal(annotations,3,'a fresh job reuses the persisted annotation');
assert.match(await page.locator('[data-scope]').innerText(),/AI 补标 功/);
await page.locator('[data-close]').click();await page.locator('dialog').waitFor({state:'detached'});
await page.evaluate(async()=>{
 const map=DataPool.batches[1].questionConceptMap;
 map['物理/21']={...map['物理/20'],question_no:'物理/21',item_name:'21',annotated_at:new Date(Date.now()+1000).toISOString()};
 await AiPracticeUI.start();
});
assert(await page.locator('[data-run]').isDisabled(),'later annotations of other items do not invalidate saved work');
console.log('PASS automatic mapping: rollback, teacher priority, image guard, cross-class reuse and current-only diagnosis');
{
// Exercise the live dialog, IndexedDB, local provider contract and real DOCX path.
let generated=0,checks=0,scenario='partial',checkedImage;
const step='判断力方向上的距离并求功';
await page.route('http://localhost:5500/ai/chat',async route=>{
 const messages=route.request().postDataJSON().messages,p=JSON.parse(messages[1].content[0].text);
 const reply=data=>route.fulfill({json:{content:JSON.stringify(data)}});
 if(p.task==='adapt_exam'){
  generated++;
  assert(!/Test A|Test B|studentEvidence|studentAnswer|source.pdf|className|MOCK-KEY/.test(JSON.stringify(messages)));
  assert.equal(p.requiredStep,step);
  if(scenario==='picture'){
   assert(p.requireFigure&&!p.figureCatalog&&!p.result_schema.figure);
   return reply({status:'ok',difficulty:'普通',conceptId:'mech_work',minutes:3,needsFigure:true,
    requiredStep:step,preserved:'沿力方向移动',changed:'调整拉力和距离',
    type:'分段推理题',options:[],stem:'如图，救援车沿直线水平拖动雪橇，拉力沿运动方向。两段记录见表。【表格】第二段中拉力做了多少功？',
    table:[['阶段','拉力/N','路程/m'],['第一段',15,9],['第二段',17,13]],
    answer:'221 J',explanation:'第二段拉力做功 W = 17 N × 13 m = 221 J。',
    figureBrief:'画雪橇和向右的水平拉力，标 F',solutionBrief:'补画移动方向'});
  }
  return reply({status:'ok',type:'计算题',difficulty:'普通',conceptId:'mech_work',stem:'用 30 N 的水平拉力使木箱沿拉力方向移动 4 m，求拉力做的功。',
   options:[],answer:'120 J',explanation:'W=Fs=30 N×4 m=120 J',needsFigure:false,minutes:3,
   requiredStep:step,preserved:'先判断沿力方向的距离',changed:'把小车改为木箱，并改变数据'});
 }
 if(p.task==='draw_exam_variant'){
  assert(p.exercise.stem.includes('救援车')&&!p.original&&!p.exercise.answer);
  if(!p.correction)return reply({student:[['unknown',1]]});
  return reply({student:[['path',[[150,125],[300,125],[330,95]]],['line',70,130,540,130],['arrow',330,95,480,95],['text',420,70,'F']],
    solution:[['arrow',150,200,330,200],['text',240,230,'移动方向']]});
 }
 if(p.task==='verify_exam_variant'){
  checks++;
  if(scenario==='picture'){
   assert.equal(messages[1].content.length,2);
   checkedImage=messages[1].content[1].image_url.url;
   assert(checkedImage.startsWith('data:image/png;base64,'));
   assert(p.exercise.stem.includes('第二段 | 17 | 13')&&!/221|移动方向|explanation|solution/.test(JSON.stringify(p)));
   return reply({wellPosed:true,requiresStep:true,inScope:true,appropriate:true,answer:'221 J',minutes:3,basis:'拉力乘以沿拉力方向的距离'});
  }
  assert(!/120|explanation|reference_answer/.test(JSON.stringify(messages)));
  return reply({wellPosed:true,requiresStep:scenario!=='bad',inScope:true,appropriate:true,answer:'120 J',minutes:3,basis:'根据拉力和沿力方向的距离计算功'});
 }
 if(!p.candidates)return reply({goal:'计算力做的功',requiredStep:step,startingPoint:'same_skill',evidenceKeys:['E1'],basis:['本次考试原题'],avoidDemands:[]});
 const items=[{id:p.candidates[0].id,reason:'辨析做功条件',minutes:3,
  suitability:{relation:'same_skill',completeness:'complete',answerConsistency:'consistent',fitsStartingPoint:true,solutionSteps:['辨析做功条件'],prerequisites:['功'],basis:['题干']}}];
 return reply({goal:'计算力做的功',summary:'验证是否能选择沿力方向的距离',reason:'依据本次原题',evidenceKeys:['E1'],items:scenario==='none'?[]:items,unmetNeeds:scenario==='enough'?[]:[step]});
});
async function reopen(clear=true){
 await page.locator('[data-close]').click();
 await page.locator('dialog').waitFor({state:'detached'});
 await page.evaluate(async clear=>{
  if(clear)DataPool.batches[1].aiPracticeTasks=[];
  delete DataPool.batches[1].questionConceptMap["物理/21"];
  window.extractCompleteQuestionTextFromPdf=()=>({text:'水平推力为 20 N，小车沿力方向移动 5 m，求推力所做的功。'});
  window.notebookReviewStatus=()=>false;
  await AiPracticeUI.start();
 },clear);
}
const record=()=>page.evaluate(()=>DataPool.batches[1].aiPracticeTasks.at(-1).students[0]);
await reopen();await runDialog();
assert.equal((await record()).status,'ready',JSON.stringify((await record()).error));
assert.equal((await record()).plan.items.length,2);
assert.equal(generated,1);assert.equal(checks,1);
assert((await page.locator('[data-results]').innerText()).includes(step));
assert.match(await page.locator('[data-results]').innerText(),/AI 改编题/);
await page.locator('[data-preview]').click();
await page.waitForFunction(()=>document.querySelector('[data-print-preview]').textContent.includes('木箱'));
await page.locator('[data-review-view]').click();
const [download]=await Promise.all([page.waitForEvent('download'),page.locator('[data-export]').click()]);
const xml=await (await require('../jszip.min.js').loadAsync(fs.readFileSync(await download.path()))).file('word/document.xml').async('string');
assert(xml.includes('木箱')&&xml.includes('120')&&!/改编依据|学生需完成|AI 改编题|判断力方向上的距离并求功/.test(xml));
await reopen(false);assert.equal(generated,1);assert(await page.locator('[data-run]').isHidden());
const report=await page.evaluate(()=>AiPracticeUI.reasonReport());
assert(report.students[0].items.some(it=>it.adaptation?.requiredStep===step&&it.question.stem.includes('木箱')));
scenario='enough';await reopen();await runDialog();assert.equal((await record()).plan.items.length,1);assert.equal(generated,1);
scenario='bad';await reopen();await runDialog();assert.equal((await record()).plan.items.length,1);
assert((await record()).variantWarning.includes('独立复核'));assert.equal(checks,5);
scenario='none';await reopen();
const beforeBankOnly=generated;
await page.locator('[data-strategy]').selectOption('bank');await runDialog();
assert.equal((await record()).status,'error');assert.equal(generated,beforeBankOnly);
await page.locator('[data-strategy]').selectOption('auto');await runDialog();assert.equal((await record()).plan.items.length,1);
assert.equal((await record()).plan.items[0].adaptation.requiredStep,step);
await page.evaluate(async()=>{
 const db=await new Promise(resolve=>{const r=indexedDB.open('PhysicsTrainingBankV1_ninth-bank');r.onsuccess=()=>resolve(r.result);});
 await new Promise(resolve=>{const tx=db.transaction('questions','readwrite');tx.objectStore('questions').clear();tx.oncomplete=resolve;});db.close();
});
await reopen();await runDialog();
assert.equal((await record()).status,'ready',(await record()).error);
assert.equal((await record()).searchAttempts.length,0);
assert.equal((await page.evaluate(async()=>(await PhysicsBankWorkspace.readForPractice('ninth-bank')).questions.length)),0);
await page.locator('[data-promote]').click();
await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('已加入本任务'));
const approved=await page.evaluate(async()=>(await PhysicsBankWorkspace.readForPractice('ninth-bank')).questions);
assert.equal(approved.length,1);assert.equal(approved[0].review,'approved');assert(!/Test A|Test B|MOCK-KEY/.test(JSON.stringify(approved)));
const beforeDirect=generated;
await page.locator('[data-strategy]').selectOption('adapt');
await page.locator('[data-upgrade-current]').click();
await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('已保留旧推荐'));
assert.equal((await record()).status,'ready');assert.equal(generated,beforeDirect+2);
assert.equal((await record()).plan.items[0].id,approved[0].id);
scenario='picture';await reopen();
assert.equal(await page.locator('.ai-practice-dialog a[href*="physics-figures.html"]').count(),0);
await page.locator('[data-strategy]').selectOption('figure');await runDialog();
const illustrated=await record();assert.equal(illustrated.status,'ready',illustrated.error);
assert.equal(illustrated.searchAttempts.length,0);
const fig=illustrated.variantQuestion;
assert.equal(fig.type,'分段推理题');assert.equal(illustrated.variantRecord.figureAttempts,2);
assert(fig.answer.includes('221 J')&&fig.stem.includes('雪橇'));
assert.equal(await page.locator('[data-results] .physics-data-table').count(),1);
assert.equal(fig.images[0].data,checkedImage);assert.notEqual(checkedImage,fig.answerImages[0].data);
await page.locator('[data-preview]').click();
await page.waitForFunction(()=>document.querySelector('[data-print-preview] [data-side="back"] img'));
for(const [face,src] of [['front',checkedImage],['back',fig.answerImages[0].data]]){
 assert.equal(await page.locator('[data-print-preview] [data-side="'+face+'"] img').first().getAttribute('src'),src);
}
await page.locator('[data-review-view]').click();
const [withFigures]=await Promise.all([page.waitForEvent('download'),page.locator('[data-export]').click()]);
const z=await require('../jszip.min.js').loadAsync(fs.readFileSync(await withFigures.path()));
const printed=await z.file('word/document.xml').async('string');
assert([...printed.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].some(t=>t[0].includes('第二段')&&t[0].includes('17')&&t[0].includes('13')));
const media=z.file(/word\/media\/.+png/);
assert.equal(await media[0].async('base64'),checkedImage.split(',')[1]);
assert.equal(await media[1].async('base64'),fig.answerImages[0].data.split(',')[1]);
await reopen(false);assert.equal((await record()).variantQuestion.images[0].data,checkedImage);
await page.locator('[data-promote]').click();
await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('已加入本任务'));
const savedFig=await page.evaluate(async id=>(await PhysicsBankWorkspace.readForPractice('ninth-bank')).questions.find(q=>q.id===id),fig.id);
assert.equal(savedFig.answerImages[0].data,fig.answerImages[0].data);
console.log('PASS illustrated adaptation, student-only verification, two-sided preview, DOCX, history and bank');
// Simulate the model stages independently, with no access to a real provider.
let scene='insulation',draftCalls=0,verifyCalls=0,studentOnly;
await page.route('http://localhost:5500/ai/chat',async route=>{
 const {messages}=route.request().postDataJSON(),parts=messages[1].content;
 const p=JSON.parse(parts[0].text);
 const send=content=>route.fulfill({json:{content}});
 assert(!JSON.stringify(messages).includes('SENSITIVE_RESPONSE'));
 if(p.task==='adapt_exam'){
  draftCalls++;
  assert((scene==='broken'||p.requireFigure)&&!p.figureCatalog);
  if(scene==='broken'||(scene==='insulation'&&!p.formatCorrection))return send('{"status":"ok","reason":"SENSITIVE_RESPONSE');
  if(scene==='insulation')assert(p.formatCorrection);
  const jar=scene==='vacuum';
  return send(JSON.stringify({status:'ok',conceptId:'sound',difficulty:'普通',minutes:3,needsFigure:true,
   type:'实验论证题',options:[],requiredStep:p.requiredStep,preserved:'观察实验条件与现象',changed:'改变实验情境或数据',
   stem:jar?'如图，实验室的两层玻璃之间逐渐抽气。忽略其他传播途径，抽成真空时能否继续通过夹层传声？请解释。':
    '同一蜂鸣器分别用相同厚度的三种材料包裹，其他条件不变。图中给出同一同学从远处走近时刚听见声音的距离。哪种材料隔音最好？请说明理由。',
   figureBrief:jar?'双层玻璃夹层抽气':'距离依次为 13.7、7.9、5.1 m，标出材料代号',
   answer:jar?'不能传播声音':'丙',explanation:jar?'真空不能传声':'丙的 5.1 m 最短，需要靠得最近才能听到'}));
 }
 if(p.task==='draw_exam_variant'){
  if(scene==='vacuum')return send(JSON.stringify({tool:{kind:'vacuum',scene:'双层玻璃'}}));
  return send(JSON.stringify({student:[['line',40,260,550,260],['rect',100,123,50,137],['rect',265,181,50,79],['rect',430,209,50,51],
   ['text',125,98,'甲 13.7 m'],['text',290,157,'乙 7.9 m'],['text',455,185,'丙 5.1 m']],solution:[['arrow',455,285,455,263]]}));
 }
 if(p.task==='compare_variant_answers'){
  assert.equal(p.independent.answer,'不能');assert.equal(p.proposed.answer,'不能传播声音');
  return send(JSON.stringify({equivalent:true,basis:'均说明没有介质不能传声'}));
 }
 assert.equal(p.task,'verify_exam_variant');verifyCalls++;
 assert.equal(parts.length,2);assert(!p.exercise.answer&&!p.exercise.explanation&&!p.original);
 if(!p.formatCorrection)studentOnly=parts[1].image_url.url;
 else assert.equal(parts[1].image_url.url,studentOnly);
 if(scene==='brokenCheck'||!p.formatCorrection)return send('{"basis":"SENSITIVE_RESPONSE');
 return send(JSON.stringify({answer:scene==='vacuum'?'不能':'丙',wellPosed:true,requiresStep:true,
  inScope:true,appropriate:true,minutes:3,basis:scene==='vacuum'?'抽气时声音变弱，真空不能传声':'丙的 5.1 m 最短，需要靠得最近才能听到'}));
});
const sound=()=>page.evaluate(async kind=>{
 const step=kind==='vacuum'?'根据抽气现象说明真空不能传声':'根据距离表比较隔音效果并给出理由';
 const record={},ctx={config:{baseUrl:'https://api.deepseek.com',model:'deepseek-flash',vision:true},mode:'figure',record,
  packet:{focus:{itemName:'物理18'},original:{stem:'实验探究材料隔音性能与真空中声音的传播。'},practiceIntent:{goal:step,requiredStep:step}},
  targets:{conceptIds:['sound'],parts:[{conceptId:'sound'}]},bank:[],originals:[],sourceId:'18'};
 try{
  const built=await AiPracticeVariant.generate(ctx),{q}=built;
  const result=AiPracticeVariant.attach(null,built,ctx);
  return {record,answer:q.answer,student:q.images[0].data,teacher:q.answerImages[0]?.data,equivalent:q.adaptation.equivalentAnswer,count:result.plan.items.length};
 }catch(e){return {record,error:e.message,code:e.code};}
},scene);
const table=await sound();
assert.equal(table.count,1,table.error);assert(table.answer.includes('丙')&&table.answer.includes('5.1'));
assert.equal(table.student,studentOnly);assert.notEqual(table.teacher,studentOnly);
assert.deepEqual([draftCalls,verifyCalls],[2,2]);
scene='vacuum';const vacuum=await sound();
assert.equal(vacuum.count,1,vacuum.error);assert(vacuum.answer.includes('不能'));
assert.equal(vacuum.student,studentOnly);assert.equal(vacuum.teacher,undefined);assert(vacuum.answer.includes('不能传播声音')&&vacuum.equivalent);
assert.deepEqual([draftCalls,verifyCalls],[3,4],'verification format retry must keep the original draft');
scene='brokenCheck';const checkFailure=await sound();
assert.equal(checkFailure.code,'variant_check_json');assert.match(checkFailure.error,/独立复核/);
assert.deepEqual([draftCalls,verifyCalls],[4,6]);
scene='broken';
await page.locator('[data-strategy]').selectOption('adapt');
await page.locator('[data-upgrade-current]').click();
await page.waitForFunction(()=>document.querySelector('[data-status]').textContent.includes('改编命题阶段'));
assert.match(await page.locator('[data-status]').innerText(),/已保留旧推荐/);
assert.equal((await record()).variantQuestion.id,fig.id);assert(await page.locator('[data-export]').isEnabled());
assert.deepEqual([draftCalls,verifyCalls],[6,6]);
const log=await page.evaluate(()=>JSON.stringify(AiPracticeDiagnostics.bundle()));
assert(!log.includes('SENSITIVE_RESPONSE')&&log.includes('variant_check_json')&&log.includes('exam_variant_json'));
console.log('PASS sound diagrams, bounded JSON recovery per stage, private diagnostics and retained export');
console.log('PASS bank-first, partial and empty retrieval, isolated verification, shared drafts, failure retention, preview, DOCX, archive and promotion');
}
const graphPage=await browser.newPage(),graphRequests=[],graphErrors=[];graphPage.on('pageerror',e=>graphErrors.push(e.message));const graphFiles=['ai-practice-rules.js','ai-practice-core.js','ai-practice-audit.js','data/knowledge/知识点数据库.json','data/knowledge/关联连线数据库.json','knowledge/关系修正数据库.js'];await graphPage.route('http://localhost:5600/**',async route=>{const file=decodeURIComponent(new URL(route.request().url()).pathname.slice(1));graphRequests.push(file);if(file==='fixture'){await route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><script src="/ai-practice-rules.js"></script><script src="/ai-practice-core.js"></script><script src="/ai-practice-audit.js"></script>'});return;}if(!graphFiles.includes(file)){await route.fulfill({status:404,body:'missing:'+file});return;}await route.fulfill({contentType:file.endsWith('.json')?'application/json':'application/javascript',body:fs.readFileSync(path.join(__dirname,'..',file),'utf8')});});await graphPage.goto('http://localhost:5600/fixture');const loaded=await graphPage.evaluate(async()=>{await AiPracticeAudit.loadGraph();return AiPracticeAudit.knowledgeContext(['therm_升华与凝华'])});assert.equal(loaded.status,'available','production lazy graph JSON + runtime patch loader: '+JSON.stringify({graphRequests,graphErrors}));assert(loaded.nodes.some(n=>n.id==='therm_temperature'));assert(loaded.nodes.some(n=>n.id==='therm_物态变化中的能量转化'));await graphPage.close();assert.deepEqual(errors,[]);console.log('PASS Chromium: wrapper/citation handling, input-echo repair, actual wheel/keyboard scrolling, fixed controls, responsive preview, saved/cohort reuse without calls, stale result retention and anonymous selection reasons');}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});

