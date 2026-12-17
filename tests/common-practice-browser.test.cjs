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
  await page.goto(host+'/');await page.evaluate(()=>dataStartupPromise);
  page.setDefaultTimeout(14000);
  const result=await page.evaluate(()=>{
   const rows=Array.from({length:9},(_,i)=>({name:'学生'+(i+1),cls:'1'}));
   const make=(rates,title)=>({q:{title},cells:[{qStudents:rates.map((rate,i)=>({row:rows[i],rate}))}]});
   const q=make([2,4,4,5,5,6,6,6,6].map(n=>n/6),'11、12');
   const model={subjectName:'物理',batchId:'current',threshold:.6,questions:[q,make([.72,.85,.77,.79,.76,.81,.84,.85,.79],'10')],fd:{nameField:'name',classField:'cls'},rows:[{rows},{label:'A',rows}]};
   const normal=TierPractice.roster(model,q);
   const old=AppCore.storage.workspaceLocalGet,tags=AiPracticeUI.helpers.tags,batches=DataPool.batches;
   try{
    DataPool.batches=[{id:'past',combinedStudentData:[{name:'学生3',class:'1',subjects:{物理:{subScores:{'5':{score:1,maxScore:3}}}}}]},{id:'current'}];
    window.AppCore={...AppCore,storage:{...AppCore.storage,workspaceLocalGet:()=>JSON.stringify(['past','current'])}};
    AiPracticeUI.helpers.tags=()=>[{conceptId:'sound',scoreEligible:true}];
    const merged=TierPractice.roster(model,q)[2].repeated;
    q.q.title='11';
    const single=TierPractice.roster(model,q)[2].repeated;
    return {priorities:normal.map(p=>p.priority),selected:normal.filter(p=>p.level>=0).length,merged,single};
   }finally{DataPool.batches=batches;AiPracticeUI.helpers.tags=tags;AppCore.storage.workspaceLocalGet=old;}
  });
  assert.deepEqual(result,{priorities:[0,1,2,2,2,3,3,3,3],selected:1,merged:false,single:true});
  const sizes=[8,5,10,2,3,3,3,2,2,2,1,1];
  const groups=sizes.flatMap((n,i)=>Array(n).fill(i));
  const assignments=groups.map(g=>[1+g,13+(g%4),17+g%2]);
  const setup=async()=>{
   const rows=assignments.map((numbers,i)=>({name:'学生'+String(i+1).padStart(2,'0'),className:'1',numbers}));
   await page.evaluate(rows=>{
    let saved='';
    window.AppCore={...AppCore,storage:{...AppCore.storage,workspaceId:()=>'test',workspaceLocalGet:()=>saved,workspaceLocalSet:(k,v)=>{saved=v;return true;}}};
    const canvas=document.createElement('canvas');canvas.width=160;canvas.height=70;canvas.getContext('2d').fillRect(10,10,90,30);
    const questions=Array.from({length:18},(_,i)=>({id:'q'+(i+1),stem:'练习内容'+(i+1)+'。'+('测量并记录实验数据，结合所学知识解释观察到的现象。').repeat(5),
     answer:'【答案】教师答案'+(i+1)+'。',review:'approved',images:i===2?[{data:canvas.toDataURL()}]:[],answerImages:i===3?[{data:canvas.toDataURL()}]:[]}));
    PhysicsBankWorkspace.readForPractice=async()=>({id:'school',questions,events:[]});
    PhysicsBankWorkspace.writeExport=async(id,record)=>window.record=record;
    const perQuestion=questions.map((question,i)=>({question,people:rows.filter(r=>r.numbers.includes(i+1)),workspace:'test',bankId:'school',batchId:'demo',subject:'物理',itemName:'11'}));
    PrecisionPractice.addMany([...perQuestion,{...perQuestion[0],itemName:'12'}]);
    PrecisionPractice.open();
   },rows);
  };
  await setup();
  await page.getByText('预览共用卷',{exact:true}).click();
  await page.locator('.common-roster').waitFor();
  assert(await page.locator('.precision-preview .sheet[data-side=front]').count()>=2);
  await page.locator('.precision-preview button').click();
  const run=async layout=>{
   await page.selectOption('#pp-layout',layout);
   const event=page.waitForEvent('download');
   await page.getByText('导出共用卷',{exact:true}).click();
   const file=await event;
   const zip=require('../jszip.min.js'),pack=await zip.loadAsync(fs.readFileSync(await file.path()));
   assert.equal(Object.keys(pack.files).length,2);
   for(const [part,pattern] of [['student',/学生.*42份/],['teacher',/教师.*1份/]]){
    const bytes=await pack.file(pattern)[0].async('nodebuffer');
    if(process.env.WORD_TEST_OUTPUT_DIR)fs.writeFileSync(path.join(process.env.WORD_TEST_OUTPUT_DIR,part+'-'+layout+'.docx'),bytes);
    const doc=await zip.loadAsync(bytes),xml=await doc.file('word/document.xml').async('string');
    assert.equal((xml.match(/a:blip r:embed/g)||[]).length,1);
    if(part==='student'){
     assert.doesNotMatch(xml,/学生\d|参考答案|教师答案|练习发放名单/);
     assert.equal((xml.match(/练习内容/g)||[]).length,18);
    }else{
     assert.doesNotMatch(xml,/练习内容/);
     assert.equal((xml.match(/教师答案/g)||[]).length,18);
     assert.equal((xml.match(/学生\d+/g)||[]).length,42);
     assert.match(xml,/w:val="evenPage"/);
     const cells=[...xml.matchAll(/<w:tc>([\s\S]*?)<\/w:tc>/g)].map(m=>m[1].replace(/<[^>]+>/g,''));
     for(const [i,nums] of assignments.entries()){
      const k=cells.findIndex(v=>v.includes('学生'+String(i+1).padStart(2,'0')));
      assert(k>=0);assert.equal(cells[k+1],nums.join('、'));
     }
    }
   }
   assert.deepEqual(await page.evaluate(()=>record.commonQuestionOrder),Array.from({length:18},(_,i)=>'q'+(i+1)));
  };
  await run('single');await run('double');
  assert.deepEqual(errors,[]);
  console.log('PASS 9-person priorities, separate historical evidence, 42 assignments, two Word files, protected key and matching numbers');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
