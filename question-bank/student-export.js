/* 按学生导出：仅在点“导出 Word”时显示姓名弹窗。
 * 学生名单读取当前学情工作区，使用全站同一套拼音检索。
 */
(function(root){
'use strict';
const $=id=>document.getElementById(id);
let students=[],selected=null,mode='student',eventsReader=()=>[],onSelectionChange=()=>{};
let activeResolve=null,currentCandidate=null,rosterLoading=null,browsingRoster=false,rosterWorkspaceId=null;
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
   if($('studentNameDialog').open)renderMatches();
 });
 return rosterLoading;
}
async function loadRoster(){
 const params=new URLSearchParams(root.location.search);
 const scoreWorkspace=params.get('scoreWorkspace');
 rosterWorkspaceId=scoreWorkspace||root.AppCore.storage.localGet(root.AppCore.workspaces.recentKey)||null;
 if(scoreWorkspace){
   const link=$('backToScoreDashboard');
   if(link){const url=new URL(link.href);url.searchParams.set('workspace',scoreWorkspace);link.href=url.href;}
 }
 const tip=$('exportStudentHint');
 if(tip)tip.textContent='正在读取已有成绩批次中的学生姓名…';
 try{
   const batches=await readBatches(rosterWorkspaceId),seen=new Set(),all=[];
   const workspace=rosterWorkspaceId?await root.AppCore.workspaces.get?.(rosterWorkspaceId)?.catch(()=>null):null;
   const scopeLabel=workspace?.name||'';
   const batchId=params.get('scoreBatch');
   const currentBatch=batchId?batches.find(batch=>batch.id===batchId):null;
   const rosterBatches=currentBatch?[currentBatch]:batches.slice().reverse();
   for(const batch of rosterBatches){
     for(const stu of batch.combinedStudentData||[]){
       if(!stu||(!stu.name&&!stu.displayName))continue;
       const entry=root.StudentNameSearch.indexStudent(stu);
       if(!entry.displayName)continue;
       entry.scoreWorkspaceId=rosterWorkspaceId;
       entry.studentKey=keyOf(entry);
       if(seen.has(entry.studentKey))continue;
       seen.add(entry.studentKey);all.push(entry);
     }
   }
   students=all.sort((a,b)=>a.className.localeCompare(b.className,'zh-CN')||a.displayName.localeCompare(b.displayName,'zh-CN'));
   if(tip)tip.textContent=students.length
     ?[scopeLabel,currentBatch?'当前考试':'',students.length+' 名学生'].filter(Boolean).join(' · ')+'。请按班级点选学生。'
     :'未读取到成绩批次中的学生。可以直接填写姓名及班级后导出。';
 }catch(e){
   students=[];
   if(tip)tip.textContent='学生名单暂不可读取（'+e.message+'），可以手动填写姓名和班级导出。';
 }
 return students;
}
function searchRoster(input,limit=20){
 if(!root.StudentNameSearch)return [];
 return root.StudentNameSearch.search(students,clean(input),{limit});
}
function asSelected(entry){
 return {key:entry.studentKey,name:entry.displayName,className:entry.className,rawName:entry.rawName,scoreWorkspaceId:entry.scoreWorkspaceId};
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
 const records=eventsReader().filter(x=>x.kind==='student-word-export'&&x.student&&
     (x.scoreWorkspaceId??null)===currentCandidate.scoreWorkspaceId&&
     (x.student.key===currentCandidate.studentKey||
       ((root.StudentNameSearch?.normalizeClassName(x.student.className)||x.student.className)===currentCandidate.className &&
       x.student.name===currentCandidate.displayName)));
 if(!records.length){holder.textContent='该学生目前没有生成过的练习。';return}
 const unique=new Set(records.flatMap(x=>(x.items||[]).map(i=>i.id))).size;
 holder.textContent='已为该生生成 '+records.length+' 份 Word，涉及 '+unique+' 道不同题目/子题。';
}
function setCandidate(entry){
 currentCandidate=entry;
 browsingRoster=false;
 $('exportStudentName').value=entry.displayName;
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
   if(currentCandidate?.studentKey===entry.studentKey)button.classList.add('active');
   const n=document.createElement('b');n.textContent=entry.displayName;
   const detail=document.createElement('span');detail.textContent=(entry.className||'班级未填写')+' · '+(entry.initials||entry.fullPinyin||'');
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
 const exist=students.find(x=>x.className===className&&(x.displayName===name||x.rawName===name));
 if(exist)return asSelected(exist);
 const index=root.StudentNameSearch.indexStudent({name,displayName:name,class:className});
 index.scoreWorkspaceId=rosterWorkspaceId;
 index.studentKey=keyOf(index);
 return asSelected(index);
}
function promptForExport(){
 if(activeResolve)return Promise.resolve(null);
 const dialog=$('studentNameDialog'),input=$('exportStudentName'),classInput=$('exportStudentClass');
 $('exportStudentError').hidden=true;
 currentCandidate=null;
 browsingRoster=false;
 input.value='';
 classInput.value=selected?.className||'';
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
   if(matches.length>1){error('有多名学生匹配，请从名单中按班级点选。');return}
   $('exportConfirmStudent').click();
 });
 $('exportStudentClass').addEventListener('input',()=>{
   if(currentCandidate&&currentCandidate.className!==root.StudentNameSearch.normalizeClassName(clean($('exportStudentClass').value))){
     currentCandidate=null;
     renderMatches();
     renderHistory();
   }
   $('exportStudentError').hidden=true;
 });
 $('exportConfirmStudent').addEventListener('click',()=>{
   try{
     if(rosterLoading)throw new Error('正在读取学生名单，请稍候。');
     const student=currentCandidate
       ?asSelected(currentCandidate)
       :chooseManual($('exportStudentName').value,$('exportStudentClass').value);
     switchSelection(student,'student');
     finish({mode:'student',student});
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
