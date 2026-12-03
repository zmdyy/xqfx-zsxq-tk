/* Local file-backed snapshots keep question images out of aggregate worker memory. */
'use strict';
importScripts('./vendor/zip-core-2.25.1.min.js','bank-package.js?v=stream-backup');
const stores=['questions','events','settings'];
const internal=new Set(['bankLastBackupV1','bankBackupSnapshotV1']);
const encoder=new TextEncoder(),decoder=new TextDecoder();
const progress=detail=>postMessage({type:'progress',...detail});
function open(name){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(name);
  request.onupgradeneeded=()=>{request.transaction.abort();reject(Error('题库尚未建立，请刷新页面后重试。'))};
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>resolve(request.result);
 });
}
function scan(db,visit){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(stores,'readonly'),counts={};let failure,index=0;
  tx.oncomplete=()=>resolve(counts);
  tx.onabort=()=>reject(failure||tx.error||Error('读取题库快照失败。'));
  function next(){
   if(index===stores.length)return;
   const name=stores[index++],request=tx.objectStore(name).openCursor();
   counts[name]=0;
   request.onsuccess=()=>{
    const cursor=request.result;
    if(!cursor){next();return}
    try{
     if(visit(name,cursor.value)!==false)counts[name]++;
     cursor.continue();
    }catch(error){failure=error;tx.abort()}
   };
  }
  next();
 });
}
function canonical(row){
 return JSON.stringify(row,(key,value)=>{
  if(key==='baseFingerprint')return PhysicsBankPackage.normalizeFingerprint(value);
  if(value&&typeof value==='object'&&!Array.isArray(value))return Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]]));
  return value;
 });
}
function emptyBaseline(){return Object.fromEntries(stores.map(name=>[name,[]]))}
function diff(before=[],after=[]){
 const old=new Map(before),current=new Map(after);
 return {added:after.filter(([id])=>!old.has(id)).length,modified:after.filter(([id,h])=>old.has(id)&&old.get(id)!==h).length,deleted:before.filter(([id])=>!current.has(id)).length};
}
async function status(db){
 const details=await new Promise((resolve,reject)=>{
  const tx=db.transaction(stores,'readonly'),settings=tx.objectStore('settings');
  const questions=tx.objectStore('questions').count(),events=tx.objectStore('events').count();
  const last=settings.get('bankLastBackupV1'),restored=settings.get('bankBackupSnapshotV1');
  tx.oncomplete=()=>resolve({questionCount:questions.result,eventCount:events.result,saved:last.result?.value||restored.result?.value});
  tx.onabort=()=>reject(tx.error);
 });
 const {saved}=details;let changes=null;
 if(saved?.baseline){
  const current=emptyBaseline();
  const counts=await scan(db,(name,row)=>{
   if(name==='settings'&&internal.has(row.id))return false;
   current[name].push([row.id,PhysicsBankPackage.digestText(canonical(row))]);
  });
  details.questionCount=counts.questions;details.eventCount=counts.events;
  changes=Object.fromEntries(stores.map(name=>[name,diff(saved.baseline[name],current[name])]));
 }
 return {...details,saved:saved?{generatedAt:saved.generatedAt,snapshotAt:saved.snapshotAt}:null,changes};
}
function write(file,bytes,at){
 if(file.write(bytes,{at})!==bytes.length)throw Error('备份临时文件未能完整写入，请检查剩余存储空间。');
 return at+bytes.length;
}
function read(file,bytes,at){
 if(file.read(bytes,{at})!==bytes.length)throw Error('备份临时文件读取不完整。');
 return at+bytes.length;
}
async function backup(db,folder,request){
 const capture=await folder.getFileHandle('snapshot',{create:true});
 if(!capture.createSyncAccessHandle)throw new DOMException('浏览器不支持临时文件。','NotSupportedError');
 const snapshot=await capture.createSyncAccessHandle();
 const snapshotAt=new Date().toISOString(),frame=new Uint8Array(4),size=new DataView(frame.buffer);
 let offset=0,last=0,visited=0,archiveFile,archiveAccess;
 function report(detail,force=false){
  const now=Date.now();
  if(force||now-last>80){last=now;progress(detail)}
 }
 try{
  const counts=await scan(db,(name,row)=>{
   if(name==='settings'&&internal.has(row.id))return false;
   const bytes=encoder.encode(JSON.stringify(row));
   size.setUint32(0,bytes.length,true);
   offset=write(snapshot,frame,offset);offset=write(snapshot,bytes,offset);
   report({stage:'read',read:++visited,total:null});
  });
  report({stage:'read',read:visited,total:visited},true);
  const total=visited;
  offset=0;visited=0;
  report({stage:'check',read:0,total},true);
  archiveFile=await folder.getFileHandle('backup.zip',{create:true});
  archiveAccess=await archiveFile.createSyncAccessHandle();
  let archiveOffset=0;
  const archive=new zip.ZipWriter(new WritableStream({write(bytes){archiveOffset=write(archiveAccess,bytes,archiveOffset)}}),{useWebWorkers:false});
  const add=(ref,bytes,level)=>archive.add(ref,new zip.Uint8ArrayReader(bytes),{level});
  const codec=PhysicsBankPackage;
  const packer=codec.resourcePacker((ref,bytes)=>add(ref,bytes,0));
  const baseline=emptyBaseline(),bank={format:codec.FORMAT,exportedAt:snapshotAt,questions:[],events:[],settings:[],meta:{}};

  for(const name of stores){
   for(let i=0;i<counts[name];i++){
    offset=read(snapshot,frame,offset);
    const bytes=new Uint8Array(size.getUint32(0,true));
    offset=read(snapshot,bytes,offset);
    const row=JSON.parse(decoder.decode(bytes));
    codec.validate({questions:[],[name]:[row]},'backup');
    codec.validateImages(row);
    const fingerprint=await codec.sha(encoder.encode(canonical(row)));
    // Detach short strings from the input JSON. A sliced image prefix can
    // otherwise keep the entire original base64 row alive until ZIP closes.
    const packed=JSON.parse(JSON.stringify(await packer.pack(row)));
    baseline[name].push([packed.id,fingerprint]);
    bank[name].push(packed);
    if(name==='settings'&&row.id==='meta')bank.meta=packed.value||{};
    report({stage:'prepare',visited:++visited,total,resources:packer.resourceCount});
   }
  }
  bank.settings.push({id:'bankBackupSnapshotV1',value:{snapshotAt,baseline}});
  if(request.extra)bank.diagramRepairBatch=await packer.pack(request.extra);
  if(request.workspaceInfo)bank.workspaceInfo=await packer.pack(request.workspaceInfo);
  codec.validate(bank,'backup');
  report({stage:'compress',percent:0},true);
  const bytes=encoder.encode(JSON.stringify(bank));
  const manifest=await codec.makeManifest(bytes,packer.resources,'backup',snapshotAt);
  await add('bank.json',bytes,1);
  await add('manifest.json',encoder.encode(JSON.stringify(manifest)),1);
  await archive.close();
  archiveAccess.flush();
  report({stage:'compress',percent:100},true);
  return {resourceCount:packer.resourceCount,questionCount:counts.questions,record:{snapshotAt,generatedAt:new Date().toISOString(),baseline}};
 }finally{
  archiveAccess?.close();
  snapshot.close();
  await folder.removeEntry('snapshot').catch(()=>{});
 }
}
onmessage=async({data:request})=>{
 try{
  const db=await open(request.dbName);let result;
  try{
   if(request.action==='status')result=await status(db);
   else if(request.action==='backup'){
    if(!navigator.storage?.getDirectory)throw Error('当前浏览器不支持低内存备份，请用新版 Chrome 或 Edge。');
    const root=await navigator.storage.getDirectory(),cache=await root.getDirectoryHandle('physics-bank-backups',{create:true});
    const folder=await cache.getDirectoryHandle(request.tempName,{create:true});
    result=await backup(db,folder,request);
    const output=await folder.getFileHandle('backup.zip');
    result.blob=await output.getFile();
   }else throw Error('未知后台操作');
  }finally{db.close()}
  postMessage({type:'done',result});
 }catch(error){
  const message=error.name==='QuotaExceededError'?'浏览器可用的临时存储不足，请释放空间后重试。':
    error.name==='NotSupportedError'?'当前浏览器无法创建备份临时文件，请用新版 Chrome 或 Edge。':error.message||String(error);
  postMessage({type:'error',message});
 }
};
