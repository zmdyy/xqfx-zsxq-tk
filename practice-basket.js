// A bank workspace has one editor. Other pages enqueue additions without replacing its draft.
(function(root){
'use strict';
const prefix=id=>'physics-practice:'+encodeURIComponent(id||'legacy-archive')+':';
function draft(id){
    try{const ids=JSON.parse(localStorage.getItem(prefix(id)+'draft')||'[]');return Array.isArray(ids)?ids.filter(q=>typeof q==='string'&&q):[];}
    catch{return [];}
}
function blocked(ids,id){const parent=id.split('::')[0];return ids.some(v=>v===id||v.split('::')[0]===parent&&(id===parent||v===parent));}
function queued(id){const key=prefix(id)+'add:';return Object.keys(localStorage).filter(k=>k.startsWith(key));}
function questionId(id,entry){return decodeURIComponent(entry.slice((prefix(id)+'add:').length));}
function selected(id){return [...draft(id),...queued(id).map(entry=>questionId(id,entry))];}
function add(id,q){if(!blocked(selected(id),q))localStorage.setItem(prefix(id)+'add:'+encodeURIComponent(q),'1');}
function attach(id,adapter){
    const key=prefix(id)+'draft';
    const mirror=ids=>{const raw=JSON.stringify(ids);if(localStorage.getItem(key)!==raw)localStorage.setItem(key,raw);};
    function consume(){
        const additions=queued(id),next=adapter.get().filter(adapter.valid);
        for(const entry of additions){const q=questionId(id,entry);if(adapter.valid(q)&&!blocked(next,q))next.push(q);}
        mirror(next);adapter.set(next);
        for(const entry of additions)localStorage.removeItem(entry);
    }
    adapter.set(draft(id).filter(adapter.valid));consume();
    root.addEventListener('storage',event=>{if(event.key?.startsWith(prefix(id)+'add:')&&event.newValue)consume();});
    return mirror;
}
root.PracticeBasket={selected,blocked,add,attach};
})(window);
