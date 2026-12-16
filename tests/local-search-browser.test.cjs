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
  assert(!requests.some(x=>x.includes('.onnx')));
  if(process.env.INSPECT)await page.screenshot({path:process.env.INSPECT+'local.png'});
  await page.locator('#mode').selectOption('semantic');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('BGE 已参与'));
  assert.match(await one.innerText(),/判断像距/);
  for(const [i,label] of [[0,'先求总电阻'],[2,'阿基米德原理']]){
   await page.locator('[data-index="'+i+'"]').click();
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('BGE 已参与'));
   assert((await one.innerText()).includes(label));
  }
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
  await page.locator('#mode').selectOption('semantic');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('模型未加载'));
  assert.match(await one.innerText(),/判断像距/);
  assert.deepEqual(errors,[]);
  console.log('PASS real BGE, same-origin only, three methods, mobile layout, edit/archive, abort and fallback');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
