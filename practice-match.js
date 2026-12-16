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
const heatEngine=/热机|汽油机|柴油机|蒸汽机|蒸汽炮|内燃机|外燃机|汽轮机/;
function hasHeatEngine(q){
    if((q.sourceNos?.length||0)>1)return false;
    return heatEngine.test(q.stem)||q.parts?.some(part=>heatEngine.test(part.stem));
}
const quantities=['机械效率','比热容','浮力','压强','电功率','功率','电能','机械功','热量','密度','质量','体积','速度','路程','距离','深度','高度','时间','电流','电压','电阻','压力','拉力','重力','摩擦力','温度','效率','电功','做功','功'];
const quantitySource=quantities.join('|');
const requestedQuantity=new RegExp('(?:求出?|计算|求解)[^。；;]{0,28}?('+quantitySource+')(?!(?:表|计|测量))');
const blankQuantity=new RegExp('('+quantitySource+')(?:的大小|的值|值)?(?:为|是)?(?:[ _]*(?:_{2,}|多少|多大)|(?:为|是)[?？])');
const instrument=/弹簧测力计|电流表|电压表|温度计|停表|秒表|刻度尺|天平|量筒|量杯|电能表|压强计/g;
const taskActions={
    reading:/读数|读出|分度值|(?:写出|记录).{0,16}(?:示数|指针所指)|示数(?:为|是|如图|等于)|指针指|刻度线|游码|量程(?:为|是)|从图中读/,
    control:/控制变量|保持.{0,16}(?:不变|相同)|应(?:改变|控制).{0,12}(?:哪个|什么|不变)|(?:调节|移动).{0,9}滑片.{0,12}(?:使|保持)/,
    infer:/归纳|(?:得出|写出|概括).{0,8}(?:结论|规律)|(?:数据|表格|图像).{0,16}(?:结论|规律|关系)|(?:成|呈).{0,3}(?:正比|反比)/,
    troubleshoot:/故障|断路还是短路|发生(?:断路|短路)|(?:断路|短路).{0,9}(?:原因|判断)/,
    design:/设计.{0,12}(?:实验|方案|步骤)|改进.{0,12}(?:实验|方案|装置)|写出.{0,8}(?:实验步骤|测量方法)/,
    draw:/(?:作出|画出|画线|标出|补全|描点|连接).{0,25}(?:图|线|力|电路|方向)|作图/,
    estimate:/估测|估计|估算|最(?:接近|符合).{0,12}(?:实际|生活)/,
    explain:/解释|说明.{0,8}(?:原因|理由|目的)|为什么|(?:目的|理由|原因)是/,
    trend:/如何变化|怎样变化|变化情况|(?:变|增|减)[大小多小].{0,10}(?:还是|或|不变)|(?:不变|变大|变小).{0,8}(?:变大|变小)/,
    identify:/正确|错误|符合|属于|相同的是|不同的是|判断|辨析|哪[种个一]/
};
const actionLabels={reading:'仪器读数',control:'控制变量',infer:'分析数据归纳结论',troubleshoot:'判断电路故障',design:'设计或改进实验',draw:'作图',estimate:'估测',explain:'解释原因',trend:'判断变化',identify:'辨析'};
const formulas={
    ohm:/i\d?=u\d?\/r|u\d?=i\d?r|r\d?=u\d?\/i/i,
    series:/r(?:总|串|等效)?=r[\d_]+\+r|u\/\(r[\d_]+\+r/i,
    parallel:/1\/r(?:总|并|等效)?=1\/r|r(?:总|并|等效)?=r[\d_]+r[\d_]+\/\(/i,
    density:/ρ=m\/v|m=ρv|v=m\/ρ/i,
    speed:/v=s\/t|s=vt|t=s\/v/i,
    weight:/g=mg|m=g\/g/i,
    forcePressure:/p=f\/s|f=ps|s=f\/p/i,
    fluidPressure:/p=ρgh|h=p\/\(?ρg/i,
    buoyancy:/f(?:浮|b)=ρ(?:液|水)?gv|f浮=g排/i,
    work:/w=fs|f=w\/s|s=w\/f/i,
    power:/p=w\/t|w=pt|t=w\/p/i,
    electricalPower:/p=ui|p=iu|p=i[2²]r|p=u[2²]\/r/i,
    joule:/q=i[2²]rt|q=u[2²]t\/r/i,
    heat:/q=cmδt|q=cm\(?t|c=q\/\(?mδt/i,
    efficiency:/η=w有(?:用)?\/w总|η=q(?:吸|有用)\/q(?:放|总)/i,
    lever:/f[12]_?l[12]_?=f[12]_?l[12]/i
};
let conceptCatalog,knownConcepts,conceptsByTask;
function conceptSet(tags,assessments,text,quantity){
    const catalog=root.PhysicsConceptAssessment?.getCatalog()||root.CONCEPT_ASSESSMENT_CATALOG;
    if(catalog!==conceptCatalog||!knownConcepts){
        conceptCatalog=catalog;
        knownConcepts=new Map((catalog?.concepts||[]).map(c=>[c.concept_id,clean(c.name)]));
        conceptsByTask=new Map((catalog?.methods||[]).filter(m=>m.concept_ids?.length).map(m=>[m.id,m.concept_ids]));
    }
    const ids=new Set(tags.map(tag=>root.PhysicsConceptAssessment?.resolve(tag)||
        (knownConcepts.has(tag)||/^[a-z]+_[\w\u3400-\u9fff]+$/.test(tag)?tag:null)).filter(Boolean));
    for(const id of assessments)for(const concept of conceptsByTask.get(id)||[])ids.add(concept);
    if(!ids.size&&text){
        const found=[...knownConcepts].filter(([,name])=>(name.length>=3||name===quantity)&&text.includes(name));
        for(const [id,name] of found)if(!found.some(([,other])=>other.length>name.length&&other.includes(name)))ids.add(id);
    }
    return ids;
}
function calculationShape(ask,context,answer,signals){
    const math=answer.replace(/\\(?:[dt]?frac)\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g,'$1/$2')
        .replace(/\\(?:cdot|times|left|right)/g,'').replace(/\\rho/g,'ρ').replace(/\\Delta/g,'Δ')
        .replace(/[\s${}_×·^]/g,'');
    const equations=matchSet(formulas,math);
    const chain=/(?:先(?:求|算|计算).{0,80}(?:再(?:求|算|计算|用)|然后|进而)|代入.{0,10}(?:上式|前式)|再(?:求|算|计算))/.test(answer)||
        /(?:求|算)[^。；;]{0,24}(?:再|进而|然后)(?:求|算|计算)/.test(ask);
    if(chain||equations.size>1||(['串联','并联'].some(word=>context.includes(word))&&
        signals.has('ohm')&&/电流|电压/.test(ask)&&!/已知[^。；;]{0,10}总电阻/.test(context)))return {steps:'chain',equations};
    const given=(context.match(/\d+(?:\.\d+)?\s*(?:Ω|[mMkK]?[VANWJg]|kg|kg\/m|m\/s|cm|mm|m|Pa|秒|℃|摄氏度|克|千克|米|分钟)(?![a-z])/g)||[]).length;
    return {steps:equations.size===1||given===2?'direct':'',equations};
}
function taskProfile(unit,body,ask,answer,context,assessmentIds,signals){
    const task=clean(unit.task);
    const finalClause=ask.split(/[，,]/).at(-1)?.trim()||'';
    const directed=/(?:请|试|求|计算|读出|写出|画出|补全|为什么|归纳|说明|判断|应如何|应保持|多少|多大|结论|示数(?:为|是))/.test(finalClause);
    const focus=(task+' '+(directed?finalClause:ask)).trim()||body;
    let quantity=(requestedQuantity.exec(focus)||blankQuantity.exec(focus))?.[1]||'';
    const actions=matchSet(taskActions,focus);
    let action=[...actions][0]||'';
    if(action!=='estimate'&&(action!=='reading'||requestedQuantity.test(focus))&&
        (quantity||/^(?:求|计算)(?!证|方法)/.test(focus)||/计算.{0,12}(?:大小|数值|结果)/.test(focus)))action='calculate';
    if(action==='control'){
        const controlled=(body+' '+answer).match(/保持([^。；;]{1,18}?)(?:不变|相同)/)?.[1]||'';
        quantity=controlled.match(quantitySource)?.[0]||'';
    }else if(action!=='calculate')quantity='';
    const instruments=new Set((focus.match(instrument)||((action==='reading')?(body+' '+context).match(instrument):[])||[]).map(name=>name==='秒表'?'停表':name));
    const {steps,equations}=action==='calculate'?calculationShape(focus,context+' '+body,answer,signals):{steps:'',equations:new Set()};
    const explicit=new Set(assessmentIds.filter(id=>typeof id==='string'&&id.startsWith('task:')&&id.slice(5).trim()));
    const concepts=conceptSet(unit.conceptHints||unit.tags||[],explicit,body+' '+context,quantity);
    return {action,quantity:quantity==='机械效率'?'效率':quantity,steps,equations,instruments,explicit,concepts};
}
function thermalTasks(unit,body,ask,context,assessmentIds,engineContext){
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
    if(engineContext||heatEngine.test(context+prompt+task)||(unit.tags||[]).includes('therm_heat_engine')){
        const conversion=/能量.{0,8}(?:转化|转换)|内能.{0,15}转化|转化为.{0,7}机械能|能(?:转化|转换)(?:为|成)[_\s—－-]{2,}能/;
        const comparisonTable=/(?:完成|填[写入]?).{0,6}表|对照表|下表.{0,8}比较/.test(prompt);
        if(/热机.{0,5}结构|部件对应/.test(task)||/热机.{0,4}结构|相当于.{0,22}(?:气缸|汽缸|活塞)|(?:气缸|汽缸|活塞).{0,10}(?:对应|相当于)/.test(prompt)||
            comparisonTable&&/(?:活塞|曲轴|飞轮).{0,12}(?:部件|运动)|(?:部件|曲柄销).{0,12}(?:活塞|曲轴|气缸)/.test(prompt)){
            tasks.add('engineStructure');
        }
        if(conversion.test(prompt+task))tasks.add('engineConversion');
        if(/内燃.{0,8}外燃|外燃.{0,8}内燃/.test(prompt+task)||
            /[内外][”"’']{0,1}(?:或|和|与|、)[“"‘']?[内外].{0,5}燃机|(?:属于|归为).{0,10}(?:内燃机|外燃机|哪[种类]热机)/.test(prompt)||
            comparisonTable&&/燃料燃烧的位置|热机类型/.test(prompt)){
            tasks.add('engineCombustion');
        }
        if(/四冲程辨识/.test(task)||/(?:哪个|哪一|什么).{0,4}冲程|属于.{0,5}冲程|[_—－-]{2,}冲程/.test(question)||
            !conversion.test(question)&&/(?:吸气|压缩|做功|排气)冲程|四(?:个)?冲程(?!汽油机|柴油机|发动机)/.test(question)){
            tasks.add('engineStrokes');
        }
        if(/热机效率/.test(task)||/效率/.test(question))tasks.add('engineEfficiency');
    }
    return tasks;
}
function assessmentsFor(q,unit,index){
    if(q.assessmentsByUnit?.[index])return q.assessmentsByUnit[index];
    const part=!unit.partId&&!unit.label?q:q.parts?.find(p=>p.id!=null&&String(p.id)===unit.partId);
    const mapping=mappingFor(q,part,unit.label);
    return [...(part?.assessment_ids||[]),...(mapping?.assessment_ids||[])];
}
function mappingFor(q,part,label){
    const parts=q.knowledgeMappingV1?.parts||[];
    const id=part===q?'whole':part?.id;
    return parts.find(p=>id!=null&&String(p.part_id)===String(id))||parts.find(p=>label&&p.part_label===label);
}
function circuitResponse(body,context,options){
    const prompt=(context+body).replace(/\s+/g,'');
    if(!/温度|水温|气温|湿度|盐度|液体浓度|光照|照度|压力|压强|气压/.test(prompt))return null;
    if(!/电路|电源|电流|电压|通电|开关/.test(prompt))return null;
    const output=prompt+options;
    if(!/电流表|电压表|电表|示数|电流.{0,12}(?:变|增|减)|(?:工作|加热|保温|断电|接通|点亮|熄灭)|(?:下列|哪[种个]|设计).{0,12}电路/.test(output))return null;
    const select=/下列.{0,6}电路|哪[种个].{0,5}电路|(?:选择|选出|设计).{0,12}电路/.test(prompt);
    const graph=/阻值.{0,32}(?:曲线|图像|图线)|(?:曲线|图像|图线).{0,32}阻值/.test(prompt);
    if(/温控开关|感温开关|压力开关|温控器|(?:低于|高于|达到|超过).{0,25}(?:闭合|断开).{0,45}(?:闭合|断开)/.test(prompt)){
        return {mechanism:'switch',task:select?'circuit':'state'};
    }
    if(/热敏电阻|光敏电阻|湿敏电阻|压敏电阻|导电性|等效为.{0,10}电阻|阻值.{0,18}(?:随|与|变化).{0,14}(?:温度|湿度|盐度|压力|光照|压强)/.test(prompt)){
        return {mechanism:'resistance',task:select?'circuit':graph?'graph':'trend'};
    }
    return null;
}
function circuitMatch(a,b){
    if(!a||!b)return null;
    if(a.mechanism!==b.mechanism)return {priority:1,reason:'环境变化引起电路响应'};
    if(a.task!==b.task)return {priority:2,reason:a.mechanism==='resistance'?'环境变化改变电阻和电表示数':'环境变化控制开关通断'};
    if(a.mechanism==='switch')return {priority:3,reason:'按环境条件判断开关通断'};
    return {priority:3,reason:a.task==='graph'?'由电阻图像判断电表示数':'由等效电阻变化判断电表示数'};
}
// A fill-in question can test several operations without numbered subparts.
// Keep each independent cue. A shared context (e.g. a car) alone is not evidence.
function focuses(unit){
    const text=clean([unit.stem,unit.task].filter(Boolean).join(' ')).replace(/\s/g,'');
    const found=[];
    if(/发声|发出声音|声音的产生|声带|声音是|声音由|振动.{0,9}(?:声|音)|声源/.test(text)&&
       /振动|声带|声音(?:是|由)|上下[_…]+|发声的原因|声音的产生|发声体/.test(text))found.push('声音由振动产生');
    if(/音调|声音的高低|声音越(?:高|低)|声音变(?:高|低)|声音的哪个特性/.test(text)&&
       /振动|频率|快慢|越快|越慢|高低|粗细|音调.{0,10}(?:越|较|更|变|有关|取决)|音调和/.test(text))found.push('频率与音调');
    if(/频率|赫兹|hz/i.test(text)&&/(?:\d|每秒|周期|次数)/.test(text)&&/振动|声音|声波|发声|音叉|音调|齿轮|凹槽|音频/.test(text)&&
       /求.{0,12}频率|频率.{0,12}(?:多大|多少|为[_…]+|是[_…]+|等于[_…]+)|[_…]+(?:赫兹|hz)|每秒.{0,8}(?:几|多少)次/i.test(text))found.push('计算振动频率');
    if(/液化|气体变为液体|气态变为液态|压缩体积|变为液态|变成液体/.test(text)&&
       /压缩|加压|增大压强|降低温度|一定温度|温度不变|钢瓶|装入瓶|液化(?:气|石油气|燃气)|使.{0,8}液化|液化的(?:方法|方式)/.test(text))found.push('使气体液化的方法');
    if(/盐|融雪剂|杂质/.test(text)&&/冰|雪|熔点|凝固点/.test(text))found.push('杂质对熔点的影响');
    if(/凝华|结霜|霜花|白霜|树挂|雾凇|冰花|霜是|霜的形成|霜.{0,10}物态|水蒸气.{0,12}(?:冰晶|固态|小冰)/.test(text)&&
       /形成|出现|凝华|物态|水蒸气|变化|变成|产生/.test(text))found.push('辨认凝华现象');
    return found;
}
function profile(unit,assessmentIds,engineContext){
    const text=clean(unit.stem),body=text.split(/(?:^|\s|[。？?])(?:\*\*)?A[.、)]/)[0];
    const ask=body.split(/[。；;]/).map(s=>s.trim()).filter(Boolean).at(-1)||body;
    const answer=clean(unit.answer),task=unit.task||'';
    const target=matchSet(goals,ask+' '+task);
    const signals=matchSet(relations,(body+' '+answer+' '+task).replace(/\s+/g,''));
    const engine=body+' '+task+' '+answer,context=clean(unit.context);
    const operations=matchSet(skills,engine.replace(/\s+/g,''));
    const shared=matchSet(skills,(context+' '+body).replace(/\s+/g,''));
    const thermal=thermalTasks(unit,body,ask,context,assessmentIds,engineContext);
    const taskDetails=taskProfile(unit,body,ask,answer,context,assessmentIds,signals);
    const options=text.slice(body.length),response=circuitResponse(body,context,options);
    return {focuses:focuses(unit),target,signals,operations,shared,thermal,response,...taskDetails,ask:words(ask+' '+task),body:words(body+' '+context+' '+task),
        options:words(options),answer:words(answer),tags:new Set(unit.tags||[])};
}
function split(stem){
    stem=String(stem||'');
    const marks=[...stem.matchAll(/(?:^|[\s。；;：:？?！!])(?:\*\*)?[（(][^\S\n]*(\d{1,2})[^\S\n]*[）)](?:\*\*)?/g)];
    if(marks.length<2||!marks.every((m,i)=>Number(m[1])===i+1))return [];
    return marks.map((m,i)=>({label:'（'+m[1]+'）',stem:stem.slice(m.index+m[0].length,marks[i+1]?.index??stem.length),sharedContext:stem.slice(0,marks[0].index)}));
}
function units(q,annotations=[]){
    const parts=q.parts?.length?q.parts:split(q.stem),answers=split(q.answer),explanations=split(q.explanation||q.analysis);
    return (parts.length?parts:[q]).map((part,i)=>{
        const label=parts.length?part.label||String(i+1):'',mapping=mappingFor(q,part,label)||{},notes=annotations[i]||{};
        const ownConcepts=[...(part.concept_ids||[]),...(part.tags||[]),...(mapping.concept_ids||[])];
        const parentConcepts=[...(q.concept_ids||[]),...(q.tags||[])];
        return {partId:parts.length?String(part.id??''):'',label,
            context:part.sharedContext||mapping.shared_context||'',stem:part.stem||'',
            answer:[part.answer||(parts.length&&answers.length===parts.length?answers[i].stem:''),
                part.explanation||part.analysis||(parts.length&&explanations.length===parts.length?explanations[i].stem:'')].filter(Boolean).join('\n'),
            task:[notes.task,...(notes.steps||[]),part.task_context?.task,mapping.task_context?.task].filter(Boolean).join(' '),
            tags:[...new Set([...ownConcepts,...parentConcepts])],conceptHints:ownConcepts.length?ownConcepts:parentConcepts};
    });
}
const contentKey=q=>JSON.stringify([q.revision,q.stem,q.answer,q.explanation,q.analysis,q.parts,q.tags,q.concept_ids,q.knowledgeMappingV1,q.updatedAt]);
const matchingKey=(q,notes)=>JSON.stringify([q.stem,q.answer,q.explanation,q.analysis,q.tags,q.concept_ids,q.assessment_ids,q.assessmentsByUnit,q.task_context,
    q.parts?.map(part=>[part.id,part.label,part.stem,part.sharedContext,part.answer,part.explanation,part.analysis,part.tags,part.concept_ids,part.assessment_ids,part.task_context]),
    q.knowledgeMappingV1?.parts?.map(part=>[part.part_id,part.part_label,part.shared_context,part.concept_ids,part.assessment_ids,part.task_context]),notes]);
const stemKey=value=>clean(value).replace(/^(?:第\s*)?\d{1,3}\s*(?:题|[.、])\s*/,'');
const duplicateKey=value=>stemKey(value).replace(/^\(\d{1,2}分\)/,'').replace(/[^\p{L}\p{N}]+/gu,'');
function sameText(original,candidate){
    if(!original||!candidate)return false;
    if(original===candidate)return true;
    if(Math.min(original.length,candidate.length)<80||Math.abs(original.length-candidate.length)>30)return false;
    const prefix=original.slice(0,48),suffix=original.slice(-38);
    return candidate.includes(prefix)&&candidate.includes(suffix);
}
function hasTaskEvidence(q){
    return (q.units||units(q)).some((unit,i)=>/[\p{L}\p{N}]/u.test(stemKey(unit.stem).replace(/^(?:\(\d+分\))?\s*(?:如图所示|如图|见图)?[\s\p{P}]*$/u,''))||clean(unit.task)||
        assessmentsFor(q,unit,i).some(id=>typeof id==='string'&&id.startsWith('task:')&&id.slice(5).trim()));
}
function hasConcepts(q){
    return (q.units||units(q)).some((unit,i)=>profile(unit,assessmentsFor(q,unit,i)).concepts.size>0);
}
function taskCompatibility(a,b,topic,relation,terms,goal,operation){
    const equalAction=a.action&&a.action===b.action;
    const differentAction=a.action&&b.action&&!equalAction;
    const differentQuantity=a.quantity&&b.quantity&&a.quantity!==b.quantity;
    const differentInstrument=a.action==='reading'&&b.action==='reading'&&a.instruments.size&&b.instruments.size&&!overlap(a.instruments,b.instruments);
    const differentSteps=a.action==='calculate'&&b.action==='calculate'&&a.steps&&b.steps&&a.steps!==b.steps;
    const differentFormula=a.action==='calculate'&&b.action==='calculate'&&a.equations.size&&b.equations.size&&!overlap(a.equations,b.equations);
    if(differentAction||differentQuantity||differentInstrument||differentSteps||differentFormula)return {conflict:true};
    const id=[...a.explicit].find(v=>b.explicit.has(v));
    if(id)return {reason:id.slice(5),score:58};
    if(equalAction&&a.action==='calculate'&&a.quantity&&a.quantity===b.quantity&&
        (overlap(a.equations,b.equations)||relation||topic&&terms>.19)){
        const steps=a.steps&&a.steps===b.steps?(a.steps==='chain'?'（多步推导）':'（直接计算）'):'';
        return {reason:'求'+a.quantity+steps,score:44};
    }
    if(equalAction&&a.action==='reading'&&overlap(a.instruments,b.instruments))return {reason:'读出'+[...a.instruments].find(v=>b.instruments.has(v))+'示数',score:46};
    if(equalAction&&!topic&&a.concepts.size&&b.concepts.size&&!operation)return {conflict:true};
    if(equalAction&&(operation||topic&&(goal||relation||terms>.24)||relation&&terms>.3))return {reason:actionLabels[a.action],score:27};
    return {conflict:false};
}
function matchSubquestions(matches){
    const assigned=new Map();
    function connect(targetIndex,visited){
        for(const pair of matches[targetIndex]){
            if(visited.has(pair.candidateIndex))continue;
            visited.add(pair.candidateIndex);
            const previous=assigned.get(pair.candidateIndex);
            if(!previous||connect(previous.targetIndex,visited)){
                assigned.set(pair.candidateIndex,pair);
                return true;
            }
        }
        return false;
    }
    for(const [targetIndex,pairs] of matches.entries()){
        pairs.sort((a,b)=>b.score-a.score);
        connect(targetIndex,new Set());
    }
    return [...assigned.values()].sort((a,b)=>a.targetIndex-b.targetIndex).map(({target,matched,reason})=>({target,matched,reason}));
}
function* ranking(workspace,questions,query,options){
    const cache=indexes.get(workspace)||new Map();indexes.delete(workspace);indexes.set(workspace,cache);
    if(indexes.size>2)indexes.delete(indexes.keys().next().value);
    const engineContext=hasHeatEngine(query);
    const targets=(query.units||units(query)).map((unit,i)=>({unit,p:profile(unit,assessmentsFor(query,unit,i),engineContext)}));
    const method=options.method,methods=new Map();
    const identify=unit=>{
        if(!method)return '';
        if(!methods.has(unit))methods.set(unit,method(unit));
        return methods.get(unit);
    };
    const compareCoverage=!options.broad&&!options.related&&new Set(targets.map(({unit})=>unit.label||'整题')).size>1;
    const df=new Map(),rows=[],ids=new Set();
    for(const [i,q] of questions.entries()){
        if(i%48===0)yield {stage:'prepare',done:i,total:questions.length};
        if(q.archivedAsDuplicate||!q.id)continue;
        const notes=options.annotations?.get(q.id)||[],key=matchingKey(q,notes);
        let row=cache.get(q.id);
        if(row?.key!==key){
            const engineContext=hasHeatEngine(q);
            const fields=units(q,notes).map((unit,i)=>({unit,p:profile(unit,assessmentsFor(q,unit,i),engineContext)}));
            row={key,fields,duplicate:duplicateKey(q.stem),terms:new Set(fields.flatMap(f=>[...f.p.body]))};cache.set(q.id,row);
        }
        ids.add(q.id);rows.push({q,row});
        for(const word of row.terms)df.set(word,(df.get(word)||0)+1);
    }
    for(const id of cache.keys())if(!(options.live||ids).has(id))cache.delete(id);
    const weight=term=>1+Math.log((rows.length+1)/((df.get(term)||0)+1));
    const original=duplicateKey(query.stem),result=[],seen=new Set();
    for(const [i,{q,row}] of rows.entries()){
        if(i%48===0)yield {stage:'match',done:i,total:rows.length};
        if(q.id===query.id||options.exclude?.has(q.id)||[query.sourceNo,...(query.sourceNos||[])].some(questionNo=>
            root.WrongQuestionRecommendations?.sameOriginal(q,{stem:query.stem,sourceFile:query.source,questionNo})))continue;
        if((original.length>=80||!q.images?.length)&&sameText(original,row.duplicate))continue;
        let best;
        const pairs=compareCoverage?targets.map(()=>[]):null;
        for(const [targetIndex,{unit:target,p:a}] of targets.entries())for(const [candidateIndex,{unit,p:b}] of row.fields.entries()){
            const wanted=identify(target),actual=wanted?identify(unit):'';
            const matches=options.related||options.legacy?[]:a.focuses.filter(f=>b.focuses.includes(f));
            const exactMethod=matches.length>0||!!wanted&&wanted===actual;
            if(!options.legacy&&!options.related&&!options.broad&&a.focuses.length&&b.focuses.length&&!exactMethod)continue;
            if(wanted&&actual&&!exactMethod)continue;
            const circuit=options.related?null:circuitMatch(a.response,b.response);
            const sameTask=!options.broad&&!options.related&&[...a.thermal].find(task=>b.thermal.has(task));
            if(!options.broad&&!options.related&&a.thermal.size&&b.thermal.size&&!sameTask&&!circuit)continue;
            const goal=overlap(a.target,b.target),relation=overlap(a.signals,b.signals);
            const lexical=overlap(a.body,b.body,weight),ask=overlap(a.ask,b.ask,weight);
            const answer=overlap(a.answer,b.answer,weight),tag=overlap(a.tags,b.tags),choice=overlap(a.options,b.options,weight);
            const operation=overlap(a.operations,b.operations),shared=overlap(a.shared,b.shared);
            const topic=overlap(a.concepts,b.concepts);
            if(options.related&&!topic)continue;
            const detail=!options.broad&&!options.related&&!sameTask&&!circuit?taskCompatibility(a,b,topic,relation,Math.max(lexical,ask),goal,operation):{};
            if(detail.conflict&&!exactMethod)continue;
            const conflict=a.target.size&&b.target.size&&!goal;
            const missingSeries=a.signals.has('series')&&a.target.has('current')&&!b.signals.has('series')&&(options.broad||b.steps!=='chain');
            const taskSupported=operation>0&&(!a.target.size||goal||b.target.size===0||ask>.24);
            const strong=!conflict&&!missingSeries&&(sameTask||goal&&(relation||lexical>.25)||lexical>.48&&ask>.32||tag&&ask>.35||taskSupported);
            const enough=exactMethod||options.related||sameTask||circuit||detail.reason||strong||!conflict&&!missingSeries&&(
                options.broad?(lexical>.1||tag||relation):(lexical>.33&&ask>.29||goal&&relation&&ask>.13||shared&&ask>.25));
            const score=(exactMethod?115:0)+Math.max(0,matches.length-1)*30+(sameTask?60:0)+(detail.score||0)+(strong?70:0)+40*operation+14*shared+32*goal+24*relation+20*ask+
                20*lexical+12*answer+8*tag+6*choice+(options.broad?0:12*topic)-(conflict?50:0)-(missingSeries?32:0);
            const probe=!enough&&!(options.broad&&(lexical>.1||tag||relation));
            if(probe&&(!options.probeIds?.has(q.id)||conflict||missingSeries))continue;
            const circuitPriority=circuit?.priority||0,transfer=!!circuit&&circuitPriority<3&&!sameTask;
            const reason=matches.length?matches.join('、'):exactMethod?wanted.split('·')[1]:sameTask?thermalLabels[sameTask]:circuit?.reason||detail.reason;
            if(!best||best.probe&&!probe||best.probe===probe&&(circuitPriority>best.circuitPriority||circuitPriority===best.circuitPriority&&score>best.score)){
                best={q,score,target:target.label,matched:unit.label,unit,reason,circuitPriority,transfer,exactMethod,probe};
            }
            if(pairs&&reason&&!transfer)pairs[targetIndex].push({targetIndex,candidateIndex,target:target.label||'整题',matched:unit.label||'整题',reason,score});
        }
        if(best){
            if(pairs)best.alignment=matchSubquestions(pairs);
            result.push(best);
        }
    }
    return result.sort((a,b)=>Number(a.probe)-Number(b.probe)||(b.alignment?.length||0)-(a.alignment?.length||0)||b.circuitPriority-a.circuitPriority||b.score-a.score||Number(options.recent?.has(a.q.id)||0)-Number(options.recent?.has(b.q.id)||0)||String(a.q.id).localeCompare(String(b.q.id))).filter(r=>{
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
root.PracticeMatch={rank,rankAsync,units,split,contentKey,matchingKey,focuses,clean,assessmentsFor,hasTaskEvidence,hasConcepts};
if(typeof module!=='undefined')module.exports=root.PracticeMatch;
})(typeof window==='undefined'?globalThis:window);
