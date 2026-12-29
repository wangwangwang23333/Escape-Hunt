'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {act, project, valid} = require('../server/sports.cjs');
const {athletes} = require('../public/sport-rules.js');

const sequence = n => Array.from({length:n}, (_,i) => i+1);
const who = seat => typeof seat === 'number' ? 'player-' + seat : seat;
const view = (room, seat = 'host') => project(room, who(seat));
const sorted = a => [...a].sort((a,b) => a-b);
function play(room, seat, op, fields) {
  act(room, who(seat), {op, ...fields});
  room.version++;
  assert.ok(valid(room, room.players), op + ' 后的对局应当可以存档');
}

function start(n, options) {
  // Join out of order so that a test cannot accidentally use Map insertion order.
  const players = new Map(sequence(n).reverse().map(seat => [who(seat), {id:who(seat), seat}]));
  const room = {players, game:{}, phase:'lobby', version:10};
  play(room, 'host', 'start', options);
  return room;
}

// Arrange the cards before the first public choice. All drafting, selecting
// and scoring still go through the same commands as a live game.
function arrange(room, front, reserve = []) {
  const g = room.game.sport;
  const rest = sorted([...g.market, ...g.deck]).filter(id => !front.includes(id) && !reserve.includes(id));
  g.market = front.concat(rest.splice(0, g.market.length - front.length));
  g.deck = reserve.concat(rest);
  assert.ok(valid(room, room.players));
}

function draft(room) {
  const order = [];
  while (view(room).stage === 'draft') {
    const {current, market} = view(room);
    order.push(current);
    play(room, current, 'draft', {id:market[0]});
  }
  assert.equal(view(room).stage, 'pick');
  assert.equal(room.game.sport.openedAt, room.version);
  return order;
}

function lineUp(ids, reserve) {
  const room = start(ids.length);
  arrange(room, ids, reserve);
  draft(room);
  ids.forEach((id, i) => play(room, i+1, 'pick', {ids:[id]}));
  return room;
}

function choose(room, value) {
  play(room, view(room).current, 'choose', {value});
}
function reach(room, id) {
  // The starting player is random. In these setups the others can simply roll.
  for (let i=0; i<room.players.size && view(room).responding!==id; i++) choose(room, 'roll');
  assert.equal(view(room).responding, id);
}

test('五种卡池逐一核对可抽选手，非法人数、场数及卡池不能开赛', () => {
  for (const [pool, lo, hi] of [['all',1,86],['official',1,72],['first',1,36],['second',37,72],['mix',37,86]]) {
    const room = start(6,{pool});
    const {market,deck} = room.game.sport;
    assert.equal(view(room).pool, pool);
    assert.equal(market.length, 24);
    assert.deepEqual(sorted([...market,...deck]), sequence(hi).slice(lo-1));
    assert.ok(!('deck' in view(room)));
  }
  for (const count of [1,7]) assert.throws(() => start(count), {status:409});
  for (const options of [{rounds:3},{rounds:'4'},{pool:'unknown'},{pool:'__proto__'}]) {
    assert.throws(() => start(3,options), {status:400});
  }
});

test('双人局两批各八人按 ABBAABBA 轮抽，双将交替行动，包揽前二时金银都给同一人', () => {
  const room = start(2);
  arrange(room, [2,3,5,7]);
  const batch = [1,2,2,1,1,2,2,1];
  const seen = new Set();
  for (let i=0; i<2; i++) {
    const market = [...view(room).market];
    assert.equal(market.length, 8);
    for (const [j, seat] of batch.entries()) {
      assert.equal(view(room).current, seat);
      assert.ok(!seen.has(market[j]));
      play(room, seat, 'draft', {id:market[j]});
      seen.add(market[j]);
    }
  }
  assert.equal(view(room,1).self.team.length, 8);
  assert.equal(view(room,2).self.team.length, 8);
  assert.throws(() => play(room,1,'pick',{ids:[2]}), {status:400});
  assert.throws(() => play(room,1,'pick',{ids:[2,2]}), {status:400});
  play(room,1,'pick',{ids:[2,7]});
  play(room,2,'pick',{ids:[3,5]});
  const g = room.game.sport, first = g.runners[0].seat, other = 3-first;
  assert.deepEqual(g.runners.map(r => r.seat), [first,other,first,other]);
  assert.deepEqual(g.runners.map(r => r.id), first === 1 ? [2,3,7,5] : [3,2,5,7]);
  g.runners[0].pos = g.runners[2].pos = 29;
  for (const seat of [first,other,first]) play(room,seat,'choose',{value:'roll'});
  const {stage,results,rows} = view(room);
  assert.equal(stage, 'podium');
  assert.deepEqual(results[0].medals.map(m => [m.seat,m.rank]), [[first,1],[first,2]]);
  assert.deepEqual([rows[0].seat,rows[0].gold,rows[0].silver,rows[0].total-rows[0].stars], [first,1,1,4]);
  assert.equal(view(room,first).self.team.length, 6);
});

test('3 至 6 人逐场验证蛇形轮抽、先手、交替赛道、累计奖牌和铜星，极速赛使用第 2 和第 4 场分值', () => {
  for (const n of [3,4,5,6]) for (const rounds of [2,4]) {
    const room = start(n,{pool:'first', rounds});
    // Avoid elimination, mimicry and card replacement so every heat has two finishers.
    arrange(room, sequence(36).filter(id => ![8,11,26,36].includes(id)).slice(0,n*4));
    const snake = [...sequence(n), ...sequence(n).reverse()];
    assert.deepEqual(draft(room), [...snake,...snake]);
    const values = rounds===4 ? [[3,1],[4,2],[5,3],[6,4]] : [[4,2],[6,4]];
    const wins = sequence(n).map(() => ({gold:0,silver:0,points:0}));
    let next;
    for (let i=0; i<rounds; i++) {
      if (i) play(room,'host','next');
      assert.deepEqual([room.round,view(room).track], [i+1,i%2 ? 'wild' : 'mild']);
      for (const seat of sequence(n)) {
        const {team} = view(room,seat).self;
        assert.equal(team.length, 4-i);
        play(room,seat,'pick',{ids:[team[0]]});
      }
      const g = room.game.sport;
      if (i) assert.equal(g.runners[0].seat, next);
      for (let step=0; g.stage==='race'; step++) {
        assert.ok(step<1000, '比赛未能结束');
        play(room,'host','auto');
      }
      assert.equal(g.stage, i+1===rounds ? 'final' : 'podium');
      const {medals,order,totals} = g.results[i];
      assert.deepEqual(medals.map(r=>r.rank), [1,2]);
      for (const {seat,rank} of medals) {
        const won = wins[seat-1];
        won[rank===1?'gold':'silver']++;
        won.points += values[i][rank-1];
      }
      for (const {seat,gold,silver,total,stars} of g.rows) {
        assert.deepEqual({gold,silver,points:total-stars}, wins[seat-1]);
        assert.equal(totals.find(p=>p.seat===seat).total, total);
      }
      const lowest = Math.min(...g.rows.map(p=>p.total));
      next = order.findLast(s => g.rows.find(p=>p.seat===s).total===lowest);
    }
    assert.equal(room.phase, 'ended');
    assert.equal(view(room).results.length, rounds);
    assert.throws(() => play(room,'host','next'), {status:409});
  }
});

test('同分依次按金、银、铜星排位，全部相同者共享名次', () => {
  const room = start(6);
  const values = [[8,1,1,3],[8,1,0,5],[8,2,0,0],[8,1,1,4],[8,1,1,4],[9,0,0,9]];
  values.forEach(([total,gold,silver,stars],i) => Object.assign(room.game.sport.rows[i], {total,gold,silver,stars}));
  assert.deepEqual(view(room).rows.map(p => [p.seat,p.place]), [[6,1],[3,2],[4,3],[5,3],[1,5],[2,6]]);
});

test('开赛铜星和赛道铜星立即计入所属玩家的积分', () => {
  const room = lineUp([31,68,22]);
  const score = seat => {
    const p = view(room).rows.find(r => r.seat===seat);
    return [p.stars,p.total];
  };
  assert.deepEqual(score(1), [4,4]);
  reach(room,22);
  room.game.sport.runners.find(r=>r.id===22).pos = 3;
  choose(room,'legs');
  assert.deepEqual(score(3), [1,1]);
});

test('两名选手同时控骰致全场反复退回原位时，冲线加赛保留位置并能正常颁奖', () => {
  const room = lineUp([68,72,22]);
  choose(room,'68');
  const g = room.game.sport;
  for (const r of g.runners) r.pos = 11;
  // Both copies force one pip. Tile 12 sends all three runners back to 11.
  for (let i=0; i<50 && !g.sprint; i++) choose(room,'roll');
  assert.equal(view(room).sprint, true);
  assert.deepEqual(g.runners.map(r=>r.pos), [11,11,11]);
  for (let i=0; i<60 && g.stage==='race'; i++) choose(room,'roll');
  assert.equal(g.stage, 'podium');
  assert.deepEqual(g.results[0].medals.map(m=>m.rank), [1,2]);
});

test('暗选只公开就绪座号，重复提交、他人战队和越权代选都不能改变出战名单', () => {
  const room = start(3);
  arrange(room,[2,3,5]);
  draft(room);
  play(room,2,'pick',{ids:[3]});
  assert.deepEqual(view(room,2).self.picked, [3]);
  assert.deepEqual(view(room,1).self.picked, []);
  const partial = structuredClone(room);
  assert.throws(() => play(room,2,'pick',{ids:[3]}), {status:409});
  assert.throws(() => play(room,1,'pick',{ids:[5]}), {status:400});
  assert.throws(() => play(room,1,'auto',{seat:3}), {status:403});
  assert.deepEqual(room, partial);
  for (const viewer of [null,'host',1,3]) {
    const s = view(room, viewer);
    assert.deepEqual(s.ready,[2]);
    assert.ok(!s.picks && !s.teams && !s.runners.length);
    assert.ok(!s.log.some(line => line.includes(athletes[3].name)));
  }
  play(room,3,'pick',{ids:[5]});
  play(room,1,'pick',{ids:[2]});
  assert.deepEqual(sorted(view(room).runners.map(r=>r.id)), [2,3,5]);
});

test('神秘蛋三选一仅本人可见，中途恢复不重抽，继承后只向本人公开能力', () => {
  const room = lineUp([11,2,3], [22,51,46]);
  const eggs = view(room,1).self.prompt;
  assert.equal(eggs.secret, true);
  assert.deepEqual(eggs.options.map(o=>o.value), ['22','51','46']);
  for (const viewer of [null,'host',2,3]) {
    const s = view(room,viewer);
    assert.ok(!s.prompt && !s.self?.prompt);
    assert.ok(!s.runners.some(r=>r.eggs || r.abilities));
    assert.ok(!JSON.stringify(s).includes(athletes[22].name));
  }
  assert.throws(() => play(room,2,'choose',{value:'22'}), {status:403});
  const saved = structuredClone(room);
  assert.deepEqual(view(saved,1).self.prompt, eggs);
  choose(saved,'22');
  assert.deepEqual(view(saved,1).self.powers, [{id:11,abilities:[22]}]);
  assert.ok(![22,51,46].some(id=>saved.game.sport.deck.includes(id)));
  for (const viewer of [null,'host',2,3]) {
    assert.ok(!JSON.stringify(view(saved,viewer)).includes(athletes[22].name));
  }
});

test('幕后军师秘密预言对手或自己时公开视图一致，自押成功只结算一次双奖', () => {
  const room = lineUp([25,22,51]);
  reach(room,25);
  assert.equal(view(room,1).self.prompt.secret, true);
  assert.ok(!view(room,2).self.prompt);
  const alternate = structuredClone(room);
  choose(room,'25');
  choose(alternate,'22');
  for (const viewer of [null,'host',2,3]) assert.deepEqual(view(room,viewer),view(alternate,viewer));
  room.game.sport.runners.find(r=>r.id===25).pos = 29;
  choose(room,'roll');
  const {results,rows,stage} = view(room);
  assert.equal(stage, 'podium');
  assert.deepEqual(results[0].medals.map(m=>[m.seat,m.rank]), [[1,1],[1,2]]);
  const p = rows.find(r=>r.seat===1);
  assert.deepEqual([p.gold,p.silver,p.total], [1,1,4]);
});

test('狸猫交换操控权后保留行动顺序，后续提示、权限和奖牌均随新座位', () => {
  const room = lineUp([69,68,22]);
  reach(room,69);
  const g = room.game.sport;
  // With all three adjacent, 68 fixes the die at one for this move.
  for (const r of g.runners) r.pos=0;
  const ids = g.runners.map(r=>r.id);
  const target = g.runners[(ids.indexOf(69)+1)%3], oldSeat = target.seat;
  choose(room,'roll');
  choose(room,String(target.id));
  assert.deepEqual(g.runners.map(r=>r.id), ids);
  assert.equal(g.current, target.id);
  assert.equal(view(room).current, 1);
  assert.ok(!view(room,oldSeat).self.prompt);
  assert.equal(view(room,1).self.prompt.runner, target.id);
  assert.throws(() => play(room,oldSeat,'choose',{value:'roll'}), {status:403});
  target.pos=29;
  choose(room,'roll');
  g.runners.find(r=>r.id===g.current).pos=29;
  choose(room,'roll');
  assert.equal(g.results[0].medals[0].seat, 1);
  assert.equal(g.rows.find(p=>p.seat===1).gold, 1);
});

test('周围控骰能触发蹭蹭怪，第二名冲线时立即结束原选手的移动', () => {
  const room=lineUp([22,68,30,23]);
  reach(room,22);
  const g=room.game.sport, runner=id=>g.runners.find(r=>r.id===id);
  runner(22).pos=5;
  runner(68).pos=6;
  runner(30).pos=29;
  Object.assign(runner(23),{pos:30,rank:1});
  choose(room,'roll');
  assert.equal(g.stage,'podium');
  assert.equal(runner(22).pos,5);
  assert.equal(runner(30).rank,2);
});

test('神秘蛋继承重播后下一场以蛋的身份复出，沿用能力且不重新三选一', () => {
  const room=lineUp([11,22,23],[61,46,51]);
  choose(room,'61');
  const g=room.game.sport;
  for(const r of g.runners) r.pos=29;
  choose(room,'roll');
  choose(room,'roll');
  assert.deepEqual(g.replay,[{seat:1,id:11}]);
  play(room,'host','next');
  for(const seat of [1,2,3]) play(room,seat,'pick',{ids:[g.teams[seat][0]]});
  assert.equal(g.runners.length,4);
  assert.equal(g.runners.at(-1).id,11);
  assert.deepEqual(g.runners.at(-1).abilities,[61]);
  assert.deepEqual(g.runners.at(-1).seat,1);
  assert.equal(g.prep,undefined);
});

test('缝合怪抽到树懒时继承赛内减速，不能获得赛后铜星', () => {
  const room=lineUp([54,68,22],[43]);
  reach(room,54);
  const g=room.game.sport, mush=g.runners.find(r=>r.id===54);
  g.deck.push(g.deck.shift());
  for(const r of g.runners) r.pos=0;
  choose(room,'roll');
  assert.ok(mush.abilities.includes(43));
  assert.equal(mush.pos,0);
  for(const r of g.runners) if(r!==mush)r.pos=29;
  choose(room,'roll');
  choose(room,'roll');
  assert.equal(g.stage,'podium');
  assert.equal(view(room).rows.find(r=>r.seat===1).stars,0);
});
