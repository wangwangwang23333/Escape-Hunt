'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {selectPath,exposure}=require('../server/bot-route.cjs');
const {fightLosses,surgeryTraffic,surgeryRisk,shadowRisk}=require('../server/bot-combat.cjs');
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,actual+' vs '+expected);

function setup(hp,fields={}) {
  const players=hp.map((score,i)=>({seat:i+2,id:i+2,score}));
  const s={seat:1,hp:3,job:'入殓师',location:'B204',speed:3,maxSteps:3,travel:{},
    bag:[],weight:0,load:4,plan:{},gas:[],clearedGas:[],power:3,combat:{gun:false,strength:3},
    eligible:[1,...players.filter(p=>p.score>0).map(p=>p.seat)],...fields};
  const room={round:5,rounds:6,hazards:['B1','B3','1F','B6'],history:[],finished:[],
    game:{},players:new Map(players.map(p=>[p.id,p])),examples:[{seat:1,id:1,score:s.hp}],order:[1,...players.map(p=>p.seat)]};
  return {room,s,traffic:()=>surgeryTraffic(room,s),route:()=>selectPath(room,s).at(-1),
    risk:(vote=0,rescue=false)=>surgeryRisk(room,s,exposure(room,s,'B202',['B203','B202']),vote,rescue)};
}

test('人机按公开暗影人数和热度估算风险，使者免疫且不预支别处的回血',()=>{
  const {room,s}=setup([3,0,0]);
  const busy=shadowRisk(room,s,16);
  assert.ok(busy>shadowRisk(room,s,3));
  assert.equal(shadowRisk(room,{...s,hp:1,boost:true},16),0);
  assert.equal(shadowRisk(room,{...s,job:'暗影使者'},16),0);
  assert.equal(shadowRisk(room,{...s,eligible:room.order},16),0);
});

test('手术室按公开血量逐人估计，排除自己和暗影，单人、双人和乱斗的概率合计为一',()=>{
  const {room,s,traffic}=setup([2,0,2]);
  const two=traffic();
  near(two.solo+two.pair+two.melee,1);
  const single=setup([2]).traffic();
  near(two.pair,2*single.pair*single.solo);
  near(two.melee,single.pair**2);
  assert.ok(single.pair>setup([9]).traffic().pair);
  assert.equal(single.melee,0);
  room.history.push({round:4,report:['','B204 战斗']});
  assert.ok(traffic().melee>two.melee);
  room.hazards.push('B2');
  const poison=traffic();
  assert.ok(poison.melee<two.melee);
  s.clearedGas.push('B202');
  assert.deepEqual(traffic(),poison);
  s.eligible=[1];
  assert.equal(traffic().solo,1);
});

test('治疗先于水粮和毒气，独处无治疗，濒死能靠双人手术自救，已知关闭时不能',()=>{
  const {s,risk,traffic}=setup([2],{hp:1});
  const {solo,pair}=traffic();
  near(risk().death,solo);
  near(risk().loss,1-pair*3);
  near(risk(.5).death,solo+.5*pair);
  s.plan.blockedRoom='B202';
  near(risk().death,1);
  near(risk(0,true).death,0);
  delete s.plan.blockedRoom;
  s.revived=true;
  near(risk().loss,-4*pair);
  s.hp=9;
  near(risk().loss,-pair);
  s.hp=1;s.revived=false;s.boost=true;
  near(risk().death,0);
});

test('双人免战仍可感染，职业隐藏、只公开名单和按座位公开的信息不同',()=>{
  const {room,s,risk,traffic}=setup([1,0],{hp:3,revived:true});
  const {pair}=traffic();
  near(risk().loss,-4*pair);
  room.game.publicJobs=['病毒携带者','入殓师','富豪'];
  near(risk().loss,-3.5*pair);
  room.game.publicJobSeats=new Map([[2,'病毒携带者']]);
  near(risk().loss,-3*pair);
  room.game.opening={events:[]};
  room.round=1;
  near(risk().loss,-4*pair);
  room.round=2;
  near(risk().loss,-3*pair);
  room.game.publicJobSeats=new Map([[3,'病毒携带者']]);
  near(risk().loss,-4*pair);
  s.job='病毒携带者';
  delete room.game.publicJobSeats;
  near(risk().loss,-4*pair);
});

test('乱斗按最高战力只扣一次，枪械压制、并列、保底和参加人数影响预计损失',()=>{
  const {room,s,traffic,risk}=setup(Array(9).fill(2),{revived:true});
  const crowded=traffic();
  assert.ok(crowded.melee>crowded.pair);
  const weak=risk();
  assert.ok(weak.death>0 && weak.loss>0);
  s.combat={strength:5,gun:false};
  const knife=fightLosses(room,s,2);
  assert.deepEqual(knife.map(([d])=>d),[0,0,6,9]);
  near(knife.reduce((sum,[,p])=>sum+p,0),1);
  assert.ok(knife.at(-1)[1]>fightLosses(room,s,1).at(-1)[1]);
  s.combat.gun=true;
  assert.deepEqual(fightLosses(room,s,2).map(([d])=>d),[0,0,1,4]);
  assert.ok(risk().death<weak.death);
  s.combat.strength=9;
  near(risk().loss,-4*crowded.pair);
  near(risk().death,0);
});

test('同样从餐厅出发，受保护的低战力人机避开多人乱斗，缺水粮且濒死时仍争取双人治疗',()=>{
  const weak=setup([1,1,1,1,7,7,0,0,0],{job:'病毒携带者',revived:true});
  const desperate=setup([1,1,1,3,7,7,0,0,0],{hp:1,job:'富豪',bag:['金条','金条','刀','刀'],weight:4,combat:{gun:false,strength:7}});
  for(const {room} of [weak,desperate]) room.history=[{round:4,report:['','B204 战斗']}];
  desperate.room.game.publicJobSeats=new Map([[5,'病毒携带者']]);
  assert.notEqual(weak.route(),'B202');
  assert.equal(desperate.route(),'B202');
  const pair=setup([2],{hp:2,revived:true});
  assert.equal(pair.route(),'B202');
});

test('手术室预测不读取其他人的位置、背包、计划、私有房间状态或未来目标',()=>{
  const {room,traffic,risk,route}=setup([1,2,5,6],{hp:2,revived:true});
  const previous=[traffic(),risk()];
  const forbid=(obj,...keys)=>{for(const key of keys) Object.defineProperty(obj,key,{get(){throw Error(key)}})};
  forbid(room,'sheets','personal','undo');
  forbid(room.game,'stock','blocked','safe','journeys','journey');
  room.game.botGoals={};forbid(room.game.botGoals,2,3,4,5);
  for(const p of room.players.values())forbid(p,'location','bag','job','plan');
  assert.deepEqual([traffic(),risk()],previous);
  assert.doesNotThrow(route);
});
