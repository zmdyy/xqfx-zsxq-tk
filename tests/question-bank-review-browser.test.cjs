'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{const u=decodeURIComponent(req.url.split('?')[0]),file=path.resolve(root,'.'+u+(u.endsWith('/')?'index.html':''));if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}fs.readFile(file,(e,data)=>{if(e){res.writeHead(404).end();return;}res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json','.css':'text/css'}[path.extname(file)]||'application/octet-stream'));res.end(data);});});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{}),args:['--no-sandbox']});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const url='http://127.0.0.1:'+server.address().port+'/question-bank/';await page.goto(url);await page.waitForFunction(()=>document.querySelector('#conceptFilter').options.length>200);
  assert.equal(await page.locator('#qualityReviewDialog').isVisible(),false,'closed audit dialog must not occupy the homepage');
  await page.evaluate(()=>new Promise(r=>{const req=indexedDB.open('PhysicsTrainingBankV1');req.onsuccess=()=>{const db=req.result,tx=db.transaction('questions','readwrite');for(const id of ['A','B'])tx.objectStore('questions').put({id,stem:'一个电路实验如图所示，比较接线方法是否正确。',answer:'根据电路接线判断，F=；\nη=。',tags:['电路'],type:'实验题',images:[],answerImages:[],review:'pending',revision:1});tx.oncomplete=()=>{db.close();r()}}}));
  await page.reload();await page.waitForSelector('.qcard');await page.click('#qualityReviewBtn');
  const positions=page.locator('[data-issue-select]');
  await positions.nth(0).click();assert.equal(await positions.nth(0).getAttribute('aria-pressed'),'true');
  await positions.nth(1).focus();await page.keyboard.press('Enter');
  assert.equal(await page.locator('[data-issue-select].active').count(),1);assert.equal(await positions.nth(1).getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('.qr-current-issue').count(),1);assert.ok((await page.locator('.qr-selected-position').innerText()).includes('当前选中'));
  await page.locator('[data-dim="formula"]').click();await page.fill('#qrNote','尚未保存的教师修改');
  await page.locator('[data-issue-select]').nth(0).click();await page.locator('[data-issue-select]').nth(1).click();
  assert.equal(await page.locator('#qrNote').inputValue(),'尚未保存的教师修改','selecting evidence must not discard unsaved teacher input');
  await page.locator('[data-dim="overview"]').click();await page.locator('[data-issue-select]').last().click();
  assert.equal(await page.locator('[data-issue-select].active').count(),1);assert.equal(await page.locator('.qr-current-issue').count(),0);assert.ok((await page.locator('.qr-selected-position').innerText()).includes('尚无精确定位'));
  await page.locator('[data-dim="duplicate"]').click();assert.equal(await page.locator('[data-duplicate-action]').count(),3);assert.equal(await page.locator('#qrDuplicateVerdict,#qrDuplicateKeep,[data-save-all]').count(),0);await page.fill('#qrNote','两道变式均保留');await page.locator('[data-duplicate-action="variation"]').click();await page.waitForFunction(()=>!document.querySelector('[data-duplicate-action]'));
  assert.equal(await page.locator('#qrScope').inputValue(),'risks','resolving a pair must not switch to all questions');
  await page.click('#qrClose');await page.reload();await page.waitForSelector('.qcard');await page.click('#qualityReviewBtn');await page.locator('[data-dim="duplicate"]').click();assert.equal(await page.locator('[data-duplicate-action]').count(),0,'resolved pair stays out of the attention queue after reload');await page.click('#qrClose');
  const readPair=()=>page.evaluate(()=>new Promise((resolve,reject)=>{const req=indexedDB.open('PhysicsTrainingBankV1');req.onsuccess=()=>{const db=req.result,tx=db.transaction('questions','readonly'),get=tx.objectStore('questions').getAll();tx.oncomplete=()=>{db.close();resolve(get.result)};tx.onerror=()=>reject(tx.error)}}));
  const retained=await readPair();for(const id of ['A','B']){const q=retained.find(x=>x.id===id);assert.equal(q.duplicatePairsV1['A|B'].verdict,'variation');assert.equal(q.duplicatePairsV1['A|B'].note,'两道变式均保留');assert.ok(!q.archivedAsDuplicate);}
  for(const choice of ['keep-a','keep-b']){
   await page.evaluate(choice=>new Promise(resolve=>{const req=indexedDB.open('PhysicsTrainingBankV1');req.onsuccess=()=>{const db=req.result,tx=db.transaction('questions','readwrite');for(const suffix of ['1','2'])tx.objectStore('questions').put({id:choice+suffix,source:choice+suffix+'.docx',sourceNo:'1',stem:choice==='keep-a'?'小明将盛水烧杯放在水平桌面上，探究液体压强与深度的关系。':'一辆汽车沿平直公路运动，求汽车发动机所做的功和功率。',answer:'根据题意计算。',tags:['电路'],type:'实验题',images:[],answerImages:[],review:'pending',revision:1});tx.oncomplete=()=>{db.close();resolve()}}}),choice);
   await page.reload();await page.waitForSelector('.qcard');await page.click('#qualityReviewBtn');await page.locator('[data-dim="duplicate"]').click();
   const peer=await page.locator('#qrPeerPicker').inputValue(),current=choice+(peer.endsWith('1')?'2':'1');
   assert.ok(peer.startsWith(choice));const survivor=choice==='keep-a'?current:peer,archived=survivor===peer?current:peer;
   await page.locator('[data-duplicate-action="'+choice+'"]').click();await page.waitForFunction(()=>!document.querySelector('[data-duplicate-action]'));
   const rows=await readPair(),kept=rows.find(x=>x.id===survivor),removed=rows.find(x=>x.id===archived);
   assert.ok(!kept.archivedAsDuplicate);assert.equal(removed.archivedAsDuplicate.survivorId,survivor);assert.equal(removed.archivedAsDuplicate.reversible,true);assert.equal(kept.sourceRefs.length,2);
   await page.click('#qrClose');
  }
  const updateResult=await page.evaluate(async()=>{
   const R=PhysicsQualityReview,png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==';
   let current=[{id:'format',stem:'重力G1',answer:'2N',tags:[],type:'填空题',review:'pending',revision:1,images:[],answerImages:[],qualityReviewV1:{formula:{status:'dismissed',reviewedAt:'2026-10-12'}}},{id:'media',stem:'原图保持一致',answer:'正确',tags:[],type:'作图题',review:'approved',revision:1,images:[{data:png,contentHash:'0123456789abcdef'}],answerImages:[],qualityReviewV1:{image:{status:'approved'}}},{id:'protected',stem:'教师手动修订',answer:'正确',tags:[],type:'填空题',review:'approved',revision:1,images:[],answerImages:[]}];
   current[1].qualityReviewV1.image.signature=R.signature(current[1],'image');
   const incoming=structuredClone(current);Object.assign(incoming[0],{stem:'重力G₁',revision:2,qualityFixes:[{field:'stem',before:'重力G1'}],qualityReviewV1:{formula:{status:'awaitingAcceptance'}}});incoming[1].images=[{ref:'media/same.png',contentHash:'f'.repeat(64)}];incoming[2].stem='与教师修改冲突';incoming[2].revision=2;
   const zip=new JSZip();zip.file('bank.json',JSON.stringify({format:'physics-training-bank-v1',bankVersion:'physics-bank-2026-10-12-v5',questions:incoming}));zip.file('media/same.png',png.split(',')[1],{base64:true});const file=new File([await zip.generateAsync({type:'blob'})],'V5.zip');
   const db=await new Promise(r=>{const req=indexedDB.open('PhysicsTrainingBankV1');req.onsuccess=()=>r(req.result)});
   const options={db,getQuestions:()=>current,setQuestions:q=>{current=q},getSetting:async()=>''};
   const first=await PhysicsBankVersionUpdate.update(file,options),after=structuredClone(current),second=await PhysicsBankVersionUpdate.update(file,options);db.close();return {first,second,after};
  });
  assert.equal(updateResult.first.updated,1);assert.equal(updateResult.first.conflicts,1);assert.equal(updateResult.second.updated,0,'repeat import must not reopen completed content repairs');assert.equal(updateResult.second.metadataSynced,0);
  const media=updateResult.after.find(q=>q.id==='media');assert.equal(media.review,'approved');assert.equal(media.qualityReviewV1.image.status,'approved');assert.ok(media.images[0].data.startsWith('data:image/png'));
  assert.equal(updateResult.after.find(q=>q.id==='format').qualityReviewV1.formula.status,'awaitingAcceptance');assert.equal(updateResult.after.find(q=>q.id==='protected').stem,'教师手动修订');assert.deepEqual(errors,[]);
  console.log('PASS: hidden audit dialog, persistent pair resolution, no repeated prompt, decoded media hash migration, protected teacher content and idempotent ZIP update');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
