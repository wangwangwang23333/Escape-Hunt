'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('./core.js');
// Pre-allocation recordings use fixed capacities and the old mint.
const games = require('./evidence/second-play.json').games.map(g=>({...g,
  config:{freeBuild:false,oneCoin:false,...g.config}
}));

// Compare the original, immutable recordings using the exact wording now
// shown for these two actions. The hook covered two of its three extra steps.
const currentText = new Map([
  ['罐头 · 少交一份','罐头抵了 1 张水'],
  ['飞钩跨塔，多走 3 步','消耗飞钩，跨塔补了 2 步']
]);

for (const {config, turns, finish} of games) {
  test('盲测记录逐轮复现 ' + config.seed, () => {
    const g = T.create(config);
    for (const t of turns) {
      T.step(g, t.move);
      const result = g.results.at(-1);
      assert.equal(result.hp, t.hp);
      assert.deepEqual(result.log, t.log.map(line => currentText.get(line) ?? line));
      assert.deepEqual(result.news, t.publicEvents);
    }
    assert.deepEqual(g.ranks.find(x => x.id === 1), finish);
  });
}

test('61110 局只改后两轮的目的地，保留投票和道具选择', () => {
  const {config, turns} = games.find(g => g.config.seed === 61110);
  const state = T.replay(config, turns.slice(0, 4).map(t => t.move));
  assert.ok(!state.gas.includes('E5'));
  assert.ok(!state.now.power.includes('E51'));
  assert.ok(state.next.power.includes('E51'));
  for (const [a, b, hp, rank] of [
    ['E51', 'E63', 4, 8], ['E52', 'E63', 4, 8],
    ['E52', 'E51', 5, 7], ['W63', 'E51', 6, 5]
  ]) {
    const g = structuredClone(state);
    T.step(g, {...turns[4].move, to:a});
    assert.equal(g.people[0].hp, 4);
    T.step(g, {...turns[5].move, to:b});
    assert.equal(Boolean(g.people[0].stats.delivery), a === 'W63');
    const result = g.ranks.find(x => x.id === 1);
    assert.deepEqual([result.hp, result.rank], [hp, rank]);
  }
});

test('新毒区当轮生效，只有停在防毒室才受保护，通电少交一份', () => {
  for (const powered of [false, true]) {
    const g = T.create({n:2, seed:123, power:false, dynamic:false, engineer:false});
    g.round = 4;
    g.people[0].loc = 'E62';
    g.people[1].loc = 'E42';
    if (powered) g.now.power.push('E51');
    T.step(g, {to:'E51',vote:'E5'}, {2:{to:'E52',vote:'E5'}});
    assert.deepEqual(g.gas, ['E5']);
    assert.deepEqual(g.people.map(p => p.hp), [powered ? 9 : 8, 5]);
  }
});

test('西防毒室可以投自己所在的楼层，西餐厅仍会中毒', () => {
  const g = T.create({n:2, seed:123, power:false, dynamic:false, engineer:false});
  g.round = 5;
  g.people[0].loc = 'W32';
  g.people[1].loc = 'W52';
  T.step(g, {to:'W43',vote:'W4'}, {2:{to:'W41',vote:'W4'}});
  assert.deepEqual(g.gas, ['W4']);
  assert.deepEqual(g.people.map(p => p.hp), [8,7]);
  assert.ok(g.people[1].meals.includes('W'));
});
