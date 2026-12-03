// The same ranking runs in the question bank, score dashboard and acceptance tests.
(function(root){
'use strict';
const indexes=new Map();
const clean=value=>String(value||'').normalize('NFKC')
    .replace(/!\[[^\]]*\]\([^)]*\)|<[^>]*>|data:image\/[^\s)]+/gi,' ')
    .replace(/滑动变阻器|变阻箱/g,'变阻器').replace(/安培表/g,'电流表').replace(/伏特表/g,'电压表')
    .replace(/图象/g,'图像').replace(/摄氏度/g,'℃').replace(/千克/g,'kg').replace(/\s+/g,' ').trim();
const words=text=>{
    const terms=new Set();
    for(const word of clean(text).toLowerCase().match(/[\u3400-\u9fff]+|[a-zω]+/g)||[]){
        for(let i=1;i<word.length;i++)terms.add(word.slice(i-1,i+1));
    }
    return terms;
};
function overlap(a,b,weight=()=>1){
    let hit=0,total=0;
    for(const term of a){const w=weight(term);total+=w;if(b.has(term))hit+=w;}
    return total?hit/total:0;
}
const relations={
    series:/串联.{0,12}(电阻|电热丝|电阻丝)|(?:两|两[个根]).{0,12}(?:电阻|电热丝|电阻丝).{0,8}串联|r(?:总|串|等效)?=r\w*\+r|u\/(?:\(|（)r\w*\+r/i,
    ohm:/欧姆定律|i=u\/|u=i[rR]|电压.{0,25}电阻|电阻.{0,25}电压/i,
    control:/控制变量|保持.{0,14}(不变|相同)|控制.{0,12}不变/,
    scale:/分度值|量程|指针|刻度线|游码|最小刻度/,
    graph:/横坐标|纵坐标|图像|图线|斜率|坐标轴/,
    dynamic:/滑片|接入.{0,8}阻值|电路.{0,4}动态/,
    density:/密度|ρ=m\/v/i,
    pressure:/压强|p=f\/s|p=ρgh/i,
    work:/机械功|做功|功率|效率|w=fs|p=w\/t/i,
    heat:/比热容|吸收.{0,4}热量|放出.{0,4}热量|q=cm/i
};
const goals={
    adjust:/调节.{0,16}(滑片|变阻器|电压)|滑片.{0,15}(哪|向左|向右|移动到)|保持.{0,8}电压.{0,5}不变/,
    trend:/示数.{0,8}(如何|怎样|变化|增大|减小)|(?:电流|电阻|压强).{0,8}(如何变化|怎样变化)|变化情况|变大.{0,6}变小/,
    infer:/归纳|得出.{0,6}(结论|规律)|分析.{0,10}数据.{0,15}(关系|可知)|电流与.{0,8}成.{0,3}(正比|反比)/,
    reading:/读数|示数为|分度值为|指针所指|游码|读出.{0,8}(刻度|示数)/,
    current:/(?:求|计算).{0,18}电流|电流.{0,6}(多少|多大|为多少|为[?？＿_])|电流值/,
    resistance:/(?:求|计算).{0,18}(阻值|电阻)|(?:阻值|电阻).{0,5}(多少|多大)/,
    voltage:/(?:求|计算).{0,18}电压|电压.{0,5}(多少|多大)/,
    calculate:/(?:求|计算).{0,16}(密度|压强|热量|速度|质量|功率|功|效率|浮力|距离|时间)|(?:密度|压强|热量|速度|质量|功率|功|效率|浮力).{0,4}(多少|多大)/,
    draw:/(?:作出|画出|补全|画线|描点).{0,20}(图|线|力|电路)|作图/,
    design:/设计.{0,14}(实验|电路|方案)|写出.{0,10}(步骤|方法)/
};
const skills={
    idealInference:/理想实验|实验推理|在实验的基础上.{0,15}(推理|推断)|真空不能传声.{0,48}(推论|推理)|科学推理法/,
    fluidDepth:/(液体|水|油).{0,20}(压强|p[12甲乙]).{0,50}(深度|倒入|杯底)|(?:液体压强|ρgh).{0,22}深度/,
    buoyancyWeigh:/阿基米德原理.{0,30}(实验|浮力)|弹簧测力计.{0,60}(浸没|浮力|溢水)|称重法.{0,10}浮力/,
    frictionBalance:/匀速.{0,32}(滑动摩擦力|摩擦力)|二力平衡.{0,18}摩擦力|滑动摩擦力.{0,35}匀速/,
    frictionMethod:/滚动.{0,12}(代替|替代|减小|滑动)|[圆滚]木.{0,30}摩擦|减小摩擦.{0,40}(滚轮|滚动|滚珠)/,
    mirrorPosition:/平面镜.{0,22}(成像|所成|像的|移动)|像.{0,22}到镜面|镜中.{0,25}(等大|等距|像)/,
    virtualImage:/平面镜.{0,35}虚像|(?:白纸|光屏).{0,35}(虚像|平面镜|玻璃板)|玻璃板.{0,35}(虚像|光屏)/,
    focalDistance:/凸透镜.{0,35}(焦距|成像|正立|放大)|实像.{0,35}(物距|一倍焦距)|物距.{0,25}(虚像|焦距)/,
    meterReading:/电流表.{0,17}(分度值|示数为|示数如图|读数)|电压表.{0,17}(分度值|示数为|示数如图|读数)/,
    thermometerReading:/温度计.{0,15}(示数|读数|分度值)|(?:示数|读数).{0,20}温度计/,
    springReading:/弹簧测力计.{0,17}(分度值|读数|示数如图|读出)/,
    sensorCircuit:/压敏电阻|热敏电阻.{0,65}(量程|电流表|阻值.{0,6}关系)|光敏电阻.{0,65}(量程|电流表|阻值.{0,6}关系)/,
    circuitSetting:/(加热|高温|低温|保温|温水).{0,24}(挡|档|功率)|(?:发热|电热).{0,20}(功率|挡位)/,
    circuitFault:/试触|电路故障|灯泡.{0,35}(断路|短路)|(?:电压表|电流表).{0,40}(断路|短路)/,
    circuitGraph:/[ui][-﹣–][ui]图|电流.{0,20}电压.{0,25}(图像|图线)|电压.{0,20}电流.{0,25}(图像|图线)/i,
    currentResistance:/电流.{0,12}(与|随).{0,12}电阻.{0,14}(关系|变化|反比)|电压.{0,12}一定.{0,30}电阻.{0,12}反比/,
    pulleyEfficiency:/滑轮.{0,44}机械效率|绳.{0,18}(自由端|拉力).{0,34}(总功|机械效率)|机械效率.{0,28}滑轮/,
    leverBalance:/动力臂.{0,16}(阻力臂|阻力)|杠杆平衡条件|支点.{0,40}(动力|阻力).{0,34}(动力|阻力)/,
    specificHeatRatio:/相同.{0,12}(时间|热量).{0,35}(比热容|温度变化)|比热容.{0,30}(比值|之比)|吸热能力.{0,30}比热容/,
    heatEfficiency:/加热效率|烧水.{0,23}效率|吸收.{0,12}热量.{0,35}(热值|效率)|热量.{0,20}消耗.{0,16}电能/,
    fluidVelocity:/流速.{0,17}(压强|压力)|机翼.{0,30}(流速|压强)|压强.{0,17}流速/,
    motorDirection:/(电动机|通电导线).{0,30}(转向|受力方向|电流方向)|磁场方向.{0,20}(受力方向|转动方向)/,
    kineticPotential:/动能.{0,18}(重力)?势能|势能.{0,18}动能|匀速.{0,16}(飞行|下降|上升).{0,35}(质量|机械能)/,
    reflectionPath:/反射光线.{0,18}(光路|反射角)|画.{0,15}反射光线|反射定律.{0,26}(光路|画出)|光路.{0,20}反射光线/,
    driftDensity:/密度计.{0,22}漂浮|不同液体.{0,22}(排开|漂浮)|同一物体.{0,24}漂浮.{0,28}(密度|排开)/
};
const matchSet=(patterns,value)=>new Set(Object.entries(patterns).filter(([,pattern])=>pattern.test(value)).map(([name])=>name));
const thermalAssessmentTasks={
    'task:热传递改变内能':'energyChangeMethod',
    'task:辨析做功改变内能':'energyChangeMethod',
    'task:温度热量内能辨析':'energyConcepts',
    'task:热传递方式辨析':'heatTransferMode',
    'task:热量计算':'heatCalculation',
    'task:四冲程辨识':'engineStrokes',
    'task:热机效率分析':'engineEfficiency'
};
const thermalLabels={
    energyChangeMethod:'判断改变内能的方式',
    energyConcepts:'辨析温度、热量和内能',
    heatTransferMode:'辨析传导、对流和辐射',
    heatCalculation:'计算吸收或放出的热量',
    engineStructure:'识别热机的部件及对应结构',
    engineConversion:'判断热机中的能量转化',
    engineCombustion:'区分内燃机和外燃机',
    engineStrokes:'辨识热机冲程',
    engineEfficiency:'分析热机效率'
};
function thermalTasks(unit,body,ask,context,assessmentIds){
    const tasks=new Set(assessmentIds.map(id=>thermalAssessmentTasks[id]).filter(Boolean));
    const task=clean(unit.task).replace(/\s+/g,'');
    const prompt=body.replace(/\s+/g,''),question=ask.replace(/\s+/g,'');
    const heatCalculation=/(?:求|计算).{0,24}热量|(?:吸收|放出|传递)(?:了|的|多少){0,2}热量.{0,5}(?:为|是)?[多几]少|需要(?:吸收|放出)多少热量|热量.{0,7}(?:为多少|是多少|多少焦耳)/;
    if(heatCalculation.test(question))return new Set(['heatCalculation']);
    if(tasks.has('heatCalculation')||/热量计算/.test(task)){
        tasks.add('heatCalculation');
        return tasks;
    }
    if(/(?:热传递|做功).{0,6}改变.{0,4}内能/.test(task+prompt)||/改变内能.{0,5}方式/.test(task)||
        /改变.{0,6}内能.{0,5}(?:方式|方法|途径)|(?:方式|方法|途径).{0,8}(?:改变|增加|减少).{0,5}内能/.test(prompt)){
        tasks.add('energyChangeMethod');
    }
    if(/温度.{0,6}热量.{0,6}内能.{0,5}辨析/.test(task)||
        /温度.{0,4}热量.{0,5}内能|温度.{0,7}(?:与|和)内能.{0,5}(?:的)?关系/.test(prompt)){
        tasks.add('energyConcepts');
    }
    if(/热传递.{0,4}(?:方式|形式)|传导.{0,12}(?:对流|辐射)/.test(prompt+task))tasks.add('heatTransferMode');
    const engine=/热机|汽油机|柴油机|蒸汽机|内燃机|外燃机|汽轮机/;
    if(engine.test(context+prompt+task)||(unit.tags||[]).includes('therm_heat_engine')){
        const conversion=/能量.{0,8}(?:转化|转换)|内能.{0,15}转化|转化为.{0,7}机械能/;
        if(/热机.{0,5}结构|部件对应/.test(task)||/热机.{0,4}结构|相当于.{0,22}(?:气缸|汽缸|活塞)|(?:气缸|汽缸|活塞).{0,10}(?:对应|相当于)/.test(prompt)){
            tasks.add('engineStructure');
        }
        if(conversion.test(prompt+task))tasks.add('engineConversion');
        if(/内燃.{0,8}外燃|外燃.{0,8}内燃/.test(prompt+task)||
            /[内外][”"’']{0,1}(?:或|和|与|、)[“"‘']?[内外].{0,5}燃机|属于.{0,10}外燃机/.test(prompt)){
            tasks.add('engineCombustion');
        }
        if(/四冲程辨识/.test(task)||/(?:哪个|哪一|什么).{0,4}冲程|属于.{0,5}冲程/.test(question)||
            !conversion.test(question)&&/(?:吸气|压缩|做功|排气)冲程|四(?:个)?冲程/.test(question)){
            tasks.add('engineStrokes');
        }
        if(/热机效率/.test(task)||/效率/.test(question))tasks.add('engineEfficiency');
    }
    return tasks;
}
function assessmentsFor(q,unit,index){
    if(q.assessmentsByUnit?.[index])return q.assessmentsByUnit[index];
    const part=!unit.partId&&!unit.label?q:q.parts?.find(p=>p.id!=null&&String(p.id)===unit.partId);
    const mapping=part&&q.knowledgeMappingV1?.parts?.find(p=>p.part_id===part.id);
    return [...(part?.assessment_ids||[]),...(mapping?.assessment_ids||[])];
}
function profile(unit,assessmentIds){
    const text=clean(unit.stem),body=text.split(/(?:^|\s|[。？?])(?:\*\*)?A[.、)]/)[0];
    const ask=body.split(/[。；;]/).map(s=>s.trim()).filter(Boolean).at(-1)||body;
    const answer=clean(unit.answer),task=unit.task||'';
    const target=matchSet(goals,ask+' '+task);
    const signals=matchSet(relations,(body+' '+answer+' '+task).replace(/\s+/g,''));
    const engine=body+' '+task+' '+answer,context=clean(unit.context);
    const operations=matchSet(skills,engine.replace(/\s+/g,''));
    const shared=matchSet(skills,(context+' '+body).replace(/\s+/g,''));
    const thermal=thermalTasks(unit,body,ask,context,assessmentIds);
    return {target,signals,operations,shared,thermal,ask:words(ask+' '+task),body:words(body+' '+context+' '+task),
        options:words(text.slice(body.length)),answer:words(answer),tags:new Set(unit.tags||[])};
}
function split(stem){
    stem=String(stem||'');
    const marks=[...stem.matchAll(/(?:^|[\n。；;：:]|\s)(?:\*\*)?[（(](\d{1,2})[）)](?:\*\*)?/g)];
    if(marks.length<2||!marks.every((m,i)=>Number(m[1])===i+1))return [];
    return marks.map((m,i)=>({label:'（'+m[1]+'）',stem:stem.slice(m.index+m[0].length,marks[i+1]?.index??stem.length),sharedContext:stem.slice(0,marks[0].index)}));
}
function units(q,annotations=[]){
    const parts=q.parts?.length?q.parts:split(q.stem),answers=split(q.answer);
    return (parts.length?parts:[q]).map((part,i)=>{
        const mapping=q.knowledgeMappingV1?.parts?.find(m=>m.part_id===part.id)||{},notes=annotations[i]||{};
        return {partId:parts.length?String(part.id??''):'',label:parts.length?part.label||String(i+1):'',
            context:part.sharedContext||mapping.shared_context||'',stem:part.stem||'',
            answer:[part.answer||answers[i]?.stem||(parts.length?'':q.answer),part.explanation||part.analysis].filter(Boolean).join('\n'),
            task:[notes.task,...(notes.steps||[]),mapping.task_context?.task].filter(Boolean).join(' '),
            tags:[...new Set([...(part.tags||[]),...(mapping.concept_ids||[]),...(q.concept_ids||[]),...(q.tags||[])])]};
    });
}
const contentKey=q=>JSON.stringify([q.revision,q.stem,q.answer,q.explanation,q.analysis,q.parts,q.tags,q.concept_ids,q.knowledgeMappingV1,q.updatedAt]);
const stemKey=value=>clean(value).replace(/^(?:第\s*)?\d{1,3}\s*(?:题|[.、])\s*/,'');
const duplicateKey=value=>stemKey(value).replace(/^\(\d{1,2}分\)/,'').replace(/[^\p{L}\p{N}]+/gu,'');
function sameText(original,candidate){
    if(!original||!candidate)return false;
    if(original===candidate)return true;
    if(Math.min(original.length,candidate.length)<80||Math.abs(original.length-candidate.length)>30)return false;
    const prefix=original.slice(0,48),suffix=original.slice(-38);
    return candidate.includes(prefix)&&candidate.includes(suffix);
}
function* ranking(workspace,questions,query,options){
    const cache=indexes.get(workspace)||new Map();indexes.set(workspace,cache);
    const targets=(query.units||units(query)).map((unit,i)=>({unit,p:profile(unit,assessmentsFor(query,unit,i))}));
    const df=new Map(),rows=[];
    for(const [i,q] of questions.entries()){
        if(i%48===0)yield {stage:'prepare',done:i,total:questions.length};
        if(q.archivedAsDuplicate||!q.id)continue;
        const notes=options.annotations?.get(q.id)||[],key=contentKey(q)+JSON.stringify([notes,q.assessment_ids]);
        let row=cache.get(q.id);
        if(row?.key!==key){
            const fields=units(q,notes).map((unit,i)=>({unit,p:profile(unit,assessmentsFor(q,unit,i))}));
            row={key,fields,duplicate:duplicateKey(q.stem),terms:new Set(fields.flatMap(f=>[...f.p.body]))};cache.set(q.id,row);
        }
        rows.push({q,row});
        for(const word of row.terms)df.set(word,(df.get(word)||0)+1);
    }
    const weight=term=>1+Math.log((rows.length+1)/((df.get(term)||0)+1));
    const original=duplicateKey(query.stem),result=[],seen=new Set();
    for(const [i,{q,row}] of rows.entries()){
        if(i%48===0)yield {stage:'match',done:i,total:rows.length};
        if(q.id===query.id||options.exclude?.has(q.id)||[query.sourceNo,...(query.sourceNos||[])].some(questionNo=>
            root.WrongQuestionRecommendations?.sameOriginal(q,{stem:query.stem,sourceFile:query.source,questionNo})))continue;
        if((original.length>=80||!q.images?.length)&&sameText(original,row.duplicate))continue;
        let best;
        for(const {unit:target,p:a} of targets)for(const {unit,p:b} of row.fields){
            const sameTask=!options.broad&&[...a.thermal].find(task=>b.thermal.has(task));
            if(!options.broad&&a.thermal.size&&b.thermal.size&&!sameTask)continue;
            const goal=overlap(a.target,b.target),relation=overlap(a.signals,b.signals);
            const lexical=overlap(a.body,b.body,weight),ask=overlap(a.ask,b.ask,weight);
            const answer=overlap(a.answer,b.answer,weight),tag=overlap(a.tags,b.tags),choice=overlap(a.options,b.options,weight);
            const conflict=a.target.size&&b.target.size&&!goal;
            const missingSeries=a.signals.has('series')&&a.target.has('current')&&!b.signals.has('series');
            const operation=overlap(a.operations,b.operations),shared=overlap(a.shared,b.shared);
            const taskSupported=operation>0&&(!a.target.size||goal||b.target.size===0||ask>.24);
            const strong=!conflict&&!missingSeries&&(sameTask||goal&&(relation||lexical>.25)||lexical>.48&&ask>.32||tag&&ask>.35||taskSupported);
            const enough=strong||!conflict&&!missingSeries&&(lexical>.24&&ask>.17||goal&&relation||tag&&(ask>.18||answer>.25||choice>.25)||shared&&ask>.14);
            const score=(sameTask?45:0)+(strong?70:0)+40*operation+14*shared+32*goal+24*relation+20*ask+20*lexical+12*answer+8*tag+6*choice-(conflict?50:0)-(missingSeries?32:0);
            if((enough||options.broad&&(lexical>.1||tag||relation))&&(!best||score>best.score)){
                best={q,score,target:target.label,matched:unit.label,unit};
                if(sameTask)best.reason=thermalLabels[sameTask];
            }
        }
        if(best)result.push(best);
    }
    return result.sort((a,b)=>b.score-a.score||Number(options.recent?.has(a.q.id)||0)-Number(options.recent?.has(b.q.id)||0)||String(a.q.id).localeCompare(String(b.q.id))).filter(r=>{
        const key=stemKey(r.q.stem);
        if(r.q.images?.length||!key)return true;
        if(seen.has(key))return false;
        seen.add(key);return true;
    });
}
function rank(workspace,questions,query,options={}){
    const steps=ranking(workspace,questions,query,options);
    let step=steps.next();
    while(!step.done)step=steps.next();
    return step.value;
}
async function rankAsync(workspace,questions,query,options={},signal,onProgress){
    let lastStage,lastYield=0;
    const steps=ranking(workspace,questions,query,options);
    signal?.throwIfAborted();
    let step=steps.next();
    while(!step.done){
        const progress=step.value,now=performance.now();
        if(lastStage!==progress.stage||now-lastYield>=24){
            onProgress?.(progress);
            await new Promise(resolve=>setTimeout(resolve,0));
            signal?.throwIfAborted();
            lastStage=progress.stage;
            lastYield=performance.now();
        }
        step=steps.next();
    }
    return step.value;
}
root.PracticeMatch={rank,rankAsync,units,split,contentKey,clean,assessmentsFor};
if(typeof module!=='undefined')module.exports=root.PracticeMatch;
})(typeof window==='undefined'?globalThis:window);
