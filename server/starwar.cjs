'use strict';

const { randomInt } = require('node:crypto');
const { ITEMS, coord, neighbors, square, carOptions, defaultStarRules, validStarRules } = require('../public/star-rules.js');
const review = require('./star-review.cjs');
const {record} = review;

const SIZE = 12, CELLS = SIZE * SIZE, ROUNDS = 4;
const SPECIAL = ['matrix', 'chase', 'spore', 'purge'];
const TURNS = {mine:'埋雷', claim:'占领', shop:'购买'};
const itemIds = Object.keys(ITEMS);
const inventory = count => Object.fromEntries(itemIds.map(id => [id, count(id)]));
const within = (i, n) => Number.isInteger(i) && i >= 0 && i < n;
const cell = i => within(i, CELLS);
const ordinary = mine => mine.kind === 'normal' || mine.kind === 'spore';
const eligible = s => s.seats.filter(seat => !s.people[seat].banned);
const covers = (s, i) => s.mines.filter(m => m.cells.includes(i));
const empty = (s, i) => cell(i) && !s.board[i];
const permutation = (s, order) => Array.isArray(order) && order.length === s.seats.length &&
  s.seats.every(seat => order.includes(seat));

function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), {status});
}

function around(i) {
  const cells = [];
  const x = i % SIZE, y = Math.floor(i / SIZE);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && within(x + dx, SIZE) && within(y + dy, SIZE))
        cells.push(i + dx + dy * SIZE);
    }
  }
  return cells;
}

function start(room) {
  check(room.phase === 'lobby', '本局已开始', 409);
  const seats = [...room.players.values()].map(p => p.seat).sort((a,b) => a - b);
  check(seats.length && seats.length <= 9, '需要 1 至 9 人入座');
  const {starRules:rules = defaultStarRules} = room;
  check(validStarRules(rules), '星际之战的开局设置无效');
  room.phase = 'starwar';
  room.round = 0;
  room.rounds = ROUNDS;
  room.game.star = {
    rules:{...rules}, seats, people:Object.fromEntries(seats.map(seat => [seat, {
      gold:rules.initialGold, ap:0, bag:inventory(() => 0), notes:[], banned:false
    }])),
    board:Array(CELLS).fill(0), mines:[], stock:inventory(id => ITEMS[id].stock),
    log:[], ranks:[], radar:null, lastOrder:[], replay:review.start()
  };
  nextRound(room);
}

function clearMove(s) {
  s.path = [];
  s.firstSafe = false;
  s.scan = null;
  s.pending = null;
  s.carPath = [];
  s.carLeft = 0;
}

function nextRound(room) {
  const s = room.game.star;
  const {initialGold, actionPoints} = s.rules ?? defaultStarRules;
  room.round++;
  Object.assign(s, {stage:'free', next:'', controller:0, current:0, order:[], finished:[],
    bidRound:1, winnerBid:0, blast:[]});
  clearMove(s);
  for (const p of Object.values(s.people)) {
    p.ap += actionPoints;
    p.carsUsed = 0;
    p.bid = null;
  }
  if (s.replay) s.replay.round = room.round;
  if (room.round === 1) record(s, 'start', `星际之战开局 · ${s.seats.length} 位代表进入星域，每人初始 ${initialGold} 金币`);
  record(s, 'round', `第 ${room.round} 轮 · 自由交流，每人获得 ${actionPoints} 行动点和 1 枚普通地雷`);
}

// Ties follow a rotating first seat among all seated players, even with gaps.
function resolveBids(room) {
  const s = room.game.star;
  const priority = (room.round - 1) % s.seats.length;
  const ordered = s.seats.slice(priority).concat(s.seats.slice(0, priority));
  const bidders = ordered.filter(seat => !s.people[seat].banned);
  if (bidders.some(seat => s.people[seat].bid === null)) return;
  if (bidders.length) {
    const winner = bidders.sort((a,b) => s.people[b].bid - s.people[a].bid)[0];
    const p = s.people[winner];
    if (p.gold < p.bid) {
      p.banned = true;
      record(s, 'ban', `${winner} 号无法支付最高出价，本局失去竞拍资格`, winner);
      for (const player of Object.values(s.people)) player.bid = null;
      if (bidders.length > 1) {
        s.bidRound++;
        record(s, 'bid', `控制权重新竞拍 · 第 ${s.bidRound} 次出价`);
        return;
      }
    } else {
      s.controller = winner;
      s.winnerBid = p.bid;
      p.gold -= p.bid;
      p.notes.push(`第 ${room.round} 轮竞得控制权 · −${p.bid} 金币`);
      record(s, 'control', `${winner} 号以 ${p.bid} 金币获得本轮控制权`, winner, {amount:p.bid});
    }
  }
  if (!s.controller) record(s, 'control', '无人具备竞拍资格，本轮按座号行动');
  arrange(s, 'mine');
}

function arrange(s, stage) {
  s.stage = 'order';
  s.next = stage;
  s.current = s.controller;
  s.order = [];
  s.finished = [];
  if (!s.controller) beginTurns(s, s.seats);
  else record(s, 'arrange', `${s.controller} 号安排${TURNS[stage]}顺序`, s.controller, {next:stage});
}

function beginTurns(s, order) {
  check(permutation(s, order), '请为每位玩家安排一次行动');
  s.order = order.slice();
  s.lastOrder = order.slice();
  s.stage = s.next;
  s.next = '';
  s.current = order[0];
  if (s.stage === 'mine') {
    // Only spores planted in the previous round can remain at this point.
    for (const m of s.mines.filter(m => m.kind === 'spore')) {
      m.kind = 'normal';
      for (const i of around(m.cells[0])) {
        if (empty(s, i)) s.mines.push({owner:m.owner, kind:'normal', cells:[i]});
      }
      s.people[m.owner].notes.push(`${coord(m.cells[0])} 的孢子地雷已扩散`);
    }
  }
  record(s, 'order', `${TURNS[s.stage]}顺序 · ${order.join(' → ')}`, s.controller, {order});
}

function finishTurn(room) {
  const s = room.game.star;
  s.radar = null;
  clearMove(s);
  // With a larger grant the map may fill before round four. Only check
  // the settled board, after any mine damage and path rollback have run.
  if (s.stage === 'claim' && !s.board.includes(0)) {
    s.current = 0;
    s.finished = s.order.slice();
    record(s, 'roundEnd', `第 ${room.round} 轮 · 星图已占满，直接结算`);
    return settle(room);
  }
  s.finished.push(s.current);
  s.current = s.order[s.finished.length] || 0;
  if (s.current) return;
  if (s.stage === 'mine') {
    s.stage = 'discuss';
    record(s, 'discuss', '埋雷完成 · 自由交流');
  } else if (s.stage === 'claim' && room.round < ROUNDS) {
    arrange(s, 'shop');
  } else {
    record(s, 'roundEnd', `第 ${room.round} 轮结束`);
    if (room.round === ROUNDS) settle(room);
    else nextRound(room);
  }
}

function radar(s, p) {
  check(p.bag.radar, '没有可用的探测雷达');
  p.bag.radar--;
  s.radar = Array(CELLS).fill(0);
  for (const mine of s.mines) for (const i of mine.cells) s.radar[i]++;
  p.notes.push('已使用探测雷达，本次埋雷结束前可见雷数');
}

function plant(room, {cell:i, specials = []}) {
  const s = room.game.star, owner = s.current, p = s.people[owner];
  check(empty(s, i), '请选择一个未占领格埋入普通地雷');
  check(Array.isArray(specials) && specials.length <= ROUNDS - 1, '特殊地雷数量无效');
  const bag = {...p.bag};
  const placed = [{owner, kind:'normal', cells:[i]}];
  for (const spec of specials) {
    const {kind, cell:at, target} = spec || {};
    check(SPECIAL.includes(kind) && bag[kind] > 0, '没有对应的特殊地雷');
    check(cell(at), '请选择有效的埋雷位置');
    const cells = (kind === 'matrix' ? square(at) : [at]).filter(c => empty(s, c));
    check(cells.length, '地雷必须覆盖未占领格，矩阵不能超出地图');
    const mine = {owner, kind, cells};
    if (kind === 'chase') {
      check(cell(target) && s.board[target], '追击目标必须是已占领格');
      mine.target = target;
    }
    bag[kind]--;
    placed.push(mine);
  }
  p.bag = bag;
  s.mines.push(...placed);
  p.notes.push(`第 ${room.round} 轮埋雷 · ` + placed.map(m =>
    (m.kind === 'normal' ? '普通地雷' : ITEMS[m.kind].name) + ' ' + m.cells.map(coord).join('、') +
    (m.kind === 'chase' ? ' → ' + coord(m.target) : '')).join(' / '));
  record(s, 'mine', `${owner} 号完成埋雷`, owner);
  finishTurn(room);
}

function detonate(s, i, car) {
  // Resolve the whole hit stack first. Purges can remove nearby mines but
  // cannot suppress a simultaneous hit, including a partly overlapping matrix.
  const hits = covers(s, i);
  const cleared = new Set();
  const blast = new Set([i]);
  for (const mine of hits) {
    const p = s.people[mine.owner];
    p.gold += 10;
    p.notes.push(`${coord(i)} 地雷引爆 · +10 金币`);
    if (mine.kind === 'chase') blast.add(mine.target);
    if (mine.kind === 'purge') for (const c of around(i)) {
      cleared.add(c);
      blast.add(c);
    }
  }
  s.mines = s.mines.filter(m => !hits.includes(m) && !m.cells.some(c => cleared.has(c)));
  for (const c of blast) s.board[c] = 0;
  s.blast = [...blast];
  if (!car) for (const c of s.path) s.board[c] = 0;
  record(s, 'blast', `${s.current} 号${car ? '的冲锋车' : ''}在 ${coord(i)} 触雷，` +
    (car ? '冲锋车损毁' : '本轮占领全部撤回'), s.current, {cell:i, blast:s.blast, ...(car ? {car:true} : {})});
}

function available(s, path, i) {
  return empty(s, i) && !path.includes(i) && (!path.length || neighbors(path.at(-1)).includes(i));
}

function hasExit(s, path) {
  return neighbors(path.at(-1)).some(i => available(s, path, i));
}

function occupy(room, i, safe) {
  const s = room.game.star;
  // A private defuse decision must not erase the previous public blast.
  s.blast = [];
  if (!s.path.length) s.firstSafe = safe;
  s.board[i] = s.current;
  s.path.push(i);
  s.scan = null;
  record(s, 'claim', `${s.current} 号占领 ${coord(i)}`, s.current, {cell:i});
  if (!s.people[s.current].ap || !hasExit(s, s.path)) finishTurn(room);
}

function claim(room, p, i) {
  const s = room.game.star;
  check(p.ap > 0 && available(s, s.path, i), '请选择空格，后续需上下左右相连且不能回头');
  p.ap--;
  const hits = covers(s, i);
  if (!hits.length) return occupy(room, i, true);
  if (p.bag.defuse && hits.every(ordinary)) {
    s.pending = i;
    return;
  }
  detonate(s, i, false);
  finishTurn(room);
}

function defuse(room, p, use) {
  const s = room.game.star, i = s.pending;
  check(typeof use === 'boolean', '请选择是否使用排雷手');
  s.pending = null;
  if (use) {
    p.bag.defuse--;
    s.mines = s.mines.filter(m => !m.cells.includes(i));
    p.notes.push(`在 ${coord(i)} 使用排雷手`);
    occupy(room, i, false);
  } else {
    detonate(s, i, false);
    finishTurn(room);
  }
}

function canLens(s, seat) {
  return s.stage === 'claim' && s.current === seat && s.pending === null &&
    s.firstSafe && !s.scan && !!s.people[seat].bag.lens;
}

function lens(s, i) {
  check(canLens(s, s.current), '当前无法使用透视仪', 409);
  check(neighbors(s.path.at(-1)).includes(i), '请选择上下左右相邻格');
  s.scan = {cell:i, count:covers(s, i).length};
  record(s, 'lens', `${s.current} 号使用透视仪 · ${coord(i)} 有 ${s.scan.count} 枚地雷`, s.current, s.scan);
}

function sweep(s, p, {axis, line}) {
  check(!s.path.length && p.bag.robot, '仅能在占领前使用持有的扫雷机器人');
  check((axis === 'row' || axis === 'col') && within(line, SIZE), '请选择有效的行或列');
  const row = axis === 'row';
  p.bag.robot--;
  s.mines = s.mines.filter(m => !ordinary(m) ||
    (row ? Math.floor(m.cells[0] / SIZE) : m.cells[0] % SIZE) !== line);
  record(s, 'robot', `${s.current} 号清扫了${row ? '第 ' + (line + 1) + ' 行' : String.fromCharCode(65 + line) + ' 列'}的普通地雷`,
    s.current, {axis, line});
}

// Each car visits a cell at most once. A player can bank more points
// than the number of unclaimed cells left late in a high-AP game.
const carRange = (s, p) => Math.min(p.ap, s.board.filter(v => !v).length);

function drive(s, p, i) {
  check(!s.path.length && (s.carLeft || p.carsUsed < p.bag.car), '当前无法派遣冲锋车');
  check(carOptions(s.board, s.carPath).includes(i), '请选择相邻的未探空格，走入死路时可另选未探空格');
  if (!s.carLeft) s.carLeft = carRange(s, p);
  s.carLeft--;
  s.carPath.push(i);
  s.blast = [];
  if (covers(s, i).length) {
    detonate(s, i, true);
    p.bag.car--;
  } else {
    record(s, 'car', `${s.current} 号的冲锋车通过 ${coord(i)}`, s.current, {cell:i});
    if (s.carLeft) return;
    p.carsUsed++;
  }
  s.carPath = [];
  s.carLeft = 0;
}

function buy(room, p, item) {
  const s = room.game.star;
  if (item !== '') {
    check(itemIds.includes(item), '请选择有效道具');
    check(s.stock[item] > 0, '道具已售罄', 409);
    const {name, price} = ITEMS[item];
    check(p.gold >= price, '金币不足');
    p.gold -= price;
    s.stock[item]--;
    p.bag[item]++;
    p.notes.push(`第 ${room.round} 轮购买${name} · −${price} 金币`);
  }
  record(s, 'shop', `${s.current} 号离开商店`, s.current);
  finishTurn(room);
}

function statistics(s) {
  const seen = new Set();
  const rows = s.seats.map(seat => ({seat, land:0, largest:0, banned:s.people[seat].banned}));
  s.board.forEach((seat, i) => {
    if (!seat || seen.has(i)) return;
    const queue = [i];
    seen.add(i);
    for (const at of queue) {
      for (const c of neighbors(at)) {
        if (s.board[c] !== seat || seen.has(c)) continue;
        seen.add(c);
        queue.push(c);
      }
    }
    const row = rows.find(r => r.seat === seat);
    row.land += queue.length;
    row.largest = Math.max(row.largest, queue.length);
  });
  return rows;
}

function rankings(s) {
  const stats = statistics(s);
  const rows = stats.map(({seat, land, largest}) => {
    const ahead = stats.filter(r => r.largest > largest).length;
    const bonus = largest ? [3, 1][ahead] || 0 : 0;
    return {seat, land, largest, bonus, total:land + bonus, gold:s.people[seat].gold};
  }).sort((a,b) => b.total - a.total || b.gold - a.gold);
  rows.forEach((row, i) => {
    const last = rows[i - 1];
    row.rank = last && last.total === row.total && last.gold === row.gold ? last.rank : i + 1;
    row.points = 10 - row.rank;
  });
  return rows;
}

function settle(room) {
  const s = room.game.star;
  s.ranks = rankings(s);
  s.stage = room.phase = 'ended';
  const winners = s.ranks.filter(r => r.rank === 1).map(r => r.seat + ' 号');
  record(s, 'result', `终局 · ${winners.join('、')}获胜`);
}

// A missing player never needs to disclose their hand to the host.
function skip(room) {
  const s = room.game.star, p = s.people[s.current];
  switch (s.stage) {
    case 'bid':
      for (const seat of eligible(s)) s.people[seat].bid ??= 0;
      return resolveBids(room);
    case 'order': return beginTurns(s, s.seats);
    case 'mine': {
      const free = s.board.flatMap((owner, i) => owner ? [] : [i]);
      return plant(room, {cell:free[randomInt(free.length)]});
    }
    case 'claim':
      if (s.pending !== null) return defuse(room, p, false);
      while (s.carLeft) {
        const options = carOptions(s.board, s.carPath);
        drive(s, p, options[randomInt(options.length)]);
      }
      record(s, 'end', `${s.current} 号结束占领`, s.current);
      return finishTurn(room);
    case 'shop': return buy(room, p, '');
    default: check(false, '当前阶段不需要代行', 409);
  }
}

function act(room, me, data) {
  review.capture(room.game.star, () => applyAction(room, me, data));
}

function applyAction(room, me, data) {
  const s = room.game.star;
  check(room.phase === 'starwar' && s, '当前没有进行中的星际之战', 409);
  const {op} = data;
  if (op === 'advance' || op === 'skip') {
    check(me === 'host', '只有主持人可以推进流程', 403);
    if (op === 'skip') return skip(room);
    if (s.stage === 'discuss') return arrange(s, 'claim');
    check(s.stage === 'free', '当前阶段不能推进', 409);
    s.stage = 'bid';
    record(s, 'bid', '开始竞拍本轮控制权');
    return resolveBids(room);
  }

  const seat = room.players.get(me)?.seat, p = s.people[seat];
  check(p, '请以玩家身份操作', 403);
  if (s.stage === 'bid' && op === 'bid') {
    check(!p.banned, '本局已失去竞拍资格', 403);
    check(p.bid === null, '已提交过本次出价', 409);
    check(within(data.amount, 10000), '请出价 0 至 9999 的整数金币');
    p.bid = data.amount;
    return resolveBids(room);
  }
  check(s.current === seat, '还未轮到你行动', 403);
  if (s.stage === 'order' && op === 'order') return beginTurns(s, data.order);
  if (s.stage === 'mine') {
    if (op === 'radar') return radar(s, p);
    if (op === 'mine') return plant(room, data);
  }
  if (s.stage === 'claim') {
    if (s.pending !== null) {
      check(op === 'defuse', '请先决定是否使用排雷手', 409);
      return defuse(room, p, data.use);
    }
    check(!s.carLeft || op === 'car', '请先完成冲锋车探路', 409);
    switch (op) {
      case 'claim': return claim(room, p, data.cell);
      case 'lens': return lens(s, data.cell);
      case 'robot': return sweep(s, p, data);
      case 'car': return drive(s, p, data.cell);
      case 'end':
        record(s, 'end', `${seat} 号结束占领`, seat);
        return finishTurn(room);
    }
  }
  if (s.stage === 'shop' && op === 'buy') return buy(room, p, data.item);
  check(false, '当前阶段不能执行这个操作', 409);
}

function project(room, me) {
  const s = room.game.star;
  const {stage, next, controller, current, order, lastOrder = [], finished, board, path, log,
    bidRound, winnerBid, blast, scan, carPath, carLeft, ranks} = s;
  const bidders = eligible(s);
  const view = {
    stage, next, controller, current, order, lastOrder, finished, board, path, stats:statistics(s),
    log, eligible:bidders, submitted:bidders.filter(seat => s.people[seat].bid !== null),
    bidRound, winnerBid, blast, scan, carPath, carLeft, ranks, ...review.project(s)
  };
  const seat = room.players.get(me)?.seat, p = s.people[seat];
  if (p) {
    const {gold, ap, bag, notes, bid} = p;
    view.self = {
      gold, ap, bag, notes, bid, canLens:canLens(s, seat),
      carsLeft:bag.car - p.carsUsed - Number(seat === current && carLeft > 0),
      mines:s.mines.filter(m => m.owner === seat).map(({kind, cells, target}) =>
        kind === 'chase' ? {kind, cells, target} : {kind, cells}),
      radar:seat === current ? s.radar : null,
      stock:seat === current && stage === 'shop' ? s.stock : null,
      pending:seat === current ? s.pending : null
    };
  }
  return view;
}

function validMove(s) {
  const {path, carPath, carLeft, current, scan, pending, firstSafe} = s;
  if (!Array.isArray(path) || new Set(path).size !== path.length ||
      !path.every((i,k) => cell(i) && s.board[i] === current && (!k || neighbors(path[k-1]).includes(i))) ||
      !Array.isArray(carPath) || typeof firstSafe !== 'boolean' ||
      (firstSafe && !path.length) || !!carLeft !== !!carPath.length) return false;
  if (s.stage !== 'claim') return !path.length && carLeft === 0 && pending === null && scan === null;
  const p = s.people[current];
  if (!within(carLeft, p.ap + 1) || (!p.ap && pending === null)) return false;
  // A car never alters the board before its last step. Replay its prefixes
  // so a saved jump is allowed only when there was no adjacent move.
  if (carLeft && (path.length || pending !== null || p.carsUsed >= p.bag.car ||
      carLeft + carPath.length !== carRange(s, p) ||
      !carPath.every((i,k) => carOptions(s.board, carPath.slice(0,k)).includes(i) && !covers(s,i).length))) return false;
  if (pending !== null) {
    if (!p.bag.defuse || !available(s, path, pending)) return false;
    const hits = covers(s, pending);
    if (!hits.length || !hits.every(ordinary)) return false;
  }
  return scan === null || (firstSafe && p.bag.lens > 0 && neighbors(path.at(-1)).includes(scan?.cell) &&
    scan.count === covers(s, scan.cell).length);
}

// Saved undo frames have no room.players. Their own seat list must suffice.
function valid(room) {
  const s = room?.game?.star;
  if (!s || !within(room.round, ROUNDS + 1) || !room.round || room.rounds !== ROUNDS ||
      !['free','bid','order','mine','discuss','claim','shop','ended'].includes(s.stage) ||
      room.phase !== (s.stage === 'ended' ? 'ended' : 'starwar')) return false;
  const {seats, board, stage} = s;
  const rules = Object.hasOwn(s, 'rules') ? s.rules : defaultStarRules;
  if (!validStarRules(rules)) return false;
  if (!Array.isArray(seats) || !seats.length ||
      !seats.every((v,i) => within(v, 10) && v > (seats[i-1] || 0)) ||
      (room.players !== undefined && (!(room.players instanceof Map) ||
        !permutation(s, [...room.players.values()].map(p => p?.seat))))) return false;
  const values = (array, fn) => Array.isArray(array) && array.every(fn);
  const strings = array => values(array, v => typeof v === 'string');
  const counts = bag => itemIds.every(id => within(bag?.[id], ITEMS[id].stock + 1));
  if (board?.length !== CELLS || !values(board, v => v === 0 || seats.includes(v)) ||
      !strings(s.log) || !counts(s.stock) || !values(s.blast, cell) ||
      !within(s.bidRound, seats.length + 1) || !s.bidRound || !within(s.winnerBid, 10000) ||
      !(s.controller === 0 || seats.includes(s.controller))) return false;
  for (const seat of seats) {
    const p = s.people?.[seat];
    if (!p || !Number.isSafeInteger(p.gold) || p.gold < 0 || !within(p.ap, rules.actionPoints * room.round + 1) ||
        typeof p.banned !== 'boolean' || !(p.bid === null || within(p.bid, 10000)) ||
        !counts(p.bag) || !strings(p.notes) || !within(p.carsUsed, p.bag.car + 1)) return false;
  }
  if (!values(s.mines, m => m && seats.includes(m.owner) && (m.kind === 'normal' || SPECIAL.includes(m.kind)) &&
      values(m.cells, c => empty(s,c)) && (m.kind === 'matrix' ? within(m.cells.length - 1, 4) : m.cells.length === 1) &&
      (m.kind !== 'chase' || cell(m.target)))) return false;
  const ordered = !['free','bid','order'].includes(stage);
  if (Object.hasOwn(s, 'lastOrder') && (!Array.isArray(s.lastOrder) ||
      (s.lastOrder.length && !permutation(s, s.lastOrder)))) return false;
  if (!Array.isArray(s.order) || !Array.isArray(s.finished) || s.finished.length > s.order.length ||
      !s.finished.every((seat,i) => seat === s.order[i]) ||
      (ordered ? !permutation(s, s.order) : s.order.length) || (stage !== 'order' && s.next !== '')) return false;
  if (Object.hasOwn(TURNS, stage)) {
    if (!s.current || s.current !== s.order[s.finished.length]) return false;
  } else if (stage === 'order') {
    if (!s.controller || s.current !== s.controller || !Object.hasOwn(TURNS, s.next)) return false;
  } else if (s.current !== 0 || s.finished.length !== s.order.length) return false;
  if (room.round === ROUNDS && (stage === 'shop' || s.next === 'shop')) return false;
  if (!validMove(s)) return false;
  if (s.radar !== null && (stage !== 'mine' || s.radar?.length !== CELLS ||
      !values(s.radar, count => within(count, s.mines.length + 1)))) return false;
  if (!Array.isArray(s.ranks) || !review.valid(s, room.round)) return false;
  if (stage !== 'ended') return s.ranks.length === 0 && board.includes(0);
  return (room.round === ROUNDS || !board.includes(0)) && s.ranks.length === seats.length &&
    rankings(s).every((row,i) => Object.keys(row).every(k => row[k] === s.ranks[i]?.[k]));
}

module.exports = { start, act, project, valid };
