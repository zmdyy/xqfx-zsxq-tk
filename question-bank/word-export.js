/* 纯浏览器原生 OOXML 组卷：不使用 HTML altChunk / TikZ / 外部API。
 * 数据来自教师本机 IndexedDB；图片真正嵌入 DOCX，不依赖网页路径。
 */
(function(root){
'use strict';
const MIME='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const REL='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PICREL=REL+'/image';
const DRAW='http://schemas.openxmlformats.org/drawingml/2006/main';
const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const WP='http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const PIC='http://schemas.openxmlformats.org/drawingml/2006/picture';
const XML='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const escapeXml=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const uncode=v=>v.replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD]/g,'');
function textRun(s,bold=false,size=21,vertical=''){
  const fonts=size?'<w:rFonts w:ascii="Microsoft YaHei" w:eastAsia="Microsoft YaHei"/>':'';
  return '<w:r><w:rPr>'+fonts+(bold?'<w:b/>':'')+(vertical?'<w:vertAlign w:val="'+vertical+'"/>':'')+(size?'<w:sz w:val="'+size+'"/>':'')+'</w:rPr><w:t xml:space="preserve">'+escapeXml(uncode(s))+'</w:t></w:r>';
}
function paragraph(text,opts={}){
 const style=opts.style?'<w:pStyle w:val="'+opts.style+'"/>':'';
 const fontSize=opts.style?null:(opts.size||21);
 const align='<w:jc w:val="'+(opts.align||'left')+'"/>';
 const space='<w:spacing w:before="'+(opts.before||0)+'" w:after="'+(opts.after??100)+'"'+(style?'':' w:line="'+(opts.compact?260:348)+'" w:lineRule="atLeast"')+'/>';
 const pPr='<w:pPr>'+style+(opts.keep?'<w:keepNext/>':'')+(opts.flowing?'':'<w:keepLines/>')+(opts.pageBreakBefore?'<w:pageBreakBefore/>':'')+(opts.flowing?'<w:widowControl w:val="0"/>':'<w:widowControl/>')+'<w:snapToGrid w:val="0"/>'+space+align+'</w:pPr>';
 const run=t=>root.PhysicsMathContent?root.PhysicsMathContent.tokens(t).map(piece=>{
   if(piece.type==='math'){
     if(!root.mml2omml)throw Error('原生Word公式转换模块未加载');
     return root.mml2omml(root.PhysicsMathContent.mathml(piece.text).replace(/<annotation[\s\S]*?<\/annotation>/g,''));
   }
   return piece.text.split('\n').map((line,i)=>(i?'<w:r><w:br/></w:r>':'')+root.PhysicsMathContent.unicodeRuns(line,(v,vertical)=>textRun(v,opts.bold,fontSize,vertical))).join('');
 }).join(''):textRun(t,opts.bold,fontSize);
 const runs=root.PhysicsMathContent?run(String(text??'')):String(text??'').split('\n').map((line,i)=>(i?'<w:r><w:br/></w:r>':'')+run(line)).join('');
 return '<w:p>'+pPr+runs+'</w:p>';
}
function smallTable(rows,width,keepAfter=false,figures={},limit=680,compact=false){
 const count=Math.max(...rows.map(r=>r.length),1),widths=Array.from({length:count},()=>Math.floor(width/count));
 const cellPoints=Math.max(20,width/count/20-9);
 const rowHeights=rows.map((row,r)=>Math.max(...row.map((t,c)=>String(t).split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil([...line].reduce((w,c)=>w+(c.charCodeAt(0)>255?9.5:5.5),0)/cellPoints)),0)*17.4+(figures[r+':'+c]?.height||0)),17.4)+9);
 const estimated=rowHeights.reduce((sum,height)=>sum+height,0);
 const cells=rows.map((row,ri)=>{
   const fits=rowHeights[ri]<=680;
   // An oversized repeating header can replay its first images on the next
   // page instead of displaying the remaining ones.
   const textHeader=ri===0&&!row.some((_,i)=>figures['0:'+i]);
   const rowProps=fits?'<w:trPr><w:cantSplit/>'+(textHeader?'<w:tblHeader/>':'')+'</w:trPr>':'';
   return '<w:tr>'+rowProps+Array.from({length:count},(_,i)=>{
     const figure=figures[ri+':'+i];
     const keep=fits&&(!!figure||keepAfter||(estimated<=limit&&(ri<rows.length-1||i<count-1)));
     const cell=(row[i]||!figure?paragraph(row[i]||'',{size:19,after:compact?0:35,keep,compact}):'')+(figure?.xml||'');
     return '<w:tc><w:tcPr><w:tcW w:w="'+widths[i]+'" w:type="dxa"/><w:tcBorders><w:top w:val="single" w:sz="4" w:color="AAAAAA"/><w:left w:val="single" w:sz="4" w:color="AAAAAA"/><w:bottom w:val="single" w:sz="4" w:color="AAAAAA"/><w:right w:val="single" w:sz="4" w:color="AAAAAA"/></w:tcBorders><w:tcMar><w:top w:w="70" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tcMar><w:vAlign w:val="center"/></w:tcPr>'+cell+'</w:tc>';
   }).join('')+'</w:tr>';
 }).join('');
 const table='<w:tbl><w:tblPr><w:tblW w:w="'+width+'" w:type="dxa"/><w:tblBorders><w:insideH w:val="single" w:sz="4" w:color="AAAAAA"/><w:insideV w:val="single" w:sz="4" w:color="AAAAAA"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>'+widths.map(w=>'<w:gridCol w:w="'+w+'"/>').join('')+'</w:tblGrid>'+cells+'</w:tbl>';
 // A single non-splitting container row also protects the whole table during
 // column balancing. Oversized tables must remain pageable to avoid clipping.
 if(estimated>limit)return table;
 return '<w:tbl><w:tblPr><w:tblW w:w="'+width+'" w:type="dxa"/><w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(side=>'<w:'+side+' w:val="nil"/>').join('')+'</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="'+width+'"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:tcPr><w:tcW w:w="'+width+'" w:type="dxa"/></w:tcPr>'+table+'<w:p><w:pPr>'+(keepAfter?'<w:keepNext/>':'')+'<w:spacing w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p></w:tc></w:tr></w:tbl>';
}
// Section properties describe the current section, including how it starts.
// Body content uses genuine Word columns; headings and feedback use one column.
function sectionProperties(columns,type){
 const start=type?'<w:type w:val="'+type+'"/>':'';
 const widths=columns>1?'<w:cols w:num="'+columns+'" w:space="510" w:equalWidth="1"/>':'';
 return '<w:sectPr><w:footerReference w:type="default" r:id="rIdFooter"/>'+start+
   '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="794" w:bottom="794" w:left="850" w:right="850" w:header="360" w:footer="360" w:gutter="0"/>'+widths+'</w:sectPr>';
}
function sectionEnd(columns,type){return '<w:p><w:pPr>'+sectionProperties(columns,type)+'</w:pPr></w:p>';}
function bytesFromData(src){
 const m=/^data:(image\/[^;,]+)((?:;[^;,]+)*),([\s\S]+)$/i.exec(src||'');
 if(!m)throw Error('图片未内嵌在题库中，请重新上传或粘贴图片。');
 try{
   const bytes=/;base64$/i.test(m[2])
     ?Uint8Array.from(atob(m[3].replace(/\s/g,'')),character=>character.charCodeAt(0))
     :new TextEncoder().encode(decodeURIComponent(m[3]));
   if(bytes.length)return {mime:m[1].toLowerCase(),bytes};
 }catch{}
 throw Error('图片数据损坏，请重新上传或粘贴图片。');
}
function nativePictureExtension(bytes){
 const hasSignature=signature=>signature.every((byte,i)=>bytes[i]===byte);
 if(hasSignature([137,80,78,71,13,10,26,10]))return 'png';
 if(hasSignature([255,216,255]))return 'jpg';
 if(hasSignature([71,73,70,56])&&[55,57].includes(bytes[4])&&bytes[5]===97)return 'gif';
 return null;
}
function decodePicture(src){
 if(typeof Image==='undefined')return Promise.resolve(null);
 return new Promise((resolve,reject)=>{
   const img=new Image();
   img.onload=()=>resolve(img);
   img.onerror=()=>reject(Error('图片无法解码，请重新上传或粘贴图片。'));
   img.src=src;
 });
}
async function preparePicture(src){
 const {mime,bytes}=bytesFromData(src);
 const extension=nativePictureExtension(bytes);
 const img=await decodePicture(src);
 const size={w:img?.naturalWidth||800,h:img?.naturalHeight||400};
 // Use the byte signature since some older imports mislabel WebP or BMP as PNG.
 if(extension)return {extension,bytes,size};
 if(!img||typeof document==='undefined')throw Error('当前环境无法把图片转换成 Word 支持的格式。');
 const canvas=document.createElement('canvas'),svg=mime==='image/svg+xml';
 const scale=Math.min(2400/size.w,1800/size.h,svg?Math.max(2,800/size.w,400/size.h):1);
 canvas.width=Math.max(1,Math.round(size.w*scale));
 canvas.height=Math.max(1,Math.round(size.h*scale));
 const ctx=canvas.getContext('2d');
 if(!ctx)throw Error('无法转换图片。');
 if(svg){ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);}
 ctx.drawImage(img,0,0,canvas.width,canvas.height);
 return {extension:'png',bytes:bytesFromData(canvas.toDataURL('image/png')).bytes,size};
}
function pictureXml(relId,idx,cx,cy){
 const name='题图 '+idx;
 const xfrm='<a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm>';
 return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="'+cx+'" cy="'+cy+'"/>'+
   '<wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="'+idx+'" name="'+name+'"/>'+
   '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'+
   '<a:graphic><a:graphicData uri="'+PIC+'"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+idx+'" name="'+name+'"/>'+
   '<pic:cNvPicPr><a:picLocks noChangeAspect="1" noChangeArrowheads="1"/></pic:cNvPicPr></pic:nvPicPr>'+
   '<pic:blipFill><a:blip r:embed="'+relId+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'+
   '<pic:spPr bwMode="auto">'+xfrm+'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
}
function pictureParagraph(picture,{keep,after,center=true}){
 // An inline drawing needs an expandable line even when the document uses a text grid.
 return '<w:p><w:pPr><w:pStyle w:val="Normal"/>'+(keep?'<w:keepNext/>':'')+
   '<w:keepLines/><w:snapToGrid w:val="0"/><w:spacing w:before="0" w:after="'+after+'" w:line="240" w:lineRule="auto"/>'+
   (center?'<w:jc w:val="center"/>':'')+'</w:pPr>'+picture+'</w:p>';
}
function assertXml(text,part){
 if(typeof DOMParser==='undefined')return; // Node regression tests validate with a strict XML parser separately.
 const doc=new DOMParser().parseFromString(text,'application/xml');
 if(doc.documentElement?.localName==='parsererror'||doc.getElementsByTagNameNS('*','parsererror').length){const e=Error('Word 文档结构校验失败（'+part+'），请检查公式转换组件或更新完整版本后重新导出');e.code='docx_xml';throw e;}
}
async function createDocx(options){
 const zipLib=options.JSZip||root.JSZip;
 const zipCore=options.JSZip?null:root.zip;
 if(!zipCore?.ZipWriter&&!zipLib)throw Error('ZIP 模块未加载，请刷新页面后重试。');
 const files=new Map(),rels=[],types=new Set();let items=options.plans?.[0]?.items||options.items||[];
 if(!items.length)throw Error('试题篮为空');
 let imageId=0,docPr=0;
 const PL=root.PhysicsPaperLayout;
 if(!PL)throw Error('打印排版模块未加载，请刷新页面');
 const editable=options.flow!=='protect'&&!options.pairedPages;
 const fullWidth=10206;
 let double=options.layout==='double',columnWidth=double?4848:fullWidth;
 let compactFigures=options.compactFigures,paperBlocks=options.paperBlocks;

 function feedbackTable(answer,inColumn){
   return inColumn?smallTable([[PL.columnFeedback(answer)]],columnWidth,false,{},680,true)
     :smallTable(PL.feedbackRows(answer),fullWidth);
 }
 const pictures=new Map(),embeddedSources=[];
 function preparedPicture(src){
   if(!pictures.has(src))pictures.set(src,preparePicture(src));
   return pictures.get(src);
 }
 async function addPicture(image,limitWidth,limitHeight,compact=false){
     const {extension:ext,bytes,size}=await preparedPicture(image.src);
     const name='image'+(++imageId)+'.'+ext;
     files.set('word/media/'+name,bytes);types.add(ext);
     const rid='rId'+(imageId+1);rels.push({id:rid,target:'media/'+name,type:PICREL});
     const {w,h}=PL.fitPicture(image,size,limitWidth/20,limitHeight*72,compact,compactFigures);
     embeddedSources.push(image.src);
     return pictureXml(rid,++docPr,Math.round(w*12700),Math.round(h*12700));
 }
 async function renderPictureOptions(block, prefix, keep, after) {
   const width=Math.floor(columnWidth/block.choices.length);
   const captioned=block.choices.some(choice=>!PL.blankOption.test(choice.text));
   const labelWidth=captioned?0:prefix?680:340;
   const grid=block.choices.map(()=>(captioned?'':'<w:gridCol w:w="'+labelWidth+'"/>')+'<w:gridCol w:w="'+(width-labelWidth)+'"/>').join('');
   const cell=(size, content,isLabel=false)=>'<w:tc><w:tcPr><w:tcW w:w="'+size+'" w:type="dxa"/>'+(isLabel?'<w:noWrap/>':'')+'<w:tcMar><w:left w:w="0" w:type="dxa"/><w:right w:w="'+(isLabel?0:90)+'" w:type="dxa"/></w:tcMar><w:vAlign w:val="center"/></w:tcPr>'+content+'</w:tc>';
   let cells='';
   for (const [i,choice] of block.choices.entries()) {
     const line=paragraph((i===0?prefix:'')+choice.text,{style:editable?'PhysicsOption':null,keep:true,after,size:22});
     const picture=await addPicture(choice.images[0],width-labelWidth-110,block.choices.length>1||double?1.81:2.13,true);
     const figure=pictureParagraph(picture,{keep,after,center:false});
     if(captioned&&block.choices.length===1)return line+figure;
     cells+=captioned?cell(width,line+figure):cell(labelWidth,line,true)+cell(width-labelWidth,figure);
   }
   return '<w:tbl><w:tblPr><w:tblW w:w="'+columnWidth+'" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>'+grid+'</w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>'+cells+'</w:tr></w:tbl>';
 }
 async function figureLine(image,width,maxHeight,keep=false,compact=false){
   return pictureParagraph(await addPicture(image,width,maxHeight,compact),{keep,after:55});
 }
 async function tableFigures(block){
   const figures={},count=Math.max(...block.rows.map(row=>row.length)),width=Math.floor(columnWidth/count)-180;
   for(const [key,images] of Object.entries(block.cellImages||{})){
     let xml='';
     const heights=await Promise.all(images.map(image=>fitImageHeight(image,width/20,1.65*72,true)));
     const height=heights.reduce((sum,h)=>sum+h+4,0);
     for(const [i,image] of images.entries()){
       xml+=await figureLine(image,width,1.65,height<600&&(i<images.length-1||Boolean(block.keepWithNext)),true);
     }
     figures[key]={xml,height};
   }
   return figures;
 }
 async function renderBlocks(blocks,num){
   const start=embeddedSources.length;
   const planned=new Map();
   for(const block of blocks){
     const figures=[...(block.images||[]),...(block.beforeImages||[]),...(block.inlineImages||[]),
       ...Object.values(block.cellImages||{}).flat(),...(block.choices?.flatMap(choice=>choice.images||[])||[])];
     for(const {src} of figures)planned.set(src,(planned.get(src)||0)+1);
   }
   let xml='';
   for(const block of blocks){
     num=block.questionNumber||num;
     const prefix=block.first?num+'. ':'';
     const images=block.images||[],gallery=images.length>1,after=block.last?150:80,keep=Boolean(block.keepWithNext);
     const style=editable?(block.answerSide?'PhysicsAnswer':block.kind==='option'?'PhysicsOption':'PhysicsStem'):null;
     if(block.kind==='picture-options'){
       xml+=await renderPictureOptions(block,prefix,keep,after);
       continue;
     }
     if(block.kind==='text-options'){
       const width=Math.floor(columnWidth/block.choices.length);
       const grid=block.choices.map(()=>'<w:gridCol w:w="'+width+'"/>').join('');
       const cells=block.choices.map((choice,i)=>'<w:tc><w:tcPr><w:tcW w:w="'+width+'" w:type="dxa"/></w:tcPr>'+
         paragraph((i===0?prefix:'')+choice.text,{style:editable?'PhysicsOption':null,after,size:22,keep})+'</w:tc>').join('');
       xml+='<w:tbl><w:tblPr><w:tblW w:w="'+columnWidth+'" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr>'+
         '<w:tblGrid>'+grid+'</w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>'+cells+'</w:tr></w:tbl>';
       continue;
     }
     if(block.kind==='table'){
       if(prefix)xml+=paragraph(prefix,{keep:true,after:50,size:22});
       xml+=smallTable(block.rows,columnWidth,images.length>0||keep,await tableFigures(block),editable?165:680);
     }else if(block.text!==undefined&&(block.beforeImages?.length||block.inlineImages?.length)){
       let label=prefix;
       if(label&&block.beforeImages?.length){xml+=paragraph(label,{keep:true,after:40,size:22});label='';}
       for(const image of block.beforeImages||[])xml+=await figureLine(image,columnWidth-130,2.65,true);
       const segments=PL.paragraphSegments(block);
       for(const [i,segment] of segments.entries()){
         const more=i<segments.length-1||images.length>0||keep;
         if(segment.image)xml+=await figureLine(segment.image,columnWidth-130,2.65,more);
         else {xml+=paragraph(label+segment.text,{style,after:more?40:after,size:22,keep:more});label='';}
       }
     }else if(block.text!==undefined){
       // A multi-line option is one paragraph; its explicitly bound images stay with it.
       xml+=paragraph(prefix+block.text,{style,after:images.length?40:after,size:22,keep:images.length>0||keep,flowing:editable&&block.kind==='paragraph'&&!keep&&!images.length});
     }else if(prefix)xml+=paragraph(prefix,{keep:true,after:40,size:22});
     const rowSize=gallery?2:1;
     for(let i=0;i<images.length;i+=rowSize){
       const batch=images.slice(i,i+rowSize),following=i+rowSize<images.length;
       const width=batch.length===2?Math.floor(columnWidth/2):columnWidth;
       const cells=[];
       for(const image of batch){
         const picture=await addPicture(image,width-130,batch.length===2?(double?1.65:1.89):(double?1.95:2.65),gallery);
         cells.push(pictureParagraph(picture,{keep:following||keep,after:following?60:after}));
       }
       if(cells.length===1)xml+=cells[0];
       else xml+='<w:tbl><w:tblPr><w:tblW w:w="'+columnWidth+'" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="'+width+'"/><w:gridCol w:w="'+width+'"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>'+cells.map(line=>'<w:tc><w:tcPr><w:tcW w:w="'+width+'" w:type="dxa"/><w:tcMar><w:left w:w="65" w:type="dxa"/><w:right w:w="65" w:type="dxa"/></w:tcMar><w:vAlign w:val="center"/></w:tcPr>'+line+'</w:tc>').join('')+'</w:tr></w:tbl>';
     }
   }
   for(const src of embeddedSources.slice(start))planned.set(src,(planned.get(src)||0)-1);
   if([...planned.values()].some(count=>count!==0))throw Error('题图写入校验未通过，请检查预览后重试。');
   return xml;
 }
 async function renderItem(item,num,isAnswer){
   try{
     const blocks=paperBlocks?.[isAnswer?'back':'front']?.[num-1]?.map(block=>({...block}))||PL.itemBlocks(item,num,isAnswer,options);
     if(editable){
       // Keep only local pairs. Independent steps and options can move into the next column.
       for(let i=0;i<blocks.length-1;i++){
         const b=blocks[i],next=blocks[i+1];
         if(b.kind!=='paragraph')continue;
         const linked=next.kind==='image'||next.kind==='table'||(b.first&&['option','picture-options','text-options'].includes(next.kind));
         if(linked&&b.text.length<240)b.keepWithNext=true;
       }
     }else if(blocks.some(block=>block.images?.length||block.beforeImages?.length||block.inlineImages?.length||block.cellImages||['picture-options','text-options'].includes(block.kind))&&blocks.length>1){
       const heights=await Promise.all(blocks.map(block=>measureBlock(block,columnWidth/20)));
       if(heights.reduce((sum,height)=>sum+height,0)<=535)blocks.slice(0,-1).forEach(block=>{block.keepWithNext=true;});
     }
     const content=await renderBlocks(blocks,num);
     const lines=isAnswer?0:blocks.at(-1)?.writingLines||0;
     const blank='<w:p><w:pPr><w:widowControl w:val="0"/><w:snapToGrid w:val="0"/><w:spacing w:before="0" w:after="0" w:line="360" w:lineRule="exact"/></w:pPr></w:p>';
     return content+blank.repeat(lines);
   }catch(error){
     throw Error('第 '+num+' 题'+(isAnswer?'答案':'题干')+'：'+error.message,{cause:error});
   }
 }
 async function pageItems(isAnswer){let result='';for(let i=0;i<items.length;i++)result+=await renderItem(items[i],i+1,isAnswer);return result;}
 // Conservative page budgets for paired AI sheets. Preserve formulas while splitting long text blocks.
 function splitBlock(block){if(block.kind==='table'||block.kind==='option'||block.beforeImages?.length||block.inlineImages?.length||!block.text||block.text.length<650)return [block];const out=[];let remaining=block.text;while(remaining.length>650){let end=600;const open=remaining.lastIndexOf('\\(',end),closed=remaining.lastIndexOf('\\)',end);if(open>closed)end=open>0?open:(remaining.indexOf('\\)',end)+2||remaining.length);if(end<=0||end>=remaining.length)break;out.push({...block,text:remaining.slice(0,end),images:[],last:false,first:out.length?false:block.first});remaining=remaining.slice(end);}out.push({...block,text:remaining,first:out.length?false:block.first});return out;}
 async function fitImageHeight(image,available,maxHeight,compact=false){
   return PL.fitPicture(image,(await preparedPicture(image.src)).size,available,maxHeight,compact,compactFigures).h;
 }
 async function measureBlock(block,width){
   const textHeight=(text,maxWidth)=>String(text).split('\n').reduce((sum,line)=>sum+Math.max(1,Math.ceil([...line].reduce((n,c)=>n+(c.charCodeAt(0)>255?11:6),0)/Math.max(20,maxWidth)))*18,0);
   if(block.kind==='text-options')return Math.max(...block.choices.map(choice=>textHeight(choice.text,width/block.choices.length-8)))+9;
   if(block.kind==='picture-options'){
     const cellWidth=Math.floor(width*20/block.choices.length)/20;
     const captioned=block.choices.some(choice=>!PL.blankOption.test(choice.text));
     const labelWidth=captioned?0:block.first?34:17;
     const maxHeight=(double||block.choices.length>1?1.81:2.13)*72;
     const heights=await Promise.all(block.choices.map(async choice=>{
       const image=await fitImageHeight(choice.images[0],cellWidth-labelWidth-5.5,maxHeight,true);
       return image+(captioned?textHeight(choice.text,cellWidth-6):0);
     }));
     return Math.max(...heights)+12;
   }
   let height=0;
   if(block.kind==='table'){
     const count=Math.max(...block.rows.map(row=>row.length));
     for(const [r,row] of block.rows.entries()){
       const heights=await Promise.all(row.map(async(text,c)=>{
         const available=Math.floor(width*20/count)/20-9,images=block.cellImages?.[r+':'+c]||[];
         const figures=await Promise.all(images.map(image=>fitImageHeight(image,available,1.65*72,true)));
         return (text||!images.length?textHeight(text,available):0)+figures.reduce((sum,h)=>sum+h+4,0);
       }));
       height+=Math.max(18,...heights)+9;
     }
   }else if(block.text!==undefined)height=textHeight(block.text,width-15)+9;
   for(const image of [...(block.beforeImages||[]),...(block.inlineImages||[])])height+=await fitImageHeight(image,width-130/20,2.65*72)+6;
   const images=block.images||[];
   for(let i=0;i<images.length;i+=2){
     const row=images.slice(i,i+2),available=width/row.length-130/20;
     const heightLimit=(row.length===2?(double?1.65:1.89):(double?1.95:2.65))*72;
     const heights=await Promise.all(row.map(image=>fitImageHeight(image,available,heightLimit,images.length>1)));
     height+=Math.max(...heights)+12;
   }
   return height;
 }
 async function facePages(answer){const blocks=items.flatMap((it,i)=>PL.itemBlocks(it,i+1,answer,options).flatMap(splitBlock).map(b=>({...b,questionNumber:i+1}))),pages=[[]];let used=0;
  for(const block of blocks){
   const height=await measureBlock(block,510);
   if(used+height>550&&pages.at(-1).length){pages.push([]);used=0;}pages.at(-1).push(block);used+=height;
  }return pages;
 }
 function compactFeedback(answer){const rows=answer?PL.feedbackRows(true):[['学生反馈表　完成：□独立　□需提示　□未完成'],['难度：□偏易　□合适　□偏难　用时：____分钟'],['卡点／希望帮助：____________________________']];return smallTable(rows,fullWidth);}

 const title=options.title||'物理精准练习';
 const date=options.date||new Date().toISOString().slice(0,10);
 let body='';
 let finalStart=null,finalColumns=1;
 if(options.commonPart){
   // The two documents are rendered independently. Only the teacher file gets
   // the distribution table and answer runs, including their embedded media.
   if(options.commonPart==='student'){
     body+=paragraph('物理共用练习单 · '+date,{align:'center',bold:true,size:30,after:130});
     body+=paragraph('班级：________　姓名：________　指定题号：________________',{align:'center',size:20,after:160});
     if(double)body+=sectionEnd(1,'nextPage');
     body+=await pageItems(false);
     if(options.feedback!==false)body+=feedbackTable(false,double);
   }else if(options.commonPart==='teacher'){
     const roster=options.roster;
     if(!roster?.length)throw Error('缺少指定题号名单');
     body+=paragraph('练习发放名单 · '+date,{align:'center',bold:true,size:30,after:130});
     body+=paragraph('学生卷共 '+items.length+' 题，打印 '+roster.length+' 份　　教师卷双面打印 1 份',{align:'center',size:21,after:160});
     body+=smallTable(options.rosterRows,fullWidth,false,{},0,true);
     body+=sectionEnd(1,'nextPage');
     body+=paragraph('参考答案 · 教师用',{align:'center',bold:true,size:30,after:160});
     // evenPage starts the key on a reverse side even for a multi-page roster.
     if(double)body+=sectionEnd(1,'evenPage');
     body+=await pageItems(true);
   }else throw Error('未知的共用卷类型');
   finalColumns=double?2:1;
   finalStart=double?'continuous':options.commonPart==='teacher'?'evenPage':'nextPage';
 }else if(options.plans&&options.pairedPages){
   finalStart='nextPage';
   if(!options.plans.length)throw Error('没有可导出的学生');
   for(let index=0;index<options.plans.length;index++){
     const plan=options.plans[index];items=plan.items;
     if(!items?.length||!plan.student?.name)throw Error('学生或题目为空');
       const front=await facePages(false),back=await facePages(true),pairs=Math.max(front.length,back.length);
       for(let pair=0;pair<pairs;pair++){
         body+=paragraph(title+' · '+date+(pairs>1?' · '+(pair+1)+'/'+pairs:''),{align:'center',bold:true,size:28,after:110});
         body+=paragraph('班级：'+(plan.student.className||'________')+'　姓名：'+plan.student.name,{align:'center',size:19,after:120});
         body+=front[pair]?.length?await renderBlocks(front[pair]):paragraph('本页无新增题目，可用于演算。');
         if(pair===front.length-1&&options.feedback!==false)body+=compactFeedback(false);
         body+=sectionEnd(1,index===0&&pair===0?'nextPage':'oddPage');
         body+=paragraph('参考解析 · '+plan.student.name+(pairs>1?' · '+(pair+1)+'/'+pairs:''),{align:'center',bold:true,size:28,after:110});
         body+=paragraph('与本人题目编号对应'+(options.exportId?' · '+options.exportId:''),{align:'center',size:16,after:100});
         body+=back[pair]?.length?await renderBlocks(back[pair]):paragraph('本页无新增解析。');
         if(pair===back.length-1&&options.feedback!==false)body+=compactFeedback(true);
         if(pair<pairs-1||index<options.plans.length-1)body+=sectionEnd(1,'nextPage');
       }
   }
 }else{
 if(options.distribution){
   body+=paragraph('练习发放名单',{align:'center',bold:true,size:36,before:240,after:200});
   for(const {label,names} of options.distribution){
     body+=paragraph(label+' · 打印 '+names.length+' 份',{bold:true,size:25,before:150,after:100});
     for(let i=0;i<names.length;i+=5)body+=paragraph(names.slice(i,i+5).join('　　'),{size:21,after:80});
   }
   body+=sectionEnd(1,'nextPage');
 }
 const group=options.group;
 if(group){
   body+=paragraph('练习发放名单',{align:'center',bold:true,size:36,before:360,after:220});
   body+=paragraph(group.examLabel,{align:'center',size:24,after:150});
   body+=paragraph(group.summary||group.className+' · '+group.subject+' '+group.grade+' 等级 · 共 '+group.names.length+' 人',{align:'center',size:22,after:220});
   for(let i=0;i<group.names.length;i+=5){
     body+=paragraph(group.names.slice(i,i+5).join('　　'),{size:23,after:120});
   }
 }
 // Use the same native sections for a single worksheet and every personalized copy.
 const copies=options.plans||[{student:options.student,items}];
 for(const [index,copy] of copies.entries()){
   items=copy.items;
   if(!items?.length||(options.plans&&!copy.student?.name&&!(options.distribution&&copy.setLabel)))throw Error('学生或题目为空');
   const personal=copy.student;
   double=(copy.layout||options.layout)==='double';
   columnWidth=double?4848:fullWidth;
   compactFigures=copy.compactFigures??options.compactFigures;
   paperBlocks=copy.paperBlocks||options.paperBlocks;
   const start=options.distribution?'oddPage':index===0?'nextPage':options.answerMode==='separate'?'nextPage':'oddPage';
   const suffix=copy.setLabel?' · '+copy.setLabel:'';
   body+=paragraph(title+suffix+' · '+date,{align:'center',bold:true,size:30,after:170,pageBreakBefore:!!group});
   const nameLine=personal?('班级：'+(personal.className||'________')+'　姓名：'+personal.name):'班级：________　姓名：________';
   body+=paragraph(nameLine,{align:'center',size:19,after:190});
   if(double)body+=sectionEnd(1,start);
   body+=await pageItems(false);
   // A full-width continuous section after unbalanced columns can spill onto a blank page.
   const inColumn=double&&editable;
   if(double&&!inColumn)body+=sectionEnd(2,'continuous');
   if(options.feedback!==false)body+=feedbackTable(false,inColumn);
   if(double)body+=sectionEnd(inColumn?2:1,'continuous');
   else if(options.plans)body+=sectionEnd(1,start);
   body+=paragraph('参考答案 · 自我核对'+suffix,{align:'center',bold:true,size:30,after:170,pageBreakBefore:!double&&!options.plans});
   body+=paragraph('答案与题目页题号对应'+(personal?' · '+personal.name:''),{align:'center',size:19,after:170});
   if(double)body+=sectionEnd(1,'nextPage');
   body+=await pageItems(true);
   if(double&&!inColumn)body+=sectionEnd(2,'continuous');
   if(options.feedback!==false)body+=feedbackTable(true,inColumn);
   finalColumns=inColumn?2:1;
   finalStart=double?'continuous':options.plans?'nextPage':null;
   if(index<copies.length-1)body+=sectionEnd(finalColumns,finalStart||'nextPage');
 }
 }
 const doc='<w:document xmlns:w="'+W+'" xmlns:r="'+REL+'" xmlns:wp="'+WP+'" xmlns:a="'+DRAW+'" xmlns:pic="'+PIC+'"><w:body>'+body+
 sectionProperties(finalColumns,finalStart)+'</w:body></w:document>';
 const imageRefs=[...doc.matchAll(/<a:blip r:embed="([^"]+)"/g)].map(match=>match[1]);
 const imageRels=rels.filter(rel=>rel.type===PICREL),usedRefs=new Set(imageRefs);
 if(imageRefs.length!==imageRels.length||usedRefs.size!==imageRels.length||imageRels.some(rel=>!usedRefs.has(rel.id)||!files.has('word/'+rel.target)))throw Error('Word 题图引用校验失败，请重新生成。');
 const footer='<w:ftr xmlns:w="'+W+'"><w:p><w:pPr><w:jc w:val="right"/></w:pPr>'+textRun('第 ',false,18)+'<w:fldSimple w:instr="PAGE">'+textRun('1',false,18)+'</w:fldSimple>'+textRun(' / ',false,18)+'<w:fldSimple w:instr="NUMPAGES">'+textRun('1',false,18)+'</w:fldSimple>'+textRun(' 页',false,18)+'</w:p></w:ftr>';
 const bodyStyles=[['PhysicsStem','物理题干'],['PhysicsOption','物理选项'],['PhysicsAnswer','物理解析']].map(([id,name])=>
   '<w:style w:type="paragraph" w:styleId="'+id+'"><w:name w:val="'+name+'"/><w:basedOn w:val="Normal"/><w:qFormat/>'+
   '<w:pPr><w:spacing w:line="310" w:lineRule="atLeast"/></w:pPr></w:style>').join('');
 const styles='<w:styles xmlns:w="'+W+'"><w:style w:type="paragraph" w:default="1" w:styleId="Normal">'+
   '<w:name w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>'+
   '<w:rPr><w:rFonts w:ascii="Microsoft YaHei" w:hAnsi="Microsoft YaHei" w:eastAsia="Microsoft YaHei"/>'+
   '<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:eastAsia="zh-CN"/></w:rPr></w:style>'+bodyStyles+'</w:styles>';
 const settings='<w:settings xmlns:w="'+W+'"><w:compat>'+(editable?'<w:noColumnBalance/>':'')+
   '<w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="12"/>'+
   '</w:compat></w:settings>';
 const parts=[
   {name:'document.xml',kind:'document.main',xml:doc},
   {id:'rIdFooter',name:'footer1.xml',kind:'footer',xml:footer},
   {id:'rIdStyles',name:'styles.xml',kind:'styles',xml:styles},
   {id:'rIdSettings',name:'settings.xml',kind:'settings',xml:settings}
 ];
 for(const part of parts){
   files.set('word/'+part.name,XML+part.xml);
   if(part.id)rels.push({id:part.id,target:part.name,type:REL+'/'+part.kind});
 }
 const contentTypes='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
 '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
 Array.from(types).map(x=>'<Default Extension="'+x+'" ContentType="image/'+(x==='jpg'?'jpeg':x)+'"/>').join('')+
 parts.map(part=>'<Override PartName="/word/'+part.name+'" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.'+part.kind+'+xml"/>').join('')+'</Types>';
 files.set('[Content_Types].xml',XML+contentTypes);
 files.set('_rels/.rels',XML+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+REL+'/officeDocument" Target="word/document.xml"/></Relationships>');
 files.set('word/_rels/document.xml.rels',XML+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rels.map(r=>'<Relationship Id="'+r.id+'" Type="'+r.type+'" Target="'+r.target+'"/>').join('')+'</Relationships>');
 for(const [name,data] of files)if(typeof data==='string')assertXml(data,name);
 let result;
 if(zipCore?.ZipWriter){
   const writer=new zipCore.ZipWriter(new zipCore.BlobWriter(MIME),{useWebWorkers:false});
   for(const [name,data] of files){
     const reader=typeof data==='string'?new zipCore.TextReader(data):new zipCore.Uint8ArrayReader(data);
     await writer.add(name,reader);
   }
   result=await writer.close();
 }else{
   // JSZip declares the extraction version as 1.0 even for Deflate entries.
   // Stored entries are valid at that version, including for callers that inject JSZip.
   const zip=new zipLib();
   for(const [name,data] of files)zip.file(name,data,{createFolders:false});
   result=await zip.generateAsync({type:'blob',mimeType:MIME,compression:'STORE'});
 }
 if(!result || result.size<500)throw Error('Word 文件生成结果异常');
 return result;
}
root.PhysicsWordExport={createDocx,MIME};
})(typeof window!=='undefined'?window:globalThis);

