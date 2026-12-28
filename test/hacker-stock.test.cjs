'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const sheets=require('../server/sheets.cjs');
const stock=require('../server/stock.cjs');
const {depleted}=require('../server/bot-memory.cjs');
const {destinationValues}=require('../server/bot-plan.cjs');
const {shortages}=require('../server/bot-meal.cjs');
const {atlas,miniMap,moveForm}=require('../public/atlas.js');
const {ids}=require('../public/routes.mjs');
const play=require('../public/play.js');
play.setManual(require('node:fs').readFileSync(require.resolve('../public/manual.txt'),'utf8'));

function setup(){
  const people=[{id:'one',seat:1,score:10},{id:'two',seat:2,score:10}];
  const room={game:{},phase:'turn',round:1,rounds:6,current:1,finished:[],order:[1,2],hazards:[],
    players:new Map(people.map(p=>[p.id,p])),personal:new Map(),sheets:new Map(),examples:[]};
  sheets.init(room,new Map([['one','黑客'],['two','富豪']]));
  sheets.onRound(room);
  for (const s of room.sheets.values()) Object.assign(s,{ready:true,location:'B301'});
  const state=(me='one')=>({me,round:room.round,sheet:sheets.view(room,me),checks:sheets.summary(room)});
  return {room,me:room.sheets.get('one'),state,next:()=>{room.round++;sheets.onRound(room)}};
}

test('黑客地图记录结算后全楼数量，区分空投和地面，不观察本轮抽牌、封房和新空投',()=>{
  const {room,me,state,next}=setup();
  const last=()=>state().sheet.loot.lastStock;
  assert.equal(last(),undefined);
  assert.match(atlas(state()),/上轮库存 —/);
  room.game.stock['202'].push('金条','刀');
  room.game.stock.B301=[];
  room.game.stock['103'].push('垃圾');
  const other=room.sheets.get('two');
  Object.assign(other,{hp:0,location:'B304'});
  sheets.resolve(room);
  assert.equal(room.game.stock.B701.length,3);
  next();
  const frozen=last();
  assert.equal(frozen.round,1);
  assert.deepEqual(Object.keys(frozen.counts).sort(),[...ids].sort());
  assert.equal(frozen.counts.B701,3);
  assert.equal(frozen.counts.B301,0);
  assert.equal(frozen.counts['103'],1);
  assert.equal(frozen.counts['202'],2);
  assert.equal(frozen.air,1);
  assert.equal(room.game.drops.length,2);
  assert.doesNotMatch(JSON.stringify(frozen),/金条|刀|垃圾|drawOrder/);
  room.game.drops.shift();
  room.game.stock.B301.push('药片');
  room.game.stock['202'].pop();
  room.game.blocked.push('B701');
  stock.onRound(room);
  me.plan.moved=true;
  assert.equal(state().sheet.loot.remaining,1);
  assert.deepEqual(last(),frozen);
  for(const html of [atlas(state()),moveForm(state())]){
    assert.match(html,/上轮空投 1 份 · 遗落 2 张/);
    assert.match(html,/上轮剩余 0 张/);
    assert.match(html,/B701 停尸间 · 上轮剩余 3 张/);
    assert.match(html,/sm-stock-key/);
    assert.doesNotMatch(html,/undefined|NaN/);
  }
  for(const html of [miniMap(state()),atlas({...state(),me:'screen'}),atlas({...state(),me:'host'}),
    atlas(state('two')),moveForm(state('two'))]) assert.doesNotMatch(html,/上轮库存|lastStock|sm-stock-/);
  me.shadow=true;
  assert.equal(last(),undefined);
  assert.doesNotMatch(atlas(state()),/上轮库存|lastStock/);
  me.shadow=false;
  next();
  assert.equal(last().counts.B301,1);
  assert.equal(last().counts['202'],1);
});

test('黑客人机能避开上轮空牌堆，识别补货和低库存，不使用实时数量或他人情报',()=>{
  const {room,state,next}=setup();
  room.game.stock.B301=[];
  room.game.stock.B501=['刀'];
  room.game.botVisits={1:{B701:{round:1,empty:true}}};
  room.game.stock.B701.push('水');
  next();
  const s=state().sheet,peer=state('two').sheet;
  for(const field of ['stock','drops','drawOrder','blocked'])Object.defineProperty(room.game,field,{get(){throw Error(field)}});
  assert.equal(depleted(room,1,'B301'),true);
  assert.equal(depleted(room,2,'B301'),false);
  assert.equal(depleted(room,1,'B701'),false);
  assert.equal(destinationValues(room,s).B301,0);
  assert.ok(destinationValues(room,peer).B301>0);
  assert.ok(destinationValues(room,s).B501<destinationValues(room,peer).B501);
  assert.equal(shortages(room,s,'B501')[0],0);
  room.game.botVisits[1].B301={round:2,empty:false};
  assert.equal(depleted(room,1,'B301'),false);
});
