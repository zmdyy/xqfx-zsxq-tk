'use strict';
const assert=require('node:assert/strict');
require('../student-name-search.js');
const log=require('../question-bank/export-history.js');
const q={id:'q',source:'2026 模拟卷',sourceNo:10,revision:3,parts:[{id:'2',label:'（2）'}]};
const [part,second]=log.snapshot([{id:'q::2',q,stem:'计算总电阻'},{id:'different',q:{id:'different',source:'综合卷'},stem:'证明电流关系'}]);
assert.equal(part.partId,'2');assert.equal(part.questionId,'q');assert.equal(part.revision,3);
const base={filename:'练习.docx',exam:{id:'exam-now',label:'本次期中'},scoreWorkspaceId:'grade8',subject:'物理'};
const group=log.create({...base,id:'group',source:'basket',items:[part],recipients:Array.from({length:8},(_,i)=>({name:i?'学生'+i:'王同学',className:'02',grade:'A+'}))});
const individual=log.create({...base,id:'individual',source:'ai',items:[part,part,second],recipients:[
    {name:'王同学',className:'二班',grade:'A+',itemIds:[part.id]},
    {name:'王同学',className:'1班',grade:'B',itemIds:[second.id]}
]});
const generic=log.create({...base,id:'generic',source:'basket',exam:null,items:[part]});
const older={id:'legacy',kind:'student-word-export',status:'generated',scoreWorkspaceId:'grade9',student:{name:'王同学',className:'二班'},items:[{id:part.id}],date:'2026-10-01'};
const events=[group,individual,generic,older,{...group,id:'failed',status:'error'},{...group,id:'assigned',kind:'assignment',status:'assigned'}];
const summary=filters=>log.summarize(log.search(events,filters));
assert.equal(log.summarize(log.search([group])).documents,1);
assert.equal(log.summarize(log.search([group])).people,8);
assert.equal(summary({}).documents,4);
assert.equal(summary({}).people,10);
assert.equal(summary({question:'q::2'}).items[0].documents,4);
assert.equal(summary({question:'q::2',className:'一班',student:'王同学'}).documents,0);
assert.equal(summary({question:'different',className:'1班',student:'王同学',level:'B'}).documents,1);
assert.equal(summary({question:'q::2',exam:'本次期',className:'2班',level:'物理 A+',student:'王同学'}).documents,2);
assert.equal(summary({question:'q::2',exam:'exam-now'}).people,8);
assert.equal(summary({question:'q::2',exam:'exam-now'}).documents,2);
assert.equal(log.normalize(older).recipients[0].name,'王同学');
const [sibling]=log.snapshot([{id:'q::1',q,stem:'写出电阻关系'}]);
const twoParts=log.create({...base,id:'two-parts',source:'ai',items:[part,sibling],recipients:[
    {name:'甲同学',className:'2班',itemIds:[part.id,sibling.id]},
    {name:'乙同学',className:'2班',itemIds:[sibling.id]}
]});
const twoPartRows=log.search([group,twoParts],{question:'2026 模拟卷'});
const byQuestion=log.summarize(twoPartRows,{byQuestion:true}).items;
assert.deepEqual(byQuestion.map(({item,documents,people})=>[item.id,item.partLabel,documents,people.size]),[['q','',2,10]]);
assert.deepEqual(log.summarize(twoPartRows).items.map(({item,documents})=>[item.id,documents]),[['q::2',2],['q::1',1]]);
console.log('PASS Word records: group counted once, actual question recipients, same-name classes and workspaces, generic and legacy events');
