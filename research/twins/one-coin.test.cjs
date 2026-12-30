'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('./core.js');

const setup = {seed:15,start:'W72',mask:true,auction:true,economy:true};
function scene(oneCoin=true) {
  const g=T.create({...setup,n:2,power:false,oneCoin});
  g.people[1].loc='E62';
  return g;
}
function move(g,to,other,vote) {
  T.step(g,{to,vote},{2:{to:other,vote}});
  return g.people[0];
}

test('旧示例指定双枚纪念币时，完整重放与显式关闭单枚选项一致',()=>{
  for(const {config,moves} of [T.example,T.fundingExample,T.walletExample]) {
    const g=T.replay(config,moves);
    assert.equal(g.cfg.oneCoin,false);
    assert.deepEqual(g,T.replay({...config,oneCoin:false},moves));
  }
});

test('单枚规则和人机估值按局隔离，玩家只知道规则，不知道他人是否换币',()=>{
  const usual=T.create({...setup,oneCoin:false}),single=T.create(setup);
  assert.equal(T.view(single).oneCoin,true);
  assert.equal(T.knowledge(single).cfg.oneCoin,true);
  assert.match(single.board.W61.text,/1 枚纪念币.*1 血/);
  assert.match(T.rooms.W61.text,/1 枚纪念币.*1 血/);
  assert.match(usual.board.W61.text,/2 枚纪念币.*2 血/);
  assert.equal(single.board.W61.forgeWeight,.75);
  assert.equal(T.botMove(single,single.people[0]).to,'W63');
  assert.equal(T.botMove(usual,usual.people[0]).to,'W61');
  single.people[1].forged=true;
  assert(!('forged' in T.view(single).players[1]));
  for(const legacy of ['draft','prior']) {
    const old=T.create({[legacy]:true,oneCoin:true});
    assert.equal(old.cfg.oneCoin,false);
    assert.equal(old.board.W61.name,'熔铸室');
  }
});

test('铸币厂只兑一次西塔餐票，纪念币不进钱包也不占背包',()=>{
  const g=scene(),p=move(g,'W61','E72','W8');
  assert.equal(p.forged,true);
  assert.deepEqual(p.meals,['W']);
  assert.deepEqual(p.bag,[]);
  assert(p.log.some(line=>line.includes('获得一枚纪念币')));
  assert(!p.ledger.some(row=>row.name.includes('纪念币')));
  move(g,'W62','E62','W7');
  move(g,'W61','E72','E1');
  assert.deepEqual(p.meals,['W']);
  assert(!p.stats.forge);
  assert(!p.log.some(line=>line.includes('获得一枚纪念币')));
});

test('两种兑换额都只在末轮存活时生效，复活保留，暗影不能兑换',()=>{
  for(const oneCoin of [false,true])for(const revive of [false,true]){
    const g=scene(oneCoin),p=move(g,'W61','E72','W8');
    g.round=6;
    Object.assign(p,{loc:'E62',hp:0,shadow:true,blood:1});
    move(g,'E52',revive?'E52':'E62','W1');
    assert.equal(p.hp,revive?(oneCoin?3:4):0);
    assert.equal(p.log.some(line=>line.includes('纪念币回血')),revive);
  }
});

test('单枚规则可从首轮重放，开关与金币玩法独立',()=>{
  for(const auction of [false,true]) {
    const cfg={...setup,auction,oneCoin:true};
    const g=T.create(cfg);
    T.step(g,{to:'W61'});
    while(!g.ended) T.step(g);
    assert.deepEqual(T.view(T.replay(cfg,g.decisions)),T.view(g));
    assert(g.log[0].turns[0].events.some(line=>line.includes('获得一枚纪念币')));
  }
});
