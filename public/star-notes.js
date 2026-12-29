import {btn,icon,esc} from './shared.js';
import {coord} from './star-rules.js';
import {starBoard,markIcon,markTypes,mineDetail} from './star-board.js';

const grid=Array.from({length:144},(_,i)=>i);
const blank={mark:'',text:''};
const at=(book,i)=>i==='text'?book.text:book.cells[i]||blank;
const same=(a,b)=>typeof a==='string'?a===b:a.mark===b.mark&&a.text===b.text;
const key=(act,id,label,cls='',attrs='')=>btn('sn'+act,label,cls,'','data-id="'+id+'" '+attrs);

// Keep in-flight saves independent of the room's version and turn changes.
// Only dirty fields overlay the latest server snapshot, including after reconnect.
export function notebookModel({save,refresh,changed,storage}){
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
    const book=s?.star?.self?.notebook;
    if(!book){reset();return false}
    const name=['floor','starNotes',s.code,s.me,book.id].join(':');
    const fresh=name!==owner;
    if(fresh){
      reset();owner=name;
      try{
        const pending=JSON.parse(storage?.getItem(name)||'[]');
        for(const [k,v] of pending){
          if(k==='text'?typeof v?.value==='string'&&typeof v.base==='string':
            grid.includes(k)&&[v?.value,v?.base].every(r=>typeof r?.text==='string'&&typeof r.mark==='string'))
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
      const task={type:'starNote',id:remote.id,revision:remote.revision,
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

function tools(mode){
  return Object.entries(markTypes).map(([k,{label}])=>key('Tool',k,markIcon(k)+label,'','aria-pressed="'+(k===mode)+'"')).join('')+
    key('Tool','erase',icon('close')+'擦除','','aria-pressed="'+(mode==='erase')+'"');
}
function marked(book){
  return Object.entries(book.cells).map(([i,n])=>key('Locate',i,markIcon(n.mark)+'<b>'+coord(+i)+'</b>'+
    '<span>'+esc(n.text||markTypes[n.mark]?.label)+'</span>'+icon('next'))).join('');
}
export function starNotesView(){
  return '<section class="sn-sheet"><div class="sn-info"><span>'+icon('lock')+'仅自己可见</span><span class="sn-hint"></span>'+
    key('Undo','',icon('back')+'撤销','text','hidden aria-label="撤销标记"')+'</div>'+
    '<div class="sn-status" role="alert" hidden></div>'+
    '<div class="sn-tools" role="group" aria-label="标记工具"></div><div class="sn-board" data-no-swipe></div>'+
    '<p class="sb-mine-info" role="status"></p><div class="sn-editor" hidden><strong></strong>'+
    '<input data-sn="cell" maxlength="80" aria-label="格子备注" placeholder="写备注" autocomplete="off" enterkeyhint="done">'+
    key('Remove','','清除','text','hidden aria-label="清除此格的标记和备注"')+'</div>'+
    '<details class="sn-book"><summary>'+icon('notes')+'本局笔记<span></span>'+icon('down')+'</summary>'+
    '<textarea rows="3" maxlength="1000" data-sn="text" aria-label="本局笔记" placeholder="记录线索和计划"></textarea></details>'+
    '<details class="sn-index" hidden><summary>'+icon('list')+'已标记<span></span>'+icon('down')+'</summary><div></div></details></section>';
}
export function createNotePanel(options){
  const {panel,repaint}=options;
  const model=notebookModel({...options,changed:repaint});
  let mode='comment',pick=null,armed=false,signature;
  const find=q=>panel.querySelector(q);
  function open(id){
    mode='comment';
    armed=id!=null&&id!==''&&grid.includes(+id);
    if(armed)pick=+id;
    signature='';
    return starNotesView();
  }
  function sync(s){
    if(model.sync(s)){mode='comment';pick=null;armed=false;signature=''}
    return withNotes(s);
  }
  function withNotes(s){
    const notebook=model.snapshot();
    if(!notebook||!s.star?.self)return s;
    return {...s,star:{...s.star,self:{...s.star.self,notebook}}};
  }
  function status(){
    const el=find('.sn-status');
    if(!el)return;
    const value=model.status();
    if(el.dataset.status===value)return;
    el.hidden=value!=='offline'&&value!=='conflict';
    el.innerHTML=value==='offline'?'笔记未保存'+key('Retry','','重试','text'):
      value==='conflict'?'其他设备已修改'+key('Discard','','用已保存的','text')+key('Retry','','保留本次','text'):'';
    el.dataset.status=value;
  }
  function draw(s){
    if(!panel.open||panel.dataset.kind!=='starNotes')return;
    const book=model.snapshot();
    if(!s.star||!book){panel.close();return}
    status();
    const next=JSON.stringify([s.version,mode,pick,armed,book.cells,book.text,model.canUndo()]);
    if(next===signature)return;
    signature=next;
    find('.sn-tools').innerHTML=tools(mode);
    find('.sn-hint').textContent=mode==='erase'?'擦除标记和备注':mode!=='comment'?'再点同格取消':
      armed?'可标记 '+coord(pick):pick==null?'点格子写备注':'';
    find('[data-act=snUndo]').hidden=!model.canUndo();
    find('.sn-board').innerHTML=starBoard(withNotes(s),{own:true,notes:true,selectable:grid,focus:pick,
      selected:pick==null?[]:[pick],radar:s.star.self.radar});
    find('.sb-mine-info').textContent=mineDetail(s.star,pick);
    find('.sn-editor').hidden=pick==null;
    if(pick!=null){
      const cell=at(book,pick);
      find('.sn-editor strong').innerHTML=(cell.mark?markIcon(cell.mark):'')+coord(pick);
      find('[data-act=snRemove]').hidden=!book.cells[pick];
      const input=find('[data-sn=cell]');
      input.setAttribute('aria-label',coord(pick)+' 格子备注');
      if(input.dataset.cell!==String(pick)||input!==document.activeElement&&input.value!==cell.text)input.value=cell.text;
      input.dataset.cell=pick;
    }
    const area=find('[data-sn=text]');
    if(area!==document.activeElement&&area.value!==book.text)area.value=book.text;
    find('.sn-book summary span').textContent=book.text;
    const count=Object.keys(book.cells).length;
    find('.sn-index').hidden=!count;
    find('.sn-index summary span').textContent=count+' 格';
    find('.sn-index div').innerHTML=marked(book);
  }
  function action(s,{act,id}){
    if(act==='snRetry'){void model.retry();status();return}
    if(act==='snDiscard'){model.discard();return}
    if(act==='snTool'){
      mode=id;
      if(armed&&pick!=null&&id!=='comment'){
        const cell=at(model.snapshot(),pick);
        model.edit(pick,id==='erase'?blank:{...cell,mark:id},true);
      }
    }
    armed=false;
    if(act==='snUndo')pick=model.undo()??pick;
    if(act==='snRemove'&&pick!=null)model.edit(pick,blank,true);
    if(act==='snCell'||act==='snLocate'){
      pick=+id;
      if(act==='snLocate')mode='comment';
      armed=mode==='comment';
      const cell=at(model.snapshot(),pick);
      if(mode==='erase')model.edit(pick,blank,true);
      else if(mode!=='comment')model.edit(pick,{...cell,mark:cell.mark===mode?'':mode},true);
    }
    draw(s);
    if(act==='snLocate')panel.scrollTop=0;
    if(act==='snCell'&&mode==='comment')find('.sn-editor').scrollIntoView({block:'nearest'});
  }
  function input(field){
    if(field.dataset.sn==='text')model.edit('text',field.value);
    if(field.dataset.sn==='cell'&&pick!=null){
      const cell=at(model.snapshot(),pick);
      model.edit(pick,{...cell,text:field.value});
      find('[data-act=snRemove]').hidden=!cell.mark&&!field.value;
    }
    status();
  }
  return {open,sync,action,input,draw,flush:model.flush,reset:model.reset,withNotes,status:model.status};
}
