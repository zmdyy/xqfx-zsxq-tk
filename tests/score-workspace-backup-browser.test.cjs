'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright');
const JSZip=require('../jszip.min.js');

const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 const file=path.resolve(root,'.'+decodeURIComponent(url.pathname)+(url.pathname.endsWith('/')?'index.html':''));
 if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
 fs.readFile(file,(error,data)=>{
  if(error)return res.writeHead(404).end();
  const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json'};
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
  res.end(data);
 });
});

async function sourceZip(){
 const sourceWorkspaceId='source-grade-9';
 const batch={id:'imported',label:'九年级月考',combinedStudentData:[{name:'九年级样本',class:'01',subjects:{}}],allSubjectHeaders:['物理']};
 const previousPath=encodeURIComponent('/xqks-s/')+':';
 const data={
  format:'ScoreFullBackup',version:2,createdAt:'2026-11-29T00:00:00Z',source:'/xqks-s/',
  sourceWorkspaceId,workspaceMeta:{name:'九年级数据',grade:'九年级',academicYear:'2026—2027'},
  batches:[batch],workspace:{currentBatchId:batch.id,batchName:batch.label,uploadedFilesData:{},uploadedPdfs:[],combinedStudentData:batch.combinedStudentData,allSubjectHeaders:batch.allSubjectHeaders},
  databases:[{name:'ScoreAnalysisDB_'+sourceWorkspaceId,version:1,stores:[
   {name:'batches',keyPath:'key',autoIncrement:false,indexes:[],rows:[
    {key:previousPath+'seating_classes_v3',value:{key:previousPath+'seating_classes_v3',value:['01班']}}
   ]}
  ]}],local:{['xqks:'+sourceWorkspaceId+':'+previousPath+'seating_last_class_v3']:'01班'}
 };
 const zip=new JSZip(),json=JSON.stringify(data);
 zip.file('data.json',json);
 zip.file('manifest.json',JSON.stringify({format:data.format,version:data.version,sha256:createHash('sha256').update(json).digest('hex')}));
 return zip.generateAsync({type:'nodebuffer'});
}


async function confirmRemoval(page){
 await page.getByRole('dialog',{name:'移除工作区',exact:true}).getByRole('button',{name:'继续',exact:true}).click();
 await page.getByRole('dialog',{name:'再次确认移除工作区',exact:true}).getByRole('button',{name:'永久移除',exact:true}).click();
}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const context=await browser.newContext(),page=await context.newPage(),other=await context.newPage();
  const base='http://127.0.0.1:'+server.address().port+'/';
  const ready=async tab=>assert.equal(await tab.evaluate(()=>dataStartupPromise),true);
  await page.route(base+'workspace-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await page.goto(base+'workspace-fixture');
  await page.evaluate(()=>new Promise((resolve,reject)=>{
   const open=indexedDB.open('ScoreAnalysisDB',1);
   open.onupgradeneeded=()=>open.result.createObjectStore('batches',{keyPath:'key'});
   open.onsuccess=()=>{
    const db=open.result,tx=db.transaction('batches','readwrite');
    tx.objectStore('batches').put({key:'scoreBatches',value:JSON.stringify([{id:'legacy',label:'旧版批次',combinedStudentData:[]}])});
    tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);
   };
   open.onerror=()=>reject(open.error);
  }));
  await page.goto(base);
  await ready(page);
  assert.equal(await page.locator('#workspacePicker').innerText(),'历史数据(待整理)');
  assert.deepEqual(await page.evaluate(()=>DataPool.batches.map(b=>b.id)),['legacy']);
  await page.goto(base+'?workspace=eighth');
  await ready(page);
  assert.deepEqual(await page.evaluate(()=>DataPool.batches),[]);
  await page.evaluate(async()=>{
   DataPool.batches=[{id:'existing',label:'八年级月考',combinedStudentData:[],allSubjectHeaders:[]}];
   DataPool.currentBatchId='existing';
   await persistBatches();
   updateBatchInfoBars();
   await AppCore.storage.write('seating_classes_v3',['08班']);
   AppCore.storage.workspaceLocalSet('seating_last_class_v3','08班');
  });
  await other.goto(base+'?workspace=ninth');
  await ready(other);
  assert.deepEqual(await other.evaluate(()=>DataPool.batches),[]);
  assert.equal(await other.evaluate(()=>seatingStore.lastClass()||null),null);
  await other.evaluate(async()=>{
   DataPool.batches=[{id:'separate',label:'另一个工作区',combinedStudentData:[]}];
   await persistBatches();
  });
  const duplicate=await context.newPage();
  await duplicate.goto(base+'?workspace=eighth');
  await duplicate.waitForSelector('.workspace-lock-note');
  await duplicate.close();
  assert.match(await page.locator('#scoreToolsRow a').getAttribute('href'),/scoreWorkspace=eighth/);
  assert.match(await page.locator('#scoreToolsRow a').getAttribute('href'),/scoreBatch=existing/);

  await page.locator('.system-backup-tools input').setInputFiles({
   name:'xqks-s.zip',mimeType:'application/zip',buffer:await sourceZip()
  });
  await page.locator('#modalMessage').waitFor({state:'visible'});
  assert.match(await page.locator('#modalMessage').innerText(),/九年级数据（恢复）/);
  await Promise.all([page.waitForURL(url=>url.searchParams.get('workspace')?.startsWith('ws_')),page.click('#modalConfirmBtn')]);
  await ready(page);
  assert.deepEqual(await page.evaluate(()=>DataPool.batches.map(b=>b.id)),['imported']);
  assert.deepEqual(await page.evaluate(()=>seatingStore.classes()),['01班']);
  assert.equal(await page.evaluate(()=>seatingStore.lastClass()),'01班');
  assert.deepEqual(await other.evaluate(()=>DataPool.batches.map(b=>b.id)),['separate']);

  await page.goto(base+'?workspace=eighth');
  await ready(page);
  assert.deepEqual(await page.evaluate(()=>DataPool.batches.map(b=>b.id)),['existing']);
  assert.deepEqual(await page.evaluate(()=>seatingStore.classes()),['08班']);
  assert.equal(await page.evaluate(()=>seatingStore.lastClass()),'08班');
  const restored = (await page.evaluate(()=>AppCore.workspaces.list())).find(ws=>ws.restoredFromBackup);
  const bank=await context.newPage();
  await bank.goto(base+'question-bank/?scoreWorkspace='+encodeURIComponent(restored.id));
  await bank.getByRole('button',{name:'新建学年／年级题库'}).click();
  await bank.fill('#bwy','2026—2027');
  await bank.selectOption('#bwg','九年级');
  await bank.getByRole('button',{name:'创建并进入'}).click();
  await bank.waitForFunction(()=>window.StudentPracticeExport?.searchRoster('九年级样本').length===1);
  assert.equal(new URL(await bank.locator('#backToScoreDashboard').getAttribute('href')).searchParams.get('workspace'),restored.id);

  const legacy=await page.evaluate(async()=>{
   const db=await FullDataBackup.dumpDB('ScoreAnalysisDB');
   return JSON.parse(db.stores[0].rows[0].value.value).map(batch=>batch.id);
  });
  assert.deepEqual(legacy,['legacy']);
  await page.locator('#workspacePicker').click();
  await page.getByRole('button',{name:'管理工作区',exact:true}).click();
  await page.locator('.workspace-row').filter({hasText:'历史数据'}).getByRole('button',{name:'移除',exact:true}).click();
  await confirmRemoval(page);
  await page.getByRole('heading',{name:'管理工作区',exact:true}).waitFor();
  await page.goto(base+'?workspace=legacy-archive');
  await ready(page);
  assert.equal(await page.evaluate(()=>AppCore.workspaces.get('legacy-archive')),null);
  assert.deepEqual(await bank.evaluate(()=>StudentPracticeExport.searchRoster('九年级样本').length),1);
  const removalContext=await browser.newContext(),active=await removalContext.newPage(),inUse=await removalContext.newPage();
  const workUrl=new URL(base);
  workUrl.searchParams.set('workspace','removal-current');
  const otherUrl=new URL(base);
  otherUrl.searchParams.set('workspace','removal-other');
  await active.goto(workUrl.href);
  await active.locator('#workspacePicker').waitFor();
  const ids=async tab=>tab.evaluate(()=>DataPool.batches.map(batch=>batch.id));
  const seed=(tab,id,name)=>tab.evaluate(async ({id,name})=>{
   await dataStartupPromise;
   await AppCore.workspaces.update(id,{name});
   DataPool.batches=[{id,label:name,combinedStudentData:[],allSubjectHeaders:[]}];
   await persistBatches();
   AppCore.storage.workspaceLocalSet('seating_removal_fixture',id);
  },{id,name});
  await seed(active,'removal-current','待移除工作区');
  await inUse.goto(otherUrl.href);
  await inUse.locator('#workspacePicker').waitFor();
  await seed(inUse,'removal-other','保留工作区');
  const manage=async()=>{
   await active.locator('#workspacePicker').click();
   await active.getByRole('button',{name:'管理工作区',exact:true}).click();
  };
  const remove=async name=>{
   await active.locator('.workspace-row').filter({hasText:name}).getByRole('button',{name:'移除',exact:true}).click();
  };
  await manage();
  await remove('保留工作区');
  await confirmRemoval(active);
  await active.getByRole('status').filter({hasText:'另一标签页'}).waitFor();
  assert.deepEqual(await ids(inUse),['removal-other']);
  await active.getByRole('button',{name:'取消',exact:true}).click();
  await remove('待移除工作区');
  const firstRemovalDialog=active.getByRole('dialog',{name:'移除工作区',exact:true});
  assert.equal(await firstRemovalDialog.getByRole('button',{name:'永久移除',exact:true}).count(),0);
  await firstRemovalDialog.getByRole('button',{name:'取消',exact:true}).click();
  await remove('待移除工作区');
  await firstRemovalDialog.getByRole('button',{name:'继续',exact:true}).click();
  const secondRemovalDialog=active.getByRole('dialog',{name:'再次确认移除工作区',exact:true});
  await secondRemovalDialog.getByRole('button',{name:'永久移除',exact:true}).waitFor();
  assert.deepEqual(await ids(active),['removal-current']);
  assert.ok(await active.evaluate(()=>AppCore.workspaces.get('removal-current')));
  await secondRemovalDialog.getByRole('button',{name:'取消',exact:true}).click();
  assert.deepEqual(await ids(active),['removal-current']);
  await inUse.close();
  await remove('待移除工作区');
  await Promise.all([active.waitForURL(otherUrl.href),confirmRemoval(active)]);
  await active.locator('#workspacePicker').waitFor();
  assert.deepEqual(await ids(active),['removal-other']);
  assert.deepEqual(await active.evaluate(async()=>{
   const deleted='removal-current', kept='removal-other';
   const dbs=await indexedDB.databases();
   return [await AppCore.workspaces.get(deleted),dbs.some(db=>db.name===AppCore.storage.databaseName(deleted)),
    localStorage.getItem(AppCore.storage.namespacePrefix(deleted)+'seating_removal_fixture'),
    localStorage.getItem(AppCore.storage.namespacePrefix(kept)+'seating_removal_fixture')];
  }),[null,false,null,'removal-other']);
  await active.goto(workUrl.href);
  await active.locator('#workspacePicker').waitFor();
  assert.equal(new URL(active.url()).searchParams.get('workspace'),'removal-other');
  await manage();
  await remove('保留工作区');
  await Promise.all([active.waitForURL(url=>url.searchParams.get('workspace')==='default-workspace'),confirmRemoval(active)]);
  await active.locator('#workspacePicker').waitFor();
  assert.equal(await active.locator('#workspacePicker').innerText(),'我的工作区');
  assert.deepEqual(await ids(active),[]);
  await manage();
  await remove('我的工作区');
  await Promise.all([active.waitForURL(url=>url.searchParams.get('workspace')?.startsWith('ws_')),confirmRemoval(active)]);
  await active.locator('#workspacePicker').waitFor();
  assert.equal(await active.locator('#workspacePicker').innerText(),'我的工作区');
  assert.deepEqual(await ids(active),[]);
  await removalContext.close();
  console.log('PASS: remove current and last workspace, cancel, guard active tabs, preserve other data and handle old links');
  console.log('PASS: parallel score workspaces, duplicate editor guard, xqks-s V2 import and independent seating data');
 }finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
 }
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
