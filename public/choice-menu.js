import {esc,icon} from './shared.js';

// Keep the original select as the form value, including disabled options and
// live capacity changes. Only the visible trigger and its menu are replaced.
let serial=0,active;
function field(select){
  const title=select.getAttribute('aria-label')||select.parentElement.firstChild.textContent.trim();
  const id='choice-'+(++serial);
  const trigger=document.createElement('button');
  trigger.type='button';
  trigger.className='choice-trigger';
  trigger.dataset.choice=select.name;
  trigger.setAttribute('role','combobox');
  trigger.setAttribute('aria-label',title);
  trigger.setAttribute('aria-haspopup','listbox');
  trigger.setAttribute('aria-expanded','false');
  trigger.innerHTML='<span></span>'+icon('down');
  select.before(trigger);
  select.hidden=true;
  const label=trigger.firstElementChild;
  let menu,controller,cursor,buffer='',typed=0;
  function sync(){
    const text=select.selectedOptions[0]?.label||'请选择';
    if(text!==label.textContent)label.textContent=text;
    trigger.disabled=select.disabled||!select.length;
    if(menu){
      if(trigger.disabled||!trigger.getClientRects().length)return close();
      if([...select.options].some((opt,i)=>opt.disabled!==(menu.children[i]?.ariaDisabled==='true')||
        opt.selected!==(menu.children[i]?.ariaSelected==='true')))render();
    }
  }
  function close(){
    if(!menu)return;
    controller.abort();
    menu.remove();
    menu=active=null;
    trigger.setAttribute('aria-expanded','false');
    trigger.removeAttribute('aria-controls');
    trigger.removeAttribute('aria-activedescendant');
  }
  function mark(i){
    const row=menu.children[i];
    if(!row||select.options[i].disabled)return;
    menu.children[cursor]?.classList.remove('cursor');
    row.classList.add('cursor');
    cursor=i;
    trigger.setAttribute('aria-activedescendant',row.id);
    if(row.offsetTop<menu.scrollTop+5)menu.scrollTop=row.offsetTop-5;
    else if(row.offsetTop+row.offsetHeight>menu.scrollTop+menu.clientHeight-5)
      menu.scrollTop=row.offsetTop+row.offsetHeight-menu.clientHeight+5;
  }
  function render(){
    menu.innerHTML=[...select.options].map((o,i)=>
      '<div role="option" id="'+id+'-'+i+'" aria-selected="'+o.selected+'" aria-disabled="'+o.disabled+'">'+
      '<span>'+esc(o.label)+'</span>'+icon('check')+'</div>').join('');
    const r=trigger.getBoundingClientRect(),gap=6;
    const below=innerHeight-r.bottom-14,above=r.top-14;
    const height=Math.min(306,menu.scrollHeight+2);
    const up=below<height&&above>below;
    menu.style.minWidth=Math.min(innerWidth-16,Math.max(134,r.width))+'px';
    menu.style.maxHeight=Math.max(44,Math.min(height,up?above:below))+'px';
    menu.style.left=Math.max(8,Math.min(r.left,innerWidth-menu.offsetWidth-8))+'px';
    menu.style.top=(up?r.top-gap-menu.offsetHeight:r.bottom+gap)+'px';
    mark(select.selectedOptions[0]?.disabled?[...select.options].findIndex(o=>!o.disabled):select.selectedIndex);
  }
  function choose(i){
    if(!select.options[i]||select.options[i].disabled)return;
    close();
    trigger.focus({preventScroll:true});
    if(i===select.selectedIndex)return;
    select.selectedIndex=i;
    for(const type of ['input','change'])select.dispatchEvent(new Event(type,{bubbles:true}));
    if(select.value==='custom'){
      const seconds=select.form.elements[select.name+'Seconds'];
      if(seconds&&!seconds.disabled){seconds.focus();seconds.select()}
    }
  }
  function open(){
    active?.();
    controller=new AbortController();
    const {signal}=controller;
    const panel=trigger.closest('dialog')||document.body;
    menu=document.createElement('div');
    menu.id=id;
    menu.className='choice-menu';
    menu.setAttribute('role','listbox');
    menu.setAttribute('aria-label',title);
    if(menu.showPopover)menu.setAttribute('popover','manual');
    panel.append(menu);
    menu.showPopover?.();
    active=close;
    buffer='';
    trigger.focus({preventScroll:true});
    trigger.setAttribute('aria-expanded','true');
    trigger.setAttribute('aria-controls',id);
    render();
    menu.onmousedown=e=>e.preventDefault();
    menu.onclick=e=>{
      const row=e.target.closest('[role=option]');
      if(row)choose([...menu.children].indexOf(row));
    };
    const outside=e=>{if(!menu.contains(e.target)&&!trigger.contains(e.target))close()};
    document.addEventListener('pointerdown',outside,{capture:true,signal});
    document.addEventListener('focusin',outside,{signal});
    panel.addEventListener('close',close,{signal});
    panel.addEventListener('scroll',close,{signal});
    window.addEventListener('resize',close,{signal});
    panel.addEventListener('cancel',e=>{e.preventDefault();close()},{signal});
  }
  trigger.onclick=()=>menu?close():open();
  trigger.onkeydown=e=>{
    const k=e.key;
    if(k==='Tab'){close();return}
    if(e.ctrlKey||e.metaKey||e.isComposing)return;
    if(k==='Escape'){
      if(menu){e.preventDefault();e.stopPropagation();close()}
      return;
    }
    if(!['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(k)&&k.length!==1)return;
    e.preventDefault();
    const commit=k==='Enter'||k===' ';
    if(commit&&menu)return choose(cursor);
    if(!menu)open();
    if(commit)return;
    const rows=[...select.options].filter(o=>!o.disabled),at=rows.findIndex(o=>o.index===cursor);
    if(k==='Home'||k==='End')mark(rows.at(k==='Home'?0:-1)?.index);
    else if(k==='ArrowUp'||k==='ArrowDown')mark(rows[Math.max(0,Math.min(rows.length-1,at+(k==='ArrowUp'?-1:1)))]?.index);
    else{
      const now=performance.now();
      buffer=(now-typed>800?'':buffer)+k.toLowerCase();
      typed=now;
      mark(rows.find(o=>o.label.toLowerCase().startsWith(buffer))?.index);
    }
  };
  select.addEventListener('change',sync);
  sync();
  return sync;
}

export function bindChoices(root){
  const fields=[...root.querySelectorAll('select:not([hidden]):not([multiple])')].map(field);
  return ()=>fields.forEach(update=>update());
}
