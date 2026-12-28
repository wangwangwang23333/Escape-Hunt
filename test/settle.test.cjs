'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {resolve, onRound, finish, openingBattle} = require('../server/settle.cjs');
const journey = require('../server/journey.cjs');

const sites = ['103','104','101','201','202','B303','B307','B402','B603'];
function make(rows, round=1) {
  const sheets = new Map(), players = new Map();
  rows.forEach(({plan={}, ...other}, i) => {
    const seat = i + 1, id = 'p' + seat;
    sheets.set(id, {
      seat, job:'', hp:10, lastHp:10, power:3, speed:3, load:4, location:sites[i],
      bag:[], bundle:[], shadow:false, blood:0, infect:0, log:[], revived:false,
      boost:false, nextBoost:false, points:0,
      plan:{use:[], vote:'', weight:1, rocket:'', forecast:[], chem:'', hypno:false, ...plan},
      ...other
    });
    players.set(id,{seat, score:0});
  });
  const room = {
    sheets, players, round, rounds:6, examples:[], report:[], hazards:[],
    game:{stock:{B701:[]}, spent:[], blocked:[], safe:[], ended:false, ranks:[]}
  };
  return [room,...sheets.values()];
}
function feed(p) {
  p.bag.push('水','粮食');
  p.plan.use.push('水','粮食');
}
function scores(room) {
  return [...room.players.values(),...room.examples].sort((a,b)=>a.seat-b.seat).map(p=>p.score);
}
function checkReport(room) {
  assert.equal(room.report.length,8);
  assert.ok(room.report.every(line=>typeof line==='string' && line.length>0));
}

test('火箭筒扣至零、毒气不产生负血，药片仍能在生死检查前救回',()=>{
  const [room,target,shooter]=make([
    {location:'B103',hp:3,bag:['药片'],plan:{vote:'B1',use:['药片']}},
    {location:'104',bag:['火箭筒'],plan:{rocket:'B103'}}
  ],2);
  feed(target);feed(shooter);
  resolve(room);
  checkReport(room);
  assert.equal(target.hp,2);
  assert.equal(target.shadow,false);
  assert.match(target.log.join(' '),/火箭筒.*现为 0.*毒气.*现为 0.*药片.*现为 2/);
  assert.deepEqual(scores(room),[2,10]);
});

test('八步公开每席当时生命，战斗、吸血、轰炸、毒气、水粮、回血和最终判死可以独立回看',()=>{
  const [room]=make([
    {location:'B103',power:3,bag:['药片'],plan:{vote:'B1',use:['药片']}},
    {location:'B103',power:4,bag:['粮食'],plan:{use:['粮食']}},
    {location:'B103',hp:0,shadow:true},
    {location:'104',bag:['火箭筒'],plan:{rocket:'B103'}},
    {location:'B103',power:0},
    {location:'B202',hp:4,lastHp:4},{location:'B202',hp:8,lastHp:8}
  ],2);
  resolve(room);
  const steps=room.game.hpSteps;
  assert.equal(steps.length,8);
  for(const frame of steps)assert.deepEqual(frame.map(r=>r.seat),[1,2,3,4,5,6,7]);
  assert.deepEqual(steps.map(frame=>frame[0].hp),[10,9,8,4,2,0,2,2]);
  assert.deepEqual(steps.map(frame=>frame[0].delta),[0,-1,-1,-4,-2,-2,2,0]);
  assert.deepEqual(steps.map(frame=>frame[1].hp),[10,10,9,5,3,2,2,2]);
  assert.deepEqual(steps[0].slice(-2).map(r=>r.delta),[4,2]);
  assert.ok(steps.every(frame=>!frame[0].shadow));
  assert.ok(steps.slice(0,7).every(frame=>frame[2].shadow&&frame[2].hp===0));
  assert.deepEqual(steps[7][2],{seat:3,hp:3,delta:3});
  assert.equal(steps[4][4].hp,0);
  assert.ok(steps.slice(0,7).every(frame=>!frame[4].shadow));
  assert.ok(steps[7][4].shadow);
  assert.deepEqual(steps[7].map(r=>r.hp),scores(room));
  assert.doesNotMatch(JSON.stringify(steps),/location|bag|plan|job|B103|B202|火箭筒|药片/);
  const snapshot=structuredClone(steps);
  resolve(room);
  assert.deepEqual(room.game.hpSteps,snapshot);
  room.round++;
  onRound(room);
  assert.equal(room.game.hpSteps,undefined);
});

test('金条只在末轮生死检查后补血，零血者遗物入库，满血者无额外积分',()=>{
  const [room,a,b,c]=make([
    {hp:9,lastHp:9,power:4,bag:['金条','金条','金条']},
    {hp:10,power:4,bag:[]},
    {hp:1,lastHp:1,bag:['金条','金条']}
  ],6);
  feed(a);feed(b);
  resolve(room);
  assert.deepEqual(room.game.hpSteps[6].map(r=>r.hp),[9,10,0]);
  assert.deepEqual(room.game.hpSteps[7].map(r=>r.hp),[10,10,0]);
  assert.deepEqual(room.game.ranks.map(r=>[r.seat,r.rank,r.score]),[[1,1,9],[2,1,9],[3,3,7]]);
  assert.deepEqual(a.bag,['金条','金条']);
  assert.ok(c.shadow);
  assert.deepEqual(room.game.stock.B701,['金条','金条']);
});

test('手册两组战斗示例，含枪械压制、无枪者最高和并列第一', () => {
  for(const [fighters, expected] of [
    [[[4,'霰弹枪'],[4,'手枪'],[5,'刀'],[5]],[10,8,2,2]],
    [[[6,'刀'],[4,'手枪'],[5]],[10,8,7]],
    [[[4,'霰弹枪'],[6,'刀'],[4,'手枪'],[7]],[10,10,8,2]],
    [[[4,'刀','雇佣兵'],[5]],[10,4]]
  ]) {
    const [room] = make(fighters.map(([power,weapon,job])=>({
      location:'104',power,job,bag:weapon?[weapon]:[]
    })));
    resolve(room);
    assert.deepEqual(scores(room),expected);
    assert.match(room.report[1],/104/);
    assert.doesNotMatch(room.report.join(' '),/武力|枪|雇佣兵/);
    checkReport(room);
  }
});

test('雇佣兵单刀按枪，战力落后扣差值，双刀并列最高才压制落后的无枪者',()=>{
  for(const knives of [1,2]){
    const [room,merc,top,other]=make([
      {location:'B202',job:'雇佣兵',power:2,bag:Array(knives).fill('刀')},
      {location:'B202',job:'化学家',power:4,bag:['刀','火箭筒']},
      {location:'B202',job:'富豪',power:5}
    ]);
    resolve(room);
    const tied=knives===2;
    assert.deepEqual(scores(room),tied?[10,10,4]:[8,10,9]);
    assert.equal(merc.plan.recap.combat,tied?'乱斗 · 武力 2 + 武器 4 = 6 · 持枪 · 战力并列最高，未扣血':
      '乱斗 · 武力 2 + 武器 2 = 4 · 持枪 · 战力差 2，扣 2 血');
    assert.match(top.plan.recap.combat,/武力 4 \+ 武器 2 = 6 · 无枪/);
    assert.match(other.plan.recap.combat,tied?/无枪 · 遭枪械压制，扣 6 血/:/无枪 · 战力差 1，扣 1 血/);
    assert.doesNotMatch(merc.plan.recap.combat,/化学家|富豪|火箭筒|号/);
    assert.doesNotMatch(JSON.stringify([room.report,room.game.hpSteps]),/武力|武器|战力|持枪|无枪|压制/);
  }
});

test('出生战斗和出生乱斗的路线记录区分人数，武力及战力差只写个人记录',()=>{
  const [room,a,b,c,d,e]=make([
    {location:'B402',power:2},{location:'B402',power:4},{location:'B402',power:3},
    {location:'B303',power:3},{location:'B303',power:3}
  ]);
  room.game.openingPending=true;
  journey.begin(room);
  openingBattle(room);
  assert.deepEqual(room.game.opening.events,['B303 战斗','B402 乱斗']);
  for(const p of [a,b,c,d,e]){
    assert.deepEqual(room.game.journey.entries[p.seat].actions,[p.seat<=3?'出生乱斗':'出生战斗']);
  }
  assert.match(a.log.join(' '),/出生乱斗 · 武力 2 · 无枪 · 战力差 2 · 生命 -2/);
  assert.match(d.log.join(' '),/出生战斗 · 武力 3 · 无枪 · 战力并列最高，未扣血/);
  assert.doesNotMatch(JSON.stringify(room.game),/武力|武器|战力|持枪|无枪|压制/);
});

test('说明模式四种战斗算例的逐人扣血与正式局一致',async()=>{
  const {combatLesson}=await import('../public/tutorial-combat.js');
  assert.deepEqual(combatLesson.cases.map(c=>c.key),['ordinary','suppression','unarmed','tied']);
  for(const {label,rows,html} of combatLesson.cases){
    const [room]=make(rows.map(([power,weapon])=>({
      location:'104',power,bag:weapon?[weapon]:[]
    })));
    resolve(room);
    const losses=Array.from(html.matchAll(/class="tc-loss"><span>[^<]*<b>(\d+)<\/b>/g),m=>Number(m[1]));
    assert.deepEqual(losses,scores(room).map(hp=>10-hp),label);
  }
});

test('手术室只计算存活者，双人治疗后不战斗，暗影立即原地复活且仅下一轮受保护', () => {
  const [room,a,b,shadow] = make([
    {location:'B202',hp:3,power:10},{location:'B202',hp:7,power:0},
    {location:'B202',hp:0,shadow:true}
  ]);
  resolve(room);
  assert.deepEqual(scores(room),[6,9,2]);
  assert.deepEqual(a.plan.recap,{round:1,location:'B202',room:'手术回复 4 血，免战',combat:'手术免战',gas:'所在楼层无毒气'});
  assert.equal(b.plan.recap.room,'手术回复 3 血，免战');
  assert.deepEqual(shadow.plan.recap,{round:1,location:'B202',room:'',combat:'暗影不参战',gas:'暗影免疫毒气'});
  assert.equal(room.report[0],'房间效果无公开项目');
  assert.doesNotMatch(room.report[1],/B202/);
  assert.match(room.report[2],/B202/);
  assert.match(room.report[7],/3 号复活/);
  assert.deepEqual([shadow.location,shadow.revived,shadow.shadow,shadow.blood,shadow.hp],['B202',false,false,0,2]);
  room.round++;
  onRound(room);
  assert.ok([a,b,shadow].every(p=>!p.plan.recap));
  assert.deepEqual([shadow.location,shadow.revived,shadow.shadow,shadow.blood,shadow.hp],['B202',true,false,0,2]);
  shadow.location='B205';
  room.hazards=['B2'];
  a.location='103'; b.location='104';
  resolve(room);
  assert.equal(shadow.hp,2);
  room.round++;
  onRound(room);
  assert.equal(shadow.revived,false);
  resolve(room);
  assert.equal(shadow.shadow,true);
  assert.equal(shadow.location,'B701');
});

test('三人手术室正常乱斗，已关闭的双人手术室不提供治疗', () => {
  const fighters=[{power:5},{power:3},{power:2}].map(p=>({...p,hp:7,location:'B202'}));
  const [multi]=make(fighters);
  resolve(multi);
  assert.deepEqual(scores(multi),[7,5,4]);
  assert.match(multi.sheets.get('p2').plan.recap.room,/转入乱斗/);
  assert.match(multi.sheets.get('p2').plan.recap.combat,/乱斗.*战力差 2，扣 2 血/);
  const [pair]=make(fighters.slice(0,2));
  pair.game.blocked.push('B202');
  resolve(pair);
  assert.deepEqual(scores(pair),[7,5]);
  assert.match(pair.sheets.get('p2').plan.recap.room,/已关闭/);
  assert.equal(pair.report[0],multi.report[0]);
  assert.doesNotMatch(pair.report.join(' '),/手术|关闭|未手术/);
});

test('手术室个人结果区分独处、满血和免战后的感染，公共房间步骤不能推断手术',()=>{
  const [solo,alone]=make([{location:'B202'}]);
  resolve(solo);
  assert.match(alone.plan.recap.room,/只有一名存活者/);
  const [room,carrier,patient]=make([
    {location:'B202',job:'病毒携带者'},{location:'B202',hp:8}
  ],2);
  resolve(room);
  assert.equal(carrier.plan.recap.room,'已满血，手术免战');
  assert.equal(patient.plan.recap.room,'手术回复 2 血，免战');
  assert.equal(patient.plan.recap.combat,'手术免战 · 感染扣 1 血');
  assert.equal(solo.report[0],room.report[0]);
  assert.doesNotMatch(room.report.join(' '),/B202|手术|免战|满血|病毒携带者/);
});

test('按实际损失回放战斗和毒气，死亡后保留结算时房号，重入结算不重复扣血',()=>{
  const [room,best,loss,boosted]=make([
    {location:'104',power:6,bag:['手枪']},
    {location:'104',power:3,hp:2},
    {location:'104',power:1,hp:3,boost:true}
  ]);
  room.hazards=['1F'];
  resolve(room);
  assert.equal(loss.location,'B701');
  assert.deepEqual(loss.plan.recap,{round:1,location:'104',room:'',
    combat:'乱斗 · 武力 3 · 无枪 · 遭枪械压制，扣 2 血',gas:'毒气未扣血（生命已为 0）'});
  assert.match(boosted.plan.recap.combat,/扣 2 血.*肾上腺素/);
  assert.match(boosted.plan.recap.gas,/未扣血.*肾上腺素/);
  assert.match(best.plan.recap.combat,/战力最高.*未扣血/);
  assert.equal(best.plan.recap.gas,'毒气扣 1 血');
  const result=structuredClone(room.sheets);
  resolve(room);
  assert.deepEqual(room.sheets,result);
});

test('暗影分别累计吸血，暗影使者免疫且全场实际失血至少 2 点时回 1 血，复活前不参加战斗或投票', () => {
  const [room,,envoy,a,b]=make([
    {location:'103'},{location:'103',job:'暗影使者',hp:5},
    {location:'103',shadow:true,hp:0,blood:1,plan:{vote:'B2',weight:99}},
    {location:'103',shadow:true,hp:0}
  ]);
  resolve(room);
  assert.deepEqual(scores(room),[8,6,2,0]);
  assert.deepEqual([a.blood,b.blood],[0,1]);
  assert.equal(envoy.infect,0);
  assert.deepEqual(room.hazards,[]);
  assert.match(room.report[1],/战斗/);
  assert.doesNotMatch(room.report[1],/乱斗/);
  assert.equal(room.game.ended,false);
});

test('火箭筒不消耗且只伤存活者，生命归零后道具与催眠仍可治疗，肾上腺素恰好保护下一轮', () => {
  const [room,a,b,c,d]=make([
    {location:'B103',hp:1,bag:['药片','肾上腺素'],plan:{use:['药片','肾上腺素']}},
    {location:'103',bag:['火箭筒'],plan:{rocket:'B103'}},
    {location:'B103',hp:0,shadow:true},
    {location:'B103',hp:1,plan:{hypno:true}}
  ]);
  resolve(room);
  assert.deepEqual([a.hp,a.shadow,a.nextBoost,d.hp,d.shadow],[2,false,true,1,false]);
  assert.ok(b.bag.includes('火箭筒'));
  assert.deepEqual(room.game.spent,['药片','肾上腺素']);
  assert.doesNotMatch(c.log.join(' '),/火箭筒/);
  assert.deepEqual([room.game.hpSteps[3][2].hp,c.hp],[0,2]);
  assert.match(room.report[3],/B103/);
  assert.doesNotMatch(room.report[3],/2 号/);
  room.round++;
  onRound(room);
  assert.equal(a.boost,true);
  assert.equal(a.nextBoost,false);
  a.plan.use=[]; d.plan.hypno=false;
  c.location='B204'; d.location='202';
  resolve(room);
  assert.deepEqual([a.hp,a.shadow,a.speed],[1,false,3]);
  room.round++;
  onRound(room);
  assert.equal(a.boost,false);
  resolve(room);
  assert.equal(a.shadow,true);
});

test('毒气加权并列、旧层禁投、化学家增伤、面具、解毒房间、停机坪及 B501 交界', () => {
  const [room,...players]=make([
    {location:'B501',plan:{vote:'B5',weight:10}},
    {location:'B101',job:'化学家',plan:{vote:'B4',weight:10,chem:'plus'}},
    {location:'B402',bag:['防毒面具']},{location:'B502'},
    {location:'B403'},{location:'B303',plan:{vote:'B3',weight:55}},
    {location:'202'},{location:'B602',hp:0,shadow:true,plan:{vote:'B6',weight:99}},
    {location:'B504',revived:true}
  ],4);
  room.hazards=['B3','2F'];
  room.game.safe=['B502'];
  for (const p of players) if(!p.shadow)feed(p);
  resolve(room);
  assert.deepEqual(room.hazards,['B3','2F','B4','B5']);
  assert.deepEqual(scores(room),[5,10,10,10,5,7,10,0,10]);
  assert.doesNotMatch(room.report.join(' '),/B502|B403|化学家|防毒面具|B501/);
  assert.deepEqual(players.map(p=>p.plan.recap.gas),[
    '毒气扣 5 血','所在楼层无毒气','防毒面具挡住毒气','未受毒气伤害',
    '毒气扣 5 血','毒气扣 3 血','停机坪免疫毒气','暗影免疫毒气','复活后首轮免疫毒气'
  ]);

  const [warehouse]=make([{location:'B501',plan:{vote:'B5'}}]);
  resolve(warehouse);
  assert.deepEqual(scores(warehouse),[10]);
  assert.match(warehouse.sheets.get('p1').plan.recap.gas,/大仓库/);
  const [reduced]=make([{location:'B104',job:'化学家',plan:{chem:'B104'}},{location:'B106'}]);
  reduced.hazards=['B1'];
  resolve(reduced);
  assert.deepEqual(scores(reduced),[10,9]);
  assert.equal(reduced.sheets.get('p1').plan.recap.gas,'毒气未扣血');
});

test('按预选上交水粮并拆包，餐厅与复活免交，暗影不参与公示', () => {
  const [room,...players]=make([
    {bag:['水','粮食'],bundle:[['水','粮食']],plan:{use:['水','粮食']}},
    {bag:['水','粮食'],bundle:[['水','粮食']],plan:{use:['水','水']}},
    {bag:['水','粮食']},{location:'B204',bag:['水'],plan:{use:['水']}},
    {revived:true,bag:['粮食'],plan:{use:['粮食']}},
    {hp:0,shadow:true}
  ],2);
  resolve(room);
  assert.deepEqual(scores(room),[10,9,8,10,10,0]);
  assert.deepEqual(players[0].bundle,[]);
  assert.deepEqual(players[1].bundle,[]);
  assert.deepEqual(players[1].bag,['粮食']);
  assert.deepEqual(players[3].bag,['水']);
  assert.deepEqual(players[4].bag,['粮食']);
  assert.deepEqual(room.game.spent,['水','粮食','水']);
  assert.doesNotMatch(room.report[5],/6 号/);
});

test('病毒首轮只标记，次轮按同房其他存活人数扣血，感染者死亡后清除并恢复携带者生命', () => {
  const [room,carrier,victim,other]=make([
    {location:'B204',job:'病毒携带者',hp:5},
    {location:'B204',hp:2},{location:'B204'}
  ]);
  resolve(room);
  assert.deepEqual(scores(room),[5,2,10]);
  assert.deepEqual([victim.infect,other.infect],[1,1]);
  assert.match(victim.plan.recap.combat,/感染仅加标记/);
  assert.match(room.report[1],/2 号感染 1 层/);
  room.round++;
  onRound(room);
  resolve(room);
  assert.deepEqual(scores(room),[7,0,8]);
  assert.equal(carrier.infect,0);
  assert.deepEqual([victim.shadow,victim.infect,other.infect],[true,0,2]);
  assert.match(victim.plan.recap.combat,/感染扣 2 血/);
});

test('多人同时死亡时入殓师只取一件，预言家按命中人数获自由点，其余遗物进入停尸间', () => {
  const [room,a,b,mortician,seer]=make([
    {location:'B301',hp:1,bag:['刀','药片'],bundle:[['刀','药片']]},
    {location:'B302',hp:1,bag:['金条']},
    {job:'入殓师'},
    {job:'预言家',hp:5,plan:{forecast:[1,2,2,3]}}
  ]);
  room.hazards=['B3'];
  resolve(room);
  assert.deepEqual([a.shadow,b.shadow,a.location,b.location],[true,true,'B701','B701']);
  assert.deepEqual([a.bag,b.bag,a.bundle],[[],[],[]]);
  assert.equal(mortician.load,6);
  assert.equal(mortician.bag.length,1);
  assert.deepEqual([...mortician.bag,...room.game.stock.B701].sort(),['刀','药片','金条'].sort());
  assert.deepEqual([seer.hp,seer.points],[7,4]);
  assert.doesNotMatch(room.report.join(' '),/预言家|入殓师|金条|B301|B302/);
});

test('果汁的六个结果按序追加且保留旧记录，重复结算不再掷骰或扣物品', t => {
  let roll=1;
  const dice=t.mock.method(crypto,'randomInt',(lo,hi)=>{
    assert.deepEqual([lo,hi],[1,7]);
    return roll;
  });
  const history=Array.from({length:28},(_,i)=>'历史'+i);
  for (;roll<=6;roll++){
    const [room,p]=make([{hp:8,bag:['果汁','绳索'],plan:{use:['果汁']},log:[...history]}]);
    resolve(room);
    assert.deepEqual([p.hp,p.power,p.speed,p.load],[roll===6?10:8,roll===3?4:3,roll===4?4:3,roll===5?5:4]);
    assert.deepEqual(p.log.slice(0,history.length),history);
    assert.ok(p.log[history.length].startsWith('果汁抽中 '+roll));
    if(roll===6)assert.match(p.log[history.length+1],/果汁 · 生命 \+2/);
    assert.deepEqual(room.game.spent,['果汁']);
    if(roll===1){assert.deepEqual(p.bag,[]);assert.deepEqual(room.game.stock['103'],['绳索']);}
    else assert.deepEqual(p.bag,['绳索']);
    const outcome=structuredClone(room);
    resolve(room);
    finish(room);
    assert.deepEqual(room,outcome);
  }
  assert.equal(dice.mock.callCount(),6);
});

test('饮品师的两瓶果汁按顺序独立选人、三选一，结果生效于目标，公开结果不泄露职业和选择', t => {
  const sheets = require('../server/sheets.cjs');
  const dice=t.mock.method(crypto,'randomInt',max=>{
    assert.equal(max,3);
    return 1;
  });
  const [room,owner,a,b]=make([
    {job:'饮品师',hp:4,bag:['果汁','药片','果汁'],bundle:[['果汁','果汁']],plan:{moved:true,juice:[]}},
    {hp:5,bag:['刀','刀'],bundle:[['刀','刀']]},
    {hp:6,bag:['药片']}
  ]);
  Object.assign(room,{phase:'turn',current:1,finished:[]});
  const choose = (to,faces) => sheets.modify(room,'p1',{op:'juice',to,faces});
  assert.throws(()=>choose(3,[1,1,3]),{status:409});
  choose(3,[4,6,2]);
  sheets.modify(room,'p1',{op:'use',item:'药片'});
  choose(2,[3,1,5]);
  assert.deepEqual(owner.plan.use,['果汁','药片','果汁']);
  assert.equal(dice.mock.callCount(),0);
  resolve(room);
  assert.equal(dice.mock.callCount(),2);
  assert.deepEqual(scores(room),[6,5,8]);
  assert.deepEqual([owner.bag,owner.bundle,a.bag,a.bundle,b.bag],[[],[],[],[],['药片']]);
  assert.deepEqual(room.game.stock[a.location],['刀','刀']);
  assert.deepEqual(room.game.spent,['果汁','药片','果汁']);
  assert.match(room.report[6],/果汁（6 点）.*药片.*果汁（1 点）/);
  assert.doesNotMatch(room.report.join(' '),/饮品师|2 号|3 号|4,6,2|3,1,5|104/);
});

test('终局兑换有上限，同生命按武力，暗影排在存活者之后，并列共享积分', () => {
  const [room,...rows]=make([
    {hp:8,power:4,bag:['金条','金条','金条']},{hp:10,power:3},
    {hp:8,bag:['金条']},{hp:9},
    {shadow:true,hp:0,power:8},{shadow:true,hp:0,power:2}
  ],6);
  for(const p of rows)if(!p.shadow)feed(p);
  room.examples.push(room.players.get('p3'));
  room.players.delete('p3');
  resolve(room);
  assert.equal(room.game.ended,true);
  assert.deepEqual(scores(room),[10,10,9,9,0,0]);
  assert.deepEqual(room.game.ranks.map(p=>[p.seat,p.rank,p.score]),
    [[1,1,9],[2,2,8],[3,3,7],[4,3,7],[5,5,5],[6,6,4]]);
  assert.ok(room.game.ranks.every(r=>Object.keys(r).sort().join(',')==='hp,rank,score,seat'));
  assert.deepEqual(rows[0].bag,['金条']);
});

test('单席练习不提前结束，单人幸存立即胜出，全员暗影按各自最后一轮开始的生命排序', () => {
  const [single]=make([{}]);
  resolve(single);
  assert.equal(single.game.ended,false);
  const [last]=make([{hp:3,bag:['金条']},{hp:0},{hp:0,shadow:true,blood:1}]);
  resolve(last);
  assert.equal(last.game.ended,true);
  assert.equal(last.game.ranks[0].seat,1);
  assert.equal(last.game.ranks[0].hp,3);
  const [all,a,c]=make([{hp:4},{hp:7},{hp:0,lastHp:5,shadow:true,power:10}]);
  onRound(all);
  a.hp=0; c.hp=0;
  resolve(all);
  assert.equal(all.game.ended,true);
  assert.deepEqual(all.game.ranks.map(p=>p.seat),[2,3,1]);
});

test('十人扩展沿用名次积分，10 号存活且第十名时为零分',()=>{
  const [room]=make([...sites,'B102'].map((location,index)=>({location,hp:10-index,lastHp:10-index})));
  room.rounds=1;
  resolve(room);
  assert.deepEqual(room.game.ranks.map(r=>r.score),[9,8,7,6,5,4,3,2,1,0]);
  assert.deepEqual(room.game.ranks.at(-1),{seat:10,hp:1,rank:10,score:0});
  assert.equal(room.game.hpSteps[7].length,10);
});
