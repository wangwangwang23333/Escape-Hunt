'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {byFloor}=require('../public/routes.mjs');
const {shortages,mealRisk}=require('../server/bot-meal.cjs');
const {surgeryRisk}=require('../server/bot-combat.cjs');
const {selectPath}=require('../server/bot-route.cjs');
const {finalPath}=require('../server/bot-finale.cjs');
const {pressure,forecastGas}=require('../server/bot-plan.cjs');
const {trackTarget}=require('../server/bot-detective.cjs');

function finalTurn() {
  const hp=[2,4,0,0,3,0,5,4,6,3];
  const jobs=['黑客','入殓师','催眠师','雇佣兵','意见领袖','私家侦探','慈善家','富豪','化学家','驯兽师'];
  const players=hp.map((score,i)=>({seat:i+1,id:'seat-'+(i+1),score}));
  const hazards=['B1','2F','B3','B5','B4'];
  const order=[5,8,1,9,7,4,10,3,6,2];
  const room={
    phase:'turn',round:6,rounds:6,current:9,order,finished:order.slice(0,3),hazards,
    players:new Map([[players[0].id,players[0]]]),examples:players.slice(1),
    history:[{round:5,report:{1:'B301 战斗；B101 战斗',5:'1 号免交；2 号免交；5 号交水；7 号未交；8 号交水；9 号未交；10 号未交'}}],
    game:{publicJobSeats:new Map(players.map((p,i)=>[p.id,jobs[i]])),botStyle:'balanced',
      botVisits:{9:{'101':{round:4,empty:true}}}}
  };
  const s={
    seat:9,job:'化学家',location:'B101',hp:6,power:6,speed:2,maxSteps:2,load:2,weight:0,
    combat:{gun:false,strength:6},eligible:players.filter(p=>p.score>0).map(p=>p.seat),
    bag:[],bundle:[],travel:{},plan:{use:[]},used:{chemical:5},loot:{},clearedGas:['B101'],
    gas:hazards.flatMap(f=>byFloor[f]).filter(id=>id!=='B101')
  };
  // Decisions may use the last published scores and this seat's own observations only.
  for (const [object,fields] of [[room,['sheets','personal','undo']],[room.game,['stock','drawOrder','safe','blocked']]]) {
    for (const field of fields) Object.defineProperty(object,field,{get(){throw Error('读取隐藏信息 '+field)}});
  }
  return {room,s};
}

test('末轮自己见过的空水塔、粮仓和大仓库都不能补给，其他座位的记忆不共享',()=>{
  for (const [id,bag] of [['101',['粮食']],['B505',['水']],['B501',[]]]) {
    const {room,s}=finalTurn();
    s.bag=bag;
    s.weight=bag.length;
    const empty={round:4,empty:true};
    room.game.botVisits={1:{[id]:empty}};
    const unknown=shortages(room,s,id);
    const missing=2-bag.length;
    assert.ok(unknown[missing]<1,id+' 未知库存仍有补给机会');
    assert.ok(Math.abs(unknown.reduce((a,b)=>a+b,0)-1)<1e-9);
    room.game.botVisits[9]={[id]:empty};
    assert.deepEqual(shortages(room,s,id),missing===1?[0,1,0]:[0,0,1],id);
  }
});

test('1406 末轮领先的化学家绕开已搜空的水塔和有毒的 B1，保住剩余生命',()=>{
  const {room,s}=finalTurn();
  assert.deepEqual(shortages(room,s,'101'),[0,0,1]);
  for (const style of ['balanced','cautious','aggressive']) {
    room.game.botStyle=style;
    assert.deepEqual(selectPath(room,s),['B102','B201'],style);
  }
  // An empty pile is still a legal destination under compulsory movement.
  assert.deepEqual(selectPath(room,{...s,forced:'101'}),['B102','101']);
});

test('末轮自己的空库存记忆不降低他人去水塔的估计，也不左右全桌投票预测',()=>{
  const {room,s}=finalTurn();
  const known=pressure(room,s);
  const danger=forecastGas(room,s,known);
  delete room.game.botVisits[9];
  assert.deepEqual(pressure(room,s),known);
  assert.ok(Math.abs(Object.values(danger).reduce((a,b)=>a+b,0)-1)<1e-9);
  room.hazards=Object.keys(byFloor).filter(f=>f!=='1F');
  assert.deepEqual(forecastGas(room,{...s,job:'意见领袖'},known),{'1F':1});
});

test('相同血量、装备和路线，领先时避开药房，落后时争取反超',()=>{
  const {room,s}=finalTurn();
  room.hazards=[];
  Object.assign(s,{location:'B302',hp:8,job:'富豪',power:5,combat:{strength:5,gun:false},
    bag:['水','粮食'],load:4,weight:2,gas:[]});
  const routes=new Map([['B303',['B303']],['B301',['B301']]]);
  for (const roll of [()=>0,n=>n-1]) {
    const rival=room.examples.find(p=>p.seat===7);
    rival.score=5;
    assert.deepEqual(finalPath(room,s,routes,{B301:5},{},roll),['B303']);
    rival.score=9;
    assert.deepEqual(finalPath(room,s,routes,{B301:5},{},roll),['B301']);
  }
});

test('末轮缺水粮致命，金条不能保命，必须争取药片；药房已空则不冒险',()=>{
  const {room,s}=finalTurn();
  room.hazards=[];
  Object.assign(s,{location:'B302',job:'富豪',hp:1,bag:['金条'],weight:1,gas:[]});
  const routes=new Map([['B303',['B303']],['B301',['B301']]]);
  const escape=()=>finalPath(room,s,routes,{B301:22},{},()=>0);
  assert.deepEqual(escape(),['B301']);
  room.game.botVisits[9].B301={round:5,empty:true};
  assert.deepEqual(escape(),['B303']);
});

test('末轮空水塔能避险时仍能去，风险相同的普通房间保留随机选择',()=>{
  const {room,s}=finalTurn();
  const routes=new Map([['B102',['B102']],['101',['B102','101']]]);
  assert.deepEqual(finalPath(room,s,routes,{},{}),['B102','101']);
  routes.set('B103',['B102','B103']);
  s.gas=[];
  assert.deepEqual(finalPath(room,s,routes,{},{},()=>0),['B102']);
  assert.deepEqual(finalPath(room,s,routes,{},{},n=>n-1),['B102','B103']);
});

test('末轮仓库、手术室的血量分布与战斗、缺交、毒气和肾上腺素的预测一致',()=>{
  const {room,s}=finalTurn();
  for (const boost of [false,true]) {
    s.boost=boost;
    for (const predict of [
      emit=>mealRisk(room,s,shortages(room,s,'B501'),18,1,.3,false,emit),
      emit=>surgeryRisk(room,s,{laser:0,gas:0,shortage:2},.3,false,emit)
    ]) {
      let mass=0,loss=0,death=0;
      const forecast=predict((hp,p)=>{
        assert.ok(hp>=Number(boost) && hp<=10 && p>=0);
        mass+=p;
        loss+=p*(s.hp-hp);
        if (!hp) death+=p;
      });
      assert.ok(Math.abs(mass-1)<1e-9);
      assert.ok(Math.abs(loss-forecast.loss)<1e-9);
      assert.ok(Math.abs(death-forecast.death)<1e-9);
    }
  }
});

test('末轮领先或并列第一的强势侦探不会放弃安全路线去盲追',()=>{
  const {room,s}=finalTurn();
  Object.assign(s,{job:'私家侦探',targeted:[],combat:{gun:true,strength:9},bag:['水','粮食'],weight:2});
  for (const hp of [6,5]) assert.equal(trackTarget(room,{...s,hp},'B201',()=>0),undefined);
  s.hp=4;
  assert.ok(room.finished.includes(trackTarget(room,s,'B201',()=>0)));
});
