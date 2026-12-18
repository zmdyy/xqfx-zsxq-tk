/* A figure is a closed set of physical inputs, never generated markup or code.
   The student view, answer view and text are projections of the same inputs. */
(function(root){
'use strict';
const field=(label,values,unit='')=>({label,values,unit});
const pulls={
 force:field('拉力',[12,6,8,10,15,18,20,24,30],'N'),
 direction:field('运动方向',['右','左'])
};
const resistors={
 volts:field('电源电压',[6,3,4.5,9,12],'V'),
 r1:field('电阻 R₁',[10,5,15,20,25,30],'Ω'),
 r2:field('电阻 R₂',[20,5,10,15,25,30],'Ω')
};
const types={
 reflection:{group:'光学',name:'平面镜反射',step:'把光线与镜面的夹角换算成入射角，再应用反射定律',fields:{angle:field('光线与镜面夹角',[40,20,25,30,35,45,50,55,60,65,70],'°'),side:field('入射位置',['左','右'])}},
 lens:{group:'光学',name:'凸透镜成像',step:'比较物距与一倍、二倍焦距，判断实像的大小',fields:{f:field('焦距',[10,6,8,12,14,16,18,20],'cm'),ratio:field('物距与焦距之比',[1.5,2,3],'倍')}},
 friction:{group:'力学',name:'二力平衡',step:'根据匀速直线运动推断滑动摩擦力的大小和方向',fields:pulls},
 work:{group:'力学',name:'拉力做功',step:'确定沿拉力方向的距离，再计算拉力做的功',fields:{...pulls,distance:field('移动距离',[4,2,3,5,6,8,10],'m')}},
 motion:{group:'力学',name:'路程与时间图像',step:'从图中读出后半段的路程增量和时间间隔，计算速度',fields:{seconds:field('每段用时',[4,2,3,5,6],'s'),first:field('前一段速度',[2,1,3,4,5],'m/s'),last:field('后一段速度',[4,1,2,3,5],'m/s')}},
 series:{group:'电学',name:'串联分压',step:'识别电压表测量的电阻，再用串联电路规律求电压',fields:resistors},
 parallel:{group:'电学',name:'并联分流',step:'识别电流表测量的支路，再用欧姆定律求支路电流',fields:resistors}
};
function validate(raw){
 if(!raw||typeof raw.kind!=='string'||!Object.hasOwn(types,raw.kind))throw Error('暂不支持这种物理配图');
 const fields=types[raw.kind].fields,s={kind:raw.kind};
 for(const [key,f] of Object.entries(fields)){
  if(!f.values.includes(raw[key]))throw Error(f.label+'取值无效，可选 '+f.values.join('、'));
  s[key]=raw[key];
 }
 if(Object.keys(raw).length!==Object.keys(s).length)throw Error('配图含多余参数，请仅提供指定字段');
 return s;
}
function defaults(kind){
 return {kind,...Object.fromEntries(Object.entries(types[kind].fields).map(([k,f])=>[k,f.values[0]]))};
}
function catalog(){
 return Object.entries(types).map(([kind,t])=>({kind,step:t.step,fields:Object.fromEntries(Object.entries(t.fields).map(([k,f])=>[k,[f.label+f.unit,...f.values]]))}));
}
function build(raw){
 const s=validate(raw),{kind,angle,side,f,ratio,force,direction,distance,seconds,first,last,volts,r1,r2}=s;
 let type='计算题',stem,answer,explanation,description;
 switch(kind){
 case 'reflection':
  type='填空题';
  stem='如图，一束光从'+side+'上方射向水平平面镜上的 O 点，入射光线与镜面的夹角为 '+angle+'°。反射角是多少度？';
  description='镜面水平，入射光线由'+side+'上方指向 O，标出的 '+angle+'° 在入射光线与镜面之间。';
  answer=(90-angle)+'°';
  explanation='过 O 点作垂直于镜面的法线。入射角为 90° − '+angle+'° = '+answer+'。根据光的反射定律，反射角也为 '+answer+'。';
  break;
 case 'lens':{
  type='填空题';
  const size=ratio===2?'等大':ratio<2?'放大':'缩小';
  stem='如图，凸透镜的焦距为 '+f+' cm，物体 AB 放在透镜左侧距光心 '+(ratio*f)+' cm 处。移动光屏得到清晰的像，像与物体相比是放大、等大还是缩小？';
  description='物体 AB 直立，A 在主光轴上方，B 位于轴上。光心为 O，两侧标出 F 和 2F。';
  answer=size;
  explanation='二倍焦距为 '+(2*f)+' cm，物距为 '+(f*ratio)+' cm，'+(ratio===2?'等于二倍焦距':ratio<2?'在一倍焦距与二倍焦距之间':'大于二倍焦距')+'。用平行于主光轴和通过光心的两条特殊光线作图，可知成倒立、'+size+'的实像。';
  break;}
 case 'work':
 case 'friction':{
  const opposite=direction==='右'?'左':'右';
  stem='如图，木箱在水平地面上只受重力、支持力、水平拉力和滑动摩擦力，在 '+force+' N 的水平拉力作用下向'+direction+'做匀速直线运动。';
  description='水平地面上有一个木箱，拉力 F 水平向'+direction+'，大小为 '+force+' N。'+(kind==='work'?'另有同向的位移箭头，标注 '+distance+' m。':'');
  if(kind==='work'){
   stem+='木箱移动了 '+distance+' m，求拉力做的功。';
   answer=force*distance+' J';
   explanation='位移沿拉力方向，拉力做功 W = Fs = '+force+' N × '+distance+' m = '+answer+'。';
  }else{
   type='填空题';
   stem+='求木箱所受滑动摩擦力的大小和方向。';
   answer=force+' N；水平向'+opposite;
   explanation='木箱做匀速直线运动，水平方向受力平衡。滑动摩擦力与拉力大小相等、方向相反，所以大小为 '+force+' N，方向水平向'+opposite+'。';
  }
  break;}
 case 'motion':
  stem='如图为小车沿直线运动的路程与时间图像。求小车从第 '+seconds+' s 末到第 '+seconds*2+' s 末的平均速度。';
  description='横轴 t/s，纵轴 s/m。图线依次连接 (0,0)、('+seconds+','+seconds*first+')、('+seconds*2+','+seconds*(last+first)+')。';
  answer=last+' m/s';
  explanation='这段时间内小车通过的路程为 '+seconds*(last+first)+' m − '+seconds*first+' m = '+seconds*last+' m，用时 '+seconds+' s，平均速度为 '+seconds*last+' m ÷ '+seconds+' s = '+answer+'。';
  break;
 case 'series':
 case 'parallel':{
  const series=kind==='series',n=series?volts*r2:volts,d=series?r1+r2:r1,unit=series?' V':' A';
  const rounded=Math.round(100*n/d)/100,approx=Math.abs(rounded*d-n)>1e-8;
  stem='如图，电源电压恒为 '+volts+' V，R₁ = '+r1+' Ω，R₂ = '+r2+' Ω，电表均为理想电表。求图中'+(series?'电压':'电流')+'表的示数。'+(approx?'（结果保留两位小数）':'');
  description=series?'电源正极经 R₁ 到节点 B，经 R₂ 回到负极。电压表两端分别接 B 和电源负极。':'电源正极处分出两条路径，一条依次经过电流表和 R₁，另一条经过 R₂，汇合后回到负极。';
  answer=(approx?rounded.toFixed(2):rounded)+unit;
  explanation=(series?'两电阻串联，电压表并联在 R₂ 两端。U₂ = U × R₂ / (R₁ + R₂) = '+volts+' V × '+r2+' Ω / ('+r1+' Ω + '+r2+' Ω)':'两电阻并联，电流表只测通过 R₁ 的电流。I₁ = U / R₁ = '+volts+' V / '+r1+' Ω')+(approx?' ≈ ':' = ')+answer+'。';
  break;}
 }
 return {spec:s,type,stem,answer,explanation,description,step:types[kind].step};
}
function render(raw,solution=false){
 const s=validate(raw),canvas=document.createElement('canvas');
 canvas.width=1440;canvas.height=720;
 const c=canvas.getContext('2d');
 if(!c)throw Error('浏览器未启用画布，无法绘制配图');
 c.scale(3,3);c.fillStyle='white';c.fillRect(0,0,480,240);
 const ink='#152332',accent='#075e94',soft='#647585',pi=Math.PI;
 c.lineJoin='round';c.lineCap='round';
 function line(x,y,X,Y,color=ink,width=2,dash=[]){
  c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke();c.setLineDash([]);
 }
 function text(value,x,y,size=18,color=ink){
  c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;
  c.font='500 '+size+'px "Arial","Microsoft YaHei","Noto Sans CJK SC",sans-serif';c.fillText(value,x,y);
 }
 function circle(x,y,r=3,color=ink,fill=true){
  c.beginPath();c.arc(x,y,r,0,2*pi);c.fillStyle=fill?color:'white';c.fill();c.strokeStyle=color;c.lineWidth=fill?1:2;c.stroke();
 }
 function arrow(x,y,X,Y,color=ink,at=1,len=11){
  line(x,y,X,Y,color,2.2);
  const a=Math.atan2(Y-y,X-x),u=x+(X-x)*at,v=y+(Y-y)*at;
  c.save();c.translate(u,v);c.rotate(a);c.fillStyle=color;c.beginPath();c.moveTo(0,0);c.lineTo(-len,-len*.4);c.lineTo(-len,len*.4);c.closePath();c.fill();c.restore();
 }
 function surface(y,from,to){
  line(from,y,to,y,ink,2.6);
  for(let i=from+11;i<to;i+=12)line(i,y,i-9,y+10,ink,1.3);
 }
 function arc(x,y,r,a,b,color){
  c.beginPath();c.arc(x,y,r,a,b);c.strokeStyle=color;c.lineWidth=1.6;c.stroke();
 }
 function rect(x,y,w,h){
  c.lineWidth=2;c.fillStyle='white';c.fillRect(x,y,w,h);c.strokeStyle=ink;c.strokeRect(x,y,w,h);
 }
 switch(s.kind){
 case 'reflection':{
  const a=s.angle*pi/180,k=s.side==='左'?-1:1,x=240,y=199,L=191;
  const u=L*Math.cos(a),v=L*Math.sin(a);
  surface(y,25,455);text('O',x,226);
  arrow(x+k*u,y-v,x,y,ink,.43,14);
  arc(x,y,54,k<0?pi:2*pi-a,k<0?pi+a:2*pi,ink);
  text(s.angle+'°',x+k*112*Math.cos(a/2),y-112*Math.sin(a/2),17);
  if(solution){
   line(x,y,x,12,soft,1.7,[7,5]);text('N',x-k*14,16,16);
   line(x+k*11,y,x+k*11,y-11,soft,1.4);line(x+k*11,y-11,x,y-11,soft,1.4);
   arrow(x,y,x-k*u,y-v,accent,.73,14);
   arc(x,y,57,k<0?1.5*pi:pi+a,k<0?2*pi-a:1.5*pi,accent);
   const b=(pi/2-a)/2;
   text((90-s.angle)+'°',x-k*132*Math.sin(b),y-132*Math.cos(b),16,accent);
  }
  circle(x,y);break;}
 case 'lens':{
  const x=240,y=120,f=64,u=f*s.ratio,v=f*s.ratio/(s.ratio-1),h=42;
  line(12,y,468,y,soft,1.5);text('f = '+s.f+' cm',387,27,16);
  line(x,13,x,227);for(const k of [-1,1]){
   for(const j of [-1,1])line(x,y+k*107,x+j*9,y+k*94);
   for(const n of [1,2]){
    const X=x+k*f*n;circle(X,y,2);
    const coincident=n===2&&s.ratio===2&&(k<0||solution);
    text(coincident?(k<0?'B (2F)':'B′ (2F)'):n===1?'F':'2F',X,y-17*k,15);
   }
  }
  text('O',x-13,y+15,15);
  arrow(x-u,y,x-u,y-h,ink);text('A',x-u-12,y-h-10,16);if(s.ratio!==2)text('B',x-u,y+16,16);
  if(solution){
   const X=x+v,Y=y+h*v/u;
   arrow(x-u,y-h,x,y-h,accent,.58);
   arrow(x,y-h,X,Y,accent,.79);
   arrow(x-u,y-h,X,Y,accent,(u+v*.62)/(u+v));
   arrow(X,y,X,Y,ink);text('A′',X+16,Y+9,16);if(s.ratio!==2)text('B′',X,y-16,16);
  }
  break;}
 case 'work':
 case 'friction':{
  const k=s.direction==='右'?1:-1,x=240,y=122;
  surface(156,35,445);rect(x-59,y-34,118,68);
  arrow(x,y,x+147*k,y);text('F = '+s.force+' N',x+112*k,y-21);
  if(solution&&s.kind==='friction'){
   arrow(x,y,x-147*k,y,accent);text('f = '+s.force+' N',x-112*k,y-21,17,accent);
   arrow(x,y,x,31,accent);text('F',x+17,35,19,accent);text('N',x+28,42,12,accent);
   arrow(x,y,x,213,accent);text('G',x+22,204,18,accent);
   text('受力示意图',78,38,15,soft);
  }
  if(s.kind==='work'){
   arrow(x-105*k,54,x+105*k,54,soft);
   text('s = '+s.distance+' m',x,31,18,soft);
   if(solution)text('W = '+s.force*s.distance+' J',x,204,19,accent);
  }
  circle(x,y);break;}
 case 'motion':{
  const x=73,y=199,h=158,w=330,p=x+w/2,t=s.seconds,H=h*s.first/(s.first+s.last);
  arrow(x,y,x+w+42,y);arrow(x,y,x,11);text('t/s',449,219);text('s/m',42,18);text('0',58,215);
  for(const [X,Y,a,b] of [[p,y-H,t,t*s.first],[x+w,y-h,t*2,t*(s.first+s.last)]]){
   line(x,Y,X,Y,soft,1.3,[5,4]);line(X,y,X,Y,soft,1.3,[5,4]);
   text(a,X,y+20,16);text(b,51,Y,16);circle(X,Y);
  }
  line(x,y,p,y-H,ink,2.6);line(p,y-H,x+w,y-h,solution?accent:ink,2.6);
  if(solution){
   line(p,y-H,x+w,y-H,accent,2,[5,4]);line(x+w,y-H,x+w,y-h,accent,2,[5,4]);
   text('Δt = '+t+' s',p+w/4,y-H+14,15,accent);text('Δs',426,y-(H+h)/2,15,accent);
  }
  break;}
 case 'series':
 case 'parallel':{
  const L=52,R=428,y=114;
  line(L,39,231,39);line(249,39,R,39);
  line(231,21,231,57,ink,1.8);line(249,30,249,48,ink,4);
  text('+',213,22,19);text('−',267,22,19);text(s.volts+' V',240,72,16);
  function resistor(x,y,index){
   rect(x-37,y-12,74,24);text('R'+index,x,y,17);
   text((index==='₁'?s.r1:s.r2)+' Ω',x,y-26,15);
  }
  function meter(x,y,label){
   circle(x,y,21,ink,false);text(label,x,y,22);
  }
  if(s.kind==='series'){
   line(L,39,L,y);line(R,39,R,y);line(L,y,R,y);
   resistor(130,y,'₁');resistor(335,y,'₂');text('B',256,100,15);
   for(const x of [242,R]){line(x,y,x,193);circle(x,y);}
   line(242,193,R,193);meter(335,193,'V');
   if(solution){
    arrow(335,143,259,143,accent);arrow(335,143,411,143,accent);
    text('U₂ = '+build(s).answer,139,193,18,accent);arrow(61,y,87,y,accent);
   }
  }else{
   line(L,39,L,193);line(R,39,R,193);line(L,y,R,y);line(L,193,R,193);
   circle(L,y);circle(R,y);meter(145,y,'A');resistor(286,y,'₁');resistor(286,193,'₂');
   if(solution){
    arrow(61,y,108,y,accent);arrow(176,y,230,y,accent);arrow(337,y,409,y,accent);
    text('I₁ = '+build(s).answer,145,157,17,accent);
   }
  }
  break;}
 }
 const data=canvas.toDataURL('image/png');
 if(!data.startsWith('data:image/png;base64,'))throw Error('配图导出失败');
 return {data,displayWidth:390};
}
function create(raw){
 const q=build(raw);
 return {...q,images:[render(q.spec)],answerImages:[render(q.spec,true)]};
}
const api={types,defaults,catalog,validate,build,create};
root.PhysicsFigures=api;
if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
