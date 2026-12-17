'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;
 const file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
 res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json'}[path.extname(file)]||'application/octet-stream'));
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:1390,height:920}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.evaluate(()=>dataStartupPromise);
  page.setDefaultTimeout(5500);
  page.on('pageerror',e=>console.error(e.message));
  await page.evaluate(()=>{
    let saved='';
    window.AppCore={...AppCore,storage:{workspaceId:()=>'grade8',workspaceLocalGet:()=>saved,workspaceLocalSet:(k,v)=>{saved=v;return true;}}};
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    ctx.fillStyle='blue';ctx.fillRect(10,10,100,60);
    const question={id:'Q1',revision:1,type:'计算题',stem:'观察示意图\n（1）说明理由。\n（2）画出光路。',review:'approved',
      answer:'【答案】反射\n【解答】作法线',images:[{data:canvas.toDataURL()}],answerImages:[{data:canvas.toDataURL('image/webp')}]};
    window.PhysicsBankWorkspace={readForPractice:async()=>({questions:[question]}),writeExport:async(bank,record)=>window.savedRecord=record};
    PrecisionPractice.add({bankId:'bank',workspace:'grade8',batchId:'exam',itemName:'17',subject:'物理',question,
      people:['测试甲','测试乙'].map(name=>({className:'4',name}))});
    PrecisionPractice.open();
  });
  assert.equal(await page.inputValue('#pp-layout'),'auto');
  assert.equal(await page.inputValue('#pp-wordFlow'),'edit');
  await page.getByText('其他方式').click();
  await page.getByText('预览 A4',{exact:true}).click();
  const popup=page.locator('.precision-preview');
  await popup.locator('.sheet[data-side="front"]').first().waitFor();
  await popup.locator('.calc-space').waitFor();
  await popup.locator('select').selectOption({index:1});
  await page.waitForFunction(()=>document.querySelector('.precision-preview .sheet')?.textContent.includes(document.querySelector('.precision-preview select').value.split(' ').pop()));
  await popup.getByText('关闭').click();
  const download=async(label,name)=>{
    const event=page.waitForEvent('download');
    await page.getByText(label,{exact:true}).click();
    const file=await event.catch(async e=>{console.error(await page.locator('.precision-footer').innerText());throw e;});
    if(process.env.WORD_TEST_OUTPUT_DIR)await file.saveAs(path.join(process.env.WORD_TEST_OUTPUT_DIR,name+'.docx'));
    const zip=await require('../jszip.min.js').loadAsync(fs.readFileSync(await file.path()));
    return zip.file('word/document.xml').async('string');
  };
  await page.selectOption('#pp-layout','double');
  const xml=await download('按学生导出 Word','precision-double');
  assert.equal(xml.match(/r:embed=/g)?.length,4);
  assert.equal(xml.match(/w:num="2"/g)?.length,4);
  assert.match(xml,/w:val="oddPage"/);
  assert.equal(xml.match(/w:line="360" w:lineRule="exact"/g)?.length,12);
  assert.match(xml,/PhysicsStem/);assert.match(xml,/PhysicsAnswer/);
  assert.ok(await page.evaluate(()=>!!window.savedRecord));
  await page.selectOption('#pp-layout','auto');
  await page.uncheck('#pp-feedback');
  await page.uncheck('#pp-calcSpace');
  const group=await download('统一练习（名单封面）','precision-group');
  assert.equal(group.match(/r:embed=/g)?.length,2);
  assert.doesNotMatch(group,/完成后勾选|班班|w:line="360"/);
  for(const name of ['测试甲','测试乙'])assert.ok(group.includes(name));
  assert.deepEqual(errors,[]);
  console.log('PASS: precision preview, student switching, double columns, embedded WebP conversion and shared auto layout');
 }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;server.close();});
