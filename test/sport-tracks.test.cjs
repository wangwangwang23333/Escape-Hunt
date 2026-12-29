'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const {act, project, valid} = require('../server/sports.cjs');
const {motion} = require('../server/sport-moves.cjs');
const {capture, validEvents} = require('../server/sport-events.cjs');
const {createRooms} = require('../server/rooms.cjs');
const {tracks} = require('../public/sport-rules.js');

function start(layout, rounds = 4) {
  const players = new Map([1,2,3].map(seat=>['p'+seat, {seat}]));
  const room = {version:1, players, game:{}, phase:'lobby'};
  act(room,'host',{op:'start',layout,rounds});
  room.version++;
  return room;
}

test('省略赛道设置和旧存档都用经典布局，非法模式不能开赛',()=>{
  for (const layout of [undefined,'classic']) {
    const room = start(layout);
    assert.equal(project(room,'host').layout,'classic');
    if (layout===undefined) {
      delete room.game.sport.layout;
      delete room.game.sport.layouts;
    }
    assert.ok(valid(room,room.players));
    const view = project(room,null);
    assert.equal(view.layout,'classic');
    assert.deepEqual(view.cells,tracks.mild);
  }
  for (const layout of [null,false,'unknown',{},['random']]) {
    assert.throws(()=>start(layout),{status:400});
  }
});

test('随机赛道保留每种地形数量和箭头步数，起终点附近留空且箭头不会互相连锁',()=>{
  for (const rounds of [2,4]) {
    const room = start('random',rounds);
    const {layouts} = room.game.sport;
    assert.equal(layouts.length,rounds);
    assert.equal(new Set(layouts.map(cells=>JSON.stringify(cells))).size,rounds);
    for (const [i,cells] of layouts.entries()) {
      const base = i%2 ? tracks.wild : tracks.mild;
      assert.deepEqual(Object.values(cells).sort(),Object.values(base).sort());
      for (const [pos,effect] of Object.entries(cells)) {
        assert.ok(+pos>=2 && +pos<=28);
        if (typeof effect !== 'number') continue;
        const dest = +pos+effect;
        assert.ok(dest>0 && dest<30);
        assert.notEqual(typeof cells[dest],'number');
      }
    }
  }
});

test('随机赛道从轮抽到四场结算都同步给房主、手机和大屏，只展示当前布局',()=>{
  const room = start('random');
  const {sport} = room.game;
  const saved = structuredClone(sport.layouts);
  // Make the runner pool predictable, leaving the track random.
  const ids = [1,4,22,23,24,31,45,51,53,56,58,80];
  sport.deck = [...sport.market,...sport.deck].filter(id=>!ids.includes(id));
  sport.market = ids;
  const seen = new Set();
  for (;;) {
    assert.ok(room.version<5000,'托管比赛应在有限步内结束');
    assert.ok(valid(room,room.players));
    const {round,phase} = room;
    const g = room.game.sport;
    for (const me of ['host',null,...room.players.keys()]) {
      const view = project(room,me);
      assert.equal(view.layout,'random');
      assert.deepEqual(view.cells,saved[round-1]);
      assert.ok(!('layouts' in view));
    }
    seen.add(round);
    if (phase==='ended') break;
    if (g.stage==='draft') act(room,'p'+g.draft[0],{op:'draft',id:g.market[0]});
    else act(room,'host',{op:g.stage==='podium'?'next':'auto'});
    room.version++;
  }
  assert.deepEqual([...seen],[1,2,3,4]);
});

test('随机赛道的移动和事件校验使用同一张图，空白格不会触发经典地形',()=>{
  const room = start('random');
  const g = room.game.sport;
  const runner = {id:22,seat:1};
  Object.assign(g,{stage:'race',runners:[runner],current:runner.id});
  const api = {live:()=>[runner],has:()=>false,log(){},name:()=>'大长腿',stars(){}};
  const {move} = motion(g,api);
  for (let round=1;round<=g.rounds;round++) {
    g.round=round;
    g.track=round%2?'mild':'wild';
    const cells = g.layouts[round-1];
    for (let pos=1;pos<30;pos++) {
      Object.assign(runner,{pos:0,tripped:false});
      capture(g,room.version,1,()=>move(runner,pos));
      const landing = g.events.find(e=>e.type==='tile');
      assert.equal(landing?.effect,cells[pos]);
      assert.equal(runner.pos,pos+(typeof cells[pos]==='number'?cells[pos]:0));
      assert.ok(validEvents(g));
    }
  }
});

test('拒绝赛道缺失、非法地形和未来场次越界的随机存档',()=>{
  const room = start('random');
  for (const corrupt of [
    layouts=>layouts.pop(),
    layouts=>{layouts[2]={...layouts[0]}},
    layouts=>{layouts[0][Object.keys(layouts[0])[0]]='unknown'},
    layouts=>{layouts.at(-1)[30]='star'}
  ]) {
    const bad = structuredClone(room);
    corrupt(bad.game.sport.layouts);
    assert.equal(valid(bad,bad.players),false);
  }
});

test('撤销开赛后重做，保留抽到的赛道',async t=>{
  const rooms = createRooms();
  t.after(()=>rooms.close());
  function post(path,body,token) {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]);
    req.method = 'POST';
    req.headers = token ? {authorization:'Bearer '+token} : {};
    return new Promise((resolve,reject)=>{
      const res = {writeHead(n){this.status=n},end(text){
        if (this.status!==200) return reject(new Error(text));
        resolve(JSON.parse(text));
      }};
      assert.ok(rooms.handle(req,res,new URL('/api/rooms'+path,'http://local')));
    });
  }
  const {code,token,state} = await post('',{gameId:'sports'});
  let version = state.version;
  async function run(type,fields) {
    const result = await post('/'+code+'/action',{type,...fields,expectedVersion:version},token);
    version = result.state.version;
    return result.state;
  }
  await run('fillBots');
  const original = await run('sport',{op:'start',layout:'random'});
  assert.equal((await run('undo')).phase,'lobby');
  const restored = await run('redo');
  assert.equal(restored.sport.layout,'random');
  assert.deepEqual(restored.sport.cells,original.sport.cells);
});
