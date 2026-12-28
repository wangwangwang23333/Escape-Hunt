import {btn,esc,icon} from './shared.js';
import {name} from './routes.mjs';
import {thumbnail} from './cards.js';

const room=id=>[id,name(id)].filter(Boolean).map(esc).join(' ');
const health=r=>r.shadow?'暗影':r.hp+' 血';
const tone=n=>n<0?'loss':n>0?'gain':'flat';
const signed=n=>(n>0?'+':n<0?'−':'')+Math.abs(n);

function cards(items){
  const counts=new Map();
  for(const item of items)counts.set(item,(counts.get(item)||0)+1);
  return [...counts].map(([item,n])=>'<span>'+thumbnail(item)+esc(item)+(n>1?' ×'+n:'')+'</span>').join('');
}

function selector(rows,active){
  return '<div class="pr-rounds" role="group" aria-label="按轮次查看个人记录">'+rows.map(r=>{
    const color=r.shadow?'out':r.hp<=3?'low':r.hp<=6?'mid':'high';
    const label=r.shadow?'暗影':esc(r.hp);
    return btn('logs','<small>'+r.round+' 轮</small><span class="pr-level"><i style="height:'+Math.max(0,Math.min(100,r.hp*10))+'%"></i></span><b>'+label+'</b>',
      'pr-tab '+color,'','data-id="'+r.round+'" aria-pressed="'+(active===r)+'" aria-label="第 '+r.round+' 轮，'+esc(health(r))+'"');
  }).join('')+'</div>';
}

function trip(r){
  const stops=r.route;
  if(!stops?.length)return '';
  const start=room(stops[0]),end=room(stops.at(-1));
  const heading='<span>'+icon('map')+start+(stops.length>1?icon('next')+'<b>'+end+'</b>':'')+'</span>';
  if(stops.length<=2)return '<div class="pr-trip">'+heading+'</div>';
  return '<details class="pr-trip"><summary>'+heading+'<small>'+(stops.length-1)+' 步'+icon('down')+'</small></summary>'+
    '<div class="pr-path">'+stops.map((id,i)=>'<span>'+(i?icon('next'):'')+'<b>'+esc(id)+'</b></span>').join('')+'</div></details>';
}

function entry(kind,glyph,title,detail='',amount='',extra=''){
  return '<li class="pr-event '+kind+'"><i>'+icon(glyph)+'</i><div><strong>'+esc(title)+'</strong>'+
    (detail?'<small>'+esc(detail)+'</small>':'')+(extra?'<div class="pr-cards">'+extra+'</div>':'')+'</div>'+amount+'</li>';
}
function hpChange(title,detail,n,hp){
  const color=tone(n);
  return entry(color,/战斗|乱斗/.test(title)?'swords':n>0?'plus':n<0?'minus':'check',title,detail,
    '<span class="pr-hp"><b>'+(n?signed(n):'不变')+'</b><small>剩 '+hp+' 血</small></span>');
}
function events(r){
  const out=[];
  let lastHp=r.startHp;
  for(const text of r.logs){
    // Keep unrecognised records verbatim, including records from old versions.
    if((/^抵达 /.test(text) && r.route.length) || /^出生战斗结束，生命 /.test(text))continue;
    let m;
    if((m=/^(.*) · 生命 ([+-]\d+)，现为 (\d+)$/.exec(text))){
      const [title,...detail]=m[1].split(' · ');
      lastHp=+m[3];
      out.push(hpChange(title,detail.join(' · '),+m[2],lastHp));
    }else if((m=/^金条兑换 · 生命 \+(\d+)$/.exec(text))){
      lastHp=r.hp;out.push(hpChange('金条兑换','',+m[1],lastHp));
    }else if((m=/^经过激光室，当前生命 (\d+)$/.exec(text))){
      const hp=+m[1];
      out.push(hpChange('激光室','',lastHp===hp?0:-1,hp));lastHp=hp;
    }else if((m=/^((?:出生)?(?:乱斗|战斗)) · (.+)，未扣血$/.exec(text))){
      out.push(entry('flat','swords',m[1],m[2],'<span class="pr-hp"><b>未扣血</b></span>'));
    }else if((m=/^(抽到|领取空投|丢弃|保留|使用金条额外获得|拾取|回收)：(.+)$/.exec(text))){
      out.push(entry('loot','list',m[1],'','',cards(m[2].split('、'))));
    }else if((m=/^在 (B?\d+) 复活，生命 (\d+)/.exec(text))){
      lastHp=+m[2];out.push(hpChange('复活',m[1],lastHp,lastHp));
    }else if(text==='肾上腺素将在下一轮生效'){
      out.push(entry('loot','list','使用肾上腺素',r.final?'末轮使用无效':'下轮速度 10，保底 1 血'));
    }else if(text.startsWith('肾上腺素生效')){
      out.push(entry('effect','skill','肾上腺素','速度 10，保底 1 血'));
    }else if(text.startsWith('成为暗影')){
      out.push(entry('loss','alert','成为暗影',r.final?'':text.split('，')[1]));
    }else out.push(entry('effect','skill',text));
  }
  if(r.rocket)out.push(entry('effect','notice','火箭筒目标',r.rocket));
  return '<ol class="pr-list">'+out.join('')+'</ol>';
}

export function personalRecords(s,selected){
  const x=s.sheet;
  const rows=x.records?.length?x.records:[{round:s.round,hp:x.hp,shadow:x.shadow,logs:x.log||[],route:[]}];
  const r=rows.find(v=>v.round===Number(selected))||rows.at(-1);
  const live=r.round===s.round && !['ended','review'].includes(s.phase);
  const gain=Number.isInteger(r.startHp)?r.hp-r.startHp:null;
  const paid={'交水和粮食':'交齐','交水':'仅交水','交粮食':'仅交粮食','未交':'未交','免交':'免交'};
  const summary=[
    r.vote?'毒气票 <b>'+esc(r.vote)+(r.weight>1?' ×'+r.weight:'')+'</b>':'',
    r.ration?'水粮 <b>'+esc(paid[r.ration]||r.ration)+'</b>':'',
    r.gas && !r.gas.includes('扣') && r.gas!=='所在楼层无毒气'?'<b>'+esc(r.gas)+'</b>':''
  ].filter(Boolean);
  return '<section class="pr-log" data-round="'+r.round+'">'+selector(rows,r)+
    '<div class="pr-header"><div class="pr-title"><h3>第 '+r.round+' 轮</h3>'+
    (live?'<small>进行中</small>':'')+'<div class="pr-change">'+
    (gain!==null?'<span>'+r.startHp+'</span>'+icon('next'):'')+'<b>'+esc(health(r))+'</b>'+
    (gain?'<em class="'+tone(gain)+'">'+signed(gain)+'</em>':'')+'</div></div>'+
    trip(r)+(summary.length?'<div class="pr-facts">'+summary.map(v=>'<span>'+v+'</span>').join('')+'</div>':'')+'</div>'+
    (r.partial?'<small class="pr-partial">本轮记录不完整</small>':'')+
    events(r)+(!r.logs.length && !r.partial && !r.rocket?'<div class="pr-empty">本轮暂无行动</div>':'')+
    (r.inventory?.length?'<section class="pr-bag"><h4>'+(live?'当前':'轮末')+'背包</h4><div class="pr-cards">'+cards(r.inventory)+'</div></section>':'')+
    '</section>';
}
