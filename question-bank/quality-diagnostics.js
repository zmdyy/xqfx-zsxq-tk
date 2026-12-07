/* 可追溯的规则诊断：只对明确命中的片段定位。不能定位时明确标记未定位。 */
(function(root){
'use strict';
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'').replace(/[，。；:：、,.!?？！“”'"()（）【】]/g,'');
const duplicateThreshold=90;
const duplicateAnchorWidth=5;
function duplicateStem(stem){
 return norm(String(stem||'').normalize('NFKC')
  .replace(/^\s*(?:第\s*)?\d{1,4}\s*(?:题\s*[.、:]?|[.、:](?!\d))\s*/,'')
  .replace(/^\s*\(\s*\d+\s*分\s*\)/,'')
  .replace(/!\[[^\]]*\]\([^)]*\)|<img\b[^>]*>/gi,'')
  .replace(/\\(?:\(|\)|\[|\])/g,'').replace(/([a-z])_(?:\{(\d+)\}|(\d+))/gi,(_,symbol,braced,plain)=>symbol+(braced||plain)));
}
function editDistance(a,b,limit){
 let first=0,lastA=a.length,lastB=b.length;
 while(first<lastA&&first<lastB&&a[first]===b[first])first++;
 while(lastA>first&&lastB>first&&a[lastA-1]===b[lastB-1]){lastA--;lastB--;}
 const m=lastA-first,n=lastB-first;
 if(!m||!n)return Math.max(m,n);
 const outside=limit+1;
 let previous=new Int32Array(n+1).fill(outside),current=new Int32Array(n+1);
 for(let j=0;j<=Math.min(n,limit);j++)previous[j]=j;
 for(let i=1;i<=m;i++){
  const start=Math.max(1,i-limit),end=Math.min(n,i+limit);
  current[start-1]=start===1?i:outside;
  let minimum=current[start-1];
  for(let j=start;j<=end;j++){
   current[j]=Math.min(previous[j]+1,current[j-1]+1,previous[j-1]+Number(a[first+i-1]!==b[first+j-1]));
   minimum=Math.min(minimum,current[j]);
  }
  if(minimum>limit)return outside;
  if(end<n)current[end+1]=outside;
  [previous,current]=[current,previous];
 }
 return previous[n];
}
function duplicateCandidates(questions){
 const byText=new Map(),postings=new Map(),result=new Map();
 for(const q of questions){
  const text=duplicateStem(q.stem);
  if(text.length<12)continue;
  if(!byText.has(text))byText.set(text,[]);
  byText.get(text).push(q.id);
 }
 const groups=[...byText].sort(([a],[b])=>a.length-b.length);
 for(const [i,[text]] of groups.entries()){
  const grams=new Set();
  for(let start=0;start+duplicateAnchorWidth<=text.length;start++)grams.add(text.slice(start,start+duplicateAnchorWidth));
  for(const gram of grams){
   if(!postings.has(gram))postings.set(gram,[]);
   postings.get(gram).push(i);
  }
 }
 function addPair(a,b,score){
  if(!result.has(a))result.set(a,[]);
  if(!result.has(b))result.set(b,[]);
  result.get(a).push({id:b,score});result.get(b).push({id:a,score});
 }
 for(const [i,[text,ids]] of groups.entries()){
  for(let x=0;x<ids.length;x++)for(let y=0;y<x;y++)addPair(ids[x],ids[y],100);
  const limit=Math.floor(text.length*(100-duplicateThreshold)/100),anchors=[];
  for(let start=0;start+duplicateAnchorWidth<=text.length;start+=duplicateAnchorWidth)anchors.push(text.slice(start,start+duplicateAnchorWidth));
  anchors.sort((a,b)=>postings.get(a).length-postings.get(b).length);
  const candidates=new Map(),anchorCounts=new Map();
  // Each edit can disrupt at most one disjoint anchor, so at least this many selected anchors must survive.
  const minimum=Math.ceil((anchors.length-limit)/2);
  for(const gram of anchors.slice(0,limit+minimum))anchorCounts.set(gram,(anchorCounts.get(gram)||0)+1);
  for(const [gram,count] of anchorCounts)for(const j of postings.get(gram)){
   if(j>=i)break;
   if(text.length-groups[j][0].length<=limit)candidates.set(j,(candidates.get(j)||0)+count);
  }
  for(const [j,count] of candidates){
   if(count<minimum)continue;
   const [other,otherIds]=groups[j],distance=editDistance(text,other,limit);
   if(distance>limit)continue;
   const score=Math.floor((text.length-distance)*1000/text.length)/10;
   for(const a of ids)for(const b of otherIds)addPair(a,b,score);
  }
 }
 for(const pairs of result.values())pairs.sort((a,b)=>b.score-a.score);
 return result;
}
function issue(id,dim,type,location,evidence,detail,source,start,end){
 return {id,dim,type,location,evidence,detail,source:source||'',start:Number.isInteger(start)?start:null,end:Number.isInteger(end)?end:null,precision:Number.isInteger(start)?'exact':'unlocated'};
}
// Only explicit single-domain drawing tasks can invalidate conflicting labels.
const topicEvidence={
 '力学':/受力|重力|支持力|摩擦力|压力|拉力|浮力|弹力|杠杆|力臂|动力臂|阻力臂|滑轮|平衡力|力的示意图|力的方向|力的作用点/,
 '光学':/反射|折射|光线|光路|光源|光束|光心|光轴|光屏|平面镜|凸透镜|凹透镜|透镜|三棱镜|成像|镜面|入射角|反射角|折射角|光的传播|影子|小孔成像|激光|光斑|照射|光学/,
 '电磁学':/电路|电流|电压|电阻|电源|电池|用电器|灯泡|电表|磁场|磁感线|电磁|磁体|磁极|磁铁|电动机|发电机|通电|螺线管|家庭电路|火线|零线|电学/,
 '热学':/温度|热量|比热容|内能|热机|热传递|熔化|凝固|汽化|液化|升华|凝华|沸腾|蒸发|热值|热学/,
 '声学':/声音|声波|声源|音调|响度|音色|噪声|超声|次声|回声|声学/
};
const explicitTasks={
 '力学':/(?:画出|作出|标出|绘制|用箭头表示)[^。；;\n]{0,45}(?:受力示意图|重力|支持力|摩擦力|浮力|弹力|拉力|压力|力臂|动力臂|阻力臂|力的示意图)|(?:受力示意图|力的示意图|杠杆示意图)/,
 '光学':/(?:画出|作出|补全|补画|标出|绘制)[^。；;\n]{0,45}(?:光线|光路|反射角|折射角|入射角|平面镜中的像|透镜成像)|(?:光路图|反射光线|折射光线)/,
 '电磁学':/(?:画出|作出|补全|补画|连接|标出|绘制)[^。；;\n]{0,45}(?:电路|磁感线|磁场方向|磁极|电流方向|螺线管)|(?:电路图|磁感线示意图)/
};
function labelTopic(label,options){
 const value=String(label||'');
 const A=root.PhysicsConceptAssessment, cid=A?.resolve?.(value);
 const entry=options?.catalogByName?.get?.(norm(value))||options?.catalogById?.get?.(value)||options?.catalogById?.get?.(cid)||(cid?A?.getCatalog?.().concepts?.find(c=>c.concept_id===cid):null);
 if(entry?.chapter==='声现象')return '声学';
 if(Object.prototype.hasOwnProperty.call(topicEvidence,entry?.module))return entry.module;
 const hits=Object.entries(topicEvidence).filter(([,re])=>re.test(value)).map(([k])=>k);
 return hits.length===1?hits[0]:'';
}
function knowledgeConflict(q,options){
 if(q.type!=='作图题'||q.archivedAsDuplicate)return null;
 const stem=[q.stem,...(q.parts||[]).map(p=>p.stem)].filter(Boolean).join('\n');
 const tasks=Object.entries(explicitTasks).filter(([,re])=>re.test(stem));
 if(tasks.length!==1)return null;
 const [topic,re]=tasks[0],match=re.exec(String(q.stem||''));
 if(Object.entries(topicEvidence).some(([k,r])=>k!==topic&&r.test(stem)))return null;
 const labels=[...(q.tags||[]),...(q.parts||[]).flatMap(p=>p.tags||[]),...(q.concept_ids||[]).map(id=>options?.catalogById?.get?.(id)?.name||id)];
 const wrong=[...new Set(labels.filter(t=>{const k=labelTopic(t,options);return k&&k!==topic;}))];
 if(!wrong.length)return null;
 return {topic,wrong,topics:[...new Set(wrong.map(t=>labelTopic(t,options)))],match};
}
const conflictType='知识点标签与题干冲突';
function knowledgeConflictId(q,c){
 const m=c.match;
 return q.id+':knowledge:'+conflictType+':'+(m?'stem':'none')+':'+(m?m.index:'unknown')+':'+(m?m.index+m[0].length:'unknown');
}
function safeKnowledgeLabels(q,labels,options){
 const conflict=knowledgeConflict(q,options);
 if(!conflict)return labels;
 const review=q.qualityReviewV1?.knowledge;
 const sig=root.PhysicsQualityReview?.signature?.(q,'knowledge');
 if(sig&&review?.signature===sig&&review.status==='approved')return labels;
 const id=knowledgeConflictId(q,conflict);
 if(sig&&review?.issues?.[id]?.signature===sig&&review.issues[id].status==='dismissed')return labels;
 return labels.filter(label=>!conflict.topics.includes(labelTopic(label,options)));
}

function scan(q,options){
 const issues=[],tags=q.tags||[],stem=String(q.stem||''),answer=String(q.answer||''),ids=new Set();
 function add(dim,type,location,evidence,detail,source,from,to){
  const key=[dim,type,location,from].join('|');if(ids.has(key))return;ids.add(key);
  issues.push(issue(q.id+':'+dim+':'+type+':'+(source||'none')+':'+(Number.isInteger(from)?from:'unknown')+':'+(Number.isInteger(to)?to:'unknown'),dim,type,location,evidence,detail,source,from,to));
 }
 const checks=[
  {regex:/OLE(?:公式|对象|Object)?|公式占位(?:符)?|嵌入对象|\uFFFD/g,type:'公式占位或乱码',basis:'命中明确的OLE或乱码标记，需对照原Word核对'},
  {regex:/[=＝]\s*(?:[；;。]|$)/gm,type:'疑似算式缺失',basis:'等号后紧接结束符号，可能是公式提取不完整'}
 ];
 for(const [key,text] of [['stem',stem],['answer',answer]]){
  for(const rule of checks){if(q.guidedPractice&&key==='stem'&&rule.type==='疑似算式缺失')continue;rule.regex.lastIndex=0;let m,count=0;
   while((m=rule.regex.exec(text))&&count++<6){
    const prefix=text.slice(0,m.index),section=(prefix.match(/[（(]\s*\d{1,2}\s*[）)]/g)||[]).slice(-1)[0];
    const where=(key==='stem'?'题干':'答案')+(section?' · '+section:'')+' · 字符'+(m.index+1)+'附近';
    add('formula',rule.type,where,rule.basis,m[0],key,m.index,m.index+m[0].length);
    if(rule.regex.lastIndex===m.index)rule.regex.lastIndex++;
   }
  }
 }
 if(root.PhysicsInput)for(const [key,text]of [['stem',stem],['answer',answer]])for(const x of root.PhysicsInput.scan(text)){
  const decisionKey=key+'|'+text+'|'+x.start+'|'+x.before;
  if((q.normalizationDecisionsV1||[]).some(d=>d.key===decisionKey&&d.status==='correct'))continue;
  add('formula','符号与单位书写待确认',key==='stem'?'题干':'答案',x.reason+'；建议：'+x.after,x.before,key,x.start,x.end);
 }
 if(/如图|图甲|图乙|图丙|下图|图示/.test(stem)&&!(q.images||[]).length){
  const m=/如图|图甲|图乙|图丙|下图|图示/.exec(stem);
  add('image','疑似缺少题图','题干 · 字符'+(m.index+1),'题干引用图片，但题干图资源为空','请对照原卷，确认是否缺图','stem',m.index,m.index+m[0].length);
 }
 for(const [side,name] of [['images','题干图'],['answerImages','答案图']]){
  (q[side]||[]).forEach((im,i)=>{
   if((im.repair?.candidateData||im.repair?.candidateRef)&&im.repair?.status!=='approved'&&im.repair?.status!=='rejected')
    add('image','图片修复候选待确认',name+' · 图'+(i+1),'存在候选增强图，尚未确认是否忠实原图','需核对刻度、符号、结构及文字','',null,null);
  });
 }
 if(!(q.answerImages||[]).length){
  if(!answer.trim())add('answer','缺少答案','答案区','答案文本和答案图均为空','需对照标准答案补全','',null,null);
  else if(/^(?:答案[：:]?\s*)?如图\s*\d*\s*所示[。！!\s]*$/.test(answer.trim()))add('answer','缺少答案图','答案区','答案只引用图示，但没有对应图片','需对照原卷补齐答案图','',null,null);
 }
 if(q.type==='作图题'&&(q.images||[]).length&&(q.answerImages||[]).length&&q.images.length===q.answerImages.length&&q.images.every((im,i)=>im.data&&im.data===q.answerImages[i]?.data))add('answer','题图与答案图相同','答案区','题图与答案图资源完全一致','可能是原卷如此，也可能答案图错配；请核对','',null,null);
 if(!tags.length)add('knowledge','知识点缺失','知识点','题目标签列表为空','应根据整题主要考查任务标注','',null,null);
 else if(root.PhysicsConceptAssessment){
  root.PhysicsConceptAssessment.annotate(q);
  const unknown=q.knowledgeMappingV1?.unmapped_tags||[];
  if(unknown.length)add('knowledge','知识语义映射待补充','知识点','未找到对应规则：'+unknown.join('、'),'保留原标签，结合具体任务判断','',null,null);
  if(q.knowledgeMappingV1?.parts?.some(p=>p.status==='needsReview'))add('knowledge','小问主辅归属待确认','知识点与考法','已对应候选知识点，但综合任务的主知识点尚未确定','候选不进入知识点重复计分','',null,null);
 }
 else if(options?.catalogByName instanceof Map&&options.catalogByName.size){
  const unknown=tags.filter(t=>!options.catalogByName.has(norm(t)));
  if(unknown.length)add('knowledge','知识图谱映射不完整','知识点','无法按名称映射：'+unknown.join('、'),'属于标签对齐问题，不等于物理知识点错误','',null,null);
 }
 const conflict=knowledgeConflict(q,options);
 if(conflict){const m=conflict.match;add('knowledge',conflictType,m?'题干与知识点':'知识点','题干任务属于'+conflict.topic+'，但标签包含：'+conflict.wrong.join('、'),'仅疑似冲突，请对照原卷核对；不自动修改标签',m?'stem':'',m?.index,m?m.index+m[0].length:null);}
 if(q.typeAudit20261011?.needsManualReview&&!q.typeAudit20261011?.teacherReview?.status)
  add('type','题型分类待核验','主类型','此前规则检测标记为人工复核候选','需按整道题主任务和次级考法确认','',null,null);
 const dup=options?.duplicates?.get(q.id);
 if(dup?.length)add('duplicate','疑似重复题','题干及题图','与'+dup.length+'道题的题干相似度达到'+duplicateThreshold+'%','请并排核对题图、选项、数值和答案，再确认是否重复。','',null,null);
 if(root.PhysicsMathContent)for(const [key,text]of [['stem',stem],['answer',answer]])for(const e of root.PhysicsMathContent.validate(text))add('formula',e.type,key==='stem'?'题干':'答案',e.detail||'数学结构核验',e.detail||'',key,e.start,e.end);
 if(!issues.some(x=>x.dim==='formula')&&q.hasMath&&!q.mathRecoveryV5&&/[=＝]/.test(stem+' '+answer))
  add('formula','数学内容需要抽查','题干与解析','题库原始记录带有数学公式标记，常规规则未精确定位异常','仅规则怀疑，尚未定位','',null,null);
 return issues;
}
function byDim(issues,dim){return dim==='overview'?issues:issues.filter(x=>x.dim===dim)}
function markText(text,issues,source,escape){
 const list=issues.filter(i=>i.source===source&&i.precision==='exact').sort((a,b)=>a.start-b.start);
 let result='',at=0;
 for(const it of list){
  if(it.start<at||it.end>text.length)continue;
  result+=escape(text.slice(at,it.start));
  result+='<mark class="qr-highlight" title="'+escape(it.type+'：'+it.evidence)+'" data-issue="'+escape(it.id)+'">'+escape(text.slice(it.start,it.end))+'</mark>';
  at=it.end;
 }
 return result+escape(text.slice(at));
}
root.PhysicsQualityDiagnostics={scan,byDim,markText,norm,duplicateCandidates,knowledgeConflict,safeKnowledgeLabels,conflictType};
})(typeof window!=='undefined'?window:globalThis);
