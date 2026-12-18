const assert=require('node:assert/strict');
const V=require('../ai-practice-variant.js');
const step='由两次量筒示数的差确定物体体积';
const ctx={packet:{focus:{itemName:'23'},original:{stem:'量筒水面从40 mL升到60 mL，金属块质量54 g，求密度。'},practiceIntent:{goal:'排水法测密度',requiredStep:step}},
 targets:{parts:[{conceptId:'density'}],conceptIds:['density']},originals:[{label:'历史原题 1',data:'old'},{label:'当前原题区域 1',data:'exam'}],bank:[]};
const {input,images}=V.bodyFor(ctx);
assert.equal(input.requiredStep,step);
assert.deepEqual(images.map(x=>x.data),['exam']);
assert.throws(()=>V.bodyFor({...ctx,originals:[],packet:{...ctx.packet,original:{stem:''}}}),/缺少/);
assert.equal(V.needsMore({items:[{}],minutes:4,unmetNeeds:[]}),false);
assert.equal(V.needsMore({items:[{}],minutes:10,unmetNeeds:[step]}),false);
assert.equal(V.needsMore({items:[{}],minutes:4,unmetNeeds:[step]}),true);
const d={status:'ok',type:'计算题',conceptId:'density',difficulty:'普通',needsFigure:false,options:[],requiredStep:step,preserved:'排水法测量体积',
 changed:'调整液面读数和物体质量',stem:'把质量为81 g的实心金属块完全浸没在量筒中的水里，液面由30 mL升至60 mL。求金属块密度。',
 minutes:3,answer:'2.7 g/cm³',explanation:'体积为30 cm³，密度为81 g除以30 cm³。'};
assert.equal(V.checkDraft(d,input).stem,d.stem);
for(const patch of [{stem:input.original},{stem:'如图所示，求密度。'},{needsFigure:true},{minutes:11},{conceptId:'unknown'},{answer:'2.7'},{type:'选择题',options:['1','1','2','3'],answer:'A'}]){
 assert.throws(()=>V.checkDraft({...d,...patch},input));
}
const check={wellPosed:true,requiresStep:true,appropriate:true,inScope:true,minutes:4,answer:'2.7g/cm³',basis:'排开30 mL，质量除以体积'};
V.checkSolution(check,d,input);
for(const patch of [{requiresStep:false},{wellPosed:false},{answer:'2.7 kg/m³'},{answer:'1.35 g/cm³'},{inScope:false},{minutes:11}]){
 assert.throws(()=>V.checkSolution({...check,...patch},d,input));
}
console.log('PASS exam-only input, density reasoning, figure/duplicate/answer guards and time limits');

// Exhaust the exact parameter sets offered by both the model and trial page.
const F=require('../physics-figures.js');
let n=0;
for(const {kind,fields} of F.catalog()){
 const specs=Object.entries(fields).reduce((rows,[key,[, ...values]])=>
  rows.flatMap(row=>values.map(v=>({...row,[key]:v}))),[{kind}]);
 for(const spec of specs){
  n++;
  const {answer,stem,description,explanation}=F.build(spec);
  assert(stem&&description&&explanation&&!/NaN|Infinity|undefined/.test([stem,answer,description,explanation].join(' ')));
  if(kind==='reflection')assert.equal(answer,(90-spec.angle)+'°');
  if(kind==='lens')assert.equal(answer,spec.ratio===2?'等大':spec.ratio<2?'放大':'缩小');
  if(kind==='friction')assert.equal(answer,spec.force+' N；水平向'+(spec.direction==='左'?'右':'左'));
  if(kind==='motion')assert.equal(answer,spec.last+' m/s');
  if(kind==='work')assert.equal(answer,spec.force*spec.distance+' J');
  if(kind==='series')assert(Math.abs(parseFloat(answer)-spec.volts/(spec.r1+spec.r2)*spec.r2)<=0.005001);
  if(kind==='parallel')assert(Math.abs(parseFloat(answer)-spec.volts/spec.r1)<=0.005001);
 }
}
for(const spec of [null,{kind:'__proto__'},{kind:'unknown'},{...F.defaults('series'),r1:0},
 {...F.defaults('work'),distance:-8},{...F.defaults('reflection'),angle:'40'},
 {...F.defaults('motion'),extra:1},{...F.defaults('lens'),ratio:1},{kind:'parallel'}]){
 assert.throws(()=>F.build(spec));
}
assert.equal(V.bodyFor({...ctx,mode:'figure'}).input.requireFigure,true);
assert.equal(V.bodyFor({...ctx,mode:'auto'}).input.requireFigure,false);
console.log('PASS '+n+' physical parameter combinations and invalid input guards');
const parse=V.parseVariant;
assert.deepEqual(parse('以下是结果：\n```json\n{"status":"ok","reason":"甲\n乙","list":[1,2,],}\n```'),{status:'ok',reason:'甲\n乙',list:[1,2]});
assert.deepEqual(parse('{"reason":"包含 } 和 ,] 或 \\"引号\\" 的字符串",}'),{reason:'包含 } 和 ,] 或 "引号" 的字符串'});
for(const bad of ['{"status":"ok"', '{"status":"ok"}{"status":"blocked"}','[{"status":"ok"}]','{"a":1,,}','{"a":"未转义"引号"}','{"a":[,]}']){
 assert.throws(()=>parse(bad));
}
for(const [i,winner] of [...'乙甲丙甲乙丙'].entries()){
 const q=F.build({kind:'insulation',sample:i+1,source:'闹钟'});
 assert.equal(q.answer,winner);assert(q.explanation.includes('距离')&&!q.stem.includes('最短'));
}
console.log('PASS conservative JSON repairs, incomplete/ambiguous rejection and sound table answers');

assert(!input.figureCatalog&&!input.result_schema.figure);
const custom={...d,type:'实验评价题',stem:'小组比较甲乙两批样品，测量结果如下。【表格】分析样品密度是否相同。',
 table:[['样品','质量/g','体积/cm³'],['甲',19.73,4],['乙',23.43,7]]};
const written=V.checkDraft(custom,input);
assert.equal(written.type,custom.type);
assert(written.stem.includes('甲 | 19.73 | 4\n乙 | 23.43 | 7\n分析'));
assert.throws(()=>V.checkDraft(custom,{...input,requireFigure:true}));
for(const table of [[],[['A','B'],[2]],[[1,2],['a|b',2]],[[1,2],['a\nb',2]]])assert.throws(()=>V.checkDraft({...custom,table},input));
assert.equal(V.checkDraft({...d,type:'判断题',answer:'正确',stem:'实心物块浸没后，排开水的体积等于物块体积。判断正误。'},input).type,'判断题');
const drawing=require('../ai-practice-drawing.js');
const ok={student:[['point',30,30],['line',30,30,400,90],['text',50,80,'O']],solution:[['arrow',30,30,100,30]]};
assert.deepEqual(drawing.validate(ok),ok);
for(const item of [['rect',560,100,60,25],['component','invalid',50,50,100,100],['line',0,0,0,0],
 ['text',50,60,'答案：乙'],['text',80,40,'<script>'],['arrow',1,1,NaN,40],['svg','code'],['graph','t','s',0,4,0,5,4,5,[[0,0],[7,4]]]]){
 assert.throws(()=>drawing.validate({student:[...ok.student,item]}));
}
console.log('PASS autonomous type, native table and composable drawing guards');

// A table-only missing skill does not need an image model or a drawing call.
(async()=>{
 const C=require('../ai-practice-core.js'),chat=C.chat,requests=[];
 const target='根据测点相同处的声级比较隔音效果';
 const sample={...ctx,mode:'auto',originals:[],config:{vision:false},record:{},
  packet:{focus:{itemName:'18'},original:{stem:'比较刚好听到闹钟声时的距离，判断隔音效果。'},practiceIntent:{goal:target,requiredStep:target}},
  targets:{parts:[{conceptId:'sound'}],conceptIds:['sound']}};
 try{
  C.chat=async(cfg,msgs)=>{
   const body=JSON.parse(msgs[1].content[0].text);
   requests.push(body.task);
   if(body.task==='adapt_exam'){
    assert(!body.requireFigure&&!body.figureCatalog);
    return JSON.stringify({...d,conceptId:'sound',requiredStep:target,type:'证据分析题',preserved:'用测量数据比较隔音效果',
     changed:'改用声级计测量',stem:'声源和测点均固定，仅更换同厚度的隔音板，测得以下声级。【表格】哪种板隔音效果更好？请解释。',
     table:[['材料','声级/dB'],['甲',54.7],['乙',61.2]],answer:'甲',explanation:'相同条件下，甲板后测点的声级更低。'});
   }
   assert.equal(body.task,'verify_exam_variant');
   assert(!body.original&&!body.exercise.answer&&body.exercise.stem.includes('甲 | 54.7'));
   return JSON.stringify({...check,answer:'甲',basis:'54.7 dB 小于 61.2 dB'});
  };
  const result=await V.generate(sample);
  assert.deepEqual(requests,['adapt_exam','verify_exam_variant']);
  assert.equal(result.q.images.length,0);
  assert(result.q.stem.includes('乙 | 61.2'));
  console.log('PASS automatic table-only variant with independently verified dB comparison');
 }finally{C.chat=chat}
})().catch(e=>{console.error(e);process.exitCode=1});
