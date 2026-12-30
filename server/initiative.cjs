'use strict';
const {randomInt} = require('node:crypto');
const {roster} = require('./roster.cjs');

function check(ok, message, status=400) {
  if (!ok) throw Object.assign(new Error(message), {status});
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function deal(room) {
  return {pending:true, openedAt:room.version+1, revealed:[],
    deck:shuffle(roster(room).map((_,i)=>i+1))};
}

// Both maps keep the deck private. The caller determines whether a host
// may fill seats. The twins map never fills human seats.
function draw(room,draw,me,back) {
  const host=me==='host', all=roster(room);

  const missing=p=>!draw.revealed.some(row=>row.seat===p.seat);
  function flip(p,back) {
    check(Number.isInteger(back)&&back>=0&&back<draw.deck.length,'请选择有效的顺位牌背');
    check(!draw.revealed.some(row=>row.back===back),'这张牌已被抽走，请另选一张',409);
    draw.revealed.push({seat:p.seat,back,rank:draw.deck[back]});
  }
  if(!host){
    const player=room.players.get(me);
    check(player && missing(player),'你已抽过本轮顺位卡',409);
    flip(player,back);
  }
  if(!host && all.some(p=>!p.bot && missing(p)))return;
  // Leave every back available to the humans before dealing the remainder
  // to bots. Host recovery fills only outstanding seats.
  const remaining=draw.deck.map((_,i)=>i).filter(i=>!draw.revealed.some(r=>r.back===i));
  for(const p of all.filter(missing))flip(p,remaining.shift());
  const order=draw.revealed.slice().sort((a,b)=>a.rank-b.rank).map(row=>row.seat);
  draw.pending=false;
  return order;
}

module.exports = {shuffle,deal,draw};
