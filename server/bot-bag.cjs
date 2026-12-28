'use strict';

const stock=require('./stock.cjs');
const {styleFor}=require('./bot-style.cjs');
const count=(cards,item)=>cards.filter(x=>x===item).length;
const priorities = {垃圾:-5, 绳索:2, 刀:5, 手枪:13, 霰弹枪:16, 果汁:4, 循环回收装置:9, 防毒面具:16, 次元口袋:30};

// In discussion the order can change. During play only finished seats
// before the donor may be selected, even if a later rival has more HP.
function swapTargets(room,s,order=room.order) {
  if (s.job!=='慈善家' || s.shadow) return [];
  const rank=order.indexOf(s.seat);
  return order.filter((n,i)=>i<rank && (room.phase!=='turn'||room.finished.includes(n)) &&
    (!s.eligible || s.eligible.includes(n)) && !s.targeted.includes(n));
}

// Reserve at most one card per possible exchange. Next round's order is
// still unknown, so a first mover can save a card for later rounds.
function giftSlots(room,s) {
  if (s.job!=='慈善家' || s.shadow) return 0;
  const recipients=room.order.filter(n=>n!==s.seat && !s.targeted.includes(n)).length;
  return Math.min(recipients,room.rounds-room.round+Number(swapTargets(room,s).length>0));
}

// Marginal value of one physical copy, after reserving this round's needs.
function keep(room, s, item, incoming = false) {
  const held = count(s.bag,item) + Number(incoming);
  if (item==='垃圾' && held<=giftSlots(room,s)) return held===1 ? 11 : held===2 ? 6 : 3;
  const final = room.round >= room.rounds;
  const style = styleFor(room,s.seat);
  // A bar cannot rescue a player who dies before the final conversion.
  if (item==='药片' && held===1 && s.hp<=4) return 26;
  // In the last round a full two-point heal beats one bar even before
  // accounting for any incoming damage.
  if (item==='药片' && final && 2*held<=10-s.hp-Number(!!s.plan.hypno)) return 19;
  if (style==='aggressive' && ['刀','手枪','霰弹枪'].includes(item)) return priorities[item]+6;
  if (style==='cautious' && item==='药片') return 18;
  if (item === '金条') return final ? 17 : 8;
  if (item === '水' || item === '粮食') {
    // Keep a spare for the next payment or an exchange, unless this
    // amount would last longer than the game itself.
    if (held > 1) return held > room.rounds-room.round+Number(room.round>1 && !s.revived) ? 0 : held===2 ? 8 : 4;
    if (s.revived || (s.location === 'B204' && s.plan.moved && !stock.view(room,s).blocked)) return final ? 0 : 5;
    if (room.round>1 && s.hp<=2 && !s.boost && !s.bag.includes('药片')) return 20;
    if (s.boost && s.hp===1) return final ? 0 : 5;
    return room.round > 1 ? 12 : 7;
  }
  if (item === '药片') return s.hp <= 8 || final ? 15 : 10;
  if (item === '肾上腺素') return final ? 0 : held > 1 ? 4 : s.hp <= 6 ? 13 : 8;
  if (item === '果汁' && s.job === '饮品师') {
    if (held > room.rounds-room.round+1) return 0;
    return held === 1 ? 15 : 7;
  }
  if (['防毒面具','循环回收装置','绳索'].includes(item) && held > 1) return 0;
  if (item === '防毒面具' && room.hazards.length) return 22;
  if (item === '火箭筒') return held > 1 ? 2 : 9;
  return priorities[item] ?? 1;
}

// Compare the cost of freeing a whole slot. A pair from an airdrop weighs
// one together, a loose copy is spent first, and some jobs carry for free.
function cheapestSlot(room,s) {
  const before = stock.weight(s);
  const candidates = [...new Set(s.bag)].map(item=>[item]).concat(s.bundle||[]);
  let best;
  for (const cards of candidates) {
    const copy = {...s,bag:[...s.bag],bundle:structuredClone(s.bundle)};
    const discard = [];
    let cost = 0;
    for (const item of cards) {
      if (!stock.free(room,copy,item)) break;
      cost += keep(room,copy,item);
      discard.push(item);
      stock.remove(copy,item);
      if (stock.weight(copy)<before) {
        if (!best || cost<best.cost) best = {discard,cost};
        break;
      }
    }
  }
  return best;
}

module.exports={keep,cheapestSlot,giftSlots,swapTargets};
