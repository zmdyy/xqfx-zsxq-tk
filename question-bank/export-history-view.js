(function(root){
'use strict';
const $=id=>document.getElementById(id);
const node=(tag,value)=>{const result=document.createElement(tag);if(value)result.textContent=value;return result;};
const itemLabel=item=>[item.source,item.sourceNo?'第'+item.sourceNo+'题'+(item.partLabel||''):'',item.stemPreview||item.id].filter(Boolean).join(' · ');
const localized=value=>{const time=new Date(value);return Number.isNaN(time.getTime())?'日期未记录':time.toLocaleString('zh-CN');};
function row(...cells){const tr=node('tr');for(const value of cells){const cell=node('td');cell.append(value);tr.append(cell);}return tr;}
function init(read,workspaceId){
    const mount=document.querySelector('[data-export-history]');
    if(!mount)return;
    mount.innerHTML=`<details id="exportHistory" class="bank-details" aria-labelledby="exportHistoryTitle">
      <summary id="exportHistoryTitle">导出记录</summary>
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
      <details style="margin-top:12px"><summary>逐题导出次数</summary>
        <div class="detail-table-scroller"><table class="detail-table"><thead><tr><th>题目 / 小问</th><th>导出次数</th><th>涉及人数</th></tr></thead><tbody id="exportHistoryItems"></tbody></table></div>
        <button type="button" id="moreExportHistoryItems" class="muted" hidden>查看更多题目</button>
      </details>
    </details>`;
    const panel=$('exportHistory'),summary=$('exportHistorySummary'),history=root.PracticeExportHistory;
    const fields=[...panel.querySelectorAll('[data-history-field]')];
    let events=[],limit=30,itemLimit=40,sequence=0;
    function render(){
        const filters=Object.fromEntries(fields.map(input=>[input.dataset.historyField,input.value]));
        const rows=history.search(events,filters),totals=history.summarize(rows);
        summary.textContent=rows.length?'导出 '+totals.documents+' 次 · 涉及 '+totals.people+' 名学生 · '+totals.items.length+' 道题目或小问':'暂无匹配的导出记录。';
        const records=rows.slice(0,limit).map(({record,items,recipients,counts})=>{
            const file=node('div');file.append(node('strong',record.filename||'Word'),node('div',localized(record.date)+' · '+(record.source==='ai'?'学情 AI':'试题篮')));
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
        $('exportHistoryItems').replaceChildren(...totals.items.slice(0,itemLimit).map(({item,documents,people})=>row(itemLabel(item),String(documents),String(people.size))));
        $('moreExportHistory').hidden=limit>=rows.length;
        $('moreExportHistoryItems').hidden=itemLimit>=totals.items.length;
    }
    async function refresh(){
        const current=++sequence;
        try{const loaded=await read();if(current!==sequence)return;events=loaded;render();}
        catch(e){if(current===sequence)summary.textContent='导出记录读取失败 · '+e.message;}
    }
    for(const input of fields)input.addEventListener('input',()=>{limit=30;itemLimit=40;render();});
    $('refreshExportHistory').onclick=refresh;
    $('moreExportHistory').onclick=()=>{limit+=30;render();};
    $('moreExportHistoryItems').onclick=()=>{itemLimit+=40;render();};
    panel.addEventListener('toggle',()=>{if(panel.open)void refresh();});
    for(const link of document.querySelectorAll('a[href$="#exportHistory"]'))link.addEventListener('click',()=>{panel.open=true;});
    root.PhysicsBankWorkspace.watchExports?.(id=>{if(panel.open&&id===workspaceId)void refresh();});
    root.addEventListener('focus',()=>{if(panel.open)void refresh();});
    if(location.hash==='#exportHistory')panel.open=true;
    if(panel.open)void refresh();
}
root.PracticeExportHistoryView={init};
})(window);
