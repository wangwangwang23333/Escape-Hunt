'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const sheets=require('../server/sheets.cjs');
const settle=require('../server/settle.cjs');
const bots=require('../server/bots.cjs');

const key=seat=>'p'+seat;
const shadow=(location,blood=0)=>({location,hp:0,shadow:true,blood});
const supplies=()=>['水','粮食'];
const blank={pills:0,adrenaline:false,juice:0,choices:[]};

// Seed only a legal round boundary or an explicit settlement position.
// The engine owns plans, movement effects, inventory, score and revival.
function table(rows,round=1,interactive=false){
  const names=['黑客','雇佣兵','意见领袖','私家侦探','驯兽师','化学家','慈善家','催眠师','预言家']
    .filter(job=>!rows.some(p=>p.job===job));
  const r={round,rounds:6,version:1,phase:'turn',guided:true,order:[],finished:[],current:1,
    examples:[],players:new Map(),personal:new Map(),sheets:new Map(),report:[],hazards:[],
    game:{interactive,itemStage:interactive}};
  const botJobs=new Map();
  for(const [i,p] of rows.entries()){
    const seat=i+1,id=key(seat),job=p.job||names.shift();
    const player={id,seat,ready:true,bot:!!p.bot};
    r.order.push(seat);
    if(p.bot){r.examples.push(player);botJobs.set(id,job)}
    else{r.players.set(id,player);r.personal.set(id,{job})}
  }
  sheets.init(r,botJobs);
  const people=r.order.map(seat=>r.sheets.get(key(seat)));
  rows.forEach(({bot,...p},i)=>Object.assign(people[i],{ready:true},p));
  sheets.onRound(r);
  return [r,...people];
}
function advance(r,phase){
  r.phase=phase;
  r.version++;
  return phase;
}
function beginSettlement(r){return advance(r,sheets.resolve(r))}
function continueSettlement(r){return advance(r,sheets.continueSettlement(r,true,'available'))}
function nextRound(r){
  assert.equal(r.phase,'review');
  assert.equal(r.game.ended,false);
  r.round++;r.phase='turn';r.current=1;r.finished=[];
  sheets.onRound(r);
}
function move(r,seat,path){
  r.current=seat;
  sheets.modify(r,key(seat),{op:'move',path});
}
const view=(r,seat)=>sheets.view(r,key(seat));
const scores=r=>[...r.players.values(),...r.examples].sort((a,b)=>a.seat-b.seat).map(p=>p.score);

// §§3.2, 9, 13.3. Cover both sides of the Cartesian product. A messenger
// may be in another room, and a room with several shadows is announced once.
test('1～4 名暗影 × 1～4 名普通玩家，每对分别吸一次，使者同房免疫且跨房回血有上限',()=>{
  for(let n=1;n<=4;n++)for(let m=1;m<=4;m++){
    const together=(m+n)%2===0;
    const [r,envoy,...rest]=table([
      {job:'暗影使者',hp:1,location:together?'102':'103'},
      ...Array.from({length:m},()=>({location:'102'})),
      ...Array.from({length:n},(_,i)=>({...shadow('102',i%2),power:10}))
    ]);
    assert.equal(beginSettlement(r),'review');
    assert.equal(envoy.hp,n*m>=2?2:1);
    const drained=Array.from({length:n},(_,i)=>m+i%2);
    assert.deepEqual(scores(r),[envoy.hp,...Array(m).fill(10-n),...drained.map(total=>total>=2?total:0)]);
    assert.deepEqual(rest.slice(m).map(p=>[p.shadow,p.blood]),drained.map(total=>total>=2?[false,0]:[true,total]));
    assert.equal(r.report[2],'发生暗影吸血 · 102');
    const living=m+Number(together);
    assert.equal(r.report[1],living<2?'未发生战斗':living===2?'102 战斗':'102 乱斗');
    assert.doesNotMatch(r.report.join(' '),/暗影使者|累计|免疫/);
    const prior=structuredClone(r);
    assert.equal(settle.resolve(r),'review');
    assert.deepEqual(r,prior,'重复领取结算结果不能再吸血');
  }
});

test('剩余 1 血、保底和战斗归零时，暗影复活进度与使者回血独立结算',()=>{
  for(const [hp,boost,power,expected] of [[1,false,3,1],[2,true,3,1],[1,true,3,0],[1,false,1,0],[2,false,3,2]]){
    const [r,messenger,victim,a,b]=table([
      {job:'暗影使者',hp:5,location:'103'},
      {location:'103',hp,power,nextBoost:boost},
      shadow('103'),shadow('103')
    ]);
    beginSettlement(r);
    assert.deepEqual([a.blood,b.blood],[1,1]);
    assert.equal(messenger.hp,5+Number(expected>=2));
    assert.equal(r.game.hpSteps[2].find(row=>row.seat===victim.seat).delta,0-expected);
    assert.equal(r.report[2],'发生暗影吸血 · 103');
  }
});

test('异地吸血合计达到两点只触发一次，战斗后 0 血的使者也可在生死判定前获救',()=>{
  const [r,envoy]=table([
    {job:'暗影使者',hp:1,location:'103'},
    {power:5,location:'103'},shadow('103'),
    {location:'104',hp:1},shadow('104')
  ]);
  beginSettlement(r);
  assert.equal(r.game.hpSteps[1][0].hp,0);
  assert.equal(r.game.hpSteps[2][0].hp,1);
  assert.deepEqual([envoy.hp,envoy.shadow],[1,false]);
  assert.equal(r.report[2],'发生暗影吸血 · 103、104');
});

test('十人同房吸满 10 血，刚复活的入殓师不追领当轮遗物或负重奖励',()=>{
  const [r,p]=table([
    {...shadow('B204',1),job:'入殓师'},{location:'B204',hp:1,bag:['水']},
    ...Array.from({length:8},()=>({location:'B204'}))
  ],2);
  beginSettlement(r);
  assert.deepEqual([p.hp,p.blood,p.bag,p.load],[10,0,[],4]);
  assert.deepEqual(r.game.stock.B701,['水']);
});

test('房间只有使者和暗影时不产生吸血，成为暗影的使者也不会继续被动回血',()=>{
  const [r,envoy,visitor]=table([{job:'暗影使者',hp:6,location:'103'},shadow('103',1),{location:'104'}]);
  beginSettlement(r);
  assert.deepEqual([visitor.blood,envoy.hp],[1,6]);
  assert.equal(r.report[2],'未发生暗影吸血');
  assert.doesNotMatch(r.report[7],/复活/);
  const [other,former]=table([{...shadow('103'),job:'暗影使者'},{location:'103'},shadow('104'),{location:'104'}]);
  beginSettlement(other);
  assert.deepEqual(scores(other),[0,9,0,9]);
  assert.equal(former.blood,1);
  assert.match(other.report[2],/103.*104/);
});

test('跨轮先吸 1 点再吸 2 点，按最后成功房间复活，保护一轮后再次死亡正常交出遗物',()=>{
  const [r,a,b,c,d]=table([
    {...shadow('B701'),speed:3},{location:'B501'},{location:'103'},{location:'104'}
  ]);
  move(r,1,['B602','B601','B501']);
  sheets.validateDone(r,key(1));
  beginSettlement(r);
  assert.deepEqual([a.blood,a.hp,a.shadow],[1,0,true]);
  assert.doesNotMatch(r.report[7],/复活/);

  r.game.interactive=r.game.itemStage=true;
  nextRound(r);
  assert.deepEqual([a.location,a.blood,a.shadow,a.revived],['B501',1,true,false]);
  move(r,1,['B303']);
  b.location=c.location='B303';
  for(const p of [b,c,d])p.bag.push(...supplies());
  assert.equal(beginSettlement(r),'rations');
  assert.deepEqual(settle.rationStatus(r).required,[2,3,4]);
  assert.throws(()=>sheets.chooseRation(r,key(1),{water:false,food:false,expectedVersion:r.version}),{status:403});
  assert.equal(continueSettlement(r),'items');
  assert.throws(()=>sheets.chooseItems(r,key(1),{...blank,expectedVersion:r.version}),{status:403});
  assert.equal(continueSettlement(r),'review');
  assert.deepEqual([a.blood,a.hp,a.shadow,a.revived,a.location],[0,3,false,false,'B303']);
  assert.match(r.report[7],/1 号复活/);
  assert.match(a.log.join(' '),/复活，生命 3/);
  assert.deepEqual(sheets.summary(r).shadows,[]);

  nextRound(r);
  assert.deepEqual([a.blood,a.hp,a.shadow,a.revived,a.location],[0,3,false,true,'B303']);
  assert.deepEqual(sheets.summary(r).shadows,[]);
  assert.equal(scores(r)[0],3);
  assert.throws(()=>move(r,1,[]),{status:409});
  assert.throws(()=>move(r,1,['B302','B303']),{status:409});
  b.location='B101';c.location='B102';d.location='B103';
  r.hazards=['B3'];
  a.bag.push(...supplies(),'药片','绳索');
  move(r,1,['B302']);
  assert.throws(()=>sheets.validateDone(r,key(1)),/毒气票/);
  sheets.modify(r,key(1),{op:'vote',level:'2F'});
  sheets.validateDone(r,key(1));
  assert.equal(beginSettlement(r),'rations');
  assert.deepEqual(settle.rationStatus(r).required,[2,3,4]);
  assert.equal(continueSettlement(r),'items');
  assert.deepEqual(settle.itemStatus(r).required,[1,2,3,4]);
  continueSettlement(r);
  assert.equal(a.hp,3);
  assert.deepEqual(a.bag,['水','粮食','药片','绳索']);
  assert.match(r.report[5],/1 号免交/);

  nextRound(r);
  assert.equal(a.revived,false);
  move(r,1,['B301']);
  assert.equal(beginSettlement(r),'rations');
  assert.equal(a.hp,0);
  assert.equal(a.shadow,false);
  assert.ok(settle.rationStatus(r).required.includes(1));
  sheets.chooseRation(r,key(1),{water:true,food:true,expectedVersion:r.version});
  assert.equal(continueSettlement(r),'items');
  sheets.chooseItems(r,key(1),{...blank,pills:1,expectedVersion:r.version});
  continueSettlement(r);
  assert.equal(a.hp,2);
  assert.deepEqual(a.bag,['绳索']);
  assert.equal(a.shadow,false);

  nextRound(r);
  move(r,1,['B302']);
  beginSettlement(r);continueSettlement(r);continueSettlement(r);
  assert.deepEqual([a.hp,a.shadow,a.blood,a.location,a.speed],[0,true,0,'B701',3]);
  assert.deepEqual(a.bag,[]);
  assert.deepEqual(r.game.stock.B701,['绳索']);
  assert.deepEqual(sheets.summary(r).shadows,[1]);
});

test('手术室有两名存活者和两名暗影时先手术，再结算吸血、火箭筒和毒气，零血仍可服药',()=>{
  const [r,a,b,patient,other,gunner]=table([
    shadow('B202'),shadow('B202'),{location:'B202',power:0,hp:2,bag:[...supplies(),'药片']},
    {location:'B202',power:8,hp:9,bag:supplies()},{location:'103',bag:[...supplies(),'火箭筒']}
  ],2,true);
  gunner.plan.rocket='B202';
  patient.plan.vote='B2';
  a.plan.vote=b.plan.vote='B1';a.plan.weight=99;
  assert.equal(beginSettlement(r),'rations');
  assert.deepEqual(r.hazards,['B2']);
  assert.deepEqual(scores(r),[0,0,0,2,10]);
  assert.deepEqual([a.blood,b.blood],[2,2]);
  assert.deepEqual(settle.rationStatus(r).required,[3,4,5]);
  assert.doesNotMatch(r.report[1],/B202/);
  assert.match(patient.log.join(' '),/手术.*暗影吸血.*暗影吸血.*火箭筒.*毒气/);
  for(const p of [a,b])assert.doesNotMatch(p.log.join(' '),/手术|火箭筒|毒气|战斗/);
  assert.equal(continueSettlement(r),'items');
  assert.deepEqual(settle.itemStatus(r).required,[3,4,5]);
  sheets.chooseItems(r,key(3),{...blank,pills:1,expectedVersion:r.version});
  assert.equal(continueSettlement(r),'review');
  assert.deepEqual([patient.hp,other.hp],[2,2]);
  assert.deepEqual(sheets.summary(r).shadows,[]);
  assert.deepEqual(scores(r),[2,2,2,2,10]);
  assert.match(r.report[7],/1 号、2 号复活/);
  assert.doesNotMatch(r.report[5],/[12] 号/);
});

test('感染只计同房活人，新暗影不在死亡当轮吸血，原暗影病毒职业失活',()=>{
  const [r,carrier,victim,prior,envoy]=table([
    {job:'病毒携带者',hp:7,location:'B204'},{hp:2,location:'B204'},
    shadow('B204'),{job:'暗影使者',location:'103',hp:5,bag:supplies()}
  ],2);
  envoy.plan.use=supplies();
  beginSettlement(r);
  assert.match(r.report[1],/B204 战斗；2 号感染 1 层/);
  assert.doesNotMatch(r.report[1],/乱斗|3 号感染/);
  assert.deepEqual([carrier.hp,envoy.hp],[7,6]);
  assert.deepEqual([prior.blood,prior.hp],[0,2]);
  assert.deepEqual([victim.shadow,victim.location,victim.blood,victim.infect],[true,'B701',0,0]);
  assert.deepEqual(sheets.summary(r).infected,[]);
  assert.match(r.report[7],/2 号成为暗影.*3 号复活/);
  const [again,dead]=table([{...shadow('B204'),job:'病毒携带者'},{location:'B204'},{location:'B204'}],2);
  beginSettlement(again);
  assert.deepEqual(scores(again),[2,9,9]);
  assert.equal(dead.blood,0);
  assert.deepEqual(sheets.summary(again).infected,[]);
});

test('旧档达标的暗影开轮复活，保护不免激光、吸血及火箭筒，归零仍可服药',()=>{
  const [r,reviving,drainer,gunner]=table([
    shadow('B104',4),shadow('102'),{location:'B204',bag:['火箭筒']}
  ],3,true);
  assert.deepEqual([reviving.blood,reviving.hp,reviving.shadow,reviving.revived],[0,4,false,true]);
  reviving.bag.push('药片');
  move(r,1,['102']);
  assert.equal(reviving.hp,3);
  r.hazards=['1F'];
  gunner.plan.rocket='102';
  assert.equal(beginSettlement(r),'items','全员免交水粮时直接进入道具阶段');
  assert.deepEqual([reviving.hp,reviving.shadow,drainer.blood],[0,false,1]);
  assert.match(reviving.log.join(' '),/激光室.*暗影吸血.*火箭筒/);
  assert.deepEqual(settle.itemStatus(r).required,[1,3]);
  sheets.chooseItems(r,key(1),{...blank,pills:1,expectedVersion:r.version});
  continueSettlement(r);
  assert.deepEqual([reviving.hp,reviving.shadow],[2,false]);
});

test('秘密关闭停尸间，死亡转移与暗影直接进入都看不到关闭信息，存活者到达后可见',()=>{
  const [r,victim]=table([
    {location:'B303',hp:1,job:'雇佣兵'},{location:'103',job:'黑客'},
    shadow('B602'),{location:'B602'}
  ],2);
  move(r,1,['B302']);
  r.current=2;
  sheets.modify(r,key(2),{op:'skill',mode:'block',room:'B701'});
  function hidden(seat){
    assert.deepEqual(view(r,seat).travel.blocked,[]);
    assert.equal(view(r,seat).loot.blocked,false);
  }
  hidden(1);
  move(r,3,['B701']);
  hidden(3);
  hidden(4);
  move(r,4,['B701']);
  assert.deepEqual(view(r,4).travel.blocked,['B701']);
  assert.equal(view(r,4).loot.blocked,true);
  assert.equal(beginSettlement(r),'review');
  assert.deepEqual([victim.shadow,victim.location,victim.plan.path],[true,'B701',['B302']]);
  hidden(1);
  hidden(3);
  assert.doesNotMatch(JSON.stringify(sheets.summary(r)),/blocked|关闭/);
});

test('暗影保持速度，不能通过房间功能、道具、技能、顺位管理或投票影响场上',()=>{
  const [r,a,living]=table([
    {...shadow('B104'),job:'预言家',speed:2,power:6,load:2},{location:'102'}
  ],2);
  r.phase='talk';
  assert.throws(()=>sheets.modify(r,key(1),{op:'order',order:[2,1]}),{status:409});
  r.phase='turn';
  assert.throws(()=>sheets.validateDone(r,key(1)),/路线/);
  assert.equal(view(r,1).maxSteps,2);
  move(r,1,['102','201']);
  assert.deepEqual([a.hp,a.power,a.speed,a.load,a.scan],[0,6,2,2,null]);
  assert.doesNotMatch(a.log.join(' '),/基因强化|激光室/);
  assert.deepEqual(view(r,1).eligible,[2]);
  for(const fields of [
    {op:'vote',level:'B3'},{op:'skill',targets:[2]},
    {op:'draw',count:1},{op:'use',item:'药片'},{op:'recycle'},
    {op:'rocket',room:'102'},{op:'air',round:1},{op:'take',item:'刀'}
  ])assert.throws(()=>sheets.modify(r,key(1),fields),/暗影/);
  assert.equal(a.plan.vote,'');
  assert.deepEqual(a.used,{});
  sheets.validateDone(r,key(1));
  move(r,2,['201']);
  assert.deepEqual(living.scan.find(([seat])=>seat===1),[1,0,2,0]);
});

test('暗影实际进入水塔、控制室、操作室和停机坪时不能获取物资或操作功能',()=>{
  for(const [from,to,request] of [
    ['B102','101',{op:'draw',count:1}],
    ['B102','B101',{op:'effect',room:'votes'}],
    ['B303','B304',{op:'effect',power:6,speed:2,load:2}],
    ['104','202',{op:'air',round:1}]
  ]){
    const [r,a]=table([shadow(from),{location:'103'}]);
    const stock=structuredClone(r.game.stock);
    move(r,1,[to]);
    const {loot}=view(r,1);
    assert.deepEqual([loot.limit,loot.deckSize,loot.canDraw,loot.drops,loot.ground],[0,0,false,[],[]]);
    assert.throws(()=>sheets.modify(r,key(1),request),/暗影/);
    assert.deepEqual(r.game.stock,stock);
    assert.equal(r.game.drops.length,1);
    assert.equal(a.plan.weight,1);
    assert.deepEqual(a.bag,[]);
  }
});

test('人机成为暗影后只移动，复活后恢复预告和投票并正常完成回合',()=>{
  const [r,bot]=table([
    {...shadow('B701',1),bot:true,job:'预言家',speed:1},
    {location:'B602',hp:3},{location:'B204'}
  ]);
  bots.play(r,key(1));
  assert.deepEqual([bot.location,bot.plan.path,bot.plan.vote,bot.plan.forecast,bot.drew],
    ['B602',['B602'],'',[],false]);
  sheets.validateDone(r,key(1));
  beginSettlement(r);
  assert.deepEqual([bot.blood,bot.hp,bot.shadow],[0,2,false]);
  nextRound(r);
  assert.deepEqual([bot.shadow,bot.revived,bot.hp,bot.blood,bot.location],[false,true,2,0,'B602']);
  r.phase='talk';
  bots.prepare(r);
  r.phase='turn';
  bots.play(r,key(1));
  assert.notEqual(bot.location,'B602');
  assert.ok(bot.plan.vote);
  assert.deepEqual(bot.plan.forecast,[2]);
  assert.deepEqual([bot.used.predict,bot.plan.weight],[1,1]);
  sheets.validateDone(r,key(1));
});

test('生死检查先复活再数存活者，原本独存则继续，原本全灭则由复活者胜出',()=>{
  for(const hp of [2,1]){
    const [r,p]=table([shadow('103'),{location:'103',hp:1},{location:'103',hp}]);
    assert.equal(beginSettlement(r),'review');
    assert.deepEqual(scores(r),[2,0,hp-1]);
    assert.equal(r.game.ended,hp===1);
    if(hp===1){
      assert.deepEqual(r.game.ranks[0],{seat:1,hp:2,rank:1,score:9});
      assert.match(r.report[7],/1 号复活.*本局结束/);
    }else{
      assert.deepEqual(r.game.ranks,[]);
      assert.doesNotMatch(r.report[7],/本局结束/);
      nextRound(r);
      assert.equal(p.revived,true);
    }
  }
});

test('末轮餐厅两名暗影同时复活，按累计吸血及幸存者金条兑换后的生命排名，只结算一次',()=>{
  const [r,a,,b]=table([
    shadow('B204'),{location:'B204',hp:1},shadow('B204',1),
    {location:'B204',hp:1},{location:'B204',hp:9,bag:['金条']}
  ],6);
  assert.equal(beginSettlement(r),'review');
  assert.equal(r.game.ended,true);
  assert.deepEqual(scores(r),[3,0,4,0,8]);
  assert.deepEqual(sheets.summary(r).shadows,[2,4]);
  assert.deepEqual(r.game.ranks.slice(0,3),[
    {seat:5,hp:8,rank:1,score:9},{seat:3,hp:4,rank:2,score:8},{seat:1,hp:3,rank:3,score:7}
  ]);
  assert.match(r.report[7],/1 号、3 号复活.*本局结束/);
  for(const p of [a,b])assert.deepEqual([p.location,p.blood,p.revived,!!p.protectNext],['B204',0,false,false]);
  const result=structuredClone(r);
  assert.equal(settle.continueSettlement(r),'review');
  assert.deepEqual(r,result);
});

test('预言家未分配的奖励在死亡后暂存，不阻挡讨论和行动，复活后可分配且不能重复领取',()=>{
  const [r,seer,,a,b]=table([
    {job:'预言家',hp:1,location:'103',power:3,speed:3},
    {hp:1,location:'B303'},{location:'B204'},{location:'B603'}
  ]);
  sheets.modify(r,key(1),{op:'skill',targets:[2]});
  sheets.modify(r,key(1),{op:'vote',level:'B3'});
  beginSettlement(r);
  assert.deepEqual([seer.hp,seer.points,seer.shadow],[2,2,false]);
  nextRound(r);
  r.phase='talk';
  assert.ok(sheets.blockers(r));
  // The host advances without allocating a disconnected phone's bonus.
  sheets.prepare(r);
  r.phase='turn';
  move(r,1,['104']);
  sheets.modify(r,key(1),{op:'vote',level:'1F'});
  beginSettlement(r);
  assert.equal(seer.shadow,true);
  nextRound(r);
  r.phase='talk';
  assert.equal(sheets.blockers(r),'');
  assert.ok(sheets.summary(r).ready.includes(1));
  assert.equal(view(r,1).points,0);
  for(const stat of ['power','speed','load']){
    assert.throws(()=>sheets.modify(r,key(1),{op:'bonus',power:0,speed:0,load:0,[stat]:2}));
  }
  assert.deepEqual([seer.power,seer.speed,seer.load],[3,3,4]);
  assert.deepEqual(r.game.news,[]);
  r.phase='turn';
  move(r,1,['B602']);
  a.location=b.location='B602';
  sheets.validateDone(r,key(1));
  beginSettlement(r);
  assert.deepEqual([seer.shadow,seer.hp,seer.blood],[false,2,0]);
  nextRound(r);
  r.phase='talk';
  assert.ok(sheets.blockers(r));
  assert.equal(view(r,1).points,2);
  const reward={op:'bonus',power:0,speed:2,load:0};
  sheets.modify(r,key(1),reward);
  assert.deepEqual([seer.points,seer.speed,seer.revived],[0,5,true]);
  assert.equal(sheets.blockers(r),'');
  assert.throws(()=>sheets.modify(r,key(1),reward));
});

test('恢复存档的人机暗影不能提前分配奖励加速，复活后恢复自动加点',()=>{
  const [r,p]=table([
    {...shadow('B701'),job:'预言家',speed:1,power:6,load:3,points:2,bot:true},
    {location:'B602'},{location:'B602'}
  ]);
  r.phase='talk';
  bots.prepare(r);
  assert.deepEqual([p.power,p.speed,p.load],[6,1,3]);
  assert.equal(sheets.blockers(r),'');
  r.phase='turn';
  bots.play(r,key(1));
  assert.deepEqual(p.plan.path,['B602']);
  beginSettlement(r);
  nextRound(r);
  r.phase='talk';
  assert.equal(p.revived,true);
  assert.equal(view(r,1).points,2);
  bots.prepare(r);
  assert.equal(p.points,0);
  assert.equal(p.power+p.speed+p.load,12);
  assert.equal(sheets.blockers(r),'');
});

test('人机在餐厅关闭后交水粮，复活时仍免交，兼容旧版预选与现场确认',()=>{
  for(const interactive of [false,true])for(const blocked of [false,true])for(const revived of [false,true]){
    const [r,bot]=table([
      {job:'意见领袖',location:'B203',bot:true,...(revived?shadow('B203',4):{})},
      {job:'黑客',location:'103'},{job:'催眠师',location:'104'}
    ],2,interactive);
    const label=JSON.stringify({interactive,blocked,revived});
    bot.bag.push(...supplies());
    assert.equal(bot.revived,revived);
    if(blocked){
      r.current=2;
      sheets.modify(r,key(2),{op:'skill',mode:'block',room:'B204'});
    }
    // Force a deterministic, legal one-step destination without stubbing
    // the bot planner. Hypnosis heals one HP in the later item step.
    r.current=3;
    sheets.modify(r,key(3),{op:'skill',to:1,room:'B204'});
    r.current=1;
    bots.play(r,key(1));
    sheets.validateDone(r,key(1));
    assert.equal(bot.location,'B204');
    const pay=blocked&&!revived;
    assert.deepEqual(bot.plan.use,!interactive&&pay?supplies():[],label);
    beginSettlement(r);
    if(interactive){
      assert.equal(r.phase,'rations');
      const status=settle.rationStatus(r);
      assert.equal(status.required.includes(1),pay,label);
      assert.equal(status.confirmed.includes(1),pay,label);
      assert.equal(continueSettlement(r),'items');
      continueSettlement(r);
    }
    assert.equal(r.phase,'review');
    assert.deepEqual(bot.bag,pay?[]:supplies(),label);
    assert.match(r.report[5],pay?/1 号交水和粮食/:/1 号免交/);
    assert.equal(bot.hp,revived?5:10,label);
  }
});
