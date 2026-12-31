'use strict';
const fs=require('fs'),os=require('os'),path=require('path'),http=require('http'),assert=require('assert/strict'),{chromium}=require('playwright'),JSZip=require('../jszip.min.js');
const root=path.resolve(__dirname,'..'),output=process.env.WORD_TEST_OUTPUT_DIR||fs.mkdtempSync(path.join(os.tmpdir(),'question-bank-word-'));
const server=http.createServer((req,res)=>{const u=decodeURIComponent(req.url.split('?')[0]),p=path.resolve(root,'.'+u+(u.endsWith('/')?'index.html':''));if(!p.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(p,(e,d)=>{if(e)return res.writeHead(404).end();res.setHeader('Content-Type',({'.js':'application/javascript','.css':'text/css','.html':'text/html;charset=utf-8','.json':'application/json'}[path.extname(p)]||'application/octet-stream'));res.end(d);});});
const image=(label,width=360,height=120)=>'data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'"><rect width="100%" height="100%" fill="'+(label==='A'?'#bce5dc':'#d9e8f7')+'"/><text x="155" y="90" font-size="60">'+label+'</text></svg>').toString('base64');
const q=(id,stem,answer='答案',more={})=>({id,source:'Word 排版验收样例',sourceNo:id,type:'综合题',stem,answer,images:[],answerImages:[],parts:[],tags:[],review:'approved',revision:1,...more});
(async()=>{
 fs.mkdirSync(output,{recursive:true});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];let confirmations=0;page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{confirmations++;return d.accept();});
 await page.goto('http://127.0.0.1:'+server.address().port+'/question-bank/?scoreWorkspace=word-test&scoreBatch=current');await page.waitForSelector('.bank-ws-panel');
 await page.getByRole('button',{name:'新建学年／年级题库'}).click();
 await page.fill('#bwy','2026—2027');await page.selectOption('#bwg','八年级');
 await page.getByRole('button',{name:'创建并进入'}).click();
 await page.waitForSelector('[data-concept-module="光学"]',{state:'attached'});
 const webp=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=480;canvas.height=150;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#214880';ctx.fillRect(0,0,480,150);
  return canvas.toDataURL('image/webp');
 });
 assert.match(webp,/^data:image\/webp;base64,/);
 const grayscale='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAAAwCAAAAADLfSATAAAAf0lEQVR4nO3VOw7AIAwDULvq/a+cLggJKUQdnKHFHhg68FQ+hoHeXM3zGzDwMmQvQGAvCADOoQmoIwBiDk0AopgfdNkdCRT3XgNohXSJlEK+B1U9SgDhT2xPkUq488+6AskAaT0lS6Stv19WhYE145hqG3QkAL/JBgwYMPAR4AHB5gtnYsX+mAAAAABJRU5ErkJggg==';
 const tablePictures=await page.evaluate(()=>Array.from({length:12},(_,i)=>{
  const canvas=document.createElement('canvas');canvas.width=320;canvas.height=430;
  const ctx=canvas.getContext('2d');ctx.fillStyle='hsl('+(i*27)+' 80% 57%)';ctx.fillRect(0,0,320,430);
  ctx.fillStyle='black';ctx.font='56px Arial';ctx.fillText('IMG-'+(i+1),10,200);
  return canvas.toDataURL('image/png');
 }));
 const tableText='首行题图 | 数值\n记录甲 | 2 N',tableKey=JSON.stringify([['首行题图','数值'],['记录甲','2N']]);
 const items=[q('FLOW',Array.from({length:10},(_,i)=>'题干段'+i+'：登月服由多层结构组成，包括舒适层、保暖层、水冷服、气密限制层和外保护层，请说明其作用。').join('\n'),Array.from({length:24},(_,i)=>'解析段'+i+'：根据已知条件分析物理量，写出关系式，再代入数据并说明计算结果。').join('\n')),
 q('OPTIONS','选择正确说法。\nA. 第一项的文字说明。\n这一段仍是A项的内容。\nB. 第二项的文字说明。 C. 第三项。 D. 第四项。','正确选项为A',{type:'选择题',images:[{data:image('B'),optionLabel:'B'},{data:image('A'),optionLabel:'A'}]}),
 q('COMPACT','观察下图的实验装置。','答案',{images:[
  {data:image('A',1600,600),placement:{kind:'start'}},
  {data:image('B',600,1800),placement:{kind:'end'}}
 ],answerImages:[{data:image('A',1600,600),displayWidth:320}]}),
 q('TABLE','读取实验数据并填写答题表。\n项目 | 数值\n电压 | \\(U_1=3\\)\n电流 | 0.2 A\n电阻 | 15 Ω','原生公式核对：\\(R_0^{\\prime}=\\frac{U_1}{I_1}\\)，\\(R_0=15\\,\\Omega\\)。'),
 q('FIFTH','观察水瓶琴的瓶口与水位，如图所示。','空气柱振动。',{
  images:[{data:webp.replace('image/webp','image/png')}],
  answerImages:[{data:webp}]
 }),
 q('CALC','电暖炉正常工作，请计算电能和效率。\n（1）求功率。\n（2）求加热效率。','【解答】能量转换：\\(W=Pt=UIt=I^2Rt=220\\times 2\\times 60=26400\\mathrm{J}=2.64\\times10^4\\mathrm{J}\\)',{type:'计算题',images:[{data:webp}]}),
 q('MANY',Array.from({length:75},(_,i)=>'续页题干'+String(i).padStart(3,'0')+'：根据实验装置分析物理过程，写出物理量之间的关系并说明实验现象。').join('\n'),Array.from({length:65},(_,i)=>'续页答案'+String(i).padStart(3,'0')+'：列出表达式并说明所用的物理规律，核对单位后计算。').join('\n')),
 q('HUGE','不可拆分答题表。\n项目 | 数值\n'+Array.from({length:65},(_,i)=>'实验'+i+' | 待填写').join('\n')),
 q('REFLECTION','在图中画出观察水面反射光的光路。','【解答】标出入射点并画出光线。',{type:'作图题',images:[{data:grayscale}],answerImages:[{data:grayscale}]}),
 q('TABLE-PICTURES','观察下表。\n'+tableText,'【答案】实验结果甲\n【解答】实验步骤乙\n【分析】额外说明丙',{
  images:tablePictures.map(data=>({data,displayWidth:350,placement:{kind:'table',tableKey,occurrence:0,row:0,column:0}}))
 })];
 await page.evaluate(qs=>new Promise(resolve=>{const r=indexedDB.open(PhysicsBankWorkspace.current().dbName);r.onsuccess=()=>{const tx=r.result.transaction('questions','readwrite');qs.forEach(q=>tx.objectStore('questions').put(q));tx.oncomplete=()=>{r.result.close();resolve();};};}),items);await page.reload();await page.waitForSelector('[data-add="FLOW"]');
 const grouped=[1,2,3].map(n=>q('MATERIAL'+n,'课间活动，请回答 1-3 题。\n独立问题'+n,'答案'+n,{source:'材料题测试.docx',sourceNo:n,images:[{data:grayscale},...(n===2?[{data:webp}]:[])]}));
 await page.evaluate(qs=>new Promise(resolve=>{const r=indexedDB.open(PhysicsBankWorkspace.current().dbName);r.onsuccess=()=>{
  const tx=r.result.transaction(['questions','settings'],'readwrite');qs.forEach(q=>tx.objectStore('questions').put(q));
  tx.objectStore('settings').put({id:'bankImportHistoryV1',value:[{fileName:qs[0].source,at:new Date().toISOString(),originalKey:'test-key'}]});
  tx.oncomplete=()=>{r.result.close();resolve()};
 }}),grouped);
 await page.reload();await page.waitForSelector('[data-add="FLOW"]');
 await page.click('#bankManageBtn');await page.getByText('按来源重组 Word',{exact:true}).click();
 const sourceDialog=page.locator('.preview-dialog[open]');
 await sourceDialog.locator('select[id$="layout"]').selectOption('double');
 await sourceDialog.getByText('导出 Word',{exact:true}).waitFor();
 const readyDownload=page.waitForEvent('download');await sourceDialog.getByText('导出 Word',{exact:true}).click();
 const rebuilt=await JSZip.loadAsync(fs.readFileSync(await (await readyDownload).path()));
 const rebuiltXML=await rebuilt.file('word/document.xml').async('string');
 assert.equal((rebuiltXML.match(/课间活动/g)||[]).length,1);assert.equal((rebuiltXML.match(/独立问题/g)||[]).length,3);
 assert.equal((rebuiltXML.match(/<a:blip /g)||[]).length,2);assert.match(rebuiltXML,/w:cols w:num="2"/);
 assert.equal(await sourceDialog.locator('[data-side="front"] img').count(),2);
 await sourceDialog.getByText('关闭',{exact:true}).click();await page.click('[data-bm-close="bankManageDialog"]');
 assert.equal(confirmations,1);confirmations=0;
 async function exportCase(ids,layout,name,named=false){
  if(await page.locator('#previewDialog').isVisible())await page.click('#previewCloseBtn');await page.click('#clearBasketBtn');for(const id of ids)await page.locator('[data-add="'+id+'"]').click();
  await page.selectOption('#layout',layout);await page.click('#previewBtn');await page.waitForFunction(()=>document.querySelector('#previewStatus').textContent.includes('采用'));
  if(ids.at(-1)==='FIFTH'){
   const figure=page.locator('#printPreview [data-side="front"] [data-question="5"] img');
   assert.equal(await figure.count(),1);
   assert.equal(await figure.evaluate(img=>img.naturalWidth),480,'browser decodes legacy media with the wrong MIME label');
  }
  const overflow=await page.locator('#previewStatus').getAttribute('data-overflow');
  const previewCount=await page.locator('#printPreview .paper-block img').count();
  await page.click('#previewExportBtn');await page.waitForSelector('#studentNameDialog[open]');
  if(named){
   await page.evaluate(async()=>{
    const writeBatches=(id,value)=>new Promise((resolve,reject)=>{
     const request=indexedDB.open(AppCore.storage.databaseName(id),1);
     request.onupgradeneeded=()=>request.result.createObjectStore('batches',{keyPath:'key'});
     request.onsuccess=()=>{
      const db=request.result,tx=db.transaction('batches','readwrite');
      tx.objectStore('batches').put({key:'scoreBatches',value});
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onerror=()=>{db.close();reject(tx.error);};
     };
     request.onerror=()=>reject(request.error);
    });
    await AppCore.workspaces.create({id:'word-eighth',name:'八年级学情',grade:'八年级'});
    await AppCore.workspaces.create({id:'word-test',name:'九年级学情',grade:'九年级'});
    AppCore.storage.localSet(AppCore.workspaces.recentKey,'word-test');
    await writeBatches('word-test',[
     {id:'current',label:'本次月考',combinedStudentData:[
      {name:'蒋雨欣',displayName:'蒋雨欣(a)',class:'801',subjects:{物理:{grade:'Ａ'},数学:{grade:'B'}}},
      {name:'蒋雨欣',displayName:'蒋雨欣(b)',class:'802',subjects:{物理:{grade:'A'}}},
      {name:'王晨',class:'801',subjects:{物理:{grade:'A'}}},
      {name:'赵楠',class:'801',subjects:{物理:{grade:'B'},数学:{grade:'A'}}}
     ]},
     {id:'past',label:'上次月考',combinedStudentData:[{name:'李晓',class:'801',subjects:{物理:{grade:'A'}}}]}
    ]);
    await writeBatches('word-eighth',[
     {id:'current',combinedStudentData:[{name:'周小雨',class:'801'},{name:'蒋雨欣',class:'801'}]}
    ]);
   });
   await page.click('#exportStudentCancel');
   await page.click('#previewExportBtn');
   await page.click('#exportStudentToggle');
   const students=page.locator('.export-student-result');
   await students.nth(6).waitFor();
   assert.equal(await students.count(),7);
   assert.equal(await page.locator('#exportStudentWorkspace').count(),0);
   for(const keyword of ['蒋雨','jiangyuxin','jyx']){
    await page.fill('#exportStudentName',keyword);
    assert.equal(await students.count(),3);
   }
   await page.press('#exportStudentName','Enter');
   await page.getByText('有多名学生匹配，请核对工作区和班级后点选。').waitFor();
   await students.filter({hasText:'八年级学情'}).waitFor();
   assert.ok(await students.filter({hasText:'九年级学情'}).count()>0);
   for(const keyword of ['周小雨','zhouxiaoyu','zxy']){
    await page.fill('#exportStudentName',keyword);
    await students.filter({hasText:'八年级学情'}).waitFor();
    assert.equal(await students.count(),1);
   }
   await students.filter({hasText:'801'}).click();
   assert.equal(await page.inputValue('#exportStudentClass'),'801');
  }
  const waiting=page.waitForEvent('download');
  await page.click(named?'#exportConfirmStudent':'#exportGenericWord');
  const download=await waiting;
  if(named)assert.match(download.suggestedFilename(),/^801_周小雨/);
  await download.saveAs(path.join(output,name+'.docx'));
  await page.waitForFunction(()=>document.querySelector('#previewStatus').textContent.includes('Word 已生成：'));
  if(named){
   const records=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const request=indexedDB.open(PhysicsBankWorkspace.current().dbName);
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
     const db=request.result,get=db.transaction('events').objectStore('events').getAll();
     get.onsuccess=()=>{db.close();resolve(get.result);};
     get.onerror=()=>{db.close();reject(get.error);};
    };
   }));
   assert.ok(records.some(record=>record.recipients?.some(person=>person.name==='周小雨')&&record.scoreWorkspaceId==='word-eighth'));
  }
  const message=await page.locator('#previewStatus').innerText();if(overflow==='yes')assert.match(message,/超出 A4.*仍已导出/);
  const bytes=fs.readFileSync(path.join(output,name+'.docx'));
  const zip=await JSZip.loadAsync(bytes),xml=await zip.file('word/document.xml').async('string');
  assert.equal((xml.match(/<w:pgMar [^>]*w:gutter="0"/g)||[]).length,(xml.match(/<w:pgMar /g)||[]).length);
  let offset=bytes.readUInt32LE(bytes.length-6);
  assert.equal(bytes.readUInt32LE(bytes.length-22),0x06054b50);
  let deflated=0;
  while(bytes.readUInt32LE(offset)===0x02014b50){
   if(bytes.readUInt16LE(offset+10)===8){
    const local=bytes.readUInt32LE(offset+42);
    assert.ok(bytes.readUInt16LE(offset+6)>=20&&bytes.readUInt16LE(local+4)>=20,'Deflate declares ZIP version 2.0 or newer');
    deflated++;
   }
   offset+=46+bytes.readUInt16LE(offset+28)+bytes.readUInt16LE(offset+30)+bytes.readUInt16LE(offset+32);
  }
  assert.ok(deflated,'normal browser export uses the ZIP writer');
  assert.equal((xml.match(/<a:blip r:embed="/g)||[]).length,previewCount,'every preview drawing is embedded');
  assert.equal((xml.match(/<w:cols w:num="2"/g)||[]).length,layout==='double'?2:0);assert.ok(zip.file('word/footer1.xml'));assert.ok(!xml.includes('altChunk'));assert.ok(!xml.includes('w:trHeight'));
  return {xml,zip,overflow};
 }
 assert.equal(await page.locator('#answerText').isChecked(),true);
 assert.equal(await page.locator('#answerSolution').isChecked(),false);
 const reflection=await exportCase(['REFLECTION'],'single','grayscale-reflection');
 const drawingRefs=[...reflection.xml.matchAll(/<a:blip r:embed="([^"]+)"/g)].map(match=>match[1]);
 assert.equal(drawingRefs.length,2);
 assert.equal((reflection.xml.match(/<w:r><w:drawing><wp:inline/g)||[]).length,2);
 assert.equal((reflection.xml.match(/<w:sectPr>/g)||[]).length,1);
 assert.match(reflection.xml,/<w:pageBreakBefore\/>[^]*?参考答案 · 自我核对/);
 assert.doesNotMatch(reflection.xml,/<mc:AlternateContent|<w:pict/);
 assert.equal((reflection.xml.match(/<wp:cNvGraphicFramePr>/g)||[]).length,2);
 const pictureParagraphs=await page.evaluate(xml=>{
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  const ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  return [...doc.getElementsByTagNameNS(ns,'drawing')].map(drawing=>{
   const paragraph=drawing.parentElement.parentElement;
   const property=name=>paragraph.firstElementChild.getElementsByTagNameNS(ns,name)[0];
   return [paragraph.localName,property('pStyle')?.getAttributeNS(ns,'val'),property('spacing')?.getAttributeNS(ns,'lineRule')];
  });
 },reflection.xml);
 assert.deepEqual(pictureParagraphs,[['p','Normal','auto'],['p','Normal','auto']]);
 const mediaRels=await reflection.zip.file('word/_rels/document.xml.rels').async('string');
 const types=await reflection.zip.file('[Content_Types].xml').async('string');
 for(const part of ['styles','settings']){
  assert.match(mediaRels,new RegExp('/relationships/'+part+'" Target="'+part+'\\.xml"'));
  assert.match(types,new RegExp('PartName="/word/'+part+'\\.xml"[^>]+\\.'+part+'\\+xml"'));
 }
 assert.match(await reflection.zip.file('word/styles.xml').async('string'),/w:default="1" w:styleId="Normal"/);
 assert.match(await reflection.zip.file('word/settings.xml').async('string'),/w:name="compatibilityMode"/);
 for(const name of ['image1.png','image2.png']){
  const bytes=await reflection.zip.file('word/media/'+name).async('nodebuffer');
  assert.deepEqual(bytes,Buffer.from(grayscale.split(',')[1],'base64'),'Word receives the original grayscale PNG data');
 }
 await page.click('#previewCloseBtn');await page.check('#answerSolution');
 const imageTable=await exportCase(['TABLE-PICTURES'],'single','cross-page-picture-header');
 assert.match(imageTable.xml,/实验结果甲/);assert.match(imageTable.xml,/实验步骤乙/);assert.doesNotMatch(imageTable.xml,/额外说明丙/);
 const imageRow=imageTable.xml.slice(imageTable.xml.indexOf('<w:tr>'),imageTable.xml.indexOf('</w:tr>'));
 assert.doesNotMatch(imageRow,/<w:tblHeader\/>|<w:cantSplit\/>/,'oversized first row can continue without repeating as a header');
 assert.equal((imageRow.match(/<a:blip r:embed="/g)||[]).length,tablePictures.length);
 for(const [i,src] of tablePictures.entries())assert.deepEqual(await imageTable.zip.file('word/media/image'+(i+1)+'.png').async('nodebuffer'),Buffer.from(src.split(',')[1],'base64'));
 await page.click('#previewCloseBtn');await page.uncheck('#answerText');
 const solutionOnly=await exportCase(['TABLE-PICTURES'],'single','solution-only');
 assert.doesNotMatch(solutionOnly.xml,/实验结果甲/);assert.match(solutionOnly.xml,/实验步骤乙/);
 await page.click('#previewCloseBtn');await page.check('#answerText');await page.uncheck('#answerSolution');
 const answerOnly=await exportCase(['TABLE-PICTURES'],'single','answer-only');
 assert.match(answerOnly.xml,/实验结果甲/);assert.doesNotMatch(answerOnly.xml,/实验步骤乙/);
 await page.click('#previewCloseBtn');await page.check('#answerSolution');
 const flow=await exportCase(['FLOW','OPTIONS','TABLE'],'double','continuous-double');
 assert.equal((flow.xml.match(/<w:tbl>/g)||[]).length,7,'includes a native two-cell row for the short C and D options');assert.ok(flow.xml.indexOf('题干段9')<flow.xml.indexOf('A. 第一项'));assert.ok(flow.xml.indexOf('A. 第一项')<flow.xml.indexOf('B. 第二项'));
 assert.equal((flow.xml.match(/<w:drawing>/g)||[]).length,2);const optionWidths=[...flow.xml.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"\/>/g)].map(m=>Number(m[1]));assert.deepEqual(optionWidths,[1728000,1728000],'automatic option images use the compact width');assert.ok(flow.xml.includes('<m:sSubSup>'),'prime remains superscript in native equation');
 const optionParagraph=flow.xml.match(/<w:p>(?:(?!<w:p>)[\s\S])*?A\. 第一项(?:(?!<\/w:p>)[\s\S])*?<\/w:p>/)?.[0];assert.ok(optionParagraph.includes('<w:keepNext/>'));assert.ok(optionParagraph.includes('<w:keepLines/>'));assert.ok(optionParagraph.includes('这一段仍是A项'));
 const withSpace=await exportCase(['OPTIONS','CALC','TABLE'],'double','calc-space');
 assert.equal(await page.locator('#previewFront .calc-space').count(),1);
 assert.equal(await page.locator('#previewBack .calc-space').count(),0);
 const equations=page.locator('#previewBack [data-question="2"] .physics-math');
 assert.ok(await equations.count()>1);
 assert.ok(await equations.evaluateAll(ms=>ms.every(m=>m.getBoundingClientRect().right<=m.closest('.paper-column').getBoundingClientRect().right+1)));
 assert.match(withSpace.xml,/w:line="360" w:lineRule="exact"/);
 await page.click('#previewCloseBtn');await page.uncheck('#calcSpace');
 const withoutSpace=await exportCase(['OPTIONS','CALC','TABLE'],'double','calc-no-space');
 assert.equal(withSpace.overflow,withoutSpace.overflow);
 assert.doesNotMatch(withoutSpace.xml,/w:line="360" w:lineRule="exact"/);
 await page.click('#previewCloseBtn');await page.check('#calcSpace');
 const compact=await exportCase(['COMPACT'],'single','compact-figures',true);
 const sizes=[...compact.xml.matchAll(/<wp:extent cx="(\d+)" cy="(\d+)"\/>/g)]
  .map(([,w,h])=>[Number(w),Number(h)]);
 assert.deepEqual(sizes,[[2160000,810000],[456000,1368000],[3048000,1143000]],
  'wide and tall automatic images shrink proportionally while a manually set 320 px remains honored');
 const many=await exportCase(['MANY'],'single','overflow-single');assert.equal(many.overflow,'yes');assert.deepEqual([...many.xml.matchAll(/续页题干(\d{3})/g)].map(m=>m[1]),Array.from({length:75},(_,i)=>String(i).padStart(3,'0')));assert.deepEqual([...many.xml.matchAll(/续页答案(\d{3})/g)].map(m=>m[1]),Array.from({length:65},(_,i)=>String(i).padStart(3,'0')));
 const huge=await exportCase(['HUGE'],'double','oversized-table');assert.equal(huge.overflow,'yes');assert.equal((huge.xml.match(/<w:cantSplit\/>/g)||[]).length,70,'66 data rows, 2 compact feedback rows and 2 feedback keep containers are unsplittable');
 const fifth=await exportCase(['TABLE','COMPACT','OPTIONS','FLOW','FIFTH'],'double','fifth-picture');
 const rels=await fifth.zip.file('word/_rels/document.xml.rels').async('string');
 const pngHeader=Buffer.from('89504e470d0a1a0a','hex');
 for(const stem of ['观察水瓶琴的瓶口与水位','空气柱振动']){
  const idx=fifth.xml.indexOf(stem);
  assert.ok(idx>=0);
  const following=fifth.xml.slice(idx).split(/<w:sectPr>|<w:tbl>/)[0];
  const rid=following.match(/<a:blip r:embed="([^"]+)"/)?.[1];
  assert.ok(rid,stem+'之后存在内嵌图引用');
  const target=rels.match(new RegExp('Id="'+rid+'"[^>]+Target="([^"]+)"'))?.[1];
  assert.ok(target?.endsWith('.png'));
  const bytes=await fifth.zip.file('word/'+target).async('nodebuffer');
  assert.deepEqual(bytes.subarray(0,8),pngHeader);
 }
 await page.click('#previewCloseBtn');
 assert.equal(await page.locator('#basketCount').textContent(),'0道');
 for(const id of ['FIFTH','FLOW'])await page.locator('[data-add="'+id+'"]').click();
 const dragHighlight=await page.evaluate(()=>{
  const rows=document.querySelectorAll('#basket [data-position]'),data=new DataTransfer();
  rows[0].dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:data}));
  const source=rows[0].classList.contains('dragging')&&getComputedStyle(rows[0]).backgroundColor!==getComputedStyle(rows[1]).backgroundColor;
  rows[1].dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:data}));
  const target=rows[1].classList.contains('drop-target');
  rows[0].dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:data}));
  return {source,target,cleared:![...rows].some(row=>row.classList.contains('dragging')||row.classList.contains('drop-target'))};
 });
 assert.deepEqual(dragHighlight,{source:true,target:true,cleared:true});
 await page.locator('#basket [data-position="0"]').dragTo(page.locator('#basket [data-position="1"]'));
 assert.equal(await page.locator('#basket [data-park]').first().getAttribute('data-park'),'FLOW');
 await page.click('#previewBtn');await page.waitForFunction(()=>document.querySelector('#previewStatus').textContent.includes('采用'));
 await page.click('#previewExportBtn');
 await page.locator('#exportGroupPanel summary').click();
 await page.getByText('共 2 人：蒋雨欣、王晨',{exact:true}).waitFor();
 assert.equal(await page.inputValue('#exportGroupExam'),JSON.stringify(['word-test','current']));
 assert.equal(await page.inputValue('#exportGroupSubject'),'物理');
 await page.selectOption('#exportGroupLevel','B');
 await page.getByText('共 1 人：赵楠',{exact:true}).waitFor();
 await page.selectOption('#exportGroupLevel','A');
 const groupedDownload=page.waitForEvent('download');
 await page.click('#exportConfirmGroup');
 const groupFile=await groupedDownload;
 assert.match(groupFile.suggestedFilename(),/^801_物理_A_/);
 const groupZip=await JSZip.loadAsync(fs.readFileSync(await groupFile.path()));
 const groupXml=await groupZip.file('word/document.xml').async('string');
 const [cover,paper]=groupXml.split('<w:pageBreakBefore/>');
 assert.match(cover,/练习发放名单/);
 assert.match(cover,/本次月考/);
 assert.match(cover,/蒋雨欣.*王晨/);
 assert.equal((cover.match(/蒋雨欣/g)||[]).length,1);
 assert.doesNotMatch(cover,/蒋雨欣\(b\)|赵楠|李晓|周小雨|观察水瓶琴/);
 assert.match(paper,/观察水瓶琴/);
 assert.doesNotMatch(paper,/蒋雨欣|王晨/);
 await page.waitForFunction(async()=>{
  const bank=await PhysicsBankWorkspace.readForPractice(PhysicsBankWorkspace.current().id);
  return bank.events.some(event=>event.exam?.id==='current'&&event.recipients?.length===2);
 });
 const groupRecord=await page.evaluate(async()=>{
  const bank=await PhysicsBankWorkspace.readForPractice(PhysicsBankWorkspace.current().id);
  return bank.events.find(event=>event.exam?.id==='current'&&event.recipients?.length===2);
 });
 assert.equal(groupRecord.scoreWorkspaceId,'word-test');
 assert.deepEqual(groupRecord.recipients.map(({name,className,grade})=>[name,className,grade]),[['蒋雨欣','801','A'],['王晨','801','A']]);
 const repeated=page.waitForEvent('download');
 await page.locator('#previewDownloadLink').click();await repeated;
 const recorded=await page.evaluate(async()=>{
  const bank=await PhysicsBankWorkspace.readForPractice(PhysicsBankWorkspace.current().id);
  return bank.events.filter(event=>event.exam?.id==='current');
 });
 assert.equal(recorded.length,1);
 await page.click('#previewCloseBtn');
 await page.click('#bankDetailsButton');
 const tabs=page.locator('#bankDetailsPanel .exam-tabs');
 assert.deepEqual(await tabs.getByRole('button').allTextContents(),['题库列表与覆盖','历年考情','出题次数','导出记录']);
 assert.equal(await page.locator('#exportCounts').isVisible(),false);
 await tabs.getByRole('button',{name:'出题次数'}).click();
 assert.equal(await tabs.getByRole('button',{name:'出题次数'}).getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#bankCoveragePanel').isVisible(),false);
 await page.fill('#exportCountSearch','观察水瓶琴');
 const counted=page.locator('#exportHistoryItems tr');
 await counted.getByText('观察水瓶琴',{exact:false}).waitFor();
 assert.deepEqual((await counted.locator('td').allTextContents()).slice(1),['2','2']);
 await tabs.getByRole('button',{name:'导出记录'}).click();
 assert.equal(await page.locator('#exportCounts').isVisible(),false);
 await page.locator('[data-history-field="exam"]').fill('本次月考');
 await page.locator('[data-history-field="student"]').fill('蒋雨欣');
 await page.waitForFunction(()=>document.getElementById('exportHistorySummary').textContent.includes('导出 1 次 · 涉及 1 名学生'));
 await page.getByRole('button',{name:'查看试卷',exact:true}).click();
 await page.locator('dialog[open]').last().getByText('观察水瓶琴',{exact:false}).first().waitFor();
 assert.ok(await page.locator('dialog[open].preview-dialog .sheet[data-side=front]').count());
 await page.keyboard.press('Escape');
 const again=page.waitForEvent('download');await page.getByRole('button',{name:'再次导出',exact:true}).click();
 const replay=await JSZip.loadAsync(fs.readFileSync(await (await again).path()));
 assert.match(await replay.file('word/document.xml').async('string'),/观察水瓶琴/);
 await tabs.getByRole('button',{name:'历年考情'}).click();
 await page.locator('#examPanel .exam-quick').waitFor();
 assert.equal(await page.locator('#exportHistory').isVisible(),false);
 await tabs.getByRole('button',{name:'题库列表与覆盖'}).click();
 assert.equal(await page.locator('#bankCoveragePanel').isVisible(),true);
 assert.equal(await page.locator('#examPanel').isVisible(),false);

 const directBank=new URL(page.url());
 directBank.searchParams.delete('scoreWorkspace');
 directBank.searchParams.delete('scoreBatch');
 await page.goto(directBank.href);
 await page.locator('[data-add="COMPACT"]').click();
 await page.click('#wordBtn');
 await page.waitForSelector('#studentNameDialog[open]');
 await page.fill('#exportStudentName','zxy');
 await page.locator('.export-student-result').filter({hasText:'八年级学情'}).waitFor();
 await page.locator('.export-student-result').filter({hasText:'八年级学情'}).click();
 assert.equal(await page.inputValue('#exportStudentName'),'');
 await page.fill('#exportStudentName','jyx');
 await page.locator('.export-student-result').filter({hasText:'八年级学情'}).click();
 assert.equal(await page.locator('#exportChosen button').count(),2);
 assert.deepEqual(await page.locator('#exportChosen button').allTextContents(),['周小雨 ×','蒋雨欣 ×']);
 const tones=await page.locator('#exportChosen button').evaluateAll(nodes=>nodes.map(node=>({color:getComputedStyle(node).color,background:getComputedStyle(node).backgroundColor,border:getComputedStyle(node).borderColor})));
 assert.notDeepEqual(tones[0],tones[1]);assert.ok(tones.every(tone=>tone.color&&tone.background&&tone.border));
 await page.fill('#exportStudentName','临时同学');await page.fill('#exportStudentClass','803');await page.click('#exportAddStudent');
 assert.equal(await page.locator('#exportChosen button').count(),3);
 await page.locator('#exportChosen button').last().click();
 const multi=page.waitForEvent('download');await page.click('#exportConfirmStudent');
 const bundle=await JSZip.loadAsync(fs.readFileSync(await (await multi).path()));
 const text=await bundle.file('word/document.xml').async('string');
 assert.match(text,/姓名：周小雨[\s\S]*姓名：蒋雨欣/);
 await page.waitForFunction(()=>document.querySelector('#basketCount').textContent==='0道');
 if(await page.locator('#previewDialog').isVisible())await page.click('#previewCloseBtn');
 await page.click('#bankDetailsButton');await page.click('[data-detail-tab="history"]');
 const multiRow=page.locator('#exportHistoryRows tr').filter({hasText:'物理精准练习_2人_'}).first();
 await multiRow.getByText('查看试卷').click();
 const historyDialog=page.locator('dialog[open].preview-dialog');
 await historyDialog.locator('select').selectOption('1');
 await historyDialog.locator('.sheet .meta').filter({hasText:'蒋雨欣'}).first().waitFor();
 const replayMulti=page.waitForEvent('download');await historyDialog.getByText('再次导出').click();
 const rezip=await JSZip.loadAsync(fs.readFileSync(await (await replayMulti).path()));
 assert.match(await rezip.file('word/document.xml').async('string'),/姓名：周小雨[\s\S]*姓名：蒋雨欣/);
 assert.equal(confirmations,0,'overflow must not introduce a confirmation');assert.deepEqual(errors,[]);
 console.log('PASS: actual native DOCX downloads, continuous block order, option-image keep rules, editable prime/subscript math, single/double overflow exports without confirmation and complete oversized-table rows');console.log('Word fixtures: '+output);
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
