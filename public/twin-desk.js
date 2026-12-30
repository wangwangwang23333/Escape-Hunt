import {btn,clockControls,esc,icon,num} from './shared.js';
import {orderSeat} from './avatars.js';
import {leaderboard,twinState} from './standings.js';
import {twinMap} from './twin-map.js';
import {roomText,publicNews} from './twin-rooms.js';

// Seat numbers in turn order stay fixed across changes in the HP ranking.
function turnLine(s){
  if(!['talk','move'].includes(s.twins.stage)||!s.twins.turnOrder?.length)return '';
  const state=twinState(s);
  const slots=state.order.map(n=>orderSeat(state,n,n===state.current?'acting':
    state.phase==='turn'&&state.finished.includes(n)?'done':''));
  return '<div class="tw-queue"><b>行动顺序</b><div class="ord-line" aria-label="按座号显示行动顺序">'+slots.join('')+'</div></div>';
}

function clock(s,host){
  const v=s.twins;
  if(v.ended){
    const wiped=v.ranks[0]?.lastHp!=null;
    const winners=v.ranks.filter(p=>p.rank===1).map(p=>v.seats.find(x=>x.id===p.id));
    const winner=winners.length===1?winners[0]:null;
    const title=winner?num(winner.seat)+' 号 · '+esc(winner.name)+' 获胜':winners.length+' 人并列第一';
    const rule=wiped?'全员阵亡，按轮初生命排名':'同血时，基础武力高者在前';
    return '<section class="box clockface lb-playing"><div class="lb-clock"><div>'+
      '<div class="df-round"><strong>第 '+s.round+' 轮结束</strong><span>'+rule+'</span></div>'+
      '<h2'+(winner?.name.length>6?' class="df-long-title"':'')+'>'+title+'</h2></div>'+
      btn('twinReplay','对局回放','primary','history')+'</div></section>';
  }
  const paused=s.remaining!=null,finished=v.ready.length===v.seats.length;
  const player=id=>v.seats.find(p=>p.id===id);
  const order=v.turnOrder??[],first=player(order[0]);
  const actor=v.stage==='move'?player(v.current):null;
  const following=actor&&player(order[order.indexOf(v.current)+1]);
  const title={build:'加点与选房',deal:'抽取顺位',talk:'自由讨论',report:'本轮战况',
    move:actor?num(actor.seat)+' 号 · '+esc(actor.name)+' 行动中':'全员行动结束'}[v.stage];
  const cue=v.stage==='deal'?'在手机翻牌':v.stage==='talk'&&first?'首位 '+num(first.seat)+' 号':
    actor?(following?'下一位 '+num(following.seat)+' 号':'最后一位'):'';
  const next={build:finished&&'结算出生战斗',talk:'开始依次行动',report:'进入第 '+(s.round+1)+' 轮',
    move:actor?.bot?'让人机行动':finished&&'结算本轮'}[v.stage];
  const mode=host&&v.autoAdvance?'<span class="df-auto">'+(paused?'推进已暂停':'自动推进')+'</span>':'';
  const hint=mode&&paused?'':'<div class="timing" data-hint role="status"></div>';
  const controls=host?'<div class="clockactions">'+clockControls(paused)+
      (next?btn('twinAdvance',next+icon('next'),'primary'):'')+'</div>':'';
  return '<section class="box clockface'+(actor?' df-turn':'')+'"><div class="lb-clock">'+
    '<div><div class="df-round"><strong>第 '+s.round+' / '+s.rounds+' 轮</strong>'+mode+
    (cue?'<span>'+cue+'</span>':'')+hint+'</div><h2'+(actor?.name.length>6?' class="df-long-title"':'')+'>'+title+
    '</h2></div><div class="countdown" data-time>--:--</div>'+controls+'</div>'+turnLine(s)+'</section>';
}

function feed(s){
  const v=s.twins,last=v.results.at(-1);
  const lines=[];
  function add(text,type='info',symbol=''){
    lines.push('<span class="tw-news-'+type+'">'+(symbol?icon(symbol):'')+esc(roomText(text))+'</span>');
  }
  if(v.stage==='build'){
    add('选出生房，分配 10 点属性，速度至少 1 点。','info','map');
    add('同房出生立即战斗','fight','swords');
  }else if(['deal','talk','move'].includes(v.stage)){
    add('毒区扣 '+v.gasDamage+' 血','gas','alert');
    if(s.round===1)add('免交水粮','good');
    if(s.round===1&&v.opening?.sites.length)add('出生战斗 '+v.opening.sites.join('、'),'fight','swords');
    if(v.rules.auction&&[2,4].includes(s.round))add('可出资开桥','good');
    if(v.next){
      if(v.rules.dynamic||v.rules.auction||v.rules.engineer)add('下轮通桥 '+v.next.bridges.join('、')+' 层');
      if(v.next.power.length)add('下轮通电 '+v.next.power.join('、'),'power','skill');
    }
  }else{
    for(const line of publicNews(last?.news??[])){
      if(line.startsWith('新增毒区'))add(line,'gas','alert');
      else if(/战斗|乱斗/.test(line))add(line,'fight','swords');
      else if(line.includes('暗影'))add(line,'shadow');
      else add(line,'good');
    }
    if(!lines.length)add('本轮无公开事件');
  }
  return '<aside class="box lb-feed" aria-label="公开事件">'+lines.join('')+'</aside>';
}

export function twinDesk(s,host){
  return '<main class="live board-view twin-desk" data-phase="'+s.twins.stage+'">'+
    '<div class="lb-side">'+clock(s,host)+
    '<section class="box building lb-map" aria-label="双塔楼层图">'+twinMap(s.twins,{})+'</section>'+
    feed(s)+'</div>'+leaderboard(s,host)+'</main>';
}
