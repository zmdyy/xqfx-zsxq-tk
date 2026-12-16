/* Unified local teacher editor. The canonical text keeps the existing math delimiters.
   Rendered formula DOM is never used as the source of mathematical content. */
(function(root){
'use strict';
const $=id=>document.getElementById(id),E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=x=>JSON.parse(JSON.stringify(x)),stamp=()=>new Date().toISOString();
const fields=root.PhysicsBankPackage.editorFields;
const content=q=>Object.fromEntries(fields.map(k=>[k,q[k]??(['tags','parts','images','answerImages','normalizationDecisionsV1'].includes(k)?[]:'')]));
const fingerprint=q=>root.PhysicsBankPackage.fingerprint(q);
let api,base,work,dialog,range,activeField,mathTarget,mathRange,undo=[],redo=[],writing=Promise.resolve(),saveBusy=false,session=0,issues=[],issueIndex=0;
let creating=false;
let viewMode='edit',viewScroll={},backgroundScroll=null;
let recentChanges=[],feedback=null,resumeIndex=0,scanTimer,appliedTimer,composing=false;
const imageExtensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
let clipboardRequest=null;
function resetFeedback(){feedback=null;recentChanges=[];clearTimeout(appliedTimer);}
function lockBackground(){
 if(backgroundScroll)return;
 backgroundScroll={html:document.documentElement.style.overflow,body:document.body.style.overflow};
 document.documentElement.style.overflow='hidden';document.body.style.overflow='hidden';
}
function unlockBackground(){
 if(!backgroundScroll)return;
 document.documentElement.style.overflow=backgroundScroll.html;document.body.style.overflow=backgroundScroll.body;backgroundScroll=null;
}
function updateView(){
 const editable=viewMode==='edit',comparing=['before','source'].includes(viewMode);
 $('teEditBody').hidden=comparing;$('teCompare').hidden=!comparing;
 dialog.classList.toggle('te-preview',viewMode==='read');
 fieldNodes().forEach(n=>n.contentEditable=String(editable));
 $('teMeta').inert=!editable;
 dialog.querySelectorAll('[data-mode]').forEach(b=>{const selected=b.dataset.mode===viewMode;b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected));});
 $('teViewState').textContent=editable?'正在编辑 · 点击左侧文字即可修改':comparing?'只读对照 · 点击“编辑”返回':'阅读预览 · 点击“返回编辑”继续修改';
 dialog.querySelector('[data-action="preview"]').textContent=viewMode==='read'?'返回编辑':'阅读预览';
 dialog.querySelectorAll('.te-toolbar button,.te-issue [data-action="accept"],.te-issue [data-action="acceptSame"],.te-issue [data-action="correct"]').forEach(b=>b.disabled=saveBusy||!editable||(b.dataset.action==='acceptSame'&&issues[issueIndex]?.needsSource));
 $('tePalette').inert=!editable;
 dialog.querySelectorAll('[data-image-replace],[data-image-add],[data-image-width],[data-image-placement],[data-image-paste],[data-image-remove],[data-part-media]').forEach(n=>n.disabled=!editable);
 dialog.querySelectorAll('.te-issue [data-action="issuePrev"],.te-issue [data-action="issueNext"]').forEach(b=>b.disabled=saveBusy||!issues.length);
 paintHighlights();
}
function setView(mode){
 if(!['edit','read','before','source'].includes(mode))return;
 if(mode!=='edit'&&clipboardRequest){
  pasteStatus(clipboardRequest.key,'');
  clipboardRequest=null;
 }
 const scroll=$('teDocumentScroll');viewScroll[viewMode==='read'?'edit':viewMode]=scroll.scrollTop;viewMode=mode;
 if(mode==='before'||mode==='source'){$('teCompareTab').value=mode;comparison();}
 updateView();scroll.scrollTop=viewScroll[mode==='read'?'edit':mode]||0;
}
function scrollDocumentTo(target){
 const host=$('teDocumentScroll'),rect=target.getBoundingClientRect(),box=host.getBoundingClientRect();
 host.scrollTop+=rect.top-box.top-24;
}
function status(s,error=false){$('teStatus').textContent=s;$('teStatus').classList.toggle('error',error)}
function atom(tex){return '<span class="te-atom" contenteditable="false" tabindex="0" role="button" aria-label="编辑公式" data-tex="'+E(tex)+'">'+root.PhysicsMathContent.inline('\\('+tex+'\\)')+'</span>'}
function richInline(s,blanks=false){return root.PhysicsMathContent.tokens(s||'').map(t=>t.type==='math'?atom(t.text):blanks&&root.PhysicsPaperLayout?root.PhysicsPaperLayout.fillBlanks(E(t.text),gap=>'<span class="te-fill-blank">'+gap+'</span>'):E(t.text)).join('')}
function rich(s,blanks=false){return root.PhysicsMathContent.blocks(s||'').map(b=>b.type==='table'?'<table><tbody>'+b.rows.map(row=>'<tr>'+row.map(c=>'<td>'+richInline(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table>':richInline(b.text,blanks)).join('\n')}
function serialized(node){
 const out={text:'',pieces:[]};
 const add=part=>{const shift=out.text.length;out.text+=part.text;out.pieces.push(...part.pieces.map(p=>({...p,start:p.start+shift,end:p.end+shift})));};
 if(node.nodeType===3)return {text:node.textContent,pieces:[{node,start:0,end:node.textContent.length,from:0}]};
 if(node.nodeType!==1)return out;
 if(node.dataset.tex!==undefined){const text='\\('+node.dataset.tex+'\\)';return {text,pieces:[{node,start:0,end:text.length,atom:true}]};}
 if(node.tagName==='BR')return {text:'\n',pieces:[]};
 if(node.tagName==='TABLE'){
  [...node.rows].forEach((row,ri)=>{if(ri)out.text+='\n';[...row.cells].forEach((cell,ci)=>{
   if(ci)out.text+=' | ';const part=serialized(cell),start=part.text.length-part.text.trimStart().length,end=part.text.trimEnd().length;
   add({text:part.text.trim(),pieces:part.pieces.filter(p=>p.end>start&&p.start<end).map(p=>({...p,start:Math.max(p.start,start)-start,end:Math.min(p.end,end)-start,from:(p.from||0)+Math.max(0,start-p.start)}))});
  });});return out;
 }
 for(const n of node.childNodes){const block=n.nodeType===1&&['DIV','P'].includes(n.tagName);if(block&&out.text&&!out.text.endsWith('\n'))out.text+='\n';add(serialized(n));if(block&&n!==node.lastChild&&!out.text.endsWith('\n'))out.text+='\n';}return out;
}
function serialize(node){return serialized(node).text;}
function textRange(el,start,end,map=serialized(el)){
 const pieces=map.pieces.filter(p=>p.end>start&&p.start<end);if(!pieces.length)return null;
 const boundary=(p,at,ending)=>p.atom?[p.node.parentNode,[...p.node.parentNode.childNodes].indexOf(p.node)+(ending?1:0)]:[p.node,p.from+Math.max(0,Math.min(p.end-p.start,at-p.start))];
 const a=boundary(pieces[0],start,false),b=boundary(pieces[pieces.length-1],end,true),r=document.createRange();r.setStart(...a);r.setEnd(...b);return r;
}
function clearHighlights(){if(root.CSS?.highlights)for(const name of ['te-pending','te-current','te-applied'])root.CSS.highlights.delete(name);dialog?.querySelectorAll('.te-recent-applied').forEach(n=>n.classList.remove('te-recent-applied'));}
function paintHighlights(){
 clearHighlights();if(viewMode!=='edit'||!dialog)return;
 const maps=new Map(fieldNodes().map(el=>[el.dataset.field,{el,map:serialized(el)}])),pending=[],current=[],applied=[];
 issues.forEach((x,i)=>{const entry=maps.get(x.field);if(!entry||entry.map.text.slice(x.start,x.end)!==x.before)return;const r=textRange(entry.el,x.start,x.end,entry.map);if(r)(!feedback&&i===issueIndex?current:pending).push(r);});
 for(const x of recentChanges){const entry=maps.get(x.field);if(!entry||entry.map.text.slice(x.start,x.end)!==x.after)continue;const r=textRange(entry.el,x.start,x.end,entry.map);if(r)applied.push(r);for(const p of entry.map.pieces)if(p.atom&&p.end>x.start&&p.start<x.end)p.node.classList.add('te-recent-applied');}
 if(root.CSS?.highlights&&root.Highlight){root.CSS.highlights.set('te-pending',new Highlight(...pending));root.CSS.highlights.set('te-current',new Highlight(...current));root.CSS.highlights.set('te-applied',new Highlight(...applied));}
}
function getField(key){return key.startsWith('part:')?work.parts[Number(key.split(':')[1])][key.split(':')[2]]:work[key]}
function setField(key,value){if(key.startsWith('part:'))work.parts[Number(key.split(':')[1])][key.split(':')[2]]=value;else work[key]=value}
function fieldNodes(){return [...dialog.querySelectorAll('[data-field]')]}
function collect(){for(const el of fieldNodes())setField(el.dataset.field,serialize(el));for(const key of ['type','difficulty','relation','review'])work[key]=$('teMeta-'+key).value;work.sourceTitle=$('teSourceTitle').value.trim();work.tags=$('teTags').value.split(/[；;,，、]/).map(x=>x.trim()).filter(Boolean)}
function checkpoint(){undo.push(clone(content(work)));redo=[];}
function changed(){collect();resetFeedback();clearHighlights();draft();scheduleScan();}
function scheduleScan(){clearTimeout(scanTimer);if(!composing)scanTimer=setTimeout(()=>{if(dialog.open)scan();},150);}
function draft(){
 const id=work.id,s=session,payload={id,baseRevision:base.revision||0,baseFingerprint:fingerprint(base),content:clone(content(work)),at:stamp()};
 const allowCreate=creating;
 status('正在保存草稿…');writing=writing.catch(()=>{}).then(()=>api.setDraft(id,payload,allowCreate)).then(()=>{if(s===session)status('草稿已保存 · 尚未正式保存')}).catch(e=>{if(s===session)status('草稿保存失败：'+e.message,true);throw e});writing.catch(()=>{});return writing;
}
function rememberRange(){const sel=getSelection();if(!sel.rangeCount)return;const r=sel.getRangeAt(0);const el=(r.startContainer.nodeType===1?r.startContainer:r.startContainer.parentElement).closest('[data-field]');if(el&&dialog.contains(el)&&el.contains(r.endContainer)&&viewMode==='edit'){range=r.cloneRange();activeField=el;}}
function selectRange(r){const sel=getSelection();sel.removeAllRanges();sel.addRange(r)}
function defaultRange(){let r=range;if(!r||!dialog.contains(r.startContainer)){const el=activeField?.isConnected?activeField:fieldNodes()[0];r=document.createRange();r.selectNodeContents(el);r.collapse(false);activeField=el;}return r}
function insertTex(tex,target=null,r=null){
 checkpoint();const holder=document.createElement('span');holder.innerHTML=atom(tex);const node=holder.firstChild;
 if(target&&target.isConnected)target.replaceWith(node);else{const at=r||defaultRange();at.deleteContents();at.insertNode(node)}
 const tail=document.createTextNode('');node.after(tail);range=document.createRange();range.setStart(tail,0);range.collapse(true);selectRange(range);changed();scan();
}
function textInsert(text){checkpoint();const r=defaultRange();r.deleteContents();const n=document.createTextNode(text);r.insertNode(n);range=document.createRange();range.setStartAfter(n);range.collapse(true);selectRange(range);changed();scan()}
const partMedia=[
 {key:'images',indexes:'imageIndexes',label:'题图'},
 {key:'answerImages',indexes:'answerImageIndexes',label:'答案图'}
];
function partImagePicker(){
 const rows=partMedia.flatMap(({key,indexes,label})=>(work[key]||[]).map((image,j)=>{
  const name=label+(j+1);
  const choices=work.parts.map((part,i)=>{
   const checked=part[indexes]?.includes(j);
   return '<label title="'+E(part.stem)+'"><input type="checkbox" data-part-media="'+indexes+':'+i+':'+j+'" aria-label="'+name+' 小问'+(i+1)+'"'+(checked?' checked':'')+'>小问 '+(i+1)+'</label>';
  }).join('');
  return '<div class="te-assign-row"><button type="button" data-image-zoom="'+key+':'+j+'" aria-label="放大'+name+'"><img alt="'+name+'" src="'+E(mediaSrc(image))+'"></button>'+
   '<div><strong>'+name+'</strong><span class="te-unassigned">暂未分配，仅保留在整题</span><div class="te-choices">'+choices+'</div></div></div>';
 }));
 return rows.length?'<div class="te-assign"><p>请核对配图。共用图可勾选多个小问，点击图片可放大。</p>'+rows.join('')+'</div>':'';
}
function showParts(){
 if(viewMode!=='edit')setView('edit');
 const panel=dialog.querySelector('.te-parts');
 panel.open=true;
 scrollDocumentTo(panel);
}
function splitQuestion(fromCard=false){
 collect();
 const existing=work.parts?.length;
 const parts=api.split(work.stem,work);
 if(existing&&fromCard){
  // Older editors saved the teacher's text without any image selections.
  const missing=partMedia.filter(({key,indexes})=>work[key]?.length&&work.parts.some(p=>!Array.isArray(p[indexes])));
  if(missing.length){
   checkpoint();
   for(const {indexes} of missing)work.parts.forEach((part,i)=>{
    if(Array.isArray(part[indexes]))return;
    const match=parts.length===work.parts.length&&parts[i]?.id===String(part.id);
    part[indexes]=match?parts[i][indexes]:[];
    part.verifiedImages=false;
   });
   renderFields();draft();
  }
  showParts();return;
 }
 if(!parts.length){status('未识别到连续的（1）（2）小问，已保留原内容。',true);return;}
 if(existing&&!confirm('重新识别会替换现有小问、答案和配图选择，继续吗？'))return;
 checkpoint();work.parts=parts;resetFeedback();renderFields();draft();scan();showParts();
}
function confirmPartImages(){
 if(!work.parts?.length)return work;
 const sides=partMedia.filter(({key})=>work[key]?.length);
 if(!sides.length||work.parts.every(p=>p.verifiedImages&&sides.every(({indexes})=>Array.isArray(p[indexes]))))return work;
 const rows=sides.flatMap(({key,indexes,label})=>work[key].map((_,j)=>{
  const numbers=work.parts.flatMap((p,i)=>p[indexes]?.includes(j)?[i+1]:[]);
  return label+(j+1)+' → '+(numbers.length?'小问 '+numbers.join('、'):'仅保留在整题');
 }));
 if(!confirm('确认以下配图并保存？\n'+rows.join('\n')+'\n取消可返回修改。')){
  showParts();return null;
 }
 return {...work,parts:work.parts.map(p=>({...p,imageIndexes:p.imageIndexes||[],answerImageIndexes:p.answerImageIndexes||[],verifiedImages:true}))};
}
function renderFields(){
 const box=(label,key)=>'<section class="te-field-section"><h3>'+label+'</h3><div class="te-rich" contenteditable="true" role="textbox" aria-multiline="true" aria-label="'+label+'" data-field="'+key+'">'+rich(getField(key)||'',/stem$/.test(key))+'</div></section>';
 $('teFields').innerHTML=box('题干与选项','stem')+images('images')+box('答案与解析','answer')+images('answerImages')+
 (work.parts?.length?'<details class="te-parts" open><summary>独立小问（分别编辑，不自动覆盖整题）</summary>'+partImagePicker()+work.parts.map((p,i)=>box('小问 '+(i+1)+' 题干','part:'+i+':stem')+box('小问 '+(i+1)+' 答案','part:'+i+':answer')).join('')+'</details>':'');
 range=null;activeField=fieldNodes()[0];
 updateView();
}
function mediaSrc(im){return im.useRedraw&&im.redrawPng?im.redrawPng:im.data||im.src||''}
function imagePlacementOptions(key,image){
 const answerSide=key==='answerImages';
 const choices=[{label:image.sourcePlacement?'按原文位置':'自动排版',value:null},
  ...(root.PhysicsPaperLayout?.placementChoices(work[answerSide?'answer':'stem'],answerSide,work[key])||[]),
  {label:answerSide?'答案末尾':'整题末尾',value:{kind:'end'}}];
 const selected=JSON.stringify(image.placement??null);
 if(!choices.some(choice=>JSON.stringify(choice.value)===selected))
  choices.push({label:'原指定位置待重新核对',value:image.placement});
 return choices.map(({label,value})=>{
  const encoded=JSON.stringify(value);
  return '<option value="'+E(encoded)+'"'+(encoded===selected?' selected':'')+'>'+E(label)+'</option>';
 }).join('');
}
function images(key){
 const name=key==='images'?'题图':'答案图';
 const tiles=(work[key]||[]).map((im,i)=>{
  const target=key+':'+i,width=Number(im.displayWidth||320);
  return '<div><img alt="'+name+(i+1)+'" src="'+E(mediaSrc(im))+'" style="width:'+width+'px"><div>'+
   '<button type="button" data-image-zoom="'+target+'">放大</button>'+
   '<label class="button">替换<input hidden type="file" accept="image/png,image/jpeg,image/webp" data-image-replace="'+target+'"></label>'+
   '<button type="button" class="te-image-remove" data-image-remove="'+target+'" aria-label="移除'+name+(i+1)+'">移除</button>'+
   '<label>显示宽度<input type="number" min="80" max="1200" value="'+width+'" data-image-width="'+target+'"></label>'+
   '<label class="te-image-placement">图片位置<select data-image-placement="'+target+'" aria-label="'+name+(i+1)+'位置">'+imagePlacementOptions(key,im)+'</select></label></div></div>';
 }).join('');
 return '<section class="te-images"><h3>'+name+'</h3>'+
  '<div class="te-image-tools"><label class="button">＋ 上传图片<input hidden type="file" accept="image/png,image/jpeg,image/webp" data-image-add="'+key+'"></label>'+
  '<button type="button" class="te-image-paste" data-image-paste="'+key+'">粘贴'+name+'</button></div>'+
  '<p class="te-image-paste-status" data-paste-status="'+key+'" role="status"></p>'+
  '<div class="te-image-grid">'+tiles+'</div></section>';
}
function readImageFile(file){
 if(!Object.hasOwn(imageExtensions,file.type))throw Error('请选择或粘贴 PNG、JPEG 或 WebP 图片');
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve({data:reader.result,sourcePath:file.name});
  reader.onerror=()=>reject(reader.error||Error('图片读取失败'));
  reader.readAsDataURL(file);
 });
}
async function updateImages(files,key,replacement){
 if(saveBusy||!files.length)return false;
 setEditorBusy(true);
 try{
  const media=await Promise.all(files.map(readImageFile));
  collect();
  checkpoint();
  if(replacement){
   const [target,index]=replacement.split(':');
   const {displayWidth,placement,sourcePlacement,optionLabel}=work[target][index];
   work[target][index]={...media[0],displayWidth,placement,sourcePlacement,optionLabel};
  }else{
   (work[key]??=[]).push(...media);
  }
  for(const part of work.parts||[])part.verifiedImages=false;
  renderFields();
  draft();
  return true;
 }catch(error){status(error.message,true);return false;}
 finally{setEditorBusy(false);}
}

function removeImage(target){
 if(saveBusy||viewMode!=='edit')return;
 const [key,position]=target.split(':');
 const index=Number(position);
 if(!work[key]?.[index])return;
 collect();
 checkpoint();
 work[key].splice(index,1);
 const indexesKey=key==='images'?'imageIndexes':'answerImageIndexes';
 for(const part of work.parts||[]){
  part.verifiedImages=false;
  if(!Array.isArray(part[indexesKey]))continue;
  part[indexesKey]=part[indexesKey].filter(i=>i!==index).map(i=>i>index?i-1:i);
 }
 renderFields();
 draft();
 pasteStatus(key,'已移除图片。可用「撤销」恢复，点击「保存」后生效。','notice');
 (dialog.querySelector('[data-image-remove="'+target+'"]')||
  dialog.querySelector('[data-image-paste="'+key+'"]'))?.focus({preventScroll:true});
}

function pasteStatus(key,message,state=''){
 const line=dialog.querySelector('[data-paste-status="'+key+'"]');
 if(!line)return;
 line.dataset.state=state;
 line.textContent=message;
}

async function pasteImages(files,key){
 if(saveBusy){
  pasteStatus(key,'题目正在保存，请稍后再粘贴。','notice');
  return;
 }
 const added=await updateImages(files,key);
 if(!added){
  pasteStatus(key,'图片添加失败，请重试或使用「上传图片」。','notice');
  return;
 }
 const name=key==='images'?'题图':'答案图';
 pasteStatus(key,'已添加 '+files.length+' 张'+name+'，点击「保存」即可写入题库。','success');
}

async function pasteFromClipboard(key,button){
 if(viewMode!=='edit'||(clipboardRequest?.session===session&&clipboardRequest.key===key))return;
 if(clipboardRequest?.session===session)pasteStatus(clipboardRequest.key,'');
 const request={session,key};
 clipboardRequest=request;
 const isCurrent=()=>clipboardRequest===request&&session===request.session&&dialog.open&&viewMode==='edit';
 button.focus({preventScroll:true});
 pasteStatus(key,'正在读取剪贴板…若浏览器弹出提示，请选择允许粘贴。');
 try{
  let files;
  try{
   const items=await navigator.clipboard.read();
   files=(await Promise.all(items.map(async item=>{
    const type=Object.keys(imageExtensions).find(type=>item.types.includes(type));
    if(!type)return null;
    return new File([await item.getType(type)],'剪贴板图片.'+imageExtensions[type],{type});
   }))).filter(Boolean);
  }catch{
   if(isCurrent())pasteStatus(key,'浏览器无法直接读取剪贴板。可在此按 Ctrl+V（Mac ⌘V）粘贴。','notice');
   return;
  }
  if(!isCurrent())return;
  if(!files.length){
   pasteStatus(key,'剪贴板中没有可添加的图片。请先复制图片或截图，再试一次。','notice');
   return;
  }
  await pasteImages(files,key);
 }finally{
  if(clipboardRequest===request)clipboardRequest=null;
 }
}

function fillMeta(){for(const k of ['type','difficulty','relation','review'])$('teMeta-'+k).value=work[k]||'';$('teTags').value=(work.tags||[]).join('；');$('teSourceTitle').value=work.sourceTitle||'';$('teSourceOriginal').textContent=(root.PhysicsQuestionSources?.refs(work)||[{file:work.source,no:work.sourceNo}]).map(r=>r.file+' · 第'+(r.no||'?')+'题').join('；');$('teSourceCaption').textContent=(root.PhysicsQuestionSources?.title(work)||work.source||'网页新建')+' · 第 '+(work.sourceNo||'?')+' 题 · '+work.id;}
async function sourceFile(file){
 if(!file)return;const zip=await root.JSZip.loadAsync(await file.arrayBuffer()),entry=zip.file('word/document.xml');if(!entry)throw Error('不是有效DOCX');const xml=await entry.async('text'),doc=new DOMParser().parseFromString(xml,'application/xml');if(doc.querySelector('parsererror'))throw Error('Word正文XML损坏');const body=[...doc.getElementsByTagName('*')].find(n=>n.localName==='body'),blocks=[...body.children].map(n=>({text:root.PhysicsMathContent.fromWordNode(n).trim(),xml:new XMLSerializer().serializeToString(n)}));
 const candidates=[];let item;for(const block of blocks){const m=block.text.match(/^\s*(\d{1,3})[．.、]\s*(.*)/);if(m){item={no:m[1],text:block.text,xml:block.xml};candidates.push(item)}else if(item){item.text+='\n'+block.text;item.xml+='\n'+block.xml}}
 if(!candidates.length)throw Error('没有识别到编号题，原件仍可在Word中核对');
 const host=$('teSourceCandidates');host.innerHTML='<p>选择对应段落，分别关联题干和答案；不会替换当前题目。</p><select id="teSourceChoice">'+candidates.map((c,i)=>'<option value="'+i+'">'+E(c.text.slice(0,75))+'</option>').join('')+'</select><button id="teLinkStem">关联为题干原件</button><button id="teLinkAnswer">关联为答案原件</button>';
 const matching=candidates.findIndex(c=>c.no===String(work.sourceNo));if(matching>=0)$('teSourceChoice').value=String(matching);
 for(const[field,button]of [['stem','teLinkStem'],['answer','teLinkAnswer']])$(button).onclick=()=>{checkpoint();const c=candidates[Number($('teSourceChoice').value)];work.sourceEvidenceV1={...(work.sourceEvidenceV1||{}),kind:'teacher-linked-docx',source:file.name,at:stamp(),[field]:c.text,[field+'Xml']:c.xml};setView('source');draft();};
}
function comparison(){
 const source=$('teCompareTab').value==='source',data=source?work.sourceEvidenceV1:base;
 $('teCompareBody').innerHTML=data?'<p class="te-note">'+(source?'导入时提取内容，仅作对照，不等同原 Word 页面；请结合原文件核对。':'本轮进入编辑时的正式版本')+'</p><h3>题干</h3><div class="te-read">'+root.PhysicsMathContent.html(data.stem||'')+'</div><h3>答案</h3><div class="te-read">'+root.PhysicsMathContent.html(data.answer||'')+'</div>':'<p class="te-note">此题尚无可定位的原 Word 片段。不能用当前题目冒充原件。可切换“修改前版本”，或打开原始 Word 核对。</p>';
 if(!source) $('teCompareBody').insertAdjacentHTML('beforeend',(base.images||[]).map(im=>'<img alt="修改前题图" style="width:100%" src="'+E(mediaSrc(im))+'">').join(''));
 $('teCompareBody').insertAdjacentHTML('beforeend','<p>来源：'+E(base.source||'未记录')+' · 第 '+E(base.sourceNo||'?')+' 题</p>');
}
function issueKey(x,text){return x.field+'|'+text+'|'+x.start+'|'+x.before}
function scan(preserve=true){
 clearTimeout(scanTimer);const previous=preserve?issues[issueIndex]:null;
 collect();issues=[];for(const el of fieldNodes()){const field=el.dataset.field,text=getField(field);for(const x of root.PhysicsInput.scan(text)){x.field=field;x.key=issueKey(x,text);if(!(work.normalizationDecisionsV1||[]).some(d=>d.key===x.key&&d.status==='correct'))issues.push(x)}}
 const keep=previous?issues.findIndex(x=>x.field===previous.field&&x.start===previous.start&&x.before===previous.before):-1;
 issueIndex=keep>=0?keep:Math.min(issueIndex,Math.max(0,issues.length-1));showIssue();
}
function fieldLabel(field){if(field==='stem')return '题干与选项';if(field==='answer')return '答案与解析';const p=field.split(':');return '小问 '+(Number(p[1])+1)+(p[2]==='stem'?' 题干':' 答案');}
function changeDetails(){return feedback.changes.map((x,i)=>'<li><span>'+E(fieldLabel(x.field))+'：<code>'+E(x.before)+'</code> → '+root.PhysicsMathContent.inline(x.after)+'</span> <button data-applied-index="'+i+'">定位</button></li>').join('');}
function showIssue(){
 const x=issues[issueIndex],nav='<div class="te-tools"><button data-action="issuePrev" '+(!issues.length?'disabled':'')+'>上一处</button><button data-action="issueNext" '+(!issues.length?'disabled':'')+'>下一处</button></div>';
 if(feedback){$('teIssue').innerHTML='<div class="te-feedback" role="status"><b>'+E(feedback.message)+'</b><p>'+(feedback.saved?'正式版本已保存。':'已进入草稿，点击保存后更新正式版本；可用撤销还原本次操作。')+'</p>'+(feedback.changes.length===1?'<ul class="te-feedback-list">'+changeDetails()+'</ul>':'<details><summary>查看本次 '+feedback.changes.length+' 处修改</summary><ul class="te-feedback-list">'+changeDetails()+'</ul></details>')+'</div><p>本题还有 '+issues.length+' 处待核对'+(issues.length?'，点击下一处继续。':'。')+'</p>'+nav;}
 else if(x){
  const same=issues.filter(i=>i.category===x.category),counts=new Map();same.forEach(i=>counts.set(i.field,(counts.get(i.field)||0)+1));
  $('teIssue').innerHTML='<div class="te-issue-heading"><b>本题 '+issues.length+' 处待核对 · 第 '+(issueIndex+1)+' 处</b>'+nav+'</div><p class="te-location">'+E(fieldLabel(x.field))+' · '+E(x.label)+'</p><p><code>'+E(x.before)+'</code> → '+root.PhysicsMathContent.inline(x.after)+' · '+E(x.reason)+'</p><div class="te-tools"><button data-action="accept">采用建议</button><button data-action="locate">手动修改 / 定位</button><button data-action="correct">原文正确</button></div><button class="te-batch" data-action="acceptSame">'+(x.needsSource?'须逐处核对原件，不能批量采用':'一键修改本题'+E(x.label)+'（'+same.length+'处）')+'</button><p class="te-batch-scope">'+[...counts].map(([f,n])=>E(fieldLabel(f))+' '+n+' 处').join('；')+'</p>';
 }else $('teIssue').innerHTML='<b>未发现本轮规则覆盖的书写疑点</b><p>已检查常见下标、单位和公式书写；字符遗漏及未覆盖写法仍需对照原件核对，不代表物理内容已审核通过。</p>';
 $('teIssue').dataset.currentField=feedback?'':x?.field||'';$('teIssue').dataset.currentStart=feedback?'':String(x?.start??'');updateView();
}
function revealRange(r){const host=$('teDocumentScroll'),rect=r.getBoundingClientRect(),box=host.getBoundingClientRect();if(rect.top<box.top+20||rect.bottom>box.bottom-20)scrollDocumentTo(r);}
function locate(select=true){
 const x=issues[issueIndex];if(!x)return;if(viewMode!=='edit')setView('edit');const el=fieldNodes().find(n=>n.dataset.field===x.field),map=serialized(el);
 if(map.text.slice(x.start,x.end)!==x.before){scan();return;}
 const r=textRange(el,x.start,x.end,map);if(!r)return;
 if(select){el.focus({preventScroll:true});range=r;activeField=el;selectRange(r);}revealRange(r);paintHighlights();
}
function locateApplied(i){const x=feedback?.changes[i];if(!x)return;if(viewMode!=='edit')setView('edit');const el=fieldNodes().find(n=>n.dataset.field===x.field);if(!el||getField(x.field).slice(x.start,x.end)!==x.after)return;recentChanges=feedback.changes;paintHighlights();const r=textRange(el,x.start,x.end);if(r)revealRange(r);expireApplied();}
function expireApplied(){clearTimeout(appliedTimer);const s=session;appliedTimer=setTimeout(()=>{if(s===session){recentChanges=[];paintHighlights();}},6000);}
function keepCorrectDecisions(edits,oldTexts){
 // Rebase confirmed exceptions when earlier replacements change text lengths.
 work.normalizationDecisionsV1=(work.normalizationDecisionsV1||[]).flatMap(d=>{
  if(d.status!=='correct'||!d.key)return [d];const last=d.key.lastIndexOf('|'),prior=d.key.lastIndexOf('|',last-1),first=d.key.indexOf('|');
  const field=d.field||d.key.slice(0,first),before=d.before||d.key.slice(last+1),start=d.start??Number(d.key.slice(prior+1,last)),old=oldTexts.get(field),changes=edits.get(field);
  if(!changes||d.key!==issueKey({field,start,before},old))return [d];
  if(changes.some(x=>x.start<start+before.length&&x.end>start))return [];
  const shifted=start+changes.filter(x=>x.end<=start).reduce((n,x)=>n+x.after.length-(x.end-x.start),0),text=getField(field);
  if(text.slice(shifted,shifted+before.length)!==before)return [];
  return [{...d,field,start:shifted,end:shifted+before.length,before,key:issueKey({field,start:shifted,before},text)}];
 });
}
function accept(all=false){
 if(issues[issueIndex]?.needsSource){if(all){status('字符提取疑点必须逐处核对原件，不能一键批量修改。',true);return}if(!confirm('这处可能涉及字符遗漏或误认。请先核对原 Word / 图片，确认建议与原件一致后再采用。确定已经核对？'))return;}
 const selected=issues[issueIndex];if(!selected)return;collect();if(getField(selected.field).slice(selected.start,selected.end)!==selected.before){scan();status('正文已变化，请核对更新后的建议');return;}
 scan();const active=issues.find(x=>x.field===selected.field&&x.start===selected.start&&x.before===selected.before);if(!active)return;
 const targets=all?issues.filter(x=>x.category===active.category):[active],edits=new Map(),oldTexts=new Map();
 targets.forEach(x=>{if(!edits.has(x.field)){edits.set(x.field,[]);oldTexts.set(x.field,getField(x.field));}edits.get(x.field).push(x);});checkpoint();recentChanges=[];
 for(const [field,list]of edits){let text=oldTexts.get(field);for(const x of [...list].sort((a,b)=>b.start-a.start))text=text.slice(0,x.start)+x.after+text.slice(x.end);setField(field,text);let shift=0;for(const x of [...list].sort((a,b)=>a.start-b.start)){const start=x.start+shift;recentChanges.push({...x,originalStart:x.start,start,end:start+x.after.length});shift+=x.after.length-(x.end-x.start);}}
 keepCorrectDecisions(edits,oldTexts);feedback={message:'已修改'+active.label+' '+targets.length+' 处',changes:recentChanges};
 renderFields();draft();scan(false);
 const anchor=recentChanges.find(x=>x.field===active.field&&x.originalStart===active.start)||recentChanges[0],order=fieldNodes().map(el=>el.dataset.field);
 const next=issues.findIndex(x=>order.indexOf(x.field)>order.indexOf(anchor.field)||(x.field===anchor.field&&x.start>=anchor.end));resumeIndex=next>=0?next:0;
 const el=fieldNodes().find(n=>n.dataset.field===anchor.field),r=textRange(el,anchor.start,anchor.end);if(r)revealRange(r);expireApplied();
}
function palette(){const group=$('teGroup').value,term=$('teSearch').value.toLowerCase().replace(/[²³]/g,c=>c==='²'?'2':'3');$('tePresets').innerHTML=root.PhysicsInput.presets.map((p,i)=>({p,i})).filter(({p})=>(!group||p.group===group)&&(!term||(p.label+' '+p.tex+' '+p.note).toLowerCase().replace(/[²³]/g,c=>c==='²'?'2':'3').includes(term))).map(({p,i})=>'<button type="button" data-preset="'+i+'" title="'+E(p.note)+'">'+E(p.label)+'</button>').join('')}
function mathOpen(tex,target=null){rememberRange();mathTarget=target;mathRange=defaultRange().cloneRange();$('teMathValue').value=root.PhysicsMathContent.repairTex(tex);$('teMathDialog').showModal();$('teMathValue').focus();$('teMathError').textContent='';}
function diff(){collect();return fields.filter(k=>JSON.stringify(base[k]??content(base)[k])!==JSON.stringify(work[k]??content(work)[k]))}
function setEditorBusy(value){
 saveBusy=value;
 dialog.querySelector('.te-layout').inert=value;
 dialog.querySelectorAll('button').forEach(button=>button.disabled=value);
 if(!value)updateView();
}
async function removeQuestion(){
 if(saveBusy||creating)return;
 if(!confirm('永久删除这道题及其编辑草稿？本次操作无法撤销，新备份将不再包含这道题。'))return;
 setEditorBusy(true);
 status('正在删除题目…');
 try {
  await writing.catch(()=>{});
  await api.remove(base);
  writing=Promise.resolve();
  dialog.close();
  unlockBackground();
  api.onClose?.();
 } catch(error) {
  status('删除失败：'+error.message,true);
 } finally {
  setEditorBusy(false);
 }
}
async function save(next=false){
 if(saveBusy)return false;collect();if(!work.stem.trim()){status('题干不能为空',true);return false}
 const invalid=fieldNodes().flatMap(n=>root.PhysicsMathContent.validate(getField(n.dataset.field)).filter(e=>e.type==='数学结构解析失败'||e.type==='数学定界符不成对'));
 if(invalid.length){status('公式结构未通过检查，请先修复：'+invalid[0].type,true);return false}
 const confirmed=confirmPartImages();if(!confirmed)return false;
 setEditorBusy(true);
 try{await writing;const result=await api.commit(base,confirmed,creating);if(creating){
  creating=false;
  if(api.remove)dialog.querySelector('[data-action="cancel"]').insertAdjacentHTML('afterend',
   '<button class="te-delete" data-action="delete" disabled>删除该题</button>');
 }base=clone(result);work=clone(result);undo=[];redo=[];status('正式版本已保存 · '+new Date().toLocaleTimeString());fillMeta();comparison();if(feedback){feedback.saved=true;showIssue();}if(next)await navigate(1);return true}catch(e){status('保存失败，草稿保留：'+e.message,true);return false}finally{setEditorBusy(false);}
}
async function navigate(delta){await writing;const list=api.questions().filter(q=>!q.archivedAsDuplicate),i=list.findIndex(q=>q.id===work.id),next=list[i+delta];if(next)await open(next.id);else status(delta>0?'已到最后一题':'已到第一题')}
async function close(){if(saveBusy)return false;try{await writing;dialog.close();unlockBackground();api.onClose?.();return true}catch(e){status('草稿未保存，暂不关闭：'+e.message,true);return false}}
function restoreHistory(){const records=base.teacherHistoryV1||[];$('teHistoryBody').innerHTML=records.length?records.map((h,i)=>'<p>'+E(h.at)+' · '+E(h.fields.join('、'))+' <button data-history="'+i+'">恢复此修改前版本为草稿</button></p>').join(''):'暂无历史版本';$('teHistoryDialog').showModal()}
async function open(id,options={}){
 if(dialog?.open){collect();await writing;}
 const stored=await api.getQuestion(id),found=stored||options.newQuestion;
 if(!found)return;
 creating=!stored;
 session++;base=clone(found);if(!base.id)base.id=id;work=clone(base);undo=[];redo=[];issueIndex=0;const d=await api.getDraft(id);let note='未修改';
 if(d){if(root.PhysicsBankPackage.normalizeFingerprint(d.baseFingerprint)===fingerprint(base)){Object.assign(work,clone(d.content));note='已恢复未正式保存的草稿'}else{note='存在基于旧版本的草稿，请在历史中查看后恢复';}}
 build(options);renderFields();fillMeta();comparison();palette();scan();status(note);if(d&&root.PhysicsBankPackage.normalizeFingerprint(d.baseFingerprint)!==fingerprint(base)){$('teOldDraft').hidden=false;$('teOldDraft').onclick=()=>{if(confirm('恢复旧草稿会替换当前编辑内容，正式版本在点击保存前不变。继续？')){checkpoint();Object.assign(work,clone(d.content));renderFields();fillMeta();draft();scan()}}}lockBackground();if(!dialog.open)dialog.showModal();$('teDocumentScroll').scrollTop=0;$('teControls').scrollTop=0;getSelection().removeAllRanges();
 if(options.split)splitQuestion(true);else locate(false);
}
function build(options){
 clearTimeout(scanTimer);clearTimeout(appliedTimer);clearHighlights();issues=[];feedback=null;recentChanges=[];resumeIndex=0;
 viewMode='edit';viewScroll={};range=null;activeField=null;mathTarget=null;mathRange=null;
 dialog=$('teacherEditorDialog');dialog.innerHTML=`<header class="te-head"><div><h2>编辑题目</h2><span id="teSourceCaption">${E(work.source||'网页新建')} · 第 ${E(work.sourceNo||'?')} 题 · ${E(work.id)}</span></div><div><button data-action="prev">上一题</button><button data-action="next">下一题</button><button data-action="close">关闭</button></div><p id="teStatus" role="status" aria-live="polite"></p></header>
 <div class="te-layout"><section class="te-document" aria-label="题目内容">
 <div class="te-document-head"><div class="te-tools"><button data-mode="edit">编辑</button><button data-mode="before">修改前对照</button><button data-mode="source">原 Word 对照</button><button data-action="preview">阅读预览</button></div><p id="teViewState" role="status"></p><div class="te-tools"><button data-action="jumpStem">题干顶部</button><button data-action="jumpImages">题图</button><button data-action="jumpAnswer">答案</button></div></div>
 <div id="teDocumentScroll" class="te-document-scroll" tabindex="0" aria-label="题目正文滚动区"><div id="teEditBody"><div id="teFields"></div>
 <details id="teMeta" class="te-meta"><summary>题目信息与拆题</summary><label>试卷名称（可补充学校、考试名称）<input id="teSourceTitle" placeholder="留空时使用原文件名"></label><p id="teSourceOriginal" class="hint"></p><label>知识点<input id="teTags"></label>${[['type','题型',['其他','选择题','填空题','作图题','实验题','计算题','综合题']],['difficulty','难度',['','容易','普通','困难']],['relation','知识点关系',['pending','single','cross','parallel','options']],['review','审核状态',['pending','approved']]].map(([k,label,opts])=>'<label>'+label+'<select id="teMeta-'+k+'">'+opts.map(o=>'<option value="'+o+'">'+E(({pending:'待审核',approved:'教师已审核',single:'单知识点',cross:'交叉应用',parallel:'并列小问',options:'选项独立'})[o]||o||'未设置')+'</option>').join('')+'</select></label>').join('')}<button data-action="split">识别独立小问</button><button data-action="clearParts">取消拆题</button><p>整题与小问分别保存，修改后请核对两者一致。</p></details></div>
 <section id="teCompare" hidden aria-label="只读对照"><div class="te-compare-tools"><strong>只读对照</strong><select id="teCompareTab"><option value="before">修改前版本</option><option value="source">原 Word 提取内容</option></select><label class="button">关联原 Word<input id="teSourceFile" type="file" accept=".docx" hidden></label></div><div id="teSourceCandidates"></div><div id="teCompareBody"></div></section></div></section>
 <aside id="teControls" class="te-controls" tabindex="0" aria-label="疑点与编辑工具"><section id="teIssue" class="te-issue"></section>
 <section class="te-toolbar"><h3>编辑工具</h3><div class="te-tools"><button data-action="undo">撤销</button><button data-action="redo">重做</button><button data-action="sub">下标</button><button data-action="sup">上标</button><button data-action="fraction">分式</button><button data-action="science">科学计数法</button><button data-action="table">表格</button><button data-action="scan">检查书写</button></div>
 <details id="tePalette" class="te-palette" open><summary>单位 · 符号 · 公式</summary><div class="te-palette-search"><select id="teGroup">${['常用','力学','热学','电学','符号','结构','公式','拓展'].map(g=>'<option>'+g+'</option>').join('')}<option value="">全部</option></select><input id="teSearch" placeholder="搜索 cm3、比热容、吸热…" aria-label="搜索物理输入块"></div><div id="tePresets"></div></details></section></aside></div>
 <footer class="te-foot"><div><button data-action="compare">编辑 / 对照</button><button data-action="diff">查看修改</button><button data-action="history">历史版本</button><button id="teOldDraft" hidden>恢复旧草稿</button><button data-action="cancel">取消本次修改</button>${!creating&&api.remove?'<button class="te-delete" data-action="delete">删除该题</button>':''}</div><div><button data-action="save" class="primary">保存</button><button data-action="saveNext" class="primary">保存并下一题</button></div></footer>`;
 dialog.classList.remove('te-preview');
}
function init(options){
 api=options;document.body.insertAdjacentHTML('beforeend','<dialog id="teacherEditorDialog" class="te-dialog" aria-label="题目编辑"></dialog><dialog id="teMathDialog" class="te-math-dialog"><h2>编辑公式</h2><p>选中要设为上下标的字符，或把光标放在基符号后，再点击按钮输入。</p><math-field id="teMathValue" math-virtual-keyboard-policy="manual"></math-field><div class="te-tools"><button data-math-script="sub">下标</button><button data-math-script="sup">上标</button><button data-math-insert="\\frac{#0}{#?}">分式</button><button data-math-insert="\\sqrt{#0}">根式</button><button data-math-insert="\\times10^{#?}">×10ⁿ</button></div><p id="teMathError" role="alert"></p><button id="teMathCancel">取消</button><button id="teMathApply" class="primary">应用公式</button></dialog><dialog id="teHistoryDialog"><h2>版本与修改记录</h2><div id="teHistoryBody"></div><button id="teHistoryClose">关闭</button></dialog><dialog id="teImageDialog"><img alt="题图放大"><button id="teImageClose">关闭</button></dialog>');
 dialog=$('teacherEditorDialog');
 dialog.addEventListener('close',()=>{if(!dialog.open)unlockBackground();});
 dialog.addEventListener('close',()=>{if(dialog.open)return;clearTimeout(scanTimer);clearTimeout(appliedTimer);clearHighlights();});
 if(root.MathfieldElement){root.MathfieldElement.fontsDirectory=new URL('./vendor/mathlive/fonts',document.currentScript?.src||new URL('./teacher-editor.js',location.href)).href;root.MathfieldElement.soundsDirectory=null;}
 document.addEventListener('selectionchange',()=>{if(dialog.open)rememberRange()});
 // Toolbar mouse clicks must not replace the selection in the left editor.
 dialog.addEventListener('mousedown',e=>{if(e.button===0&&e.target.closest('.te-toolbar button')){rememberRange();e.preventDefault();}});
 dialog.addEventListener('focusin',e=>{const el=e.target.closest('[data-field]');if(el&&viewMode==='edit')activeField=el;});
 dialog.addEventListener('beforeinput',e=>{if(e.target.closest('[data-field]'))checkpoint()});
 dialog.addEventListener('compositionstart',()=>{composing=true;clearTimeout(scanTimer);});
 dialog.addEventListener('compositionend',()=>{composing=false;scheduleScan();});
 dialog.addEventListener('input',e=>{if(e.target.closest('[data-field]')||e.target.closest('.te-meta'))changed();if(e.target.id==='teSearch')palette()});
 dialog.addEventListener('focusin',e=>{
   const target=e.target.dataset.imagePlacement;
   if(!target)return;
   collect();
   const [key,index]=target.split(':');
   e.target.innerHTML=imagePlacementOptions(key,work[key][index]);
 });
 dialog.addEventListener('change',async e=>{if(e.target.id==='teGroup')palette();if(e.target.id==='teCompareTab')setView(e.target.value);if(e.target.id==='teSourceFile'){try{await sourceFile(e.target.files[0])}catch(err){status('原件读取失败：'+err.message,true)}return;}
 const ds=e.target.dataset;
 if(ds.partMedia){
   const [key,i,j]=ds.partMedia.split(':'),part=work.parts[i];
   checkpoint();
   const indexes=new Set(part[key]||[]);
   if(e.target.checked)indexes.add(Number(j));else indexes.delete(Number(j));
   part[key]=[...indexes].sort((a,b)=>a-b);
   part.verifiedImages=false;
   draft();return;
 }
 if(ds.imagePlacement){
   checkpoint();
   const [key,index]=ds.imagePlacement.split(':'),image=work[key][index],value=JSON.parse(e.target.value);
   if(value)image.placement=value;else delete image.placement;
   draft();
 }
 if(ds.imageWidth){checkpoint();const[k,i]=ds.imageWidth.split(':');work[k][i].displayWidth=Math.max(80,Math.min(1200,Number(e.target.value)||320));renderFields();draft();}
 if(ds.imageReplace||ds.imageAdd)await updateImages(Array.from(e.target.files||[]),ds.imageAdd,ds.imageReplace);
 });
 dialog.addEventListener('paste',e=>{
  if(viewMode!=='edit')return;
  const pasteArea=e.target.closest('[data-image-paste]');
  const field=e.target.closest('[data-field]')?.dataset.field;
  const images=Array.from(e.clipboardData?.files||[]).filter(file=>file.type.startsWith('image/'));
  const target=pasteArea?.dataset.imagePaste||(field==='stem'?'images':field==='answer'?'answerImages':null);
  if(target&&images.length){
   e.preventDefault();
   clipboardRequest=null;
   void pasteImages(images,target);
  }else if(pasteArea){
   e.preventDefault();
   pasteStatus(target,'请先复制图片或截图，再按 Ctrl+V（Mac ⌘V）粘贴。','notice');
  }else if(field){
   e.preventDefault();
   const text=e.clipboardData?.getData('text/plain');
   if(text){rememberRange();textInsert(text);}
  }
 });
 dialog.addEventListener('drop',e=>{if(e.target.closest('[data-field]'))e.preventDefault()});
 dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 dialog.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();save()}if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();if(viewMode==='edit')travel(e.key.toLowerCase()==='y'||e.shiftKey)}if(viewMode==='edit'&&e.key==='Enter'&&e.target.matches('.te-atom')){e.preventDefault();mathOpen(e.target.dataset.tex,e.target)}});
 dialog.addEventListener('click',async e=>{try{
 const at=e.target.closest('.te-atom');if(at){if(viewMode==='edit')mathOpen(at.dataset.tex,at);return}
 const b=e.target.closest('button');if(!b)return;
 if(b.disabled)return;
 if(b.dataset.imageRemove){removeImage(b.dataset.imageRemove);return;}
 if(b.dataset.imagePaste){await pasteFromClipboard(b.dataset.imagePaste,b);return;}
 if(b.dataset.appliedIndex!==undefined){locateApplied(Number(b.dataset.appliedIndex));return;}
 if(b.dataset.mode){setView(b.dataset.mode);return;}
 if(b.dataset.preset!==undefined){const p=root.PhysicsInput.presets[Number(b.dataset.preset)];if(['公式','结构'].includes(p.group))mathOpen(p.tex);else insertTex(p.tex);return}
 if(b.dataset.imageZoom){const[k,i]=b.dataset.imageZoom.split(':');$('teImageDialog').querySelector('img').src=mediaSrc(work[k][i]);$('teImageDialog').showModal();return}
 const a=b.dataset.action;if(!a)return;
 if(a==='delete'){await removeQuestion();return}
 if(a==='save'||a==='saveNext'){await save(a==='saveNext');return}if(a==='close'){await close();return}if(a==='prev'||a==='next'){await navigate(a==='next'?1:-1);return}
 if(a==='compare'){setView($('teCompare').hidden?'before':'edit');return}if(a==='preview'){setView(viewMode==='read'?'edit':'read');return}
 if(['jumpStem','jumpImages','jumpAnswer'].includes(a)){if(viewMode!=='edit')setView('edit');const target=a==='jumpImages'?dialog.querySelector('.te-images'):fieldNodes().find(n=>n.dataset.field===(a==='jumpStem'?'stem':'answer')).closest('section');scrollDocumentTo(target);return}
 if(a==='undo'||a==='redo'){travel(a==='redo');return}if(a==='scan'){scan();return}
 if(a==='sub'||a==='sup'){
 rememberRange();const r=defaultRange().cloneRange(),selected=r.toString();
 if(selected&&r.startContainer===r.endContainer&&r.startContainer.nodeType===3&&/^[A-Za-z0-9′'\u4e00-\u9fff]{1,12}$/.test(selected)){
  const text=r.startContainer.textContent,base=text.slice(0,r.startOffset).match(/[A-Za-zρΔηΩ]$|\d+(?:\.\d+)?$/)?.[0];
  if(base){const script=/[\u4e00-\u9fff]/.test(selected)?'\\text{'+selected+'}':selected;r.setStart(r.startContainer,r.startOffset-base.length);const prime=a==='sub'&&/['′]/.test(text[r.endOffset]||'')?'^{\\prime}':'';if(prime)r.setEnd(r.endContainer,r.endOffset+1);insertTex(base+(a==='sub'?'_{':'^{')+script+'}'+prime,null,r);status('已设置'+(a==='sub'?'下标':'上标')+'，可点击公式继续编辑。');return}
 }
 mathOpen(selected?'{}'+(a==='sub'?'_{':'^{')+selected+'}':(a==='sub'?'F_{1}':'x^{2}'));return
}
 if(a==='fraction'){mathOpen('\\frac{a}{b}');return}if(a==='science'){mathOpen('a\\times10^{n}');return}
 if(a==='table'){checkpoint();const at=defaultRange(),holder=document.createElement('div');holder.innerHTML='<table><tbody><tr><td>项目</td><td>数值</td></tr><tr><td>物理量</td><td>0</td></tr></tbody></table>';at.deleteContents();at.insertNode(holder.firstChild);changed();return}
 if(a==='accept'||a==='acceptSame'){accept(a==='acceptSame');return}if(a==='locate'){locate();return}if(a==='correct'){const x=issues[issueIndex];if(x){collect();if(getField(x.field).slice(x.start,x.end)!==x.before){scan();return;}checkpoint();work.normalizationDecisionsV1??=[];work.normalizationDecisionsV1.push({key:issueKey(x,getField(x.field)),field:x.field,start:x.start,end:x.end,before:x.before,status:'correct',at:stamp()});draft();scan();locate(false);}return}
 if(a==='issuePrev'||a==='issueNext'){if(!issues.length)return;if(feedback){feedback=null;issueIndex=(resumeIndex+(a==='issuePrev'?issues.length-1:0))%issues.length;}else issueIndex=(issueIndex+(a==='issueNext'?1:issues.length-1))%issues.length;showIssue();locate();return}
 if(a==='cancel'){if(confirm('放弃本次草稿，恢复当前正式版本？')){await writing;work=clone(base);undo=[];redo=[];resetFeedback();renderFields();fillMeta();scan();await api.setDraft(work.id,null);status('已取消本次修改')}return}
 if(a==='history'){restoreHistory();return}if(a==='diff'){const keys=diff();$('teHistoryBody').innerHTML=keys.length?keys.map(k=>'<h3>'+E(k)+'</h3><div class="te-diff"><pre>'+E(['images','answerImages'].includes(k)?'图片 '+(base[k]||[]).length+' 张（原图保留于历史版本）':typeof base[k]==='string'?base[k]:JSON.stringify(base[k],null,2))+'</pre><pre>'+E(['images','answerImages'].includes(k)?'图片 '+(work[k]||[]).length+' 张（可在编辑区核对）':typeof work[k]==='string'?work[k]:JSON.stringify(work[k],null,2))+'</pre></div>').join(''):'没有内容修改';$('teHistoryDialog').showModal();return}
 if(a==='split'){splitQuestion();return}
 if(a==='clearParts'&&work.parts?.length&&confirm('取消拆题会清除小问草稿，继续吗？')){
  collect();checkpoint();work.parts=[];resetFeedback();renderFields();draft();scan();
 }
 }catch(err){status(err.message,true)}});
 $('teHistoryBody').addEventListener('click',e=>{const b=e.target.closest('[data-history]');if(b){checkpoint();Object.assign(work,clone(base.teacherHistoryV1[Number(b.dataset.history)].before));resetFeedback();renderFields();fillMeta();draft();scan();$('teHistoryDialog').close()}});
 $('teMathDialog').addEventListener('mousedown',e=>{if(e.target.closest('[data-math-script],[data-math-insert]'))e.preventDefault()});
 $('teMathDialog').addEventListener('click',e=>{const b=e.target.closest('button'),mf=$('teMathValue');if(!b)return;if(b.dataset.mathScript){mf.focus();const selected=mf.selection?.ranges?.some(([a,z])=>a!==z);mf.insert((mf.value.trim()?'':'x')+(b.dataset.mathScript==='sub'?'_{':'^{')+(selected?'#0':'#?')+'}');$('teMathError').textContent='请填写标记的上下标位置，完成后点击“应用公式”。'}if(b.dataset.mathInsert){mf.focus();mf.insert(b.dataset.mathInsert)}});
 $('teMathApply').onclick=()=>{const tex=root.PhysicsMathContent.repairTex($('teMathValue').value);try{if(!tex.trim()||/\\placeholder/.test(tex))throw Error('请填写公式中的空位');root.PhysicsMathContent.mathml(tex);insertTex(tex,mathTarget,mathRange);$('teMathDialog').close()}catch(e){$('teMathError').textContent='公式无法保存：'+e.message}};
 $('teMathCancel').onclick=()=>$('teMathDialog').close();$('teHistoryClose').onclick=()=>$('teHistoryDialog').close();$('teImageClose').onclick=()=>$('teImageDialog').close();
 root.addEventListener('beforeunload',e=>{if(dialog.open&&/失败|正在保存/.test($('teStatus').textContent)){e.preventDefault();e.returnValue=''}});
}
function travel(forward){collect();const from=forward?redo:undo,to=forward?undo:redo;if(!from.length)return;to.push(clone(content(work)));Object.assign(work,from.pop());resetFeedback();renderFields();fillMeta();draft();scan()}
root.PhysicsTeacherEditor={init,open,close,content,fingerprint,serialize};
})(window);
