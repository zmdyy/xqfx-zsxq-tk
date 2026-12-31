/* One event represents one generated Word document, with the actual recipients of each item. */
(function(root){
'use strict';
const kind='practice-word-export';
const clean=value=>String(value??'').normalize('NFKC').trim();
const key=value=>clean(value).toLowerCase().replace(/\s+/g,'');
const classKey=value=>root.StudentNameSearch?.normalizeClassName(clean(value))||key(value).replace(/班$/,'').replace(/^0+(?=\d)/,'');
const personKey=(workspace,person)=>JSON.stringify([person.scoreWorkspaceId??workspace??null,classKey(person.className),clean(person.name)]);
function snapshot(items){
    return items.map(({id,q,stem})=>{
        const [questionId,partId='']=id.split('::');
        const part=q.parts?.find(item=>String(item.id)===partId);
        return {id,questionId,partId,revision:q.revision||1,source:q.source||'',sourceNo:String(q.sourceNo??''),
            partLabel:part?.label||'',stemPreview:String(stem||'').slice(0,90)};
    });
}
function create({id,filename,source,scoreWorkspaceId=null,exam=null,subject='',groupLabel='',layout='',items,recipients=[]}){
    const rows=new Map(),people=new Map();
    for(const item of items)if(!rows.has(item.id))rows.set(item.id,item);
    for(const person of recipients){
        const name=clean(person.name),className=classKey(person.className);
        if(!name)continue;
        const identity=personKey(scoreWorkspaceId,person),previous=people.get(identity);
        const itemIds=[...new Set([...(previous?.itemIds||[]),...(person.itemIds||rows.keys())])].filter(itemId=>rows.has(itemId));
        people.set(identity,{name,className,...(person.scoreWorkspaceId!=null?{scoreWorkspaceId:person.scoreWorkspaceId}:{}),grade:clean(person.grade),itemIds});
    }
    return {id,kind,status:'generated',date:new Date().toISOString(),filename,source,scoreWorkspaceId,exam,subject,groupLabel,layout,
        items:[...rows.values()],recipients:[...people.values()]};
}
function normalize(event){
    if(event.kind===kind&&event.status==='generated')return event;
    if(event.kind==='student-word-export'&&event.student&&(!event.status||event.status==='generated')){
        return {...event,source:'basket',exam:null,subject:'',items:event.items||[],recipients:[{...event.student,itemIds:(event.items||[]).map(item=>item.id)}]};
    }
    return null;
}
function search(events,filters={}){
    const q=key(filters.question),exam=key(filters.exam),className=classKey(filters.className),level=key(filters.level),student=key(filters.student);
    const rows=[];
    for(const event of events){
        const record=normalize(event);
        if(!record||exam&&!key(record.exam?.label).includes(exam)&&key(record.exam?.id)!==exam)continue;
        const people=(record.recipients||[]).filter(person=>{
            const index=student&&root.StudentNameSearch?.indexStudent({name:person.name,class:person.className});
            const names=[person.name,index?.fullPinyin,index?.initials];
            return (!className||classKey(person.className)===className)&&(!level||key(person.grade)===level||key(record.subject+' '+person.grade)===level)&&
                (!student||names.some(name=>key(name).includes(student)));
        });
        if((className||level||student)&&!people.length)continue;
        const items=(record.items||[]).filter(item=>!q||[item.id,item.questionId,item.source,item.sourceNo,item.sourceNo+String(item.partLabel||''),item.stemPreview].some(value=>key(value).includes(q)));
        const counts=new Map();
        for(const person of people)for(const id of person.itemIds||[]) {
            if(!counts.has(id))counts.set(id,new Set());
            counts.get(id).add(personKey(record.scoreWorkspaceId,person));
        }
        const matching=items.filter(item=>!(className||level||student)||counts.has(item.id));
        if(!matching.length)continue;
        const matches=new Set(matching.map(item=>item.id));
        const recipients=people.filter(person=>(person.itemIds||[]).some(id=>matches.has(id)));
        rows.push({record,items:matching,recipients,counts});
    }
    return rows.sort((a,b)=>String(b.record.date||'').localeCompare(String(a.record.date||'')));
}
function summarize(rows,{byQuestion=false}={}){
    const people=new Set(),items=new Map();
    for(const row of rows){
        for(const person of row.recipients)people.add(personKey(row.record.scoreWorkspaceId,person));
        const inDocument=new Set();
        for(const item of row.items){
            const id=byQuestion?item.questionId||item.id.split('::')[0]:item.id;
            const displayItem=byQuestion&&id!==item.id?{...item,id,partLabel:'',stemPreview:''}:item;
            const entry=items.get(id)||{item:displayItem,documents:0,people:new Set()};
            if(!entry.item.stemPreview&&displayItem.stemPreview)entry.item=displayItem;
            if(!inDocument.has(id)){entry.documents++;inDocument.add(id);}
            for(const identity of row.counts.get(item.id)||[])entry.people.add(identity);
            items.set(id,entry);
        }
    }
    return {documents:rows.length,people:people.size,items:[...items.values()].sort((a,b)=>b.documents-a.documents||String(a.item.id).localeCompare(String(b.item.id)))};
}
root.PracticeExportHistory={snapshot,create,normalize,search,summarize,personKey};
if(typeof module!=='undefined')module.exports=root.PracticeExportHistory;
})(typeof window==='undefined'?globalThis:window);
