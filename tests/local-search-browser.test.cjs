const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 const file=path.resolve(root,'.'+url.pathname.replace(/\/$/,'/index.html'));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
 res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html;charset=utf-8','.wasm':'application/wasm'})[path.extname(file)]||'application/octet-stream');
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
  await page.goto(host+'/local-search/');
  const one=page.locator('#after article').first();
  await one.waitFor();assert.match(await one.innerText(),/判断像距/);
  assert.match(await page.locator('#before article').first().innerText(),/性质/);
  assert.equal(await page.locator('#mode').count(),0);
  if(process.env.INSPECT)await page.screenshot({path:process.env.INSPECT+'local.png'});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('BGE 已参与'));
  assert.match(await one.innerText(),/判断像距/);
  for(const [i,label] of [[0,'先求总电阻'],[2,'阿基米德原理'],[3,/振动|音调|频率/],[4,/熔点|液化|凝华/]]){
   await page.locator('[data-index="'+i+'"]').click();
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('新版详细匹配'));
   assert.match(await one.innerText(),new RegExp(label));
  }
  await page.locator('[data-index="3"]').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('BGE 已参与'));
  for(const [grade,difficulty]of [['A','困难'],['C','容易'],['B','普通']]){
   await page.locator('#group').selectOption(grade);
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('BGE 已参与'));
   assert((await one.locator('b').innerText()).includes(difficulty),await one.innerText());
  }
  assert.deepEqual(await page.evaluate(()=>['A+','A-','B','C+','D','80–90%','60–80%','40–60%','全班','低分学生'].map(g=>LocalPractice.tier(g)?.code||'')),['A','A','B','C','C','A','B','C','','']);
  assert(requests.every(x=>x.startsWith(host+'/')));
  await page.setViewportSize({width:390,height:800});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const check=await page.evaluate(async()=>{
   const query={stem:'求水对体积为200立方厘米、浸没在水中的小球的浮力。'};
   const data=[{id:'1',stem:'一个浸没在水中的物体，体积为100立方厘米，求受到的浮力。'}];
   const count=async()=> (await LocalPractice.recommend('edit',data,query)).rows.length;
   const a=await count();data[0].stem='判断蜡烛通过平面镜所成像的性质。';
   const b=await count();data[0].archivedAsDuplicate={};const c=await count();
   const ctrl=new AbortController();ctrl.abort();
   const stop=await LocalPractice.recommend('edit',data,query,{},ctrl.signal).then(()=>false,e=>e.name==='AbortError');
   return [a,b,c,stop];
  });
  assert.deepEqual(check,[1,0,0,true]);
  await page.route('**/semantic-worker.js',route=>route.abort());
  await page.reload();await page.locator('#after article').first().waitFor();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('模型未加载'));
  assert.match(await one.innerText(),/判断像距/);
  // One score column represents two unrelated original paper questions.
  const sample={"11": "11.（3分）一段音乐公路上分布着间隔相同的凹槽，车轮经过凹槽时上下____从而发出声音。车辆行驶越快，音调越____。相邻凹槽相距0.06 m，车速为15 m/s，声音频率为____Hz。", "12": "12.（3分）厨房里的瓶装液化气采用____方法使气体液化。向冰块上撒盐，会使冰的熔点____。冰箱冷冻室中结霜是水蒸气发生什么物态变化？", "bank": ["拨动钢尺发出声音，钢尺振动得越快，音调越____。", "齿轮有40个齿，每秒转5圈，纸片接触齿轮发出的声音频率为多少赫兹？", "人说话的声音是声带的____产生的。", "汽车喇叭声太大，说明声音的哪个特性发生变化？", "冬天在路面积雪上撒盐，目的是改变雪的什么性质？", "钢瓶中储存的液化石油气，是通过什么方式变为液态的？", "冬季窗玻璃上的冰花，是水蒸气发生了哪种物态变化？", "雾是空气中水蒸气遇冷形成的，属于哪种物态变化？", "汽车在平直公路上匀速行驶，求汽车的速度。"]};
  const main=await browser.newPage({viewport:{width:1320,height:875}});
  main.on('pageerror',e=>errors.push(e.message));
  await main.goto(host+'/');await main.evaluate(()=>dataStartupPromise);
  await main.evaluate(async d=>{
   const batch={id:'merged',label:'合并计分测试',uploadedPdfs:[{fileName:'原卷.pdf',id:'paper',detectedSubject:'物理',status:'ready',markdown:d[11]+'\n'+d[12]}]};
   DataPool.batches.push(batch);DataPool.currentBatchId=batch.id;
   const questions=d.bank.map((stem,i)=>({id:'q'+i,stem,answer:'测试答案'}));
   PhysicsBankWorkspace.readForPractice=async()=>({id:'school',name:'物理题库',questions,events:[]});
   const container=document.createElement('div');container.id='case';container.style.cssText='position:fixed;inset:0;z-index:99999;overflow:auto;background:white';document.body.append(container);
   const item={batchId:batch.id,subjectName:'物理',itemName:'11、12'};
   window.mergedTest=async (mode,group='全班')=>{
    localStorage.setItem('physics-practice:mode',mode);
    await PracticePanel.fromExam(container,item,[],group,{precision:true});
   };
   window.testCase={batch,item,questions};
   await mergedTest('local');
  },sample);
  const cards=main.locator('#case [data-paper-major]');
  const checkBoth=async()=>{
   assert.equal(await cards.count(),2,await main.locator('#case').innerText());
   assert.match(await cards.nth(0).innerText(),/频率|音调|振动/);
   assert.doesNotMatch(await cards.nth(0).innerText(),/钢瓶|冰花|撒盐/);
   assert.match(await cards.nth(1).innerText(),/钢瓶|冰花|撒盐/);
   assert.doesNotMatch(await cards.nth(1).innerText(),/钢尺|齿轮|人说话/);
  };
  await checkBoth();
  await main.evaluate(()=>{
   const row={姓名:'测试学生',班级:'801'},score={row,rate:.5,score:3};
   const q={title:'11、12',scoreHeader:'物理_11、12（6分）',students:[score]};
   collectiveHeatmapContext={batchId:'merged',subjectName:'物理',threshold:.6,fd:{nameField:'姓名',classField:'班级'},
    rows:[{label:'全班',rows:[row]}],questions:[{q,label:'11、12题',cells:[{qStudents:[score],avgRate:.5}],individualEntry:{affected:[score]}}]};
   showCollectiveHeatmapCellDetail(0,0);
   document.querySelector('[data-heat-practice]').click();
  });
  await main.locator('[data-heat-results] [data-paper-major="12"] article').first().waitFor({timeout:5000});
  assert(await main.locator('[data-heat-results] [data-paper-major="11"] article').count()>0);
  await main.evaluate(()=>mergedTest('semantic'));await checkBoth();
  await main.waitForFunction(()=>!document.querySelector('#case').textContent.includes('正在优化'));
  assert.equal(await main.evaluate(()=>localStorage.getItem('physics-practice:mode')),'local');
  await checkBoth();
  // No markdown. Recover native text within each reviewed crop, excluding the other row.
  await main.evaluate(async d=>{
   const {batch}=testCase;batch.uploadedPdfs[0].markdown='';
   batch.notebookCropReviews={};
   for(const major of [11,12]){
    batch.notebookCropReviews[JSON.stringify(['物理',String(major)])]={confirmed:true,scoreColumns:['11、12'],fileId:'paper',fileName:'原卷.pdf',
     regions:[{page:1,x:0,y:major===11?.1:.5,w:1,h:.3}]};
   }
   window.notebookPdfBytes=()=>new Uint8Array([1,2,3]);
   const doc={getPage:async()=>({getViewport:()=>({width:1000,height:1000,convertToViewportPoint:(x,y)=>[x,y]}),
    getTextContent:async()=>({items:[11,12].map(no=>({str:d[no],transform:[0,0,0,10,20,no===11?200:600],width:800,height:10}))})}),destroy:async()=>{}};
   window.pdfjsLib={getDocument:()=>({promise:Promise.resolve(doc)})};
   await mergedTest('local');
  },sample);
  await checkBoth();
  // Scans with no text must not trigger paid calls. Two different, confirmed images.
  await main.evaluate(async()=>{
   window.notebookReviewedText=async()=>'';
   window.notebookReviewedSnapshots=async ref=>['data:image/png;base64,'+btoa(String(ref.paperMajor))];
   PracticeAPI.remember({...AiPracticeCore.presets.deepseek,apiKey:'MOCK-KEY'});
   window.calls=[];window.preferred=[];
   AiPracticeCore.chat=async(cfg,messages)=>{
    const input=messages[1].content,doc=JSON.parse(input[0].text);
    const n=atob(input.find(b=>b.type==='image_url').image_url.url.split(',')[1]);
    calls.push([n,!!doc.candidates]);
    if(doc.candidates)preferred.push(doc.preferredDifficulty);
    if(doc.candidates)return JSON.stringify({ids:n==='11'?['q0']:[]});
    return JSON.stringify({parts:[{task:n==='11'?'判断振动快慢对音调的影响':'判断撒盐对冰雪熔点的影响',steps:[],evidence:'试卷',image_required:true}]});
   };
   await mergedTest('local');
  });
  assert.deepEqual(await main.evaluate(()=>calls),[]);
  assert.equal(await main.locator('#case textarea').count(),2);
  await main.evaluate(()=>mergedTest('deepseek'));await checkBoth();
  assert.match(await cards.nth(1).innerText(),/AI 未选中 · 本地备选/);
  assert.deepEqual(await main.evaluate(()=>calls),[['11',false],['11',true],['12',false],['12',true]]);
  await main.evaluate(()=>mergedTest('local'));await checkBoth();
  assert.match(await cards.nth(0).innerText(),/复用已识别考点/);
  assert.equal(await main.evaluate(()=>calls.length),4);
  await main.evaluate(()=>mergedTest('deepseek','C+'));
  assert.equal(await main.locator('#case .practice-tier').innerText(),'基础 · 容易题优先');
  await main.evaluate(()=>mergedTest('deepseek','A'));
  assert.equal(await main.locator('#case .practice-tier').innerText(),'提升 · 困难题优先');
  assert.deepEqual(await main.evaluate(()=>preferred.slice(2)),['容易','容易','困难','困难']);
  await main.evaluate(()=>mergedTest('deepseek','C+'));
  assert.equal(await main.evaluate(()=>preferred.length),6,'same tier reuses the selection');
  await main.setViewportSize({width:390,height:800});
  assert(await main.locator('#case').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await main.close();
  console.log('PASS two independent question pools, text-layer recovery, per-major API images, empty selection fallback, cached scans');
  assert.deepEqual(errors,[]);
  console.log('PASS real BGE, same-origin only, five examples, mobile layout, edit/archive, abort and fallback');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
