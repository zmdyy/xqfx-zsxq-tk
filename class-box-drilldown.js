/* Class boxplot drill-down. All data stays in the current exam in memory. */
(function(root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.ClassBoxDrilldown = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
    'use strict';
    const number = value => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value)) ? Number(value) : null;
    const fmt = value => value == null ? '—' : Number(value.toFixed(4)).toString();
    const pct = value => value == null ? '—' : (value * 100).toFixed(1) + '%';
    const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
    function quantile(sorted, p) {
        const index = (sorted.length - 1) * p;
        const low = Math.floor(index);
        return sorted[low] + (sorted[Math.ceil(index)] - sorted[low]) * (index - low);
    }
    function buildClasses(students, getSubject) {
        const groups = new Map();
        for (const student of students) {
            const cls = String(student.class || '未知班级').trim() || '未知班级';
            const data = getSubject(student);
            if (!groups.has(cls)) groups.set(cls, {name:cls, entries:[], missing:0});
            const group = groups.get(cls);
            const score = number(data?.score);
            if (score == null) { group.missing++; continue; }
            group.entries.push({student, score, data});
        }
        return [...groups.values()].filter(group => group.entries.length).sort((a,b) => a.name.localeCompare(b.name, 'zh-CN', {numeric:true})).map(group => {
            group.entries.sort((a,b) => b.score-a.score);
            const scores = group.entries.map(e=>e.score).reverse(), n = scores.length;
            const q1 = quantile(scores,.25), median = quantile(scores,.5), q3 = quantile(scores,.75);
            const mean = scores.reduce((a,b)=>a+b,0)/n;
            const std = Math.sqrt(scores.reduce((sum,score)=>sum+(score-mean)**2,0)/n);
            const segments = [
                {name:'高分段', range:'> '+fmt(q3), entries:[]},
                {name:'中高分段', range:fmt(median)+' < 分数 ≤ '+fmt(q3), entries:[]},
                {name:'中低分段', range:fmt(q1)+' < 分数 ≤ '+fmt(median), entries:[]},
                {name:'低分段', range:'≤ '+fmt(q1), entries:[]}
            ];
            for (const e of group.entries) segments[e.score>q3?0:e.score>median?1:e.score>q1?2:3].entries.push(e);
            return {...group, segments, mean, std, box:[scores[0],q1,median,q3,scores[n-1]]};
        });
    }
    function itemStats(entries, getSubject) {
        const result = new Map();
        for (const entry of entries) {
            const items = getSubject(entry.student)?.subScores || {};
            for (const [key, item] of Object.entries(items)) {
                if (!item || typeof item !== 'object' || item.summaryOf) continue;
                const score = number(item.score), max = number(item.maxScore);
                if (score == null || max == null || max <= 0 || score < 0 || score > max) continue;
                if (!result.has(key)) result.set(key,{key, score:0,max:0,count:0,lost:[]});
                const stat = result.get(key);
                stat.score += score; stat.max += max; stat.count++;
                if (score < max) stat.lost.push({entry,score,max});
            }
        }
        for (const stat of result.values()) stat.rate = stat.score/stat.max;
        return result;
    }
    function renderChart() {
        const chartDiv = document.getElementById('classDiffBoxChart');
        const chooser = document.getElementById('classDiffBoxClass');
        const openButton = document.getElementById('classDiffBoxOpen');
        const subject = document.getElementById('classDiffBoxSubject')?.value;
        if (!chartDiv || !chooser || !openButton) return;
        const previous = chooser.value;
        const groups = subject ? buildClasses(combinedStudentData, stu=>stu.subjects?.[subject]) : [];
        safeDisposeChart(chartDiv);
        chooser.replaceChildren();
        groups.forEach((group,i)=>chooser.add(new Option(group.name,String(i))));
        if (groups.some((group,i)=>String(i)===previous)) chooser.value=previous;
        chooser.disabled = openButton.disabled = !groups.length;
        if (!groups.length) {
            chartDiv.innerHTML='<div class="no-data">无有效成绩数据</div>';
            openButton.onclick = null;
            return;
        }
        chartDiv.innerHTML='';
        const open = index => {
            const group = groups[index];
            if (!group) return;
            chooser.value=String(index);
            showDetails(group,subject);
        };
        openButton.onclick=()=>open(Number(chooser.value));
        const chart = AppCore.charts.initWithCopy(chartDiv,null,{renderer:'svg'});
        chart.setOption({
            tooltip:{trigger:'item',formatter(params){
                const g=groups[params.dataIndex];
                if(!g)return '';
                return '<b>'+esc(g.name)+'</b><br/>有效人数：'+g.entries.length+'<br/>最大值：'+fmt(g.box[4])+'<br/>Q3：'+fmt(g.box[3])+'<br/>中位数：<b>'+fmt(g.box[2])+'</b><br/>Q1：'+fmt(g.box[1])+'<br/>最小值：'+fmt(g.box[0])+'<br/>均值：'+fmt(g.mean)+'<br/>标准差：'+fmt(g.std)+'<br/>点击查看分段名单与逐题得分率';
            }},
            grid:{left:80,right:40,top:30,bottom:80},
            xAxis:{type:'category',data:groups.map(g=>g.name),axisLabel:{fontSize:14,rotate:45,interval:0},boundaryGap:true,triggerEvent:true},
            yAxis:{type:'value',name:'分数',nameLocation:'middle',nameGap:45,axisLabel:{fontSize:14}},
            series:[{name:'箱线图',type:'boxplot',data:groups.map(g=>g.box),cursor:'pointer',itemStyle:{color:'rgba(84,112,198,0.3)',borderColor:'#1e3a5f',borderWidth:2.5},emphasis:{itemStyle:{borderWidth:3.5}}}]
        });
        chart.on('click',p=>{
            if(p.seriesType==='boxplot')open(p.dataIndex);
            else if(p.componentType==='xAxis' && p.targetType==='axisLabel')open(groups.findIndex(g=>g.name===String(p.value)));
        });
        chart.resize();
    }
    function showDetails(group, subject) {
        const nameOf = e => typeof getStudentDisplayName==='function' ? getStudentDisplayName(e.student) : e.student.name;
        const isTotal = subject === getTotalSubjectName(allSubjectHeaders,combinedStudentData);
        const subjectNames = isTotal ? getMergedSubjectNames(group.entries.map(e=>e.student),allSubjectHeaders).filter(s=>s!==subject) : [subject];
        const itemSubjects = subjectNames.filter(s=>group.entries.some(e=>Object.values(e.student.subjects?.[s]?.subScores||{}).some(i=>i && typeof i==='object' && !i.summaryOf)));
        let selected=-1, itemSubject=itemSubjects[0]||subject, order='rate', question=null;
        const title = group.name+' · '+subject+' · 分段诊断';
        showStudentListModal(title,'<div id="boxDrillContent" class="box-drill"></div>',{wide:true});
        const host=document.getElementById('boxDrillContent');
        const segmentButtons=[{name:'全班',range:'全部有效成绩',entries:group.entries},...group.segments];
        function draw() {
            const entries=segmentButtons[selected+1].entries;
            const lookup=stu=>stu.subjects?.[itemSubject];
            const baseline=itemStats(group.entries,lookup), stats=itemStats(entries,lookup);
            const keys=[...baseline.keys()];
            keys.sort((a,b)=>{
                const av=stats.get(a)?.rate,bv=stats.get(b)?.rate;
                return order==='number' ? a.localeCompare(b,'zh-CN',{numeric:true}) : (av??Infinity)-(bv??Infinity)||a.localeCompare(b,'zh-CN',{numeric:true});
            });
            const rows=keys.map((key,i)=>{
                const stat=stats.get(key), base=baseline.get(key);
                const diff=stat ? (stat.rate-base.rate)*100 : null;
                const diffText=diff==null?'—':(diff>0?'+':'')+diff.toFixed(1);
                return '<tr><td>'+esc(key)+'</td><td><strong>'+pct(stat?.rate)+'</strong></td><td>'+pct(base.rate)+'</td><td class="'+(diff<-.05?'box-drill-negative':'')+'">'+diffText+'</td><td>'+(stat?.count||0)+'/'+entries.length+'</td><td><button type="button" data-question="'+i+'" '+(!stat?.lost.length?'disabled':'')+'>'+ (stat?.lost.length||0)+'人</button></td></tr>';
            }).join('');
            const roster=entries.map((e,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(nameOf(e))+'</td><td>'+fmt(e.score)+'</td><td>'+esc(e.data.grade||'—')+'</td></tr>').join('');
            const chosen=question!=null?stats.get(question):null;
            const lost=chosen?'<div class="box-drill-loss"><h4>第 '+esc(question)+' 题 · 丢分学生（'+chosen.lost.length+'人）</h4><table><thead><tr><th>姓名</th><th>得分 / 满分</th><th>丢分</th></tr></thead><tbody>'+chosen.lost.slice().sort((a,b)=>(b.max-b.score)-(a.max-a.score)).map(x=>'<tr><td>'+esc(nameOf(x.entry))+'</td><td>'+fmt(x.score)+' / '+fmt(x.max)+'</td><td>'+fmt(x.max-x.score)+'</td></tr>').join('')+'</tbody></table></div>':'';
            host.innerHTML='<p class="box-drill-meta">有效成绩 '+group.entries.length+' 人'+(group.missing?' · 未计入无有效成绩 '+group.missing+' 人':'')+' · Q1 '+fmt(group.box[1])+' / 中位数 '+fmt(group.box[2])+' / Q3 '+fmt(group.box[3])+'</p>'
                +'<div class="box-drill-segments">'+segmentButtons.map((g,i)=>'<button type="button" data-segment="'+(i-1)+'" aria-pressed="'+(selected===i-1)+'"><strong>'+g.name+' · '+g.entries.length+'人</strong><small>'+esc(g.range)+'</small></button>').join('')+'</div>'
                +'<p class="box-drill-note">按箱线图四分位分段，边界同分归入较低分段；同分不拆分，人数可能不等。</p>'
                +'<div class="box-drill-grid"><section><h4>'+segmentButtons[selected+1].name+'名单（'+entries.length+'人）</h4><div class="box-drill-scroll"><table><thead><tr><th>序号</th><th>姓名</th><th>'+esc(subject)+'成绩</th><th>等级</th></tr></thead><tbody>'+(roster||'<tr><td colspan="4">本段无学生</td></tr>')+'</tbody></table></div></section>'
                +'<section><h4>逐题得分率</h4><div class="box-drill-controls">'+(isTotal&&itemSubjects.length?'<label>小题科目 <select data-item-subject>'+itemSubjects.map(s=>'<option value="'+esc(s)+'" '+(s===itemSubject?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select></label>':'')+'<label>排序 <select data-order><option value="rate" '+(order==='rate'?'selected':'')+'>得分率从低到高</option><option value="number" '+(order==='number'?'selected':'')+'>题号</option></select></label></div>'
                +'<div class="box-drill-scroll"><table><thead><tr><th>题号</th><th>本段得分率</th><th>全班得分率</th><th>差值/百分点</th><th>有效人数</th><th>丢分名单</th></tr></thead><tbody>'+(rows||'<tr><td colspan="6">暂无有有效得分及满分的小题数据</td></tr>')+'</tbody></table></div>'
                +'<p class="box-drill-note">得分率＝有效得分之和 ÷ 对应满分之和；缺失成绩或满分不计，0分正常计入。点丢分人数查看学生。</p>'+lost+'</section></div>';
            host.querySelectorAll('[data-segment]').forEach(b=>b.onclick=()=>{selected=Number(b.dataset.segment);question=null;draw();});
            host.querySelector('[data-order]').onchange=e=>{order=e.target.value;draw();};
            const itemSelect=host.querySelector('[data-item-subject]');
            if(itemSelect)itemSelect.onchange=e=>{itemSubject=e.target.value;question=null;draw();};
            host.querySelectorAll('[data-question]').forEach(b=>b.onclick=()=>{question=keys[Number(b.dataset.question)];draw();host.querySelector('.box-drill-loss')?.scrollIntoView({block:'nearest'});});
        }
        draw();
    }
    return {buildClasses,itemStats,renderChart,showDetails};
});
