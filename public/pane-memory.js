// Drafts live in this tab only. Reuse a detached form (including selected
// card backs and field values) only for the same actionable state.
export function paneMemory(panel){
  const saved=new Map();
  let signature,current;
  const tag=(act,id)=>[act,id||''].join('/');
  const snapshot=s=>s?.twins?JSON.stringify([s.twins.match,s.twins.step,s.me,s.twins.ready.includes(s.twins.self),s.twins.me]):
    s?.sheet?JSON.stringify([s.code,s.me,s.round,s.phase,s.current,s.finished,s.order,
    s.initiative?.pending,s.checks?.openingPending,s.flags,s.checks?.hazards,s.sheet]):'';
  function clear(){saved.clear();current=null}
  function sync(s){
    const key=snapshot(s);
    if(key!==signature){clear();signature=key}
  }
  function mark(act,id){
    current={act,id};
    panel.dataset.page=act;
  }
  function hold(){
    if(current&&panel.open&&panel.dataset.page===current.act&&panel.querySelector('form[data-sheet]')){
      const scroll=panel.scrollTop;
      panel.querySelector('.err')?.remove();
      const entry={scroll,kind:panel.dataset.kind,hub:panel.dataset.hub,children:[...panel.children]};
      panel.replaceChildren();
      saved.set(tag(current.act,current.id),entry);
    }
    current=null;
  }
  function restore(act,id){
    const key=tag(act,id),entry=saved.get(key);
    if(!entry)return false;
    saved.delete(key);
    panel.dataset.kind=entry.kind;panel.dataset.hub=entry.hub;
    panel.replaceChildren(...entry.children);
    mark(act,id);
    if(!panel.open)panel.showModal();
    panel.scrollTop=entry.scroll;
    return true;
  }
  return {sync,hold,restore,clear,mark};
}
