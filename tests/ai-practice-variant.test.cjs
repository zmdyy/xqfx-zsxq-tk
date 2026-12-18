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
