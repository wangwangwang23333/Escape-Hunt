'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {choose, remember} = require('../server/star-bots.cjs');
const {ITEMS, neighbors, square} = require('../public/star-rules.js');
const {start, project} = require('../server/starwar.cjs');

// Each decision sees only the same projection the seat would get on a phone.
function view(stage) {
  const players = new Map([[1, {seat:1}], [2, {seat:2}], [9, {seat:9}]]);
  const room = {phase:'lobby', players, game:{}};
  start(room);
  const s = project(room, 1);
  s.stage = stage;
  s.board[0] = s.board[1] = 1;
  s.board[20] = s.board[21] = s.board[22] = 2;
  Object.assign(s.stats[1], {land:3, largest:3});
  return s;
}

test('人机按可用金币竞拍，各阶段独立排完整顺位，优先购买和保留资金', () => {
  const s = view('bid');
  assert.ok(choose(s, 1, 1).amount <= s.self.gold - 40);
  s.self.gold = 4;
  assert.equal(choose(s, 1, 2).amount, 0);
  assert.ok(choose(s, 1, 4).amount <= s.self.gold);
  s.stage = 'order';
  for (const next of ['mine','claim','shop']) {
    s.next = next;
    const {op, order} = choose(s, 1, 1);
    assert.equal(op, 'order');
    assert.deepEqual([...order].sort(), [1,2,9]);
    assert.equal(next === 'mine' ? order.at(-1) : order[0], 1);
  }
});

test('人机可购买全部九种道具，缺货或资金不足会离店', () => {
  const s = view('shop');
  for (const [item, {price}] of Object.entries(ITEMS)) {
    s.self.stock = {[item]:1};
    s.self.gold = price;
    assert.deepEqual(choose(s, 1, 1), {op:'buy', item});
    s.self.gold--;
    assert.equal(choose(s, 1, 1).item, '');
    s.self.gold++;
    s.self.stock[item] = 0;
    assert.equal(choose(s, 1, 1).item, '');
  }
});

test('人机使用雷达后再布雷，可投放四种特殊地雷，追击选择对手领地', () => {
  const s = view('mine');
  s.self.bag.radar = 1;
  assert.deepEqual(choose(s, 1, 2), {op:'radar'});
  s.self.bag.radar = 0;
  s.self.radar = Array(144).fill(0);
  s.self.radar[2] = 3;
  for (const kind of ['matrix','chase','spore','purge']) {
    s.self.bag[kind] = 1;
    const action = choose(s, 1, 2);
    assert.equal(action.op, 'mine');
    assert.equal(s.board[action.cell], 0);
    assert.deepEqual(remember(undefined, s, action), {danger:[2], safe:[]});
    const [special] = action.specials;
    assert.equal(special.kind, kind);
    if (kind === 'matrix') assert.ok(square(special.cell).some(i => !s.board[i]));
    else assert.equal(s.board[special.cell], 0);
    if (kind === 'chase') assert.equal(s.board[special.target], 2);
    s.self.bag[kind] = 0;
  }
});

test('人机优先连片，避开已知雷区，利用探路记录、透视、排雷和扫雷，末轮用完行动点', () => {
  const s = view('claim');
  const first = choose(s, 1, 2);
  assert.equal(first.op, 'claim');
  assert.ok([2,12,13].includes(first.cell));
  s.self.mines = [{kind:'normal', cells:[2]}];
  assert.notEqual(choose(s, 1, 2, {danger:[13], safe:[]}).cell, 2);
  s.self.bag.robot = 1;
  const sweep = choose(s, 1, 2);
  assert.equal(sweep.op, 'robot');
  assert.ok(['row','col'].includes(sweep.axis) && sweep.line >= 0 && sweep.line <= 11);
  const swept = remember(undefined, s, sweep);
  assert.equal(swept.swept.length, 12);
  assert.deepEqual(swept.safe, []);
  s.self.bag.robot = 0;
  s.self.carsLeft = 1;
  const car = choose(s, 1, 2);
  assert.equal(car.op, 'car');
  const memory = remember(undefined, s, car);
  s.carLeft = 3;
  s.carPath = [car.cell];
  s.self.carsLeft = 0;
  assert.ok(neighbors(car.cell).includes(choose(s, 1, 2, memory).cell));
  s.carLeft = 0;
  s.carPath = [];
  assert.deepEqual(choose(s, 1, 2, memory), {op:'claim', cell:car.cell});
  s.path = [12,24,36,48];
  for (const i of s.path) s.board[i] = 1;
  assert.equal(choose(s, 1, 2).op, 'end');
  assert.equal(choose(s, 1, 4).op, 'claim');
  s.self.canLens = true;
  const scan = choose(s, 1, 4);
  assert.equal(scan.op, 'lens');
  s.self.canLens = false;
  s.scan = {cell:scan.cell, count:1};
  assert.notEqual(choose(s, 1, 4).cell, scan.cell);
  s.scan.count = 0;
  assert.deepEqual(choose(s, 1, 4), {op:'claim', cell:scan.cell});
  s.self.pending = 0;
  assert.deepEqual(choose(s, 1, 4), {op:'defuse', use:true});
});
