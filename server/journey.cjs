'use strict';

// The map is a separate, end-of-game view. Do not derive it from private
// activity logs, requests, roles or notes, including when loading old rooms.
const {ids, byFloor} = require('../public/routes.mjs');
const {MAX_SEATS} = require('../public/seats.js');
const cards = new Set(['刀','手枪','霰弹枪','金条','水','粮食','垃圾','药片','肾上腺素',
  '果汁','绳索','防毒面具','火箭筒','次元口袋','循环回收装置','顺位卡']);
const stats = new Map([['power','武力'],['speed','速度'],['load','负重']]);
const seat = n => Number.isInteger(n) && n >= 1 && n <= MAX_SEATS;
const count = n => Number.isSafeInteger(n) && n > 0;
const site = id => ids.includes(id);
const pile = items => Array.isArray(items) && items.length && items.every(item => cards.has(item));
const validFloor = level => typeof level === 'string' && Object.hasOwn(byFloor,level);
const rolls = ['丢弃全部道具','无事发生','武力 +1','速度 +1','负重 +1','生命 +2'];
const detox = '使用控制室解毒';

// Only permanent genes are comparable from one round to the next. Weapon
// strength, boosted movement and the pocket's unlimited capacity are separate.
function genes(source) {
  const {power,speed,load}=source||{};
  if ([power,speed,load].every(n=>Number.isSafeInteger(n)&&n>=0)) return {power,speed,load};
}
const physical = item => cards.has(item) && item !== '顺位卡';
function inventory(bag) {
  if (!Array.isArray(bag) || !bag.every(physical)) return;
  const stacks=new Map();
  for (const item of bag) stacks.set(item,(stacks.get(item)||0)+1);
  return [...stacks].map(([item,qty])=>({item,qty}));
}

function snapshot(before, player) {
  const start=genes(before), end=genes(player), held=inventory(player.bag);
  return {...(start && {startGenes:start}), ...(end && {endGenes:end}),
    ...(held && {inventory:held})};
}

// Each event is emitted only after the corresponding action succeeds. Only
// fixed vocabulary, numeric outcomes and validated game identifiers fit here.
function description(type, a, b, c) {
  switch (type) {
    case 'bonus': return count(a) && '分配奖励基因 ' + a + ' 点';
    case 'exchange': return seat(a) && '与 ' + a + ' 号交换顺位';
    case 'send': return seat(a) && cards.has(b) && '交易给 ' + a + ' 号 · ' + b;
    case 'receive': return seat(a) && cards.has(b) && '从 ' + a + ' 号交易获得 ' + b;
    // Read-only labels for completed journeys saved before forced exchanges.
    case 'gift': return seat(a) && cards.has(b) && stats.has(c) && '赠予 ' + a + ' 号 ' + b + '，获得 1 点' + stats.get(c);
    case 'makeup': return seat(a) && cards.has(b) && stats.has(c) && '补送给 ' + a + ' 号 ' + b + '，获得 1 点' + stats.get(c);
    case 'accept': return seat(a) && cards.has(b) && stats.has(c) && '收到 ' + a + ' 号的' + b + '，转移 1 点' + stats.get(c);
    case 'track': return seat(a) && '跟踪 ' + a + ' 号';
    case 'hypnosis': return seat(a) && site(b) && '催眠 ' + a + ' 号前往 ' + b;
    case 'predict': return Array.isArray(a) && a.length && a.every(seat) && '预告 ' + a.join('、') + ' 号';
    case 'hit': return count(a) && '预告命中 ' + a + ' 人';
    case 'block': return site(a) && '关闭 ' + a + ' 的功能';
    case 'chem': return a === 'plus' ? '提高新增楼层毒气伤害' : site(a) && '降低 ' + a + ' 的毒气伤害';
    case 'detox': return site(a) && detox;
    case 'votes': return '启动 B101 · 获得额外票数';
    case 'boost': return '启动 201 · 三项基因各 +1';
    case 'redistribute': return '启动 B304 · 重新分配基因';
    case 'laser': return '经过激光室';
    case 'dog': return site(a) && '派遣猎犬前往 ' + a + (pile(b) ? '，带回 ' + b.join('、') : '，空手返回');
    case 'draw': return pile(a) && '抽取 ' + a.join('、');
    case 'keep': return pile(a) ? '保留 ' + a.join('、') : '放回待选物资';
    case 'discard': return cards.has(a) && site(b) && '在 ' + b + ' 丢弃 ' + a;
    case 'gold': return '消耗金条检视物资';
    case 'pick': return cards.has(a) && '选取 ' + a;
    case 'air': return pile(a) && '领取空投 ' + a.join('、');
    case 'take': return cards.has(a) && '拾取 ' + a;
    case 'recycle': return cards.has(a) && '回收 ' + a;
    case 'battle': return count(a) && (b ? '出生' : '参与') + (a > 2 ? '乱斗' : '战斗');
    case 'surgery': return '在手术室接受治疗';
    case 'drain': return count(a) && '吸取 ' + a + ' 点生命';
    case 'rocket': return site(a) && '向 ' + a + ' 发射火箭筒';
    case 'vote': return validFloor(a) && count(b) && '向 ' + a + ' 投 ' + b + ' 票';
    case 'ration': return pile(a) && '上交 ' + a.join('和');
    case 'use': return ['药片','肾上腺素'].includes(a) && '使用' + a;
    case 'juice': return seat(a) && count(b) && b <= 6 &&
      (c ? '给 ' + a + ' 号使用果汁' : '使用果汁') + ' · ' + b + ' 点，' + rolls[b-1];
    case 'relic': return cards.has(a) && '收取遗物 ' + a;
    case 'convert': return count(a) && '兑换 ' + a + ' 根金条';
    case 'shadow': return a ? '出生战斗后成为暗影' : '成为暗影';
    case 'revive': return '复活';
  }
}

function begin(room, fresh=true) {
  const entries = {};
  room.game.journey = {round:room.round, entries};
  for (const p of room.sheets.values()) {
    // From round two this precedes bonus allocation and discussion gifts.
    entries[p.seat] = {actions:[], ...(fresh && room.round>1 && {startGenes:genes(p)})};
    // Only older reviews deferred the resurrection itself to this turn.
    if (p.revived && room.history?.at(-1)?.report?.[7]?.includes('下轮复活')) note(room,p,'revive');
  }
}

// Round one is special: wait for the last confirmed birth build, but
// capture before a birth death can give the mortician extra capacity.
function birth(room) {
  if (room.round!==1 || room.game.opening || !room.game.journey) return;
  for (const p of room.sheets.values()) {
    room.game.journey.entries[p.seat].startGenes=genes(p);
  }
}

function note(room, p, type, ...args) {
  const live = room.game.journey;
  if (!live || live.round !== room.round) return;
  const actions = live.entries[p.seat]?.actions;
  if (!actions) return;
  const text = description(type, ...args);
  if (!text) return;
  // Bound repeated trades / dropping and picking up the same card. Reserve
  // space for real movement, the eventual ballot and settlement outcomes.
  const cap = room.phase === 'talk' ? 8 : live.locked ? 32 : 20;
  if (actions.length < cap) actions.push(text);
}

// Capture after any birth encounter, before even the first player moves.
function depart(room) {
  if (!room.game.journey) begin(room,false);
  birth(room);
  for (const p of room.sheets.values()) {
    const row = room.game.journey.entries[p.seat];
    if (site(p.location)) row.start = p.location;
  }
}

// This is the last point at which every actual destination is intact.
// Death sends a player to B701, but that is *next* round's origin.
function lockRoutes(room) {
  const live = room.game.journey;
  if (!live || live.round !== room.round || live.locked) return;
  for (const p of room.sheets.values()) {
    const row = live.entries[p.seat];
    const path = p.plan.path;
    if (!site(row?.start) || !Array.isArray(path) || !path.every(site) ||
        (path.at(-1) ?? row.start) !== p.location) return;
    row.route = [row.start, ...path];
  }
  live.locked = true;
}

function finish(room) {
  const {journey:live, journeys=[]} = room.game;
  delete room.game.journey;
  if (!live?.locked || live.round !== room.round || journeys.at(-1)?.round >= room.round) return;
  const players = new Map([...room.sheets.values()].map(p => [p.seat,p]));
  const turns = room.finished.map(seat => {
    // Called when the host commits review. Death drops, relics and the
    // final conversion have all taken effect, including unused excess gold.
    const player=players.get(seat);
    const {route,actions,startGenes} = live.entries[seat];
    return {seat,route,actions,hp:player.hp,shadow:player.shadow,...snapshot(startGenes,player)};
  });
  // Never append to a previously captured array. Undo checkpoints share
  // completed rounds by reference and only clone the current, mutable one.
  room.game.journeys = [...journeys,{round:room.round,gas:room.hazards.filter(validFloor),turns}];
}

// Earlier builds captured the entire turn plan for undo. Read only the
// surviving timeline, never redo, private text or the unconfirmed choices.
// A truncated set of snapshots is not evidence of an origin or a route.
function legacyActions(round, before, end, review) {
  const row = before.plan, actions = [];
  const add = (...args) => {
    const text = description(...args);
    if (text && actions.length < 32) actions.push(text);
  };
  const draw = before.lastDraw;
  if (draw?.round === round && draw.location === before.location) add('draw',draw.cards);
  if (before.shadow) return actions;
  if (row.bonusVotes) add('votes');
  if (row.effect && before.location === 'B304') add('redistribute');
  if (row.predict) add('predict',row.forecast);
  if (row.chemical) add('chem',row.chem);
  if (row.rocket && before.bag?.includes('火箭筒')) add('rocket',row.rocket);
  if (row.vote && !end.hazards.includes(row.vote)) add('vote',row.vote,count(row.weight) ? row.weight : 1);

  // Only parse exact, public settlement formats for actually spent cards.
  // Submitted use, ration and gift fields can be replaced or cancelled.
  const seat = before.seat + ' 号';
  const entries = n => typeof review.report?.[n] === 'string' ? review.report[n].split('；') : [];
  for (const line of entries(5)) {
    if (line === seat+'交水和粮食') add('ration',['水','粮食']);
    if (line === seat+'交水') add('ration',['水']);
    if (line === seat+'交粮食') add('ration',['粮食']);
  }
  for (const line of entries(6)) {
    if (line === seat+'使用药片') add('use','药片');
    if (line === seat+'使用肾上腺素') add('use','肾上腺素');
    const die = /^(\d{1,2}) 号使用果汁（([1-6]) 点）$/.exec(line);
    if (die && +die[1] === before.seat) add('juice',before.seat,+die[2],false);
  }
  return actions;
}

function recoverRound(room, round, {start,end,review}) {
  if (!start || !end || !review) return;
  const order = end.finished;
  if (order.length !== room.sheets.size || new Set(order).size !== order.length ||
      !order.every((n,i) => seat(n) && start.order[i] === n && end.order[i] === n && review.finished[i] === n)) return;
  if (![start,end,review].every(flow => flow.sheets instanceof Map && flow.sheets.size === order.length &&
      Array.isArray(flow.hazards) && flow.hazards.every(validFloor))) return;
  const turns = new Map();
  for (const [id,{seat}] of room.sheets) {
    const first = start.sheets.get(id), last = end.sheets.get(id), result = review.sheets.get(id);
    if (![first,last,result].every(p => p?.seat === seat) || !site(first.location) ||
        first.plan?.moved || first.plan?.path?.length) return;
    const path = last.plan?.path;
    if (!Array.isArray(path) || !path.every(site) || (path.at(-1) ?? first.location) !== last.location ||
        (last.plan.moved === false && path.length)) return;
    if (!Number.isInteger(result.hp) || result.hp < 0 || result.hp > 10 ||
        typeof result.shadow !== 'boolean' ||
        (last.location !== result.location && !(result.shadow && result.location === 'B701'))) return;
    const actions = legacyActions(round,last,end,review);
    if (!last.shadow && result.shadow) actions.push(description('shadow',false));
    if (last.shadow && !result.shadow) actions.push(description('revive'));
    turns.set(seat,{seat, route:[first.location,...path], actions, hp:result.hp, shadow:result.shadow});
  }
  if (!order.every(n => turns.has(n))) return;
  return {round,legacy:true,gas:[...review.hazards],turns:order.map(n => turns.get(n))};
}

// A pre-snapshot save can supply a result from its own confirmed review.
// Match the complete seat order, identity, HP, shadow status and destination.
// Do not infer a missing bag from a draw or use a later round as a fallback.
function reviewSheets(room,row,flow) {
  if (!flow?.guided || flow.round!==row.round || !['review','ended'].includes(flow.phase) ||
      !(room.sheets instanceof Map) || !(flow.sheets instanceof Map) ||
      flow.sheets.size!==row.turns.length || room.sheets.size!==row.turns.length ||
      flow.finished?.length!==row.turns.length ||
      !row.turns.every((t,i)=>flow.finished[i]===t.seat && Array.isArray(t.route) && t.route.every(site))) return;
  const result=new Map();
  for (const [id,p] of flow.sheets) {
    const turn=row.turns.find(t=>t.seat===p.seat);
    if (!turn || room.sheets.get(id)?.seat!==p.seat || result.has(p.seat) ||
        turn.hp!==p.hp || turn.shadow!==p.shadow ||
        (turn.route?.at(-1)!==p.location && !(p.shadow && p.location==='B701'))) return;
    result.set(p.seat,{id,p});
  }
  return result;
}

function publicRound(room,row,review,opening,previous) {
  const sheets=reviewSheets(room,row,review);
  const turns=row.turns.map(t=>{
    const record=sheets?.get(t.seat);
    const first=record && opening?.sheets instanceof Map && opening.sheets.get(record.id);
    const initial=row.round===1
      ? first?.ready && first.seat===t.seat && first
      : previous?.round===row.round-1 && previous.turns.find(p=>p.seat===t.seat)?.endGenes;
    const start=genes(t.startGenes) || (record && genes(initial));
    const end=genes(t.endGenes) || genes(record?.p);
    const held=Array.isArray(t.inventory) && t.inventory.every(c=>physical(c?.item)&&count(c.qty))
      ? t.inventory.map(({item,qty})=>({item,qty})) : inventory(record?.p.bag);
    // Rebuild by allowlist: never spread a sheet or a legacy snapshot.
    // Previous builds included the secret detox room in the action text.
    const actions=(Array.isArray(t.actions)?t.actions:[]).filter(text=>typeof text==='string')
      .map(text=>/^为 B?\d{3} 解毒$/.test(text) ? detox : text);
    const route=Array.isArray(t.route) && t.route.every(site)?[...t.route]:[];
    return {seat:t.seat,route,actions,hp:Number.isSafeInteger(t.hp)?t.hp:undefined,shadow:t.shadow===true,
      ...(start && {startGenes:start}), ...(end && {endGenes:end}), ...(held && {inventory:held})};
  });
  const gas=Array.isArray(row.gas)?row.gas.filter(validFloor):[];
  return {round:row.round,...(row.legacy && {legacy:true}),gas,turns};
}

function view(room) {
  if (!room.guided || room.phase !== 'ended') return;
  const complete = new Map();
  for (const row of room.game.journeys || []) {
    if (count(row?.round) && Array.isArray(row.turns) && row.turns.every(t=>seat(t?.seat))) complete.set(row.round,row);
  }
  if (complete.size < room.history.length) {
    const missing = new Map(room.history.filter(row => !complete.has(row.round)).map(row => [row.round,{}]));
    for (const {flow} of room.undo||[]) {
      const part = missing.get(flow?.round);
      if (!part || !flow.guided || !Array.isArray(flow.finished) || !Array.isArray(flow.order)) continue;
      if (flow.phase === 'turn' && !flow.finished.length) part.start ??= flow;
      if (flow.phase === 'turn' && flow.finished.length === room.sheets.size) part.end = flow;
      if (flow.phase === 'review') part.review = flow;
    }
    for (const [round,part] of missing) {
      const row = recoverRound(room,round,part);
      if (row) complete.set(round,row);
    }
  }
  if (!complete.size) return;
  const reviews=new Map();
  let opening;
  for (const {flow,type} of room.undo||[]) {
    if (type!=='advance' || !flow?.guided) continue;
    if (flow.phase==='review') reviews.set(flow.round,flow);
    if (flow.phase==='talk' && flow.round===1 && !flow.game?.opening) opening=flow;
  }
  reviews.set(room.round,room);
  const result=[];
  for (const row of [...complete.values()].sort((a,b)=>a.round-b.round)) {
    result.push(publicRound(room,row,reviews.get(row.round),opening,result.at(-1)));
  }
  return result;
}

module.exports = {begin, birth, depart, lockRoutes, note, finish, view};
