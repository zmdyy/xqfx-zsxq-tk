/* 物理训练题库一期：离线使用，无大模型或付费API，原题不提交公开仓库。 */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
let DB_NAME='';
let db;
const state={questions:[],events:[],basket:[],savedForLater:[],catalog:[],catalogByName:new Map(),catalogById:new Map(),meta:{},current:null,draw:null,preview:null,importSelection:null,distributionSelection:null,examSelection:null,examTypes:[]};
const SAVED_FOR_LATER_KEY='basketSavedForLaterV1';
let savingShelf=false,mirrorPracticeBasket;
const norm=s=>String(s||'').replace(/\s+/g,'').replace(/[，。；:：、,.!?？！]/g,'').toLowerCase();
function hash(str){let h=2166136261;str=String(str||'');for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)}return(h>>>0).toString(36)}
const uid=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
const now=()=>new Date().toISOString(), today=()=>now().slice(0,10);
function sourceBase(name){return String(name||'').replace(/\.(docx|doc|json)$/i,'').replace(/\(\d+\)$/,'').replace(/\s+/g,'').toLowerCase()}
function tell(msg,error){$('status').textContent=msg;$('status').className=error?'error':''}
function uniqueTags(x){return Array.from(new Set((Array.isArray(x)?x:String(x||'').split(/[;；,，、]/)).map(y=>String(y).trim()).filter(Boolean)))}
function inferType(s){for(const x of ['作图题','选择题','填空题','实验题','计算题','综合题'])if(String(s||'').includes(x.replace('题','')))return x;return '其他'}
function applyConcepts(q){if(window.PhysicsConceptAssessment){const legacyIds=!q.knowledgeMappingV1&&!q.tags?.length?(q.concept_ids||[]):[];window.PhysicsConceptAssessment.annotate(q);if(legacyIds.length)q.concept_ids=Array.from(new Set([...q.concept_ids,...legacyIds]));return}q.concept_ids=Array.from(new Set((q.tags||[]).map(x=>state.catalogByName.get(norm(x))?.concept_id).filter(Boolean)))}
function openDB(){return new Promise((yes,no)=>{let r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=()=>{for(const x of ['questions','events','settings'])if(!r.result.objectStoreNames.contains(x))r.result.createObjectStore(x,{keyPath:'id'})};r.onsuccess=()=>{const connection=r.result;connection.onversionchange=()=>connection.close();yes(connection)};r.onerror=()=>no(r.error)})}
function getAll(table){return new Promise((yes,no)=>{const r=db.transaction(table).objectStore(table).getAll();r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error)})}
function getOne(table,id){return new Promise((yes,no)=>{const r=db.transaction(table).objectStore(table).get(id);r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error)})}
function put(table,val){return new Promise((yes,no)=>{const tx=db.transaction(table,'readwrite');tx.objectStore(table).put(val);tx.oncomplete=()=>yes();tx.onerror=()=>no(tx.error||Error('本地存储失败，可能空间不足'))})}
function putManyQuestions(items){return new Promise((yes,no)=>{const tx=db.transaction('questions','readwrite');for(const q of items)tx.objectStore('questions').put(q);tx.oncomplete=()=>yes();tx.onerror=()=>no(tx.error||Error('保存失败'));});}
function del(table,id){return new Promise((yes,no)=>{const tx=db.transaction(table,'readwrite');tx.objectStore(table).delete(id);tx.oncomplete=()=>yes();tx.onerror=()=>no(tx.error)})}
async function bankSetting(key){return (await getOne('settings',key))?.value}
async function saveBankSetting(key,value){await put('settings',{id:key,value})}

 // Fix the specific legacy Word run-splitting error in already imported records.
 // Source evidence and teacher drafts are never overwritten.
 function repairImportedWordScripts(q){
  const evidence=q.sourceEvidenceV1,repair=window.PhysicsMathContent?.repairText;
  if(evidence?.kind!=='docx-extracted'||!repair)return null;
  const next={...q},fields=[];
  for(const [field,side] of [['stem','images'],['answer','answerImages']]){
   if(typeof q[field]!=='string'||q[field]!==evidence[field])continue;
   const fixed=repair(q[field]);if(fixed===q[field])continue;
   next[field]=fixed;fields.push(field);
   next[side]=(q[side]||[]).map(image=>{
    let copy=image;
    for(const key of ['sourcePlacement','placement']){
     const loc=copy[key];if(!loc)continue;
     const changed={...loc};let different=false;
     for(const attr of ['text','prefix'])if(typeof loc[attr]==='string'){
      changed[attr]=repair(loc[attr]);different||=changed[attr]!==loc[attr];
     }
     if(different)copy={...copy,[key]:changed};
    }
    return copy;
   });
  }
  if(!fields.length)return null;
  next.formulaScriptRepairV1={at:now(),fields,reason:'合并旧式Word连续上下标片段'};
  next.revision=(q.revision||1)+1;next.updatedAt=now();
  return next;
 }
 async function repairStoredWordScripts(){
  const candidates=state.questions.filter(q=>repairImportedWordScripts(q));
  if(!candidates.length)return 0;
  const repaired=new Map();
  // Re-read each record within a transaction so another tab's teacher edit is protected.
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(['questions','settings'],'readwrite'),store=tx.objectStore('questions'),settings=tx.objectStore('settings');
   for(const candidate of candidates){
    const draft=settings.get('teacher-draft:'+candidate.id);
    draft.onsuccess=()=>{
     if(draft.result?.value)return;
     const req=store.get(candidate.id);
     req.onsuccess=()=>{
      const current=req.result;if(!current||current.revision!==candidate.revision||current.stem!==candidate.stem||current.answer!==candidate.answer)return;
      const next=repairImportedWordScripts(current);
      if(next){store.put(next);repaired.set(next.id,next);}
     };
    };
   }
   tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('公式修复事务已取消'));tx.onerror=()=>reject(tx.error||Error('公式修复保存失败'));
  });
  state.questions=state.questions.map(q=>repaired.get(q.id)||q);
  return repaired.size;
 }

async function init(){try{const workspace=await window.PhysicsBankWorkspace.resolve();DB_NAME=workspace.dbName;db=await openDB();state.questions=await getAll('questions');let repairedScripts=0;try{repairedScripts=await repairStoredWordScripts()}catch(error){console.warn('[题库]旧式公式自动修复未保存',error)}state.events=await getAll('events');window.PhysicsBankWorkspace.watchExports?.(async id=>{
 if(id!==workspace.id)return;
 try{state.events=await getAll('events');window.StudentPracticeExport?.renderHistory?.();}catch(error){console.error('[题库]导出记录读取失败',error);}
 });state.savedForLater=readShelf(await bankSetting(SAVED_FOR_LATER_KEY));let m=await getOne('settings','meta');state.meta=m?m.value:{};await loadCatalog();const imports=await bankSetting('bankImportHistoryV1')||[];state.importSelection=imports.filter(r=>r.addedIds?.length).at(-1)||null;
 if(window.PracticeBasket)mirrorPracticeBasket=window.PracticeBasket.attach(workspace.id,{
  get:()=>state.basket,valid:availableForBasket,set:ids=>{state.basket=ids;invalidateWordDownload();renderBasket();}
 });
 const refreshExportHistory=window.PracticeExportHistoryView?.init(()=>getAll('events'),workspace.id);
 bind();initTeacherEditor();initBankManagement();window.PhysicsBankClassify.init({questions:()=>state.questions,getQuestion:id=>getOne('questions',id),catalogById:state.catalogById,catalogByName:state.catalogByName,save:commitClassification});window.PhysicsBankInlineDetails?.init?.({getQuestions:()=>state.questions,catalogById:state.catalogById,catalogByName:state.catalogByName,focusConcept,focusDistribution,classifyDistribution,resetDetailFilters,focusExam,addQuestion,refreshExportHistory});window.PhysicsImageRepair?.init?.({getQuestions:()=>state.questions,getEvents:()=>state.events,getMeta:()=>state.meta,backup:options=>window.PhysicsBankManagement.backup(options),save:q=>put('questions',q),onChange:()=>{invalidateWordDownload();render()}});window.PhysicsQualityReview?.init?.({getQuestions:()=>state.questions.filter(q=>!q.archivedAsDuplicate),save:q=>put('questions',q),saveMany:putManyQuestions,openEditor,updateConcepts:applyConcepts,catalogByName:state.catalogByName,getSetting:bankSetting,setSetting:saveBankSetting,onChange:()=>{invalidateWordDownload();render()}});if(window.StudentPracticeExport){await window.StudentPracticeExport.init({getEvents:()=>state.events,onSelectionChange:invalidateWordDownload})}window.WrongPractice?.init({questions:()=>state.questions,catalogById:state.catalogById,units:q=>window.PhysicsConceptAssessment?.units(q)||[{concept_ids:q.concept_ids||[],assessment_ids:q.assessment_ids||[]}],addQuestion,openEditor,inBasket:id=>state.basket.includes(id)});const params=new URLSearchParams(location.search);if(params.has('distribution_category')||params.has('distribution_type')||params.has('distribution_concept')||params.has('distribution_approved'))state.distributionSelection={category:params.get('distribution_category')||'',type:params.get('distribution_type')||'',concept:params.get('distribution_concept')||'',approved:params.get('distribution_approved')==='1'};const cid=params.get('concept_id'),cname=params.get('concept_name');if(cname){focusConcept(cname)}else if(cid){const c=state.catalogById.get(cid);if(c){setMainConcept(c.name);tell('已从知识星球定位：'+c.name)}}renderAssessmentOptions();if(params.get('assessment_id')&&$('assessmentFilter'))$('assessmentFilter').value=params.get('assessment_id');render();if(repairedScripts)tell('已自动修复 '+repairedScripts+' 道原Word题目的连续上下标，无需重新导入。');if(params.get('classify')==='1')classifyDistribution(state.distributionSelection||{})}catch(e){console.error(e);tell('题库启动失败：'+e.message,true)}}
async function loadCatalog(){try{let r=await fetch('../data/knowledge/exam-annotation-catalog.json');if(!r.ok)throw Error('HTTP '+r.status);let j=await r.json();state.catalog=j.concepts||[];state.catalog.forEach(c=>{state.catalogByName.set(norm(c.name),c);state.catalogById.set(c.concept_id,c)});window.PhysicsConceptAssessment?.configure(window.CONCEPT_ASSESSMENT_CATALOG);state.questions.forEach(applyConcepts);renderAssessmentOptions()}catch(e){tell('知识点目录暂不可用，仍可通过题目文字检索。',true)}}
function scoreAssignmentScope(){return window.StudentPracticeExport?.linkedScoreWorkspaceId?.()||null;}
function matchesAssignmentScope(event,scope){return !scope||event.scoreWorkspaceId===scope;}
function actualAssignments(id,cls){const scope=cls?scoreAssignmentScope():null;return state.events.filter(e=>e.status==='assigned'&&matchesAssignmentScope(e,scope)&&(!cls||e.className===cls)&&e.items.some(t=>t.id.split('::')[0]===id))}
function usedRecently(id,cls){return actualAssignments(id,cls).some(e=>new Date(e.date).getTime()>Date.now()-30*86400000)}
function tagMatches(q,label){
if(window.PhysicsConceptAssessment){const cid=window.PhysicsConceptAssessment.resolve(label);if(cid){applyConcepts(q);return (q.concept_ids||[]).includes(cid)}}
const target=norm(label);if(!target)return true;
if((q.tags||[]).some(t=>{const v=norm(t);return v===target||(Math.min(v.length,target.length)>=3&&(v.includes(target)||target.includes(v)))}))return true;
const cid=state.catalogByName.get(target)?.concept_id;return Boolean(cid&&(q.concept_ids||[]).includes(cid))
}
function matchesModule(question,module,primaryOnly=false){
 if(primaryOnly)return state.catalogById.get(question.primary_concept_id)?.module===module;
 return (question.concept_ids||[]).some(id=>state.catalogById.get(id)?.module===module)||
  (question.tags||[]).some(tag=>state.catalogByName.get(norm(tag))?.module===module);
}
const searchKeywords=[];
function searchTerms(){
 return [...new Set([...searchKeywords,$('search').value].map(norm).filter(Boolean))];
}
function searchHits(q,terms){
 const direct=norm([q.stem,...(q.parts||[]).map(p=>p.stem),window.PhysicsQuestionSources?.search(q)||q.source,q.sourceNo,q.type].join(' '));
 const labels=[...(q.tags||[]),...(q.parts||[]).flatMap(p=>p.tags||[]),...(q.concept_ids||[]).map(id=>state.catalogById.get(id)?.name||id),...(window.PhysicsConceptAssessment?.methodNames(q.assessment_ids)||[])];
 const safe=window.PhysicsQualityDiagnostics?.safeKnowledgeLabels(q,labels,{catalogById:state.catalogById,catalogByName:state.catalogByName})||labels;
 const knowledge=norm(safe.join(' '));
 return terms.reduce((count,term)=>count+Number(direct.includes(term)||knowledge.includes(term)),0);
}
const isSearchComposition=event=>event.isComposing||event.keyCode===229;
function renderSearchKeywords(){
 const host=$('searchKeywords');
 if(!host)return;
 const search=$('search');
 search.placeholder=searchKeywords.length?'添加关键词（回车）':'搜索题干、知识点、别名、考法、题号或来源，回车添加关键词';
 host.replaceChildren(...searchKeywords.map((keyword,index)=>{
  const chip=document.createElement('span'),label=document.createElement('button'),remove=document.createElement('button');
  chip.className='bank-search-keyword';
  label.type=remove.type='button';
  label.textContent=keyword;label.title=keyword;label.setAttribute('aria-label','编辑关键词 '+keyword);
  remove.textContent='×';remove.setAttribute('aria-label','移除关键词 '+keyword);
  label.onclick=()=>editSearchKeyword(index,label);
  remove.onclick=()=>{searchKeywords.splice(index,1);renderSearchKeywords();render();search.focus();};
  chip.append(label,remove);return chip;
 }));
}
function editSearchKeyword(index,label){
 const editor=document.createElement('input');
 editor.type='text';editor.className='bank-keyword-editor';editor.enterKeyHint='done';
 editor.value=searchKeywords[index];editor.setAttribute('aria-label','修改关键词');
 let editing=true;
 function finish(save,focus){
  if(!editing)return;
  editing=false;
  const value=editor.value.trim(),normalized=norm(value);
  if(save&&normalized){
   if(searchKeywords.some((word,i)=>i!==index&&norm(word)===normalized))searchKeywords.splice(index,1);
   else searchKeywords[index]=value;
   renderSearchKeywords();render();
   ($('searchKeywords').children[index]?.firstElementChild||$('search')).focus();
  }else{
   editor.replaceWith(label);
   if(focus)label.focus();
  }
 }
 editor.addEventListener('keydown',event=>{
  if(isSearchComposition(event))return;
  if(event.key!=='Enter'&&event.key!=='Escape')return;
  event.preventDefault();finish(event.key==='Enter',true);
 });
 editor.addEventListener('blur',()=>finish(false,false));
 label.replaceWith(editor);editor.focus();editor.select();
}
function clearSearch(){
 searchKeywords.length=0;$('search').value='';renderSearchKeywords();
}
function bindSearch(){
 const search=$('search');
 search.addEventListener('input',render);
 search.addEventListener('keydown',event=>{
  if(event.key!=='Enter'||isSearchComposition(event))return;
  const value=search.value.trim(),normalized=norm(value);
  if(!normalized)return;
  event.preventDefault();
  if(!searchKeywords.some(word=>norm(word)===normalized))searchKeywords.push(value);
  search.value='';renderSearchKeywords();render();
 });
 $('bankSearchField').addEventListener('click',event=>{if(event.target===event.currentTarget)search.focus();});
}
function renderAssessmentOptions(){const field=$('assessmentFilter');if(!field||!window.PhysicsConceptAssessment)return;const old=field.value,A=window.PhysicsConceptAssessment,cid=A.resolve($('conceptFilter').value);const available=new Map();for(const q of state.questions.filter(x=>!x.archivedAsDuplicate)){for(const p of A.units(q)){if(cid&&!p.concept_ids.includes(cid))continue;const module=$('conceptModule')?.value;if(!cid&&module&&!p.concept_ids.some(id=>state.catalogById.get(id)?.module===module))continue;for(const id of p.assessment_ids){available.set(id,(available.get(id)||0)+1)}}}field.innerHTML='<option value="">全部考法</option>'+[...available].map(([id,n])=>'<option value="'+esc(id)+'">'+esc(A.methodNames([id])[0])+'（'+n+'个任务）</option>').join('');field.value=available.has(old)?old:'';}
function matches(q,terms=searchTerms(),hits){if(q.archivedAsDuplicate)return false;if(state.examTypes.length&&!state.examTypes.includes(q.type))return false;if(state.examSelection&&!state.examSelection.conceptIds.some(id=>(q.concept_ids||[]).includes(id)||q.primary_concept_id===id||tagMatches(q,state.catalogById.get(id)?.name||id)))return false;if(state.distributionSelection&&!window.PhysicsBankDistribution.matches(q,state.distributionSelection,{catalogById:state.catalogById,catalogByName:state.catalogByName}))return false;if($('sourceFilter')?.value&&!window.PhysicsQuestionSources.refs(q).some(r=>r.file===$('sourceFilter').value))return false;if($('batchFilter')?.value==='added'&&!state.importSelection?.addedIds?.includes(q.id))return false;const method=$('assessmentFilter')?.value||'',role=$('conceptRoleFilter')?.value||'any';if(window.PhysicsConceptAssessment&&(method||role==='primary'||$('relationFilter').value==='cross')){if(!window.PhysicsConceptAssessment.matches(q,{primary:$('conceptFilter').value,related:$('conceptFilter2').value,assessment:method,primaryOnly:role==='primary',relation:$('relationFilter').value}))return false;}const a=$('conceptFilter').value,b=$('conceptFilter2').value,m=$('relationFilter').value;
const mainModule=$('conceptModule')?.value,relatedModule=$('relatedModule')?.value;
const active=[a||mainModule,b||relatedModule],checks=[];
if(active[0])checks.push(a?tagMatches(q,a):matchesModule(q,mainModule,role==='primary'));
if(active[1])checks.push(b?tagMatches(q,b):matchesModule(q,relatedModule));
if(checks.length&&!(m==='any'?checks.some(Boolean):checks.every(Boolean)))return false;if(m==='cross'&&q.relation!=='cross')return false;if(m==='parallel'&&!['parallel','options'].includes(q.relation))return false;
if($('typeFilter').value&&q.type!==$('typeFilter').value)return false;if($('difficultyFilter').value&&q.difficulty!==$('difficultyFilter').value)return false;if($('reviewFilter').value&&q.review!==$('reviewFilter').value)return false;let status=$('usedFilter').value,cls=$('classFilter').value.trim();if(status==='unused'&&actualAssignments(q.id,'').length)return false;if(status==='used'&&!actualAssignments(q.id,'').length)return false;if(status==='recent'&&usedRecently(q.id,cls))return false;
 if(!terms.length)return true;
 const count=searchHits(q,terms);
 if(count&&hits)hits.set(q,count);
 return count>0;
}
function mediaSrc(img){return img&&img.useRedraw&&img.redrawPng?img.redrawPng:(img?.data||img?.src||'')}
function findQuestion(id){return state.questions.find(q=>q.id===id.split('::')[0])}
function selectedLabel(id){const q=findQuestion(id);if(!q)return '题目不存在';let pi=id.split('::')[1],p=(q.parts||[]).find(x=>x.id===pi);return(q.sourceNo||'')+(p?p.label:'')+' · '+(p?p.stem:q.stem||'').slice(0,36)}
function addQuestion(id){if(state.basket.includes(id))return tell('这道题已经在试题篮');let parent=id.split('::')[0];if(state.basket.some(x=>x.split('::')[0]===parent&&(x===parent||id===parent)))return tell('不能同时加入整题和该题的某个小问。',true);state.basket.push(id);invalidateWordDownload();renderBasket();tell('已加入试题篮：'+selectedLabel(id))}

const CONCEPT_PICKERS=[
 {id:'mainConceptPicker',moduleId:'conceptModule',valueId:'conceptFilter',captionId:'mainConceptValue',empty:'全部知识点'},
 {id:'relatedConceptPicker',moduleId:'relatedModule',valueId:'conceptFilter2',captionId:'relatedConceptValue',empty:'不限'}
];
function updateConceptCaptions(){
 for(const picker of CONCEPT_PICKERS){
  const caption=$(picker.captionId);
  if(!caption)continue;
  const module=$(picker.moduleId).value,concept=$(picker.valueId).value;
  caption.textContent=module?(concept?module+' / '+concept:module+' · 全部知识点'):concept||picker.empty;
 }
}
function setMainConcept(label){
 const concept=state.catalogByName.get(norm(label));
 if($('conceptModule'))$('conceptModule').value=concept?.module||'';
 $('conceptFilter').value=concept?.name||label;
 updateConceptCaptions();
}
function bindConceptPickers(){
 for(const picker of CONCEPT_PICKERS){
  const details=$(picker.id);
  if(!details)continue;
  const summary=details.querySelector('summary');
  const categories=details.querySelector('.bank-module-choices');
  const panel=details.querySelector('.bank-concept-panel');
  const options=details.querySelector('.bank-concept-options');
  const alignPanel=()=>{
   if(!details.open)return;
   const host=details.closest('.bank-knowledge-controls').getBoundingClientRect();
   panel.style.left=Math.max(0,Math.min(summary.getBoundingClientRect().left-host.left,host.width-panel.offsetWidth))+'px';
  };
  const modules=[...new Set(state.catalog.map(concept=>concept.module).filter(Boolean))];
  categories.innerHTML=['',...modules].map(module=>'<button type="button" data-concept-module="'+esc(module)+'" aria-pressed="false">'+esc(module||'全部大类')+'</button>').join('');
  let browsing='';
  function browse(module){
   browsing=module;
   const groups=new Map();
   for(const concept of state.catalog){
    if(!module||concept.module!==module)continue;
    const chapter=(module?'':concept.module+' · ')+(concept.chapter||'其他');
    if(!groups.has(chapter))groups.set(chapter,[]);
    groups.get(chapter).push(concept.name);
   }
   const selected=$(picker.valueId).value,currentModule=$(picker.moduleId).value;
   const option=(value,label,all=false)=>'<button type="button" data-concept-value="'+esc(value)+'" aria-pressed="'+(selected===value&&(!all||currentModule===module))+'"'+(all?' class="bank-concept-all"':'')+'>'+esc(label)+'</button>';
   options.innerHTML=option('',module?'全部'+module+'知识点':picker.empty,true)+
    (module?'':'<p class="bank-concept-guide">从左侧选择大类，查看该类知识点。</p>')+[...groups].map(([chapter,names])=>
    '<section class="bank-concept-section"><h4>'+esc(chapter)+'</h4><div class="bank-concept-list">'+names.map(name=>option(name,name)).join('')+'</div></section>').join('');
   categories.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.conceptModule===module)));
   options.scrollTop=0;
  }
  details.addEventListener('toggle',()=>{
   if(!details.open)return;
   browse($(picker.moduleId).value);
   alignPanel();
  });
  window.addEventListener('resize',alignPanel);
  categories.addEventListener('click',event=>{
   const button=event.target.closest('[data-concept-module]');
   if(button)browse(button.dataset.conceptModule);
  });
  options.addEventListener('click',event=>{
   const button=event.target.closest('[data-concept-value]');
   if(!button)return;
   const value=button.dataset.conceptValue;
   $(picker.valueId).value=value;
   $(picker.moduleId).value=value?(state.catalogByName.get(norm(value))?.module||browsing):browsing;
   updateConceptCaptions();
   if(picker.valueId==='conceptFilter')renderAssessmentOptions();
   render();
   details.open=false;
   summary.focus();
  });
  details.addEventListener('keydown',event=>{
   if(event.key!=='Escape'||!details.open)return;
   event.preventDefault();
   event.stopPropagation();
   details.open=false;
   summary.focus();
  });
  document.addEventListener('click',event=>{
   if(details.open&&!details.contains(event.target))details.open=false;
  });
 }
 updateConceptCaptions();
}
function focusConcept(label){
 setMainConcept(label);
 for(const id of ['relatedModule','typeFilter','difficultyFilter','usedFilter','reviewFilter','assessmentFilter'])if($(id))$(id).value='';
 $('conceptFilter2').value='';
 updateConceptCaptions();
 if($('conceptRoleFilter'))$('conceptRoleFilter').value='any';
 renderAssessmentOptions();
 $('relationFilter').value='any';clearSearch();render();
 tell('已筛选知识点：'+label);
}
function classifyDistribution(filter){window.PhysicsBankClassify.open(filter)}
async function commitClassification(base,choice){
 const saved=await new Promise((resolve,reject)=>{const tx=db.transaction('questions','readwrite'),store=tx.objectStore('questions'),r=store.get(base.id);let next,error;
 r.onsuccess=()=>{try{const current=r.result;if(!current||(current.revision||0)!==(base.revision||0)||!window.PhysicsBankPackage.equal(current,base))throw Error('此题已被其他操作修改，请重开分类界面后核对。');
 next=structuredClone(current);const before={physicsCategoryV1:current.physicsCategoryV1??null,primary_concept_id:current.primary_concept_id??null,tags:current.tags||[]};
 if(choice.category)next.physicsCategoryV1={category:choice.category,source:'teacher',at:now()};else delete next.physicsCategoryV1;
 if(choice.refine){next.primary_concept_id=choice.primary||null;next.tags=uniqueTags([...(current.tags||[]),...[choice.primary,...choice.related].map(id=>state.catalogById.get(id)?.name).filter(Boolean)]);applyConcepts(next)}
 next.revision=(current.revision||0)+1;next.teacherEditedAt=now();next.updatedAt=now();next.qualityEditHistory=[...(current.qualityEditHistory||[]),{at:now(),source:'physics-classification',before,changes:{physicsCategoryV1:next.physicsCategoryV1??null,primary_concept_id:next.primary_concept_id??null,tags:next.tags}}];store.put(next);
 }catch(e){error=e;tx.abort()}};tx.oncomplete=()=>resolve(next);tx.onabort=()=>reject(error||tx.error||Error('分类保存失败'));tx.onerror=()=>{};
 });const i=state.questions.findIndex(q=>q.id===saved.id);if(i>=0)state.questions[i]=saved;render();return saved;
}
function focusExam(filter){
 resetQuestionFilters();state.examSelection={conceptIds:filter.conceptIds,label:filter.label};
 if(filter.types.length===1)$('typeFilter').value=filter.types[0];else state.examTypes=[...filter.types];
 render();tell('考情选题：'+filter.label+'。暂无匹配时，可取消题型或知识点标签放宽范围。');
}
function focusDistribution(filter){
 resetQuestionFilters();state.distributionSelection=filter;render();$('results').scrollIntoView({behavior:'smooth',block:'start'});tell('已按旭日图主归属筛选题目。');
}
function resetDetailFilters(){
 $('detailScope').value='all';
 $('detailMetric').value='type';
 $('detailTop').value='20';
 $('detailSearch').value='';
 window.PhysicsBankInlineDetails?.refreshIfOpen?.();
}
const BANK_FILTER_IDS=['conceptModule','conceptFilter','relatedModule','conceptFilter2','relationFilter','typeFilter','difficultyFilter','reviewFilter','usedFilter','classFilter','assessmentFilter','conceptRoleFilter','sourceFilter','batchFilter'];
function resetQuestionFilters(){
 state.examSelection=null;state.examTypes=[];
 clearSearch();
 state.distributionSelection=null;if(typeof location!=='undefined'&&location.search.includes('distribution_')){const url=new URL(location.href);for(const key of [...url.searchParams.keys()])if(key.startsWith('distribution_'))url.searchParams.delete(key);history.replaceState(history.state,'',url)};
 for(const id of BANK_FILTER_IDS){
   const field=$(id);
   if(field)field.value=['relationFilter','conceptRoleFilter'].includes(id)?'any':id==='classFilter'?'801':'';
 }
 $('advancedFilters').hidden=true;
 updateConceptCaptions();
 if($('conceptModule'))renderAssessmentOptions();
 render();
 tell('筛选条件已重置');
}
function renderActiveFilters(){
 const host=$('activeFilterSummary');
 if(!host)return;
 const names={
   conceptModule:'主要大类',relatedModule:'关联大类',conceptFilter:'主要知识点',conceptFilter2:'关联知识点',
   relationFilter:'知识点关系',typeFilter:'题型',difficultyFilter:'难度',
   reviewFilter:'审核状态',usedFilter:'布置记录',classFilter:'班级',assessmentFilter:'考法',conceptRoleFilter:'角色',sourceFilter:'试卷来源',batchFilter:'导入范围'
 };
 const active=[];
 let advancedCount=0;
 if(state.examTypes.length)active.push({id:'examTypes',label:'考情题型：'+state.examTypes.join(' / ')});
 if(state.examSelection)active.push({id:'exam',label:'考情知识点：'+state.examSelection.conceptIds.map(id=>state.catalogById.get(id)?.name||id).join(' / ')});
 if(state.distributionSelection){const f=state.distributionSelection;active.push({id:'distribution',label:'旭日图范围：'+([f.category,f.type,f.concept==='category-only'?'知识点待细化':f.concept==='pending'?'主知识点待确认':state.catalogById.get(f.concept)?.name,f.approved?'已审核':''].filter(Boolean).join(' / ')||'全部题目')})}
 for(const id of BANK_FILTER_IDS){
   const field=$(id),value=(field?.value||'').trim();
   if(!value||(['relationFilter','conceptRoleFilter'].includes(id)&&value==='any')||(id==='classFilter'&&(value==='801'||!$('usedFilter').value)))continue;
   const selected=field.tagName==='SELECT'?field.options[field.selectedIndex]?.textContent:value;
   active.push({id,label:names[id]+'：'+(selected||value)});
   if(id==='typeFilter')continue;
   if((id==='conceptModule'&&$('conceptFilter').value)||(id==='relatedModule'&&$('conceptFilter2').value))continue;
   if(id==='classFilter'&&$('usedFilter').value!=='recent')continue;
   advancedCount++;
 }
 const expanded=!$('advancedFilters').hidden;
 $('moreFiltersBtn').setAttribute('aria-expanded',String(expanded));
 $('moreFiltersLabel').textContent=expanded?'收起筛选':'更多筛选'+(advancedCount?' · '+advancedCount:'');
 host.hidden=!active.length;
 host.innerHTML=active.length?
   '<span>当前筛选</span>'+active.map(x=>
     '<button type="button" class="bank-filter-chip" data-clear-filter="'+x.id+'" aria-label="移除'+esc(x.label)+'">'+esc(x.label)+' ×</button>'
   ).join(''):'';
}

function questionCard(q){let name=({'cross':'真实交叉','single':'单知识点','parallel':'并列小问','options':'选项辨析','pending':'关系待审'})[q.relation||'pending'];let quality=q.hasMath?' ⚠ Word公式需逐题核对':'';let pics=(q.images||[]).slice(0,3).map((x,index)=>'<img data-image-index="'+index+'" alt="原题图" loading="lazy" decoding="async">').join('');let parts=(q.parts||[]).map(p=>'<div class="basket-item"><span class="title">'+esc(p.label+' '+p.stem.slice(0,40))+'</span><button class="small" data-similar="'+esc(q.id+'::'+p.id)+'">找相似题</button><button class="small" data-add="'+esc(q.id+'::'+p.id)+'">＋此小问</button></div>').join('');
return '<article class="qcard"><div class="qtop"><strong>'+esc(q.type+' · 第'+(q.sourceNo||'?')+'题')+'</strong><div class="right"><span class="tag">'+esc(q.difficulty||'难度待审')+'</span><span class="tag q-review '+(q.review==='approved'?'approved':'q-pending')+'">'+(q.review==='approved'?'已审核':'待审核')+'</span></div></div><div class="qsource"><strong title="'+esc(q.source||'')+'">'+esc(window.PhysicsQuestionSources?.title(q)||q.source)+'</strong>'+esc(name)+(quality?' · '+esc(quality):'')+' · 已布置 '+actualAssignments(q.id,'').length+' 次</div>'+sourceDetails(q)+'<div class="qstem">'+(window.PhysicsMathContent?window.PhysicsMathContent.html(window.PhysicsMathContent.preview(window.PhysicsPaperLayout.fillBlanks(q.stem||''),600)):esc((q.stem||'').slice(0,260)))+'</div><div class="qimage">'+pics+'</div><div class="qfooter"><div class="qfootleft">'+(q.concept_ids?.length?q.concept_ids.map(id=>state.catalogById.get(id)?.name||id):q.tags||[]).slice(0,8).map(x=>'<span class="tag">'+esc(x)+'</span>').join('')+'</div><div class="qfootright"><button class="small" data-split="'+esc(q.id)+'">识别独立小问</button><button class="small" data-similar="'+esc(q.id)+'">找相似题</button><button class="small" data-edit="'+esc(q.id)+'">编辑 / 审核</button><button class="small primary" data-add="'+esc(q.id)+'">＋整题</button></div></div>'+(parts?'<details><summary>独立子题 ('+q.parts.length+')</summary>'+parts+'</details>':'')+'</article>'}

let resultObserver=null,resultKey='',renderedQuestions=0;
const RESULT_BATCH=48;
const cardSources=new WeakMap();
function ensureResultObserver(){
 if(resultObserver||typeof IntersectionObserver!=='function')return;
 resultObserver=new IntersectionObserver(entries=>{
  for(const entry of entries){
   if(!entry.isIntersecting)continue;
   const load=cardSources.get(entry.target);
   resultObserver.unobserve(entry.target);
   cardSources.delete(entry.target);
   if(entry.target.isConnected)load?.();
  }
 },{rootMargin:'480px 0px'});
}
function showQuestionResults(questions,reset){
 const host=$('results'),scrollTop=host.scrollTop;
 ensureResultObserver();
 resultObserver?.disconnect();
 renderedQuestions=reset?0:Math.min(renderedQuestions,questions.length);
 if(!questions.length){
  host.innerHTML='<p class="empty">未找到题目。可以导入原始 Word，或调整筛选条件。</p>';
  return;
 }
 const observe=(target,load)=>{cardSources.set(target,load);resultObserver.observe(target);};
 const prepare=(card,question)=>{
  card.querySelectorAll('img[data-image-index]').forEach(image=>{
   const load=()=>{const src=mediaSrc(question.images?.[Number(image.dataset.imageIndex)]);if(src)image.src=src;};
   if(resultObserver)observe(image,load);else load();
  });
 };
 if(!host.replaceChildren){
  host.innerHTML=questions.map(questionCard).join('');
  return;
 }
 host.replaceChildren();
 const tail=document.createElement('div');
 tail.className='bank-result-tail';
 tail.setAttribute('aria-hidden','true');
 host.append(tail);
 function append(limit){
  const batch=questions.slice(renderedQuestions,limit),template=document.createElement('template');
  template.innerHTML=batch.map(questionCard).join('');
  const cards=[...template.content.children];
  tail.before(template.content);
  cards.forEach((card,i)=>prepare(card,batch[i]));
  renderedQuestions+=batch.length;
  if(renderedQuestions<questions.length)observe(tail,()=>append(renderedQuestions+RESULT_BATCH));
  else tail.remove();
 }
 const count=renderedQuestions;
 renderedQuestions=0;
 append(resultObserver?Math.max(RESULT_BATCH,count):questions.length);
 host.scrollTop=reset?0:scrollTop;
 if(reset&&host.getBoundingClientRect().top<0)host.closest('.library')?.scrollIntoView({block:'start'});
}
function render(){
 refreshSourceFilters();
 const terms=searchTerms(),hits=terms.length>1?new Map():null;
 const qs=state.questions.filter(q=>matches(q,terms,hits));
 if(hits)qs.sort((a,b)=>hits.get(b)-hits.get(a));
 $('count').textContent='共 '+qs.length+' 道';
 const key=JSON.stringify([terms,BANK_FILTER_IDS.map(id=>$(id)?.value),state.examSelection,state.examTypes,state.distributionSelection]);
 showQuestionResults(qs,resultKey!==''&&key!==resultKey);
 resultKey=key;
 renderBasket();renderUsage();renderActiveFilters();window.StudentPracticeExport?.renderHistory?.();window.PhysicsBankInlineDetails?.refreshIfOpen?.();
}
function readShelf(value){
 return Array.isArray(value)?[...new Set(value.filter(id=>typeof id==='string'&&id))]:[];
}
function availableForBasket(id){
 const q=findQuestion(id),part=id.split('::')[1];
 return q&&!q.archivedAsDuplicate&&(!part||(q.parts||[]).some(p=>String(p.id)===part));
}
function renderShelf(){
 const list=$('savedBasketList');
 if(!list)return;
 $('savedBasketCount').textContent=state.savedForLater.length+'道';
 $('parkBasketBtn').disabled=savingShelf||!state.basket.length;
 list.innerHTML=state.savedForLater.length?state.savedForLater.map(id=>{
  const available=availableForBasket(id),inBasket=state.basket.includes(id);
  return '<div class="basket-item"><span class="title">'+esc(available?selectedLabel(id):'题目已删除或不可用')+'</span>'
   +'<button type="button" data-shelf-add="'+esc(id)+'"'+(!available||inBasket?' disabled':'')+'>'+(inBasket?'已在篮中':'加回试题篮')+'</button>'
   +'<button type="button" data-shelf-remove="'+esc(id)+'"'+(savingShelf?' disabled':'')+' aria-label="移出暂存" title="移出暂存">×</button></div>';
 }).join(''):'<p class="hint">暂无暂存题目。</p>';
}
function renderBasket(){
 mirrorPracticeBasket?.(state.basket);
 window.WrongPractice?.render();
 $('basketCount').textContent=state.basket.length+'道';
 $('basket').innerHTML=state.basket.length?state.basket.map((id,i)=>
  '<div class="basket-item"><span class="title">'+esc((i+1)+'. '+selectedLabel(id))+'</span>'
  +'<button type="button" data-park="'+esc(id)+'"'+(savingShelf?' disabled':'')+'>暂存</button>'
  +'<button aria-label="上移" data-up="'+i+'" '+(!i?'disabled':'')+'>↑</button>'
  +'<button aria-label="下移" data-down="'+i+'" '+(i===state.basket.length-1?'disabled':'')+'>↓</button>'
  +'<button aria-label="移出试题篮" data-remove="'+i+'">×</button></div>'
 ).join(''):'<p class="hint">尚未选题；可选整题或经审核的独立小问。</p>';
 renderShelf();
}
async function changeShelf(next,afterSave){
 if(savingShelf)return;
 savingShelf=true;
 renderBasket();
 try{
  await saveBankSetting(SAVED_FOR_LATER_KEY,next);
  state.savedForLater=next;
  afterSave?.();
 }catch(error){tell('暂存更新失败：'+error.message,true);}
 finally{savingShelf=false;renderBasket();}
}
function parkQuestions(ids){
 if(!ids.length||savingShelf)return;
 const parked=new Set(ids);
 return changeShelf([...new Set([...state.savedForLater,...ids])],()=>{
  state.basket=state.basket.filter(id=>!parked.has(id));
  invalidateWordDownload();
  tell('已暂存 '+ids.length+' 道题。');
 });
}

function renderUsage(){let cls=$('classFilter').value.trim(),scope=scoreAssignmentScope();let list=state.events.filter(e=>e.status==='assigned'&&matchesAssignmentScope(e,scope)&&(!cls||e.className===cls)).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,12);$('usageSummary').innerHTML=list.length?list.map(e=>'<div class="event"><b>'+esc(e.className)+'</b> · '+esc(e.date.slice(0,10))+' · '+e.items.length+'题<br>'+esc(e.title||'精准练习')+'<br><button class="small" data-feedback-event="'+esc(e.id)+'">录入反馈</button> <button class="small" data-cancel-event="'+esc(e.id)+'">撤回布置</button>'+(e.feedback?'<br>'+esc(e.feedback.note||'已反馈'):'')+'</div>').join(''):'<p class="hint">本班尚无已确认的使用记录。</p>'}
function indexEntry(q,meta){
 for(const {file,no} of q.sourceRefs||[{file:q.source,no:q.sourceNo}]){
  const entry=meta[sourceBase(file)]?.[no];if(entry)return entry;
 }
}
function applyIndex(q,meta=state.meta){
 const entry=indexEntry(q,meta);if(!entry)return false;
 q.difficulty=q.difficulty||entry.difficulty;q.type=q.type==='其他'?entry.type:q.type;
 q.tags=q.tags?.length?q.tags:entry.tags;applyConcepts(q);return true;
}
async function parseDocIndex(file){
 const buf=await file.arrayBuffer();let txt=new TextDecoder('utf-8').decode(buf);if((txt.match(/�/g)||[]).length>15)txt=new TextDecoder('gb18030').decode(buf);
 if(!/<table/i.test(txt))throw Error('旧版二进制 DOC 请先另存为 DOCX。');
 const doc=new DOMParser().parseFromString(txt,'text/html'),base=sourceBase(file.name),previous=await getOne('settings','meta'),meta=window.PhysicsBankPackage.clone(previous?.value||{});let section='',count=0;
 meta[base]=meta[base]||{};
 for(const tr of doc.querySelectorAll('tr')){const cells=tr.querySelectorAll('td');if(cells.length===1){section=cells[0].textContent;continue}if(cells.length<3)continue;const no=cells[0].textContent.trim();if(!/^\d+$/.test(no))continue;meta[base][no]={difficulty:cells[1].textContent.trim(),tags:uniqueTags(cells[2].textContent),type:inferType(section)};count++}
 const original=await readImportQuestions(state.questions.filter(q=>indexEntry(q,meta)).map(q=>q.id));
 const changed=original.map(q=>({...q})).filter(q=>applyIndex(q,meta));
 await commitImportedQuestions(changed,original,[{record:{id:'meta',value:meta},previous:previous||null}]);mergeImportedRows(changed);state.meta=meta;
 return {summary:'目录导入：识别 '+count+' 条；更新现有原题 '+changed.length+' 条。'};
}

function sameMedia(a,b){return a.length===b.length&&a.every((m,i)=>hash(m.data||'')===hash(b[i]?.data||''))}
function parseDocxBlocks(blocks){
 // Topic documents use category-scoped numbering and picture answers.
 function parseTopicBlocks(blocks) {
 const clean=x=>String(x||'').replace(/\u200b/g,'').trim();
 const top=/^类型\s*(?:[0-9０-９一二三四五六七八九十]+\s*[、.．:]?\s*)?([\u3400-\u9fff][\u3400-\u9fff、·与及（）() ]{0,39})$/;
 const sub=/^[（(][一二三四五六七八九十]+[）)]\s*(.{2,40})$/;
 const answerTitle=/^(?:参考)?答案(?:与解析|及解析|解析部分|解析)?\s*[:：]?$/;
 const numbered=/^(\d{1,3})[．.、]\s*([\s\S]+)$/;
 const explain=/^(?:.{0,12}规范化要求|.{0,12}依据的原理|知识梳理|方法总结|解题技巧|作图依据)\s*[:：]$/;
 const task=/请|求[：:]|求出|画出|作出|标出|补充完整|连接完整|如图|图\s*\d/;
 const groups=new Map(),questions=[],answers=new Map(),warnings=[];
 let group='',section='',phase='question',current=null,teaching=false,pending=[],type='其他',hint=false,notes=[],groupNotes=[];
 const add=(q,b,t=clean(b.text))=>{
  if(!q)return;
  const original=clean(b.text);t=clean(t);
  if(t)q.text+=(q.text?'\n':'')+t;
  q.images.push(...(b.images||[]));
  q.blocks.push({...b,text:t,removed:Math.max(0,original.length-t.length)});
 };
 const figureOnly=t=>/^(?:图\s*\d{1,3}\s*)+$/.test(t);
 const newAnswer=(no,b,t)=>{
  const key=group+'-'+no;
  if(answers.has(key)){warnings.push('参考答案重复：'+key+'，请审核');return null;}
  if(!groups.get(group)?.some(q=>q.localNo===String(no))){warnings.push('未找到对应题干的答案：'+key);return null;}
  const a={n:key,text:'',images:[],blocks:[]};add(a,b,t);answers.set(key,a);return a;
 };
 const flushPending=()=>{if(pending.length){warnings.push('答案图片数量或位置不明确：'+pending.map(a=>a.n).join('、'));pending=[];}};
 for(const b of blocks){
  const txt=clean(b.text),imgs=b.images||[],head=!b.table&&txt.match(top);
  if(!b.table&&answerTitle.test(txt)){
   phase='answer';group='';current=null;teaching=false;pending=[];continue;
  }
  if(head){
   flushPending();group=clean(head[1]);section='';current=null;teaching=false;hint=false;notes=[];groupNotes=[];
   if(phase==='question'){
    if(groups.has(group))throw Error('专题分类标题重复：'+group+'，请核对原卷');
    groups.set(group,[]);
   }else if(!groups.has(group))warnings.push('未知答案分类：'+group);
   continue;
  }
  if(!group){
   if(phase==='question'&&/专题.{0,15}作图/.test(txt))type='作图题';
   if(phase==='question'&&/专题.{0,15}计算/.test(txt))type='计算题';
   continue;
  }
  if(phase==='answer'){
   const refs=[...txt.matchAll(/(?:^|\s+)(\d{1,3})[．.、]\s*(如图\s*\d{1,3}\s*所示)/g)];
   if(refs.length>1&&txt.replace(/(?:^|\s+)\d{1,3}[．.、]\s*如图\s*\d{1,3}\s*所示/g,'').trim()===''){
    flushPending();current=null;
    pending=refs.map(m=>newAnswer(m[1],{...b,text:m[2],images:[]},m[2])).filter(Boolean);
    if(imgs.length===pending.length){pending.forEach((a,i)=>add(a,{...b,text:'',images:[imgs[i]]},''));pending=[];}
    else if(imgs.length)flushPending();
    continue;
   }
   if(pending.length){
    if(!txt&&imgs.length===pending.length){pending.forEach((a,i)=>add(a,{...b,text:'',images:[imgs[i]]},''));pending=[];continue;}
    if(!txt&&!imgs.length)continue;
    flushPending();
   }
   if(figureOnly(txt)&&!imgs.length)continue;
   const m=!b.table&&txt.match(numbered);
   if(m){
    current=newAnswer(m[1],b,m[2]);continue;
   }
   if(current)add(current,b);
   continue;
  }
  if(!b.table&&sub.test(txt)){if(!section&&notes.length)groupNotes=notes.slice();section=clean(txt.match(sub)[1]);current=null;teaching=false;hint=false;notes=[];continue;}
  if(!b.table&&explain.test(txt)){teaching=true;current=null;notes=[txt];continue;}
  const m=!b.table&&txt.match(numbered);
  if(teaching){
   if(!m||!task.test(m[2])||!/(?:如图|图\s*\d|请.{0,20}(?:画|作|标|连接))/.test(m[2])){
    if(txt)notes.push(txt);continue;
   }
   teaching=false;
  }
  if(m&&+m[1]>0){
   const list=groups.get(group),expected=list.length+1,original=String(+m[1]);
   let no=original;
   if(list.some(q=>q.localNo===no)){
    const fig=m[2].match(/(?:如图|图)\s*(\d{1,3})/);
    if(fig&&+fig[1]===expected){
     no=String(expected);warnings.push(group+'：原题号 '+original+' 重复，根据图号修正为 '+no+'，请核对');
    }else{
     no=original+'-重复'+expected;warnings.push(group+'：原题号 '+original+' 重复，已单独保留，答案需审核');
    }
   }else if(+no!==expected)warnings.push(group+'：题号不连续，预期 '+expected+'，实际 '+no);
   current={n:group+'-'+no,localNo:no,originalNo:original,topic:group,subtopic:section,topicNotes:[...groupNotes,...notes],text:'',images:[],blocks:[],type:/作图/.test(group)?'作图题':type};
   add(current,b,m[2]);list.push(current);questions.push(current);hint=false;continue;
  }
  if(!current)continue;
  if(/^点拨(?:\s|[:：])/.test(txt)){
   current.hint=txt.replace(/^点拨\s*[:：]?\s*/,'');hint=true;continue;
  }
  if(hint&&/^解[：:]/.test(txt)){hint=false;current.guided=true;}
  if(hint&&txt&&!imgs.length){current.hint+='\n'+txt;continue;}
  if(figureOnly(txt)&&!imgs.length){add(current,b);continue;}
  add(current,b);
 }
 flushPending();
 if(!questions.length)throw Error('专题资料中没有识别到编号题');
 for(const q of questions)if(/公式占位/.test(q.text+' '+(answers.get(q.n)?.text||'')))warnings.push('旧式公式待核对：'+q.n);
 for(const q of questions){
  const a=answers.get(q.n);
  if(!a||(!a.text&&!a.images.length)||(/^如图\s*\d+\s*所示$/.test(a.text)&&!a.images.length))warnings.push('缺少有效参考答案：'+q.n);
 }
 return {questions,answers,warnings:[...new Set(warnings)],topic:true};
}
 const topicHeader=/^类型\s*(?:[0-9０-９一二三四五六七八九十]+\s*[、.．:]?\s*)?[\u3400-\u9fff][\u3400-\u9fff、·与及（）() ]{0,39}$/;
 const topicBoundary=blocks.findIndex(b=>/^\s*(?:参考)?答案(?:与解析|及解析|解析部分|解析)?\s*[:：]?\s*$/.test(b.text||''));
 if(topicBoundary>0&&blocks.slice(0,topicBoundary).filter(b=>!b.table&&topicHeader.test(String(b.text||'').trim())).length>=2&&
    blocks.slice(0,topicBoundary).some(b=>/^\s*专题.{0,20}(?:作图|计算|训练|练习)/.test(b.text||'')))return parseTopicBlocks(blocks);

 const questions=[],answers=new Map(),warnings=[],ranges=new Map(),seen=new Set();
 const answerMark=/^\s*(\d{1,3})(?:\s*[~～—–－\-至]\s*(\d{1,3}))?\s*[．.、]\s*[【\[]\s*(?:参考答案|答案|解答)\s*[】\]]\s*([\s\S]*)$/;
 // Keep numeric continuations such as 2.36 inside the answer, while allowing "2.2026年" as a question header.
 const number=/^\s*(\d{1,3})\s*(?:[．.](?:(?!\d)|(?=(?:19|20)\d{2}\s*年))|、)\s*([\s\S]*)$/;
 const numberWithGluedValue=/^\s*(\d{1,3})\s*[．.](\d[\s\S]*)$/;
 function matchNumberedQuantity(block,text){
  if(!block.questionNumberRun)return null;
  const match=text.match(numberWithGluedValue);
  return match&&Number(match[1])===block.questionNumberRun&&/[\u3400-\u9fff]{4}|_{2,}|[？?]/.test(match[2])
   ?match:null;
 }
 const plainAnswerRange=/^(\d{1,3})\s*[~～—–－\-至]\s*(\d{1,3})\s*[．.、:：]\s*(.+)$/;
 const choiceAnswer=/^\s*[A-D]{1,4}\s*$/i;
 const leadingChoiceLabel=/^[【\[]\s*(?:参考答案|答案)\s*[】\]]\s*/;
 const statedChoice=/故(?:选|答案为)\s*[：:]?\s*([A-D]{1,4})(?=[。；;，,\s]|$)/gi;
 const numberedChoices=/(\d{1,3})\s*[．.、:：]\s*([A-D]{1,4})(?=$|[、，,；;\s])/gi;
 const choiceSeparators=/^[、，,；;\s]*$/;
 const section=/^[一二三四五六七八九十]+[、．.]\s*(单项选择|单选|多项选择|多选|选择|填空|作图|计算|实验探究|实验|综合|解答|简答|非选择)/;
 const typeOf=s=>/选择|单选|多选/.test(s)&&s!=='非选择'?'选择题':/实验/.test(s)?'实验题':/填空/.test(s)?'填空题':/作图/.test(s)?'作图题':/计算/.test(s)?'计算题':/综合|解答|简答/.test(s)?'综合题':'其他';
 const title=/^(?:[一二三四五六七八九十]+[、．.]\s*)?(?:参考答案|答案)(?:(?:及|与|和)(?:试题)?(?:解析|详解|评分标准|评分说明)|解析部分|部分)?\s*[:：]?\s*$|^试题解析\s*[:：]?\s*$/;
 const answerLabel=/^\s*[【\[]\s*(?:参考答案|答案|解答|解析|(?:小问\s*\d+)?详解)\s*[】\]]/;
 const scoringPrefix=/^[（(]\s*\d+\s*分\s*[）)]/;
 const scoringSolution=text=>scoringPrefix.test(text)&&
  /[（(]\s*\d+\s*[）)]\s*(?:解[：:]|由图|根据|因为)/.test(text)&&
  /(?:[=＝]|所以|则)[\s\S]*[（(]\s*\d+\s*分\s*[）)]/.test(text.replace(scoringPrefix,''))&&
  !/[？?]|_{2,}|求[：:]|试问/.test(text);
 const clean=s=>String(s||'').replace(/\u200b/g,'').trim();
 const append=(q,b,text=b.text)=>{
  if(!q)return;
  const t=clean(text);
  if(t)q.text+=(q.text?'\n':'')+t;
  q.images.push(...(b.images||[]));
  q.blocks.push({...b,text:t,removed:clean(b.text).length-t.length});
 };
 // Soft line breaks can separate numbered tasks inside a single Word paragraph.
 // Preserve the drawings on their respective side of each new boundary.
 function splitNumberedParagraph(b){
  const source=clean(b.text);
  if(b.table||!source.includes('\n'))return [b];
  const first=source.slice(0,source.indexOf('\n')).trim();
  const firstNumber=first.match(answerMark)||first.replace(leadingChoiceLabel,'').match(number)||matchNumberedQuantity(b,first);
  let previous=firstNumber?Number(firstNumber[1]):null,offset=0;
  const starts=[0],math=[...source.matchAll(/\\\([\s\S]*?\\\)/g)];
  for(const line of source.split('\n')){
   if(offset&&!math.some(m=>offset>m.index&&offset<m.index+m[0].length)){
    const content=line.trim(),marked=content.match(answerMark),plain=content.match(number);
    if(marked||title.test(content)||(previous!==null&&(answerLabel.test(content)||(plain&&Number(plain[1])===previous+1)))){
     starts.push(offset);
     if(marked||plain)previous=Number((marked||plain)[1]);
    }
   }
   offset+=line.length+1;
  }
  if(starts.length===1)return [b];
  const fragments=starts.map((start,i)=>({...b,text:source.slice(start,starts[i+1]).trimEnd(),images:[],
   questionNumberRun:i===0?b.questionNumberRun:null}));
  for(const image of b.images||[]){
   const position=typeof image?.position==='string'?image.position.length:0;
   const i=starts.findLastIndex(start=>start<=position);
   fragments[i].images.push(typeof image?.position==='string'?{...image,position:image.position.slice(starts[i]).trimStart()}:image);
  }
  return fragments;
 }
 blocks=blocks.flatMap(splitNumberedParagraph);
 for(const b of blocks){const a=clean(b.text).match(answerMark);if(a&&a[2]&&+a[2]>=+a[1]&&+a[2]-+a[1]<=30)ranges.set(+a[1],+a[2]);}
 let phase='question',type='其他',curr=null,group=null,sectionCount=0,declared=null,sectionName='',inlineAnswer=null,taggedAnswer=false,choiceGroup=null;
 const finishSection=()=>{if(declared!==null&&sectionCount!==declared)warnings.push(sectionName+'：原卷标注 '+declared+' 题，识别 '+sectionCount+' 题');declared=null;sectionCount=0;};
 const addAnswer=(n,t,b)=>{
  if(answers.has(n))throw Error('参考答案题号重复：第 '+n+' 题，请核对原卷。');
  const answer={n,text:'',images:[],blocks:[]};
  append(answer,b||{text:t},t);answers.set(n,answer);return answer;
 };
 function choiceValues(raw,count){
  const text=clean(raw);
  const separated=text.split(/[、，,；;\s]+/).filter(Boolean);
  if(separated.length===count&&separated.every(value=>choiceAnswer.test(value)))return separated;
  if(count>1&&text.length===count&&/^[A-D]+$/i.test(text))return [...text];
  return null;
 }
 function numberedChoiceValues(text){
  const entries=[...text.matchAll(numberedChoices)];
  if(entries.length<2)return null;
  let end=0,previous=0;
  for(const entry of entries){
   const n=+entry[1];
   if(n<=previous||!choiceSeparators.test(text.slice(end,entry.index)))return null;
   previous=n;
   end=entry.index+entry[0].length;
  }
  return choiceSeparators.test(text.slice(end))?entries:null;
 }
 const choiceQuestionNos=new Set();
 const isChoiceEntry=m=>m&&choiceQuestionNos.has(String(+m[1]))&&choiceAnswer.test(m[2]);
 function addGroupedChoice(m){
  const n=String(+m[1]),value=m[2].trim();
  const answer=addAnswer(n,value);
  choiceGroup.values.set(n,value);
  return answer;
 }
 for(const [index,b] of blocks.entries()){
  const txt=clean(b.text),imgs=b.images||[],a=b.table?null:txt.match(answerMark),s=b.table?null:txt.match(section);
  const nextQuestionNumber=Number(questions.at(-1)?.n||0)+1;
  const numberedQuantity=phase==='question'&&b.questionNumberRun===nextQuestionNumber?matchNumberedQuantity(b,txt):null;
  const m=b.table?null:txt.match(number)||numberedQuantity;
  let scored=false;
  if(phase==='question'&&m&&scoringPrefix.test(m[2])){
   const sample=[m[2]];
   for(let i=index+1;i<Math.min(index+4,blocks.length);i++){
    const line=clean(blocks[i].text);
    if(blocks[i].table||number.test(line)||answerMark.test(line)||section.test(line)||title.test(line))break;
    sample.push(line);
   }
   scored=scoringSolution(sample.join('\n'));
  }
  if(phase==='question'&&(a||scored||(!b.table&&title.test(txt)))){
   finishSection();phase='answer';curr=null;group=null;
   if(!a&&!scored)continue;
  }
  if(phase==='answer'){
   if((!b.table&&title.test(txt))||s){curr=null;choiceGroup=null;continue;}
   const label=!b.table&&!imgs.length&&txt.match(leadingChoiceLabel);
   const labeledChoice=label&&txt.slice(label[0].length).match(number);
   if(isChoiceEntry(labeledChoice)){
    taggedAnswer=true;
    choiceGroup={values:new Map(),first:String(+labeledChoice[1]),readingKeys:true};
    curr=addGroupedChoice(labeledChoice);
   }else if(a){
    taggedAnswer=true;choiceGroup=null;
    const start=+a[1],end=a[2]?+a[2]:start;
    if(end!==start){
     const values=end>=start&&end-start<=30&&!imgs.length?choiceValues(a[3],end-start+1):null;
     if(!values)throw Error('第 '+start+'～'+end+' 题合并答案无法安全拆分，请核对原卷。');
     for(let n=start;n<=end;n++)curr=addAnswer(String(n),values[n-start]);
    }else curr=addAnswer(String(start),a[3],b);
   }else if(scored){
    curr=addAnswer(String(+m[1]),m[2],b);
   }else if(choiceGroup){
    if(choiceGroup.readingKeys&&isChoiceEntry(m)&&!imgs.length&&+m[1]===+curr.n+1){
     curr=addGroupedChoice(m);
    }else if(txt||imgs.length){
     if(choiceGroup.readingKeys){
      choiceGroup.readingKeys=false;
      curr=answers.get(choiceGroup.first);
      if(choiceGroup.values.size>1&&(!m||!choiceGroup.values.has(String(+m[1])))){
       append(curr,{text:'【共用说明】第 '+[...choiceGroup.values.keys()].join('、')+' 题'});
      }
     }
     const n=m?String(+m[1]):null;
     if(choiceGroup.values.has(n)){
      curr=answers.get(n);
      const conclusion=[...m[2].matchAll(statedChoice)].at(-1)?.[1];
      if(conclusion&&conclusion.toUpperCase()!==choiceGroup.values.get(n).toUpperCase()){
       warnings.push('第 '+n+' 题参考答案与解析结论不一致（'+choiceGroup.values.get(n)+' / '+conclusion+'）');
      }
      append(curr,{text:'【解析】'});
      append(curr,b,m[2]);
     }else append(curr,b);
    }
   }else{
    const range=!b.table&&!imgs.length?txt.match(plainAnswerRange):null;
    const values=range&&+range[1]>0&&+range[2]>+range[1]&&+range[2]-+range[1]<=30
     ?choiceValues(range[3],+range[2]-+range[1]+1):null;
    const choiceEntries=!b.table&&!imgs.length?numberedChoiceValues(txt):null;
    if(values){
     for(let n=+range[1];n<=+range[2];n++)curr=addAnswer(String(n),values[n-+range[1]]);
    }else if(choiceEntries){
     for(const entry of choiceEntries)curr=addAnswer(String(+entry[1]),entry[2]);
    }else if(m&&(!curr||(!taggedAnswer&&+m[1]===+curr.n+1&&seen.has(String(+m[1]))))){
     const n=String(+m[1]);if(seen.has(n))curr=addAnswer(n,m[2],b);else append(curr,b);
    }else append(curr,b);
   }
   continue;
  }
  if(s){finishSection();inlineAnswer=null;type=typeOf(s[1]);sectionName=s[0];const c=txt.match(/共\s*(\d+)\s*(?:小题|道题)/);declared=c?+c[1]:null;curr=null;group=null;continue;}
  if(m&&+m[1]>0){
   const n=String(+m[1]);
   inlineAnswer=null;
   if(seen.has(n))throw Error('原卷题号重复：第 '+n+' 题，请核对题目与答案分界。');
   if(questions.length&&+n!==+questions.at(-1).n+1)warnings.push('题号不连续：第 '+questions.at(-1).n+' 题之后为第 '+n+' 题');
   curr={n,text:'',images:[],blocks:[],type};append(curr,b,m[2]);questions.push(curr);seen.add(n);sectionCount++;
   if(type==='选择题')choiceQuestionNos.add(n);
   if(group){if(group.start==null){group.start=+n;group.end=group.end??ranges.get(+n)??+n;if(group.end===+n)warnings.push('第 '+n+' 题前有共用材料，未明确后续题号范围，请复核。');}
    if(+n>=group.start&&+n<=group.end){curr.text=[group.text,curr.text].filter(Boolean).join('\n');curr.images=[...group.images,...curr.images];curr.blocks=[...group.blocks,...curr.blocks];}if(+n>=group.end)group=null;
   }
   continue;
  }
  if(!b.table&&answerLabel.test(txt)){
   if(!curr)throw Error('发现答案或详解，但没有可匹配的题干，请上传包含题面的 Word 试卷。');
   if(!inlineAnswer){
    inlineAnswer=addAnswer(curr.n,txt,b);
   }else append(inlineAnswer,b);
   continue;
  }
  if(inlineAnswer){append(inlineAnswer,b);continue;}
  if(/(?:完成|回答|解答|作答)\s*(?:下列|以下|各|有关|相关|第|\d)/.test(txt)&&/(?:小题|各题|题)/.test(txt)&&(!curr||/^(?![（(①②③④⑤⑥]|[A-D][．.、])/.test(txt))){
   const match=txt.match(/(\d{1,3})\s*[~～—–－\-至]\s*(\d{1,3})\s*(?:小题|题)/);
   group={start:null,end:match?+match[2]:null,text:'',images:[],blocks:[]};append(group,b);continue;
  }
  if(group&&group.start==null){append(group,b);continue;}
  append(curr,b);
 }
 if(phase==='question')finishSection();
 if(!questions.length)throw Error('没有识别到编号题（格式应类似 1．题干）');
 if(answers.size){const missing=questions.filter(q=>!answers.has(q.n)).map(q=>q.n),extra=[...answers.keys()].filter(n=>!seen.has(n));if(missing.length)warnings.push('缺少参考答案：第 '+missing.join('、')+' 题');if(extra.length)warnings.push('未找到对应题干的答案：第 '+extra.join('、')+' 题');}
 return {questions,answers,warnings:[...new Set(warnings)]};
}
async function prepareDocx(file){if(!window.JSZip)throw Error('缺少 JSZip');let zip=await JSZip.loadAsync(await file.arrayBuffer()),f=zip.file('word/document.xml');if(!f)throw Error('不是有效的 DOCX 文件');let doc=new DOMParser().parseFromString(await f.async('text'),'application/xml'),body=Array.from(doc.getElementsByTagName('*')).find(x=>x.localName==='body');if(!body)throw Error('缺少 Word 正文');
let rels={},rel=zip.file('word/_rels/document.xml.rels');if(rel){let rd=new DOMParser().parseFromString(await rel.async('text'),'application/xml');Array.from(rd.getElementsByTagName('*')).filter(x=>x.localName==='Relationship').forEach(x=>{let path=x.getAttribute('Target')||'';if(/image/i.test(x.getAttribute('Type')||'')&&!/^https?:/.test(path))rels[x.getAttribute('Id')]=path.startsWith('/')?path.slice(1):'word/'+path.replace(/^\.\//,'')})}
const cache={},layout=window.PhysicsPaperLayout,wordText=node=>window.PhysicsMathContent.fromWordNode(node,{skipGraphics:true});
const members=(node,name)=>[...node.children].filter(child=>child.localName===name);
const labelAtEnd=text=>[...text.matchAll(/(?:^|[\s。；])([A-D])[.．、:：)）]/g)].at(-1)?.[1];
function textBefore(node,descendant){
 const indexes=[];
 for(let child=descendant;child!==node;child=child.parentElement)indexes.unshift([...child.parentElement.children].indexOf(child));
 const copy=node.cloneNode(true);
 let part=copy;
 for(const index of indexes){
  while(part.children.length>index+1)part.lastElementChild.remove();
  part=part.children[index];
 }
 part.remove();
 return wordText(copy).replace(/\u200b/g,'').trimStart();
}
function cellPosition(image,table){
 let cell=image.parentElement;
 while(cell&&cell!==table&&cell.localName!=='tc')cell=cell.parentElement;
 const row=cell?.parentElement;
 const r=members(table,'tr').indexOf(row),c=row?members(row,'tc').indexOf(cell):-1;
 const merged=members(row||table,'tc').some(item=>members(item,'tcPr').some(props=>members(props,'gridSpan').length||members(props,'vMerge').length));
 return r>=0&&c>=0&&!merged?{row:r,column:c}:null;
}
async function readImages(block,table){
 const images=[];
 const candidates=[...block.getElementsByTagName('*')].filter(node=>['blip','imagedata'].includes(node.localName));
 const ns='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const relationId=image=>{
  const key=image.localName==='blip'?'embed':'id';
  return image.getAttributeNS(ns,key)||image.getAttribute('r:'+key);
 };
 const alternate=image=>{
  for(let n=image.parentElement;n&&n!==block;n=n.parentElement)if(n.localName==='AlternateContent')return n;
  return null;
 };
 const choices=new Set(candidates.filter(image=>image.localName==='blip'&&rels[relationId(image)]).map(alternate));
 for(const image of candidates){
  const group=alternate(image);
  if(group&&image.localName==='imagedata'&&choices.has(group))continue;
  const rid=relationId(image);
  const path=rels[rid]?.replace(/word\/\.\.\//g,'');if(!path)continue;
  if(!cache[path]){
   const z=zip.file(path);if(!z)throw Error('Word配图文件缺失：'+path);
   const ext=path.split('.').pop().toLowerCase();
   cache[path]={data:'data:'+(ext==='jpg'||ext==='jpeg'?'image/jpeg':ext==='gif'?'image/gif':ext==='svg'?'image/svg+xml':'image/png')+';base64,'+await z.async('base64'),sourcePath:path};
  }
  const position=table?cellPosition(image,block):textBefore(block,image);
  images.push({media:cache[path],position});
 }
 return images;
}
function placeImages(item,answerSide=false){
 const result=[],seen=new Map();
 let previous=null;
 function nextOccurrence(key){
  const occurrence=seen.get(key)||0;
  seen.set(key,occurrence+1);
  return occurrence;
 }
 const detached=new Set();
 for(const [index,block] of item.blocks.entries()){
  const {text,table,removed}=block;
  if(!text&&!table&&!result.length&&(previous?.kind==='table'||previous?.label==='D')){
   const run=[];
   for(const next of item.blocks.slice(index)){
    if(next.text||next.table)break;
    run.push(next);
   }
   if(run.reduce((count,next)=>count+next.images.length,0)===4)run.forEach(next=>detached.add(next));
  }
  const key=table?layout.wordTableKey(text):null;
  const anchor=key?{kind:'table',tableKey:key,occurrence:nextOccurrence('table:'+key)}:null;
  const lines=table?[]:layout.textLines(text).map(line=>line.trim());
  const occurrences=lines.map(line=>line?nextOccurrence('paragraph:'+line):0);
  for(const {media,position} of block.images||[]){
   let sourcePlacement;
   if(table)sourcePlacement=anchor&&position?{...anchor,...position}:{kind:'review'};
   else if(detached.has(block))sourcePlacement={kind:'detached'};
   else if(!text)sourcePlacement=previous?.kind==='table'?{...previous,kind:'after-table'}:previous||{kind:'start'};
   else{
    const prefix=position.slice(removed);
    const prefixLines=layout.textLines(prefix),line=prefixLines.length-1,local=prefixLines.at(-1).trim();
    const label=!answerSide&&labelAtEnd(prefix);
    if(label)sourcePlacement={kind:'option',label};
    else if(lines[line])sourcePlacement={kind:'paragraph',text:lines[line],occurrence:occurrences[line],before:!local,prefix:local};
    else sourcePlacement=previous||{kind:'start'};
   }
   result.push({...media,sourcePlacement});
  }
  if(anchor)previous=anchor;
  else if(text){
   const label=!answerSide&&labelAtEnd(text),last=lines.findLastIndex(Boolean);
   previous=label?{kind:'option',label}:last>=0?{kind:'paragraph',text:lines[last],occurrence:occurrences[last]}:null;
  }
 }
 return result;
}
// Read real decimal list labels from numbering.xml, including explicit starts.
const numberingPart=zip.file('word/numbering.xml'),numberingDefs=new Map(),numberingCounters=new Map();
const wns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const attr=(node,key)=>node?.getAttributeNS(wns,key)||node?.getAttribute('w:'+key);
if(numberingPart){
 const nd=new DOMParser().parseFromString(await numberingPart.async('text'),'application/xml');
 const abstracts=new Map([...nd.getElementsByTagNameNS(wns,'abstractNum')].map(a=>[attr(a,'abstractNumId'),a]));
 for(const n of nd.getElementsByTagNameNS(wns,'num')){
  const a=abstracts.get(attr(members(n,'abstractNumId')[0],'val'));
  const lv=members(a||{children:[]},'lvl').find(x=>attr(x,'ilvl')==='0');
  const override=members(n,'lvlOverride').find(x=>attr(x,'ilvl')==='0');
  const effective=members(override||{children:[]},'lvl')[0]||lv;
  if(effective&&attr(members(effective,'numFmt')[0],'val')==='decimal'&&/^%1[.．、]$/.test(attr(members(effective,'lvlText')[0],'val')||'')){
   numberingDefs.set(attr(n,'numId'),Number(attr(members(override||{children:[]},'startOverride')[0],'val')||attr(members(effective,'start')[0],'val')||1));
  }
 }
}
const blocks=[];
for(const block of body.children){
 if(!['p','tbl'].includes(block.localName))continue;
 const table=block.localName==='tbl';
 const firstRun=table?null:[...block.children].find(child=>child.localName!=='pPr'&&wordText(child).trim());
 // Word sometimes stores a visibly separate number without a space before the first digit of the stem.
 const numberToken=firstRun?.localName==='r'?wordText(firstRun).trim().match(/^(\d{1,3})[．.]$/):null;
 let blockText=wordText(block),blockImages=await readImages(block,table);
 const numPr=table?null:members(members(block,'pPr')[0]||{children:[]},'numPr')[0];
 const numId=attr(members(numPr||{children:[]},'numId')[0],'val'),level=attr(members(numPr||{children:[]},'ilvl')[0],'val')||'0';
 let autoNo=null;
 if(level==='0'&&numberingDefs.has(numId)){
  autoNo=numberingCounters.get(numId)??numberingDefs.get(numId);numberingCounters.set(numId,autoNo+1);
  if(!/^\s*\d{1,3}[．.、]/.test(blockText)){
   const prefix=autoNo+'．';blockText=prefix+blockText;blockImages=blockImages.map(image=>({...image,position:typeof image.position==='string'?prefix+image.position:image.position}));
  }
 }
 blocks.push({text:blockText,table,questionNumberRun:numberToken?Number(numberToken[1]):autoNo,images:blockImages,
   hasNativeDrawing:[...block.getElementsByTagName('*')].some(node=>['drawing','pict'].includes(node.localName)&&
     ![...node.getElementsByTagName('*')].some(child=>['blip','imagedata'].includes(child.localName)))});
}
const {questions,answers,warnings}=parseDocxBlocks(blocks);
const nativeQuestions=questions.filter(q=>[...q.blocks,...(answers.get(q.n)?.blocks||[])].some(b=>b.hasNativeDrawing));
if(nativeQuestions.length)warnings.push('第 '+nativeQuestions.map(q=>q.n).join('、')+' 题含无独立图片文件的 Word 绘图，请核对题图');
const batch=[];
for(const item of questions){
 const ans=answers.get(item.n);
 const images=placeImages(item),answerImages=ans?placeImages(ans,true):[];
 const baseId='q'+hash(norm(item.text)+'|'+images.map(x=>hash(x.data||'')).join('|'));
 let id=baseId,attempt=0;
 // Keep established IDs for compatible imports, but never merge unrelated records merely because a hash collides.
 const sameSource=q=>[...(q.sourceRefs||[]),{file:q.source,no:q.sourceNo}].some(r=>r.file===file.name&&String(r.no)===item.n);
 const compatible=q=>sameSource(q)||(String(q.stem)===item.text&&sameMedia(q.images||[],images));
 while(batch.some(q=>q.id===id)||state.questions.some(q=>q.id===id&&!compatible(q))){
  id=baseId+'-'+hash(file.name+'|'+item.n+'|'+item.text+'|'+(++attempt));
 }
 const q={id,source:file.name,sourceNo:item.n,type:item.type,
   stem:item.text,answer:ans?.text?(item.hint?'【分析】\n'+item.hint+'\n【解答】\n'+ans.text:ans.text):'',images,answerImages,
   difficulty:'',tags:[],concept_ids:[],relation:'pending',review:'pending',revision:1,
   ...(item.topic?{sourceTopic:item.topic,sourceSubtopic:item.subtopic,originalSourceNo:item.originalNo,topicNotes:item.topicNotes,importHint:item.hint||'',guidedPractice:!!item.guided}:{}),
   parts:[],sourceRefs:[{file:file.name,no:item.n}],createdAt:now(),updatedAt:now()};
 q.sourceEvidenceV1={kind:'docx-extracted',source:file.name,sourceNo:item.n,stem:item.text,answer:q.answer,at:now()};applyIndex(q);batch.push(q);
}
Object.defineProperty(batch,'importWarnings',{value:warnings,enumerable:false});
return batch;
}

async function removeExcludedQuestions(ids){
 const set=new Set((ids||[]).map(String).filter(Boolean));
 if(!set.size)return {removed:0,protected:0};
 const found=state.questions.filter(q=>set.has(q.id));
 if(!found.length)return {removed:0,protected:0};
 const protectedQuestions=found.filter(q=>q.review==='approved');
 const toRemove=found.filter(q=>q.review!=='approved');
 if(toRemove.length){
   if(!confirm('修订包要求从题库删除 '+toRemove.length+' 道有明确质量问题的题目（残缺公式或缺标准答案图）。删除不会清空历史布置记录，是否确认？'))return {removed:0,protected:protectedQuestions.length,cancelled:true};
   for(const q of toRemove)await del('questions',q.id);
   state.questions=state.questions.filter(q=>!set.has(q.id)||q.review==='approved');
   const removedIds=new Set(toRemove.map(q=>q.id));
   state.basket=state.basket.filter(id=>!removedIds.has(String(id).split('::')[0]));
   invalidateWordDownload();render();
 }
 return {removed:toRemove.length,protected:protectedQuestions.length};
}


function sourceDetails(q){
 const refs=window.PhysicsQuestionSources?.refs(q)||[];
 if(!refs.length)return '';
 return '<details class="qsources"><summary>原始来源'+(refs.length>1?'（'+refs.length+'处）':'')+'</summary>'+refs.map(r=>'<div>'+esc(r.file)+' · 第'+esc(r.no||'?')+'题</div>').join('')+'</details>';
}
function refreshSourceFilters(){
 const field=$('sourceFilter');if(!field)return;
 const selected=field.value,files=[...new Set(state.questions.filter(q=>!q.archivedAsDuplicate).flatMap(q=>window.PhysicsQuestionSources.refs(q).map(r=>r.file)))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
 const signature=JSON.stringify(files);
 if(field.dataset.sources!==signature){field.innerHTML='<option value="">全部来源</option>'+files.map(f=>'<option value="'+esc(f)+'">'+esc(f)+'</option>').join('');field.value=files.includes(selected)?selected:'';field.dataset.sources=signature;}
 const batch=$('batchFilter');if(batch){batch.options[1].textContent=state.importSelection?'本次新增：'+state.importSelection.fileName:'最近一次新增题目';}
}
function viewImportAdded(record){
 resetQuestionFilters();state.importSelection=record;$('batchFilter').value='added';render();
 tell('正在查看 '+record.fileName+' 的新增题目；已删除或归档的题目不显示。');$('results').scrollIntoView({behavior:'smooth',block:'start'});
}
function estimateMerge(questions){
 const all=state.questions.slice(),ids=new Set(all.map(q=>q.id));let added=0,existing=0;
 const stems=new Map();for(const q of all){const key=window.QuestionBankMerge.normalizeStem(q.stem);if(!stems.has(key))stems.set(key,[]);stems.get(key).push(q)}
 for(const q of questions){const key=window.QuestionBankMerge.normalizeStem(q.stem),candidates=stems.get(key)||[];
  if(ids.has(q.id)||candidates.some(x=>window.QuestionBankMerge.sameQuestion(x,q)))existing++;
  else{added++;ids.add(q.id);candidates.push(q);stems.set(key,candidates)}
 }
 return {added,existing,conflicts:0};
}
const TEXT_PATCH_FORMAT='physics-question-text-patch-v1';
function validateTextPatch(data){
 if(!Array.isArray(data.patches)||!data.patches.length)throw Error('文字修订文件没有修订条目。');
 const ids=new Set();
 for(const patch of data.patches){
  const {id,revision,fields}=patch||{};
  if(typeof id!=='string'||!id||ids.has(id)||!Number.isInteger(revision)||revision<0||
     !fields||Array.isArray(fields)||!Object.keys(fields).length)throw Error('文字修订条目无效或题目ID重复。');
  ids.add(id);
  for(const [field,value] of Object.entries(fields)){
   if(!['stem','answer'].includes(field)||typeof value?.before!=='string'||typeof value?.after!=='string'||
      !value.after.trim()||value.before===value.after)throw Error('第 '+id+' 题的修订字段或前后文字无效。');
  }
 }
 return data.patches;
}
function textPatchPlan(patches,questions){
 const byId=new Map(questions.map(q=>[q.id,q])),updates=[],conflicts=[];
 let alreadyApplied=0;
 for(const patch of patches){
  const question=byId.get(patch.id),fields=Object.entries(patch.fields);
  if(question&&fields.every(([field,value])=>(question[field]??'')===value.after)){
   alreadyApplied++;continue;
  }
  if(!question||(question.revision??1)!==patch.revision||fields.some(([field,value])=>(question[field]??'')!==value.before)){
   conflicts.push(patch.id);continue;
  }
  updates.push({question,fields});
 }
 return {updates,conflicts,alreadyApplied};
}
async function applyTextPatch(patches){
 const original=await readImportQuestions(patches.map(patch=>patch.id));
 const {updates,conflicts,alreadyApplied}=textPatchPlan(patches,original),at=now();
 const changes=updates.map(({question,fields})=>{
  const before=Object.fromEntries(fields.map(([field,value])=>[field,value.before]));
  const changes=Object.fromEntries(fields.map(([field,value])=>[field,value.after]));
  const next={...question,...changes,revision:(question.revision??1)+1,updatedAt:at,
   qualityEditHistory:[...(question.qualityEditHistory||[]),{at,source:'text-patch',before,changes}]};
  if(Object.hasOwn(changes,'stem'))applyConcepts(next);
  return next;
 });
 if(changes.length){
  await commitImportedQuestions(changes,original);
  mergeImportedRows(changes);
 }
 return {updated:changes.length,conflicts:conflicts.length,
  summary:'文字已修订 '+changes.length+' 道，已是修订版 '+alreadyApplied+' 道，冲突跳过 '+conflicts.length+' 道。'+
   (conflicts.length?'请核对题目ID：'+conflicts.join('、')+'。':'')};
}
async function prepareImportFile(file){
 if(/\.docx$/i.test(file.name)){const questions=await prepareDocx(file);window.PhysicsBankPackage.validate({questions},'update');return {file,kind:'docx',questions,plan:estimateMerge(questions),description:(questions.some(q=>q.sourceTopic)?'Word专题资料：':'Word试卷：')+'识别 '+questions.length+' 题，匹配答案 '+questions.filter(q=>q.answer.trim()||q.answerImages.length).length+' 题。'+(questions.importWarnings?.length?' 预检提示：'+questions.importWarnings.join('；')+'。':' 题号预检无异常。')+' 导入后请核对公式与图片。'}}
 if(/\.doc$/i.test(file.name)){const text=new TextDecoder().decode(await file.arrayBuffer());if(!/<table/i.test(text))throw Error('旧版二进制 DOC 请先另存为 DOCX。');return {file,kind:'index',description:'配套题目目录：补充现有题目的知识点、难度和题型，不作为完整试卷导入。'}}
 let j;
 if(/\.zip$/i.test(file.name))return preparePackage(file,await window.PhysicsBankPackage.read(file,{previewChunks:true}));
 if(/\.json$/i.test(file.name))j=JSON.parse(await file.text());else throw Error('请选择 DOCX、配套DOC目录、ZIP或旧JSON文件。');
 if(j?.format===TEXT_PATCH_FORMAT){
  const patches=validateTextPatch(j),plan=textPatchPlan(patches,state.questions);
  return {file,kind:'text-patch',patches,
   description:'题库文字修订：匹配 '+plan.updates.length+' 道，已是修订版 '+plan.alreadyApplied+
    ' 道，冲突或找不到 '+plan.conflicts.length+' 道。保留全部原图。'};
 }
 if([window.PhysicsBankPackage.FORMAT,'physics-training-bank-v1'].includes(j?.format))return preparePackage(file,await window.PhysicsBankPackage.read(j));
 const rows=Array.isArray(j)?j:(j?.questions||j?.items);if(!Array.isArray(rows))throw Error('文件中没有可识别的题目数组。');
 const questions=rows.filter(x=>x.stem||x.text).map(x=>({...x,id:x.id||'q'+hash(norm(x.stem||x.text)),stem:x.stem||x.text,source:x.source||file.name,sourceNo:x.sourceNo||x.question_no||'',type:x.type||'其他',answer:x.answer||'',images:x.images||[],answerImages:x.answerImages||[],tags:uniqueTags(x.tags||x.knowledge_points),difficulty:x.difficulty||'',concept_ids:x.concept_ids||[],relation:x.relation||'pending',review:'pending',revision:x.revision||1,parts:x.parts||[],createdAt:x.createdAt||now(),updatedAt:now()}));
 if(!questions.length)throw Error('没有识别到完整题干。');await window.PhysicsBankPackage.read({format:'physics-training-bank-v1',questions});
 return {file,kind:'json',questions,plan:estimateMerge(questions),description:'题目JSON：去重后添加题目，保留现有教师修改和使用记录。'};
}
function preparePackage(file,pkg){
 const j=pkg.bank,description=pkg.legacy?'（兼容旧文件）':'（统一格式V2；正文和资源已通过校验）';
 if(pkg.questionIds){
  const known=new Set(state.questions.map(q=>q.id)),questions=pkg.questionIds.map(id=>({id}));
  const existing=questions.filter(q=>known.has(q.id)).length;
  const source=j.workspaceInfo?.name||[j.workspaceInfo?.academicYear,j.workspaceInfo?.grade].filter(Boolean).join(' · ')||'未标注';
  return {file,kind:'backup',data:j,questions,package:pkg,eventCount:pkg.eventCount,plan:{added:questions.length-existing,existing,byId:true},
   description:'个人备份（分块格式；题目和资源已通过校验）：来源工作区 '+source+'；可仅添加题目，或恢复完整个人记录。'};
 }
 if(pkg.kind==='backup')return {file,kind:'backup',data:j,questions:j.questions,package:pkg,plan:estimateMerge(j.questions),description:'个人备份'+description+'：来源工作区 '+(j.workspaceInfo?.name||[j.workspaceInfo?.academicYear,j.workspaceInfo?.grade].filter(Boolean).join(' · ')||'未标注')+'；可仅添加题目，或恢复完整个人记录。'};
 const diff=window.PhysicsBankVersionUpdate.compare(state.questions,j.questions);
 return {file,kind:'update',questions:j.questions,package:pkg,plan:{added:diff.added.length,existing:j.questions.length-diff.added.length-diff.conflicts.length,conflicts:diff.conflicts.length},description:'题库更新包'+description+'：添加新题，按修订规则更新旧题；教师修改受保护。'};
}
function readImportQuestions(ids){
 const keys=[...new Set(ids)];
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('questions'),store=tx.objectStore('questions'),rows=[];
  let index=0;
  tx.oncomplete=()=>resolve(rows);
  tx.onabort=()=>reject(tx.error||Error('读取导入对照题失败。'));
  const next=()=>{
   if(index===keys.length)return;
   const request=store.get(keys[index++]);
   request.onsuccess=()=>{if(request.result)rows.push(request.result);next();};
  };
  next();
 });
}
function mergeImportedRows(rows){
 const byId=new Map(state.questions.map(q=>[q.id,q]));
 for(const q of rows)byId.set(q.id,q);
 state.questions=[...byId.values()];
}
async function commitImportedQuestions(changes,original,settings=[]){
 const expected=new Map(original.map(q=>[q.id,q]));
 const items=[...changes.map(record=>({table:'questions',record,previous:expected.get(record.id)||null})),
  ...settings.map(item=>({...item,table:'settings'}))];
 await new Promise((resolve,reject)=>{
  const tx=db.transaction(['questions','settings'],'readwrite');let failure,index=0;
  const abort=error=>{failure=error;tx.abort();};
  tx.oncomplete=resolve;
  tx.onabort=()=>reject(failure||tx.error||Error('导入事务失败，已回滚。'));
  function next(){
   if(index===items.length)return;
   const {table,record,previous}=items[index++],store=tx.objectStore(table);
   const request=store.get(record.id);
   request.onsuccess=()=>{
    try{
     if(!window.PhysicsBankPackage.equal(request.result||null,previous))throw Error('题库已被其他操作修改，已取消本次导入，请重新选择文件。');
     store.put(record).onsuccess=next;
    }catch(error){abort(error);}
   };
  }
  try{next();}catch(error){abort(error);}
 });
}

async function applyPreparedImport(p,mode){
 if(p.kind==='text-patch')return applyTextPatch(p.patches);
 if(p.kind==='index')return parseDocIndex(p.file);
 if(p.kind==='update'){
  const original=await readImportQuestions(p.questions.map(q=>q.id));
  const r=await window.PhysicsBankVersionUpdate.update(p.file,{db,getQuestions:()=>original,expectedQuestions:original,setQuestions:mergeImportedRows,getSetting:bankSetting,package:p.package});
  return {...r,summary:'新增 '+r.added+' 道，更新 '+r.updated+' 道，同步审核信息 '+r.metadataSynced+' 道，冲突保留 '+r.conflicts+' 道。'};
 }
 if(p.kind==='backup'&&mode==='restore'){
  if(p.package?.questionIds)await restoreChunked(p.package.records());else await restoreObject(p.data);
  return {summary:'已恢复 '+p.questions.length+' 道备份题目及个人记录；当前其他题目保留。'};
 }
 let questions=p.questions;
 if(p.package?.questionIds){
  questions=[];
  for await(const {row} of p.package.records(['questions']))questions.push(row);
 }
 window.PhysicsBankPackage.validate({questions},p.kind==='backup'?'backup':'update');
 const merge=window.QuestionBankMerge;
 const ids=new Set(questions.map(q=>q.id)),stems=new Set(questions.map(q=>merge.normalizeStem(q.stem)));
 // The workspace holds an exclusive write lock. Fetch only the existing records that can match this file.
 for(const q of state.questions)if(stems.has(merge.normalizeStem(q.stem)))ids.add(q.id);
 const original=await readImportQuestions(ids),working=window.PhysicsBankPackage.clone(original),changes=new Map();
 const r=await merge.mergeQuestions(questions,{questions:working,save:async q=>{changes.set(q.id,q)},updateConcepts:applyConcepts,now,hash});
 await commitImportedQuestions([...changes.values()],original);mergeImportedRows(changes.values());

 return {...r,updated:r.qualityUpdated,summary:'新增 '+r.added+' 道，合并重复 '+r.merged+' 道，质量修订 '+r.qualityUpdated+' 道，疑似变式保留 '+r.suspected+' 道。'+(p.kind==='docx'?'请核对答案、公式和图片。':'')};
}
function practiceBank(record=state.importSelection){
 const ids=new Set(record?.addedIds||[]);
 return {id:PhysicsBankWorkspace.current().id,questions:state.questions,events:state.events,basket:()=>state.basket,add:addQuestion,
  indexItems:state.questions.filter(q=>ids.has(q.id)),indexStatus:(text,controller)=>{
   const indicator=$('practiceIndexProgress'),pause=$('practiceIndexPause');
   $('practiceIndexText').textContent=text;indicator.hidden=false;pause.hidden=!controller;pause.onclick=()=>controller?.abort();
  }};
}
function initBankManagement(){window.PhysicsBankBackup.init({dbName:DB_NAME,workspaceInfo:window.PhysicsBankWorkspace.current().meta,setSetting:saveBankSetting});window.PhysicsBankManagement.init({dbName:DB_NAME,workspaceInfo:window.PhysicsBankWorkspace.current().meta,questions:()=>state.questions,prepare:prepareImportFile,apply:applyPreparedImport,getSetting:bankSetting,setSetting:saveBankSetting,newQuestion,backup:options=>window.PhysicsBankBackup.backup(options),viewAdded:viewImportAdded,configurePractice:(host,record)=>window.PracticePanel.configure(host,practiceBank(record)),notify:tell,rememberAdded:record=>{state.importSelection=record},onChange:()=>{invalidateWordDownload();render()}})}

function bind(){
 $('practiceIndexDismiss')?.addEventListener('click',()=>{$('practiceIndexProgress').hidden=true});
$('moreFiltersBtn').addEventListener('click',()=>{
 const panel=$('advancedFilters');
 panel.hidden=!panel.hidden;
 renderActiveFilters();
});
$('resetFiltersBtn').addEventListener('click',resetQuestionFilters);
$('activeFilterSummary').addEventListener('click',e=>{
 const chip=e.target.closest('[data-clear-filter]');if(!chip)return;
 const id=chip.dataset.clearFilter;
 if(id==='examTypes'){state.examTypes=[];render();return}
 if(id==='exam'){state.examSelection=null;render();return}
 if(id==='distribution'){state.distributionSelection=null;if(typeof location!=='undefined'&&location.search.includes('distribution_')){const url=new URL(location.href);for(const key of [...url.searchParams.keys()])if(key.startsWith('distribution_'))url.searchParams.delete(key);history.replaceState(history.state,'',url)};render();return}if(!BANK_FILTER_IDS.includes(id))return;
 $(id).value=['relationFilter','conceptRoleFilter'].includes(id)?'any':id==='classFilter'?'801':'';
 if(id==='conceptModule')$('conceptFilter').value='';
 if(id==='relatedModule')$('conceptFilter2').value='';
 updateConceptCaptions();
 if(id==='conceptModule'||id==='conceptFilter')renderAssessmentOptions();
 render();
});
bindConceptPickers();
bindSearch();$('classFilter').addEventListener('input',render);
for(let id of ['typeFilter','difficultyFilter','usedFilter','relationFilter','reviewFilter','assessmentFilter','conceptRoleFilter','sourceFilter','batchFilter'])$(id)?.addEventListener('change',render);

$('results').addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;
 if(b.dataset.split)return openEditor(b.dataset.split,{split:true});
 if(b.dataset.similar){
  const id=b.dataset.similar,q=findQuestion(id),partId=id.split('::')[1],card=b.closest('.qcard');
  if(!q)return;
  let host=card.querySelector(':scope > .similar-results');
  if(!host){host=document.createElement('div');host.className='similar-results';card.append(host);}
  const unit=partId?PracticeMatch.units(q).find(item=>item.partId===partId):null;
  void PracticePanel.show(host,unit?{...q,units:[unit]}:q,practiceBank());
 }
 if(b.dataset.add)addQuestion(b.dataset.add);if(b.dataset.edit)openEditor(b.dataset.edit)});
$('basket').addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.park)return parkQuestions([b.dataset.park]);let val=b.dataset.remove??b.dataset.up??b.dataset.down;if(val==null)return;let n=Number(val);if(b.dataset.remove!=null)state.basket.splice(n,1);else if(b.dataset.up!=null&&n>0)[state.basket[n-1],state.basket[n]]=[state.basket[n],state.basket[n-1]];else if(b.dataset.down!=null&&n<state.basket.length-1)[state.basket[n+1],state.basket[n]]=[state.basket[n],state.basket[n+1]];invalidateWordDownload();renderBasket()});
$('parkBasketBtn').onclick=()=>parkQuestions([...state.basket]);
$('savedBasketList').addEventListener('click',e=>{
 const button=e.target.closest('button');
 if(button?.dataset.shelfAdd){
  const id=button.dataset.shelfAdd;
  if(availableForBasket(id))addQuestion(id);
 }else if(button?.dataset.shelfRemove){
  void changeShelf(state.savedForLater.filter(id=>id!==button.dataset.shelfRemove));
 }
});
$('clearBasketBtn').onclick=()=>{state.basket=[];invalidateWordDownload();renderBasket()};
$('previewBtn').onclick=showPreview;$('wordBtn').onclick=exportWord;$('previewExportBtn').onclick=exportWord;$('previewCloseBtn').onclick=()=>$('previewDialog').close();$('assignBtn').onclick=assignBasket;
 for(const id of ['layout','answerMode','feedback','answerText','answerSolution','answerKnowledge','answerAnalysis','answerExplanation']){
   $(id).addEventListener('change',()=>{
     invalidateWordDownload();
     const hint=$('layoutDecision');
     if(hint){
       hint.classList.remove('warning');
       hint.textContent=$('layout').value==='auto'
         ?'自动排版：预览时先检查单栏，放不下会自动尝试双栏。'
         :'手动排版：预览时检查正面与答案页是否完整。';
     }
   });
 }
$('usageSummary').addEventListener('click',async e=>{let b=e.target.closest('button');if(!b)return;let id=b.dataset.feedbackEvent||b.dataset.cancelEvent,ev=state.events.find(x=>x.id===id);if(!ev)return;if(b.dataset.cancelEvent){if(!confirm('撤回这次布置？事件仍保留，不再计入次数。'))return;ev.status='cancelled'}else{let note=prompt('教师汇总：学生数量、卡点、针对性评价、是否需要继续训练（不写学生隐私）',ev.feedback?.note||'');if(note===null)return;ev.feedback={note,updatedAt:now()}}await put('events',ev);render()});
$('backupHistoryBtn').onclick=()=>backup(true);
}

function field(name,id,value,textarea){return '<label class="wide">'+esc(name)+(textarea?'<textarea id="'+id+'">'+esc(value)+'</textarea>':'<input id="'+id+'" value="'+esc(value)+'">')+'</label>'}
function numberedSections(text){
 const s=String(text||''),marks=[];
 // Ignore parenthesised numbers inside maths and repeated references to earlier parts.
 for(const m of s.matchAll(/\\\([\s\S]*?\\\)|[（(]\s*(\d{1,2})\s*[）)]/g)){
  if(Number(m[1])===marks.length+1)marks.push({start:m.index,end:m.index+m[0].length});
 }
 if(marks.length<2)return [];
 return [{text:s.slice(0,marks[0].start).trim(),start:0},...marks.map((m,i)=>({
  text:s.slice(m.end,marks[i+1]?.start).trim(),start:m.start
 }))];
}
function suggestPartImages(text,sections,images){
 // Index 0 is the common introduction. Other section numbers match the printed labels.
 const all=sections.slice(1).map((_,i)=>i+1),result=all.map(()=>[]);
 if(!images.length)return result;
 const figures=sections.map(({text})=>text.normalize('NFKC').replace(/\s/g,''));
 const mentioned=figures.flatMap((s,i)=>/(?:如(?:下)?图|见图|下图|图[中示所甲乙丙丁戊己庚辛壬癸一二三四五六七八九十\d]|示意图|装置图|题图|[甲乙丙丁]图)/.test(s)?[i]:[]);
 const labels=['甲乙丙丁戊己庚辛壬癸','一二三四五六七八九十'];
 const numbered=figures.map(s=>{
  const ids=new Set();
  for(const m of s.matchAll(/图(\d+|[甲乙丙丁戊己庚辛壬癸一二三四五六七八九十])|([甲乙丙丁])图/g)){
   const key=m[1]||m[2];
   ids.add(/^\d+$/.test(key)?Number(key):Math.max(...labels.map(list=>list.indexOf(key)))+1);
  }
  return ids;
 });
 const distinct=new Set(numbered.flatMap(ids=>[...ids]));
 const ordered=distinct.size===images.length&&images.every((_,i)=>distinct.has(i+1));
 function anchor(loc){
  if(loc?.kind==='start')return 0;
  if(loc?.kind==='option'&&/^[A-D]$/.test(loc.label)){
   const matches=figures.flatMap((s,i)=>new RegExp(loc.label+'[.、:)]').test(s)?[i]:[]);
   return matches.length===1?matches[0]:null;
  }
  if((loc?.kind==='table'||loc?.kind==='after-table')&&loc.tableKey){
   const matches=[];
   sections.forEach(({text},i)=>{
    const layout=window.PhysicsPaperLayout;
    for(const block of layout.paragraphs(text,new Set([loc.tableKey]))){
     if(block.kind==='table'&&layout.wordTableKey(block.rows.map(row=>row.join('|')).join('\n'))===loc.tableKey)matches.push(i);
    }
   });
   return matches[loc.occurrence||0]??null;
  }
  if(loc?.kind!=='paragraph'||!loc.text)return null;
  const lines=[...text.matchAll(/[^\n]+/g)].filter(m=>m[0].trim()===loc.text.trim());
  const line=lines[loc.occurrence||0];
  if(!line)return null;
  const offset=line.index+line[0].indexOf(loc.text.trim());
  const at=offset+(loc.before?0:(loc.prefix||loc.text).trim().length);
  return sections.findLastIndex(section=>section.start<=at);
 }
 const anchors=images.map(im=>anchor(im.placement||im.sourcePlacement));
 // A Word illustration on its own line is often attached to the last paragraph,
 // even when the text referring to it is several paragraphs earlier.
 const grouped=new Set(anchors).size===1;
 images.forEach((image,i)=>{
  const loc=image.placement||image.sourcePlacement;
  let owners=[];
  const fixed=image.placement||['table','option'].includes(loc?.kind);
  if(anchors[i]!=null&&(fixed||!grouped)){
   owners=[anchors[i]];
  }else if(images.length===1&&mentioned.length){
   owners=mentioned;
  }else if(ordered){
   owners=numbered.flatMap((ids,j)=>ids.has(i+1)?[j]:[]);
  }else if(grouped&&mentioned.length===images.length){
   owners=[mentioned[i]];
  }else if(grouped&&mentioned.length===1){
   owners=mentioned;
  }else if(anchors[i]!=null&&!(grouped&&images.length>1&&anchors[i]===all.length&&!loc.prefix)){
   owners=[anchors[i]];
  }
  for(const n of owners.includes(0)?all:owners)result[n-1].push(i);
 });
 return result;
}
function splitParts(stem,q={}){
 const sections=numberedSections(stem);
 if(!sections.length)return [];
 const questions=suggestPartImages(stem,sections,q.images||[]);
 const answers=numberedSections(q.answer);
 const answerImages=answers.length===sections.length?suggestPartImages(q.answer,answers,q.answerImages||[]):[];
 return sections.slice(1).map(({text},i)=>({
  id:String(i+1),label:'('+(i+1)+')',sharedContext:sections[0].text,stem:text,
  imageIndexes:questions[i],answerImageIndexes:answerImages[i]||[],verifiedImages:false
 }));
}
function partsEditor(q){
const rows=(q.parts||[]).map((p,i)=>{
const thumbs=(q.images||[]).map((m,j)=>'<label class="part-image"><input type="checkbox" data-part-image="'+i+':'+j+'" '+((p.imageIndexes||[]).includes(j)?'checked':'')+'><img alt="题目原图" src="'+esc(mediaSrc(m))+'">原图'+(j+1)+'</label>').join('');
const answers=(q.answerImages||[]).map((m,j)=>'<label class="part-image"><input type="checkbox" data-part-answer-image="'+i+':'+j+'" '+((p.answerImageIndexes||[]).includes(j)?'checked':'')+'><img alt="答案图" src="'+esc(mediaSrc(m))+'">答案图'+(j+1)+'</label>').join('');
return '<div class="part-review"><strong>'+esc(p.label)+'</strong><label>子题题干（自动继承公共情境）<textarea id="part_'+i+'">'+esc(p.stem)+'</textarea></label><label>此小问的答案与简短解析<textarea id="partAnswer_'+i+'">'+esc(p.answer||'')+'</textarea></label><div class="part-image-picker"><b>本小问需要的原图（逐张勾选，勿带入其他小问图片）</b>'+thumbs+'</div><div class="part-image-picker"><b>此小问对应的答案图</b>'+answers+'</div></div>'
}).join('');
$('partsEditor').innerHTML=(q.parts||[]).length?'<h3>独立小问 · 图与答案须教师逐项核对</h3>'+rows:'<p class="hint">默认保持整题；只有子题能独立完成才拆分。</p>'
}
function openEditor(id,options){return window.PhysicsTeacherEditor.open(id,options)}
function initTeacherEditor(){
 window.PhysicsTeacherEditor.init({questions:()=>state.questions,getQuestion:async id=>{const q=await getOne('questions',id);if(q){const i=state.questions.findIndex(x=>x.id===id);if(i>=0)state.questions[i]=q;}return q;},split:splitParts,getDraft:id=>bankSetting('teacher-draft:'+id),setDraft:saveTeacherDraft,commit:commitTeacherEdit,remove:deleteTeacherQuestion,onClose:()=>{if($('qualityReviewDialog').open)window.PhysicsQualityReview.refresh()}});
 /* new question entry is supplied by the management panel. */
}
function newQuestion(){resetQuestionFilters();return openEditor('new-'+uid(),{newQuestion:{id:'',stem:'',answer:'',source:'网页新建',sourceNo:'',type:'其他',tags:[],images:[],answerImages:[],parts:[],review:'pending',relation:'pending',revision:0}});
}
function saveTeacherDraft(id,value,creating){
 const key='teacher-draft:'+id;
 if(!value)return del('settings',key);
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(['questions','settings'],'readwrite'),store=tx.objectStore('settings');
  let failure;
  const request=tx.objectStore('questions').get(id);
  request.onsuccess=()=>{
   if(request.result||creating)store.put({id:key,value});
   else {failure=Error('该题已删除，请关闭后重新打开题库。');tx.abort();}
  };
  tx.oncomplete=resolve;tx.onabort=()=>reject(failure||tx.error||Error('草稿保存失败'));
 });
}
async function deleteTeacherQuestion(base){
 const id=base.id;
 await new Promise((resolve,reject)=>{
  const tx=db.transaction(['questions','settings'],'readwrite'),questions=tx.objectStore('questions'),settings=tx.objectStore('settings');
  let failure;
  const request=questions.get(id);
  request.onsuccess=()=>{
   try{
    const current=request.result;
    if(current&&((current.revision||0)!==(base.revision||0)||
       window.PhysicsTeacherEditor.fingerprint(current)!==window.PhysicsTeacherEditor.fingerprint(base)))
     throw Error('此题已被其他操作修改，请重新打开后再删除。');
    questions.delete(id);
    settings.delete('teacher-draft:'+id);
    // Update checkpoints and conflicts can retain full question text and images.
    const rollback=settings.get('bankRollbackV2'), conflicts=settings.get('bankUpdateConflictsV2');
    rollback.onsuccess=()=>{
     const record=rollback.result;
     if(!record?.value)return;
     const value=record.value;
     for(const field of ['updated','metadataPrevious']){
      if(Array.isArray(value[field]))value[field]=value[field].filter(row=>row.id!==id);
     }
     if(Array.isArray(value.addedIds))value.addedIds=value.addedIds.filter(questionId=>questionId!==id);
     settings.put(record);
    };
    conflicts.onsuccess=()=>{
     const record=conflicts.result;
     if(Array.isArray(record?.value)){
      record.value=record.value.filter(row=>row.id!==id);
      settings.put(record);
     }
    };
   }catch(error){failure=error;tx.abort();}
  };
  tx.oncomplete=resolve;tx.onabort=()=>reject(failure||tx.error||Error('删除事务未完成'));
 });
 state.questions=state.questions.filter(question=>question.id!==id);
 state.basket=state.basket.filter(key=>key.split('::')[0]!==id);
 invalidateWordDownload();
 render();
 tell('已删除该题。');
}
async function commitTeacherEdit(base,work,creating=false){
 const Editor=window.PhysicsTeacherEditor;
 const saved=await new Promise((yes,no)=>{
 const tx=db.transaction(['questions','settings'],'readwrite'),store=tx.objectStore('questions'),request=store.get(work.id);let result,failure;
 request.onsuccess=()=>{try{
 const current=request.result;
 if(!current&&!creating)throw Error('该题已删除，请关闭后重新打开题库。');
 if(current&&((current.revision||0)!==(base.revision||0)||Editor.fingerprint(current)!==Editor.fingerprint(base)))throw Error('此题已被其他操作修改，请重开后核对草稿，未覆盖新版本');
 result={...(current||base),...structuredClone(Editor.content(work)),id:work.id};
 const changed=Object.keys(Editor.content(work)).filter(k=>JSON.stringify(Editor.content(base)[k])!==JSON.stringify(Editor.content(work)[k]));
 if(current&&!changed.length){result=current;tx.objectStore('settings').delete('teacher-draft:'+work.id);return}
 result.teacherHistoryV1=[...(current?.teacherHistoryV1||[]),{at:now(),fields:changed,before:structuredClone(Editor.content(base)),baseRevision:base.revision||0}];
 result.qualityEditHistory=[...(current?.qualityEditHistory||[]),{at:now(),source:'teacher-editor',fields:changed,before:Object.fromEntries(changed.map(k=>[k,structuredClone(Editor.content(base)[k])])),changes:Object.fromEntries(changed.map(k=>[k,structuredClone(Editor.content(work)[k])]))}];
 if(base.review==='approved'&&work.review==='approved'&&changed.some(k=>['stem','answer','images','answerImages','parts'].includes(k)))result.review='pending';
 result.teacherEditedAt=now();result.updatedAt=now();result.createdAt=result.createdAt||now();result.revision=(current?.revision||0)+1;
 result.qualityReviewV1=structuredClone(current?.qualityReviewV1||{});
 for(const dim of ['formula','answer','image','knowledge','duplicate','type'])if(window.PhysicsQualityReview.signature(base,dim)!==window.PhysicsQualityReview.signature(result,dim))result.qualityReviewV1[dim]={...(result.qualityReviewV1[dim]||{}),status:'modified',signature:window.PhysicsQualityReview.signature(result,dim),reviewedAt:now()};
 applyConcepts(result);if(changed.some(k=>['tags','parts'].includes(k))&&current?.primary_concept_id&&!(result.concept_ids||[]).includes(current.primary_concept_id)){result.qualityEditHistory.at(-1).previousPrimaryConceptId=current.primary_concept_id;result.primary_concept_id=null;}store.put(result);tx.objectStore('settings').delete('teacher-draft:'+work.id);
 }catch(e){failure=e;tx.abort()}};
 tx.oncomplete=()=>yes(result);tx.onabort=()=>no(failure||tx.error||Error('保存事务未完成'));tx.onerror=()=>no(tx.error||Error('本地保存失败'));
 });
 const i=state.questions.findIndex(q=>q.id===saved.id);if(i<0)state.questions.push(saved);else state.questions[i]=saved;invalidateWordDownload();render();return saved;
}

function legacyOpenEditor(id){let q=state.questions.find(x=>x.id===id);if(!q)return;state.current=id;$('editorTitle').textContent='审核题目 · '+q.source+' · 第'+q.sourceNo+'题';
$('editorBody').innerHTML='<div class="editor-fields">'+field('题干（包含公共情境）','editStem',q.stem,true)+field('答案与简短解析','editAnswer',q.answer,true)+field('知识点（用分号分隔）','editTags',(q.tags||[]).join('；'))+
'<label>题型<select id="editType">'+['作图题','选择题','填空题','实验题','计算题','综合题','其他'].map(x=>'<option '+(q.type===x?'selected':'')+'>'+x+'</option>').join('')+'</select></label>'+
'<label>难度<select id="editDifficulty">'+['','容易','普通','困难'].map(x=>'<option value="'+x+'" '+(q.difficulty===x?'selected':'')+'>'+(x||'待审')+'</option>').join('')+'</select></label>'+
'<label>知识点关系<select id="editRelation">'+Object.entries({pending:'尚未审核',single:'单知识点',cross:'真正交叉应用（联合解题）',parallel:'并列小问',options:'选项间独立辨析'}).map(([v,t])=>'<option value="'+v+'" '+(q.relation===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
'<label>审核状态<select id="editReview"><option value="pending">待审核</option><option value="approved" '+(q.review==='approved'?'selected':'')+'>教师已审核</option></select></label></div>'+
'<div class="hint" style="color:#a54832;font-weight:700">'+esc((q.warnings||[]).join('；'))+'</div><h3>题图 · 点击才启动重绘，原图永不覆盖</h3><div class="editor-images">'+(q.images||[]).map((img,i)=>'<div class="image-wrap"><img alt="原题图" src="'+esc(mediaSrc(img))+'"><button class="small" data-redraw="'+i+'">SVG手工重绘</button> '+(img.redrawPng?'<button class="small" data-toggle="'+i+'">'+(img.useRedraw?'使用原图':'采用重绘')+'</button>':'')+'</div>').join('')+'</div>'+
'<div class="buttons"><button id="autoSplit">识别独立小问</button><button id="clearParts" class="muted">取消拆题</button></div><div id="partsEditor"></div>'+
'<div class="buttons"><button id="saveEditor" class="primary">保存并更新题库</button><button id="removeEditor" class="muted">删除本地题目</button></div><p class="hint">拆分后每小题保留来源和稳定ID，且不会自动判定多知识点之间存在交叉应用。共用图片先由所有子题继承，打印前必须检查归属。</p>';
partsEditor(q);
$('autoSplit').onclick=()=>{q.parts=splitParts(q.stem,q);partsEditor(q);if(!q.parts.length)alert('没有检测到明确的（1）（2）连续小问，保留整题。')};
$('clearParts').onclick=()=>{q.parts=[];partsEditor(q)};
$('editorBody').onclick=async e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.redraw!=null)openDraw(q,Number(b.dataset.redraw));if(b.dataset.toggle!=null){let m=q.images[Number(b.dataset.toggle)];m.useRedraw=!m.useRedraw;await put('questions',q);openEditor(q.id)}};
$('saveEditor').onclick=async()=>{q.stem=$('editStem').value.trim();q.answer=$('editAnswer').value.trim();q.tags=uniqueTags($('editTags').value);q.type=$('editType').value;q.difficulty=$('editDifficulty').value;q.relation=$('editRelation').value;q.review=$('editReview').value;q.parts=(q.parts||[]).map((p,i)=>{
const checked=kind=>Array.from($('partsEditor').querySelectorAll('input[data-part-'+kind+']')).filter(el=>el.checked&&el.dataset['part'+kind.split('-').map(v=>v[0].toUpperCase()+v.slice(1)).join('')].startsWith(i+':')).map(el=>Number(el.value));
const imgSel=Array.from($('partsEditor').querySelectorAll('[data-part-image]')).filter(el=>el.checked&&el.dataset.partImage.startsWith(i+':')).map(el=>Number(el.dataset.partImage.split(':')[1]));
const ansSel=Array.from($('partsEditor').querySelectorAll('[data-part-answer-image]')).filter(el=>el.checked&&el.dataset.partAnswerImage.startsWith(i+':')).map(el=>Number(el.dataset.partAnswerImage.split(':')[1]));
return {...p,stem:($('part_'+i)?.value||p.stem).trim(),answer:($('partAnswer_'+i)?.value||'').trim(),imageIndexes:imgSel,answerImageIndexes:ansSel,verifiedImages:true}
});q.revision++;q.updatedAt=now();applyConcepts(q);try{await put('questions',q);$('editorDialog').close();render();tell('已保存题目，历史使用事件继续保留原版本信息。')}catch(e){tell(e.message,true)}};
$('removeEditor').onclick=async()=>{if(!confirm('永久删除这道题？本次操作无法撤销，新备份将不再包含这道题。'))return;try{await deleteTeacherQuestion(q);$('editorDialog').close()}catch(error){tell(error.message,true)}};
$('editorDialog').showModal()}
function download(blob,name){let url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2500)}
async function backup(onlyHistory){let j={settings:onlyHistory?[]:await getAll('settings'),format:'physics-training-bank-v1',exportedAt:now(),questions:onlyHistory?[]:state.questions,events:state.events,meta:onlyHistory?{}:state.meta};download(new Blob([JSON.stringify(j)],{type:'application/json'}),(onlyHistory?'题目使用历史_':'私人题库完整备份_')+today()+'.json');tell('本地备份已导出，请避免公开传播第三方题目。')}

async function restoreObject(j){
 window.PhysicsBankPackage.validate(j,'backup');const qs=j.questions,events=j.events||[],settings=j.settings||[];const meta={...state.meta,...(j.meta||settings.find(s=>s.id==='meta')?.value||{})};
 await new Promise((yes,no)=>{
  const tx=db.transaction(['questions','events','settings'],'readwrite');let failure;
  tx.oncomplete=yes;tx.onabort=()=>no(failure||tx.error||Error('备份恢复失败，已完整回滚。'));tx.onerror=()=>{};
  function* rows(){
   for(const [name,items] of [['questions',qs],['events',events],['settings',settings]]){
    const store=tx.objectStore(name);
    for(const item of items)yield [store,item];
   }
   yield [tx.objectStore('settings'),{id:'meta',value:meta}];
  }
  const pending=rows();
  function writeNext(){
   try{const next=pending.next();if(!next.done){const [store,row]=next.value;store.put(row).onsuccess=writeNext}}
   catch(e){failure=e;tx.abort()}
  }
  writeNext();
 });
 // Restore stored question records exactly; derived annotations belong to the display copy.
 for(const q of qs)applyConcepts(q);
 const merged=new Map(state.questions.map(q=>[q.id,q]));for(const q of qs)merged.set(q.id,q);state.questions=[...merged.values()];const ev=new Map(state.events.map(e=>[e.id,e]));for(const e of events)ev.set(e.id,e);state.events=[...ev.values()];state.meta=meta;
 const restoredShelf=settings.find(s=>s.id===SAVED_FOR_LATER_KEY);
 if(restoredShelf)state.savedForLater=readShelf(restoredShelf.value);
 invalidateWordDownload();window.StudentPracticeExport?.renderHistory?.();
}
async function restoreChunked(records){
 let meta,shelf;
 await new Promise((resolve,reject)=>{
  const tx=db.transaction(['questions','events','settings'],'readwrite'),settings=tx.objectStore('settings');
  let failure;
  function abort(error){failure=error;try{tx.abort()}catch(e){}}
  tx.oncomplete=resolve;
  tx.onabort=()=>{void records.return().catch(()=>{});reject(failure||tx.error||Error('备份恢复失败，已完整回滚。'))};
  const stored=settings.get('meta');
  stored.onsuccess=()=>{meta=stored.result?.value||{};next()};
  function next(){
   let result;
   records.next().then(value=>{result=value},abort);
   writeWhenReady();
   function writeWhenReady(){
    if(failure)return;
    try{
     // Keep the transaction active while ZIP slices and checksums are read.
     if(!result){settings.getKey('meta').onsuccess=writeWhenReady;return}
     if(result.done){settings.put({id:'meta',value:meta});return}
     const {name,row}=result.value;
     if(name==='settings'&&row.id==='meta')meta={...meta,...row.value};
     if(name==='settings'&&row.id===SAVED_FOR_LATER_KEY)shelf=row;
     tx.objectStore(name).put(row).onsuccess=next;
    }catch(error){abort(error)}
   }
  }
 });
 // Reload the display copy after the whole restore commits, one record at a time.
 state.questions=[];state.events=[];
 await new Promise((resolve,reject)=>{
  const tx=db.transaction(['questions','events'],'readonly');
  tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  for(const name of ['questions','events']){
   const result=tx.objectStore(name).openCursor();
   result.onsuccess=()=>{
    const cursor=result.result;if(!cursor)return;
    const row=cursor.value;
    if(name==='questions')applyConcepts(row);
    state[name].push(row);cursor.continue();
   };
  }
 });
 state.meta=meta;
 if(shelf)state.savedForLater=readShelf(shelf.value);
 invalidateWordDownload();window.StudentPracticeExport?.renderHistory?.();
}
async function assignBasket(){if(!state.basket.length)return tell('试题篮为空',true);let cl=prompt('实际布置给哪个班级？',$('classFilter').value||'801');if(!cl||!cl.trim())return;let day=prompt('实际布置日期（YYYY-MM-DD）',today());if(!day)return;if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return tell('日期格式错误',true);let title=prompt('练习名称','物理精准练习')||'物理精准练习';let items=state.basket.map(id=>({id,revision:findQuestion(id)?.revision||1})),scoreWorkspaceId=scoreAssignmentScope(),fingerprint=hash(cl.trim()+'|'+day+'|'+items.map(x=>x.id).sort().join('|'));if(state.events.some(e=>e.status==='assigned'&&(e.scoreWorkspaceId??null)===scoreWorkspaceId&&e.fingerprint===fingerprint))return tell('同班同日同一套题已记录，避免重复计次。',true);if(!confirm('已经实际布置或印发给学生？只有确认后才计入使用次数。'))return;let ev={id:uid(),fingerprint,scoreWorkspaceId,className:cl.trim(),date:day+'T12:00:00',title,items,status:'assigned',createdAt:now()};state.events.push(ev);await put('events',ev);$('classFilter').value=cl.trim();render();tell('已记录 '+cl+' 班实际布置 '+items.length+'题。')}

function printable(id){
const q=findQuestion(id);if(!q)return null;
const pid=id.split('::')[1],p=(q.parts||[]).find(x=>x.id===pid);
if(pid&&!p)throw Error('子题不存在：'+id);
if(p&&((q.images?.length&&(!p.verifiedImages||!Array.isArray(p.imageIndexes)))||
 (q.answerImages?.length&&(!p.verifiedImages||!Array.isArray(p.answerImageIndexes)))))
 throw Error('第'+q.sourceNo+p.label+'题的配图尚未确认，请点击“识别独立小问”核对配图并保存。');
const subset=(arr,indexes)=>p&&Array.isArray(indexes)?indexes.map(i=>arr[i]).filter(Boolean):arr;
const media=(arr,indexes)=>subset(arr,indexes).map(m=>({src:mediaSrc(m),sourceIndex:arr.indexOf(m),optionLabel:m?.optionLabel,displayWidth:m?.displayWidth,placement:m?.placement,sourcePlacement:m?.sourcePlacement})).filter(m=>m.src);
const imgs=media(q.images||[],p?.imageIndexes),ansImgs=media(q.answerImages||[],p?.answerImageIndexes);
return {id,q,
stem:p?[p.sharedContext,p.label+' '+p.stem].filter(Boolean).join('\n'):q.stem,
answer:p?(p.answer||'该小问答案尚未单独审核'):q.answer||'答案暂缺，请教师审核后使用',
images:imgs.map(m=>m.src),imageDetails:imgs,optionImageIndexes:p?.optionImageIndexes||q.optionImageIndexes,
answerImages:ansImgs.map(m=>m.src),answerImageDetails:ansImgs}
}
function autoLayout(){return $('layout').value==='auto'?'single':$('layout').value}
function feedbackHtml(){return $('feedback').checked?'<table class="feedback"><tr><th colspan="2">完成后勾选（不影响评分）</th></tr><tr><td>完成：□ 独立　□ 某一步卡住　□ 需要提示</td><td>针对性：□ 正好　□ 部分相关　□ 不适合</td></tr><tr><td colspan="2">困难：□ 题图理解　□ 规律记忆　□ 步骤衔接　□ 作图表达　□ 其他：________</td></tr></table>':''}
function paperImages(imgs){return imgs.length?'<div class="images">'+imgs.map(s=>'<img alt="题目插图" src="'+esc(s)+'">').join('')+'</div>':''}
const PAPER_STYLE=window.PhysicsPaperLayout?.style||'';
function answerSections(){return [['answerKnowledge','知识点'],['answerAnalysis','分析'],['answerExplanation','解析']].filter(([id])=>$(id)?.checked).map(([,label])=>label)}
function answerCoreSections(){return [['answerText','答案'],['answerSolution','解答']].filter(([id])=>$(id)?.checked!==false).map(([,label])=>label)}
function renderPaperQuestions(blocks,layout){
 return '<div class="questions '+layout+'"><div class="paper-column">'+blocks.flat().map(b=>window.PhysicsPaperLayout.renderBlock(b,window.PhysicsMathContent)).join('')+'</div>'+(layout==='double'?'<div class="paper-column"></div>':'')+'</div>';
}
function buildPages(forcedLayout,compactFigures=false){
 let items=state.basket.map(printable).filter(Boolean);
 if(!items.length)throw Error('请先添加题目到试题篮');
 if(items.some(x=>!x.stem.trim()))throw Error('有题目正文为空，请先审核');
 const layout=forcedLayout||autoLayout(),title='物理精准练习 · '+today();
 const PL=window.PhysicsPaperLayout;if(!PL)throw Error('打印排版模块未加载，请刷新页面');
 const paperOptions={layout,compactFigures,answerSections:answerSections(),answerCoreSections:answerCoreSections()};
 const paperBlocks={front:items.map((item,i)=>PL.itemBlocks(item,i+1,false,paperOptions)),back:items.map((item,i)=>PL.itemBlocks(item,i+1,true,paperOptions))};
 const student=window.StudentPracticeExport?.getSelection?.();
 const meta=student?'班级：'+esc(student.className||'未设置')+'　姓名：'+esc(student.name):'班级：________　姓名：________';
 const front='<div class="sheet" id="frontSheet" data-side="front"><h2>'+title+'</h2><div class="meta">'+meta+'</div><p class="page-warning" hidden></p>'
   +renderPaperQuestions(paperBlocks.front,layout)+'<div class="feedback-slot">'+feedbackHtml()+'</div>'
   +'<div class="foot"><span>请独立完成后核对答案</span><span class="page-label">题目 1/1 · 1/2</span></div></div>';
 const back='<div class="sheet" id="backSheet" data-side="back"><h2>参考答案 · 自我核对</h2><div class="meta">与题目页题号对应'
   +($('answerMode').value==='separate'?' · 此页可单独打印':' · 默认双面打印')
   +'</div><p class="page-warning" hidden></p>'+renderPaperQuestions(paperBlocks.back,layout)
   +'<div class="feedback-slot"><table class="feedback"><tr><td>核对后：□ 能独立重做　□ 看懂但仍有困难　□ 还需要教师讲解</td></tr></table></div>'
   +'<div class="foot"><span>建议用新情境验证是否掌握</span><span class="page-label">答案 1/1 · 2/2</span></div></div>';
 return {front,back,layout,items,compactFigures,paperBlocks};
}
function printDocHtml(p){return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>'+PAPER_STYLE+'</style></head><body>'+(p.pagedHtml||p.front+p.back)+'</body></html>'}
function drawPreview(p){
 state.preview=p;
 p.pagination=null;
 const convert=x=>x.replace('class="sheet"','class="paper sheet"');
 $('printPreview').innerHTML='<style>'+PAPER_STYLE+'</style>'
   +convert(p.front).replace('id="frontSheet"','id="previewFront"')
   +convert(p.back).replace('id="backSheet"','id="previewBack"');
}
async function waitForPreviewMedia(){
 await Promise.allSettled([...Array.from($('printPreview').querySelectorAll('img')).map(img=>img.decode?.()),document.fonts?.ready]);
 if(typeof requestAnimationFrame==='function')await new Promise(resolve=>requestAnimationFrame(()=>resolve()));
}
async function preparePreview(p){
 drawPreview(p);
 await waitForPreviewMedia();
 if(state.preview!==p)return null;
 const host=$('printPreview'),layout=window.PhysicsPaperLayout;
 layout?.sizePreviewPictures(host,p.layout,p.compactFigures);
 p.pagination=layout?.paginate(host);
 if(p.pagination)p.pagedHtml=Array.from(host.querySelectorAll('.sheet')).map(s=>s.outerHTML).join('');
 return inspectPageFit();
}
function inspectPageFit(){
 if(state.preview?.pagination){
  const p=state.preview.pagination,issues=[];if(p.frontPages>1)issues.push('题目页');if(p.backPages>1)issues.push('答案页');
  const invalid=Array.from($('printPreview').querySelectorAll('img')).some(img=>img.complete&&img.naturalWidth===0),wide=Array.from($('printPreview').querySelectorAll('.paper-block')).some(b=>b.scrollWidth>b.clientWidth+3);
  if(p.oversize||invalid||wide)issues.push('不可拆分内容或图片');return {fits:issues.length===0,issues,score:Math.max(0,p.frontPages+p.backPages-2)*10000+p.oversize*50000+(invalid?100000:0)+(wide?50000:0),...p};
 }
 const issues=[],scores=[];
 for(const [i,id] of ['previewFront','previewBack'].entries()){
   const sheet=$(id),label=i===0?'正面':'背面';
   if(!sheet){issues.push(label);scores.push(9999);continue}
   const sheetRect=sheet.getBoundingClientRect(),foot=sheet.querySelector('.foot'),footRect=foot?.getBoundingClientRect();
   if(!footRect||!sheetRect.height){issues.push(label);scores.push(9999);continue}
   // 预留安全空间，避免 Word 与浏览器字体度量略有差别时分页。
   const safeBottom=footRect.top-25;
   const content=Array.from(sheet.querySelectorAll('.questions,.paper-column,.question,.answer,.feedback'));
   let overflow=0;
   const maxRight=sheetRect.right-42;
   for(const el of content){
     const rect=el.getBoundingClientRect();
     overflow=Math.max(overflow,rect.bottom-safeBottom);
     if(rect.right>maxRight+3)overflow=Math.max(overflow,rect.right-maxRight);
     if(el.classList.contains('questions')&&el.scrollWidth>el.clientWidth+3){
       overflow=Math.max(overflow,el.scrollWidth-el.clientWidth);
     }
   }
   const images=Array.from(sheet.querySelectorAll('img'));
   if(images.some(img=>img.complete&&img.naturalWidth===0))overflow=Math.max(overflow,1000);
   scores.push(Math.max(0,overflow));
   if(overflow>1)issues.push(label);
 }
 return {fits:issues.length===0,issues,score:scores.reduce((a,b)=>a+b,0)};
}
function checkPageOverflow(probe,layout,autoSwitched){
 const result=probe||inspectPageFit();
 const lowImages=Array.from($('printPreview').querySelectorAll('img'))
   .filter(img=>img.naturalWidth>0&&img.naturalWidth<300).length;
 const layoutLabel=layout==='double'?'双栏':'单栏';
 const pageCount=result.frontPages?'题目 '+result.frontPages+' 页，答案 '+result.backPages+' 页':'';
 let message=result.frontPages?pageCount+'，采用'+layoutLabel+'。'+(result.frontPages+result.backPages>2?'超出的内容已完整续页显示。':'')+(result.oversize?'有不可拆分内容超过一页高度，已完整显示，请检查打印效果。':'')+(result.issues.includes('不可拆分内容或图片')&&!result.oversize?'请检查图片加载与内容宽度。':''):result.fits?'A4正反面已检查，采用'+layoutLabel+'。':
   result.issues.join('、')+'排版超出A4正反面，仍可导出 Word；导出后请检查打印效果。';
 if(result.frontPages&&!result.fits)message+='仍可导出 Word；导出后请检查打印效果。';
 if(state.preview?.compactFigures)message+=' 已适度调整部分题图尺寸。';
 if(autoSwitched&&result.fits)message='已自动从单栏切换到双栏；'+message;
 if(lowImages)message+=' '+lowImages+'幅原图清晰度较低，建议检查印刷效果。';
 const review=[...new Set([...$('printPreview').querySelectorAll('[data-review-image]')].map(block=>block.dataset.question))];
 if(review.length)message+=' 第 '+review.join('、')+' 题有图片位置待核对，可在题目编辑器中指定位置。';
 $('previewStatus').textContent=message;
 $('previewStatus').dataset.overflow=result.fits?'no':'yes';
 const info=$('layoutDecision');
 if(info){
   info.textContent=result.frontPages
    ?(($('layout').value==='auto'?'自动排版：'+(autoSwitched?'已切换为':'采用'):'手动选择：')+layoutLabel+'，'+pageCount+'。'+(!result.fits?'已显示全部内容，请检查打印效果。':''))
    :$('layout').value==='auto'
    ?(result.fits?(autoSwitched?'自动排版：单栏超出A4，已切换为双栏（正反面均通过检查）。':'自动排版：单栏可容纳正反面内容。'):'自动排版：单栏与双栏均超出A4，仍可导出 Word。')
    :('手动选择：'+layoutLabel+(result.fits?'，正反面已通过浏览器预览检查。':'，内容超出A4，仍可导出 Word。'));
   info.classList.toggle('warning',!result.fits);
 }
 return result.fits;
}
async function showPreview(){
 clearPreview();
 try{
   $('previewStatus').textContent='正在依据A4尺寸检查版式…';
   $('previewStatus').dataset.overflow='yes';
   if(!$('previewDialog').open)$('previewDialog').showModal();
   const chosen=$('layout').value;
   let p=buildPages(chosen==='auto'?'single':chosen);
   let fit=await preparePreview(p);
   if(!fit||state.preview!==p)return null;
   if(chosen==='auto'){
     let best={p,fit};
     const test=async (layout,compactFigures=false)=>{
       const candidate=buildPages(layout,compactFigures);
       const result=await preparePreview(candidate);
       if(!result||state.preview!==candidate)return false;
       const betterScore=result.score<best.fit.score||
         (result.score===best.fit.score&&(result.breaks||0)<(best.fit.breaks||0));
       if(result.fits===best.fit.fits?betterScore:result.fits)best={p:candidate,fit:result};
       return true;
     };
     if(!await test('double'))return null;
     if((!best.fit.fits||best.fit.breaks>0)&&p.items.some(item=>item.images.length||item.answerImages.length)){
       if(!await test('single',true)||!await test('double',true))return null;
     }
     ({p,fit}=best);
     if(state.preview!==p&&(!await preparePreview(p)||state.preview!==p))return null;
   }
   checkPageOverflow(fit,p.layout,chosen==='auto'&&p.layout==='double');
   return p;
 }catch(e){
   clearPreview();
   $('previewStatus').textContent='预览失败：'+(e.message||e);
   $('previewStatus').dataset.overflow='yes';
   tell('预览失败：'+e.message,true);
   return null;
 }
}
let wordDownloadUrl=null;
let exportingWord=false;
function invalidateWordDownload(){
  if(wordDownloadUrl){URL.revokeObjectURL(wordDownloadUrl);wordDownloadUrl=null}
  for(const id of ['wordDownloadLink','previewDownloadLink']){
    const link=$(id);if(link){link.removeAttribute('href');link.style.display='none'}
  }
  clearPreview();
}
function clearPreview(){
  state.preview=null;
  const preview=$('printPreview'),layout=$('layoutDecision');
  if(preview)preview.innerHTML='';
  if(layout)layout.textContent='';
}
function safeFilePart(value){
  return String(value||'').trim().replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/\s+/g,'').replace(/[. ]+$/g,'').slice(0,50)||'unnamed';
}
async function exportWord(){
 const notice=$('previewStatus');
 const noticeError=message=>{
   tell('导出 Word：'+message,true);
   notice.textContent='导出 Word：'+message;
   notice.style.color='#a12729';
 };
 if(exportingWord)return;
 if(!state.basket.length)return noticeError('请先添加题目到试题篮');
 exportingWord=true;
 for(const id of ['wordBtn','previewExportBtn'])$(id).disabled=true;
 try{
   // 导出时直接弹窗选人，不再要求在侧栏提前输入姓名。
   const response=window.StudentPracticeExport?.promptForExport
     ?await window.StudentPracticeExport.promptForExport()
     :{mode:window.StudentPracticeExport?.isStudentMode?.()?'student':'generic',student:window.StudentPracticeExport?.getSelection?.()||null};
   if(!response)return; // 主动取消导出，不显示错误或改动历史
   const studentMode=response.mode==='student';
   const student=response.student||null;
   const group=response.mode==='group'?response.group:null;
   if(studentMode&&!student)throw Error('请选择一个有效的学生姓名');
   // 使用预览确定的实际单/双栏，避免“预览双栏但下载单栏”。
   // 仅在题目、答案、学生或设置发生变化时重新评估；自动模式不会因初选单栏误判过期。
   const requested=$('layout').value;
   const candidate=buildPages(requested==='auto'&&state.preview?state.preview.layout:undefined,
     requested==='auto'&&state.preview?.compactFigures);
   const outdated=!state.preview||state.preview.front!==candidate.front||state.preview.back!==candidate.back;
   if(outdated){
     const evaluated=await showPreview();
     if(!evaluated)throw Error('无法完成A4预览，请检查题目内容');
   }
   const p=state.preview;
   const overflowWarning=notice.dataset.overflow==='yes'?'预览内容超出 A4 正反面，仍已导出。Word 可能续页，请检查打印效果；过高的单个选项或答题表请在 Word 中调整。':'';
   const pending=p.items.filter(x=>x.q.review!=='approved');
   if(pending.length){
     const ok=confirm('当前有 '+pending.length+' 道题尚未标记为“教师已审核”。\n请确认题干、公式、题图和答案是否正确。\n是否仍要导出这次练习？');
     if(!ok){notice.textContent='已取消导出；题目与试题篮均已保留。';return}
   }
   if(!window.PhysicsWordExport?.createDocx)throw Error('Word 生成程序加载失败，请按 Ctrl+F5 刷新页面');
   notice.style.color='#436484';
   notice.textContent='正在生成 Word（图片较多时可能需要几秒钟）…';
   const blob=await window.PhysicsWordExport.createDocx({
     items:p.items,
     title:'物理精准练习',
     date:today(),
     student,
     group,
     layout:p.layout,
     compactFigures:p.compactFigures,
     answerMode:$('answerMode').value,
     answerSections:answerSections(),
     answerCoreSections:answerCoreSections(),
     paperBlocks:p.paperBlocks,
     feedback:$('feedback').checked
   });
   if(state.preview!==p)throw Error('试题篮或导出设置已变化，请重新导出。');
   if(!(blob instanceof Blob)||blob.size<500)throw Error('生成的 Word 文件数据为空');
   // 生成过程中如果教师切换到了另一名学生，禁止为先前的学生保存/记账。
   const modeNow=Boolean(window.StudentPracticeExport?.isStudentMode?.());
   const selectedNow=modeNow?window.StudentPracticeExport.getSelection():null;
   if(modeNow!==studentMode||(student&&(selectedNow?.key!==student.key)))throw Error('生成过程中选择的学生发生变化，请重新导出，避免误记到其他学生名下。');
   const filename=student
     ?safeFilePart(student.className||'班级')+'_'+safeFilePart(student.name)+'_物理精准练习_'+today()+'.docx'
     :group?safeFilePart(group.className)+'_'+safeFilePart(group.subject)+'_'+safeFilePart(group.grade)+'_物理精准练习_'+today()+'.docx'
     :'physics_practice_'+today()+(p.layout==='double'?'_2col':'_1col')+'.docx';
   if(wordDownloadUrl)URL.revokeObjectURL(wordDownloadUrl);
   wordDownloadUrl=URL.createObjectURL(blob);
   for(const id of ['wordDownloadLink','previewDownloadLink']){
     const link=$(id);link.href=wordDownloadUrl;link.download=filename;link.style.display='inline-flex';
   }
   $('wordDownloadLink').click();
   let savedHistory=true;
   try{
     const history=window.PracticeExportHistory,subject=group?.subject||student?.subject||'';
     const record=history.create({id:uid(),filename,source:'basket',layout:p.layout,subject,
       scoreWorkspaceId:group?.scoreWorkspaceId??student?.scoreWorkspaceId??null,exam:group?.exam||student?.exam||null,
       items:history.snapshot(p.items),recipients:group?group.names.map(name=>({name,className:group.className,grade:group.grade})):student?[student]:[]});
     await put('events',record);state.events.push(record);
     window.StudentPracticeExport?.renderHistory?.();window.PhysicsBankWorkspace?.notifyExport?.();
   }catch(e){savedHistory=false;console.error('[题库]导出记录保存失败',e)}
   const historyMessage=savedHistory?'已写入导出记录。':'导出记录保存失败，请检查浏览器存储空间。';
   notice.textContent='Word 已生成：'+filename+'（'+Math.round(blob.size/1024)+' KB）。'+historyMessage
     +' '+overflowWarning+' 若浏览器未自动保存，请点击“点击保存 Word”。';
   notice.style.color=!savedHistory?'#a12729':overflowWarning?'#8a472e':'#17633f';
   tell('Word 已生成并发起下载。'+overflowWarning+historyMessage+' 如未下载请点击“保存已生成的 Word”。',!savedHistory);
 }catch(e){
   noticeError(e.message||String(e));
   console.error('[题库 Word 导出失败]',e);
 }finally{
   exportingWord=false;
   for(const id of ['wordBtn','previewExportBtn'])$(id).disabled=false;
 }
}

function openDraw(q,i){
let m=q.images[i];if(!m)return;state.draw={qid:q.id,imgIndex:i,pending:null};
$('drawOriginal').src=m.data||m.src||'';const svg=$('drawCanvas'),ns='http://www.w3.org/2000/svg';svg.innerHTML='<defs><marker id="qbArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L10 5 L0 10Z" fill="#111"/></marker></defs>';
if(m.redrawSvg){try{let parsed=new DOMParser().parseFromString(m.redrawSvg,'image/svg+xml');for(const node of parsed.querySelectorAll('[data-shape]'))svg.appendChild(document.importNode(node,true))}catch(e){console.warn('已保存的SVG无法继续编辑',e)}}
$('drawDialog').showModal();
svg.onclick=e=>{let p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;let a=p.matrixTransform(svg.getScreenCTM().inverse()),x=Math.round(a.x),y=Math.round(a.y),mode=$('drawMode').value;if(mode==='text'){let t=document.createElementNS(ns,'text');t.setAttribute('x',x);t.setAttribute('y',y);t.textContent=$('drawText').value||'F';t.setAttribute('data-shape','1');svg.appendChild(t);return}
if(!state.draw.pending){state.draw.pending={x,y};return}let s=state.draw.pending;state.draw.pending=null;let tag=['line','arrow'].includes(mode)?'line':mode,el=document.createElementNS(ns,tag);if(tag==='line'){el.setAttribute('x1',s.x);el.setAttribute('y1',s.y);el.setAttribute('x2',x);el.setAttribute('y2',y);if(mode==='arrow')el.setAttribute('marker-end','url(#qbArrow)')}else if(tag==='rect'){el.setAttribute('x',Math.min(s.x,x));el.setAttribute('y',Math.min(s.y,y));el.setAttribute('width',Math.abs(x-s.x));el.setAttribute('height',Math.abs(y-s.y))}else{el.setAttribute('cx',(s.x+x)/2);el.setAttribute('cy',(s.y+y)/2);el.setAttribute('rx',Math.abs(x-s.x)/2);el.setAttribute('ry',Math.abs(y-s.y)/2)}el.setAttribute('data-shape','1');svg.appendChild(el)};
$('drawUndo').onclick=()=>{state.draw.pending=null;let arr=svg.querySelectorAll('[data-shape]');if(arr.length)arr[arr.length-1].remove()};
$('drawReset').onclick=()=>{if(confirm('清空重绘草稿？')){svg.querySelectorAll('[data-shape]').forEach(x=>x.remove());state.draw.pending=null}};
$('drawSave').onclick=async()=>{if(!svg.querySelector('[data-shape]'))return alert('请先绘制至少一个对象');let content='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500"><defs><marker id="qbArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L10 5 L0 10Z" fill="#111"/></marker></defs><rect width="800" height="500" fill="white"/>'+Array.from(svg.querySelectorAll('[data-shape]')).map(x=>x.outerHTML).join('')+'</svg>';let url=URL.createObjectURL(new Blob([content],{type:'image/svg+xml'}));try{let img=new Image();img.src=url;await img.decode();let c=document.createElement('canvas');c.width=1600;c.height=1000;let ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);m.redrawSvg=content;m.redrawPng=c.toDataURL('image/png');m.useRedraw=true;await put('questions',q);$('drawDialog').close();openEditor(q.id);tell('已保存教师重绘的 SVG 和打印PNG，原图仍在，需核验所有物理细节。')}catch(e){alert('保存重绘图失败：'+e.message)}finally{URL.revokeObjectURL(url)}}
}
window.PhysicsQuestionBank={splitParts,hash,norm,sourceBase,uniqueTags,buildPages};
window.PhysicsPracticeDiagnostics?.bind(()=>db);
init();
})();

