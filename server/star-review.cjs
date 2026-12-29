'use strict';

const {randomBytes} = require('node:crypto');
const {coord, around, ordinary, swept} = require('../public/star-rules.js');

// A tape line parallels one existing public log line. Keeping the numeric
// deltas in a string avoids cloning hundreds of objects per undo checkpoint.
// No private bids, hands, hidden mines or board snapshots go into the tape.
function start() {
  return {round:1, tape:'', from:0};
}

function record(s, type, text, seat = 0, details) {
  s.log.push(text);
  if (!s.replay) return; // Pre-replay games have no verifiable starting board.
  const {round} = s.replay;
  const row = [randomBytes(9).toString('base64url'), round, type, s.stage, seat];
  if (details) row.push(details);
  s.replay.tape += (s.replay.tape ? '\n' : '') + JSON.stringify(row);
  return row[0];
}

function recordMines(s, seat, placed) {
  const id = record(s, 'mine', `${seat} 号完成埋雷`, seat);
  if (!id) return;
  // Keep these snapshots off the public tape. Live mines can disappear or
  // change kind (spore expansion) before this match reaches the review.
  const placements = s.replay.placements ??= {};
  placements[id] = placed.map(({kind, cells, target}) =>
    kind === 'chase' ? {kind, cells:cells.slice(), target} : {kind, cells:cells.slice()});
}

// Batch boundaries follow actual actions. Versions can change on a notebook
// edit, a private radar check, or an undo without creating a public event.
function capture(s, apply) {
  const replay = s?.replay;
  const before = replay?.tape.length;
  apply();
  if (replay && before !== replay.tape.length) replay.from = before + 1;
}

function decode(line, text) {
  const [id, round, type, stage, seat, details] = JSON.parse(line);
  return {id, round, type, stage, seat, text, ...details};
}

function latest(s) {
  const lines = s.replay.tape.slice(s.replay.from).split('\n');
  const batch = lines.map((line, i) => decode(line, s.log.at(i - lines.length)));
  const last = batch.at(-1);
  // A last-step blast can also close a round or an entire match.
  const effect = batch.find(e => e.type === 'blast') ||
    batch.find(e => ['claim','control','ban','car','shop','mine'].includes(e.type));
  if (effect && effect !== last) {
    last.effect = effect.type;
    last.effectId = effect.id;
    if (effect.type === 'blast') {
      last.cell = effect.cell;
      last.blast = effect.blast;
    }
  }
  return last;
}

const stages = {
  start:'free', round:'free', bid:'bid', ban:'bid', control:'bid', arrange:'order',
  order:['mine','claim','shop'], mine:'mine', discuss:'discuss', claim:'claim',
  blast:'claim', car:'claim', lens:'claim', robot:'claim', end:'claim', shop:'shop',
  roundEnd:['claim','shop'], result:'ended'
};
const index = (n, limit) => Number.isInteger(n) && n >= 0 && n < limit;
const cell = n => index(n, 144);
function validPlacements(mines) {
  if (!Array.isArray(mines) || !mines.length || mines.length > 4) return false;
  for (const [i, mine] of mines.entries()) {
    if (!mine || Object.keys(mine).length !== (mine.kind === 'chase' ? 3 : 2)) return false;
    const {kind, cells, target} = mine;
    if (i === 0 ? kind !== 'normal' : !['matrix','chase','spore','purge'].includes(kind)) return false;
    if (!Array.isArray(cells) || !cells.length || cells.length > (kind === 'matrix' ? 4 : 1) ||
        !Array.from(cells).every(cell) || new Set(cells).size !== cells.length) return false;
    if (kind === 'chase' && (!cell(target) || target === cells[0])) return false;
    if (kind === 'matrix') {
      const columns = cells.map(c => c % 12);
      if (Math.max(...columns) - Math.min(...columns) > 1 ||
          Math.floor(Math.max(...cells) / 12) - Math.floor(Math.min(...cells) / 12) > 1) return false;
    }
  }
  return true;
}

// Older saves have a server-generated planting receipt in the seat's log.
// Decode only that exact format. No receipt text or notebook data is exported.
const oldKinds = new Map([['普通地雷','normal'],['矩阵地雷','matrix'],['追击地雷','chase'],
  ['孢子地雷','spore'],['净化地雷','purge']]);
const locations = new Map(Array.from({length:144}, (_,i) => [coord(i), i]));
function legacyPlacements(notes, round) {
  if (!Array.isArray(notes)) return [];
  const prefix = `第 ${round} 轮埋雷 · `;
  const lines = notes.filter(line => typeof line === 'string' && line.startsWith(prefix));
  if (lines.length !== 1) return [];
  const mines = [];
  for (const part of lines[0].slice(prefix.length).split(' / ')) {
    const [name, coords, arrow, target, ...extra] = part.split(' ');
    const kind = oldKinds.get(name);
    if (!kind || !coords || extra.length) return [];
    const cells = coords.split('、').map(c => locations.get(c));
    if (kind === 'chase') {
      if (arrow !== '→') return [];
      mines.push({kind, cells, target:locations.get(target)});
    } else {
      if (arrow !== undefined) return [];
      mines.push({kind, cells});
    }
  }
  return validPlacements(mines) ? mines : [];
}

function payload(type, data, seat, seats) {
  const keys = data && Object.keys(data).length;
  switch (type) {
    case 'control': return seat ? keys === 1 && index(data.amount, 10000) : data === undefined;
    case 'arrange': return keys === 1 && stages.order.includes(data.next);
    case 'order': return keys === 1 && Array.isArray(data.order) && data.order.length === seats.length &&
      seats.every(n => data.order.includes(n));
    case 'claim': case 'car': return keys === 1 && cell(data.cell);
    case 'lens': return keys === 2 && cell(data.cell) && index(data.count, 144);
    case 'robot': return keys === 2 && ['row','col'].includes(data.axis) && index(data.line, 12);
    case 'blast': return (keys === 2 || (keys === 3 && data.car === true)) && cell(data.cell) &&
      Array.isArray(data.blast) && data.blast[0] === data.cell && data.blast.every(cell);
    default: return data === undefined;
  }
}

// Old games retain their plain text logs. Only a complete structured tape
// can drive a public replay; in particular, reject unexpected private fields.
function valid(s, round) {
  if (!Object.hasOwn(s, 'replay')) return true;
  const r = s.replay;
  if (!r || r.round !== round || typeof r.tape !== 'string' || !index(r.from, r.tape.length) ||
      (r.from && r.tape[r.from-1] !== '\n')) return false;
  const lines = r.tape.split('\n');
  if (lines.length !== s.log.length || lines.length < 2) return false;
  const {placements = {}} = r;
  if (!placements || typeof placements !== 'object' || Array.isArray(placements)) return false;
  try {
    let turn = 0, last, planted = 0;
    for (let i = 0; i < lines.length; i++) {
      const row = JSON.parse(lines[i]);
      if (!Array.isArray(row) || (row.length !== 5 && row.length !== 6)) return false;
      const [id, n, type, stage, seat, data] = row;
      const expected = stages[type];
      if (type === 'round') turn++;
      if (typeof type !== 'string' || !Object.hasOwn(stages, type) ||
          typeof id !== 'string' || id.length !== 12 || n !== (i ? turn : 1) ||
          (i === 0) !== (type === 'start') || (Array.isArray(expected) ? !expected.includes(stage) : expected !== stage) ||
          !(seat ? s.seats.includes(seat) : seat === 0 && ['start','round','bid','control','order','discuss','roundEnd','result'].includes(type)) ||
          !payload(type, data, seat, s.seats)) return false;
      if (Object.hasOwn(placements, id)) {
        if (type !== 'mine' || !validPlacements(placements[id])) return false;
        planted++;
      }
      last = type;
    }
    return planted === Object.keys(placements).length && turn === round && (last === 'result') === (s.stage === 'ended');
  } catch {
    return false;
  }
}

function totals({seat, land, largest}) {
  return {seat, land, largest, claims:0, streak:0, hits:0, losses:0, controls:0, probes:0,
    scans:0, sweeps:0, rounds:0, border:0, lastRound:0};
}

// Each badge goes to one still-unrecognized player. The captions report the
// player's own numbers so a tie or a second specialty never implies a record.
function honors(stats, ranks, finalIndex) {
  const awards = new Map();
  function award(p, title, text, index) {
    awards.set(p.seat, {...p.stats, title, text, index});
  }
  const winner = ranks[0];
  if (winner.land && ranks[1]?.rank !== 1) {
    award(stats.get(winner.seat), '星域之主',
      winner.bonus ? `守住 ${winner.land} 格，连片加 ${winner.bonus} 格，以 ${winner.total} 格夺冠。` :
        `守住 ${winner.land} 格，拿下本局第一。`, finalIndex);
  }
  const badges = [
    ['probes','探路先锋', n => `冲锋车累计探路 ${n} 步。`],
    ['controls','舰队指挥官', n => `共 ${n} 轮获得控制权，安排行动顺序。`],
    ['scans','深空侦察员', n => `用透视仪公开探查雷数 ${n} 次。`],
    ['sweeps','航线清障员', n => `派出扫雷机器人 ${n} 次，清扫指定行列。`],
    ['streak','长驱直入', n => `单轮连续占领 ${n} 格。`],
    ['largest','连片高手', n => `终局最大连片达到 ${n} 格。`],
    ['claims','星际开拓者', n => `本局累计成功占领 ${n} 格。`],
    ['rounds','持续远征', n => `在 ${n} 个不同轮次成功占领过领地。`],
    ['lastRound','末轮冲刺', n => `在最后一轮累计占领 ${n} 格。`],
    ['border','边境守卫', n => `在星图最外圈守住 ${n} 格领地。`],
    ['hits','险地探索者', n => `占领途中共 ${n} 次触雷。`],
    ['losses','前线见证者', n => `先后有 ${n} 格领地在爆炸中失守。`]
  ];
  for (const [key, title, summary] of badges) {
    const player = [...stats.values()].filter(p => !awards.has(p.seat) && p.stats[key])
      .sort((a,b) => b.stats[key] - a.stats[key])[0];
    if (player) award(player, title, summary(player.stats[key]), player.at[key] ?? finalIndex);
  }
  for (const p of stats.values()) {
    if (awards.has(p.seat)) continue;
    const {claims, land, hits} = p.stats;
    if (claims) award(p, '领地开拓者', `累计占领 ${claims} 格，终局保有 ${land} 格。`, p.at.claims);
    else if (hits) award(p, '险地探索者', `占领途中共 ${hits} 次触雷。`, p.at.hits);
    else award(p, '联盟代表', `完成 ${p.mines} 轮布防，终局保有 ${land} 格。`, p.at.mine ?? finalIndex);
  }
  return [...stats.keys()].map(seat => awards.get(seat));
}

// Only finalized reviews build these frames. Never mutate a prior frame or
// infer a missing placement from whichever mines happened to survive.
function mineFrame(mines, event, board) {
  if (mines === null) return null;
  const {type, seat, stage, cell, placements} = event;
  if (type === 'mine') {
    if (!placements.length) return null;
    return mines.concat(placements.map(m => ({owner:seat, ...m})));
  }
  if (type === 'order' && stage === 'mine') {
    const spores = mines.filter(m => m.kind === 'spore');
    if (!spores.length) return mines;
    const spread = spores.flatMap(m => around(m.cells[0]).filter(i => !board[i])
      .map(i => ({owner:m.owner, kind:'normal', cells:[i]})));
    return mines.map(m => m.kind === 'spore' ? {...m,kind:'normal'} : m).concat(spread);
  }
  let removed;
  if (type === 'robot') {
    removed = mines.filter(m => swept(m, event.axis, event.line));
  } else if (type === 'claim' || type === 'blast') {
    const hits = mines.filter(m => m.cells.includes(cell));
    if (type === 'claim') {
      // A successful claim on a mined cell can only follow a defuse.
      if (!hits.every(ordinary)) return null;
      removed = hits;
    } else {
      if (!hits.length) return null;
      event.detonated = hits;
      mines = mines.filter(m => !hits.includes(m));
      // Resolve the entire triggered stack before clearing neighbors. A
      // pursuit target belongs to the blast, not to the purge area.
      if (!hits.some(m => m.kind === 'purge')) return mines;
      const cleared = around(cell);
      removed = mines.filter(m => m.cells.some(i => cleared.includes(i)));
    }
  }
  if (!removed?.length) return mines;
  event.removed = removed;
  return mines.filter(m => !removed.includes(m));
}

function expand(s) {
  const board = Array(144).fill(0);
  let mines = [];
  const stats = new Map(s.seats.map(seat => [seat, {
    seat, stats:totals(s.ranks.find(row => row.seat === seat)), at:{}, path:[], mines:0
  }]));
  const events = s.replay.tape.split('\n').map((line, index) => {
    const event = decode(line, s.log[index]);
    const {type, seat, cell} = event;
    const player = stats.get(seat);
    function increment(p, key) {
      p.stats[key]++;
      p.at[key] = index;
    }
    if (type === 'round') for (const p of stats.values()) p.path = [];
    if (type === 'mine') {
      player.mines++;
      player.at.mine = index;
      event.placements = s.replay.placements?.[event.id] ?? legacyPlacements(s.people[seat].notes, event.round);
    }
    mines = mineFrame(mines, event, board);
    event.mines = mines;
    if (type === 'control' && seat) increment(player, 'controls');
    if (type === 'car' || event.car) increment(player, 'probes');
    if (type === 'lens') increment(player, 'scans');
    if (type === 'robot') increment(player, 'sweeps');
    if (type === 'claim') {
      board[cell] = seat;
      increment(player, 'claims');
      if (!player.path.length) increment(player, 'rounds');
      if (event.round === s.replay.round) increment(player, 'lastRound');
      player.path.push(cell);
      // The final holding is complete by its last successful placement.
      if (s.board[cell] === seat) player.at.largest = index;
      if (player.path.length > player.stats.streak) {
        player.stats.streak = player.path.length;
        player.at.streak = index;
      }
    }
    if (type === 'blast') {
      if (!event.car) increment(player, 'hits');
      // Purification, pursuit and rollback may overlap. Count each loss once.
      const lost = event.car ? event.blast : event.blast.concat(player.path);
      for (const i of lost) {
        if (board[i]) increment(stats.get(board[i]), 'losses');
        board[i] = 0;
      }
    }
    if (type === 'result') event.ranks = s.ranks;
    event.board = board.slice();
    return event;
  });
  board.forEach((seat, i) => {
    if (seat && (i < 12 || i >= 132 || i % 12 === 0 || i % 12 === 11)) stats.get(seat).stats.border++;
  });
  return {events, achievements:honors(stats, s.ranks, events.length - 1)};
}

// Once finalized, all audience members receive the same public frames.
const reviews = new WeakMap();
function project(s) {
  if (!s.replay) return {event:null};
  const view = {event:latest(s)};
  if (s.stage === 'ended') {
    if (!reviews.has(s)) reviews.set(s, expand(s));
    view.review = reviews.get(s);
  }
  return view;
}

module.exports = {start, record, recordMines, capture, project, valid};
