'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const bots=require('../server/bots.cjs');
const sheets=require('../server/sheets.cjs');
const {selectPath,exposure}=require('../server/bot-route.cjs');
const {depleted}=require('../server/bot-memory.cjs');
const {pressure,forecastGas,nextGoal}=require('../server/bot-plan.cjs');
const {pathTo}=require('../public/routes.mjs');

function setup({round=2,job='入殓师',hazards=[],...fields}={}) {
  const room={round,rounds:6,phase:'turn',current:7,order:[7,1],finished:[],history:[],hazards,
    game:{interactive:true,itemStage:true},version:3,report:[],guided:true,
    players:new Map([['rival',{id:'rival',seat:1,score:8}]]),personal:new Map([['rival',{job:'富豪'}]]),
    examples:[{id:'b',seat:7,bot:true,score:9}],sheets:new Map()};
  sheets.init(room,new Map([['b',job]]));
  const p=room.sheets.get('b');
  Object.assign(p,{location:'B102',speed:4,ready:true},fields);
  Object.assign(room.sheets.get('rival'),{ready:true,location:'103'});
  sheets.onRound(room);
  function play(target) {
    if (target) p.forced=target;
    bots.play(room,'b');
    sheets.validateDone(room,'b');
  }
  return {room,p,play,view:()=>sheets.view(room,'b')};
}

test('记忆只来自自己看过的卡背，抽过不等于抽空，其他座位不共享',()=>{
  for (const n of [0,1,2,3,8]) {
    const {room,play}=setup({location:'B302',hp:4,load:5});
    room.game.stock.B301=Array(n).fill('药片');
    play('B301');
    assert.equal(depleted(room,7,'B301'),n<=2);
    assert.equal(depleted(room,1,'B301'),false);
    const saved=structuredClone(room);
    saved.round+=2;
    assert.equal(depleted(saved,7,'B301'),n<=2);
    saved.round++;
    assert.equal(depleted(saved,7,'B301'),false);
  }
});

test('房间关闭不能推断空堆，抽空后退回一张实物也不能标为空',()=>{
  const closed=setup({location:'B302'});
  closed.room.game.blocked.push('B301');
  closed.play('B301');
  assert.equal(closed.room.game.botVisits,undefined);
  const full=setup({location:'B302',load:1});
  full.room.game.stock.B301=['药片','药片'];
  full.play('B301');
  assert.equal(full.room.game.stock.B301.length,1);
  assert.equal(depleted(full.room,7,'B301'),false);
});

test('死亡公示后允许再次探查停尸间，不访问其实际库存',()=>{
  const {room,play}=setup({location:'B602'});
  play('B701');
  assert.equal(depleted(room,7,'B701'),true);
  room.history.push({round:room.round,report:{7:'1 号成为暗影'}});
  Object.defineProperty(room.game.stock,'B701',{get(){throw Error('未知库存')}});
  assert.equal(depleted(room,7,'B701'),false);
});

test('控制室可以提前解毒下一轮可达的餐厅，其他人的地图不变',()=>{
  const {room,p,play}=setup({speed:5,hazards:['B2'],hp:8});
  play('B101');
  assert.equal(p.plan.control,'B204');
  assert.equal(room.game.botGoals[7].target,'B204');
  assert.equal(sheets.view(room,'b').gas.includes('B204'),false);
  assert.equal(sheets.view(room,'rival').gas.includes('B204'),true);
  assert.equal(room.hazards.includes('B2'),true);
});

test('预测本轮缺交、激光、毒气与保命手段，预判不改变实际结算',()=>{
  const {room,p,view}=setup({round:6,hazards:['B3'],hp:4,bag:['水']});
  const s=view();
  assert.deepEqual(exposure(room,s,'B305',['B305']),{gas:4,shortage:1,laser:0,loss:5,fatal:true});
  assert.equal(exposure(room,{...s,job:'化学家'},'B305',['B305']).gas,2);
  assert.equal(exposure(room,{...s,job:'黑客'},'B305',['B305']).gas,0);
  assert.equal(exposure(room,{...s,revived:true},'B305',['B305']).loss,0);
  assert.equal(exposure(room,{...s,boost:true},'B305',['B305']).loss,3);
  assert.equal(exposure(room,s,'B204',['B204']).loss,0);
  assert.equal(exposure(room,s,'201',['102','201']).loss,2);
  assert.equal(p.hp,4);
  assert.deepEqual(p.bag,['水']);
});

test('末轮用操作室将多余速度与空余负重换成武力，保留必要的背包容量',()=>{
  const {p,play}=setup({location:'B204',round:6,power:2,speed:4,load:4,bag:['水','粮食']});
  play('B304');
  assert.deepEqual([p.power,p.speed,p.load],[7,1,2]);
  assert.deepEqual(p.bag,['水','粮食']);
});

test('公开缺水公示影响水塔热度，未读他人位置、手牌、选票或秘密解毒',()=>{
  const {room,view}=setup({round:3});
  const s=view(),base=pressure(room,s);
  room.history=[{round:2,report:{5:'1 号交粮食；7 号未交'}}];
  for (const key of ['sheets','personal']) Object.defineProperty(room,key,{get(){throw Error(key)}});
  for (const key of ['safe','stock','blocked']) Object.defineProperty(room.game,key,{get(){throw Error(key)}});
  const sites=pressure(room,s);
  assert.ok(sites['101']>base['101']);
  assert.equal(sites.B505,base.B505);
  const danger=forecastGas(room,s,sites);
  assert.ok(Object.values(danger).every(x=>Number.isFinite(x)&&x>=0));
  assert.ok(Math.abs(Object.values(danger).reduce((a,b)=>a+b,0)-1)<1e-6);
  assert.ok(selectPath(room,s).length<=s.maxSteps);
  assert.equal(selectPath(room,s).length>0,true);
});

test('将到期目标与实际行动分开，回忆空堆后不再锁死药房，强制催眠仍照办',()=>{
  const {room,view}=setup({round:3,hp:2,location:'B302',bag:['水','粮食']});
  const s=view();
  assert.equal(nextGoal(room,s),'B301');
  room.game.botVisits={7:{B301:{empty:true,round:2}}};
  room.game.botGoals={7:{target:'B301',round:3}};
  assert.notEqual(nextGoal(room,s),'B301');
  assert.notEqual(selectPath(room,s).at(-1),'B301');
  assert.deepEqual(selectPath(room,{...s,forced:'B301'}),pathTo(s.location,'B301',{basic:true}));
});
