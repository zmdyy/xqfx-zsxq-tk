const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 const file=path.resolve(root,'.'+url.pathname.replace(/\/$/,'/index.html'));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
 res.setHeader('Content-Type',({'.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.html':'text/html;charset=utf-8','.wasm':'application/wasm'})[path.extname(file)]||'application/octet-stream');
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-gpu']});
 try{
  const page=await browser.newPage({viewport:{width:1325,height:895}});
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>requests.push(r.url()));
  const host='http://127.0.0.1:'+server.address().port;
  const sample={"11": "11.（3分）一段音乐公路上分布着间隔相同的凹槽，车轮经过凹槽时上下____从而发出声音。车辆行驶越快，音调越____。相邻凹槽相距0.06 m，车速为15 m/s，声音频率为____Hz。", "12": "12.（3分）厨房里的瓶装液化气采用____方法使气体液化。向冰块上撒盐，会使冰的熔点____。冰箱冷冻室中结霜是水蒸气发生什么物态变化？", "bank": ["拨动钢尺发出声音，钢尺振动得越快，音调越____。", "齿轮有40个齿，每秒转5圈，纸片接触齿轮发出的声音频率为多少赫兹？", "人说话的声音是声带的____产生的。", "汽车喇叭声太大，说明声音的哪个特性发生变化？", "冬天在路面积雪上撒盐，目的是改变雪的什么性质？", "钢瓶中储存的液化石油气，是通过什么方式变为液态的？", "冬季窗玻璃上的冰花，是水蒸气发生了哪种物态变化？", "雾是空气中水蒸气遇冷形成的，属于哪种物态变化？", "汽车在平直公路上匀速行驶，求汽车的速度。"]};
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>console.error(e.message));
  await page.goto(host+'/');await page.evaluate(()=>dataStartupPromise);
  await page.evaluate(async d=>{
   const batch={id:'merged',label:'合并计分测试',uploadedPdfs:[{fileName:'原卷.pdf',id:'paper',detectedSubject:'物理',status:'ready',markdown:d[11]+'\n'+d[12]}]};
   DataPool.batches.push(batch);DataPool.currentBatchId=batch.id;
   const pic=document.createElement('canvas');pic.getContext('2d').fillRect(0,0,50,40);
   const questions=d.bank.map((stem,i)=>({id:'q'+i,stem,answer:'【答案】测试答案',review:'approved',images:[{data:pic.toDataURL()}],difficulty:['容易','普通','困难'][[1,2,0,0,1,0,2,0,0][i]]}));
   PhysicsBankWorkspace.readForPractice=async()=>({id:'school',name:'物理题库',questions,events:[]});
   PhysicsBankWorkspace.writeExport=async(id,r)=>window.lastExport=r;
   let saved='';
   window.AppCore={...AppCore,storage:{...AppCore.storage,workspaceId:()=>'grade8',workspaceLocalGet:()=>saved,workspaceLocalSet:(k,v)=>{saved=v;return true;}}};
   const rows=['甲','乙','丙','丁','戊','己'].map(name=>({姓名:'测试'+name,班级:'801'}));
   const scores=rows.slice(0,5).map((row,i)=>({row,rate:[.3,.7,.9,1,.4][i],score:i}));
   const q={title:'11、12',scoreHeader:'物理_11、12（6分）',students:scores};
   collectiveHeatmapContext={batchId:'merged',subjectName:'物理',threshold:.6,fd:{nameField:'姓名',classField:'班级'},
    rows:[{label:'全班',rows},{label:'C',rows:rows.slice(0,1)},{label:'B+',rows:rows.slice(1,2)},{label:'A',rows:rows.slice(2)}],
    questions:[{q,index:0,label:'11、12题',cells:[{qStudents:scores,avgRate:.5}],individualEntry:{affected:[]}}]};
   // Open the A group with only one checked student, including a full-mark override.
   const qm=collectiveHeatmapContext.questions[0];
   qm.cells[3]={qStudents:scores.slice(2),avgRate:.77};
   showCollectiveHeatmapCellDetail(0,3);
   document.querySelectorAll('[data-ai-student]').forEach(box=>box.checked=box.closest('tr').textContent.includes('测试丁'));
   document.querySelector('[data-tier-start]').click();
  },sample);
  const win=page.locator('.tier-dialog').first(),grid=win.locator('.tier-grid');
  try{
   await grid.locator('article').first().waitFor();
   const levels=()=>win.locator('.tier-members select').evaluateAll(ns=>ns.map(n=>n.value));
   assert.deepEqual(await levels(),['-1','2','-1','-1']);
   const top=grid.locator('section').last(),cards=top.locator('article');
   const before=await cards.allInnerTexts();
   await top.locator('.tier-more select').selectOption('1');
   await top.getByText('＋ 继续推荐').click();
   assert.equal(await cards.count(),3);
   assert.deepEqual((await cards.allInnerTexts()).slice(0,2),before);
   assert.match(await cards.last().innerText(),/原题 12/);
   assert.equal(new Set(await cards.locator(':scope > .tier-text').allTextContents()).size,3);
   await cards.last().getByText('移除').click();
   assert.equal(await cards.count(),2);
   await win.getByText('关闭',{exact:true}).click();
   await page.evaluate(()=>{
    document.querySelectorAll('[data-ai-student]').forEach(box=>box.checked=false);
    document.querySelector('[data-tier-start]').click();
   });
   await grid.locator('article').first().waitFor();
   assert.deepEqual(await levels(),['-1','-1','-1','-1']);
   assert(await win.getByText('导出共用卷').isDisabled());
   await win.getByText('关闭',{exact:true}).click();
   await page.evaluate(()=>TierPractice.open(collectiveHeatmapContext,0));
   await grid.locator('article').first().waitFor();
   await win.locator('[aria-label="筛选练习名单"]').selectOption('loss');
   assert.deepEqual(await levels(),['0','1','2','-1','1','-1']);
   await win.getByText('调整名单').click();
   await win.locator('.tier-members select').nth(4).selectOption('0');
   await win.getByText('调整名单').click();
   assert.match(await grid.innerText(),/基础 · 2 人/);
   for(const section of await grid.locator('section').all()){
    assert.match(await section.locator('article').first().innerText(),/振动|频率|音调|声带/);
    assert.match(await section.locator('article').last().innerText(),/冰花|钢瓶|撒盐|物态变化/);
   }
   assert.equal(await grid.evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),3);
   if(process.env.TIER_SCREENSHOT)await page.screenshot({path:process.env.TIER_SCREENSHOT});
   await grid.getByText('换题').first().click();
   await page.locator('.tier-picker input').fill('齿轮');
   if(!await page.locator('.tier-picker article').count())await page.locator('.tier-picker input').fill('钢尺');
   await page.locator('.tier-picker article button').first().click();
   const download=async save=>{
    const pending=page.waitForEvent('download');
    await win.getByText('直接导出 Word').click();
    const file=await pending;
    if(process.env.WORD_TEST_OUTPUT_DIR)await file.saveAs(path.join(process.env.WORD_TEST_OUTPUT_DIR,save+'.docx'));
    const zip=await require('../jszip.min.js').loadAsync(fs.readFileSync(await file.path()));
    const xml=await zip.file('word/document.xml').async('string');
    assert.match(xml,/a:blip r:embed/);assert.match(xml,/测试答案/);
    assert.doesNotMatch(xml,/测试丁|测试己/);
    return xml;
   };
   assert.equal(await win.locator('[aria-label="导出方式"]').inputValue(),'common');
   await win.getByText('打印预览').click();
   await page.locator('.precision-preview .common-roster').waitFor();
   assert.match(await page.locator('.common-roster').innerText(),/测试甲/);
   await page.locator('.precision-preview button').click();
   const event=page.waitForEvent('download');
   await win.getByText('导出共用卷').click();
   const file=await event;
   assert.match(file.suggestedFilename(),/共用练习.*zip$/);
   const unzip=require('../jszip.min.js');
   const pack=await unzip.loadAsync(fs.readFileSync(await file.path()));
   for(const [part,pattern] of [['student',/学生.*4份/],['teacher',/教师.*1份/]]){
    const bytes=await pack.file(pattern)[0].async('nodebuffer');
    if(process.env.WORD_TEST_OUTPUT_DIR)fs.writeFileSync(path.join(process.env.WORD_TEST_OUTPUT_DIR,part+'.docx'),bytes);
    const doc=await unzip.loadAsync(bytes);
    const body=await doc.file('word/document.xml').async('string');
    if(part==='student'){
     assert.doesNotMatch(body,/测试[甲乙丙丁戊己]|参考答案|测试答案|练习发放名单/);
     assert.match(body,/a:blip r:embed/);
    }else{
     assert.match(body,/练习发放名单[\s\S]*测试甲[\s\S]*参考答案[\s\S]*测试答案/);
     assert.doesNotMatch(body,/测试丁|测试己/);
     assert.match(body,/w:val="evenPage"/);
    }
   }
   await win.locator('[aria-label="导出方式"]').selectOption('0');
   const xml=await download('sets');
   assert.match(xml,/练习发放名单/);
   assert.equal((xml.match(/打印 \d 份/g)||[]).length,3);
   assert.equal((xml.match(/测试甲/g)||[]).length,1);
   assert.doesNotMatch(xml,/基础组|提升组|巩固组/);
   assert.equal(await page.evaluate(()=>PrecisionPractice.read().entries.length),0);
   await win.locator('[aria-label="导出方式"]').selectOption('1');
   const personal=await download('personal');
   assert.doesNotMatch(personal,/练习发放名单/);
   assert.match(personal,/姓名：测试甲/);
   await win.locator('[aria-label="导出方式"]').selectOption('2');
   const common=win.locator('.tier-info+div');
   if(await common.getByText('选题',{exact:true}).count()){
    await common.getByText('选题',{exact:true}).click();
    await page.locator('.tier-picker input').fill('喇叭声');
    await page.locator('.tier-picker article button').first().click();
   }
   assert.match(await download('mixed'),/练习发放名单/);
   assert(await page.evaluate(()=>window.lastExport.recipients.every(p=>p.itemIds.length===3)));
   await win.getByText('全部加入精准布置篮').click();
   await win.getByText('全部加入精准布置篮').click();
   assert.equal(await page.evaluate(()=>PrecisionPractice.stats(PrecisionPractice.read()).assignments),12);
   assert(!requests.some(url=>url.includes('api.deepseek.com')));
   await win.getByText('关闭',{exact:true}).click();
   // AI is an explicit, per-original enhancement. No recipients are sent.
   await page.evaluate(()=>{
    window.sent=[];
    AiPracticeCore.chat=async(cfg,messages)=>{
     const body=JSON.parse(messages[1].content[0].text);
     sent.push(body);
     if(body.candidates)return JSON.stringify({ids:[body.candidates[0].id]});
     return JSON.stringify({parts:body.parts.map(p=>({task:p.stem,steps:[],evidence:'测试'}))});
    };
    TierPractice.open(collectiveHeatmapContext,0);
   });
   await grid.locator('article').first().waitFor();
   await win.getByText('DeepSeek 优化',{exact:true}).click();
   await win.locator('input[type=password]').fill('mock-only');
   await win.getByText('用 DeepSeek 优化').click();
   await win.locator('.tier-info').filter({hasText:'DeepSeek 已完成'}).waitFor();
   const sent=await page.evaluate(()=>window.sent);
   assert.equal(sent.filter(r=>r.candidates).length,2);
   assert.doesNotMatch(JSON.stringify(sent),/测试[甲乙丙丁戊己]|801班/);
   await win.getByText('关闭',{exact:true}).click();
   // Exercise real score rows, table links and ECharts hit testing, without a mocked chart.
   await page.evaluate(()=>{
    const h='物理_11（3分）';
    getSelectedSubject=()=>'物理';
    getCollectiveFilteredData=()=>({headers:['姓名','班级',h,'物理_等级'],correctAnswerMap:{},fullScoreMap:{[h]:3},nameField:'姓名',classField:'班级',
     data:[{姓名:'测试甲',班级:'801',[h]:1,物理_等级:'C'},{姓名:'测试乙',班级:'801',[h]:2,物理_等级:'A'}]});
    const chart=document.getElementById('collectiveHeatmapChart');
    const mount=document.createElement('div');mount.style.cssText='position:fixed;inset:0;z-index:9999999';
    document.body.append(mount);mount.append(chart);
    renderCollectiveTables();renderCollectiveHeatmap();
    document.querySelector('#questionStatsTable .tier-link').click();
   });
   await grid.locator('article').first().waitFor();
   await win.locator('[aria-label="筛选练习名单"]').selectOption('loss');
   assert.match(await grid.innerText(),/提升 · 1 人/);
   await win.getByText('关闭',{exact:true}).click();
   await page.locator('#collectiveHeatmapChart svg text').filter({hasText:'11题'}).first().click();
   await grid.locator('article').first().waitFor();
   assert.match(await win.innerText(),/物理 11/);
   await win.getByText('关闭',{exact:true}).click();
   await page.goto(host+'/local-search/?example=sound');
   await page.locator('#after article').first().waitFor();
   assert.equal(await page.locator('[data-add-question]').count(),0);
   await page.evaluate(d=>PhysicsBankWorkspace.readForPractice=async()=>({id:'local',name:'本机',questions:d.bank.map((stem,i)=>({id:'q'+i,stem}))}),sample);
   await page.selectOption('#bank','own');
   await page.locator('#after [data-add-question]').first().click();
   assert.equal(await page.evaluate(()=>PracticeBasket.selected('local').length),1);
   assert.deepEqual(errors,[]);
   console.log('PASS multi-source grouping, editing, three Word modes, embedded images, isolated and ordinary baskets');
  }catch(e){console.error((await page.locator('dialog[open]').allInnerTexts()).join(' ').slice(-1100));throw e;}
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
