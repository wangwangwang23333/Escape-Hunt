'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const stock = require('../server/stock.cjs');

function setup(job = '测试', location = '101') {
  const s = {
    job, location, seat:1, shadow:false, bag:[], bundle:[], log:[], load:4, hp:10,
    plan:{moved:true, use:[], rocket:''}
  };
  const room = {
    round:1, phase:'turn', current:1, game:{blocked:[], safe:[]},
    sheets:new Map([['a', s]])
  };
  stock.init(room);
  stock.onRound(room);
  const act = (op, fields = {}) => stock.action(room, s, {op, ...fields});
  return {
    room, s, deck:room.game.stock, act, view:() => stock.view(room, s),
    next:() => { room.round++; stock.onRound(room); }
  };
}

test('手册初始库存、初始持有和职业负重分别计算，普通房间无初始物资', () => {
  const {deck, s} = setup('富豪');
  assert.equal(Object.keys(deck).length, 42);
  assert.equal(deck['101'].length, 10);
  assert.deepEqual(deck.B107, [...Array(5).fill('刀'),'手枪','手枪','霰弹枪']);
  assert.deepEqual(deck.B206, ['金条','金条']);
  assert.equal(deck.B301.length, 6);
  assert.equal(deck.B501.length, 21);
  assert.ok(!deck.B501.includes('金条'));
  assert.equal(deck.B503.length, 25);
  assert.equal(deck.B503.filter(x => x === '垃圾').length, 20);
  assert.equal(deck.B505.length, 10);
  assert.equal(deck.B601.length, 6);
  assert.deepEqual(deck.B701, []);
  assert.deepEqual(deck.B102, []);
  assert.deepEqual(s.bag, ['金条','金条','金条']);
  assert.equal(stock.weight(s), 3);
  const {s:drink, deck:supply} = setup('饮品师');
  assert.deepEqual(supply.B601, Array(4).fill('果汁'));
  assert.equal(supply.B501.filter(x => x === '果汁').length, 2);
  assert.deepEqual(drink.bag, ['果汁','果汁']);
  assert.equal(stock.weight(drink), 0);
  const merc = setup('雇佣兵').s;
  merc.bag.push('刀','手枪','霰弹枪','火箭筒','果汁');
  assert.equal(stock.weight(merc), 2);
});

test('抽卡次数、超重丢弃、房间限制和次元口袋立即重检', () => {
  const {room, s, deck, act, view, next} = setup();
  assert.equal(view().limit, 4);
  assert.equal(view().canDraw, true);
  assert.ok(!('stock' in view()));
  assert.equal(view().gold, null);
  assert.deepEqual(view().ground, []);
  for (const count of [-1,0,5,1.5,'2']) assert.throws(() => act('draw', {count}));
  s.load = 2;
  act('draw', {count:4});
  assert.deepEqual(s.bag, ['水','水','水','水']);
  assert.equal(deck['101'].length, 6);
  assert.ok(stock.over(s));
  s.location = '104';
  room.phase = 'talk';
  act('discard', {item:'水'});
  act('discard', {item:'水'});
  assert.deepEqual(deck['104'], ['水','水']);
  assert.ok(!stock.over(s));
  assert.throws(() => act('discard', {item:'水'}));
  s.location = '101';
  room.phase = 'turn';
  assert.throws(() => act('draw', {count:1}));
  s.bag.push('次元口袋','果汁','水');
  assert.equal(stock.over(s), false);
  act('discard', {item:'次元口袋'});
  assert.ok(stock.over(s));
  assert.ok(deck['101'].includes('次元口袋'));
  s.load = 10;
  next();
  assert.ok(view().canDraw);
  room.game.blocked.push('101');
  assert.equal(view().canDraw, false);
  assert.throws(() => act('draw', {count:1}));
  room.game.blocked = [];
  s.shadow = true;
  assert.throws(() => act('draw', {count:1}));
  s.shadow = false;
  room.current = 2;
  assert.throws(() => act('draw', {count:1}));
  room.current = 1;
  s.plan.moved = false;
  assert.throws(() => act('draw', {count:1}));
});

test('垃圾场超过两张非垃圾时先选择，余牌回原库存，跳过后待选牌不丢失', () => {
  const {deck, s, act, view, next} = setup('测试', 'B503');
  deck.B503 = ['垃圾','垃圾','绳索','防毒面具','次元口袋'];
  act('draw', {count:5});
  assert.equal(view().remaining, 0);
  assert.deepEqual([...view().choose].sort(), ['绳索','防毒面具','次元口袋'].sort());
  assert.deepEqual(s.bag, ['垃圾','垃圾']);
  assert.throws(() => act('keep', {items:['绳索','绳索']}));
  assert.throws(() => act('keep', {items:['绳索','防毒面具','次元口袋']}));
  act('keep', {items:['绳索','次元口袋']});
  assert.equal(view().remaining, 1);
  assert.deepEqual(deck.B503, ['防毒面具']);
  assert.deepEqual(s.bag, ['垃圾','垃圾','绳索','次元口袋']);
  assert.equal(view().choose, null);
  next();
  deck.B503.push('火箭筒','循环回收装置');
  act('draw', {count:5});
  assert.equal(s.choices.length, 3);
  next();
  assert.equal(deck.B503.length, 3);
  assert.deepEqual(s.choices, []);
});

test('空投累积并且每轮最多选一份，组合包共享一格，散牌先消耗，地面拾取不得超重', () => {
  const {room, s, deck, act, view, next} = setup('测试', '202');
  stock.onRound(room);
  assert.equal(view().drops.length, 1);
  next(); next();
  assert.deepEqual(view().drops.map(d => d.items), [['刀','刀'],['果汁','果汁'],['水','粮食']]);
  act('air', {round:1});
  assert.equal(stock.weight(s), 1);
  assert.equal(room.game.drops.length, 2);
  assert.throws(() => act('air', {round:2}));
  deck['202'].push('刀','次元口袋','面包');
  assert.ok(!('remaining' in view()));
  act('take', {item:'刀'});
  assert.equal(stock.weight(s), 2);
  stock.remove(s, '刀');
  assert.equal(stock.weight(s), 1);
  assert.deepEqual(s.bundle, [['刀','刀']]);
  next();
  act('air', {round:3});
  assert.equal(stock.weight(s), 2);
  stock.remove(s, '水');
  assert.equal(stock.weight(s), 2);
  stock.remove(s, '粮食');
  assert.equal(stock.weight(s), 1);
  s.load = 1;
  assert.throws(() => act('take', {item:'面包'}));
  act('take', {item:'次元口袋'});
  act('take', {item:'面包'});
  assert.ok(!stock.over(s));
  next(); next();
  assert.deepEqual(view().drops.map(d => d.items), [['果汁','果汁'],['手枪'],['肾上腺素'],['药片']]);
  s.location = '103';
  assert.deepEqual(view().drops, []);
  assert.deepEqual(view().ground, []);
});

test('道具预约只在持有数量内变更，结算前仍在手中，丢弃同步取消超额预约和火箭筒目标', () => {
  const {s, act, next} = setup();
  s.load = 10;
  s.bag = ['水','粮食','药片','药片','果汁','肾上腺素','火箭筒'];
  assert.throws(() => act('use', {item:'水'}));
  next();
  act('use', {item:'水'});
  act('use', {item:'药片',count:2});
  assert.deepEqual(s.plan.use, ['水','药片','药片']);
  assert.equal(s.bag.length, 7);
  assert.throws(() => act('use', {item:'药片',count:3}));
  assert.throws(() => act('use', {item:'刀'}));
  act('discard', {item:'药片'});
  assert.deepEqual(s.plan.use, ['水','药片']);
  act('use', {item:'药片', count:0});
  assert.deepEqual(s.plan.use, ['水']);
  assert.throws(() => act('rocket', {room:'B999'}));
  act('rocket', {room:'B701'});
  assert.equal(s.plan.rocket, 'B701');
  act('discard', {item:'火箭筒'});
  assert.equal(s.plan.rocket, '');
});

test('猎犬与回收装置不超重，失败不能反复重抽，库存守恒，超过 24 条仍追加记录', () => {
  const {s, deck, room, act, next} = setup('驯兽师', '103');
  const history = Array.from({length:24}, (_,i) => '记录' + i);
  s.log = [...history];
  s.plan.moved = false;
  act('dog', {room:'101'});
  assert.equal(deck['101'].length, 9);
  assert.deepEqual(s.bag, ['水']);
  assert.deepEqual(s.log, [...history, '猎犬带回水']);
  assert.throws(() => act('dog', {room:'B107'}));
  next();
  s.load = 1;
  act('dog', {room:'101'});
  assert.equal(deck['101'].length, 9);
  assert.throws(() => act('dog', {room:'101'}));
  next();
  s.load = 3;
  room.game.blocked.push('101');
  act('dog', {room:'101'});
  assert.equal(deck['101'].length, 9);
  next();
  room.game.drops = [{round:1, items:['刀','刀']}];
  act('dog', {room:'202'});
  assert.deepEqual(s.bag, ['水','刀']);
  assert.deepEqual(room.game.drops,[{round:1,items:['刀']}]);
  assert.equal(stock.weight(s),2);
  s.plan.moved = true;
  s.bag.push('循环回收装置');
  room.game.spent.push('药片');
  act('recycle');
  assert.deepEqual(room.game.spent, ['药片']);
  assert.throws(() => act('recycle'));
  next();
  s.load += 1;
  act('recycle');
  assert.equal(s.bag.at(-1), '药片');
  assert.deepEqual(room.game.spent, []);
  assert.throws(() => act('recycle'));
});

test('猎犬只取一张，停机坪保留剩余物资和空投轮次，领取剩余空投仍限一份',()=>{
  const {s,room,act,view}=setup('驯兽师','103');
  room.game.drops=[{round:3,items:['水','粮食']}];
  s.load=0;
  act('dog',{room:'202'});
  assert.deepEqual(room.game.drops,[{round:3,items:['水','粮食']}]);
  s.load=2;s.dogSent=false;
  act('dog',{room:'202'});
  assert.equal(s.bag.length,1);
  assert.deepEqual(s.bundle,[]);
  assert.equal(room.game.drops[0].items.length,1);
  const other=s.bag[0]==='水'?'粮食':'水';
  s.location='202';
  assert.deepEqual(view().drops,[{round:3,items:[other]}]);
  room.game.drops.push({round:4,items:['手枪']});
  act('air',{round:3});
  assert.deepEqual([...s.bag].sort(),['水','粮食'].sort());
  assert.equal(stock.weight(s),2);
  assert.deepEqual(room.game.drops,[{round:4,items:['手枪']}]);
  assert.throws(()=>act('air',{round:4}));
});

test('猎犬从停机坪拾走最后一张时移除空投，地面散落物也只能拿一张',()=>{
  for(const ground of [false,true]){
    const {room,s,act,deck}=setup('驯兽师','103');
    room.game.drops=ground?[]:[{round:6,items:['药片']}];
    if(ground)deck['202']=['药片','药片'];
    act('dog',{room:'202'});
    assert.deepEqual(s.bag,['药片']);
    assert.deepEqual(room.game.drops,[]);
    assert.equal(deck['202'].length,Number(ground));
  }
});

test('果汁从酒窖分配，饮品师须使用专属预约，丢弃时保留较早的目标和顺序', () => {
  const {s, act, deck} = setup('饮品师', 'B601');
  assert.equal(deck.B601.length, 4);
  assert.throws(() => act('use', {item:'果汁', count:1}));
  s.bag.push('药片');
  s.plan.use = ['果汁','药片','果汁'];
  s.plan.juice = [{to:4}, {to:7}];
  act('discard', {item:'果汁'});
  assert.deepEqual(s.plan.use, ['果汁','药片']);
  assert.deepEqual(s.plan.juice, [{to:4}]);
  assert.equal(deck.B601.length, 5);
  act('discard', {item:'果汁'});
  assert.deepEqual(s.plan.use, ['药片']);
  assert.deepEqual(s.plan.juice, []);
  assert.equal(deck.B601.length, 6);
  const ordinary = setup('测试', 'B601');
  ordinary.act('draw', {count:2});
  ordinary.act('use', {item:'果汁', count:2});
  assert.deepEqual(ordinary.s.plan.use, ['果汁','果汁']);
  assert.equal(stock.weight(ordinary.s), 2);
  assert.equal(ordinary.deck.B601.length, 4);
});

test('大仓库的库存总数独立于牌背数和抽取上限，弃牌与金条取物即时更新', () => {
  const {deck, s, act, view} = setup('测试', 'B501');
  deck.B501 = [...Array(12).fill('水'), '药片', '金条'];
  s.bag = ['垃圾','金条'];
  const counts = () => {
    const {remaining, deckSize, limit} = view();
    return [remaining, deckSize, limit];
  };
  assert.deepEqual(counts(), [14,8,3]);
  assert.doesNotMatch(JSON.stringify(view()), /药片|水|drawOrder/);
  act('discard', {item:'垃圾'});
  assert.deepEqual(counts(), [15,8,3]);
  assert.deepEqual(view().ground, []);
  assert.throws(() => act('take', {item:'垃圾'}), /不可拾取/);
  act('gold');
  assert.deepEqual(counts(), [15,0,0]);
  assert.equal(view().gold.length, 14);
  assert.ok(view().gold.includes('垃圾'));
  act('pick', {item:'药片'});
  assert.deepEqual(counts(), [14,8,3]);
  act('draw', {count:3});
  assert.deepEqual(counts(), [11,0,0]);
});

test('盲抽按已发好的牌背顺序取牌，越界、重复和数量不匹配不改变牌堆', () => {
  const {room, s, deck, view, act, next} = setup('测试', 'B501');
  assert.equal(view().deckSize, 8);
  assert.equal(view().limit, 3);
  assert.equal(s.lastDraw, null);
  assert.doesNotMatch(JSON.stringify(view()), /drawOrder|stock|金条|手枪/);
  const pile = deck.B501.slice();
  const order = room.game.drawOrder.B501.slice();
  assert.deepEqual([...order].sort((a,b) => a-b), [...pile.keys()]);
  const before = structuredClone(room);
  for (const indices of [null, 0, '01', {}, [], [0], [0,1,2], [1,1], [0,-1], [0,8],
      [0,2.5], [1,'0'], [0, false], [1,null], [0,NaN], [0,Infinity], [,1]]) {
    assert.throws(() => act('draw', {count:2, indices}), {status:400});
  }
  assert.throws(() => act('draw', {count:4, indices:[0,1,2,3]}), {status:400});
  assert.throws(() => act('draw', {indices:[2,3]}), {status:400});
  assert.deepEqual(room, before);
  s.load = 2;
  const indices = [7,0,4];
  const selected = indices.map(i => order[i]);
  const cards = selected.map(i => pile[i]);
  act('draw', {count:3, indices});
  assert.deepEqual(s.lastDraw, {round:1, location:'B501', cards, indices});
  assert.deepEqual(s.bag, cards);
  assert.deepEqual(deck.B501, pile.filter((_,i) => !selected.includes(i)));
  assert.ok(stock.over(s));
  assert.equal(view().remaining, pile.length - 3);
  assert.equal(view().deckSize, 0);
  assert.equal(view().limit, 0);
  act('discard', {item:cards[2]});
  assert.equal(view().remaining, pile.length - 2);
  assert.equal(stock.over(s), false);
  assert.throws(() => act('draw', {count:1, indices:[0]}), {status:409});
  assert.deepEqual(s.lastDraw.cards, cards);
  next();
  assert.equal(s.lastDraw, null);
  assert.equal(view().deckSize, 8);
});

test('仅行动中已抵达开放抽卡房的存活玩家能看到库存总数', () => {
  const {room, s, view} = setup('测试', 'B301');
  const hidden = () => {
    const loot = view();
    assert.ok(!('remaining' in loot));
    assert.equal(loot.deckSize, 0);
  };
  assert.equal(view().remaining, 6);
  assert.equal(view().deckSize, 6);
  room.current = 2;
  hidden();
  room.current = 1;
  s.plan.moved = false;
  hidden();
  s.plan.moved = true;
  s.shadow = true;
  hidden();
  s.shadow = false;
  room.phase = 'review';
  hidden();
  room.phase = 'turn';
  room.finished = [1];
  hidden();
  room.finished = [];
  room.game.blocked = ['B301'];
  hidden();
  s.location = '104';
  hidden();
});

test('少牌时精确选取与老客户端按上限抽取均不越界，空房明确显示零库存', () => {
  const {room, deck, view, s, act, next} = setup('测试', 'B301');
  deck.B301 = ['药片'];
  assert.equal(view().remaining, 1);
  assert.equal(view().deckSize, 1);
  assert.equal(view().limit, 1);
  assert.throws(() => act('draw', {count:2, indices:[0,1]}), {status:400});
  assert.throws(() => act('draw', {count:1, indices:[1]}), {status:400});
  delete room.game.drawOrder;
  act('draw', {count:2});
  assert.deepEqual(s.lastDraw, {round:1, location:'B301', cards:['药片'], indices:[0]});
  next();
  assert.equal(view().remaining, 0);
  assert.equal(view().deckSize, 0);
  assert.equal(view().canDraw, false);
  assert.throws(() => act('draw', {count:1, indices:[0]}), {status:409});
});

test('秘密关闭在移动前不从牌堆、丢弃开关或封锁标记暴露，进入后才生效', () => {
  const {s, room, view, act} = setup('测试', 'B107');
  s.bag = ['刀','金条'];
  s.plan.moved = false;
  const before = view();
  assert.equal(before.blocked, false);
  assert.equal(before.deckSize, 0);
  room.game.blocked.push('B107');
  assert.deepEqual(view(), before);
  s.plan.moved = true;
  assert.equal(view().blocked, true);
  assert.equal(view().canDraw, false);
  assert.equal(view().deckSize, 0);
  assert.equal(view().canGold, false);
  assert.equal(view().canDiscard, false);
  assert.throws(() => act('draw', {count:1, indices:[0]}), {status:409});
  s.load = 1;
  assert.equal(view().canDiscard, true);
  act('discard', {item:'刀'});
  assert.equal(stock.over(s), false);
});

test('旧局缺少盲抽字段时先补回牌序，重开同一检查点不重新洗牌', () => {
  const {room, s, act} = setup('测试','B107');
  room.guided = true;
  delete room.game.drawOrder;
  delete s.lastDraw;
  stock.restoreDraws(room);
  assert.equal(s.lastDraw, null);
  const before = structuredClone(room);
  const indices = [6, 1];
  act('draw',{count:2, indices});
  stock.restoreDraws(before);
  stock.action(before, before.sheets.get('a'), {op:'draw', count:2, indices});
  assert.deepEqual(before.sheets.get('a').lastDraw, s.lastDraw);
});

test('满载猎犬的回执不区分空房、封房或容量不足，拾到次元口袋仍可带回',()=>{
  const {s,deck,room,act,next}=setup('驯兽师','103');
  s.load=1;
  s.bag=['金条'];
  const send=()=>{
    act('dog',{room:'101'});
    return s.plan.skillResults.dog;
  };
  const full=send();
  assert.match(full,/出发时负重已满/);
  next();
  room.game.blocked=['101'];
  assert.equal(send(),full);
  next();
  room.game.blocked=[];
  deck['101']=[];
  assert.equal(send(),full);
  next();
  deck['101']=['次元口袋'];
  assert.match(send(),/带回次元口袋/);
  assert.deepEqual(s.bag,['金条','次元口袋']);
});
