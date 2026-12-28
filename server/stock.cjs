'use strict';

const { randomInt } = require('node:crypto');
const journey = require('./journey.cjs');

// One entry per physical card. Air packages are tracked separately, since
// their contents remain individually usable while sharing one load slot.
const STOCK = {
  '101': {水:10},
  B107: {刀:5, 手枪:2, 霰弹枪:1},
  B206: {金条:4},
  B301: {药片:3, 肾上腺素:3},
  B501: {水:5, 粮食:5, 刀:3, 果汁:2, 药片:2, 肾上腺素:2, 手枪:1, 金条:1, 霰弹枪:1},
  B503: {垃圾:20, 绳索:1, 防毒面具:1, 火箭筒:1, 次元口袋:1, 循环回收装置:1},
  B505: {粮食:10},
  B601: {果汁:6},
  B701: {}
};
const LIMIT = {'101':4, B107:2, B206:2, B301:2, B501:3, B503:5, B505:4, B601:2, B701:3};
const MAX_BACKS = 8;
const SUPPLY = [['刀','刀'], ['果汁','果汁'], ['水','粮食'], ['手枪'], ['肾上腺素'], ['药片']];
const ROOMS = new Set(['201','202','101','102','103','104']);
[7,6,8,5,5,4,1].forEach((count, index) => {
  for (let i = 1; i <= count; i++) ROOMS.add('B' + (index + 1) + '0' + i);
});
const WEAPONS = ['刀','手枪','霰弹枪'];
const CONSUMABLES = ['水','粮食','药片','果汁','肾上腺素'];

function check(ok, message, status = 409) {
  if (!ok) throw Object.assign(new Error(message), {status});
}
const {append:note} = require('./personal-records.cjs');
function extract(list, item) {
  const i = list.indexOf(item);
  check(i >= 0, '该道具已不可用，请刷新后再试');
  return list.splice(i, 1)[0];
}
const count = (list, item) => list.reduce((n, x) => n + Number(x === item), 0);

// Transfers reserve one physical copy, not the whole stack. The card stays in
// the bag (and still weighs the same) until settlement or trade acceptance.
function free(room, s, item) {
  const held = room.phase === 'turn' ? s.plan.gift?.item === item :
    room.phase === 'talk' && room.game.trades?.some(t => t.from === s.seat && t.item === item);
  const gift = room.game?.makeup;
  const reserved = gift && gift.from === s.seat && gift.item === item;
  return Math.max(0, count(s.bag, item) - (held ? 1 : 0) - (reserved ? 1 : 0));
}
function planned(s, item) {
  return count(s.plan.use || [], item) + Number(item === '火箭筒' && !!s.plan.rocket);
}
function give(room, s, item) {
  return Math.max(0, free(room, s, item) - planned(s, item));
}
function requireFree(room, s, item, n = 1) {
  check(n <= count(s.bag, item), '持有的道具数量不足');
  check(n <= free(room, s, item), room.phase === 'talk' ?
    (room.game.makeup?.from === s.seat && room.game.makeup?.item === item ?
      '已为补送保留 1 张，请先撤回补送' : '已为交易保留 1 张，请先撤回交易请求') :
    '已为赠礼保留 1 张，请减少数量或先取消赠送');
}

function exempt(s, item) {
  return (s.job === '雇佣兵' && WEAPONS.includes(item)) || (s.job === '饮品师' && item === '果汁');
}

function weight(s) {
  const loose = s.bag.filter(item => !exempt(s, item));
  let packages = 0;
  for (const group of s.bundle || []) {
    let held = false;
    for (const item of group) {
      const i = loose.indexOf(item);
      if (i < 0) continue;
      loose.splice(i, 1);
      held = true;
    }
    if (held) packages++;
  }
  return packages + loose.length;
}
function over(s) {
  return !s.bag.includes('次元口袋') && weight(s) > s.load;
}
function remove(s, item) {
  extract(s.bag, item);
  // Spend a loose copy first. When only a packaged copy is left, decrement
  // both representations without splitting the rest of the package.
  const groups = s.bundle || [];
  if (count(s.bag, item) < groups.reduce((n, group) => n + count(group, item), 0)) {
    extract(groups.find(group => group.includes(item)), item);
    s.bundle = groups.filter(group => group.length > 1);
  }
  return item;
}

// Store a random permutation of physical card positions in the server-only
// game state. Identical cards have different positions. This also keeps a
// paid inventory inspection independent of the order of the face-down cards.
function deal(game, location) {
  if (!LIMIT[location]) return;
  const order = Array.from(game.stock[location].keys());
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  (game.drawOrder ??= {})[location] = order;
  return order;
}

function restoreDraws(room) {
  if (!room.guided || !room.game.stock) return;
  // Create the missing private ordering before a legacy room can take its
  // first undo checkpoint. No previously dealt order is regenerated.
  for (const s of room.sheets.values()) s.lastDraw ??= null;
  for (const location of Object.keys(LIMIT)) {
    if (room.game.stock[location] && !room.game.drawOrder?.[location]) deal(room.game, location);
  }
}

function init(room) {
  const stock = Object.fromEntries([...ROOMS].map(name => [name, []]));
  for (const [name, cards] of Object.entries(STOCK)) {
    for (const [item, copies] of Object.entries(cards)) stock[name].push(...Array(copies).fill(item));
  }
  Object.assign(room.game, {stock, spent:[], drops:[], stockedRound:0, drawOrder:{}, hackerStock:null});
  for (const s of room.sheets.values()) {
    s.bag ??= [];
    s.bundle = [];
    if (s.job === '富豪') {
      for (const name of ['B206','B206','B501']) s.bag.push(extract(stock[name], '金条'));
    } else if (s.job === '饮品师') {
      s.bag.push(extract(stock.B601, '果汁'), extract(stock.B601, '果汁'));
    }
  }
}

function onRound(room) {
  const {game, round} = room;
  if (game.stockedRound === round) return;
  let hacker;
  for (const s of room.sheets.values()) {
    if (s.job === '黑客' && !s.shadow) hacker = s;
    // A host may have skipped a turn with an unresolved choice. Unclaimed
    // cards return to their original pile and cannot follow the player.
    if (s.choices?.length) game.stock.B503.push(...s.choices);
    Object.assign(s, {
      drew:false, lastDraw:null, claimed:false, recycled:false, dogSent:false,
      choices:[], goldOpen:false, goldAt:''
    });
  }
  // Freeze counts after deaths and returns, before this round's new package.
  // Undo and persistence already preserve game. Never backfill a legacy
  // checkpoint from the live piles in the middle of a turn.
  game.hackerStock = hacker && round > 1 && game.stockedRound === round - 1 ? {
    seat:hacker.seat, round:round - 1, air:game.drops.length,
    counts:Object.fromEntries([...ROOMS].map(id=>[id,game.stock[id].length]))
  } : null;
  const items = SUPPLY[round - 1];
  if (items) game.drops.push({round, items:[...items]});
  game.stockedRound = round;
  for (const location of Object.keys(LIMIT)) deal(game, location);
}

function lastStock(room,seat) {
  const saved = room.game.hackerStock;
  return saved && saved.seat === seat && saved.round === room.round - 1 ? saved : null;
}

function view(room, s) {
  const {location, bag} = s;
  const {stock, blocked = [], spent, drops} = room.game;
  // A player learns of a closure upon entering, never from the availability
  // of actions while standing in last round's room.
  const off = !s.shadow && !!s.plan.moved && blocked.includes(location);
  const turn = !s.shadow && room.phase === 'turn' && room.current === s.seat &&
    !room.finished?.includes(s.seat);
  const here = turn && s.plan.moved && !off;
  const limit = LIMIT[location] || 0;
  const pad = here && location === '202';
  const choosing = s.choices?.length > 0;
  const taking = here && s.goldOpen && s.goldAt === location;
  // §15.1 shows the complete pile, but bars cannot be selected. Keep the
  // existing list of legal picks separate from the inspection-only count.
  const goldCount = taking ? count(stock[location], '金条') : 0;
  const canSearch = here && !choosing && !s.goldOpen && !over(s) && limit > 0;
  const deckSize = canSearch && !s.drew ? Math.min(MAX_BACKS, stock[location].length) : 0;
  const canDiscard = !s.shadow && bag.length > 0 &&
    (room.phase === 'talk' || turn) &&
    (over(s) || ((limit > 0 || location === '202') && !off));
  const stack = [...new Set(bag)];
  const previous = s.job === '黑客' && !s.shadow && lastStock(room,s.seat);
  // The device is not consumed. It can act now even if it will be handed
  // over at settlement. Do not reveal pile state to anyone waiting to act.
  const recycling = turn && bag.includes('循环回收装置');
  const recycleReason = !recycling ? '' :
    s.recycled ? '本轮已用完回收机会' :
    choosing ? '请先完成垃圾场道具选择' :
    s.goldOpen ? '请先选取一张非金条道具' :
    over(s) ? '请先处理背包超重' :
    !s.plan.moved ? '移动后可回收' :
    !spent.length ? '暂无可回收的道具' : '';
  return {
    free: Object.fromEntries(stack.map(item => [item, free(room, s, item)])),
    give: Object.fromEntries(stack.map(item => [item, give(room, s, item)])),
    // An arrived player can count the pile even after drawing. The number
    // of face-down choices is capped separately and never reveals the order.
    ...(here && limit > 0 ? {remaining:stock[location].length} : {}),
    ...(previous ? {lastStock:{round:previous.round, air:previous.air, counts:{...previous.counts}}} : {}),
    limit: Math.min(limit, deckSize),
    deckSize, canDraw: deckSize > 0,
    canGold: !!(canSearch && !['B206','B503'].includes(location) &&
      free(room, s, '金条') && stock[location].some(item => item !== '金条')),
    gold: taking ? stock[location].filter(item => item !== '金条').sort() : null,
    ...(goldCount ? {goldCount} : {}),
    choose: choosing ? [...s.choices] : null,
    drops: pad && !s.claimed ? drops.map(({round, items}) => ({round, items:[...items]})) : [],
    ground: pad ? [...stock['202']] : [],
    canDiscard,
    canRecycle: recycling && !recycleReason, recycleReason,
    blocked: off
  };
}
function draw(room, s, size, indices) {
  const options = view(room, s);
  check(options.canDraw, '这里无法继续抽卡');
  const {game, round} = room;
  const {location} = s;
  check(Number.isInteger(size) && size >= 1 && size <= LIMIT[location], '抽取张数超出本房间上限', 400);
  // Count-only clients asked to draw up to N, even from a nearly empty room.
  if (indices === undefined) {
    indices = Array.from({length:Math.min(size, options.limit)}, (_, i) => i);
  } else {
    check(Array.isArray(indices) && indices.length === size && size <= options.limit &&
      Array.from(indices).every(i => Number.isInteger(i) && i >= 0 && i < options.deckSize) &&
      new Set(indices).size === size, '选牌无效，请重新点选牌背', 400);
  }
  const deck = game.stock[location];
  // Legacy saved games have no draw order until the first draw or redeal.
  let order = game.drawOrder?.[location];
  if (order?.length !== deck.length) order = deal(game, location);
  const positions = indices.map(i => order[i]);
  const cards = positions.map(i => deck[i]);
  for (const index of positions.sort((a,b) => b - a)) deck.splice(index, 1);
  deal(game, location);
  s.drew = true;
  s.lastDraw = {round, location, cards, indices:[...indices]};
  journey.note(room, s, 'draw', cards);
  const useful = cards.filter(item => item !== '垃圾');
  if (s.location === 'B503' && useful.length > 2) {
    s.choices = useful;
    s.bag.push(...cards.filter(item => item === '垃圾'));
    note(s, '垃圾场抽到 ' + cards.length + ' 张，请选取最多两张非垃圾道具');
  } else {
    s.bag.push(...cards);
    note(s, '抽到：' + cards.join('、'));
  }
}
function keep(room, s, items) {
  check(s.location === 'B503' && s.choices?.length, '当前没有待选道具');
  check(Array.isArray(items) && items.length <= 2, '最多保留两张非垃圾道具', 400);
  const unselected = [...s.choices];
  for (const item of items) extract(unselected, item);
  room.game.stock.B503.push(...unselected);
  deal(room.game, 'B503');
  s.bag.push(...items);
  s.choices = [];
  journey.note(room, s, 'keep', items);
  note(s, items.length ? '保留：' + items.join('、') : '未保留非垃圾道具');
}
function collectPackage(s, drop) {
  s.bag.push(...drop.items);
  if (drop.items.length > 1) s.bundle.push([...drop.items]);
}
function dog(room, s, target) {
  check(s.job === '驯兽师', '当前职业无法派遣猎犬', 403);
  check(!s.dogSent, '本轮已经派遣猎犬');
  check(ROOMS.has(target) && target !== s.location, '请选择其他房间', 400);
  s.dogSent = true;
  const {stock, blocked = [], drops} = room.game;
  const deck = stock[target];
  // Each physical card is equally likely. Only a player landing on the
  // helipad may claim the entire remaining contents of one package.
  const air = target === '202' ? drops.flatMap(drop =>
    drop.items.map((item, index) => ({drop, item, index}))) : [];
  const total = deck.length + air.length;
  const report = items => {
    journey.note(room, s, 'dog', target, items);
    // A failed trip must not reveal whether a room was secretly blocked.
    const found = items[0];
    // Use only the sender's own load for both an empty pile and a closed room.
    const full = !s.bag.includes('次元口袋') && weight(s) >= s.load;
    const text = found ? '猎犬带回' + found :
      '猎犬没有带回物资' + (full ? ' · 出发时负重已满' : '');
    (s.plan.skillResults ??= {}).dog = text;
    note(s, text);
  };
  if (!total || blocked.includes(target) || (!LIMIT[target] && target !== '202')) return report([]);
  const index = randomInt(total);
  const card = air[index - deck.length];
  const item = card ? card.item : deck[index];
  if (over({...s, bag:[...s.bag,item]})) return report([]);
  if (card) {
    card.drop.items.splice(card.index, 1);
    if (!card.drop.items.length) drops.splice(drops.indexOf(card.drop), 1);
  } else {
    deck.splice(index, 1);
    deal(room.game, target);
  }
  s.bag.push(item);
  report([item]);
}
function schedule(room, s, data) {
  const {item} = data;
  const use = s.plan.use;
  const n = data.count === undefined ? Number(!use.includes(item)) : data.count;
  check(CONSUMABLES.includes(item) && Number.isInteger(n) && n >= 0, '请选择有效的道具和数量', 400);
  check(item !== '果汁' || s.job !== '饮品师' || n === 0, '请使用饮品师技能预约果汁');
  requireFree(room, s, item, n);
  if (['水','粮食'].includes(item)) check(!n || room.round >= 2, '从第 2 轮开始才需要上交水粮');
  if (['水','粮食','肾上腺素'].includes(item)) check(n <= 1, '本轮只需一张');
  s.plan.use = [...use.filter(x => x !== item), ...Array(n).fill(item)];
  if (item === '果汁' && !n) s.plan.juice = [];
}
function action(room, s, data) {
  const {op, item} = data;
  const {game} = room;
  check(!s.shadow, '暗影不能操作物资', 403);
  if (op === 'discard') {
    check(view(room, s).canDiscard, '只能在抽卡房间主动丢弃，或处理超重');
    requireFree(room, s, item);
    game.stock[s.location].push(remove(s, item));
    deal(game, s.location);
    const left = free(room, s, item);
    while (count(s.plan.use, item) > left) {
      // Keep the earliest reservations and their targets paired in order.
      s.plan.use.splice(s.plan.use.lastIndexOf(item), 1);
      if (item === '果汁' && s.plan.juice) s.plan.juice.splice(count(s.plan.use, item));
    }
    if (item === '火箭筒' && !left) s.plan.rocket = '';
    journey.note(room, s, 'discard', item, s.location);
    note(s, '丢弃：' + item);
    return;
  }
  check(room.phase === 'turn' && room.current === s.seat, '还未轮到你使用物资', 403);
  if (op === 'dog') return dog(room, s, data.room);
  check(s.plan.moved, '请先完成移动');
  if (op === 'keep') return keep(room, s, data.items);
  check(!s.choices?.length, '请先完成垃圾场道具选择');
  if (op === 'pick') {
    const eligible = view(room, s).gold;
    check(eligible?.includes(item), '请选择检视范围内的非金条道具');
    s.bag.push(extract(game.stock[s.location], item));
    deal(game, s.location);
    s.goldOpen = false;
    s.goldAt = '';
    journey.note(room, s, 'pick', item);
    note(s, '使用金条额外获得：' + item);
    return;
  }
  check(!s.goldOpen, '请先选取一张非金条道具');
  check(!over(s), '请先丢弃道具，处理超重');
  switch (op) {
    case 'draw': return draw(room, s, data.count, data.indices);
    case 'gold':
      requireFree(room, s, '金条');
      check(view(room, s).canGold, '当前无法使用金条检视库存');
      game.spent.push(remove(s, '金条'));
      s.goldOpen = true;
      s.goldAt = s.location;
      journey.note(room, s, 'gold');
      return;
    case 'air': {
      const drop = view(room, s).drops.find(pack => pack.round === data.round);
      check(drop, '这份空投已不可领取');
      game.drops.splice(game.drops.findIndex(x => x.round === data.round), 1);
      collectPackage(s, drop);
      s.claimed = true;
      journey.note(room, s, 'air', drop.items);
      note(s, '领取空投：' + drop.items.join('、'));
      return;
    }
    case 'take':
      check(view(room, s).ground.includes(item), '该物资已不可拾取');
      check(!over({...s, bag:[...s.bag,item]}), '拾取后会超重');
      s.bag.push(extract(game.stock['202'], item));
      journey.note(room, s, 'take', item);
      note(s, '拾取：' + item);
      return;
    case 'use': return schedule(room, s, data);
    case 'rocket':
      check(s.bag.includes('火箭筒'), '尚未持有火箭筒');
      check(data.room === '' || ROOMS.has(data.room), '目标房间无效', 400);
      if (data.room) requireFree(room, s, '火箭筒');
      s.plan.rocket = data.room;
      return;
    case 'recycle': {
      const options = view(room, s);
      check(options.canRecycle, options.recycleReason || '当前无法回收道具');
      s.recycled = true;
      const index = randomInt(game.spent.length);
      const card = game.spent[index];
      if (over({...s, bag:[...s.bag, card]})) return note(s, '空间不足，未能回收');
      game.spent.splice(index, 1);
      s.bag.push(card);
      journey.note(room, s, 'recycle', card);
      note(s, '回收：' + card);
      return;
    }
    default: check(false, '不支持的物资操作', 400);
  }
}

module.exports = {STOCK, LIMIT, init, onRound, action, view, weight, over, remove, restoreDraws, free, give, planned, lastStock};
