import {btn,icon,esc,num} from './shared.js';
import {avatar} from './avatars.js';
import {ids,name} from './routes.mjs';
import {journeyMap} from './journey-map.js';

const rounds=s=>s?.guided&&s.phase==='ended'&&Array.isArray(s.journeys)?
  s.journeys.filter(r=>r.turns?.length):[];
export const journeyLink=s=>rounds(s).length?btn('journey','地图复盘','jr-entry','map'):'';
const target=t=>t.route?.at(-1);
const room=id=>ids.includes(id)?id+(name(id)?' '+name(id):''):'未记录';
const current=(round,n)=>round.turns.find(t=>t.seat===n);
const nick=(s,n)=>esc(s.players.find(p=>p.seat===n)?.name||'');
const end=t=>t.shadow?'暗影':Number.isInteger(t.hp)?t.hp+' 血':'';
const actionText=t=>t.actions?.length?t.actions.map(esc).join(' · '):t.route?.length>1?'':'未移动';
const pressed=on=>' aria-pressed="'+String(on)+'"';
const button=(k,html,attrs='')=>'<button type="button" data-jr="'+k+'" '+attrs+'>'+html+'</button>';

// Positions and events come from the committed end-of-game projection. No
// live sheet, notebook, inventory or network request is needed for playback.
export function journeyView(s,index=0,seat=0,playing=false){
  const data=rounds(s),r=data[index];
  if(!r)return '';
  const active=current(r,seat);
  const occupants=active?r.turns.filter(t=>target(t)===target(active)):[];
  const where=active?room(target(active)):'全员位置';
  const tabs=data.map((q,i)=>'<button data-jr-round="'+q.round+'"'+pressed(i===index)+'>第 '+q.round+' 轮</button>').join('');
  const group=occupants.length>1?'<span class="jr-share">同房 '+occupants.filter(t=>t!==active).map(t=>num(t.seat)).join('、')+' 号</span>':'';
  const header='<div class="jr-head"><h2 id="jr-title">'+icon('map')+'地图复盘</h2>'+
    '<div class="jr-tools">'+button('prev',icon('next')+'<span>上一位</span>','aria-label="上一位"')+
    button('auto',icon(playing?'pause':'play')+(playing?'暂停':'自动播放'),pressed(playing))+
    button('next','<span>下一位</span>'+icon('next'),'aria-label="下一位"')+
    button('close',icon('close'),'aria-label="关闭复盘"')+'</div></div>';
  const strip='<div class="jr-bar"><div class="jr-rounds">'+tabs+'</div>'+(r.legacy?'<small class="jr-legacy" title="仅列出原存档能核对的操作">旧档回放</small>':'')+button('all',icon('people')+'全员',pressed(!active))+'</div>';
  const details=active?'<div class="jr-focus" aria-live="polite"><div class="jr-name">'+
    avatar(active.seat,active.shadow,s.players.find(p=>p.seat===active.seat)?.avatar)+'<b>'+num(active.seat)+' '+nick(s,active.seat)+'</b><strong>'+end(active)+'</strong></div>'+
    '<div class="jr-route">'+active.route.map((id,i)=>'<span>'+esc(i===active.route.length-1?room(id):id)+'</span>').join(icon('next'))+'</div>'+
    (actionText(active)?'<div class="jr-tags">'+(active.actions?.length?active.actions.map(t=>'<span>'+esc(t)+'</span>').join(''):actionText(active))+'</div>':'')+'</div>':'';
  const list=r.turns.map(t=>'<button data-jr-seat="'+t.seat+'"'+pressed(t===active)+
    (active&&target(active)===target(t)&&active!==t?' data-jr-shared':'')+' aria-label="'+num(t.seat)+' 号 '+nick(s,t.seat)+'，'+esc(room(target(t)))+'，'+end(t)+'">'+
    avatar(t.seat,t.shadow,s.players.find(p=>p.seat===t.seat)?.avatar)+'<span class="jr-person"><b>'+num(t.seat)+' '+nick(s,t.seat)+'</b>'+
    (actionText(t)?'<small>'+actionText(t)+'</small>':'')+'</span><span class="jr-stop" data-place="'+esc(target(t))+'">'+esc(room(target(t)))+'<small>'+end(t)+'</small></span></button>').join('');
  return header+strip+'<div class="jr-content"><section class="jr-board"><div class="jr-picture">'+journeyMap(r.turns,active?.seat||0,r.gas||[])+'</div>'+
    '<div class="jr-caption"><b>第 '+r.round+' 轮 · '+esc(where)+'</b>'+group+
    (!active&&data.length<s.round?'<span>部分回合未记录</span>':'')+'</div></section>'+
    '<section class="jr-right">'+details+'<div class="jr-label"><b>行动顺序</b>'+
    (active?'<span>第 '+(r.turns.indexOf(active)+1)+' 位，共 '+r.turns.length+' 人</span>':'<span>点玩家或房间看路线</span>')+
    '</div><div class="jr-list">'+list+'</div></section></div>';
}
let reader;
export function closeJourney(){
  if(!reader)return;
  const {panel,timer}=reader;
  reader=null;
  clearTimeout(timer);
  panel.onkeydown=panel.onclick=panel.oncancel=null;
  panel.close();panel.replaceChildren();
}
export function syncJourney(state){
  if(reader&&(!rounds(state).length||state.code!==reader.code||JSON.stringify(state.journeys)!==reader.signature))closeJourney();
}
export function openJourney(s){
  closeJourney();
  const data=rounds(s);
  if(!data.length)return;
  const panel=document.querySelector('#journey');
  const session=reader={panel,code:s.code,signature:JSON.stringify(data)};
  let index=0,seat=0,playing=false;
  const nth=()=>data[index].turns.findIndex(t=>t.seat===seat);
  function step(direction){
    let next=nth()+direction;
    if(!seat)next=direction>0?0:data[index].turns.length-1;
    else if(next<0){
      index=(index+data.length-1)%data.length;
      next=data[index].turns.length-1;
    }else if(next>=data[index].turns.length){
      index=(index+1)%data.length;next=0;
    }
    seat=data[index].turns[next].seat;
  }
  function paint(){
    if(reader!==session)return;
    clearTimeout(session.timer);
    const scroll=seat?panel.querySelector('.jr-list')?.scrollTop||0:0;
    const focus=panel.contains(document.activeElement)?document.activeElement.dataset:null;
    const key=focus&&['jr','jrRound','jrSeat','jmRoom'].find(k=>focus[k]);
    panel.innerHTML=journeyView(s,index,seat,playing);
    if(!panel.open)panel.showModal();
    const list=panel.querySelector('.jr-list');
    list.scrollTop=scroll;
    const cur=list.querySelector('[aria-pressed=true]');
    if(cur){
      const item=cur.getBoundingClientRect(),windowBox=list.getBoundingClientRect();
      if(item.top<windowBox.top||item.bottom>windowBox.bottom)
        list.scrollTop+=item.top-windowBox.top-(list.clientHeight-item.height)/2;
    }
    const tabs=panel.querySelector('.jr-rounds'),tab=tabs.querySelector('[aria-pressed=true]');
    tabs.scrollLeft=tab.offsetLeft-(tabs.clientWidth-tab.offsetWidth)/2;
    if(key)[...panel.querySelectorAll('button')].find(b=>b.dataset[key]===focus[key])?.focus({preventScroll:true});
    if(!playing)return;
    const t=current(data[index],seat);
    if(index===data.length-1&&nth()===data[index].turns.length-1){
      playing=false;
      const btn=panel.querySelector('[data-jr=auto]');
      btn.innerHTML=icon('play')+'重新播放';btn.setAttribute('aria-pressed','false');return;
    }
    session.timer=setTimeout(()=>{
      if(reader!==session)return;
      if(document.hidden)playing=false;
      else step(1);
      paint();
    },Math.max(3600,Math.min(10000,2600+actionText(t).length*76+(t.route?.length||0)*205)));
  }
  function act(key){
    if(key==='close')return closeJourney();
    if(key==='auto'){
      playing=!playing;
      if(playing&&(!seat||index===data.length-1&&nth()===data[index].turns.length-1))step(1);
    }else{
      playing=false;
      if(key==='all')seat=0;
      if(key==='next'||key==='prev')step(key==='next'?1:-1);
    }
    paint();
  }
  panel.oncancel=e=>{e.preventDefault();closeJourney()};
  panel.onclick=e=>{
    const b=e.target.closest('button');
    if(!b)return;
    const d=b.dataset;
    if(d.jr)return act(d.jr);
    if(d.jrRound){
      const i=data.findIndex(r=>r.round===+d.jrRound);
      if(i<0)return;
      index=i;
      if(!current(data[i],seat))seat=0;
    }else if(d.jrSeat)seat=+d.jrSeat;
    else if(d.jmRoom){
      const group=data[index].turns.filter(t=>target(t)===d.jmRoom);
      if(!group.length)return;
      seat=group[(group.findIndex(t=>t.seat===seat)+1)%group.length].seat;
    }else return;
    playing=false;
    paint();
  };
  panel.onkeydown=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();act(e.key==='ArrowRight'?'next':'prev');
    }
  };
  paint();
}
