'use strict';
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
globalThis.CONCEPT_ASSESSMENT_CATALOG=require('../data/knowledge/concept-assessment-catalog.json');
require('../data/knowledge/concept-assessment.js');
const {rank,units,hasTaskEvidence}=require('../practice-match.js');
const root=path.resolve(__dirname,'..');
const heatConcept='therm_热传递';
const heatOriginal={
    id:'heat-original',stem:'下列关于温度、热量和内能的说法，正确的是（ ）',concept_ids:[heatConcept],
    assessment_ids:['task:热传递改变内能']
};
const heatCandidates=[
    {id:'heat-junior-exam',source:'南京中考试题',sourceNo:'7',concept_ids:[heatConcept],stem:'汤勺放在热汤中，温度升高，内能增大。图示四个事例中改变物体内能的方式与之相同的是（ ）\nA. 冰袋给病人降温\nB. 反复弯折铁丝\nC. 搓手取暖\nD. 钻木取火',answer:'A，冰袋给病人降温通过热传递改变了内能。'},
    {id:'heat-calculation',concept_ids:[heatConcept],assessment_ids:['task:热传递改变内能'],stem:'用热传递改变水的内能，将 2 kg 的水从 20 ℃ 加热到 70 ℃，求水吸收的热量。',answer:'利用 Q=cmΔt 计算。'},
    {id:'heat-modes',concept_ids:[heatConcept],stem:'锅里的水受热时发生对流，题图中还有热辐射。请判断这些事例的热传递方式。'}
];
assert.deepEqual(rank('thermal',heatCandidates,heatOriginal).map(row=>[row.q.id,row.reason]),
    [['heat-junior-exam','判断改变内能的方式']]);
assert.deepEqual(rank('thermal',heatCandidates,heatOriginal,{exclude:new Set(['heat-junior-exam'])}),[]);
assert.ok(rank('thermal',heatCandidates,heatOriginal,{broad:true}).some(row=>row.q.id==='heat-calculation'),'AI still receives broad candidates to judge');
const engine={id:'engine-original',stem:'点燃艾绒，加热简易热机模型。\n（1）从热机结构的角度看，饮料瓶相当于哪些部件？\n（2）模型工作时，气体和叶轮发生了怎样的能量转化？\n（3）该模型属于____（选填“内”或“外”）燃机。'};
const engines=[
    {id:'engine-model',stem:'小华用试管和橡皮塞制作简易热机。\n（1）从热机结构的角度看，试管相当于什么？\n（2）水蒸气的内能转化为哪种能量？\n（3）这台装置应归为内燃机还是外燃机？'},
    {id:'engine-conversion',stem:'在蒸汽机中，做功时蒸汽发生了哪一种能量转化？'},
    {id:'engine-strokes',stem:'汽油机正常工作时，图甲表示四个冲程中的哪个冲程？'},
    {id:'engine-efficiency',stem:'某热机消耗燃料产生热量，计算这台热机的效率。'}
];
const engineRows=rank('thermal-engines',engines,engine);
assert.deepEqual(engineRows.map(r=>r.q.id).sort(),['engine-conversion','engine-model']);
assert.deepEqual(engineRows.filter(r=>r.q.id==='engine-conversion').map(r=>[r.target,r.reason]),
    [['（2）','判断热机中的能量转化']]);
const modelExam={id:'exam-model',stem:`实验台上放着一台用蒸汽驱动的热机演示器。
（1）按热机的结构比较，演示器的铜筒和滑块分别相当于哪些部件？
（2）参考能量转化示意图，指出箭头甲、乙各表示哪一种能量转化。
（3）按燃烧位置分类，这台演示器属于内燃机还是外燃机？`};
const modelVariations=[
    {id:'steam-model',source:'蒸汽驱动变式',stem:`蒸汽从锅炉进入右侧圆筒，促使推杆移动，带动桌面小车前进。
（1）比较热机结构，圆筒和推杆对应什么部件？
（2）推杆带动小车前进时，蒸汽的内能转化为小车的____能。
（3）根据燃料在装置外燃烧这一点，判断它属于内燃机还是外燃机。`},
    {id:'fuel-can-model',source:'缸内燃烧变式',stem:`另一台教学演示器把燃料放在缸体里面，燃烧产生的气体让滑块运动。
（1）根据燃烧位置，判断这个装置属于____（填“内”或“外”）燃机。
（ 2 ）滑块开始运动时，____能转换成____能，对应汽油机的____冲程。
（3）填表对照演示器与四冲程汽油机。
比较项目 | 演示器 | 四冲程汽油机
燃料燃烧的位置 | ____ | 气缸内
与活塞对应的部件 | ____ | 活塞`}
];
const modelBank=[...modelVariations,...Array.from({length:6},(_,i)=>({id:'single-model-'+i,source:'单项练习 '+i,
    stem:`某校使用第${i+1}套热机模型，从热机结构看，容器相当于热机的____，挡块相当于____。`}))];
const modelRows=rank('model-bank',modelBank,modelExam);
assert.deepEqual(modelRows.slice(0,2).map(row=>row.q.id).sort(),['fuel-can-model','steam-model']);
assert.deepEqual(modelRows.find(row=>row.q.id==='fuel-can-model').alignment.map(({target,matched})=>[target,matched]),
    [['（1）','（3）'],['（2）','（2）'],['（3）','（1）']]);
const tableNotInText={...modelVariations[1],stem:modelVariations[1].stem.split('\n比较项目')[0]};
const withoutTable=rank('model-no-table',[tableNotInText],modelExam);
assert.equal(withoutTable[0].alignment.length,2);
assert.ok(withoutTable[0].alignment.some(pair=>pair.target==='（2）'&&pair.reason==='判断热机中的能量转化'));
assert.deepEqual(rank('model-single',modelVariations,{...modelExam,units:[units(modelExam)[1]]}).map(row=>row.q.id).sort(),
    ['fuel-can-model','steam-model']);
const salinity={id:'concentration',stem:'食盐水的盐度越高，导电性越强。把盐水等效为一个电阻，设计测量电路。要求电表示数随盐度上升而增大，下列电路中错误的是（ ）'};
const environmentCircuits=[
    {id:'moisture',source:'湿度测量',stem:'原料含水量用湿度表示。湿度升高时，导电性增强，电源电压固定。下列各电路中，电压表示数随湿度升高而减小的是（ ）'},
    {id:'heating',source:'温控开关',stem:'取暖器的温控开关在温度低于设定值时闭合，在高于设定值时断开，要求温度低时加热电阻工作。下列接线电路中正确的是（ ）'},
    {id:'graph',source:'电阻图像',stem:'把定值电阻和湿敏电阻串联，阻值随湿度变化的曲线如图。电源电压不变，下列说法正确的是（ ）\nA. 湿度提高时，电流表示数增大\nB. 湿度提高时，电流表示数减小'},
    {id:'static',source:'静态计算',stem:'将定值电阻接入电路，已知电源两端电压和电阻值，求电流表的示数。'}
];
const circuitRows=rank('environment-circuits',environmentCircuits,salinity);
assert.deepEqual(circuitRows.slice(0,3).map(({q,transfer})=>[q.id,transfer]),[['moisture',false],['graph',true],['heating',true]]);
assert.ok(rank('heating-transfer',environmentCircuits,environmentCircuits[1]).some(row=>row.q.id==='graph'&&row.transfer));
assert.ok(rank('graph-transfer',environmentCircuits,environmentCircuits[2]).some(row=>row.q.id==='heating'&&row.transfer));
assert.equal(rank('excluded-transfer',environmentCircuits,salinity,{exclude:new Set(['moisture'])}).some(row=>row.q.id==='moisture'),false);
assert.equal(rank('archived-transfer',environmentCircuits.map(q=>q.id==='moisture'?{...q,archivedAsDuplicate:{survivorId:'graph'}}:q),salinity).some(row=>row.q.id==='moisture'),false);
const rows=[
    ['origin','两个电阻串联，电源电压6 V，两个电阻值分别为2 Ω、4 Ω，求电路的电流。','先算总电阻，再用欧姆定律。'],
    ['variant','两根电热丝串联，电源电压12 V，两个电阻值分别为4 Ω和8 Ω，求电路的电流。','I=U/(R1+R2)，结果是1A。'],
    ['direct','电源电压6 V，已知电路总电阻3 Ω，求电流。','I=U/R=2 A。'],
    ['adjust','更换定值电阻后应该如何调节滑片？','保持电压不变。'],
    ['infer','探究电流与电阻的关系，根据实验数据归纳结论。','电流与电阻成反比。']
].map(([id,stem,answer],i)=>({id,stem,answer,type:'计算题',source:'模拟卷',sourceNo:String(i+1),images:[],answerImages:[],tags:[],parts:[],review:'approved'}));
const density={id:'density',stem:'样品的质量为 120 g，体积为 50 cm³，求样品的密度。',concept_ids:['mech_density']};
const densityVariants=[
    {id:'chain',stem:'空杯质量为 80 g，盛水后总质量 120 g，水的体积为 40 cm³，求水的密度。',
        explanation:'先求水的质量：m=120g−80g。再用 ρ=m/V 计算密度。',concept_ids:['mech_density']},
    {id:'direct',stem:'小石块有 36 g 重，排开了 12 cm³ 的水。这块石头的密度是多少？',
        explanation:'ρ=m/V=3g/cm³',concept_ids:['mech_density']},
    {id:'wrong-quantity',stem:'已知ρ=2 g/cm³、体积 40 cm³，求样品的质量。',concept_ids:['mech_density']}
];
assert.deepEqual(rank('density',densityVariants,density).map(row=>row.q.id),['direct']);
assert.match(rank('density',densityVariants,density)[0].reason,/求密度.*直接计算/);
assert.deepEqual(rank('density',densityVariants,density,{related:true}).map(row=>row.q.id).sort(),['chain','direct','wrong-quantity']);
const meters=[
    {id:'voltage',stem:'图中电压表示数为____V。',concept_ids:['elec_voltage']},
    {id:'current',stem:'根据图示指针位置，写出电流表示数。',concept_ids:['elec_current']}
];
assert.deepEqual(rank('meters',meters,{stem:'电流表接入电路。请读出图中仪器的示数。'}).map(row=>row.q.id),['current']);
const experiment={stem:'探究电流与电阻的关系。更换电阻后，应保持哪个物理量不变？',concept_ids:['elec_ohm_law']};
const experiments=[
    {id:'infer',stem:'探究电流和电阻关系，根据表格数据归纳结论。',concept_ids:['elec_ohm_law']},
    {id:'control',stem:'更换定值电阻后调节滑片，使电压表的示数保持相同。说出应保持不变的量。',concept_ids:['elec_ohm_law']}
];
assert.deepEqual(rank('experiments',experiments,experiment).map(row=>row.q.id),['control']);
const reflection={stem:'如图，请根据光的反射定律画出反射光线。',concept_ids:['opt_reflection_law']};
const paths=[
    {id:'reflection-path',stem:'光束照射平面镜，画出镜面反射光线的传播方向。',concept_ids:['opt_reflection_law']},
    {id:'refraction-path',stem:'如图，请根据光的折射定律画出折射光线。',concept_ids:['opt_refraction_law']}
];
assert.deepEqual(rank('paths',paths,reflection).map(row=>row.q.id),['reflection-path']);
const multipart={stem:'有两份样品。\n（1）求第一份样品的密度。\n（2）求第二份样品的质量。',
    explanation:'（1）ρ=m/V。\n（2）先求空瓶与满瓶的差值，再求质量。'};
assert.deepEqual(units(multipart).map(unit=>unit.answer.trim()),['ρ=m/V。','先求空瓶与满瓶的差值，再求质量。']);
assert.equal(hasTaskEvidence({stem:'![原卷切题](data:image/png;base64,AAAA)',concept_ids:['mech_density']}),false);
const server=http.createServer((req,res)=>{
    const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html'));
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
    res.setHeader('content-type',({'.js':'application/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.json':'application/json'}[path.extname(file)]||'application/octet-stream'));
    fs.createReadStream(file).pipe(res);
});
(async()=>{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
    try{
        const context=await browser.newContext(),errors=[],calls=[],inputImages=[];
        let fail=false,hold=false,unblock;
        await context.route('**/ai/chat',async route=>{
            const input=route.request().postDataJSON().messages[1].content;
            const doc=JSON.parse(input[0].text);
            inputImages.push(input.filter(block=>block.type==='image_url').length);
            calls.push(doc);assert(!JSON.stringify(doc).includes('校验学生'));
            if(fail)return route.fulfill({status:503,json:{error:'模拟服务不可用'}});
            if(hold&&doc.id==='direct')await new Promise(resolve=>{unblock=resolve;});
            const value=doc.candidates?{ids:doc.candidates.filter(q=>q.id==='variant').map(q=>q.id)}:
                {parts:doc.parts.map(p=>({task:'求串联电路的电流',steps:['计算总电阻','使用欧姆定律'],evidence:p.stem,image_required:false}))};
            await route.fulfill({json:{content:JSON.stringify(value)}}).catch(error=>{if(doc.id!=='direct')throw error;});
        });
        const score=await context.newPage(),base='http://127.0.0.1:'+server.address().port;
        score.on('pageerror',e=>errors.push(e.message));
        await score.goto(base);await score.evaluate(()=>dataStartupPromise);
        await score.evaluate(async rows=>{
            async function seed(name,store,values){
                const db=await new Promise((resolve,reject)=>{
                    const r=indexedDB.open(name,1);r.onupgradeneeded=()=>{for(const s of store==='workspaces'?[store]:['questions','settings','events'])r.result.createObjectStore(s,{keyPath:'id'});};
                    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
                });
                await new Promise((resolve,reject)=>{const t=db.transaction(store,'readwrite');for(const value of values)t.objectStore(store).put(value);t.oncomplete=resolve;t.onerror=reject;});db.close();
            }
            await seed('PhysicsTrainingBankWorkspaceRegistry','workspaces',[{id:'physics',name:'九年级备考题库',grade:'九年级',academicYear:'2026'}]);
            await seed('PhysicsTrainingBankV1_physics','questions',rows);
            localStorage.setItem('xqfx:bank-last-workspace','physics');
            window.extractCompleteQuestionTextFromPdf=()=>({text:rows[0].stem,fileName:'模拟卷'});
            const student={name:'校验学生',class:'801',subjects:{总分:{score:70,gradeRank:1},物理:{score:50,gradeRank:1,subScores:{1:{score:0,maxScore:2,studentAnswer:'B'}}}}};
            const batch={id:'mid',label:'月考',combinedStudentData:[student],allSubjectHeaders:[{name:'物理'},{name:'总分'}],uploadedPdfs:[]};
            DataPool.batches.push(batch);DataPool.currentBatchId=batch.id;combinedStudentData=[student];allSubjectHeaders=batch.allSubjectHeaders;
        },rows);
        await score.click('[data-tab="tab-personal"]');
        await score.locator('[data-item-subject="物理"]').first().click();
        const holdBankRead=()=>score.evaluate(()=>{
            delete window.resumePracticeRead;
            const bank=window.PhysicsBankWorkspace, read=bank.readForPractice;
            bank.readForPractice=async(...args)=>{
                bank.readForPractice=read;
                await new Promise(resolve=>{window.resumePracticeRead=resolve;});
                return read(...args);
            };
        });
        await holdBankRead();
        await score.evaluate(()=>{
            window.practiceProgress=[];
            const rank=PracticeMatch.rankAsync;
            PracticeMatch.rankAsync=(workspace,questions,query,options,signal,progress)=>rank(
                workspace,questions,query,options,signal,info=>{
                    progress(info);
                    const meter=document.querySelector('#personalItemDialog .practice-loading progress');
                    window.practiceProgress.push({...info,progressMax:meter?.max});
                }
            );
        });
        const itemLink=score.locator('[data-person-practice]').first();
        await itemLink.click();
        const pending=score.locator('#personalItemDialog .practice-loading');
        await pending.getByRole('status').getByText('正在读取题库…',{exact:true}).waitFor();
        assert.equal(await pending.getByRole('progressbar').getAttribute('value'),null);
        assert.equal(await itemLink.getAttribute('aria-busy'),'true');
        assert.equal(await itemLink.evaluate(el=>getComputedStyle(el,'::after').animationName),'practice-search-spin');
        await score.waitForFunction(()=>typeof window.resumePracticeRead==='function');
        await score.evaluate(()=>window.resumePracticeRead());
        const personal=score.locator('#personalItemDialog .practice-panel');
        await personal.locator('article').first().waitFor();
        assert.equal(await pending.count(),0);
        assert.equal(await itemLink.getAttribute('aria-busy'),null);
        assert.deepEqual(await score.evaluate(()=>window.practiceProgress),[
            {stage:'prepare',done:0,total:5,progressMax:5},{stage:'match',done:0,total:5,progressMax:5}
        ]);
        assert.match(await score.locator('#personalItemDialog .practice-original').innerText(),/原题.*\n[\s\S]*两个电阻串联/);
        assert.equal(await score.locator('#personalItemDialog .practice-original + div > .practice-panel').count(),1);
        assert.match(await personal.locator(':scope > .practice-bar strong').innerText(),/^推荐练习/);
        assert.match(await personal.locator('article').first().innerText(),/两根电热丝/);
        assert.equal(await personal.locator('article').getByText(/已知电路总电阻/).count(),0);
        await personal.locator('article').first().getByRole('button',{name:'＋加入试题篮'}).click();
        await itemLink.click();
        await score.evaluate(()=>{
            const bank=window.PhysicsBankWorkspace;
            const read=bank.readForPractice;
            bank.readForPractice=async(...args)=>{
                bank.readForPractice=read;
                return {...await read(...args),questions:[]};
            };
        });
        await itemLink.click();
        const emptyStatus=personal.getByText('本地推荐 · 暂无同考法题',{exact:true});
        await emptyStatus.waitFor();
        assert.equal(await emptyStatus.evaluate(element=>getComputedStyle(element).color),'rgb(185, 28, 28)');
        const bank=await context.newPage();bank.on('pageerror',e=>errors.push(e.message));
        await bank.goto(base+'/question-bank/index.html?workspace=physics');
        await bank.waitForFunction(()=>document.querySelector('#basketCount').textContent==='1道');
        await bank.click('#clearBasketBtn');
        await score.evaluate(()=>{
            document.querySelector('#personalItemDialog').close();
            const row={姓名:'校验学生',班级:'801'},score={row,rate:0,score:0};
            const question={title:'1',scoreHeader:'物理_1（2分）',students:[score]};
            collectiveHeatmapContext={batchId:'mid',subjectName:'物理',threshold:.6,fd:{nameField:'姓名',classField:'班级'},
                rows:[{label:'全班',rows:[row]}],questions:[{q:question,label:'第1题',cells:[{qStudents:[score],avgRate:0}],individualEntry:{affected:[score]}}]};
            showCollectiveHeatmapCellDetail(0,0);
        });
        const practiceActions=score.locator('#studentListModal .collective-detail-roster .collective-practice-actions');
        assert.deepEqual(await practiceActions.getByRole('button').allTextContents(),['推荐练习','AI 个性练习','精准布置篮（0人）','取消全选']);
        await holdBankRead();
        const recommend=practiceActions.getByRole('button',{name:'推荐练习',exact:true});
        await recommend.click();
        const heatProgress=score.locator('[data-heat-results] .practice-loading');
        await heatProgress.getByRole('status').getByText('正在读取题库…',{exact:true}).waitFor();
        assert.equal(await recommend.getAttribute('aria-busy'),'true');
        assert.equal(await recommend.evaluate(el=>getComputedStyle(el,'::after').animationName),'practice-search-spin');
        assert.equal(await heatProgress.getByRole('progressbar').isVisible(),true);
        await score.waitForFunction(()=>typeof window.resumePracticeRead==='function');
        await score.evaluate(()=>window.resumePracticeRead());
        await score.locator('[data-heat-results] article').first().getByRole('button',{name:'＋加入精准布置篮'}).click();
        assert.match(await score.locator('[data-heat-results] article').first().innerText(),/已入精准篮 · 1人/);
        await practiceActions.locator('[data-precision-open]').click();
        await score.locator('.precision-dialog').getByText('校验学生',{exact:true}).waitFor();
        await score.locator('.precision-dialog').getByRole('button',{name:'关闭',exact:true}).click();
        assert.equal(await heatProgress.count(),0);
        assert.equal(await recommend.getAttribute('aria-busy'),null);
        const heatStatus=score.locator('[data-heat-results] > .practice-panel > .practice-bar > [role="status"]');
        assert.equal(await heatStatus.innerText(),'已为 1 人添加练习');
        assert.equal(await heatStatus.getAttribute('data-empty'),null);
        // Exercise the real score header, catalog, batch serializer and detail view.
        let annotated=0;
        await score.route('**/ai/chat',async route=>{
            const data=JSON.parse(route.request().postDataJSON().messages[1].content[0].text);
            if(data.task==='annotate_score_item'){
                annotated++;
                assert(!JSON.stringify(data).includes('校验学生'));
                const concept=data.catalog.find(c=>c[1]==='欧姆定律');
                const value={target:data.target,confidence:'high',conceptIds:[concept[0]],basis:'计算电流'};
                return route.fulfill({json:{content:JSON.stringify(value)}});
            }
            return route.fulfill({status:503,json:{error:'模拟补标后服务中断'}});
        });
        await practiceActions.locator('[data-ai-start]').click();
        await score.locator('[data-key]').fill('MOCK-KEY');
        assert.equal(annotated,0);
        await score.locator('[data-run]').click();
        await score.waitForFunction(()=>document.querySelector('[data-status]').textContent.startsWith('已生成 ')&&document.querySelector('[data-cancel]').disabled);
        assert.equal(annotated,1,await score.locator('[data-results]').innerText());
        assert.equal(await score.evaluate(()=>qkGetMappingParts('1','物理_1（2分）','物理')[0].source),'practice_ai');
        assert.equal(await score.evaluate(()=>localStorage.getItem('physics-practice:mode')||'local'),'local');
        await score.locator('[data-close]').click();
        await score.locator('.ai-practice-dialog').waitFor({state:'detached'});
        assert.match(await score.locator('[data-detail-mapping]').innerText(),/AI 补标.*欧姆定律/);
        await score.unroute('**/ai/chat');
        await score.evaluate(()=>{closeStudentListModal();});
        await score.evaluate(async({heatOriginal,heatCandidates})=>{
            const host=document.createElement('div');
            host.id='thermal-practice-test';
            document.body.append(host);
            await PracticePanel.show(host,heatOriginal,{id:'thermal-fixture',questions:heatCandidates,basket:()=>[],add:()=>{}});
        },{heatOriginal,heatCandidates});
        const thermalRows=score.locator('#thermal-practice-test article');
        assert.equal(await thermalRows.count(),1);
        assert.match(await thermalRows.first().innerText(),/南京中考试题.*同考法：判断改变内能的方式/);
        await score.evaluate(async({salinity,environmentCircuits})=>{
            const host=document.createElement('div');host.id='environment-practice-test';document.body.append(host);
            await PracticePanel.show(host,salinity,{id:'environment-ui',questions:environmentCircuits,basket:()=>[],add:()=>{}});
        },{salinity,environmentCircuits});
        const environmentRows=score.locator('#environment-practice-test article strong');
        assert.match(await environmentRows.nth(0).innerText(),/湿度测量.*同考法/);
        assert.match(await environmentRows.nth(1).innerText(),/电阻图像.*迁移练习/);
        assert.match(await environmentRows.nth(2).innerText(),/温控开关.*迁移练习/);
        await score.evaluate(async({density,densityVariants})=>{
            const host=document.createElement('div');host.id='related-practice-test';document.body.append(host);
            const questions=densityVariants.filter(q=>q.id!=='direct');
            await PracticePanel.show(host,density,{id:'density-fixture',questions,basket:()=>[],add:()=>{}});
        },{density,densityVariants});
        const related=score.locator('#related-practice-test');
        await related.getByText('本地推荐 · 暂无同考法题',{exact:true}).waitFor();
        assert.equal(await related.locator('article').count(),0);
        await related.getByRole('button',{name:'查看同知识点题'}).click();
        await related.getByRole('status').getByText('同知识点题',{exact:true}).waitFor();
        assert.equal(await related.locator('article').count(),2);
        assert.equal(await related.locator('article').getByText(/同考法/).count(),0);
        await related.getByRole('button',{name:'返回同考法推荐'}).click();
        await related.getByText('本地推荐 · 暂无同考法题',{exact:true}).waitFor();
        await score.evaluate(async({modelExam,modelBank})=>{
            const rank=PracticeMatch.rankAsync,profiles=PracticeAPI.profiles;
            window.modelSearches={ranks:0,reads:0,basket:[]};
            PracticeMatch.rankAsync=(...args)=>{window.modelSearches.ranks++;return rank(...args);};
            PracticeAPI.profiles=(...args)=>{window.modelSearches.reads++;return profiles(...args);};
            const host=document.createElement('div');host.id='model-batch-test';document.body.append(host);
            await PracticePanel.show(host,modelExam,{id:'model-batches',questions:modelBank,basket:()=>window.modelSearches.basket,
                add:id=>window.modelSearches.basket.push(id)});
            window.restoreModelSearch=()=>{PracticeMatch.rankAsync=rank;PracticeAPI.profiles=profiles;};
        },{modelExam,modelBank});
        const modelPanel=score.locator('#model-batch-test');
        await modelPanel.locator('article').filter({hasText:'蒸汽驱动变式'}).getByRole('button',{name:'＋加入试题篮'}).click();
        assert.match(await modelPanel.locator('article').filter({hasText:'缸内燃烧变式'}).locator('strong').innerText(),/对应原题 （1）、（2）、（3）/);
        const next=modelPanel.getByRole('button',{name:'换一批'});
        await next.click();
        assert.equal(await modelPanel.locator('.practice-loading').count(),0);
        assert.equal(await modelPanel.locator('article').filter({hasText:/蒸汽驱动变式|缸内燃烧变式/}).count(),0);
        await next.click();
        await modelPanel.getByRole('button',{name:'查看首批'}).click();
        assert.equal(await modelPanel.locator('article').filter({hasText:'蒸汽驱动变式'}).count(),0);
        assert.equal(await modelPanel.locator('article').filter({hasText:'缸内燃烧变式'}).count(),1);
        assert.deepEqual(await score.evaluate(()=>{window.restoreModelSearch();return window.modelSearches;}),{ranks:1,reads:1,basket:['steam-model']});
        // Heatmap recipients belong in the precision basket, not the general basket.
        assert.equal(await bank.locator('#basketCount').innerText(),'0道');
        await bank.locator('[data-similar="origin"]').click();
        const rec=bank.locator('.similar-results .practice-panel').first();
        await rec.locator('article').first().waitFor();
        await rec.getByText('推荐设置',{exact:true}).click();
        const settings=rec.locator('.practice-settings');
        assert.equal(new URL(await settings.locator('a').getAttribute('href')).pathname,'/local-search/');
        assert.deepEqual(await settings.locator('select').first().locator('option').allTextContents(),['本地推荐','DeepSeek','其他 API']);
        await settings.locator('select').first().selectOption('local');
        assert(await settings.locator('input[type=password]').isHidden());
        assert(await settings.getByText(/首次加载约 35 MB/).isVisible());
        await settings.locator('select').first().selectOption('other');
        await settings.locator('select').nth(1).selectOption('glm-5.3-flash');
        await settings.locator('input[type=password]').fill('MOCK-KEY');
        await settings.getByRole('button',{name:'应用'}).click();
        await rec.getByText('AI 推荐',{exact:true}).waitFor();assert.equal(calls.length,2);
        await bank.locator('[data-similar="origin"]').click();
        await rec.getByText('AI 推荐',{exact:true}).waitFor();assert.equal(calls.length,2);
        await rec.getByText('推荐设置',{exact:true}).click();
        hold=true;
        await settings.getByRole('button',{name:'识别细致考点'}).click();
        await settings.getByText('1 / 5',{exact:true}).waitFor();
        await bank.locator('#practiceIndexPause').click();
        await settings.getByText('已暂停',{exact:true}).waitFor();
        hold=false;unblock?.();
        await settings.getByRole('button',{name:'识别细致考点'}).click();
        await settings.getByText('识别完成',{exact:true}).waitFor();
        assert.equal(calls.filter(doc=>doc.id==='adjust').length,1,'completed profiles are kept when resuming');
        await score.evaluate(async()=>{
            window.extractCompleteQuestionTextFromPdf=()=>({text:'',fileName:'扫描原卷'});
            window.notebookReviewStatus=()=>true;
            window.notebookReviewedSnapshots=async()=>[document.createElement('canvas').toDataURL()];
            PracticeAPI.remember({...AiPracticeCore.presets['glm-5.3-flash'],apiKey:'MOCK-KEY'});
            const host=document.createElement('div');host.id='image-only-practice';document.body.append(host);
            await PracticePanel.fromExam(host,{batchId:'mid',subjectName:'物理',itemName:'3'},[],'',{originalFirst:true});
        });
        await score.locator('#image-only-practice .practice-original img').waitFor();
        assert(inputImages.some(count=>count>0),'confirmed original crop reaches the mock vision model');
        fail=true;
        await bank.locator('[data-similar="infer"]').click();
        await bank.getByText(/本地推荐 · 模拟服务不可用/).waitFor();
        assert.deepEqual(errors,[]);
        console.log('PASS two-click individual and heatmap recommendations, cross-grade basket, AI cache, pause/resume and local fallback');
    }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
