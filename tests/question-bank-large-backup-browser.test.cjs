'use strict';
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

const root=path.resolve(__dirname,'..');
const total=5762;
const output=fs.mkdtempSync(path.join(os.tmpdir(),'physics-large-backup-'));
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 const file=path.resolve(root,'.'+url.pathname.replace(/\/$/,'/index.html'));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return res.writeHead(404).end();
 const mime={'.js':'application/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.json':'application/json'}[path.extname(file)];
 if(mime)res.setHeader('Content-Type',mime);
 fs.createReadStream(file).pipe(res);
});

async function newBank(context,url,grade){
 const page=context.pages()[0];
 page.setDefaultTimeout(90000);
 page.on('dialog',dialog=>dialog.accept());
 await page.goto(url);
 await page.getByRole('button',{name:'新建学年／年级题库'}).click();
 await page.selectOption('#bwg',grade);
 await page.getByRole('button',{name:'创建并进入'}).click();
 await page.waitForSelector('#backupZipBtn',{state:'attached'});
 return page;
}
function seed(page){
 return page.evaluate(async total=>{
  const db=await new Promise((resolve,reject)=>{
   const request=indexedDB.open(PhysicsBankWorkspace.current().dbName);
   request.onsuccess=()=>resolve(request.result);
   request.onerror=()=>reject(request.error);
  });
  const canvas=document.createElement('canvas');canvas.width=120;canvas.height=132;
  const context=canvas.getContext('2d',{alpha:false}),image=context.createImageData(canvas.width,canvas.height);
  const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data)))).join(',');
  let first,last,imagesSize=0;
  try{
   for(let start=0;start<total;start+=32){
    await new Promise((resolve,reject)=>{
     const tx=db.transaction(['questions','events','settings'],'readwrite'),questions=tx.objectStore('questions');
     tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
     for(let i=start;i<Math.min(start+32,total);i++){
      crypto.getRandomValues(image.data);
      for(let alpha=3;alpha<image.data.length;alpha+=4)image.data[alpha]=255;
      context.putImageData(image,0,0);
      const data=canvas.toDataURL('image/png');
      imagesSize+=data.length;
      questions.put({id:'Q'+i,stem:'含图物理备份校验题 '+i,answer:'模拟答案 '+i,images:[{data}],revision:2});
      if(i===0){
       first=data;
       tx.objectStore('events').put({id:'event',status:'assigned',date:'2026-12-03',className:'8',items:[{id:'Q0',revision:2}]});
       tx.objectStore('settings').put({id:'teacher-draft:Q0',value:{content:{stem:'模拟草稿',images:[{data}]}}});
      }
      if(i===total-1)last=data;
     }
    });
   }
   return {first:await digest(first),last:await digest(last),imagesSize};
  }finally{db.close()}
 },total);
}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const launch=(profile,heapLimit)=>chromium.launchPersistentContext(path.join(output,profile),{
  executablePath:process.env.CHROME_EXECUTABLE,acceptDownloads:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--js-flags=--max-old-space-size='+heapLimit]
 });
 let context;
 try{
  const url='http://127.0.0.1:'+server.address().port+'/question-bank/';
  context=await launch('source-profile',448);
  const original=await newBank(context,url,'八年级');
  const errors=[];original.on('pageerror',err=>errors.push(err.message));
  const expected=await seed(original);
  assert.ok(expected.imagesSize>300*1024*1024);
  console.log('Seeded '+total+' PNG question records');
  await original.evaluate(()=>{
   const create=URL.createObjectURL;
   URL.createObjectURL=function(blob){
    if(blob instanceof File&&blob.name==='backup.zip')window.localArchiveSize=blob.size;
    return create.call(this,blob);
   };
  });
  await original.click('#bankManageBtn');
  const pending=original.waitForEvent('download',{timeout:180000});
  await original.click('#backupZipBtn');
  const download=await pending,filename=path.join(output,'large-bank.zip');
  await download.saveAs(filename);
  const archiveSize=fs.statSync(filename).size;
  assert.ok(archiveSize>250*1024*1024);
  assert.equal(await original.evaluate(()=>window.localArchiveSize),archiveSize);
  await original.getByText(/5762 道题，5762 份独立资源/).waitFor();
  console.log('Downloaded '+(archiveSize/1024/1024).toFixed(1)+' MiB ZIP');
  await context.close();

  // The restored workspace keeps its decoded questions available for browsing.
  context=await launch('restore-profile',768);
  const target=await newBank(context,url,'九年级');
  target.on('pageerror',err=>errors.push(err.message));
  await target.evaluate(()=>{
   const read=File.prototype.arrayBuffer;
   File.prototype.arrayBuffer=function(){
    if(this.name==='large-bank.zip')throw Error('Large ZIP must be read in slices');
    return read.call(this);
   };
  });
  await target.click('#bankManageBtn');
  await target.locator('#restoreInput').setInputFiles(filename);
  await target.getByRole('button',{name:'开始恢复'}).click();
  await target.locator('#bmResult').getByText(/已恢复 5762 道备份题目/).waitFor({timeout:180000});
  const restored=await target.evaluate(async total=>{
   const db=await new Promise(resolve=>{
    const request=indexedDB.open(PhysicsBankWorkspace.current().dbName);
    request.onsuccess=()=>resolve(request.result);
   });
   const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data)))).join(',');
   try{
    const tx=db.transaction(['questions','events','settings']),questions=tx.objectStore('questions');
    const requests=[questions.count(),questions.get('Q0'),questions.get('Q'+(total-1)),tx.objectStore('events').get('event'),tx.objectStore('settings').get('teacher-draft:Q0')];
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)});
    const [count,first,last,event,draft]=requests.map(request=>request.result);
    return {count,first:await digest(first.images[0].data),last:await digest(last.images[0].data),event:event.items[0].id,draft:await digest(draft.value.content.images[0].data)};
   }finally{db.close()}
  },total);
  assert.deepEqual(restored,{count:total,first:expected.first,last:expected.last,event:'Q0',draft:expected.first});
  assert.deepEqual(errors,[]);
  console.log('PASS: 5762 different PNGs, '+(archiveSize/1024/1024).toFixed(1)+' MiB ZIP, full UI restore to a new workspace, matching image hashes, draft and assignment');
 }finally{await context?.close();await new Promise(resolve=>server.close(resolve));fs.rmSync(output,{recursive:true,force:true})}
})().catch(error=>{console.error(error);process.exitCode=1});
