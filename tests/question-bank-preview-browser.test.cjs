'use strict';
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),JSZip=require('../jszip.min.js');
const server=http.createServer((req,res)=>{const u=decodeURIComponent(req.url.split('?')[0]),p=path.resolve(root,'.'+u+(u.endsWith('/')?'index.html':''));if(!p.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(p,(e,d)=>{if(e)return res.writeHead(404).end();res.setHeader('Content-Type',({'.js':'application/javascript','.css':'text/css','.html':'text/html;charset=utf-8','.json':'application/json','.woff2':'font/woff2'}[path.extname(p)]||'application/octet-stream'));res.end(d);});});
const image=(label,width=360,height=120)=>'data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'"><rect width="'+width+'" height="'+height+'" fill="'+(label==='A'?'#bce5dc':'#d9e8f7')+'"/><text x="155" y="90" font-size="60">'+label+'</text></svg>').toString('base64');
const q=(id,stem,answer='答案',more={})=>({id,source:'打印预览验收样例（非正式题库）',sourceNo:id,type:'综合题',stem,answer,images:[],answerImages:[],parts:[],tags:[],review:'approved',revision:1,...more});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.goto('http://127.0.0.1:'+server.address().port+'/question-bank/');await page.waitForSelector('.bank-ws-panel');
 // Regression: illustrated question 3 may span columns. Never abandon the right column before it.
 const simulate=height=>page.evaluate(capacity=>{
  const host=document.createElement('div');
  host.innerHTML='<div class="sheet" data-side="front"><div class="questions double"><div class="paper-column"></div><div class="paper-column"></div></div><span class="page-label"></span></div>';
  const questions=host.querySelector('.questions');
  questions.getBoundingClientRect=()=>({height:capacity+12});
  [[46,42,42,42,48],[45,38,38,38,50],[115,24,110,26,26,160],[58,245],[55]].forEach((heights,index)=>{
   heights.forEach((height,i)=>{
    const el=document.createElement('div');
    el.className='paper-block'+(i?'':' question-start');el.dataset.question=index===4?'feedback':String(index+1);
    if(index>0&&index<4&&!i)el.append(document.createElement('img'));
    el.getBoundingClientRect=()=>({height});questions.firstElementChild.append(el);
   });
  });
  document.body.append(host);
  const pages=PhysicsPaperLayout.paginate(host,'edit').frontPages;
  const right=host.querySelector('.paper-column:nth-child(2)').childElementCount;
  const last=host.querySelector('.sheet:last-child').querySelectorAll('.paper-block').length;
  host.remove();return {pages,right,last};
 },height);
 const tight=await simulate(650);
 assert.ok(tight.right>0&&tight.last>1);
 assert.equal((await simulate(680)).pages,1);
 await page.getByRole('button',{name:'新建学年／年级题库'}).click();
 await page.fill('#bwy','2026—2027');await page.selectOption('#bwg','八年级');
 await page.getByRole('button',{name:'创建并进入'}).click();
 await page.waitForFunction(()=>document.querySelector('[data-concept-module="光学"]'));
 await page.click('#moreFiltersBtn');
 const mainPicker=page.locator('#mainConceptPicker'),relatedPicker=page.locator('#relatedConceptPicker');
 const categories=mainPicker.getByRole('group',{name:'主要知识点大类'});
 const topics=mainPicker.locator('.bank-concept-options');
 assert.equal(await categories.isVisible(),false);
 const knowledgeLayout=()=>mainPicker.evaluate(picker=>{
  const label=picker.querySelector('summary').getBoundingClientRect();
  const panel=picker.querySelector('.bank-concept-panel').getBoundingClientRect();
  return {aligned:Math.abs(label.left-panel.left)<2,below:panel.top>=label.bottom,width:label.width,right:panel.right,windowWidth:innerWidth,panelWidth:panel.width,panelHeight:panel.height};
 });
 await mainPicker.locator('summary').click();
 await categories.getByRole('button',{name:'全部大类',exact:true}).waitFor();
 assert.deepEqual(await categories.getByRole('button').allTextContents(),['全部大类','力学','热学','光学','电磁学','能量','数学','跨学科支撑']);
 assert.equal(await topics.getByRole('button',{name:'平面镜成像',exact:true}).count(),0);
 const desktopFields=await knowledgeLayout();assert.ok(desktopFields.aligned&&desktopFields.below&&desktopFields.width>150&&desktopFields.panelWidth<=420&&desktopFields.panelHeight<=322);
 await page.setViewportSize({width:390,height:800});
 const mobileFields=await knowledgeLayout();assert.ok(mobileFields.aligned&&mobileFields.below&&mobileFields.width>180&&mobileFields.right<=mobileFields.windowWidth);
 await page.setViewportSize({width:1440,height:1100});
 await categories.getByRole('button',{name:'力学',exact:true}).click();
 assert.ok(await topics.getByRole('button',{name:'参照物',exact:true}).isVisible());
 const mechanicsY=(await categories.boundingBox()).y;
 await topics.hover();
 await page.mouse.wheel(0,440);
 await page.waitForFunction(()=>document.querySelector('#mainConceptPicker .bank-concept-options').scrollTop>0);
 assert.equal((await categories.boundingBox()).y,mechanicsY);
 assert.equal(await topics.getByRole('button',{name:'平面镜成像',exact:true}).count(),0);
 assert.equal(await page.locator('#conceptFilter').inputValue(),'');
 await categories.getByRole('button',{name:'光学',exact:true}).click();
 assert.ok(await topics.getByRole('button',{name:'平面镜成像',exact:true}).isVisible());
 await topics.getByRole('button',{name:'平面镜成像',exact:true}).click();
 assert.equal(await categories.isVisible(),false);
 assert.match(await mainPicker.locator('summary').innerText(),/光学.*平面镜成像/);
 await relatedPicker.locator('summary').click();
 await relatedPicker.getByRole('button',{name:'热学',exact:true}).click();
 await relatedPicker.getByRole('button',{name:'全部热学知识点',exact:true}).click();
 assert.equal(await page.locator('#relatedModule').inputValue(),'热学');
 await mainPicker.locator('summary').click();
 await categories.getByRole('button',{name:'数学',exact:true}).focus();
 await page.keyboard.press('Escape');
 assert.equal(await categories.isVisible(),false);
 assert.equal(await mainPicker.locator('summary').evaluate(el=>document.activeElement===el),true);
 await mainPicker.locator('summary').click();
 await page.click('#resetFiltersBtn');
 assert.equal(await mainPicker.locator('summary').innerText(),'全部知识点');
 assert.equal(await relatedPicker.locator('summary').innerText(),'不限');
 assert.equal(await categories.isVisible(),false);
 const items=[...Array.from({length:4},(_,i)=>q('SHORT'+i,'短题'+i+'：根据图示判断物理现象。')),
 q('LONG',Array.from({length:10},(_,i)=>'题干段'+i+'：登月服由多层结构组成，包括舒适层、保暖层、水冷服、气密限制层和外保护层，请说明其作用。').join('\n'),Array.from({length:24},(_,i)=>'解析段'+i+'：根据已知条件分析物理量，写出关系式，再代入数据并说明计算结果。').join('\n')),
 q('OPTIONS','选择正确说法。\nA. 第一项的文字说明。\n这一段仍是A项的内容。\nB. 第二项的文字说明。 C. 第三项。 D. 第四项。','正确选项为A',{type:'选择题',tags:['平面镜成像'],images:[{data:image('B'),optionLabel:'B'},{data:image('A'),optionLabel:'A'}]}),
 q('TABLE','读取实验数据并填写答题表。\n项目 | 数值\n电压 | \\(U_1=3\\)\n电流 | 0.2 A\n电阻 | 15 Ω','根据数据计算。'),
 q('MANY',Array.from({length:90},(_,i)=>'续页题干'+String(i).padStart(3,'0')+'：根据实验装置分析物理过程，写出物理量之间的关系并说明实验现象。').join('\n'),Array.from({length:80},(_,i)=>'续页答案'+String(i).padStart(3,'0')+'：列出表达式并说明所用的物理规律，核对单位后计算。').join('\n')),
 q('PICTURECHOICE','下列选项可能符合汽车等热机能量流向的是（　　）\nA.\nB.\nC.\nD.','B',{type:'选择题',images:['A','B','C','D'].map(label=>({data:image(label)}))}),
 q('ILLUSTRATED','《天工开物》中的场景。\nA、拉弓 | B、推车 | C、制糖 | D、桔槔\n拉力 | 推力 | 密度 | 杠杆\nA. A\nB. B\nC. C\nD. D','B',{type:'选择题',images:[{data:image('A')},{data:image('B')},{data:image('C')}]}),
 q('LEVER','下列属于费力杠杆的是（　　）\nA. 汽车方向盘\nB. 门把手\nC. 水龙头\nD. 雨刮器','D',{type:'选择题',images:['A','B','C','D'].map(label=>({data:image(label)}))}),
 q('CELLFIGURES','《天工开物》中的四个场景。\nA、拉弓 | B、推车 | C、制糖 | D、桔槔\n | | | \n拉力 | 推力 | 密度 | 杠杆\nA. A\nB. B\nC. C\nD. D','B',{type:'选择题',images:['A','B','C','D'].map(label=>({data:image(label)}))}),
 q('PARTS','探究磁场方向。\n（1）提出猜想。\n（2）指针如图所示，判断方向。\n（3）交换接线。\n（4）总结规律。','（1）见图。（2）向北。（3）反向。（4）略。',{
  images:[{data:image('A'),sourcePlacement:{kind:'paragraph',text:'（4）总结规律。'}}],answerImages:[{data:image('B')}]
 }),
 q('HUGE','不可拆分答题表。\n项目 | 数值\n'+Array.from({length:65},(_,i)=>'实验'+i+' | 待填写').join('\n'))];
 await page.evaluate(qs=>new Promise(resolve=>{const r=indexedDB.open(PhysicsBankWorkspace.current().dbName);r.onsuccess=()=>{const tx=r.result.transaction('questions','readwrite');qs.forEach(q=>tx.objectStore('questions').put(q));tx.oncomplete=()=>{r.result.close();resolve();};};}),items);await page.reload();await page.waitForSelector('[data-add="LONG"]');
 await page.click('#moreFiltersBtn');
 await mainPicker.locator('summary').click();
 await categories.getByRole('button',{name:'光学',exact:true}).click();
 assert.equal(await page.locator('#results .qcard').count(),items.length,'browsing a category leaves the applied filter alone');
 await topics.getByRole('button',{name:'平面镜成像',exact:true}).click();
 assert.equal(await page.locator('#results .qcard').count(),1);
 await page.click('#resetFiltersBtn');
 const url=new URL(page.url());url.searchParams.set('concept_name','平面镜成像');
 await page.goto(url.href);
 await page.waitForSelector('[data-add="OPTIONS"]');
 assert.equal(await page.locator('#conceptFilter').inputValue(),'平面镜成像');
 assert.match(await mainPicker.locator('summary').innerText(),/光学.*平面镜成像/);
 await page.click('#resetFiltersBtn');
 const basket=async ids=>{if(await page.locator('#previewDialog').isVisible())await page.click('#previewCloseBtn');const b=page.locator('#clearBasketBtn');await b.click();for(const id of ids)await page.locator('[data-add="'+id+'"]').click();};
 const preview=async layout=>{await page.selectOption('#layout',layout);await page.click('#previewBtn');await page.waitForFunction(()=>document.querySelector('#previewStatus').textContent.includes('采用')||document.querySelector('#previewStatus').textContent.includes('预览失败'));assert.ok(!(await page.locator('#previewStatus').innerText()).includes('预览失败'));};
 const checkBounds=async()=>page.evaluate(()=>[...document.querySelectorAll('.sheet:not(.oversize) .paper-block')].map(b=>{const r=b.getBoundingClientRect(),c=b.closest('.paper-column').getBoundingClientRect();return {id:b.dataset.blockId,contained:r.bottom<=c.bottom+1&&r.right<=c.right+1&&r.top>=c.top-1};}));
 // A picture following the last paragraph can refer to a different subquestion.
 const shortcut=page.locator('[data-split="PARTS"]');
 assert.equal(await shortcut.evaluate(b=>b.nextElementSibling.dataset.similar),'PARTS');
 await shortcut.click();
 await page.waitForSelector(".te-assign");
 const mapping=()=>page.locator('[data-part-media]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.partMedia));
 assert.deepEqual(await mapping(),['imageIndexes:1:0','answerImageIndexes:0:0']);
 assert.ok(await page.locator('.te-assign').evaluate(n=>n.getBoundingClientRect().top<document.querySelector('#teDocumentScroll').getBoundingClientRect().bottom));
 await page.check('[data-part-media="imageIndexes:2:0"]');
 await page.click('[data-action="undo"]');
 assert.deepEqual(await mapping(),['imageIndexes:1:0','answerImageIndexes:0:0']);
 await page.click('[data-action="redo"]');
 await page.fill('[data-field="part:0:answer"]','教师补充答案');
 await page.click('[data-action="save"]');
 await page.waitForFunction(()=>document.querySelector('#teStatus').textContent.includes('正式版本已保存'));
 await page.click('[data-action="close"]');
 url.searchParams.delete("concept_name");await page.goto(url.href);
 await shortcut.click();
 await page.waitForSelector(".te-assign");
 assert.deepEqual(await mapping(),['imageIndexes:1:0','imageIndexes:2:0','answerImageIndexes:0:0']);
 assert.equal(await page.locator('[data-field="part:0:answer"]').innerText(),'教师补充答案');
 await page.click('[data-action="close"]');
 await page.locator('.qcard').filter({has:shortcut}).locator('details:has([data-add="PARTS::1"]) summary').click();
 await basket(['PARTS::1','PARTS::2','PARTS::3','PARTS::4']);await preview('single');
 const imageQuestions=side=>page.locator('.sheet[data-side="'+side+'"] .paper-block:has(img)').evaluateAll(ns=>ns.map(n=>n.dataset.question));
 assert.deepEqual(await imageQuestions('front'),['2','3']);
 assert.deepEqual(await imageQuestions('back'),['1']);
 await basket(['SHORT0','SHORT1','SHORT2','SHORT3']);await preview('double');
 let groups=await page.locator('#previewFront .paper-column').evaluateAll(cols=>cols.map(c=>[...c.querySelectorAll('.paper-block')].map(b=>Number(b.dataset.question))));assert.deepEqual(groups,[[1,2,3,4],[]],'editable mode fills the left column');
 await page.click('#previewCloseBtn');await page.selectOption('#wordFlow','protect');await preview('double');
 groups=await page.locator('#previewFront .paper-column').evaluateAll(cols=>cols.map(c=>[...c.querySelectorAll('.paper-block')].map(b=>Number(b.dataset.question))));
 assert.deepEqual(groups,[[1,2],[3,4]],'continuous sequence must replace odd/even assignment');
 assert.ok((await checkBounds()).every(x=>x.contained));
 await page.click('#previewCloseBtn');
 await page.click('#clearBasketBtn');
 assert.equal(await page.locator('#basketCount').innerText(),'0道');
 await page.click('#previewBtn');
 await page.waitForFunction(()=>document.querySelector('#previewStatus').textContent.includes('请先添加题目到试题篮'));
 assert.equal(await page.locator('#printPreview .sheet').count(),0,'clearing the basket clears both old A4 sides');
 await basket(['SHORT0','SHORT1']);await preview('single');
 await page.click('#previewCloseBtn');await page.click('#basket [data-remove="0"]');
 await preview('single');
 assert.ok(!(await page.locator('#printPreview').innerText()).includes('短题0'));
 assert.match(await page.locator('#printPreview').innerText(),/短题1/);
 await page.click('#previewCloseBtn');await page.click('#basket [data-remove="0"]');
 await page.click('#previewBtn');
 await page.waitForFunction(()=>document.querySelector('#previewStatus').textContent.includes('请先添加题目到试题篮'));
 assert.equal(await page.locator('#printPreview .sheet').count(),0,'removing the last item clears both old A4 sides');

 await basket(['LONG','OPTIONS','TABLE']);await preview('double');assert.equal(await page.locator('.sheet[data-side="front"]').count(),1);assert.equal(await page.locator('.sheet[data-side="back"]').count(),1);
 groups=await page.locator('#previewFront .paper-column').evaluateAll(cols=>cols.map(c=>[...c.querySelectorAll('[data-question="1"]')].map(b=>b.dataset.blockId)));assert.ok(groups[0].length&&groups[1].length,'one long question may continue into the right column');
 const options=page.locator('#previewFront [data-option]');assert.equal(await options.count(),4);assert.ok((await options.filter({has:page.locator('[alt="第2题选项A插图"]')}).innerText()).includes('这一段仍是A项'));
 assert.equal(await page.locator('[data-option="A"] img').getAttribute('src'),image('A'));assert.equal(await page.locator('[data-option="B"] img').getAttribute('src'),image('B'));assert.equal(await page.locator('#previewFront .paper-block.table').count(),1);assert.equal(await page.locator('#previewFront .paper-data-table tr').count(),4);
 assert.ok((await checkBounds()).every(x=>x.contained));
 if(process.env.PREVIEW_SCREENSHOT_DIR){
  fs.mkdirSync(process.env.PREVIEW_SCREENSHOT_DIR,{recursive:true});
  const html=await page.evaluate(()=>'<base href="'+location.href+'">'+[...document.querySelectorAll('head link[rel="stylesheet"]')].map(l=>l.outerHTML).join('')+'<style>body{margin:0;background:white}</style>'+document.querySelector('#printPreview').innerHTML),shot=await browser.newPage({viewport:{width:900,height:1250}});
  await shot.setContent(html);await shot.evaluate(()=>Promise.all([document.fonts.ready,...[...document.images].map(i=>i.decode())]));
  await shot.locator('#previewFront').screenshot({path:path.join(process.env.PREVIEW_SCREENSHOT_DIR,'continuous-front.png')});await shot.locator('#previewBack').screenshot({path:path.join(process.env.PREVIEW_SCREENSHOT_DIR,'continuous-answer.png')});await shot.close();
 }
 await page.click('#previewCloseBtn');await preview('auto');assert.equal(await page.locator('#previewFront .questions.double').count(),1,'automatic mode should switch to double columns when single does not fit');assert.equal(await page.locator('.sheet[data-side="front"]').count(),1);assert.equal(await page.locator('.sheet[data-side="back"]').count(),1);assert.ok((await checkBounds()).every(x=>x.contained));
 await basket(['MANY']);await preview('double');assert.ok(await page.locator('.sheet[data-side="front"]').count()>1);assert.ok(await page.locator('.sheet[data-side="back"]').count()>1);
 const sequence=await page.locator('.sheet[data-side="front"] .paper-block').evaluateAll(bs=>bs.map(b=>b.textContent.match(/续页题干(\d+)/)?.[1]));assert.deepEqual(sequence,Array.from({length:90},(_,i)=>String(i).padStart(3,'0')));const answers=await page.locator('.sheet[data-side="back"] .paper-block').evaluateAll(bs=>bs.map(b=>b.textContent.match(/续页答案(\d+)/)?.[1]));assert.deepEqual(answers,Array.from({length:80},(_,i)=>String(i).padStart(3,'0')));assert.ok((await checkBounds()).every(x=>x.contained));
 const labels=await page.locator('.page-label').allTextContents();assert.ok(labels.every((s,i)=>s.endsWith((i+1)+'/'+labels.length)));assert.equal(await page.locator('#previewStatus').getAttribute('data-overflow'),'yes','more than front/back two pages is still reported for stage-four export handling');
 const feedback=await page.locator('.sheet[data-side="front"] .feedback-slot').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().height));
 assert.ok(feedback.slice(0,-1).every(h=>h===0)&&feedback.at(-1)>0,'feedback occupies space only on the final question page');
 await basket(['PICTURECHOICE']);await preview('auto');
 const optionsPicture=page.locator('#previewFront .paper-picture-option');
 assert.deepEqual(await optionsPicture.locator('.paper-picture-label').allTextContents(),['A.','B.','C.','D.']);
 const boxes=await optionsPicture.evaluateAll(nodes=>nodes.map(node=>{
  const text=node.querySelector('span').getBoundingClientRect(),image=node.querySelector('img');
  return {y:text.top,inline:text.right<=image.getBoundingClientRect().left,src:image.getAttribute('src')};
 }));
 assert.equal(boxes[0].y,boxes[1].y);
 assert.ok(boxes[1].y<boxes[2].y&&boxes.every(box=>box.inline));
 assert.deepEqual(boxes.map(box=>box.src),['A','B','C','D'].map(label=>image(label)));

 await page.click('#previewExportBtn');
 await page.waitForSelector('#studentNameDialog[open]');
 const optionDownload=page.waitForEvent('download');
 await page.click('#exportGenericWord');
 const optionZip=await require('../jszip.min.js').loadAsync(fs.readFileSync(await (await optionDownload).path()));
 const optionXml=await optionZip.file('word/document.xml').async('string');
 assert.deepEqual([...optionXml.matchAll(/<w:tr><w:trPr><w:cantSplit\/><\/w:trPr>[\s\S]*?<\/w:tr>/g)].map(row=>
  [...row[0].matchAll(/>([A-D]\.)<\/w:t>|r:embed="(rId\d+)"/g)].map(token=>token[1]||token[2])
 ).filter(row=>row.length),[['A.','rId2','B.','rId3'],['C.','rId4','D.','rId5']]);
 await page.click('#previewCloseBtn');await preview('double');
 assert.deepEqual(await page.locator('.sheet[data-side="front"] .paper-picture-options').evaluateAll(rows=>rows.map(row=>row.children.length)),[1,1,1,1]);

 await basket(['ILLUSTRATED']);await preview('auto');
 assert.equal(await page.locator('#previewFront .gallery img').count(),2);
 assert.equal(await page.locator('#previewFront img').count(),3);
 assert.match(await page.locator('#previewStatus').innerText(),/图片位置待核对/);
 assert.equal(await page.locator('#previewFront [data-option]').count(),0);
 assert.equal(await page.locator('#previewFront .paper-data-table').count(),1);
 await page.click('#previewExportBtn');
 await page.waitForSelector('#studentNameDialog[open]');
 const downloaded=page.waitForEvent('download');
 await page.click('#exportGenericWord');
 const zip=await require('../jszip.min.js').loadAsync(fs.readFileSync(await (await downloaded).path()));
 const xml=await zip.file('word/document.xml').async('string');
 assert.equal((xml.match(/<wp:inline /g)||[]).length,3);
 assert.match(xml,/w:tblGrid><w:gridCol w:w="5103"\/><w:gridCol w:w="5103"\//);
 assert.doesNotMatch(xml,/>[A-D]\. [A-D]</);
 const exportXml=async()=>{
  await page.click('#previewExportBtn');await page.waitForSelector('#studentNameDialog[open]');
  const downloading=page.waitForEvent('download');await page.click('#exportGenericWord');
  const zip=await JSZip.loadAsync(fs.readFileSync(await (await downloading).path()));
  return zip.file('word/document.xml').async('string');
 };
 const wordCells=(xml,match)=>page.evaluate(({xml,match})=>{
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  const rows=[...doc.getElementsByTagName('w:tr')].filter(tr=>[...tr.children].some(tc=>tc.localName==='tc'&&tc.textContent.includes(match)));
  const row=rows.at(-1);
  return row?[...row.children].filter(tc=>tc.localName==='tc').map(tc=>({
   text:tc.textContent,pictures:[...tc.getElementsByTagName('a:blip')].map(b=>b.getAttribute('r:embed'))
  })):[];
 },{xml,match});
 await basket(['LEVER']);await preview('auto');
 const captions=await page.locator('#previewFront .paper-picture-option').evaluateAll(nodes=>nodes.map(node=>({
  text:node.querySelector('span').textContent,src:node.querySelector('img').getAttribute('src'),
  below:node.querySelector('img').getBoundingClientRect().top>=node.querySelector('span').getBoundingClientRect().bottom
 })));
 assert.deepEqual(captions.map(c=>c.text),['A. 汽车方向盘','B. 门把手','C. 水龙头','D. 雨刮器']);
 assert.deepEqual(captions.map(c=>c.src),['A','B','C','D'].map(label=>image(label)));
 assert.ok(captions.every(c=>c.below));
 const leverXml=await exportXml();
 assert.deepEqual(await wordCells(leverXml,'汽车方向盘'),[{text:'A. 汽车方向盘',pictures:['rId2']},{text:'B. 门把手',pictures:['rId3']}]);
 assert.deepEqual(await wordCells(leverXml,'水龙头'),[{text:'C. 水龙头',pictures:['rId4']},{text:'D. 雨刮器',pictures:['rId5']}]);
 await basket(['CELLFIGURES']);await preview('auto');
 const tableRows=page.locator('#previewFront .paper-data-table tr');assert.equal(await tableRows.count(),3);
 assert.deepEqual(await tableRows.nth(1).locator('td img').evaluateAll(imgs=>imgs.map(img=>img.getAttribute('src'))),['A','B','C','D'].map(label=>image(label)));
 assert.equal(await page.locator('#previewFront > .questions .images').count(),0);
 const tableXml=await exportXml();
 const tablePictureCells=await page.evaluate(xml=>{
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  const rows=[...doc.getElementsByTagName('w:tr')];
  const headings=rows.find(tr=>tr.getElementsByTagName('w:tc').length===4&&tr.textContent.includes('拉弓'));
  return [...headings.nextElementSibling.getElementsByTagName('w:tc')].map(tc=>tc.getElementsByTagName('a:blip')[0]?.getAttribute('r:embed'));
 },tableXml);
 assert.deepEqual(tablePictureCells,['rId2','rId3','rId4','rId5']);
 await page.click('#previewCloseBtn');
 await page.locator('[data-edit="ILLUSTRATED"]').click();
 const position=page.getByRole('combobox',{name:'题图1位置'});
 await position.selectOption({label:'表 1 · 第 2 行第 1 列（A、拉弓）'});
 await page.locator('[data-action="save"]').click();
 await page.waitForFunction(()=>document.querySelector('#teStatus').textContent.includes('正式版本已保存'));
 await page.locator('[data-action="close"]').click();
 await basket(['ILLUSTRATED']);await preview('auto');
 assert.equal(await page.locator('#previewFront tr').nth(1).locator('td').first().locator('img').getAttribute('src'),image('A'));
 await basket(['HUGE']);await preview('double');assert.equal(await page.locator('.sheet.oversize').count(),1);assert.equal(await page.locator('.sheet.oversize .paper-data-table tr').count(),66);assert.ok(await page.locator('.sheet.oversize .page-warning').isVisible());assert.ok(await page.locator('.sheet.oversize').evaluate(s=>s.getBoundingClientRect().height>1123));assert.equal(await page.locator('#previewStatus').getAttribute('data-overflow'),'yes');
 assert.ok(await page.locator('.sheet.oversize').evaluate(s=>s.querySelector('.paper-data-table').getBoundingClientRect().bottom<s.querySelector('.foot').getBoundingClientRect().top),'oversized table must remain above the footer');
 await page.click('#previewCloseBtn');
 // Import real Word paragraph and table nodes in a new source, including an answer diagram.
 const sourceName='版式位置验收.docx',sourceDoc=new JSZip();
 const para=content=>'<w:p>'+content+'</w:p>',run=text=>'<w:r><w:t>'+text+'</w:t></w:r>';
 const drawing=rid=>'<w:r><w:drawing><a:blip r:embed="'+rid+'"/></w:drawing></w:r>';
 const sourceRows=[[run('左列'),run('右列')],[run('甲'),drawing('rIdLeft')],[drawing('rIdRight'),run('乙')]];
 const sourceTable='<w:tbl>'+sourceRows.map(row=>'<w:tr>'+row.map(cell=>'<w:tc>'+para(cell)+'</w:tc>').join('')+'</w:tr>').join('')+'</w:tbl>';
 sourceDoc.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:schemas-microsoft-com:vml"><w:body>'+
  para(run('1．比较表格数据。'))+sourceTable+para(run('根据')+drawing('rIdMiddle')+run('写出判断过程。'))+
  para(run('2．找出费力杠杆。'))+['A. 撬石头','B. 船桨','C. 小推车','D. 修树剪刀'].map(text=>para(run(text))).join('')+
  ['Left','Right','Middle','Answer'].map(id=>para(drawing('rId'+id))).join('')+
  para(run('3．参看甲图。')+'<w:r><w:pict><v:shape><v:imagedata r:id="rIdLeft"/><v:textbox><w:txbxContent><w:p><w:r><w:t>白纸玻璃板支架</w:t></w:r></w:p></w:txbxContent></v:textbox></v:shape></w:pict><w:br/></w:r>'+run('4．参看乙图。')+drawing('rIdRight'))+
  para(run('参考答案与试题解析'))+para(run('1．【答案】计算结果如下'))+para(drawing('rIdAnswer'))+para(run('可按表格逐项核对。'))+
  para(run('2．【答案】B'))+para(run('3．【答案】甲')+'<w:r><w:br/></w:r>'+run('4．【答案】乙'))+'</w:body></w:document>');
 const ids=['Left','Right','Middle','Answer'];
 sourceDoc.file('word/_rels/document.xml.rels','<Relationships>'+ids.map(id=>'<Relationship Id="rId'+id+'" Type="image" Target="media/'+id+'.svg"/>').join('')+'</Relationships>');
 ids.forEach(id=>sourceDoc.file('word/media/'+id+'.svg',Buffer.from(image(id).split(',')[1],'base64')));
 await page.click('#addQuestionsBtn');
 await page.locator('#fileInput').setInputFiles({name:sourceName,mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await sourceDoc.generateAsync({type:'nodebuffer'})});
 await page.waitForFunction(()=>!document.querySelector('#bmApply').hidden&&!document.querySelector('#bmApply').disabled);
 await page.click('#bmApply');await page.waitForFunction(()=>document.querySelector('#bmImportStatus').textContent.startsWith('处理完成'));
 await page.click('[data-bm-close="bankImportDialog"]');
 const imported=await page.evaluate(source=>new Promise((resolve,reject)=>{
  const req=indexedDB.open(PhysicsBankWorkspace.current().dbName);req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{const all=req.result.transaction('questions').objectStore('questions').getAll();all.onsuccess=()=>{req.result.close();resolve(all.result.filter(q=>q.source===source));};};
 }),sourceName);
 assert.equal(imported.length,4);
 const withLegacyImage=imported.find(q=>q.sourceNo==='3'),withModernImage=imported.find(q=>q.sourceNo==='4');
 assert.equal(withLegacyImage.stem,'参看甲图。');assert.equal(withLegacyImage.answer,'甲');
 assert.equal(withModernImage.stem,'参看乙图。');assert.equal(withModernImage.answer,'乙');
 assert.equal(withLegacyImage.images[0].data,image('Left'));
 assert.equal(withModernImage.images[0].data,image('Right'));
 const stored=imported.find(q=>q.sourceNo==='1'),detached=imported.find(q=>q.sourceNo==='2');
 assert.ok(detached.images.every(im=>im.sourcePlacement.kind==='detached'));
 assert.deepEqual(stored.images.map(m=>[m.sourcePlacement.kind,m.sourcePlacement.row,m.sourcePlacement.column]),[['table',1,1],['table',2,0],['paragraph',undefined,undefined]]);
 assert.equal(stored.answerImages[0].sourcePlacement.text,'计算结果如下');
 await basket([stored.id]);await preview('auto');
 assert.equal(await page.locator('#previewFront tr').nth(1).locator('td').nth(1).locator('img').getAttribute('src'),image('Left'));
 assert.equal(await page.locator('#previewFront tr').nth(2).locator('td').nth(0).locator('img').getAttribute('src'),image('Right'));
 assert.deepEqual(await page.locator('#previewFront .paper-block').last().locator('.paper-text').allTextContents(),['根据','写出判断过程。']);
 assert.equal(await page.locator('#previewBack .paper-block').first().locator('img').getAttribute('src'),image('Answer'));
 await basket([detached.id]);await preview('auto');
 assert.deepEqual(await page.locator('#previewFront .paper-picture-option img').evaluateAll(imgs=>imgs.map(img=>img.getAttribute('src'))),ids.map(label=>image(label)));
 await page.click('#previewCloseBtn');

 const mixed=[
  q('DENSE1','水循环中蕴含着丰富的物态变化过程。下列现象中属于液化的是（　　）\nA. (1)(3)\nB. (1)(4)\nC. (2)(3)\nD. (2)(4)','A',{type:'选择题',images:[{data:image('条形组合图',960,260)}]}),
  q('DENSE2','在清晨观测天气时，同学们记录了云、霜和露的变化。关于记录中的物态变化，下列说法正确的是（　　）\nA. 云雾的形成需要从周围环境吸热\nB. 冰雪在阳光下逐渐消融时需要向外放热\nC. 水蒸气在低温下直接形成霜是凝华现象\nD. 草叶上的露形成时需要不断从外界吸热','C',{type:'选择题'}),
  q('DENSE3','下列物态变化的实例中，由于液化形成的是（　　）\nA. 初春，湖面冰化成的水\nB. 盛夏，草叶上的露珠\nC. 深秋，树枝上的霜\nD. 严冬，树枝上的雾凇','B',{type:'选择题',images:['A','B','C','D'].map(label=>({optionLabel:label,data:image(label,580,500)}))}),
  q('DENSE4','吹箫时，发出的声音是空气柱振动产生的。改变手指按压的气孔，可以改变声音的哪一特性？','音调',{images:[{data:image('人物',520,640)}]}),
  q('DENSE5','水瓶琴的七个玻璃瓶装有不同高度的水，比较各瓶的音调。','空气柱振动',{images:[{data:image('七个瓶子',920,320)}]})
 ];
 await page.evaluate(qs=>new Promise(resolve=>{
  const r=indexedDB.open(PhysicsBankWorkspace.current().dbName);
  r.onsuccess=()=>{const tx=r.result.transaction('questions','readwrite');qs.forEach(q=>tx.objectStore('questions').put(q));tx.oncomplete=()=>{r.result.close();resolve();};};
 }),mixed.map(question=>({...question,source:'五题组合版式测试'})));
 await page.reload();
 await page.waitForSelector('#results [data-add]');
 await page.click('#resetFiltersBtn');
 await page.fill('#search','五题组合版式测试');
 await page.waitForSelector('[data-add="DENSE5"]');
 await basket(mixed.map(q=>q.id));await preview('double');
 const shortOptionPairs=()=>page.locator('#previewFront [data-question="1"] .paper-text-options')
  .evaluateAll(rows=>rows.map(row=>[...row.children].map(option=>option.dataset.option)));
 assert.deepEqual(await shortOptionPairs(),[['A','B'],['C','D']]);
 const widthOf=number=>page.locator('.sheet[data-side="front"] [data-question="'+number+'"] img').evaluate(img=>img.getBoundingClientRect().width);
 const originalPortrait=await widthOf(4),originalBottles=await widthOf(5);
 await page.click('#previewCloseBtn');await preview('auto');
 assert.match(await page.locator('#previewStatus').innerText(),/已适度调整部分题图尺寸/);
 const mixedFront=page.locator('.sheet[data-side="front"]');
 assert.equal(await mixedFront.count(),1);
 assert.deepEqual(await shortOptionPairs(),[['A','B'],['C','D']]);
 assert.deepEqual(await mixedFront.locator('[data-question="3"] .paper-picture-options').evaluateAll(rows=>rows.map(row=>row.children.length)),[2,2]);
 assert.ok(await widthOf(4)<originalPortrait);
 assert.ok(await widthOf(5)>=originalBottles-1);
 assert.ok((await checkBounds()).every(x=>x.contained));
 const mixedXml=await exportXml();
 assert.match(mixedXml,/w:cols w:num="2"/);
 assert.deepEqual((await wordCells(mixedXml,'A. (1)(3)')).map(cell=>cell.text),['A. (1)(3)','B. (1)(4)']);
 assert.deepEqual((await wordCells(mixedXml,'C. (2)(3)')).map(cell=>cell.text),['C. (2)(3)','D. (2)(4)']);
 assert.deepEqual((await wordCells(mixedXml,'初春')).map(cell=>cell.pictures.length),[1,1]);
 assert.deepEqual((await wordCells(mixedXml,'深秋')).map(cell=>cell.pictures.length),[1,1]);
 const portraitExtent=Number(mixedXml.slice(mixedXml.indexOf('吹箫时')).match(/<wp:extent cx="(\d+)"/)[1]);
 assert.ok(Math.abs(portraitExtent/9525-await widthOf(4))<2,'Word and A4 use the same portrait display width');
 await page.click('#previewCloseBtn');

 // The list must reach its last item with mixed filters and keep the basket while refining the search.
 const bigger=[...Array.from({length:113},(_,i)=>q('SCROLL'+i,'长列表样题 '+i,'答案',{type:i%2?'填空题':'选择题',images:i===112?[{data:image('LAST')}]:[]})),
  ...Array.from({length:64},(_,i)=>q('MC'+i,'长列表样题 选择 '+i,'答案',{type:'选择题'}))];
 await page.evaluate(qs=>new Promise(resolve=>{const r=indexedDB.open(PhysicsBankWorkspace.current().dbName);r.onsuccess=()=>{const tx=r.result.transaction('questions','readwrite');qs.forEach(q=>tx.objectStore('questions').put(q));tx.oncomplete=()=>{r.result.close();resolve();};};}),bigger);
 await page.reload();
 await page.waitForSelector('#results [data-add]');
 await page.click('#resetFiltersBtn');
 await page.click('#clearBasketBtn');
 await page.fill('#search','长列表样题');
 const list=page.locator('#results');
 await page.waitForFunction(()=>document.querySelector('#count').textContent==='共 177 道');
 assert.ok(await list.locator('.qcard').count()<177);
 const rollToEnd=async count=>{
  while(await list.locator('.bank-result-tail').count()){
   const shown=await list.locator('.qcard').count();
   await list.locator('.bank-result-tail').scrollIntoViewIfNeeded();
   await page.waitForFunction(shown=>document.querySelectorAll('#results .qcard').length>shown,shown);
  }
  assert.equal(await list.locator('.qcard').count(),count);
 };
 await rollToEnd(177);
 await list.locator('[data-add="SCROLL112"]').scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>document.querySelector('[data-add="SCROLL112"]').closest('.qcard').querySelector('img').naturalWidth>0);
 await list.locator('[data-add="SCROLL112"]').click();
 await page.selectOption('#typeFilter','选择题');
 await page.waitForFunction(()=>document.querySelector('#count').textContent==='共 121 道');
 assert.equal(await page.locator('#basketCount').innerText(),'1道');
 assert.equal(await list.evaluate(el=>el.scrollTop),0);
 await rollToEnd(121);
 assert.equal(await list.locator('[data-add="SCROLL111"]').count(),0);
 assert.equal(await list.locator('[data-add="SCROLL112"]').count(),1);
 assert.deepEqual(errors,[]);console.log('PASS: sequential balanced columns, long-question and answer flow, atomic options/images/tables, exact multi-page content/order/counts and visible oversized tables');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
