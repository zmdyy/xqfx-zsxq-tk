/* Shared print blocks. Pagination moves whole blocks, never the question number parity. */
(function(root){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const settings={widthMm:210,heightMm:297,topMm:14,bottomMm:14,sideMm:15,gapMm:9,fontPt:11};
function mathRanges(text){return [...text.matchAll(/\\\([\s\S]*?\\\)/g)].map(m=>[m.index,m.index+m[0].length]);}
function outside(ranges,pos){return !ranges.some(([a,b])=>pos>=a&&pos<b);}
function lines(text){const ranges=mathRanges(text),out=[];let start=0;for(let i=0;i<text.length;i++)if(text[i]==='\n'&&outside(ranges,i)){out.push(text.slice(start,i));start=i+1;}out.push(text.slice(start));return out;}
function tableCells(line){const ranges=mathRanges(line),cells=[];let start=0;for(let i=0;i<line.length;i++)if(line[i]==='|'&&outside(ranges,i)){cells.push(line.slice(start,i).trim());start=i+1;}cells.push(line.slice(start).trim());return cells;}
function paragraphs(text,tableSignatures=new Set()){
 const list=lines(text),out=[];
 for(let i=0;i<list.length;){
  const cells=tableCells(list[i]);
  if(cells.length>1&&(tableSignatures.has(tableKey([cells]))||(i+1<list.length&&tableCells(list[i+1]).length>1))){
   const rows=[cells];i++;
   while(i<list.length&&tableCells(list[i]).length>1)rows.push(tableCells(list[i++]));
   out.push({kind:'table',rows});
  }
  else{const line=list[i++].trim();if(line)out.push({kind:'paragraph',text:line});}
 }return out;
}
function splitOptions(blocks,choice){
 const all=blocks.filter(b=>b.kind==='paragraph').map(b=>b.text).join('\n'),ranges=mathRanges(all);
 const marks=[...all.matchAll(/([A-D])[.．、:：)）]/g)].filter(m=>outside(ranges,m.index)&&(!m.index||!/[A-Za-z]/.test(all[m.index-1])));
 let chosen=null;for(let i=marks.length-1;i>=0;i--){if(marks[i][1]!=='A')continue;const list=marks.slice(i);if((choice?list.length>=1:list.length>=3)&&list.every((m,j)=>!j||m[1].charCodeAt(0)>list[j-1][1].charCodeAt(0))&&list.every((m,j)=>all.slice(m.index+m[0].length,list[j+1]?.index??all.length).trim())){chosen=list;break;}}
 if(!chosen)return blocks;
 const positions=new Set(chosen.map(m=>m.index)),out=[];let active=null,offset=0;
 for(const b of blocks){
  if(b.kind==='table'){out.push(b);active=null;continue;}
  const rs=mathRanges(b.text),ms=[...b.text.matchAll(/([A-D])[.．、:：)）]/g)].filter(m=>outside(rs,m.index)&&positions.has(offset+m.index));offset+=b.text.length+1;
  if(!ms.length){if(active)active.text+='\n'+b.text;else out.push(b);continue;}
  const prefix=b.text.slice(0,ms[0].index).trim();if(prefix){if(active)active.text+='\n'+prefix;else out.push({kind:'paragraph',text:prefix});}
  ms.forEach((m,i)=>{active={kind:'option',label:m[1],text:b.text.slice(m.index,ms[i+1]?.index??b.text.length).trim()};out.push(active);});
 }return out;
}
// Presentation only: never change stored source text. Math and table spacing remain intact.
function fillBlanks(text,render){
 return lines(String(text||'')).map(line=>{
  if(tableCells(line).length>1)return line;
  const ranges=mathRanges(line);
  return line.replace(/[ \t\u00a0\u3000]+/g,(gap,pos)=>{
   if(!outside(ranges,pos)||!line.slice(0,pos).trim()||!line.slice(pos+gap.length).trim())return gap;
   if((line[pos-1]==='('&&line[pos+gap.length]===')')||(line[pos-1]==='（'&&line[pos+gap.length]==='）'))return gap;
   if(gap.length<2&&!/[\t]/.test(gap)&&!(/^[\u00a0\u3000]{2,}$/.test(gap)))return gap;
   // Keep existing underline runs and English word alignment unchanged.
   if(/[A-D][.．、:：)）]$/.test(line.slice(0,pos))||line[pos-1]==='_'||line[pos+gap.length]==='_'||(/[A-Za-z]/.test(line[pos-1])&&/[A-Za-z]/.test(line[pos+gap.length])))return gap;
   return render?render(gap):'_'.repeat(Math.max(6,Math.min(20,gap.length)));
  });
 }).join('\n');
}
function selectAnswerSections(text,extras=[],core=['答案','解答']){
 text=String(text||'');const ranges=mathRanges(text),marks=[...text.matchAll(/【(答案|知识点|分析|解析|解答)】/g)].filter(m=>outside(ranges,m.index));
 if(!core.length&&!extras.length)return '未勾选答案内容。';
 if(!marks.length)return core.includes('答案')?text:text.trim()?'本题答案未分栏目，可勾选「答案」显示。':'';
 const allowed=new Set([...core,...extras]);
 const pieces=core.includes('答案')?[text.slice(0,marks[0].index)]:[];
 marks.forEach((m,i)=>{if(allowed.has(m[1]))pieces.push(text.slice(m.index,marks[i+1]?.index??text.length));});
 return pieces.join('').trim()||'本题仅有未勾选的答案栏目，请勾选对应栏目后导出。';
}
function imageOptionLabels(details, mapping, count) {
 const labels = Array.from({length:count}, (_, i) => {
  const info = details[i] || {};
  const explicit = String(info.optionLabel||'').trim().toUpperCase().replace(/[.．、:：)）]/g,'');
  return explicit || Object.keys(mapping).find(label=>Array.isArray(mapping[label])&&mapping[label].includes(info.sourceIndex??i)) || '';
 });
 return labels;
}

function pictureOptionRows(blocks, {layout,compactFigures}) {
 const rows = [];
 const columnWidth=(settings.widthMm-2*settings.sideMm-(layout==='double'?settings.gapMm:0))*96/25.4/(layout==='double'?2:1);
 const pairedWidth=columnWidth/2-12;
 const fitsPair=choice=>!(Number(choice.images[0].displayWidth)>pairedWidth);
 const pairCaptions=compactFigures&&blocks.filter(block=>block.kind==='option').length===4&&
   blocks.filter(block=>block.kind==='option'&&block.images?.length===1&&!blankOption.test(block.text)).length===4;
 for (const block of blocks) {
  const pictured = block.kind==='option' && block.images?.length===1 && !block.beforeImages?.length;
  if (!pictured) {
   rows.push(block);
   continue;
  }
  const previous = rows.at(-1);
  if ((layout!=='double'||pairCaptions) && previous?.kind==='picture-options' && previous.choices.length===1 &&
      fitsPair(previous.choices[0]) && fitsPair(block) &&
      (layout!=='double'||!blankOption.test(block.text)) &&
      blankOption.test(previous.choices[0].text)===blankOption.test(block.text)) previous.choices.push(block);
  else rows.push({kind:'picture-options',choices:[block]});
 }
 return rows;
}
function shortOptionRows(blocks,layout){
 const start=blocks.findIndex(block=>block.kind==='option');
 if(start<0)return blocks;
 const options=blocks.slice(start,start+4);
 if(options.map(block=>block.label).join('')!==optionLabels||options.some(block=>block.kind!=='option'||
   block.images?.length||block.beforeImages?.length||block.inlineImages?.length||/[\n\\]/.test(block.text)))return blocks;
 const longest=Math.max(...options.map(block=>[...block.text].reduce((n,char)=>n+(char.charCodeAt(0)>255?2:1),0)));
 const size=layout==='double'?28:52;
 if(longest>size)return blocks;
 const count=longest<=size/2?4:2,rows=[];
 for(let i=0;i<4;i+=count)rows.push({kind:'text-options',choices:options.slice(i,i+count)});
 return [...blocks.slice(0,start),...rows,...blocks.slice(start+4)];
}

const optionLabels='ABCD', blankOption=/^[A-D][.．、:：)）]$/;
const anchorText=text=>String(text??'').replace(/^\s*\d{1,3}(?:[．、]|\.(?!\d))\s*/,'').trim();
const tableKey=rows=>JSON.stringify(rows.map(row=>row.map(cell=>cell.replace(/\s+/g,''))));
const wordTableKey=text=>{const rows=lines(text).map(tableCells);return rows.every(row=>row.length>1)?tableKey(rows):null;};
function identifyTables(blocks){
 const seen=new Map();
 return blocks.filter(b=>b.kind==='table').map(block=>{
  const key=tableKey(block.rows),occurrence=seen.get(key)||0;
  seen.set(key,occurrence+1);
  return {block,key,occurrence};
 });
}
function optionTable(block){
 return block.rows[0]?.length===4&&[...optionLabels].every((label,i)=>
  new RegExp('^'+label+'[.．、:：)）]').test(block.rows[0][i]));
}
function placementChoices(text,answerSide=false,images=[]){
 const choices=answerSide?[]:[...optionLabels].map(label=>({label:'选项 '+label,value:{kind:'option',label}}));
 identifyTables(paragraphs(anchorText(text),knownTableKeys(images))).forEach(({block,key,occurrence},tableIndex)=>{
  block.rows.forEach((row,r)=>row.forEach((cell,c)=>{
   const heading=optionTable(block)&&r>0?'（'+block.rows[0][c]+'）':'';
   choices.push({label:'表 '+(tableIndex+1)+' · 第 '+(r+1)+' 行第 '+(c+1)+' 列'+heading,
    value:{kind:'table',tableKey:key,occurrence,row:r,column:c}});
  }));
 });
 return choices;
}
function knownTableKeys(images){
 return new Set(images.flatMap(info=>[info?.placement?.tableKey,info?.sourcePlacement?.tableKey].filter(Boolean)));
}
function itemBlocks(item,num,answerSide=false,options={}){
 const raw=anchorText(answerSide?selectAnswerSections(item.answer,options.answerSections,options.answerCoreSections):item.stem);
 const noAnswer=answerSide&&options.answerCoreSections?.length===0&&!options.answerSections?.length;
 const sources=noAnswer?[]:answerSide?item.answerImages||[]:item.images||[],details=answerSide?item.answerImageDetails||[]:item.imageDetails||[];
 const parsed=paragraphs(raw,knownTableKeys(details));
 const blocks=answerSide?parsed:splitOptions(parsed,/选择/.test(item.q?.type||''));
 if(!blocks.length)blocks.push({kind:'paragraph',text:answerSide?'答案待核对':'题干缺失'});
 const tables=identifyTables(blocks),choiceTables=answerSide?[]:tables.filter(t=>optionTable(t.block));
 const labels=answerSide?[]:imageOptionLabels(details,item.optionImageIndexes||{},sources.length);
 const unbound=[],opening=[],afterTables=new Map();
 const add=(block,key,image)=>{(block[key]??=[]).push(image);};
 if(choiceTables.length&&sources.length){
  for(let i=blocks.length-1;i>=0;i--){
   const block=blocks[i];
   if(block.kind==='option'&&block.text.replace(/\s/g,'').slice(2)===block.label)blocks.splice(i,1);
  }
 }
 if(!answerSide&&sources.length&&!choiceTables.length){
  const blanks=[];
  while(blocks.length&&blocks.at(-1).kind==='paragraph'&&/^(?:[A-D][.．、:：)）]\s*)+$/.test(blocks.at(-1).text)){
   blanks.unshift(...[...blocks.pop().text.matchAll(/[A-D][.．、:：)）]/g)].map(m=>({kind:'option',label:m[0][0],text:m[0]})));
  }
  blocks.push(...blanks);
 }
 const choices=blocks.filter(b=>b.kind==='option');
 const independentFigure=blocks.some(b=>b.kind==='paragraph'&&/(?:如\s*(?:下)?图|见图|下[面方]?(?:的)?图|图\s*[0-9０-９一二三四甲乙丙丁中所示]|示意图|装置图|题图)/.test(b.text));
 const emptyRows=choiceTables.length===1?choiceTables[0].block.rows.map((row,r,all)=>
  r>0&&r<all.length-1&&row.length===4&&row.every(c=>!c)?r:-1).filter(r=>r>=0):[];
 const canInfer=info=>!info?.placement&&(!info?.sourcePlacement||info.sourcePlacement.kind==='detached');
 const legacyTable=emptyRows.length===1&&!choices.length&&labels.every(label=>!label)&&
  !independentFigure&&sources.length===4&&sources.every((_,i)=>canInfer(details[i]));
 const orderedOptions=choices.map(b=>b.label).join('')===optionLabels&&
  blocks.slice(-4).every(b=>b.kind==='option')&&!independentFigure;
 const legacyOptions=!answerSide&&!choiceTables.length&&orderedOptions&&sources.length===4&&
  sources.every((_,i)=>canInfer(details[i])&&(!labels[i]||labels[i]===optionLabels[i]));
 const paragraphsByText=new Map();
 blocks.forEach(block=>{
  if(block.kind!=='paragraph')return;
  const key=anchorText(block.text);
  if(!paragraphsByText.has(key))paragraphsByText.set(key,[]);
  paragraphsByText.get(key).push(block);
 });
 sources.forEach((src,i)=>{
  const info=details[i]||{},label=labels[i],image={src,displayWidth:info.displayWidth,sourceIndex:info.sourceIndex??i};
  const placement=info.placement||(label?{kind:'option',label}:info.sourcePlacement);
  if(placement?.kind==='end'){unbound.push(image);return;}
  if(placement?.kind==='start'){opening.push(image);return;}
  if(placement?.kind==='option'||legacyOptions){
   const option=choices.find(b=>b.label===(placement?.label||optionLabels[i]));
   if(option){add(option,'images',image);return;}
  }
  if(['table','after-table'].includes(placement?.kind)||legacyTable){
   const found=legacyTable?choiceTables[0]:tables.find(t=>t.key===placement.tableKey&&t.occurrence===(placement.occurrence||0));
   if(found&&placement?.kind==='after-table'){
    if(!afterTables.has(found.block))afterTables.set(found.block,{kind:'image',images:[]});
    afterTables.get(found.block).images.push(image);return;
   }
   const row=legacyTable?emptyRows[0]:placement.row,column=legacyTable?i:placement.column;
   if(found?.block.rows[row]?.[column]!==undefined){
    const cells=found.block.cellImages??={};
    add(cells,row+':'+column,image);return;
   }
  }
  if(placement?.kind==='paragraph'){
   const paragraph=paragraphsByText.get(placement.text)?.[placement.occurrence||0];
   if(paragraph){
    if(placement.before)add(paragraph,'beforeImages',image);
    else if(placement.prefix&&paragraph.text.startsWith(placement.prefix)&&placement.prefix.length<paragraph.text.length)
     add(paragraph,'inlineImages',{...image,offset:placement.prefix.length});
    else add(paragraph,'images',image);
    return;
   }
  }
  if(placement||(!answerSide&&(choices.length||choiceTables.length)))image.unplaced=true;
  unbound.push(image);
 });
 const optionGroup=choices.length&&blocks.slice(-choices.length).every(b=>b.kind==='option')&&
  choices.every(b=>blankOption.test(b.text)&&!b.images?.length)&&unbound.some(im=>im.unplaced);
 if(optionGroup){
  blocks.splice(blocks.indexOf(choices[0]),choices.length,{kind:'option-group',text:choices.map(b=>b.text).join('　'),images:unbound});
 }else for(let i=0;i<unbound.length;i+=2)blocks.push({kind:'image',images:unbound.slice(i,i+2)});
 if(opening.length)blocks.unshift({kind:'image',images:opening});
 let rows=pictureOptionRows(blocks.flatMap(block=>{
  if(block.text!==undefined&&!answerSide&&!block.inlineImages)block.text=fillBlanks(block.text);
  return afterTables.has(block)?[block,afterTables.get(block)]:[block];
 }),options);
 if(options.compactFigures&&!answerSide)rows=shortOptionRows(rows,options.layout);
 return rows.map((b,i)=>({...b,number:num,itemId:item.id,index:i,first:i===0,last:i===rows.length-1,id:'q'+num+'b'+i,answerSide}));
}
function paragraphSegments(block){
 let offset=0;
 const segments=[];
 for(const image of [...(block.inlineImages||[])].sort((a,b)=>a.offset-b.offset)){
  if(image.offset>offset)segments.push({text:block.text.slice(offset,image.offset)});
  segments.push({image});
  offset=image.offset;
 }
 if(block.text.length>offset)segments.push({text:block.text.slice(offset)});
 return segments;
}
// Natural image dimensions are pixels. Available width and the result use points.
function fitPicture(image,size,available,maxHeight,grouped,compactFigures){
 const width=Math.max(1,size.w),height=Math.max(1,size.h);
 const explicit=Number(image.displayWidth);
 const wide=!grouped&&width/height>=2.1;
 const scale=compactFigures&&!wide?(grouped ? .9 : .8):1;
 const autoWidth=(compactFigures&&wide?Infinity:(grouped?4.8:6)*72/2.54)*scale;
 const autoHeight=(grouped?3.2:3.8)*72/2.54*scale;
 const requested=explicit>0?explicit*.75:Math.min(width*.75,autoWidth);
 const w=Math.min(requested,Math.max(1,available),(explicit>0?maxHeight:Math.min(maxHeight,autoHeight))*width/height);
 return {w,h:w*height/width};
}
function renderBlock(block,math=root.PhysicsMathContent){
 const inline=t=>math?math.inline(t):esc(t),number=block.first?'<b class="paper-number">'+block.number+'.</b> ':'';
 const picture=(im,label)=>'<img alt="第'+block.number+'题'+(label?'选项'+esc(label):'')+'插图" src="'+esc(im.src)+'"'+
   (im.displayWidth?' data-display-width="'+esc(im.displayWidth)+'"':'')+
   (im.displayWidth?' style="max-width:min(100%,'+Math.max(80,Math.min(1200,Number(im.displayWidth)||320))+'px)"':'')+'>';
 const pictures=(images,cls,label)=>images?.length?'<div class="'+cls+'">'+images.map(im=>picture(im,label)).join('')+'</div>':'';
 let content='';
 if(block.kind==='picture-options')content='<div class="paper-picture-options'+(block.choices.length>1?' paired':'')+'">'+
   block.choices.map((choice,i)=>'<div class="paper-picture-option'+(blankOption.test(choice.text)?'':' captioned')+'" data-option="'+esc(choice.label)+'"><span class="paper-picture-label">'+(!i?number:'')+inline(choice.text)+'</span>'+picture(choice.images[0],choice.label)+'</div>').join('')+'</div>';
 else if(block.kind==='text-options')content='<div class="paper-text-options" style="grid-template-columns:repeat('+block.choices.length+',minmax(0,1fr))">'+
   block.choices.map((choice,i)=>'<div class="paper-text" data-option="'+choice.label+'">'+(!i?number:'')+inline(choice.text)+'</div>').join('')+'</div>';
 else if(block.kind==='table')content=number+'<table class="paper-data-table">'+block.rows.map((row,i)=>'<tr>'+row.map((cell,c)=>{
   const tag=i?'td':'th';
   return '<'+tag+'>'+inline(cell)+pictures(block.cellImages?.[i+':'+c],'paper-cell-images','')+'</'+tag+'>';
 }).join('')+'</tr>').join('')+'</table>';
 else if(block.text!==undefined){
   const before=pictures(block.beforeImages,'images paper-paragraph-figure','');
   const segments=paragraphSegments(block).map(segment=>segment.image?pictures([segment.image],'images paper-paragraph-figure',''):
    '<div class="paper-text">'+inline(segment.text)+'</div>').join('');
   content=before||block.inlineImages?number+before+segments:'<div class="paper-text">'+number+inline(block.text)+'</div>';
 }else content=number;
 content+=pictures(block.images,'images'+(block.images?.length>1?' gallery':''),block.label);
 return '<div class="paper-block '+block.kind+(block.first?' question-start':'')+(block.last?' question-end':'')+'" data-block-id="'+block.id+'" data-question="'+block.number+'" data-kind="'+block.kind+'"'+(block.images?.some(im=>im.unplaced)?' data-review-image="yes"':'')+(block.label?' data-option="'+esc(block.label)+'"':'')+'>'+content+'</div>';
}
function sizePreviewPictures(host,layout,compactFigures){
 const double=layout==='double';
 for(const img of host.querySelectorAll('.paper-block img')){
  if(!(img.naturalWidth&&img.naturalHeight)||!img.closest)continue;
  const col=img.closest('.paper-column');
  const figure=img.closest('.images'),group=img.closest('.paper-picture-options'),cell=img.closest('.paper-data-table td,.paper-data-table th');
  let width=col.getBoundingClientRect().width*.75-6.5;
  let height=(double?1.95:2.65)*72,grouped=false;
  if(group){
   const count=group.children.length,block=group.closest('.paper-block');
   const labelWidth=group.querySelector('.captioned')?0:block.classList.contains('question-start')?34:17;
   width=col.getBoundingClientRect().width*.75/count-labelWidth-5.5;
   height=(count>1||double?1.81:2.13)*72;
   grouped=true;
  }else if(cell){
   width=col.getBoundingClientRect().width*.75/cell.parentElement.cells.length-9;
   height=1.65*72;
   grouped=true;
  }else if(figure?.classList.contains('gallery')){
   const paired=figure.children.length%2===0||img!==figure.lastElementChild;
   width=col.getBoundingClientRect().width*.75/(paired?2:1)-6.5;
   height=(paired?(double?1.65:1.89):(double?1.95:2.65))*72;
   grouped=true;
  }else if(figure?.classList.contains('paper-paragraph-figure')){
   height=2.65*72;
  }
  const size=fitPicture({displayWidth:img.dataset.displayWidth},{w:img.naturalWidth,h:img.naturalHeight},width,height,grouped,compactFigures);
  img.style.width=(size.w/.75)+'px';
  img.style.maxWidth='100%';
  img.style.maxHeight='none';
 }
}
function feedbackRows(answer=false){return answer?[['核对后：□ 能独立重做　□ 看懂但有困难　□ 需要教师讲解']]:[
 ['学生反馈表（完成后勾选，不影响评分）'],
 ['完成：□ 独立完成　□ 某一步卡住　□ 需要提示'],
 ['针对性：□ 正好练到　□ 部分相关　□ 不太适合'],
 ['困难：□ 题图　□ 规律　□ 步骤衔接　□ 作图表达　□ 其他：________']
];}
const style=`.sheet,.sheet *{box-sizing:border-box}.paper.sheet,.sheet{background:white;color:#111;font:${settings.fontPt}pt "Microsoft YaHei",SimSun,sans-serif;width:${settings.widthMm}mm;height:${settings.heightMm}mm;padding:${settings.topMm}mm ${settings.sideMm}mm ${settings.bottomMm}mm;position:relative;display:flex;flex-direction:column;overflow:visible;flex-shrink:0;page-break-after:always}.sheet:last-child{page-break-after:auto}.sheet h2{text-align:center;font-size:17pt;margin:0 0 5mm}.sheet .meta{text-align:center;font-size:10pt;border-bottom:1px solid #888;padding-bottom:4mm;margin-bottom:5mm}.sheet .questions{display:grid;grid-template-columns:minmax(0,1fr);gap:${settings.gapMm}mm;flex:1 1 0;min-height:0;align-items:stretch}.sheet .questions.double{grid-template-columns:repeat(2,minmax(0,1fr))}.sheet .paper-column{display:flex;flex-direction:column;min-width:0;min-height:0}.sheet .paper-block{flex-shrink:0;min-width:0;break-inside:avoid;page-break-inside:avoid;margin:0 0 3mm;overflow-wrap:anywhere}.sheet .question-start:not(:first-child){margin-top:2mm}.sheet .question-end{margin-bottom:5mm}.sheet .paper-text{white-space:pre-wrap;line-height:1.58}.sheet .paper-text-options{display:grid;gap:2mm}.sheet .images{display:grid;justify-items:center;align-items:center;gap:2.5mm;margin:1.5mm 0}.sheet .images img{max-width:100%;max-height:67mm;width:auto;height:auto;object-fit:contain}.sheet .double .images img{max-height:49.5mm}.sheet .gallery{grid-template-columns:repeat(2,minmax(0,1fr))}.sheet .gallery img{max-height:48mm}.sheet .gallery img:last-child:nth-child(odd){grid-column:1/-1}.sheet .double .gallery img{max-height:42mm}.sheet .paper-picture-options{display:grid;grid-template-columns:minmax(0,1fr);gap:5mm}.sheet .paper-picture-options.paired{grid-template-columns:repeat(2,minmax(0,1fr))}.sheet .paper-picture-option{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:1.8mm;min-width:0}.sheet .paper-picture-label{white-space:nowrap}.sheet .paper-picture-option.captioned{display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start}.sheet .captioned .paper-picture-label{white-space:pre-wrap;line-height:1.5}.sheet .paper-cell-images{display:grid;justify-items:center;gap:1.2mm;padding:.6mm 0}.sheet .paper-cell-images img{display:block;width:auto;height:auto;max-width:100%;max-height:42mm;object-fit:contain}.sheet .paper-picture-option img{display:block;width:auto;height:auto;max-width:100%;max-height:54mm;object-fit:contain}.sheet .paper-picture-options.paired img,.sheet .double .paper-picture-option img{max-height:46mm}.sheet .paper-data-table{border-collapse:collapse;width:100%;table-layout:fixed;line-height:1.5}.sheet .paper-data-table td,.sheet .paper-data-table th{border:1px solid #999;padding:1.5mm;white-space:pre-wrap;overflow-wrap:anywhere}.sheet .feedback-slot{flex:none;padding-top:4mm}.sheet .feedback-slot:empty,.sheet .feedback-slot[hidden]{display:none}.sheet .feedback{width:100%;border-collapse:collapse;font-size:9pt;margin:0}.sheet .feedback td,.sheet .feedback th{border:1px solid #aaa;padding:2mm;text-align:left}.sheet .foot{position:static;flex:none;width:100%;display:flex;justify-content:space-between;color:#666;font-size:9pt;padding-top:3mm;gap:5mm}.sheet .foot span:last-child{white-space:nowrap}.paper.sheet.oversize,.sheet.oversize{height:auto;min-height:${settings.heightMm}mm}.sheet.oversize .questions{flex:none}.sheet .page-warning{font-size:9pt;color:#a12c22;margin:0 0 2mm}.sheet .page-warning[hidden]{display:none}@media print{.sheet{box-shadow:none!important;margin:0!important}.sheet-container{display:block;max-height:none;overflow:visible;padding:0}@page{size:A4;margin:0}}`;
function planPages(blocks,metrics,capacity,lastCapacity,double){
 const count=blocks.length,prefix=[0],pictured=new Set();
 for(const [i,block] of blocks.entries()){
  prefix.push(prefix[i]+metrics[i].height);
  if(block.querySelector('img'))pictured.add(block.dataset.question);
 }
 const height=(start,end)=>end>start?prefix[end]-prefix[start]-metrics[start].top:0;
 const cutsQuestion=i=>i>0&&i<count&&blocks[i-1].dataset.question===blocks[i].dataset.question;
 const orphan=i=>cutsQuestion(i)&&blocks[i-1].classList.contains('question-start');
 // Prefer retaining the illustrated question on one page. Within a page a column break is softer.
 const cutCost=(i,page)=>!cutsQuestion(i)?0:orphan(i)?2500:
  pictured.has(blocks[i].dataset.question)?(page?1100:35):(page?60:8);
 const best=new Array(count+1);
 best[count]={score:0,breaks:0};
 for(let start=count-1;start>=0;start--){
  const offer=(mid,end,oversize=false)=>{
   const last=end===count,limit=last?lastCapacity:capacity;
   const left=height(start,mid),right=height(mid,end);
   if(!oversize&&Math.max(left,right)>limit+1)return;
   const split=mid<end?cutCost(mid,false):0,boundary=cutCost(end,true);
   const next=best[end];
   const balance=double?15*(Math.abs(left-right)/Math.max(1,limit))**2:0;
   const score=1000+split+boundary+balance+next.score+(oversize?50000:0);
   if(!best[start]||score<best[start].score){
    best[start]={mid,end,oversize,score,
     breaks:next.breaks+Number(mid<end&&cutsQuestion(mid))+Number(cutsQuestion(end))};
   }
  };
  for(let mid=start+1;mid<=count&&height(start,mid)<=capacity+1;mid++){
   offer(mid,mid);
   if(double)for(let end=mid+1;end<=count&&height(mid,end)<=capacity+1;end++)offer(mid,end);
  }
  if(!best[start])offer(start+1,start+1,true);
 }
 const pages=[];
 for(let start=0;start<count;){
  const page=best[start];
  pages.push({left:blocks.slice(start,page.mid),right:blocks.slice(page.mid,page.end),oversize:page.oversize});
  start=page.end;
 }
 return {pages,breaks:best[0].breaks};
}
function paginate(host){
 if(!root.document?.createElement||!host.querySelectorAll)return null;
 const faces=[...host.querySelectorAll('.sheet[data-side]')];if(!faces.length)return null;
 const results={frontPages:0,backPages:0,oversize:0,breaks:0,pages:[]};
 for(const source of faces){
  const side=source.dataset.side,blocks=[...source.querySelectorAll('.paper-block')];
  if(!blocks.length)continue;
  const questions=source.querySelector('.questions'),feedback=source.querySelector('.feedback-slot');
  const lastCapacity=questions.getBoundingClientRect().height-12;
  if(feedback)feedback.hidden=true;
  const capacity=questions.getBoundingClientRect().height-12;
  if(feedback)feedback.hidden=false;
  const metrics=blocks.map(block=>{
   const css=root.getComputedStyle(block),top=parseFloat(css.marginTop)||0;
   return {top,height:block.getBoundingClientRect().height+top+(parseFloat(css.marginBottom)||0)};
  });
  const plan=planPages(blocks,metrics,capacity,lastCapacity,questions.classList.contains('double'));
  const template=source.cloneNode(true);
  template.querySelectorAll('.paper-column').forEach(col=>col.replaceChildren());
  for(const [i,part] of plan.pages.entries()){
   const page=template.cloneNode(true),columns=page.querySelectorAll('.paper-column');
   page.id=(side==='front'?'previewFront':'previewBack')+(i?'_'+(i+1):'');
   page.dataset.facePage=String(i+1);
   const pageFeedback=page.querySelector('.feedback-slot');
   if(pageFeedback)pageFeedback.hidden=i<plan.pages.length-1;
   columns[0].append(...part.left);
   columns[1]?.append(...part.right);
   source.before(page);
   if(part.oversize){
    page.classList.add('oversize');
    const warning=page.querySelector('.page-warning');warning.hidden=false;
    warning.textContent='此处不可拆分内容超过一页高度，已完整显示，请检查打印效果。';
    page.querySelector('.questions').style.minHeight=(columns[0].getBoundingClientRect().height+12)+'px';
    results.oversize++;
   }
   results.pages.push(page);
  }
  results[side+'Pages']=plan.pages.length;results.breaks+=plan.breaks;source.remove();
 }
 results.pages.forEach((p,i)=>{const answer=p.dataset.side==='back',n=p.dataset.facePage,total=answer?results.backPages:results.frontPages;p.querySelector('.page-label').textContent=(answer?'答案':'题目')+' '+n+'/'+total+' · '+(i+1)+'/'+results.pages.length;});
 return {...results,pages:results.pages.map(p=>({side:p.dataset.side,number:Number(p.dataset.facePage),oversize:p.classList.contains('oversize')}))};
}
root.PhysicsPaperLayout={settings,style,feedbackRows,fillBlanks,selectAnswerSections,paragraphs,splitOptions,textLines:lines,wordTableKey,placementChoices,paragraphSegments,blankOption,itemBlocks,fitPicture,renderBlock,sizePreviewPictures,paginate};if(typeof module!=='undefined')module.exports=root.PhysicsPaperLayout;
})(typeof window!=='undefined'?window:globalThis);

