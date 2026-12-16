(function(root){
'use strict';
const core=root.AiPracticeCore,match=root.PracticeMatch,scriptUrl=document.currentScript.src,keys=new Map();
let worker,dbPromise;
function host(cfg){try{return new URL(cfg.baseUrl).origin;}catch{return '';}}
function sharedPort(){
    if(!worker&&root.SharedWorker)try{worker=new root.SharedWorker(new URL('practice-session.js',scriptUrl));worker.port.start();}catch{}
    return worker?.port;
}
function config(){
    let saved={};try{saved=JSON.parse(localStorage.getItem('practiceAiConfig'))||{};}catch{}
    const cfg=core.settings(saved);return {...cfg,apiKey:keys.get(host(cfg))||''};
}
function remember(cfg){
    const origin=host(cfg);
    if(!origin)throw Error('请核对接口地址');
    keys.set(origin,cfg.apiKey);sharedPort()?.postMessage({host:origin,value:cfg.apiKey});
    localStorage.setItem('practiceAiConfig',JSON.stringify({baseUrl:cfg.baseUrl,model:cfg.model,vision:cfg.vision}));
}
async function sessionConfig(){
    const cfg=config(),port=sharedPort();
    if(cfg.apiKey||!port||!host(cfg))return cfg;
    const channel=new MessageChannel();
    cfg.apiKey=await new Promise(resolve=>{
        const finish=value=>{clearTimeout(timer);channel.port1.close();resolve(value||'');};
        const timer=setTimeout(()=>finish(''),400);
        channel.port1.onmessage=e=>finish(e.data);
        port.postMessage({host:host(cfg)},[channel.port2]);
    });
    if(cfg.apiKey)keys.set(host(cfg),cfg.apiKey);
    return cfg;
}
function database(){
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
        const request=indexedDB.open('PhysicsPracticeDerivedV1',1);
        request.onupgradeneeded=()=>{request.result.createObjectStore('profiles');request.result.createObjectStore('results');};
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
    }).catch(error=>{dbPromise=null;throw error;});
    return dbPromise;
}
async function read(store,key,all=false){
    const db=await database();
    return new Promise((resolve,reject)=>{const rows=db.transaction(store).objectStore(store),req=all?rows.getAll(key):rows.get(key);
        req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
}
async function save(store,key,value){
    const db=await database();
    return new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(value,key);
        tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
}
const scope=bank=>bank.id||'legacy-archive';
const media=list=>[...new Set((list||[]).map(i=>typeof i==='string'?i:i?.useRedraw&&i.redrawPng?i.redrawPng:i?.data||i?.src||'').filter(src=>/^data:image\//.test(src)))];
const questionMedia=q=>media([...(q.images||[]),...(q.answerImages||[]),...(q.parts||[]).flatMap(part=>[...(part.images||[]),...(part.answerImages||[])])]);
const signature=q=>core.hash([3,match.contentKey(q),questionMedia(q)]);
async function profiles(bank){
    const id=scope(bank),rows=await read('profiles',IDBKeyRange.bound([id],[id,[]]),true);
    const known=new Map(rows.map(row=>[row.id,row])),current=new Map();
    for(const q of bank.questions){const row=known.get(q.id);if(row?.signature===signature(q))current.set(q.id,row.parts);}
    return current;
}
function payload(q){return {id:q.id,stem:match.clean(q.stem),answer:match.clean(q.answer),parts:q.units||match.units(q)};}
function messages(instruction,body,pictures){
    const content=[{type:'text',text:JSON.stringify(body)}];
    for(const {label,url} of pictures)content.push({type:'text',text:label},{type:'image_url',image_url:{url}});
    return [{role:'system',content:instruction},{role:'user',content}];
}
async function describe(q,cfg,signal){
    const input=payload(q),pictures=questionMedia(q).map(url=>({label:'本题配图或解析图',url}));
    const instruction='你是初中物理命题教师。逐小问按parts顺序提取设问目标、必要解题步骤、题干或解析的原文依据及是否依赖题图。图片缺信息时标注不确定。只返回 JSON {"parts":[{"task":"具体操作","steps":["必要步骤"],"evidence":"原文依据","image_required":false}]}。不得增删单元。';
    const reply=await core.chat(cfg,messages(instruction,input,pictures),signal);
    let result;
    try{result=core.parse(reply);}catch(error){error.code='invalid_profile';throw error;}
    if(!Array.isArray(result.parts)||result.parts.length!==input.parts.length||!result.parts.every(p=>typeof p?.task==='string'&&p.task.trim()&&Array.isArray(p.steps)&&p.steps.every(x=>typeof x==='string')&&typeof p.evidence==='string')){
        const error=Error('模型未按小问返回考点，请重试');error.code='invalid_profile';throw error;
    }
    return result.parts.map(p=>({task:p.task.slice(0,600),steps:p.steps.slice(0,8).map(step=>step.slice(0,350)),evidence:p.evidence.slice(0,600),image_required:!!p.image_required}));
}
async function targetUnits(bank,q,notes,cfg,signal,{cacheOnly=false}={}){
    const units=q.units||match.units(q,notes.get(q.id));
    if(notes.has(q.id)||units.every(u=>u.task?.trim()))return units;
    const key=[scope(bank),'target',core.hash([signature(q),units,cfg.model,cfg.baseUrl,cfg.vision])];
    let parts=await read('results',key);
    if(!parts&&cacheOnly)return null;
    if(!parts){parts=await describe({...q,units},cfg,signal);await save('results',key,parts);}
    return units.map((unit,i)=>({...unit,task:[parts[i].task,...parts[i].steps].join(' ')}));
}
async function indexBatch(bank,items,cfg,signal,progress){
    const known=await profiles(bank);
    let done=0,failed=0;
    for(const q of items){
        if(signal.aborted)break;
        if(!known.has(q.id)){
            let parts;
            try{parts=await describe(q,cfg,signal);}
            catch(e){if(signal.aborted)break;if(e.code!=='invalid_profile')throw e;failed++;}
            if(signal.aborted)break;
            if(parts)await save('profiles',[scope(bank),q.id],{id:q.id,signature:signature(q),parts});
        }
        progress(++done,failed);
    }
    return failed;
}
async function select(bank,q,rows,cfg,signal,preferredDifficulty){
    const pool=rows.slice(0,12),allowed=new Map(pool.map(row=>[row.q.id,row]));
    if(!pool.length)return [];
    const key=[scope(bank),core.hash([signature(q),q.units,cfg.model,cfg.baseUrl,cfg.vision,preferredDifficulty,pool.map(row=>[row.q.id,signature(row.q),row.unit,row.q.difficulty])])];
    const previous=await read('results',key);
    if(previous&&previous.every(id=>allowed.has(id)))return previous.map(id=>allowed.get(id));
    const pictures=questionMedia(q).map(url=>({label:'原题',url}));
    const candidates=pool.map(row=>{
        for(const url of questionMedia(row.q))pictures.push({label:'候选题 '+row.q.id,url});
        return {...payload(row.q),matchedTask:row.unit,difficulty:row.q.difficulty||'未评定'};
    });
    const instruction='你是初中物理教师。从候选中选最多3道变式。比较原题小问和候选实际必须完成的步骤，排除仅同章节、已给出关键中间量或多出明显难点的题。多个小问可覆盖不同技能。有 preferredDifficulty 时，考法同样匹配的候选优先选该难度。缺少该难度时可选相近难度，不因难度牺牲考法。不推断学生具体错因。只返回 JSON {"ids":["候选ID"]}，没有合适题返回空数组。';
    const value=core.parse(await core.chat(cfg,messages(instruction,{target:payload(q),candidates,preferredDifficulty},pictures),signal));
    if(!Array.isArray(value.ids)||value.ids.length>3||new Set(value.ids).size!==value.ids.length||value.ids.some(id=>!allowed.has(id)))throw Error('模型返回了候选范围外的题目');
    await save('results',key,value.ids);
    return value.ids.map(id=>allowed.get(id));
}
root.PracticeAPI={config,sessionConfig,remember,profiles,targetUnits,indexBatch,select,media};
})(window);
