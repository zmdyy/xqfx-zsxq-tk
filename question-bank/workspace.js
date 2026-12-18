/* 年级题库工作区：每个学年/年级使用独立 IndexedDB；旧共享库只复制归档，不迁移或删除。 */
(function(root){
'use strict';
const REGISTRY='PhysicsTrainingBankWorkspaceRegistry',LEGACY='PhysicsTrainingBankV1',PREFIX='PhysicsTrainingBankV1_',OWNER='bank_'+(root.crypto?.randomUUID?.()||Date.now()+'_'+Math.random().toString(16).slice(2));
const RECENT='xqfx:bank-last-workspace';
let active=null,activeRelease=null;
const $=id=>document.getElementById(id);
const valid=id=>{if(!/^[A-Za-z0-9_-]{1,80}$/.test(String(id||'')))throw Error('工作区编号无效');return String(id)};
const dbName=id=>PREFIX+valid(id);
function open(name,version=1,stores=['questions','events','settings']){
 return new Promise((resolve,reject)=>{const r=indexedDB.open(name,version);r.onupgradeneeded=()=>{for(const s of stores)if(!r.result.objectStoreNames.contains(s))r.result.createObjectStore(s,{keyPath:'id'})};r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();resolve(r.result)};r.onerror=()=>reject(r.error||Error('无法打开题库工作区'));r.onblocked=()=>reject(Error('题库数据库被其他页面占用，请关闭旧页面后重试'))});
}
function registry(){return open(REGISTRY,1,['workspaces'])}
async function list(){const db=await registry();try{return await new Promise((resolve,reject)=>{const r=db.transaction('workspaces').objectStore('workspaces').getAll();r.onsuccess=()=>resolve((r.result||[]).filter(meta=>!meta.removed).sort((a,b)=>String(b.updatedAt||b.createdAt).localeCompare(String(a.updatedAt||a.createdAt))));r.onerror=()=>reject(r.error)})}finally{db.close()}}
async function get(id){const db=await registry();try{return await new Promise((resolve,reject)=>{const r=db.transaction('workspaces').objectStore('workspaces').get(valid(id));r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error)})}finally{db.close()}}
async function createWorkspace(meta){const db=await registry();let duplicate=false;try{await new Promise((resolve,reject)=>{const tx=db.transaction('workspaces','readwrite'),store=tx.objectStore('workspaces'),all=store.getAll();all.onsuccess=()=>{if(all.result.some(x=>!x.removed&&!x.legacyArchive&&x.academicYear===meta.academicYear&&x.grade===meta.grade)){duplicate=true;tx.abort();return}store.add(meta)};all.onerror=()=>{try{tx.abort()}catch(_){}};tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(duplicate?Error('该学年和年级的题库已存在，请切换到现有工作区。'):tx.error||Error('创建题库工作区失败'))})}finally{db.close()}return meta}
async function putMeta(meta,add=false){const db=await registry();try{await new Promise((resolve,reject)=>{const tx=db.transaction('workspaces','readwrite');tx.objectStore('workspaces')[add?'add':'put'](meta);tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('保存工作区信息失败'))})}finally{db.close()}return meta}
function openExisting(name){
 return new Promise((resolve,reject)=>{
  let absent=false;
  const request=indexedDB.open(name);
  request.onupgradeneeded=()=>{absent=true;request.transaction.abort();};
  request.onerror=()=>absent?resolve(null):reject(request.error||Error('无法读取题库'));
  request.onsuccess=()=>{
   const db=request.result;
   db.onversionchange=()=>db.close();
   resolve(db);
  };
 });
}
async function readForPractice(id){
 let meta;
 if(id===undefined){
  const workspaces=await list();
  let recent;
  try{recent=root.localStorage.getItem(RECENT)}catch(_){}
  meta=workspaces.find(item=>item.id===recent)||workspaces[0];
 }else if(id!==null){
  meta=await get(id);
  if(!meta||meta.removed)throw Error('此推荐所用的题库已移除，请重新打开推荐窗口后生成。');
 }
 const result={id:meta?.id??null,name:meta?.name||'历史题库',questions:[],events:[]};
 const db=await openExisting(meta?dbName(meta.id):LEGACY);
 if(!db)return result;
 try{
  const stores=['questions','events'].filter(name=>db.objectStoreNames.contains(name));
  if(stores.length)await new Promise((resolve,reject)=>{
   const tx=db.transaction(stores,'readonly');
   for(const name of stores){
    const request=tx.objectStore(name).getAll();
    request.onsuccess=()=>{result[name]=request.result;};
   }
   tx.oncomplete=resolve;
   tx.onabort=tx.onerror=()=>reject(tx.error||Error('无法读取推荐题库'));
  });
  return result;
 }finally{db.close();}
}
let exportChannel;
function exportMessages(){
 if(!exportChannel&&root.BroadcastChannel)exportChannel=new root.BroadcastChannel('physics-bank-word-exports');
 return exportChannel;
}
function notifyExport(id=active?.id){
 exportMessages()?.postMessage(id??null);
 root.dispatchEvent(new CustomEvent('physics-bank-word-export',{detail:id??null}));
}
function watchExports(listener){
 exportMessages()?.addEventListener('message',event=>listener(event.data));
 root.addEventListener('physics-bank-word-export',event=>listener(event.detail));
}
async function writeExport(id,record){
 if(id!==null){const meta=await get(id);if(!meta||meta.removed)throw Error('记录所属题库已移除');}
 const db=await openExisting(id===null?LEGACY:dbName(id));
 if(!db)throw Error('无法打开记录所属题库');
 try{await new Promise((resolve,reject)=>{
  const tx=db.transaction('events','readwrite');tx.objectStore('events').put(record);
  tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('导出记录写入失败'));
 });}finally{db.close();}
 notifyExport(id);
}
async function migrateLegacy(){
 let old=await openExisting(LEGACY).catch(()=>null);if(!old)return null;
 try{
  const prior=await get('legacy-archive');if(prior?.removed)return null;if(prior?.ready)return prior;
  const stores=Array.from(old.objectStoreNames);if(!stores.includes('questions'))return null;
  const rows={};await new Promise((resolve,reject)=>{const tx=old.transaction(stores,'readonly');stores.forEach(name=>{const r=tx.objectStore(name).getAll();r.onsuccess=()=>rows[name]=r.result||[]});tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('读取旧题库失败'))});
  const target=await open(dbName('legacy-archive'),1,stores);
  try{await new Promise((resolve,reject)=>{const tx=target.transaction(stores,'readwrite');stores.forEach(name=>(rows[name]||[]).forEach(row=>tx.objectStore(name).put(row)));tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error||Error('复制旧题库失败'))})}finally{target.close()}
  return await putMeta({id:'legacy-archive',name:'历史题库（待整理）',grade:'待整理',legacyArchive:true,ready:true,createdAt:new Date().toISOString(),description:'从旧版共享题库复制；原数据库保持不变。'},true).catch(async e=>{const raced=await get('legacy-archive');if(raced)return raced;throw e});
 }finally{old.close()}
}
async function acquire(id){
 const key='physics-bank-workspace:'+id;
 if(root.navigator?.locks?.request){
  try{
   const lease=await new Promise(resolve=>{
    const request=root.navigator.locks.request(key,{mode:'exclusive',ifAvailable:true},lock=>{
     if(!lock){resolve(false);return;}
     return new Promise(release=>resolve(release));
    });
    request.catch(()=>resolve(null));
   });
   if(lease!==null)return lease;
  }catch(_){}
 }
 const storageKey='xqfx:bank-lock:'+id;
 const read=()=>JSON.parse(localStorage.getItem(storageKey)||'null');
 const write=()=>localStorage.setItem(storageKey,JSON.stringify({owner:OWNER,expiresAt:Date.now()+120000}));
 try{
  const old=read();
  if(old&&old.expiresAt>Date.now()&&old.owner!==OWNER)return false;
  write();
  if(read()?.owner!==OWNER)return false;
  const timer=setInterval(()=>{try{if(read()?.owner===OWNER)write();else clearInterval(timer)}catch(_){clearInterval(timer)}},20000);
  return ()=>{clearInterval(timer);try{if(read()?.owner===OWNER)localStorage.removeItem(storageKey)}catch(_){}};
 }catch(_){throw Error('浏览器无法提供可靠的题库编辑锁，请通过 HTTPS/localhost 打开并允许本站使用本地存储')}
}
root.addEventListener('pagehide',()=>activeRelease?.());
root.addEventListener('pageshow',event=>{if(event.persisted&&active)location.reload()});
function url(id){
 const u=new URL(location.href);
 if(id)u.searchParams.set('workspace',id);else u.searchParams.delete('workspace');
 return u.href;
}
async function openWorkspace(id,readOnly){
 const release=readOnly?null:await acquire(id);
 if(!readOnly&&!release)throw Error('这个题库已在另一个页面打开，请先关闭另一个页面。');
 try{
  const meta=await get(id);
  if(!meta||meta.removed){release?.();return null;}
  active=meta;activeRelease=release;
  if(!readOnly)try{root.localStorage.setItem(RECENT,meta.id)}catch(_){}
  addToolbar(meta);
  decorateLinks();
  return {id,dbName:dbName(id),meta};
 }catch(error){release?.();throw error;}
}
async function renameWorkspace(id,name){
 const db=await registry();let updated;
 try{
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('workspaces','readwrite'),store=tx.objectStore('workspaces'),request=store.get(id);
   request.onsuccess=()=>{
    const meta=request.result;
    if(meta&&!meta.removed){updated={...meta,name,updatedAt:new Date().toISOString()};store.put(updated);}
   };
   tx.oncomplete=resolve;
   tx.onabort=()=>reject(tx.error||Error('重命名失败'));
  });
 }finally{db.close();}
 if(!updated)throw Error('题库已移除，请关闭管理窗口后重试。');
 if(active?.id===id){
  // The app and its backup handler share this metadata object.
  Object.assign(active,updated);
  updateToolbarLabel();
 }
}
async function removeWorkspace(id,onBlocked){
 const removingActive=active?.id===id;
 const alreadyLocked=removingActive&&activeRelease;
 const release=alreadyLocked||await acquire(id);
 if(!release)throw Error('该题库正在另一个页面使用，请关闭该页面后再移除。');
 try{
  const meta=await get(id);
  if(!meta||meta.removed)return;
  // Keep the removed ID so a stale link or legacy migration cannot recreate this database.
  await putMeta({id,removed:true});
  try{
   await new Promise((resolve,reject)=>{
    const request=indexedDB.deleteDatabase(dbName(id));
    request.onsuccess=resolve;
    request.onerror=()=>reject(request.error||Error('移除题库失败'));
    request.onblocked=onBlocked;
   });
  }catch(error){await putMeta(meta);throw error;}
 }finally{if(!alreadyLocked)release();}
}
function style(){if($('bankWorkspaceStyle'))return;const s=document.createElement('style');s.id='bankWorkspaceStyle';s.textContent='dialog.bank-ws-panel::backdrop{background:rgba(15,28,42,.58)}.bank-ws-panel{box-sizing:border-box;width:min(760px,calc(100vw - 32px));max-height:90vh;border:0;overflow:auto;background:#fff;border-radius:16px;padding:24px;box-shadow:0 18px 60px #0003;color:#1e293b}.bank-ws-panel h2{margin:0 0 8px}.bank-ws-panel p{color:#64748b;line-height:1.6}.bank-ws-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:18px 0}.bank-ws-card{border:1px solid #dbe3ec;border-radius:10px;padding:14px}.bank-ws-card strong,.bank-ws-card small{display:block}.bank-ws-card small{color:#64748b;margin:6px 0 12px}.bank-ws-panel button{border:1px solid #cbd5e1;border-radius:8px;background:#fff;padding:9px 13px;cursor:pointer}.bank-ws-actions{display:flex;flex-wrap:wrap;gap:8px}.bank-ws-footer{margin-top:16px;justify-content:flex-end}.bank-ws-panel button.danger{border-color:#d8a8ad;color:#922d38}.bank-ws-panel button:disabled{opacity:.6;cursor:wait}.bank-ws-panel .bank-ws-status{color:#922d38}.bank-ws-panel .bank-ws-status:empty{display:none}.bank-ws-panel button.primary{background:#1c3d5c;color:white;border-color:#1c3d5c}.bank-ws-form{display:grid;grid-template-columns:1fr 1fr;gap:10px}.bank-ws-form label{display:grid;gap:5px}.bank-ws-form input,.bank-ws-form select{padding:9px;border:1px solid #cbd5e1;border-radius:8px;min-width:0}.bank-ws-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 12px;margin:0 0 12px;border:1px solid #dbe3ec;border-radius:9px;background:#f8fafc}.bank-ws-toolbar strong{margin-right:auto}@media(max-width:560px){.bank-ws-form{grid-template-columns:1fr}}';document.head.appendChild(s)}
function element(tag,text,className){
 const node=document.createElement(tag);
 if(text)node.textContent=text;
 if(className)node.className=className;
 return node;
}
function button(text,action,className){
 const node=element('button',text,className);
 node.type='button';
 node.onclick=action;
 return node;
}
function panel(title,description){
 style();
 const box=element('dialog','','bank-ws-panel');
 const heading=element('h2',title);
 heading.id='bank-ws-title-'+(crypto.randomUUID?.()||Math.random().toString(16).slice(2));
 box.setAttribute('aria-labelledby',heading.id);
 box.append(heading,element('p',description));
 box.addEventListener('close',()=>box.remove(),{once:true});
 document.body.append(box);
 return box;
}
function actions(box,...buttons){
 const row=element('div','','bank-ws-actions bank-ws-footer');
 row.append(...buttons);
 box.append(row);
}
function updateToolbarLabel(){
 const label=$('bankWorkspaceLabel');
 if(label)label.textContent='当前题库：'+active.name+' · '+([active.academicYear,active.grade].filter(Boolean).join(' / ')||'历史归档');
}
function addToolbar(){
 const host=$('questionBankHome')||document.querySelector('.dashboard-page');
 if(!host||$('bankWorkspaceToolbar'))return;
 const bar=element('div','','bank-ws-toolbar');
 bar.id='bankWorkspaceToolbar';
 const label=element('strong');label.id='bankWorkspaceLabel';
 bar.append(label,
  button('切换工作区',()=>location.assign(url())),
  button('题库管理',()=>manageDialog()),
  button('新建年级题库',createDialog));
 host.prepend(bar);
 updateToolbarLabel();
}
function createDialog(){
 const box=panel('新建年级题库','每个学年和年级分别保存题目与使用记录。');
 const form=element('div','','bank-ws-form');
 form.innerHTML='<label>学年<input id="bwy" placeholder="例如：2026—2027" value="2026—2027"></label><label>年级<select id="bwg"><option>七年级</option><option selected>八年级</option><option>九年级</option></select></label><label style="grid-column:1/-1">名称（可选）<input id="bwn" placeholder="默认按学年和年级生成"></label>';
 const status=element('p','','bank-ws-status');status.setAttribute('role','status');
 const cancel=button('取消',()=>box.close());
 const submit=button('创建并进入',async()=>{
  const year=$('bwy').value.trim(),grade=$('bwg').value,name=$('bwn').value.trim();
  if(!year){status.textContent='请填写学年。';$('bwy').focus();return;}
  submit.disabled=cancel.disabled=true;
  try{
   const id='ws_'+(crypto.randomUUID?.()||Date.now()+'_'+Math.random().toString(16).slice(2));
   await createWorkspace({id,academicYear:year,grade,name:name||year+' · '+grade,createdAt:new Date().toISOString()});
   location.assign(url(id));
  }catch(error){status.textContent=error.message;submit.disabled=cancel.disabled=false;}
 },'primary');
 box.addEventListener('cancel',event=>{if(submit.disabled)event.preventDefault()});
 box.append(form,status);
 actions(box,cancel,submit);
 box.showModal();
}
function editWorkspace(meta,removing,onChange,confirmed=false){
 const title=removing?(confirmed?'再次确认移除题库':'移除题库'):'重命名题库';
 const box=panel(title,removing
  ?'将永久删除「'+meta.name+'」中的题目、审核、草稿和使用记录。'+(meta.id===active?.id?'完成后将返回题库选择页。':'')+(confirmed?'永久移除后，无法在此撤销。':'')
  :'为「'+meta.name+'」设置新的显示名称。');
 const field=element('input');
 if(!removing){
  const label=element('label','题库名称');
  field.value=meta.name;
  label.append(field);
  const form=element('div','','bank-ws-form');
  form.append(label);box.append(form);
 }
 const status=element('p','','bank-ws-status');status.setAttribute('role','status');
 const cancel=button('取消',()=>box.close());
 const submit=button(removing?(confirmed?'永久移除':'继续'):'保存名称',async()=>{
  if(removing&&!confirmed){
   box.close();
   editWorkspace(meta,true,onChange,true);
   return;
  }
  const name=field.value.trim();
  if(!removing&&!name){status.textContent='请填写题库名称。';field.focus();return;}
  submit.disabled=cancel.disabled=true;
  try{
   if(removing){
    status.textContent='正在移除题库…';
    await removeWorkspace(meta.id,()=>{status.textContent='请关闭仍在访问这个题库的其他页面，等待移除完成。';});
    if(active?.id===meta.id){location.replace(url());return;}
   }else await renameWorkspace(meta.id,name);
   box.close();
   await onChange();
  }catch(error){status.textContent=error.message;submit.disabled=cancel.disabled=false;}
 },confirmed?'danger':'primary');
 box.addEventListener('cancel',event=>{if(submit.disabled)event.preventDefault()});
 box.append(status);
 actions(box,cancel,submit);
 box.showModal();
 if(removing)cancel.focus();else{field.focus();field.select();}
}
async function renderCards(listBox,controls){
 const items=await list();
 listBox.replaceChildren();
 if(!items.length){listBox.append(element('p','尚无题库工作区。'));return;}
 for(const meta of items){
  const card=element('div','','bank-ws-card');
  const title=element('strong',meta.name);
  const details=meta.legacyArchive?'旧版共享题库副本 · 待人工整理':[meta.academicYear,meta.grade].filter(Boolean).join(' · ');
  const row=element('div','','bank-ws-actions');
  row.append(...controls(meta));
  card.append(title,element('small',details+(active?.id===meta.id?' · 当前题库':'')),row);
  listBox.append(card);
 }
}
function manageDialog(onChange){
 const box=panel('题库管理','在这里重命名或移除年级题库。');
 const listBox=element('div','','bank-ws-list');
 const status=element('p','','bank-ws-status');status.setAttribute('role','status');
 const draw=async()=>{
  try{await renderCards(listBox,meta=>[
   button('重命名',()=>editWorkspace(meta,false,refresh)),
   button('移除',()=>editWorkspace(meta,true,refresh),'danger')
  ]);}catch(error){status.textContent=error.message;}
 };
 const refresh=async()=>{await draw();if(onChange)await onChange();};
 box.append(listBox,status);
 actions(box,button('关闭',()=>box.close()));
 box.showModal();
 void draw();
}
async function chooser(readOnly){
 const box=panel('选择题库工作区','每个学年、年级分别保存题目、教师修改、审核、草稿和使用记录。');
 const listBox=element('div','','bank-ws-list');
 const status=element('p','','bank-ws-status');status.setAttribute('role','status');
 let selected;
 const result=new Promise(resolve=>{selected=resolve;});
 let opening=false;
 const draw=()=>renderCards(listBox,meta=>[button('进入题库',async()=>{
  if(opening)return;
  opening=true;
  try{
   const workspace=await openWorkspace(meta.id,readOnly);
   if(!workspace){await draw();status.textContent='这个题库已移除，请选择其他题库。';return;}
   history.replaceState(history.state,'',url(meta.id));
   box.close();
   selected(workspace);
  }catch(error){status.textContent=error.message;}
  finally{opening=false;}
 },'primary')]);
 box.append(listBox,status);
 actions(box,button('返回学情分析',()=>location.assign('../index.html')),
  button('题库管理',()=>manageDialog(draw)),
  button('新建学年／年级题库',createDialog,'primary'));
 box.addEventListener('cancel',event=>event.preventDefault());
 await draw();
 box.showModal();
 return result;
}
async function resolve({readOnly=false}={}){
 const id=new URLSearchParams(location.search).get('workspace');
 if(id&&/^[A-Za-z0-9_-]{1,80}$/.test(id)){
  const meta=await get(id);
  if(meta&&!meta.removed){
   const workspace=await openWorkspace(id,readOnly);
   if(workspace)return workspace;
  }
 }
 await migrateLegacy();
 return chooser(readOnly);
}
function current(){if(!active)throw Error('尚未选择题库工作区');return{id:active.id,dbName:dbName(active.id),meta:active}}
function decorateLinks(){document.querySelectorAll('a[href]').forEach(a=>{try{const u=new URL(a.href,location.href);if(u.origin===location.origin&&u.pathname.includes('/question-bank/')&&/dashboard\.html|index\.html/.test(u.pathname)&&!u.searchParams.has('workspace'))u.searchParams.set('workspace',active?.id||'');if(u.searchParams.get('workspace')==='')u.searchParams.delete('workspace');a.href=u.href}catch(_){}})}
// Only an explicit teacher action may promote a task-local variant.
async function approveVariant(id,question){
 if(!question?.adaptation||!/^adapt-[a-z0-9]+$/.test(question.id)||!question.stem||!question.answer)throw Error('改编题不完整');
 const release=await acquire(id??'legacy');
 if(!release)throw Error('请先关闭正在编辑的题库页面，再确认入库。');
 let db;
 try{
  const meta=id===null?null:await get(id);
  if(id!==null&&(!meta||meta.removed))throw Error('本任务的题库已移除');
  db=await openExisting(meta?dbName(meta.id):LEGACY);
  if(!db||!db.objectStoreNames.contains('questions'))throw Error('请先创建并打开题库，再确认入库。');
  const now=new Date().toISOString();
  const row={...question,createdAt:now,updatedAt:now,review:'approved'};
  await new Promise((resolve,reject)=>{
   const tx=db.transaction('questions','readwrite');
   tx.objectStore('questions').add(row);
   tx.oncomplete=resolve;
   tx.onabort=()=>reject(Error(tx.error?.name==='ConstraintError'?'同编号题目已存在，未覆盖。':'题库写入失败，原练习已保留。'));
  });
  return row;
 }finally{db?.close();release();}
}
root.PhysicsBankWorkspace={approveVariant,resolve,current,list,get,dbName,decorateLinks,readForPractice,writeExport,notifyExport,watchExports};
})(window);
