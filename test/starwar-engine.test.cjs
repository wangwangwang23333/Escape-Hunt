'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../server/starwar.cjs');
const {defaultStarRules, validStarRules} = require('../public/star-rules.js');

const game = (...seats) => configured(undefined, ...seats);
function configured(starRules, ...seats) {
  const players = new Map(seats.map(seat => ['p' + seat, {seat}]));
  const room = {players, game:{avatarRevision:2}, phase:'lobby', starRules};
  engine.start(room);
  const s = room.game.star;
  const id = who => typeof who === 'number' ? 'p' + who : who;
  const view = who => engine.project(room, id(who));
  const act = (who, op, input) => {
    engine.act(room, id(who), {op, ...input});
    assert.ok(engine.valid(room), 'invalid state after ' + op + ' in ' + s.stage);
  };
  const reject = (status, ...args) => {
    const before = structuredClone(room);
    assert.throws(() => act(...args), {status});
    assert.deepEqual(room, before);
  };
  const host = op => act('host', op);
  const until = (stage, round = room.round) => {
    for (let n = 0; s.stage !== stage || room.round !== round; n++) {
      assert.ok(n < 150);
      host(['free','discuss'].includes(s.stage) ? 'advance' : 'skip');
    }
  };
  return {room, s, act, reject, host, until, view, self:seat => view(seat).self};
}

test('开局、暗标、超额重拍、同价轮转和三份独立行动顺序', () => {
  assert.throws(() => game(), {status:400});
  const {room, s, act, reject, host, self, view} = game(9,2,5);
  assert.equal(room.game.avatarRevision, 2);
  assert.equal(s.stage, 'free');
  assert.equal(self(2).gold, 100);
  assert.equal(self(2).ap, 4);
  assert.equal(s.board.length, 144);
  reject(403, 2, 'advance');
  host('advance');
  reject(403, null, 'bid', {amount:2});
  reject(403, 'host', 'bid', {amount:2});
  reject(409, 'host', 'advance');
  for (const amount of [-1, 10000, 2.5, '4', null]) reject(400, 5, 'bid', {amount});
  act(9, 'bid', {amount:301});
  assert.deepEqual(view('host').submitted, [9]);
  assert.equal(self(9).bid, 301);
  assert.equal(self(2).bid, null);
  assert.equal(view(2).winnerBid, 0);
  assert.ok(!JSON.stringify(view(2)).includes('301 金币'));
  reject(409, 9, 'bid', {amount:0});
  act(5, 'bid', {amount:27});
  act(2, 'bid', {amount:41});
  assert.equal(s.stage, 'bid');
  assert.equal(s.bidRound, 2);
  assert.equal(self(5).bid, null);
  assert.equal(self(9).gold, 100);
  assert.deepEqual(view().eligible, [2,5]);
  reject(403, 9, 'bid', {amount:1});
  act(5, 'bid', {amount:12});
  act(2, 'bid', {amount:12});
  assert.equal(s.current, 2);
  assert.equal(s.winnerBid, 12);
  assert.equal(self(2).gold, 88);
  assert.equal(self(5).gold, 100);
  reject(403, 9, 'order', {order:[5,2,9]});
  for (const order of [[2,2,5],[2,5],[2,5,1],null]) reject(400, 2, 'order', {order});
  act(2, 'order', {order:[5,9,2]});
  reject(403, 2, 'mine', {cell:1});
  for (const seat of [5,9,2]) act(seat, 'mine', {cell:42});
  assert.equal(s.stage, 'discuss');
  host('advance');
  assert.equal(s.next, 'claim');
  act(2, 'order', {order:[9,2,5]});
  for (const seat of [9,2,5]) act(seat, 'end');
  assert.equal(s.next, 'shop');
  act(2, 'order', {order:[2,5,9]});
  for (const seat of [2,5,9]) act(seat, 'buy', {item:''});
  assert.equal(room.round, 2);
  assert.equal(self(5).ap, 8);
  host('advance');
  host('skip');
  assert.equal(s.controller, 5);
  assert.deepEqual(view().eligible, [2,5]);
  assert.equal(s.winnerBid, 0);
});

test('上一份实际行动顺序可跨阶段和换轮沿用，代行和历史快照各自保留顺序', () => {
  const {room, act, host, until, view} = game(8,2,6);
  assert.deepEqual(view(2).lastOrder, []);
  until('order');
  const mining = [6,8,2], shopping = [8,2,6];
  act(2, 'order', {order:mining});
  until('order');
  assert.deepEqual(view(2).order, []);
  assert.deepEqual(view(2).lastOrder, mining);
  act(2, 'order', {order:view(2).lastOrder});
  assert.deepEqual(view('host').order, mining);
  until('order');
  const {serialize, deserialize} = require('node:v8');
  const before = serialize(room);
  act(2, 'order', {order:shopping});
  const after = serialize(room);
  for (const [saved, expected] of [[before,mining],[after,shopping]]) {
    const checkpoint = deserialize(saved);
    assert.ok(engine.valid(checkpoint));
    assert.deepEqual(engine.project(checkpoint, 'p2').lastOrder, expected);
  }
  until('order', 2);
  assert.deepEqual(view(6).lastOrder, shopping);
  host('skip');
  assert.deepEqual(view(6).lastOrder, [2,6,8]);
});

test('旧档缺少上次顺序时返回空数组，拒绝不完整、重复或不存在的座位', () => {
  const {room, s, host, until, view} = game(2,9);
  until('order');
  delete s.lastOrder;
  assert.ok(engine.valid(room));
  assert.deepEqual(view(2).lastOrder, []);
  host('skip');
  assert.deepEqual(view(2).lastOrder, [2,9]);
  for (const bad of [null, {}, '', [9], [2,2], [1,9], [9,2,9]]) {
    s.lastOrder = bad;
    assert.equal(engine.valid(room), false);
  }
});

test('竞拍资格全部取消后按座号继续，第四轮占领后直接结算，无人得地无加分', () => {
  const {room, s, act, host, until, reject} = game(7,1);
  host('advance');
  act(1, 'bid', {amount:150});
  act(7, 'bid', {amount:0});
  act(7, 'bid', {amount:101});
  assert.equal(s.controller, 0);
  assert.deepEqual(s.order, [1,7]);
  assert.equal(s.stage, 'mine');
  until('mine', 4);
  host('skip');
  host('skip');
  host('advance');
  act(1, 'end');
  act(7, 'end');
  assert.equal(room.phase, 'ended');
  assert.equal(s.log.filter(line => line.includes('购买顺序')).length, 3);
  assert.deepEqual(s.ranks.map(r => [r.bonus,r.rank,r.points]), [[0,1,9],[0,1,9]]);
  reject(409, 'host', 'skip');
});

test('秘密布雷、矩阵遮挡、同格叠雷、雷达权限和按枚结算，矩阵其他格不连锁', () => {
  const {s, act, reject, until, view, self} = game(1,2);
  until('mine');
  s.board[0] = 2;
  s.people[1].bag.matrix = 1;
  s.people[2].bag.radar = 1;
  for (const cell of [0, -1, 144, 3.2, '3', undefined]) reject(400, 1, 'mine', {cell});
  for (const spec of [{kind:'matrix',cell:11}, {kind:'matrix',cell:132},
    {kind:'chase',cell:7,target:0}, {kind:'car',cell:1}, {kind:'__proto__',cell:2}, null]) {
    reject(400, 1, 'mine', {cell:1, specials:[spec]});
  }
  const matrix = {kind:'matrix',cell:0};
  reject(400, 1, 'mine', {cell:1,specials:[matrix,matrix]});
  act(1, 'mine', {cell:1, specials:[matrix]});
  assert.deepEqual(self(1).mines[1], {kind:'matrix',cells:[1,12,13]});
  assert.deepEqual(self(2).mines, []);
  for (const me of ['host', null, 'not-seated']) {
    const publicView = view(me);
    for (const field of ['self','mines','people','stock','radar','gold','bag','bid','pending'])
      assert.ok(!Object.hasOwn(publicView, field), field);
  }
  const before = structuredClone(view('host'));
  act(2, 'radar');
  assert.deepEqual(view('host'), before);
  assert.equal(self(1).radar, null);
  assert.deepEqual(self(2).radar.slice(0,3), [0,2,0]);
  assert.equal(self(2).radar[13], 1);
  reject(400, 2, 'radar');
  act(2, 'mine', {cell:13});
  assert.equal(self(2).radar, null);
  until('claim');
  act(1, 'claim', {cell:1});
  assert.deepEqual(s.blast, [1]);
  assert.equal(self(1).gold, 120);
  assert.equal(self(1).notes.filter(note => note.includes('+10')).length, 2);
  assert.equal(self(2).gold, 100);
  assert.deepEqual(self(1).mines, []);
  assert.deepEqual(self(2).mines, [{kind:'normal',cells:[13]}]);
  for (const who of ['host', null, 2]) assert.ok(!JSON.stringify(view(who)).includes('+10'));
});

test('占领不能回头、斜走或跨行，触雷仅撤销本轮路径，剩余点数结转', () => {
  const {s, act, reject, until, self} = game(1,2);
  until('mine');
  act(1, 'mine', {cell:22});
  act(2, 'mine', {cell:22});
  until('claim');
  s.board[9] = 1;
  reject(400, 1, 'claim', {cell:9});
  act(1, 'claim', {cell:11});
  for (const cell of [11,12,22,143]) reject(400, 1, 'claim', {cell});
  act(1, 'claim', {cell:10});
  reject(400, 1, 'claim', {cell:11});
  act(1, 'claim', {cell:22});
  assert.equal(s.current, 2);
  assert.equal(s.board[9], 1);
  assert.deepEqual(s.board.slice(10,12), [0,0]);
  assert.equal(self(1).ap, 1);
  assert.equal(self(1).gold, 110);
  assert.equal(self(2).gold, 110);
  act(2, 'claim', {cell:22});
  act(2, 'end');
  until('free', 2);
  assert.equal(self(1).ap, 5);
  assert.equal(self(2).ap, 7);
  assert.equal(s.board[22], 2);
});

test('净化与同格追击同步触发，邻格追击和跨界矩阵只移除不结算', () => {
  const {s, act, reject, until, self} = game(1,2,3);
  until('mine');
  Object.assign(s.people[1].bag, {chase:1, defuse:1});
  s.people[2].bag.purge = 1;
  Object.assign(s.people[3].bag, {matrix:1, chase:1});
  s.board[143] = 1;
  s.board[142] = 2;
  s.board[12] = 3;
  reject(400, 1, 'mine', {cell:80, specials:[{kind:'chase',cell:13,target:14}]});
  act(1, 'mine', {cell:80,specials:[{kind:'chase',cell:13,target:143}]});
  act(2, 'mine', {cell:90,specials:[{kind:'purge',cell:13}]});
  act(3, 'mine', {cell:0,specials:[{kind:'matrix',cell:26},{kind:'chase',cell:14,target:142}]});
  until('claim');
  act(1, 'claim', {cell:13});
  assert.equal(s.current, 2);
  assert.equal(self(1).bag.defuse, 1);
  assert.equal(s.board[12], 0);
  assert.equal(s.board[143], 0);
  assert.equal(s.board[142], 2);
  assert.equal(self(1).gold, 110);
  assert.equal(self(2).gold, 110);
  assert.equal(self(3).gold, 100);
  assert.deepEqual(self(3).mines, []);
});

test('孢子仅在下一次埋雷开始扩散，过滤已占格、允许叠雷、不跨越边缘', () => {
  const {s, act, until, self} = game(1);
  until('mine');
  s.people[1].bag.spore = 1;
  act(1, 'mine', {cell:10, specials:[{kind:'spore',cell:11}]});
  until('claim');
  act(1, 'claim', {cell:23});
  act(1, 'end');
  until('order', 2);
  assert.equal(self(1).mines.length, 2);
  act(1, 'order', {order:[1]});
  const mines = self(1).mines;
  assert.ok(mines.every(m => m.kind === 'normal'));
  assert.deepEqual(mines.map(m => m.cells[0]).sort((a,b) => a-b), [10,10,11,22]);
  until('mine', 3);
  assert.equal(self(1).mines.length, 5);
});

test('排雷手询问仅向本人展示，处理期间不可绕过，不重复扣点，首格踩雷后无透视', () => {
  const {s, act, reject, until, view, self} = game(1,2);
  until('mine');
  Object.assign(s.people[1].bag, {defuse:2, lens:1});
  s.people[2].bag.spore = 1;
  act(1, 'mine', {cell:0});
  act(2, 'mine', {cell:1,specials:[{kind:'spore',cell:0}]});
  until('claim');
  const before = structuredClone(view('host'));
  act(1, 'claim', {cell:0});
  assert.deepEqual(view('host'), before);
  assert.equal(self(1).pending, 0);
  assert.equal(self(2).pending, null);
  assert.equal(self(1).ap, 3);
  reject(409, 1, 'end');
  reject(409, 1, 'claim', {cell:1});
  reject(403, 2, 'defuse', {use:true});
  reject(400, 1, 'defuse', {use:'true'});
  act(1, 'defuse', {use:true});
  assert.equal(s.board[0], 1);
  assert.equal(s.mines.length, 1);
  assert.equal(self(1).ap, 3);
  assert.equal(self(1).bag.defuse, 1);
  assert.equal(self(1).canLens, false);
  assert.equal(self(1).gold, 100);
  assert.equal(self(2).gold, 100);
  reject(409, 1, 'lens', {cell:1});
  act(1, 'claim', {cell:1});
  act(1, 'defuse', {use:false});
  assert.equal(s.current, 2);
  assert.equal(s.board[0], 0);
  assert.equal(self(1).bag.defuse, 1);
  assert.equal(self(1).ap, 2);
  assert.equal(self(2).gold, 110);
});

test('上家触雷后，下家收到私人排雷询问时不改变大屏爆炸标记', () => {
  const {s,act,until,view,self}=game(1,2);
  until('mine');
  s.people[2].bag.defuse=1;
  act(1,'mine',{cell:1});
  act(2,'mine',{cell:0});
  until('claim');
  act(1,'claim',{cell:0});
  assert.deepEqual(view('host').blast,[0]);
  const before=structuredClone([view('host'),view(null),view(1)]);
  act(2,'claim',{cell:1});
  assert.equal(self(2).pending,1);
  assert.deepEqual([view('host'),view(null),view(1)],before);
  act(2,'defuse',{use:true});
  assert.deepEqual(view(null).blast,[]);
  assert.equal(view(null).board[1],2);
});

test('扫雷机器人按行列处理普通雷和孢子，透视仪在每次安全占领后可公开查一次', () => {
  const {s, act, reject, until, view, self} = game(1,2);
  until('mine');
  Object.assign(s.people[1].bag, {robot:2,lens:1});
  Object.assign(s.people[2].bag, {spore:1,matrix:1});
  act(1, 'mine', {cell:0});
  act(2, 'mine', {cell:13,specials:[{kind:'spore',cell:1},{kind:'matrix',cell:0}]});
  until('claim');
  reject(400, 1, 'robot', {axis:'row',line:12});
  reject(400, 1, 'robot', {axis:'column',line:1});
  act(1, 'robot', {axis:'row',line:0});
  act(1, 'robot', {axis:'col',line:1});
  assert.equal(self(2).gold, 100);
  assert.equal(self(1).bag.robot, 0);
  assert.deepEqual(self(2).mines, [{kind:'matrix', cells:[0,1,12,13]}]);
  reject(409, 1, 'lens', {cell:1});
  act(1, 'claim', {cell:2});
  assert.ok(self(1).canLens);
  assert.ok(!self(2).canLens);
  reject(400, 1, 'lens', {cell:13});
  act(1, 'lens', {cell:1});
  assert.deepEqual(view(2).scan, {cell:1,count:1});
  assert.ok(!self(1).canLens);
  reject(409, 1, 'lens', {cell:3});
  act(1, 'claim', {cell:3});
  assert.ok(self(1).canLens);
  act(1, 'lens', {cell:4});
  assert.deepEqual(view().scan, {cell:4,count:0});
  assert.equal(self(1).bag.lens, 1);
  assert.equal(self(1).ap, 2);
  act(1, 'claim', {cell:4});
  act(1, 'claim', {cell:5});
  assert.equal(s.current, 2);
  assert.equal(s.scan, null);
  assert.equal(self(1).ap, 0);
});

test('冲锋车逐格探路，幸存车辆下轮复用，触雷只损失车辆，不能中途改为占领', () => {
  const {s, act, reject, until, self} = game(1,2);
  until('mine');
  Object.assign(s.people[1].bag, {car:2,defuse:1});
  act(1, 'mine', {cell:143});
  act(2, 'mine', {cell:9});
  until('claim');
  act(1, 'car', {cell:0});
  assert.equal(s.carLeft, 3);
  assert.equal(self(1).carsLeft, 1);
  reject(409, 1, 'claim', {cell:0});
  reject(409, 1, 'end');
  reject(400, 1, 'car', {cell:13});
  act(1, 'car', {cell:1});
  reject(400, 1, 'car', {cell:0});
  act(1, 'car', {cell:2});
  act(1, 'car', {cell:3});
  assert.deepEqual(s.carPath, []);
  assert.equal(self(1).carsLeft, 1);
  act(1, 'car', {cell:9});
  assert.deepEqual(s.blast, [9]);
  assert.equal(self(1).bag.defuse, 1);
  assert.equal(self(1).bag.car, 1);
  assert.equal(self(1).carsLeft, 0);
  assert.equal(self(1).ap, 4);
  assert.equal(self(2).gold, 110);
  assert.ok(s.board.every(v => !v));
  reject(400, 1, 'car', {cell:5});
  act(1, 'claim', {cell:9});
  assert.equal(s.board[9], 1);
  until('free', 2);
  assert.equal(self(1).carsLeft, 1);
  assert.equal(self(1).ap, 7);
});

test('商店仅向当前买家显示库存，限购一件、不能透支，雷达售罄后无法再买', () => {
  const {s, act, reject, until, view, self} = game(1,2,3);
  until('shop');
  assert.deepEqual(self(1).stock,
    {matrix:5,chase:4,spore:3,purge:2,defuse:5,car:4,lens:3,robot:2,radar:1});
  assert.equal(self(2).stock, null);
  assert.ok(!Object.hasOwn(view('host'), 'stock'));
  reject(400, 1, 'buy', {item:'toString'});
  act(1, 'buy', {item:'radar'});
  assert.equal(self(1).gold, 30);
  assert.equal(self(1).stock, null);
  assert.equal(self(2).stock.radar, 0);
  assert.ok(!view(2).log.some(line => line.includes('雷达')));
  reject(403, 1, 'buy', {item:'matrix'});
  reject(409, 2, 'buy', {item:'radar'});
  act(2, 'buy', {item:'robot'});
  act(3, 'buy', {item:''});
  until('shop', 2);
  assert.equal(s.stock.robot, 1);
  reject(400, 1, 'buy', {item:'robot'});
  act(1, 'buy', {item:'chase'});
  assert.equal(self(1).gold, 0);
});

test('终局按四邻连通计奖、同分比较金币、同分同币并列；并列第一跳过第二', () => {
  const {s, room, until, view} = game(1,2,3,4);
  until('claim', 4);
  s.mines = [];
  for (const i of [0,1,13,25]) s.board[i] = 1;
  for (const i of [11,23,35]) s.board[i] = 2;
  for (const i of [5,18,31,44]) s.board[i] = 3;
  for (const i of [53,66,79,92]) s.board[i] = 4;
  s.people[3].gold = 120;
  const tie = structuredClone(room);
  until('ended');
  const {ranks} = view('host');
  assert.deepEqual(ranks.map(r => [r.seat,r.land,r.largest,r.bonus,r.total,r.gold,r.rank,r.points]), [
    [1,4,4,3,7,100,1,9],[3,4,1,0,4,120,2,8],[2,3,3,1,4,100,3,7],[4,4,1,0,4,100,3,7]
  ]);
  tie.game.star.board[47] = 2;
  for (let i = 0; i < 4; i++) engine.act(tie, 'host', {op:'skip'});
  assert.deepEqual(tie.game.star.ranks.map(r => [r.rank,r.bonus]), [[1,3],[1,3],[3,0],[4,0]]);
  assert.ok(engine.valid(tie));
});

test('存档校验适配无玩家表的撤销快照，拒绝错座、异常地图和伪造排名', () => {
  const {room, s, until} = game(1,9);
  const {players, ...snapshot} = room;
  assert.ok(engine.valid(snapshot));
  assert.ok(!engine.valid({...snapshot, players:new Map()}));
  assert.ok(!engine.valid({...room, phase:'ended'}));
  for (const fields of [{board:[]}, {board:Array(144).fill(2)}, {seats:[1,1]},
    {stage:'claim'}, {mines:[null]}, {radar:[]}, {people:{}}, {stock:{}}, {ranks:[{}]}]) {
    assert.equal(engine.valid({...room, game:{star:{...s, ...fields}}}), false);
  }
  until('ended', 4);
  s.ranks[0].points++;
  assert.ok(!engine.valid(room));
});

test('主持人代行可走完在途车辆、放弃排雷或代埋普通雷，不泄露地点', () => {
  const {s, act, host, until, self, view} = game(1,2,3);
  until('mine');
  s.people[1].bag.car = 1;
  s.people[2].bag.defuse = 1;
  s.people[3].bag.matrix = 1;
  act(1, 'mine', {cell:143});
  act(2, 'mine', {cell:142});
  host('skip');
  assert.equal(self(3).mines.length, 1);
  assert.equal(self(3).mines[0].kind, 'normal');
  assert.equal(self(3).bag.matrix, 1);
  assert.equal(view('host').log.at(-2), '3 号完成埋雷');
  until('claim');
  // Isolate the host's random placement from the following route.
  const start = s.mines.at(-1).cells[0] < 50 ? 90 : 0;
  act(1, 'car', {cell:start});
  host('skip');
  assert.equal(s.current, 2);
  assert.equal(self(1).bag.car, 1);
  assert.equal(self(1).ap, 4);
  act(2, 'claim', {cell:143});
  assert.equal(self(2).pending, 143);
  host('skip');
  assert.equal(self(2).bag.defuse, 1);
  assert.equal(self(2).ap, 3);
  assert.equal(s.current, 3);
});

test('冲锋车走入死路必须另选未探空格走满步数，实际占领仍在死路结束', () => {
  const {room, s, act, reject, until, self} = game(1,2);
  until('mine');
  s.people[1].bag.car = 1;
  s.board[1] = s.board[12] = s.board[10] = s.board[23] = 2;
  act(1, 'mine', {cell:142});
  act(2, 'mine', {cell:143});
  until('claim');
  act(1, 'car', {cell:0});
  assert.equal(s.carLeft, 3);
  reject(409, 1, 'end');
  reject(409, 1, 'claim', {cell:0});
  reject(400, 1, 'car', {cell:0});
  reject(400, 1, 'car', {cell:1});
  act(1, 'car', {cell:11});
  reject(400, 1, 'car', {cell:0});
  act(1, 'car', {cell:60});
  assert.deepEqual(s.carPath, [0,11,60]);
  assert.equal(s.carLeft, 1);
  reject(400, 1, 'car', {cell:100});
  const invalid = structuredClone(room);
  invalid.game.star.carPath = [0,60,11];
  assert.ok(!engine.valid(invalid));
  act(1, 'car', {cell:61});
  assert.equal(s.carLeft, 0);
  assert.equal(self(1).bag.car, 1);
  assert.equal(self(1).carsLeft, 0);
  assert.equal(self(1).ap, 4);
  act(1, 'claim', {cell:0});
  assert.equal(s.current, 2);
  assert.equal(self(1).ap, 3);
});

test('冲锋车在死路存档，恢复后可由本人继续或由主持人代行至步数用尽', () => {
  const {room, s, act, until} = game(1,2);
  until('mine');
  Object.assign(s.people[1].bag, {car:1, robot:1});
  s.board[1] = s.board[12] = 2;
  act(1, 'mine', {cell:142});
  act(2, 'mine', {cell:143});
  until('claim');
  act(1, 'robot', {axis:'row', line:11});
  act(1, 'car', {cell:0});
  const {serialize,deserialize} = require('node:v8');
  delete s.rules; // Legacy in-flight vehicles predate per-room resource settings.
  const saved = serialize(room);
  const resumed = deserialize(saved);
  assert.ok(engine.valid(resumed));
  engine.act(resumed, 'p1', {op:'car',cell:142});
  assert.ok(engine.valid(resumed));
  assert.deepEqual(resumed.game.star.carPath, [0,142]);
  assert.equal(resumed.game.star.carLeft, 2);
  assert.equal(resumed.game.star.current, 1);

  const delegated = deserialize(saved);
  engine.act(delegated, 'host', {op:'skip'});
  assert.ok(engine.valid(delegated));
  const star = delegated.game.star;
  assert.equal(star.current, 2);
  assert.equal(star.people[1].ap, 4);
  assert.equal(star.people[1].carsUsed, 1);
  assert.equal(star.log.filter(line => line.includes('冲锋车通过')).length, 4);
});

test('公开事件只随实际公开动作变化，私密竞价、雷达、排雷询问与重载均不重放音效', () => {
  const {room, s, act, host, until, view} = game(1,2);
  const first = view().event;
  assert.equal(first.type, 'round');
  assert.equal(view(2).event.id, first.id);
  assert.ok(!view().review);
  host('advance');
  const bidding = view().event;
  assert.equal(bidding.type, 'bid');
  act(2, 'bid', {amount:73});
  assert.deepEqual(view('host').event, bidding);
  act(1, 'bid', {amount:78});
  assert.equal(view().event.effect, 'control');
  act(1, 'order', {order:[1,2]});
  const turn = view().event;
  assert.deepEqual(turn.order, [1,2]);
  s.people[1].bag.radar = 1;
  s.people[1].bag.defuse = 1;
  act(1, 'radar');
  assert.deepEqual(view(1).event, turn);
  act(1, 'mine', {cell:0});
  assert.equal(view(2).event.cell, undefined);
  act(2, 'mine', {cell:100});
  until('claim');
  const previous = view().event;
  act(1, 'claim', {cell:0});
  assert.deepEqual(view().event, previous);
  act(1, 'defuse', {use:true});
  const occupied = view().event;
  assert.equal(occupied.type, 'claim');
  assert.equal(occupied.cell, 0);
  assert.notEqual(occupied.id, previous.id);
  const checkpoint = structuredClone(room);
  act(1, 'claim', {cell:1});
  const restored = engine.project(checkpoint, null);
  assert.deepEqual(restored.event, occupied);
  engine.act(checkpoint, 'p1', {op:'claim',cell:12});
  assert.notEqual(engine.project(checkpoint, null).event.id, view().event.id);
  until('shop');
  act(1, 'buy', {item:'matrix'});
  assert.equal(view().event.type, 'shop');
  assert.equal(view().event.item, undefined);
  until('ended', 4);
  const {events} = view().review;
  assert.deepEqual(events.find(e => e.type === 'control').amount, 78);
  assert.deepEqual(events.filter(e => e.type === 'mine').map(e => e.cell), Array(8).fill(undefined));
  assert.equal(events.filter(e => e.type === 'shop').length, 6);
  assert.ok(!/探测雷达|排雷手|矩阵地雷|金币不足|73 金币|\+10 金币/.test(JSON.stringify(events)));
  assert.deepEqual(view('host').review, view(1).review);
});

test('终局按逐步公开操作还原棋盘，包含四轮阶段、占领回滚、车、透视、扫雷和成就跳转', () => {
  const {room, s, act, until, view} = game(1,2);
  until('mine');
  act(1, 'mine', {cell:2});
  act(2, 'mine', {cell:13});
  until('claim');
  Object.assign(s.people[1].bag, {robot:1, lens:1});
  s.people[2].bag.car = 1;
  act(1, 'robot', {axis:'col',line:11});
  act(1, 'claim', {cell:0});
  act(1, 'lens', {cell:1});
  act(1, 'claim', {cell:1});
  act(1, 'claim', {cell:2});
  const blast = view().event;
  assert.deepEqual(blast.blast, [2]);
  act(2, 'car', {cell:12});
  act(2, 'car', {cell:13});
  act(2, 'claim', {cell:13});
  act(2, 'end');
  until('claim', 4);
  act(1, 'end');
  const lastMine = s.mines[0].cells[0];
  act(2, 'claim', {cell:lastMine});
  const final = view();
  const {events, achievements} = final.review;
  assert.equal(final.event.type, 'result');
  assert.equal(final.event.effect, 'blast');
  assert.equal(final.event.cell, lastMine);
  assert.equal(events.find(e => e.id === final.event.effectId).type, 'blast');
  assert.equal(events[0].type, 'start');
  assert.ok(events[0].board.every(v => !v));
  assert.equal(events.at(-1).type, 'result');
  assert.deepEqual(events.at(-1).ranks, s.ranks);
  assert.deepEqual(events.at(-1).board, s.board);
  assert.deepEqual(events.filter(e => e.type === 'round').map(e => e.round), [1,2,3,4]);
  assert.deepEqual(events.filter(e => e.type === 'roundEnd').map(e => e.round), [1,2,3,4]);
  assert.equal(new Set(events.map(e => e.id)).size, events.length);
  assert.equal(events.filter(e => e.type === 'order').length, 11);
  assert.ok(!events.some(e => e.round === 4 && e.stage === 'shop'));
  assert.equal(events.find(e => e.type === 'robot').line, 11);
  assert.equal(events.find(e => e.type === 'lens').count, 0);
  const i = events.findIndex(e => e.id === blast.id);
  assert.deepEqual(events[i-1].board.slice(0,3), [1,1,0]);
  assert.deepEqual(events[i].board.slice(0,3), [0,0,0]);
  assert.equal(events.find(e => e.type === 'car').cell, 12);
  assert.equal(events.find(e => e.car).cell, 13);
  assert.equal(achievements.length, 2);
  const [first, second] = achievements;
  assert.deepEqual([first.claims,first.streak,first.hits,first.losses,first.controls], [2,2,1,2,2]);
  assert.deepEqual([second.land,second.largest,second.probes,second.hits,second.losses], [1,1,2,1,0]);
  for (const a of achievements) assert.ok(a.title && a.text && events[a.index]);
  const {serialize,deserialize} = require('node:v8');
  assert.deepEqual(engine.project(deserialize(serialize(room)), null).review, final.review);
});

test('旧档无公开记录时不虚构历史和成就', () => {
  const {room, s, until, view} = game(2);
  until('mine');
  delete s.replay;
  assert.ok(engine.valid(room));
  until('ended', 4);
  assert.equal(view().event, null);
  assert.ok(!view().review);
  assert.equal(view().ranks.length, 1);
});

test('复盘同格追击与净化时同时清除目标和周边，路径回滚与净化重叠只算一次损失', () => {
  const {act, until, view} = game(1,2,3);
  until('mine');
  for (const seat of [1,2,3]) act(seat, 'mine', {cell:80});
  until('claim');
  for (const [seat,cell] of [[1,13],[2,12],[3,143]]) {
    act(seat, 'claim', {cell});
    act(seat, 'end');
  }
  until('shop');
  act(1, 'buy', {item:'chase'});
  act(2, 'buy', {item:'purge'});
  act(3, 'buy', {item:''});
  until('mine', 2);
  act(1, 'mine', {cell:80,specials:[{kind:'chase',cell:25,target:143}]});
  act(2, 'mine', {cell:80,specials:[{kind:'purge',cell:25}]});
  act(3, 'mine', {cell:80});
  until('claim');
  act(1, 'claim', {cell:24});
  act(1, 'claim', {cell:25});
  until('ended', 4);
  const {events, achievements} = view().review;
  const at = events.findIndex(e => e.type === 'blast');
  assert.equal(events[at-1].board.filter(Boolean).length, 4);
  assert.ok(events[at].board.every(v => !v));
  assert.deepEqual(achievements.map(a => [a.claims, a.losses, a.hits]), [[2,2,1],[1,1,0],[1,1,0]]);
  assert.ok(!/追击|净化|80 格|\+10 金币/.test(JSON.stringify(events)));
});

test('存档中的复盘拒绝断帧、非法位置、混入隐藏字段和错误操作边界', () => {
  const {room, s, until, act} = game(1);
  until('mine');
  act(1, 'mine', {cell:99});
  until('claim');
  act(1, 'claim', {cell:0});
  const {tape} = s.replay;
  const lines = tape.split('\n');
  const last = JSON.parse(lines.pop());
  const change = data => [...lines,JSON.stringify([...last.slice(0,5), data])].join('\n');
  for (const patch of [{tape:'invalid'}, {from:2}, {tape:lines.join('\n')},
    {tape:change({cell:999})}, {tape:change({cell:0, owner:1})}]) {
    const broken = structuredClone(room);
    Object.assign(broken.game.star.replay, patch);
    assert.equal(engine.valid(broken), false);
  }
});

test('讨论默认五分钟，逐人占领默认两分钟，所有计时项必须为 0 到 3600 的整数', () => {
  assert.deepEqual(game(1).s.rules, {
    freeSeconds:300, discussSeconds:300, initialGold:100, actionPoints:4,
    bidSeconds:60, orderSeconds:60, mineSeconds:60, claimSeconds:120, shopSeconds:60
  });
  for (const key of ['freeSeconds','discussSeconds','bidSeconds','orderSeconds','mineSeconds','claimSeconds','shopSeconds']) {
    const partial = {...defaultStarRules};
    delete partial[key];
    assert.equal(validStarRules(partial), false);
    for (const value of [0, 1, 3600]) assert.ok(validStarRules({...partial, [key]:value}));
    for (const value of [-1, 0.5, '300', 3601, null]) assert.equal(validStarRules({...partial, [key]:value}), false);
  }
});

test('开局规则完整校验，初始金币可设为零，旧存档仍按每轮四点继续', () => {
  const low = {...defaultStarRules, initialGold:0, actionPoints:1};
  assert.ok(validStarRules(low));
  assert.ok(validStarRules({...defaultStarRules, freeSeconds:3600, discussSeconds:3600, initialGold:999, actionPoints:8}));
  const {room, s, self, host, act, until} = configured(low, 1);
  assert.equal(self(1).gold, 0);
  assert.equal(self(1).ap, 1);
  assert.match(s.log[0], /初始 0 金币/);
  for (const invalid of [undefined, null, [], {}, {...low, extra:0}, {...low, initialGold:-1},
    {...low, initialGold:'0'}, {...low, initialGold:1000}, {...low, actionPoints:0},
    {...low, actionPoints:9}, {...low, actionPoints:2.5}, {...low, freeSeconds:3601},
    {...low, freeSeconds:null}, {...low, discussSeconds:-1}, {...low, discussSeconds:1.2}]) {
    assert.equal(validStarRules(invalid), false);
    assert.equal(engine.valid({...room, game:{star:{...s, rules:invalid}}}), false);
    if (invalid !== undefined) assert.throws(() => configured(invalid, 1), {status:400});
  }
  host('advance');
  act(1, 'bid', {amount:1});
  assert.equal(s.controller, 0);
  until('claim');
  act(1, 'claim', {cell:s.board.findIndex((_, i) => !s.mines[0].cells.includes(i))});
  assert.equal(s.stage, 'shop');
  assert.equal(self(1).ap, 0);
  const legacy = game(2);
  delete legacy.s.rules;
  assert.ok(engine.valid(legacy.room));
  legacy.until('free', 2);
  assert.equal(legacy.self(2).ap, 8);
  assert.equal(legacy.self(2).gold, 100);
});

test('整局使用开局时的资源设置，结转行动点受实际轮数约束，公开复盘标注发放量', () => {
  const rules = {...defaultStarRules, freeSeconds:30, discussSeconds:15, initialGold:999, actionPoints:8};
  const {room, s, act, host, self, until, view} = configured(rules, 2, 4);
  rules.initialGold = 0;
  rules.actionPoints = 1;
  assert.equal(s.rules.initialGold, 999);
  assert.equal(self(2).gold, 999);
  assert.equal(self(4).ap, 8);
  host('advance');
  act(2, 'bid', {amount:205});
  act(4, 'bid', {amount:0});
  until('free', 4);
  assert.equal(self(2).gold, 794);
  assert.equal(self(4).ap, 32);
  const corrupt = structuredClone(room);
  corrupt.game.star.people[4].ap++;
  assert.equal(engine.valid(corrupt), false);
  until('ended', 4);
  const {events} = view().review;
  assert.match(events[0].text, /每人初始 999 金币/);
  assert.equal(events.filter(e => e.type === 'round' && e.text.includes('获得 8 行动点')).length, 4);
});

test('九人每轮八点时，冲锋车探完最后两个空格即返回，星图占满的当轮直接结算', () => {
  const seats = [1,2,3,4,5,6,7,8,9];
  const {room,s,until,act,view,self} = configured({...defaultStarRules, actionPoints:8}, ...seats);
  const route = Array.from({length:144}, (_, i) => Math.floor(i/12)%2 ? i + 11 - 2*(i%12) : i);
  for (const round of [1,2]) {
    until('mine', round);
    for (const seat of seats) act(seat, 'mine', {cell:143});
    until('claim', round);
    if (round === 2) act(1, 'robot', {axis:'row', line:11});
    for (const seat of seats) {
      for (const cell of route.splice(0, round === 2 && seat === 9 ? 6 : 8)) act(seat, 'claim', {cell});
    }
    if (round === 2) act(9, 'end');
    until('shop');
    for (const seat of seats) {
      const item = round === 1 ? ({1:'robot', 2:'car'}[seat] || '') : seat === 2 ? 'robot' : '';
      act(seat, 'buy', {item});
    }
  }
  assert.deepEqual(route, [133,132]);
  until('mine', 3);
  for (const seat of seats) act(seat, 'mine', {cell:132});
  until('claim', 3);
  act(1, 'end');
  act(2, 'robot', {axis:'row', line:11});
  act(2, 'car', {cell:133});
  assert.equal(s.carLeft, 1);
  const saved = structuredClone(room);
  engine.act(saved, 'host', {op:'skip'});
  assert.ok(engine.valid(saved));
  assert.equal(saved.game.star.current, 3);
  act(2, 'car', {cell:132});
  assert.equal(s.carLeft, 0);
  assert.equal(self(2).ap, 8);
  act(2, 'claim', {cell:133});
  act(2, 'claim', {cell:132});
  assert.equal(room.phase, 'ended');
  assert.equal(room.round, 3);
  assert.equal(s.ranks.reduce((total,p) => total+p.land, 0), 144);
  assert.ok(engine.valid(structuredClone(room)));
  const {events, achievements} = view().review;
  assert.equal(events.at(-1).round, 3);
  assert.match(events.at(-2).text, /星图已占满/);
  assert.deepEqual(events.at(-1).board, s.board);
  assert.equal(achievements.find(p => p.seat === 2).lastRound, 2);
  assert.ok(!achievements.some(a => a.text.includes('四轮')));
});
