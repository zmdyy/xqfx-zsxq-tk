/* 题库质量审核 V2：教师只做三种动作；检查定位、数据导出、版本回写由系统完成。 */
(function(root){
'use strict';
const $=id=>document.getElementById(id),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MODES=[['overview','待办总览'],['image','图片'],['formula','公式与单位'],['answer','答案'],['duplicate','重复题'],['knowledge','知识点'],['type','题型']];
const TYPES=['选择题','填空题','作图题','实验题','计算题','综合题','其他'];
const TASKS=['选项判断','填空','作图/连线','实验探究','计算','数据或图像处理','综合情境'];
const STATUS={pending:'待核查',repair:'待修复',dismissed:'疑点已排除',modified:'已修改待复核',awaitingAcceptance:'修复待验收',stale:'内容改变待核验',approved:'已核查',resolved:'已处理',discuss:'待讨论'};
let api,mode='overview',scope='risks',query='',id='',peerId='',queue=[],diag=new Map(),dupes=new Map(),drawer=false,selectedIssue='',message='',saving=false;
let exportingQueue=false;
let reviewActive=false,homeView=null,routeWork=Promise.resolve(),reviewVersion=null,returningHome=false;
let duplicateStems=[],duplicateMatches=new Map();
const D=()=>root.PhysicsQualityDiagnostics;
const normalize=s=>D().norm(s);
function signature(q,d){
 const imgs=a=>(a||[]).map(i=>i.contentHash||((i.data||i.ref||'').slice(0,48))+'-'+(i.data?.length||0)).join(';');
 const v={image:[q.stem,imgs(q.images),imgs(q.answerImages)].join('|'),formula:[q.stem,q.answer].join('|'),answer:[q.stem,q.answer,imgs(q.answerImages)].join('|'),duplicate:[normalize(q.stem),imgs(q.images)].join('|'),knowledge:[q.stem,JSON.stringify(q.tags||[]),q.relation,JSON.stringify(q.knowledgeMappingV1?.parts?.map(p=>[p.part_id,p.primary_concept_id,p.related_concept_ids,p.assessment_ids])||[])].join('|'),type:[q.stem,q.type].join('|')};
 let h=2166136261;for(const x of v[d]||''){h^=x.charCodeAt(0);h=Math.imul(h,16777619)}return (h>>>0).toString(36);
}
function audit(q,d){
 const r=q.qualityReviewV1?.[d];if(!r)return {status:'pending',issues:{}};
 if(!r.signature&&['approved','dismissed'].includes(r.status)&&r.importedContentSignature){r.signature=r.importedContentSignature;}
 if(['approved','dismissed','modified'].includes(r.status)&&r.signature!==signature(q,d))return {...r,status:'stale'};
 const flagged=diag.get(q.id)?.filter(x=>x.dim===d)||[];
 const decisions=r.issues||{};
 if(flagged.length&&Object.keys(decisions).length){
  const unresolved=flagged.filter(x=>!decisions[x.id]||decisions[x.id].signature!==signature(q,d));
  if(flagged.some(x=>decisions[x.id]?.status==='repair'&&decisions[x.id].signature===signature(q,d)))return {...r,status:'repair'};
  if(!unresolved.length)return {...r,status:'dismissed'};
  return {...r,status:'pending'};
 }
 return r;
}
function buildIndexes(){
 const questions=api.getQuestions(),byId=new Map(questions.map(q=>[q.id,q]));dupes=new Map();diag=new Map();
 if(questions.length!==duplicateStems.length||questions.some((q,i)=>q.id!==duplicateStems[i].id||q.stem!==duplicateStems[i].stem)){
  duplicateStems=questions.map(({id,stem})=>({id,stem}));
  duplicateMatches=D().duplicateCandidates(duplicateStems);
 }
 for(const q of questions){
  const peers=(duplicateMatches.get(q.id)||[]).map(pair=>byId.get(pair.id)).filter(peer=>peer&&!pairDecision(q,peer));
  if(peers.length)dupes.set(q.id,peers);
 }
 for(const q of questions)diag.set(q.id,D().scan(q,{duplicates:dupes,catalogByName:api.catalogByName,catalogById:api.catalogById}));
}
function pairDecision(a,b){const key=[a.id,b.id].sort().join('|');const r=a.duplicatePairsV1?.[key]||b.duplicatePairsV1?.[key];if(!r)return false;return ['different','variation','same'].includes(r.verdict)&&r.signatures?.[a.id]===signature(a,'duplicate')&&r.signatures?.[b.id]===signature(b,'duplicate');}
function issues(q,d){const i=diag.get(q.id)||[];return d==='overview'?i:i.filter(x=>x.dim===d)}
function filteredIssue(q,d){
 const a=audit(q,d),signatureNow=signature(q,d);
 if(a.status==='approved')return [];
 if(a.status==='dismissed'&&a.signature===signatureNow&&!Object.keys(a.issues||{}).length)return [];
 return issues(q,d).filter(x=>!(a.issues?.[x.id]?.status==='dismissed'&&a.issues[x.id]?.signature===signatureNow));
}
function overall(q){
 const states=MODES.slice(1).map(([d])=>audit(q,d).status);
 if(states.includes('repair'))return {code:'repair',label:'待修复'};
 if(states.includes('awaitingAcceptance'))return {code:'accept',label:'修复待验收'};
 if(states.includes('modified'))return {code:'modified',label:'已修改待复核'};
 if(states.includes('stale'))return {code:'stale',label:'内容变化待复核'};
 if(states.includes('discuss'))return {code:'discuss',label:'待讨论'};
 if(MODES.slice(1).some(([d])=>filteredIssue(q,d).length))return {code:'risk',label:'有疑点待核查'};
 return q.review==='approved'?{code:'teacher',label:'已有人工作业审核'}:{code:'screened',label:'规则检查通过（非物理正确性认证）'};
}
function relevant(q){
 if(mode==='image')return !!((q.images||[]).length||(q.answerImages||[]).length||issues(q,'image').length);
 if(mode==='duplicate')return dupes.has(q.id);
 return true;
}
function include(q){
 if(!relevant(q))return false;
 if(query&&!normalize([q.id,root.PhysicsQuestionSources?.search(q)||q.source,q.sourceNo,q.stem,(q.tags||[]).join(' ')].join(' ')).includes(normalize(query)))return false;
 const states=mode==='overview'?MODES.slice(1).map(([d])=>audit(q,d).status):[audit(q,mode).status];
 if(scope==='knowledge-conflict')return mode==='knowledge'&&filteredIssue(q,'knowledge').some(x=>x.type===D().conflictType);
 if(scope==='all'||(mode==='duplicate'&&scope==='risks'))return true;
 if(scope==='repair')return states.includes('repair');
 if(scope==='approved')return mode==='overview'?overall(q).code==='screened'||overall(q).code==='teacher':states.includes('dismissed')||states.includes('approved');
 if(scope==='discuss')return states.includes('discuss');
 if(scope==='pending')return states.some(x=>['pending','modified','awaitingAcceptance','stale'].includes(x));
 if(mode==='overview')return !['screened','teacher'].includes(overall(q).code);
 return states.some(x=>['repair','awaitingAcceptance','stale','modified','discuss'].includes(x))||filteredIssue(q,mode).length>0;
}
function issueScore(q){return issues(q,mode).length+(['repair','awaitingAcceptance','stale'].includes(audit(q,mode).status)?4:0)}
function tabs(){
 const qs=api.getQuestions();
 $('qrTabs').innerHTML=MODES.map(([d,title])=>{
  const count=d==='overview'?qs.filter(q=>!['screened','teacher'].includes(overall(q).code)).length:
  d==='duplicate'?dupes.size:qs.filter(q=>issues(q,d).length&&audit(q,d).status!=='dismissed'&&audit(q,d).status!=='approved').length;
  return '<button type="button" class="qr-tab '+(mode===d?'active':'')+'" data-dim="'+d+'">'+title+'<small>'+count+'道待关注</small></button>';
 }).join('');
 $('qrSummary').textContent='';
}
function media(x){return x?.repair?.originalData||((x?.useRedraw&&x.redrawPng)||x?.data||x?.src||'')}
function gallery(images,title,editable){
 if(!images?.length)return '';
 const side=title==='原题图片'?'images':'answerImages';
 return '<h4>'+title+'</h4><div class="qr-gallery">'+images.map((im,i)=>{
  const r=im.repair||{};
  return '<figure><figcaption>'+title+' '+(i+1)+'</figcaption><button type="button" data-zoom><img loading="lazy" alt="'+title+'" src="'+esc(media(im))+'"></button>'+
  (editable&&r.candidateData?'<div class="qr-compare"><b>修复候选</b><button type="button" data-zoom><img loading="lazy" alt="修复候选" src="'+esc(r.candidateData)+'"></button></div>':'')+
  (editable&&r.alternativeCandidateData?'<div class="qr-compare"><b>备选高清图</b><button type="button" data-zoom><img loading="lazy" alt="备选高清图" src="'+esc(r.alternativeCandidateData)+'"></button></div>':'')+
  (editable&&r.candidateData?'<div class="qr-image-tools"><button type="button" data-image-action="approve" data-side="'+side+'" data-index="'+i+'">采用候选</button><button type="button" data-image-action="reject" data-side="'+side+'" data-index="'+i+'">保留原图</button></div>':'')+'</figure>';
 }).join('')+'</div>';
}
function issueTags(q){
 const all=issues(q,'overview'),groups=new Map();
 for(const issue of all){
  const key=issue.dim,group=groups.get(key)||{first:issue,count:0};
  group.count++;groups.set(key,group);
 }
 const names={formula:'公式与符号异常',image:'图片异常',answer:'答案异常',duplicate:'疑似重复题',knowledge:'知识点匹配',type:'题型需复核'};
 return groups.size?'<div class="qr-flags">'+Array.from(groups,([key,g])=>
 '<button type="button" data-issue-id="'+esc(g.first.id)+'" data-switch="'+esc(key)+'" class="qr-issue">'+
 esc(names[key]||g.first.type)+(g.count>1?' · '+g.count+'处':'')+' ↗</button>').join('')+'</div>':'';
}
function original(q,name,withRepair){
 const i=issues(q,'overview');
 const show=source=>{const text=String(q[source]||'');return i.some(x=>x.source===source&&x.precision==='exact')?D().markText(text,i,source,esc):(root.PhysicsMathContent?.html(text)||esc(text));};
 return '<div class="qr-evidence-body"><div class="qr-meta">'+esc(name||q.id)+' · '+esc(root.PhysicsQuestionSources?.title(q)||q.source||'')+' · 第'+esc(q.sourceNo||'?')+'题 · '+esc(q.type)+'</div>'+
 issueTags(q)+'<h3>原题</h3><div class="qr-stem">'+show('stem')+'</div>'+
 gallery(q.images||[],'原题图片',withRepair)+
 '<h3 id="qrAnswerHeading">答案与解析</h3><div class="qr-stem qr-answer-text">'+(q.answer?show('answer'):'<span class="qr-neutral">暂无文字答案</span>')+'</div>'+
 gallery(q.answerImages||[],'答案图片',withRepair)+'</div>';
}
function diagnosticPanel(q){
 const items=scope==='knowledge-conflict'?filteredIssue(q,'knowledge').filter(x=>x.type===D().conflictType):issues(q,mode);
 if(!items.length)return '<p class="qr-no-issue">规则未发现此类异常；不代表物理正确性已确认。</p>';
 const types=Array.from(new Set(items.map(x=>x.type))).join('、');
 return '<section class="qr-diagnostics qr-diagnostics-group"><strong>'+esc(types)+(items.length>1?'（'+items.length+'处）':'')+'</strong>'+
 '<div class="qr-diagnostic-summary">以下是同一审核项目的全部异常位置；点击对应位置查看高亮，不需要分别浏览多个大提示框。</div>'+
 '<div class="qr-diagnostic-positions">'+items.map((i,n)=>
 '<button type="button" class="qr-diagnostic '+(selectedIssue===i.id?'active':'')+'" data-issue-select="'+esc(i.id)+'" aria-pressed="'+(selectedIssue===i.id?'true':'false')+'">'+
 '<b>位置 '+(n+1)+'：'+esc(i.location)+'</b><small>'+esc(i.evidence)+'</small>'+
 (i.precision==='unlocated'?'<em>仅规则怀疑，尚未定位</em>':'<em>点击定位</em>')+'</button>').join('')+'</div><p class="qr-selected-position" role="status" aria-live="polite">请选择一个异常位置</p></section>';
}
function selectIssue(issueId,scroll=false){
 selectedIssue=issueId||'';
 const host=$('qrContent');
 const buttons=Array.from(host.querySelectorAll('[data-issue-select]'));
 const chosen=buttons.find(b=>b.dataset.issueSelect===selectedIssue);
 for(const b of buttons){const active=b===chosen;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));}
 const marks=Array.from(host.querySelectorAll('[data-issue]'));
 const target=marks.find(m=>m.dataset.issue===selectedIssue);
 for(const m of marks)m.classList.toggle('qr-current-issue',m===target);
 const status=host.querySelector('.qr-selected-position');
 if(status)status.textContent=chosen?'当前选中：'+chosen.querySelector('b').textContent+(target?'（左侧对应位置已突出显示）':'（尚无精确定位，请结合题目核对）'):'请选择一个异常位置';
 if(scroll&&target)target.scrollIntoView({behavior:'smooth',block:'center'});
}
function special(q){
 if(mode==='overview')return '<div class="qr-overview-actions">'+MODES.slice(1).map(([d,title])=>
 '<button type="button" class="qr-task-row" data-switch="'+d+'"><b>'+title+'</b><span>'+(STATUS[audit(q,d).status]||'待核查')+'</span><span>进入 →</span></button>').join('')+'</div>';
 if(mode==='formula'||mode==='answer')return '<p>题干、答案、单位和公式统一在上方“物理编辑器”修改。这里保留审核结论与教师备注。</p>';
 if(mode==='knowledge'){
  const concepts=Array.from(new Map(Array.from(api.catalogByName.values()).filter(v=>v?.name).map(v=>[v.name,v])).values());
  const A=root.PhysicsConceptAssessment;A?.annotate(q);const mapping=q.knowledgeMappingV1;const mappingView=mapping?'<div class="qr-mapping">'+mapping.parts.map(p=>'<p><b>'+esc(p.part_label)+'</b> · '+esc((p.concept_ids||[]).map(id=>A.getCatalog().concepts.find(c=>c.concept_id===id)?.name||id).join('；'))+'<br>考法：'+esc(A.methodNames(p.assessment_ids).join('；'))+'<br>'+esc(p.primary_concept_id?'已确定主知识点':'主辅关系待复核')+'<label>主知识点<select data-task-primary="'+esc(p.part_id)+'"><option value="">待确定</option>'+(p.concept_ids||[]).map(cid=>'<option value="'+esc(cid)+'"'+(cid===p.primary_concept_id?' selected':'')+'>'+esc(A.getCatalog().concepts.find(c=>c.concept_id===cid)?.name||cid)+'</option>').join('')+'</select></label><label>具体考法（可多选）<select multiple size="4" data-task-assessments="'+esc(p.part_id)+'">'+A.getCatalog().methods.filter(m=>!m.concept_ids||m.concept_ids.some(id=>p.concept_ids.includes(id))).map(m=>'<option value="'+esc(m.id)+'"'+(p.assessment_ids.includes(m.id)?' selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select></label></p>').join('')+'</div>':'';
  return mappingView+'<label>从知识图谱搜索<input type="text" id="qrKnowledgePick" list="qrKnowledgeOptions" placeholder="搜索或输入知识点名称"></label>'+
  '<datalist id="qrKnowledgeOptions">'+concepts.map(v=>'<option value="'+esc(v.name)+'">'+esc(v.module||'')+'</option>').join('')+'</datalist>'+
  '<button type="button" data-add-concept>＋添加知识点</button><label>已有知识点<textarea id="qrTags">'+esc((q.tags||[]).join('；'))+'</textarea></label>'+
  '<label>知识点关系<select id="qrRelation">'+Object.entries({pending:'待判断',single:'单知识点',cross:'真正交叉应用',parallel:'并列小问',options:'选项辨析'}).map(([val,text])=>
 '<option value="'+val+'"'+(q.relation===val?' selected':'')+'>'+text+'</option>').join('')+'</select></label>';
 }
 if(mode==='type'){
  const tasks=q.typeAudit20261011?.teacherReview?.tasks||[];
  return '<h4>次级考法</h4><div class="qr-tasks">'+TASKS.map(t=>'<label><input type="checkbox" data-task="'+esc(t)+'"'+(tasks.includes(t)?' checked':'')+'>'+esc(t)+'</label>').join('')+'</div>';
 }
 if(mode==='image')return '<button type="button" data-image-batch>高级图片对照与整库ZIP导出</button>';
 return '';
}
function rendered(){
 const q=api.getQuestions().find(x=>x.id===id),host=$('qrContent');
 if(!q){
  host.innerHTML='<p class="qr-empty">'+(mode==='duplicate'?'没有符合条件的疑似重复题':'没有符合条件的题目')+'</p>'+(mode==='duplicate'&&message?'<p class="qr-result" role="status">'+esc(message)+'</p>':'');
  return;
 }
 const peer=mode==='duplicate'?(dupes.get(q.id)||[]).find(x=>x.id===peerId)||(dupes.get(q.id)||[])[0]:null;
 if(peer)peerId=peer.id;
 let left=original(q,mode==='duplicate'?'题目A · '+q.id:q.id,mode==='image');
 if(mode==='duplicate'){
  const choices=(dupes.get(q.id)||[]).map(t=>'<option value="'+esc(t.id)+'"'+(t.id===peerId?' selected':'')+'>'+esc(t.id)+' · '+esc(t.sourceNo||'')+'题</option>').join('');
  left='<div class="qr-pair-header"><b>题目A（当前题）</b></div>'+left;
  const score=duplicateMatches.get(q.id)?.find(pair=>pair.id===peerId)?.score;
  const right='<div class="qr-pair-header"><b>题目B（疑似重复）</b><span id="qrDuplicateScore">题干相似度 '+esc(score)+'%</span><select id="qrPeerPicker" aria-label="选择对照题">'+choices+'</select></div>'+original(peer,'题目B · '+peer.id,false);
  host.innerHTML='<div class="qr-duplicate-workspace"><div class="qr-review-layout qr-duplicate-mode"><section class="qr-evidence">'+left+'</section><section class="qr-evidence qr-evidence-b">'+right+'</section></div>'+
  '<div class="qr-duplicate-controls"><label>教师备注（可选）<textarea id="qrNote" placeholder="可选：记录判断依据">'+esc(audit(q,mode).note||'')+'</textarea></label>'+actions(q)+'</div></div>';
  return;
 }
 const side='<div class="qr-side"><div class="qr-side-title"><b>'+esc(Object.fromEntries(MODES)[mode])+'</b></div>'+
 '<div class="qr-side-scroll">'+diagnosticPanel(q)+special(q)+
 (mode==='overview'?'':'<label>教师备注<textarea id="qrNote" placeholder="可选：描述位置及问题">'+esc(audit(q,mode).note||'')+'</textarea></label>')+
 '</div>'+actions(q)+'</div>';
 host.innerHTML='<button type="button" data-unified-editor class="primary">打开物理编辑器 · 单位 / 公式 / 对照</button><div class="qr-review-layout"><section class="qr-evidence">'+left+'</section>'+side+'</div>';
 selectIssue(selectedIssue);
}
function actions(q){
 if(mode==='duplicate'){
  const disabled=saving?' disabled':'';
  return '<div class="qr-side-bottom qr-compact-actions"><div class="qr-primary-actions qr-duplicate-actions">'+
  '<button type="button" data-duplicate-action="keep-a" title="完全重复：保留题目A，归档题目B"'+disabled+'>保留 A<small>归档 B</small></button>'+
  '<button type="button" data-duplicate-action="variation" title="判定为同题变式，两题均保留"'+disabled+'>变式都保留<small>A、B 均保留</small></button>'+
  '<button type="button" data-duplicate-action="keep-b" title="完全重复：保留题目B，归档题目A"'+disabled+'>保留 B<small>归档 A</small></button></div>'+
  '<span class="qr-result" role="status">'+esc(saving?'正在保存…':message||'点击任一按钮即保存本组审核结论')+'</span></div>';
 }
 if(mode==='overview')return '<div class="qr-side-bottom"><p>点击右侧的审核项目开始。</p><span>当前题：'+esc(overall(q).label)+'</span></div>';
 return '<div class="qr-side-bottom qr-compact-actions"><div class="qr-primary-actions">'+
 '<button type="button" data-decision="repair">需修复</button>'+
 '<button type="button" data-decision="dismissed">排除疑点</button>'+
 '<button type="button" class="primary" data-save-all>保存修改</button>'+
 (mode==='duplicate'?'':'<label>题型 <select id="qrMainType" aria-label="题目主类型">'+TYPES.map(t=>'<option'+(q.type===t?' selected':'')+'>'+t+'</option>').join('')+'</select></label>')+'</div>'+
 '<span class="qr-result">'+esc(STATUS[audit(q,mode).status]||'待核查')+' · '+esc(overall(q).label)+' · '+esc(message)+'</span></div>';
}
function render(){
 if(!api)return;
 buildIndexes();tabs();
 queue=api.getQuestions().filter(include).sort((a,b)=>issueScore(b)-issueScore(a)||String(a.source||'').localeCompare(String(b.source||''),'zh-CN'));
 if(!queue.some(q=>q.id===id))id=queue[0]?.id||'';
 const pos=queue.findIndex(q=>q.id===id),page=Math.floor(Math.max(pos,0)/40),items=queue.slice(page*40,(page+1)*40);
 $('qrList').innerHTML=items.map(q=>'<button data-id="'+esc(q.id)+'" class="'+(q.id===id?'active':'')+'" title="'+esc(root.PhysicsQuestionSources?.search(q)||q.source||'')+'"><b>'+esc(root.PhysicsQuestionSources?.title(q)||q.source||q.id)+'</b><small>第'+esc(q.sourceNo||'?')+'题 · '+esc(q.type||'其他')+'</small><small>'+esc((q.stem||'').slice(0,55))+'</small></button>').join('')||'<p class="qr-empty">没有符合条件的题目</p>';
 $('qrCount').textContent=pos<0?'0 / 0':'第 '+(pos+1)+' / '+queue.length+' 题';
 $('qrQueueBadge').textContent='('+queue.length+'道)';
 $('qrExportQueue').disabled=exportingQueue||!queue.length;
 $('qrPrevious').disabled=pos<=0;$('qrFollowing').disabled=pos<0||pos===queue.length-1;
 rendered();
}
function focusMode(d,issue){
 mode=d;selectedIssue=issue||'';scope='risks';query='';message='';$('qrScope').value='risks';$('qrSearch').value='';render();
}
function drawerSet(on){
 drawer=!!on;$('qrDrawer').classList.toggle('open',drawer);$('qrDrawer').setAttribute('aria-hidden',String(!drawer));
 $('qrDrawerBackdrop').hidden=!drawer;$('qrQueueToggle').setAttribute('aria-expanded',String(drawer));
}
function next(step){const p=queue.findIndex(q=>q.id===id);if(p+step<0||p+step>=queue.length)return;id=queue[p+step].id;peerId='';message='';render()}
async function saveChange(q,changes,kind){
 const fields=Object.keys(changes).filter(k=>JSON.stringify(changes[k])!==JSON.stringify(q[k]));
 if(!fields.length){message='没有内容变化';return true}
 const before={},changed={};for(const k of fields){before[k]=q[k];changed[k]=changes[k]}
 const old={...q,teacherEditedAt:q.teacherEditedAt,qualityEditHistory:q.qualityEditHistory,qualityReviewV1:q.qualityReviewV1};
 const now=new Date().toISOString();
 try{
  Object.assign(q,changed);
  if(fields.includes('tags'))api.updateConcepts?.(q);
  q.revision=Number(q.revision||1)+1;q.updatedAt=now;q.teacherEditedAt=now;
  q.qualityEditHistory=[...(q.qualityEditHistory||[]),{at:now,label:kind,before,changes:changed}];
  const review={...(q.qualityReviewV1||{})};
  for(const f of fields){
   for(const dim of ({stem:['formula','answer','duplicate','knowledge','type'],answer:['formula','answer'],type:['type'],tags:['knowledge'],relation:['knowledge'],knowledgeMappingV1:['knowledge'],typeAudit20261011:['type']})[f]||[]){
    review[dim]={...(review[dim]||{}),status:'modified',signature:signature(q,dim),reviewedAt:now,note:'教师已修改，待复核'};
   }
  }
  q.qualityReviewV1=review;
  await api.save(q);api.onChange?.();message='修改已保存，相关项目待复核';return true;
 }catch(e){Object.assign(q,old);message='保存失败：'+e.message;return false}
}
async function save(){
 const q=api.getQuestions().find(x=>x.id===id);if(!q)return;
 if(mode==='duplicate'||saving)return;
 const changes={},type=$('qrMainType')?.value;
 if(type&&type!==q.type)changes.type=type;
 if(mode==='formula'){changes.stem=q.stem;changes.answer=q.answer;if(!changes.stem.trim()){message='题干不能清空';rendered();return}}
 if(mode==='answer')changes.answer=q.answer;
 if(mode==='knowledge'){
  const tags=Array.from(new Set($('qrTags').value.split(/[；;,，、]/).map(x=>x.trim()).filter(Boolean)));
  if(!tags.length){message='知识点不能全部删除';rendered();return}
  changes.tags=tags;changes.relation=$('qrRelation').value;
  if(root.PhysicsConceptAssessment){const A=root.PhysicsConceptAssessment,shadow={...q,tags,relation:changes.relation};A.annotate(shadow,{force:true});const mapping=JSON.parse(JSON.stringify(shadow.knowledgeMappingV1));const allowed=new Set(A.getCatalog().methods.map(m=>m.id));for(const p of mapping.parts){const pick=Array.from($('qrContent').querySelectorAll('[data-task-primary]')).find(el=>el.dataset.taskPrimary===p.part_id);const input=Array.from($('qrContent').querySelectorAll('[data-task-assessments]')).find(el=>el.dataset.taskAssessments===p.part_id);const chosenPrimary=pick?.value||null,primary=pick&&(!chosenPrimary||p.concept_ids.includes(chosenPrimary))?chosenPrimary:p.primary_concept_id||null,methods=input?Array.from(input.selectedOptions).map(o=>o.value):p.assessment_ids;if(methods.some(x=>!allowed.has(x))){message='考法编号无效，请使用已列出的目录编号';rendered();return;}p.primary_concept_id=primary;p.related_concept_ids=primary?p.concept_ids.filter(x=>x!==primary):[];p.candidate_concept_ids=primary?[]:p.concept_ids;p.assessment_ids=methods;p.status=primary?'confirmed':'needsReview';}mapping.status=mapping.parts.some(p=>!p.primary_concept_id)?'needsReview':'approved';mapping.signature=A.digest(shadow);changes.knowledgeMappingV1=mapping;changes.assessment_ids=Array.from(new Set(mapping.parts.flatMap(p=>p.assessment_ids)));changes.concept_ids=shadow.concept_ids;const primaries=mapping.parts.map(p=>p.primary_concept_id);changes.primary_concept_id=primaries.length&&primaries.every(cid=>cid&&cid===primaries[0])?primaries[0]:null;}
 }
 if(mode==='type'){
  const tasks=Array.from($('qrContent').querySelectorAll('[data-task]:checked')).map(e=>e.dataset.task);
  changes.typeAudit20261011={...(q.typeAudit20261011||{}),teacherReview:{...(q.typeAudit20261011?.teacherReview||{}),status:'confirmed',type:type||q.type,tasks,reviewedAt:new Date().toISOString()}};
 }
 await saveChange(q,changes,mode);render();
}
async function resolveDuplicate(q,choice){
 const peer=(dupes.get(q.id)||[]).find(x=>x.id===peerId);
 if(!peer||!['keep-a','variation','keep-b'].includes(choice))throw Error('请先选择有效的对照题');
 const verdict=choice==='variation'?'variation':'same';
 const at=new Date().toISOString(),key=[q.id,peer.id].sort().join('|'),survivor=choice==='keep-b'?peer:q,archived=survivor===q?peer:q;
 const record={pairId:key,questionIds:[q.id,peer.id],verdict,signatures:{[q.id]:signature(q,'duplicate'),[peer.id]:signature(peer,'duplicate')},survivorId:verdict==='same'?survivor.id:null,reviewedAt:at,note:$('qrNote')?.value||''};
 const next=[q,peer].map(x=>({...x,duplicatePairsV1:{...(x.duplicatePairsV1||{}),[key]:record},qualityReviewV1:{...(x.qualityReviewV1||{}),duplicate:{status:'resolved',verdict,signature:signature(x,'duplicate'),reviewedAt:at,peerId:x===q?peer.id:q.id}},qualityReviewEventsV2:[...(x.qualityReviewEventsV2||[]),{id:key+'|'+at+'|resolved',dim:'duplicate',action:'resolved',...record}]}));
 if(verdict==='same'){
  const sources=root.PhysicsQuestionSources;
  if(sources)next.find(x=>x.id===survivor.id).sourceRefs=sources.refs({...survivor,sourceRefs:[...sources.refs(survivor),...sources.refs(archived)]});
  next.find(x=>x.id===archived.id).archivedAsDuplicate={survivorId:survivor.id,at,reason:'教师对照确认完全重复',reversible:true};
 }
 if(!api.saveMany)throw Error('批量保存接口不可用，未修改题库');
 await api.saveMany(next);
 for(let i=0;i<next.length;i++)Object.assign([q,peer][i],next[i]);
 message=verdict==='same'?'已保留'+survivor.id+'，归档'+archived.id:'已保存同题变式，A、B 均保留';
 try{api.onChange?.();}catch(error){console.error('[重复题审核] 刷新失败',error);}
}
async function quickDuplicate(choice){
 if(saving||mode!=='duplicate')return;
 const q=api.getQuestions().find(x=>x.id===id);if(!q)return;
 const controls=$('qrContent').querySelector('.qr-duplicate-controls'),note=$('qrNote'),picker=$('qrPeerPicker');
 const buttons=Array.from(controls.querySelectorAll('[data-duplicate-action]')),status=controls.querySelector('.qr-result');
 saving=true;
 for(const el of [...buttons,note,picker])if(el)el.disabled=true;
 status.textContent='正在保存…';
 let ok=false;
 try{await resolveDuplicate(q,choice);ok=true;}
 catch(error){message='保存失败：'+(error.message||error);}
 finally{
  saving=false;
  if(ok){peerId='';render();}
  else{
   for(const el of [...buttons,note,picker])if(el)el.disabled=false;
   const current=$('qrContent').querySelector('.qr-result');if(current)current.textContent=message;
  }
 }
}
async function decision(action){
 if(saving||mode==='overview')return;
 const q=api.getQuestions().find(x=>x.id===id);if(!q)return;
 if(mode==='duplicate')return;
 const verdict='';
 const outstanding=filteredIssue(q,mode),activeIssues=scope==='knowledge-conflict'?outstanding.filter(x=>x.type===D().conflictType):issues(q,mode),issue=activeIssues.find(x=>x.id===selectedIssue)||(scope==='knowledge-conflict'?activeIssues[0]:outstanding[0]||activeIssues[0]);
 const noteText=$('qrNote')?.value||'',at=new Date().toISOString();
 const current=q.qualityReviewV1||{},oldRecord=current[mode]||{};
 const signatureNow=signature(q,mode);
 const decisions={...(oldRecord.issues||{})};
 if(issue)decisions[issue.id]={status:action,signature:signatureNow,at,note:noteText};
 const dimStatus=action==='repair'?'repair':(issue&&outstanding.length>1?'pending':'dismissed');
 const nextRecord={...oldRecord,status:dimStatus,note:noteText,verdict,signature:signatureNow,reviewedAt:at,issues:decisions};
 const entry={id:q.id+'|'+mode+'|'+at+'|'+action,dim:mode,issueId:issue?.id||'',action,at,
  location:issue?.location||'仅规则怀疑，尚未定位',type:issue?.type||'人工确认',evidence:issue?.evidence||'',
  snippet:issue?.detail||'',note:noteText,verdict};
 const previous=q.qualityReviewV1,events=q.qualityReviewEventsV2;
 q.qualityReviewV1={...current,[mode]:nextRecord};
 q.qualityReviewEventsV2=[...(events||[]),entry];
 try{
  await api.save(q);api.onChange?.();
  message=action==='repair'?'已加入修复清单':'本条疑点已排除'+(outstanding.length>1?'，还有'+(outstanding.length-1)+'条待判断':'');
  selectedIssue='';
  render();
 }catch(e){
  q.qualityReviewV1=previous;q.qualityReviewEventsV2=events;message='保存失败：'+e.message;rendered();
 }
}
async function exportExcel(){
 if(!root.PhysicsQualityExport){message='Excel导出模块未加载';rendered();return}
 const button=$('qrExport');button.disabled=true;
 try{
  const ledger=await api.getSetting('qualityExportLedgerV2')||[];
  const version=await api.getSetting('bankVersionV2')||'未记录版本';
  const result=await root.PhysicsQualityExport.create(api.getQuestions(),ledger,version);
  if(!result.count){message='没有新增修改需要导出';rendered();return}
  const url=URL.createObjectURL(result.blob),a=document.createElement('a');a.href=url;a.download='题库质量修改清单_'+new Date().toISOString().slice(0,10)+'.xlsx';
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
  await api.setSetting('qualityExportLedgerV2',[...ledger,...result.keys]);
  message='已导出'+result.count+'项修改（仅元数据，无题图），发送此Excel即可';rendered();
 }catch(e){message='导出失败：'+e.message;rendered()}finally{button.disabled=false}
}
async function exportCurrentQueue(){
 if(exportingQueue||!queue.length)return;
 const button=$('qrExportQueue'),status=$('qrExportStatus');
 const category=Object.fromEntries(MODES)[mode],scopeLabel=$('qrScope').selectedOptions[0].textContent;
 const rows=queue.map(question=>({question,diagnostics:issues(question,mode)}));
 const filter={category:mode,categoryLabel:category,scope,scopeLabel};
 exportingQueue=true;button.disabled=true;
 status.textContent='正在打包 '+rows.length+' 道题…';
 button.textContent='正在打包…';
 try{
  const result=await root.PhysicsQualityExport.createQueue(rows,filter);
  const date=new Date().toISOString().slice(0,10);
  const url=URL.createObjectURL(result.blob),link=document.createElement('a');
  link.href=url;
  link.download='题库核验_'+category+'_'+result.questionCount+'道_'+date+'.zip';
  document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  status.textContent='已发起下载 '+result.questionCount+' 道题。'+
   (result.missingImages?' '+result.missingImages+' 张图片无法读取，已在相应题目中标注。':'');
 }catch(error){
  status.textContent='导出失败：'+(error.message||error);
 }finally{
  exportingQueue=false;
  button.disabled=!queue.length;
  button.textContent='导出当前列表';
 }
}
function homeUrl(){return location.pathname+location.search;}
function reviewState(returnUrl){return {...history.state,physicsReviewRoute:{returnUrl}};}
function openReviewRoute(){
 if(location.hash!=='#review')history.pushState(reviewState(homeUrl()+location.hash),'',homeUrl()+'#review');
 queueRoute();
}
function returnHome(){
 if(returningHome)return;
 returningHome=true;
 if(location.hash==='#review'&&history.state?.physicsReviewRoute?.returnUrl?.startsWith(homeUrl()))history.back();
 else{history.replaceState(history.state,'',homeUrl());queueRoute();}
}
function queueRoute(){
 if(location.hash!=='#review')returningHome=false;
 routeWork=routeWork.then(syncRoute).catch(error=>{console.error('[题库审核导航]',error);});
}
async function syncRoute(){
 const dialog=$('qualityReviewDialog'),home=$('questionBankHome');
 if(location.hash==='#review'){
  if(reviewActive)return;
  // Finish the homepage editor before taking ownership of its scroll lock.
  if($('teacherEditorDialog')?.open){
   if(!await root.PhysicsTeacherEditor.close()){returnHome();return;}
   for(const name of ['teMathDialog','teHistoryDialog','teImageDialog'])if($(name)?.open)$(name).close();
   if(location.hash!=='#review')return;
  }
  // A pending export/name dialog must finish its own workflow before routing.
  if(document.querySelector('dialog:modal')){returnHome();return;}
  homeView={hidden:home.hidden,inert:home.inert,x:root.scrollX,y:root.scrollY,results:$('results').scrollTop,focus:document.activeElement,title:document.title,htmlOverflow:document.documentElement.style.overflow,bodyOverflow:document.body.style.overflow};
  reviewActive=true;home.hidden=true;home.inert=true;
  document.documentElement.classList.add('review-route');document.body.classList.add('review-route');
  document.documentElement.style.overflow='hidden';document.body.style.overflow='hidden';
  document.title='题库质量审核 · 题库';
  const version=api.getQuestions().map(q=>q.id+':'+(q.revision||0)).join('|');
  if(reviewVersion===null){drawerSet(false);focusMode('overview');}else if(version!==reviewVersion)render();
  reviewVersion=version;
  if(!dialog.open)dialog.show();
  $('qrTitle').focus({preventScroll:true});
  return;
 }
 if(!reviewActive)return;
 if($('teacherEditorDialog')?.open){
  const closed=await root.PhysicsTeacherEditor.close();
  if(!closed){history.pushState(reviewState(homeUrl()+location.hash),'',homeUrl()+'#review');return;}
 }
 if(location.hash==='#review')return;
 for(const name of ['teMathDialog','teHistoryDialog','teImageDialog','repairDialog','drawDialog','editorDialog'])if($(name)?.open)$(name).close();
 reviewVersion=api.getQuestions().map(q=>q.id+':'+(q.revision||0)).join('|');
 reviewActive=false;dialog.close();drawerSet(false);
 dialog.querySelectorAll('[data-zoom].expanded').forEach(node=>node.classList.remove('expanded'));
 const view=homeView;homeView=null;
 home.hidden=view.hidden;home.inert=view.inert;
 document.documentElement.classList.remove('review-route');document.body.classList.remove('review-route');
 document.documentElement.style.overflow=view.htmlOverflow;document.body.style.overflow=view.bodyOverflow;document.title=view.title;
 await new Promise(resolve=>requestAnimationFrame(resolve));
 if(reviewActive||location.hash==='#review')return;
 $('results').scrollTop=view.results;root.scrollTo(view.x,view.y);
 if(view.focus?.isConnected&&home.contains(view.focus))view.focus.focus({preventScroll:true});else $('qualityReviewBtn').focus({preventScroll:true});
}
function init(options){
 api=options;
 $('qualityReviewBtn').addEventListener('click',openReviewRoute);
 $('qrClose').addEventListener('click',returnHome);
 root.addEventListener('popstate',queueRoute);root.addEventListener('hashchange',queueRoute);
 $('qualityReviewDialog').addEventListener('close',()=>{if(reviewActive&&!$('qualityReviewDialog').open)returnHome();});
 document.addEventListener('keydown',e=>{if(e.key!=='Escape'||!reviewActive||document.querySelector('dialog:modal'))return;if(drawer){drawerSet(false);return}const zoom=$('qualityReviewDialog').querySelector('[data-zoom].expanded');if(zoom){zoom.classList.remove('expanded');return}returnHome();});
 $('qrQueueToggle').addEventListener('click',()=>drawerSet(!drawer));
 $('qrDrawerClose').addEventListener('click',()=>drawerSet(false));$('qrDrawerBackdrop').addEventListener('click',()=>drawerSet(false));
 $('qrFocusToggle').addEventListener('click',()=>{const g=$('qrGrid'),enabled=!g.classList.contains('edit-focus');g.classList.toggle('edit-focus',enabled);$('qrFocusToggle').textContent=enabled?'恢复对照比例':'扩大编辑区'});
 $('qrTabs').addEventListener('click',e=>{const target=e.target.closest('[data-dim]');if(target)focusMode(target.dataset.dim)});
 $('qrScope').addEventListener('change',e=>{scope=e.target.value;if(scope==='knowledge-conflict')mode='knowledge';id='';selectedIssue='';render()});
 $('qrSearch').addEventListener('input',e=>{query=e.target.value;id='';render()});
 $('qrList').addEventListener('click',e=>{const b=e.target.closest('[data-id]');if(!b)return;id=b.dataset.id;peerId='';drawerSet(false);render()});
 $('qrPrevious').addEventListener('click',()=>next(-1));$('qrFollowing').addEventListener('click',()=>next(1));
 $('qrContent').addEventListener('change',e=>{if(e.target?.id==='qrPeerPicker'){peerId=e.target.value;rendered()}});
 $('qrContent').addEventListener('click',async e=>{
  const quick=e.target.closest('[data-duplicate-action]');if(quick){await quickDuplicate(quick.dataset.duplicateAction);return}
  if(saving)return;
  if(e.target.closest('[data-unified-editor]')){const stem=$('qrStem'),answer=$('qrAnswerEdit'),q=api.getQuestions().find(x=>x.id===id);if((stem&&stem.value!==q.stem)||(answer&&answer.value!==q.answer)||($('qrNote')&&$('qrNote').value!==(audit(q,mode).note||''))){message='请先保存当前审核区修改，再打开物理编辑器';const hint=document.createElement('p');hint.textContent=message;e.target.after(hint);return}await api.openEditor(id,{review:true});return}
  const zoom=e.target.closest('[data-zoom]');if(zoom){zoom.classList.toggle('expanded');return}
  const focus=e.target.closest('[data-switch]');if(focus){focusMode(focus.dataset.switch,focus.dataset.issueId);return}
  const highlight=e.target.closest('[data-issue-select]');if(highlight){
   selectIssue(highlight.dataset.issueSelect,true);return;
  }
  const image=e.target.closest('[data-image-action]');if(image){await root.PhysicsImageRepair?.actFor?.(id,image.dataset.side,Number(image.dataset.index),image.dataset.imageAction);render();return}
  if(e.target.closest('[data-image-batch]')){$('repairDialog').showModal();root.PhysicsImageRepair?.refresh?.();return}
  const add=e.target.closest('[data-add-concept]');if(add){const field=$('qrKnowledgePick'),val=field.value.trim(),existing=$('qrTags').value.split(/[；;,，、]/).map(x=>x.trim()).filter(Boolean);if(val&&!existing.includes(val))existing.push(val);$('qrTags').value=existing.join('；');field.value='';return}
  const btn=e.target.closest('[data-decision]');if(btn){await decision(btn.dataset.decision);return}
  if(e.target.closest('[data-save-all]')){await save();return}
 });
 $('qrExport').addEventListener('click',exportExcel);
 $('qrExportQueue').addEventListener('click',exportCurrentQueue);
 queueRoute();
}
root.PhysicsQualityReview={init,refresh:render,audit,overall,signature,pairDecision};
})(typeof window!=='undefined'?window:globalThis);
