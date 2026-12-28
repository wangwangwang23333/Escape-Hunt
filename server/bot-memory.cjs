'use strict';

const {view,lastStock,LIMIT}=require('./stock.cjs');

// These are observations, never authoritative room inventories. Keep a
// separate notebook in the reversible match state for each computer seat.
const piles=new Set(Object.keys(LIMIT));
function remember(room,s,empty) {
  const all=room.game.botVisits??={};
  (all[s.seat]??={})[s.location]={round:room.round,empty};
}
function arrive(room,s) {
  if (!piles.has(s.location) || !s.plan.moved || s.shadow || s.drew) return;
  const loot=view(room,s);
  if (loot.blocked || s.goldOpen || s.choices?.length) return;
  remember(room,s,loot.deckSize===0);
}

// Read card backs before the draw. The client correctly reports zero backs
// after *any* draw; that is not evidence that the pile was exhausted.
function observeDraw(room,s,op,args) {
  if (!piles.has(s.location)) return;
  if (op==='draw') {
    const {deckSize}=view(room,s);
    if (deckSize) remember(room,s,args.count===deckSize);
  } else if (op==='pick') {
    const {gold,goldCount=0}=view(room,s);
    if (gold) remember(room,s,gold.length+goldCount===1);
  } else if (op==='discard' || (op==='keep' && args.items.length<s.choices.length)) {
    remember(room,s,false);
  }
}

function depleted(room,seat,id) {
  const visit=room.game.botVisits?.[seat]?.[id];
  // Today's own observations take precedence. The hacker's previous-round
  // count can supersede a stale visit, including a replenished morgue.
  if (piles.has(id) && visit?.round!==room.round) {
    const previous=lastStock(room,seat);
    if (previous) return previous.counts[id]===0;
  }
  if (!visit?.empty || room.round-visit.round>2) return false;
  // Someone dying can refill the morgue. A public death is enough reason
  // to look again, even though the items on the corpse are private.
  if (id==='B701' && room.history?.some(r=>r.round>=visit.round && r.report?.[7]?.includes('成为暗影'))) return false;
  return true;
}

module.exports={depleted,arrive,observeDraw};
