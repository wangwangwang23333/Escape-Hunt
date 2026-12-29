'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {act, project, valid} = require('../server/sports.cjs');
const {motion} = require('../server/sport-moves.cjs');
const {turn} = require('../server/sport-turn.cjs');
const {capture, validEvents} = require('../server/sport-events.cjs');
const {tracks, portalTo} = require('../public/sport-rules.js');

function race(...entries) {
  const runners = entries.map(([id,pos], i) => ({id,pos,seat:i+1,total:0,stars:0,tripped:false}));
  const g = {stage:'race', round:1, rounds:2, circuit:'wind', track:'twist', current:runners[0].id,
    runners, rows:runners, horse:[], results:[], twistDeck:['ribbon']};
  const api = {
    live:()=>runners, name:r=>'#'+r.id, has:(r,id)=>r.id===id, log(){}, skill(){},
    stars:(r,n)=>{r.stars+=n;}, endTurn(){g.turn=null;}, die:()=>1
  };
  Object.assign(api,motion(g,api));
  function play(action) {
    capture(g,1,1,()=>{
      if (typeof action==='function') return action();
      turn(g,api,null);
      assert.ok(g.prompt.options.some(o=>o.value===action));
      g.prompt=null;
      turn(g,api,action);
    });
    assert.ok(validEvents(g));
    return g.events;
  }
  return {g,api,play,runners};
}

test('只有实际前进过线才抽牌，瞬移、换位、折返和被裁判拦下的整步不抽',()=>{
  const {g,api,play,runners:[a,b]}=race([1,12],[33,9]);
  play(()=>{
    api.warp(a,14);
    api.swap(a,b);
    api.warp(a,16);
    api.move(a,-4);
    api.move(a,19);
    api.move(a,1);
  });
  assert.equal(a.pos,13);
  assert.ok(!g.twist);
  assert.ok(!g.events.some(e=>e.type==='twist'));
  const events=play(()=>{
    api.move(a,3);
    api.move(a,-3);
    api.move(b,-1);
    api.move(b,1);
    api.move(a,1);
  });
  assert.equal(events.filter(e=>e.type==='twist').length,1);
  assert.deepEqual(g.twist,{id:a.id,key:'ribbon'});
  assert.deepEqual([a.pos,a.stars,b.stars],[14,2,0]);
});

test('超车触发连锁时，以最先实际过线的选手为准',()=>{
  const {g,api,play,runners:[a,domino]}=race([1,11],[75,13]);
  const events=play(()=>api.move(a,5));
  assert.deepEqual(events.filter(e=>e.type==='twist').map(e=>e.id),[domino.id]);
  assert.equal(g.twist.id,domino.id);
  assert.deepEqual([a.stars,domino.stars],[0,2]);
});

test('即时事件按过线时的名次、距离和总分结算，连锁移过中线不会再抽',()=>{
  for (const [key,positions,stars] of [
    ['wave',[14,14,11,11],[0,0,0,0]],
    ['spring',[14,13,13,13],[0,0,0,0]],
    ['relay',[14,13,10,10],[0,0,2,2]],
    ['podium',[14,13,10,10],[0,2,2,0]],
    ['confetti',[14,13,10,10],[1,0,0,0]],
    ['ambulance',[14,13,12,12],[0,0,0,0]]
  ]) {
    const {g,api,play,runners}=race([1,13],[22,13],[31,10],[4,10]);
    runners[0].total=runners[3].total=5;
    if (key==='ambulance') runners[1].tripped=runners[2].tripped=true;
    g.twistDeck=[key];
    const batch=play(()=>api.move(runners[0],1));
    assert.deepEqual(runners.map(p=>p.stars),stars,key);
    assert.deepEqual(runners.map(p=>p.pos),positions,key);
    assert.deepEqual(runners.filter(p=>p.tripped).map(p=>p.id),key==='confetti'?[1]:[],key);
    assert.equal(batch.filter(e=>e.type==='twist').length,1);
  }
});

test('持续顺风只给之后的垫底主移动加步数，并列有效，额外移动不加',()=>{
  for (const [other,steps] of [[2,5],[5,7],[8,7]]) {
    const {g,api,play,runners:[legs,starter]}=race([22,4],[1,13],[31,other]);
    g.twistDeck=['tailwind'];
    play(()=>api.move(starter,1));
    assert.equal(g.twist.key,'tailwind');
    play(()=>api.move(legs,1));
    assert.equal(legs.pos,5);
    play('legs');
    assert.equal(legs.pos,5+steps);
  }
});

test('持续事件按出发位置、领先距离和实际掷骰决定后续步数，减至零不倒退',()=>{
  for (const [key,from,other,die,steps] of [
    ['drafting',10,12,1,3], ['drafting',10,13,1,1],
    ['odd',9,6,1,3], ['odd',10,6,1,1],
    ['tiny',9,6,2,5], ['tiny',9,6,3,3],
    ['brakes',9,6,1,0], ['brakes',9,9,4,4],
    ['turbo',19,6,1,1], ['turbo',20,6,1,3]
  ]) {
    const {g,api,play,runners:[runner]}=race([22,from],[31,other]);
    g.twist={key,id:31};
    g.twistDeck=[key];
    api.die=()=>die;
    play('roll');
    assert.equal(runner.pos,from+steps,key);
  }
});

test('好奇宝宝会靠近未抽的奇遇线，抽完后走过这里不会再追',()=>{
  for (const drawn of [true,false]) {
    const {g,api,play,runners:[curious,starter]}=race([84,11],[1,13]);
    if (drawn) play(()=>api.move(starter,2));
    play('roll');
    assert.equal(curious.pos,drawn?12:14);
    assert.equal(g.twist.id,drawn?starter.id:curious.id);
  }
});

test('所有门只在停下时传送，正反向都可用，落地不会立即弹回',()=>{
  const {g,api,play,runners:[a]}=race([1,0]);
  g.track='whirl';
  play(()=>api.move(a,29));
  assert.equal(a.pos,29);
  assert.ok(!g.events.some(e=>e.type==='warp'));
  for (const [pos,effect] of Object.entries(tracks.whirl)) {
    a.pos=+pos-1;
    const events=play(()=>api.move(a,1));
    assert.deepEqual(events.filter(e=>e.type==='warp').map(e=>[e.from,e.to]),[[+pos,portalTo(effect)]]);
    assert.equal(a.pos,portalTo(effect));
  }
});

test('传送不算经过香蕉，出口仍会触发同格技能',()=>{
  const entry=Number(Object.keys(tracks.whirl)[0]), exit=portalTo(tracks.whirl[entry]);
  const {g,api,play,runners:[a]}=race([1,entry-1],[3,entry+1],[2,exit]);
  g.track='whirl';
  const events=play(()=>api.move(a,1));
  assert.deepEqual([a.pos,a.tripped],[exit,true]);
  assert.deepEqual(events.filter(e=>e.type==='trip').map(e=>e.pos),[exit]);
});

function command(room,me,op,fields) {
  act(room,me,{op,...fields});
  room.version++;
  assert.ok(valid(room,room.players),op+' 后可存档');
}

function start(options) {
  const players=new Map([1,2,3].map(seat=>['p'+seat,{seat}]));
  const room={version:1,players,phase:'lobby',game:{}};
  command(room,'host','start',options);
  const g=room.game.sport;
  const ids=[22,2,3,21,12,51,67,60,56,4,77,5];
  g.deck=[...g.deck,...g.market].filter(id=>!ids.includes(id));
  g.market=ids;
  while (g.stage==='draft') command(room,'p'+g.draft[0],'draft',{id:g.market[0]});
  return room;
}

test('暗牌不下发，首位踩线后各端同时看到结果，重连、读档和换场都不会再抽',()=>{
  for (const layout of ['classic','random']) {
    const room=start({rounds:2,circuit:'tour',layout});
    const g=room.game.sport;
    g.twistDeck=['ribbon'];
    for (const [i,id] of [22,2,3].entries()) command(room,'p'+(i+1),'pick',{ids:[id]});
    for (let i=0;i<3 && g.prompt.runner!==22;i++) command(room,'host','auto');
    assert.equal(g.prompt.runner,22);
    const viewers=['host',null,...room.players.keys()];
    for (const me of viewers) {
      const view=project(room,me);
      assert.equal(view.track,'twist');
      assert.ok(!view.twist && !('twistDeck' in view));
      assert.ok(!JSON.stringify(view).includes('ribbon'));
    }
    const line=Number(Object.keys(project(room,null).cells)[0]);
    const legs=g.runners.find(r=>r.id===22);
    legs.pos=line-5;
    command(room,'p1','choose',{value:'legs'});
    assert.equal(legs.pos,line);
    const card={id:22,key:'ribbon'};
    room.game=JSON.parse(JSON.stringify(room.game));
    assert.ok(valid(room,room.players));
    for (const me of viewers) {
      const view=project(room,me);
      assert.deepEqual(view.twist,card);
      assert.equal(view.rows.find(p=>p.seat===1).stars,2);
      assert.deepEqual(view.events.filter(e=>e.type==='twist').map(e=>e.key),['ribbon']);
      assert.ok(!('twistDeck' in view));
    }
    const restored=room.game.sport;
    restored.runners.find(r=>r.id===restored.current).pos=line-1;
    command(room,'host','auto');
    assert.ok(!restored.events.some(e=>e.type==='twist'));
    assert.deepEqual(restored.twist,card);
    for (const r of restored.runners) r.pos=29;
    for (let i=0;i<6 && restored.stage==='race';i++) command(room,'host','auto');
    command(room,'host','next');
    const next=project(room,null);
    assert.equal(next.track,'whirl');
    assert.ok(!next.twist);
    assert.deepEqual(next.results[0].twist,card);
  }
});

test('四场二代赛道预留不同暗牌，非法赛程、重复卡、伪造结果和夹带私牌的动画都无效',()=>{
  for (const circuit of [null,'unknown',['tour']]) assert.throws(()=>start({circuit}),{status:400});
  const room=start({circuit:'wind',rounds:4});
  const g=room.game.sport;
  assert.equal(g.twistDeck.length,2);
  assert.equal(new Set(g.twistDeck).size,2);
  for (const [i,id] of [22,2,3].entries()) command(room,'p'+(i+1),'pick',{ids:[id]});
  const [key,secret]=g.twistDeck;
  for (const corrupt of [
    game=>game.twistDeck.pop(),
    game=>{game.twistDeck=[key,key];},
    game=>{game.twistDeck=['__proto__',secret];},
    game=>{game.twist={id:22,key:secret};},
    game=>{game.twist={id:31,key};},
    game=>{game.events=[{type:'twist',id:22,key:secret}];},
    game=>{game.twist={id:22,key};game.events=[{type:'twist',id:22,key,secret}];}
  ]) {
    const clone=structuredClone(room);
    corrupt(clone.game.sport);
    assert.equal(valid(clone,clone.players),false);
  }
});

test('二代四场巡回逐场重置效果，第二次中场抽新牌，终局仅保留各场已揭晓的牌',()=>{
  const room=start({rounds:4,circuit:'wind',layout:'random'});
  const g=room.game.sport;
  g.twistDeck=['tailwind','ribbon'];
  for (const track of ['twist','whirl','twist','whirl']) {
    if (g.stage==='podium') command(room,'host','next');
    assert.equal(g.track,track);
    assert.ok(!g.twist);
    if (g.round<3) assert.ok(!JSON.stringify(project(room,null)).includes('ribbon'));
    for (let i=0;i<3;i++) command(room,'host','auto');
    if (track==='twist') {
      const line=Number(Object.keys(project(room,null).cells)[0]);
      for (const r of g.runners) r.pos=line-1;
      command(room,'host','auto');
      assert.equal(g.twist.key,g.round===1?'tailwind':'ribbon');
    }
    for (const r of g.runners) r.pos=29;
    for (let i=0;i<6 && g.stage==='race';i++) command(room,'host','auto');
    assert.ok(['podium','final'].includes(g.stage));
  }
  const view=project(room,null);
  assert.equal(view.stage,'final');
  assert.deepEqual(view.results.map(p=>p.twist?.key),['tailwind',undefined,'ribbon',undefined]);
});
