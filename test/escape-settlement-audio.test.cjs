'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {resolve}=require('../server/settle.cjs');
const {recapData}=require('../public/recap.js');
const {settlementCue}=require('../public/escape-settlement-audio.js');

function settlement(rows,round=2){
  const room={round,rounds:6,players:new Map(),sheets:new Map(),examples:[],hazards:[],
    game:{stock:{B701:[]},spent:[],blocked:[],safe:[]}};
  rows.forEach(({plan,...player},i)=>{
    const seat=i+1;
    room.players.set(seat,{seat});
    room.sheets.set(seat,{seat,hp:10,lastHp:player.hp??10,power:3,blood:0,infect:0,
      log:[],bag:[],plan:{use:[],...plan},...player});
  });
  assert.equal(resolve(room),'review');
  return {guided:true,phase:'review',round,players:[...room.players.values()],
    checks:{report:room.report,hpSteps:room.game.hpSteps,hazards:room.hazards},
    get sheet(){throw Error('不应读取私人行动')}};
}

function cues(s){
  return recapData(s).frames.map((frame,index)=>settlementCue(index,frame));
}

test('真实结算只在对应帧播报，复活和新增暗影同帧时优先复活',()=>{
  const s=settlement([
    {location:'B103',bag:['药片'],plan:{use:['药片'],vote:'B1'}},
    {location:'B103',power:4},
    {location:'B103',hp:0,shadow:true},
    {location:'104',bag:['火箭筒'],plan:{rocket:'B103'}},
    {location:'B103',power:0},
    {location:'B202',hp:4},{location:'B202',hp:8}
  ]);
  assert.match(s.checks.report[7],/成为暗影.*复活/);
  assert.deepEqual(cues(s),['room','battle','shadow','rocket','gas','rations','heal','revive']);
  const part={guided:true,phase:'playback',round:s.round,players:s.players,checks:s.checks,playback:{from:0,to:5}};
  assert.deepEqual(cues(part),['room','battle','shadow','rocket','gas']);
  part.playback={from:5,to:6};
  const next=recapData(part);
  assert.equal(settlementCue(next.start,next.frames[next.start]),'rations');
  s.playedThrough=6;
  assert.deepEqual(cues(s).slice(recapData(s).start),['heal','revive']);
});

test('实际饮用果汁、注射肾上腺素与最终判死，生命归零不提前播报死亡',()=>{
  const s=settlement([{location:'101',bag:['肾上腺素'],plan:{use:['肾上腺素']}},
    {location:'103',hp:1},{location:'201'}]);
  assert.deepEqual(cues(s).slice(5),['rations','boost','death']);
  const drink=settlement([{location:'101',bag:['果汁'],plan:{use:['果汁']}},{location:'104'}]);
  assert.equal(cues(drink)[6],'item');
});

test('未开火、免交和空步骤保持安静，无效目标不触发爆炸',()=>{
  const s=settlement([{location:'101',plan:{rocket:'B204'}},{location:'103'}],1);
  assert.deepEqual(cues(s),Array(8).fill(undefined));
  for(const text of ['无火箭筒袭击','火箭筒袭击 · B204、B999','火箭筒袭击 · ','发生暗影吸血 · B204']){
    assert.equal(settlementCue(3,{text}),undefined);
  }
  assert.equal(settlementCue(3,{text:'火箭筒袭击 · B204、B204'}),'rocket');
  assert.equal(settlementCue(5,{text:'1 号免交；2 号免交'}),undefined);
  assert.equal(settlementCue(4,{text:'没有新增毒气楼层',hp:[{delta:-2}]}),'gas');
});
