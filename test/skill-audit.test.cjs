'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const sheets=require('../server/sheets.cjs');
const {distance,pathTo,spawn}=require('../public/routes.mjs');

// Start with real role assignment, inventory, plans and initial point allocation.
// Each test controls whose turn is active and which previous location to use.
function table(...jobs){
  const players=jobs.map((job,i)=>({id:'p'+(i+1),seat:i+1,job}));
  const room={
    phase:'talk',round:1,rounds:6,current:null,finished:[],order:players.map(p=>p.seat),
    version:1,players:new Map(players.map(({id,seat})=>[id,{id,seat}])),examples:[],
    personal:new Map(players.map(({id,job})=>[id,{job}])),sheets:new Map(),game:{},hazards:[]
  };
  sheets.init(room);
  sheets.onRound(room);
  const person=n=>room.sheets.get('p'+n);
  const view=n=>sheets.view(room,'p'+n);
  const act=(n,op,data={})=>sheets.modify(room,'p'+n,{op,...data});
  const skill=(n,data)=>act(n,'skill',data);
  const move=(n,...path)=>act(n,'move',{path});
  const build=(n,location,power=3,speed=3,load=4)=>act(n,'build',{location,power,speed,load});
  players.forEach(({seat})=>build(seat,spawn[(seat-1)%spawn.length]));
  function turn(n){
    room.phase='turn';room.current=n;
    room.finished=room.order.slice(0,room.order.indexOf(n));
  }
  function next(){
    room.round++;room.phase='talk';room.current=null;room.finished=[];
    sheets.onRound(room);
  }
  function resolve(){
    room.finished=room.order.slice();
    room.phase=sheets.resolve(room);
    return room.phase;
  }
  return {room,person,view,act,skill,move,build,turn,next,resolve};
}
const attributes=p=>[p.power,p.speed,p.load];

test('个人战力与结算共用刀枪判定，只回传总战力和持枪标记，暗影与公示不展示',()=>{
  const {room,person,view}=table('雇佣兵','化学家');
  person(1).bag=['刀','刀'];
  person(2).bag=['刀','火箭筒'];
  assert.deepEqual(view(1).combat,{strength:7,gun:true});
  assert.deepEqual(view(2).combat,{strength:5,gun:false});
  person(1).bag.pop();
  assert.deepEqual(view(1).combat,{strength:5,gun:true});
  person(1).shadow=true;
  assert.equal('combat' in view(1),false);
  assert.doesNotMatch(JSON.stringify(sheets.summary(room)),/strength|combat|gun/);
});

test('旧局没有技能回执时按首次有效操作补记，拒绝、重复、换轮都不串入结果',()=>{
  const {room,person,view,turn,skill,next}=table('黑客','化学家');
  const s=person(1);
  assert.deepEqual(view(1).plan.skillResults,{});
  delete s.plan.skillResults;
  turn(1);
  assert.throws(()=>skill(1,{mode:'block',room:'不存在'}),/目标无效/);
  assert.equal(s.plan.skillResults,undefined);
  skill(1,{mode:'B101',room:'votes'});
  skill(1,{mode:'block',room:'B204'});
  const results={remote:'远程控制室 · 本轮票数 10',block:'本轮已关闭 B204'};
  assert.throws(()=>skill(1,{mode:'block',room:'B503'}),/次数上限/);
  assert.deepEqual(view(1).plan.skillResults,results);
  assert.deepEqual(view(2).plan.skillResults,{});
  assert.deepEqual(s.log.slice(-2),Object.values(results));
  assert.doesNotMatch(s.log.join(' '),/已发动职业技能/);
  assert.doesNotMatch(JSON.stringify(sheets.summary(room)),/skillResults|B204|远程/);
  next();turn(1);
  assert.deepEqual(view(1).plan.skillResults,{});
  assert.deepEqual(s.used,{remote:1,block:1});
  assert.throws(()=>skill(1,{mode:'201'}),/次数上限/);
  assert.deepEqual(view(1).plan.skillResults,{});
});

test('驯兽师加点只奖励一次，猎犬按普通路径限五步，空投只取一张，失败也消耗次数，两次封顶',()=>{
  const {room,person,view,build,turn,skill,next}=table('驯兽师','入殓师');
  const s=person(1);
  build(1,'103',4,6,0);
  assert.deepEqual(attributes(s),[5,6,1]);
  assert.throws(()=>skill(1,{room:'202'}),/行动阶段/);
  turn(1);
  assert.ok(pathTo('103','B503').length<5 && distance('103','B503')>5);
  for(const room of ['103','B503','无此处'])assert.throws(()=>skill(1,{room}),/5 步/);
  assert.equal(s.used.dog,undefined);
  assert.deepEqual(s.plan.skillResults,{});
  skill(1,{room:'202'});
  assert.equal(view(1).plan.skillResults.dog,'猎犬带回刀');
  assert.deepEqual([s.bag,view(1).weight,room.game.drops],[['刀'],1,[{round:1,items:['刀']}]]);
  assert.equal(s.plan.moved,false);
  assert.throws(()=>skill(1,{room:'B107'}),/次数上限/);
  next();turn(1);
  const count=room.game.stock.B107.length;
  skill(1,{room:'B107'});
  assert.equal(room.game.stock.B107.length,count);
  assert.deepEqual(s.bag,['刀']);
  assert.match(s.log.join(' '),/没有带回/);
  assert.equal(view(1).plan.skillResults.dog,'猎犬没有带回物资 · 出发时负重已满');
  assert.equal(s.used.dog,2);
  next();turn(1);
  assert.throws(()=>skill(1,{room:'B107'}),/次数上限/);
});

test('猎犬不会触发基因库，恰好五步可取物',()=>{
  const {room,person,build,turn,skill,next}=table('驯兽师','入殓师');
  const s=person(1);
  build(1,'103',4,5,1);
  turn(1);
  skill(1,{room:'201'});
  assert.equal(s.scan,null);
  assert.deepEqual(attributes(s),[5,5,2]);
  next();turn(1);
  s.location='B402';
  assert.equal(distance(s.location,'B301'),5);
  const before=room.game.stock.B301.slice().sort();
  skill(1,{room:'B301'});
  assert.equal(s.used.dog,2);
  assert.equal(s.bag.length,1);
  assert.deepEqual([...room.game.stock.B301,...s.bag].sort(),before);
});

test('私家侦探以跟踪替代移动，可抽卡、触发基因库和操作室，不能重复跟踪或超过三次',()=>{
  const {room,person,view,turn,skill,act,move,next}=table('私家侦探','雇佣兵','驯兽师','富豪','意见领袖');
  const s=person(1);
  person(2).location='B301';person(3).location='201';person(4).location='B304';
  turn(1);
  assert.ok(distance(s.location,'B301')>s.speed);
  assert.throws(()=>skill(1,{to:1}),/无法跟踪/);
  skill(1,{to:2});
  assert.equal(s.location,'B301');
  assert.equal(s.plan.skillResults.track,'跟踪 02 号，抵达 B301');
  assert.equal(s.log.filter(line=>line.includes('抵达 B301')).length,1);
  assert.equal(view(1).loot.canDraw,true);
  act(1,'draw',{count:1});
  assert.equal(s.bag.length,1);
  assert.throws(()=>move(1,'B302'),/已经移动/);
  assert.throws(()=>skill(1,{to:3}),/无法跟踪/);
  next();turn(1);
  assert.throws(()=>skill(1,{to:2}),/无法跟踪/);
  skill(1,{to:3});
  assert.deepEqual(attributes(s),[4,4,5]);
  assert.deepEqual(s.scan[2],[3,4,3,5]);
  assert.equal(view(2).scan,null);
  next();turn(1);
  assert.equal(s.scan,null);
  skill(1,{to:4});
  assert.throws(()=>act(1,'effect',{power:5,speed:0,load:8}),/速度/);
  act(1,'effect',{power:5,speed:4,load:4});
  assert.deepEqual(attributes(s),[5,4,4]);
  assert.throws(()=>act(1,'effect',{power:4,speed:4,load:5}),/不可用/);
  next();turn(1);
  assert.throws(()=>skill(1,{to:5}),/次数上限/);
  assert.deepEqual(s.targeted,[2,3,4]);
  assert.doesNotMatch(JSON.stringify(sheets.summary(room)),/scan|targeted|B301|私家侦探/);
});

test('复活的侦探必须离开原房间，尝试跟踪同房玩家不扣次数，可以改选其他房间',()=>{
  const {person,turn,skill,next}=table('私家侦探','雇佣兵','黑客');
  const spy=person(1);
  Object.assign(spy,{location:'103',shadow:true,hp:0,blood:2});
  person(2).location='103';person(3).location='B301';
  next();turn(1);
  assert.ok(spy.revived);
  assert.throws(()=>skill(1,{to:2}),/复活后首轮必须离开/);
  assert.deepEqual([spy.plan.moved,spy.used.track,spy.targeted],[false,undefined,[]]);
  skill(1,{to:3});
  assert.deepEqual([spy.location,spy.used.track,spy.targeted],['B301',1,[3]]);
});

test('复活者被催眠留在原房间时施法失败，不能卡住移动，后续仍可被合法催眠',()=>{
  const {person,turn,skill,move,next}=table('催眠师','化学家');
  const target=person(2);
  Object.assign(target,{location:'103',shadow:true,hp:0,blood:2});
  next();turn(1);
  skill(1,{to:2,room:'103'});
  assert.equal(person(1).used.hypnosis,1);
  assert.match(person(1).plan.skillResults.hypnosis,/催眠失败/);
  assert.deepEqual(person(1).targeted,[]);
  assert.deepEqual([target.forced,target.plan.hypno,!!target.hypnotized],['',false,false]);
  turn(2);
  assert.throws(()=>move(2),/指定/);
  move(2,'104');
  next();turn(1);
  skill(1,{to:2,room:'104'});
  turn(2);move(2);
  assert.equal(target.plan.hypno,true);
});

test('催眠指定五步终点，压过速度和侦探跟踪，正常经过激光室、强化基因，结算回复一点',()=>{
  const {room,person,build,view,turn,skill,move,resolve,next}=table('催眠师','私家侦探','富豪');
  build(1,'B103');build(2,'103',5,1,4);
  const t=person(2);
  turn(1);
  skill(1,{to:2,room:'201'});
  assert.equal(view(1).plan.skillResults.hypnosis,'02 号催眠成功，终点 201');
  assert.deepEqual(view(2).plan.skillResults,{});
  assert.deepEqual([view(2).maxSteps,view(2).travel.basic,t.forced],[5,true,'201']);
  assert.equal(view(3).forced,'');
  assert.doesNotMatch(JSON.stringify(sheets.summary(room)),/催眠|201/);
  turn(2);
  assert.throws(()=>skill(2,{to:3}),/无法跟踪/);
  assert.throws(()=>move(2,'104'),/指定/);
  const path=pathTo('103','201',{basic:true});
  assert.equal(path.length,5);
  move(2,...path);
  assert.equal(t.hp,9);
  assert.deepEqual(attributes(t),[6,2,5]);
  resolve();
  assert.equal(t.hp,10);
  assert.match(t.log.join(' '),/催眠恢复/);
  next();turn(1);
  assert.deepEqual([t.forced,view(2).maxSteps,t.plan.hypno],['',2,false]);
  assert.throws(()=>skill(1,{to:2,room:'202'}),/催眠/);
  assert.equal(person(1).used.hypnosis,1);
  skill(1,{to:1,room:'B103'});
  move(1);
  assert.equal(person(1).plan.moved,true);
});

test('催眠不借垃圾管道，失败不锁路线，已移动或暗影不可指定，每局最多四次',()=>{
  const {person,turn,skill,move,next}=table('催眠师','暗影使者','黑客','入殓师','雇佣兵');
  person(2).location='B105';
  person(3).shadow=true;
  turn(1);
  assert.throws(()=>skill(1,{to:3,room:'B304'}),/催眠/);
  skill(1,{to:2,room:'B503'});
  assert.equal(person(2).forced,'');
  assert.equal(person(2).plan.hypno,false);
  assert.match(person(1).log.join(' '),/催眠失败/);
  assert.equal(person(1).plan.skillResults.hypnosis,'超过 5 步，催眠失败');
  assert.throws(()=>skill(1,{to:4,room:'B307'}),/次数上限/);
  turn(2);move(2,'B503');
  next();turn(2);move(2,'B502');
  turn(1);
  assert.throws(()=>skill(1,{to:2,room:'B503'}),/催眠/);
  for(const n of [1,4,5]){
    skill(1,{to:n,room:person(n).location});
    next();turn(1);
  }
  assert.equal(person(1).used.hypnosis,4);
  assert.throws(()=>skill(1,{to:2,room:'B503'}),/次数上限/);
});

test('黑客关闭与远程执行各一次，移动前不泄露封锁，进入后无法抽卡，次轮解除',()=>{
  const {room,person,view,build,turn,skill,act,move,next}=table('黑客','富豪','暗影使者');
  build(2,'103');
  const s=person(1);
  person(3).shadow=true;
  turn(1);
  assert.throws(()=>skill(2,{mode:'201'}),{status:403});
  skill(1,{mode:'block',room:'B107'});
  skill(1,{mode:'201'});
  assert.deepEqual(view(1).plan.skillResults,{block:'本轮已关闭 B107',remote:'远程基因库 · 三项属性各 +1'});
  assert.deepEqual(attributes(s),[4,4,5]);
  assert.deepEqual(s.scan,[[1,4,4,5],[2,3,3,4],[3,0,3,0]]);
  assert.equal(view(2).scan,null);
  assert.deepEqual(view(2).travel.blocked,[]);
  assert.equal(view(2).loot.blocked,false);
  assert.doesNotMatch(JSON.stringify(sheets.summary(room)),/B107|黑客|scan/);
  turn(2);move(2,'B106','B107');
  assert.equal(view(2).loot.blocked,true);
  assert.equal(view(2).loot.canDraw,false);
  assert.throws(()=>act(2,'draw',{count:1}),/抽卡/);
  next();turn(1);
  assert.deepEqual(room.game.blocked,[]);
  assert.throws(()=>skill(1,{mode:'block',room:'101'}),/次数上限/);
  assert.throws(()=>skill(1,{mode:'B101',room:'votes'}),/次数上限/);
  move(1,'B106','B107');
  assert.equal(view(1).loot.canDraw,true);
  act(1,'draw',{count:1});
  assert.equal(person(1).bag.length,1);
});

test('黑客远程操作室不会移动，也不会额外增加基因；关闭激光室后穿过不扣血',()=>{
  const {person,turn,skill,move}=table('黑客','雇佣兵');
  turn(1);
  skill(1,{mode:'B304',power:5,speed:2,load:3});
  assert.equal(person(1).plan.skillResults.remote,'远程操作室 · 武力 5，速度 2，负重 3');
  assert.deepEqual(attributes(person(1)),[5,2,3]);
  assert.equal(person(1).plan.moved,false);
  skill(1,{mode:'block',room:'102'});
  turn(2);move(2,'B104','102','201');
  assert.equal(person(2).hp,10);
  assert.deepEqual(attributes(person(2)),[4,4,5]);
});

test('控制室解毒立即生效，解毒仅限单间并跨轮保留，结果不在公共报告公布',()=>{
  const {room,person,turn,skill,act,resolve,next}=table('黑客','暗影使者','雇佣兵');
  room.hazards=['B3'];room.game.interactive=true;
  person(2).location='B302';person(3).location='B301';
  turn(1);
  skill(1,{mode:'B101',room:'B301'});
  assert.equal(person(1).plan.skillResults.remote,'远程控制室 · B301 已秘密解毒');
  assert.deepEqual(room.game.safe,['B301']);
  assert.throws(()=>skill(1,{mode:'201'}),/次数上限/);
  act(1,'vote',{level:'B7'});
  resolve();
  assert.deepEqual([person(2).hp,person(3).hp],[9,10]);
  assert.doesNotMatch(JSON.stringify(sheets.summary(room)),/B301|已解毒|safe/);
  next();
  assert.equal(resolve(),'rations');
  assert.deepEqual([person(2).hp,person(3).hp],[7,10]);
});

test('化学家减伤只影响指定已中毒房间且不低于零，增伤仅影响当轮新增毒层',()=>{
  const {room,person,turn,skill,act,resolve,next}=table('化学家','雇佣兵','驯兽师','黑客');
  room.hazards=['B3','B5'];room.game.interactive=true;
  person(2).location='B302';person(3).location='B303';person(4).location='B401';
  turn(1);
  assert.throws(()=>skill(1,{room:'B501'}),/调节/);
  assert.throws(()=>skill(1,{room:'B401'}),/调节/);
  skill(1,{room:'B302'});
  assert.match(person(1).plan.skillResults.chemical,/B302 毒气伤害 −2/);
  assert.throws(()=>skill(1,{room:'plus'}),/次数上限/);
  resolve();
  assert.deepEqual([person(2).hp,person(3).hp],[10,9]);
  next();turn(1);
  assert.equal(person(1).plan.chem,'');
  skill(1,{room:'plus'});
  assert.equal(person(1).plan.skillResults.chemical,'新增毒气楼层伤害 +2');
  act(1,'vote',{level:'B4'});
  assert.equal(resolve(),'rations');
  assert.deepEqual([person(2).hp,person(3).hp,person(4).hp],[8,7,6]);
  assert.doesNotMatch(JSON.stringify(sheets.summary(room)),/B302|化学家|plus/);
});

test('预言家不能调整顺位，秘密批量预告按不同人数扣名额，按实际命中逐名奖励，下一轮公开分配点数',()=>{
  const {room,person,act,turn,skill,resolve,next}=table('预言家','驯兽师','雇佣兵','暗影使者');
  const oracle=person(1);
  oracle.hp=7;
  person(2).hp=1;person(3).hp=1;person(3).location='B104';
  assert.equal(oracle.plan.weight,1);
  assert.throws(()=>act(2,'order',{order:[2,1,3,4]}),/顺位/);
  assert.throws(()=>act(1,'order',{order:[4,1,2,3]}),/顺位/);
  assert.deepEqual(room.order,[1,2,3,4]);
  turn(1);
  for(const targets of [[],[1],[2,1],[5]])assert.throws(()=>skill(1,{targets}),{status:409});
  assert.equal(oracle.used.predict,undefined);
  skill(1,{targets:[2,2,3]});
  assert.equal(oracle.plan.skillResults.predict,'已预告 02、03 号');
  assert.throws(()=>skill(1,{targets:[4]}),/本轮已预告/);
  assert.equal(oracle.used.predict,2);
  assert.deepEqual(oracle.plan.forecast,[2,3]);
  assert.doesNotMatch(JSON.stringify(sheets.summary(room)),/forecast|预告|预言家/);
  act(1,'vote',{level:'B1'});
  for(const n of [2,3,4]){turn(n);act(n,'vote',{level:n===4?'B7':'B1'});}
  resolve();
  assert.deepEqual(room.hazards,['B1']);
  assert.deepEqual(sheets.summary(room).shadows,[2,3]);
  assert.deepEqual([oracle.points,oracle.hp],[4,9]);
  next();
  assert.deepEqual(oracle.plan.forecast,[]);
  assert.throws(()=>act(1,'bonus',{power:1,speed:1,load:1}),/分完/);
  act(1,'bonus',{power:1,speed:1,load:2});
  assert.deepEqual(attributes(oracle),[4,4,6]);
  assert.match(room.game.news[0],/武力 \+1 速度 \+1 负重 \+2/);
  assert.throws(()=>act(1,'bonus',{power:1,speed:1,load:2}),/没有待分配/);
  turn(1);
  for(const targets of [[2],[4,3]])assert.throws(()=>skill(1,{targets}),{status:409});
  assert.equal(oracle.used.predict,2);
  assert.deepEqual(oracle.plan.forecast,[]);
  skill(1,{targets:[4]});
  assert.equal(oracle.used.predict,3);
  next();turn(1);
  assert.throws(()=>skill(1,{targets:[4]}),/预告名额已用完/);
});

test('预言家只有一票，少数服从多数；正常使用控制室后本轮为十票，下轮还原',()=>{
  const {room,person,act,turn,build,move,resolve,next}=table('预言家','黑客','驯兽师');
  build(1,'B103');build(2,'B307');
  function ballot(){
    act(1,'vote',{level:'B1'});
    for(const n of [2,3]){
      turn(n);
      act(n,'vote',{level:room.round===1?'B7':'B6'});
    }
    resolve();
  }
  turn(1);move(1,'B104');assert.equal(person(1).plan.weight,1);
  ballot();
  assert.deepEqual(room.hazards,['B7']);
  next();turn(1);move(1,'B103','B102','B101');
  act(1,'effect',{room:'votes'});
  assert.equal(person(1).plan.weight,10);
  assert.throws(()=>act(1,'effect',{room:'votes'}),/不可用/);
  ballot();
  assert.deepEqual(room.hazards,['B7','B1']);
  next();
  assert.equal(person(1).plan.weight,1);
});

test('预告只按死亡检查中实际转为暗影者奖励，预言家同时死亡时不能靠命中自救',()=>{
  for(const dies of [false,true]){
    const {room,person,act,turn,skill,resolve}=table('预言家','驯兽师','雇佣兵','暗影使者');
    const oracle=person(1),healed=person(3);
    oracle.hp=person(2).hp=healed.hp=1;
    if(dies)oracle.location='B101';
    healed.location='B104';healed.bag.push('药片');healed.plan.use=['药片'];
    turn(1);skill(1,{targets:[2,3,4]});act(1,'vote',{level:'B1'});
    resolve();
    assert.deepEqual([healed.hp,healed.shadow],[2,false]);
    assert.deepEqual(sheets.summary(room).shadows,dies?[1,2]:[2]);
    assert.deepEqual([oracle.points,oracle.hp],dies?[0,0]:[2,2]);
    assert.doesNotMatch(JSON.stringify(sheets.summary(room)),/预告|预言家|forecast/);
  }
});

test('恢复旧存档只修正讨论及行动阶段未结算的预言家票数，保留控制室效果与其他全部状态',()=>{
  const jobs=['预言家','意见领袖','催眠师','黑客','驯兽师','雇佣兵','暗影使者','入殓师','化学家'];
  for(const phase of ['talk','turn','playback','rations','items','dice','review','ended']){
    for(const bonusVotes of [false,true]){
      const {room,person}=table(...jobs);
      room.guided=true;
      room.phase=phase;room.round=2;room.game.resolvedRound=1;
      room.history=[{round:1,report:['旧结算']}];
      Object.assign(person(1).plan,{bonusVotes,weight:bonusVotes?26:17,forecast:[2,3]});
      assert.equal(person(2).plan.weight,17);
      person(3).plan.weight=10;
      const expected=structuredClone(room);
      if(phase==='talk'||phase==='turn')expected.sheets.get('p1').plan.weight=bonusVotes?10:1;
      sheets.restoreVotes(room);
      assert.deepEqual(room,expected,phase+' / '+bonusVotes);
      sheets.restoreVotes(room);
      assert.deepEqual(room,expected,'二次读取不再变化');
    }
  }
  for(const settled of [{resolvedRound:1},{settlement:{stage:'rations'}}]){
    const {room,person}=table(...jobs);
    room.guided=true;room.phase='turn';
    Object.assign(room.game,settled);person(1).plan.weight=17;
    const before=structuredClone(room);
    sheets.restoreVotes(room);
    assert.deepEqual(room,before);
  }
});

test('意见领袖调整行动顺序，控制室只把基础票变成十票，其他票和下轮初始值不变',()=>{
  const {room,act,person,build,turn,move,next}=table('意见领袖','黑客','驯兽师');
  build(1,'B103');
  assert.equal(person(1).plan.weight,5);
  assert.throws(()=>act(1,'order',{order:[1,2,2]}),/顺位/);
  act(1,'order',{order:[3,2,1]});
  assert.deepEqual(room.order,[3,2,1]);
  turn(1);
  assert.throws(()=>act(1,'order',{order:[1,2,3]}),/顺位/);
  move(1,'B102','B101');
  act(1,'effect',{room:'votes'});
  assert.equal(person(1).plan.weight,14);
  assert.equal(person(2).plan.weight,1);
  assert.throws(()=>act(1,'effect',{room:'votes'}),/不可用/);
  next();
  assert.equal(person(1).plan.weight,5);
  person(1).shadow=true;
  assert.throws(()=>act(1,'order',{order:[1,2,3]}),/顺位/);
  turn(1);
  assert.throws(()=>act(1,'vote',{level:'B5'}),/暗影/);
});

test('跳过的行动不能被事后催眠，已催眠但没有走完指定路线不发恢复',()=>{
  const {room,person,turn,skill,next,resolve}=table('富豪','催眠师','暗影使者');
  person(1).hp=8;
  turn(2);
  assert.throws(()=>skill(2,{to:1,room:'104'}),/催眠/);
  assert.equal(person(2).used.hypnosis,undefined);
  assert.equal(person(1).forced,'');
  turn(2);
  person(3).hp=7;
  skill(2,{to:3,room:'B302'});
  assert.deepEqual(person(2).targeted,[3]);
  assert.equal(person(3).plan.moved,false);
  assert.equal(resolve(),'review');
  assert.equal(person(3).hp,7);
});

test('黑客远程重分后可向后手慈善家回牌，立即交换道具，双方基因不转移',()=>{
 const {room,person,view,turn,act,skill,resolve}=table('黑客','慈善家','富豪');
 person(1).bag=['垃圾','绳索'];
 person(2).bag=['垃圾','垃圾'];
 turn(1);
 skill(1,{mode:'B304',power:0,speed:5,load:5});
 turn(2);
 skill(2,{to:1,item:'垃圾'});
 assert.ok(!view(1).gift);
 assert.throws(()=>act(1,'donate',{item:'绳索'}),{status:409});
 assert.equal(view(2).loot.free['垃圾'],1);
 room.finished.push(2);
 assert.deepEqual(view(1).gift.choices,['绳索']);
 assert.throws(()=>act(1,'donate',{stat:'power'}),{status:409});
 act(1,'donate',{item:'绳索'});
 assert.deepEqual(person(1).bag,['垃圾','垃圾']);
 assert.deepEqual(person(2).bag,['垃圾','绳索']);
 assert.throws(()=>act(1,'donate',{item:'绳索'}),{status:409});
 turn(3);
 resolve();
 assert.deepEqual([person(1),person(2)].map(p=>[p.power,p.speed,p.load]),[[0,5,5],[3,3,4]]);
});

test('十人预告拒绝超额且不扣名额，猜错也计入，仍可预告 10 号和重复预告上轮目标',()=>{
  const {turn,skill,view,next,resolve,act}=table('预言家','意见领袖','化学家','暗影使者','黑客','雇佣兵','入殓师','富豪','驯兽师','慈善家');
  assert.equal(view(2).plan.weight,19);
  turn(1);
  const targets=[9,10];
  assert.throws(()=>skill(1,{targets:[...targets,11]}),/请选择其他存活玩家/);
  assert.throws(()=>skill(1,{targets:[2,3,4,5,6,7,8,9,10]}),/剩余预告名额 3 人/);
  assert.equal(view(1).used.predict,undefined);
  skill(1,{targets});
  assert.deepEqual(view(1).plan.forecast,targets);
  assert.equal(view(1).used.predict,2);
  assert.match(view(1).plan.skillResults.predict,/09、10 号/);
  act(1,'vote',{level:'B7'});resolve();
  assert.equal(view(1).points,0);
  next();turn(1);
  assert.throws(()=>skill(1,{targets}),/剩余预告名额 1 人/);
  assert.deepEqual(view(1).plan.forecast,[]);
  assert.equal(view(1).used.predict,2);
  skill(1,{targets:[10]});
  assert.equal(view(1).used.predict,3);
});
