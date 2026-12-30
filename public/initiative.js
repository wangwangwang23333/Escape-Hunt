import {icon,num,btn} from './shared.js';
import {isShadow,ghost,orderSeat} from './avatars.js';

export function myCard(s){
  const mine=s.twins?s.twins.seats.find(p=>p.id===s.twins.self):s.sheet;
  return s.initiative?.revealed.find(c=>c.seat===mine?.seat);
}

export function dealPanel(s){
  if(!s.initiative?.pending||!s.sheet)return '';
  const {revealed}=s.initiative, mine=myCard(s),n=s.players.length;
  const columns=n>=10?5:n===4?2:Math.min(n,3);
  const cards=s.players.map((_,i)=>{
    const card=revealed.find(c=>c.back===i);
    const attrs='data-id="'+i+'" '+(mine||card?'disabled ':'');
    if(!card)return btn('drawSeat','<span>'+num(i+1)+'</span>','ord-back','',attrs+
      'aria-label="抽取第 '+(i+1)+' 张顺位牌背"');
    const shadow=isShadow(s,card.seat);
    return btn('drawSeat',(shadow?ghost:'')+'<b>'+num(card.rank)+'</b><span>'+(card===mine?'我':num(card.seat)+' 号')+'</span>',
      'ord-face'+(card===mine?' mine':'')+(shadow?' sh-card':''),'',attrs+'aria-label="'+num(card.seat)+' 号，第 '+card.rank+' 位'+(shadow?'，暗影':'')+'"');
  }).join('');
  return '<section class="ord-deck"><div class="row"><h3>'+icon('sort')+(mine?'等待其他人':'选一张，翻开即锁定')+'</h3>'+
    '<span>'+revealed.length+' / '+n+' 已抽</span></div><div class="ord-grid" style="--cols:'+columns+'">'+cards+'</div></section>';
}

export function turnBadge(s){
  if(!s.sheet||s.checks?.openingPending||s.initiative?.pending||!['talk','turn'].includes(s.phase))return '';
  const idx=s.order.indexOf(s.sheet.seat);
  if(idx<0)return '';
  const turn=s.phase==='turn',before=idx-s.finished.length;
  const update=myCard(s);
  const hint=turn?(before<0?'你已行动':before===0?'':before===1?'下一位是你':'前面还有 '+before+' 人'):
    (update&&update.rank!==idx+1?'原抽第 '+update.rank+' 位':'');
  if(s.order.length===1||turn&&before===0)return '';
  return '<div class="ord-badge" role="status"><b>'+num(idx+1)+'</b>'+
    '<div><strong>我的顺位</strong>'+(hint?'<span>'+hint+'</span>':'')+'</div>'+
    '<div class="ord-line" aria-label="本轮行动顺序">'+s.order.map((n,i)=>orderSeat(s,n,i===idx?'self':s.finished.includes(n)?'done':n===s.current?'acting':'')).join('')+'</div></div>';
}
