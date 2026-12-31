/* 按学生导出：仅在点“导出 Word”时显示姓名弹窗。
 * 搜索所有已保存的学情学生名单，使用全站同一套拼音检索。
 */
(function(root){
'use strict';
const $=id=>document.getElementById(id);
let students=[],exams=[],selected=null,mode='student',eventsReader=()=>[],onSelectionChange=()=>{};
let activeResolve=null,currentCandidate=null,rosterLoading=null,browsingRoster=false,manualWorkspaceId=null;
const clean=x=>String(x||'').trim();
const linkedScoreWorkspaceId=()=>new URLSearchParams(root.location.search).get('scoreWorkspace');
const keyOf=e=>[e.scoreWorkspaceId||'',root.StudentNameSearch.normalizeClassName(e.className),e.displayName].join('\u001f');
function readBatches(id){
 return new Promise((resolve,reject)=>{
   if(!root.indexedDB)return reject(new Error('当前浏览器不支持本地学生名单'));
   const core=root.AppCore;
   const req=root.indexedDB.open(id?core.storage.databaseName(id):'ScoreAnalysisDB');
   req.onerror=()=>reject(req.error||new Error('读取成绩数据库失败'));
   req.onupgradeneeded=()=>{req.onerror=()=>resolve([]);req.transaction.abort();};
   req.onsuccess=()=>{
     const db=req.result;
     if(!db.objectStoreNames.contains('batches')){db.close();resolve([]);return}
     const tx=db.transaction('batches','readonly'),request=tx.objectStore('batches').get('scoreBatches');
     request.onsuccess=()=>{
       try{
         const raw=request.result?.value;
         const batches=raw?(typeof raw==='string'?JSON.parse(raw):raw):[];
         resolve(Array.isArray(batches)?batches:Array.isArray(batches.batches)?batches.batches:[]);
       }catch(e){reject(new Error('学生名单解析失败：'+e.message))}
     };
     request.onerror=()=>reject(request.error||new Error('学生名单读取失败'));
     tx.oncomplete=()=>db.close();tx.onerror=()=>db.close();
   };
 });
}
function reloadRoster(){
 if(!rosterLoading)rosterLoading=loadRoster().finally(()=>{
   rosterLoading=null;
   if($('studentNameDialog').open){
     renderMatches();
     renderGroup();
   }
 });
 return rosterLoading;
}
async function loadRoster(){
 const params=new URLSearchParams(root.location.search);
 const linked=params.get('scoreWorkspace');
 const link=$('backToScoreDashboard');
 if(link&&linked){
   const url=new URL(link.href);url.searchParams.set('workspace',linked);link.href=url.href;
 }
 const tip=$('exportStudentHint');
 exams=[];
 tip.textContent='正在读取已有成绩批次中的学生姓名…';
 try{
   const registry=root.AppCore.workspaces;
   const workspaces=await registry.list();
   // Also support an explicitly linked database whose registry metadata is unavailable.
   if(linked&&!workspaces.some(workspace=>workspace.id===linked)){
     workspaces.push({id:linked,name:'链接的学情工作区'});
   }
   if(workspaces.length===0)workspaces.push({id:null,name:'历史学情名单'});
   manualWorkspaceId=linked||(workspaces.length===1?workspaces[0].id:null);
   const labelFor=workspace=>[workspace.name,workspace.grade&&
     !workspace.name?.includes(workspace.grade)?workspace.grade:''].filter(Boolean).join(' · ')||workspace.id;
   const lists=await Promise.allSettled(workspaces.map(async workspace=>{
     const batches=await readBatches(workspace.id);
     const batchId=linked===workspace.id?params.get('scoreBatch'):null;
     const currentBatch=batchId?batches.find(batch=>batch.id===batchId):null;
     const ordered=batches.slice().reverse().filter(batch=>batch!==currentBatch);
     if(currentBatch)ordered.unshift(currentBatch);
     const seen=new Set(),all=[];
     for(const batch of ordered){
       for(const stu of batch.combinedStudentData||[]){
         if(!stu||(!stu.name&&!stu.displayName))continue;
         const entry=root.StudentNameSearch.indexStudent(stu);
         if(!entry.displayName)continue;
         entry.scoreWorkspaceId=workspace.id;
         entry.workspaceLabel=labelFor(workspace);
         entry.studentKey=keyOf(entry);
         if(batch===currentBatch){
           entry.exam={id:batch.id,label:batch.label||'未命名考试'};
           entry.subject='物理';entry.grade=root.AppCore.grade?.(stu.subjects?.物理?.grade)||clean(stu.subjects?.物理?.grade);
         }
         if(seen.has(entry.studentKey))continue;
         seen.add(entry.studentKey);all.push(entry);
       }
     }
     const exams=ordered.filter(batch=>batch.id&&batch.combinedStudentData?.length).map(batch=>({
       key:JSON.stringify([workspace.id,batch.id]),workspaceId:workspace.id,workspaceLabel:labelFor(workspace),
       batchId:batch.id,label:batch.label||'未命名考试',createdAt:batch.createdAt||'',
       students:batch.combinedStudentData.filter(stu=>stu?.name||stu?.displayName).map(stu=>({
         name:clean(stu.name||stu.displayName),
         className:root.StudentNameSearch.normalizeClassName(stu.class||stu.className),
         grades:Object.fromEntries(Object.entries(stu.subjects||{}).map(([subject,data])=>
           [subject,root.AppCore.grade?.(data?.grade)??clean(data?.grade)]).filter(([,grade])=>
             grade&&!['-','--','—'].includes(grade)))
       }))
     }));
     return {students:all,exams};
   }));
   if(lists.every(list=>list.status==='rejected'))throw lists[0].reason;
   const loaded=lists.filter(list=>list.status==='fulfilled').map(list=>list.value);
   students=loaded.flatMap(list=>list.students);
   const linkedExam=params.get('scoreBatch'),recent=root.AppCore.storage.localGet(root.AppCore.workspaces.recentKey);
   const priority=exam=>exam.workspaceId===linked&&exam.batchId===linkedExam?2:exam.workspaceId===(linked||recent)?1:0;
   exams=loaded.flatMap(list=>list.exams).sort((a,b)=>priority(b)-priority(a)||b.createdAt.localeCompare(a.createdAt));
   students.sort((a,b)=>a.className.localeCompare(b.className,'zh-CN')||a.displayName.localeCompare(b.displayName,'zh-CN'));
   tip.textContent=(students.length?'已读取 '+students.length+' 名学生。请核对学情工作区和班级。':
     '没有读取到已保存的学生名单，可手动填写姓名和班级。')+
     (lists.some(list=>list.status==='rejected')?' 部分学情工作区读取失败。':'');
 }catch(e){
   students=[];
   tip.textContent='学生名单暂不可读取（'+e.message+'）。';
 }
 return students;
}
function fillGroupSelect(select,options,preferred=''){
 const previous=select.value;
 select.replaceChildren();
 for(const [value,label] of options){
   const option=document.createElement('option');
   option.value=value;option.textContent=label;
   select.appendChild(option);
 }
 select.value=options.some(([value])=>value===previous)?previous:
   options.some(([value])=>value===preferred)?preferred:options[0]?.[0]||'';
 select.disabled=options.length===0;
}
const entries=values=>[...new Set(values)].sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true})).map(value=>[value,value]);
function renderGroup(){
 const panel=$('exportGroupPanel');
 if(!panel?.open)return null;
 const examSelect=$('exportGroupExam'),classSelect=$('exportGroupClass');
 const subjectSelect=$('exportGroupSubject'),levelSelect=$('exportGroupLevel');
 const confirmGroup=$('exportConfirmGroup'),list=$('exportGroupNames');
 confirmGroup.disabled=true;
 if(rosterLoading){list.textContent='正在读取考试名单…';return null;}
 fillGroupSelect(examSelect,exams.map(exam=>[exam.key,[exam.label,exam.workspaceLabel].filter(Boolean).join(' · ')]));
 const exam=exams.find(item=>item.key===examSelect.value);
 const classOptions=entries((exam?.students||[]).map(stu=>stu.className).filter(Boolean));
 fillGroupSelect(classSelect,classOptions);
 const inClass=(exam?.students||[]).filter(stu=>stu.className===classSelect.value);
 fillGroupSelect(subjectSelect,entries(inClass.flatMap(stu=>Object.keys(stu.grades))), '物理');
 const subject=subjectSelect.value;
 fillGroupSelect(levelSelect,entries(inClass.map(stu=>stu.grades[subject]).filter(Boolean)));
 const grade=levelSelect.value;
 const names=inClass.filter(stu=>grade&&stu.grades[subject]===grade).map(stu=>stu.name).filter(Boolean);
 list.textContent=names.length?'共 '+names.length+' 人：'+names.join('、'):
   exam?'该考试所选班级没有已保存的等级。':'没有已保存的考试，请先在学情分析保存本次考试。';
 confirmGroup.disabled=!names.length;
 if(!names.length)return null;
 return {examLabel:exam.label,className:classSelect.value,subject,grade,names,scoreWorkspaceId:exam.workspaceId,exam:{id:exam.batchId,label:exam.label}};
}
function searchRoster(input,limit=20){
 if(!root.StudentNameSearch)return [];
 return root.StudentNameSearch.search(students,clean(input),{limit});
}
function asSelected(entry){
 return {key:entry.studentKey,name:entry.displayName,className:entry.className,rawName:entry.rawName,scoreWorkspaceId:entry.scoreWorkspaceId,exam:entry.exam,subject:entry.subject,grade:entry.grade};
}
function getSelection(){return mode==='student'?selected:null}
function isStudentMode(){return mode==='student'}
function switchSelection(choice,newMode){
 mode=newMode;
 selected=choice;
 onSelectionChange();
}
function renderHistory(){
 const holder=$('exportStudentHistory');if(!holder)return;
 holder.replaceChildren();
 if(!currentCandidate?.studentKey)return;
 const history=root.PracticeExportHistory;
 if(!history)return;
 const identity=history.personKey(currentCandidate.scoreWorkspaceId,{name:currentCandidate.displayName,className:currentCandidate.className});
 const records=[];
 for(const event of eventsReader()){
   const row=history.normalize(event);
   const person=row?.recipients.find(person=>history.personKey(row.scoreWorkspaceId,person)===identity||
      ((row.scoreWorkspaceId??null)===(currentCandidate.scoreWorkspaceId??null)&&person.key===currentCandidate.studentKey));
   if(person)records.push(person);
 }
 if(!records.length){holder.textContent='该学生目前没有生成过的练习。';return}
 const unique=new Set(records.flatMap(person=>person.itemIds)).size;
 holder.textContent='已为该生生成 '+records.length+' 份 Word，涉及 '+unique+' 道不同题目/子题。';
}
const chosen=new Map();
const studentTones=[
 ['#e6f2ff','#6caae0','#164f86'],['#e7f7ed','#70be91','#17633d'],['#fff1dc','#dfa24b','#875000'],
 ['#f2ebff','#ae91e0','#5a3594'],['#ffe9f0','#df88a5','#91334c'],['#e4f7f7','#6bb9b9','#0f6262']
];
function renderChosen(){
 const holder=$('exportChosen');holder.replaceChildren();
 if(chosen.size)holder.append('已选 '+chosen.size+' 人：');
 let index=0;
 for(const student of chosen.values()){
  const [background,border,color]=studentTones[index++%studentTones.length];
  const chip=document.createElement('button');chip.type='button';chip.className='muted';
  chip.textContent=student.name+' ×';
  chip.dataset.tone=String((index-1)%studentTones.length);
  chip.style.cssText='padding:3px 10px;font-size:13px;min-height:0;line-height:1.5;border-radius:999px;font-weight:700;border:1.5px solid '+border+';background:'+background+';color:'+color;
  chip.title='移除 '+[student.workspaceLabel,student.className,student.name].filter(Boolean).join(' ');
  chip.onclick=()=>{chosen.delete(student.key);currentCandidate=null;renderChosen();renderHistory();renderMatches()};
  holder.append(chip);
 }
 $('exportConfirmStudent').textContent=chosen.size?'确认并导出（'+chosen.size+' 人）':'确认姓名并导出';
}
function addStudent(student){
 chosen.set(student.key,student);renderChosen();browsingRoster=false;
 $('exportStudentError').hidden=true;
 $('exportStudentName').value='';$('exportStudentName').focus();renderMatches();
}
function setCandidate(entry){
 currentCandidate=entry;
 browsingRoster=false;
 addStudent({...asSelected(entry),workspaceLabel:entry.workspaceLabel});
 $('exportStudentClass').value=entry.className;
 renderMatches();
 renderHistory();
}
function renderMatches(){
 const input=clean($('exportStudentName').value),panel=$('exportStudentMatches');
 const toggle=$('exportStudentToggle');
 panel.replaceChildren();
 panel.hidden=!input&&!browsingRoster;
 toggle.setAttribute('aria-expanded',String(!panel.hidden));
 if(panel.hidden)return;
 const found=rosterLoading?[]:browsingRoster?students:searchRoster(input,20);
 if(!found.length){
   const message=document.createElement('p');message.className='student-empty-result';
   message.textContent=rosterLoading?'正在读取学生名单…':'名单中无匹配，确认姓名和班级后可手动登记。';
   panel.appendChild(message);
   return;
 }
 found.forEach(entry=>{
   const button=document.createElement('button');button.type='button';button.className='export-student-result';
   if(chosen.has(entry.studentKey)){button.classList.add('active');button.disabled=true;}
   const n=document.createElement('b');n.textContent=entry.displayName;
   const detail=document.createElement('span');detail.textContent=[entry.workspaceLabel,entry.className||'班级未填写',entry.initials||entry.fullPinyin].filter(Boolean).join(' · ');
   button.append(n,detail);
   button.addEventListener('click',()=>{setCandidate(entry);$('exportStudentError').hidden=true});
   panel.appendChild(button);
 });
}
function error(message){const el=$('exportStudentError');el.hidden=false;el.textContent=message}
function finish(result){
 const dialog=$('studentNameDialog');
 if(dialog.open)dialog.close();
 const callback=activeResolve;activeResolve=null;
 if(callback)callback(result);
}
function chooseManual(name,className){
 name=clean(name);className=root.StudentNameSearch.normalizeClassName(clean(className));
 if(!name)throw new Error('请输入学生姓名');
 if(name.length>40)throw new Error('学生姓名不能超过40个字符');
 if(!className)throw new Error('请输入班级，避免同名学生的记录混淆');
 if(className.length>24)throw new Error('班级名称不能超过24个字符');
 if(/^[a-z\s]+$/i.test(name)&&searchRoster(name,5).length){
   throw new Error('已找到匹配的学生，请从上方名单选择，避免把拼音误当作新姓名。');
 }
 const matches=students.filter(x=>x.className===className&&(x.displayName===name||x.rawName===name));
 if(matches.length>1)throw new Error('多个工作区或班级有同名学生，请在名单中点选对应学生。');
 if(matches.length===1)return asSelected(matches[0]);
 const index=root.StudentNameSearch.indexStudent({name,displayName:name,class:className});
 index.scoreWorkspaceId=manualWorkspaceId;
 index.studentKey=keyOf(index);
 return asSelected(index);
}
function promptForExport(){
 if(activeResolve)return Promise.resolve(null);
 const dialog=$('studentNameDialog'),input=$('exportStudentName'),classInput=$('exportStudentClass');
 $('exportStudentError').hidden=true;
 if($('exportGroupPanel'))$('exportGroupPanel').open=false;
 currentCandidate=null;
 browsingRoster=false;
 chosen.clear();renderChosen();
 input.value='';
 classInput.value='';
 renderMatches();
 const history=$('exportStudentHistory');if(history)history.replaceChildren();
 void reloadRoster();
 return new Promise(resolve=>{
   activeResolve=resolve;
   dialog.showModal();
   input.focus();
 });
}
function bindEvents(){
 const groupPanel=$('exportGroupPanel');
 if(groupPanel){
   groupPanel.addEventListener('toggle',renderGroup);
   for(const id of ['exportGroupExam','exportGroupClass','exportGroupSubject','exportGroupLevel']){
     $(id).addEventListener('change',renderGroup);
   }
   $('exportConfirmGroup').addEventListener('click',()=>{
     const group=renderGroup();
     if(!group)return;
     switchSelection(null,'group');
     finish({mode:'group',student:null,group});
   });
 }

 $('exportStudentToggle').addEventListener('click',()=>{
   browsingRoster=$('exportStudentMatches').hidden;
   if(!browsingRoster){
     $('exportStudentMatches').hidden=true;
     $('exportStudentToggle').setAttribute('aria-expanded','false');
   }else renderMatches();
   $('exportStudentName').focus();
 });
 $('exportStudentName').addEventListener('input',()=>{
   currentCandidate=null;
   browsingRoster=false;
   $('exportStudentError').hidden=true;renderMatches();renderHistory();
 });
 $('exportStudentName').addEventListener('keydown',e=>{
   if(e.key!=='Enter'||e.isComposing)return;
   e.preventDefault();
   if(rosterLoading){error('正在读取学生名单，请稍候。');return}
   const input=$('exportStudentName').value,found=searchRoster(input,20);
   const keyword=root.StudentNameSearch.normalizeSearchKeyword(input);
   const exact=found.filter(entry=>entry.normalizedDisplay===keyword||entry.normalizedRaw===keyword);
   const matches=exact.length?exact:found;
   if(matches.length===1){setCandidate(matches[0]);return}
   if(matches.length>1){error('有多名学生匹配，请核对工作区和班级后点选。');return}
   $('exportAddStudent').click();
 });
 $('exportStudentClass').addEventListener('input',()=>{
   if(currentCandidate&&currentCandidate.className!==root.StudentNameSearch.normalizeClassName(clean($('exportStudentClass').value))){
     currentCandidate=null;
     renderMatches();
     renderHistory();
   }
   $('exportStudentError').hidden=true;
 });
 function addTyped(){
   if(rosterLoading)throw new Error('正在读取学生名单，请稍候。');
   const input=clean($('exportStudentName').value);
   if(!input)throw new Error('请输入学生姓名');
   const found=searchRoster(input,20),key=root.StudentNameSearch.normalizeSearchKeyword(input);
   const exact=found.filter(e=>e.normalizedDisplay===key||e.normalizedRaw===key);
   const matches=exact.length?exact:found;
   if(matches.length===1&&(exact.length||/^[a-z]+$/i.test(input)))return setCandidate(matches[0]);
   if(matches.length>1)throw new Error('有多名学生匹配，请核对工作区和班级后点选。');
   addStudent(chooseManual(input,$('exportStudentClass').value));
 }
 $('exportAddStudent').onclick=()=>{try{addTyped()}catch(e){error(e.message)}};
 $('exportConfirmStudent').addEventListener('click',()=>{
   try{
     if(clean($('exportStudentName').value)||!chosen.size)addTyped();
     const students=[...chosen.values()],student=students[0];
     switchSelection(student,'student');
     finish({mode:'student',student,students});
   }catch(e){error(e.message)}
 });
 $('exportGenericWord').addEventListener('click',()=>{switchSelection(null,'generic');finish({mode:'generic',student:null})});
 $('exportStudentCancel').addEventListener('click',()=>finish(null));
 $('studentNameDialog').addEventListener('cancel',e=>{e.preventDefault();finish(null)});
}
async function init(options={}){
 eventsReader=options.getEvents||(()=>[]);onSelectionChange=options.onSelectionChange||(()=>{});
 bindEvents();
 await reloadRoster();
}
root.StudentPracticeExport={init,promptForExport,isStudentMode,getSelection,searchRoster,reloadRoster,renderHistory,linkedScoreWorkspaceId};
})(typeof window!=='undefined'?window:globalThis);
