/* Same-origin BGE-small-zh-v1.5. Only question text enters this worker. */
'use strict';
importScripts('ort.wasm.min.js');
ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths=new URL('./',self.location.href).href;
let vocab,session,ready;
const cache=new Map(),cancelled=new Set();
async function read(path){
 const r=await fetch(new URL(path,self.location.href),{cache:'force-cache'});
 if(!r.ok)throw Error('资源缺失 '+path);
 return r.arrayBuffer();
}
async function init(){
 const files=await Promise.all(['vocab.txt',...['0','1','2'].map(i=>'bge-int8.onnx.'+i)].map(read));
 vocab=new Map(new TextDecoder().decode(files.shift()).trimEnd().split(/\r?\n/).map((v,i)=>[v,i]));
 const model=new Uint8Array(await new Blob(files).arrayBuffer());
 if(model.length!==23903394||vocab.get('[CLS]')!==101)throw Error('模型资源不完整');
 if(self.crypto.subtle){
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',model)),b=>b.toString(16).padStart(2,'0')).join('');
  if(digest!=='b9837c19ce154ff0726d398ee77abbc03a7faf0476c6f93016c84e531be7ebb5')throw Error('模型校验失败');
 }
 session=await ort.InferenceSession.create(model,{executionProviders:['wasm'],graphOptimizationLevel:'all'});
}
// BERT uncased basic tokenizer + longest-match WordPiece. Limit the passage to the relevant question.
function encode(text){
 const ids=[101];
 for(const word of text.normalize('NFKC').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').match(/\p{Script=Han}|[a-z0-9]+|[^\s]/gu)||[]){
  if(vocab.has(word))ids.push(vocab.get(word));
  else{
   const pieces=[];
   for(let start=0;start<word.length;){
    let end=word.length;
    while(end>start&&!vocab.has((start?'##':'')+word.slice(start,end)))end--;
    if(end===start){pieces.splice(0,pieces.length,100);break;}
    pieces.push(vocab.get((start?'##':'')+word.slice(start,end)));start=end;
   }
   ids.push(...pieces);
  }
  if(ids.length>=159)break;
 }
 return ids.slice(0,159).concat(102);
}
async function batch(texts){
 const parts=texts.map(encode),n=parts.length,length=Math.max(...parts.map(row=>row.length)),inputs={};
 for(const name of session.inputNames){
  const data=new BigInt64Array(n*length);
  parts.forEach((row,i)=>row.forEach((v,k)=>data[i*length+k]=BigInt(name==='input_ids'?v:name==='attention_mask'?1:0)));
  inputs[name]=new ort.Tensor('int64',data,[n,length]);
 }
 const output=await session.run(inputs),tensor=output.last_hidden_state||output[session.outputNames[0]];
 const width=tensor.dims.at(-1),stride=tensor.data.length/n;
 if(width!==512)throw Error('模型维度不匹配');
 texts.forEach((text,i)=>{
  const v=tensor.data.slice(i*stride,i*stride+width),norm=Math.hypot(...v);
  if(!Number.isFinite(norm)||norm===0)throw Error('语义向量无效');
  for(let k=0;k<width;k++)v[k]/=norm;
  cache.set(text,v);
 });
 for(const t of Object.values(output))t.dispose();
}
async function score({id,texts}){
 try{
  await (ready??=init());
  const missing=[...new Set(texts.filter(x=>!cache.has(x)))].sort((a,b)=>a.length-b.length);
  for(let i=0;i<missing.length;i+=5){
   if(cancelled.has(id))return;
   await batch(missing.slice(i,i+5));
   postMessage({id,done:Math.min(i+5,missing.length),total:missing.length});
  }
  const query=cache.get(texts[0]);
  const scores=texts.slice(1).map(text=>cache.get(text).reduce((s,x,i)=>s+x*query[i],0));
  while(cache.size>1200)cache.delete(cache.keys().next().value);
  postMessage({id,scores});
 }catch(e){postMessage({id,error:e.message});}
 finally{cancelled.delete(id);}
}
let queue=Promise.resolve();
self.onmessage=({data})=>{
 if(data.cancel){cancelled.add(data.id);return;}
 queue=queue.then(()=>score(data));
};
