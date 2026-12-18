/* One-button multi-student practice flow. No source sheets or identity are sent to the model. */
(function(root){
'use strict';
const C=root.AiPracticeCore,A=root.AiPracticeAudit,R=C.rules,esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let context=null,dialog=null,job=null,bankName='',bank=[],events=[],catalog=[],running=false,exporting=false,controller=null,config={...C.defaults,apiKey:''},downloadUrl=null,activeIndex=0,activeView='review',previewSerial=0;const imageCache=new Map();let sourceSerial=0;
const $=s=>dialog?.querySelector(s),batch=()=>DataPool.batches.find(b=>b.id===job?.trigger.batchId);
const variants=root.AiPracticeVariant;
function pool(r){
 return r.variantQuestion?[r.variantQuestion,...bank]:bank;
}
function taskPool(){
 return [...job.students.map(r=>r.variantQuestion).filter(Boolean),...bank];
}
function prepare(trigger,people){context={trigger,people:people.map((x,i)=>({name:x.name,className:x.className,alias:'S'+(i+1)}))};}
function order(){if(DataPool.batches.length===1)return [DataPool.batches[0].id];try{return JSON.parse(AppCore.storage.workspaceLocalGet('scorePracticeOrder')||'null')}catch{return null}}
function questionKey(t){
 return typeof qkQuestionNo==='function'?qkQuestionNo(t.subject,t.itemName,t.scoreHeader):t.subject+'/'+t.itemName;
}
function tags(b,subject,name){
 const info=getCanonicalQuestionRefInfo(name),out=[],scopeIds=root.ScoreUnitRelations?.targets(b,subject,name)||[];
 const exactKey=questionKey({subject,itemName:name});
 for(const [key,value]of Object.entries(b.questionConceptMap||{})){
  if(!value||!key.startsWith(subject+'/'))continue;
  const title=key.slice(subject.length+1),q=getCanonicalQuestionRefInfo(title);
  if(value.source==='practice_ai'){
   // Never use the tag of a sibling or an aggregate as a standalone scored subpart.
   if(name!==value.item_name&&!helpers.same(name,value.item_name))continue;
  }else if(info.kind==='unknown'||info.kind==='major-list'){
   if(key!==exactKey&&!(info.majors?.length&&C.hash(info.majors)===C.hash(q.majors)))continue;
  }else if(info.major!=null&&q.major!==info.major||scopeIds.length&&!scopeIds.includes(String(q.major)))continue;
  for(const p of qkNormalizeMappingParts(value,key,b.id)){
   if(value.source!=='practice_ai'&&info.isSubQuestion&&!helpers.same(name,title)&&
     !(p.score_header&&helpers.same(name,p.score_header)))continue;
   const taskContext=R.taskContext(p.task_context);
   out.push({conceptId:p.primary_concept_id,relatedIds:p.related_concept_ids,assessmentIds:p.assessment_ids,
    scoreEligible:p.score_eligible,confidence:p.confidence,part:p.part_label,...(taskContext?{taskContext}:{})});
  }
 }
 return out;
}
const helpers={tags,majors:(b,s,n)=>root.ScoreUnitRelations?.targets(b,s,n)||[],same:(a,b)=>{const x=getCanonicalQuestionRefInfo(a),y=getCanonicalQuestionRefInfo(b);return x.kind!=='unknown'&&C.hash([x.major,x.minors,x.majors])===C.hash([y.major,y.minors,y.majors]);}};
function fullMark(){return Number(expandSubjectFullMarks(getSubjectFullMarksFromInputs())[job.trigger.subject])||null;}
// Adding a label to another question should not make an already paid exercise unexportable.
// Reconstruct only the annotation layer for reuse checks. Score, manual and paper edits still invalidate.
function atGeneration(b,at){
 if(!at||!b.questionConceptMap)return b;
 const map={...b.questionConceptMap};
 for(const [key,v] of Object.entries(map)){
  if(v?.source!=='practice_ai'||!(v.annotated_at>at))continue;
  if(b.id===job.trigger.batchId&&key===questionKey(job.trigger))continue;
  if(v.previous_mapping)map[key]=v.previous_mapping;
  else delete map[key];
 }
 return {...b,questionConceptMap:map};
}
function packet(person,at){
 const ids=order(),useHistory=C.validOrder(ids,DataPool.batches),t=job.trigger;
 const batches=(useHistory?DataPool.batches:[batch()]).map(b=>atGeneration(b,at));
 const p=C.evidence(batches,useHistory?ids:[t.batchId],t,person,fullMark(),helpers);
 const original=extractCompleteQuestionTextFromPdf(batch(),t.subject,t.itemName);
 p.original={questionNo:getErrorMajorKey(t.itemName),questionNos:p.focus.paperMajors,stem:original.text||'',
  sourceFile:original.fileName||batch().notebookCropReviews?.[JSON.stringify([t.subject,String(p.focus.paperMajors[0])])]?.fileName||''};
 p.flowVersion=2;
 p.catalogRevision=C.hash(catalog.map(c=>({id:c.concept_id,name:c.name,description:c.description})));
 p.sourceRevision=C.hash(batches.filter(b=>p.exams.some(e=>e.batchId===b.id)).map(b=>({
  id:b.id,mappings:b.questionConceptMap,reviews:b.notebookCropReviews,
  pdfs:(b.uploadedPdfs||[]).map(p=>({id:p.id,fileName:p.fileName,markdown:p.markdown}))
 })));
 p.knowledgeContext=A.knowledgeContext(p.focus.tags.flatMap(t=>[t.conceptId,...(t.relatedIds||[])]).map(id=>resolveConcept(id)||id));
 return p;
}
async function readBank(id=job?.bankWorkspaceId){
 const origin=job;
 const source=await root.PhysicsBankWorkspace.readForPractice(id);
 if(job!==origin)throw Error('推荐任务已切换，请重试。');
 const scoreWorkspaceId=root.AppCore?.storage.workspaceId?.()||null;
 bank=source.questions;
 events=source.events.filter(event=>(event.scoreWorkspaceId??null)===scoreWorkspaceId);
 bankName=source.name;
 if(job)job.bankWorkspaceId=source.id;
 const live=typeof qkAnnotationCatalog==='function'?qkAnnotationCatalog():root.PhysicsConceptAssessment?.getCatalog?.().concepts;if(live?.length)catalog=live;else{const r=await fetch('data/knowledge/exam-annotation-catalog.json');if(!r.ok)throw Error('知识点目录无法读取');catalog=(await r.json()).concepts||[];}bank.forEach(q=>{const ids=!q.knowledgeMappingV1&&!q.tags?.length?(q.concept_ids||[]):[];root.PhysicsConceptAssessment?.annotate(q);if(ids.length)q.concept_ids=[...new Set([...q.concept_ids,...ids])];});await A.loadGraph();
}
async function save(){job.updatedAt=new Date().toISOString();const b=batch();if(!b)throw Error('考试批次已被删除');b.aiPracticeTasks=b.aiPracticeTasks||[];const i=b.aiPracticeTasks.findIndex(t=>t.id===job.id);if(i<0)b.aiPracticeTasks.push(job);else b.aiPracticeTasks[i]=job;if(!await persistBatches())throw Error('推荐任务保存失败，请保留窗口并重试');}
function tell(s,error=false){const el=$('[data-status]');if(el){el.textContent=s;el.style.color=error?'#b91c1c':'#334155';}}
function loadConfig(){
 try{
  const stored=C.settings(JSON.parse(localStorage.getItem('practiceAiConfig')||'{}'));
  const same=new URL(config.baseUrl).origin===new URL(stored.baseUrl).origin;
  config={...stored,apiKey:same?config.apiKey:''};
 }catch{config={...C.defaults,apiKey:''};}
}
function presetFields(){const custom=$('[data-preset]').value==='custom';$('[data-default-config]').hidden=$('[data-preset]').value==='deepseek';$('[data-import-config]').hidden=!custom;for(const name of ['base','model','vision'])$('[data-'+name+']').closest('label').hidden=!custom;}
function syncPreset(){if($('[data-preset]'))$('[data-preset]').value=C.presetId({baseUrl:$('[data-base]').value.trim(),model:$('[data-model]').value.trim(),vision:$('[data-vision]').checked});presetFields();}
function applyPreset(id){if(running)return;const p=C.presets[id];if(!p){presetFields();return;}let sameHost=false;try{sameHost=new URL($('[data-base]').value).origin===new URL(p.baseUrl).origin;}catch{}const key=sameHost?$('[data-key]').value:'';config=C.settings({baseUrl:p.baseUrl,model:p.model,vision:p.vision,apiKey:key});$('[data-base]').value=p.baseUrl;$('[data-model]').value=p.model;$('[data-vision]').checked=p.vision;$('[data-key]').value=key;localStorage.setItem('practiceAiConfig',JSON.stringify({baseUrl:p.baseUrl,model:p.model,vision:p.vision}));syncPreset();tell('已填入 '+p.label+' 官方 API 配置；填写该平台密钥后可测试或生成。切换本身不调用 API，也不重新生成已有结果。');}
function readConfig(){if(!$('[data-key]').value.trim()){$('[data-settings]').open=true;$('[data-key]').focus();}config=C.settings({baseUrl:$('[data-base]').value.trim(),model:$('[data-model]').value.trim(),apiKey:$('[data-key]').value.trim(),vision:$('[data-vision]').checked});$('[data-model]').value=config.model;const u=new URL(config.baseUrl);if(u.username||u.password||u.search||u.hash||!['https:','http:'].includes(u.protocol))throw Error('API 地址格式无效');if(!config.model||!config.apiKey)throw Error('请填写模型和 API 密钥');localStorage.setItem('practiceAiConfig',JSON.stringify({baseUrl:config.baseUrl,model:config.model,vision:config.vision}));root.PracticeAPI?.remember(config);
 if(root.PracticeAPI&&!['local','semantic'].includes(localStorage.getItem('physics-practice:mode')||'local'))localStorage.setItem('physics-practice:mode',C.presetId(config));
 return config;}
const personKey=p=>JSON.stringify([String(p.name||'').normalize('NFKC').trim(),String(p.className||'').normalize('NFKC').trim().replace(/^0+(?=\d)/,'').replace(/班$/,'')]);
const sameTrigger=t=>t?.batchId===job.trigger.batchId&&t.subject===job.trigger.subject&&t.itemName===job.trigger.itemName;
function staleReason(r){if(r.requestedEvidenceUpgrade)return 'evidence_upgrade_requested';if(!r.plan?.items?.length||!r.diagnosis)return 'missing_result';try{
 const current=packet(r.person,r.generatedAt);
 if(A.fingerprint(current,r)!==r.fingerprint){
  // Older packets advertised 2–3 even though the selection policy already applied 1–2.
  const prior={...current,limits:{maxQuestions:3,targetMinutes:10,minQuestions:2}};
  if(A.fingerprint(prior,r)!==r.fingerprint)return 'evidence_changed';
 }
}catch{return 'evidence_unavailable';}if(!r.plan.items.every(i=>pool(r).some(q=>q.id===i.id&&(q.revision||1)===i.revision&&C.signature(q)===i.contentHash)))return 'question_changed';return '';}
function refreshSaved(r){const reason=staleReason(r);if(r.plan?.items?.length){r.status=reason?'stale':'ready';r.staleReason=reason;}return reason;}
function restoreSelected(){const tasks=(batch()?.aiPracticeTasks||[]).filter(t=>sameTrigger(t.trigger)&&(t.bankWorkspaceId??null)===job.bankWorkspaceId).slice().sort((a,b)=>String(b.updatedAt||b.createdAt||'').localeCompare(String(a.updatedAt||a.createdAt||''))),chosen=job.students.map(({person})=>{const rows=tasks.flatMap(t=>(t.students||[]).filter(r=>personKey(r.person)===personKey(person)).map(r=>({t,r})));return rows.find(x=>!staleReason({...x.r,person}))||rows.find(x=>x.r.plan?.items?.length)||rows[0];});
 const exact=chosen[0]?.t;if(exact&&exact.students.length===job.students.length&&chosen.every(x=>x?.t===exact)){job=exact;}else{job.students=job.students.map((entry,i)=>{const found=chosen[i];if(!found)return entry;job.auditAssets={...job.auditAssets,...found.t.auditAssets};for(const [id,signature]of Object.entries(found.t.reviewApprovals||{}))if(bank.some(q=>q.id===id&&C.signature(q)===signature))job.reviewApprovals[id]=signature;return {...JSON.parse(JSON.stringify(found.r)),person:entry.person,reusedFromTaskId:found.t.id};});}
 for(const [i,r]of job.students.entries()){const reason=refreshSaved(r);if(r.status==='running'){r.status='error';r.error='上次生成已中断，可手动重试';}root.AiPracticeDiagnostics?.record({stage:'reuse',taskId:job.id,alias:'S'+(i+1),outcome:reason?(r.plan?'stale':'missing'):'reused',errorCode:reason||undefined},config);}
}
function reasonReport(extras={}){const frozen=A.frozenReport(job),report=frozen&&!frozen.currentStateChangedSinceWord?frozen:A.report(job,taskPool(),extras);if(frozen?.currentStateChangedSinceWord)report.previousWordExport={...frozen.exportManifest,matchesCurrent:false};const secrets=[config.apiKey,...job.students.map(r=>r.person.name)].filter(Boolean),scrub=v=>typeof v==='string'?secrets.reduce((s,secret)=>s.split(secret).join('[已隐藏]'),v):Array.isArray(v)?v.map(scrub):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,value])=>[k,scrub(value)])):v;return scrub(report);}
async function downloadReasons(){if(running)throw Error('请等待当前生成结束后导出依据');const origin=job;tell('正在整理完整选题依据，不调用 AI…');await readBank();if(job!==origin)throw Error('任务已切换，请重新导出');const extras={};for(const [i,r]of job.students.entries()){if(!r.plan)continue;try{const p=packet(r.person,r.generatedAt);extras[i]={packet:p,images:[]};try{extras[i].images=await originalImages(p);extras[i].imageStatus='available';}catch{extras[i].imageStatus='unavailable';}}catch{extras[i]={imageStatus:'evidence_unavailable'};}if(job!==origin)throw Error('任务已切换，请重新导出');}const blob=new Blob([JSON.stringify(reasonReport(extras),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='AI选题依据_'+job.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);tell('已导出完整选题依据：含匿名证据、题目、规则与检查结果；若已有Word导出则对应最近一次Word快照，后续变化单独标明。不调用AI。');}
function renderOrder(){const ids=order(),valid=C.validOrder(ids,DataPool.batches),rows=(valid?ids:[...(Array.isArray(ids)?ids.filter(id=>DataPool.batches.some(b=>b.id===id)):[]),...DataPool.batches.map(b=>b.id).filter(id=>!Array.isArray(ids)||!ids.includes(id))]).map(id=>DataPool.batches.find(b=>b.id===id));$('[data-order-list]').innerHTML=rows.map((b,i)=>'<li data-batch="'+esc(b.id)+'">'+esc(b.label)+' <button data-move="-1" '+(!i?'disabled':'')+'>↑</button><button data-move="1" '+(i===rows.length-1?'disabled':'')+'>↓</button></li>').join('');$('[data-order-state]').textContent=valid?'已启用历次成绩':'未排序，暂只用本次成绩';}
function openDialog(){loadConfig();dialog=document.createElement('dialog');dialog.className='ai-practice-dialog';dialog.setAttribute('aria-label','AI推荐练习');dialog.innerHTML=`<style>.ai-practice-dialog{width:min(1150px,95vw);max-height:94vh;border:1px solid #cbd5e1;border-radius:12px;padding:20px;color:#1e293b;background:#f8fafc}.ai-practice-dialog::backdrop{background:#0007}.ai-practice-dialog button{padding:7px 12px;border:1px solid #cbd5e1;border-radius:6px;background:white;cursor:pointer}.ai-practice-dialog button:disabled{opacity:.5;cursor:default}.ai-practice-dialog input{padding:7px;border:1px solid #cbd5e1;border-radius:5px;max-width:100%}.ai-practice-dialog .ai-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:12px 0}.ai-practice-dialog .ai-result{background:white;padding:14px;border:1px solid #e2e8f0;border-radius:8px;margin:12px 0}.ai-practice-dialog select{max-width:100%;padding:5px}.ai-practice-dialog pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;max-height:280px;overflow:auto}.ai-practice-dialog .ai-primary{background:#1e3a5f;color:white}.ai-practice-dialog summary{cursor:pointer;padding:6px 0}.ai-practice-dialog [data-results] img{max-height:180px;max-width:100%}.ai-practice-dialog{position:fixed;inset:2vh 0;margin:0 auto;padding:0;box-sizing:border-box;width:min(1280px,97vw);height:96vh;max-height:96vh;overflow:hidden}.ai-practice-dialog[open]{display:flex;flex-direction:column}.ai-practice-dialog .ai-dialog-body{flex:1 1 0;min-height:0;overflow:auto;overscroll-behavior:contain}.ai-practice-dialog .ai-toolbar{flex:none;position:relative;z-index:5;padding:10px 18px;background:#f8fafc;border-bottom:1px solid #dbe3ee}.ai-practice-dialog .ai-toolbar h2{margin:0}.ai-practice-dialog .ai-toolbar .ai-row{margin:5px 0}.ai-practice-dialog .ai-close{color:#b91c1c;border-color:#f0b7b7;font-weight:bold}.ai-practice-dialog .ai-workspace{display:grid;grid-template-columns:190px minmax(0,1fr);gap:14px;padding:0 18px 18px;align-items:stretch;height:calc(92vh - 190px);min-height:320px;box-sizing:border-box}.ai-practice-dialog .ai-students{position:static;min-height:0;max-height:100%;align-content:start;overflow:auto;display:grid;gap:6px}.ai-practice-dialog .ai-students button{text-align:left;padding:10px}.ai-practice-dialog .ai-students button[aria-current=true]{background:#e7effb;border-color:#4f78b7;color:#173b69}.ai-practice-dialog .ai-content{min-width:0;min-height:0;display:flex;flex-direction:column;height:100%}.ai-practice-dialog [data-results]{flex:1 1 0;min-height:0;overflow:auto;overscroll-behavior:contain}.ai-practice-dialog .ai-question{padding:14px;background:white;border:1px solid #d8e2ef;border-radius:8px;margin:12px 0}.ai-practice-dialog .ai-question-body{line-height:1.7;overflow-wrap:anywhere}.ai-practice-dialog .ai-question img{max-width:100%;height:auto;max-height:none}.ai-practice-dialog .ai-answer{margin-top:10px;padding:10px;background:#f1f6fc;border-radius:6px}.ai-practice-dialog .ai-q-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding-top:10px}.ai-practice-dialog .ai-q-actions select{width:min(480px,100%)}.ai-practice-dialog [data-print-preview]{flex:1 1 0;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;background:#e8edf3;border-radius:8px}.ai-practice-dialog [data-print-preview] .sheet{margin:12px auto;box-shadow:0 2px 8px #0002}.ai-practice-dialog .ai-preview-note{padding:12px;color:#344b68;background:#eef5ff;position:sticky;left:0}.ai-practice-dialog .ai-status{margin:10px 18px}.ai-practice-dialog .ai-more{margin:0 18px 10px}.ai-practice-dialog .ai-content{scroll-margin-top:140px}.ai-practice-dialog .ai-settings{margin:8px 18px}.ai-practice-dialog .ai-original{background:#eef5ff;border:1px solid #b7cbe6;border-radius:8px;padding:12px;margin:8px 0}.ai-practice-dialog .ai-original img{display:block;max-width:100%;height:auto;max-height:none!important;margin:10px 0}.ai-practice-dialog .ai-focus{padding:8px;border-left:4px solid #4779bd;background:white}.ai-practice-dialog .ai-feedback{padding:10px;background:#f8fafc;border:1px solid #dbe3ee;border-radius:8px;margin:10px 0}.ai-practice-dialog .ai-feedback textarea{width:100%;box-sizing:border-box;min-height:55px;padding:8px;border:1px solid #cbd5e1;border-radius:6px}.ai-practice-dialog .ai-feedback label{display:inline-flex;align-items:center;gap:5px;margin:5px 10px 5px 0}.ai-practice-dialog [hidden]{display:none!important}@media(max-width:760px){.ai-practice-dialog .ai-workspace{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}.ai-practice-dialog .ai-students{position:static;display:flex;overflow:auto;max-height:100px}.ai-practice-dialog .ai-students button{flex-shrink:0}.ai-practice-dialog [data-print-preview] .sheet{margin:10px 0}}
 .ai-practice-dialog [hidden]{display:none!important}.ai-workspace.ai-single{grid-template-columns:minmax(0,1fr)}
 .ai-practice-dialog .ai-toolbar{background:#fff;padding:14px 20px 12px}
 .ai-practice-dialog .ai-toolbar .ai-row{margin:0;gap:10px}
 .ai-practice-dialog .ai-toolbar h2{font-size:19px;color:#173852}
 .ai-practice-dialog button{font:inherit;font-size:14px;font-weight:600}
 .ai-practice-dialog button:enabled:hover{border-color:#18789a}
 .ai-practice-dialog .ai-toolbar button{padding:8px 15px}
 .ai-practice-dialog .ai-primary{background:#14664f;color:white;border-color:#14664f}
 .ai-practice-dialog [data-cancel]{color:#a1322b;background:#fff5f3;border-color:#eabbb3}
 .ai-practice-dialog .ai-meta{margin-top:7px;display:flex;gap:12px;align-items:center;font-size:13px;color:#53697c}
 .ai-practice-dialog [data-scope]{overflow-wrap:anywhere;flex:1}
 .ai-practice-dialog [data-progress]{white-space:nowrap;color:#116950}
 .ai-practice-dialog .ai-tools{display:flex;align-items:start;gap:18px;flex-wrap:wrap;padding:9px 20px;background:#fff;border-bottom:1px solid #e0e7ef}
 .ai-practice-dialog .ai-tools>details{margin:0;color:#304f67;font-size:14px}
 .ai-practice-dialog .ai-tools summary{padding:3px 0;font-weight:600}
 .ai-practice-dialog .ai-tools>details[open]{flex:1 1 100%}
 .ai-practice-dialog .ai-tools p{margin:4px 0;color:#567}
 .ai-practice-dialog .ai-status{margin:0 20px;padding:10px 0;line-height:1.55;font-size:14px}
 .ai-practice-dialog .ai-status:empty{display:none}
 .ai-practice-dialog .ai-workspace{height:calc(92vh - 173px);padding:0 20px 16px;gap:16px}
 .ai-practice-dialog .ai-students{padding-top:6px}
 .ai-practice-dialog .ai-students button{display:flex;justify-content:space-between;gap:8px;align-items:center;border:1px solid transparent}
 .ai-practice-dialog .ai-students small{color:#587084;font-weight:400}
 .ai-practice-dialog .ai-students button[aria-current=true]{background:#e6f4ef;border-color:#73b39c;color:#12543f}
 .ai-practice-dialog .ai-students button[aria-current=true] small{color:#14664f}
 .ai-practice-dialog .ai-content>.ai-row{margin:6px 0 10px}
 .ai-practice-dialog [data-current]{flex:1}
 .ai-practice-dialog .ai-original{margin:0 0 10px;background:white;border-color:#dce5ee}
 .ai-practice-dialog .ai-focus{background:#f1f6fa;margin:8px 0}
 .ai-practice-dialog .ai-question:first-child{margin-top:0}
 .ai-practice-dialog .ai-question-body{font-size:16px}
 .ai-practice-dialog .ai-q-actions label{max-width:100%}
 .ai-practice-dialog .ai-q-actions select{max-width:calc(100% - 40px)}
 .ai-practice-dialog .ai-question>.ai-feedback{background:transparent;font-size:13px;margin:6px 0 0;padding:0;border:0;color:#526a7d}
 @media(min-width:761px){.ai-practice-dialog [data-prev],.ai-practice-dialog [data-next]{display:none}}
 @media(max-width:760px){.ai-practice-dialog .ai-toolbar{padding:10px}.ai-practice-dialog .ai-toolbar button{padding:6px 9px}.ai-practice-dialog .ai-workspace{padding:0 10px 12px;gap:4px}.ai-practice-dialog .ai-tools{padding:8px 10px}.ai-practice-dialog .ai-status{margin:0 10px}.ai-practice-dialog .ai-meta{align-items:start}.ai-practice-dialog .ai-workspace.ai-single{grid-template-rows:minmax(0,1fr)}}
 .ai-practice-dialog .ai-dialog-body{display:flex;flex-direction:column}
 .ai-practice-dialog .ai-tools,.ai-practice-dialog .ai-status{flex:none}
 .ai-practice-dialog .ai-workspace{flex:1 0 345px;height:auto;grid-template-rows:minmax(0,1fr);padding-top:6px}
 .ai-practice-dialog .ai-compare{flex:1;min-height:0;display:flex;gap:14px}
 .ai-practice-dialog .ai-compare>*{min-width:0;min-height:0}
 .ai-practice-dialog .ai-original{flex:0 0 38%;box-sizing:border-box;margin:0;overflow:auto;overscroll-behavior:contain;padding:0 12px 12px}
 .ai-practice-dialog .ai-focus{position:sticky;top:0;z-index:1;line-height:1.55;margin:0 -12px 10px;color:#214563;font-size:14px}
 .ai-practice-dialog .ai-original .ai-scan{display:block;width:100%;cursor:zoom-in;background:none;padding:0;border:0}
 .ai-practice-dialog .ai-scan img{margin:0 auto;height:auto;max-width:100%}
 .ai-practice-dialog .ai-source-info{font-size:14px;color:#36556a;line-height:1.65;overflow-wrap:anywhere;margin:5px 0 10px}
 .ai-practice-dialog .ai-enlarged{border:none;padding:10px 16px 18px;border-radius:10px;max-width:92vw;max-height:90vh;box-sizing:border-box}
 .ai-practice-dialog .ai-enlarged::backdrop{background:#0e1e2bb0}
 .ai-practice-dialog .ai-enlarged button{display:block;position:sticky;top:0;margin:0 0 10px auto}
 .ai-practice-dialog .ai-enlarged img{display:block;max-width:none;max-height:none;width:max(720px,min(84vw,1280px));cursor:zoom-out}
 .ai-practice-dialog .ai-original details{margin-top:10px}
 .ai-practice-dialog .ai-original summary{font-weight:600;color:#275576}
 .ai-practice-dialog .ai-original .ai-question-body{white-space:pre-wrap}
 .ai-practice-dialog .ai-original table{max-width:100%;overflow:auto}
 .ai-practice-dialog .ai-content>.ai-row{flex:none}
 .ai-practice-dialog .ai-content>.ai-row button{padding:6px 10px}
 @media(max-width:1000px){.ai-practice-dialog .ai-compare{flex-direction:column;gap:8px}.ai-practice-dialog .ai-original{flex:0 1 auto;max-height:39%}.ai-practice-dialog .ai-original img{width:auto;margin:auto}.ai-practice-dialog .ai-focus{margin-bottom:5px}}
 @media(max-width:760px){.ai-practice-dialog .ai-workspace:not(.ai-single){grid-template-rows:auto minmax(0,1fr)}.ai-practice-dialog .ai-workspace{flex-basis:430px;grid-template-columns:minmax(0,1fr)}.ai-practice-dialog .ai-content>.ai-row{gap:5px}.ai-practice-dialog .ai-content>.ai-row button{padding:5px 7px}.ai-practice-dialog .ai-toolbar h2{min-width:105px;font-size:16px}.ai-practice-dialog .ai-tools>details{min-width:0;max-width:100%}}
 </style>
 <div class="ai-toolbar"><div class="ai-row"><h2 style="flex:1">AI 个性练习</h2>
 <select data-strategy aria-label="题目来源" title="改编和复核会额外调用模型，按 API 计费">
 <option value="auto">题库优先，缺题改编</option><option value="bank">仅使用题库</option><option value="adapt">仅改编考试原题</option><option value="figure">原题改编（要求配图）</option></select>
 <button class="ai-primary" data-run disabled>生成练习</button><button data-cancel disabled hidden>停止生成</button>
 <button class="ai-primary" data-export disabled hidden>导出 Word</button><button data-proof disabled hidden>导出已完成</button>
 <button data-close class="ai-close">关闭</button></div><div class="ai-meta"><span data-scope></span><strong data-progress></strong></div></div>
 <div class="ai-dialog-body"><div class="ai-tools"><details data-settings class="ai-settings"><summary>设置</summary><div class="ai-row"><label>模型 <select data-preset>${Object.entries(C.presets).map(([id,p])=>'<option value="'+esc(id)+'">'+esc(p.label)+'</option>').join('')}<option value="custom">自定义 API</option></select></label><label>API地址 <input data-base placeholder="https://服务商/v1"></label><label>模型 <input data-model></label><label>API Key <input data-key type="password" autocomplete="off"></label><label><input data-vision type="checkbox">模型支持图片</label><button data-default-config>恢复 DeepSeek</button><button data-import-config>导入配置</button><button data-test>测试连接</button></div><p style="font-size:12px">密钥仅本次会话使用。测试和生成按 API 计费。缺失考点会自动补标，改编题还需额外调用模型命题和复核。</p><details><summary>考试顺序（从早到晚）</summary><ol data-order-list></ol><button data-order-save>保存顺序</button></details><span data-order-state></span></details>
 <details class="ai-more"><summary>历史与导出</summary><div class="ai-row"><label>历史任务 <select data-history></select></label><button data-load>打开任务</button><button data-reasons>导出选题依据（匿名）</button><button data-diagnostics>导出诊断日志</button></div></details>
 <a href="physics-figures.html" target="_blank" rel="noopener" style="font-size:14px;font-weight:600;padding:3px 0;color:#08658b">试画物理图 ↗</a></div>
 <p data-status role="status" class="ai-status"></p><div class="ai-workspace"><nav class="ai-students" data-students aria-label="学生名单"></nav><main class="ai-content"><div class="ai-row"><button data-prev>上一位</button><strong data-current></strong><button data-next>下一位</button><button data-toggle-original aria-expanded="true" aria-controls="ai-source">收起原题</button><button data-review-view>返回练习</button><button data-preview disabled>打印预览</button><button data-upgrade-current hidden title="会调用 API，仅更新当前学生">重新选题</button></div><div class="ai-compare"><aside class="ai-original" id="ai-source" aria-label="原题对照" tabindex="0"><div data-original-body></div></aside><div data-results tabindex="0" aria-label="当前学生题目与解析"></div><div data-print-preview tabindex="0" aria-label="当前学生纸张预览" hidden></div></div></main></div></div>`;
 document.body.appendChild(dialog);
 for(const tool of dialog.querySelectorAll('.ai-tools>details'))tool.addEventListener('toggle',()=>{
  if(tool.open)for(const other of dialog.querySelectorAll('.ai-tools>details'))if(tool!==other)other.open=false;
 });
if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','');dialog.addEventListener('cancel',e=>{if(running)e.preventDefault();});dialog.addEventListener('close',()=>{if(downloadUrl)URL.revokeObjectURL(downloadUrl);dialog.remove();dialog=null;imageCache.clear();});
 $('[data-base]').value=config.baseUrl;$('[data-model]').value=config.model;$('[data-key]').value=config.apiKey;$('[data-vision]').checked=config.vision;renderOrder();syncPreset();
 $('[data-base]').addEventListener('input',()=>{$('[data-key]').value='';});

 dialog.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(exporting)return tell('正在导出，请稍候…');try{
  if(b.hasAttribute('data-promote')){
   if(running||b.disabled)return;
   const r=job.students[activeIndex],q=r.variantQuestion;
   if(!q||q.id!==b.dataset.promote||refreshSaved(r))throw Error('改编题已变化，请重新打开任务。');
   const owner=job;b.disabled=true;
   try{
    const saved=await root.PhysicsBankWorkspace.approveVariant(owner.bankWorkspaceId,q);
    if(job===owner){bank.push(saved);render();tell('已加入本任务对应的题库，可加入试题篮。');}
   }finally{b.disabled=false;}
   return;
  }
  if(b.hasAttribute('data-practice-add')){const id=b.dataset.practiceAdd;root.PracticeBasket.add(job.bankWorkspaceId,id);b.disabled=true;b.textContent='已入篮';return;}
  if(b.hasAttribute('data-close')){if(running)return tell('请先取消并等待当前请求结束',true);dialog.close();}
  if(b.hasAttribute('data-default-config'))applyPreset('deepseek');
  if(b.hasAttribute('data-import-config')){const c=getVisionConfig(),p=VISION_PROVIDERS[c.provider];if(!p?.baseUrl)throw Error('当前不是可用的模型配置，请手工填写');$('[data-base]').value=p.baseUrl;$('[data-model]').value=c.model;$('[data-key]').value=c.apiKey||'';$('[data-vision]').checked=true;syncPreset();}
  if(b.hasAttribute('data-test'))await testApi();
  if(b.dataset.move){if(running)return;const row=b.closest('li'),sibling=Number(b.dataset.move)<0?row.previousElementSibling:row.nextElementSibling;if(sibling){if(Number(b.dataset.move)<0)row.parentNode.insertBefore(row,sibling);else row.parentNode.insertBefore(sibling,row);}}
  if(b.hasAttribute('data-order-save')){if(running)return;const ids=[...dialog.querySelectorAll('[data-batch]')].map(x=>x.dataset.batch);if(!C.validOrder(ids,DataPool.batches))throw Error('批次已变化，请重新打开窗口确认顺序');if(!AppCore.storage.workspaceLocalSet('scorePracticeOrder',JSON.stringify(ids)))throw Error('批次顺序保存失败');renderOrder();job.students.forEach(refreshSaved);render();tell('考试顺序已保存；生成时只使用当前及此前考试。');}
  if(b.hasAttribute('data-feedback-save')){if(running)throw Error('生成中请稍后保存反馈');const host=b.closest('[data-feedback]'),origin=job,r=job.students[activeIndex],itemId=host.dataset.feedback;await ensureOriginal(r,origin);if(job!==origin||running)throw Error('当前任务已变化，请重新保存反馈');const verdict=host.querySelector('[data-feedback-verdict]').value,reasons=[...host.querySelectorAll('[data-feedback-reason]:checked')].map(x=>x.value),note=host.querySelector('[data-feedback-note]').value;A.feedback(job,r,{itemId,verdict,reasons:verdict==='unsuitable'?reasons:[],note});await save();host.querySelector('[data-feedback-state]').textContent='已保存；未调用 AI';tell('教师反馈已保存，会写入匿名选题依据；不影响预览、导出和已有推荐。');}
  if(b.hasAttribute('data-run'))await run();
  if(b.hasAttribute('data-upgrade-current')){if(running)return;readConfig();const r=job.students[activeIndex];if(r.status!=='ready')return;const previous=JSON.parse(JSON.stringify(r)),previousExport=job.lastWordExport;r.requestedEvidenceUpgrade=true;await run(r);if(r.status!=='ready'){const error=r.error,attempt={at:new Date().toISOString(),error,actualModelInput:r.aiInput||null,candidateAudit:r.candidateAudit||null,learningPreparation:r.learningPreparation||null,searchAttempts:r.searchAttempts||[]};for(const key of Object.keys(r))delete r[key];Object.assign(r,previous);job.lastWordExport=previousExport;r.lastUpgradeError=error;r.lastUpgradeAttempt=attempt;await save();render();tell('本次更新未完成，已保留旧推荐，可继续导出；原因：'+error,true);}}
  if(b.hasAttribute('data-cancel'))controller?.abort();
  if(b.hasAttribute('data-export'))await exportBatch();
  if(b.hasAttribute('data-proof'))await exportBatch(true);
  if(b.hasAttribute('data-student')||b.hasAttribute('data-prev')||b.hasAttribute('data-next')){if(b.hasAttribute('data-student'))activeIndex=Number(b.dataset.student);else activeIndex=Math.max(0,Math.min(job.students.length-1,activeIndex+(b.hasAttribute('data-prev')?-1:1)));previewSerial++;if(job.students[activeIndex].status!=='ready')activeView='review';render();if(activeView==='preview'){$('[data-print-preview]').textContent='正在加载当前学生的预览…';await preview();}}
  if(b.hasAttribute('data-zoom-original')){
   const zoom=document.createElement('dialog');zoom.className='ai-enlarged';
   zoom.setAttribute('aria-label','放大原题');
   const close=document.createElement('button');close.textContent='关闭大图';
   const picture=b.querySelector('img').cloneNode();picture.loading='eager';
   zoom.append(close,picture);dialog.append(zoom);
   zoom.onclick=()=>zoom.close();zoom.onclose=()=>zoom.remove();
   zoom.showModal();return;
  }
  if(b.hasAttribute('data-toggle-original')){
   const pane=$('.ai-original');
   pane.hidden=!pane.hidden;
   b.textContent=pane.hidden?'展开原题':'收起原题';
   b.setAttribute('aria-expanded',String(!pane.hidden));
   return;
  }
  if(b.hasAttribute('data-review-view')){activeView='review';previewSerial++;render();}
  if(b.hasAttribute('data-preview'))await preview();
  if(b.hasAttribute('data-reasons'))await downloadReasons();
  if(b.hasAttribute('data-diagnostics')){root.AiPracticeDiagnostics.download();tell('已导出最近调用的脱敏诊断，可将 JSON 文件发送给我排查；不含密钥、姓名、成绩明细、题干或图片。');}
  if(b.dataset.remove){if(running)throw Error('生成中请稍后');const [i,n]=b.dataset.remove.split(':').map(Number),r=job.students[i];if(r.plan.items.length<=1)throw Error('至少保留一道题');delete job.lastWordExport;const removed=r.plan.items[n].id;r.plan.items.splice(n,1);A.teacherEdit(r,'remove',{id:removed});A.captureSelection(job,r,pool(r));refreshSaved(r);r.plan.minutes=r.plan.items.reduce((s,x)=>s+x.minutes,0);r.plan.reason='教师调整题量：'+r.plan.reason;await save();render();}
  if(b.hasAttribute('data-load')){if(running)return;const saved=batch()?.aiPracticeTasks?.find(t=>t.id===$('[data-history]').value);if(saved){const previous=job;job=saved;try{await readBank(saved.bankWorkspaceId??null);$('[data-strategy]').value=saved.strategy||'auto';}catch(error){job=previous;throw error;}activeIndex=0;activeView='review';previewSerial++;$('[data-settings]').open=false;job.students.forEach(refreshSaved);render();tell('已打开保存的任务，未调用 API；失效结果须手动更新。');}}
 }catch(error){tell(error.message,true);}});
 dialog.addEventListener('change',async e=>{if(exporting)return;if(e.target.hasAttribute('data-strategy')){render();return;}if(e.target.hasAttribute('data-feedback-verdict')){const host=e.target.closest('[data-feedback]');host.querySelector('[data-feedback-reasons]').hidden=e.target.value!=='unsuitable';return;}if(e.target.hasAttribute('data-preset')){try{applyPreset(e.target.value);}catch(error){tell(error.message,true);}return;}if(e.target.matches('[data-base],[data-model],[data-vision]'))syncPreset();if(!e.target.dataset.replace)return;try{if(running)throw Error('生成中请稍后');const [personIndex,itemIndex]=e.target.dataset.replace.split(':').map(Number),record=job.students[personIndex],q=bank.find(q=>q.id===e.target.value);if(!q||!record.candidateIds.includes(q.id))throw Error('替换题目不在本次候选池');if(record.plan.items.some((i,n)=>n!==itemIndex&&i.id===q.id))throw Error('该学生已经选了这道题');delete job.lastWordExport;const previousId=record.plan.items[itemIndex].id;record.plan.items[itemIndex]={...record.plan.items[itemIndex],id:q.id,revision:q.revision||1,contentHash:C.signature(q),reason:'教师手动替换'};delete record.plan.items[itemIndex].adaptation;delete record.plan.items[itemIndex].alignment;delete record.plan.items[itemIndex].suitability;delete record.plan.items[itemIndex].targetTask;A.teacherEdit(record,'replace',{from:previousId,to:q.id});A.captureSelection(job,record,pool(record));refreshSaved(record);await save();render();}catch(error){tell(error.message,true);render();}});
}
async function start(){if(!context)throw Error('请从小题分析或热力图的学生名单进入');if(!DataPool.batches.some(b=>b.id===context.trigger.batchId))throw Error('请先保存考试批次再推荐');if(dialog)return;const selected=[...document.querySelectorAll('[data-ai-student]:checked')].map(x=>context.people[Number(x.dataset.aiStudent)]).filter(Boolean);if(!selected.length)throw Error('请至少选一名学生');if(!/物理/.test(context.trigger.subject))throw Error('当前 AI 练习接入物理题库');activeIndex=0;activeView='review';job={id:'practice-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8),version:2,reviewApprovals:{},createdAt:new Date().toISOString(),trigger:{...context.trigger},students:selected.map(person=>({person,status:'pending'})),exported:false};openDialog();try{if(root.PracticeAPI){config=await root.PracticeAPI.sessionConfig();if(!$('[data-key]').value&&config.baseUrl===$('[data-base]').value)$('[data-key]').value=config.apiKey;}await readBank();restoreSelected();$('[data-strategy]').value=job.strategy||'auto';render();const ready=job.students.filter(r=>r.status==='ready').length,stale=job.students.filter(r=>r.status==='stale').length;$('[data-settings]').open=!ready&&!stale&&!config.apiKey;tell(ready===job.students.length?'已载入练习，可预览或导出。':!config.apiKey?'填入 API Key 后即可生成。':'只为未完成或需要更新的学生选题，按 API 计费。');}catch(e){tell(e.message,true);}}
function renderFeedback(r,itemId='overall'){const previous=(r.teacherFeedback||[]).filter(f=>f.basisKey===A.feedbackKey(r,itemId)).at(-1),selected=new Set((previous?.reasons||[]).map(x=>x.code));return '<details class="ai-feedback" data-feedback="'+esc(itemId)+'"><summary>'+esc(itemId==='overall'?'整体反馈':'此题反馈')+(previous?' · 已保存':'')+'</summary><label>适合程度 <select data-feedback-verdict '+(running?'disabled':'')+'><option value="">请选择</option>'+[['suitable','适合'],['unsuitable','不太适合'],['uncertain','暂不能判断']].map(([v,label])=>'<option value="'+v+'" '+(previous?.verdict===v?'selected':'')+'>'+label+'</option>').join('')+'</select></label><div data-feedback-reasons '+(previous?.verdict==='unsuitable'?'':'hidden')+'>'+Object.entries(A.feedbackReasons).map(([code,label])=>'<label><input type="checkbox" data-feedback-reason value="'+code+'" '+(selected.has(code)?'checked':'')+'>'+esc(label)+'</label>').join('')+'</div><textarea data-feedback-note maxlength="1000" placeholder="可补充判断依据（请勿填写学生姓名等身份信息）">'+esc(previous?.note||'')+'</textarea><div class="ai-row"><button data-feedback-save '+(running?'disabled':'')+'>保存反馈</button><small data-feedback-state>'+(previous?'已保存':'仅本机保存')+'</small></div></details>';}
async function ensureOriginal(r,origin){if(r.originalDisplay)return r.originalDisplay;let p=r.packet;try{p=p||packet(r.person);}catch{if(!p)return null;}let images=[];try{const ref={batchId:origin.trigger.batchId,subjectName:origin.trigger.subject,itemName:origin.trigger.itemName};if(root.notebookReviewStatus(ref))images=(await reviewedImages(ref)||[]).map((data,i)=>({label:'当前原题区域 '+(i+1),data}));}catch{}if(job!==origin||!origin.students.includes(r))return null;if(r.originalDisplay)return r.originalDisplay;const source=A.captureOriginal(origin,r,p,images);await save();return source;}
function originalScan(src,alt){
 return '<button type="button" class="ai-scan" data-zoom-original aria-label="放大原题" title="点击放大"><img alt="'+alt+'" src="'+esc(src)+'"></button>';
}
function originalHtml(r,source){
 const p=source?.original||r.packet?.original,focus=source?.focus||r.packet?.focus;
 const picture=(source?.images||[]).map(ref=>job.auditAssets?.[ref.assetId]?.data)
  .filter(src=>/^data:image\//.test(src||'')).map(src=>originalScan(src,'已复核原题，包含共享条件和相关小问')).join('');
 const html=t=>root.PhysicsMathContent?.html(t||'')||esc(t);
 const tags=[...new Set((focus?.tags||[]).map(t=>catalog.find(c=>c.concept_id===t.conceptId)?.name).filter(Boolean))];
 const answers=[focus?.studentAnswer&&'作答 '+focus.studentAnswer,focus?.correctAnswer&&'参考答案 '+focus.correctAnswer].filter(Boolean);
 const info=[tags.join('、'),answers.join('　')].filter(Boolean).map(label=>'<div>'+esc(label)+'</div>').join('');
 const body=p?.stem?'<div class="ai-question-body">'+html(p.stem)+'</div>':'';
 return '<div class="ai-focus"><b>原题 · '+esc(job.trigger.itemName)+'</b> · '+esc(focus?.score??'未读取')+' / '+esc(focus?.full??'未读取')+' 分</div>'+
  (info?'<div class="ai-source-info">'+info+'</div>':'')+
  (focus?.shared?'<p>合并计分，无法确定具体失分小问。</p>':'')+
  (picture||body?'':'<p data-source-missing>暂无原题，请检查试卷和切题范围。</p>')+
  picture+(picture&&body?'<details><summary>原题文字</summary>'+body+'</details>':body);
}
async function mountOriginal(r){const serial=++sourceSerial,origin=job,host=$('[data-original-body]');if(!host)return;
 if(host.record!==r){
  host.record=r;host.source=null;
  host.innerHTML=r.originalDisplay?originalHtml(r,r.originalDisplay):'正在读取原题…';
  host.parentElement.scrollTop=0;
  $('[data-results]').scrollTop=0;
 }
 try{const source=await ensureOriginal(r,origin);if(job!==origin||serial!==sourceSerial||!host.isConnected)return;if(!source||source!==host.source){
  host.innerHTML=originalHtml(r,source);
  host.source=source;
 }
 // An automatic crop is a visual aid only. Never attach it to the API payload or reviewed evidence.
 if(source&&!source.images?.length&&root.getErrorNotebookQuestionSnapshots&&source.original?.questionNos?.length<=1){
  const t=origin.trigger,ref={batchId:t.batchId,subjectName:t.subject,itemName:t.itemName};
  if(source.sourceRevision!==packet(r.person).sourceRevision||host.querySelector('[data-auto-crop]'))return;
  const key='display:'+C.hash([ref,source.sourceRevision]);
  if(!imageCache.has(key))imageCache.set(key,Promise.resolve().then(()=>root.getErrorNotebookQuestionSnapshots(ref)).catch(()=>[]));
  const images=(await imageCache.get(key)||[]).filter(src=>/^data:image\//.test(src||''));
  if(images.length&&job===origin&&serial===sourceSerial&&host.isConnected){
   const section=document.createElement('section');section.dataset.autoCrop='';
   section.innerHTML='<small>原卷自动切图 · 未复核</small>'+images.map(src=>originalScan(src,'原题自动切图')).join('');
   host.querySelector('[data-source-missing]')?.remove();
   host.querySelector('.ai-focus').after(section);
  }
 }}catch{if(host.isConnected&&serial===sourceSerial&&!host.querySelector('.ai-focus'))host.textContent='原题暂时无法加载，请检查原卷资料；已有推荐仍可查看。';}}
function variantActions(q,it,record,index,n){
 const local=it.adaptation,exists=bank.some(x=>x.id===q.id);
 let out='';
 if(local&&!exists)out+='<button data-promote="'+esc(q.id)+'" '+(running?'disabled':'')+'>核对无误，加入题库</button>';
 if(root.PracticeBasket&&exists)out+='<button data-practice-add="'+esc(q.id)+'" '+(root.PracticeBasket.blocked(root.PracticeBasket.selected(job.bankWorkspaceId),q.id)?'disabled>已入篮':'>加入试题篮')+'</button>';
 const ids=(record.candidateIds||[]).filter(id=>bank.some(x=>x.id===id));
 if(ids.length)out+='<label>换题 <select data-replace="'+index+':'+n+'" '+(running?'disabled':'')+'>'+(local?'<option disabled selected>当前改编题</option>':'')+ids.map(id=>{const c=bank.find(q=>q.id===id);return '<option value="'+esc(id)+'" '+(id===it.id?'selected':'')+'>'+esc((c.difficulty||'')+' · '+(c.stem||id).slice(0,70))+'</option>';}).join('')+'</select></label>';
 return out;
}
function renderQuestion(it,n,record,index){const q=pool(record).find(q=>q.id===it.id);if(!q)return '<p>题库题目已不存在，请恢复题库或重新生成。</p>';const html=t=>root.PhysicsMathContent?.html(t||'')||esc(t);const images=a=>(a||[]).map(m=>m.useRedraw&&m.redrawPng?m.redrawPng:m.data||m.src).filter(src=>/^data:image\//.test(src||'')).map(src=>'<img loading="lazy" alt="题目配图" src="'+esc(src)+'">').join('');return '<article class="ai-question"><div class="ai-row"><b>练习 '+(n+1)+' · '+esc(q.difficulty||'难度待确认')+' · '+(it.adaptation?(it.adaptation.figure?'AI 改编题 · 含配图':'AI 改编题'):q.adaptation?'题库已收录变式':'题库原题')+'</b><span style="font-size:12px">'+esc(it.role==='foundation'?'基础起步':'')+'</span></div>'+(it.adaptation?'<div class="ai-focus"><b>学生需完成</b> '+esc(it.adaptation.requiredStep)+'<details><summary>改编依据与复核</summary>'+esc([it.adaptation.preserved,it.adaptation.changed,it.adaptation.check].join(' · '))+'</details></div>':'')+'<div class="ai-question-body">'+html(q.stem)+images(q.images)+'</div><details class="ai-answer"><summary>答案与解析</summary><div class="ai-question-body">'+html(q.answer)+images(q.answerImages)+'</div></details><details><summary>选题依据</summary>'+esc(it.reason)+'</details><div class="ai-q-actions">'+variantActions(q,it,record,index,n)+'<button data-remove="'+index+':'+n+'" '+(running||record.plan.items.length<=1?'disabled':'')+'>移除</button></div>'+renderFeedback(record,it.id)+'</article>';}
function syncProgress(){const ready=job.students.filter(r=>r.status==='ready').length;$('[data-progress]').textContent='已生成 '+ready+'/'+job.students.length+' 人';}
function render(){if(!dialog||!job)return;activeIndex=Math.max(0,Math.min(activeIndex,job.students.length-1));const r=job.students[activeIndex];$('[data-scope]').textContent=(job.trigger.itemName.startsWith(job.trigger.subject)?job.trigger.itemName:job.trigger.subject+' '+job.trigger.itemName)+' · 所选 '+job.students.length+' 人'+(bankName?' · 题库：'+bankName:'')+(!C.validOrder(order(),DataPool.batches)?' · 仅本次成绩':'')+mappingNote();const history=batch()?.aiPracticeTasks||[];$('[data-history]').innerHTML=history.map(t=>'<option value="'+esc(t.id)+'">'+esc(new Date(t.createdAt).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})+' · '+t.students.length+'人')+'</option>').join('');$('[data-history]').value=history.some(t=>t.id===job.id)?job.id:history.at(-1)?.id||'';
 const single=job.students.length===1;$('.ai-workspace').classList.toggle('ai-single',single);
 for(const selector of ['[data-prev]','[data-next]','[data-students]'])$(selector).hidden=single;
 $('[data-order-list]').closest('details').hidden=DataPool.batches.length===1;
 $('[data-load]').disabled=!history.length||running;
 $('[data-history]').disabled=!history.length||running;
 $('[data-order-state]').hidden=DataPool.batches.length===1;
 const status={pending:'待生成',running:'生成中',ready:'已完成',stale:'待更新',error:'待重试'};$('[data-students]').innerHTML=job.students.map((s,i)=>'<button data-student="'+i+'" aria-current="'+(i===activeIndex)+'">'+esc(s.person.className+'班 '+s.person.name)+'<small>'+esc(status[s.status]||s.status)+'</small></button>').join('');$('[data-current]').textContent=(activeIndex+1)+'/'+job.students.length+' · '+r.person.name;$('[data-prev]').disabled=activeIndex===0;$('[data-next]').disabled=activeIndex===job.students.length-1;
 $('[data-results]').hidden=activeView!=='review';$('[data-print-preview]').hidden=activeView!=='preview';$('[data-results]').innerHTML=renderFeedback(r)+(r.status==='stale'?'<p style="color:#9a5a05">成绩、知识点、原卷或题库已变化，以下保留旧结果供查看；更新需手动点击生成，不会自动调用 API。</p>':'')+(r.error?'<p style="color:#b91c1c">'+esc(r.error)+'</p>':'')+(r.diagnosis?'<div class="ai-result"><b>练习目标：</b>'+esc(r.diagnosis.goal)+(r.diagnosis.evidenceWarning?'<p style="color:#9a5a05">'+esc(r.diagnosis.evidenceWarning)+'</p>':'')+'<details><summary>AI分析与选题依据 · 预计 '+esc(r.plan?.minutes||'')+' 分钟</summary><p>'+esc(r.diagnosis.summary)+'</p><p>规则版本：'+esc(r.plan?.ruleVersion||'旧版；保留结果，未重新调用')+'</p><p>题库难度统计：'+esc(JSON.stringify(r.plan?.difficultySummary||{}))+'</p><p>总体选题理由：'+esc(r.plan?.reason||'未提供')+'</p><p>待验证假设：'+esc(r.diagnosis.hypotheses.join('；')||'没有作答过程，不能确定具体错因')+'</p><p>'+esc(r.diagnosis.uncertainty)+'</p></details></div>':'')+((r.plan?.checks?.warnings||[]).length?'<p style="color:#9a5a05">'+esc(r.plan.checks.warnings.join('；'))+'</p>':'')+(r.plan?.unmetNeeds?.length?'<p>尚未满足：'+esc(r.plan.unmetNeeds.join('；'))+'</p>':'')+(r.plan?r.plan.items.map((it,n)=>renderQuestion(it,n,r,activeIndex)).join(''):(r.error?'':r.status==='running'?'<p>正在选题…</p>':'<p>尚未生成练习。</p>'))+'<details><summary>筛选记录</summary>'+(r.candidateAudit?'<p>'+esc(C.candidateSummary(r.candidateAudit))+'</p><p>'+(r.targets?.conceptIds||r.diagnosis?.conceptIds||[]).map(id=>'<a href="question-bank/index.html?concept_id='+encodeURIComponent(id)+'" target="_blank" rel="noopener">查看题库：'+esc(catalog.find(c=>c.concept_id===id)?.name||id)+'</a>').join(' · ')+'</p>':'')+'<pre>'+esc(JSON.stringify(R.publicEvidence(r.packet||{}),null,2))+'</pre>'+(r.diagnosticId?'<p>诊断编号：'+esc(r.diagnosticId)+'</p>':'')+'</details>';
 const result=$('[data-results]');
 $('[data-strategy]').disabled=running||!variants;
 if(!variants)$('[data-strategy]').value='bank';
 if(r.variantWarning){const note=document.createElement('p');note.textContent=r.variantWarning;note.style.color='#92400e';result.prepend(note);}
 if(r.plan?.items?.length){
  const extra=document.createElement('details'),summary=document.createElement('summary');summary.textContent='分析与反馈';extra.append(summary);
  for(const child of [...result.children]){
   if(child.matches('details,.ai-result'))extra.append(child);
  }
  result.append(extra);
 }
 else{
  result.querySelector('.ai-feedback')?.remove();
  const evidence=result.querySelector('details:last-child');
  if(!r.error)evidence?.remove();
 }
 mountOriginal(r);syncProgress();const anyReady=job.students.some(r=>r.status==='ready');$('[data-cancel]').disabled=!running;$('[data-cancel]').hidden=!running;const remaining=job.students.filter(r=>r.status!=='ready');
 const done=!remaining.length;
 const action=remaining.every(r=>r.status==='error')?'重试':remaining.every(r=>r.status==='stale')?'更新练习':anyReady?'继续生成':'生成练习';
 $('[data-run]').disabled=running||done;
 $('[data-run]').hidden=running||done;
 $('[data-run]').textContent=action+'（'+remaining.length+'人）';
 $('[data-close]').hidden=running;
 $('.ai-tools').hidden=running;
 $('[data-test]').disabled=running;$('[data-preset]').disabled=running;
 $('[data-export]').disabled=running||!done;$('[data-export]').hidden=running||!done;
 $('[data-proof]').disabled=running||!anyReady;$('[data-proof]').hidden=running||!anyReady||done;
 $('[data-proof]').textContent='导出已完成（'+(job.students.length-remaining.length)+'人）';
 $('[data-preview]').disabled=running||r.status!=='ready';
 $('[data-preview]').hidden=running||r.status!=='ready'||activeView==='preview';
 $('[data-review-view]').hidden=activeView!=='preview';
 const changedMode=variants&&(r.strategy||'auto')!==$('[data-strategy]').value;
 $('[data-upgrade-current]').textContent=changedMode?'按新策略重新生成':'重新选题';
 $('[data-upgrade-current]').hidden=(!changedMode&&!r.variantWarning&&(r.variantQuestion&&!r.aiInput||r.aiInput?.policyVersion===R.VERSION))||r.status!=='ready';$('[data-upgrade-current]').disabled=running;}
async function testApi(){const cfg=readConfig();tell('正在测试接口'+(cfg.vision?'及图片识别':'')+'…');let code='';const content=[{type:'text',text:cfg.vision?'请读取图片中的三位数字，只回复JSON：{"ok":true,"code":"图片中的数字"}。':'只回复JSON：{"ok":true}。'}];if(cfg.vision){code=String(Math.floor(Math.random()*900)+100);const canvas=document.createElement('canvas');canvas.width=200;canvas.height=90;const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,200,90);ctx.fillStyle='black';ctx.font='bold 58px monospace';ctx.fillText(code,35,65);content.push({type:'image_url',image_url:{url:canvas.toDataURL('image/png')}});}const result=C.parse(await C.chat({...cfg,trace:{stage:'connection_test',taskId:job.id}},[{role:'user',content}]));if(!result.ok||cfg.vision&&String(result.code)!==code)throw Error('接口已返回，但未通过'+(cfg.vision?'测试图数字识别，请检查模型的视觉能力':'JSON格式测试'));tell('接口初测通过'+(cfg.vision?'，已读出测试图片；正式题图的理解质量仍需核对。':'。含图题需选择支持图片的模型。'));}

async function reviewedImages(ref){const owner=DataPool.batches.find(b=>b.id===ref.batchId),key=C.hash([ref,owner?.notebookCropReviews]);if(!imageCache.has(key)){const pending=root.notebookReviewedSnapshots(ref).catch(e=>{imageCache.delete(key);throw e;});imageCache.set(key,pending);}return imageCache.get(key);}
const resolveConcept=id=>typeof qkNormalizeConceptId==='function'?qkNormalizeConceptId(id):root.PhysicsConceptAssessment?.resolve?.(id);
function usableTags(list){
 return list.some(t=>{
  const id=t.conceptId&&(resolveConcept(t.conceptId)||t.conceptId);
  return id&&catalog.some(c=>c.concept_id===id);
 });
}
function mappingNote(){
 const b=batch(),t=job.trigger;
 if(!b||!catalog.length)return '';
 const saved=b.questionConceptMap?.[questionKey(t)];
 if(saved?.source==='practice_ai'&&Array.isArray(saved.parts))return ' · AI 补标 '+saved.parts.map(p=>catalog.find(c=>c.concept_id===p.primary_concept_id)?.name).filter(Boolean).join('、');
 return usableTags(tags(b,t.subject,t.itemName))?' · 复用已有标注':' · 生成时自动补标（同题一次）';
}
function recoverText(p){
 if(p.original.stem||!p.original.questionNo)return;
 for(const f of batch().uploadedPdfs||[]){
  if(!f.markdown||p.original.sourceFile&&p.original.sourceFile!==f.fileName)continue;
  if(f.detectedSubject&&!(typeof pdfSubjectMatches==='function'?pdfSubjectMatches(f.detectedSubject,p.subject):f.detectedSubject===p.subject))continue;
  const text=R.recovery(f.markdown,p.original.questionNo);
  if(text){Object.assign(p.original,{stem:text,sourceFile:f.fileName,textRecovery:'whitespace-tolerant-markdown'});return;}
 }
}
async function focusImages(p,vision=true){
 const t=job.trigger,ref={batchId:t.batchId,subjectName:t.subject,itemName:t.itemName};
 const stem=p.original.stem.trim();
 const needsFigure=!stem.replace(/^[第\s\d.．、题（）()]+/,'')||p.focus.shared||p.focus.tags.some(t=>t.taskContext?.image_required)||
  /!\[[^\]]*\]\(|<img\b|如图|图示|图中|图[甲乙丙丁一二三四\d]|下[图列]所示|下列图|图所示|根据图|见图|在图|右图|左图|图像中|电路图中/.test(stem);
 if(vision&&root.notebookReviewStatus?.(ref)){
  const shots=await reviewedImages(ref);
  if(shots?.length)return shots;
 }
 if(needsFigure){
  if(!vision)throw Error('本题需要原图，请选择支持图片的模型。');
  throw Error('缺少完整题干或必要配图，请在切题复核中确认本题原图后重试。');
 }
 return [];
}
async function ensureMapping(p,cfg,signal){
 if(usableTags(p.focus.tags))return;
 const origin=job,b=batch(),t=origin.trigger,key=questionKey(t),previous=b.questionConceptMap?.[key];
 const info=getCanonicalQuestionRefInfo(t.itemName);
 const target=info.kind==='unknown'?'第'+p.focus.paperMajors.join('、')+'题':info.wordLabel||info.compactLabel||t.itemName;
 if(!catalog.length)throw Error('未加载知识点目录，请刷新重试。');
 if(info.kind==='unknown'&&!p.focus.paperMajors.length)throw Error('请先绑定本题的试卷题号。');
 if(previous&&(previous.source==='teacher'||previous.concept_id||previous.parts?.some(x=>x?.primary_concept_id||x?.concept_id||x?.source==='teacher'))){
  throw Error('本题已有标注，但与当前计分项或目录不匹配。已保留原标注，请在小题分析中核对本题。');
 }
 const workspace=()=>root.AppCore?.storage.workspaceId?.(),initialWorkspace=workspace();
 const stamp=()=>C.hash([t,b.questionConceptMap,b.notebookCropReviews,(b.uploadedPdfs||[]).map(f=>[f.id,f.fileName,f.markdown])]);
 const initial=stamp();
 function check(){
  if(signal.aborted)throw Error('已取消补标');
  if(job!==origin||batch()!==b||workspace()!==initialWorkspace||initial!==stamp())throw Error('原题或标注已变化，本次未覆盖，请重新生成。');
 }
 recoverText(p);
 const images=await focusImages(p,cfg.vision);
 check();
 tell('正在识别 '+target+' 的知识点，同一批次各班共用一次补标…');
 const messages=C.annotationMessages({target,stem:p.original.stem,images},catalog);
 const result=C.parse(await C.chat({...cfg,trace:{stage:'annotation',taskId:origin.id}},messages,signal));
 const ids=C.checkedAnnotation(result,target,catalog);
 check();
 // Only descriptive labels. A teacher can explicitly enable scoring by editing the mapping.
 const mapping={exam_id:b.id,question_no:key,schema_version:'2.0',source:'practice_ai',item_name:t.itemName,
  model:cfg.model,annotated_at:new Date().toISOString(),parts:ids.map((id,i)=>({
   part_id:key+'/auto'+(i+1),part_label:target,primary_concept_id:id,confidence:'high',
   related_concept_ids:[],candidate_concept_ids:[],assessment_ids:[],score_header:ids.length===1&&!p.focus.shared?t.scoreHeader||'':'',
   score_eligible:false,source:'practice_ai'
  }))};
 if(previous)mapping.previous_mapping=previous;
 const map=b.questionConceptMap??={};
 map[key]=mapping;
 try{
  if(!usableTags(tags(b,t.subject,p.focus.itemName)))throw Error('无法将标注匹配到本题，请核对计分项。');
  if(!await persistBatches())throw Error('补标保存失败，请检查浏览器存储空间后再试。');
 }catch(e){
  if(map[key]===mapping){if(previous===undefined)delete map[key];else map[key]=previous;}
  throw e;
 }
 if(typeof qkConceptScoreCache!=='undefined')qkConceptScoreCache.clear();
 if(DataPool.currentBatchId===b.id){
  const label=document.querySelector('#studentListModalBody [data-detail-mapping]');
  if(label&&context?.trigger.batchId===t.batchId&&context.trigger.itemName===t.itemName&&context.trigger.subject===t.subject){
   label.innerHTML=qkRenderCell(t.itemName,t.scoreHeader||'',t.subject);
  }
  if(typeof renderCollectiveTables==='function')renderCollectiveTables();
 }
}
async function originalImages(p,vision=true){
 const images=(await focusImages(p,vision)).map((data,i)=>({label:'当前原题区域 '+(i+1),data}));
 if(!vision)return images;
 const targetIds=new Set(p.focus.tags.map(t=>t.conceptId));for(const exam of p.exams.slice(0,-1).reverse()){const relevant=exam.units.find(u=>u.tags.some(t=>targetIds.has(t.conceptId)));if(!relevant)continue;const ref={batchId:exam.batchId,subjectName:job.trigger.subject,itemName:relevant.itemName};if(root.notebookReviewStatus?.(ref)){const shots=await reviewedImages(ref).catch(()=>[]);for(const [i,data]of (shots||[]).entries())images.push({label:'历史原题 '+relevant.sourceId+' 区域 '+(i+1),data});}if(images.filter(x=>x.label.startsWith('历史')).length>=4)break;}
 return images;}
async function questionImages(candidates){const images=[],answers=[];for(const q of candidates)for(const [kind,list]of [['配图',q.images||[]],['解析图',q.answerImages||[]]])for(const [i,image]of list.entries()){const data=image.useRedraw&&image.redrawPng?image.redrawPng:image.data||image.src||'';if(!/^data:image\//.test(data))throw Error('候选题 '+q.id+' 的'+kind+'不是内嵌数据，请先在题库修复图片');(kind==='配图'?images:answers).push({label:'候选题 '+q.id+' '+kind+' '+(i+1),data,required:kind==='解析图'&&!String(q.answer||'').trim()});}const required=answers.filter(x=>x.required),optional=answers.filter(x=>!x.required);if(images.length+required.length>24)throw Error('候选题的必要题图与解析图过多，本次无法完整核验；请缩小范围后重试');return [...images,...required,...optional.slice(0,Math.max(0,24-images.length-required.length))].map(({label,data})=>({label,data}));}
async function run(only=null){
 if(running)return;
 const cfg=readConfig();
 const variants=root.AiPracticeVariant,mode=variants?$('[data-strategy]').value:'bank',cache=new Map();
 job.strategy=mode;
 running=true;controller=new AbortController();imageCache.clear();previewSerial++;
 $('[data-settings]').open=false;$('.ai-more').open=false;activeView='review';render();tell('正在读取题库…');
 let mappingRequest;
 try{
  await readBank();
  if(mode==='bank'&&!bank.length)throw Error('「'+bankName+'」没有题目，请导入题目或在题库页面切换题库后重新打开推荐。');
  const hasCandidates=bank.some(q=>!q.archivedAsDuplicate&&String(q.stem||'').trim()&&(String(q.answer||'').trim()||q.answerImages?.length));
  for(const [index,r]of job.students.entries()){if(controller.signal.aborted)break;if(only&&r!==only)continue;const trace={stage:'preflight',taskId:job.id,alias:'S'+(index+1)};try{
 let p=packet(r.person);
 if(mode==='bank'&&!hasCandidates&&!usableTags(p.focus.tags))throw Error('题库中暂无同时具备题干和答案的可用题目，未调用 API。');
 if(!usableTags(p.focus.tags)){
  mappingRequest??=ensureMapping(p,cfg,controller.signal);
  await mappingRequest;
  p=packet(r.person);
 }
 const fingerprint=C.hash(p),providerFingerprint=C.hash([cfg.baseUrl,cfg.model,cfg.vision]);
 if(!staleReason(r)){if(r.status!=='ready'){r.status='ready';r.error='';await save();}continue;}
 r.requestedEvidenceUpgrade=false;r.packet=p;r.inputVersion=4;r.fingerprint=fingerprint;r.staleReason='';r.status='running';r.error='';r.errorCode='';r.diagnosticId='';r.plan=null;r.diagnosis=null;r.aiInput=null;
 delete r.variantQuestion;delete r.variantRecord;delete r.variantWarning;
 delete r.selectionPreflight;r.candidateIds=[];r.strategy=mode;r.candidateAudit=null;r.searchAttempts=[];delete r.lastModelResult;render();
 root.AiPracticeDiagnostics?.record({...trace,outcome:'mapping_check',examCount:p.exams.length,mappingTagCount:p.focus.tags.length},cfg);
 const selectionPacket={...p,original:{...p.original}};
 recoverText(selectionPacket);
 r.targets=C.mappedTargets(p,catalog,resolveConcept);
 if(mode==="bank"&&!hasCandidates){const empty=C.candidateReport(bank,selectionPacket,r.targets,q=>root.PhysicsConceptAssessment?.units(q)||[],events,r.person);r.candidateAudit=empty.counts;throw Error('没有可推荐题目。'+C.candidateSummary(empty.counts));}
 const originals=await originalImages(selectionPacket,cfg.vision);
 r.packet=JSON.parse(JSON.stringify(selectionPacket));
 // Keep the teacher's reviewed scan even when a text-only provider receives no images.
 const ref={batchId:job.trigger.batchId,subjectName:job.trigger.subject,itemName:job.trigger.itemName};
 let displayImages=originals;
 if(!cfg.vision&&root.notebookReviewStatus?.(ref)){
  const snapshots=await reviewedImages(ref).catch(()=>[]);
  displayImages=(snapshots||[]).map((data,i)=>({label:'当前原题区域 '+(i+1),data}));
 }
 A.captureOriginal(job,r,selectionPacket,displayImages);
 const preparationKey=C.hash([R.VERSION,variants?.VERSION,selectionPacket,r.targets,cfg.baseUrl,cfg.model,cfg.vision]);if(r.learningPreparation?.key!==preparationKey||r.learningPreparation?.status!=='ready'||!r.learningPreparation?.value){tell('正在分析 '+r.person.name+' 的答题表现…');const msgs=C.preparationMessages(selectionPacket,r.targets,originals),input=JSON.parse(msgs[1].content[0].text);r.learningPreparation={key:preparationKey,status:'running',rulesVersion:R.VERSION,systemPolicy:msgs[0].content,input,model:cfg.model,repairs:[]};A.capturePreparation(job,r,originals,msgs);await save();try{const value=await C.validatedCall({...cfg,trace:{...trace,stage:'preparation'},onRepair:repair=>r.learningPreparation.repairs.push(repair)},msgs,j=>C.preparation(j,selectionPacket,r.targets),controller.signal);Object.assign(r.learningPreparation,{status:'ready',value,completedAt:new Date().toISOString()});await save();}catch(e){r.learningPreparation.status='error';delete r.learningPreparation.key;throw e;}}const {evidenceSources,...intent}=r.learningPreparation.value;r.targets={...r.targets,practiceIntent:intent,preparationSourceIds:evidenceSources||[]};const selectionIndex=C.evidenceIndex(selectionPacket,r.targets);selectionPacket.practiceIntent={...intent,evidenceKeys:(evidenceSources||[]).map(id=>selectionIndex.bySource.get(id)).filter(Boolean)};r.targets.practiceIntent=selectionPacket.practiceIntent;
 let result,candidates,report;r.searchAttempts=[];
 for(let pass=1;mode!=='adapt'&&mode!=='figure'&&pass<=2;pass++){selectionPacket.searchPass=pass;report=C.candidateReport(bank,selectionPacket,r.targets,q=>root.PhysicsConceptAssessment?.units(q)||[],events,r.person);candidates=report.questions;r.candidateAudit=report.counts;r.candidateIds=[...new Set([...r.candidateIds,...candidates.map(q=>q.id)])];r.teachingContract=report.contract;
 root.AiPracticeDiagnostics?.record({...trace,outcome:'filtered',counts:report.counts,examCount:p.exams.length,targetCount:r.targets.conceptIds.length,candidateCount:candidates.length,searchPass:pass},cfg);
 if(!candidates.length){if(result||mode==="auto")break;const e=Error('没有可推荐题目。'+C.candidateSummary(report.counts)+'请到题库检查标注、题干和答案后回来重试；题库审核状态不影响选用。');e.code='no_candidates';throw e;}
 r.selectionPreflight={contract:report.contract,counts:report.counts,retrieval:report.retrieval,targets:r.targets,evidence:C.modelEvidence(selectionPacket,r.targets),candidates:candidates.map(q=>({id:q.id,stem:q.stem,answer:q.answer,difficulty:q.difficulty,profile:R.profile(q)}))};
 tell('正在为 '+r.person.name+(pass>1?' 扩大选题范围…':' 选题…'));const images=[...originals,...await questionImages(candidates)];r.imageSources=images.map(x=>x.label);const msgs=C.messages('recommendation',selectionPacket,catalog,r.targets,candidates,images);
 const prior=result?.plan.items.length?result:null;
 if(prior){
  const payload=JSON.parse(msgs[1].content[0].text);
  payload.remainingTask={requiredStep:prior.plan.unmetNeeds[0],minutes:10-prior.plan.minutes,
   alreadySelected:prior.plan.items.map(it=>bank.find(q=>q.id===it.id)?.stem)};
  payload.task+=' 已有练习保留，仅为remainingTask中的必要步骤再找至多一道完整题，严格遵守剩余时间，找不到请返回空列表并保留该缺口。';
  msgs[1].content[0].text=JSON.stringify(payload);
 }
 A.captureInput(job,r,selectionPacket,r.targets,candidates,images,msgs,cfg);let attempt;try{attempt=await C.validatedCall({...cfg,trace:{...trace,stage:'recommendation'},onRepair:repair=>{r.aiInput.repairs.push(repair);r.aiInput.attemptCount=repair.attempt;}},msgs,j=>C.recommendation(j,selectionPacket,catalog,candidates,r.targets),controller.signal);
 }catch(error){
  if(!prior||controller.signal.aborted)throw error;
  r.variantWarning='已保留现有练习，扩展检索失败，未调用改编。'+error.message;
  break;
 }
 r.searchAttempts.push({pass,counts:report.counts,retrieval:report.retrieval,actualModelInput:JSON.parse(JSON.stringify(r.aiInput)),result:attempt});await save();
 if(prior){
  const add=attempt.plan;
  if(add.items.length===1&&add.minutes+prior.plan.minutes<=10){
   const combined=[...prior.plan.items,...add.items];
   const checks=R.checkPlan({items:combined,taskReview:prior.diagnosis.taskReview},combined.map(it=>bank.find(q=>q.id===it.id)),selectionPacket,r.targets);
   if(!checks.issues.length)result={...prior,plan:{...prior.plan,items:combined,burdenSummary:[...prior.plan.burdenSummary,...add.burdenSummary],minutes:prior.plan.minutes+add.minutes,
    checks,unmetNeeds:prior.plan.unmetNeeds.slice(1),reason:prior.plan.reason+'。'+add.reason}};
  }
  break;
 }
 result=attempt;
 if(result.plan.items.length&&(mode==='bank'||!variants.needsMore(result.plan)))break;
 selectionPacket.excludeCandidateIds=[...(selectionPacket.excludeCandidateIds||[]),...candidates.map(q=>q.id)];selectionPacket.previousUnmetNeeds=result.plan.unmetNeeds;}
 if(!r.variantWarning&&mode!=='bank'&&variants.needsMore(result?.plan)){
  const record=r.variantRecord={version:variants.VERSION,mode,attempts:0,status:'pending'};
  const ctx={packet:selectionPacket,targets:r.targets,originals,bank,config:cfg,trace,mode,cache,
   plan:result?{...result.plan,sourceTaskReview:result.diagnosis.taskReview}:null,
   record,signal:controller.signal,sourceId:[job.trigger.batchId,job.trigger.itemName]};
  tell('正在根据本次考试原题改编并独立复核…');
  try{
   const built=await variants.generate(ctx);
   controller.signal.throwIfAborted();
   if(!built){
    record.status='covered';result.plan.unmetNeeds=result.plan.unmetNeeds.slice(1);
   }else{
   result=variants.attach(result,built,ctx);
   r.variantQuestion=built.q;
   record.status='verified';record.id=built.q.id;
   }
  }catch(err){
   record.status='failed';record.code=err.code||'variant_failed';
   if(controller.signal.aborted||!result?.plan.items.length)throw err;
   r.variantWarning='已保留题库练习，补题未完成。'+err.message;
  }
 }
 if(!result?.plan.items.length){const e=Error('本次已比较 '+r.searchAttempts.reduce((n,a)=>n+a.actualModelInput.candidates.length,0)+' 道候选，未生成合适练习：'+(result?.plan.unmetNeeds||[]).join('；')+'。这不代表整个题库没有适合题，具体缺口已保存在选题依据中。');e.code='unmet_practice_needs';r.lastModelResult=result;throw e;}delete job.lastWordExport;r.diagnosis=result.diagnosis;r.plan=result.plan;A.captureSelection(job,r,r.variantQuestion?[r.variantQuestion,...bank]:bank,true);r.status='ready';delete r.lastUpgradeError;delete r.lastUpgradeAttempt;r.model=cfg.model;r.providerFingerprint=providerFingerprint;r.generatedAt=new Date().toISOString();await save();
 }catch(e){r.status='error';r.error=e.message;r.errorCode=e.code||'generation_error';r.diagnosticId=e.diagnosticId||root.AiPracticeDiagnostics?.record({...trace,outcome:'error',errorCode:e.code||'preflight_error'},cfg);try{await save();}catch(storageError){r.error+='；'+storageError.message;controller.abort();}}render();}
 }finally{running=false;job.students.filter(r=>r.status==='running').forEach(r=>{r.status='error';r.error='已中断，可重试';});render();tell('已生成 '+job.students.filter(r=>r.status==='ready').length+' / '+job.students.length+' 人'+(controller.signal.aborted?'，已停止。':job.students.some(r=>r.status==='error')?'，未完成项可重试。':'，可预览或导出。'));}}
function printable(q){const media=a=>(a||[]).map(m=>({src:m.useRedraw&&m.redrawPng?m.redrawPng:m.data||m.src,optionLabel:m.optionLabel,displayWidth:m.displayWidth,placement:m.placement,sourcePlacement:m.sourcePlacement})).filter(m=>m.src);const images=media(q.images),answers=media(q.answerImages);return{id:q.id,q,stem:q.stem,answer:R.compactAnswer(q.answer),images:images.map(m=>m.src),imageDetails:images,answerImages:answers.map(m=>m.src),answerImageDetails:answers,optionImageIndexes:q.optionImageIndexes};}
async function exportable({current=false,proof=false}={}){await readBank();const selected=current?[job.students[activeIndex]]:job.students;selected.forEach(refreshSaved);if(selected.some(r=>r.status==='stale')&&(!proof||current)){render();throw Error('成绩、原卷、知识点、考试顺序或题库已变化；旧结果已保留，请手动生成更新项');}const ready=selected.filter(r=>r.status==='ready');if(!ready.length)throw Error('请先选择一名已生成的学生');if(!current&&!proof&&ready.length!==selected.length)throw Error('仍有未完成学生；可点击“导出已生成”先导出已完成学生的练习');return ready.slice().sort((a,b)=>a.person.className.localeCompare(b.person.className,'zh-CN')||a.person.name.localeCompare(b.person.name,'zh-CN')).map(r=>{if(refreshSaved(r)){render();throw Error('成绩、原卷、知识点、考试顺序或题库已变化；旧结果已保留，请手动生成更新项');}const items=r.plan.items.map(it=>{const q=pool(r).find(q=>q.id===it.id);if(!q||(q.revision||1)!==it.revision||C.signature(q)!==it.contentHash||(!q.answer&&!q.answerImages?.length))throw Error('题库题目已变化或缺失，请重新生成／恢复对应题库');return printable(q)});return{alias:'S'+(job.students.indexOf(r)+1),student:{name:r.person.name,className:r.person.className},items};});}
async function preview(){const serial=++previewSerial,plans=await exportable({current:true,proof:true});if(!dialog||serial!==previewSerial)return;activeView='preview';render();const host=$('[data-print-preview]');host.hidden=false;const result=await root.AiPracticePreview.mount(host,plans);if(serial!==previewSerial||result.cancelled)return;host.scrollTop=0;host.scrollLeft=0;host.focus?.({preventScroll:true});tell('已显示 '+plans[0].student.name+' 的打印预览。');}
async function logWordExport(plans,filename,manifest){
 const history=root.PracticeExportHistory,workspace=root.PhysicsBankWorkspace;
 if(!history||!workspace?.writeExport)return null;
 const exam=batch(),subject=job.trigger.subject;
 try{
  await workspace.writeExport(job.bankWorkspaceId??null,history.create({
   id:manifest.id,filename,source:'ai',scoreWorkspaceId:root.AppCore?.storage.workspaceId?.()??null,
   exam:{id:job.trigger.batchId,label:exam?.label||''},subject,groupLabel:job.trigger.groupLabel,layout:'single',
   items:history.snapshot(plans.flatMap(plan=>plan.items)),recipients:plans.map(({student,items})=>({
    ...student,grade:root.AppCore?.grade?.(C.match(exam,student)?.subjects?.[subject]?.grade)||'',itemIds:items.map(item=>item.id)
   }))
  }));
  return null;
 }catch(e){console.error('[学情]导出记录保存失败',e);return e;}
}
async function exportBatch(proof=false){if(exporting)return;exporting=true;const controls=[...dialog.querySelectorAll('button')].map(el=>[el,el.disabled]);controls.forEach(([el])=>el.disabled=true);tell('正在检查导出资料…');try{const plans=await exportable({proof}),origin=job,frozen=A.freezeExport(job,taskPool(),plans.map(p=>p.alias));tell('正在生成 Word…');let blob;try{blob=await root.PhysicsWordExport.createDocx({plans,title:'物理精准练习',layout:'single',answerSections:['知识点','分析','解析'],feedback:true,compactFeedback:true,pairedPages:true,exportId:frozen.manifest.id});root.AiPracticeDiagnostics?.record({stage:'word_export',outcome:proof?'partial_exported':'exported',candidateCount:plans.reduce((n,p)=>n+p.items.length,0)},config);}catch(e){root.AiPracticeDiagnostics?.record({stage:'word_export',outcome:'error',errorCode:e.code||'docx_export'},config);throw e;}if(job!==origin)throw Error('任务已切换，本次导出已取消，请重新导出');if(!blob||!blob.size)throw Error('生成的 Word 文件数据为空');job.lastWordExport=frozen;if(downloadUrl)URL.revokeObjectURL(downloadUrl);downloadUrl=URL.createObjectURL(blob);const a=document.createElement('a');a.href=downloadUrl;a.download=(proof?'物理短练习_已生成_':'物理短练习_')+plans.length+'人_'+job.id+'.docx';a.click();const historyError=await logWordExport(plans,a.download,frozen.manifest);if(proof)job.partialExportedAt=new Date().toISOString();else{job.exported=true;job.exportedAt=new Date().toISOString();}await save();const message=proof?'已导出已生成的 '+plans.length+' 人练习，其余学生可稍后重试。':'Word已导出，已附学生反馈表；选题依据与本次Word共用导出编号。';tell(message+(historyError?' 导出记录保存失败 · '+historyError.message:''),!!historyError);}finally{exporting=false;controls.forEach(([el,disabled])=>{if(el.isConnected)el.disabled=disabled;});render();}}
document.addEventListener('click',e=>{if(e.target.closest('[data-ai-start]'))start().catch(err=>{if(dialog)tell(err.message,true);else showAlert(err.message)});});
root.AiPracticeUI={prepare,start,helpers,packet,readBank,reasonReport};
})(typeof window!=='undefined'?window:globalThis);

