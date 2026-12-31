/* 集中添加、备份和恢复入口。沿用现有包格式，导入前明确用途。 */
(function(root){
'use strict';
const $=id=>document.getElementById(id),E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let api,prepared=[],busy=false,history=[];
const historyKey='bankImportHistoryV1';
function message(text,error=false){$('bmImportStatus').textContent=text;$('bmImportStatus').classList.toggle('error',error)}
function lock(value){busy=value;$('bankImportDialog').querySelectorAll('button,input,select').forEach(n=>n.disabled=value)}
async function previewFile(file){
 const p=await api.prepare(file);
 return {file:p.file,kind:p.kind,description:p.description,plan:p.plan,count:p.questions?.length,
  backup:p.kind==='backup'?p:null};
}
function summary(){
 $('bmPreview').innerHTML=prepared.map((p,index)=>{
  const counts=p.count!==undefined?'<p data-merge-plan>识别 '+p.count+' 道题；'+(p.plan.byId?'按题目 ID 预计新增 '+p.plan.added+' 道，导入时还会检查内容重复':'预计新增 '+p.plan.added+' 道，合并或更新 '+p.plan.existing+' 道'+(p.plan.conflicts?'，冲突保留 '+p.plan.conflicts+' 道':''))+'。</p>':'';
  let restore='';
  if(p.backup){
   const ids=new Set(api.questions().map(q=>q.id)),backup=p.backup;
   const matched=backup.questions.filter(q=>ids.has(q.id)).length;
   restore='<label>处理方式 <select data-backup-mode><option value="merge">只添加题目，保留现有修改和使用记录</option><option value="restore">恢复完整备份，同ID记录将覆盖</option></select></label><p data-restore-plan hidden>恢复将写入 '+p.count+' 道题，其中 '+matched+' 道与当前ID相同，将使用备份内容覆盖；含 '+(backup.eventCount??backup.data.events?.length??0)+' 条使用记录。</p><p class="hint">恢复会读取审核、草稿、修改历史和使用记录；当前其他题目仍保留。</p>';
  }
  const remove='<button type="button" class="bm-remove-file" data-bm-remove-file="'+index+'" aria-label="'+E('移除此文件：'+p.file.name)+'">移除此文件</button>';
  return '<section class="bm-summary"><div class="bm-summary-heading"><h3>'+E(p.file.name)+'</h3>'+remove+'</div><p>'+E(p.description)+'</p>'+counts+restore+'</section>';
 }).join('');
 $('bmApply').hidden=!prepared.length;
 $('bmApply').textContent='开始导入';
 const select=$('bmPreview').querySelector('[data-backup-mode]');
 if(select)select.onchange=()=>{const restoring=select.value==='restore';$('bmPreview').querySelector('[data-merge-plan]').hidden=restoring;$('bmPreview').querySelector('[data-restore-plan]').hidden=!restoring;$('bmApply').textContent=restoring?'开始恢复':'开始导入'};
}
function pendingMessage(){
 if(!prepared.length)return '待处理列表已清空，可以重新选择文件。';
 return '待处理 '+prepared.length+' 个文件，请核对后再开始处理。'
  +(prepared.length>1?'预计数量分别按当前题库估算，实际去重结果以完成报告为准。':'');
}
function removePendingFile(event){
 const button=event.target.closest('[data-bm-remove-file]');
 if(busy||!button)return;
 const index=Number(button.dataset.bmRemoveFile);
 const file=prepared[index]?.file;
 if(!file)return;
 prepared.splice(index,1);
 const dialog=$('bankImportDialog');
 const scrollTop=dialog.scrollTop;
 summary();
 const buttons=$('bmPreview').querySelectorAll('[data-bm-remove-file]');
 const next=buttons[Math.min(index,buttons.length-1)]||dialog.querySelector('[data-bm-close]');
 next?.focus({preventScroll:true});
 dialog.scrollTop=scrollTop;
 message('已移除「'+file.name+'」。'+pendingMessage());
}
async function choose(files,restoreOnly=false){
 if(busy||!files.length)return;
 prepared=[];$('bmResult').innerHTML='';$('bmViewAdded').hidden=true;summary();lock(true);message('正在读取文件并准备导入摘要…');
 try{
  const list=[];
  for(const [index,file] of files.entries()){
   message('正在检查 '+(index+1)+' / '+files.length+'：'+file.name);
   const p=await previewFile(file);
   if(restoreOnly&&p.kind!=='backup')throw Error('这个文件是题目或更新包。请从“添加题目”导入；恢复需要个人完整备份。');
   if(p.backup&&files.length!==1)throw Error('个人备份请单独选择，便于核对恢复范围。');
   list.push(p);
  }
  prepared=list;summary();
  if(restoreOnly){const select=$('bmPreview').querySelector('[data-backup-mode]');select.value='restore';select.onchange();$('bmAddTitle').textContent='恢复个人备份'}
  message(pendingMessage());
 }catch(e){message(e.message,true)}finally{lock(false)}
}
async function downloadPaper(r,rebuild=false){
 const link=document.createElement('a');
 if(r.originalKey&&!rebuild){
  const data=await api.getSetting(r.originalKey);
  if(typeof data==='string'&&/^data:[^,]*;base64,UEs/.test(data)){
   link.href=data;link.download=r.fileName;link.click();return;
  }
  if(!confirm('原文件不可用，是否尝试按当前来源重组？'))return;
 }
 const slots=new Map(),conflicts=new Set();
 for(const q of api.questions()){
  if(q.archivedAsDuplicate)continue;
  for(const ref of root.PhysicsQuestionSources.refs(q)){
   if(ref.file!==r.fileName)continue;
   const no=String(ref.no??'').trim()||'?'+q.id;
   if(slots.has(no)&&slots.get(no)!==q.id)conflicts.add(no);
   slots.set(no,q.id);
  }
 }
 if(!slots.size)throw Error('没有找到对应来源的题目，请使用原文件或较早的备份。');
 if(conflicts.size)throw Error('同一来源有多个版本，题号冲突：'+[...conflicts].join('、')+'。请按来源筛选后手动组卷。');
 const numbers=[...slots.keys()].sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true}));
 const missing=[],last=Math.min(999,Math.max(...numbers.map(n=>Number(n)||0)));
 const known=new Set(numbers.map(Number));for(let i=1;i<=last;i++)if(!known.has(i))missing.push(i);
 if(!confirm('按当前题库重组 '+numbers.length+' 道，原题号：'+numbers.join('、')+(missing.length?'\n可能缺题：'+missing.join('、'):'')+'\n合并题使用保留版本。无法核实末尾缺题、同名文件或原排版，导出后将连续编号。继续吗？'))return;
 const items=numbers.map(n=>api.printable(slots.get(n)));
 previewSource(items,r.fileName);
}
function previewSource(items,filename){
 const dialog=document.createElement('dialog');dialog.className='preview-dialog';
 dialog.innerHTML=`<div class="preview-head"><h2>重组试卷 · A4 预览</h2><div><span role="status"></span>
  <button type="button" disabled>导出 Word</button><button type="button" class="muted">关闭</button></div></div>
  <div class="print-settings" style="padding:8px 16px;overflow:auto;max-height:30vh;flex:none"></div>
  <div class="sheet-container"></div>`;
 const settings=dialog.querySelector('.print-settings'),host=dialog.querySelector('.sheet-container');
 const [save,close]=dialog.querySelectorAll('button'),status=dialog.querySelector('[role=status]');
 const layout=root.PhysicsPaperLayout,title=filename.replace(/\.docx$/i,''),date=new Date().toLocaleDateString('sv-SE');
 layout.mountSettings(settings,'sourcePaper_');
 const controls={previewDialog:dialog,printPreview:host,previewStatus:status};
 const field=id=>controls[id]||settings.querySelector('#sourcePaper_'+id)||host.querySelector('#'+id);
 const state={},preview=layout.createPreview({window:root,$:field,state,paperTitle:title,today:()=>date,
  tell:text=>status.textContent=text,getItems:()=>items,getStudent:()=>null});
 let version=0;
 async function refresh(){
  const current=++version;save.disabled=true;host.scrollTop=0;
  const paper=await preview.showPreview();
  if(current===version)save.disabled=!paper;
 }
 settings.addEventListener('change',refresh);
 close.onclick=()=>dialog.close();dialog.onclose=()=>{state.preview=null;dialog.remove()};
 save.onclick=async()=>{
  const paper=state.preview;if(!paper)return;
  save.disabled=true;settings.inert=true;
  try{
   const blob=await root.PhysicsWordExport.createDocx({...paper,title,date,feedback:field('feedback').checked,
    answerMode:field('answerMode').value,answerCoreSections:preview.answerCoreSections(),answerSections:preview.answerSections()});
   if(!dialog.open)return;
   const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='重组_'+filename;
   link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  }catch(error){status.textContent='导出失败：'+error.message}
  finally{save.disabled=false;settings.inert=false}
 };
 document.body.append(dialog);void refresh();
}
function filterHistory(){
 const key=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\s/g,'');
 const query=key($('bmPaperSearch').value);
 let count=0;
 const rows=$('bmHistory').querySelectorAll('.bm-record');
 rows.forEach((row,i)=>{
  const match=key(history[history.length-1-i].fileName).includes(query);
  row.hidden=!match;if(match)count++;
 });
 $('bmPaperSummary').textContent=query?(count?'匹配 '+count+' 条记录':'没有匹配的试卷，请更换关键词。'):'';
}
async function refreshHistory(){
 history=await api.getSetting(historyKey)||[];
 const container=$('bmHistory');
 container.innerHTML=history.length?history.slice().reverse().map((r,i)=>'<section class="bm-record"><h3>'+E(r.fileName)+'</h3><small>'+E(new Date(r.at).toLocaleString('zh-CN'))+' · '+E(r.action)+' · '+E(r.status==='failed'?'未全部完成':'已完成')+'</small><p>'+E(r.summary)+'</p>' +(/\.docx$/i.test(r.fileName)?'<button data-paper-import="'+i+'">' +(r.originalKey?'下载原始 Word</button><button data-rebuild data-paper-import="'+i+'">':'')+'按来源重组 Word</button>':'')+(r.addedIds?.length?'<button data-view-import="'+i+'">查看本次新增（'+r.addedIds.length+'道）</button>':'')+'</section>').join(''):'<p class="hint">暂无导入记录。本次功能上线后的导入会记录文件名、时间和结果，并随完整备份保存。</p>';
 filterHistory();
}
async function execute(){
 if(busy||!prepared.length)return;
 const mode=$('bmPreview').querySelector('[data-backup-mode]')?.value||'merge';
 if(mode==='restore'){const source=prepared[0]?.backup?.data?.workspaceInfo,target=api.workspaceInfo;const from=source?.name||[source?.academicYear,source?.grade].filter(Boolean).join(' · ')||'未标注来源',to=target?.name||[target?.academicYear,target?.grade].filter(Boolean).join(' · ')||'当前工作区';const mismatch=source&&(source.academicYear!==target?.academicYear||source.grade!==target?.grade);const warning=mismatch?'\n\n注意：备份来源为「'+from+'」，当前恢复目标为「'+to+'」。这会把备份内容恢复到当前工作区，不会自动切换或覆盖来源工作区。':'';if(!confirm('恢复备份会覆盖同ID的题目、草稿和记录，当前其他题目仍保留。'+warning+'\n确定继续？'))return;}
 lock(true);message('正在导入，请等待处理结果…');let records=[],last=null;
 try{
  for(const [index,p] of prepared.entries()){
   message('正在导入 '+(index+1)+' / '+prepared.length+'：'+p.file.name);
   const before=new Set(api.questions().map(q=>q.id));let result,error;
   try{result=await api.apply(p.backup||await api.prepare(p.file),mode)}catch(e){error=e}
   const addedIds=api.questions().filter(q=>!before.has(q.id)).map(q=>q.id);
   const text=error?'未全部完成：'+error.message:result.summary;
   const record={id:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),at:new Date().toISOString(),fileName:p.file.name,action:mode==='restore'?'恢复完整备份':p.kind==='update'?'更新题库':p.kind==='index'?'补充目录':p.kind==='text-patch'?'文字修订':'添加题目',status:error?'failed':'done',added:addedIds.length,addedIds,merged:result?.merged||0,updated:result?.updated||0,conflicts:result?.conflicts||0,summary:text};
   if(!error&&p.kind==='docx'){
    try{
     const key='originalDocx:'+record.id;
     const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(p.file)});
     await api.setSetting(key,data);record.originalKey=key;
    }catch(e){record.summary+='；原文件未能保存：'+e.message}
   }
   records.push(record);if(addedIds.length)last=record;
   try{const stored=await api.getSetting(historyKey)||[];await api.setSetting(historyKey,[...stored,record])}catch(e){record.summary+='；导入记录保存失败：'+e.message}
   if(addedIds.length)api.rememberAdded?.(record);if(error)break;
  }
  $('bmResult').innerHTML=records.map(r=>'<section class="bm-record"><h3>'+E(r.fileName)+'</h3><p class="'+(r.status==='failed'?'error':'')+'">'+E(r.summary)+'</p></section>').join('');
  if(last&&records.length>1)last={fileName:'本次导入的 '+records.length+' 个文件',addedIds:[...new Set(records.flatMap(r=>r.addedIds))]};
  $('bmViewAdded').hidden=!last;
  if(last&&api.configurePractice){
   const host=document.createElement('div'),button=document.createElement('button');
   button.type='button';button.textContent='识别本批考点';host.className='practice-panel';
   button.onclick=()=>api.configurePractice(host,last);host.append(button);$('bmResult').append(host);
  }
  $('bmViewAdded').onclick=()=>{api.viewAdded(last);$('bankImportDialog').close()};
  message(records.some(r=>r.status==='failed')?'部分处理未完成，请查看上方结果。':'处理完成。'+(last?'可以直接查看本次新增题目。':''));
  prepared=[];summary();api.onChange();await refreshHistory();
 }catch(e){message(e.message,true)}finally{lock(false)}
}
let backupBusy=false,lastBackup=null,storageSequence=0;
const bytes=n=>Number.isFinite(n)?(n/1024/1024).toFixed(1)+' MB':'无法估算';
function backupProgress(p){
 const bar=$('bmBackupProgress');bar.removeAttribute('value');
 let text={starting:'正在启动后台备份…',finishing:'备份文件已生成，正在记录本次快照…'}[p.stage];
 if(p.stage==='read')text='读取同一份题库快照：'+p.read+(p.total!==null?' / '+p.total:'')+' 条记录';
 if(p.stage==='check')text='核对备份基线：'+p.read+' / '+p.total+' 条记录';
 if(p.stage==='prepare'){
  if(p.total)bar.value=p.visited/p.total*100;
  text='整理题目、草稿和历史图片：'+p.visited+' / '+p.total+' 条记录，已写入 '+p.resources+' 份独立资源';
 }
 if(p.stage==='compress'){text=p.percent===100?'ZIP 文件写入完成，正在准备下载…':'正在写入目录、校验信息并封装 ZIP…'}
 $('bmBackupText').textContent=text;$('bmBackupCancel').disabled=p.stage==='finishing';
}
async function startBackup(options={}){
 if(backupBusy)throw Error('已有备份正在生成，请查看右下方进度。');
 backupBusy=true;lastBackup=null;$('bmBackupToggle').setAttribute('aria-expanded','true');$('bmBackupPanel').hidden=false;$('bmBackupBody').hidden=false;$('bmBackupSave').hidden=true;$('bmBackupProgress').hidden=false;$('bmBackupCancel').hidden=false;$('bmBackupDismiss').hidden=true;$('backupZipBtn').disabled=true;$('bmBackupText').classList.remove('error');
 try{
  const result=await api.backup({...options,onProgress:backupProgress});lastBackup=result;
  const save=$('bmBackupSave');save.href=result.url;save.download=result.fileName;save.hidden=false;
  $('bmBackupText').textContent='完整备份已生成：'+result.questionCount+' 道题，'+result.resourceCount+' 份独立资源，'+bytes(result.blob.size)+'。已发起下载；请确认文件已保存。'+(result.warning?' '+result.warning:'');
  api.notify?.('完整备份已生成，请在浏览器下载列表确认保存。');return result;
 }catch(e){$('bmBackupText').textContent=e.name==='AbortError'?'备份已取消。原题库保持完整，可以重新生成。':'备份失败：'+e.message;$('bmBackupText').classList.toggle('error',e.name!=='AbortError');throw e}
 finally{backupBusy=false;$('backupZipBtn').disabled=false;$('bmBackupProgress').hidden=true;$('bmBackupCancel').hidden=true;$('bmBackupDismiss').hidden=false;if($('bankManageDialog').open)refreshStorage()}
}
async function refreshStorage(){
 const sequence=++storageSequence;const storage=navigator.storage;
 $('bmStorageData').textContent='正在后台核对本地题库及备份后的变化…';
 const checks=await Promise.allSettled([root.PhysicsBankBackup.status(),storage?.estimate?storage.estimate():Promise.resolve(null),storage?.persisted?storage.persisted():Promise.resolve(null)]);
 if(sequence!==storageSequence)return;
 const [data,estimate,persisted]=checks.map(r=>r.status==='fulfilled'?r.value:null);
 $('bmStorageProtection').textContent=persisted===true?'持久化保护已启用。':persisted===false?'尚未获得持久化保护。':'当前浏览器无法查询持久化保护。';
 $('bmPersist').disabled=persisted===true||!storage?.persist;
 $('bmStorageUsage').textContent=estimate?'当前网站约使用 '+bytes(estimate.usage)+' / 可用配额 '+bytes(estimate.quota)+'（同源网站合计，包含其他工具，并非仅题库）。':'当前浏览器无法估算存储用量。';
 if(!data){$('bmStorageData').textContent='本地题库状态读取失败：'+(checks[0].reason?.message||'无法查询');return}
 let text='当前已写入浏览器：'+data.questionCount+' 道题、'+data.eventCount+' 条使用记录。';
 if(data.saved){text+='\n'+(data.saved.generatedAt?'上次备份生成时间：':'恢复的备份快照时间：')+new Date(data.saved.generatedAt||data.saved.snapshotAt).toLocaleString('zh-CN');const c=data.changes;
  if(c){text+='\n相对备份快照：新增 '+c.questions.added+' 道，修改 '+c.questions.modified+' 道，删除 '+c.questions.deleted+' 道；使用记录变化 '+(c.events.added+c.events.modified+c.events.deleted)+' 条；草稿、目录或管理记录变化 '+(c.settings.added+c.settings.modified+c.settings.deleted)+' 条。'}
 }else text+='\n还没有可核对的完整备份记录，请下载一份完整 ZIP。';
 $('bmStorageData').textContent=text;
}
async function protectStorage(){
 $('bmPersist').disabled=true;$('bmStorageProtection').textContent='正在请求浏览器持久化保护…';
 try{const accepted=await navigator.storage.persist();$('bmStorageProtection').textContent=accepted?'持久化保护已启用。清除网站数据仍会删除本地题库，请保留 ZIP 备份。':'浏览器未授予持久化保护，题库仍能正常使用，请定期备份。';$('bmPersist').disabled=accepted}
 catch(e){$('bmStorageProtection').textContent='请求失败：'+e.message;$('bmPersist').disabled=false}
}
function openAdd(){
 if(busy)return;prepared=[];summary();message('');$('bmAddTitle').textContent='添加题目';$('bmResult').innerHTML='';$('bmViewAdded').hidden=true;
 $('bankImportDialog').showModal();
}
function init(options){
 api=options;
 document.body.insertAdjacentHTML('beforeend',`<dialog id="bankImportDialog" class="bm-dialog" aria-labelledby="bmAddTitle"><div class="bm-head"><h2 id="bmAddTitle">添加题目</h2><button data-bm-close="bankImportDialog" type="button">关闭</button></div><div class="bm-actions"><label class="button primary">从文件导入<input id="fileInput" type="file" accept=".docx,.doc,.json,.zip" multiple hidden></label><button id="newQuestionBtn" type="button">粘贴单题</button></div><p class="hint">导入 Word 试卷或题库包；少量题目可粘贴题干、答案并添加图片。旧版二进制 DOC 请先另存为 DOCX。</p><div id="bmPreview"></div><div id="bmResult"></div><p id="bmImportStatus" class="bm-status" role="status" aria-live="polite"></p><div class="bm-actions"><button id="bmApply" class="primary" hidden>开始导入</button><button id="bmViewAdded" hidden>查看本次新增题目</button></div></dialog>
 <dialog id="bankManageDialog" class="bm-dialog" aria-labelledby="bmManageTitle"><div class="bm-head"><h2 id="bmManageTitle">备份与恢复</h2><button data-bm-close="bankManageDialog" type="button">关闭</button></div><div class="bm-actions"><button id="backupZipBtn" class="primary">下载完整备份（ZIP）</button><label class="button">恢复个人备份<input id="restoreInput" type="file" accept=".json,.zip" hidden></label></div><p class="hint">完整备份包含当前全部题目、图片、审核、草稿、修改历史和使用记录。下载文件后可在其他浏览器恢复。</p><section class="bm-record"><h3>本地保存与保护</h3><p id="bmStorageData" class="bm-status"></p><p id="bmStorageProtection"></p><p id="bmStorageUsage"></p><div class="bm-actions"><button id="bmPersist">申请持久化保护</button><button id="bmStorageRefresh">刷新保存状态</button><button id="bmShowBackup">查看备份进度</button></div><p class="hint">这里检查已写入题库的数据；编辑器中尚未保存的文字不计入。持久化保护可减少浏览器自动回收，清除网站数据或更换浏览器仍需用 ZIP 恢复。</p><details><summary>数据存放范围</summary><p class="hint">每个学年和年级使用独立本地数据库；题目、教师修改、审核、草稿和布置记录互不混用。旧共享题库会复制为“历史题库（待整理）”，原库保留不删除；请核对后再分别导入各年级题目。</p></details></section><h3>导入与更新记录</h3><p class="hint">记录保存在当前浏览器，并随完整ZIP备份导出。恢复备份后可以继续查看。</p><label>试卷名 <input type="search" id="bmPaperSearch" placeholder="输入试卷名或文件名" style="width:min(360px,80%);padding:8px"></label><p id="bmPaperSummary" role="status"></p><div id="bmHistory"></div></dialog>`);
 document.body.insertAdjacentHTML('beforeend',`<aside id="bmBackupPanel" class="bm-backup-panel" aria-label="完整备份进度" hidden><div class="bm-head"><button id="bmBackupToggle" aria-expanded="true">完整题库备份 · 展开 / 收起</button><button id="bmBackupDismiss" hidden aria-label="关闭备份提示">关闭</button></div><div id="bmBackupBody"><p id="bmBackupText" role="status" aria-live="polite"></p><progress id="bmBackupProgress" max="100" aria-label="备份处理进度"></progress><div class="bm-actions"><button id="bmBackupCancel">取消备份</button><a id="bmBackupSave" class="button primary" hidden>重新下载此备份</a></div><p class="hint">生成期间可以继续浏览和编辑。备份只包含开始读取时的快照，之后的修改将在保存状态中列出。</p></div></aside>`);
 $('bmBackupToggle').onclick=()=>{const body=$('bmBackupBody');body.hidden=!body.hidden;$('bmBackupToggle').setAttribute('aria-expanded',String(!body.hidden))};
 $('bmBackupDismiss').onclick=()=>{$('bmBackupPanel').hidden=true};
 $('bmBackupCancel').onclick=()=>root.PhysicsBankBackup.cancel();
 $('bmShowBackup').onclick=()=>{if(!backupBusy&&!lastBackup){$('bmStorageData').textContent+='\n暂无备份任务，请先下载完整备份。';return}$('bankManageDialog').close();$('bmBackupPanel').hidden=false;$('bmBackupBody').hidden=false;$('bmBackupToggle').setAttribute('aria-expanded','true')};
 $('bmStorageRefresh').onclick=refreshStorage;$('bmPersist').onclick=protectStorage;
 $('addQuestionsBtn').onclick=openAdd;
 $('bankManageBtn').onclick=async()=>{if(busy)return;$('bmHistory').textContent='正在读取记录…';$('bankManageDialog').showModal();refreshStorage();try{await refreshHistory()}catch(e){$('bmHistory').textContent='读取失败：'+e.message}};
 document.querySelectorAll('[data-bm-close]').forEach(b=>b.onclick=()=>{if(!busy)$(b.dataset.bmClose).close()});
 $('bankImportDialog').addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 $('bankImportDialog').addEventListener('close',event=>{if(!busy&&!event.currentTarget.open){prepared=[];summary();}});
 $('fileInput').onchange=e=>{const files=Array.from(e.target.files||[]);e.target.value='';choose(files)};
 $('restoreInput').onchange=e=>{const files=Array.from(e.target.files||[]);e.target.value='';if(!files.length)return;$('bankManageDialog').close();openAdd();choose(files,true)};
 $('newQuestionBtn').onclick=()=>{$('bankImportDialog').close();api.newQuestion()};
 $('backupZipBtn').onclick=()=>{$('bankManageDialog').close();startBackup().catch(()=>{})};
 $('bmPreview').onclick=removePendingFile;
 $('bmApply').onclick=execute;
 $('bmPaperSearch').oninput=filterHistory;
 $('bmHistory').onclick=async e=>{
  const paper=e.target.closest('[data-paper-import]');
  if(paper){paper.disabled=true;try{await downloadPaper(history.slice().reverse()[Number(paper.dataset.paperImport)],paper.hasAttribute('data-rebuild'))}catch(error){alert(error.message)}finally{paper.disabled=false}return;}
  const b=e.target.closest('[data-view-import]');if(!b)return;const r=history.slice().reverse()[Number(b.dataset.viewImport)];if(r){api.viewAdded(r);$('bankManageDialog').close()}};
 return {refreshHistory};
}
root.PhysicsBankManagement={init,backup:startBackup};
})(typeof window!=='undefined'?window:globalThis);
