'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {respond, propose} = require('../server/bot-trade.cjs');
const sheets = require('../server/sheets.cjs');
const stock = require('../server/stock.cjs');

function table({round=3, job='黑客', extraBot=false}={}) {
  const room = {
    guided:true, phase:'talk', remaining:null, round:1, rounds:6, order:[1,2,3], hazards:[], finished:[],
    players:new Map([['a',{id:'a',seat:1}],['b',{id:'b',seat:2}]]),
    examples:[{id:'c',seat:3,bot:true}], personal:new Map([['a',{job:'驯兽师'}],['b',{job:'私家侦探'}]]),
    sheets:new Map(), game:{}
  };
  const jobs = new Map([['c',job]]);
  if (extraBot) {
    room.examples.push({id:'d',seat:4,bot:true});
    room.order.push(4);
    jobs.set('d','预言家');
  }
  sheets.init(room,jobs);
  sheets.onRound(room);
  for (const id of room.sheets.keys()) sheets.modify(room,id,{op:'build',location:'103',power:3,speed:4,load:3});
  room.round=round;
  sheets.onRound(room);
  return room;
}

function offer(room, who, item, to=3) {
  if (item !== '顺位卡') room.sheets.get(who).bag.push(item);
  sheets.modify(room,who,{op:'offer',item,to});
  return room.game.trades.at(-1).id;
}

test('顺位只换靠前，撤回、改报、改序和重复定时答复均不会误换', () => {
  const room=table();
  const old=offer(room,'a','顺位卡');
  const current=offer(room,'a','顺位卡');
  const other=offer(room,'b','顺位卡');
  assert.equal(respond(room,old),0);
  assert.equal(respond(room,current),1);
  assert.deepEqual(room.order,[3,2,1]);
  assert.equal(respond(room,other),0);
  assert.equal(respond(room,current),0);
  const worse=offer(room,'b','顺位卡');
  assert.equal(respond(room,worse),1);
  assert.match(room.sheets.get('b').plan.tradeReply.text,/拒绝/);
  assert.deepEqual(room.order,[3,2,1]);
  const withdrawn=offer(room,'a','金条');
  sheets.modify(room,'a',{op:'reject',from:1,tradeId:withdrawn});
  assert.equal(respond(room,withdrawn),0);
  assert.deepEqual(room.sheets.get('a').bag,['金条']);
});

test('逐笔复核背包，拒绝垃圾、重复装备、无后续回合的肾上腺素与无用余粮', () => {
  const room=table({round:6}), s=room.sheets.get('c');
  s.bag=['防毒面具'];
  for (const item of ['垃圾','防毒面具','肾上腺素']) {
    assert.equal(respond(room,offer(room,'a',item)),1);
    assert.deepEqual(s.bag,['防毒面具']);
  }
  offer(room,'a','水');
  offer(room,'b','水');
  assert.equal(respond(room),2);
  assert.deepEqual(s.bag,['防毒面具','水']);
  s.revived=true;
  respond(room,offer(room,'a','粮食'));
  assert.deepEqual(s.bag,['防毒面具','水']);
  s.revived=false;
  offer(room,'a','金条');
  offer(room,'b','药片');
  respond(room);
  assert.deepEqual(s.bag,['防毒面具','水','金条']);
  assert.deepEqual(room.game.trades,[]);
  assert.equal(sheets.blockers(room),'');
});

test('残血时用药替掉垃圾，保留打包空投、已有交易与最后一份水粮', () => {
  const room=table(), s=room.sheets.get('c');
  s.hp=4;
  s.bag=['垃圾','水','刀','粮食'];
  s.bundle=[['刀','粮食']];
  respond(room,offer(room,'a','药片'));
  assert.deepEqual(s.bag,['水','刀','粮食','药片']);
  assert.deepEqual(s.bundle,[['刀','粮食']]);
  assert.deepEqual(room.game.stock['103'],['垃圾']);
  assert.equal(stock.over(s),false);
  s.bag=['水','水','粮食','手枪'];
  s.bundle=[['水','水']];
  respond(room,offer(room,'a','药片'));
  assert.deepEqual(s.bundle,[['水','水']]);
  assert.deepEqual(s.bag,['水','水','粮食','手枪']);
  s.bag=['水','水','刀'];
  s.bundle=[];
  sheets.modify(room,'c',{op:'offer',to:1,item:'水'});
  respond(room,offer(room,'b','粮食'));
  assert.deepEqual(s.bag,['水','水','刀']);
  assert.equal(room.game.trades[0].from,3);
});

test('职业免重和次元口袋沿用道具规则，预留格优先补齐缺粮', () => {
  const room=table({job:'雇佣兵'}), s=room.sheets.get('c');
  s.bag=['水','金条'];
  respond(room,offer(room,'a','水'));
  respond(room,offer(room,'a','粮食'));
  respond(room,offer(room,'b','霰弹枪'));
  assert.deepEqual(s.bag,['水','金条','粮食','霰弹枪']);
  assert.equal(stock.weight(s),s.load);
  respond(room,offer(room,'b','次元口袋'));
  respond(room,offer(room,'a','药片'));
  assert.equal(s.bag.includes('药片'),true);
  assert.equal(stock.over(s),false);
});

test('满包主动赠出富余水粮，真人拒绝后不重发，重载与相邻轮都不重复打扰', () => {
  const room=table(), s=room.sheets.get('c');
  s.load=4;
  s.bag=['粮食','水','水','水'];
  room.players.get('a').score=4;
  const first=propose(room);
  assert.deepEqual(first,{id:first.id,from:3,to:1,item:'水'});
  assert.equal(sheets.view(room,'c').loot.free['水'],2);
  assert.deepEqual(sheets.view(room,'b').trades,[]);
  assert.deepEqual(s.bag,['粮食','水','水','水']);
  sheets.modify(room,'a',{op:'reject',from:3,tradeId:first.id});
  assert.equal(propose(structuredClone(room)),null);
  room.round++;
  room.sheets.get('a').hp=4;
  room.sheets.get('b').hp=7;
  sheets.onRound(room);
  const next=propose(room);
  assert.equal(next.to,2);
  sheets.modify(room,'b',{op:'accept',from:3,tradeId:next.id});
  assert.deepEqual(room.sheets.get('b').bag,['水']);
  assert.deepEqual(s.bag,['粮食','水','水']);
  assert.equal(sheets.blockers(room),'');
});

test('人机之间也走同一份交易，回复前不转移物品，不掏空慈善家或拆包', () => {
  const room=table({extraBot:true,round:6}), s=room.sheets.get('c');
  room.examples[1].score=4;
  s.bag=['粮食','粮食','水','药片'];
  s.bundle=[['粮食','粮食']];
  assert.equal(propose(room),null);
  s.bundle=[];
  s.bag=['粮食','粮食','水'];
  s.job='慈善家';
  assert.equal(propose(room),null);
  s.job='黑客';
  const trade=propose(room);
  assert.deepEqual(trade,{id:trade.id,from:3,to:4,item:'粮食'});
  assert.deepEqual(room.sheets.get('d').bag,[]);
  assert.equal(respond(room,trade.id),1);
  assert.deepEqual(room.sheets.get('d').bag,['粮食']);
  assert.deepEqual(s.bag,['粮食','水']);
  assert.equal(propose(room),null);
});

test('低血缺粮争取早动，只有按座位公开才参考对方职业，侦探可主动换后手', () => {
  const room=table();
  room.sheets.get('c').hp=5;
  const visible=structuredClone(room);
  visible.game.publicJobSeats=new Map([['b','私家侦探']]);
  for (const r of [room,visible]) {
    Object.defineProperty(r.sheets.get('a'),'location',{get(){throw Error('他人位置不公开')}});
    Object.defineProperty(r.sheets.get('b'),'job',{get(){throw Error('他人后台职业不公开')}});
  }
  const first=propose(room);
  assert.deepEqual(first,{id:first.id,from:3,to:1,item:'顺位卡'});
  assert.equal(propose(visible).to,2);
  assert.deepEqual(room.order,[1,2,3]);
  const detective=table({round:1,job:'私家侦探'});
  detective.order=[3,1,2];
  assert.equal(propose(detective),null);
  detective.sheets.get('c').bag=['霰弹枪'];
  const trade=propose(detective);
  assert.equal(trade.item,'顺位卡');
  assert.equal(trade.from,3);
  assert.equal(trade.to,2);
  assert.deepEqual(detective.order,[3,1,2]);
});

test('持有垃圾的慈善家争取后手，不为抢首位放弃可交换的目标',()=>{
  const room=table({round:1,job:'慈善家'}),s=room.sheets.get('c');
  room.order=[3,1,2];
  s.bag=['垃圾'];
  const request=propose(room);
  assert.equal(request.item,'顺位卡');
  assert.equal(request.to,2);
  sheets.modify(room,'b',{op:'accept',from:3,tradeId:request.id});
  assert.deepEqual(room.order,[2,1,3]);
  respond(room,offer(room,'b','顺位卡'));
  assert.deepEqual(room.order,[2,1,3]);
  s.targeted=[1,2];
  respond(room,offer(room,'b','顺位卡'));
  assert.deepEqual(room.order,[3,1,2]);
});

test('普通玩家保护金条和武器，饮品师能挑卡，濒死时可用果汁求生', () => {
  for (const [job, hp, held, drink] of [
    ['黑客',8,'金条',false], ['黑客',5,'手枪',false],
    ['黑客',1,'金条',true], ['饮品师',7,'金条',true], ['慈善家',7,'金条',true]
  ]) {
    const room=table({job}), s=room.sheets.get('c');
    s.bag=[held];
    s.hp=hp;
    respond(room,offer(room,'a','果汁'));
    assert.equal(s.bag.includes('果汁'),drink);
    assert.equal(s.bag.includes(held),true);
    assert.equal(stock.over(s),false);
  }
});

test('留出补给和猎犬取物空间，职业免重、末轮可用性和高价值换牌单独判断', () => {
  const early=table({round:1}), first=early.sheets.get('c');
  first.bag=['水','金条'];
  respond(early,offer(early,'a','水'));
  assert.deepEqual(first.bag,['水','金条']);
  respond(early,offer(early,'a','粮食'));
  assert.deepEqual(first.bag,['水','金条','粮食']);
  const dog=table({job:'驯兽师'}), d=dog.sheets.get('c');
  d.bag=['水','粮食','刀'];
  assert.equal(d.load,4);
  respond(dog,offer(dog,'a','绳索'));
  assert.equal(d.bag.includes('绳索'),false);
  d.used.dog=2;
  respond(dog,offer(dog,'a','绳索'));
  assert.equal(d.bag.includes('绳索'),true);
  const last=table({round:6}), s=last.sheets.get('c');
  s.bag=['水','粮食'];
  respond(last,offer(last,'a','循环回收装置'));
  assert.deepEqual(s.bag,['水','粮食']);
  s.bag.push('肾上腺素');
  respond(last,offer(last,'b','金条'));
  assert.deepEqual(s.bag,['水','粮食','金条']);
  assert.equal(sheets.blockers(last),'');
});

test('避免资助领先、并列或末轮仅差一血的对手，能原地丢弃也不发起白送', () => {
  const room=table({round:6}), s=room.sheets.get('c');
  s.bag=['水','水','粮食'];
  s.hp=8;
  for (const score of [10,8,7]) {
    room.players.get('a').score=score;
    assert.equal(propose(room),null);
  }
  room.players.get('a').score=5;
  s.location='B501';
  assert.equal(propose(room),null);
  s.location='103';
  assert.equal(propose(room).to,1);
});

test('谨慎人机先存下一轮口粮，确有第三份才腾出空间', () => {
  const room=table(), s=room.sheets.get('c');
  room.game.botStyle='mixed';
  room.game.botStyles={3:'cautious'};
  room.players.get('b').score=4;
  s.bag=['水','水','粮食'];
  assert.equal(propose(room),null);
  s.load=4;
  s.bag=['水','水','水','粮食'];
  const trade=propose(room);
  assert.equal(trade.item,'水');
  assert.equal(sheets.view(room,'c').loot.free['水'],2);
});

test('只为当轮可达且有需求的空投争先，忽略过期计划、其他座位的计划和隐蔽库存', () => {
  const room=table(), s=room.sheets.get('c');
  room.game.botGoals={3:{round:2,target:'202'}};
  Object.defineProperty(room.game.botGoals,'2',{get(){throw Error('他人计划不公开')}});
  Object.defineProperty(room.game.stock,'202',{get(){throw Error('空投库存不公开')}});
  assert.equal(propose(room),null);
  room.game.botGoals[3].round=3;
  s.speed=1;
  assert.equal(propose(room),null);
  s.speed=4;
  s.bag=['水','粮食'];
  assert.equal(propose(room),null);
  s.bag.pop();
  assert.equal(propose(room).item,'顺位卡');
});

test('餐厅不必抢位，武器库优先考虑无枪雇佣兵，已持刀和危险目的地均不抢', () => {
  const room=table({job:'雇佣兵'}), s=room.sheets.get('c');
  room.game.botGoals={3:{round:3,target:'B204'}};
  s.hp=5;
  assert.equal(propose(room),null);
  s.hp=9;
  room.game.botGoals[3].target='B107';
  s.bag=['刀'];
  assert.equal(propose(room),null);
  s.bag=[];
  room.hazards=['B1'];
  assert.equal(propose(room),null);
  s.bag.push('防毒面具');
  assert.equal(propose(room).item,'顺位卡');
});

test('关闭人机主动交易只禁发起，仍按原规则答复真人道具和顺位交易', () => {
  const room=table({extraBot:true}), s=room.sheets.get('c');
  s.bag=['刀','水','水'];
  s.location='B601';
  room.examples[1].score=4;
  room.game.botOffers=false;
  const enabled=structuredClone(room);
  enabled.game.botOffers=true;
  assert.equal(propose(enabled).to,4);
  assert.equal(propose(room),null);
  assert.deepEqual(room.game.trades,[]);
  assert.equal(room.game.botTrade,undefined);
  assert.equal(respond(room,offer(room,'a','粮食')),1);
  assert.deepEqual(s.bag,['刀','水','粮食']);
  assert.equal(respond(room,offer(room,'a','顺位卡')),1);
  assert.deepEqual(room.order,[3,2,1,4]);
  assert.equal(respond(room,offer(room,'b','顺位卡')),1);
  assert.deepEqual(room.order,[3,2,1,4]);
  assert.match(room.sheets.get('b').plan.tradeReply.text,/拒绝/);
  assert.deepEqual(room.game.trades,[]);
  assert.equal(sheets.blockers(room),'');
});

test('关闭主动交易后不会主动向真人交换顺位，旧局未配置时沿用原行为', () => {
  const room=table();
  room.sheets.get('c').hp=4;
  room.game.botOffers=false;
  assert.equal(propose(room),null);
  assert.deepEqual(room.game.trades,[]);
  delete room.game.botOffers;
  const trade=propose(room);
  assert.deepEqual(trade,{id:trade.id,from:3,to:1,item:'顺位卡'});
  assert.equal(propose(room),null);
});

test('暂停、出生战斗、翻牌、行动阶段、暗影及已有交易均不主动邀请', () => {
  const room=table();
  room.sheets.get('c').bag=['水','水','刀'];
  for (const fn of [
    r=>r.remaining=0, r=>r.game.openingPending=true, r=>r.game.initiative={pending:true},
    r=>r.phase='turn', r=>r.sheets.get('c').shadow=true, r=>r.game.ended=true,
    r=>r.sheets.get('c').points=1, r=>r.players.clear()
  ]) {
    const copy=structuredClone(room);
    fn(copy);
    assert.equal(propose(copy),null);
  }
  const id=offer(room,'a','粮食');
  assert.equal(propose(room),null);
  room.remaining=100;
  assert.equal(respond(room,id),0);
  assert.equal(room.game.trades.length,1);
  room.remaining=null;
  assert.equal(respond(room,id),1);
  assert.deepEqual(room.sheets.get('c').bag,['水','刀','粮食']);
  assert.equal(sheets.blockers(room),'');
});

test('困在远处且缺一项时，先换水粮；只参考上一轮公开交付，不按对手暗牌挑人', () => {
  const room=table(), s=room.sheets.get('c');
  s.hp=4;
  s.location='B601';
  s.bag=['水','水','刀'];
  room.history=[{round:2, report:{5:'1 号交水；2 号交粮食'}}];
  room.players.get('a').score=3;
  room.sheets.get('a').bag=['粮食','粮食'];
  const old=structuredClone(room);
  old.history[0].round=1;
  assert.equal(propose(old).to,1);
  Object.defineProperty(room.sheets.get('b'),'location',{get(){throw Error('不可偷看位置')}});
  Object.defineProperty(room.sheets.get('b').plan,'vote',{get(){throw Error('不可偷看选票')}});
  const first=propose(room);
  assert.deepEqual(first,{id:first.id,from:3,to:2,item:'水',want:'粮食'});
  assert.deepEqual(sheets.view(room,'a').trades,[]);
  assert.equal(sheets.view(room,'c').loot.give['水'],1);
  sheets.modify(room,'b',{op:'reject',from:3,tradeId:first.id});
  assert.equal(propose(room),null);
  assert.deepEqual(s.bag,['水','水','刀']);
});

test('人机之间用多余粮食换水，满包可以等重互换，确认前不划扣且只成交一次', () => {
  const room=table({extraBot:true});
  const sender=room.sheets.get('c'), receiver=room.sheets.get('d');
  sender.location='B601';
  sender.bag=['粮食','粮食','刀'];
  receiver.bag=['水','水','手枪'];
  room.history=[{round:2,report:{5:'1 号免交；2 号交水和粮食；4 号交水'}}];
  const trade=propose(room);
  assert.deepEqual(trade,{id:trade.id,from:3,to:4,item:'粮食',want:'水'});
  assert.deepEqual(sender.bag,['粮食','粮食','刀']);
  assert.deepEqual(receiver.bag,['水','水','手枪']);
  assert.equal(respond(room,trade.id),1);
  assert.equal(respond(room,trade.id),0);
  assert.deepEqual(sender.bag,['粮食','刀','水']);
  assert.deepEqual(receiver.bag,['水','手枪','粮食']);
  assert.equal(propose(room),null);
  assert.equal(sheets.blockers(room),'');
});

test('全桌优先补足口粮，肾上腺素已保住一血则不为这顿饭抢交易机会', () => {
  const room=table({extraBot:true});
  const giver=room.sheets.get('c'), hungry=room.sheets.get('d');
  giver.bag=['水','水','水','粮食'];
  giver.load=4;
  hungry.bag=['粮食','粮食','刀'];
  hungry.hp=1;
  hungry.location='B601';
  room.players.get('a').score=4;
  room.history=[{round:2,report:{5:'1 号交水；2 号交粮食'}}];
  const protectedRoom=structuredClone(room);
  protectedRoom.sheets.get('d').boost=true;
  const swap=propose(room);
  assert.deepEqual(swap,{id:swap.id,from:4,to:1,item:'粮食',want:'水'});
  const gift=propose(protectedRoom);
  assert.deepEqual(gift,{id:gift.id,from:3,to:1,item:'水'});
});

test('强势玩家有安全餐厅时不打扰，低血弱势者优先补餐，复活后首轮不主动索取', () => {
  const room=table(), s=room.sheets.get('c');
  s.location='B304';
  s.power=5;
  s.load=4;
  s.bag=['水','水','霰弹枪','防毒面具'];
  assert.equal(propose(room),null);
  s.power=2;
  s.hp=4;
  s.bag=['水','水','刀'];
  s.revived=true;
  assert.equal(propose(room),null);
  s.revived=false;
  assert.equal(propose(room).want,'粮食');
});

function barter(room) {
  const a=room.sheets.get('a');
  a.bag=['粮食'];
  sheets.modify(room,'a',{op:'offer',to:3,item:'粮食',want:'水'});
  return room.game.trades.at(-1).id;
}

test('不拿最后一份口粮或预留水换牌，不为已免交、无收益或拆包会超重的交换埋单', () => {
  for (const configure of [
    s=>s.bag=['水'],
    s=>s.bag=['水','水','粮食'],
    s=>s.revived=true,
    s=>{s.boost=true;s.hp=1},
    (s,room)=>sheets.modify(room,'c',{op:'offer',to:2,item:'水'}),
    s=>{s.bag=['水','水','刀','手枪']; s.bundle=[['水','刀'],['水','手枪']]; s.load=2}
  ]) {
    const room=table({round:6}), s=room.sheets.get('c');
    s.bag=['水','水'];
    configure(s,room);
    const bag=[...s.bag], bundle=structuredClone(s.bundle);
    const id=barter(room);
    assert.equal(respond(room,id),1);
    assert.match(room.sheets.get('a').plan.tradeReply.text,/拒绝/);
    assert.deepEqual(room.sheets.get('a').bag,['粮食']);
    assert.deepEqual(s.bag,bag);
    assert.deepEqual(s.bundle,bundle);
    assert.equal(stock.over(s),false);
  }
});

test('关闭人机主动邀请也会答复真人，按剩余轮数平衡储备，旧请求不能误成交', () => {
  const room=table(), s=room.sheets.get('c');
  room.game.botOffers=false;
  s.bag=['水','水','水','粮食'];
  s.load=4;
  const old=barter(room);
  const id=barter(room);
  assert.equal(respond(room,old),0);
  assert.equal(respond(room,id),1);
  assert.deepEqual(s.bag,['水','水','粮食','粮食']);
  assert.deepEqual(room.sheets.get('a').bag,['水']);
  assert.equal(sheets.blockers(room),'');
});

test('发起者等待期间背包变化导致无法换入时，自动拒绝且双方都不丢卡', () => {
  const room=table(), owner=room.sheets.get('a'), bot=room.sheets.get('c');
  owner.load=2;
  owner.bag=['刀','粮食'];
  owner.bundle=[['刀','粮食']];
  bot.bag=['水','水'];
  sheets.modify(room,'a',{op:'offer',to:3,item:'粮食',want:'水'});
  const id=room.game.trades.at(-1).id;
  const gift=offer(room,'b','药片',1);
  sheets.modify(room,'a',{op:'accept',from:2,tradeId:gift});
  assert.equal(respond(room,id),1);
  assert.deepEqual(room.game.trades,[]);
  assert.deepEqual(owner.bag,['刀','粮食','药片']);
  assert.deepEqual(owner.bundle,[['刀','粮食']]);
  assert.deepEqual(bot.bag,['水','水']);
});
