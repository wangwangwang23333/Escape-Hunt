import {avatar} from './avatars.js';
import {btn,esc,icon,num} from './shared.js';
import {twinMap} from './twin-map.js';
import {roomNumber,roomText} from './twin-rooms.js';

const roundButton=(r,index,active)=>btn('twinRound','<span>第 </span>'+r.round+'<span> 轮</span>',
  'tw-rp-round','','data-id="'+index+'" aria-pressed="'+active+'" aria-label="第 '+r.round+' 轮"');
const focusButton=(id,label,cls,extra='')=>btn('twinFocus',label,cls,'','data-id="'+id+'" '+extra);
const end=t=>t.shadow?'暗影':t.hp+' 血';
const tags=items=>'<div class="jr-tags">'+items.map(text=>{
  const tone=/^毒气票/.test(text)?'vote':/^新增污染|成为暗影/.test(text)?'danger':'';
  return '<span'+(tone?' class="tw-rp-'+tone+'"':'')+'>'+esc(roomText(text))+'</span>';
}).join('')+'</div>';

function stats(rank,cash){
  const values=[['武力',rank?.power],['速度',rank?.base],['负重',rank?.load],['轮末金币',cash]]
    .filter(([,value])=>Number.isInteger(value));
  if(!values.length)return '';
  return '<div class="jr-genes" aria-label="初始加点与轮末金币">'+values.map(([name,value])=>
    '<div><span>'+name+'</span><b>'+value+'</b></div>').join('')+'</div>';
}

function details(v,index,active,seat,place){
  const who=seat(active.id);
  const before=v.replay[index-1]?.turns.find(t=>t.id===active.id);
  const change=(before?end(before):'10 血')+' → '+end(active);
  const route=[active.from,...active.path].map((id,i)=>
    '<span>'+esc(i===active.path.length?place(id):roomNumber(id))+'</span>').join(icon('next'));
  const next=active.sailed||active.morgue;
  const transfer=next?'<span class="tw-rp-transfer">'+(active.sailed?'乘船至 ':'阵亡后转至 ')+esc(place(next))+'</span>':'';
  const delta=active.hp-(before?.hp??10);
  return '<div class="jr-focus" aria-live="polite"><div class="jr-name">'+
    avatar(who.seat,active.shadow,who.avatar)+'<b>'+num(who.seat)+' '+esc(who.name)+'</b>'+
    '<strong'+(delta<0?' class="tw-rp-loss"':'')+'>'+change+'</strong></div>'+
    '<div class="jr-route">'+route+transfer+'</div>'+stats(v.ranks.find(p=>p.id===active.id),active.cash)+
    '<div class="tw-rp-events" aria-label="行动记录">'+tags(active.events)+'</div></div>';
}

// Only ended games contain the public turn-by-turn replay. Never substitute
// a player's current private sheet for a missing historical turn.
export function twinReplay(v,round=0,focus=1,compact=false){
  if(!v?.ended||!v.replay?.length)return '';
  const index=Number.isInteger(round)&&v.replay[round]?round:0;
  const r=v.replay[index],turns=r.turns;
  const seat=id=>v.seats.find(p=>p.id===id);
  const board=globalThis.Twins.board(v.rules);
  const place=id=>roomNumber(id)+' '+(board[id]?.name||(id[2]==='2'?'楼梯':'走廊'));
  const active=turns.find(t=>t.id===focus);
  const pressed=on=>' aria-pressed="'+on+'"';
  const nav=v.replay.map((entry,i)=>roundButton(entry,i,i===index)).join('');
  const common='<div class="tw-rp-news"><div class="jr-label"><b>第 '+r.round+' 轮 · 公开事件</b></div>'+
    tags(v.results[index].news)+'</div>';
  const strip='<div class="jr-bar"><div class="jr-rounds">'+nav+'</div>'+
    focusButton(0,icon('people')+'全员','tw-rp-all',pressed(!active))+'</div>';
  const others=active?turns.filter(t=>t.id!==active.id&&t.loc===active.loc):[];
  const caption=active?'<b>'+num(seat(active.id).seat)+' 号 · '+esc(place(active.loc))+'</b>'+
    (others.length?'<span class="jr-share">同房 '+others.map(t=>num(seat(t.id).seat)).join('、')+' 号</span>':'<span>独自到达</span>'):
    '<b>第 '+r.round+' 轮 · 全员落点</b><span>选择玩家查看路线</span>';
  const people=turns.map(t=>{
    const p=seat(t.id),where=esc(place(t.loc));
    const name=esc(p.bot?p.name.replace(/^人机·/,''):p.name);
    const title=num(p.seat)+' '+name;
    const body=avatar(p.seat,t.shadow,p.avatar)+'<span class="jr-person" data-name="'+name+'"><b>'+title+'</b></span>'+
      '<span class="jr-stop" data-place="'+esc(roomNumber(t.loc))+'">'+where+'<small>'+end(t)+'</small></span>';
    return focusButton(t.id,body,'tw-rp-player',pressed(t===active)+
      (active&&active!==t&&t.loc===active.loc?' data-jr-shared':'')+
      ' data-seat="'+num(p.seat)+'" aria-label="'+title+(p.bot?' · 人机':'')+'，'+where+'，'+end(t)+'"');
  }).join('');
  const i=turns.indexOf(active);
  const step=(delta,label)=>focusButton(turns[(i+delta+turns.length)%turns.length].id,
    (delta<0?icon('next'):'')+label+(delta>0?icon('next'):''),'tw-rp-step');
  const switches=active?'<div class="jr-tools">'+step(-1,'上一位')+step(1,'下一位')+'</div>':'';
  const summary=active?details(v,index,active,seat,place):common;
  return '<div class="tw-replay'+(compact?' tw-rp-compact':'')+'">'+strip+
    '<div class="tw-rp-content"><section class="jr-board">'+
    '<div class="tw-rp-map">'+twinMap(v,{compact,replay:index,focus:active?.id||0})+'</div>'+
    '<div class="jr-caption">'+caption+'</div></section>'+
    '<section class="tw-rp-inspector">'+summary+
    '<div class="jr-label tw-rp-heading"><b>全员落点</b>'+switches+'</div>'+
    '<div class="jr-list" aria-label="按座号查看路线">'+people+'</div></section></div></div>';
}
