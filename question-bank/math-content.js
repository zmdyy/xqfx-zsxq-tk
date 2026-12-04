/* One math representation for browser preview and native Word equations. */
(function(root){
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sub='₀₁₂₃₄₅₆₇₈₉',sup='⁰¹²³⁴⁵⁶⁷⁸⁹';
function tokens(text){const out=[],re=/\\\(([\s\S]*?)\\\)/g;let at=0,m;while((m=re.exec(String(text||'')))){if(m.index>at)out.push({type:'text',text:text.slice(at,m.index)});out.push({type:'math',text:m[1]});at=re.lastIndex}if(at<text.length)out.push({type:'text',text:text.slice(at)});return out;}

 // Only repair split signed numeric scripts and the observed numeric+Chinese
 // qualifier form. Do not flatten arbitrary chained exponents.
 function repairTex(tex){
  return String(tex||'').replace(/(\d)\^\{([+\-−－＋])\}\^\{(\d+)\}/g,(_,base,sign,digits)=>base+'^{'+(/[+\uFF0B]/.test(sign)?'+':'-')+digits+'}')
   .replace(/_\{(\d+)\}_\{(\\text\{[大小]\})\}/g,'_{$1$2}');
 }
 function repairText(value){
  return String(value??'').replace(/\\\(\{\}\^\{([+\-−－＋])\}\\\)([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g,(_,sign,digits)=>(/[+\uFF0B]/.test(sign)?'⁺':'⁻')+digits)
   .replace(/([₀-₉]+)\\\(\{\}_\{(\\text\{[大小]\})\}\\\)/g,(_,digits,qualifier)=>'\\({}_{'+[...digits].map(c=>sub.indexOf(c)).join('')+qualifier+'}\\)')
   .replace(/\\\(([\s\S]*?)\\\)/g,(_,tex)=>'\\('+repairTex(tex)+'\\)');
 }

function renderTex(tex){return repairTex(tex).replace(/\\(text|mathrm|operatorname)\{([^{}]*℃[^{}]*)\}/g,(_,cmd,body)=>body.split('℃').map(s=>s?'\\'+cmd+'{'+s+'}':'').join('{}^{\\circ}\\mathrm{C}')).replace(/\\(?:text|mathrm|operatorname)\{(?:[^{}]|\{[^{}]*\})*\}|[\u2005\u2009\u200B∅′″‘∆℃①②③④⑤⑥、：．（）。，＜＞《》～＝＋－％•△]/g,c=>{if(c.startsWith('\\'))return c;if(/[\u2005\u2009]/.test(c))return '\\,';if(c==='\u200B')return '';if(c==='∆')return '\\Delta ';if(c==='℃')return '{}^{\\circ}\\mathrm{C}';if(c==='•')return '\\cdot ';if(c==='△')return '\\triangle ';if(c==='％')return '\\%';if(c==='′')return "'";if(c==='″')return "''";const punctuation={'：':':','．':'.','（':'(', '）':')','，':',','＜':'<','＞':'>','＝':'=','＋':'+','－':'-'};return punctuation[c]||'\\text{'+c+'}';});}
function mathml(tex){if(!root.katex)throw Error('数学渲染模块未加载');const s=root.katex.renderToString(renderTex(tex),{output:'mathml',throwOnError:true,trust:false,strict:'warn'});const m=s.match(/<math[\s\S]*?<\/math>/);if(!m)throw Error('公式没有生成MathML');return m[0];}
function inline(text){return tokens(String(text||'')).map(t=>{if(t.type==='text')return esc(t.text);try{return '<span class="physics-math">'+mathml(t.text)+'</span>'}catch(e){return '<span class="physics-math-error" title="'+esc(e.message)+'">'+esc('公式待核对：'+t.text)+'</span>'}}).join('');}
function preview(text,limit=600){let out='';for(const t of tokens(String(text||''))){const piece=t.type==='math'?'\\('+t.text+'\\)':t.text;if(out.length+piece.length>limit){out+=t.type==='math'?piece:t.text.slice(0,Math.max(0,limit-out.length));return out+'…';}out+=piece;}return out;}
function blocks(text){const lines=String(text||'').split('\n'),out=[];for(let i=0;i<lines.length;){if(lines[i].includes('|')&&(i+1<lines.length&&lines[i+1].includes('|'))){const rows=[];while(i<lines.length&&lines[i].includes('|'))rows.push(lines[i++].split('|').map(x=>x.trim()));out.push({type:'table',rows});}else{const linesPart=[];while(i<lines.length&&!(lines[i].includes('|')&&i+1<lines.length&&lines[i+1].includes('|')))linesPart.push(lines[i++]);out.push({type:'text',text:linesPart.join('\n')});}}return out;}
function html(text){return blocks(text).map(b=>b.type==='table'?'<table class="physics-data-table">'+b.rows.map((r,i)=>'<tr>'+r.map(c=>'<'+(i?'td':'th')+'>'+inline(c)+'</'+(i?'td':'th')+'>').join('')+'</tr>').join('')+'</table>':inline(b.text)).join('\n');}
function normalize(text){let s=String(text||'');const ranges=[];for(const m of s.matchAll(/\\\([\s\S]*?\\\)/g))ranges.push([m.index,m.index+m[0].length]);const plain=part=>part.replace(/\b(kg\/m|g\/cm|cm|mm|dm|m)([23])\b/g,(_,u,n)=>u+sup[Number(n)]).replace(/\b([GIUFRWQPvsthmρ])([0-9])(?![0-9])/g,(_,v,n)=>v+sub[Number(n)]).replace(/10\^([+-]?\d+)/g,(_,n)=>'10'+[...n].map(c=>c==='-'?'⁻':c==='+'?'⁺':sup[Number(c)]).join('')).replace(/([FGIURWQPρVS])(有用|额定|实际|海水|浮|阻|支|拉|总|额|动|物|排|液|水|虎|车|容|甲|乙|丙|牵)(?![\u4e00-\u9fff])/g,(_,v,n)=>'\\('+v+'_{\\text{'+n+'}}\\)');let out='',at=0;for(const[a,b]of ranges){out+=plain(s.slice(at,a))+s.slice(a,b);at=b}return out+plain(s.slice(at));}
function validate(text){text=String(text||'');const errors=[];for(const m of text.matchAll(/嵌入对象|公式占位|\uFFFD/g))errors.push({type:'数学内容缺失或乱码',start:m.index,end:m.index+m[0].length});if(/\\[()]/.test(text.replace(/\\\([\s\S]*?\\\)/g,'')))errors.push({type:'数学定界符不成对'});for(const t of tokens(text))if(t.type==='math'){try{if(!t.text.trim())throw Error('数学内容为空');mathml(t.text)}catch(e){errors.push({type:'数学结构解析失败',detail:e.message})}}return errors;}
function unicodeRuns(text,run){return String(text||'').split(/([₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+)/).filter(Boolean).map(t=>{if(/^[₀-₉]+$/.test(t))return run([...t].map(c=>sub.indexOf(c)).join(''),'subscript');if(/^[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+$/.test(t))return run([...t].map(c=>c==='⁻'?'-':c==='⁺'?'+':sup.indexOf(c)).join(''),'superscript');return run(t);}).join('');}
function fromWordNode(node,{skipGraphics=false}={}){
 const name=n=>n.localName,child=(n,k)=>Array.from(n?.children||[]).find(c=>name(c)===k),text=n=>n?.textContent||'';
 const tx=s=>String(s||'').replace(/×/g,'\\times ').replace(/÷/g,'\\div ').replace(/%/g,'\\%').replace(/[−﹣]/g,'-').replace(/[\u4e00-\u9fff]+/g,m=>'\\text{'+m+'}');
 const math=n=>{if(!n)return '';const k=name(n);if(k.endsWith('Pr'))return '';if(k==='t')return tx(text(n));if(k==='f')return '\\frac{'+math(child(n,'num'))+'}{'+math(child(n,'den'))+'}';if(['sSub','sSup','sSubSup'].includes(k))return '{'+math(child(n,'e'))+'}'+(child(n,'sub')?'_{'+math(child(n,'sub'))+'}':'')+(child(n,'sup')?'^{'+math(child(n,'sup'))+'}':'');if(k==='rad')return '\\sqrt'+(text(child(n,'deg'))?'['+math(child(n,'deg'))+']':'')+'{'+math(child(n,'e'))+'}';if(k==='d'){const prop=child(n,'dPr'),val=(key,fallback)=>child(prop,key)?.getAttribute('m:val')??fallback;const delimiter=s=>s===''?'.':s==='{'?'\\{':s==='}'?'\\}':s;return '\\left'+delimiter(val('begChr','('))+Array.from(n.children||[]).filter(x=>name(x)==='e').map(math).join(val('sepChr','|'))+'\\right'+delimiter(val('endChr',')'));}if(['nary','m','eqArr'].includes(k))return '\\text{嵌入对象需核对}';return Array.from(n.children||[]).map(math).join('');};

 // Legacy Word EQ fields may have no cached result at all. Recover simple fractions
 // from the instruction, preserving run-level scripts; flag unsupported structures.
 function eqField(runs){
  const pieces=[];
  for(const run of runs){
   const align=child(child(run,'rPr'),'vertAlign')?.getAttribute('w:val');
   for(const part of Array.from(run.children||[])){
    if(name(part)==='instrText')pieces.push({value:text(part),align});
   }
  }
  const raw=pieces.map(p=>p.value).join('');
  if(!/^\s*eq\b/i.test(raw))return null;
  if(runs.some(run=>Array.from(run.getElementsByTagName?.('*')||[]).some(p=>['drawing','pict','blip','imagedata'].includes(name(p)))))return null;
  const m=raw.match(/^\s*eq\s*\\f\s*\(([^,]+),([^,]+)\)\s*$/i);
  if(!m||runs.some(run=>Array.from(run.children||[]).some(p=>name(p)==='fldChar'&&p.getAttribute('w:fldCharType')==='begin')))return '[公式占位：旧式EQ域需核对]';
  const begin=raw.indexOf('(',raw.search(/\\f/i))+1,comma=raw.indexOf(',',begin),end=raw.lastIndexOf(')');
  function segment(start,stop){
   let offset=0;
   const spans=[];
   for(const p of pieces){
    const a=Math.max(start,offset),b=Math.min(stop,offset+p.value.length);
    if(a<b){
     const value=p.value.slice(a-offset,b-offset);
     const previous=spans.at(-1);
     if(previous&&previous.align===p.align)previous.value+=value;
     else spans.push({value,align:p.align});
    }
    offset+=p.value.length;
   }
   return spans.map(p=>{
    const converted=tx(p.value).replace(/＋/g,'+').replace(/－/g,'-').replace(/（/g,'(').replace(/）/g,')').replace(/Ω/g,'\\Omega ').replace(/ρ/g,'\\rho ').replace(/η/g,'\\eta ').replace(/′/g,"'").replace(/\s+/g,'\\,');
    return ['subscript','superscript'].includes(p.align)?(p.align==='subscript'?'_{':'^{')+converted+'}':converted;
   }).join('');
  }
  return '\\(\\frac{'+segment(begin,comma)+'}{'+segment(comma+1,end)+'}\\)';
 }
 function paragraph(n){
  const children=Array.from(n.children||[]),out=[];
  for(let i=0;i<children.length;i++){
   const run=children[i],begin=Array.from(run.children||[]).find(p=>name(p)==='fldChar'&&p.getAttribute('w:fldCharType')==='begin');
   if(!begin){
    const script=child(child(run,'rPr'),'vertAlign')?.getAttribute('w:val');
    const plainScript=r=>name(r)==='r'&&Array.from(r.children||[]).some(p=>name(p)==='t')&&Array.from(r.children||[]).every(p=>['rPr','t'].includes(name(p)));
    if(['subscript','superscript'].includes(script)&&plainScript(run)){
     let j=i,value='';
     while(j<children.length&&plainScript(children[j])&&child(child(children[j],'rPr'),'vertAlign')?.getAttribute('w:val')===script){
      value+=Array.from(children[j].children).filter(p=>name(p)==='t').map(text).join('');j++;
     }
     if(j>i+1){
      value=value.replace(/[−－﹣]/g,'-').replace(/＋/g,'+');
      if(script==='superscript'&&/^[+-]?\d+$/.test(value))out.push([...value].map(c=>c==='-'?'⁻':c==='+'?'⁺':sup[Number(c)]).join(''));
      else if(script==='subscript'&&/^\d+$/.test(value))out.push([...value].map(c=>sub[Number(c)]).join(''));
      else out.push('\\({}'+(script==='subscript'?'_':'^')+'{'+tx(value)+'}\\)');
      i=j-1;continue;
     }
    }
    out.push(walk(run));continue;
   }
   let depth=1,j=i+1;
   for(;j<children.length&&depth;j++){
    for(const part of Array.from(children[j].children||[])){
     if(name(part)!=='fldChar')continue;
     const kind=part.getAttribute('w:fldCharType');if(kind==='begin')depth++;if(kind==='end')depth--;
    }
   }
   if(depth){out.push(walk(run));continue;}
   const field=children.slice(i+1,j),value=eqField(field);
   // Non-EQ fields (e.g. INCLUDEPICTURE) keep their previous rendering and images.
   out.push(value===null?field.map(walk).join(''):value);i=j-1;
  }
  return out.join('');
 }
 const walk=n=>{const k=name(n);if(k==='p')return paragraph(n);if(['oMath','oMathPara'].includes(k))return '\\('+math(n)+'\\)';if(k==='t')return text(n);if(k==='tab')return ' ';if(k==='br')return '\n';if(k==='OLEObject')return '[嵌入对象/公式]';if(skipGraphics&&['drawing','pict','txbxContent'].includes(k))return '';if(k==='rPr'||k==='pPr')return '';if(k==='r'){const content=Array.from(n.children||[]).filter(c=>name(c)!=='rPr').map(walk).join(''),align=child(child(n,'rPr'),'vertAlign')?.getAttribute('w:val'),underline=child(child(n,'rPr'),'u');if(underline&&underline.getAttribute('w:val')!=='none'&&/^[ \t\u00a0\u3000]+$/.test(content))return '_'.repeat(Math.max(6,Math.min(20,content.length)));if(['subscript','superscript'].includes(align)){if(/^\d+$/.test(content))return [...content].map(c=>(align==='subscript'?sub:sup)[Number(c)]).join('');return '\\({}'+(align==='subscript'?'_':'^')+'{'+tx(content)+'}\\)';}return content;}return Array.from(n.children||[]).map(walk).join('');};
 if(name(node)==='tbl')return Array.from(node.children).filter(n=>name(n)==='tr').map(row=>Array.from(row.children).filter(n=>name(n)==='tc').map(cell=>Array.from(cell.children).filter(n=>name(n)==='p').map(walk).join('；')).join(' | ')).join('\n');return walk(node);
}
root.PhysicsMathContent={tokens,mathml,inline,blocks,html,normalize,validate,unicodeRuns,fromWordNode,preview,repairTex,repairText};
if(typeof module!=='undefined'&&module.exports)module.exports=root.PhysicsMathContent;
})(typeof window!=='undefined'?window:globalThis);
