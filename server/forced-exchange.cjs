'use strict';

const {randomInt} = require('node:crypto');
const stock = require('./stock.cjs');
const {append:log} = require('./personal-records.cjs');

const error = message => { throw Object.assign(new Error(message),{status:409}); };
const bySeat = (r,n) => [...r.sheets.values()].find(s=>s.seat===n);
const locked = (r,s) => r.phase==='turn' && !!r.finished?.includes(s.seat);
const pending = r => r.phase==='turn' && [...r.sheets.values()].find(s=>s.plan.gift && locked(r,s));

// A reserved card is held back by stock.give(), but still belongs to its owner.
function canDeliver(s,item) {
  return s.bag.filter(x=>x===item).length>stock.planned(s,item);
}
function eligible(r,s,t) {
  return t && t!==s && !t.shadow && !s.targeted.includes(t.seat) &&
    r.finished.includes(t.seat) && r.order.indexOf(t.seat)>=0 &&
    r.order.indexOf(t.seat)<r.order.indexOf(s.seat);
}
function reserve(r,s,t,item) {
  if (!eligible(r,s,t)) error('只能选择排在你前面、已行动且未成功交换过的存活玩家');
  if (s.plan.gift || s.swapResult?.round===r.round) error('本轮已安排交换');
  if (typeof item!=='string' || !stock.give(r,s,item)) error('这张道具不可交换，请检查背包或预选');
  // No query of the other hand until the donor has finished.
  s.plan.gift={from:s.seat,to:t.seat,item,exchange:true};
  log(s,'预留'+item+'，与 '+t.seat+' 号交换');
}
function cancel(r,s) {
  if (r.phase!=='turn' || !s.plan.gift) error('没有待交换的道具');
  if (locked(r,s)) error('交换已锁定');
  log(s,'已取消与 '+s.plan.gift.to+' 号的交换');
  delete s.plan.gift;
}
// Preselecting an item isn't spending it. The reply must come from the
// original inventory, even when the two physical cards have the same name.
const cards=t=>t.bag.filter(x=>x!=='垃圾');
function view(r,s) {
  const outgoing=s.plan.gift;
  const plan=outgoing ? {...s.plan,gift:{from:s.seat,to:outgoing.to,item:outgoing.item,locked:locked(r,s)}} : s.plan;
  const g=pending(r)?.plan?.gift;
  if (!g || g.to!==s.seat) return {plan,gift:null};
  const choices=[...new Set(cards(s))];
  const cancels=choices.filter(x=>x!==g.item && !stock.give(r,s,x));
  return {plan,gift:choices.length?{from:g.from,to:s.seat,item:g.item,choices,...(cancels.length?{cancels}:{})}:null};
}

function canUse(r,s,item) {
  if (!stock.give(r,s,item)) return false;
  switch(item) {
    case '火箭筒': return !s.plan.rocket;
    case '循环回收装置': return s.plan.moved && !s.recycled && !stock.over(s) && !!r.game.spent.length;
    case '药片': case '果汁': return true;
    case '肾上腺素': return !s.plan.use.includes(item) && r.round<r.rounds;
    case '水': case '粮食': return r.round>=2 && !r.game.interactive && !s.plan.use.includes(item);
    default: return false;
  }
}
function deliver(r,s,reply,auto=false) {
  const g=s.plan.gift,t=bySeat(r,g.to);
  if (!eligible(r,s,t) || s.shadow || !canDeliver(s,g.item)) error('交换状态已改变，请撤销并核对');
  const success=!!reply;
  if (success) {
    if (!cards(t).includes(reply)) error('请从原有道具中选 1 张非垃圾牌');
    stock.remove(s,g.item);
    stock.remove(t,reply);
    s.bag.push(reply);
    t.bag.push(g.item);
    stock.trimPlan(r,t,reply);
    s.targeted.push(t.seat);
  }
  delete s.plan.gift;
  if (success && canUse(r,s,reply)) s.swapUse=reply;
  for (const [p,peer,give,receive] of [[s,t,g.item,reply],[t,s,reply,g.item]]) {
    p.swapResult={round:r.round,from:s.seat,to:t.seat,success,...(success?{give,receive}:{})};
    log(p,success?'与 '+peer.seat+' 号交换，交出'+give+'，获得'+receive+(auto?'（系统代选回牌）':''):
      '与 '+peer.seat+' 号交换失败，没有非垃圾道具');
  }
}
function lock(r) {
  const s=pending(r);
  if (!s) return;
  const g=s.plan.gift,options=cards(bySeat(r,g.to));
  if (!options.length) return deliver(r,s,null);
  // Preserve the same fallback across a restart and undo of host assistance.
  g.fallback??=options[randomInt(options.length)];
}
function choose(r,s,item) {
  const giver=pending(r);
  if (!giver || giver.plan.gift.to!==s.seat) error('没有待确认的交换');
  if (!cards(s).includes(item)) error('请从原有道具中选 1 张非垃圾牌');
  deliver(r,giver,item);
}
function waiting(r) {
  return r.phase==='turn' && [...r.sheets.values()].find(s=>s.swapUse);
}
function warning(r) {
  const s=pending(r);
  if (s && cards(bySeat(r,s.plan.gift.to)).length) return '还有玩家未确认回牌。';
  return waiting(r)?'还有玩家未决定是否使用新道具。':'';
}
function forceStep(r) {
  lock(r);
  const s=pending(r);
  if (s) return deliver(r,s,s.plan.gift.fallback,true);
  const p=waiting(r);
  if (p) {log(p,'房主跳过使用'+p.swapUse);delete p.swapUse}
}
function validateUse(r,s,d) {
  const item=s.swapUse;
  if (s.job!=='慈善家' || !locked(r,s) || !item || s.swapResult?.receive!==item) error('当前不能使用交换道具');
  if (d.op==='passSwapUse') return;
  if (item==='火箭筒' && d.op==='rocket' && d.room) return;
  if (item==='循环回收装置' && d.op==='recycle') return;
  if (d.op==='use' && d.item===item && d.count===s.plan.use.filter(x=>x===item).length+1) return;
  error('只能使用刚换来的 1 张道具或跳过');
}

module.exports={reserve,cancel,canDeliver,view,choose,warning,lock,forceStep,validateUse};
