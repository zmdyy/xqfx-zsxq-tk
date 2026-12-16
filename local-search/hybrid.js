/* Browser-only retrieval. No names, grades, scores or questions go to a service. */
(function(root){
'use strict';
const M=root.PracticeMatch;
const base=typeof document!=='undefined'?new URL('./',document.currentScript.src):null;
const caches=new Map(),clean=M.clean;
const unique=xs=>[...new Set(xs.filter(Boolean))];
function terms(value){
 const text=clean(value).toLowerCase().replace(/首尾相接|依次连接/g,'串联').replace(/完全浸入|全部浸入/g,'浸没')
  .replace(/幕布|光幕/g,'光屏').replace(/灯丝|电热丝/g,'电阻').replace(/烛焰/g,'蜡烛');
 const result=[];
 for(const word of text.match(/[\u3400-\u9fff]+|[a-zωρδη]+/g)||[]){
  if(word.length===1||/^[a-z]+$/.test(word))result.push(word);
  else for(let i=1;i<word.length;i++)result.push(word.slice(i-1,i+1));
 }
 return result;
}
// Classify the actual request separately from the shared experimental setting.
function method(unit){
 const s=clean(unit.stem+' '+(unit.task||'')).replace(/\s/g,'');
 const scene=clean((unit.context||'')+s).replace(/\s/g,'');
 const a=clean(unit.answer).replace(/[\s_{}×·]/g,'');
 const ask=s.split(/[。；;？?]/).filter(Boolean).at(-1)||s;
 if(/凸透镜|物距|投影仪|幻灯|镜头|烛焰|蜡烛/.test(scene)){
  if(/像.{0,10}(?:性质|特点|正倒|虚实)|成什么.{0,5}像/.test(ask))return '成像·判断像的性质';
  if(/像.{0,8}(?:大小|变大|变小|放大|缩小)/.test(ask))return '成像·判断像的大小';
  if(/(?:光屏|幕布|像距|光幕|屏幕|镜头与感光元件).{0,24}(?:移|调|变化|增大|减小)|(?:移|调).{0,9}(?:光屏|幕布|光幕)/.test(ask))return '成像·判断像距与光屏移动方向';
 }
 if(/浮力/.test(s)&&/(?:求|多大|计算|多少|大小|浮力为)/.test(ask)){
  if(/(?:测力计|称重法|空气中.{0,15}示数)/.test(scene)||/F浮=G[-−]/i.test(a))return '浮力·称重法求浮力';
  if(/排开.{0,15}(?:体积|质量|重力)|(?:浸没|完全浸入|全部浸入).{0,32}(?:体积|立方|cm3|m3)|体积.{0,28}(?:浸没|完全浸入)/.test(scene)||/ρ.{0,3}gV|阿基米德原理/i.test(a))return '浮力·阿基米德原理求浮力';
  if(/漂浮|悬浮/.test(scene))return '浮力·平衡法求浮力';
 }
 if(/串联|首尾相接|依次连接/.test(scene)&&!/(?:如图|分度值|量程|读出|图示|如何变化|故障)/.test(ask)){
  if(/(?:求|计算).{0,18}电流|电流(?:表的?示数)?.{0,6}(?:多大|多少)/.test(ask)&&!/已知.{0,10}总电阻/.test(scene)&&
    /两个|两根|分别|和.{0,8}(?:Ω|欧)|首尾相接|R1.*R2/i.test(scene))return '串联·先求总电阻，再求电流';
  if(/(?:求|计算).{0,12}(?:两端的?电压|总电阻)/.test(ask))return '串联·求'+(/总电阻/.test(ask)?'总电阻':'分电压');
 }
 return '';
}
function fields(q,notes){
 const units=q.units||M.units(q,notes);
 const methods=unique([...units.map(method),...units.flatMap(M.focuses)]);
 const tags=unique(units.flatMap(u=>u.tags||[]).concat(q.concept_ids||[])).map(id=>root.PhysicsConceptAssessment?.resolve(id)||id);
 const focus=units.map(u=>clean(u.stem+' '+(u.task||'')).slice(-180)).join(' ');
 const stem=clean(units.map(u=>(u.context||'')+' '+u.stem).join(' '));
 return {id:q.id,focus,stem,answer:clean(units.map(u=>u.answer||'').join(' ')).slice(0,600),methods,tags};
}
function abort(signal){signal?.throwIfAborted();}
async function index(key,questions,annotations,signal,progress){
 let state=caches.get(key);
 // A new revision, changed subpart or annotation must never reuse the previous text.
 const live=new Map(),changes=[],keys=new Map();
 for(const q of questions){
  if(!q.id||q.archivedAsDuplicate)continue;
  live.set(q.id,q);
  const notes=annotations?.get(q.id)||[],stamp=M.matchingKey(q,notes);
  keys.set(q.id,stamp);
  if(state?.items.get(q.id)?.stamp!==stamp)changes.push({q,stamp,notes});
 }
 if(!state||state.building||changes.length>live.size/4){
  state={search:new root.MiniSearch({fields:['focus','stem','answer'],tokenize:terms}),items:new Map(),byKey:new Map(),building:false};
  changes.length=0;
  for(const q of live.values()){
   const notes=annotations?.get(q.id)||[];
   changes.push({q,stamp:keys.get(q.id),notes});
  }
 }
 const drop=id=>{
  const item=state.items.get(id);
  if(!item)return;
  for(const tag of item.keys)state.byKey.get(tag)?.delete(id);
  state.search.discard(id);state.items.delete(id);
 };
 state.building=true;
 try{
  for(const id of state.items.keys())if(!live.has(id))drop(id);
  let last=performance.now();
  for(const [i,{q,stamp,notes}] of changes.entries()){
   if(i%48===0&&performance.now()-last>22){
    progress?.({stage:'index',done:i,total:changes.length});
    await new Promise(r=>setTimeout(r,0));abort(signal);last=performance.now();
   }
   drop(q.id);
   const doc=fields(q,notes),keys=unique([...doc.tags,...doc.methods]);
   state.search.add(doc);
   for(const tag of keys){
    if(!state.byKey.has(tag))state.byKey.set(tag,new Set());
    state.byKey.get(tag).add(q.id);
   }
   state.items.set(q.id,{stamp,keys});
  }
 }finally{state.building=false;}
 caches.delete(key);caches.set(key,state);
 if(caches.size>2)caches.delete(caches.keys().next().value);
 return {state,live};
}
let worker,serial=0;
const pending=new Map();
function stopWorker(){
 worker?.terminate();worker=null;
 for(const entry of [...pending.values()])entry.finish(Error('语义模型加载失败'));
}
function vectors(texts,signal,progress){
 abort(signal);
 if(!worker){
  worker=new Worker(new URL('semantic-worker.js',base));
  worker.onerror=stopWorker;
  worker.onmessage=({data})=>{
   const entry=pending.get(data.id);
   if(!entry)return;
   if(data.scores||data.error)entry.finish(data.error?Error(data.error):null,data.scores);
   else entry.progress?.({stage:'semantic',done:data.done,total:data.total});
  };
 }
 const id=++serial;
 return new Promise((resolve,reject)=>{
  const cancel=()=>{worker?.postMessage({id,cancel:true});finish(signal.reason||Error('已取消'));};
  const timer=setTimeout(stopWorker,90000);
  function finish(error,scores){
   clearTimeout(timer);pending.delete(id);signal?.removeEventListener('abort',cancel);
   if(error)reject(error);else resolve(scores);
  }
  signal?.addEventListener('abort',cancel,{once:true});
  pending.set(id,{finish,progress});worker.postMessage({id,texts});
 });
}
function passage(u){
 const text=clean((u.stem||'')+' '+(u.task||''));
 return (text.length>115?text.slice(-115):text)+' '+clean(u.context||'').slice(0,42);
}
function neighbors(tags,group){
 const edges=[];
 for(const n of root.KNOWLEDGE_DB?.data||[])if(tags.includes(n.id)){
  if(!/^A/.test(group))edges.push(...(n.prerequisites||[]));
  if(!/^C/.test(group))edges.push(...(n.follow_ups||[]));
 }
 return new Set(edges);
}
// Only the selected heatmap row sets the preference. A single wrong answer
// or a class-wide selection does not identify a student's level.
function tier(label){
 const group=String(label||'').normalize('NFKC').trim().toUpperCase().replace(/等级$/,'');
 const grade=/^([A-F])[+\-−]?$/.exec(group);
 const band=/^(\d{1,2})\s*[–—~-]\s*(\d{1,3})%$/.exec(group);
 let code=grade?.[1];
 if(band&&+band[1]<+band[2]&&+band[2]<=100)code=+band[1]>=80?'A':+band[1]>=60?'B':'C';
 if(!code)return null;
 if(code==='A')return {code:'A',goal:'提升',difficulty:'困难',index:2};
 if(code==='B')return {code:'B',goal:'巩固',difficulty:'普通',index:1};
 return {code:'C',goal:'基础',difficulty:'容易',index:0};
}
function fit(q,level){
 const d=['容易','简单','基础'].includes(q.difficulty)?0:['普通','中等'].includes(q.difficulty)?1:['困难','难'].includes(q.difficulty)?2:null;
 if(d==null||!level)return .5;
 return [1,.55,0][Math.abs(d-level.index)];
}
function weights(key){
 try{const w=JSON.parse(localStorage.getItem(key));if(Array.isArray(w)&&w.length===4&&w.every(Number.isFinite))return w;}catch{}
 return [0,0,0,0];
}
// Bounded pairwise updates from the teacher's own selections. Store only four weights.
function learn(picked,shown){
 const other=shown.filter(r=>r!==picked&&r.features);
 if(!picked?.preferenceKey||!other.length)return;
 const key=picked.preferenceKey,w=weights(key);
 const next=w.map((n,i)=>Math.max(-1,Math.min(1,n*.98+.08*(picked.features[i]-other.reduce((v,r)=>v+r.features[i],0)/other.length))));
 try{localStorage.setItem(key,JSON.stringify(next));}catch{}
}
function similarity(a,b){
 let n=0;
 for(const t of a)if(b.has(t))n++;
 return n/Math.max(1,a.size+b.size-n);
}
function diversify(rows){
 const pool=rows.slice(0,36),out=[];
 for(const item of pool)item.words=new Set(terms(item.unit.stem));
 while(pool.length&&out.length<12){
  let best=0,value=-Infinity;
  for(const [i,r]of pool.entries()){
   const redundancy=Math.max(0,...out.map(x=>similarity(x.words,r.words)));
   const score=r.rankScore-.25*redundancy;
   if(score>value){best=i;value=score;}
  }
  out.push(...pool.splice(best,1));
 }
 return [...out,...pool,...rows.slice(36)];
}
async function recommend(key,questions,query,options={},signal,progress){
 const {annotations,related,automatic,group=''}=options;
 const semantic=options.semantic||automatic&&!related;
 const preference=tier(group);
 const started=performance.now(),target=fields(query),stats={total:questions.length};
 abort(signal);
 const {state,live}=await index(key,questions,annotations,signal,progress);
 const hits=state.search.search(target.focus+' '+target.stem,{boost:{focus:2,answer:.35}});
 const lexical=new Map(hits.map((h,i)=>[h.id,i+1]));
 const adjacent=neighbors(target.tags,preference?.code||''),ids=new Set(hits.slice(0,220).map(h=>h.id));
 // Union independent routes, so a wording change cannot crowd every matching method out of BM25.
 for(const tag of [...target.methods,...target.tags,...adjacent]){
  const pool=state.byKey.get(tag);
  if(pool)for(const id of pool)ids.add(id);
 }
 const all=[...live.values()],shortlist=all.length<=450||related||!ids.size?all:[...ids].map(id=>live.get(id)).filter(Boolean);
 // Allow semantic comparison before throwing away all short, differently worded questions.
 const probeIds=semantic&&!related?new Set(hits.slice(0,64).map(h=>h.id)):null;
 const rank=pool=>M.rankAsync(key,pool,query,{...options,live,probeIds,method:related?null:method},signal,progress);
 let rows=await rank(shortlist);stats.scanned=shortlist.length;
 if((!rows[2]||rows[2].probe)&&shortlist.length<all.length&&(!target.methods.length||!rows.length||rows[0].probe)){rows=await rank(all);stats.scanned=all.length;}
 abort(signal);
 const strict=rows.filter(r=>!r.probe);
 function order(input,scores=new Map()){
  // Keep the first paint independent of the later semantic ranking.
  let rows=input.map(row=>({...row}));
  const ordered=new Map([...scores].sort((a,b)=>b[1]-a[1]).map(([id],i)=>[id,i+1]));
  const preferenceKey='local-practice:rank:v1:'+JSON.stringify([key,preference?.code||'all']);
  const w=weights(preferenceKey);
  for(const [i,row] of rows.entries()){
   const id=row.q.id,keys=state.items.get(id)?.keys||[];
   const semanticRank=ordered.get(id),lexicalRank=lexical.get(id),level=fit(row.q,preference);
   const graph=keys.some(k=>target.tags.includes(k))?1:keys.some(k=>adjacent.has(k)) ? .5 : 0;
   // Weighted reciprocal rank fusion. Physical task compatibility is enforced before this step.
   const rr=r=>r?20/(19+r):0;
   const features=[rr(lexicalRank),rr(semanticRank),graph,level];
   const prior=w.reduce((sum,v,k)=>sum+v*features[k],0)*.018;
   row.features=features;row.preferenceKey=preferenceKey;
   row.rankScore=2*(row.alignment?.length||0)+2*(row.circuitPriority||0)+(row.exactMethod?1:0)
    +.60*rr(i+1)+.12*features[0]+.23*features[1]+.06*graph+.20*level+prior-(options.recent?.has(id) ? .16 : 0);
   if(semanticRank)row.semantic=scores.get(id);
  }
  rows.sort((a,b)=>b.rankScore-a.rankScore);
  rows=diversify(rows);
  return {rows,stats:{...stats,ms:performance.now()-started}};
 }
 const quick=order(strict);
 if(!semantic||!rows.length||automatic&&strict.length===1)return quick;
 async function enhance(){
  progress?.({stage:'model'});
  const candidates=(strict.length?strict:rows).slice(0,32);
  const texts=[passage({stem:target.focus,context:target.stem}),...candidates.map(r=>passage(r.unit))];
  try{
   const result=await vectors(texts,signal,progress);
   abort(signal);
   const scores=new Map(candidates.map((r,i)=>[r.q.id,result[i]]));
   stats.semantic=true;
   // Semantic alternatives are only shown if no rule-based match exists.
   return order(strict.length?strict:candidates.filter(r=>scores.get(r.q.id)>=.68),scores);
  }catch(e){
   abort(signal);console.warn('本地语义模型不可用',e.message);
   return {...quick,stats:{...quick.stats,fallback:true}};
  }
 }
 if(automatic)return {...quick,refinement:enhance()};
 return enhance();
}
root.LocalPractice={recommend,learn,method,tier};
})(typeof window==='undefined'?globalThis:window);
