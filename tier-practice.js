// Share each original's search results across all three worksheets. Student data stays local.
(function(root){
'use strict';
const levels=['基础','巩固','提升'];
const text=v=>String(v??'').normalize('NFKC').trim();
function roster(model,question){
 const groups=new Map(),rates=new Map(question.cells[0].qStudents.map(s=>[s.row,s.rate]));
 for(const group of model.rows.slice(1))for(const row of group.rows)groups.set(row,group.label);
 const counts=new Map();
 const list=model.rows[0].rows.map(row=>{
  const name=text(row[model.fd.nameField]),raw=text(row[model.fd.classField]);
  const className=root.StudentNameSearch?.normalizeClassName(raw)||raw.replace(/班$/,'').replace(/^0+(?=\d)/,'');
  const key=JSON.stringify([className,name]),rate=rates.get(row),grade=groups.get(row);
  counts.set(key,(counts.get(key)||0)+1);
  const band=grade==='相对高分段'?'A':LocalPractice.tier(grade)?.code,low=rate<model.threshold;
  let level=low?(band==='A'?1:0):(band==='A'?2:1);
  const invalid=!name||!className||!Number.isFinite(rate)||rate<0||rate>1;
  if(invalid||rate===1)level=-1;
  return {key,name,className,rate,grade,level,invalid};
 });
 for(const p of list)if(counts.get(p.key)>1){p.invalid=true;p.level=-1;}
 return list;
}
const difficulty=q=>['容易','简单','基础'].includes(q.difficulty)?0:['普通','中等'].includes(q.difficulty)?1:['困难','难'].includes(q.difficulty)?2:null;
const family=q=>q.id.split('::')[0];
function rank(rows,target,chosen,recent){
 const excluded=new Set(chosen.filter(Boolean).map(x=>family(x.q)));
 const value=(row,i)=>{
  const d=difficulty(row.q);
  return (row.rankScore||0)-(d===null ? .23 : Math.abs(d-target)*.4)
   -(recent.has(family(row.q)) ? .32 : 0)-i*.012;
 };
 return rows.filter(r=>!excluded.has(family(r.q))).map((r,i)=>({r,score:value(r,i)}))
  .sort((a,b)=>b.score-a.score).map(x=>x.r);
}
function node(tag,label,cls){
 const n=document.createElement(tag);
 if(label!=null)n.textContent=label;
 if(cls)n.className=cls;
 return n;
}
function button(label,action,cls){
 const b=node('button',label,cls);b.type='button';b.onclick=action;return b;
}
function details(label){
 const d=node('details');d.append(node('summary',label));return d;
}
function pictures(host,list){
 for(const src of PracticeAPI.media(list)){
  const img=node('img');img.src=src;img.loading='lazy';img.alt='题图';host.append(img);
 }
}
function questionText(host,stem,imgs){
 const body=node('div',stem,'tier-text');
 if(root.PhysicsMathContent)body.innerHTML=PhysicsMathContent.html(stem||'');
 host.append(body);pictures(host,imgs);
}
function showQuestion(host,row){
 const q=row.q;
 questionText(host,q.stem,q.images);
 const solution=details('答案与解析');
 questionText(solution,[q.answer,q.explanation].filter(Boolean).join('\n')||'暂无答案',q.answerImages);
 host.append(solution);
}
async function open(model,index){
 const question=model.questions[index],people=roster(model,question);
 const subject=model.subjectName,prefix=subject+'_',header=question.q.scoreHeader||'';
 const itemName=header.startsWith(prefix)?header.slice(prefix.length).replace(/[（(][\d.]+分[）)]$/,''):question.q.title;
 const item={batchId:model.batchId,subjectName:subject,itemName,lookupItemName:itemName};
 const workspace=root.AppCore.storage.workspaceId();
 const dialog=node('dialog',null,'tier-dialog'),head=node('div',null,'tier-bar'),body=node('div',null,'tier-body');
 dialog.setAttribute('aria-label','一键分层布置');
 let controller=new AbortController(),writing=false,locked=false,edited=false,ready=false;
 let bank,batch,notes,sources=[],common=null,groups=[];
 const meta=node('span'),status=node('span','正在读取原题和题库…'),feedback=node('span');
 status.role=feedback.role='status';
 const close=button('关闭',()=>dialog.close());
 head.append(node('strong','分层布置 · '+subject+' '+itemName),meta,close);
 const names=details('调整名单'),original=details('查看原题'),settings=details('打印设置'),smart=details('DeepSeek 优化');
 const controls=node('div',null,'tier-tools'),grid=node('div',null,'tier-grid'),shared=node('div');
 const hint=node('div',null,'tier-hint'),info=node('div',null,'tier-info');
 const foot=node('div',null,'tier-bar tier-bottom');
 const mode=node('select');mode.setAttribute('aria-label','导出方式');
 for(const [i,label] of ['按层合卷＋名单','按人合并导出','共同题＋分层题'].entries())mode.add(new Option(label,i));
 const mixed=()=>mode.value==='2';
 const add=button('全部加入精准布置篮',()=>deliver(true));
 const download=button('直接导出 Word',()=>deliver(false),'tier-primary');
 const panel=node('div',null,'precision-settings');
 PhysicsPaperLayout.mountSettings(panel,'tier-');settings.append(panel);
 const key=node('input');key.type='password';key.autocomplete='off';key.placeholder='API Key（可复用会话）';
 key.setAttribute('aria-label','DeepSeek API Key');
 const ai=button('用 DeepSeek 优化',()=>run(true));
 smart.append(node('p','仅点击后发送原题与候选题的图文，可能计费。学生名单和成绩留在本机。'),key,ai);
 const rerun=button('重新本地推荐',()=>run(false));
 const stop=button('停止优化',()=>{controller.abort();busy(false);status.textContent='已停止，保留原有选题';});
 const members=node('div',null,'tier-members');
 names.append(node('p','按当前筛选范围分组。低于 '+Math.round(model.threshold*100)+'% 时，A 档进巩固，其余进基础。达到阈值但未满分时，A 档进提升，其余进巩固。满分默认不选。无等级时参考热力图的学科得分段，80% 以上按 A 档。无得分段时仅看本题。'),members);
 for(const p of people){
  const label=node('label'),select=node('select');
  for(const [i,title] of ['不布置',...levels].entries())select.add(new Option(title,i-1));
  select.value=p.level;select.disabled=p.invalid;
  select.onchange=()=>{p.level=Number(select.value);update();};
  label.append(node('span',[(p.className?p.className+'班':''),p.name,p.grade,p.invalid?'信息缺失或重名':Math.round(p.rate*100)+'%'].filter(Boolean).join(' ')),select);
  members.append(label);
 }
 controls.append(names,original,settings,smart);
 for(const d of controls.children)d.ontoggle=()=>{if(d.open)for(const other of controls.children)if(other!==d)other.open=false;};
 info.append(status,stop);
 body.append(controls,info,shared,grid,hint);
 foot.append(feedback,mode,add,download);
 dialog.append(head,body,foot);document.body.append(dialog);
 dialog.oncancel=e=>{if(writing)e.preventDefault();};
 dialog.onclose=()=>{controller.abort();key.value='';dialog.remove();};
 dialog.showModal();
 function busy(value){
  ready=!value;ai.disabled=rerun.disabled=mode.disabled=value;
  stop.hidden=!value||!groups.length;
  grid.inert=shared.inert=value;
  for(const source of sources)source.input.disabled=value;
  update();
 }
 function update(){
  const count=people.filter(p=>p.level>=0).length,invalid=people.filter(p=>p.invalid).length;
  meta.textContent='当前范围 '+people.length+' 人 · 已选 '+count+' 人'+(invalid?' · 缺分、信息不全或重名 '+invalid+' 人':'');
  for(const [i,g] of groups.entries()){
   const list=people.filter(p=>p.level===i);
   g.label.textContent=levels[i]+' · '+list.length+' 人';
   g.members.textContent=list.map(p=>p.name).join('、')||'暂无学生';
  }
  const selections=groups.filter((g,i)=>people.some(p=>p.level===i)).map(g=>JSON.stringify(picked(g).map(s=>s.row.q.id).sort()));
  hint.textContent=mode.value==='1'?'每人一份，标注班级和姓名，合为一个 Word。':'每组一套，名单和份数放在教师页，学生卷只显示练习编号。';
  if(selections.length>new Set(selections).size)hint.textContent+=' 部分组的选题相同，可换题调整。';
  add.disabled=download.disabled=!count||!ready||!groups.length;
 }
 busy(true);
 function picked(group){return [...(mixed()?[common]:[]),...group.slots].filter(s=>s?.row);}
 function choose(slot,group){
  locked=true;
  const picker=node('dialog',null,'tier-dialog tier-picker'),search=node('input'),list=node('div');
  search.placeholder='输入关键词搜索整个题库';search.type='search';
  const bar=node('div',null,'tier-bar');
  bar.append(node('strong','原题 '+slot.source.no+' · 选题'),search,button('关闭',()=>picker.close()));
  picker.append(bar,list);document.body.append(picker);
  picker.onclose=()=>picker.remove();
  const others=(group?[group]:groups).flatMap(picked).filter(s=>s!==slot).map(s=>s.row);
  const available=rank(slot.source.rows,slot.target,others,slot.source.recent);
  const blocked=new Set(others.map(r=>family(r.q)));
  function refresh(){
   list.replaceChildren();
   const term=text(search.value);
   const rows=term?bank.questions.filter(q=>q.id&&!q.archivedAsDuplicate&&!blocked.has(family(q))&&text(q.stem).includes(term)).map(q=>({q})):available;
   list.append(node('p',term?'本机题库 · 前 30 条匹配，请核对考法':'同考点候选 · 可输入关键词另选'));
   for(const row of rows.filter(r=>r.q.id!==slot.row?.q.id).slice(0,30)){
    const card=node('article');
    card.append(button('选用',()=>{slot.row=row;edited=true;picker.close();draw();},'tier-primary'),node('b',row.q.difficulty||'难度未标'));
    showQuestion(card,row);list.append(card);
   }
   if(!list.querySelector('article'))list.append(node('p','未找到其他候选，请换个关键词。'));
  }
  search.oninput=refresh;refresh();picker.showModal();
 }
 function card(slot,group){
  const box=node('article'),bar=node('div',null,'tier-actions');
  const row=slot.row;
  bar.append(node('b','原题 '+slot.source.no+' · '+(row?.q.difficulty|| (row?'难度未标':'待补题'))),
   button(row?'换题':'选题',()=>choose(slot,group)));
  if(row)bar.append(button('移除',()=>{locked=edited=true;slot.row=null;draw();}));
  box.append(bar);
  if(row){
   if(slot.source.recent.has(family(row.q)))box.append(node('small','近期已布置过 · '));
   if(row.probe)box.append(node('small','语义候选，请核对考法'));
   if(row.matched)box.append(node('small',row.matched));
   showQuestion(box,row);
  }else box.append(node('p','可从本机题库手动补选。'));
  return box;
 }
 function draw(){
  grid.replaceChildren();shared.replaceChildren();feedback.textContent='';
  if(mixed())shared.append(node('strong','共同题 · 各组先做'),card(common,null));
  for(const g of groups){
   const col=node('section'),who=details('');
   who.firstChild.append(g.label);who.append(g.members);
   col.append(who,...g.slots.map(slot=>card(slot,g)));
   grid.append(col);
  }
  update();
 }
 function populate(){
  groups=levels.map((_,i)=>{
   const slots=[],targets=sources.length===1?[[0,0],[0,1],[1,2]][i]:sources.map(()=>i);
   for(const [j,target] of targets.entries()){
    const source=sources[j%sources.length];
    const row=rank(source.rows,target,slots.map(s=>s.row),source.recent)[0];
    slots.push({source,target,row});
   }
   return {slots,label:node('strong'),members:node('p')};
  });
  common=null;syncMode();
 }
 mode.onchange=()=>{locked=true;syncMode();};
 function syncMode(){
  if(mixed()&&!common){
   const used=groups.flatMap(g=>g.slots.map(s=>s.row));
   const choices=sources.map(source=>({target:1,source,row:rank(source.rows,1,used,source.recent)[0]}));
   common=choices.find(c=>c.row&&difficulty(c.row.q)===1)||choices.find(c=>c.row)||choices[0];
  }
  if(mixed()&&common.row&&groups.some(g=>g.slots.some(s=>s.row&&family(s.row.q)===family(common.row.q))))common.row=null;
  draw();
 }
 function assignments(){
  if(mixed()&&!common?.row)throw Error('请先选一道共同题，或改为按层合卷。');
  const rows=[],missing=[];
  for(const [i,g] of groups.entries()){
   const recipients=people.filter(p=>p.level===i);
   if(!recipients.length)continue;
   const slots=picked(g);
   if(!g.slots.some(s=>s.row))throw Error(levels[i]+'组没有题目，请先补题或调整名单。');
   for(const source of sources)if(!slots.some(s=>s.source===source))missing.push(levels[i]+'组原题 '+source.no);
   for(const slot of slots)rows.push({
    workspace,bankId:bank.id,bankName:bank.name,batchId:item.batchId,batchLabel:batch.label,subject,
    groupLabel:levels[i],itemName:sources.length>1?slot.source.no:itemName,question:slot.row.q,people:recipients
   });
  }
  if(!rows.length)throw Error('请先选择学生。');
  if(missing.length&&!confirm(missing.join('、')+' 尚未配题，是否仅布置已选内容？'))return;
  return rows;
 }
 async function deliver(basket){
  locked=true;
  try{
   const rows=assignments();if(!rows)return;
   const P=PrecisionPractice,draft=P.draftFor(rows);
   if(basket){
    const results=P.addMany(rows);
    feedback.textContent=results.some(r=>r.added)?'已加入 '+P.stats(draft).people+' 人':'已在篮中，未重复添加';
    feedback.append(button('查看布置篮',()=>P.open()));
    return;
   }
   writing=true;
   await P.exportWord(mode.value==='1'?'individual':'sets',feedback,{dialog,draft,workspace,lookup:id=>panel.querySelector('#tier-'+id)});
  }catch(e){feedback.textContent=e.message;}
  finally{writing=false;}
 }
 async function run(useAI){
  if(edited&&!confirm('重新推荐会替换手动选题，继续吗？'))return;
  controller.abort();controller=new AbortController();
  const {signal}=controller,refinements=[],results=[],warnings=[];
  busy(true);feedback.textContent='';
  try{
   let cfg;
   if(useAI){
    const saved=await PracticeAPI.sessionConfig(),preset=AiPracticeCore.presets.deepseek;
    cfg={...preset,apiKey:key.value.trim()||(saved.baseUrl===preset.baseUrl?saved.apiKey:'')};
    if(!cfg.apiKey)throw Error('请填写 DeepSeek API Key。');
   }
   const recent=PracticePanel.recentIds(bank.events,{workspace,people:people.filter(p=>p.level>=0)});
   for(const source of sources){
    signal.throwIfAborted();
    status.textContent=(useAI?'DeepSeek 正在优化':'本地检索中')+' · 原题 '+source.no;
    const stem=source.input.value.trim();
    let target=stem===source.query.stem?.trim()?{...source.query}:{...source.query,stem,units:undefined};
    if(useAI||!PracticeMatch.hasTaskEvidence(target)){
     target.images=source.images;
     if(stem||source.images.length||target.units?.some(u=>u.task||u.stem)){
      const units=await PracticeAPI.targetUnits(bank,target,notes,cfg||PracticeAPI.config(),signal,{cacheOnly:!useAI});
      if(units)target.units=units;
     }
    }
    if(!PracticeMatch.hasTaskEvidence(target)){
     warnings.push('原题 '+source.no+' 缺文字或考点，请展开原题补充');
     results.push([]);continue;
    }
    source.recent=recent;
    const options={annotations:notes,recent:source.recent,automatic:!useAI};
    const local=await LocalPractice.recommend(bank.id,bank.questions,target,options,signal);
    const pos=results.push(local.rows)-1;
    if(useAI){
     const pool=await PracticeMatch.rankAsync(bank.id,bank.questions,target,{...options,broad:true},signal);
     signal.throwIfAborted();
     const best=await PracticeAPI.select(bank,target,pool,cfg,signal);
     const ids=new Set(best.map(r=>r.q.id));
     results[pos]=[...best.map((r,i)=>({...r,rankScore:(local.rows[0]?.rankScore||1)+.15-i*.02})),...local.rows.filter(r=>!ids.has(r.q.id))];
     if(!best.length)warnings.push('原题 '+source.no+' 无 AI 优选，保留本地结果');
    }else if(local.refinement){
     refinements.push(local.refinement.then(r=>({pos,...r})).catch(()=>null));
    }
   }
   signal.throwIfAborted();
   sources.forEach((s,i)=>s.rows=results[i]);

   locked=edited=false;populate();busy(false);
   const report=msg=>{
    const empty=sources.filter(s=>!s.rows.length).map(s=>s.no);
    status.textContent=[bank.name,msg,...warnings,empty.length?'原题 '+empty.join('、')+' 暂无匹配，可手动选题':''].filter(Boolean).join(' · ');
   };
   report(useAI?'DeepSeek 已完成':refinements.length?'本地初选完成，BGE 正在排序':'本地推荐完成');
   if(!refinements.length)return;
   const refined=await Promise.all(refinements);
   signal.throwIfAborted();
   for(const r of refined)if(r)sources[r.pos].rows=r.rows;
   const applied=refined.some(r=>r?.stats.semantic);
   if(!locked&&applied)populate();
   report(!applied?'已保留本地初选':locked?'已保留当前选题，换题可看语义排序':'BGE 语义排序完成');
  }catch(e){
   if(!signal.aborted){status.textContent=e.message+(groups.length?' 已保留现有选题。':'');busy(false);}
  }
 }
 try{
  const {signal}=controller;
  const result=await PracticePanel.examQueries(item,()=>!signal.aborted);
  signal.throwIfAborted();batch=result.batch;
  if(result.queries.length>1)original.append(node('p','合并计分，只能确定总得分。以下各题分别推荐，不推断具体错题。'));
  for(const query of result.queries){
   const no=query.sourceNo||itemName,input=node('textarea');
   input.rows=3;input.value=query.stem||'';input.placeholder='可粘贴原题文字后重新本地推荐';input.setAttribute('aria-label','原题 '+no);
   const images=await query.loadImages().catch(()=>{
    original.append(node('p','原题 '+no+' 的切图读取失败，可补充题干文字。'));return [];
   });
   signal.throwIfAborted();
   original.append(node('strong','原题 '+no),input);pictures(original,images);
   sources.push({query,no,input,images,rows:[],recent:new Set()});
  }
  original.append(rerun);
  if(sources.length>1)original.firstChild.textContent='查看原题（'+sources.length+' 题合计）';
  if(sources.some(s=>!s.input.value.trim()))original.open=true;
  bank=await PhysicsBankWorkspace.readForPractice();
  if(!bank.questions.length)throw Error('本机题库暂无题目，请先在题库中导入。');
  notes=await PracticeAPI.profiles(bank).catch(()=>new Map());
  signal.throwIfAborted();
  grid.addEventListener('toggle',e=>{if(e.target.open)locked=true;},true);
  await run(false);
 }catch(e){if(dialog.open)status.textContent=e.message;}
}
root.TierPractice={open,roster};
})(window);
