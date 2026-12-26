'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {ids, spawn, pathTo} = require('../public/routes.mjs');
const sheets = require('../server/sheets.cjs');

// Exercise the same move, ability, draw and settlement operations as a phone.
// Fixed roles and origins leave the deck shuffle and relic selection random.
function table(...jobs) {
  const players = new Map(jobs.map((job,i) => [i+1,{id:i+1,seat:i+1,job}]));
  const room = {
    players, personal:new Map(players), sheets:new Map(), examples:[], game:{}, hazards:[],
    phase:'talk', round:1, rounds:6, current:null, order:[...players.keys()], finished:[]
  };
  sheets.init(room);
  sheets.onRound(room);
  const view = seat => sheets.view(room,seat);
  const act = (seat,op,data={}) => sheets.modify(room,seat,{op,...data});
  const build = (seat,location,power=0,speed=4) =>
    act(seat,'build',{location,power,speed,load:10-power-speed});
  function arrive(seat,target) {
    room.phase='turn';
    room.current=seat;
    const {location,travel}=view(seat);
    act(seat,'move',{path:pathTo(location,target,travel)});
  }
  function next() {
    room.round++;
    room.phase='talk';
    room.current=null;
    room.finished=[];
    sheets.onRound(room);
  }
  return {room,stock:room.game.stock,view,act,build,arrive,next};
}

const decks={
  '101':[4,{水:10}],
  B107:[2,{刀:5,手枪:2,霰弹枪:1}],
  B206:[2,{金条:4}],
  B301:[2,{药片:3,肾上腺素:3}],
  B501:[3,{水:5,粮食:5,刀:3,果汁:2,药片:2,肾上腺素:2,手枪:1,金条:1,霰弹枪:1}],
  B503:[5,{垃圾:20,绳索:1,防毒面具:1,火箭筒:1,次元口袋:1,循环回收装置:1}],
  B505:[4,{粮食:10}],
  B601:[2,{果汁:6}]
};
const cards = counts => Object.entries(counts).flatMap(([name,n])=>Array(n).fill(name)).sort();

test('§14.1 从出生点逐间走到全部 42 个终点，逐项核对初始牌堆、抽取上限、余牌和重复抽卡',()=>{
  assert.equal(ids.length,42);
  for (const id of ids) {
    const {stock,build,arrive,view,act}=table('暗影使者');
    const from=spawn.find(start=>start!==id && pathTo(start,id).length<=4);
    assert.ok(from,id);
    build(1,from);
    assert.equal(view(1).loot.canDraw,false,id);
    arrive(1,id);
    const [limit,counts]=decks[id]||[0,{}];
    const initial=cards(counts);
    assert.deepEqual([...stock[id]].sort(),initial,id);
    assert.equal(view(1).loot.limit,limit,id);
    assert.equal(view(1).loot.canDraw,limit>0,id);
    assert.throws(()=>act(1,'draw',{count:limit+1}),undefined,id);
    if (!limit) continue;
    const indices=Array.from({length:limit},(_,i)=>i);
    act(1,'draw',{count:limit,indices});
    const {bag,loot,lastDraw}=view(1);
    assert.equal(stock[id].length,initial.length-limit,id);
    assert.equal(lastDraw.cards.length,limit,id);
    assert.deepEqual([...stock[id],...bag,...(loot.choose||[])].sort(),initial,id);
    if (loot.choose) act(1,'keep',{items:loot.choose.slice(0,2)});
    assert.throws(()=>act(1,'draw',{count:1}),/无法继续抽卡/,id);
  }
});

test('黑客关闭所有有物资的房间时不扣费、不消耗牌堆，空投和散牌也不能领取',()=>{
  for (const id of [...Object.keys(decks),'B701','202']) {
    const {room,stock,build,arrive,view,act}=table('黑客','富豪');
    build(1,'103');
    build(2,spawn.find(from=>pathTo(from,id).length<=4));
    stock.B701.push('药片');
    stock['202'].push('绳索');
    const before=structuredClone(stock);
    arrive(1,'104');
    act(1,'skill',{mode:'block',room:id});
    arrive(2,id);
    const {loot}=view(2);
    assert.equal(loot.blocked,true,id);
    assert.deepEqual([loot.canGold,loot.canDraw,loot.drops,loot.ground],[false,false,[],[]],id);
    assert.throws(()=>act(2,'draw',{count:1}),/无法继续抽卡/,id);
    assert.throws(()=>act(2,'gold'),/无法使用金条/,id);
    assert.throws(()=>act(2,'air',{round:1}),/不可领取/,id);
    assert.throws(()=>act(2,'take',{item:'绳索'}),/不可拾取/,id);
    assert.deepEqual(stock,before,id);
    assert.deepEqual(room.game.spent,[],id);
    assert.equal(room.game.drops.length,1,id);
  }
});

test('202 六轮空投累积、到达顺序、职业免重和地面拾取互相独立',()=>{
  const {room,stock,view,build,arrive,act,next}=table('富豪','雇佣兵','饮品师','暗影使者');
  for (const seat of room.order) build(seat,'103');
  arrive(1,'202');
  act(1,'discard',{item:'金条'});
  act(1,'discard',{item:'金条'});
  arrive(2,'202');
  act(2,'air',{round:1});
  assert.deepEqual(view(2).bag,['刀','刀']);
  assert.equal(view(2).weight,0);
  act(2,'take',{item:'金条'});
  assert.equal(view(2).weight,1);
  assert.deepEqual(stock['202'],['金条']);
  for(let n=2;n<=6;n++) next();
  arrive(3,'202');
  assert.deepEqual(view(3).loot.drops.map(d=>d.items),
    [['果汁','果汁'],['水','粮食'],['手枪'],['肾上腺素'],['药片']]);
  act(3,'air',{round:2});
  assert.equal(view(3).weight,0);
  assert.equal(view(3).bag.length,4);
  assert.throws(()=>act(3,'air',{round:4}),/不可领取/);
  arrive(4,'202');
  assert.throws(()=>act(4,'air',{round:2}),/不可领取/);
  act(4,'air',{round:3});
  assert.equal(view(4).weight,1);
  act(4,'take',{item:'金条'});
  assert.equal(view(4).weight,2);
  assert.deepEqual(view(4).bag,['水','粮食','金条']);
  assert.deepEqual(stock['202'],[]);
  assert.deepEqual(room.game.drops.map(d=>d.round),[4,5,6]);
});

test('B701 两人死亡后转移全部遗物，原地无残留，暗影不能抽，下轮两位存活者依次抽 3 张和 2 张',()=>{
  const {room,stock,view,build,arrive,act,next}=table('富豪','驯兽师','饮品师','雇佣兵','黑客');
  for(const seat of room.order) build(seat,'B603');
  build(2,'B603',9,1);
  for(const seat of [1,2,3]) arrive(seat,'B602');
  for(const seat of [4,5]) arrive(seat,'B604');
  assert.deepEqual(stock.B701,[]);
  assert.equal(sheets.resolve(room),'review');
  const loot=cards({金条:3,果汁:2});
  assert.deepEqual([...stock.B701].sort(),loot);
  assert.deepEqual(stock.B602,[]);
  assert.doesNotMatch(room.report.join(' '),/金条|果汁|B701/);
  for(const seat of [1,3]) {
    const {location,shadow,bag,bundle}=view(seat);
    assert.deepEqual([location,shadow,bag,bundle],['B701',true,[],[]]);
  }
  next();
  arrive(1,'B602');
  assert.throws(()=>act(1,'draw',{count:1}),/暗影/);
  arrive(4,'B701');
  assert.equal(view(4).loot.limit,3);
  assert.throws(()=>act(4,'draw',{count:4}),/上限/);
  act(4,'draw',{count:3,indices:[4,0,2]});
  assert.equal(stock.B701.length,2);
  arrive(5,'B701');
  assert.equal(view(5).loot.limit,2);
  act(5,'draw',{count:2,indices:[0,1]});
  assert.deepEqual([...view(4).bag,...view(5).bag].sort(),loot);
  assert.deepEqual(stock.B701,[]);
});

test('入殓师在首轮出生战斗和常规结算都有遗物时只收 1 张，负重逐人增加，次轮恢复收取',()=>{
  const {room,stock,view,build,arrive,act,next}=table('富豪','驯兽师','饮品师','入殓师');
  build(1,'B603');
  build(2,'B603',9,1);
  build(3,'B402',0,5);
  build(4,'B307');
  const load=view(4).load;
  room.game.openingPending=true;
  sheets.openingBattle(room);
  assert.deepEqual(view(4).bag,['金条']);
  assert.equal(view(4).load,load+1);
  assert.deepEqual(stock.B701,['金条','金条']);
  arrive(1,'B601');
  arrive(2,'B602');
  arrive(3,'B602');
  arrive(4,'B308');
  assert.equal(sheets.resolve(room),'review');
  assert.equal(view(3).shadow,true);
  assert.equal(view(4).load,load+2);
  assert.deepEqual(view(4).bag,['金条']);
  assert.deepEqual([...stock.B701].sort(),cards({金条:2,果汁:2}));
  next();
  room.current=2;
  room.phase='turn';
  act(2,'skill',{room:'B701'});
  const [retrieved]=view(2).bag;
  assert.ok(retrieved);
  arrive(2,'B603');
  room.sheets.get(2).hp=1;
  assert.equal(sheets.resolve(room),'review');
  assert.equal(view(4).load,load+3);
  assert.deepEqual(view(4).bag,['金条',retrieved]);
  assert.deepEqual([...stock.B701,retrieved].sort(),cards({金条:2,果汁:2}));
});

test('B701 只在最终判死时收牌，归零获救者保留背包，死者的整份空投转入遗物，已消耗卡留在消耗堆',()=>{
  const {room,stock,view,build,arrive,act,next}=table('富豪','饮品师','雇佣兵');
  build(1,'B303');
  build(2,'103');
  build(3,'B307');
  room.game.interactive=true;
  room.game.itemStage=true;
  room.version=1;
  room.sheets.get(1).hp=1;
  room.sheets.get(2).hp=1;
  next();
  arrive(1,'B301');
  act(1,'gold');
  act(1,'pick',{item:'药片'});
  act(1,'vote',{level:'B3'});
  arrive(2,'202');
  act(2,'air',{round:1});
  assert.equal(view(2).weight,1);
  arrive(3,'B308');
  assert.equal(sheets.resolve(room),'rations');
  assert.deepEqual([view(1).hp,view(2).hp],[0,1]);
  assert.deepEqual(stock.B701,[]);
  room.version++;
  for(const seat of room.order)
    sheets.chooseRation(room,seat,{water:false,food:false,expectedVersion:room.version});
  assert.equal(sheets.continueSettlement(room),'items');
  assert.deepEqual([view(1).hp,view(2).hp],[0,0]);
  assert.deepEqual(stock.B701,[]);
  room.version++;
  for(const seat of room.order)
    sheets.chooseItems(room,seat,{pills:Number(seat===1),adrenaline:false,juice:0,choices:[],expectedVersion:room.version});
  assert.equal(sheets.continueSettlement(room),'review');
  assert.deepEqual([view(1).hp,view(1).shadow,view(1).bag],[2,false,['金条','金条']]);
  assert.deepEqual([view(2).hp,view(2).shadow,view(2).bag,view(2).bundle],[0,true,[],[]]);
  assert.deepEqual([...stock.B701].sort(),cards({果汁:2,刀:2}));
  assert.deepEqual(stock['202'],[]);
  assert.deepEqual(room.game.spent,['金条','药片']);
});
