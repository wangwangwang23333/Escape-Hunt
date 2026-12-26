import {btn,esc,icon,num,seat} from './shared.js';
import {thumbnail} from './cards.js';
import {avatar,isShadow,statusBadges} from './avatars.js';

// The current order can differ from the ranks on the cards at reveal time.
const rank=(s,n)=>s.order.indexOf(n)+1;
const position=(s,n)=>'第 '+rank(s,n)+' 位';
const swaps=[{item:'水',want:'粮食'},{item:'粮食',want:'水'}];
const swapName=t=>t.item+'换'+t.want;

// A single native select keeps a swap distinct from a one-way gift.
export function offerChoice(choice){
  const swap=swaps.find(t=>swapName(t)===choice);
  return swap?{...swap}:{item:choice};
}
export function offerCaption(to,choice){
  if(!to||!choice)return '发出请求';
  const {item,want}=offerChoice(choice);
  const action=want?'用'+choice:item==='顺位卡'?'互换顺位':'送出'+item;
  return '发给 '+num(to)+' 号 · '+action;
}
function requests(s) {
  if(!s?.me||s.me==='host'||s.me==='screen'||s.phase!=='talk')return null;
  const x=s.sheet;
  if(!x||s.checks?.openingPending||s.initiative?.pending||x.shadow||x.ready===false)return null;
  const mine=x.seat, list=x.trades||[];
  const incoming=list.filter(t=>t.to===mine);
  const sent=list.find(t=>t.from===mine);
  const reply=x.plan?.tradeReply?.text;
  return {
    mine,sent,all:sent?[...incoming,sent]:incoming,
    reply:reply?'<div class="tr-reply" role="status"><span>'+esc(reply)+'</span></div>':''
  };
}

function cannotPay(x,t){
  if(!t.want||x.seat!==t.to||x.loot?.give?.[t.want]>0)return '';
  return x.bag?.includes(t.want)?t.want+'已预留':'缺少'+t.want;
}
export function tradeResponse(s,op,from,id){
  const t=requests(s)?.all.find(q=>q.from===Number(from)&&(q.id||'')===(id||''));
  if(!t||op==='accept'&&t.to!==s.sheet.seat)throw Error('交易请求已更新，请重新确认');
  const payload={op,from:t.from,tradeId:t.id};
  if(op==='accept'&&t.want){
    const reason=cannotPay(s.sheet,t);
    if(reason)throw Error(reason);
    payload.want=t.want;
  }
  return payload;
}
function swapCard(t,receive){
  const card=(item,label)=>'<div>'+thumbnail(item)+'<div><small>'+label+'</small><strong>'+esc(item)+' × 1</strong></div></div>';
  return '<div class="tr-swap">'+card(receive?t.want:t.item,'你付出')+
    '<span aria-hidden="true">→</span>'+card(receive?t.item:t.want,'你获得')+'</div>';
}

function exchange(s,mine,other) {
  const line=(who,from,to)=>'<div><span>'+who+'</span><span>'+position(s,from)+'</span>'+
    '<span class="tr-arrow">→</span><b>'+position(s,to)+'</b></div>';
  return '<div class="tr-order"><strong>'+icon('sort')+'互换顺位卡</strong>'+
    line('你',mine,other)+line('对方',other,mine)+'</div>';
}

function requestCard(s,t) {
  const mine=s.sheet.seat, receive=t.to===mine;
  const other=receive?t.from:t.to, p=seat(s,other);
  if(!p)return '';
  const attr='data-id="'+esc(t.from)+'"'+(t.id?' data-trade-id="'+esc(t.id)+'"':'');
  const bot=!receive&&p.bot;
  const status=receive?'待你确认':bot?'人机待回复':'待对方确认';
  const value=t.want?swapCard(t,receive):t.item==='顺位卡'?exchange(s,mine,other):
    '<div class="tr-item">'+thumbnail(t.item)+'<div><small>'+(receive?'对方给你':'你给对方')+
    '</small><strong>'+esc(t.item)+' × 1</strong></div></div>';
  const reason=cannotPay(s.sheet,t);
  const actions=receive?btn('reject','拒绝','secondary','',attr)+
    btn('accept',reason||(t.want?'确认交换':'接受'),'primary',reason?'':'check',attr+(reason?' disabled':'')):
    btn('reject','撤回','secondary','',attr);
  return '<article class="trade tr-request'+(receive?' tr-in':'')+'" data-from="'+esc(t.from)+'">'+
    '<div class="tr-party">'+avatar(other,isShadow(s,other),p.avatar)+'<strong>'+num(other)+' 号 · <bdi>'+esc(p.name)+'</bdi>'+statusBadges(s,other)+'</strong><span>'+status+'</span></div>'+
    value+'<div class="tr-controls">'+(bot?'<small>约 3 秒后回复</small>':'')+actions+'</div></article>';
}

export function tradeBanner(s) {
  const r=requests(s);
  if(!r||(!r.all.length&&!r.reply))return '';
  const first=r.all[0], n=r.all.length;
  const more=n>1?btn('trade','查看全部 '+n+' 条交易请求'+icon('next'),'tr-more'):'';
  return '<section class="tr-banner" aria-label="交易动态">'+(first?requestCard(s,first):'')+more+(first?'':r.reply)+'</section>';
}

function offer(s,r) {
  const x=s.sheet;
  const people=(x.eligible||[]).filter(n=>n!==r.mine).map(n=>seat(s,n)).filter(Boolean);
  if(!people.length)return '<p class="tr-help">目前没有可以交易的其他存活玩家。</p>';
  const option=(id,text)=>'<option value="'+esc(id)+'">'+esc(text)+'</option>';
  const targets=people.map(p=>option(p.seat,num(p.seat)+' 号 · '+p.name+(p.bot?'（人机）':'')+' · '+position(s,p.seat))).join('');
  // Replacing a sent offer releases its card. A separate makeup gift stays reserved.
  const counts=new Map();
  for(const item of x.bag)counts.set(item,(counts.get(item)||0)+1);
  if(x.makeup?.stage==='sent')counts.set(x.makeup.item,(counts.get(x.makeup.item)||0)-1);
  const choices=option('顺位卡','互换顺位 · '+position(s,r.mine))+
    swaps.filter(t=>counts.get(t.item)>0).map(t=>option(swapName(t),'用'+swapName(t)+' · 各 1 张')).join('')+
    [...counts].filter(([,count])=>count>0).map(([item,count])=>option(item,'送出'+item+' × 1 · 可用 '+count+' 张')).join('');
  return '<form id="offer" data-sheet>'+(r.all.length?'<h3>发起交易</h3>':'')+
    '<label>目标玩家<select name="to" required>'+targets+'</select></label>'+
    '<label>交易内容<select name="item" required>'+choices+'</select></label>'+
    (r.sent?'<div class="tr-replace">新请求将替换已发出的请求</div>':'')+
    '<button type="submit" class="primary">发出请求</button></form>'+
    '<div class="tr-help">对方接受后生效。'+(people.some(p=>p.bot)?'人机约 3 秒后回复。':'')+'</div>';
}

export function tradePanel(s) {
  const r=requests(s);
  if(!r)return '';
  const list=r.all.length?'<section class="tr-list"><h3>交易请求 · '+r.all.length+'</h3>'+
    r.all.map(t=>requestCard(s,t)).join('')+'</section>':'';
  return '<div class="tr-panel">'+list+(r.all.length?'':r.reply)+offer(s,r)+'</div>';
}
