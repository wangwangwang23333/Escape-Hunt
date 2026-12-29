'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../server/starwar.cjs');

function game(snapshots = new Map()) {
  const players = new Map([['p1',{seat:1}],['p4',{seat:4}]]);
  const room = {phase:'lobby', players, game:{}};
  engine.start(room);
  const act = (me, op, data) => {
    engine.act(room, me, {op, ...data});
    const s = room.game.star;
    snapshots.set(s.log.length - 1, structuredClone(s.mines));
  };
  function until(stage, round) {
    const s = room.game.star;
    for (let i=0; s.stage !== stage || room.round !== round; i++) {
      assert.ok(i < 100);
      act('host', ['free','discuss'].includes(s.stage) ? 'advance' : 'skip');
    }
  }
  until('mine', 1);
  act('p1', 'mine', {cell:143});
  act('p4', 'mine', {cell:143});
  until('claim', 1);
  act('p1', 'claim', {cell:0});
  act('p1', 'end');
  act('p4', 'claim', {cell:143});
  until('shop', 1);
  act('p1', 'buy', {item:'matrix'});
  act('p4', 'buy', {item:'chase'});
  until('mine', 2);
  return {room, act, until};
}

function finish({room, act, until}) {
  act('p1', 'mine', {cell:1,specials:[{kind:'matrix',cell:0}]});
  act('p4', 'mine', {cell:13,specials:[{kind:'chase',cell:9,target:0}]});
  until('claim', 2);
  act('p1', 'claim', {cell:1});
  act('p4', 'claim', {cell:9});
  until('shop', 2);
  act('p1', 'buy', {item:'spore'});
  act('p4', 'buy', {item:'purge'});
  until('mine', 3);
  act('p1', 'mine', {cell:0,specials:[{kind:'spore',cell:11}]});
  act('p4', 'mine', {cell:55,specials:[{kind:'purge',cell:5}]});
  until('claim', 3);
  act('p1', 'claim', {cell:10});
  until('ended', 4);
  assert.ok(engine.valid(room));
  return room;
}

const events = room => engine.project(room,null).review.events.filter(e => e.type === 'mine');

test('埋雷只在终局回放按轮次、座位公开，保留已引爆、部分覆盖及扩散前的原始雷种', () => {
  const room = finish(game());
  const s = room.game.star;
  assert.ok(!s.mines.some(m => ['spore','matrix','chase'].includes(m.kind)));
  for (const p of Object.values(s.people)) p.notes = [];
  const mines = events(room);
  assert.deepEqual(mines.map(e => [e.round,e.seat]), [[1,1],[1,4],[2,1],[2,4],[3,1],[3,4],[4,1],[4,4]]);
  assert.deepEqual(mines[0].placements, [{kind:'normal',cells:[143]}]);
  assert.deepEqual(mines[1].placements, mines[0].placements);
  assert.deepEqual(mines[2].placements, [{kind:'normal',cells:[1]},{kind:'matrix',cells:[1,12,13]}]);
  assert.deepEqual(mines[3].placements, [{kind:'normal',cells:[13]},{kind:'chase',cells:[9],target:0}]);
  assert.deepEqual(mines[4].placements[1], {kind:'spore',cells:[11]});
  assert.deepEqual(mines[5].placements[1], {kind:'purge',cells:[5]});
  assert.equal(mines[6].placements.length, 1);
  const review = engine.project(room,null).review;
  assert.ok(review.events.every(e => e.type === 'mine' || !('placements' in e)));
  for (const me of ['host','p1','p4']) assert.deepEqual(engine.project(room,me).review, review);
});

test('旧档和中途升级逐次匹配系统回执，残缺、歧义或夹带私密内容时不猜测', () => {
  const match = game();
  delete match.room.game.star.replay.placements;
  const room = finish(match);
  const expected = events(room);
  assert.deepEqual(expected[0].placements, [{kind:'normal',cells:[143]}]);
  const old = structuredClone(room);
  delete old.game.star.replay.placements;
  old.game.star.people[4].notes.push('额外的私密内容');
  assert.ok(engine.valid(old));
  assert.deepEqual(events(old), expected);
  assert.ok(!JSON.stringify(engine.project(old,null)).includes('额外的私密内容'));
  for (const data of [[],['普通地雷 A0'],['普通地雷 B1 / 追击地雷 C1 → A1 私密'],
    ['普通地雷 A1','普通地雷 B1'],['普通地雷 A1 / 矩阵地雷 A1、L12']]) {
    const broken = structuredClone(old);
    const p = broken.game.star.people[1];
    p.notes = p.notes.filter(n => !n.startsWith('第 2 轮埋雷 · ')).concat(data.map(line => '第 2 轮埋雷 · ' + line));
    assert.deepEqual(events(broken)[2].placements, []);
    assert.deepEqual(events(broken)[3].placements, expected[3].placements);
    const frames = engine.project(broken,null).review.events;
    const gap = frames.indexOf(events(broken)[2]);
    assert.ok(frames.slice(0,gap).every(e => Array.isArray(e.mines)));
    assert.ok(frames.slice(gap).every(e => e.mines === null && !e.detonated && !e.removed));
  }
});

test('局中公开事件和历史分支不泄露布防，拒绝混入额外字段、越界坐标和孤立快照', () => {
  const {room,act} = game();
  const checkpoint = structuredClone(room);
  act('p1','mine',{cell:1,specials:[{kind:'matrix',cell:0}]});
  for (const me of [null,'host','p1','p4']) {
    const view = engine.project(room,me);
    assert.equal(view.event.type,'mine');
    assert.ok(!view.review && !('placements' in view.event) && !('mines' in view.event));
    if (me !== 'p1') assert.doesNotMatch(JSON.stringify(view), /placements|matrix.*cells|矩阵地雷/);
  }
  const id = engine.project(room,null).event.id;
  assert.ok(!Object.hasOwn(checkpoint.game.star.replay.placements,id));
  for (const patch of [{cells:[144]},{cells:[1,1]},{target:8},{kind:'radar'},{notes:'private'}]) {
    const broken = structuredClone(room);
    Object.assign(broken.game.star.replay.placements[id][1], patch);
    assert.equal(engine.valid(broken), false);
  }
  checkpoint.game.star.replay.placements[id] = room.game.star.replay.placements[id];
  assert.equal(engine.valid(checkpoint), false);
});

function checkFrames(room, snapshots) {
  const frames = engine.project(room,null).review.events;
  assert.deepEqual(frames[0].mines, []);
  for (const [i, mines] of snapshots) assert.deepEqual(frames[i].mines, mines, frames[i].text);
  assert.deepEqual(frames.at(-1).mines, room.game.star.mines);
  return frames;
}

test('逐步回放与引擎雷场一致，保留跨轮雷、同格多主及孢子扩散前的旧帧', () => {
  const snapshots = new Map();
  const room = finish(game(snapshots));
  const frames = checkFrames(room, snapshots);
  const blasts = frames.filter(e => e.type === 'blast');
  assert.deepEqual(blasts[0].detonated.map(m => m.owner), [1,4]);
  assert.deepEqual(blasts[0].mines, []);
  assert.deepEqual(blasts[1].detonated.map(m => m.kind), ['normal','matrix']);
  assert.deepEqual(blasts[1].mines.map(m => m.cells), [[13],[9]]);
  assert.deepEqual(blasts[2].detonated, [{owner:4,kind:'chase',cells:[9],target:0}]);
  const i = frames.findIndex(e => e.type === 'order' && e.stage === 'mine' && e.round === 4);
  assert.ok(frames[i-1].mines.some(m => m.kind === 'spore'));
  assert.ok(!frames[i].mines.some(m => m.kind === 'spore'));
  assert.deepEqual(frames[i].mines.slice(-2), [22,23].map(c => ({owner:1,kind:'normal',cells:[c]})));
  assert.equal(frames[i].mines.length, frames[i-1].mines.length+2);
  assert.deepEqual(frames[i].mines[0], {owner:4,kind:'normal',cells:[13]});
});

test('冲锋车触发同格净化与普通雷，邻格追击与局部覆盖矩阵只清除，保留外围叠雷', () => {
  const snapshots = new Map();
  const {room,act,until} = game(snapshots);
  Object.assign(room.game.star.people[1].bag, {purge:1,car:1});
  act('p1','mine',{cell:27,specials:[{kind:'matrix',cell:40},{kind:'purge',cell:27}]});
  act('p4','mine',{cell:53,specials:[{kind:'chase',cell:14,target:0}]});
  until('claim', 2);
  act('p1','car',{cell:27});
  assert.ok(!('detonated' in engine.project(room,null).event));
  until('ended', 4);
  const e = checkFrames(room, snapshots).find(e => e.type === 'blast' && e.car);
  assert.deepEqual(e.detonated.map(m => m.kind), ['normal','purge']);
  assert.deepEqual(e.removed.map(m => m.kind), ['matrix','chase']);
  assert.equal(e.board[0], 1);
  assert.deepEqual(e.mines, [{owner:4,kind:'normal',cells:[53]}]);
});

test('机器人按行列清普通雷和孢子，排雷手随成功占领移除整组，特殊雷另算引爆', () => {
  const snapshots = new Map();
  const {room,act,until} = game(snapshots);
  Object.assign(room.game.star.people[1].bag, {robot:2,defuse:1,spore:1});
  room.game.star.people[4].bag.spore = 1;
  act('p1','mine',{cell:25,specials:[{kind:'matrix',cell:0},{kind:'spore',cell:1}]});
  act('p4','mine',{cell:12,specials:[{kind:'chase',cell:2,target:0},{kind:'spore',cell:25}]});
  until('claim', 2);
  act('p1','robot',{axis:'row',line:0});
  act('p1','robot',{axis:'col',line:0});
  act('p1','claim',{cell:25});
  act('p1','defuse',{use:true});
  assert.ok(!('removed' in engine.project(room,null).event));
  act('p1','claim',{cell:13});
  act('p4','claim',{cell:2});
  until('ended', 4);
  const frames = checkFrames(room, snapshots);
  const [row,col] = frames.filter(e => e.type === 'robot');
  assert.deepEqual(row.removed, [{owner:1,kind:'spore',cells:[1]}]);
  assert.deepEqual(col.removed, [{owner:4,kind:'normal',cells:[12]}]);
  const defuse = frames.find(e => e.type === 'claim' && e.cell === 25);
  assert.deepEqual(defuse.removed.map(m => m.kind), ['normal','spore']);
  assert.deepEqual(defuse.mines.map(m => m.kind), ['matrix','chase']);
  assert.ok(!defuse.detonated);
  assert.deepEqual(frames.find(e => e.type === 'blast' && e.cell === 2).mines, []);
});
