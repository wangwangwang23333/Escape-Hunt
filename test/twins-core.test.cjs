'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../public/twins/core.js');

const setup = {start:'W32', strength:4, speed:4, load:2, item:'cloak'};
const room = options => T.create({
  multiplayer:true, human:false, n:3, seed:5, dynamic:false, power:false, ...options
});
function start(options={}) {
  const g = room(options);
  for (const [i, origin] of ['E72','W32','E22'].entries()) {
    T.configure(g, i+1, {...setup, start:origin});
  }
  return T.open(g);
}
function submit(g, dest, extra={}) {
  const moves = {};
  dest.forEach((to, i) => {
    moves[i+1] = T.validate(g, i+1, {to, vote:['W8','W7','W6','W5','W4','W3'][g.round-1], ...extra[i+1]});
  });
  T.step(g, null, moves);
}

test('双塔联机允许独立选择出生房、三项加点和道具，封盘前不公布多人房', () => {
  const g = room();
  const saved = structuredClone(g);
  for (const invalid of [
    {start:'W81'}, {speed:0,strength:8}, {strength:3}, {load:'2'}, {item:'fake'}
  ]) {
    assert.throws(() => T.configure(g, 3, {...setup, ...invalid}));
    assert.deepEqual(g, saved);
  }
  assert.throws(() => T.configure(g, 0, setup));
  assert.throws(() => T.step(g));
  const before = T.view(g, 0);
  T.configure(g, 1, setup);
  T.configure(g, 2, {...setup, strength:5, speed:3, item:'flask'});
  T.configure(g, 3, {...setup, start:'E22', strength:6, load:0});
  assert.deepEqual(T.view(g, 0), before);
  assert.equal(T.view(g, 1).opening, undefined);
  T.open(g);
  assert.deepEqual(T.view(g, 0).opening, {sites:['W32']});
  assert.deepEqual(g.people.map(p => [p.loc,p.power,p.base,p.speed,p.load,p.item,p.hp]), [
    ['W32',4,4,4,2,'cloak',9],['W32',5,3,3,2,'flask',10],['E22',6,4,4,0,'',10]
  ]);
  assert.throws(() => T.configure(g, 1, setup));
  assert.throws(() => T.view(g, 4));
  assert.throws(() => T.view(g, '1'));
});

test('同房出生只按武力差扣血，最高者并列免伤，封盘或读档均不重复结算', () => {
  const g = room({auction:true,economy:true});
  T.configure(g,1,{...setup,strength:9,speed:1,load:0});
  T.configure(g,2,{...setup,strength:9,speed:1,load:0});
  T.configure(g,3,{...setup,strength:0,speed:9,load:1});
  const stock = structuredClone(g.stock);
  T.open(g);
  assert.deepEqual(T.view(g,0).players.map(p=>p.hp),[10,10,1]);
  assert.deepEqual(g.stock,stock);
  assert.ok(g.people.every(p=>p.cash===6&&!p.bag.length&&!p.shadow));
  assert.equal(g.people[2].item,'cloak');
  assert.equal(g.results.length,0);
  assert.deepEqual(T.open(JSON.parse(JSON.stringify(g))),g);
  submit(g,['W42','W22','W52']);
  assert.match(T.view(g,3).results[0].log.join(' '),/出生战斗 · 扣 9 血/);
});

test('联机刀枪每把加 2 点，枪械压制只针对没枪的输家，压制后仍可闪避',()=>{
  const g=room();
  T.configure(g,1,{...setup,start:'W32',strength:4,speed:3,load:3});
  T.configure(g,2,{...setup,start:'W22',strength:3,speed:4,load:3});
  T.configure(g,3,{...setup,start:'W72',strength:3,speed:5,load:2});
  T.open(g);
  g.people[0].bag=['手枪','刀','刀'];
  g.people[1].bag=['手枪','手枪','水'];
  g.people[2].bag=['刀','刀'];
  assert.deepEqual(g.people.map(T.combatPower),[10,7,7]);
  assert.equal(T.combatPower(T.view(g,1).me),10);
  assert.match(g.board.W31.text,/每把刀或手枪都加 2 点/);
  submit(g,['W42','W42','W42']);
  assert.deepEqual(g.people.map(p=>p.hp),[10,7,1]);
  assert.match(g.people[1].log.join(' '),/战斗原伤 3/);
  assert.match(g.people[2].log.join(' '),/枪械压制原伤 10，闪避 1/);
});

test('联机暗影继承基础速度，临时加速不保留，移动与人机都遵守实际步数',()=>{
  for(const speed of [1,8]){
    const g=room();
    T.configure(g,1,{...setup,start:'W32',strength:8-speed,speed});
    T.configure(g,2,{...setup,start:'E72'});
    T.configure(g,3,{...setup,start:'E22'});
    T.open(g);
    Object.assign(g.people[0],{hp:1,speed:speed+2});
    submit(g,['W42','E62','E32'],{1:{vote:'W4'},2:{vote:'W4'},3:{vote:'W4'}});
    const p=g.people[0];
    assert.deepEqual([p.shadow,p.loc,p.speed,T.view(g,1).me.speed],[true,'W51',speed,speed]);
    const far=()=>T.validate(g,1,{to:'W12'});
    if(speed===1)assert.throws(far,/无法抵达/);
    else assert.equal(far().to,'W12');
    const bot=T.botMove(g,p);
    assert.ok(T.path(p.loc,bot.to,g.now.bridges,true).length<=speed);
  }
});

test('交水粮、缺粮扣血后吃药片，个人日志保留实际扣血和回血',()=>{
  const g=start();
  submit(g,['E62','W42','E32']);
  g.people[0].bag=['水','药片'];
  g.people[0].hp=1;
  submit(g,['E52','W32','E22'],{1:{vote:'W1'},2:{vote:'W1'},3:{vote:'W1'}});
  const result=T.view(g,1).results[1];
  assert.match(result.log.join(' '),/上交 水.*缺少水粮 -1 血.*药片 \+2 血/);
  assert.equal(result.hp,2);
  assert.ok(!g.people[0].shadow);
  assert.deepEqual(g.people[0].bag,[]);
});

test('移动不代投，毒气票单独校验，空票不产生污染，暗影不能投票', () => {
  const g=start({gas:true});
  const plan=T.validate(g,1,{to:'E62'});
  assert.equal(plan.vote,'');
  for(const vote of [undefined,null,false,{},'','E9','E62']){
    assert.throws(()=>T.validateVote(g,1,vote));
  }
  g.gas=['E6'];
  assert.throws(()=>T.validateVote(g,1,'E6'));
  assert.equal(T.validateVote(g,1,'W6'),'W6');
  Object.assign(g.people[2],{shadow:true,hp:0,item:''});
  assert.throws(()=>T.validateVote(g,3,'W6'),/暗影/);
  assert.throws(()=>T.validate(g,3,{to:'E32',vote:'E4'}),/暗影/);
  assert.equal(T.validateVote(g,3,''),'');
  assert.ok(!T.botMove(g,g.people[2]).vote);
  T.step(g,null,{1:plan,2:{to:'W42'},3:{to:'E32'}});
  assert.deepEqual(g.gas,['E6']);
  assert.ok(g.decisions[0].every(m=>m.vote===''));
  assert.equal(g.people[0].hp,9);
});

test('分区毒气并列最高全部当轮生效，只看落点，随后先防护再扣血', () => {
  const g=start({gas:true});
  submit(g,['E52','W43','E32'],{1:{vote:'E6'},2:{vote:'E3'},3:{vote:'W4'}});
  assert.deepEqual(g.gas,['E6','W4','E3']);
  assert.match(T.view(g,1).results[0].log.join(' '),/毒气票 · 东塔6 层/);
  assert.doesNotMatch(JSON.stringify(T.view(g,0)),/毒气票/);
  assert.deepEqual(g.log[0].before,[]);
  assert.deepEqual(g.log[0].gas,g.gas);
  assert.deepEqual(g.people.map(p=>p.hp),[10,10,9]);
  const v=T.view(g,0);
  assert.match(v.results[0].news.join(' '),/东塔6 层、西塔4 层、东塔3 层/);
  assert.deepEqual(T.voteOptions({...v,rules:{gas:true}}),T.voteOptions(g));
  assert.equal(T.voteOptions(g).length,13);
  assert.ok(T.voteOptions(g).includes('W6'));
});

test('整层毒气合并两塔票数，兼容旧存档的东塔票，并列时污染所有最高票楼层', () => {
  const g=start();
  assert.equal(g.cfg.gas,false);
  assert.equal(T.validateVote(g,1,'E6'),'W6');
  assert.deepEqual(T.voteOptions(g),['W8','W7','W6','W5','W4','W3','W2','W1']);
  T.step(g,null,{1:{to:'E62',vote:'E6'},2:{to:'W42',vote:'W6'},3:{to:'E32',vote:'E3'}});
  assert.deepEqual(g.gas,['W6','E6']);
  for(const vote of g.gas)assert.throws(()=>T.validateVote(g,2,vote));
  submit(g,['E72','W52','E42'],{1:{vote:'W7'},2:{vote:'E5'},3:{vote:'W4'}});
  assert.deepEqual(g.gas,['W6','E6','W7','E7','W5','E5','W4','E4']);
  assert.deepEqual(T.voteOptions({gas:g.gas,rules:{gas:false}}),['W8','W3','W2','W1']);
});

test('人机在集资和工程师模式都投有效票，最后只剩自身区域也投，全图污染仍可结算',()=>{
  for(const auction of [true,false])for(const gas of [true,false]){
    const g=start({auction,economy:true,gas});
    const all=T.voteOptions(start({gas:true}));
    for(const p of g.people){
      const m=T.botMove(g,p);
      assert.ok(T.voteOptions(g).includes(m.vote));
      assert.equal(T.validateVote(g,p.id,m.vote),m.vote);
      assert.notEqual(m.vote,gas?m.to.slice(0,2):'W'+m.to[1]);
    }
    g.gas=all.filter(z=>gas?z!=='W6':z[1]!=='6');
    for(const p of g.people)assert.equal(T.botMove(g,p).vote,'W6');
    T.step(g);
    assert.deepEqual(T.voteOptions(g),[]);
    assert.equal(g.gas.length,16);
    assert.equal(T.validateVote(g,1,''),'');
    assert.throws(()=>T.validateVote(g,1,'W6'));
    for(const p of g.people)assert.ok(!T.botMove(g,p).vote);
    while(!g.ended)T.step(g);
    assert.equal(g.gas.length,16);
    assert.ok(g.decisions.slice(1).flat().every(m=>!m.vote));
  }
});

test('争抢最后一张物资时按行动顺序，优先搜集先抽，同档依旧按顺序，未抽到不扣款',()=>{
  for(const [rush,winner] of [[[],3],[[1],1],[[1,2],2]]){
    const g=room({auction:true,economy:true,bounty:false});
    for(const p of g.people)T.configure(g,p.id,{...setup,start:'W32'});
    T.open(g);
    g.order=[3,2,1];
    g.stock.W31=['刀'];
    const extra=Object.fromEntries(rush.map(id=>[id,{service:'rush'}]));
    submit(g,['W31','W31','W31'],extra);
    assert.deepEqual(g.people.filter(p=>p.bag.includes('刀')).map(p=>p.id),[winner]);
    assert.deepEqual(g.order,[3,2,1]);
    for(const p of g.people)assert.equal(p.cash,p.id===winner&&rush.length?4:6);
  }
});

test('工程师可落在任意座，只有本人能开桥，封盘和重连不恢复次数，集资局无工程师', () => {
  const seats = new Set();
  for (let seed=1; seed<=64; seed++) {
    const g = start({seed});
    const assigned = g.people.filter(p => p.slots);
    assert.equal(assigned.length, 1);
    seats.add(assigned[0].id);
  }
  assert.equal(seats.size, 3);
  const g = start();
  const bridge = T.view(g, 2).options[0];
  assert.ok(bridge);
  assert.deepEqual(T.view(g, 1).options, []);
  assert.throws(() => T.validate(g, 1, {to:'E62', bridge}));
  submit(g, ['E62','W42','E32'], {2:{bridge}});
  T.open(g);
  assert.equal(g.now.extra, bridge);
  assert.equal(T.view(g, 2).slots, 1);
  assert.deepEqual(T.view(g, 0).options, []);
  const restored = JSON.parse(JSON.stringify(g));
  assert.deepEqual(T.view(restored, 2), T.view(g, 2));
  assert.ok(start({auction:true,engineer:true}).people.every(p => !p.slots));
});

test('单人检查与全员提交均不提前结算，无效行动不能改变任何座位', () => {
  const g = start({auction:true, economy:true});
  const before = structuredClone(g);
  const move = T.validate(g, 2, {to:'W23', use:true, service:'rush'});
  assert.equal(move.to, 'W23');
  assert.deepEqual(g, before);
  for (const invalid of [null, {to:'E81'}, {to:'W32'}, {to:'W23',keep:{}},
    {to:'W23',take:true}, {to:'W23',bridge:2}, {to:'W23',use:'false'}]) {
    assert.throws(() => T.validate(g, 2, invalid));
  }
  assert.throws(() => T.validate(g, 0, move));
  assert.throws(() => T.step(g, null, {2:move, 3:{to:'E22'}}));
  assert.deepEqual(g, before);
  T.step(g, null, {2:move});
  assert.equal(g.log[0].turns.length, 3);
  assert.equal(g.log[0].turns[1].loc, 'W23');
  assert.equal(g.log[0].turns[1].stats.item, 'cloak');
});

test('私人查货只扣本人一次，投屏和其他座位只见公共事件，终局才解锁回放', () => {
  const g = start({auction:true, economy:true, bounty:false});
  submit(g, ['E62','W22','E32']);
  submit(g, ['E72','W32','E22']);
  const first = T.view(g), screen = T.view(g, 0);
  assert.ok(T.view(g, 2).canScout.includes('W23'));
  T.scout(g, 'W23', 2);
  assert.deepEqual(T.view(g), first);
  assert.deepEqual(T.view(g, 0), screen);
  assert.equal(T.view(g, 2).me.cash, 3);
  assert.deepEqual(T.view(g, 2).me.scout.cards, g.stock.W23.slice(0,2));
  assert.throws(() => T.scout(g, 'W23', 2));
  assert.throws(() => T.scout(g, 'W23', 0));
  submit(g, ['E62','W42','E32']);
  const v = T.view(g, 0);
  assert.ok(!('me' in v) && !('slots' in v));
  for (const line of v.results) assert.deepEqual(Object.keys(line).sort(), ['gas','news','now','round']);
  assert.deepEqual(T.view(g, 2).results[2].ledger, [{name:'查库存', delta:-3}]);
  assert.equal(T.view(g, 2).results[2].cash, 3);
  for (const p of g.people) {
    const personal = T.view(g, p.id);
    assert.equal(personal.me.id, p.id);
    assert.deepEqual(personal.replay, []);
    for (const [i, result] of personal.results.entries()) {
      const turn = g.log[i].turns[p.id-1];
      assert.equal(result.loc, turn.loc);
      assert.deepEqual(result.log, turn.events);
      assert.deepEqual(result.path, turn.path);
      assert.deepEqual(result.ledger, turn.ledger);
    }
    if (p.id!==2) assert.ok(!JSON.stringify(personal).includes('查库存'));
  }
  v.results[0].news.length = 0;
  assert.notEqual(g.results[0].news.length, 0);
  while (!g.ended) T.step(g);
  assert.deepEqual(T.view(g, 0).replay, T.view(g, 2).replay);
  assert.equal(T.view(g, 0).replay[2].turns[1].stats.inspected, 'W23');
});

test('关闭送件和桥费时仍可签收免交水粮、集资和通行', () => {
  const g = start({auction:true, economy:true, delivery:false, traffic:false, bounty:false});
  submit(g, ['E62','W42','E32']);
  submit(g, ['E52','W63','E42'], {2:{bid:1, level:4}});
  assert.equal(g.now.extra, 4);
  assert.equal(T.view(g, 2).me.sponsored, 0);
  submit(g, ['E62','E41','W43']);
  const p = T.view(g, 2).me;
  assert.ok(p.stats.delivery);
  assert.equal(p.cash, 5);
  assert.equal(p.earned.delivery, false);
  assert.equal(p.earned.bridge, false);
  assert.equal(g.log[2].turns[2].path.includes('E41'), true);
});

test('首轮用飞钩跨塔仍消耗飞钩，水粮免交，罐头不可用', () => {
  const g = room({n:2});
  T.configure(g, 1, {...setup, item:'rope'});
  T.configure(g, 2, {...setup, start:'E72', item:'flask'});
  T.open(g);
  assert.throws(() => T.validate(g, 2, {to:'E62', use:true}));
  submit(g, ['E52','E62'], {1:{use:true}});
  assert.deepEqual(g.people.map(p => [p.hp,p.item]), [[10,''],[10,'flask']]);
});

test('飞钩和罐头把水粮需求降到一张，优先交水，已有单人机房奖励或餐票时保留罐头', () => {
  for (const item of ['rope','flask']) {
    const g = room({n:2,gas:true});
    T.configure(g, 1, {...setup, item});
    T.configure(g, 2, {...setup, start:'E72'});
    T.open(g);
    submit(g, ['W42','E62']);
    // 西塔用罐头，跨塔用飞钩。两边分别落在楼梯、单人机房或餐厅。
    const [stairs,solo,canteen] = item==='rope' ? ['E52','E21','E43'] : ['W32','W73','W41'];
    if(item==='flask'){
      const v=T.view(g,1);
      assert.ok(T.usable(v,stairs));
      assert.equal(T.usable(v,solo),false);
      assert.equal(T.usable(v,canteen),false);
      v.me.meals.push('W');
      assert.ok(T.usable(v,canteen));
    }
    function settle(to,bag) {
      const h = structuredClone(g), p = h.people[0];
      p.bag = bag;
      submit(h, [to,'E72'], {1:{use:true,vote:'E8'},2:{vote:'E8'}});
      return [p.hp,p.bag,p.item];
    }
    assert.deepEqual(settle(stairs,['粮','水']), [10,['粮'],'']);
    assert.deepEqual(settle(stairs,['粮']), [10,[],'']);
    assert.deepEqual(settle(stairs,[]), [9,[],'']);
    const kept = item==='flask' ? 'flask' : '';
    assert.deepEqual(settle(solo,['水','粮']), [10,['粮'],kept]);
    assert.deepEqual(settle(canteen,['水','粮']), [10,['水','粮'],kept]);
  }
});

test('六个金币开关互相独立，禁用后菜单、单人校验和人机均遵守', () => {
  const flags = ['bounty','delivery','traffic','rush','boat','order'];
  for (let i=0; i<64; i++) {
    const cfg = Object.fromEntries(flags.map((k,j) => [k, !!(i & (1<<j))]));
    const g = start({auction:true, economy:true, ...cfg});
    const v = T.view(g, 2);
    for (const k of flags) assert.equal(v[k], cfg[k]);
    const checks = [['rush','W23','rush'], ['boat','W53','boat'], ['order','W22','order:'+g.now.market[0]]];
    for (const [flag, to, service] of checks) {
      assert.equal(T.services(v, to).some(s => s.id===service), cfg[flag]);
      const validate = () => T.validate(g, 2, {to, service});
      if (cfg[flag]) assert.doesNotThrow(validate);
      else assert.throws(validate);
    }
    assert.equal(v.now.bounties.length, cfg.bounty?2:0);
    assert.equal(v.next.bounties.length, cfg.bounty?2:0);
    while (!g.ended) {
      T.step(g);
      for (const p of g.people) {
        if (!cfg.bounty) assert.equal(p.earned.bounty, false);
        if (!cfg.delivery) assert.equal(p.earned.delivery, false);
        if (!cfg.traffic) assert.equal(p.earned.bridge, false);
        if (p.stats.service) assert.equal(cfg[p.stats.service.split(':')[0]], true);
      }
    }
  }
  for (const partial of [{auction:false,economy:true}, {auction:true,economy:false}]) {
    const v = T.view(start(partial), 2);
    assert.ok(flags.every(k => !v[k]));
  }
  const options = {auction:true,economy:true,gear:false,ferry:false,shadowPaths:false,oneCoin:false};
  const g = start(options), v = T.view(g, 2);
  assert.equal(v.order, false);
  assert.equal(v.boat, false);
  assert.deepEqual(T.board(options), g.board);
  for (const room of ['W21','E61','W53','E41','W51','E53']) assert.equal(g.board[room], undefined);
  assert.match(g.board.W61.text, /2 枚纪念币/);
});

test('查货后断线恢复只记一次支出，2 至 14 人极端配点可完成六轮', () => {
  const g = start({auction:true, economy:true, bounty:false, rush:false, order:false, boat:false});
  submit(g, ['E62','W22','E32']);
  submit(g, ['E72','W32','E22']);
  T.scout(g, 'W23', 2);
  const resumed = JSON.parse(JSON.stringify(g));
  T.step(g);
  T.step(resumed);
  const v = T.view(g, 2);
  assert.deepEqual(T.view(resumed, 2), v);
  assert.deepEqual(v.results[2].ledger, [{name:'查库存', delta:-3}]);
  assert.equal(v.me.cash, 3);
  assert.deepEqual(v.me.scout, resumed.people[1].scout);
  for (let n=2; n<=14; n++) {
    const h = room({n, seed:7100+n, dynamic:true, mask:true, power:true, auction:n%2===0, economy:true});
    for (let id=1; id<=n; id++) {
      const [strength,speed,load] = [[9,1,0],[0,10,0],[0,1,9]][id%3];
      T.configure(h, id, {...setup, strength,speed,load, start:T.spawn[id%6]});
    }
    T.open(h);
    for (let i=0; i<6 && !h.ended; i++) T.step(h);
    assert.equal(h.ended, true);
    assert.equal(h.ranks.length, n);
    assert.ok(h.people.every(p => p.cash>=0 && p.bag.length<=p.load && (p.load||!p.item)));
  }
});

test('机房降温可独立关闭，保留合作奖励及使用次数',()=>{
  for(const heat of [false,true]){
    const g=start({heat,gear:false,engineer:false,ferry:false,gas:true});
    submit(g,['E32','W72','E23']);
    submit(g,['E21','W73','E22'],{1:{vote:'E8'},2:{vote:'E8'},3:{vote:'E8'}});
    assert.equal(g.people[0].heat,heat);
    assert.equal(g.people[1].heat,heat);
    assert.ok(g.people.slice(0,2).every(p=>p.syncUsed&&p.hp===10));
    submit(g,['E22','W72','E23']);
    assert.ok(g.people.slice(0,2).every(p=>!p.heat&&p.hp===(heat?7:8)));
  }
});
