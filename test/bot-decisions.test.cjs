'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const sheets = require('../server/sheets.cjs');
const bots = require('../server/bots.cjs');
const stock = require('../server/stock.cjs');
const {floor} = require('../public/routes.mjs');

function table(job, data={}, {round=1, hazards=[], itemStage=true}={}) {
  const room={
    phase:'turn', round, rounds:6, version:2, current:10, order:[10,1], finished:[],
    guided:true, hazards, report:[], history:[], sheets:new Map(), game:{itemStage},
    examples:[{id:'bot',seat:10,bot:true}], players:new Map([['phone',{id:'phone',seat:1}]]),
    personal:new Map([['phone',{job:'暗影使者'}]])
  };
  sheets.init(room,new Map([['bot',job]]));
  const bot=room.sheets.get('bot'), other=room.sheets.get('phone');
  Object.assign(other,{ready:true,location:'103'});
  Object.assign(bot,{ready:true,location:'B102'},data);
  sheets.onRound(room);
  function play(forced){
    if(forced)bot.forced=forced;
    bots.play(room,'bot');
    sheets.validateDone(room,'bot');
  }
  return {room,bot,other,play};
}

test('人机领袖在顺位确认后只移自己，暗影、抽牌中和已调整时均不干预',()=>{
  const {room,bot}=table('意见领袖');
  room.phase='talk';room.order=[1,10];room.game.initiative={pending:true};
  bots.prioritize(room);assert.deepEqual(room.order,[1,10]);
  room.game.initiative.pending=false;
  bot.shadow=true;bots.prioritize(room);assert.deepEqual(room.order,[1,10]);
  bot.shadow=false;bots.prioritize(room);assert.deepEqual(room.order,[10,1]);
  assert.ok(bot.plan.orderSet);
  room.order=[1,10];bots.prioritize(room);assert.deepEqual(room.order,[1,10]);
});

test('毒区控制室优先保命，预告与轰炸不读取其他人的背包或位置',()=>{
  const {room,bot,other,play}=table('预言家',{bag:['火箭筒']},{hazards:['B1']});
  room.players.get('phone').score=2;
  for(const key of ['location','bag','power','speed','load','job','hp']){
    Object.defineProperty(other,key,{get(){throw Error('越权读取 '+key)}});
  }
  play('B101');
  assert.deepEqual(room.game.safe,['B101']);
  assert.equal(bot.plan.control,'B101');
  assert.ok(bot.plan.rocket && bot.plan.rocket!=='B101');
  assert.deepEqual(bot.plan.forecast,[1]);
  assert.notEqual(bot.plan.vote,'B1');
});

test('人机预言家保留早期名额，按公开血量预告，跳过肾上腺素和暗影，末轮可批量使用',()=>{
  for(const [round,spent,expected] of [[1,0,[]],[4,0,[3]],[5,0,[3,2]],[6,0,[3,2,1]],[6,2,[3]],[6,3,[]]]){
    const {room,bot,other,play}=table('预言家',{used:{predict:spent}},{round});
    room.players.get('phone').score=8;
    for(const [n,hp] of [[2,7],[3,5],[4,1],[5,0]]){
      const id='p'+n;
      room.players.set(id,{id,seat:n,score:hp});
      room.order.push(n);
      room.sheets.set(id,{...other,seat:n,hp:10-hp,shadow:n===5,boost:n===4});
    }
    play('B103');
    assert.deepEqual(bot.plan.forecast,expected,'第 '+round+' 轮，已用 '+spent);
    assert.equal(bot.used.predict,spent+expected.length);
  }
});

test('空投或武器库允许真实超重取舍，雇佣兵满负重仍可拿免重武器',()=>{
  const air=table('入殓师',{location:'104',load:1,bag:['绳索']});
  air.play('202');
  assert.deepEqual(air.bot.bundle,[['刀','刀']]);
  assert.deepEqual(air.bot.bag,['刀','刀']);
  assert.equal(stock.weight(air.bot),1);
  const {bot,play}=table('雇佣兵',{location:'B106',load:1,bag:['水']});
  play('B107');
  assert.equal(bot.lastDraw.cards.length,2);
  assert.equal(bot.bag.length,3);
  assert.equal(stock.weight(bot),1);
  const light=table('入殓师',{bag:['垃圾','药片','金条','防毒面具'],load:3},{round:5});
  light.play('B103');
  assert.deepEqual(light.bot.bag,['药片','金条','防毒面具']);
});

test('没有负重空间时保留猎犬次数，有空位时先取缺失的水',()=>{
  for(const load of [1,2]){
    const {bot,play}=table('驯兽师',{bag:['粮食'],load});
    play('B101');
    assert.equal(bot.used.dog||0,load-1);
    assert.equal(bot.bag.includes('水'),load===2);
  }
});

test('重伤避开激光室，投票避开自己所在的未中毒楼层',()=>{
  const {bot,play}=table('入殓师',{location:'B104',hp:1,speed:2});
  play();
  assert.equal(bot.hp,1);
  assert.ok(!bot.plan.path.includes('102'));
  assert.notEqual(bot.plan.vote,floor(bot.location));
});

test('化学家优先降低脚下毒气，黑客可远程解毒并关闭其他房间',()=>{
  const poisoned = {hazards:['B2']}, data={location:'B202'};
  const chem = table('化学家',data,poisoned);
  chem.play('B203');assert.equal(chem.bot.plan.chem,'B203');
  const safe = table('化学家',data);
  safe.play('B203');assert.equal(safe.bot.plan.chem,'plus');
  const hack = table('黑客',data,poisoned);
  hack.play('B203');
  assert.equal(hack.bot.used.remote,1);
  assert.deepEqual(hack.bot.clearedGas,['B203']);
  assert.equal(hack.bot.used.block,1);
  assert.notEqual(hack.bot.plan.blockedRoom,hack.bot.location);
});

test('人机慈善家只在有可送道具时赠给真人，须等待对方选择基因',()=>{
  const {room,bot,other,play}=table('慈善家',{bag:['果汁','垃圾']});
  play('B103');room.finished=[10,1];
  assert.deepEqual(bot.plan.gift,{to:1,from:10,item:'果汁'});
  assert.match(sheets.blockers(room),/赠礼/);
  sheets.modify(room,'phone',{op:'donate',stat:'power'});
  assert.equal(sheets.blockers(room),'');
  sheets.resolve(room);
  assert.ok(other.bag.includes('果汁'));
  assert.equal(bot.power,4);
});

test('根据毒气和水粮实际伤害用药，旧模式也可在零血时自救',()=>{
  for(const itemStage of [false,true]){
    const {room,bot}=table('入殓师',{hp:4,bag:['药片','药片','肾上腺素']},
      {round:2,hazards:['B1'],itemStage});
    const phase=sheets.resolve(room);
    if(itemStage){
      assert.equal(phase,'items');
      assert.equal(bot.hp,0);
      assert.deepEqual(bot.plan.items,{pills:2,adrenaline:true,juice:0,choices:[]});
      assert.equal(sheets.continueSettlement(room,true),'review');
    }else assert.equal(phase,'review');
    assert.equal(bot.hp,4);
    assert.equal(bot.nextBoost,true);
    assert.deepEqual(bot.bag,[]);
  }
});

test('考虑催眠回复和下轮时机，血量充足时保留药片，末轮不浪费肾上腺素',()=>{
  for(const round of [1,5,6]){
    const {room,bot}=table('入殓师',{hp:8,location:'B204',bag:['药片','肾上腺素']},{round});
    Object.assign(bot.plan,{hypno:true,moved:true});
    assert.equal(sheets.resolve(room),'items');
    assert.equal(bot.plan.items.pills,Number(round===6));
    assert.equal(bot.plan.items.adrenaline,round===5);
  }
});

test('饮品师即使零血也只给自己安排一瓶，普通职业保金条但零血会尝试自救',()=>{
  for(const hp of [3,0]){
    const mixer=table('饮品师',{hp});
    assert.equal(sheets.resolve(mixer.room),'items');
    const {choices,juice}=mixer.bot.plan.items;
    assert.equal(juice,1);
    assert.equal(choices.length,1);
    const [{to,faces}]=choices;
    assert.equal(to,10);
    assert.equal(new Set(faces).size,3);
    assert.ok(faces.includes(6)&&!faces.includes(1));
  }
  for(const hp of [9,0]){
    const {room,bot}=table('入殓师',{hp,bag:['金条','果汁']});
    assert.equal(sheets.resolve(room),'items');
    assert.equal(bot.plan.items.juice,Number(hp===0));
  }
});

test('同一起点和负重条件下，谨慎人机先找餐厅，进取人机先去武器库',()=>{
  for(const [style,expected] of [['cautious','B204'],['aggressive','B107']]){
    const {room,bot,play}=table('入殓师',{location:'B105',speed:2},{round:2});
    room.game.botStyle=style;
    play();
    assert.equal(bot.location,expected);
    assert.notEqual(bot.plan.vote,floor(bot.location));
  }
});

test('投票只剩药房和酒窖两层时，谨慎人机留药房，进取人机封热门层',()=>{
  for(const [style,expected] of [['cautious','B6'],['aggressive','B3']]){
    const {room,bot,play}=table('入殓师',{hp:7},{round:3,hazards:['2F','1F','B1','B2','B4','B5','B7']});
    room.game.botStyle=style;
    play('B103');
    assert.equal(bot.plan.vote,expected);
  }
});

test('开局与成长随风格分配，混合局按实际座号取风格，富豪保留初始金条',()=>{
  for(const [style,opening,grown] of [
    ['cautious',[2,4,4],[2,5,5]],['aggressive',[5,3,2],[6,3,3]]
  ]){
    const {room,bot}=table('预言家',{ready:false});
    room.phase='talk';
    room.game.botStyle='mixed';room.game.botStyles={10:style};
    bots.prepare(room);
    assert.deepEqual([bot.power,bot.speed,bot.load],opening);
    bot.points=2;
    bots.prepare(room);
    assert.deepEqual([bot.power,bot.speed,bot.load],grown);
    const rich=table('富豪',{ready:false});
    rich.room.phase='talk';rich.room.game.botStyle=style;
    bots.prepare(rich.room);
    assert.deepEqual(rich.bot.bag,['金条','金条','金条']);
  }
});

test('同样道具按风格决定冒险程度，均衡沿用原策略，所有风格零血优先自救',()=>{
  for(const [style,juice,adrenaline] of [
    [undefined,1,false],['balanced',1,false],['cautious',0,false],['aggressive',2,true]
  ]){
    const {room,bot}=table('入殓师',{bag:['果汁','果汁','肾上腺素']});
    room.game.botStyle=style;
    assert.equal(sheets.resolve(room),'items');
    assert.deepEqual(bot.plan.items,{pills:0,adrenaline,juice,choices:[]});
    const urgent=table('入殓师',{hp:0,bag:['金条','果汁']});
    urgent.room.game.botStyle=style;
    assert.equal(sheets.resolve(urgent.room),'items');
    assert.equal(urgent.bot.plan.items.juice,1);
  }
});

test('职业起手能走到目标物资区，黑客留技能至有威胁的轮次，末轮可远程重分速度',()=>{
  const opener=table('雇佣兵',{ready:false});
  opener.room.phase='talk';
  opener.room.game.botStyle='aggressive';
  bots.prepare(opener.room);
  assert.equal(opener.bot.location,'103');
  const first=table('黑客');
  first.play('B103');
  assert.equal(first.bot.used.remote,undefined);
  assert.equal(first.bot.used.block,undefined);
  const late=table('黑客',{speed:4,power:3,bag:['火箭筒']},{round:6});
  late.play('B103');
  assert.deepEqual([late.bot.speed,late.bot.power,late.bot.used.remote],[1,6,1]);
  assert.ok(late.bot.plan.blockedRoom);
  assert.notEqual(late.bot.plan.blockedRoom,late.bot.location);
  assert.notEqual(late.bot.plan.blockedRoom,late.bot.plan.rocket);
  const last=table('黑客',{}, {round:4});
  last.room.finished=[1];last.room.order=[1,10];
  last.play('B103');
  assert.equal(last.bot.used.block,undefined);
});

test('催眠师能把未行动者引到本轮轰炸目标，已行动者不再是候选',()=>{
  const {bot,other,play}=table('催眠师',{hp:9,bag:['火箭筒']});
  other.location='B104';
  play();
  assert.ok(bot.plan.rocket);
  assert.notEqual(bot.plan.rocket,bot.location);
  assert.equal(bot.used.hypnosis,1);
  assert.equal(other.forced,bot.plan.rocket);
  assert.equal(other.plan.hypno,true);
  assert.equal(bot.plan.hypno,false);
  const finished=table('催眠师',{bag:['火箭筒']});
  finished.room.finished=[1];finished.room.order=[1,10];
  finished.play('B103');
  assert.ok(finished.bot.plan.rocket);
  assert.equal(finished.bot.used.hypnosis,undefined);
});

test('私家侦探武力足够时根据公开生命追击领先者，不重复跟踪同一人',()=>{
  const {room,bot,other,play}=table('私家侦探',{power:5,bag:['手枪']});
  room.players.get('phone').score=9;
  room.players.set('behind',{id:'behind',seat:2,score:3});
  room.sheets.set('behind',{...structuredClone(other),seat:2,location:'B205'});
  room.order=[2,1,10];room.finished=[2,1];
  play();
  assert.equal(bot.used.track,1);
  assert.deepEqual(bot.targeted,[1]);
  assert.equal(bot.location,other.location);
  const repeat=table('私家侦探',{power:5,bag:['手枪'],targeted:[1]});
  repeat.room.order=[1,10];repeat.room.finished=[1];
  repeat.play();
  assert.equal(repeat.bot.used.track,undefined);
});

test('餐厅免水粮时猎犬优先补枪，慈善家不把关键武器拱手送人',()=>{
  const dog=table('驯兽师',{location:'B203'},{round:3});
  dog.play('B204');
  assert.equal(dog.bot.used.dog,1);
  assert.ok(dog.bot.bag.some(x=>['刀','手枪','霰弹枪'].includes(x)));
  const charity=table('慈善家',{bag:['手枪','手枪']});
  charity.play('B103');
  assert.equal(charity.bot.plan.gift,undefined);
});
