'use strict';

const {randomInt} = require('node:crypto');
const {ids, spawn, byFloor, floor, pathTo, distance} = require('../public/routes.mjs');
const sheets = require('./sheets.cjs');
const stock = require('./stock.cjs');
const {owesRations} = require('./settle.cjs');

const levels = Object.keys(byFloor);
const seats = room => room.examples.filter(p => p.bot);
const pick = items => items.length ? items[randomInt(items.length)] : undefined;
const count = (cards, item) => cards.filter(x => x === item).length;
const action = (room, id) => (op, args = {}) => sheets.modify(room, id, {op, ...args});
const priorities = {
  垃圾:-5, 绳索:2, 刀:5, 手枪:9, 霰弹枪:12, 金条:7, 水:8, 粮食:8, 药片:9, 肾上腺素:7,
  果汁:4, 火箭筒:5, 循环回收装置:9, 防毒面具:16, 次元口袋:30
};

function value(s, item) {
  if (item === '水' || item === '粮食') return s.bag.includes(item) ? 4 : 12;
  if (item === '药片' && s.hp < 7) return 14;
  return priorities[item] ?? 1;
}
function lighten(s, act) {
  while (stock.over(s)) {
    // Try dropping a single loose card before breaking a shared air package.
    const cost = item => {
      const copy = {bag:[...s.bag], bundle:structuredClone(s.bundle), job:s.job};
      stock.remove(copy, item);
      return value(s, item) + (stock.weight(copy) < stock.weight(s) ? 0 : 20);
    };
    const first = [...new Set(s.bag)].sort((a,b) => cost(a) - cost(b))[0];
    act('discard', {item:first});
  }
}

function prepare(room) {
  for (const {id} of seats(room)) {
    const s = room.sheets.get(id), act = action(room, id);
    if (!s.ready && room.round === 1) {
      const [power, speed, load] = pick([[3,4,3],[4,3,3],[3,3,4],[2,4,4]]);
      act('build', {power, speed, load, location:pick(spawn)});
    }
    if (!s.shadow && s.points) {
      const speed = Math.min(s.points, Math.max(0, 4 - s.speed));
      const load = Math.min(s.points - speed, Math.max(0, 4 - s.load));
      act('bonus', {power:s.points - speed - load, speed, load});
    }
    if (!s.shadow) lighten(s, act);
  }
}

function giftStat(s) {
  return ['power','speed','load'].filter(k=>s[k]>(k==='speed'?1:0))
    .sort((a,b)=>s[b]-s[a])[0];
}
function respondMakeup(room) {
  const bot=seats(room).find(p=>p.seat===room.game.makeup?.to);
  if(!bot)return;
  const stat=giftStat(room.sheets.get(bot.id));
  if(stat)action(room,bot.id)('makeupStat',{stat});
}
function arrangeBag(room,seat) {
  const bot=seats(room).find(p=>p.seat===seat);
  if(bot)lighten(room.sheets.get(bot.id),action(room,bot.id));
}

// Trade replies are separate commits. A delayed callback can act on exactly
// one offer, even when its sender has already replaced or withdrawn it.
function respond(room, offerId) {
  for (const {id,seat} of seats(room)) {
    const s = sheets.view(room, id), act = action(room, id);
    if (room.phase === 'talk') {
      for (const {from,to,item,id:tradeId} of s.trades) {
        if (to !== seat || (offerId && tradeId !== offerId) || !room.game.trades.some(t=>t.id===tradeId)) continue;
        const accept = item === '顺位卡' ? room.order.indexOf(from) < room.order.indexOf(to) :
          value(s, item) > 0 && !stock.over({...s, bag:[...s.bag,item]});
        act(accept ? 'accept' : 'reject', {from, tradeId});
      }
    }
    if (room.phase === 'turn' && s.gift && !s.gift.stat) {
      const stat = giftStat(s);
      if (stat) act('donate', {stat});
    }
  }
}

// Decisions use only public information and the same personal view available
// to a phone. In particular, no remote inventory or opponent location is read.
function selectPath(room, s) {
  if (s.forced) return pathTo(s.location, s.forced, {basic:true});
  const needWater = !s.bag.includes('水'), needFood = !s.bag.includes('粮食');
  const hungry = needFood || needWater;
  const desirability = {
    '101':needWater ? 21 : 5, B505:needFood ? 21 : 5, B501:hungry ? 18 : 10,
    '202':room.round === 3 ? 24 : 12, B204:room.round > 1 && hungry ? 22 : 3,
    B301:s.hp < 8 ? 20 : 10, B107:13, B503:7, B206:8, B601:6, B701:3,
    '201':15, B101:6, B202:s.hp < 7 ? 6 : 2
  };
  const paths = [];
  for (const target of ids) {
    if (target === s.location) continue;
    const path = pathTo(s.location, target, s.travel);
    if (!path || path.length > s.maxSteps) continue;
    let score = randomInt(14) - path.length;
    if (s.shadow) score += ['101','B501','202','B204','B505','B107'].includes(target) ? 14 : 0;
    else {
      score += desirability[target] || 0;
      if (path.includes('102')) score -= 9;
      if (s.gas.includes(target) && target !== '202' && !s.revived && !s.bag.includes('防毒面具')) score -= 28;
    }
    paths.push({path, score});
  }
  return paths.sort((a,b) => b.score - a.score)[0].path;
}

function move(room, id, act) {
  const s = sheets.view(room, id);
  if (s.plan.moved) return;
  if (!s.shadow && !s.revived && !s.forced && s.job === '私家侦探' && (s.used.track || 0) < 3 && randomInt(3) === 0) {
    const to = pick(room.finished.filter(n => s.eligible.includes(n) && !s.targeted.includes(n)));
    if (to) return act('skill', {to});
  }
  const path = selectPath(room, s);
  if (!s.shadow && s.job === '催眠师' && !s.hypnotized && !s.forced && s.hp < 10 &&
      distance(s.location, path.at(-1)) <= 5) {
    act('skill', {to:s.seat, room:path.at(-1)});
    return act('move', {path:pathTo(s.location, path.at(-1), {basic:true})});
  }
  // A shortcut may have been disabled in secret. Retry along ordinary
  // passages only, with all effects of the failed movement discarded.
  const before = structuredClone(room.sheets.get(id));
  try { act('move', {path}); }
  catch (error) {
    if (error.status !== 409 || s.forced) throw error;
    Object.assign(room.sheets.get(id), before);
    act('move', {path:selectPath(room, {...s, travel:{basic:true}})});
  }
}

function gather(room, s, act) {
  const loot = () => stock.view(room, s);
  const best = items => items.slice().sort((a,b) => value(s,b) - value(s,a));
  if (s.job === '驯兽师' && (s.used.dog || 0) < 4 && !s.plan.dog) {
    const target = ['101','B505','B501','202','B301','B107']
      .find(t => t !== s.location && distance(s.location,t) <= 5 &&
        !(t === '101' && s.bag.includes('水')) && !(t === 'B505' && s.bag.includes('粮食')));
    if (target) act('skill', {room:target});
  }
  if (loot().canGold && room.round < room.rounds) {
    act('gold');
    act('pick', {item:best(loot().gold)[0]});
    lighten(s, act);
  }
  const {canDraw, limit, deckSize, drops} = loot();
  if (canDraw) {
    const count = Math.min(limit, s.location === 'B503' ? 5 : Math.max(1, s.load - stock.weight(s) + 1));
    const available = Array.from({length:deckSize}, (_,i) => i);
    const indices = Array.from({length:count}, () => available.splice(randomInt(available.length),1)[0]);
    act('draw', {count, indices});
    if (s.choices.length) act('keep', {items:best(s.choices).slice(0,2)});
    lighten(s, act);
  }
  if (drops.length) {
    const worth = pack => pack.items.reduce((n,x) => n + value(s,x), 0);
    const pack = drops.sort((a,b) => worth(b) - worth(a))[0];
    act('air', {round:pack.round});
    lighten(s, act);
  }
  for (const item of best(loot().ground)) {
    if (value(s, item) > 0 && !stock.over({...s,bag:[...s.bag,item]})) act('take', {item});
  }
  if (loot().canRecycle) act('recycle');
  if (s.location === 'B101' && !loot().blocked) act('effect', {room:'votes'});
}

function useCards(room, s, act) {
  const use = (item, amount = 1) => {
    const n = Math.min(count(s.bag, item), amount);
    if (n > 0) act('use', {item, count:n});
  };
  if (!room.game.interactive && owesRations(room, s)) {
    use('水');
    use('粮食');
  }
  if (s.hp < 10 || room.round === room.rounds) use('药片', Math.max(1, Math.ceil((10-s.hp)/2)));
  if (room.round < room.rounds) use('肾上腺素');
  if (s.job === '饮品师' && s.bag.includes('果汁')) {
    act('juice', {to:s.seat, faces:s.hp < 9 ? [3,4,6] : [3,4,5]});
  } else if (s.job !== '饮品师') use('果汁');
  if (s.bag.includes('火箭筒')) {
    const target = pick(['101','B204','B505','B501','202'].filter(site => site !== s.location));
    act('rocket', {room:target});
  }
}

function skills(room, id, s, act) {
  const {eligible,gas} = sheets.view(room,id);
  if (s.job === '黑客' && !s.used.remote) act('skill', {mode:'201'});
  if (s.job === '预言家' && (s.used.predict || 0) < 6) {
    const targets = eligible.filter(n => n !== s.seat);
    if (targets.length) act('skill', {targets});
  }
  if (s.job === '化学家' && !gas.includes(s.location) && room.hazards.length < levels.length) {
    act('skill', {room:'plus'});
  }
  if (s.job === '慈善家') {
    // Avoid creating a blocking prompt for a human during a bot turn.
    const to = pick(seats(room).map(p => p.seat).filter(n => n !== s.seat &&
      eligible.includes(n) && !s.targeted.includes(n)));
    const item = s.bag.find(x => value(s,x) <= 4 && stock.give(room,s,x) > 0);
    if (to && item) {
      act('skill', {to,item});
      respond(room);
    }
  }
}

function play(room, id) {
  const s = room.sheets.get(id), act = action(room,id);
  if (!s.shadow) lighten(s, act);
  move(room, id, act);
  if (s.shadow) return;
  gather(room, s, act);
  useCards(room, s, act);
  skills(room, id, s, act);
  const free = levels.filter(level => !room.hazards.includes(level));
  const level = pick(free.filter(x => x !== floor(s.location))) || free[0];
  if (level) act('vote', {level});
}

module.exports = {prepare, respond, play, respondMakeup, arrangeBag};
