'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const bots=require('../server/bots.cjs');
const sheets=require('../server/sheets.cjs');
const {selectPath}=require('../server/bot-route.cjs');
const {shortages,mealRisk,safeDining}=require('../server/bot-meal.cjs');

function table({round=2,hazards=[],...fields}={}) {
  const order=[1,2,3,4,5,6,7,8,9];
  const r={round,rounds:6,hazards,order,current:1,finished:[],history:[],version:1,
    phase:'turn',guided:true,game:{interactive:true,itemStage:true},
    players:new Map(order.slice(1).map(seat=>[seat,{seat,id:seat,score:8}])),
    examples:[{id:1,seat:1,bot:true,score:8}],personal:new Map(),sheets:new Map()};
  sheets.init(r,new Map([[1,'入殓师']]));
  for (const p of r.sheets.values()) Object.assign(p,{location:'103',ready:true});
  sheets.onRound(r);
  const p=r.sheets.get(1);
  Object.assign(p,{location:'B205',hp:8,power:2,speed:1,bag:['水']},fields);
  return {r,p,view:()=>sheets.view(r,1)};
}

test('同一岔路缺一份，弱者宁扣一血，强者进餐厅，濒死时争取免交',()=>{
  const {r,p,view}=table();
  const path=()=>selectPath(r,view()).at(-1);
  assert.equal(safeDining(r,view()),false);
  assert.equal(path(),'B105');
  p.hp=1;
  assert.equal(path(),'B204');
  Object.assign(p,{hp:8,power:5,bag:['水','霰弹枪','防毒面具']});
  assert.equal(safeDining(r,view()),true);
  assert.equal(path(),'B204');
  p.bag.push('粮食');
  assert.equal(safeDining(r,view()),false);
});

test('同战力下枪械压制提高预计损失，药片可以救回零血，金条不能',()=>{
  const {r,p,view}=table({hp:5,bag:['刀','金条']});
  const risk=()=>mealRisk(r,view(),[1,0,0],20);
  const unarmed=risk();
  p.bag=['手枪','金条'];
  assert.ok(risk().loss<unarmed.loss);
  assert.ok(risk().death<unarmed.death);
  p.bag=['刀','药片'];
  assert.equal(risk().death,0);
  p.bag=['金条'];
  p.boost=true;
  p.hp=1;
  assert.deepEqual(risk(),{loss:0,death:0});
});

test('缺哪种补哪种，水塔、粮仓和大仓库均有真实可达的选择',()=>{
  for (const [location,bag,target] of [['B102',['粮食'],'101'],['B504',['水'],'B505'],['B502',['粮食'],'B501']]) {
    const {r,view}=table({location,bag:[...bag,'霰弹枪','防毒面具'],hp:4,power:5});
    assert.equal(selectPath(r,view()).at(-1),target);
  }
});

test('大仓库按开局三张不放回抽取估算，空堆只取本人记忆，不看暗牌',()=>{
  const {r,view}=table({bag:[],load:2});
  const s=view();
  for (const key of ['stock','drawOrder','safe','blocked']) Object.defineProperty(r.game,key,{get(){throw Error(key)}});
  Object.defineProperty(r,'sheets',{get(){throw Error('其他人的背包')}});
  const [full,one,none]=shortages(r,s,'B501');
  assert.ok(Math.abs(full-400/1540)<1e-9);
  assert.ok(Math.abs(none-220/1540)<1e-9);
  assert.ok(Math.abs(full+one+none-1)<1e-9);
  r.game.botVisits={2:{B501:{round:1,empty:true}}};
  assert.equal(shortages(r,s,'B501')[0],full);
  r.game.botVisits[1]=r.game.botVisits[2];
  assert.deepEqual(shortages(r,s,'B501'),[0,0,1]);
});

test('一格只能放一张散牌或一整包空投，满包视可替换的牌决定要不要搜',()=>{
  const {r,p,view}=table({round:3,bag:[],load:1});
  assert.equal(shortages(r,view(),'B501')[0],0);
  assert.deepEqual(shortages(r,view(),'202'),[1,0,0]);
  r.finished=[2,3];
  assert.ok(shortages(r,view(),'202')[0]<1);
  p.bag=['防毒面具'];
  assert.deepEqual(shortages(r,view(),'B501'),[0,0,1]);
  p.bag=['垃圾'];
  assert.ok(shortages(r,view(),'B501')[1]>0);
  p.bag=['次元口袋'];
  assert.ok(shortages(r,view(),'B501')[0]>0);
});

test('首轮和复活免交，只有本人知道的餐厅解毒计入路线，已知封锁不能免交',()=>{
  const {r,p,view}=table({round:1,bag:['霰弹枪'],power:5,hazards:['B2']});
  assert.deepEqual(shortages(r,view(),'B105'),[1,0,0]);
  r.round=4;
  p.revived=true;
  assert.deepEqual(shortages(r,view(),'B105'),[1,0,0]);
  p.revived=false;
  assert.equal(safeDining(r,view()),false);
  p.clearedGas=['B204'];
  assert.equal(safeDining(r,view()),true);
  p.plan.blockedRoom='B204';
  assert.deepEqual(shortages(r,view(),'B204'),[0,0,1]);
});

test('大仓库免费抽牌后仍缺粮，必要时支付金条，末轮能活就留金条',()=>{
  for (const [round,hp,paid] of [[4,9,true],[6,8,false],[6,1,true]]) {
    const {r,p}=table({round,hp,location:'B502',bag:['水','金条','手枪'],load:4,forced:'B501'});
    // The first eight selectable backs all miss. Only a paid inspection
    // can find the ninth card. Bags change exclusively via the real actions.
    r.game.stock.B501=[...Array(8).fill('垃圾'),'粮食'];
    r.game.drawOrder.B501=Array.from({length:9},(_,i)=>i);
    bots.play(r,1);
    sheets.validateDone(r,1);
    assert.equal(p.lastDraw.cards.length,3);
    assert.equal(p.bag.includes('金条'),!paid);
    assert.equal(p.bag.includes('粮食'),paid);
    assert.equal(p.goldOpen,false);
  }
});

test('先结算实际伤害，肾上腺素托住一血时留粮，下次能省一血就交，真人仍自主选择',()=>{
  for (const [hp,boost,pay] of [[1,true,false],[2,true,false],[3,true,true],[2,false,true]]) {
    const {r,p}=table({hp,boost,location:'B105'});
    assert.equal(sheets.resolve(r),'rations');
    assert.deepEqual(p.plan.ration,{water:pay,food:false});
    assert.equal(r.sheets.get(2).plan.ration,null);
    sheets.continueSettlement(r,true);
    assert.equal(p.bag.includes('水'),!pay);
    assert.match(r.report[5],pay?/1 号交水；/:/1 号未交；/);
  }
});

test('弱势人机在操作室补战力，保留整餐负重、现有手牌和去药房的步数',()=>{
  for (const bag of [['水'],['水','粮食','药片']]) {
    const {r,p}=table({speed:4,power:2,load:4,location:'B204',forced:'B304',bag:[...bag]});
    bots.play(r,1);
    sheets.validateDone(r,1);
    assert.deepEqual(p.bag,bag);
    assert.equal(p.load,Math.max(2,bag.length));
    assert.equal(p.speed,3);
    assert.equal(p.power,7-p.load);
  }
});
