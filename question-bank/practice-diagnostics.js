(function(root){
'use strict';
const types=['选择题','填空题','作图题','实验题','计算题','综合题','其他'];
const minimumImageText=16;
const format=count=>count.toLocaleString('zh-CN');
const hasEmbeddedImage=text=>/<img\b|!\[[^\]]*\]\(|data:image\//i.test(text||'');
const visibleLength=(match,text)=>match.clean(text)
    .replace(/^(?:第\s*)?\d{1,3}\s*(?:题|[.、])\s*/,'')
    .replace(/\(\d{1,2}\s*(?:分)?\)/g,'').replace(/[^\p{L}\p{N}]/gu,'').length;

function countQuestion(stats,q){
    if(!q?.id||q.archivedAsDuplicate){stats.excluded++;return;}
    const match=root.PracticeMatch;
    const units=match.units(q);
    const marked=units.filter((unit,index)=>unit.task.trim()||match.assessmentsFor(q,unit,index)
        .some(id=>typeof id==='string'&&id.startsWith('task:')&&id.slice(5).trim())).length;
    const unitText=[...new Set(units.flatMap(unit=>[unit.stem,unit.context]).filter(Boolean))];
    const hasImage=[q,...(q.parts||[])].some(part=>part.images?.some(image=>typeof image==='string'?!!image:
        !!(image?.data||image?.src||image?.redrawPng)))||hasEmbeddedImage(q.stem)||unitText.some(hasEmbeddedImage);
    const textLength=Math.max(visibleLength(match,q.stem),visibleLength(match,unitText.join('\n')));
    const type=stats.byType.get(q.type)||stats.byType.get('其他');
    stats.total++;
    stats.units+=units.length;
    stats.markedUnits+=marked;
    type.total++;
    if(marked){stats.marked++;type.marked++;}
    else if(textLength){stats.unmarkedWithText++;}
    else{stats.unmarkedWithoutText++;}
    if(marked===units.length)stats.fullyMarked++;
    if(hasImage){
        stats.withImage++;
        if(textLength<minimumImageText){
            type.shortImageText++;
            if(textLength)stats.imageShortText++;
            else stats.imageNoText++;
        }
    }
}

function scan(connection,signal,onProgress){
    return new Promise((resolve,reject)=>{
        signal.throwIfAborted();
        const stats={total:0,excluded:0,units:0,markedUnits:0,marked:0,fullyMarked:0,
            unmarkedWithText:0,unmarkedWithoutText:0,withImage:0,imageNoText:0,imageShortText:0,
            byType:new Map(types.map(type=>[type,{total:0,marked:0,shortImageText:0}]))};
        const transaction=connection.transaction('questions','readonly');
        const store=transaction.objectStore('questions');
        const count=store.count(),request=store.openCursor();
        let scanned=0,lastUpdate=-Infinity,scanError;
        const abort=()=>transaction.abort();
        signal.addEventListener('abort',abort,{once:true});
        transaction.onabort=()=>{
            signal.removeEventListener('abort',abort);
            reject(signal.reason||scanError||transaction.error||Error('读取题库失败'));
        };
        transaction.oncomplete=()=>{
            signal.removeEventListener('abort',abort);
            resolve(stats);
        };
        count.onsuccess=()=>onProgress(0,count.result);
        request.onsuccess=()=>{
            const cursor=request.result;
            if(!cursor){onProgress(scanned,count.result);return;}
            try{
                countQuestion(stats,cursor.value);
                scanned++;
                const now=performance.now();
                if(now-lastUpdate>=150){lastUpdate=now;onProgress(scanned,count.result);}
                cursor.continue();
            }catch(error){scanError=error;abort();}
        };
    });
}

function report(stats){
    const lines=[
        '本地推荐诊断 · 当前题库',
        `有效题目　${format(stats.total)} 道（另跳过 ${format(stats.excluded)} 条归档或无编号记录）`,
        `已标具体考法　${format(stats.marked)} 道，其中整题或全部小问已标 ${format(stats.fullyMarked)} 道`,
        `未标具体考法，但有题干文字　${format(stats.unmarkedWithText)} 道`,
        `未标具体考法，且无题干文字　${format(stats.unmarkedWithoutText)} 道`,
        `整题或小问已标具体考法　${format(stats.markedUnits)} / ${format(stats.units)} 项`,
        `含题图　${format(stats.withImage)} 道`,
        `  无题干文字　${format(stats.imageNoText)} 道`,
        `  题干文字很少（少于 ${minimumImageText} 个文字字符）　${format(stats.imageShortText)} 道`,
        '',
        '题型 | 题数 | 已标具体考法 | 有图且题干文字很少或为空',
        ...[...stats.byType].filter(([,counts])=>counts.total).map(([type,counts])=>
            `${type} | ${format(counts.total)} | ${format(counts.marked)} | ${format(counts.shortImageText)}`),
        '',
        '考法按题库已存的具体任务统计。「计算」「实验」等通用标签和独立的 AI 推荐缓存不计入。',
        '文字长度用于提示可能缺少匹配信息的题，需结合原题判断是否依赖图片。'
    ];
    return lines.join('\n');
}

function bind(getConnection){
    const $=id=>document.getElementById(id);
    const dialog=$('practiceDiagnosticDialog');
    if(!dialog)return;
    const start=$('practiceDiagnosticRun'),copy=$('practiceDiagnosticCopy'),status=$('practiceDiagnosticStatus');
    const progress=$('practiceDiagnosticProgress'),output=$('practiceDiagnosticReport');
    let active;
    const announce=text=>{status.textContent=text;status.hidden=false;};
    $('practiceDiagnosticButton').onclick=()=>dialog.showModal();
    dialog.addEventListener('close',()=>active?.abort());
    start.onclick=async()=>{
        const connection=getConnection();
        if(!connection){announce('题库尚未就绪，请进入工作区后重试。');return;}
        const controller=new AbortController();
        active=controller;start.disabled=true;
        copy.hidden=true;output.hidden=true;output.value='';
        progress.hidden=false;progress.removeAttribute('value');
        announce('正在读取题库…');
        try{
            const stats=await scan(connection,controller.signal,(done,total)=>{
                progress.max=total||1;progress.value=done;
                announce(`已扫描 ${format(done)} / ${format(total)} 道题`);
            });
            if(!dialog.open)return;
            output.value=report(stats);output.hidden=false;copy.hidden=false;
            announce(stats.total?'诊断完成，可以复制汇总。':'当前题库没有有效题目。');
        }catch(error){
            announce(controller.signal.aborted?'本次扫描已停止。':'诊断未完成，请重试。');
            if(!controller.signal.aborted)console.error('[本地推荐诊断]',error);
        }finally{
            active=null;start.disabled=false;progress.hidden=true;
        }
    };
    copy.onclick=async()=>{
        try{
            await navigator.clipboard.writeText(output.value);
            announce('已复制统计汇总。');
        }catch{
            output.focus();output.select();announce('汇总已选中，按 Ctrl+C 复制。');
        }
    };
}

root.PhysicsPracticeDiagnostics={bind};
})(window);
