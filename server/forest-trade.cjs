'use strict';
const {randomUUID}=require('node:crypto');
const {check,label}=require('./forest-common.cjs');

function terms(f,value){
  check(value && Number.isInteger(value.hp) && value.hp>=0 && value.hp<=10,'每方可填写 0～10 点生命');
  const cards=value.cards;
  check(Array.isArray(cards) && cards.length<=f.count*f.count &&
    cards.every(n=>Number.isInteger(n)&&n>=1&&n<=f.count),'请核对捕食卡号码');
  return {hp:value.hp,cards:cards.slice()};
}
// Work with physical copies. An exchange cannot fund either offer with its incoming leg.
function reserve(p,give,want){
  if(!p.hp || p.hp<=give.hp || p.received+want.hp>10)return null;
  const rest=p.cards.slice();
  for(const n of give.cards){
    const i=rest.indexOf(n);
    if(i<0)return null;
    rest.splice(i,1);
  }
  return rest;
}
function participants(f,o){
  return [o.from,o.to].map(id=>f.people.find(q=>q.id===id));
}
function notice(f,o,text){
  const [a,b]=participants(f,o);
  for(const [p,q] of [[a,b],[b,a]])p.receipts.push('第 '+f.round+' 轮 · 与 '+label(q)+' '+q.name+' 的报价'+text);
}
function prune(f){
  f.offers=f.offers.filter(o=>{
    const [a,b]=participants(f,o);
    // Only a confirmed leg reserves resources, never probe someone else's hidden hand.
    if(a.hp && b.hp && (!o.confirmed.includes(a.id)||reserve(a,o.give,o.want)) &&
      (!o.confirmed.includes(b.id)||reserve(b,o.want,o.give)))return true;
    notice(f,o,'已失效');
    return false;
  });
}
function describe(t){
  return [t.hp?t.hp+' 血':'',t.cards.length?'号码卡 '+t.cards.join('、'):''].filter(Boolean).join('，')||'无';
}
function trade(f,p,d){
  const o=f.offers.find(o=>o.id===d.id);
  if(d.id!=null || d.op!=='offer'){
    check(o && [o.from,o.to].includes(p.id) && o.version===d.version,'报价已更新或撤回，请重新查看',409);
  }
  if(d.op==='offer'){
    const q=f.people.find(a=>a.id===d.to);
    check(q?.hp && q!==p && (!o||[o.from,o.to].includes(q.id)),'请选择另一位存活玩家');
    const give=terms(f,d.give),want=terms(f,d.want);
    check(give.hp||want.hp||give.cards.length||want.cards.length,'请添加生命或捕食卡');
    check(reserve(p,give,want),'请检查手牌和收血额度，付出后至少保留 1 血');
    const next={id:o?.id??randomUUID(),version:(o?.version||0)+1,from:p.id,to:q.id,give,want,confirmed:[]};
    if(o)Object.assign(o,next);
    else f.offers.push(next);
    return;
  }
  const drop=()=>f.offers.splice(f.offers.indexOf(o),1);
  if(d.op==='cancel'){notice(f,o,'已取消');drop();return}
  check(!o.confirmed.includes(p.id),'已确认，请等对方回应',409);
  const [a,b]=participants(f,o),{give,want}=o;
  const one=reserve(a,give,want),two=reserve(b,want,give);
  check(p===a?one:two,'请检查手牌和收血额度，付出后至少保留 1 血');
  o.confirmed.push(p.id);
  if(o.confirmed.length<2)return;
  drop();
  if(!one||!two){notice(f,o,'已失效');return}
  for(const [payer,other,outgoing,incoming,rest] of [[a,b,give,want,one],[b,a,want,give,two]]){
    payer.hp+=incoming.hp-outgoing.hp;
    payer.received+=incoming.hp;
    payer.cards=rest.concat(incoming.cards);
    payer.receipts.push('第 '+f.round+' 轮 · 与 '+label(other)+' '+other.name+' 成交 · 付出 '+describe(outgoing)+' · 收到 '+describe(incoming));
  }
  // A sold copy cannot back any earlier quote made by its owner.
  f.offers=f.offers.filter(t=>{
    const [owner,partner]=participants(f,t);
    const unspent=(who,outgoing,incoming)=>who!==a&&who!==b||
      reserve({...who,cards:who===a?one:two},outgoing,incoming);
    if(unspent(owner,t.give,t.want) && (!t.confirmed.includes(partner.id)||unspent(partner,t.want,t.give)))return true;
    notice(f,t,'已失效');
    return false;
  });
  prune(f);
}
module.exports={trade,prune};
