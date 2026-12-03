/* Shared background job and local ZIP download lifecycle. */
(function(root){
'use strict';
const workerURL=new URL('bank-backup-worker.js?v=stream-backup',document.currentScript.src).href;
const folderName='physics-bank-backups',lockName=id=>folderName+'/'+id;
let api,job=null,download=null,statusWorker=null;
async function backupFolder(){return (await navigator.storage.getDirectory()).getDirectoryHandle(folderName)}
function holdFile(id){
 if(!navigator.locks)return {ready:Promise.resolve(),release:()=>{}};
 let release;
 const hold=new Promise(resolve=>{release=resolve});
 const ready=new Promise((resolve,reject)=>{
  navigator.locks.request(lockName(id),()=>{resolve();return hold}).catch(reject);
 });
 return {ready,release};
}
async function removeTemp(id){
 try{
  const folder=await backupFolder();
  await folder.removeEntry(id,{recursive:true});
 }catch(e){
  // A stopped worker may not have released its file handle yet. An idle job
  // is removed again the next time a backup starts.
 }
}
async function removeAbandoned(){
 if(!navigator.locks||!navigator.storage?.getDirectory)return;
 try{
  const folder=await backupFolder();
  for await(const [id,handle] of folder.entries()){
   if(handle.kind!=='directory'||!/^[a-f0-9-]{36}$/.test(id))continue;
   await navigator.locks.request(lockName(id),{ifAvailable:true},async lock=>{
    if(lock)await folder.removeEntry(id,{recursive:true}).catch(()=>{});
   });
  }
 }catch(e){}
}
async function releaseDownload(item){
 if(!item)return;
 URL.revokeObjectURL(item.url);
 await removeTemp(item.id);
 item.lease.release();
}
function run(action,onProgress,extra,workspaceInfo,tempName,ready=Promise.resolve()){
 if(!root.Worker)throw Error('当前浏览器不支持后台备份，请使用新版浏览器。');
 let worker,rejectJob,canceled=false;
 const promise=new Promise((resolve,reject)=>{
  rejectJob=reject;
  ready.then(()=>{
   if(canceled)return;
   worker=new Worker(workerURL);
   worker.onmessage=({data:m})=>{
    if(m.type==='progress'){onProgress?.(m);return}
    worker.terminate();
    if(m.type==='error')reject(Error(m.message));else resolve(m.result);
   };
   worker.onerror=e=>{e.preventDefault();worker.terminate();reject(Error('后台模块加载或运行失败，请刷新后重试。'))};
   worker.postMessage({action,dbName:api.dbName,extra,workspaceInfo,tempName});
  }).catch(reject);
 });
 return {promise,cancel:()=>{canceled=true;worker?.terminate();rejectJob(new DOMException('备份已取消','AbortError'))}};
}
function init(options){api=options}
async function backup({onProgress,extra,fileName}={}){
 if(job)throw Error('已有完整备份正在生成，请查看进度或先取消。');
 if(!root.Worker||!navigator.storage?.getDirectory)throw Error('当前浏览器不支持低内存备份，请用新版 Chrome 或 Edge。');
 statusWorker?.cancel();
 const id=crypto.randomUUID(),lease=holdFile(id);
 const active=run('backup',onProgress,extra,api.workspaceInfo,id,lease.ready.then(removeAbandoned));
 job=active;
 onProgress?.({stage:'starting'});
 let saved=false;
 try{
  const result=await active.promise;active.finalizing=true;onProgress?.({stage:'finishing'});
  let warning='';try{await api.setSetting('bankLastBackupV1',result.record)}catch(e){warning='备份文件已生成，但生成记录未保存：'+e.message}
  const url=URL.createObjectURL(result.blob);
  const date=new Date(result.record?.generatedAt||Date.now()),pad=n=>String(n).padStart(2,'0');
  const stamp=date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())+'_'+pad(date.getHours())+'-'+pad(date.getMinutes());
  const name=fileName||'私人题库完整备份_'+stamp+'.zip';
  const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
  const previous=download;download={id,lease,url};saved=true;void releaseDownload(previous);
  return {...result,url,fileName:name,warning};
 }finally{
  if(job===active)job=null;
  if(!saved){await removeTemp(id);lease.release()}
 }
}
function cancel(){if(job&&!job.finalizing)job.cancel()}
async function status(){
 if(job)await job.promise.catch(()=>{});
 statusWorker?.cancel();
 const active=run('status');statusWorker=active;
 try{return await active.promise}finally{if(statusWorker===active)statusWorker=null}
}
root.addEventListener('pagehide',()=>{cancel();statusWorker?.cancel();void releaseDownload(download);download=null});
root.PhysicsBankBackup={init,backup,cancel,status,get busy(){return !!job}};
})(window);
