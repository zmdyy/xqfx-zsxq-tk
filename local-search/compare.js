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
['一个物体浸没在水中，排开水的体积为200立方厘米，下表面距水面0.5米，求物体下表面受到水的压强。','取 g=10 N/kg，p=ρgh=5000 Pa。']]],
['音乐公路上有一排等间距的凹槽。汽车驶过时因车轮上下____而发出声音；车速越快，音调越____。若凹槽间距为0.05 m，车速为10 m/s，声音的频率为____Hz。',[
['拨动伸出桌面的钢尺，钢尺振动越快，声音的音调越____。','频率越高，音调越高。'],
['齿轮有40个齿，每秒转5圈。每个齿使接触它的纸片振动一次，纸片发出声音的频率为多少赫兹？','每秒振动 40×5=200 次，频率为 200 Hz。'],
['说话时用手轻触喉咙会感到颤动。人说话的声音是声带的____产生的。','振动。'],
['公路旁安装隔音板，这是在哪个环节减弱噪声？','在传播过程中减弱噪声。']]],
['厨房中的瓶装液化石油气用什么方法使气体液化？在冰上撒盐如何改变冰的熔点？冰箱冷冻室里的白霜是水蒸气发生了哪种物态变化？',[
['钢瓶中储存的液化石油气，是通过什么方式变为液态的？','在适当温度下压缩体积。'],
['冬天在路面积雪上撒盐，目的是改变雪的什么性质？','降低熔点，使冰雪更易熔化。'],
['冬季窗玻璃上的冰花，是水蒸气发生了哪种物态变化？','水蒸气直接变成冰，属于凝华。'],
['厨房中的水沸腾时，持续加热，水的温度如何变化？','气压不变时，水沸腾过程中温度保持不变。']]]
];
const difficulties=[['容易','普通','普通','容易'],['普通','困难','容易','普通'],['普通','普通','普通'],['普通','困难','容易','容易'],['普通','困难','容易','容易']];
const sampleBank=examples.flatMap(([,questions],i)=>questions.map(([stem,answer],j)=>({id:'sample-'+i+'-'+j,stem,answer,difficulty:difficulties[i][j]})));
const byId=id=>document.getElementById(id);
const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el};
function syncBasket(){
 for(const button of document.querySelectorAll('[data-add-question]')){
  const ids=PracticeBasket.selected(button.dataset.bank);
  button.disabled=PracticeBasket.blocked(ids,button.dataset.addQuestion);
  button.textContent=!button.disabled?'＋ 加入试题篮':ids.includes(button.dataset.addQuestion)?'已加入':'整题或小问已加入';
 }
}
window.addEventListener('storage',syncBasket);
function render(side,rows,time,bank){
 const host=byId(side);host.replaceChildren();
 byId(side+'Time').textContent=Math.round(time)+' ms';
 if(!rows.length)host.append(node('p','暂无合适题目'));
 rows.slice(0,3).forEach(({q,reason,matched,transfer,probe},i)=>{
  const card=node('article','');
  card.append(node('b',[String(i+1).padStart(2,'0'),q.difficulty,matched,probe?'语义相近 · 请核对考法':reason?(transfer?'迁移 · ':'')+reason:'文字与考点匹配'].filter(Boolean).join('  /  ')),node('p',PracticeMatch.clean(q.stem)));
  for(const m of q.images||[]){
   const src=m.data||m.src||'';
   if(/^data:image\//.test(src)){const img=document.createElement('img');img.src=src;img.alt='题图';card.append(img);}
  }
  if(q.answer||q.explanation){
   const detail=node('details','');detail.append(node('summary','答案与解析'),node('div',[q.answer,q.explanation].filter(Boolean).join('\n')));card.append(detail);
  }
  if(byId('bank').value==='own'){
   const button=node('button','＋ 加入试题篮');
   button.dataset.bank=bank.id||'';button.dataset.addQuestion=q.id;
   button.onclick=()=>{
    try{PracticeBasket.add(bank.id,q.id);syncBasket();}
    catch(e){statusLine.textContent='加入失败，请检查浏览器存储权限。';}
   };
   card.append(button);
  }
  host.append(card);
 });
 syncBasket();
}
const statusLine=byId('status'),stem=byId('stem'),group=byId('group');
let controller;
async function compare(){
 controller?.abort();controller=new AbortController();
 const signal=controller.signal,tier=LocalPractice.tier(group.value),query={stem:stem.value.trim()};
 byId('basket').hidden=true;
 byId('before').replaceChildren();byId('after').replaceChildren();
 byId('beforeTime').textContent=byId('afterTime').textContent='';
 byId('label').textContent='本地推荐'+(tier?' · '+tier.difficulty+'题优先':' · 不限难度');
 if(!PracticeMatch.hasTaskEvidence(query)){statusLine.textContent='请先输入原题文字。';return;}
 statusLine.textContent='正在读取题库…';
 try{
  const bank=byId('bank').value==='own'?await PhysicsBankWorkspace.readForPractice():{id:'demo',name:'示例题库',questions:sampleBank};
  signal.throwIfAborted();
  if(!bank.questions.length){statusLine.textContent='本浏览器暂无可用题目。请切换到示例题库，或先在题库页导入题目。';return;}
  if(byId('bank').value==='own'){
   byId('basket').href='../question-bank/index.html?workspace='+encodeURIComponent(bank.id||'legacy-archive');
   byId('basket').hidden=false;
  }
  const start=performance.now();
  const prev=await PracticeMatch.rankAsync('baseline:'+bank.id,bank.questions,query,{legacy:true},signal);
  signal.throwIfAborted();render('before',prev,performance.now()-start,bank);
  const initial=await LocalPractice.recommend(bank.id,bank.questions,query,{automatic:true,group:group.value},signal,({stage,done,total})=>{
   statusLine.textContent=({model:'加载本地语义模型，首次约 35 MB…',semantic:'比较题意 '+done+' / '+total,index:'建立索引 '+done+' / '+total})[stage]||'正在匹配考法…';
  });
  if(!signal.aborted&&initial.rows.length)render('after',initial.rows,initial.stats.ms,bank);
  const {rows,stats}=initial.refinement?await initial.refinement:initial;
  signal.throwIfAborted();
  if(!byId('after').querySelector('details[open]'))render('after',rows,stats.ms,bank);
  statusLine.textContent=bank.name+' · 共 '+stats.total+' 道 · 新版详细匹配 '+stats.scanned+' 道'+(stats.fallback?' · 语义模型未加载，已保留初选结果':stats.semantic?' · BGE 已参与排序':'');
 }catch(e){if(!signal.aborted)statusLine.textContent=e.message;}
}
function choose(index){
 for(const btn of document.querySelectorAll('#samples button'))btn.setAttribute('aria-pressed',String(Number(btn.dataset.index)===index));
 stem.value=examples[index][0];compare();
}
for(const [i,text]of ['串联电路','凸透镜成像','浮力计算','音乐公路','厨房物态变化'].entries()){
 const btn=node('button',text);btn.dataset.index=i;btn.onclick=()=>choose(i);byId('samples').append(btn);
}
stem.oninput=()=>{controller?.abort();for(const btn of document.querySelectorAll('#samples button'))btn.setAttribute('aria-pressed','false');statusLine.textContent='题干已修改，点击「对比推荐」更新结果。';};
byId('compare').onclick=byId('bank').onchange=compare;
group.onchange=compare;
const params=new URLSearchParams(location.search);
if(['A','B','C'].includes(params.get('group')))group.value=params.get('group');
choose(({sound:3,phase:4})[params.get('example')]??1);
