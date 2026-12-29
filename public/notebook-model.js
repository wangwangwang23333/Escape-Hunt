const blank={mark:'',text:''};
const at=(book,i)=>i==='text'?book.text:book.cells[i]||blank;
const same=(a,b)=>typeof a==='string'?a===b:a.mark===b.mark&&a.text===b.text;

// Keep in-flight saves independent of the room's version and turn changes.
// Only dirty fields overlay the latest server snapshot, including after reconnect.
export function notebookModel({save,refresh,changed,storage,game='star',validKey=k=>Number.isInteger(k)&&k>=0&&k<144}){
  let owner,remote,timer,flight,problem='',dirty=new Map(),history=[];
  function remember(){
    try{
      if(dirty.size)storage?.setItem(owner,JSON.stringify([...dirty]));
      else storage?.removeItem(owner);
    }catch{}
  }
  function reset(){
    clearTimeout(timer);
    owner=remote=flight=null;
    dirty=new Map();history=[];problem='';
  }
  function sync(s){
    const book=s?.[game]?.self?.notebook;
    if(!book){reset();return false}
    const name=['floor',game+'Notes',s.code,s.me,book.id].join(':');
    const fresh=name!==owner;
    if(fresh){
      reset();owner=name;
      try{
        const pending=JSON.parse(storage?.getItem(name)||'[]');
        for(const [k,v] of pending){
          if(k==='text'?typeof v?.value==='string'&&typeof v.base==='string':
            validKey(k,s)&&[v?.value,v?.base].every(r=>typeof r?.text==='string'&&typeof r.mark==='string'))
            dirty.set(k,v);
        }
      }catch{}
    }
    if(!remote||book.revision>remote.revision)remote=book;
    if(fresh&&dirty.size)schedule(0);
    return fresh;
  }
  function snapshot(){
    if(!remote)return;
    const book={...remote,cells:{...remote.cells}};
    for(const [k,{value}] of dirty){
      if(k==='text')book.text=value;
      else if(!value.mark&&!value.text)delete book.cells[k];
      else book.cells[k]=value;
    }
    return book;
  }
  function schedule(ms){
    clearTimeout(timer);
    if(!problem)timer=setTimeout(flush,ms);
  }
  function edit(k,value,undoable=false){
    if(!remote)return;
    const before=at(snapshot(),k);
    if(same(before,value))return;
    if(undoable){
      history.push({k,before,value});
      if(history.length>40)history.shift();
    }
    dirty.set(k,{base:dirty.get(k)?.base??at(remote,k),value});
    remember();schedule(undoable?60:450);
  }
  function undo(){
    const step=history.pop();
    if(!step)return;
    const {k,before,value}=step,now=at(snapshot(),k);
    if(now.mark===value.mark)edit(k,{mark:before.mark,text:now.text===value.text?before.text:now.text});
    return k;
  }
  async function flush(){
    clearTimeout(timer);
    if(flight||problem||!remote)return;
    while(dirty.size){
      const [k,change]=dirty.entries().next().value;
      const current=at(remote,k),v=change.value;
      if(same(current,v)){dirty.delete(k);remember();continue}
      if(!same(current,change.base)){problem='conflict';break}
      const task={type:game+'Note',id:remote.id,revision:remote.revision,
        ...(k==='text'?{text:v}:{cell:k,mark:v.mark,comment:v.text})};
      flight=task;
      try{
        const result=await save(task);
        if(flight!==task)return;
        if(!result||result.id!==remote.id)throw Error('笔记未保存');
        if(result.revision>remote.revision)remote=result;
        if(dirty.get(k)===change)dirty.delete(k);
        else dirty.get(k).base=v;
        remember();
      }catch(err){
        if(flight!==task)return;
        if(err.status===409){
          try{
            const result=await refresh();
            if(flight!==task)return;
            if(result?.id===remote.id&&result.revision>task.revision){
              remote=result;
              flight=null;
              continue;
            }
          }catch{}
        }
        if(flight!==task)return;
        problem='offline';
      }
      flight=null;
      if(problem)break;
    }
    changed();
  }
  function retry(){
    if(problem==='conflict')for(const [k,d] of dirty)d.base=at(remote,k);
    problem='';remember();return flush();
  }
  function discard(){
    if(!problem)return;
    dirty.clear();history=[];problem='';remember();changed();
  }
  return {sync,snapshot,edit,undo,flush,retry,discard,reset,
    status:()=>problem||(dirty.size?'pending':'saved'),canUndo:()=>!!history.length};
}
