'use strict';
const assert=require('node:assert/strict');
const {buildClasses,itemStats}=require('../class-box-drilldown.js');
const make=(name,cls,score,item,extras={})=>({name,class:cls,subjects:{物理:{score,subScores:{'1':{score:item,maxScore:4},...extras}}}});
const get=s=>s.subjects.物理;
const students=[
    make('甲','1班',20,0),make('乙','1班',40,1),make('丙','1班',60,2),make('丁','1班',80,4),
    make('戊','1班',100,'',{summary:{score:4,maxScore:4,summaryOf:['1']}, other:{score:1,maxScore:''}}),
    make('缺考','1班','',4),make('零分','2班',0,0),make('无成绩','3班','',2)
];
const groups=buildClasses(students,get);
assert.equal(groups.length,2);
assert.deepEqual(groups[0].box,[20,40,60,80,100]);
assert.equal(groups[0].missing,1);
assert.deepEqual(groups[0].segments.map(s=>s.entries.map(e=>e.student.name)),[['戊'],['丁'],['丙'],['乙','甲']]);
assert.deepEqual(groups[1].box,[0,0,0,0,0]);
assert.equal(groups[1].segments.reduce((n,s)=>n+s.entries.length,0),1);
const stats=itemStats(groups[0].entries,get);
assert.deepEqual([...stats.keys()],['1']);
assert.equal(stats.get('1').count,4);
assert.equal(stats.get('1').rate,7/16);
assert.equal(stats.get('1').lost.length,3);
const low=itemStats(groups[0].segments[3].entries,get);
assert.equal(low.get('1').rate,1/8);
const ties=buildClasses([make('a','1',50,1),make('b','1',50,0),make('c','1',50,2)],get)[0];
assert.deepEqual(ties.segments.map(s=>s.entries.length),[0,0,0,3]);
assert.deepEqual(ties.box,[50,50,50,50,50]);
console.log('Class boxplot drill-down statistics passed.');

/* Exercise chart click routing and segment/detail controls without browser dependencies. */
const api=require('../class-box-drilldown.js');
const makeHost=()=>({
    innerHTML:'',
    querySelectorAll(selector) {
        const attr=selector.slice(1,-1);
        return [...this.innerHTML.matchAll(new RegExp(attr+'="([^"]+)"','g'))].map(match=>({dataset:{[attr.replace('data-','')]:match[1]}}));
    },
    querySelector(selector) {
        if(selector==='[data-order]')return (this.orderControl ||= {});
        if(selector==='[data-item-subject]' && this.innerHTML.includes('data-item-subject'))return (this.subjectControl ||= {});
        if(selector==='.box-drill-loss')return {scrollIntoView(){}};
        return null;
    }
});
const host=makeHost();
let title, click, option;
const chart={setOption(o){option=o;},on(event,fn){if(event==='click')click=fn;},resize(){}};
const chartDiv={innerHTML:''};
const chooser={value:'0',items:[],replaceChildren(){this.items=[];},add(o){this.items.push(o);}};
const button={};
const select={value:'物理'};
global.Option=class {constructor(label,value){this.label=label;this.value=value;}};
global.document={getElementById(id){return {classDiffBoxChart:chartDiv,classDiffBoxClass:chooser,classDiffBoxOpen:button,classDiffBoxSubject:select,boxDrillContent:host}[id];}};
global.combinedStudentData=students;
global.allSubjectHeaders=[{name:'物理'}];
global.safeDisposeChart=()=>{};
global.AppCore={charts:{initWithCopy:()=>chart}};
global.getTotalSubjectName=()=>'总分';
global.showStudentListModal=(t)=>{title=t;};
api.renderChart();
assert.deepEqual(option.series[0].data,[[20,40,60,80,100],[0,0,0,0,0]]);
click({seriesType:'boxplot',dataIndex:0});
assert.match(title,/1班.*物理/);
assert.match(host.innerHTML,/全班名单（5人）/);
assert.match(host.innerHTML,/43\.8%/);
assert.match(host.innerHTML,/4\/5/);
let segmentControl=host.querySelectorAll('[data-segment]'); // actual handlers are bound by showDetails
// The DOM fixture above returns fresh nodes; retain the bound nodes in a second render.
const bound={};
const originalQuery=host.querySelectorAll;
host.querySelectorAll=function(selector){return bound[selector]=originalQuery.call(this,selector);};
button.onclick();
bound['[data-segment]'].find(b=>b.dataset.segment==='3').onclick();
assert.match(host.innerHTML,/低分段名单（2人）/);
assert.match(host.innerHTML,/12\.5%/);
bound['[data-question]'][0].onclick();
assert.match(host.innerHTML,/丢分学生（2人）/);
click({componentType:'xAxis',targetType:'axisLabel',value:'2班'});
assert.match(title,/2班/);
console.log('Chart click, class selector, segment controls and lost-score list passed.');
