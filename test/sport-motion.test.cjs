'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {steps, openingFrame, createSportPlayback} = require('../public/sport-motion.js');
const {sportsView} = require('../public/sports.js');

function snapshot(version, stage='race', events=[{type:'roll',id:4,value:5}]) {
  return {version,code:'1010',me:'a',round:1,rounds:4,
    players:[{id:'a',seat:1,name:'小虎'},{id:'b',seat:2,name:'鸭梨'}],
    sport:{stage,events,eventVersion:version,track:'mild',log:[],
      current:1,active:4,responding:4,runners:[{id:4,pos:4,seat:1},{id:22,pos:7,seat:2}],
      rows:[{seat:1,total:0},{seat:2,total:0}],
      self:{powers:[],prompt:{title:'飞艇 · 主移动',options:[{value:'roll',label:'掷骰'}],auto:'roll'}}}};
}
function setup(initial,enabled=true){
  let state=initial;
  const commits=[],shown=[],finish=[];
  const controller=createSportPlayback({
    read:()=>state,enabled:()=>enabled,
    present:(before,after,signal)=>new Promise(resolve=>{
      shown.push([before.version,after.version]);
      finish.push(resolve);
      signal.addEventListener('abort',resolve,{once:true});
    }),
    commit:s=>{state=s;commits.push(s.version)}
  });
  return {controller,commits,shown,finish,read:()=>state};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('跨两次弯道与反向移动都经过每一格',()=>{
  assert.deepEqual(steps(6,17),[7,8,9,10,11,12,13,14,15,16,17]);
  assert.deepEqual(steps(18,14),[17,16,15,14]);
  assert.deepEqual(steps(1,0),[0]);
  assert.deepEqual(steps(4,4),[]);
  assert.equal(steps(0,30).length,30);
});

test('同一版本 HTTP 与订阅只播一次，重复点数也按版本播放，整批结束才发布领奖台',async()=>{
  const {controller,commits,shown,finish}=setup(snapshot(1));
  controller.push(snapshot(2));
  controller.push(snapshot(2));
  controller.push(snapshot(3,'podium'));
  controller.push(snapshot(2));
  assert.equal(controller.active,true);
  assert.deepEqual(shown,[[1,2]]);
  finish[0]();
  await tick();
  assert.deepEqual(commits,[]);
  assert.deepEqual(shown,[[1,2],[2,3]]);
  finish[1]();
  await tick();
  assert.deepEqual(commits,[3]);
  assert.equal(controller.active,false);
});

test('初次进入、跳版本、换人、撤销、无事件和减少动态效果时直接显示快照',()=>{
  const list=[
    [null,snapshot(2)],
    [snapshot(1),snapshot(3)],
    [snapshot(1),{...snapshot(2),me:'b'}],
    [snapshot(1),{...snapshot(2),round:2}],
    [snapshot(1),snapshot(2,'race',[])],
    [snapshot(1),snapshot(2),false]
  ];
  const undone=snapshot(2);
  undone.sport.eventVersion=1;
  list.push([snapshot(1),undone]);
  for(const [from,to,enabled] of list){
    const {controller,shown,read}=setup(from,enabled);
    controller.push(to);
    assert.equal(read(),to);
    assert.deepEqual(shown,[]);
    assert.equal(controller.active,false);
  }
});

test('减少动态效果时仍有一次声音提示，同版本和跳版本不补播',()=>{
  let state=snapshot(1);
  const sounded=[];
  const playback=createSportPlayback({
    read:()=>state,enabled:()=>false,commit:s=>{state=s},instant:s=>sounded.push(s.version)
  });
  playback.push(snapshot(2));
  playback.push(snapshot(2));
  playback.push(snapshot(4));
  assert.deepEqual(sounded,[2]);
});

test('跳过、退出和重置时，旧动画不会覆盖最新状态',async()=>{
  for(const mode of ['skip','cancel','lobby']){
    const {controller,commits}=setup(snapshot(1));
    controller.push(snapshot(2));
    controller.push(snapshot(3));
    if(mode==='lobby')controller.push({...snapshot(4),sport:undefined});
    else controller[mode]();
    await tick();
    assert.equal(controller.active,false);
    assert.deepEqual(commits,({skip:[3],cancel:[],lobby:[4]})[mode]);
  }
});

test('没有开场技能也逐位亮相，双路送达、跳过和重连都不会重播',async()=>{
  const {controller,shown,commits,finish}=setup(snapshot(10,'pick',[]));
  const race=snapshot(11,'race',[]);
  controller.push(race);
  controller.push(race);
  assert.deepEqual(shown,[[10,11]]);
  assert.equal(controller.active,true);
  assert.equal(controller.lineup,race);
  finish[0]();
  await tick();
  assert.deepEqual(commits,[11]);
  controller.push(race);
  controller.push({...snapshot(12,'pick',[]),round:2});
  controller.push({...snapshot(13,'race',[]),round:2});
  controller.push({...snapshot(14),round:2});
  controller.skip();
  await tick();
  assert.deepEqual(shown,[[10,11],[12,13]]);
  assert.equal(commits.at(-1),14);
  assert.equal(controller.lineup,undefined);
});

test('亮牌从起点开始，手机和投屏在动画中暂不出现下一个选择',()=>{
  const start=snapshot(1,'pick'),next=snapshot(2);
  start.sport.runners=[];
  start.sport.sprint=true;
  start.sport.hog=4;
  delete start.sport.self.prompt;
  const frame=openingFrame(start,next);
  assert.deepEqual(frame.sport.runners.map(p=>p.pos),[0,0]);
  assert.equal(frame.sport.sprint,false);
  assert.equal(frame.sport.hog,null);
  assert.deepEqual(next.sport.runners.map(p=>p.pos),[4,7]);
  for(const phone of [false,true]){
    const html=sportsView(frame,!phone,phone,{presenting:true});
    assert.match(html,/data-act="sportSkip"/);
    assert.doesNotMatch(html,/data-act="sportChoose"/);
    assert.match(html,/data-runner="4"/);
  }
  assert.match(sportsView(next,false,true),/data-act="sportChoose"/);
});

test('运动会动画中手机、房主和投屏仍可查看全员技能，不能提前出手',()=>{
  for(const stage of ['pick','race']){
    const frame=openingFrame(snapshot(1,stage),snapshot(2));
    for(const [host,phone] of [[true,false],[false,false],[false,true]]){
      const html=sportsView(frame,host,phone,{presenting:true});
      const button=html.match(/<button[^>]*data-act="sportLineup"[^>]*>/)?.[0];
      assert.ok(button);
      assert.doesNotMatch(button,/disabled/);
      assert.doesNotMatch(html,/data-act="sportChoose"/);
      if(host)assert.match(html,/data-act="sportAuto"[^>]*disabled/);
    }
  }
});

test('真人和三名人机连续行动时，慢端依次播放所有回合，重复投递不抢进度',async()=>{
  const {controller,commits,shown,finish}=setup(snapshot(1));
  for(let i=2;i<=5;i++){
    controller.push(snapshot(i));
    controller.push(snapshot(i));
  }
  for(let i=0;i<4;i++){
    assert.equal(controller.active,true);
    assert.deepEqual(commits,[]);
    assert.deepEqual(shown[i],[i+1,i+2]);
    finish[i]();
    await tick();
  }
  assert.deepEqual(commits,[5]);
  assert.equal(controller.active,false);
});

test('房主暂停和恢复场间倒计时不打断大屏冲线',async()=>{
  const {controller,commits,shown,finish}=setup(snapshot(10));
  const result=snapshot(11,'podium',[{type:'finish',id:4,rank:2}]);
  controller.push(result);
  controller.push({...result,version:12,remaining:10000});
  controller.push({...result,version:13,remaining:null,deadline:30000});
  assert.deepEqual(shown,[[10,11]]);
  assert.deepEqual(commits,[]);
  finish[0]();
  await tick();
  assert.deepEqual(commits,[13]);
});

test('房主切后台、减少动态效果或手动跳过，仍给其他设备留出每步的播放时间',()=>{
  for(const animate of [true,false]){
    let state=snapshot(1),now=1000;
    const p=createSportPlayback({read:()=>state,now:()=>now,enabled:()=>animate,commit:s=>{state=s},
      present:(_,__,signal)=>new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}))});
    const roll=snapshot(2,'race',[{type:'roll',id:4,value:4},{type:'move',id:4,from:4,to:8}]);
    p.push(roll);
    assert.equal(p.delay,2135);
    now+=500;
    p.skip();
    p.push(roll);
    assert.equal(p.delay,1635);
    p.push(snapshot(3,'race',[]));
    assert.equal(p.delay,1635);
    now+=1700;
    assert.equal(p.delay,0);
    p.push(snapshot(4));
    p.cancel();
    assert.equal(p.delay,0);
  }
});

test('亮相时间只在全人机局随倍速缩短，事件牌和传送门在 4 倍速仍能看清',()=>{
  const {playbackMs}=require('../public/sport-timing.js');
  const {sport}=snapshot(1,'race',[]);
  sport.eventSpeed=4;
  const full=playbackMs(sport,true,false);
  assert.ok(full>=3750);
  assert.equal(playbackMs(sport,true,true),Math.ceil(full/4));
  sport.events=[{type:'twist'},{type:'tile',effect:'portal:4'}];
  assert.equal(playbackMs(sport),1500+640);
});
