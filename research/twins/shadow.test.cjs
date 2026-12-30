'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('./core.js');

// Fix both the destinations and the votes so the shadow rules do not depend on bot RNG.
function scene(positions, options={}) {
  const g = T.create({n:positions.length, speed:3, strength:3, load:4,
    dynamic:false, power:false, ...options});
  for (const [i,p] of g.people.entries()) {
    Object.assign(p, {loc:positions[i], hp:9, bag:[]});
    if (i) Object.assign(p, {power:4, speed:4, base:4, load:2});
  }
  return g;
}
function shade(p, blood=0) {
  Object.assign(p, {shadow:true, hp:0, blood, item:'', speed:4, bag:[]});
  return p;
}
function turn(g, to, vote, extra={}) {
  const others = Object.fromEntries(to.slice(1).map((dest,i)=>[i+2,{to:dest,vote}]));
  T.step(g,{to:to[0],vote,...extra},others);
  return g.log.at(-1).turns;
}

test('跨塔阵亡看实际落点，同塔停尸间只作为下一轮起点，原回合的落点和路线不变', () => {
  const g = scene(['W32','E32','W72','E72']);
  g.gas = ['W3','E3'];
  for (const p of g.people.slice(0,2)) Object.assign(p,{hp:1,bag:['刀']});
  const death = turn(g,['E32','W32','W62','E62'],'E8');
  assert.equal(g.ended,false);
  for (const [i,loc,morgue] of [[0,'E32','E53'],[1,'W32','W51']]) {
    const p = g.people[i], t = death[i];
    assert.equal(t.loc,loc);
    assert.equal(t.path.at(-1),loc);
    assert.equal(t.morgue,morgue);
    assert.equal(p.loc,morgue);
    assert.equal(p.shadow,true);
    assert.equal(p.speed,4);
    assert.equal(p.item,'');
    assert.deepEqual(p.bag,[]);
  }
  const next = turn(g,['E23','W81','W72','E72'],'W8');
  assert.deepEqual(next[0].path,['E43','E33','E23']);
  assert.deepEqual(next[1].path,['W61','W71','W81']);
  for (let i=0;i<2;i++) {
    assert.equal(next[i].from,death[i].morgue);
    assert.equal(next[i].wasShadow,true);
    assert.equal(death[i].loc,death[i].path.at(-1));
  }
});

test('旧规则阵亡后留在原房，不经停尸间，也不获得穿楼捷径', () => {
  const g = scene(['W32','W72','E72'],{freeBuild:false});
  g.people[0].hp = 1;
  const [t] = turn(g,['W31','W62','E62'],'W3');
  assert.ok(g.people[0].shadow);
  assert.equal(g.people[0].loc,'W31');
  assert.ok(!t.morgue);
  assert.throws(()=>turn(g,['W61','W72','E72'],'E8'));
  const [next] = turn(g,['W32','W72','E72'],'E8');
  assert.equal(next.from,'W31');
});

test('暗影可沿两塔任意一列穿楼，但跨塔只能走已开放的桥，路网缓存互不影响', () => {
  const bridges = [1,3,6,8];
  for (const tower of 'WE') for (const col of '123') {
    const a=tower+5+col,b=tower+1+col;
    const normal=T.path(a,b,bridges);
    assert.equal(normal.length,col==='2'?4:6);
    assert.deepEqual(T.path(a,b,bridges,true),[4,3,2,1].map(f=>tower+f+col));
    assert.deepEqual(T.path(a,b,bridges),normal);
  }
  assert.deepEqual(T.path('W53','E51',bridges,true),['W63','E61','E51']);
  assert.deepEqual(T.path('W53','E51',[...bridges,5],true),['E51']);
  const g = scene(['W51','W72','E72']);
  shade(g.people[0]);
  assert.throws(()=>turn(g,['E51','W62','E62'],'E8'));
  const [t] = turn(g,['W11','W62','E62'],'E8');
  assert.equal(t.path.length,4);
  assert.equal(t.stats.budget,4);
});

test('暗影人机规划和实际移动都能沿外侧直达三层之外的药房', () => {
  const g = scene(['W72','E53','E72']);
  const bot = shade(g.people[1]);
  g.now.power = ['E23'];
  const plan = T.plan(T.knowledge(g),bot,()=>0);
  assert.equal(plan.to,'E23');
  assert.ok(T.path(bot.loc,plan.to,g.now.bridges).length>bot.speed);
  T.step(g,{to:'W62',vote:'E8'},{2:plan,3:{to:'E62',vote:'E8'}});
  assert.deepEqual(g.log[0].turns[1].path,['E43','E33','E23']);
  assert.equal(bot.blood,0);
  assert.deepEqual(bot.bag,[]);
});

test('暗影不投票、不能加桥、搜物、领奖、消费或乘船', () => {
  const g = scene(['W51','W72','E72']);
  const p = shade(g.people[0]);
  assert.ok(p.slots>0);
  assert.deepEqual(T.view(g).options,[]);
  assert.throws(()=>turn(g,['W81','W62','E62'],'E8',{bridge:4}));
  const stock = g.stock.W81.slice();
  turn(g,['W81','W62','E62'],'E8',{vote:'W3'});
  assert.equal(g.decisions[0].vote,'');
  assert.deepEqual(g.gas,['E8']);
  assert.deepEqual(g.stock.W81,stock);
  assert.deepEqual(p.bag,[]);

  const h = scene(['W51','W72','E72'],{auction:true,economy:true});
  const buyer = shade(h.people[0]), cash = buyer.cash;
  h.round = 2;
  h.now.bounties = ['W53'];
  h.now.ferry = 'W53';
  assert.deepEqual(T.view(h).lots,[]);
  assert.throws(()=>turn(h,['W53','W62','E62'],'E8',{bid:1,level:4}));
  assert.throws(()=>turn(h,['W81','W62','E62'],'E8',{service:'rush'}));
  turn(h,['W53','W62','E62'],'E8');
  assert.equal(buyer.cash,cash);
  assert.equal(buyer.loc,'W53');
  assert.ok(!buyer.sailed);
  assert.deepEqual(T.view(h).canScout,[]);
});

test('跨轮吸血累计三人原地复活，恢复基础速度，保护轮必须移动且仍受战伤', () => {
  const g = scene(['W51','W62','W42','E72']);
  const me = shade(g.people[0]), victim = g.people[1], before = victim.hp;
  turn(g,['W71','W71','W52','E62'],'E8');
  assert.equal(victim.hp,before-1);
  assert.ok(!victim.stats.fight);
  assert.equal(me.blood,1);
  assert.ok(me.shadow);
  turn(g,['W61','W61','W61','E72'],'W8');
  assert.equal(me.shadow,false);
  assert.equal(me.hp,3);
  assert.equal(me.blood,0);
  assert.equal(me.loc,'W61');
  assert.equal(me.speed,me.base);
  assert.equal(me.revived,true);
  assert.equal(me.forged,false);
  assert.throws(()=>turn(g,['W61','W62','W52','E62'],'W6'));
  turn(g,['W62','W62','W52','E62'],'W6');
  assert.ok(g.gas.includes('W6'));
  assert.ok(me.stats.fight);
  assert.equal(me.hp,2);
  assert.equal(me.revived,false);
  turn(g,['W72','W52','W42','E72'],'E1');
  assert.ok(me.shadow);
});

test('末轮先结算复活再判胜，只剩复活者时按存活排名', () => {
  const g = scene(['W51','W62','W42']);
  g.round = 6;
  const me = shade(g.people[0]);
  g.people[1].hp = g.people[2].hp = 1;
  const turns = turn(g,['W52','W52','W52'],'E8');
  assert.equal(g.ended,true);
  assert.equal(me.hp,2);
  assert.equal(me.shadow,false);
  assert.equal(me.loc,'W52');
  assert.ok(turns.slice(1).every(t=>t.shadow && !t.morgue));
  assert.equal(g.ranks[0].id,me.id);
});

test('两个暗影同房不互吸，命中同一个只剩 1 血的活人后同时达标', () => {
  const g = scene(['W51','W51','W72','E72']);
  const [a,b,target] = g.people;
  shade(a,1);
  shade(b,1);
  turn(g,['W41','W41','W62','E62'],'E8');
  assert.deepEqual([a.blood,b.blood],[1,1]);
  target.hp = 1;
  turn(g,['W52','W52','W52','E72'],'W8');
  assert.ok(target.shadow);
  for (const p of [a,b]) {
    assert.ok(!p.shadow && p.revived);
    assert.equal(p.hp,2);
    assert.equal(p.loc,'W52');
  }
  assert.ok(!g.ended);
});

test('全灭按上一轮结束生命排名，平血不再用高武力决胜，终局不转移落点', () => {
  const g = scene(['W32','E32','E62']);
  for (const [i,p] of g.people.entries()) {
    p.hp = [2,1,2][i];
    p.power = [3,5,4][i];
  }
  const previous = turn(g,['W22','E22','E72'],'W8');
  assert.deepEqual(previous.map(t=>t.hp),[2,1,2]);
  const last = turn(g,['W32','E32','E62'],'E8');
  assert.equal(g.ended,true);
  assert.ok(last.every(t=>t.shadow && !t.morgue));
  assert.deepEqual(g.people.map(p=>p.loc),last.map(t=>t.loc));
  assert.deepEqual(g.people.map(p=>g.ranks.find(r=>r.id===p.id).rank),[1,3,1]);
});
