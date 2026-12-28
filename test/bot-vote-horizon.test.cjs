'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {byFloor}=require('../public/routes.mjs');
const {vote}=require('../server/bot-plan.cjs');

const meals=n=>Array.from({length:n},()=>['水','粮食']).flat();

// B204 is three steps from B104. All other floors except B7 are already
// poisoned. The bot previously cleared its current room unless specified.
function board({round=4,...fields}={}) {
  const hazards=Object.keys(byFloor).filter(x=>!['B2','B7'].includes(x));
  const room={round,rounds:6,hazards,history:[],order:[1,2,3],finished:[1],
    players:new Map([['a',{id:'a',seat:1,score:8}],['b',{id:'b',seat:2,score:9}]]),
    examples:[{id:'bot',seat:3,bot:true,score:fields.hp??8}],
    game:{interactive:true,itemStage:true,botStyle:'balanced'}};
  const s={seat:3,job:'富豪',location:'B104',hp:8,speed:3,power:1,load:6,
    combat:{strength:1,gun:false},eligible:[1,2,3],bag:meals(1),clearedGas:['B104'],
    plan:{moved:true,use:[],items:null,ration:null},...fields};
  s.gas=hazards.flatMap(level=>byFloor[level]).filter(id=>!s.clearedGas.includes(id));
  return {room,s};
}

function ballot(fields,goal) {
  const {room,s}=board(fields);
  return vote(room,s,goal);
}

test('即使没锁定下轮目标，也为水粮耗尽后的餐厅保留安全楼层',()=>{
  assert.equal(ballot({bag:meals(1)}),'B7','本轮上交后就会缺水粮');
  assert.equal(ballot({bag:meals(2)}),'B7','下轮仍够用，但末轮需要补给');
  assert.equal(ballot({bag:meals(3)}),'B2','储备足够打完余下三轮');
  assert.equal(ballot({bag:[...meals(1),'防毒面具']}),'B2','可持续防毒');
  assert.equal(ballot({round:6,bag:[]}),'B2','末轮无需保留下轮餐厅');
});

test('投票预判当轮死亡，区分解毒、缺交、药片与无法救命的金条',()=>{
  const exposed={hp:2,clearedGas:[]};
  assert.equal(ballot(exposed,'B204'),'B2','当前房间的毒气会致死');
  assert.equal(ballot({...exposed,clearedGas:['B104']},'B204'),'B7','自己知道 B104 已解毒');
  assert.equal(ballot({...exposed,bag:[...meals(1),'药片']},'B204'),'B7','道具阶段还能补血');
  assert.equal(ballot({hp:1,bag:['金条']},'B204'),'B2','金条不能挽救缺交水粮导致的归零');
  assert.equal(ballot({hp:1,bag:['药片']},'B204'),'B7','缺交后可以服药存活');
});

test('复活保护和当前肾上腺素到本轮结束，下轮仍需安全的餐厅',()=>{
  const danger={round:5,hp:1,clearedGas:[],bag:[]};
  assert.equal(ballot({...danger,revived:true},'B204'),'B7');
  assert.equal(ballot({...danger,boost:true},'B204'),'B7');
  assert.equal(ballot({...danger,bag:['肾上腺素']},'B204'),'B2','只持有肾上腺素救不了当轮');
});

test('一血能撑到道具阶段时，预期注射肾上腺素只影响下一轮的取舍',()=>{
  const supplies={hp:1,bag:[...meals(1),'肾上腺素']};
  assert.equal(ballot({round:5,hp:1},'B204'),'B7','没有保护，末轮还需餐厅');
  assert.equal(ballot({round:5,...supplies},'B204'),'B2','末轮保底一血');
  assert.equal(ballot({round:5,...supplies,hp:8},'B204'),'B7','有保护仍可能损失 4 血');
  assert.equal(ballot({round:5,...supplies,plan:{moved:true,items:{pills:0,adrenaline:false,juice:0}}},'B204'),'B7','有针但不使用时仍应保留餐厅');
  assert.equal(ballot({round:4,...supplies},'B204'),'B7','第 5 轮有保护，第 6 轮仍需安全楼层');
});

test('最后一轮前的可达范围影响选择，同层路过不代表要在该层停留',()=>{
  assert.equal(ballot({round:5,speed:1}),'B2');
  assert.equal(ballot({round:5,speed:3}),'B7');
  const own=board({location:'B701',clearedGas:[]});
  assert.equal(vote(own.room,own.s),'B2','不把自己所在的停尸间当成空楼层');
});

test('投票只依据本人的物资和公开情报，忽略其他座位的计划及秘密解毒',()=>{
  const {room,s}=board({bag:meals(2)});
  function forbid(obj,key){
    Object.defineProperty(obj,key,{get(){throw Error('不应读取 '+key)}});
  }
  for(const key of ['sheets','personal','undo'])forbid(room,key);
  for(const key of ['safe','blocked','stock','botGoals'])forbid(room.game,key);
  const before=structuredClone(s);
  assert.equal(vote(room,s),'B7');
  assert.deepEqual(s,before);
});
