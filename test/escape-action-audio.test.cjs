'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const sheets=require('../server/sheets.cjs');
const {actionCue}=require('../public/escape-action-audio.js');

const seat={gameId:'escape-hunt',code:'2415',me:'a',version:1};
// Project both sides of real inventory and skill actions. A successful
// response doesn't always mean a character got the chosen item or effect.
function setup(job='黑客',bag=[]){
  const room={...seat,round:1,rounds:3,phase:'turn',current:1,finished:[],hazards:[],
    game:{interactive:true,itemStage:true},sheets:new Map(),examples:[],
    players:new Map([['a',{id:'a',seat:1}]]),personal:new Map([['a',{job}]])};
  sheets.init(room);
  sheets.onRound(room);
  const player=room.sheets.get('a');
  player.location='101';
  player.plan.moved=true;
  player.bag.push(...bag);
  const view=()=>({...seat,version:room.version,sheet:structuredClone(sheets.view(room,'a'))});
  function act(op,data={}){
    const before=view();
    sheets.modify(room,'a',{op,...data});
    room.version++;
    return actionCue('sheet',{op,...data},before,view());
  }
  return {act,room,player,view};
}

test('禁闭逃杀 · 火箭筒只在锁定新目标时提示，改票和取消都不会触发爆炸',()=>{
  const {act}=setup('雇佣兵',['火箭筒']);
  assert.equal(act('rocket',{room:'103'}),'lock');
  assert.equal(act('rocket',{room:'103'}),undefined);
  assert.equal(act('rocket',{room:'B101'}),'lock');
  assert.equal(act('rocket',{room:''}),undefined);
  assert.equal(act('vote',{level:'B1'}),'lock');
  assert.equal(act('vote',{level:'B1'}),undefined);
});

test('禁闭逃杀 · 抽牌、金条检视、拾取和回收，满背包未能回收时静默',()=>{
  const {act,player,room}=setup('雇佣兵',['金条','循环回收装置']);
  assert.equal(act('gold'),'trade');
  assert.equal(act('pick',{item:'水'}),'gear');
  assert.equal(act('draw',{count:1}),'card');
  room.game.spent.push('药片');
  assert.equal(act('recycle'),'gear');
  assert.equal(act('discard',{item:'水'}),'card');
  player.location='202';
  room.game.stock['202'].push('防毒面具');
  assert.equal(act('take',{item:'防毒面具'}),'gear');
  const full=setup('化学家',['循环回收装置','水','药片','粮食']);
  full.room.game.spent.push('药片');
  assert.equal(full.act('recycle'),undefined);
});

test('禁闭逃杀 · 预选药片与确认用药分开，撤销和重复提交静默',()=>{
  const {act,room,view}=setup('饮品师',['药片']);
  assert.equal(act('use',{item:'药片',count:1}),'item');
  assert.equal(act('use',{item:'药片',count:1}),undefined);
  assert.equal(act('use',{item:'药片',count:0}),undefined);
  assert.equal(act('juice',{to:1,faces:null}),'item');
  assert.equal(act('juice',{cancel:true}),undefined);
  room.game.settlement={stage:'items',required:[1],openedAt:1,changed:{}};
  function confirm(pills){
    const before=view(),data={pills,juice:0,adrenaline:false,choices:[],expectedVersion:room.version};
    sheets.chooseItems(room,'a',data);
    room.version++;
    return actionCue('items',data,before,view());
  }
  assert.equal(confirm(0),'done');
  assert.equal(confirm(1),'heal');
  assert.equal(confirm(1),undefined);
});

test('禁闭逃杀 · 属性加点、移动、技能和房间效果，猎犬空手而归时静默',()=>{
  const {act,player,room}=setup();
  room.phase='talk';
  player.plan.moved=false;
  assert.equal(act('build',{location:'B103',power:3,speed:3,load:4}),'gear');
  room.phase='turn';
  assert.equal(act('move',{path:['B102','B101']}),'move');
  assert.equal(act('effect',{room:'votes'}),'room');
  assert.equal(act('skill',{mode:'201'}),'scan');
  assert.equal(act('skill',{mode:'block',room:'104'}),'skill');
  assert.equal(setup('驯兽师').act('skill',{room:'102'}),undefined);
});

test('禁闭逃杀 · 私密操作限本人及当前房间，兼容同时提交水粮的其他座位',()=>{
  const before={...seat,sheet:{plan:{}}};
  const after={...before,version:4,sheet:{plan:{ration:{water:true,food:false}}}};
  const cue=(type,data={})=>actionCue(type,data,before,after);
  assert.equal(cue('ration'),'rations');
  assert.equal(cue('initiative'),'card');
  assert.equal(cue('discussion',{ready:true}),'done');
  assert.equal(cue('discussion',{ready:false}),undefined);
  assert.equal(cue('sheet',{op:'accept'}),'trade');
  assert.equal(cue('sheet',{op:'reject'}),undefined);
  assert.equal(cue('roll'),'dice');
  after.sheet.plan.items={adrenaline:true};
  assert.equal(cue('items'),'boost');
  assert.equal(cue('save'),undefined);
  assert.equal(cue('advance'),undefined);
  assert.equal(actionCue('roll',{},before,before),undefined);
  for(const change of [{me:null},{me:'host'},{gameId:'forest'},{sheet:undefined}])
    assert.equal(actionCue('roll',{},{...before,...change},{...after,...change}),undefined);
  for(const change of [{me:'b'},{code:'5123'},{gameId:'sports'}])
    assert.equal(actionCue('roll',{},before,{...after,...change}),undefined);
});
