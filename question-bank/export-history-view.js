(function(root){
'use strict';
const $=id=>document.getElementById(id);
const node=(tag,value)=>{const result=document.createElement(tag);if(value)result.textContent=value;return result;};
const itemLabel=item=>[item.source,item.sourceNo?'第'+item.sourceNo+'题'+(item.partLabel||''):'',item.stemPreview].filter(Boolean).join(' · ')||item.id;
const localized=value=>{const time=new Date(value);return Number.isNaN(time.getTime())?'日期未记录':time.toLocaleString('zh-CN');};
function row(...cells){const tr=node('tr');for(const value of cells){const cell=node('td');cell.append(value);tr.append(cell);}return tr;}
function init(read,workspaceId){
    const mount=document.querySelector('[data-export-history]');
    if(!mount)return;
    const bankDetails=mount.closest('#bankDetailsPanel');
    const panelTag=bankDetails?'section':'details',headingTag=bankDetails?'h2':'summary',panelStyle=bankDetails?' hidden':' class="bank-details"';
    mount.innerHTML=`<${panelTag} id="exportCounts"${panelStyle} aria-labelledby="exportCountsTitle">
      <${headingTag} id="exportCountsTitle">出题次数</${headingTag}>
      <p class="hint">按成功导出的 Word 统计。同一份 Word 包含一道题的多个小问，整题计一次。</p>
      <div class="detail-actions" style="flex-wrap:wrap;justify-content:flex-start;margin:12px 0">
        <label>题目 <input type="search" id="exportCountSearch" placeholder="题号、题干或来源"></label>
        <label>统计粒度 <select id="exportCountMode"><option value="question">按整题</option><option value="item">分列小问</option></select></label>
      </div>
      <div id="exportCountSummary" role="status"></div>
      <div class="detail-table-scroller" style="margin-top:10px">
        <table class="detail-table"><thead><tr><th>题目 / 小问</th><th>出题次数</th><th>涉及人数</th></tr></thead><tbody id="exportHistoryItems"></tbody></table>
      </div>
      <button type="button" id="moreExportHistoryItems" class="muted" hidden>查看更多题目</button>
    </${panelTag}>
    <${panelTag} id="exportHistory"${panelStyle} aria-labelledby="exportHistoryTitle">
      <${headingTag} id="exportHistoryTitle">导出记录</${headingTag}>
      <div class="detail-actions" style="flex-wrap:wrap;justify-content:flex-start;margin:12px 0">
        <label>题目 <input type="search" data-history-field="question" placeholder="题号、题干或来源"></label>
        <label>考试 <input type="search" data-history-field="exam" placeholder="考试名称"></label>
        <label>班级 <input type="search" data-history-field="className" placeholder="如 801"></label>
        <label>学科等级 <input type="search" data-history-field="level" placeholder="如 A+ 或物理 A+"></label>
        <label>学生 <input type="search" data-history-field="student" placeholder="姓名、拼音或首字母"></label>
        <button type="button" id="refreshExportHistory" class="muted">刷新记录</button>
      </div>
      <div id="exportHistorySummary" role="status"></div>
      <div class="detail-table-scroller" style="margin-top:10px">
        <table class="detail-table"><thead><tr><th>日期 / 文件</th><th>考试 / 等级科目</th><th>涉及学生</th><th>题目 / 小问</th></tr></thead><tbody id="exportHistoryRows"></tbody></table>
      </div>
      <button type="button" id="moreExportHistory" class="muted" hidden>查看更多记录</button>
    </${panelTag}>`;
    const panel=$('exportHistory'),summary=$('exportHistorySummary'),history=root.PracticeExportHistory;
    const countsPanel=$('exportCounts'),countsSummary=$('exportCountSummary');
    const fields=[...panel.querySelectorAll('[data-history-field]')];
    const isVisible=view=>bankDetails?!bankDetails.hidden&&!view.hidden:view.open;
    let events=[],limit=30,itemLimit=40,sequence=0;
    function render(){
        const filters=Object.fromEntries(fields.map(input=>[input.dataset.historyField,input.value]));
        const rows=history.search(events,filters),totals=history.summarize(rows);
        summary.textContent=rows.length?'导出 '+totals.documents+' 次 · 涉及 '+totals.people+' 名学生 · '+totals.items.length+' 道题目或小问':'暂无匹配的导出记录。';
        const records=rows.slice(0,limit).map(({record,items,recipients,counts})=>{
            const file=node('div');file.append(node('strong',record.filename||'Word'),node('div',localized(record.date)+' · '+(record.source==='ai'?'学情 AI':record.source==='precision'?'学情精准布置':'试题篮')));
            const scope=[record.exam?.label,record.subject,record.groupLabel].filter(Boolean).join(' · ')||'未关联考试';
            let names='未指定对象';
            if(recipients.length){
                names=node('details');names.append(node('summary',recipients.length+' 人'),node('div',recipients.map(person=>[person.className,person.name,person.grade].filter(Boolean).join(' ')).join('、')));
            }
            const questions=node('details');questions.append(node('summary',items.length+' 道题目或小问'));
            const list=node('ul');for(const item of items)list.append(node('li',itemLabel(item)+'（涉及 '+(counts.get(item.id)?.size||0)+' 人）'));
            questions.append(list);
            return row(file,scope,names,questions);
        });
        $('exportHistoryRows').replaceChildren(...records);
        $('moreExportHistory').hidden=limit>=rows.length;
    }
    function renderCounts(){
        const rows=history.search(events,{question:$('exportCountSearch').value});
        const byQuestion=$('exportCountMode').value==='question';
        const {items}=history.summarize(rows,{byQuestion});
        countsSummary.textContent=items.length?'共 '+items.length+(byQuestion?' 道题有出题记录':' 道题目或小问有出题记录'):'暂无匹配的出题记录。';
        $('exportHistoryItems').replaceChildren(...items.slice(0,itemLimit).map(({item,documents,people})=>row(itemLabel(item),String(documents),String(people.size))));
        $('moreExportHistoryItems').hidden=itemLimit>=items.length;
    }
    async function refresh(){
        if(!isVisible(panel)&&!isVisible(countsPanel))return;
        const current=++sequence;
        try{const loaded=await read();if(current!==sequence)return;events=loaded;if(isVisible(panel))render();if(isVisible(countsPanel))renderCounts();}
        catch(e){if(current===sequence)summary.textContent=countsSummary.textContent='导出记录读取失败 · '+e.message;}
    }
    for(const input of fields)input.addEventListener('input',()=>{limit=30;render();});
    $('exportCountSearch').oninput=$('exportCountMode').onchange=()=>{itemLimit=40;renderCounts();};
    $('refreshExportHistory').onclick=refresh;
    $('moreExportHistory').onclick=()=>{limit+=30;render();};
    $('moreExportHistoryItems').onclick=()=>{itemLimit+=40;renderCounts();};
    if(!bankDetails)for(const view of [panel,countsPanel]){
        view.addEventListener('toggle',()=>{if(view.open)void refresh();});
        for(const link of document.querySelectorAll('a[href$="#'+view.id+'"]'))link.addEventListener('click',()=>{view.open=true;});
        if(location.hash==='#'+view.id)view.open=true;
    }
    root.PhysicsBankWorkspace.watchExports?.(id=>{if(id===workspaceId)void refresh();});
    root.addEventListener('focus',refresh);
    return refresh;
}
root.PracticeExportHistoryView={init};
})(window);
