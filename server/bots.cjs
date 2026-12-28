'use strict';

const {randomInt} = require('node:crypto');
const {spawn, byFloor, floor, pathTo, distance} = require('../public/routes.mjs');
const sheets = require('./sheets.cjs');
const {forecastsLeft,DOG_LIMIT} = require('../public/role-limits.js');
const trades = require('./bot-trade.cjs');
const {styleFor} = require('./bot-style.cjs');
const stock = require('./stock.cjs');
const meal=require('./bot-meal.cjs');
const {selectPath}=require('./bot-route.cjs');
const {observeDraw,arrive,depleted}=require('./bot-memory.cjs');
const {chooseSite,nextGoal,vote}=require('./bot-plan.cjs');
const {owesRations} = require('./settle.cjs');

const levels = Object.keys(byFloor);
const seats = room => room.examples.filter(p => p.bot);
const pick = items => items.length ? items[randomInt(items.length)] : undefined;
const count = (cards, item) => cards.filter(x => x === item).length;
const action = (room, id) => (op, args = {}) => {
  if (['draw','pick','discard','keep'].includes(op)) observeDraw(room,room.sheets.get(id),op,args);
  return sheets.modify(room,id,{op,...args});
};
const {keep,cheapestSlot}=require('./bot-bag.cjs');

function lighten(room, s, act) {
  while (stock.over(s)) {
    const slot = cheapestSlot(room,s);
    if (!slot) break;
    for (const item of slot.discard) act('discard',{item});
  }
}

function prepare(room) {
  for (const {id} of seats(room)) {
    const s = room.sheets.get(id), act = action(room, id);
    const style = styleFor(room,s.seat);
    if (!s.ready && room.round === 1) {
      // Even the aggressive opening must fit all three starting gold bars.
      const [power, speed, load] = style==='aggressive' ? (s.job==='富豪' ? [4,3,3] : [5,3,2]) :
        style==='cautious' ? [2,4,4] : s.job === '富豪' ? [3,3,4] :
        s.job === '雇佣兵' ? [4,4,2] : pick([[3,4,3],[4,3,3],[3,3,4],[2,4,4]]);
      // Choose a starting wing from the map, without looking at anyone
      // else's spawn. The rich can spend gold in the armory or warehouse.
      const starts = {
        雇佣兵:speed>=4 ? ['103','B103','B307'] : ['103'],
        富豪:['103','B402','B603'],
        驯兽师:['B103','103','B307'],
        饮品师:['B603','B402'],
        慈善家:['B103','B307','B603']
      };
      act('build', {power, speed, load, location:pick(starts[s.job] || spawn)});
    }
    if (!s.shadow && s.points) {
      const mobility = style==='aggressive' ? 3 : style==='cautious' ? 5 : 4;
      const speed = Math.min(s.points, Math.max(0, mobility - s.speed));
      const load = Math.min(s.points - speed, Math.max(0, mobility - s.load));
      act('bonus', {power:s.points - speed - load, speed, load});
    }
    if (!s.shadow) lighten(room,s,act);
  }
}

// Once a deal is complete, take first pick of the supplies without
// disturbing the relative order of any other seat.
function prioritize(room) {
  if (room.phase !== 'talk' || room.game.openingPending || room.game.initiative?.pending) return;
  for (const {id,seat} of seats(room)) {
    const s=room.sheets.get(id);
    if (s?.job !== '意见领袖' || s.shadow || s.plan.orderSet || !room.order.includes(seat)) continue;
    action(room,id)('order',{order:[seat,...room.order.filter(n=>n!==seat)]});
  }
}

function giftStat(s) {
  // Spare load costs little; falling below the weight of the bag can
  // force a discard next round. Preserve mobility and the last speed.
  const spare = {
    power:s.power-3,
    speed:s.speed-3,
    load:s.bag.includes('次元口袋') ? s.load : s.load-stock.weight(s)-1
  };
  return ['power','speed','load'].filter(k=>s[k]>(k==='speed'?1:0))
    .sort((a,b)=>spare[b]-spare[a])[0];
}
function respondMakeup(room) {
  const bot=seats(room).find(p=>p.seat===room.game.makeup?.to);
  if(!bot)return;
  const stat=giftStat(room.sheets.get(bot.id));
  if(stat)action(room,bot.id)('makeupStat',{stat});
}
function arrangeBag(room,seat) {
  const bot=seats(room).find(p=>p.seat===seat);
  if(bot)lighten(room,room.sheets.get(bot.id),action(room,bot.id));
}

// Trade replies are separate commits. A delayed callback can act on exactly
// one offer, even when its sender has already replaced or withdrawn it.
function respond(room, offerId) {
  if (room.phase==='talk') return trades.respond(room,offerId);
  for (const {id} of seats(room)) {
    const s = sheets.view(room, id), act = action(room, id);
    if (room.phase === 'turn' && s.gift && !s.gift.stat) {
      const stat = giftStat(s);
      if (stat) act('donate', {stat});
    }
  }
}

// Score is the last public HP update. Use the table order to break ties,
// never the live sheet (movement, combat and equipment can still be secret).
function leadingSeat(room,candidates) {
  const hp = new Map([...room.players.values(),...room.examples].map(p=>[p.seat,p.score]));
  return room.order.filter(n=>candidates.includes(n))
    .sort((a,b)=>(hp.get(b)??0)-(hp.get(a)??0))[0];
}

function forecastTargets(room,s,opponents) {
  const left=forecastsLeft(s);
  if (!left || s.plan.predict || s.plan.forecast?.length) return [];
  const protectedSeats=sheets.publicAdrenaline(room).active;
  const hp=new Map([...room.players.values(),...room.examples].map(p=>[p.seat,p.score]));
  const ranked=room.order.filter(n=>opponents.includes(n)&&!protectedSeats.includes(n))
    .sort((a,b)=>hp.get(a)-hp.get(b));
  // Reserve one target per remaining round, but take an early chance if
  // somebody is already critical. Unspent slots can be used together later.
  const due=left-(room.rounds-room.round);
  const critical=ranked.length&&hp.get(ranked[0])<=2?1:0;
  return ranked.slice(0,Math.min(left,Math.max(due,critical)));
}

function move(room, id, act) {
  const s = sheets.view(room, id);
  if (s.plan.moved) return;
  const path = selectPath(room,s);
  if (s.shadow || s.forced) return act('move',{path});
  if (s.job === '私家侦探' && !s.revived && (s.used.track || 0) < 3) {
    const to = leadingSeat(room,room.finished.filter(n=>s.eligible.includes(n) && !s.targeted.includes(n)));
    const style = styleFor(room,s.seat);
    const dangerous = s.gas.includes(path.at(-1)) && path.at(-1)!=='202' && !s.bag.includes('防毒面具');
    const chase = s.combat.gun && s.combat.strength >= (style==='aggressive'?5:7) && s.hp>=5;
    const stranded = s.speed<=2 && !['B301','B204','202'].includes(path.at(-1));
    const resupply=meal.sites.has(path.at(-1)) && meal.due(room,s) && meal.missing(s).length;
    if (to && (dangerous || (!resupply && (chase || (stranded && s.hp>=6 && style!=='cautious')))))
      return act('skill', {to});
  }
  const canAmbush = s.job==='催眠师' &&
    (s.bag.includes('火箭筒') || (s.gas.length && room.round>=3 && s.hp>=6)) &&
    s.eligible.some(n=>n!==s.seat && !room.finished.includes(n) && !s.targeted.includes(n));
  if (s.job === '催眠师' && !s.hypnotized && (s.used.hypnosis||0)<4 && s.hp<10 &&
      (!canAmbush || s.hp<=3)) {
    const basic = pathTo(s.location, path.at(-1), {basic:true});
    if (basic?.length<=5 && !basic.includes('102')) {
      act('skill', {to:s.seat, room:path.at(-1)});
      return act('move', {path:basic});
    }
  }
  // A shortcut may have been disabled in secret. Retry along ordinary
  // passages only, with all effects of the failed movement discarded.
  const before = structuredClone(room.sheets.get(id));
  try { act('move', {path}); }
  catch (error) {
    if (error.status !== 409) throw error;
    Object.assign(room.sheets.get(id), before);
    act('move', {path:selectPath(room, {...s, travel:{basic:true}})});
  }
}

function sendDog(room,s,act) {
  if (s.job!=='驯兽师' || (s.used.dog||0)>=DOG_LIMIT || s.plan.dog) return;
  // A full pack cannot hold even a single ordinary card; conserve a use.
  if (!s.bag.includes('次元口袋') && stock.weight(s)>=s.load) return;
  const covered = s.revived || (s.location==='B204' && !stock.view(room,s).blocked);
  const final = room.round>=room.rounds;
  const needGun = !s.bag.some(x=>['霰弹枪','手枪'].includes(x));
  // The dog only brings one card, even from a two-card airdrop.
  // Prefer a known supply type to gambling on a random helipad card.
  const preferred = [s.hp<7 && 'B301',
    !covered && !s.bag.includes('水') && '101',!covered && !s.bag.includes('粮食') && 'B505',
    final && 'B206',needGun && 'B107',room.round>=4 && '202','B501','B301','202','B206','B107','B601'];
  const target = preferred.find(t=>t && t!==s.location && !depleted(room,s.seat,t) && distance(s.location,t)<=5);
  if (target) act('skill',{room:target});
}

function gather(room, s, act) {
  const loot = () => stock.view(room, s);
  const worth = item => keep(room,s,item,true);
  const best = items => items.slice().sort((a,b) => worth(b) - worth(a));
  // Try a complementary room before taking our own draw. A full bag
  // would prevent a dog from collecting the card in the first place.
  sendDog(room,s,act);
  const {canDraw, limit, deckSize, drops} = loot();
  if (canDraw) {
    // Physical positions are sampled blind, never sorted by the hidden deck.
    const fullDraw = ['B503','B107','B301','B501'].includes(s.location) || s.bag.includes('次元口袋');
    const count = fullDraw ? limit : Math.min(limit,Math.max(1,s.load-stock.weight(s)+1));
    const available = Array.from({length:deckSize}, (_,i) => i);
    const indices = Array.from({length:count}, () => available.splice(randomInt(available.length),1)[0]);
    act('draw', {count, indices});
    if (s.choices.length) act('keep', {items:best(s.choices).slice(0,2)});
    lighten(room,s,act);
  }
  // Draw first. Only pay for the extra selection if the free draw did
  // not already supply the gun or medicine we came for. At the finale
  // keep the conversion unless survival itself calls for medicine.
  const needGun = !s.bag.some(x=>x==='手枪' || x==='霰弹枪' || (x==='刀' && s.job==='雇佣兵'));
  const needPill = s.hp<=7 && !s.bag.includes('药片');
  const shortage = meal.due(room,s) && s.location==='B501' ? meal.missing(s) : [];
  const hungry = shortage.length && !(s.boost && s.hp===1);
  const lethal = hungry && !s.boost && !s.plan.hypno && needPill && s.hp<=shortage.length;
  const rescue = lethal || s.location==='B301' && needPill && s.hp<=3;
  const upgrade = (s.location==='B107' && needGun) || (s.location==='B301' && needPill) ||
    (s.location==='B501' && (needGun || needPill || hungry));
  if ((rescue || (room.round<room.rounds && upgrade)) && loot().canGold) {
    act('gold');
    const visible = loot().gold;
    const provision = hungry && shortage.find(x=>visible.includes(x));
    const item = needPill && visible.includes('药片') ? '药片' :
      provision && (lethal || !needGun || !visible.some(x=>['手枪','霰弹枪'].includes(x))) ? provision : best(visible)[0];
    act('pick',{item});
    lighten(room,s,act);
  }
  if (loot().canDiscard) {
    for (const item of [...s.bag]) if (item==='垃圾') act('discard',{item});
  }
  // On the helipad both packs and loose cards are visible. Compare them
  // before claiming the one allowed pack or dropping our current equipment.
  const offers = [...drops,...loot().ground.map(item=>({items:[item]}))];
  const worthPack = offer => offer.items.reduce((n,x)=>n+worth(x),0);
  for (const offer of offers.sort((a,b)=>worthPack(b)-worthPack(a))) {
    const {items,round} = offer;
    if (round && s.claimed) continue;
    const gain = worthPack(offer);
    if (gain<=0) continue;
    const future = {...s,bag:s.bag.concat(items),bundle:round ? [...s.bundle,items] : s.bundle};
    if (stock.over(future)) {
      const slot = cheapestSlot(room,s);
      if (!slot || slot.cost>=gain) continue;
      for (const item of slot.discard) act('discard',{item});
    }
    if (round) act('air',{round});
    else act('take',{item:items[0]});
  }
  sendDog(room,s,act);
  if (loot().canRecycle) act('recycle');
}

function useCards(room, s, act) {
  if (!room.game.interactive && owesRations(room, s)) {
    for (const item of ['水','粮食']) if (s.bag.includes(item)) act('use',{item,count:1});
  }
  // Pills, juice and adrenaline are chosen with post-ration HP in settle.
  if (s.bag.includes('火箭筒') && s.eligible.length>1) act('rocket',{room:chooseSite(room,s)});
}

function skills(room, s, act) {
  const {eligible,gas,gift,loot} = s;
  const opponents = eligible.filter(n=>n!==s.seat);
  const vulnerable = !s.revived && !s.bag.includes('防毒面具') && !(s.location==='202' && !loot.blocked);
  const detox = vulnerable && gas.includes(s.location);
  if (s.location==='B101' && !loot.blocked) {
    // Trading away the ten-vote option is worth it if a reachable
    // supply would otherwise be dangerous next turn. Use our own map.
    const need=nextGoal(room,s,true);
    const reserve=need && gas.includes(need) && !s.bag.includes('防毒面具') &&
      ((need==='B301' && s.hp<=6) || (need==='B204' && !s.bag.includes('水') && !s.bag.includes('粮食')) ||
       (need==='101' && !s.bag.includes('水') && s.hp<=5));
    act('effect',{room:detox?'B101':reserve?need:'votes'});
  }
  if (s.location==='B304' && !gift && !loot.blocked) {
    const final=room.round>=room.rounds;
    // From B304 it takes one step to reach the restaurant and three
    // to reach the pharmacy. A weak fighter can trade surplus mobility
    // for power while keeping room for a meal and every card in hand.
    const weak=s.power<=3;
    const speed = final ? 1 : Math.min(weak?3:4,s.speed);
    const keepSlots=s.bag.includes('次元口袋')?0:stock.weight(s);
    const load = Math.min(s.load,Math.max(final?0:weak?2:3,keepSlots));
    if (speed<s.speed || load<s.load) act('effect',{speed,load,power:s.power+(s.speed-speed)+(s.load-load)});
  }
  if (s.job === '黑客') {
    const final = room.round>=room.rounds;
    const urgent = detox || s.hp<=5 || final;
    const growth = styleFor(room,s.seat)==='aggressive' || room.round>=2;
    if (!s.used.remote) {
      if (detox && !s.plan.control) act('skill',{mode:'B101',room:s.location});
      else if (final && !gift && !s.plan.effect && s.speed>=3) {
        // No future movement: spare speed can win this combat or a tie.
        act('skill',{mode:'B304',power:s.power+s.speed-1,speed:1,load:s.load});
      } else if (urgent || (growth && styleFor(room,s.seat)!=='cautious')) {
        act('skill',{mode:'201'});
      }
    }
    const waiting = opponents.filter(n=>!room.finished.includes(n));
    if (!s.used.block && waiting.length && (urgent || room.round>=2)) {
      const target = chooseSite(room,s,'block');
      // The one-use closure has little effect on seats that already drew.
      if (target && target!==s.location &&
          (urgent || waiting.length*2>=opponents.length || room.round+1>=room.rounds))
        act('skill',{mode:'block',room:target});
    }
  }
  if (s.job==='催眠师' && !s.plan.hypnosis && (s.used.hypnosis||0)<4) {
    const to = leadingSeat(room,opponents.filter(n=>!room.finished.includes(n) && !s.targeted.includes(n)));
    if (to) {
      // A failed range check consumes a use. Aim near predicted demand;
      // only sheets.modify can check the opponent's actual five-step range.
      const aim = s.plan.rocket || chooseSite(room,s,'block');
      const trap = gas.filter(r=>r!==s.location &&
          !['101','201','202','B101','B107','B204','B202','B206','B301','B304','B501','B505'].includes(r))
        .sort((a,b)=>distance(a,aim)-distance(b,aim))[0];
      const target = s.plan.rocket || trap;
      if (target && target!==s.location) act('skill',{to,room:target});
    }
  }
  if (s.job === '预言家' && opponents.length) {
    const targets=forecastTargets(room,s,opponents);
    if (targets.length) act('skill',{targets});
  }
  if (s.job === '化学家') {
    if (detox && !s.plan.control) act('skill',{room:s.location});
    else if (opponents.length && levels.some(level=>!room.hazards.includes(level) && level!==floor(s.location)
      && !(s.location==='B501' && level==='B4' && room.hazards.includes('B5'))))
      act('skill',{room:'plus'});
  }
  if (s.job === '慈善家') {
    const targets = opponents.filter(n=>!s.targeted.includes(n));
    const item = s.bag.filter(x=>stock.give(room,s,x)>0 && x!=='垃圾' && (
      (count(s.bag,x)>1 && !['金条','手枪','霰弹枪','刀','药片'].includes(x)) || x==='绳索' || x==='果汁' ||
      (['水','粮食'].includes(x) && (room.round===1 || s.revived || s.location==='B204' && !loot.blocked))
    )).sort((a,b)=>keep(room,s,a)-keep(room,s,b))[0];
    // A rival can immediately pay with the donated ration or drink the
    // juice. Prefer a trailing recipient for useful gifts, and avoid giving
    // the last meal away when both sides are racing for the final point.
    const useful=['水','粮食','果汁'].includes(item);
    const publicHP = new Map([...room.players.values(),...room.examples].map(p=>[p.seat,p.score]));
    const to = useful ? targets.sort((a,b)=>publicHP.get(a)-publicHP.get(b))[0] : leadingSeat(room,targets);
    const tight=room.round===room.rounds && useful && publicHP.get(to)>=s.hp-1;
    if (to && item && !tight) {
      act('skill', {to,item});
      respond(room);
    }
  }
}

function play(room, id) {
  const s = room.sheets.get(id), act = action(room,id);
  if (!s.shadow) lighten(room,s,act);
  move(room, id, act);
  if (s.shadow) return;
  arrive(room,s);
  gather(room, s, act);
  const view = sheets.view(room,id);
  useCards(room,view,act);
  skills(room,view,act);
  // Use the hand after this turn's pickups, gifts and skills. A bot cannot
  // see where peers went, nor can it consult anyone else's earlier ballot.
  const own = sheets.view(room,id);
  const goal = nextGoal(room,own);
  if (goal) (room.game.botGoals??={})[s.seat]={round:room.round+1,target:goal};
  else if (room.game.botGoals) delete room.game.botGoals[s.seat];
  const level = vote(room,own,goal);
  if (level) act('vote', {level});
}

module.exports = {prepare, prioritize, respond, play, respondMakeup, arrangeBag};
