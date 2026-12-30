'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('./core.js');

const attributes = p => [p.power, p.base, p.load];
const build = (strength, speed, load) => ({freeBuild:true, strength, speed, load});

test('新局铸币厂默认一枚，三个原示例仍用旧属性、双枚纪念币和原排名', () => {
  const fresh = T.create();
  assert.equal(T.view(fresh).oneCoin, true);
  assert.match(fresh.board.W61.text, /1 枚纪念币.*1 血/);
  for (const [sample, hp, rank] of [
    [T.example, [10,8,9,1,0,0], 9],
    [T.fundingExample, [10,8,9,8,9,9], 3],
    [T.walletExample, [10,9,10,9,10,9], 1]
  ]) {
    const g = T.replay(sample.config, sample.moves);
    assert.equal(g.cfg.freeBuild, false);
    assert.equal(g.cfg.oneCoin, false);
    assert.deepEqual(g.results.map(r => r.hp), hp);
    assert.equal(g.ranks.find(r => r.id === 1).rank, rank);
  }
});

test('55 种合法分配都能由玩家选房、托管至终局，再从原始决定完整回放', () => {
  let count = 0;
  for (let speed=1; speed<=10; speed++) {
    for (let load=0; load<=10-speed; load++) {
      const strength = 10-speed-load;
      const cfg = {...build(strength,speed,load), seed:830000+count++, start:'W32',
        power:load%2===0, auction:true, economy:true, mask:true, n:10};
      const g = T.create(cfg), me = g.people[0], initial = T.view(g);
      assert.equal(initial.freeBuild, true);
      assert.equal(initial.now.power.length, cfg.power ? 2 : 0);
      assert.deepEqual(attributes(initial.me), [strength,speed,load]);
      assert.equal(initial.me.speed, speed);
      const to = speed===10 ? 'E83' : 'W33';
      T.step(g,{to, vote:'E4'});
      assert.equal(g.results[0].loc, to);
      assert.equal(me.stats.budget, speed);
      while (!g.ended) {
        assert.deepEqual(attributes(me), [strength,speed,load]);
        assert.ok(g.people.every(p => p.bag.length<=p.load));
        T.step(g);
      }
      assert.ok(g.log.length<=6);
      assert.equal(g.ranks.length, cfg.n);
      const copy = T.replay(JSON.parse(JSON.stringify(cfg)), JSON.parse(JSON.stringify(g.decisions)));
      assert.deepEqual(T.view(copy), T.view(g));
      assert.deepEqual(copy.people.map(attributes), g.people.map(attributes));
    }
  }
  assert.equal(count, 55);
});

test('拒绝欠分、超分、速度为零、负数、小数及非数值，不能用供电开关充当武力', () => {
  for (const args of [
    [4,4,1], [4,4,3], [8,0,2], [-1,9,2], [9,-1,2], [9,2,-1],
    [3.5,4.5,2], [4,4.5,1.5], ['4',4,2], [4,'4',2], [4,4,'2'],
    [true,7,2], [0,10,null], [NaN,4,2], [0,Infinity,0]
  ]) {
    assert.throws(() => T.create({...build(...args), power:true}), JSON.stringify(args));
  }
});

test('人机使用多种合法负重，选房期间看不到对手加点', () => {
  const g = T.create({...build(0,1,9), n:14, seed:704});
  const bots = g.people.slice(1);
  assert.ok(new Set(bots.map(p => p.load)).size>1);
  for (const p of bots) {
    assert.ok(attributes(p).every(n => Number.isInteger(n) && n>=0));
    assert.ok(p.base>=1);
    assert.equal(p.base+p.power+p.load, 10);
  }
  const before = T.view(g), knowledge = structuredClone(T.knowledge(g));
  for (const p of before.players.slice(1)) {
    for (const key of ['power','strength','speed','load','base','build']) assert.ok(!(key in p));
  }
  Object.assign(bots[0], {power:0,base:10,speed:10,load:0});
  assert.deepEqual(T.view(g), before);
  assert.deepEqual(T.knowledge(g), knowledge);
});

// Keep the other player in the east. No room conflict or automatic gas vote.
function duel(strength, speed, load) {
  const g = T.create({...build(strength,speed,load), n:2, start:'W32', power:false, dynamic:false});
  g.people[1].loc = 'E62';
  return g;
}
const turn = (g,to) => T.step(g,{to,vote:'E8'},{2:{to:'E72',vote:'E8'}});

test('零负重抽到的药片和针剂不能生效，第二轮抽到的水也不能抵扣当轮消耗', () => {
  const g = duel(6,4,0), me = g.people[0];
  me.hp = 6;
  g.stock.W23 = ['药片','肾上腺素'];
  turn(g,'W23');
  assert.equal(me.hp, 6);
  assert.equal(me.boost, false);
  assert.deepEqual(me.bag, []);
  T.step(g,{to:'W33',vote:'E1'},{2:{to:'E62',vote:'E1'}});
  assert.deepEqual(me.bag, []);
  assert.equal(me.hp, 4);
});

test('超出两格的负重实际保留第三张牌，速度 1 只能走一步', () => {
  const g = duel(6,1,3), me = g.people[0];
  me.bag = ['刀'];
  assert.throws(() => turn(g,'W23'));
  assert.equal(g.decisions.length, 0);
  turn(g,'W33');
  assert.deepEqual(me.bag, ['刀','水','水']);
});

test('加速站与针剂同时生效时，9 速加 2 仍能走 11 步，随后恢复基础速度', () => {
  const g = duel(0,9,1), me = g.people[0];
  me.bag = ['肾上腺素'];
  turn(g,'W83');
  assert.equal(me.boost, true);
  assert.equal(me.speed, 11);
  T.step(g,{to:'W82',vote:'E1'},{2:{to:'E62',vote:'E1'}});
  assert.equal(me.stats.budget, 11);
  assert.equal(me.speed, 9);
  assert.equal(me.boost, false);
});

// Both players go to the same room. No supplies are due in round 1 and both vote far away.
function fight(speed, to, from, {legacy=false, use=false}={}) {
  const config = legacy ? {freeBuild:false, speed} : build(2,speed,8-speed);
  const g = T.create({...config, n:2, seed:9870, power:false, dynamic:false, start:'W32'});
  const [me, other] = g.people;
  Object.assign(other, {loc:from, base:2, speed:2, power:6, load:2});
  if (legacy) Object.assign(other, {base:3, speed:3, power:5, bag:['刀']});
  const vote = 'E8';
  T.step(g,{to,vote,use},{2:{to,vote}});
  assert.ok(me.stats.fight);
  assert.equal(other.hp, 10);
  assert.equal(g.log[0].turns[0].loc, to);
  return me;
}

test('实战按基础速度闪避，4 速起过桥额外减伤，6 速后不再叠加', () => {
  // Strength 2 versus 6 means 4 incoming damage before evasion.
  for (const [speed, same, cross] of [[3,6,6],[4,6,7],[5,7,8],[6,8,9],[7,8,9]]) {
    assert.equal(fight(speed,'W42','W52').hp, same, speed+' 速本塔');
    assert.equal(fight(speed,'E31','E32').hp, cross, speed+' 速过桥');
  }
});

test('发船码头先结算同塔战伤，轮末乘船不增加闪避', () => {
  const me = fight(5,'W53','W52');
  assert.equal(me.hp, 7);
  assert.equal(me.sailed, 'E41');
  assert.equal(me.loc, 'E41');
});

test('加速站、针剂、飞钩增加可走步数，但不提高过桥闪避', () => {
  for (const injection of [false,true]) {
    const g = T.create({...build(2,3,5), n:2, start:'W72', power:false, dynamic:false});
    const [me, other] = g.people;
    Object.assign(other, {loc:'E62', base:2, speed:2, power:6, load:2});
    me.bag = injection ? ['水','粮','肾上腺素'] : ['水','粮'];
    T.step(g,{to:'W83',vote:'E1'},{2:{to:'E72',vote:'E1'}});
    assert.equal(me.speed, 5);
    assert.equal(me.boost, injection);
    T.step(g,{to:'E82',vote:'W1'},{2:{to:'E82',vote:'W1'}});
    assert.ok(me.stats.fight);
    assert.equal(me.stats.budget, injection ? 10 : 5);
    assert.equal(me.hp, 6);
  }
  for (const speed of [3,4]) {
    const me = fight(speed,'E52','E62',{use:true});
    assert.equal(me.stats.budget, speed+3);
    assert.equal(me.stats.item, 'rope');
    assert.equal(me.hp, speed===3 ? 6 : 7);
  }
});

test('旧对局只有 5 速闪避，本塔减 1，跨塔减 2，4 速过桥照常扣战力差', () => {
  // Legacy builds start with 8 − speed strength. The opponent has 5 plus a knife.
  for (const [speed, same, cross] of [[3,8,8],[4,7,7],[5,7,8]]) {
    assert.equal(fight(speed,'W42','W52',{legacy:true}).hp, same);
    assert.equal(fight(speed,'E31','E32',{legacy:true}).hp, cross);
  }
});

test('六个出生房可重复选择，首轮移动前满血，只公开多人房号',()=>{
 const settings={n:14,seed:20261231,mask:true,auction:true,economy:true};
 const others=T.create(settings).people.slice(1).map(p=>p.origin);
 for(const start of T.spawn){
  const g=T.create({...settings,start}),v=T.view(g);
  assert.equal(v.me.loc,start);
  assert.deepEqual(g.people.slice(1).map(p=>p.origin),others);
  const sites=T.spawn.filter(k=>g.people.filter(p=>p.origin===k).length>=2);
  assert.deepEqual(v.opening,{sites});
  assert.ok(v.players.every(p=>p.hp===10&&!('origin' in p)));
  T.step(g);
  assert.equal(g.log[0].turns[0].from,start);
  assert.match(g.results[0].log[0],new RegExp(start));
  assert.deepEqual(T.view(g).replay,[]);
  while(!g.ended)T.step(g);
  assert.deepEqual(T.view(g).replay[0].turns.map(t=>t.from),[start,...others]);
 }
});

test('零负重不能用免费或付费渠道携带随身道具，可寄送快递和叫船',()=>{
 const g=T.create({seed:2,start:'W32',strength:5,speed:5,load:0,auction:true,economy:true,mask:true});
 const p=g.people[0],v=T.view(g);
 assert.equal(p.item,'');
 assert.deepEqual(T.offer(v,'W21'),[]);
 assert.equal(T.services(v,'W23').length,0);
 assert.throws(()=>T.step(g,{to:'W21',take:g.now.market[0]}),/夜市/);
 assert.throws(()=>T.step(g,{to:'W23',service:'order:'+g.now.market[0]}),/服务/);
 assert.throws(()=>T.step(g,{to:'W23',service:'rush'}),/服务/);
 assert.throws(()=>T.step(g,{to:'W23',use:true}),/道具/);
 assert.ok(T.services(v,T.docks[g.now.ferry]).some(x=>x.id==='boat'));
 T.step(g,{to:'W63',vote:'E1'});
 assert.equal(p.parcel,'E');
 while(!g.ended){T.step(g);assert.equal(p.item,'');assert.equal(p.bag.length,0)}
});
