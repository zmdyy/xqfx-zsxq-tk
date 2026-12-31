'use strict';
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),JSZip=require(path.join(root,'jszip.min.js'));
const server=http.createServer((req,res)=>{const u=decodeURIComponent(req.url.split('?')[0]),p=path.resolve(root,'.'+u+(u.endsWith('/')?'index.html':''));if(!p.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(p,(e,d)=>{if(e)return res.writeHead(404).end();res.setHeader('Content-Type',({'.html':'text/html;charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json'}[path.extname(p)]||'application/octet-stream'));res.end(d)})});
async function word(){const z=new JSZip();z.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+['1．测量物质的密度需要测出物体的质量和体积。','2．水吸收热量时温度变化与比热容有关。','答案解析部分','1．【答案】质量和体积','2．【答案】比热容'].map(t=>'<w:p><w:r><w:t>'+t+'</w:t></w:r></w:p>').join('')+'</w:body></w:document>');return z.generateAsync({type:'nodebuffer'})}
async function illustratedWord(index){
 const zip=new JSZip(),name='批量含图试卷'+index+'.docx';
 const image=Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==','base64'),Buffer.alloc(256*1024,index)]);
 zip.file('word/media/figure.png',image);
 zip.file('word/_rels/document.xml.rels','<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/figure.png"/></Relationships>');
 zip.file('word/document.xml',`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>
  <w:p><w:r><w:t>1．如图装置编号 ${index}，写出观察现象。</w:t></w:r></w:p>
  <w:p><w:r><w:drawing><a:blip r:embed="rId1"/></w:drawing></w:r></w:p>
  <w:p><w:r><w:t>2．量筒编号 ${index}，写出其分度值。</w:t></w:r></w:p>
 </w:body></w:document>`);
 return {name,mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await zip.generateAsync({type:'nodebuffer'})};
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const context=await browser.newContext({viewport:{width:1440,height:960}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 const base='http://127.0.0.1:'+server.address().port+'/question-bank/';await page.goto(base);await page.waitForSelector('.bank-ws-panel');
 await page.getByRole('button',{name:'新建学年／年级题库'}).click();
 await page.getByRole('button',{name:'创建并进入'}).click();
 await page.waitForSelector('#fileInput',{state:'attached'});
 if(process.env.MANAGEMENT_SCREENSHOT_DIR){const font=fs.readFileSync(path.resolve(root,'../browser-qa/NotoSansSC.ttf'));await page.addStyleTag({content:'@font-face{font-family:ManagementQA;src:url(data:font/ttf;base64,'+font.toString('base64')+')}body,button,input,select{font-family:ManagementQA,sans-serif!important}'});await page.evaluate(()=>document.fonts.ready);}
 assert.equal(await page.locator('.top-actions>button').count(),5);assert.equal(await page.locator('.bank-query-main input[type=file]').count(),0);assert.equal(await page.locator('#backupBtn').count(),0);
 await page.waitForFunction(()=>document.getElementById('count').textContent==='共 0 道');
 await page.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open(PhysicsBankWorkspace.current().dbName);
  open.onsuccess=()=>{
   const connection=open.result,tx=connection.transaction('questions','readwrite'),store=tx.objectStore('questions');
   const privateStem='只保留在浏览器的原题文本，用来检验复制的汇总不会包含题干。';
   const image={data:'data:image/png;base64,PRIVATEIMAGE'};
   store.put({id:'1',type:'选择题',stem:privateStem,assessment_ids:['task:辨析做功改变内能']});
   store.put({id:'2',type:'实验题',stem:privateStem,parts:[{id:'a',stem:'如图',images:[image]},{id:'b',stem:'写出结论'}],
    knowledgeMappingV1:{parts:[{part_id:'b',task_context:{task:'写出私有具体考法'}}]}});
   store.put({id:'3',type:'作图题',stem:'3. （2分） <img src="data:image/png;base64,SECRET">'});
   store.put({id:'4',type:'实验题',stem:'如图所示',images:[image],assessment_ids:['experiment']});
   store.put({id:'5',type:'选择题',stem:privateStem,answerImages:[image]});
   store.put({id:'archive',archivedAsDuplicate:true,stem:privateStem,images:[image]});
   for(let i=5;i<5700;i++)store.put({id:'bulk-'+i,type:'填空题',stem:privateStem});
   tx.oncomplete=()=>{connection.close();resolve();};tx.onabort=()=>reject(tx.error);
  };
  open.onerror=()=>reject(open.error);
 }));
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 await page.click('#practiceDiagnosticButton');
 await page.click('#practiceDiagnosticRun');
 await page.waitForFunction(()=>document.getElementById('practiceDiagnosticStatus').textContent.startsWith('已扫描'));
 await page.keyboard.press('Escape');
 await page.click('#practiceDiagnosticButton');
 await page.click('#practiceDiagnosticRun');
 await page.waitForSelector('#practiceDiagnosticReport',{state:'visible'});
 const diagnostic=await page.locator('#practiceDiagnosticReport').inputValue();
 assert.match(diagnostic,/有效题目　5,700 道（另跳过 1 条/);
 assert.match(diagnostic,/已标具体考法　2 道，其中整题或全部小问已标 1 道/);
 assert.match(diagnostic,/未标具体考法，但有题干文字　5,697 道/);
 assert.match(diagnostic,/未标具体考法，且无题干文字　1 道/);
 assert.match(diagnostic,/整题或小问已标具体考法　2 \/ 5,701 项/);
 assert.match(diagnostic,/含题图　3 道\n  无题干文字　1 道\n  题干文字很少.*　1 道/);
 assert.match(diagnostic,/实验题 \| 2 \| 1 \| 1/);
 assert.doesNotMatch(diagnostic,/只保留在浏览器|PRIVATEIMAGE|SECRET|写出私有具体考法/);
 await page.click('#practiceDiagnosticCopy');
 await page.waitForFunction(()=>document.getElementById('practiceDiagnosticStatus').textContent==='已复制统计汇总。');
 assert.equal((await page.evaluate(()=>navigator.clipboard.readText())).replace(/\r\n/g,'\n'),diagnostic);
 await page.keyboard.press('Escape');
 await page.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open(PhysicsBankWorkspace.current().dbName);
  open.onsuccess=()=>{
   const connection=open.result,tx=connection.transaction('questions','readwrite'),store=tx.objectStore('questions');
   store.clear();tx.oncomplete=()=>{connection.close();resolve();};tx.onabort=()=>reject(tx.error);
  };
  open.onerror=()=>reject(open.error);
 }));
 const readAll=table=>page.evaluate(table=>new Promise(resolve=>{const r=indexedDB.open(PhysicsBankWorkspace.current().dbName);r.onsuccess=()=>{const req=r.result.transaction(table).objectStore(table).getAll();req.onsuccess=()=>{r.result.close();resolve(req.result)}}}),table);
 async function preview(file){await page.click('#addQuestionsBtn');await page.locator('#fileInput').setInputFiles(file);await page.waitForFunction(()=>!document.querySelector('#bmApply').hidden&&!document.querySelector('#bmApply').disabled)}
 async function apply(){await page.click('#bmApply');await page.waitForFunction(()=>document.querySelector('#bmImportStatus').textContent.startsWith('处理完成'));}
 const data=await word(),doc={name:'深圳市示例学校八年级期中考试.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:data};
 await preview(doc);if(process.env.MANAGEMENT_SCREENSHOT_DIR){fs.mkdirSync(process.env.MANAGEMENT_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.MANAGEMENT_SCREENSHOT_DIR,'word-preview.png')})}assert.match(await page.locator('#bmPreview').innerText(),/预计新增 2 道/);assert.equal((await readAll('questions')).length,0,'preview must not write questions');await apply();await page.getByRole('button',{name:'识别本批考点'}).click();await page.locator('#bmResult').getByText('AI 考点识别',{exact:true}).waitFor();await page.click('#bmViewAdded');assert.equal(await page.locator('#count').innerText(),'共 2 道');assert.match(await page.locator('.qsource strong').first().innerText(),/深圳市示例学校/);
 let qs=await readAll('questions');assert.equal(qs[0].source,doc.name);assert.ok(qs.every(q=>q.answer));const first=qs.find(q=>q.sourceNo==='1');
 await preview({...doc,name:'深圳市另一学校月考试卷.docx'});assert.match(await page.locator('#bmPreview').innerText(),/预计新增 0 道，合并或更新 2 道/);await apply();await page.click('[data-bm-close="bankImportDialog"]');assert.equal((await readAll('questions')).length,2);qs=await readAll('questions');assert.ok(qs.every(q=>q.sourceRefs.length===2));
 await page.click('#resetFiltersBtn');await page.click('#moreFiltersBtn');await page.selectOption('#sourceFilter','深圳市另一学校月考试卷.docx');assert.equal(await page.locator('.qcard').count(),2);await page.fill('#search','另一学校');assert.equal(await page.locator('.qcard').count(),2);await page.click('#resetFiltersBtn');
 await page.locator('[data-edit="'+first.id+'"]').click();await page.locator('#teMeta').evaluate(e=>e.open=true);await page.fill('#teSourceTitle','深圳市某中学期中考试（补充名称）');await page.locator('[data-field="answer"]').fill('教师修改后的密度答案');await page.locator('[data-action="save"]').click();await page.waitForFunction(()=>document.querySelector('#teStatus').textContent.includes('正式版本已保存'));await page.locator('[data-action="close"]').click();
 await page.fill('#search','补充名称');assert.equal(await page.locator('.qcard').count(),1);await page.click('#resetFiltersBtn');
 await page.click('#qualityReviewBtn');await page.waitForFunction(()=>document.querySelector('#qualityReviewDialog').open&&document.querySelector('#questionBankHome').hidden);await page.selectOption('#qrScope','all');await page.fill('#qrSearch','补充名称');assert.match(await page.locator('#qrList').textContent(),/某中学期中考试/);await page.fill('#qrSearch','另一学校');assert.equal(await page.locator('#qrList button').count(),2);await page.click('#qrClose');await page.waitForFunction(()=>!document.querySelector('#questionBankHome').hidden);
 // Standard bank ZIP still uses the protected updater, not backup restoration.
 qs=await readAll('questions');const z=new JSZip(),newQ={id:'MANAGEMENT-NEW',source:'新增题包.docx',sourceNo:'3',stem:'平面镜成像时像与物体到镜面的距离相等。',answer:'相等',type:'填空题',tags:[],images:[],answerImages:[],revision:1};
 z.file('bank.json',JSON.stringify({format:'physics-training-bank-v1',bankVersion:'20261014-management-test',questions:[{...qs.find(q=>q.id===first.id),answer:'包内旧答案',revision:99},newQ]}));
 await preview({name:'修订题库20261014.zip',mimeType:'application/zip',buffer:await z.generateAsync({type:'nodebuffer'})});assert.match(await page.locator('#bmPreview').innerText(),/题库更新包/);await apply();assert.match(await page.locator('#bmResult').innerText(),/冲突保留 1 道/);assert.equal((await readAll('questions')).find(q=>q.id===first.id).answer,'教师修改后的密度答案');await page.click('#bmViewAdded');assert.equal(await page.locator('.qcard').count(),1);assert.match(await page.locator('#results').innerText(),/平面镜/);
 await page.click('#bankManageBtn');await page.waitForSelector('#bmHistory .bm-record');assert.match(await page.locator('#bmHistory').innerText(),/修订题库20261014/);
 await page.fill('#bmPaperSearch','另一学校');
 assert.equal(await page.locator('#bmHistory .bm-record:visible').count(),1);
 await page.fill('#bmPaperSearch','不存在的试卷');
 assert.equal(await page.locator('#bmHistory .bm-record:visible').count(),0);
 await page.fill('#bmPaperSearch','');
 const original=page.waitForEvent('download');
 await page.locator('#bmHistory .bm-record').filter({hasText:'深圳市另一学校'}).getByText('下载原始 Word').click();
 assert.deepEqual(fs.readFileSync(await (await original).path()),Buffer.from(data));
 const download=page.waitForEvent('download');await page.click('#backupZipBtn');const dl=await download,backupBytes=fs.readFileSync(await dl.path()),backupZip=await JSZip.loadAsync(backupBytes),backup=await page.evaluate(async bytes=>(await PhysicsBankPackage.read(new File([new Uint8Array(bytes)],'backup.zip'))).bank,Array.from(backupBytes));assert.ok(backupZip.file('manifest.json'));assert.equal(backup.questions.length,3);assert.ok(backup.settings.find(s=>s.id==='bankImportHistoryV1').value.length===3);
 // Clear this isolated test database, then restore all personal data through UI.
 await page.evaluate(()=>new Promise(resolve=>{const r=indexedDB.open(PhysicsBankWorkspace.current().dbName);r.onsuccess=()=>{const tx=r.result.transaction(['questions','events','settings'],'readwrite');['questions','events','settings'].forEach(s=>tx.objectStore(s).clear());tx.oncomplete=()=>{r.result.close();resolve()}}}));await page.reload();await page.waitForSelector('#restoreInput',{state:'attached'});await page.click('#bankManageBtn');await page.locator('#restoreInput').setInputFiles({name:'个人完整备份.zip',mimeType:'application/zip',buffer:backupBytes});await page.waitForSelector('[data-backup-mode]');assert.equal(await page.locator('[data-backup-mode]').inputValue(),'restore');await apply();assert.equal((await readAll('questions')).length,3);assert.equal((await readAll('questions')).find(q=>q.id===first.id).sourceTitle,'深圳市某中学期中考试（补充名称）');assert.equal((await readAll('questions')).find(q=>q.id===first.id).answer,'教师修改后的密度答案');await page.click('[data-bm-close="bankImportDialog"]');await page.click('#bankManageBtn');await page.waitForSelector('#bmHistory .bm-record');assert.match(await page.locator('#bmHistory').innerText(),/深圳市另一学校/);await page.click('[data-bm-close="bankManageDialog"]');
 // Backups selected from Add default to question merge, so old personal edits cannot overwrite current content.
 const old={...backup,questions:backup.questions.map(q=>q.id===first.id?{...q,answer:'旧备份答案'}:q)};
 await preview({name:'旧个人备份.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(old))});assert.equal(await page.locator('[data-backup-mode]').inputValue(),'merge');await apply();assert.equal((await readAll('questions')).find(q=>q.id===first.id).answer,'教师修改后的密度答案');await page.click('[data-bm-close="bankImportDialog"]');
 await page.click('#addQuestionsBtn');await page.click('#newQuestionBtn');await page.locator('[data-field="stem"]').fill('粘贴新增的声学题：声音传播需要介质。');await page.locator('[data-field="answer"]').fill('需要介质');await page.locator('[data-action="save"]').click();await page.waitForFunction(()=>document.querySelector('#teStatus').textContent.includes('正式版本已保存'));await page.locator('[data-action="close"]').click();assert.equal((await readAll('questions')).length,4);
 await page.click('#addQuestionsBtn');const batchFiles=['批量A.json','批量B.json','批量C.json'].map((name,i)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify([{stem:i===2?'根据光的反射定律判断反射光线的传播方向。':'判断温度变化与热量的关系，说明物理过程。',answer:'批量导入答案',sourceNo:'1'}]))}));await page.locator('#fileInput').setInputFiles(batchFiles);await page.waitForFunction(()=>!document.querySelector('#bmApply').hidden&&!document.querySelector('#bmApply').disabled);await apply();assert.equal((await readAll('questions')).length,6);await page.click('#bmViewAdded');assert.equal(await page.locator('.qcard').count(),2,'batch view includes additions from all selected files');await page.click('#resetFiltersBtn');
 await page.click('#addQuestionsBtn');await page.locator('#fileInput').setInputFiles({name:'错误.zip',mimeType:'application/zip',buffer:await new JSZip().generateAsync({type:'nodebuffer'})});await page.waitForFunction(()=>document.querySelector('#bmImportStatus').textContent.includes('无法识别'));
 assert.match(await page.locator('#bmImportStatus').innerText(),/无法识别/);assert.equal(await page.locator('#bmApply').isVisible(),false);assert.equal((await readAll('questions')).length,6);await page.click('[data-bm-close="bankImportDialog"]');
 await page.click('#resetFiltersBtn');
 const searchQuestions=[
  '说明内燃机排放尾气的过程。','某供热装置的热效率是多少？',
  '比较内燃机的热效率，并说明冷却液的作用。','估算内燃机的热效率。','独立完成电路图。'
 ].map((stem,i)=>({stem,answer:'略',sourceNo:String(i+1),type:'填空题'}));
 await preview({name:'关键词排序验收.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(searchQuestions))});
 await apply();await page.click('#bmViewAdded');
 const search=page.locator('#search'),keywords=page.locator('#searchKeywords .bank-search-keyword');
 const stems=()=>page.locator('#results .qcard .qstem').allTextContents();
 async function keyword(value){await search.fill(value);await search.press('Enter');}
 await search.fill('内燃机');await search.dispatchEvent('keydown',{key:'Enter',isComposing:true});assert.equal(await keywords.count(),0);
 await search.press('Enter');assert.equal(await keywords.count(),1);assert.equal(await search.inputValue(),'');
 await keyword('热效率');assert.equal(await keywords.count(),2);
 let found=await stems();assert.equal(found.length,4);
 assert.ok(found.slice(0,2).every(stem=>stem.includes('内燃机')&&stem.includes('热效率')));
 assert.ok(found.slice(2).every(stem=>stem.includes('内燃机')!==stem.includes('热效率')));
 await keyword('冷却液');assert.match((await stems())[0],/冷却液/);assert.equal(await keywords.count(),3);
 await page.getByRole('button',{name:'移除关键词 冷却液'}).click();
 await page.getByRole('button',{name:'编辑关键词 热效率'}).click();
 const editor=page.getByRole('textbox',{name:'修改关键词'});
 await editor.fill('尾气');await editor.press('Escape');assert.equal(await page.getByRole('button',{name:'编辑关键词 热效率'}).count(),1);
 await page.getByRole('button',{name:'编辑关键词 热效率'}).click();
 await editor.fill('尾气');await editor.press('Enter');assert.equal(await keywords.count(),2);assert.match((await stems())[0],/尾气/);
 await keyword('内燃机');assert.equal(await keywords.count(),2);
 await page.setViewportSize({width:390,height:844});
 await keyword('这是一条用于验证窄屏换行的较长检索词');
 assert.equal(await page.locator('#bankSearchField').evaluate(field=>field.scrollWidth>field.clientWidth+1),false);
 await page.click('#resetFiltersBtn');assert.equal(await keywords.count(),0);assert.equal(await search.inputValue(),'');
 for(const viewport of [{width:1366,height:768},{width:390,height:844}]){await page.setViewportSize(viewport);if(process.env.MANAGEMENT_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.MANAGEMENT_SCREENSHOT_DIR,'home-'+viewport.width+'.png')});await page.click('#bankManageBtn');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);const bounds=await page.locator('#bankManageDialog').boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=viewport.width+1);if(process.env.MANAGEMENT_SCREENSHOT_DIR){fs.mkdirSync(process.env.MANAGEMENT_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.MANAGEMENT_SCREENSHOT_DIR,'manage-'+viewport.width+'.png')})}await page.keyboard.press('Escape')}
 await page.setViewportSize({width:1440,height:960});
 const papers=await Promise.all([1,2,3,4,5,6].map(illustratedWord));
 await page.evaluate(()=>{
  const table=IDBObjectStore.prototype,readAll=table.getAll,put=table.put,openZip=JSZip.loadAsync;
  window.importProbe={wholeBankReads:0,docxReads:0,failFile:''};
  table.getAll=function(...args){if(this.name==='questions')window.importProbe.wholeBankReads++;return readAll.apply(this,args);};
  table.put=function(record,...args){
   if(this.name==='questions'&&record.source===window.importProbe.failFile&&String(record.sourceNo)==='2')throw new Error('模拟单份试卷写入失败');
   return put.call(this,record,...args);
  };
  JSZip.loadAsync=function(...args){window.importProbe.docxReads++;return openZip.apply(this,args);};
  window.restoreImportProbe=()=>{table.getAll=readAll;table.put=put;JSZip.loadAsync=openZip;return window.importProbe;};
 });
 await preview(papers.slice(0,4));
 await page.getByRole('button',{name:'移除此文件：'+papers[1].name}).click();
 await apply();
 assert.deepEqual(await page.locator('#bmResult h3').allTextContents(),[papers[0].name,papers[2].name,papers[3].name]);
 await page.click('[data-bm-close="bankImportDialog"]');
 await preview(papers.slice(4));
 await page.evaluate(name=>{window.importProbe.failFile=name;},papers[5].name);
 await page.click('#bmApply');
 await page.getByText('部分处理未完成，请查看上方结果。',{exact:true}).waitFor();
 assert.match(await page.locator('#bmResult').innerText(),/模拟单份试卷写入失败/);
 const probe=await page.evaluate(()=>window.restoreImportProbe());
 assert.equal(probe.wholeBankReads,0,'import must not reload the whole set of questions');
 assert.equal(probe.docxReads,11,'check each selected file, then reopen just the files that reach import');
 const savedPapers=(await readAll('questions')).filter(q=>q.source.startsWith('批量含图试卷'));
 assert.equal(savedPapers.length,8);
 assert.equal(savedPapers.filter(q=>q.images?.[0]?.data?.length>300000).length,4);
 assert.ok(savedPapers.every(q=>q.source!==papers[1].name&&q.source!==papers[5].name),'removed file is skipped and failed file rolls back');
 await page.click('[data-bm-close="bankImportDialog"]');
 await page.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open(PhysicsBankWorkspace.current().dbName);
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction('questions','readwrite'),store=tx.objectStore('questions');
   const stem='在阻值核验实验中，断开开关，核对电表量程后接通电路，比较两组数据并写出实验结论。';
   store.put({id:'NEAR-A',source:'复核来源甲',sourceNo:'6',stem,answer:'略',type:'实验题'});
   store.put({id:'NEAR-B',source:'复核来源乙',sourceNo:'8',stem:stem.replace('核对','检查'),answer:'略',type:'实验题'});
   tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);
  };
 }));
 await page.reload();await page.locator('[data-edit="NEAR-A"]').waitFor();
 await page.click('#qualityReviewBtn');await page.locator('[data-dim="duplicate"]').click();await page.fill('#qrSearch','阻值核验实验');
 assert.equal(await page.locator('#qrList [data-id="NEAR-A"]').getAttribute('class'),'active');
 assert.equal(await page.locator('#qrPeerPicker').inputValue(),'NEAR-B');
 assert.match(await page.locator('#qrDuplicateScore').innerText(),/题干相似度 9\d\.\d%/);
 assert.equal((await readAll('questions')).find(q=>q.id==='NEAR-B').archivedAsDuplicate,undefined);
 await page.selectOption('#qrDuplicateVerdict','same');await page.locator('[data-save-all]').click();
 await page.getByText('没有符合条件的疑似重复题',{exact:true}).waitFor();
 const reviewed=await readAll('questions');
 assert.equal(reviewed.find(q=>q.id==='NEAR-B').archivedAsDuplicate.survivorId,'NEAR-A');
 assert.deepEqual(reviewed.find(q=>q.id==='NEAR-A').sourceRefs.map(ref=>[ref.file,ref.no]),[['复核来源甲','6'],['复核来源乙','8']]);
 assert.deepEqual(errors,[]);console.log('PASS: consolidated actions, DOCX preview/import, protected update, backup/restore/history, search and 90% duplicate review with both sources');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1;server.close()});
