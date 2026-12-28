'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const sheets = require('../server/sheets.cjs');
const stock = require('../server/stock.cjs');
const bots = require('../server/bots.cjs');

function table() {
  const room = {
    phase:'talk', round:1, rounds:6, order:[1,2,3], current:null, finished:[], hazards:[],
    players:new Map([['a',{id:'a',seat:1}],['b',{id:'b',seat:2}]]),
    examples:[{id:'c',seat:3,bot:true}], version:1,
    personal:new Map([['a',{job:'慈善家'}],['b',{job:'黑客'}]]), sheets:new Map(), game:{}
  };
  sheets.init(room,new Map([['c','化学家']]));
  sheets.onRound(room);
  const [a,b,c] = [...room.sheets.values()];
  const view = id => sheets.view(room,id);
  function act(id,op,options={}) {
    sheets.modify(room,id,{op,...options});
    if (op === 'offer' || op === 'skill') bots.respond(room);
    room.version++;
  }
  for (const [id,location] of [['a','B402'],['b','103'],['c','B103']])
    act(id,'build',{power:4,speed:3,load:3,location});
  function turn() {
    sheets.prepare(room);
    room.phase='turn'; room.current=1;
    act('a','move',{path:['B503']});
    act('a','vote',{level:'B7'});
  }
  function give(p,...cards) {
    for (const item of cards) {
      const deck=Object.values(room.game.stock).find(v=>v.includes(item));
      p.bag.push(deck.splice(deck.indexOf(item),1)[0]);
    }
  }
  function finish(force=false) {
    room.finished=[1,2,3]; room.current=3;
    room.phase=sheets.resolve(room,force);
  }
  function next() {
    room.round++; room.phase='talk'; room.finished=[]; room.current=null;
    sheets.onRound(room); bots.prepare(room);
  }
  return {room,a,b,c,act,give,turn,finish,next,view};
}

test('慈善家送出后阵亡，整轮暗影不算漏送，复活后首轮漏送仍可补办',()=>{
  const {room,a,b,c,act,give,turn,finish,next,view}=table();
  room.history=[];
  function settleRound(){
    finish();
    room.history.push({round:room.round,hpSteps:room.game.hpSteps,
      scores:[a,b,c].map(({seat,hp})=>({seat,score:hp}))});
    next();
  }
  give(a,'垃圾');give(b,'霰弹枪');
  turn();
  b.location=a.location;a.hp=1;
  act('a','skill',{to:2,item:'垃圾'});
  act('b','donate',{stat:'load'});
  settleRound();
  assert.deepEqual(a.targeted,[2]);
  assert.ok(a.shadow);

  room.phase='turn';
  a.location=b.location=c.location='B204';
  settleRound();
  assert.ok(a.revived);
  assert.equal(room.history[1].hpSteps[0].find(p=>p.seat===1).shadow,true);
  give(b,'水');
  act('b','offer',{to:1,item:'水'});
  act('a','accept',{from:2});
  assert.deepEqual(a.bag,['水']);
  assert.equal(view('a').makeup,undefined);
  assert.throws(()=>act('a','makeupGift',{to:3,item:'水'}),/不能补送/);
  assert.equal(room.history[1].scores[0].score,2);
  // Old saves without per-step snapshots still had zero HP before the next round.
  const current=room.history;
  room.history=structuredClone(current);
  for(const row of room.history) delete row.hpSteps;
  room.history[1].scores[0].score=0;
  assert.equal(view('a').makeup,undefined);
  room.history=current;
  room.phase='turn';
  [a.location,b.location,c.location]=['B203','B204','B205'];
  settleRound();
  assert.equal(view('a').makeup.stage,'available');
});

test('出生战斗后就转为暗影的旧档不能凭首轮申请补送',()=>{
  const {room,view}=table();
  room.round=2;
  room.game.opening={scores:[{seat:1,hp:0}]};
  room.history=[{round:1,scores:[{seat:1,score:0}]}];
  assert.equal(view('a').makeup,undefined);
});

test('垃圾场三张同名牌，预留一张送给人机，丢弃另外两张后正常完成和结算', () => {
  const {room,a,c,act,give,turn,finish,next,view}=table();
  act('a','build',{location:'B402',power:6,speed:3,load:1});
  give(c,'水','粮食','刀');
  turn();
  // Fix only the order of a normal face-down draw of three matching cards.
  room.game.drawOrder.B503=[...room.game.stock.B503.keys()];
  act('a','draw',{count:3,indices:[0,1,2]});
  assert.deepEqual(a.bag,['垃圾','垃圾','垃圾']);
  act('a','skill',{to:3,item:'垃圾'});
  assert.equal(a.plan.gift.stat,'power');
  assert.equal(view('a').loot.free.垃圾,2);
  assert.equal(view('a').weight,3);
  assert.throws(()=>sheets.validateDone(room,'a'),/超重/);
  for (const n of [1,0]) {
    act('a','discard',{item:'垃圾'});
    assert.equal(view('a').loot.free.垃圾,n);
    assert.equal(a.plan.gift.stat,'power');
  }
  assert.throws(()=>act('a','discard',{item:'垃圾'}),/赠礼/);
  assert.equal(view('a').over,false);
  assert.equal(view('b').gift,null);
  sheets.validateDone(room,'a');
  room.finished=[1];
  assert.throws(()=>act('a','cancelGift'),/当前不能更改行动/);
  finish();
  assert.deepEqual(a.bag,[]);
  assert.deepEqual(a.targeted,[3]);
  assert.equal(a.power,7);
  assert.equal(c.power,3);
  assert.equal(c.bag.at(-1),'垃圾');
  assert.equal(stock.over(c),true);
  assert.equal(view('c').gift,null);
  assert.doesNotMatch(JSON.stringify(sheets.summary(room)),/垃圾|慈善家/);
  next();
  assert.equal(stock.over(c),false);
  assert.equal(sheets.blockers(room),'');
  assert.deepEqual(room.game.stock.B103,['垃圾']);
  assert.equal(room.game.stock.B503.filter(v=>v==='垃圾').length,19);
});

test('撤回已确认赠礼释放最后一张，同轮可重选，强推只取消未答的赠礼', () => {
  const {room,a,b,act,give,turn,view,finish}=table();
  give(a,'垃圾');
  turn();
  act('a','skill',{to:2,item:'垃圾'});
  act('b','donate',{stat:'load'});
  assert.equal(view('a').plan.gift.stat,'load');
  act('a','cancelGift');
  assert.equal(view('b').gift,null);
  assert.equal(view('a').loot.free.垃圾,1);
  assert.throws(()=>act('b','donate',{stat:'power'}),/没有待确认/);
  assert.throws(()=>act('a','cancelGift'),/没有预订/);
  act('a','skill',{to:2,item:'垃圾'});
  assert.equal(a.plan.gift.stat,undefined);
  room.finished=[1,2,3];
  assert.match(sheets.blockers(room),/2 号/);
  assert.throws(()=>finish(),/选择转移/);
  finish(true);
  assert.deepEqual(a.bag,['垃圾']);
  assert.deepEqual(a.targeted,[]);
  assert.deepEqual(b.bag,[]);
  assert.equal(b.load,3);
  assert.equal(view('b').gift,null);
});

test('完成行动后仍可答复赠礼，转移负重造成的临时超重可在次轮讨论处理，不能重复受赠', () => {
  const {room,a,b,act,give,turn,finish,next,view}=table();
  give(a,'垃圾','垃圾');
  give(b,'水','水','粮食');
  turn();
  act('a','skill',{to:2,item:'垃圾'});
  room.finished=[1,2,3]; room.current=3;
  act('b','donate',{stat:'power'});
  act('b','donate',{stat:'load'});
  assert.equal(sheets.blockers(room),'');
  finish(true);
  assert.equal(b.load,2);
  assert.equal(view('b').weight,4);
  assert.equal(view('b').loot.canDiscard,false);
  assert.deepEqual(a.bag,['垃圾']);
  next();
  assert.match(sheets.blockers(room),/超重/);
  act('b','discard',{item:'水'});
  act('b','discard',{item:'垃圾'});
  assert.equal(sheets.blockers(room),'');
  room.phase='turn';room.current=1;
  assert.throws(()=>act('a','skill',{item:'垃圾',to:2}),/未受赠/);
});

test('全员完成后慈善家可安排或撤回本轮唯一赠礼，房主结算前由对方答复', () => {
  const {room,a,b,act,give,turn,finish,view}=table();
  give(a,'垃圾','水');
  turn();
  room.finished=[1,2]; room.current=3;
  const send=()=>act('a','skill',{to:2,item:'垃圾'});
  assert.throws(send,/当前不能更改行动/);
  room.finished.push(3);
  send();
  assert.equal(view('b').gift.item,'垃圾');
  assert.throws(()=>act('a','skill',{to:3,item:'水'}),/已预订/);
  act('b','donate',{stat:'power'});
  act('a','cancelGift');
  assert.equal(view('b').gift,null);
  assert.equal(view('a').loot.give.垃圾,1);
  send();
  assert.match(sheets.blockers(room),/2 号/);
  act('b','donate',{stat:'load'});
  assert.equal(sheets.blockers(room),'');
  assert.deepEqual(a.bag,['垃圾','水']);
  finish();
  assert.deepEqual(a.bag,['水']);
  assert.deepEqual(b.bag,['垃圾']);
  assert.deepEqual(a.targeted,[2]);
  assert.equal(a.load,4);
  assert.equal(b.load,2);
  assert.equal(a.power,4);
  assert.throws(()=>act('a','skill',{to:3,item:'水'}),/当前不能更改行动/);
});

test('结算前的赠礼窗口不放开其它操作、重复目标、占用道具或人机技能', () => {
  const {room,a,c,act,give,turn}=table();
  give(a,'药片','垃圾');give(c,'水');
  turn();
  act('a','use',{item:'药片',count:1});
  room.finished=[1,2,3];room.current=3;
  for (const op of ['move','vote','discard','use','draw'])
    assert.throws(()=>act('a',op,{item:'垃圾',level:'B2'}),/当前不能更改行动/);
  assert.throws(()=>act('b','skill',{mode:'block',room:'B503'}),/当前不能更改行动/);
  c.job='慈善家';
  assert.throws(()=>act('c','skill',{to:2,item:'水'}),/当前不能更改行动/);
  assert.throws(()=>act('a','skill',{to:2,item:'药片'}),/已安排使用/);
  const send=()=>act('a','skill',{to:2,item:'垃圾'});
  a.shadow=true;
  assert.throws(send,/当前不能更改行动/);
  a.shadow=false;a.choices=['药片'];
  assert.throws(send,/完成物资选择/);
  a.choices=[];a.goldOpen=true;
  assert.throws(send,/完成物资选择/);
  a.goldOpen=false;a.targeted.push(2);
  assert.throws(send,/未受赠/);
  assert.equal(a.plan.gift,undefined);
});

test('同名消耗品先赠或先用均不超订，丢弃时缩减用量并保留赠品', () => {
  const {a,b,act,give,turn,finish,view}=table();
  give(a,'药片','药片','药片');
  a.hp=5;
  turn();
  act('a','use',{item:'药片',count:3});
  assert.equal(view('a').loot.give.药片,0);
  assert.throws(()=>act('a','skill',{to:2,item:'药片'}),/已安排使用/);
  act('a','use',{item:'药片',count:2});
  act('a','skill',{to:2,item:'药片'});
  act('b','donate',{stat:'power'});
  assert.throws(()=>act('a','use',{item:'药片',count:3}),/赠礼/);
  act('a','discard',{item:'药片'});
  assert.deepEqual(a.plan.use,['药片']);
  assert.equal(view('a').loot.free.药片,1);
  finish();
  assert.equal(a.hp,7);
  assert.deepEqual(a.bag,[]);
  assert.deepEqual(b.bag,['药片']);
});

test('赠礼不能被检视库存花掉或兼作火箭筒，同名金条仍可花一张', () => {
  const {room,a,act,give,turn,view}=table();
  give(a,'金条','金条','火箭筒');
  turn();
  a.location='B501';
  act('a','skill',{to:2,item:'金条'});
  assert.equal(view('a').loot.canGold,true);
  act('a','gold');
  act('a','pick',{item:'水'});
  assert.equal(view('a').loot.canGold,false);
  assert.throws(()=>act('a','gold'),/赠礼/);
  assert.deepEqual(room.game.spent,['金条']);
  act('a','cancelGift');
  assert.equal(view('a').loot.canGold,true);
  act('a','rocket',{room:'B701'});
  assert.throws(()=>act('a','skill',{to:2,item:'火箭筒'}),/已安排使用/);
  act('a','rocket',{room:''});
  act('a','skill',{to:2,item:'火箭筒'});
  assert.throws(()=>act('a','rocket',{room:'B701'}),/赠礼/);
  assert.equal(a.plan.rocket,'');
});

test('交易仅保留同名牌一张，撤回、拒绝、替换和接受同步释放，空投计重不重复', () => {
  const {a,b,act,give,view}=table();
  a.location='101';
  a.bag.push('刀','刀'); a.bundle.push(['刀','刀']);
  give(a,'刀','垃圾');
  act('a','offer',{to:2,item:'刀'});
  assert.equal(view('a').loot.free.刀,2);
  act('a','discard',{item:'刀'});
  assert.equal(view('a').weight,2);
  assert.deepEqual(a.bundle,[['刀','刀']]);
  act('a','discard',{item:'刀'});
  assert.deepEqual(a.bundle,[]);
  assert.throws(()=>act('a','discard',{item:'刀'}),/交易/);
  act('a','offer',{to:2,item:'垃圾'});
  assert.equal(view('a').loot.free.刀,1);
  assert.equal(view('a').loot.free.垃圾,0);
  act('b','reject',{from:1});
  assert.equal(view('a').loot.free.垃圾,1);
  act('a','offer',{to:2,item:'刀'});
  act('a','reject',{from:1});
  assert.equal(view('a').loot.free.刀,1);
  act('a','offer',{to:2,item:'刀'});
  act('b','accept',{from:1});
  assert.deepEqual(b.bag,['刀']);
  assert.deepEqual(a.bag,['垃圾']);
  act('a','offer',{to:3,item:'垃圾'});
  assert.deepEqual(view('a').trades,[]);
  assert.equal(view('a').loot.free.垃圾,1);
});

test('回收装置仅对行动者说明原因，待赠仍可用，超重与未完成选牌不耗次数', () => {
  const {room,a,b,act,give,finish,view}=table();
  const device='循环回收装置';
  give(a,device);
  const loot=()=>view('a').loot;
  assert.equal(loot().recycleReason,'');
  room.phase='turn';room.current=1;
  assert.match(loot().recycleReason,/移动/);
  act('a','move',{path:['B503']});
  assert.match(loot().recycleReason,/暂无可回收的道具/);
  assert.throws(()=>act('a','recycle'),/暂无可回收的道具/);
  room.game.spent.push('药片');
  room.current=2;
  assert.equal(loot().canRecycle,false);
  assert.equal(loot().recycleReason,'');
  room.current=1;
  act('a','skill',{to:2,item:device});
  act('b','donate',{stat:'power'});
  assert.equal(loot().free[device],0);
  assert.equal(loot().canRecycle,true);
  a.choices=['绳索'];
  assert.match(loot().recycleReason,/垃圾场/);
  assert.throws(()=>act('a','recycle'),/垃圾场/);
  a.choices=[];a.goldOpen=true;
  assert.equal(loot().canRecycle,false);
  assert.match(loot().recycleReason,/金条/);
  a.goldOpen=false;
  give(a,'垃圾','垃圾','垃圾');
  assert.match(loot().recycleReason,/超重/);
  assert.throws(()=>act('a','recycle'),/超重/);
  assert.equal(a.recycled,false);
  act('a','discard',{item:'垃圾'});
  act('a','discard',{item:'垃圾'});
  act('a','recycle');
  assert.equal(a.recycled,true);
  assert.deepEqual(a.bag,[device,'垃圾','药片']);
  assert.match(loot().recycleReason,/本轮已用完回收机会/);
  assert.throws(()=>act('a','recycle'),/本轮已用完回收机会/);
  finish();
  assert.deepEqual(a.bag,['垃圾','药片']);
  assert.deepEqual(b.bag,[device]);
});
