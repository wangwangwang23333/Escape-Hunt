'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const sheets = require('../server/sheets.cjs');
const bots = require('../server/bots.cjs');
const stock = require('../server/stock.cjs');

// Fixture controls only the opening inventory and the public round. Each
// pickup, discard, draw and settlement still goes through its real handler.
function setup(data={},round=1,job='入殓师') {
  const room={
    phase:'turn', round, rounds:6, version:1, current:10, order:[10,1], finished:[],
    guided:true, hazards:[], report:[], history:[], sheets:new Map(), game:{itemStage:true},
    examples:[{id:'bot',seat:10,bot:true}], players:new Map([['other',{id:'other',seat:1}]]),
    personal:new Map([['other',{job:'暗影使者'}]])
  };
  sheets.init(room,new Map([['bot',job]]));
  const bot=room.sheets.get('bot');
  Object.assign(room.sheets.get('other'),{ready:true,location:'103'});
  Object.assign(bot,{ready:true,location:'104'},data);
  sheets.onRound(room);
  return {room,bot,play(target){
    bot.forced=target;
    bots.play(room,'bot');
    sheets.validateDone(room,'bot');
  }};
}

test('按实际释放的一格负重取舍，宁可放下两瓶空投果汁也不丢掉霰弹枪',()=>{
  const {room,bot}=setup({load:1,bag:['果汁','果汁','霰弹枪'],bundle:[['果汁','果汁']]});
  room.phase='talk';
  bots.prepare(room);
  assert.deepEqual(bot.bag,['霰弹枪']);
  assert.deepEqual(bot.bundle,[]);
  assert.deepEqual(room.game.stock['104'],['果汁','果汁']);
});

test('停机坪先比较可见物资，满包不浪费空投，看到更好的地面装备才腾位置',()=>{
  const {room,bot,play}=setup({load:1,bag:['手枪']});
  room.game.stock['202']=['霰弹枪'];
  play('202');
  assert.deepEqual(bot.bag,['霰弹枪']);
  assert.deepEqual(room.game.stock['202'],['手枪']);
  assert.equal(room.game.drops.length,1);
  assert.equal(bot.claimed,false);
  assert.equal(stock.weight(bot),1);
});

test('金条在免费抽牌后再决定是否使用，已抽到枪或药片时保留，末轮优先回血',()=>{
  for(const [round,location,start,cards,spend] of [
    [1,'B107','B106',['霰弹枪','手枪','手枪'],false],
    [1,'B107','B106',['刀','刀','刀'],true],
    [6,'B107','B106',['刀','刀','刀'],false],
    [6,'B301','B302',['药片','药片','肾上腺素'],false]
  ]){
    const {room,bot,play}=setup({location:start,hp:3,bag:['金条']},round);
    room.game.stock[location]=cards;
    play(location);
    assert.equal(bot.lastDraw.cards.length,2);
    assert.equal(room.game.spent.includes('金条'),spend);
    assert.equal(bot.bag.includes('金条'),!spend);
    assert.equal(bot.goldOpen,false);
  }
});

test('雇佣兵的刀算枪且免重，既不花金条追枪，也不靠普通果汁赌掉装备',()=>{
  const armed=setup({location:'B106',load:1,bag:['金条']},1,'雇佣兵');
  armed.room.game.stock.B107=['刀','刀','刀'];
  armed.play('B107');
  assert.deepEqual(armed.bot.bag,['金条','刀','刀']);
  const risky=setup({bag:['刀','果汁']},1,'雇佣兵');
  assert.equal(sheets.resolve(risky.room),'items');
  assert.equal(risky.bot.plan.items.juice,0);
});

test('非末轮保留只能恢复一血的最后一片药，末轮用足；金条不替代零血自救',()=>{
  for(const round of [1,6]){
    const {room,bot}=setup({location:'B204',hp:7,bag:['药片','药片','果汁']},round);
    assert.equal(sheets.resolve(room),'items');
    assert.equal(bot.plan.items.pills,round===6?2:1);
    if(round===1)assert.equal(bot.plan.items.juice,0);
  }
  for(const hp of [1,7]){
    const {room,bot}=setup({hp,load:1,bag:['药片','金条']},6);
    room.phase='talk';
    bots.prepare(room);
    assert.deepEqual(bot.bag,['药片']);
  }
});

test('猎犬跳过自己近期确认的空堆，不读取其他座位的观察',()=>{
  for(const seat of [1,10]){
    const {room,bot,play}=setup({location:'B103',bag:['粮食']},2,'驯兽师');
    room.game.botVisits={[seat]:{'101':{round:1,empty:true}}};
    play('B104');
    assert.equal(bot.used.dog,1);
    assert.equal(bot.bag.includes('水'),seat!==10);
  }
});
