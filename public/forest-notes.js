import {btn,esc,icon,num} from './shared.js';
import {avatar} from './avatars.js';
import {notebookModel} from './notebook-model.js';
import {parseMark,makeMark} from './forest-mark.js';
import {noteTag,suitMark,identityCard} from './forest-cards.js';
import {skillNames,suits,suitNames} from './forest-rules.js';
import {skillTips} from './forest-guide.js';

const key=(act,label,id='',cls='text',attrs='')=>btn('fn'+act,label,cls,'','data-id="'+esc(id)+'" '+attrs);
const other=(id,s)=>id!==s.me&&s.forest.people.some(p=>p.id===id);
const name=p=>'<b>'+num(p.seat)+'</b> <bdi>'+esc(p.name)+'</bdi>';
const face=(p,s)=>avatar(p.seat,false,s.players.find(q=>q.id===p.id)?.avatar);
const ranks=['K','Q','J'];
const blank={mark:'',text:''};

export function toggleIdentity(current,value){
  if(value==='Joker')return current===value?'':'Joker';
  const suit=suits.includes(current[0])?current[0]:'';
  const rank=current==='Joker'?'':current.slice(suit.length);
  if(suits.includes(value))return (suit===value?'':value)+rank;
  if(ranks.includes(value))return suit+(rank===value?'':value);
  return current;
}

export function noteRows(s,book){
  return s.forest.people.filter(p=>p.id!==s.me).map(p=>{
    const cell=book.cells[p.id];
    const skills=p.alive?p.skills.map(n=>skillNames[n]).join(' · '):'第 '+p.death.round+' 轮出局';
    const memo=cell?.text?'<small class="fn-comment">'+esc(cell.text)+'</small>':'';
    return key('Player',face(p,s)+'<span class="fn-name">'+name(p)+
      (skills?'<small>'+esc(skills)+'</small>':'')+memo+'</span>'+(noteTag(cell)||icon('edit')),p.id,'fn-row');
  }).join('');
}

function profile(p,s){
  const final=s.forest.stage==='ended'?' '+identityCard(p.identity)+' '+p.hp+' 血':'';
  return '<div class="fn-who">'+face(p,s)+'<strong>'+name(p)+'</strong>'+final+'</div>'+
    (p.alive?p.skills.map(n=>'<details><summary>'+skillNames[n]+icon('down')+'</summary><p>'+esc(skillTips[n])+'</p></details>').join(''):'');
}

export function noteEditor(count){
  const choice=value=>key('Identity',suitMark(value)||value,value,'fn-option',
    'aria-pressed="false" aria-label="'+(suitNames[value]||value)+'"');
  const rank=count%3?[...ranks,'Joker']:ranks;
  return '<div class="fn-profile"></div><div class="fn-hp"><label for="fn-life">估计血量</label>'+
    key('Delta','−','-1','fn-option','aria-label="减 1 血"')+
    '<input id="fn-life" data-fn="hp" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="未知">'+
    key('Delta','+','1','fn-option','aria-label="加 1 血"')+'</div>'+
    '<div class="fn-options" role="group" aria-label="花色">'+suits.slice(0,Math.floor(count/3)).map(choice).join('')+'</div>'+
    '<div class="fn-options" role="group" aria-label="字母或 Joker">'+rank.map(choice).join('')+'</div>'+
    '<textarea rows="2" maxlength="80" data-fn="comment" aria-label="玩家备注" placeholder="写备注"></textarea>'+
    '<div class="fn-actions">'+key('Remove','清空')+key('List','完成','','fn-done')+'</div>';
}

export function createForestNotes({panel,repaint,...options}){
  const model=notebookModel({...options,changed:repaint,game:'forest',validKey:other});
  const find=q=>panel.querySelector(q);
  let pick,view,lastRows,lastProfile,offset=0;
  function open(id){
    pick=id;view=null;offset=0;
    return '<section class="fn-sheet"><div class="fn-info">'+
      key('List',icon('back')+'全部玩家','','text fn-back')+'<span>'+icon('lock')+'仅自己可见</span>'+
      '<small role="status"></small>'+key('Undo','撤销')+'</div><div class="fn-error" role="alert" hidden></div>'+
      '<div class="fn-index"><details><summary>'+icon('notes')+'本局笔记'+icon('down')+'</summary>'+
      '<textarea rows="3" maxlength="1000" data-fn="text" aria-label="本局笔记" placeholder="记录线索和计划"></textarea></details>'+
      '<div class="fn-rows"></div></div><div class="fn-editor" hidden></div></section>';
  }
  function sync(s){
    if(model.sync(s)){pick=view=null;offset=0}
    const notebook=model.snapshot();
    if(!notebook)return s;
    return {...s,forest:{...s.forest,self:{...s.forest.self,notebook}}};
  }
  function status(){
    const error=find('.fn-error'),value=model.status();
    error.hidden=!['offline','conflict'].includes(value);
    if(error.dataset.status!==value){
      error.innerHTML=value==='offline'?'暂未保存'+key('Retry','重试'):
        value==='conflict'?'另一台设备改过笔记'+key('Discard','用已保存的')+key('Retry','保留本次'):'';
      error.dataset.status=value;
      find('.fn-info small').textContent=value==='pending'?'保存中':value==='saved'?'已保存':'';
    }
    find('[data-act=fnUndo]').disabled=!model.canUndo();
  }
  function fill(field,value){
    const el=find('[data-fn='+field+']');
    if(el!==el.ownerDocument.activeElement&&el.value!==String(value))el.value=value;
  }
  function refreshMark(cell){
    const {identity,hp}=parseMark(cell.mark);
    fill('comment',cell.text);fill('hp',hp??'');
    for(const el of panel.querySelectorAll('[data-act=fnIdentity]')){
      el.setAttribute('aria-pressed',identity==='Joker'?el.dataset.id==='Joker':identity.includes(el.dataset.id));
    }
    for(const el of panel.querySelectorAll('[data-act=fnDelta]'))el.disabled=+el.dataset.id<0?hp===0:hp===9999;
    find('[data-act=fnRemove]').disabled=!cell.mark&&!cell.text;
  }
  function draw(s){
    if(!panel.open||panel.dataset.kind!=='forestNotes')return;
    const book=model.snapshot();
    if(!book)return panel.close();
    const p=s.forest.people.find(q=>q.id===pick&&q.id!==s.me);
    if(!p)pick='';
    const change=view!==pick;
    if(change){
      if(view==='')offset=panel.scrollTop;
      view=pick;
      find('.fn-index').hidden=!!p;
      find('.fn-back').hidden=!p;
      find('.fn-editor').hidden=!p;
      if(p)find('.fn-editor').innerHTML=noteEditor(s.forest.people.length);
    }
    status();
    if(p){
      const html=profile(p,s);
      if(change||lastProfile!==html)find('.fn-profile').innerHTML=lastProfile=html;
      refreshMark(book.cells[p.id]||blank);
    }else{
      const html=noteRows(s,book);
      if(change||lastRows!==html)find('.fn-rows').innerHTML=lastRows=html;
      fill('text',book.text);
    }
    if(change)panel.scrollTop=p?0:offset;
  }
  function input(field){
    if(!panel.open||panel.dataset.kind!=='forestNotes')return;
    const book=model.snapshot();
    if(!book)return;
    if(field.dataset.fn==='text')model.edit('text',field.value);
    else if(pick){
      const cell=book.cells[pick]||blank,next={...cell};
      if(field.dataset.fn==='hp'){
        field.value=field.value.replace(/\D/g,'').slice(0,4);
        next.mark=makeMark(field.value,parseMark(cell.mark).identity);
      }else next.text=field.value;
      model.edit(pick,next);
      refreshMark(next);
    }
    status();
  }
  function action(s,{act,id}){
    const book=model.snapshot();
    if(!book||panel.dataset.kind!=='forestNotes'||!panel.open)return;
    if(act==='fnPlayer'&&other(id,s))pick=id;
    else if(act==='fnList'){pick='';void model.flush()}
    else if(act==='fnRetry')return model.retry();
    else if(act==='fnDiscard')model.discard();
    else if(act==='fnUndo')pick=model.undo()||pick;
    else if(pick){
      const cell=book.cells[pick]||blank;
      let {hp,identity}=parseMark(cell.mark);
      if(act==='fnIdentity')identity=toggleIdentity(identity,id);
      if(act==='fnDelta')hp=Math.min(9999,Math.max(0,(hp??20)+Number(id)));
      model.edit(pick,act==='fnRemove'?blank:{...cell,mark:makeMark(hp,identity)},true);
    }
    draw(s);
  }
  return {open,sync,draw,action,input,flush:model.flush,reset:model.reset};
}
