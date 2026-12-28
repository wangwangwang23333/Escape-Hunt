'use strict';

const sheets = require('./sheets.cjs');
const {DOG_LIMIT} = require('../public/role-limits.js');
const stock = require('./stock.cjs');
const {styleFor} = require('./bot-style.cjs');
const {swapTargets} = require('./bot-bag.cjs');
const {safeDining} = require('./bot-meal.cjs');
const {canPursue,chaseable} = require('./bot-detective.cjs');
const {defending} = require('./bot-plan.cjs');
const {pathTo} = require('../public/routes.mjs');

const supplies = ['水', '粮食'];
const equipment = ['防毒面具', '次元口袋', '循环回收装置', '绳索'];
const count = (s, item) => s.bag.filter(card => card === item).length;
const active = room => room.phase === 'talk' && room.guided !== false && room.remaining == null &&
  !room.game.ended && !room.game.openingPending && !room.game.initiative?.pending;
const bots = room => room.examples.filter(p => p.bot);
const needsFood = (room, s) => room.round >= 2 && !s.revived;
const missing = s => supplies.filter(card => !s.loot.give[card]).length;

const canSwap=(room,s)=>swapTargets(room,s).length>0;
const swapCard=s=>s.job==='慈善家' && ['垃圾','绳索','果汁'].some(x=>s.loot.give[x]>0);

// Match the settlement decision: a normal roll can lose the entire bag.
// A mixer controls the faces, and a charity can offer the bottle in an exchange.
function wantsJuice(room, s) {
  if (s.job === '饮品师' || canSwap(room,s)) return true;
  if (s.hp <= 2 && !s.bag.includes('药片')) return true;
  if (s.bag.includes('金条')) return false;
  if (room.round === room.rounds) return true;
  if (['手枪','霰弹枪','防毒面具','次元口袋','循环回收装置'].some(x => s.bag.includes(x))) return false;
  return styleFor(room,s.seat) !== 'cautious' || s.hp <= 3 || s.bag.every(x => x === '果汁');
}

// Preserve room for this round's missing supplies. Extra food may be worth
// storing for later, but only if there are still rounds in which to eat it.
function useful(room, s, item) {
  const copies = count(s, item);
  const future = room.rounds - room.round;
  if (item === '垃圾' || (copies && equipment.includes(item))) return false;
  if (item === '肾上腺素' && copies >= future) return false;
  if (item === '火箭筒' && (copies > future || s.eligible.length < 2)) return false;
  if (item === '果汁' && (!wantsJuice(room,s) ||
      (s.job === '饮品师' && copies >= future+1))) return false;
  const ration = supplies.includes(item);
  if (ration && copies >= future + Number(needsFood(room, s))) return false;

  // The first meal can be next round (birth or revival). Preserve the
  // last slot for it or the hound. Weight-free cards never use this slot.
  const incoming = {...s, bag:[...s.bag,item]};
  if (incoming.bag.includes('次元口袋') || stock.weight(incoming) === s.weight) return true;
  const slots = s.load - s.weight;
  if (!future && item === '循环回收装置' && slots <= 1) return false;
  const reserve = Math.max(future || needsFood(room,s) ? missing(s) : 0,
    Number(s.job === '驯兽师' && (s.used.dog || 0) < DOG_LIMIT));
  if (slots <= reserve && reserve > 0) {
    if (copies && (ration || ['肾上腺素','火箭筒'].includes(item))) return false;
    if (item === '绳索' || (item === '刀' && s.combat?.gun && styleFor(room,s.seat) !== 'aggressive')) return false;
    if (item === '果汁' && s.hp > 2 && !canSwap(room,s)) return false;
  }
  return true;
}

// An incoming card is loose. A card from an airdrop might share its weight
// with another card. Model removal with the same rules used by the engine.
function without(s, item) {
  const copy = {bag:[...s.bag], bundle:structuredClone(s.bundle), job:s.job, load:s.load};
  stock.remove(copy, item);
  return copy;
}

// One water plus one food makes a complete meal. Count only the meals
// still due and only uncommitted cards. A swap cannot turn an airdrop
// package into two loose slots if that would make this bot overweight.
function improvesMeals(room, s, give, receive) {
  if (!supplies.includes(give) || !supplies.includes(receive) || give === receive) return false;
  const meals = room.rounds - room.round + Number(needsFood(room,s));
  const held = s.loot.give[give] || 0;
  const needed = s.loot.give[receive] || 0;
  // At the adrenaline floor the missing card costs no HP this round.
  // Keep the spare for next time instead of buying a second card to spend.
  if (needsFood(room,s) && !needed && s.boost && s.hp === 1) return false;
  if (needed >= meals || held < needed + 2) return false;
  const after = without(s, give);
  after.bag.push(receive);
  return !stock.over(after);
}

// A single paid ration suggests, but does not prove, that the other player
// needs its complement. Ignore older reports, exemptions and free-form notes.
function singleRations(room) {
  const previous = room.history?.at(-1);
  const text = previous?.round === room.round - 1 && previous.report?.[5];
  const paid = new Map();
  if (typeof text === 'string') for (const line of text.split('；')) {
    const match = /^(\d+) 号交(水|粮食)$/.exec(line.trim());
    if (match) paid.set(Number(match[1]),match[2]);
  }
  return paid;
}

function requestMeal(room,s,others,paid) {
  if (!needsFood(room,s) || missing(s) !== 1) return;
  const item = supplies.find(x => s.loot.give[x]);
  const want = supplies.find(x => x !== item);
  if (!improvesMeals(room,s,item,want)) return;
  const partners = others.filter(p => paid.get(p.seat) !== item);
  if (!partners.length) return;
  const match = partners.find(p => paid.get(p.seat) === want);
  const armed = s.combat.gun && s.combat.strength >= Math.min(9,5+room.round);
  // A strong, healthy player can take a safe meal on the way. A weak or
  // wounded player stands to save both the trip and a contested encounter.
  if (safeDining(room,s) && s.hp > 4 && (armed || (!match && s.hp > 6))) return;
  const to = match || partners.sort((a,b) => a.score - b.score)[0];
  return {to:to.seat,item,want};
}

function decision(room, s, {item, from, want}) {
  if (want) return {accept:improvesMeals(room,s,want,item)};
  if (item === '顺位卡') {
    const rank = room.order.indexOf(from);
    if (swapCard(s)) {
      const order=room.order.map(n=>n===from?s.seat:n===s.seat?from:n);
      const after=swapTargets(room,s,order).length>0;
      if (after!==canSwap(room,s)) return {accept:after};
    }
    return {accept:rank >= 0 && rank < room.order.indexOf(s.seat)};
  }
  if (!useful(room, s, item)) return {accept:false};
  if (!stock.over({...s, bag:[...s.bag, item]})) return {accept:true};

  // Only replace expendable cards for an immediate benefit. Never discard
  // another player's reserved card or leave the bot waiting for a human.
  const urgent = (supplies.includes(item) && needsFood(room, s) && !s.bag.includes(item)) ||
    (item === '药片' && s.hp <= 8) || item === '防毒面具' ||
    (item === '金条' && room.round === room.rounds) ||
    (['手枪','霰弹枪'].includes(item) && !s.combat?.gun);
  if (urgent && s.location) {
    for (const discard of ['垃圾', '肾上腺素', '果汁', ...supplies]) {
      if (discard === item || !s.loot.give[discard]) continue;
      if (discard === '肾上腺素' && s.loot.give[discard] <= room.rounds - room.round) continue;
      if (discard === '果汁' && wantsJuice(room,s)) continue;
      if (supplies.includes(discard) && s.loot.give[discard] < 2) continue;
      const copy = without(s, discard);
      copy.bag.push(item);
      if (!stock.over(copy)) return {accept:true, discard};
    }
  }
  return {accept:false};
}

function respond(room, offerId) {
  if (!active(room) || !room.game.trades?.length) return 0;
  let replies = 0;
  for (const {id, seat} of bots(room)) {
    // Re-read each request. One reply can change the order, cancel another
    // exchange or take up the last available slot.
    for (const trade of sheets.view(room, id).trades) {
      if (trade.to !== seat || (offerId != null && trade.id !== offerId)) continue;
      const s = sheets.view(room, id);
      if (!s.trades.includes(trade)) continue;
      const {accept, discard} = s.shadow ? {accept:false} : decision(room, s, trade);
      const reply = {from:trade.from, tradeId:trade.id};
      try {
        sheets.modify(room, id, {op:accept ? 'accept' : 'reject', ...reply,
          ...(accept && trade.want ? {want:trade.want} : {})});
      } catch (error) {
        // A previously valid exchange can become impossible while waiting.
        // Only the engine checks the sender's hand. Decline this request
        // if it still exists, without learning the other party's inventory.
        if (!accept || !trade.want || error.status !== 409 ||
            !sheets.view(room,id).trades.some(t => t.id === trade.id)) throw error;
        sheets.modify(room,id,{op:'reject',...reply});
      }
      if (discard) sheets.modify(room, id, {op:'discard', item:discard});
      replies++;
    }
  }
  return replies;
}

function surplus(room, s) {
  // A trade transfers a card outright. Keep swap cards, weapons, gold
  // and the next meal. A player already in a draw room can discard there.
  if (canSwap(room,s) || s.bag.includes('次元口袋') || s.weight < s.load || s.loot.canDiscard) return;
  if (needsFood(room,s) && missing(s)) return;
  const keep = room.round < room.rounds && needsFood(room,s) ? 2 : 1;
  return supplies.find(item => s.loot.give[item] > keep && stock.weight(without(s,item)) < s.weight);
}

// A previous intention is evidence only while it is still safe and reachable.
// Nobody knows who is at the destination, or what remains in a draw pile.
function reachableGoal(room, s) {
  const goal = room.game.botGoals?.[s.seat];
  if (goal?.round !== room.round || s.forced || goal.target === s.location) return;
  const path = pathTo(s.location, goal.target, s.travel);
  if (!path?.length || path.length > s.maxSteps || (path.includes('102') && s.hp <= 2)) return;
  if (goal.target !== '202' && s.gas.includes(goal.target) && !s.revived && !s.bag.includes('防毒面具')) return;
  return goal.target;
}

function wantsFirst(room,s,goal) {
  // Going first secures a chance at a limited draw. The cafeteria serves
  // everyone, so there is no similar gain from reaching it first.
  const hungry = needsFood(room,s) && missing(s) && !(s.boost && s.hp === 1);
  if (s.forced || (swapCard(s) && canSwap(room,s))) return false;
  if (s.job === '催眠师' && (s.used.hypnosis || 0) < 4 && s.hp > 3 && s.bag.includes('火箭筒') &&
      s.eligible.some(n => n !== s.seat && !s.targeted.includes(n))) return true;
  if (goal === 'B204') return false;
  if (hungry && s.hp <= 6) return true;
  if (goal === 'B301') return s.hp <= 8 && !s.bag.includes('药片');
  if (goal === 'B107') return !s.combat.gun && (s.job === '雇佣兵' || styleFor(room,s.seat) === 'aggressive');
  if (goal === 'B206') return room.round === room.rounds && s.hp + count(s,'金条') < 10;
  if (goal === '202') return (room.round === 3 && hungry) || (room.round === 4 && !s.combat.gun) ||
    (room.round === 5 && room.rounds > 5 && !s.bag.includes('肾上腺素')) || (room.round === 6 && s.hp <= 8);
  return false;
}

function wantsLast(room,s) {
  if (swapCard(s)) return !canSwap(room,s);
  // Tracking a player who has already acted can put the detective into a
  // known fight. Only give up first pick if movement would use that option.
  if (s.job !== '私家侦探' || s.revived || s.forced || (s.used.track || 0) >= 3 ||
      (needsFood(room,s) && missing(s))) return false;
  return !defending(room,s) && canPursue(room,s);
}

// Use public readiness, score, order and explicitly revealed occupations,
// plus only the acting bot's personal view. No guesses about another bag.
function propose(room) {
  if (!active(room) || room.game.botOffers === false || !room.players.size || !bots(room).length ||
      room.game.botTrade?.round === room.round) return null;
  const ready = sheets.summary(room).ready;
  const roster = [...room.players.values(), ...room.examples].filter(p => ready.includes(p.seat));
  const actors = bots(room);
  const paid = singleRations(room);
  let exchange, gift;
  for (let i = 0; i < actors.length; i++) {
    const {id, seat} = actors[(i + room.round - 1) % actors.length];
    if (!ready.includes(seat)) continue;
    const s = sheets.view(room, id);
    if (s.shadow || s.trades.length || s.plan.tradeReply) continue;
    const others = roster.filter(p => p.seat !== seat && s.eligible.includes(p.seat) &&
      !(room.game.botTrade?.round === room.round - 1 && room.game.botTrade.to === p.seat));
    if (!others.length) continue;
    const swap = requestMeal(room,s,others,paid);
    if (swap) return send(room,id,swap.to,swap.item,swap.want);
    const item = surplus(room, s);
    if (!gift && item && s.eligible.length > 2) {
      // One meal can prevent a point of damage. Do not give it to a rival
      // who is ahead or can catch us in the last round.
      const cushion = room.round === room.rounds ? 1 : 0;
      const recipient = others.filter(p => p.score > 0 && p.score + cushion < s.hp)
        .sort((a,b) => a.score - b.score || room.order.indexOf(b.seat) - room.order.indexOf(a.seat))[0];
      if (recipient) gift = {id,to:recipient.seat,item};
    }
    if (exchange) continue;
    const rank = room.order.indexOf(seat);
    if (rank >= Math.floor(room.order.length / 2) && wantsFirst(room,s,reachableGoal(room,s))) {
      // A detective may prefer to watch earlier moves.
      const priority = p => room.game.publicJobSeats?.get(p.id) === '私家侦探' ? 1 : 0;
      const earlier = others.filter(p => !p.bot && room.order.indexOf(p.seat) < rank)
        .sort((a,b) => priority(b) - priority(a) || room.order.indexOf(a.seat) - room.order.indexOf(b.seat));
      if (earlier.length) exchange = {id,to:earlier[0].seat};
    } else if ((rank === 0 || s.job==='慈善家') && wantsLast(room,s)) {
      const later = others.filter(p => !s.targeted.includes(p.seat) && room.order.indexOf(p.seat) > rank &&
        (s.job!=='私家侦探' || chaseable(room,p)))
        .sort((a,b) => room.order.indexOf(b.seat) - room.order.indexOf(a.seat))[0];
      if (later) exchange = {id,to:later.seat};
    }
  }
  if (exchange) return send(room, exchange.id, exchange.to, '顺位卡');
  return gift ? send(room,gift.id,gift.to,gift.item) : null;
}

function send(room, id, to, item, want) {
  sheets.modify(room, id, {op:'offer', to, item, ...(want ? {want} : {})});
  const trade = room.game.trades.at(-1);
  room.game.botTrade = {round:room.round, to};
  return trade;
}

module.exports = {respond, propose};
