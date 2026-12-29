'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {act, project, valid} = require('../server/sports.cjs');
const {capture, emit} = require('../server/sport-events.cjs');

function table(ids, reserve = []) {
  const players = new Map(ids.map((_,i) => ['p'+(i+1), {seat:i+1}]));
  const room = {version:1,players,game:{},phase:'lobby'};
  const read = me => project(room,me);
  function play(me, op, data) {
    act(room,me,{op,...data});
    room.version++;
    assert.ok(valid(room,players));
    const {events,eventVersion} = read(null);
    assert.equal(eventVersion,room.version);
    for (const viewer of ['host', ...players.keys()]) assert.deepEqual(read(viewer).events,events);
    return events;
  }
  play('host','start');
  const g = room.game.sport;
  const rest = [...g.market,...g.deck].filter(n => !ids.includes(n) && !reserve.includes(n));
  g.market = [...ids,...rest.splice(0,g.market.length-ids.length)];
  g.deck = [...reserve,...rest];
  while (g.stage === 'draft') play('p'+g.draft[0], 'draft', {id:g.market[0]});
  for (const [i,id] of ids.entries()) {
    const events = play('p'+(i+1), 'pick', {ids:[id]});
    if (i < ids.length-1) assert.deepEqual(events,[]);
  }
  const choose = (value, speed) => play('p'+read().current, 'choose', {value,speed});
  const at = id => g.runners.find(r => r.id === id);
  function reach(id) {
    for (let i=0; g.prompt.runner!==id && i<ids.length; i++) play('host','auto');
    assert.equal(g.prompt.runner,id);
  }
  return {room,g,at,read,play,choose,reach};
}

test('开赛时记录抢跑、铜星与坐骑，玩家选择及托管操作各有自己的版本与速度',()=>{
  const {g,room,read,play,choose} = table([56,31,44]);
  assert.deepEqual(read().events.filter(e=>e.id===56),[{type:'warp',id:56,from:0,to:10}]);
  assert.deepEqual(read().events.filter(e=>e.id===31),[{type:'stars',id:31,pos:0,amount:4}]);
  assert.equal(read().events.find(e=>e.id===44)?.type,'skill');
  for (const speed of [2,4,8,'4',null]) {
    play('host','auto',{speed});
    assert.equal(read().eventSpeed,[2,4].includes(speed)?speed:1);
  }
  const last = structuredClone(g);
  assert.throws(()=>choose('invalid'),{status:400});
  assert.deepEqual(g,last);
  choose('roll',4);
  assert.equal(read().eventSpeed,1);
  const version = room.version;
  room.version++;
  assert.equal(read().eventVersion,version);
  delete g.events;
  delete g.eventSpeed;
  delete g.eventVersion;
  assert.ok(valid(room,room.players));
  assert.deepEqual([read().events,read().eventVersion,read().eventSpeed],[[],0,1]);
});

test('真实经过有反应才分段，绊倒后仍走完当前步，退格按相反方向记录',()=>{
  const {at,choose,reach,play} = table([22,3,21]);
  reach(22);
  at(22).pos=7;
  at(3).pos=9;
  at(21).pos=10;
  const events=choose('legs');
  assert.deepEqual(events.map(e=>e.type),['skill','move','skill','trip','move','tile','move']);
  assert.deepEqual(events.filter(e=>e.type==='move').map(e=>[e.from,e.to]),[[7,9],[9,12],[12,11]]);
  assert.deepEqual(events[3],{type:'trip',id:22,pos:9});
  assert.deepEqual(events[5],{type:'tile',id:22,pos:12,effect:-1});
  assert.equal(at(22).pos,11);
  const rest = [play('host','auto'),play('host','auto')].flat();
  assert.deepEqual(rest.filter(e=>e.type==='stand' && e.id===22),[{type:'stand',id:22,pos:11,skipped:true}]);
});

test('六骰逐颗记录，重掷是新的操作，不回放上一批骰子',()=>{
  const six=table([53,68,2]);
  six.reach(53);
  for (const r of six.g.runners) r.pos=0;
  const events=six.choose('roll');
  assert.deepEqual(events.filter(e=>e.type==='roll'),Array(6).fill({type:'roll',id:53,value:1}));
  const again=table([24,68,2]);
  again.reach(24);
  for (const r of again.g.runners) r.pos=0;
  for(const choice of ['roll','again','again']) {
    const batch=again.choose(choice);
    assert.deepEqual(batch.filter(e=>e.type==='roll'),[{type:'roll',id:24,value:1}]);
  }
});

test('换位与交接控制权均指定另一位选手，决斗两人各掷自己的骰子',()=>{
  const duel=table([22,10,68]);
  duel.reach(22);
  duel.at(22).pos=0;
  duel.at(10).pos=5;
  duel.at(68).pos=6;
  assert.deepEqual(duel.choose('legs').filter(e=>e.type==='roll'),
    [{type:'roll',id:10,value:1},{type:'roll',id:22,value:1}]);
  const swap=table([12,3,2]);
  swap.reach(12);
  swap.at(12).pos=3;
  swap.at(3).pos=8;
  swap.at(2).pos=0;
  assert.deepEqual(swap.choose('swap:3').filter(e=>e.type==='swap'),
    [{type:'swap',id:12,other:3,from:3,to:8}]);
  const owner=table([69,68,2]);
  owner.reach(69);
  for (const p of owner.g.runners) p.pos=0;
  owner.choose('roll');
  assert.deepEqual(owner.choose('2').find(e=>e.type==='control'),{type:'control',id:69,other:2});
});

test('秘密继承、预言与暗设骰点不进入动画，亚军产生后停止播放剩余动作',()=>{
  const eggs=table([11,2,3],[22,46,51]);
  assert.deepEqual(eggs.read().events,[]);
  assert.deepEqual(eggs.choose('22'),[]);
  const prophet=table([25,2,3]);
  prophet.reach(25);
  const lock=prophet.choose('25');
  assert.deepEqual(lock,[{type:'skill',id:25,text:'已锁定冠军预言'}]);
  prophet.at(25).pos=29;
  assert.deepEqual(prophet.choose('roll').filter(e=>e.type==='finish').map(e=>[e.id,e.rank]),[[25,1],[25,2]]);
  const leopard=table([39,2,3]);
  leopard.reach(39);
  assert.deepEqual(leopard.choose('5'),[]);
  assert.deepEqual(leopard.choose('5'),[{type:'skill',id:39,text:'猜点结束'}]);
  const caught=table([22,68,30,2]);
  caught.reach(22);
  caught.at(22).pos=5;
  caught.at(68).pos=6;
  caught.at(30).pos=29;
  Object.assign(caught.at(2),{rank:1,pos:30});
  const finish=caught.choose('roll');
  assert.deepEqual(finish.at(-1),{type:'finish',id:30,pos:30,rank:2});
  assert.ok(!finish.some(e=>e.type==='move' && e.id===22));
  assert.equal(caught.g.stage,'podium');
});

test('无效和过长动画不会变成公开事件或进入存档',()=>{
  const {g,room}=table([22,2,3]);
  const r=g.runners[0];
  capture(g,room.version,1,()=>{
    for(let i=0;i<1000;i++) emit(g,'roll',r,{value:1});
  });
  assert.deepEqual(g.events,[]);
  for (const event of [{type:'roll',id:r.id,value:7},{type:'move',id:r.id,from:3,to:31},
    {type:'skill',id:r.id,text:'正常动作',prediction:22},{type:'out',id:999,pos:2}]) {
    g.events=[event];
    assert.equal(valid(room,room.players),false);
  }
});

test('冲线被截胡只播淘汰，加赛到达终点按实际先后各播一次奖牌',()=>{
  const {g,at,reach,choose} = table([22,42,68]);
  reach(22);
  at(22).pos=25;
  const intercepted=choose('legs');
  assert.deepEqual(intercepted.filter(e=>e.type==='finish' || e.type==='out'),
    [{type:'out',id:22,pos:30}]);
  g.sprint=true;
  g.turn=null;
  for (const rank of [1,2]) {
    const id=g.current;
    at(id).pos=29;
    const batch=choose('roll');
    assert.equal(batch[0].type,'roll');
    assert.deepEqual(batch.slice(1),[{type:'move',id,from:29,to:30},{type:'finish',id,pos:30,rank}]);
  }
  assert.equal(g.stage,'podium');
});
