'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('./core.js');

const config = {
  seed: 963, n: 4, start: 'W32', speed: 4, engineer: true,
  auction: true, scout: true, mask: true, gear: false, power: false, dynamic: false
};
const balances = g => g.people.map(p => p.cash);

// Put each player in a separate corridor. All vote away from the routes.
function walk(g, bids = []) {
  const cells = g.round % 2 ? ['W22', 'E62', 'E42', 'W72'] : ['W32', 'E72', 'E52', 'W62'];
  const vote = ['W8','E8','W1','E1','E3','W5'][g.round - 1];
  const [a,b,c,d] = cells.map((to,i) => ({to,vote,...bids[i]}));
  T.step(g,a,{2:b,3:c,4:d});
}
function gameAt(round, settings = {}) {
  const g = T.create({...config, ...settings});
  ['W32','E72','E52','W62'].forEach((loc,i) => { g.people[i].loc = loc; });
  while (g.round < round) walk(g);
  return g;
}
function reject(g, action) {
  const before = structuredClone(g);
  assert.throws(action);
  assert.deepEqual(g, before, '拒绝交易后不能扣款、改库存或推进回合');
}

test('集资替代工程师，只能在第 2、4 轮给下轮没桥的楼层出价', () => {
  const g = gameAt(1, {dynamic:true});
  assert.deepEqual(balances(g), [10,10,10,10]);
  for (let r=1; r<=6; r++) {
    const v = T.view(g);
    assert.deepEqual(v.options, []);
    const eligible = [2,4].includes(r) ? [2,3,4,5,6,7].filter(k => !v.next.bridges.includes(k)) : [];
    assert.deepEqual([...v.lots].sort(), eligible);
    if (r<3) assert.deepEqual(v.canScout, []);
    if (r===6) break;
    walk(g);
    assert.equal(g.now.extra, 0);
  }
  assert.deepEqual(balances(g), [10,10,10,10]);
});

test('同层出资相加，仅成功层的支持者付款，所有人下轮能走一次临时桥', () => {
  const g = gameAt(2);
  const ordinary = [...g.next.bridges];
  walk(g, [{level:4,bid:2},{level:5,bid:4},{level:4,bid:3}]);
  assert.equal(g.now.extra, 4);
  assert.deepEqual(balances(g), [8,10,7,10]);
  assert.deepEqual(g.log.at(-1).now.bridges, ordinary);
  assert.deepEqual(T.path('E41','W43',g.now.bridges), ['W43']);
  assert.deepEqual(g.next.bridges, ordinary);
  walk(g);
  assert.deepEqual(g.now.bridges, ordinary);
  assert.equal(g.now.extra, 0);
  walk(g, [{level:7,bid:8},{level:2,bid:7}]);
  assert.equal(g.now.extra, 7);
  assert.deepEqual(balances(g), [0,10,7,10]);
});

test('集资平局在最高总额楼层间抽签，局号固定可重现，落选整组免付', () => {
  const winners = new Set();
  for (let seed=1; seed<=24; seed++) {
    const g = gameAt(2,{seed}), copy = structuredClone(g);
    const bids = [{level:2,bid:3},{level:4,bid:5},{level:2,bid:2},{level:7,bid:4}];
    walk(g,bids);
    walk(copy,bids);
    assert.equal(copy.now.extra,g.now.extra);
    assert.deepEqual(balances(g),g.now.extra===2 ? [7,10,8,10] : [10,5,10,10]);
    winners.add(g.now.extra);
  }
  assert.deepEqual([...winners].sort(), [2,4]);
});

test('拒绝越权出价、非整数、超支、非法楼层和其他座位的无效交易', () => {
  const g = gameAt(2);
  for (const bid of [-1, 0.5, 11, Infinity]) {
    reject(g, () => walk(g,[{level:4,bid}]));
  }
  for (const level of [1,3,6,8,9,2.5,undefined]) {
    reject(g, () => walk(g,[{level,bid:1}]));
  }
  reject(g, () => walk(g,[{bridge:4}]));
  reject(g, () => walk(g,[{level:4,bid:2},{level:4,bid:11}]));
  for (const other of [gameAt(1),gameAt(3),gameAt(2,{auction:false})]) {
    reject(other, () => walk(other,[{level:4,bid:1}]));
  }
  g.people[0].shadow=true;
  g.people[0].hp=0;
  assert.deepEqual(T.view(g).lots, []);
  reject(g, () => walk(g,[{level:4,bid:1}]));
});

test('查看库存立即付 3 金币，只看牌堆顶两张，不拿牌、不锁定行动，每局一次', () => {
  const g = gameAt(3);
  g.stock.W23=['肾上腺素','药片','药片'];
  assert.deepEqual(T.view(g).canScout,['W23']);
  const stock = structuredClone(g.stock);
  T.scout(g,'W23');
  const v = T.view(g);
  assert.deepEqual(v.me.scout,{round:3,to:'W23',cards:['肾上腺素','药片']});
  assert.equal(v.me.cash,7);
  assert.deepEqual(balances(g),[7,10,10,10]);
  assert.deepEqual(g.stock,stock);
  assert.deepEqual(v.me.bag,[]);
  assert.deepEqual(v.canScout,[]);
  v.me.scout.cards.length=0;
  assert.equal(T.view(g).me.scout.cards.length,2);
  reject(g, () => T.scout(g,'W23'));
  walk(g);
  assert.equal(g.people[0].loc,'W22');
  assert.deepEqual(g.stock,stock);
  reject(g, () => T.scout(g,'W23'));
  reject(g, () => walk(g,[{level:5,bid:8}]));
  walk(g,[{level:5,bid:7}]);
  assert.equal(T.view(g).me.cash,0);
});

test('库存预览计入本轮通电补货，只剩一张也可查看，末轮可查', () => {
  for (const [to,loc,deck,powered,expected] of [
    ['W23','W32',['药片'],false,['药片']],
    ['W23','W32',[],true,['药片']],
    ['W23','W32',['肾上腺素','药片'],true,['药片','肾上腺素']],
    ['W81','W72',['刀','金条'],true,['水','粮']]
  ]) {
    const g = gameAt(6);
    g.people[0].loc=loc;
    g.stock[to]=[...deck];
    if (powered) g.now.power=[to];
    assert.ok(T.view(g).canScout.includes(to));
    T.scout(g,to);
    assert.deepEqual(T.view(g).me.scout.cards,expected);
    assert.deepEqual(g.stock[to],deck);
  }
});

test('暗影、余额不足、缺货、距离过远、非指定设施和功能关闭时不能查货', () => {
  for (const g of [gameAt(2),gameAt(3,{scout:false})]) {
    assert.deepEqual(T.view(g).canScout,[]);
    reject(g, () => T.scout(g,'W23'));
  }
  const g = gameAt(3);
  for (const k of ['E71','W81','W31','W33','W32','W99']) reject(g, () => T.scout(g,k));
  g.stock.W23=[];
  assert.deepEqual(T.view(g).canScout,[]);
  reject(g, () => T.scout(g,'W23'));
  g.stock.W23=['药片'];
  g.people[0].cash=2;
  assert.deepEqual(T.view(g).canScout,[]);
  reject(g, () => T.scout(g,'W23'));
  Object.assign(g.people[0],{cash:3,shadow:true,hp:0});
  assert.deepEqual(T.view(g).canScout,[]);
  reject(g, () => T.scout(g,'W23'));
  Object.assign(g.people[0],{shadow:false,hp:6});
  T.scout(g,'W23');
  assert.equal(T.view(g).me.cash,0);
});

test('对手的余额和查货信息不进入自己的视图或人机公共信息', () => {
  const g=gameAt(3);
  const view=T.view(g), knowledge=structuredClone(T.knowledge(g));
  Object.assign(g.people[1],{cash:1,scout:{round:3,to:'E71',cards:['刀','水']}});
  assert.deepEqual(T.view(g),view);
  assert.deepEqual(T.knowledge(g),knowledge);
  T.scout(g,'W23');
  assert.deepEqual(T.knowledge(g),knowledge);
  assert.deepEqual(T.view(g).replay,[]);
  assert.ok(T.view(g).players.every(p=>!('cash' in p)&&!('scout' in p)&&!('bid' in p)));
});

test('带人机的正常对局可以重放集资、查货和后续行动，余额不会重复扣减', () => {
  const settings={...config,n:2};
  const g=T.create(settings);
  T.step(g,{to:'W22'});
  T.step(g,{to:'W32',bid:2,level:4});
  assert.ok(T.view(g).canScout.includes('W23'));
  T.scout(g,'W23');
  T.step(g,{to:'W23'});
  const replay=()=>T.replay(settings,JSON.parse(JSON.stringify(g.decisions)));
  assert.deepEqual(T.view(replay()),T.view(g));
  while (!g.ended) T.step(g);
  const copy=replay();
  assert.deepEqual(T.view(copy),T.view(g));
  assert.deepEqual(balances(copy),balances(g));
  assert.deepEqual(copy.stock,g.stock);
  assert.deepEqual(T.view(g).canScout,[]);
  reject(g, () => T.scout(g,'W23'));
});
