'use strict';
const examples=[
['甲、乙两个电阻串联，电源电压为6 V，电阻分别为2 Ω和4 Ω，求电路中的电流。',[
['两根电热丝串联，电源电压12 V，电阻分别为4 Ω和8 Ω，求电路中的电流。','I=U/(R1+R2)=1A。'],
['阻值为4 Ω、8 Ω的定值电阻首尾相接，接在12 V电源两端。此时电流表的示数是多少？','先求总电阻，R=4 Ω+8 Ω=12 Ω，由欧姆定律得1A。'],
['甲、乙两个电阻串联，电源电压为6 V，电阻分别为2 Ω和4 Ω，求甲电阻两端的电压。','U1=IR1=2 V。'],
['电源电压12 V，电路总电阻为6 Ω，求电路中的电流。','I=U/R=2 A。']]],
['在探究凸透镜成像规律的实验中，将蜡烛从二倍焦距以外向焦点靠近，光屏应向哪个方向移动才能重新得到清晰的像？',[
['在凸透镜成像实验中，保持凸透镜不动，让烛焰靠近透镜且物距大于焦距，要再次成清晰的像，光屏应如何移动？','光屏远离透镜。'],
['投影仪的镜头位置固定，若把投影片稍稍移向镜头，想在幕布上再次看清画面，幕布该往哪边移？','物距减小，像距增大，幕布远离镜头。'],
['在探究凸透镜成像规律的实验中，将蜡烛放在二倍焦距以外，光屏上得到清晰的像，该像的性质是什么？','倒立缩小的实像。'],
['在探究凸透镜成像规律的实验中，将蜡烛从二倍焦距以外向焦点靠近，光屏上清晰的像的大小如何变化？','变大。']]],
['一物体浸没在水中，排开水的体积为200立方厘米，求物体受到的浮力。',[
['实心金属块完全浸入水中，体积为100立方厘米。求水对该金属块的浮力。','取 g=10 N/kg，根据阿基米德原理，F浮=ρ水gV排=1 N。'],
['一物体浸没在水中，弹簧测力计示数为2N，空气中示数为5N，求物体受到的浮力。','F浮=G-F示=3N。'],
['一个物体浸没在水中，排开水的体积为200立方厘米，下表面距水面0.5米，求物体下表面受到水的压强。','取 g=10 N/kg，p=ρgh=5000 Pa。']]]
];
const sampleBank=examples.flatMap(([,questions],i)=>questions.map(([stem,answer],j)=>({id:'sample-'+i+'-'+j,stem,answer})));
const byId=id=>document.getElementById(id);
const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el};
function render(side,rows,time){
 const host=byId(side);host.replaceChildren();
 byId(side+'Time').textContent=Math.round(time)+' ms';
 if(!rows.length)host.append(node('p','暂无合适题目'));
 rows.slice(0,3).forEach(({q,reason,matched,transfer},i)=>{
  const card=node('article','');
  card.append(node('b',[String(i+1).padStart(2,'0'),matched,reason?(transfer?'迁移 · ':'')+reason:'文字与考点匹配'].filter(Boolean).join('  /  ')),node('p',PracticeMatch.clean(q.stem)));
  for(const m of q.images||[]){
   const src=m.data||m.src||'';
   if(/^data:image\//.test(src)){const img=document.createElement('img');img.src=src;img.alt='题图';card.append(img);}
  }
  if(q.answer||q.explanation){
   const detail=node('details','');detail.append(node('summary','答案与解析'),node('div',[q.answer,q.explanation].filter(Boolean).join('\n')));card.append(detail);
  }
  host.append(card);
 });
}
const statusLine=byId('status'),stem=byId('stem'),mode=byId('mode');
let controller;
async function compare(){
 controller?.abort();controller=new AbortController();
 const signal=controller.signal,semantic=mode.value==='semantic',query={stem:stem.value.trim()};
 byId('before').replaceChildren();byId('after').replaceChildren();
 byId('beforeTime').textContent=byId('afterTime').textContent='';
 byId('label').textContent=mode.selectedOptions[0].textContent;
 if(!PracticeMatch.hasTaskEvidence(query)){statusLine.textContent='请先输入原题文字。';return;}
 statusLine.textContent='正在读取题库…';
 try{
  const bank=byId('bank').value==='own'?await PhysicsBankWorkspace.readForPractice():{id:'demo',name:'示例题库',questions:sampleBank};
  signal.throwIfAborted();
  if(!bank.questions.length){statusLine.textContent='本浏览器暂无可用题目。请切换到示例题库，或先在题库页导入题目。';return;}
  const start=performance.now();
  const prev=await PracticeMatch.rankAsync('baseline:'+bank.id,bank.questions,query,{},signal);
  signal.throwIfAborted();render('before',prev,performance.now()-start);
  const {rows,stats}=await LocalPractice.recommend(bank.id,bank.questions,query,{semantic},signal,({stage,done,total})=>{
   statusLine.textContent=({model:'加载本地语义模型，首次约 35 MB…',semantic:'比较题意 '+done+' / '+total,index:'建立索引 '+done+' / '+total})[stage]||'正在匹配考法…';
  });
  signal.throwIfAborted();render('after',rows,stats.ms);
  if(stats.fallback)byId('label').textContent='本地快速';
  statusLine.textContent=bank.name+' · 共 '+stats.total+' 道 · 新版详细匹配 '+stats.scanned+' 道'+(stats.fallback?' · 模型未加载，已用快速推荐':stats.semantic?' · BGE 已参与排序':'');
 }catch(e){if(!signal.aborted)statusLine.textContent=e.message;}
}
function choose(index){
 for(const btn of document.querySelectorAll('#samples button'))btn.setAttribute('aria-pressed',String(Number(btn.dataset.index)===index));
 stem.value=examples[index][0];compare();
}
for(const [i,text]of ['串联电路','凸透镜成像','浮力计算'].entries()){
 const btn=node('button',text);btn.dataset.index=i;btn.onclick=()=>choose(i);byId('samples').append(btn);
}
stem.oninput=()=>{controller?.abort();for(const btn of document.querySelectorAll('#samples button'))btn.setAttribute('aria-pressed','false');statusLine.textContent='题干已修改，点击「对比推荐」更新结果。';};
byId('compare').onclick=byId('bank').onchange=compare;
mode.onchange=()=>{byId('note').textContent=mode.value==='semantic'?'首次加载约 35 MB，无需 API Key':'仅在本机运行，无需 API Key';compare();};
choose(1);
