'use strict';
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict'),{chromium}=require('playwright'),JSZip=require('../jszip.min.js');
globalThis.JSZip=JSZip;if(!globalThis.crypto)globalThis.crypto=require('node:crypto').webcrypto;
const codec=require('../question-bank/bank-package.js'),root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{const u=decodeURIComponent(req.url.split('?')[0]),p=path.resolve(root,'.'+u+(u.endsWith('/')?'index.html':''));if(!p.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(p,(e,d)=>{if(e)return res.writeHead(404).end();res.setHeader('Content-Type',({'.html':'text/html;charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json'}[path.extname(p)]||'application/octet-stream'));res.end(d)})});
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==';
const blue='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="blue"/></svg>');
const q=(id,stem)=>({id,stem,answer:'原答案',source:'资源校验样例.docx',sourceNo:id,type:'填空题',review:'pending',revision:1,tags:[],parts:[],images:[],answerImages:[]});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 const url='http://127.0.0.1:'+server.address().port+'/question-bank/';await page.goto(url);await page.waitForSelector('.bank-ws-panel');await page.getByRole('button',{name:'新建学年／年级题库'}).click();await page.fill('#bwy','2026—2027');await page.selectOption('#bwg','八年级');await page.getByRole('button',{name:'创建并进入'}).click();await page.waitForSelector('#fileInput',{state:'attached'});
 const a=q('PACK-A','教师修改并已确认的声学实验题。'),b=q('PACK-B','只修改图像的电学实验题。');Object.assign(a,{review:'approved',teacherEditedAt:'2026-10-14T01:00:00Z',images:[{data:png,repair:{status:'pending',originalData:png,candidateData:png}}],answerImages:[{data:png}],teacherHistoryV1:[{before:{images:[{data:png}],answer:'历史答案'}}]});b.images=[{data:png}];
 await page.evaluate(({a,b,png})=>new Promise(resolve=>{const r=indexedDB.open(PhysicsBankWorkspace.current().dbName);r.onsuccess=()=>{const tx=r.result.transaction(['questions','settings','events'],'readwrite');[a,b].forEach(q=>tx.objectStore('questions').put(q));const original=PhysicsTeacherEditor.content(a),content={...original,answer:'仍未正式保存的草稿答案'};tx.objectStore('settings').put({id:'teacher-draft:PACK-A',value:{baseFingerprint:JSON.stringify(original),content,at:'2026-10-14T01:00:00Z'}});tx.objectStore('settings').put({id:'bankRollbackV2',value:{updated:[{id:'PACK-A',fields:{images:[{data:png}]}}]}});tx.objectStore('events').put({id:'PACK-EVENT',status:'assigned',date:'2026-10-14',className:'801',items:[{id:'PACK-A',revision:1}],feedback:{note:'反馈保留'}});tx.oncomplete=()=>{r.result.close();resolve()}}}),{a,b,png});await page.reload();await page.waitForSelector('[data-edit="PACK-A"]');await page.locator('[data-edit="PACK-A"]').click();assert.match(await page.locator('#teStatus').innerText(),/已恢复未正式保存的草稿/);await page.locator('[data-action="close"]').click();
 const read=table=>page.evaluate(table=>new Promise(resolve=>{const r=indexedDB.open(PhysicsBankWorkspace.current().dbName);r.onsuccess=()=>{const req=r.result.transaction(table).objectStore(table).getAll();req.onsuccess=()=>{r.result.close();resolve(req.result)}}}),table);
 const download=page.waitForEvent('download');await page.click('#bankManageBtn');await page.click('#backupZipBtn');const bytes=fs.readFileSync(await (await download).path()),z=await JSZip.loadAsync(bytes),manifest=JSON.parse(await z.file('manifest.json').async('text'));assert.equal(manifest.sections.resources.count,1);assert.equal(manifest.schemaVersion,3);assert.equal(z.file('bank.json'),null);assert.ok(!(await z.file(manifest.sections.questions.chunks[0].path).async('text')).includes(png));assert.equal(manifest.kind,'backup');
 const repairDownload=page.waitForEvent('download');await page.evaluate(()=>PhysicsImageRepair.exportZip());const repair=await codec.read(new File([fs.readFileSync(await (await repairDownload).path())],'repair.zip'));assert.equal(repair.manifest.kind,'backup');assert.ok(repair.bank.settings.some(s=>s.id==='teacher-draft:PACK-A'));assert.ok(repair.bank.diagramRepairBatch);
 await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open(PhysicsBankWorkspace.current().dbName);r.onsuccess=()=>{const tx=r.result.transaction(['questions','settings','events'],'readwrite');['questions','settings','events'].forEach(s=>tx.objectStore(s).clear());tx.oncomplete=()=>{r.result.close();resolve()}}}));await page.reload();await page.waitForSelector('#restoreInput',{state:'attached'});
 await page.click('#bankManageBtn');await page.locator('#restoreInput').setInputFiles({name:'统一完整备份.zip',mimeType:'application/zip',buffer:bytes});await page.waitForFunction(()=>!document.querySelector('#bmApply').hidden&&!document.querySelector('#bmApply').disabled);await page.click('#bmApply');await page.waitForFunction(()=>document.querySelector('#bmImportStatus').textContent.startsWith('处理完成'));await page.click('[data-bm-close="bankImportDialog"]');
 const restored=await read('questions');assert.deepEqual(restored.find(q=>q.id==='PACK-A').images,a.images);assert.deepEqual(restored.find(q=>q.id==='PACK-A').teacherHistoryV1,a.teacherHistoryV1);assert.equal((await read('events'))[0].feedback.note,'反馈保留');assert.equal((await read('settings')).find(s=>s.id==='bankRollbackV2').value.updated[0].fields.images[0].data,png);
 const withoutChunk=await JSZip.loadAsync(bytes);withoutChunk.remove(manifest.sections.questions.chunks[0].path);
 await page.click('#bankManageBtn');
 await page.locator('#restoreInput').setInputFiles({name:'缺块备份.zip',mimeType:'application/zip',buffer:await withoutChunk.generateAsync({type:'nodebuffer'})});
 await page.locator('#bmImportStatus').filter({hasText:/缺少分块/}).waitFor();
 assert.equal(await page.locator('#bmApply').isVisible(),false);assert.deepEqual(await read('questions'),restored);
 await page.click('[data-bm-close="bankImportDialog"]');
 await page.evaluate(()=>{
  const original=IDBObjectStore.prototype.put;window.restorePut=original;
  IDBObjectStore.prototype.put=function(row,...args){
   if(this.name==='questions'&&row.id==='PACK-B')throw new DOMException('模拟分块恢复中途写入失败','QuotaExceededError');
   return original.call(this,row,...args);
  };
 });
 await page.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open(PhysicsBankWorkspace.current().dbName);
  open.onsuccess=()=>{const tx=open.result.transaction('questions','readwrite'),store=tx.objectStore('questions');
   const request=store.get('PACK-A');request.onsuccess=()=>store.put({...request.result,answer:'必须保留的原题答案'});
   tx.oncomplete=()=>{open.result.close();resolve()};tx.onabort=()=>reject(tx.error);
  };
 }));
 await page.click('#bankManageBtn');
 await page.locator('#restoreInput').setInputFiles({name:'回滚分块备份.zip',mimeType:'application/zip',buffer:bytes});
 await page.getByRole('button',{name:'开始恢复'}).click();
 await page.locator('#bmResult').getByText(/模拟分块恢复中途写入失败/).waitFor();
 assert.equal((await read('questions')).find(q=>q.id==='PACK-A').answer,'必须保留的原题答案');
 await page.evaluate(()=>{IDBObjectStore.prototype.put=window.restorePut});
 await page.click('[data-bm-close="bankImportDialog"]');
 await page.click('#bankManageBtn');
 await page.locator('#restoreInput').setInputFiles({name:'重新恢复分块备份.zip',mimeType:'application/zip',buffer:bytes});
 await page.getByRole('button',{name:'开始恢复'}).click();
 await page.locator('#bmResult').getByText(/已恢复 2 道备份题目/).waitFor();
 await page.click('[data-bm-close="bankImportDialog"]');
 await page.locator('[data-edit="PACK-A"]').click();assert.match(await page.locator('#teStatus').innerText(),/已恢复未正式保存的草稿/);assert.match(await page.locator('[data-field="answer"]').innerText(),/草稿答案/);await page.locator('[data-action="close"]').click();
 async function preview(file){await page.click('#addQuestionsBtn');await page.locator('#fileInput').setInputFiles(file);await page.waitForFunction(()=>!document.querySelector('#bmApply').hidden&&!document.querySelector('#bmApply').disabled)}
 async function done(){await page.click('#bmApply');await page.waitForFunction(()=>document.querySelector('#bmImportStatus').textContent.startsWith('处理完成'))}
 const incoming=[{...a,answer:'更新包试图覆盖教师答案',revision:3},{...b,images:[{data:blue}],revision:2},q('PACK-C','新加入的热学计算题目。')],update=await codec.create({format:'physics-training-bank-v1',bankVersion:'20261014-unified',questions:incoming},{kind:'update',type:'nodebuffer'});
 const damaged=await JSZip.loadAsync(update.blob);damaged.remove(Object.keys(update.manifest.resources).find(ref=>ref.endsWith('.bin')));await page.click('#addQuestionsBtn');await page.locator('#fileInput').setInputFiles({name:'缺图更新包.zip',mimeType:'application/zip',buffer:await damaged.generateAsync({type:'nodebuffer'})});await page.waitForFunction(()=>document.querySelector('#bmImportStatus').classList.contains('error'));assert.equal((await read('questions')).length,2);assert.equal(await page.locator('#bmApply').isVisible(),false);await page.click('[data-bm-close="bankImportDialog"]');
 await preview({name:'统一更新包.zip',mimeType:'application/zip',buffer:update.blob});await done();const after=await read('questions');assert.equal(after.length,3);assert.equal(after.find(q=>q.id==='PACK-A').answer,'原答案');assert.equal(after.find(q=>q.id==='PACK-B').images[0].data,blue,'image-only update works without a legacy contentHash');assert.match(await page.locator('#bmResult').innerText(),/冲突保留 1 道/);await page.click('[data-bm-close="bankImportDialog"]');
 // Inject a synchronous storage failure after one write is queued. Every import
 // operation must abort its whole transaction, including restore and updater.
 await page.evaluate(()=>{const original=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value,...rest){if(this.name==='questions'&&value.id==='FAIL-B')throw new DOMException('Injected storage write failure','QuotaExceededError');return original.call(this,value,...rest)}});
 const failures=[q('FAIL-A','模拟中途失败的第一道导入题目。'),q('FAIL-B','模拟中途失败的第二道导入题目。')];
 const badUpdate=await codec.create({format:'physics-training-bank-v1',bankVersion:'20261016-fail',questions:failures},{kind:'update',type:'nodebuffer'}),badRestore=await codec.create({format:'physics-training-bank-v1',questions:failures,events:[{id:'FAIL-EVENT'}],settings:[]},{type:'nodebuffer'});
 for(const [name,buffer,restore] of [['原子更新.zip',badUpdate.blob,false],['原子恢复.zip',badRestore.blob,true],['原子添加.json',Buffer.from(JSON.stringify(failures)),false]]){
  await preview({name,mimeType:name.endsWith('.zip')?'application/zip':'application/json',buffer});if(restore)await page.selectOption('[data-backup-mode]','restore');await page.click('#bmApply');await page.waitForFunction(()=>document.querySelector('#bmImportStatus').textContent.startsWith('部分处理未完成'));assert.equal((await read('questions')).length,3);assert.ok(!(await read('events')).some(e=>e.id==='FAIL-EVENT'));assert.equal((await read('settings')).find(s=>s.id==='bankVersionV2').value,'20261014-unified');await page.click('[data-bm-close="bankImportDialog"]');
 }
 // The audit list renders 40 cards per page, but the export must use its full filtered queue.
 const reviewQuestions=Array.from({length:153},(_,i)=>{
   const name='QUEUE-'+String(i+1).padStart(3,'0');
   return {...q(name,'核验样题 '+name+(i>0&&i<8?'，如图所示。':'')),answer:'',tags:['杠杆']};
 });
 const placement={kind:'option',label:'B'};
 reviewQuestions[0].images=[
   {data:png,useRedraw:true,redrawPng:blue,optionLabel:'B',placement,repair:{candidateData:png,status:'pending'}},
   {data:blue,sourcePlacement:{kind:'paragraph',text:reviewQuestions[0].stem}}
 ];
 reviewQuestions[0].teacherHistoryV1=[{note:'ONLY-TEACHER-HISTORY'}];
 reviewQuestions[8].images=[{data:'data:image/png;base64,%%%'}];
 const complete={...q('QUEUE-COMPLETE','完整配图题，公式为\\(F_1=2\\,N\\)。'),
   answer:'【答案】2 N\n【解析】利用杠杆平衡条件。',answerImages:[{data:png}]};
 await page.evaluate(qs=>new Promise(resolve=>{
   const request=indexedDB.open(PhysicsBankWorkspace.current().dbName);
   request.onsuccess=()=>{
     const tx=request.result.transaction('questions','readwrite');
     qs.forEach(q=>tx.objectStore('questions').put(q));
     tx.oncomplete=()=>{request.result.close();resolve();};
   };
 }),[...reviewQuestions,complete]);
 await page.reload();await page.waitForSelector('[data-add]');
 const workspaceBounds=()=>page.evaluate(()=>{
  const library=document.querySelector('.workspace>.library').getBoundingClientRect();
  const history=document.querySelector('.workspace .usage-section').getBoundingClientRect();
  const results=document.querySelector('#results');
  return {leftBottom:library.bottom,rightBottom:history.bottom,resultsHeight:results.clientHeight,
   scrollable:results.scrollHeight>results.clientHeight};
 });
 for(const width of [1920,1050]){
  await page.setViewportSize({width,height:1080});
  const dock=await page.locator('.paper-actions').evaluate(el=>{
   const rect=el.getBoundingClientRect(),panel=document.querySelector('.bank-query-panel').getBoundingClientRect();
   const sidebar=el.previousElementSibling.getBoundingClientRect();
   return {outside:rect.left>=panel.right+23,occupiesContent:Math.abs(panel.right-sidebar.right)>1,
    position:getComputedStyle(el).position,bounded:rect.right<=document.documentElement.clientWidth,
    buttonColors:new Set([...el.querySelectorAll('button')].map(button=>getComputedStyle(button).backgroundColor)).size};
  });
  assert.ok(!dock.occupiesContent&&dock.bounded&&dock.buttonColors===3,JSON.stringify(dock));
  assert.equal(dock.position,width===1920?'sticky':'fixed');
  if(width===1920)assert.ok(dock.outside);
  const closed=await workspaceBounds();
  assert.ok(Math.abs(closed.leftBottom-closed.rightBottom)<=1&&closed.scrollable,JSON.stringify(closed));
  await page.locator('.usage-section>summary').click();
  const opened=await workspaceBounds();
  assert.ok(Math.abs(opened.leftBottom-opened.rightBottom)<=1&&opened.resultsHeight>closed.resultsHeight
    &&opened.scrollable,JSON.stringify(opened));
  await page.locator('.usage-section>summary').click();
 }
 await page.setViewportSize({width:1920,height:550});
 const actions=page.getByRole('region',{name:'试卷操作'});
 const scrollActions=offset=>page.evaluate(offset=>{
  const workspace=document.querySelector('.workspace');
  window.scrollTo(0,window.scrollY+workspace.getBoundingClientRect().top+offset);
 },offset);
 await scrollActions(24);
 const firstTop=(await actions.boundingBox()).y;
 await scrollActions(96);
 assert.ok(Math.abs((await actions.boundingBox()).y-firstTop)<=1&&firstTop===12);
 assert.ok(await page.locator('.print-settings #assignBtn').isVisible());
 assert.equal(await page.locator('.print-settings .print-setting-hint').count(),1);
 await page.setViewportSize({width:390,height:844});
 assert.ok(await actions.evaluate(el=>{
  const rect=el.getBoundingClientRect();return getComputedStyle(el).position==='fixed'&&rect.bottom<=innerHeight&&rect.right<=innerWidth;
 }));
 assert.equal(await page.locator('#results').evaluate(el=>getComputedStyle(el).maxHeight),'none');
 assert.ok(await page.locator('.workspace>.sidebar').evaluate(el=>
  el.getBoundingClientRect().top>el.previousElementSibling.getBoundingClientRect().bottom));
 await page.setViewportSize({width:1440,height:1000});
 await page.locator('[data-add="QUEUE-001"]').click();
 await page.locator('[data-add="QUEUE-002"]').click();
 await page.locator('[data-park="QUEUE-002"]').click();
 await page.waitForFunction(()=>document.querySelector('#savedBasketCount').textContent==='1道');
 await page.locator('.basket-shelf summary').click();
 const sectionStyles=await page.evaluate(()=>{
  const color=selector=>getComputedStyle(document.querySelector(selector)).backgroundColor;
  const stem=document.querySelector('.library .qstem');
  return {
   colors:['.basket-current','.basket-shelf','.print-settings','.library .qtop'].map(color),
   titleOverflow:getComputedStyle(stem).overflowY,
   stemHeight:getComputedStyle(stem).maxHeight
  };
 });
 assert.equal(new Set(sectionStyles.colors).size,4,'the working areas and question headings are visually distinct');
 assert.equal(sectionStyles.titleOverflow,'visible','question text stays in the main list scroll');
 assert.equal(sectionStyles.stemHeight,'none');
 await page.locator('.basket-shelf summary').click();
 await page.click('#previewBtn');
 const practice=page.locator('#printPreview');
 await practice.getByText(/QUEUE-001/).first().waitFor();
 assert.doesNotMatch(await practice.textContent(),/QUEUE-002/);
 await page.click('#previewCloseBtn');
 await page.click('#clearBasketBtn');
 await page.locator('.basket-shelf summary').click();
 await page.locator('[data-shelf-add="QUEUE-002"]').click();
 await page.click('#previewBtn');
 await practice.getByText(/QUEUE-002/).first().waitFor();
 assert.doesNotMatch(await practice.textContent(),/QUEUE-001/);
 await page.click('#previewCloseBtn');
 await page.click('#clearBasketBtn');
 await page.locator('[data-shelf-remove="QUEUE-002"]').click();
 await page.waitForFunction(()=>document.querySelector('#savedBasketCount').textContent==='0道');
 await page.locator('#qualityReviewBtn').evaluate(b=>b.click());
 await page.waitForSelector('#qualityReviewDialog[open]');
 const exportQueue=page.getByRole('button',{name:'导出当前列表',exact:true});
 async function getQueueZip(category,count){
   const waiting=page.waitForEvent('download');
   await exportQueue.click();
   const file=await waiting;
   assert.match(file.suggestedFilename(),new RegExp('^题库核验_'+category+'_'+count+'道_.*\\.zip$'));
   const zip=await JSZip.loadAsync(fs.readFileSync(await file.path()),{checkCRC32:true});
   const raw=await zip.file('questions.json').async('text');
   return {zip,raw,data:JSON.parse(raw)};
 }
 const beforeQueueExport=await Promise.all(['questions','events','settings'].map(read));
 await page.locator('[data-dim="answer"]').click();
 assert.match(await page.locator('[data-dim="answer"]').innerText(),/153道待关注/);
 assert.equal(await page.locator('#qrList [data-id]').count(),40);
 const answerQueue=await getQueueZip('答案',153);
 assert.equal(answerQueue.data.questionCount,153);
 assert.deepEqual(answerQueue.data.questions.map(q=>q.id),reviewQuestions.map(q=>q.id));
 assert.equal(answerQueue.data.filter.category,'answer');
 assert.equal(answerQueue.data.filter.scope,'risks');
 const exported=answerQueue.data.questions[0];
 assert.equal(exported.stem,reviewQuestions[0].stem);
 assert.equal(exported.answer,'');
 assert.equal(exported.revision,1);
 assert.equal(exported.diagnostics[0].type,'缺少答案');
 assert.deepEqual(exported.images[0].placement,placement);
 assert.equal(exported.images[0].path,exported.images[1].path);
 assert.equal(await answerQueue.zip.file(exported.images[0].path).async('text'),decodeURIComponent(blue.split(',')[1]));
 assert.equal(answerQueue.data.imageCount,1);
 assert.deepEqual(answerQueue.data.questions[8].images,[{path:null,status:'unavailable'}]);
 assert.match(await page.locator('#qrExportStatus').innerText(),/1 张图片无法读取/);
 assert.doesNotMatch(answerQueue.raw,/ONLY-TEACHER-HISTORY|PACK-EVENT|teacher-draft|data:image/);

 await page.locator('[data-dim="image"]').click();
 assert.match(await page.locator('[data-dim="image"]').innerText(),/9道待关注/);
 await page.fill('#qrSearch','QUEUE-');
 const imageQueue=await getQueueZip('图片',8);
 assert.deepEqual(imageQueue.data.questions.map(q=>q.id),reviewQuestions.slice(0,8).map(q=>q.id));
 assert.equal(imageQueue.data.questions[0].diagnostics[0].type,'图片修复候选待确认');
 const comparison=imageQueue.data.questions[0].images[0];
 assert.equal(comparison.originalPath,comparison.candidatePath);
 assert.notEqual(comparison.originalPath,comparison.path);
 assert.deepEqual(await imageQueue.zip.file(comparison.candidatePath).async('nodebuffer'),Buffer.from(png.split(',')[1],'base64'));

 await page.locator('[data-dim="answer"]').click();
 await page.fill('#qrSearch','QUEUE-COMPLETE');
 assert.equal(await exportQueue.isDisabled(),true);
 await page.selectOption('#qrScope','all');
 const filteredQueue=await getQueueZip('答案',1);
 assert.deepEqual(filteredQueue.data.questions.map(q=>q.id),[complete.id]);
 const fullQ=filteredQueue.data.questions[0];
 assert.equal(fullQ.stem,complete.stem);
 assert.equal(fullQ.answer,complete.answer);
 assert.deepEqual(await filteredQueue.zip.file(fullQ.answerImages[0].path).async('nodebuffer'),Buffer.from(png.split(',')[1],'base64'));
 await page.setViewportSize({width:390,height:844});
 assert.ok(await exportQueue.isVisible());
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(await Promise.all(['questions','events','settings'].map(read)),beforeQueueExport,'queue export is read-only');
 await page.click('#qrClose');await page.waitForSelector('#questionBankHome',{state:'visible'});
 const textPatch={format:'physics-question-text-patch-v1',patches:[
   {id:'PACK-A',revision:a.revision,fields:{answer:{before:'原答案',after:'只修订答案文字'}}},
   {id:'PACK-B',revision:1,fields:{answer:{before:'原答案',after:'版本冲突时跳过'}}}
 ]};
 const textFile={name:'保留图片的文字修订.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(textPatch))};
 const priorA=(await read('questions')).find(q=>q.id==='PACK-A');
 await preview(textFile);assert.match(await page.locator('#bmPreview').innerText(),/匹配 1 道.*找不到 1 道/);
 await done();assert.match(await page.locator('#bmResult').innerText(),/文字已修订 1 道，已是修订版 0 道，冲突跳过 1 道/);
 await page.click('[data-bm-close="bankImportDialog"]');
 const revised=(await read('questions')).find(q=>q.id==='PACK-A');
 assert.equal(revised.answer,'只修订答案文字');
 assert.equal(revised.revision,priorA.revision+1);
 assert.deepEqual(revised.images,priorA.images);
 assert.deepEqual(revised.answerImages,priorA.answerImages);
 assert.deepEqual(revised.teacherHistoryV1,priorA.teacherHistoryV1);
 await preview(textFile);await done();
 assert.match(await page.locator('#bmResult').innerText(),/文字已修订 0 道，已是修订版 1 道/);
 await page.click('[data-bm-close="bankImportDialog"]');
 // A teacher can delete an approved question. Fresh backups retain history but
 // must omit its question, draft and full copies held by update checkpoints.
 await page.evaluate(async()=>{
   const db=await new Promise(resolve=>{
    const request=indexedDB.open(PhysicsBankWorkspace.current().dbName);
    request.onsuccess=()=>resolve(request.result);
   });
   await new Promise(resolve=>{
    const tx=db.transaction(['settings','questions'],'readwrite'),store=tx.objectStore('settings');
    tx.objectStore('questions').delete('QUEUE-009'); // Invalid image used to test the audit export above.
    store.put({id:'teacher-draft:PACK-A',value:{content:{stem:'DELETE-DRAFT-MARKER'}}});
    store.put({id:'bankRollbackV2',value:{updated:[{id:'PACK-A',fields:{stem:'DELETE-ROLLBACK-MARKER'}},{id:'PACK-B',fields:{stem:'keep'}}]}});
    store.put({id:'bankUpdateConflictsV2',value:[{id:'PACK-A',incoming:{stem:'DELETE-CONFLICT-MARKER'}},{id:'PACK-B'}]});
    tx.oncomplete=resolve;
   });
   db.close();
 });
 await page.locator('[data-add="PACK-A"]').click();
 await page.locator('[data-edit="PACK-A"]').click();
 const remove=page.getByRole('button',{name:'删除该题'});
 page.removeAllListeners('dialog');
 page.once('dialog',dialog=>dialog.dismiss());
 await remove.click();
 assert.equal(await remove.isVisible(),true);
 assert.ok((await read('questions')).some(q=>q.id==='PACK-A'));
 page.once('dialog',dialog=>{assert.match(dialog.message(),/新备份将不再包含/);return dialog.accept();});
 await remove.click();
 await page.waitForSelector('#teacherEditorDialog',{state:'hidden'});
 assert.equal(await page.locator('[data-edit="PACK-A"]').count(),0);
 assert.match(await page.locator('#basketCount').innerText(),/0道/);
 assert.ok((await read('questions')).every(q=>q.id!=='PACK-A'));
 assert.ok((await read('events')).some(e=>e.id==='PACK-EVENT'));
 assert.ok((await read('settings')).every(s=>s.id!=='teacher-draft:PACK-A'));
 const afterDeleteDownload=page.waitForEvent('download');
 await page.click('#bankManageBtn');await page.click('#backupZipBtn');
 const afterDeleteFile=await afterDeleteDownload;
 const afterDeleteBank=(await codec.read(new File([fs.readFileSync(await afterDeleteFile.path())],'after-delete.zip'))).bank;
 const backupQuestions=afterDeleteBank.questions;
 assert.equal(backupQuestions.some(q=>q.id==='PACK-A'),false);
 assert.equal(backupQuestions.some(q=>q.id==='PACK-B'),true);
 assert.doesNotMatch(JSON.stringify(afterDeleteBank),/DELETE-.*-MARKER|teacher-draft:PACK-A/);
 // A stale editor cannot recreate a record that vanished after it opened.
 await page.locator('[data-edit="PACK-B"]').click();
 await page.evaluate(()=>new Promise(resolve=>{
    const request=indexedDB.open(PhysicsBankWorkspace.current().dbName);
    request.onsuccess=()=>{
      const tx=request.result.transaction('questions','readwrite');
      tx.objectStore('questions').delete('PACK-B');
      tx.oncomplete=()=>{request.result.close();resolve();};
    };
 }));
 await page.locator('[data-action="save"]').click();
 await page.waitForFunction(()=>document.querySelector('#teStatus').textContent.includes('该题已删除'));
 await page.locator('[data-field="stem"]').fill('旧标签页试图写入草稿');
 await page.waitForFunction(()=>document.querySelector('#teStatus').textContent.includes('草稿保存失败'));
 assert.ok((await read('questions')).every(q=>q.id!=='PACK-B'));
 assert.ok((await read('settings')).every(s=>s.id!=='teacher-draft:PACK-B'));

 await page.reload();
 await page.waitForSelector('#fileInput',{state:'attached'});
 const beforeRemoval=await read('questions');
 async function examFile(name,stem,answer,datedQuestion){
  const zip=new JSZip();
  const paragraphs=['1．'+stem];
  if(datedQuestion)paragraphs.push(
   '2.2026年5月12日，火箭飞行时产生的冰晶是通过什么物态变化形成的？',
   ['3．','1标准大气压的值约为________Pa。']
  );
  paragraphs.push('答案解析部分','1．【答案】'+answer);
  if(datedQuestion)paragraphs.push('2．【答案】凝华','3．【答案】1.013×10⁵');
  zip.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
    +paragraphs.map(paragraph=>'<w:p>'+[paragraph].flat().map(text=>'<w:r><w:t>'+text+'</w:t></w:r>').join('')+'</w:p>').join('')+'</w:body></w:document>');
  return {name,mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await zip.generateAsync({type:'nodebuffer'})};
 }
 const exams=await Promise.all([
  examFile('保留声学试卷.docx','用相同力度敲击装水量不同的玻璃瓶，声音的音调与哪些因素有关？','振动频率',true),
  examFile('移除光学试卷.docx','从水面斜射向空气的入射光发生折射，折射角如何变化？','折射角大于入射角'),
  examFile('保留力学试卷.docx','在均匀标尺的一端挂钩码调节平衡时，如何测量各力对应的力臂？','测量支点到力作用线的垂直距离')
 ]);
 const previewNames=()=>page.locator('#bmPreview h3').allTextContents();
 const removePending=()=>page.getByRole('button',{name:'移除此文件：移除光学试卷.docx',exact:true});
 await preview(exams);
 assert.deepEqual(await previewNames(),exams.map(file=>file.name));
 assert.match(await page.locator('#bmPreview .bm-summary').first().innerText(),/识别 3 题，匹配答案 3 题。 题号预检无异常/);
 await removePending().click();
 assert.deepEqual(await previewNames(),[exams[0].name,exams[2].name]);
 assert.match(await page.locator('#bmImportStatus').innerText(),/待处理 2 个文件/);
 assert.deepEqual(await read('questions'),beforeRemoval);
 await done();
 assert.deepEqual(await page.locator('#bmResult h3').allTextContents(),[exams[0].name,exams[2].name]);
 const afterRemoval=await read('questions');
 assert.deepEqual(afterRemoval.filter(q=>beforeRemoval.some(old=>old.id===q.id)),beforeRemoval);
 assert.equal(afterRemoval.length,beforeRemoval.length+4);
 const dated=afterRemoval.find(q=>q.source===exams[0].name&&String(q.sourceNo)==='2');
 assert.match(dated.stem,/^2026年5月12日/);
 assert.equal(dated.answer,'凝华');
 const atmosphere=afterRemoval.find(q=>q.source===exams[0].name&&String(q.sourceNo)==='3');
 assert.match(atmosphere.stem,/^1标准大气压/);
 assert.equal(atmosphere.answer,'1.013×10⁵');
 const importHistory=(await read('settings')).find(s=>s.id==='bankImportHistoryV1').value;
 assert.ok(importHistory.every(record=>record.fileName!==exams[1].name));
 await page.locator('[data-bm-close="bankImportDialog"]').click();
 const homeStatus=page.locator('#status');
 assert.equal(await homeStatus.textContent(),'');
 assert.equal(await homeStatus.isVisible(),false);
 await page.click('#bankManageBtn');
 for(const file of [exams[0],exams[2]]){
  const record=page.locator('#bmHistory .bm-record').filter({hasText:file.name});
  await record.waitFor();
  assert.match(await record.innerText(),/已完成.*新增/s);
 }
 await page.locator('[data-bm-close="bankManageDialog"]').click();
 const indexFile={name:'原题目录.doc',mimeType:'application/msword',buffer:Buffer.from('<table><tr><td>填空题</td></tr><tr><td>1</td><td>普通</td><td>压强</td></tr></table>')};
 await preview(indexFile);
 await done();
 assert.match(await page.locator('#bmResult').innerText(),/目录导入：识别 1 条/);
 await page.locator('[data-bm-close="bankImportDialog"]').click();
 assert.equal(await homeStatus.isVisible(),false);
 await preview(exams[1]);
 await removePending().click();
 assert.deepEqual(await previewNames(),[]);
 assert.equal(await page.locator('#bmApply').isVisible(),false);
 assert.match(await page.locator('#bmImportStatus').innerText(),/待处理列表已清空/);
 assert.deepEqual(await read('questions'),afterRemoval);
 await page.locator('#fileInput').setInputFiles(exams[1]);
 await page.waitForFunction(()=>!document.querySelector('#bmApply').hidden&&!document.querySelector('#bmApply').disabled);
 assert.deepEqual(await previewNames(),[exams[1].name]);
 await page.locator('[data-bm-close="bankImportDialog"]').click();
 const repeatedStem='用图示电路探究电流和电压关系，分析数据并写出实验结论。';
 const duplicateA={...q('DUP-A',repeatedStem),source:'对照A',qualityReviewV1:{
  duplicate:{status:'modified',signature:'old',verdict:'different'}
 }};
 const duplicateB={...q('DUP-B',repeatedStem),source:'对照B'};
 const historyOnly={...q('NO-PEER','此题只有旧记录，修改后的题干已经找不到同题。'),source:'旧记录',
  qualityReviewV1:{duplicate:{status:'modified',signature:'old',verdict:'same'}}};
 await page.evaluate(questions=>new Promise((resolve,reject)=>{
  const request=indexedDB.open(PhysicsBankWorkspace.current().dbName);
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const tx=request.result.transaction('questions','readwrite');
   questions.forEach(item=>tx.objectStore('questions').put(item));
   tx.oncomplete=()=>{request.result.close();resolve()};
   tx.onabort=()=>reject(tx.error);
  };
 }),[duplicateA,duplicateB,historyOnly]);
 await page.reload();
 await page.waitForSelector('.qcard');
 await page.click('#qualityReviewBtn');
 const duplicateTab=page.locator('[data-dim="duplicate"]');
 await duplicateTab.click();
 assert.match(await duplicateTab.innerText(),/2道待关注/);
 assert.equal(await page.locator('#qrQueueBadge').textContent(),'(2道)');
 assert.deepEqual(await page.locator('#qrList [data-id]').evaluateAll(rows=>rows.map(row=>row.dataset.id)),['DUP-A','DUP-B']);
 assert.equal(await page.locator('#qrPeerPicker').inputValue(),'DUP-B');
 assert.equal(await page.locator('#qrDuplicateVerdict').inputValue(),'unknown','a past decision is not the default verdict for a live pair');
 const bounds=()=>page.evaluate(()=>{
  const panel=document.querySelector('#qualityReviewDialog');
  const controls=panel.querySelector('.qr-duplicate-controls');
  const footer=panel.querySelector('.qr-paging');
  const inside=[...controls.querySelectorAll('select,textarea,button')].every(el=>{
   const r=el.getBoundingClientRect(),c=controls.getBoundingClientRect();
   return r.top>=c.top&&r.bottom<=c.bottom&&r.left>=c.left&&r.right<=c.right;
  });
  const overflow=[panel,panel.querySelector('.qr-tabs'),panel.querySelector('.qr-content'),
   controls,...panel.querySelectorAll('.qr-evidence')].map(el=>el.scrollWidth-el.clientWidth);
  return {bottom:controls.getBoundingClientRect().bottom,footer:footer.getBoundingClientRect().top,
   heightOverflow:controls.scrollHeight-controls.clientHeight,overflow,inside};
 });
 for(const viewport of [{width:1920,height:1080},{width:1920,height:911},{width:1366,height:768},
   {width:390,height:844},{width:844,height:390}]){
  await page.setViewportSize(viewport);
  const layout=await bounds();
  assert.ok(layout.inside&&layout.bottom<=layout.footer+1&&layout.heightOverflow<=1
    &&layout.overflow.every(x=>x<=1),JSON.stringify({viewport,layout}));
 }
 await page.setViewportSize({width:1440,height:900});
 await page.selectOption('#qrDuplicateVerdict','different');
 await page.locator('[data-save-all]').click();
 await page.getByText('没有符合条件的疑似重复题',{exact:true}).waitFor();
 assert.match(await duplicateTab.innerText(),/0道待关注/);
 assert.equal(await page.locator('#qrQueueBadge').textContent(),'(0道)');
 await page.click('#qrClose');
 await page.waitForSelector('#questionBankHome',{state:'visible'});
 // Locate the original record through the normal editor entry.
 await page.fill('#search',repeatedStem);
 await page.locator('[data-edit="DUP-A"]').click();
 const editor=page.locator('#teacherEditorDialog');
 const topicPaste=editor.locator('[data-image-paste="images"]');
 const answerPaste=editor.locator('[data-image-paste="answerImages"]');
 await page.context().grantPermissions(['clipboard-read','clipboard-write']);
 await page.evaluate(()=>navigator.clipboard.writeText('纯文字'));
 await topicPaste.click();
 await editor.getByText('剪贴板中没有可添加的图片。',{exact:false}).waitFor();
 await page.evaluate(async()=>{
  const canvas=document.createElement('canvas');
  canvas.width=48;canvas.height=32;
  canvas.getContext('2d').fillRect(4,4,20,16);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
 });
 await topicPaste.click();
 await editor.getByAltText('题图1',{exact:true}).waitFor();
 await editor.getByText('已添加 1 张题图',{exact:false}).waitFor();
 assert.equal(await editor.getByAltText('答案图1',{exact:true}).count(),0);
 await page.evaluate(()=>{
  navigator.clipboard.read=async()=>{throw new DOMException('Clipboard denied','NotAllowedError');};
 });
 await answerPaste.click();
 await editor.getByText('浏览器无法直接读取剪贴板。',{exact:false}).waitFor();
 await page.keyboard.press('Control+v');
 await editor.getByAltText('答案图1',{exact:true}).waitFor();
 await editor.getByText('已添加 1 张答案图',{exact:false}).waitFor();
 await editor.getByRole('button',{name:'移除答案图1',exact:true}).click();
 assert.equal(await editor.getByAltText('答案图1',{exact:true}).count(),0);
 assert.equal(await editor.getByAltText('题图1',{exact:true}).count(),1);
 await editor.getByRole('button',{name:'撤销',exact:true}).click();
 await editor.getByAltText('答案图1',{exact:true}).waitFor();
 await editor.getByRole('button',{name:'移除题图1',exact:true}).click();
 assert.equal(await editor.getByAltText('题图1',{exact:true}).count(),0);
 await editor.locator('[data-action="save"]').click();
 await page.waitForFunction(()=>document.querySelector('#teStatus').textContent.includes('正式版本已保存'));
 const savedPictures=(await read('questions')).find(item=>item.id==='DUP-A');
 assert.equal(savedPictures.images.length,0);
 assert.equal(savedPictures.answerImages.length,1);
 assert.match(savedPictures.answerImages[0].data,/^data:image\/png;base64,/);
 assert.equal(savedPictures.stem,repeatedStem);
 assert.equal(savedPictures.answer,'原答案');
 assert.deepEqual(errors,[]);console.log('PASS: V3 backup/dedup, missing chunks, atomic V3 rollback, diagram export, empty-bank restore of images/history/drafts/events, protected update, missing-resource rejection, image-only updates, atomic rollback, text patches, permanent deletion excluded from new backups, per-file removal from a pending DOCX batch, duplicate queue/layout, and clipboard images saved to the correct fields');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
