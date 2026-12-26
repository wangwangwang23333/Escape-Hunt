import {btn,esc,icon,num,seat} from './shared.js';
import {thumbnail} from './cards.js';
import {avatar,isShadow,statusBadges} from './avatars.js';

// The current order can differ from the ranks on the cards at reveal time.
const rank=(s,n)=>s.order.indexOf(n)+1;
const position=(s,n)=>'第 '+rank(s,n)+' 位';
function requests(s) {
  const x=s.sheet;
  if(s.phase!=='talk'||!x||s.me===null||s.me==='host'||s.me==='screen'||
     s.checks?.openingPending||s.initiative?.pending||x.shadow||x.ready===false)return null;
  const mine=x.seat, list=x.trades||[];
  const incoming=list.filter(t=>t.to===mine);
  const sent=list.find(t=>t.from===mine);
  const reply=x.plan?.tradeReply?.text;
  return {
    mine,sent,all:sent?[...incoming,sent]:incoming,
    reply:reply?'<div class="tr-reply" role="status"><span>'+esc(reply)+'</span></div>':''
  };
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
  const value=t.item==='顺位卡'?exchange(s,mine,other):
    '<div class="tr-item">'+thumbnail(t.item)+'<div><small>'+(receive?'对方给你':'你给对方')+
    '</small><strong>'+esc(t.item)+' × 1</strong></div></div>';
  const actions=receive?btn('reject','拒绝','secondary','',attr)+btn('accept','接受','primary','check',attr):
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
  const choices=option('顺位卡','顺位卡 · '+position(s,r.mine))+
    [...new Set(x.bag)].map(item=>{
      const reserved=x.makeup?.stage==='sent'&&x.makeup.item===item;
      const count=x.bag.filter(a=>a===item).length-Number(reserved);
      return count>0?option(item,item+' × '+count):'';
    }).join('');
  return '<form id="offer" data-sheet>'+(r.all.length?'<h3>发起交易</h3>':'')+
    '<label>目标玩家<select name="to" required>'+targets+'</select></label>'+
    '<label>交付 1 张<select name="item" required>'+choices+'</select></label>'+
    (r.sent?'<div class="tr-replace">新请求将替换已发出的请求</div>':'')+
    '<button type="submit" class="primary">发出请求</button></form>'+
    '<div class="tr-help"><p>对方接受后生效。任一方顺位改变，换位请求失效。</p>'+
    (people.some(p=>p.bot)?'<p>人机约 3 秒后回复，只换更靠前的顺位。</p>':'')+'</div>';
}

export function tradePanel(s) {
  const r=requests(s);
  if(!r)return '';
  const list=r.all.length?'<section class="tr-list"><h3>交易请求 · '+r.all.length+'</h3>'+
    r.all.map(t=>requestCard(s,t)).join('')+'</section>':'';
  return '<div class="tr-panel">'+list+(r.all.length?'':r.reply)+offer(s,r)+'</div>';
}
