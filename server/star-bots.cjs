'use strict';

// Decisions receive exactly one player's projection, never the live room.
const { ITEMS, neighbors, square, carOptions } = require('../public/star-rules.js');
const preferences = ['lens', 'defuse', 'matrix', 'spore', 'car', 'chase', 'robot', 'radar', 'purge'];
const grid = Array.from({length:144}, (_, i) => i);
const adjacent = grid.map(neighbors);
const row = i => Math.floor(i / 12);
const col = i => i % 12;

function best(options, score) {
  let choice, highest = -Infinity;
  for (const option of options) {
    const value = score(option);
    if (value > highest) { choice = option; highest = value; }
  }
  return choice;
}

function bid(s, seat, round) {
  if (s.eligible.length === 1) return {op:'bid', amount:0};
  const {gold} = s.self;
  const mine = s.stats.find(p => p.seat === seat);
  const behind = Math.max(...s.stats.map(p => p.land)) - mine.land;
  // Keep a shopping budget. On the last round bids only compete with the
  // gold tie-break, so trailing players can afford more aggressive offers.
  const budget = round === 4 ? gold : Math.max(0, gold - (round === 1 ? 40 : 20));
  const fraction = (round === 4 ? 0.23 : 0.12) + Math.min(behind, 8) * 0.016 +
    (seat % 3) * 0.035 + Math.random() * 0.12;
  return {op:'bid', amount:Math.floor(budget * fraction)};
}

function arrange(s, seat) {
  const rivals = s.stats.filter(p => p.seat !== seat).map(p =>
    ({seat:p.seat, strength:p.land + p.largest + Math.random()}));
  const order = rivals.sort((a,b) => a.strength - b.strength).map(p => p.seat);
  if (s.next === 'mine') {
    // Place last so a radar can observe as many placements as possible.
    order.reverse();
    order.push(seat);
  } else {
    // Buy before scarce items run out. Occasionally let another player
    // test the minefield before claiming without protective equipment.
    const wait = s.next === 'claim' && !s.self.bag.defuse && !s.self.bag.car && seat % 3 === 0;
    order.splice(wait ? Math.floor(order.length / 2) : 0, 0, seat);
  }
  return {op:'order', order};
}

function plant(s, seat, round) {
  const {bag, radar, mines} = s.self;
  if (bag.radar && !radar) return {op:'radar'};
  const board = s.board;
  const empty = grid.filter(i => !board[i]);
  const known = new Set(mines.flatMap(m => m.cells));
  const strength = Object.fromEntries(s.stats.map(p => [p.seat, p.land + p.largest]));
  const pressure = i => adjacent[i].reduce((sum, n) => {
    const other = board[n];
    return sum + (!other ? 0 : other === seat ? -5 : 3 + strength[other] / 10);
  }, 0);
  const score = i => pressure(i) + adjacent[i].length + Math.random() * 7 -
    (known.has(i) || radar?.[i] ? 16 : 0);
  const cell = best(empty, score);
  known.add(cell);
  const specials = [];
  for (const kind of ['matrix','chase','spore','purge']) {
    for (let count = 0; count < bag[kind]; count++) {
      if (kind === 'matrix') {
        const area = i => square(i).filter(n => !board[n]);
        const at = best(grid.filter(i => area(i).length), i =>
          area(i).reduce((sum, n) => sum + score(n) + 4, 0));
        specials.push({kind, cell:at});
        for (const i of area(at)) known.add(i);
        continue;
      }
      const target = kind === 'chase' ? best(grid.filter(i => board[i] && board[i] !== seat),
        i => strength[board[i]] + 4 * adjacent[i].filter(n => board[n] === board[i]).length) : undefined;
      if (kind === 'chase' && target === undefined) break;
      const at = best(empty, i => {
        if (kind === 'purge') return score(i) + pressure(i);
        if (kind === 'spore' && round < 4) {
          const space = empty.filter(n => Math.abs(row(n) - row(i)) <= 1 && Math.abs(col(n) - col(i)) <= 1);
          return score(i) + 3 * space.length;
        }
        return score(i);
      });
      specials.push({kind, cell:at, ...(kind === 'chase' ? {target} : {})});
      known.add(at);
    }
  }
  return {op:'mine', cell, specials};
}

function claim(s, seat, round, memory) {
  const {board, path, scan, self} = s;
  if (self.pending !== null) return {op:'defuse', use:true};
  const danger = new Set([...memory.danger, ...self.mines.flatMap(m => m.cells)]);
  const safe = new Set(memory.safe);
  const swept = new Set(memory.swept);
  if (scan) (scan.count ? danger : safe).add(scan.cell);
  for (const i of safe) danger.delete(i);
  const driving = s.carLeft > 0 || (!path.length && self.carsLeft > 0);
  const options = driving ? carOptions(board, s.carPath) :
    (path.length ? adjacent[path.at(-1)] : grid).filter(i => !board[i]);
  if (!options.length) return {op:'end'};
  const links = i => adjacent[i].filter(n => board[n] === seat && !path.includes(n)).length;
  const space = i => adjacent[i].filter(n => !board[n] && !danger.has(n) && !s.carPath.includes(n));
  const score = i => {
    const exits = space(i);
    const connects = 7 * links(i) + 2 * Math.max(0, ...exits.map(links));
    // Sweeping removes ordinary mines only. It makes a route more
    // attractive, but it does not count as proof that a cell is safe.
    const checked = safe.has(i) ? (driving ? -20 : 32) : swept.has(i) ? 5 : 0;
    return connects + checked + exits.length + Math.random() * 3 - (danger.has(i) ? 60 : 0);
  };
  const cell = best(options, score);
  if (driving) return {op:'car', cell};
  if (!path.length && self.bag.robot) {
    const line = best([row, col], axis => grid.filter(i => axis(i) === axis(cell) && !board[i])
      .reduce((sum, i) => sum + 1 + links(i) + (danger.has(i) ? 2 : 0), 0));
    return {op:'robot', axis:line === row ? 'row' : 'col', line:line(cell)};
  }
  if (danger.has(cell) && (path.length || round < 4)) return {op:'end'};
  if (self.canLens && !safe.has(cell)) return {op:'lens', cell};
  // Protect a connected run when the next step is unverified. Saved action
  // points carry over, but there is no benefit to banking in round four.
  if (round < 4 && path.length >= 3 + seat % 3 && !self.bag.defuse && !safe.has(cell)) {
    return {op:'end'};
  }
  return {op:'claim', cell};
}

function buy(s, seat, round) {
  const {gold, bag, stock} = s.self;
  const options = preferences.filter(id => stock[id] && ITEMS[id].price <= gold &&
    (!bag[id] || id === 'defuse') && (id !== 'spore' || round < 3) &&
    (id !== 'chase' || s.stats.some(p => p.seat !== seat && p.land)));
  const preferred = preferences[(seat - 1 + (round - 1) * 4) % preferences.length];
  const item = best(options, id => {
    const reserve = gold - ITEMS[id].price < 10 && round < 3 ? 3 : 0;
    const defense = !bag.defuse && !bag.lens && ['defuse','car','lens'].includes(id) ? 2 : 0;
    return (id === preferred ? 6 : 0) + defense + Math.random() * 4 - reserve;
  });
  return {op:'buy', item:item || ''};
}

function choose(s, seat, round, memory = {safe:[], danger:[]}) {
  switch (s.stage) {
    case 'bid': return bid(s, seat, round);
    case 'order': return arrange(s, seat);
    case 'mine': return plant(s, seat, round);
    case 'claim': return claim(s, seat, round, memory);
    case 'shop': return buy(s, seat, round);
    default: throw Object.assign(new Error('当前没有人机操作'), {status:409});
  }
}

// A robot can remember the counts it saw on its own radar and the cells
// visited by its cars. A triggered cell has also been cleared of mines.
function remember(memory = {safe:[], danger:[]}, s, action) {
  if (s.self.radar) memory.danger = grid.filter(i => s.self.radar[i]);
  if (action.op === 'car' && !memory.safe.includes(action.cell)) memory.safe.push(action.cell);
  if (action.op === 'robot') {
    const axis = action.axis === 'row' ? row : col;
    memory.swept = grid.filter(i => axis(i) === action.line);
  }
  return memory.safe.length || memory.danger.length || memory.swept ? memory : null;
}

module.exports = {choose, remember};
