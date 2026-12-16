(function(root){
'use strict';
const match=root.PracticeMatch,api=root.PracticeAPI,core=root.AiPracticeCore,indexing=new Map();
const scriptRoot=new URL('./',document.currentScript?.src||document.baseURI);
const isLocal=mode=>mode==='local'||mode==='semantic';
const modeKey='physics-practice:mode';
function savedMode(){
    const value=localStorage.getItem(modeKey);
    if(value==='semantic')localStorage.setItem(modeKey,'local');
    return value==='custom'||Object.hasOwn(core.presets,value)?value:'local';
}
const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text)node.textContent=text;if(cls)node.className=cls;return node;};
function button(text,action){const node=el('button',text);node.type='button';node.onclick=action;return node;}
function searchFeedback(text){
    const node=el('div',null,'practice-loading');
    const header=el('div',null,'practice-loading-heading'),label=el('span'),count=el('span');
    const bar=el('progress');
    label.role='status';count.setAttribute('aria-hidden','true');bar.setAttribute('aria-label','推荐练习进度');
    header.append(label,count);node.append(header,bar);
    function update(message,done,total){
        if(label.textContent!==message)label.textContent=message;
        if(total>0){
            count.textContent=done.toLocaleString()+' / '+total.toLocaleString()+' 道';
            bar.max=total;bar.value=done;
        }else{
            count.textContent='';bar.removeAttribute('value');
        }
    }
    update(text);return {node,update};
}
function afterPaint(){
    return new Promise(resolve=>{
        if(document.hidden)setTimeout(resolve,0);
        else requestAnimationFrame(()=>setTimeout(resolve,0));
    });
}
function label(form,text,input){const node=el('label',text+' ');node.append(input);form.append(node);return node;}
function option(select,value,text){const node=el('option',text);node.value=value;select.append(node);}
function rich(host,text){
    if(root.PhysicsMathContent)host.innerHTML=root.PhysicsMathContent.html(text||'');
    else host.textContent=text||'';
}
function images(host,list){for(const src of api.media(list)){const image=el('img');image.src=src;image.alt='题图';image.loading='lazy';host.append(image);}}
function setup(host,bank,refresh,title='推荐设置'){
    const details=el('details'),form=el('div',null,'practice-settings');
    details.append(el('summary',title),form);host.append(details);
    const mode=el('select'),provider=el('select'),saved=savedMode();
    option(mode,'local','本地推荐');option(mode,'deepseek','DeepSeek');option(mode,'other','其他 API');
    for(const [id,preset] of Object.entries(core.presets))if(id!=='deepseek')option(provider,id,preset.label);
    option(provider,'custom','自定义 API');
    label(form,'方式',mode);const advanced=label(form,'模型',provider);
    mode.value=['local','deepseek'].includes(saved)?saved:'other';
    if(mode.value==='other')provider.value=saved;
    const chosen=()=>mode.value==='other'?provider.value:mode.value;
    const base=el('input'),model=el('input'),vision=el('input'),key=el('input');
    vision.type='checkbox';key.type='password';key.autocomplete='off';
    const custom=el('span');label(custom,'地址',base);label(custom,'模型',model);label(custom,'支持图片',vision);form.append(custom);
    const credential=label(form,'API Key',key),status=el('span');
    const hint=el('small','无需密钥。自动优化题意匹配，首次加载约 35 MB。');form.append(hint);status.role='status';
    const compare=el('a','对比推荐效果');
    compare.href=new URL('local-search/',scriptRoot).href;compare.target='_blank';compare.rel='noopener';form.append(compare);
    let serial=0;
    async function fields(){
        const current=++serial,preset=core.presets[chosen()]||api.config();
        advanced.hidden=mode.value!=='other';
        base.value=preset.baseUrl;model.value=preset.model;vision.checked=preset.vision;
        compare.hidden=!isLocal(mode.value);custom.hidden=chosen()!=='custom';credential.hidden=isLocal(mode.value);hint.hidden=!isLocal(mode.value);key.value='';if(isLocal(mode.value))return;
        const cfg=await api.sessionConfig();
        try{if(current===serial&&!key.value&&new URL(cfg.baseUrl).origin===new URL(base.value).origin)key.value=cfg.apiKey;}catch{}
    }
    mode.onchange=provider.onchange=fields;base.oninput=()=>{serial++;key.value='';};void fields();
    function apply(){
        if(!isLocal(mode.value)){
            const url=new URL(base.value);
            if(!/^https?:$/.test(url.protocol)||url.username||url.password||url.search||url.hash||!key.value.trim()||!model.value.trim())throw Error('请核对接口地址、模型和密钥');
            api.remember({baseUrl:url.href.replace(/\/$/,''),model:model.value.trim(),vision:vision.checked,apiKey:key.value.trim()});
        }
        localStorage.setItem(modeKey,chosen());
    }
    form.append(button('应用',()=>{try{apply();details.open=false;void refresh();}catch(e){status.textContent=e.message;}}));
    if(bank.indexItems){
        const scope=el('select');option(scope,'batch','本批新题');option(scope,'all','当前题库');
        if(!bank.indexItems.length){scope.options[0].disabled=true;scope.value='all';}
        const start=button('识别细致考点',async()=>{
            const active=indexing.get(bank.id);
            if(active){active.controller.abort();return;}
            let job;
            function update(text){status.textContent=text;bank.indexStatus?.(text,indexing.get(bank.id)?.controller);}
            try{
                if(isLocal(mode.value))throw Error('批量识别细致考点需选择 API 模型，本地推荐无需此步骤。');
                const items=(scope.value==='batch'?bank.indexItems:bank.questions).filter(q=>!q.archivedAsDuplicate);
                if(!items.length)throw Error('当前范围没有可识别的题目');
                apply();job={controller:new AbortController()};indexing.set(bank.id,job);start.textContent='暂停识别';
                const signal=job.controller.signal;update('0 / '+items.length);
                const failed=await api.indexBatch(bank,items,await api.sessionConfig(),signal,(n,errors)=>update(n+' / '+items.length+(errors?'，待重试 '+errors+' 道':'')));
                status.textContent=signal.aborted?'已暂停':failed?'识别结束，待重试 '+failed+' 道':'识别完成';
            }catch(e){status.textContent=job?.controller.signal.aborted?'已暂停':e.message;}
            finally{if(job){indexing.delete(bank.id);start.textContent='识别细致考点';update(status.textContent);}}
        });
        details.addEventListener('toggle',()=>{start.textContent=indexing.has(bank.id)?'暂停识别':'识别细致考点';});
        form.append(scope,start);
        const sync=()=>{scope.hidden=start.hidden=isLocal(mode.value)&&!indexing.has(bank.id);};
        mode.addEventListener('change',sync);sync();
    }
    form.append(status);return details;
}
function recentIds(events,scope){
    if(!scope.people?.length)return new Set();
    const history=root.PracticeExportHistory,keys=new Set(scope.people.map(person=>history.personKey(scope.workspace,person))),ids=new Set();
    for(const event of events||[]){
        const record=history.normalize(event);
        if(!record||Date.parse(record.date)<Date.now()-30*864e5)continue;
        for(const person of record.recipients)if(keys.has(history.personKey(record.scoreWorkspaceId,person)))for(const id of person.itemIds)ids.add(id.split('::')[0]);
    }
    return ids;
}
function showTier(head,tier){
    if(!tier)return;
    const note=el('span',tier.goal+' · '+tier.difficulty+'题优先','practice-tier');
    note.title='根据热力图当前行调整难度偏好，优先保证考法匹配。';
    head.append(note);
}
async function show(host,query,bank,scope={}){
    if(!scope.life)host._practice?.abort();
    const life=scope.life||new AbortController();host._practice=life;
    const feedback=scope.feedback||searchFeedback('正在读取题库信息…');
    const panel=el('section',null,'practice-panel'),head=el('div',null,'practice-bar'),status=el('span'),list=el('div');
    status.role='status';head.append(el('strong',scope.label||'推荐练习'),status);panel.append(head,list);host.replaceChildren(panel);
    const tier=root.LocalPractice?.tier(scope.groupLabel);
    if(!scope.grouped)showTier(head,tier);
    if(!scope.originalShown&&(query.stem||query.loadImages||query.images?.length)){
        const original=el('details');original.append(el('summary','原题对照'));panel.append(original);
        const text=el('div');rich(text,query.stem);original.append(text);
        original.addEventListener('toggle',async()=>{if(!original.open||original.dataset.loaded)return;
            original.dataset.loaded='true';try{images(original,query.images||await query.loadImages?.());}catch(e){original.append(el('p',e.message));}});
    }
    const precision=scope.precision&&root.PrecisionPractice;
    const basket=()=>bank.basket?bank.basket():root.PracticeBasket.selected(bank.id);
    const excludedBasket=()=>precision?[]:basket();
    let shown=[],request,related=false;
    let engaged=false;
    // A teacher may be reading the answer or about to click Add. Do not move cards underneath them.
    for(const event of ['pointerover','pointerdown','focusin','keydown','click'])list.addEventListener(event,()=>{engaged=true;});
    const excluded=new Set(),excludedRelated=new Set(),localResults=new Map();
    const more=button('换一批',()=>{const skipped=related?excludedRelated:excluded;for(const row of shown)skipped.add(row.q.id);void refresh();});
    const relatedToggle=button('查看同知识点题',()=>{related=!related;void refresh();});
    relatedToggle.hidden=true;head.append(more,relatedToggle);
    if(precision&&!scope.grouped){
        const open=button('精准布置篮',()=>precision.open());open.dataset.precisionOpen='';open.onclick=null;head.append(open);precision.updateBadges();
    }else if(!precision&&!bank.add){
        const link=el('a','试题篮'),url=new URL('question-bank/index.html',location.href);
        url.searchParams.set('workspace',bank.id||'legacy-archive');
        if(scope.workspace)url.searchParams.set('scoreWorkspace',scope.workspace);
        if(scope.batchId)url.searchParams.set('scoreBatch',scope.batchId);
        link.href=url.href;link.target='_blank';link.rel='noopener';head.append(link);
    }
    if(!scope.grouped)setup(head,bank,()=>{localResults.clear();excluded.clear();excludedRelated.clear();related=false;return refresh();});
    life.signal.addEventListener('abort',()=>request?.abort());
    function offerText(){
        const field=el('textarea');field.rows=2;field.placeholder='粘贴本题题干或输入具体考法';
        field.setAttribute('aria-label',scope.label+' · 补充原题');
        const retry=button('本地检索',()=>{
            const text=field.value.trim();
            if(!text)return field.focus();
            query.stem=text;query.units=[{stem:text,label:'',tags:[]}];query.assessmentsByUnit=[[]];
            localResults.clear();related=false;excluded.clear();void refresh(true);
        });
        const block=el('div',null,'practice-bar');block.append(field,retry);list.append(block);
    }
    function render(rows){
        for(const row of rows){
            const {q,target,matched,reason,alignment,transfer}=row;
            const article=el('article'),top=el('div',null,'practice-bar'),stem=el('div');
            const matches=alignment?.length>1?[
                '匹配小问 '+alignment.map(pair=>pair.matched).join('、'),
                '对应原题 '+alignment.map(pair=>pair.target).join('、'),
                '同考法：'+[...new Set(alignment.map(pair=>pair.reason))].join('、')
            ]:[matched?'匹配小问 '+matched:'',target?'对应原题 '+target:'',reason?(transfer?'迁移练习：':'同考法：')+reason:''];
            top.append(el('strong',[q.source||'题库',q.sourceNo?'第'+q.sourceNo+'题':'',...matches].filter(Boolean).join(' · ')));
            const badge=el('span',q.difficulty||'难度未评定','practice-difficulty');
            if(tier&&tier.difficulty===q.difficulty)badge.classList.add('preferred');
            top.prepend(badge);
            const plus=button(precision?'＋加入精准布置篮':'＋加入试题篮',()=>{try{
                if(precision){
                    const result=precision.add({bankId:bank.id??null,bankName:bank.name,workspace:scope.workspace,batchId:scope.batchId,batchLabel:scope.batchLabel,subject:scope.subject,itemName:scope.itemName,groupLabel:scope.groupLabel,question:q,people:scope.getPeople?scope.getPeople():scope.people});
                    if(result.added)root.LocalPractice?.learn(row,rows);
                    plus.textContent='已入精准篮 · '+result.count+'人';status.textContent=result.added?'已为 '+result.added+' 人添加练习':'所选学生已有该题';return;
                }
                if(!root.PracticeBasket.blocked(basket(),q.id)){if(bank.add)bank.add(q.id);else root.PracticeBasket.add(bank.id,q.id);root.LocalPractice?.learn(row,rows);}
                plus.textContent='已入篮';plus.disabled=true;
            }catch(e){status.textContent=e.message;}});
            if(precision)plus.dataset.precisionAdd='';
            top.append(plus);rich(stem,q.stem);article.append(top,stem);images(article,q.images);
            const answer=el('details'),text=el('div');rich(text,[q.answer,q.explanation||q.analysis].filter(Boolean).join('\n'));
            answer.append(el('summary','答案与解析'),text);images(answer,q.answerImages);article.append(answer);list.append(article);
        }
    }
    function display({rows,selected,caption,source,hasEvidence,hasConcepts},skipped){
        const inBasket=new Set(excludedBasket().map(id=>id.split('::')[0]));
        const available=rows.filter(row=>!skipped.has(row.q.id)&&!inBasket.has(row.q.id));
        shown=selected?selected.filter(row=>!inBasket.has(row.q.id)):available.slice(0,3);
        const empty=related?'暂无同知识点题':source==='ai'?'暂无合适题':hasEvidence?'暂无同考法题':'原题缺少可用文字或考法标注';
        list.replaceChildren();render(shown);
        status.textContent=shown.length?caption:related?empty:caption+' · '+empty;
        if(!shown.length&&!hasEvidence&&!related&&query.loadImages)offerText();
        if(shown.length)delete status.dataset.empty;
        else status.dataset.empty='true';
        relatedToggle.textContent=related?'返回同考法推荐':'查看同知识点题';
        relatedToggle.hidden=!related&&(source==='ai'||shown.length>0||!hasConcepts);
        more.disabled=!shown.length||available.length<=shown.length;
        if(skipped.size&&more.disabled)list.append(button('查看首批',()=>{skipped.clear();void refresh();}));
    }
    async function refresh(forceLocal=false){
        const skipped=related?excludedRelated:excluded;
        const cached=localResults.get(related);
        if(cached){display(cached,skipped);return;}
        engaged=false;request?.abort();request=new AbortController();const signal=request.signal;
        const alive=()=>!signal.aborted&&!life.signal.aborted&&host.isConnected;
        const rank=(target,options)=>match.rankAsync(bank.id,bank.questions,target,options,signal,({stage,done,total})=>{
            const label=stage==='prepare'?'正在整理候选题':'正在匹配相似题';
            feedback.update(label,done,total);
        });
        list.replaceChildren();shown=[];more.disabled=true;relatedToggle.disabled=true;delete status.dataset.empty;
        status.textContent='';list.setAttribute('aria-busy','true');
        feedback.update('正在读取题库信息…');list.before(feedback.node);
        try{
            const mode=forceLocal?'local':savedMode(),notes=scope.profiles||await api.profiles(bank).catch(()=>new Map());
            if(!alive())return;
            const options={annotations:notes,recent:recentIds(bank.events,scope)};
            let target=query;
            if(notes.has(query.id)){
                const units=match.units(query,notes.get(query.id));
                target={...query,units:query.units?query.units.map(unit=>units.find(entry=>entry.partId===unit.partId)||unit):units};
            }
            let rows,selected,refinement,caption='本地推荐',source='local';
            let reused=false;
            if(isLocal(mode)&&query.loadImages&&!match.hasTaskEvidence(target)){
                // Only read previously identified tasks for the exact same text and images.
                // No connection, key lookup or automatic API request in local modes.
                try{
                    query.images??=await query.loadImages();
                    const units=await api.targetUnits(bank,{...target,images:query.images},notes,api.config(),signal,{cacheOnly:true});
                    if(units&&alive()){target={...target,units};reused=true;}
                }catch{}
                if(!alive())return;
            }
            if(!related&&!isLocal(mode))try{
                feedback.update('AI 正在分析原题…');
                const cfg=await api.sessionConfig();
                if(query.loadImages&&!query.images)query.images=await query.loadImages();
                if(!query.stem&&!query.images?.length&&!query.units?.some(u=>u.stem||u.task))throw Error('缺少原题文字或已确认题图');
                const input={...target,images:query.images};
                const units=await api.targetUnits(bank,input,notes,cfg,signal),enriched={...input,units};
                target=enriched;
                const exclude=new Set([...excludedBasket().map(id=>id.split('::')[0]),...skipped]);
                rows=await rank(enriched,{...options,exclude,broad:true});
                feedback.update('AI 正在从候选中筛选练习…');
                selected=await api.select(bank,enriched,rows,cfg,signal,tier?.difficulty);caption='AI 推荐';source='ai';
                if(scope.grouped&&!selected.length){
                    selected=undefined;source='local';caption='AI 未选中 · 本地备选';
                }
            }catch(e){if(!alive())return;caption='本地推荐 · '+e.message;}
            const hasEvidence=match.hasTaskEvidence(target);
            if(!selected&&isLocal(mode)&&root.LocalPractice&&(related||hasEvidence)){
                try{
                    const initial=await root.LocalPractice.recommend(bank.id,bank.questions,target,
                        {...options,related,group:scope.groupLabel||'',automatic:true},signal,({stage,done,total})=>{
                            feedback.update(({index:'建立本地索引',prepare:'正在整理候选题',model:'正在加载本地语义模型',semantic:'正在比较题意'})[stage]||'正在匹配相似题',done,total);
                        });
                    rows=initial.rows;refinement=initial.refinement;
                    if(refinement)caption='本地推荐 · 正在优化';
                }catch(e){
                    if(!alive())return;
                    rows=await rank(target,{...options,related});caption='已用原版匹配';
                }
            }else if(!selected)rows=related||hasEvidence?await rank(target,{...options,related}):[];
            if(!alive()){refinement?.catch(()=>{});return;}
            if(related)caption='同知识点题';
            if(reused)caption+=' · 复用已识别考点';
            const result={rows,selected,caption,source,hasEvidence,hasConcepts:source==='local'&&match.hasConcepts(target)};
            if(source==='local')localResults.set(related,result);
            display(result,skipped);
            if(refinement){
                const tab=related;
                if(!rows.length){status.textContent=caption;delete status.dataset.empty;relatedToggle.hidden=true;}
                refinement.then(final=>{
                    if(!alive()||localResults.get(tab)!==result)return;
                    const suffix=final.stats.fallback?' · 语义模型不可用':final.rows[0]?.probe?' · 语义相近，请核对考法':'';
                    const next={...result,rows:final.rows,caption:'本地推荐'+suffix+(reused?' · 复用已识别考点':'')};
                    localResults.set(tab,next);
                    if(tab!==related)return;
                    if(!shown.length||!engaged&&!skipped.size)display(next,skipped);
                    else if(status.textContent.startsWith('本地推荐 · 正在优化'))status.textContent=next.caption;
                }).catch(error=>{if(alive()&&tab===related)status.textContent='本地推荐 · '+error.message;});
            }
        }catch(e){if(alive())status.textContent='推荐失败 · '+e.message;}
        finally{if(alive()){relatedToggle.disabled=false;feedback.node.remove();list.removeAttribute('aria-busy');}}
    }
    await refresh();
}
function showExamOriginal(host,item,query,feedback){
    const original=el('section',null,'practice-original');
    original.setAttribute('aria-label','原题');
    const body=el('div'),text=el('div',null,'practice-original-text');
    if(query.stem)rich(text,query.stem);
    else text.textContent='正在读取原卷切题…';
    body.append(text);
    original.append(el('h4','原题 · '+item.itemName),body);
    const results=el('div');results.append(feedback.node);host.replaceChildren(original,results);

    async function load(){
        try{
            let pictures=api.media(await query.loadImages());
            if(!pictures.length&&(!query.stem||query.sourceNos.length===1)){
                pictures=api.media(await root.getErrorNotebookQuestionSnapshots?.(item));
            }
            if(!original.isConnected)return;
            if(pictures.length){body.replaceChildren();images(body,pictures);}
            else if(!query.stem)text.textContent='暂无可显示的原题。请检查本次考试的原卷或切题复核记录。';
        }catch{
            if(!query.stem)text.textContent='原卷切题读取失败。';
        }
    }
    void load();
    return results;
}
function splitExamText(text,number){
    // Some PDF parsers join consecutive numbered questions on one line.
    const value=String(text||'');
    const marks=[...value.matchAll(/(?:^|[\n。！？]|\s)(?:[#*]+\s*)?(?:第\s*)?(\d{1,3})\s*(?:题|[.．、](?!\d))(?=\s*(?:[（(]\s*\d+\s*分|[\u3400-\u9fff]))/g)];
    const at=marks.findIndex(m=>Number(m[1])===Number(number));
    if(at<0)return marks.length?'':value;
    return value.slice(marks[at].index,marks[at+1]?.index).trim();
}
async function examQuery(batch,item,key,major,majors,original,exact,minors,context){
    const grouped=majors.length>1;
    const ref=grouped?{...item,paperMajor:String(major)}:item;
    const question=grouped?String(major):key;
    const labels=grouped?[question]:item.recommendationItemNames?.length?item.recommendationItemNames:[key];
    const tags=labels.flatMap(value=>root.AiPracticeUI?.helpers.tags(batch,item.subjectName,value)||[]);
    let stem=original.text||(!grouped&&item.stemMarkdown)||'';
    if(grouped)stem=splitExamText(stem,major);
    const hasText=text=>/[\u3400-\u9fff]{2}/.test(match.clean(text).replace(/\s/g,'').replace(/如图所示|如图|见图/g,''));
    if(!hasText(stem)&&major){
        for(const pdf of batch.uploadedPdfs||[]){
            if(!pdf.markdown||original.fileName&&pdf.fileName!==original.fileName||
               pdf.detectedSubject&&!pdfSubjectMatches(pdf.detectedSubject,item.subjectName))continue;
            const recovered=root.AiPracticeRules?.recovery(pdf.markdown,major);
            if(hasText(recovered)){stem=splitExamText(recovered,major);break;}
        }
        if(!hasText(stem)&&root.notebookReviewedText){
            try{
                const recovered=await root.notebookReviewedText(ref);
                if(hasText(recovered))stem=grouped?splitExamText(recovered,major):recovered;
            }catch(error){console.warn('原题文字层无法读取',error.message);}
        }
    }
    const parts=match.split(stem).filter((part,i)=>!exact||minors.has(i+1));
    const record=batch.notebookCropReviews?.[JSON.stringify([item.subjectName,String(major)])];
    let imageLoad;
    const query={stem,source:original.fileName||record?.fileName||item.sourceFileName,sourceNo:major||context.questionNo,sourceNos:majors,
        loadImages:()=>imageLoad??=Promise.resolve().then(async()=>root.notebookReviewStatus?.(ref)?await root.notebookReviewedSnapshots(ref)||[]:[])
            .catch(error=>{imageLoad=null;throw error;})};
    const conceptIds=grouped?tags.map(t=>t.conceptId):context.targets.map(t=>t.conceptId);
    if(parts.length)query.units=parts.map(p=>{
        const tag=tags.find(tag=>tag.part===p.label);
        return {stem:p.stem,context:p.sharedContext,label:p.label,tags:tag?.conceptId?[tag.conceptId]:conceptIds,task:tag?.taskContext?.task||''};
    });
    else{
        const focus=exact?labels.map(value=>extractQuestionTextFromPdf(batch,item.subjectName,value)).filter(Boolean).join('\n'):stem;
        query.units=(tags.length?tags:[{}]).map(tag=>({label:tag.part||'',stem:focus||tag.taskContext?.task||'',context:exact?stem:'',
            task:tag.taskContext?.task||'',tags:[tag.conceptId,...conceptIds].filter(Boolean)}));
    }
    query.assessmentsByUnit=query.units.map(unit=>{
        const scoped=tags.filter(tag=>tag.part===unit.label);
        return (scoped.length?scoped:query.units.length===1?tags:[]).flatMap(tag=>tag.assessmentIds||[]);
    });
    return query;
}
async function showGroup(host,queries,bank,scope){
    const frame=el('section',null,'practice-panel'),head=el('div',null,'practice-bar'),grid=el('div',null,'practice-by-major');
    frame.append(head,grid);host.replaceChildren(frame);
    head.append(el('strong',scope.label),el('span','合并计分 · 按原题分别推荐'));
    showTier(head,root.LocalPractice?.tier(scope.groupLabel));
    if(scope.precision&&root.PrecisionPractice){
        const open=el('button','精准布置篮');open.dataset.precisionOpen='';head.append(open);root.PrecisionPractice.updateBadges();
    }
    let current;
    const run=async()=>{
        current?.abort();
        const life=current=new AbortController();
        const holders=queries.map(q=>{
            const box=el('div','第'+q.sourceNo+'题 · 等待检索');
            box.dataset.paperMajor=q.sourceNo;return box;
        });
        grid.replaceChildren(...holders);
        // Sequential requests share the bank index and cannot saturate the API.
        const profiles=await api.profiles(bank).catch(()=>new Map());
        for(const [i,q]of queries.entries()){
            if(life.signal.aborted||!host.isConnected)return;
            try{
                await show(holders[i],q,bank,{...scope,life,profiles,grouped:true,feedback:null,label:'第'+q.sourceNo+'题'});
            }catch(error){if(!life.signal.aborted)holders[i].textContent='第'+q.sourceNo+'题 · '+error.message;}
        }
    };
    scope.life.signal.addEventListener('abort',()=>current?.abort(),{once:true});
    const settings=setup(head,bank,run);
    settings.append(el('small','选择 API 时，各题会分别请求，可能按题计费。'));
    await run();
}
async function examQueries(item,alive=()=>true){
    const batch=DataPool.batches.find(b=>b.id===item.batchId);
    if(!batch)throw Error('请先保存当前考试');
    const context=root.NotebookPractice.contextFor(item),key=item.lookupItemName||item.itemName;
    const selected=item.recommendationItemNames?.length?item.recommendationItemNames:[key];
    const refs=selected.map(getCanonicalQuestionRefInfo),minors=new Set(refs.flatMap(ref=>ref.minors||[]));
    const exact=!context.sharedScore&&!item.sharedScore&&refs.every(ref=>ref.isSubQuestion);
    const majors=root.ScoreUnitRelations?.targets(batch,item.subjectName,key)||[],keys=majors.length>1?majors:[key];
    const originals=keys.map(value=>extractCompleteQuestionTextFromPdf(batch,item.subjectName,value));
    const queries=[];
    for(const [i,original]of originals.entries()){
        if(!alive())return;
        queries.push(await examQuery(batch,item,key,majors[i],majors,original,exact,minors,context));
    }
    return {batch,majors,queries};
}
async function fromExam(host,item,people=[],group='',{originalFirst=false,trigger,precision=false,getPeople}={}){
    host._practice?.abort();
    const life=new AbortController();host._practice=life;
    const alive=()=>!life.signal.aborted&&host.isConnected;
    const release=()=>trigger?.removeAttribute('aria-busy');
    trigger?.setAttribute('aria-busy','true');
    life.signal.addEventListener('abort',release,{once:true});
    const feedback=searchFeedback('正在准备原题…');host.replaceChildren(feedback.node);
    let results=host;
    try{
        await afterPaint();
        if(!alive())return;
        const result=await examQueries(item,alive);
        if(!result)return;
        const {batch,majors,queries}=result;
        if(!alive())return;
        const query=queries.length===1?queries[0]:{
            stem:queries.map(q=>q.stem).filter(Boolean).join('\n\n'),sourceNos:majors,
            loadImages:async()=>root.notebookReviewStatus?.(item)?await root.notebookReviewedSnapshots(item)||[]:[]
        };
        feedback.update('正在读取题库…');
        if(originalFirst)results=showExamOriginal(host,item,query,feedback);
        const bank=await root.PhysicsBankWorkspace.readForPractice();
        if(!alive())return;
        const scope={people,workspace:root.AppCore?.storage.workspaceId?.(),batchId:item.batchId,originalShown:originalFirst,life,feedback,precision,getPeople,batchLabel:batch.label,subject:item.subjectName,itemName:item.itemName,groupLabel:group,
            label:[originalFirst?'推荐练习':'',batch.label,item.itemName,group,people.length===1?people[0].name:people.length?people.length+'人':''].filter(Boolean).join(' · ')};
        if(queries.length>1)await showGroup(results,queries,bank,scope);
        else await show(results,query,bank,scope);
    }catch(e){if(alive())results.textContent=e.message;}
    finally{
        if(!life.signal.aborted)release();
        life.signal.removeEventListener('abort',release);
    }
}
function configure(host,bank){host.replaceChildren();setup(host,bank,async()=>{},'AI 考点识别').open=true;}
root.PracticePanel={show,fromExam,examQueries,recentIds,configure};
})(window);
