/* 学情精准布置篮：只保存关系和题目版本，不复制题图，不调用模型。 */
(function(root){
'use strict';
const KEY='precisionPracticeV1';
const clean=v=>String(v??'').normalize('NFKC').trim();
const cls=v=>root.StudentNameSearch?.normalizeClassName(clean(v))||clean(v).replace(/班$/,'').replace(/^0+(?=\d)/,'');
const classLabel=value=>clean(value).replace(/班$/,'')+'班';
const personKey=p=>JSON.stringify([cls(p.className),clean(p.name)]);
const peopleOf=list=>[...new Map((list||[]).map(p=>({name:clean(p.name),className:cls(p.className)})).filter(p=>p.name&&p.className).map(p=>[personKey(p),p])).values()];
const entryKey=e=>JSON.stringify([e.batchId,e.subject,e.itemName,e.questionId,e.groupLabel||'']);
const storage=()=>root.AppCore?.storage;
const workspace=()=>storage()?.workspaceId?.();
function read(){
 const raw=storage()?.workspaceLocalGet(KEY,'');
 if(!raw)return {version:1,entries:[]};
 const d=JSON.parse(raw);
 if(d.version!==1||!Array.isArray(d.entries))throw Error('精准布置篮数据格式异常，请勿覆盖旧记录');
 return d;
}
function save(d,expected=workspace()){
 if(!expected||workspace()!==expected)throw Error('学情工作区已切换，请重新打开');
 if(!storage()?.workspaceLocalSet(KEY,JSON.stringify(d)))throw Error('布置篮保存失败，请确认工作区编辑权限或浏览器存储空间');
 updateBadges();
}
function append(d,{bankId=null,bankName,workspace:owner,batchId,batchLabel,subject,itemName,groupLabel,question,people}){
 if(!owner||owner!==workspace())throw Error('学情工作区已切换，请重新推荐');
 const selected=peopleOf(people);
 if(!selected.length)throw Error('请先勾选至少一名学生');
 if(!question?.id||!batchId||!itemName||!subject)throw Error('缺少题目或考试信息，请重新推荐');
 if(question.archivedAsDuplicate)throw Error('此题已归档，请重新推荐');
 if(d.entries.length&&d.bankId!==bankId)throw Error('布置篮中有另一题库的任务，请先导出或清空，再切换题库');
 const row={batchId:String(batchId),batchLabel:clean(batchLabel),subject:clean(subject),itemName:clean(itemName),groupLabel:clean(groupLabel),questionId:question.id,difficulty:clean(question.difficulty),revision:question.revision||1,source:clean(question.source),sourceNo:clean(question.sourceNo),stemPreview:clean(question.stem).slice(0,90),people:selected};
 const old=d.entries.find(e=>entryKey(e)===entryKey(row)),prev=old?.people||[];
 if(old&&old.revision!==row.revision)throw Error('该题已修改，请先从精准布置篮移除旧题再加入');
 const same=d.entries.find(e=>e.questionId===row.questionId&&e.revision!==row.revision);
 if(same)throw Error('该题存在旧版本，请先移除旧题再加入');
 const merged=peopleOf([...prev,...selected]),added=merged.length-prev.length;
 if(old)old.people=merged;else d.entries.push(row);
 d.bankId=bankId;d.bankName=clean(bankName)||'题库';
 return {count:merged.length,added};
}
// Validate the entire selection before writing anything to the shared basket.
function addMany(rows){
 if(!rows.length)throw Error('尚未选择练习');
 const d=read(),results=rows.map(row=>append(d,row));
 save(d,rows[0].workspace);
 return results;
}
function add(row){return addMany([row])[0];}
function draftFor(rows){
 const d={version:1,entries:[]};
 for(const row of rows)append(d,row);
 return d;
}
function plansFor(d){
 const plans=new Map();
 for(const e of d.entries)for(const person of peopleOf(e.people)){
   const key=personKey(person);
   if(!plans.has(key))plans.set(key,{key,student:person,questions:[]});
   const list=plans.get(key).questions;
   let item=list.find(q=>q.id===e.questionId);
   if(!item){item={id:e.questionId,difficulty:e.difficulty,revision:e.revision,source:e.source,sourceNo:e.sourceNo,stemPreview:e.stemPreview,origins:[]};list.push(item);}
   item.origins.push({batchId:e.batchId,batchLabel:e.batchLabel,subject:e.subject,itemName:e.itemName,groupLabel:e.groupLabel});
 }
 return [...plans.values()].sort((a,b)=>a.student.className.localeCompare(b.student.className,'zh-CN',{numeric:true})||a.student.name.localeCompare(b.student.name,'zh-CN'));
}
function uniform(plans){
 if(!plans.length)return false;
 const key=p=>JSON.stringify(p.questions.map(q=>q.id).sort());
 return plans.every(p=>key(p)===key(plans[0]));
}
function stats(d){const plans=plansFor(d);return {people:plans.length,questions:new Set(d.entries.map(e=>e.questionId)).size,assignments:plans.reduce((s,p)=>s+p.questions.length,0)};}
function remove(d,key,id){
 return {...d,entries:d.entries.map(e=>e.questionId===id?{...e,people:e.people.filter(p=>personKey(p)!==key)}:e).filter(e=>e.people.length)};
}
function updateBadges(){
 if(!root.document)return;
 let n=0;try{n=stats(read()).people}catch{}
 root.document.querySelectorAll('[data-precision-open]').forEach(b=>{b.textContent='精准布置篮（'+n+'人）';});
}
function printable(q){
 const media=a=>(a||[]).map(m=>({src:m.useRedraw&&m.redrawPng?m.redrawPng:m.data||m.src,optionLabel:m.optionLabel,displayWidth:m.displayWidth,placement:m.placement,sourcePlacement:m.sourcePlacement})).filter(m=>m.src);
 const imgs=media(q.images),answers=media(q.answerImages);
 return {id:q.id,q,stem:q.stem,answer:q.answer||'答案暂缺，请教师审核后使用',images:imgs.map(m=>m.src),imageDetails:imgs,answerImages:answers.map(m=>m.src),answerImageDetails:answers,optionImageIndexes:q.optionImageIndexes};
}
function prepare(d,bank){
 const map=new Map(bank.questions.map(q=>[q.id,q]));
 return plansFor(d).map(p=>({student:p.student,items:p.questions.map(item=>{
   const q=map.get(item.id);
   if(!q||q.archivedAsDuplicate||(q.revision||1)!==item.revision)throw Error('题目已修改、归档或缺失：'+(item.source||item.id)+' '+item.sourceNo+'，请移除后重新选题');
   return printable(q);
 })}));
}
// Keep the same numbers for the roster, worksheet, solutions and export history.
// A question is identified by its bank ID, independent of how many groups used it.
function commonSheet(d,plans){
 const byId=new Map(plans.flatMap(p=>p.items.map(item=>[item.id,item])));
 const ids=[...new Set(d.entries.map(e=>e.questionId))].filter(id=>byId.has(id));
 if(!ids.length||ids.length!==byId.size)throw Error('共用练习单的题目不完整');
 const numbers=new Map(ids.map((id,i)=>[id,i+1]));
 const roster=plans.map(p=>{
  const selected=p.items.map(item=>numbers.get(item.id)).sort((a,b)=>a-b);
  if(!selected.length||selected.some(n=>!n))throw Error('名单与题号不匹配');
  return {name:classLabel(p.student.className)+' '+p.student.name,numbers:selected};
 });
 const pairs=roster.length>12?2:1,rows=Math.ceil(roster.length/pairs);
 const rosterRows=[Array.from({length:pairs},()=>['班级 · 姓名','指定题号']).flat()];
 for(let i=0;i<rows;i++){
  const line=[];
  for(let j=0;j<pairs;j++){
   const person=roster[j*rows+i];
   line.push(person?.name||'',person?.numbers.join('、')||'');
  }
  rosterRows.push(line);
 }
 return {items:ids.map(id=>byId.get(id)),roster,rosterRows};
}
async function commonZip(options){
 const {roster,rosterRows,...sheet}=options;
 const create=root.PhysicsWordExport.createDocx;
 const student=await create({...sheet,commonPart:'student'});
 const teacher=await create({...sheet,roster,rosterRows,commonPart:'teacher'});
 if(!student.size||!teacher.size)throw Error('共用练习单导出不完整');
 const zip=new root.JSZip();
 zip.file('01_学生练习单_打印'+roster.length+'份.docx',await student.arrayBuffer());
 zip.file('02_教师名单与答案_双面打印1份.docx',await teacher.arrayBuffer());
 return zip.generateAsync({type:'blob',mimeType:'application/zip'});
}
let dialog=null,owner=null,busy=false;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
function button(text,fn,cls){const b=el('button',text,cls);b.type='button';b.onclick=fn;return b;}
function close(){if(!busy&&dialog?.open)dialog.close();}
function open(){
 if(dialog?.open)return;
 owner=workspace();if(!owner){root.alert('请先选择学情工作区');return;}
 if(!dialog){
   dialog=el('dialog',null,'precision-dialog');dialog.setAttribute('aria-label','精准布置篮');document.body.append(dialog);
   dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 }
 render();dialog.showModal();
}
function render(message=''){
 const head=el('div',null,'precision-head'),body=el('div',null,'precision-body'),foot=el('div',null,'precision-footer');
 head.append(el('h2','精准布置篮'),button('关闭',close));
 const status=el('span',message);status.role='status';
 dialog.replaceChildren(head,body,foot);
 let d;
 try{if(owner!==workspace())throw Error('学情工作区已切换，请关闭后重新打开');d=read();}
 catch(e){body.append(el('p',e.message,'precision-warning'));return;}
 const plans=plansFor(d),count=stats(d);
 const numbers=new Map([...new Set(d.entries.map(e=>e.questionId))].map((id,i)=>[id,i+1]));
 body.append(el('p',count.people+' 名学生 · '+count.questions+' 道不同题目 · '+count.assignments+' 人题次'+(d.entries.length?' · '+d.bankName:'')));
 if(!plans.length)body.append(el('p','从小题热力图打开推荐练习，勾选学生后点击“加入精准布置篮”。不同原题的练习会自动按学生累积。'));
 else{
   const settings=el('section',null,'precision-settings');
   root.PhysicsPaperLayout.mountSettings(settings,'pp-');
   const instructions=el('p','共用卷按题号分配，人均 '+(count.assignments/count.people).toFixed(1)+' 题。学生卷印 '+count.people+' 份，教师名单与答案双面印 1 份。','precision-tip');
   const position=settings.querySelector('#pp-answerMode').closest('label');
   position.style.display='none';
   body.append(instructions,settings);
   const table=el('table'),thead=el('thead'),tr=el('tr');
   for(const t of ['班级 / 姓名','练习题目与对应原题','题量'])tr.append(el('th',t));thead.append(tr);table.append(thead);
   const tbody=el('tbody');
   for(const p of plans){
     const row=el('tr'),person=el('td',classLabel(p.student.className));person.append(el('div',p.student.name));person.append(el('strong','做 '+p.questions.map(q=>numbers.get(q.id)).sort((a,b)=>a-b).join('、')+' 题'));row.append(person);
     const cell=el('td');
     for(const q of p.questions){
       const line=el('div',null,'precision-question'),info=el('div');
       info.append(el('strong',['第'+numbers.get(q.id)+'题',q.difficulty,q.source,q.sourceNo?'第'+q.sourceNo+'题':'',q.stemPreview].filter(Boolean).join(' · ')));
       info.append(el('small',q.origins.map(o=>(o.batchLabel||o.batchId)+' / '+o.subject+' / 原题 '+o.itemName+(o.groupLabel?' / '+o.groupLabel:'')).join('；')));
       line.append(info,button('移除',()=>{try{save(remove(read(),p.key,q.id),owner);render();}catch(e){status.textContent=e.message;}}));cell.append(line);
     }
     row.append(cell,el('td',String(p.questions.length)));tbody.append(row);
   }
   table.append(tbody);body.append(table);
 }
 const clear=button('清空布置篮',()=>{if(!root.confirm('清空当前工作区的全部精准布置草稿？'))return;try{save({version:1,entries:[]},owner);render('已清空');}catch(e){status.textContent=e.message;}});
 const shared=button('统一练习（名单封面）',()=>void exportWord('group',status),'precision-primary');
 const individual=button('按学生导出 Word',()=>void exportWord('individual',status),'precision-primary');
 clear.disabled=!plans.length;individual.disabled=!plans.length;shared.disabled=!uniform(plans);
 shared.title=shared.disabled?'只有所有学生题目完全相同时才能导出统一练习':'一套题目附学生名单封面';
 const preview=button('预览 A4',()=>void previewStudent(status));
 preview.disabled=!plans.length;
 const sets=button('相同题目合卷',()=>void exportWord('sets',status),'precision-primary');
 sets.hidden=!plans.length||uniform(plans);
 const paper=button('导出共用卷',()=>void exportWord('common',status),'precision-primary');
 const review=button('预览共用卷',()=>void previewCommon(status));
 paper.disabled=review.disabled=!plans.length;
 const other=el('details'),summary=el('summary','其他方式');
 other.append(summary,preview,sets,shared,individual);
 other.ontoggle=()=>{const position=dialog.querySelector('#pp-answerMode')?.closest('label');if(position)position.style.display=other.open?'':'none';};
 foot.append(clear,other,review,paper,status);
}
const control=id=>dialog.querySelector('#pp-'+id);
function previewEngine(plan,host,notice,background=false,lookup=control){
 const nodes={printPreview:host,previewStatus:notice,layoutDecision:null,previewDialog:null};
 return root.PhysicsPaperLayout.createPreview({
   window:root,$:id=>Object.hasOwn(nodes,id)?nodes[id]:lookup(id),background,
   getItems:()=>plan.items,getStudent:()=>plan.student,today:()=>new Date().toISOString().slice(0,10),
   tell:message=>notice.textContent=message
 });
}
async function loadPlans(){
 if(owner!==workspace())throw Error('学情工作区已切换，请重新打开');
 const d=read(),bank=await root.PhysicsBankWorkspace.readForPractice(d.bankId);
 if(owner!==workspace()||JSON.stringify(d)!==JSON.stringify(read()))throw Error('布置篮已变化，请重新打开');
 return {d,plans:prepare(d,bank)};
}
async function previewStudent(status){
 const popup=el('dialog',null,'precision-preview');
 const head=el('div',null,'precision-head'),student=el('select'),notice=el('span','正在读取题库…');
 student.setAttribute('aria-label','预览学生');
 const host=el('div',null,'sheet-container');
 head.append(student,notice,button('关闭',()=>popup.close()));popup.append(head,host);
 document.body.append(popup);
 popup.onclose=()=>popup.remove();popup.showModal();
 try{
   const {plans}=await loadPlans();
   if(!popup.open)return;
   for(const plan of plans)student.add(new Option(classLabel(plan.student.className)+' '+plan.student.name));
   const show=async()=>{
     student.disabled=true;
     try{
       const plan=plans[student.selectedIndex];
       if(plan)await previewEngine(plan,host,notice).showPreview();
     }finally{student.disabled=false;}
   };
   student.onchange=show;await show();
 }catch(e){status.textContent=e.message;popup.close();}
}
async function previewCommon(status,direct){
 const popup=el('dialog',null,'precision-preview'),head=el('div',null,'precision-head');
 const host=el('div',null,'sheet-container'),notice=el('span','正在生成共用卷…');
 head.append(notice,button('关闭',()=>popup.close()));
 popup.append(head,host);document.body.append(popup);
 popup.onclose=()=>popup.remove();popup.showModal();
 try{
  let data;
  if(direct){
   const d=direct.draft,bank=await root.PhysicsBankWorkspace.readForPractice(d.bankId);
   if(direct.workspace!==workspace()||bank.id!==d.bankId)throw Error('请重新打开当前工作区');
   data={d,plans:prepare(d,bank)};
  }else data=await loadPlans();
  if(!popup.open)return;
  const page=commonSheet(data.d,data.plans);
  const p=await previewEngine(page,host,notice,false,direct?.lookup).showPreview();
  if(!p||!popup.open)return;
  const fronts=host.querySelectorAll('.sheet[data-side="front"]'),backs=host.querySelectorAll('.sheet[data-side="back"]');
  const label=(n,title)=>{const h=n.querySelector('h2');if(h)h.textContent=title;};
  for(const [i,s] of fronts.entries()){
   label(s,'物理共用练习单');
   const meta=s.querySelector('.meta');if(meta)meta.textContent='班级：________　姓名：________　指定题号：________________';
   const foot=s.querySelector('.foot');if(foot)foot.textContent='学生卷　'+(i+1)+' / '+fronts.length;
  }
  for(const [i,s] of backs.entries()){
   label(s,'参考答案 · 教师用');
   const meta=s.querySelector('.meta');if(meta)meta.textContent='对应学生卷题号';
   s.querySelector('.feedback')?.remove();
   const foot=s.querySelector('.foot');if(foot)foot.textContent='教师卷 · 答案　'+(i+1)+' / '+backs.length;
  }
  const roster=el('section',null,'common-roster');
  roster.append(el('h2','教师卷 · 练习发放名单'),el('p','双面打印 1 份，答案从背面开始。'));
  const table=el('table');
  for(const [i,line] of page.rosterRows.entries()){
   const row=el('tr');for(const v of line)row.append(el(i?'td':'th',v));table.append(row);
  }
  roster.append(table);backs[0].before(roster);
  const n=page.roster.length;
  notice.textContent='学生卷预计 '+fronts.length+' 页 × '+n+' 份，双面约 '+Math.ceil(fronts.length/2)*n+' 张。教师卷 1 份，答案约 '+backs.length+' 页。实际以 Word 为准。';
 }catch(e){status.textContent=e.message;popup.close();}
}
async function paperOptions(plans,status,lookup=control){
 const host=el('div',null,'precision-measure'),notice=el('span');
 document.body.append(host);
 try{
  const api=previewEngine(plans[0],host,notice,true,lookup);

  const options={title:'物理精准练习',flow:lookup('wordFlow').value,answerMode:lookup('answerMode').value,
   feedback:lookup('feedback').checked,answerSections:api.answerSections(),answerCoreSections:api.answerCoreSections()};
  const layouts=new Map();
  for(const [i,plan] of plans.entries()){
   status.textContent='正在排版 '+(i+1)+' / '+plans.length;
   const key=JSON.stringify(plan.items.map(item=>item.id));
   if(!layouts.has(key)){
    const engine=previewEngine(plan,host,notice,true,lookup);
    const p=await engine.showPreview();
    if(!p)throw Error(notice.textContent||'无法完成排版');
    layouts.set(key,{layout:p.layout,compactFigures:p.compactFigures,paperBlocks:p.paperBlocks});
   }
   Object.assign(plan,layouts.get(key));
  }
  return options;
 }finally{host.remove();}
}
function collectSets(plans,d,byTier){
 const groups=new Map();
 const levels=new Map();
 if(byTier)for(const entry of d.entries)for(const p of entry.people)levels.set(personKey(p),entry.groupLabel);
 for(const plan of plans){
  const level=levels.get(personKey(plan.student))||'';
  const key=JSON.stringify([level,plan.items.map(q=>q.id).sort()]);
  if(!groups.has(key))groups.set(key,{level,plan,names:[]});
  groups.get(key).names.push(classLabel(plan.student.className)+' '+plan.student.name);
 }
 const order=['基础','巩固','提升'];
 return [...groups.values()].sort((a,b)=>order.indexOf(a.level)-order.indexOf(b.level));
}
async function exportWord(mode,status,direct){
 const dialogHost=direct?.dialog||dialog,expected=direct?.workspace||owner;
 const unchanged=()=>expected===workspace()&&(!direct||direct.dialog.open);

 if(busy)return;
 busy=true;
 const controls=[...dialogHost.querySelectorAll('button,select,input,textarea')].map(b=>[b,b.disabled]);
 controls.forEach(([b])=>b.disabled=true);
 status.textContent='正在读取题库并核对练习…';
 try{
   if(!unchanged())throw Error('学情工作区已切换，请重新打开');
   const d=direct?.draft||read();
   const bank=await root.PhysicsBankWorkspace.readForPractice(d.bankId);
   if(!unchanged()||(bank.id!==undefined&&bank.id!==d.bankId))throw Error('工作区或题库已切换');
   const plans=prepare(d,bank);
   if(!plans.length)throw Error('布置篮为空');
   if(mode==='group'&&!uniform(plansFor(d)))throw Error('各学生题目不同，不能统一出卷');
   const exams=[...new Map(d.entries.map(e=>[e.batchId,{id:e.batchId,label:e.batchLabel||e.batchId}])).values()];
   const pending=new Set(plans.flatMap(p=>p.items.filter(i=>i.q.review!=='approved').map(i=>i.id)));
   if(pending.size&&!root.confirm('有 '+pending.size+' 道题尚未审核，请核对题干、公式、配图和答案。继续导出吗？')){status.textContent='已取消导出';return;}
   const sets=mode==='sets'?collectSets(plans,d,!!direct):null;
   const common=mode==='common'?commonSheet(d,plans):null;
   const sheets=common?[common]:sets?sets.map(s=>s.plan):mode==='group'?plans.slice(0,1):plans;
   const options=await paperOptions(sheets,status,direct?.lookup);
   if(common){
     if(!options.answerCoreSections.length)throw Error('请在打印设置中勾选答案或解答');
     Object.assign(options,common);
   }else if(sets){
     options.distribution=sets.map((set,i)=>({label:'练习 '+(i+1),names:set.names}));
     options.plans=sets.map(({plan:{student,...sheet}},i)=>({...sheet,setLabel:options.distribution[i].label}));
   }else if(mode==='group'){
     const {student,...sheet}=plans[0];Object.assign(options,sheet);
     options.group={examLabel:exams.map(e=>e.label).join(' / '),summary:'共 '+plans.length+' 人 · '+sheet.items.length+' 道题',names:plans.map(p=>classLabel(p.student.className)+' '+p.student.name)};
   }else options.plans=plans;
   const layout=mode==='group'?options.layout:sheets.every(p=>p.layout===sheets[0].layout)?sheets[0].layout:'mixed';
   status.textContent=common?'正在打包学生卷和教师卷…':'正在生成 Word…';
   const blob=common?await commonZip(options):await root.PhysicsWordExport.createDocx(options);
   if(!blob?.size)throw Error('Word 文件为空');
   if(!unchanged()||(!direct&&JSON.stringify(d)!==JSON.stringify(read())))throw Error('布置篮或工作区已变化，已取消导出');
   const id='precision-'+(root.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2));
   const filename=common?'物理共用练习_'+plans.length+'人_'+new Date().toISOString().slice(0,10)+'.zip':(sets?'物理分层练习_'+sets.length+'套_':'物理精准练习_')+plans.length+'人_'+new Date().toISOString().slice(0,10)+'.docx';
   const H=root.PracticeExportHistory,record=H.create({id,filename,source:'precision',scoreWorkspaceId:expected,exam:exams.length===1?exams[0]:{id:'',label:exams.map(e=>e.label).join(' / ')},subject:'物理',groupLabel:direct?'分层布置':'小题精准布置',layout,items:H.snapshot(common?.items||plans.flatMap(p=>p.items)),recipients:plans.map(p=>({...p.student,itemIds:p.items.map(q=>q.id)}))});
   record.precisionAssignmentsV1=d.entries;
   if(common)record.commonQuestionOrder=common.items.map(item=>item.id);
   const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
   try{await root.PhysicsBankWorkspace.writeExport(d.bankId,record);status.textContent=common?'已下载共用卷压缩包。学生卷印 '+plans.length+' 份，教师卷双面印 1 份。':'已生成 '+plans.length+' 人练习并记录导出'+(direct?'，未修改布置篮。':'，布置篮保留。');}
   catch(e){status.textContent='Word 已生成，但导出记录保存失败：'+e.message;}
 }catch(e){status.textContent='导出失败：'+e.message;}
 finally{busy=false;controls.forEach(([b,disabled])=>b.disabled=disabled);}
}
root.PrecisionPractice={add,addMany,draftFor,exportWord,commonSheet,previewCommon,read,plansFor,stats,uniform,remove,prepare,open,updateBadges};
if(root.document){
 document.addEventListener('click',e=>{if(e.target.closest('[data-precision-open]')){e.preventDefault();open();}});
 root.addEventListener('storage',updateBadges);
 updateBadges();
}
if(typeof module!=='undefined')module.exports=root.PrecisionPractice;
})(typeof window!=='undefined'?window:globalThis);
