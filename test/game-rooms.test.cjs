'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const {EventEmitter} = require('node:events');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {createRooms} = require('../server/rooms.cjs');
const {createStorage} = require('../server/persistence.cjs');
const {defaultForestRules} = require('../public/forest-rules.js');
const autoForestRules = {...defaultForestRules, autoHunt:true};

// Exercise multiple rooms through the same router, including the SSE projection.
function fixture(t, disk = false) {
  const dir = disk && mkdtempSync(join(tmpdir(), 'floor-games-'));
  let storage, rooms;
  function open() {
    if (dir) storage = createStorage(dir);
    rooms = createRooms({storage});
  }
  function close() { rooms.close(); storage?.close(); }
  open();
  t.after(() => { close(); if (dir) rmSync(dir, {recursive:true, force:true}); });
  function request(path, body, token, status = 200) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.method = body ? 'POST' : 'GET';
    req.headers = token ? {authorization:'Bearer ' + token} : {};
    return new Promise((resolve,reject) => {
      const res = new EventEmitter(), frames = [];
      Object.defineProperty(frames, 'views', {value:[]});
      Object.defineProperty(frames, 'close', {value:() => res.end()});
      res.writeHead = n => { res.status = n; };
      res.write = chunk => {
        if (chunk.startsWith('data: ')) frames.push(JSON.parse(chunk.slice(6)));
        if (chunk.startsWith(':starView ')) frames.views.push(JSON.parse(chunk.slice(10)));
        resolve(frames);
      };
      res.end = chunk => {
        res.emit('close');
        if (!chunk) return;
        try {
          const data = JSON.parse(chunk);
          assert.equal(res.status, status, data.error || body?.type || path);
          resolve(data);
        } catch (err) { reject(err); }
      };
      assert.ok(rooms.handle(req, res, new URL('/api/rooms' + path, 'http://local')));
    });
  }
  async function create(options) {
    const {code, token:host, state} = await request('', options);
    const call = (path, ...args) => request('/' + code + path, ...args);
    const read = (token, status) => call('', null, token, status);
    const act = async (token, type, fields = {}, status) =>
      (await call('/action', {type, ...fields}, token, status)).state;
    const run = async (type, fields, status) =>
      act(host, type, {expectedVersion:(await read(host)).version, ...fields}, status);
    const star = async (token, op, fields, status) =>
      act(token, 'star', {expectedVersion:(await read(token)).version, op, ...fields}, status);
    return {code, host, state, read, call, act, run, star};
  }
  return {request, create, checkpoint:()=>rooms.checkpoint(), restart(edit) { close(); edit?.(dir); open(); }};
}

test('同一服务按房号识别游戏，旧客户端默认禁闭逃杀，加入和推送都使用房主选定的游戏', async t => {
  const {create, request} = fixture(t);
  for (const gameId of ['unknown', '', null, false, ['starwar'], {}, '__proto__']) {
    await request('', {gameId}, null, 400);
  }
  const original = await create({});
  const star = await create({gameId:'starwar'});
  assert.equal(original.state.gameId, 'escape-hunt');
  assert.equal(original.state.capacity, 10);
  assert.equal(star.state.gameId, 'starwar');
  assert.equal(star.state.capacity, 9);
  assert.equal(star.state.plaza, undefined);
  assert.notEqual(original.code, star.code);
  await star.read(original.host, 401);
  const frames = await star.call('/events');
  const player = await star.call('/join', {name:'甲', seat:9, gameId:'escape-hunt'});
  assert.equal(player.state.gameId, 'starwar');
  for (const field of ['sheet','private','guided','durations','rounds','flags','order','checks']) {
    assert.ok(!Object.hasOwn(player.state, field), field);
  }
  await star.act(player.token, 'avatar', {avatar:'toon-3'});
  await star.act(player.token, 'ready', {ready:true});
  assert.ok(frames.length >= 4 && frames.every(s => s.gameId === 'starwar' && s.me === null && !s.private));
  assert.equal(frames.at(-1).players[0].ready, true);
  assert.equal(frames.at(-1).players[0].avatar, 'toon-3');
  await original.run('star', {op:'start'}, 409);
  await original.run('starBot', {}, 409);
  const demo = await original.run('demo', {guided:true});
  assert.equal(demo.gameId, 'escape-hunt');
  assert.equal(demo.demo, true);
  assert.equal((await original.run('reset')).gameId, 'escape-hunt');
  assert.equal((await star.read()).phase, 'lobby');
});

test('森林之战支持 14 号入座、换座和回座，满 14 人后拒绝新成员', async t => {
  const {create} = fixture(t);
  const {state, call, run, act, read} = await create({gameId:'forest'});
  assert.equal(state.capacity, 10);
  await call('/join', {name:'甲', seat:11}, null, 400);
  assert.equal((await run('capacity', {capacity:14})).capacity, 14);
  await run('capacity', {capacity:15}, 400);
  await call('/join', {name:'甲', seat:15}, null, 400);
  const {token} = await call('/join', {name:'甲', seat:14});
  await act(token, 'seat', {seat:15}, 400);
  await act(token, 'seat', {seat:13});
  const moved = await act(token, 'seat', {seat:14});
  assert.equal(moved.players[0].seat, 14);
  for (let n=1; n<14; n++) await call('/join', {name:'玩家'+n});
  assert.equal((await read()).players.length, 14);
  await call('/join', {name:'满员'}, null, 409);
  await call('/recover', {seat:15, request:true}, null, 400);
  const back = await call('/recover', {seat:14, code:moved.recoveryCode});
  assert.equal(back.state.me, moved.me);
  await read(token, 401);
});

test('森林之战复用座位和语音设置，拒绝其他游戏的对局指令和存档', async t => {
  const {create, restart} = fixture(t, true);
  const {host, read, call, act, run} = await create({gameId:'forest'});
  const screen = await call('/events');
  await run('capacity', {capacity:14});
  const {token} = await call('/join', {name:'甲', seat:14});
  await act(token, 'avatar', {avatar:'toon-3'});
  await act(token, 'ready', {ready:true});
  await run('settings', {capacity:5,prefs:{plaza:true}},400);
  const saved = await run('settings', {capacity:6, prefs:{plaza:true}});
  assert.equal(screen.at(-1).plaza, true);
  assert.equal(screen.at(-1).players[0].ready, true);
  assert.ok(screen.every(s => s.gameId === 'forest' && s.phase === 'lobby' && !s.recoveryCode));
  for (const type of ['start','demo','star','sport','reset']) {
    await run(type, {op:'start'}, 409);
  }
  await run('settings', {capacity:6, prefs:{plaza:true, sport:{}}}, 400);
  assert.deepEqual(await read(host), saved);
  restart(dir => {
    const storage = createStorage(dir);
    try {
      const [room] = storage.load();
      for (const change of [
        {phase:'ended'}, {round:1, rounds:1}, {rounds:2}, {deadline:Date.now()}, {remaining:1000},
        {game:{star:{}}}, {game:{sport:{}}}, {game:{botIntel:new Map()}}
      ]) assert.throws(() => storage.save({...room,...change}), {code:'FLOOR_STORAGE'});
    } finally { storage.close(); }
  });
  const player = await read(token);
  assert.deepEqual([player.gameId,player.capacity,player.plaza], ['forest',6,true]);
  assert.deepEqual([player.players[0].seat,player.players[0].avatar], [1,'toon-3']);
  assert.equal((await run('undo')).capacity, 14);
  assert.equal((await read(token)).players[0].seat, 14);
  assert.equal((await run('redo')).plaza, true);
  assert.equal((await read(token)).players[0].seat, 1);
});

test('星际之战拒绝禁闭逃杀指令、旧版演示、职业设置和越界座号', async t => {
  const {create} = fixture(t);
  const {call, run, act, host, read} = await create({gameId:'starwar'});
  await run('star', {op:'start'}, 409);
  await run('demo', {guided:true}, 409);
  await run('capacity', {capacity:10}, 400);
  await call('/join', {name:'甲', seat:10}, null, 400);
  await run('capacity', {capacity:1});
  const {token} = await call('/join', {name:'甲', seat:9});
  await call('/join', {name:'乙'}, null, 409);
  await act(token, 'seat', {seat:10}, 400);
  await call('/recover', {seat:10, request:true}, null, 400);
  await act(token, 'seat', {seat:7});
  const before = await run('capacity', {capacity:9});
  for (const type of ['start','demo','botAct','advance','publish','reset']) {
    await run(type, {gameId:'escape-hunt', guided:true, rounds:6}, 409);
  }
  for (const type of ['sheet','initiative','save','done','roll']) await act(token, type, {}, 409);
  for (const prefs of [null, {}, {plaza:1}, {plaza:true, guided:true}]) {
    await run('settings', {capacity:4, prefs}, 400);
  }
  await act(token, 'settings', {capacity:3, prefs:{plaza:true}}, 403);
  assert.deepEqual(await read(host), before);
  assert.equal((await act(token, 'leave')).players.length, 0);
});

test('密码房共用大屏授权、回座和重启恢复，撤销与重做只影响当前大厅设置', async t => {
  const {create, restart} = fixture(t, true);
  const {call, run, read, host} = await create({gameId:'starwar'});
  const player = await call('/join', {name:'甲', seat:8});
  const password = '一起来玩';
  const saved = await run('settings', {capacity:4, prefs:{plaza:true}, password});
  assert.deepEqual(saved.prefs, {plaza:true});
  await read(null, 401);
  const screen = await call('/access', {purpose:'screen', password});
  const view = await read(screen.token);
  assert.equal(view.gameId, 'starwar');
  assert.equal(view.plaza, true);
  assert.equal(view.prefs, undefined);
  restart();
  assert.equal((await read(player.token)).gameId, 'starwar');
  const undone = await run('undo');
  assert.equal(undone.gameId, 'starwar');
  assert.equal(undone.capacity, 9);
  assert.equal(undone.plaza, undefined);
  assert.ok(undone.passwordRequired);
  restart();
  const restored = await run('redo');
  assert.equal(restored.gameId, 'starwar');
  assert.equal(restored.capacity, 4);
  assert.equal(restored.plaza, true);
  const grant = await call('/access', {purpose:'seat', password});
  const back = await call('/recover', {seat:8, code:player.state.recoveryCode}, grant.token);
  assert.equal(back.state.gameId, 'starwar');
  assert.equal(back.state.me, player.state.me);
  await read(player.token, 401);
  assert.equal((await read(host)).gameId, 'starwar');
  assert.equal((await run('remove', {id:back.state.me})).players.length, 0);
});

test('存档拒绝未知游戏、跨游戏撤销记录和其他游戏的对局阶段', async t => {
  const {create, restart} = fixture(t, true);
  const {read, run} = await create({gameId:'starwar'});
  await run('settings', {capacity:4, prefs:{plaza:false}});
  restart(dir => {
    const storage = createStorage(dir);
    try {
      const [room] = storage.load();
      const [step] = room.undo;
      for (const change of [
        {gameId:'unknown'}, {phase:'talk'}, {prefs:{plaza:true, jobs:[]}},
        {undo:[{...step, gameId:'escape-hunt'}]},
        {redo:[{...step, flow:{...step.flow, phase:'turn'}}]}
      ]) {
        assert.throws(() => storage.save({...room, ...change}), {code:'FLOOR_STORAGE'});
      }
    } finally { storage.close(); }
  });
  assert.equal((await read()).gameId, 'starwar');
  assert.equal((await run('undo')).capacity, 9);
});

test('胡闹运动会只接收本桌指令，2 至 6 人入座，人机不占用真人凭据', async t => {
  const {create, restart} = fixture(t, true);
  const {state, host, read, call, run, act} = await create({gameId:'sports'});
  assert.equal(state.capacity, 6);
  for (const gameId of ['escape-hunt','starwar']) {
    const other = await create({gameId});
    await other.run('sport', {op:'start'}, 409);
    await act(other.host, 'sport', {op:'start', expectedVersion:state.version}, 401);
  }
  for (const type of ['start','demo','star','starBot','starNote','advance','sheet','publish']) {
    await run(type, {op:'start'}, 409);
  }
  for (const capacity of [1,2.5,7]) await run('capacity', {capacity}, 400);
  await run('settings', {capacity:2, prefs:{plaza:false, star:{}}}, 400);
  await call('/join', {name:'甲', seat:7}, null, 400);
  await run('capacity', {capacity:2});
  const bot = (await run('addBot', {seat:6})).players[0];
  assert.equal(bot.bot, true);
  await call('/recover', {seat:6, request:true}, null, 403);
  await run('sport', {op:'start'}, 409);
  assert.deepEqual((await run('remove', {id:bot.id})).players, []);
  assert.deepEqual((await run('undo')).players, [bot]);
  restart();
  assert.deepEqual((await run('redo')).players, []);
  const {token} = await call('/join', {name:'甲', seat:6});
  await act(token, 'fillBots', {expectedVersion:(await read()).version}, 403);
  const full = await run('fillBots');
  assert.deepEqual(full.players.map(p => p.seat), [1,6]);
  await call('/join', {name:'乙'}, null, 409);
  await run('addBot', {}, 409);
  await act(token, 'sport', {op:'start', expectedVersion:full.version}, 403);
  await act(host, 'sport', {op:'start'}, 409);
  const mixed = await run('sport', {op:'start'});
  assert.equal(mixed.phase, 'sports');
  await act(token, 'sport', {op:'auto', expectedVersion:mixed.version}, 403);
  await act(token, 'reset', {expectedVersion:mixed.version}, 403);
  await run('reset', {expectedVersion:full.version}, 409);
  await run('sport', {op:'auto'});
  assert.deepEqual((await run('reset')).players.map(p => p.seat), [6]);
  assert.equal((await run('undo')).players.length, 2);
  restart();
  assert.equal((await run('redo')).phase, 'lobby');
  assert.equal((await read(token)).me, full.players[1].id);
});

test('胡闹运动会支持空房补满 2 至 6 人，重启后仍可代行，存档隔离游戏与人机席位', async t => {
  const {create, restart} = fixture(t, true);
  for (let capacity = 2; capacity <= 6; capacity++) {
    const {call, read, run, code} = await create({gameId:'sports'});
    await run('capacity', {capacity});
    const full = await run('fillBots');
    assert.equal(full.players.length, capacity);
    assert.ok(full.players.every(p => p.bot && p.ready));
    const start = await run('sport', {op:'start'});
    assert.equal(start.sport.stage, 'draft');
    assert.equal(start.sport.market.length, capacity * 4);
    await call('/recover', {seat:1, request:true}, null, 403);
    restart(dir => {
      const db = createStorage(dir);
      try {
        const room = db.load().find(r => r.code === code);
        const [step] = room.undo;
        for (const patch of [
          {capacity:1}, {capacity:7}, {phase:'starwar'}, {gameId:'starwar'},
          {game:{...room.game, star:{}}}, {game:{sport:{stage:'invalid'}}},
          {examples:room.examples.slice(0,1)}, {keys:new Map([...room.keys, ['0'.repeat(64), room.examples[0].id]])},
          {undo:[{...step, type:'star'}]}, {redo:[{...step, flow:{...step.flow, game:room.game}}]}
        ]) assert.throws(() => db.save({...room,...patch}), {code:'FLOOR_STORAGE'});
      } finally { db.close(); }
    });
    assert.deepEqual((await read()).sport.market, start.sport.market);
    assert.equal((await run('sport', {op:'auto'})).version, start.version+1);
  }
});

test('胡闹运动会两人轮抽和暗选各用自己的手牌，同场可并发，撤销、重做和重启拒绝旧提交', async t => {
  const {create, restart} = fixture(t, true);
  const {host, call, read, act, run} = await create({gameId:'sports'});
  const a = await call('/join', {name:'甲', seat:2});
  const b = await call('/join', {name:'乙', seat:6});
  const screen = await call('/events');
  const owner = await call('/events', null, host);
  const phone = await call('/events', null, a.token);
  const lobby = await run('settings', {capacity:2, prefs:{plaza:true}});
  assert.equal(lobby.plaza, true);
  let state = await run('sport', {op:'start', pool:'first'});
  assert.deepEqual([state.rounds,state.phase,state.sport.pool], [4,'sports','first']);
  assert.equal(state.plaza, undefined);
  await run('extend', {}, 409);
  await call('/join', {name:'丙'}, null, 409);
  await act(a.token, 'leave', {}, 409);
  for (let i = 0; i < 16; i++) {
    assert.equal(state.sport.stage, 'draft');
    const token = state.sport.current === 2 ? a.token : b.token;
    const {version, sport:{market}} = state;
    const pick = {op:'draft', id:market[0], expectedVersion:version};
    await act(token, 'sport', pick);
    await act(token, 'sport', pick, 409);
    state = await read(host);
  }
  assert.equal(state.sport.stage, 'pick');
  const teamA = phone.at(-1).sport.self.team;
  const teamB = (await read(b.token)).sport.self.team;
  assert.equal(teamA.length, 8);
  assert.equal(teamB.length, 8);
  assert.equal(new Set([...teamA, ...teamB]).size, 16);
  const submit = (token, team, expectedVersion, status) =>
    act(token, 'sport', {op:'pick', ids:team.slice(0,2), expectedVersion}, status);
  await submit(host, teamA, state.version, 403);
  await submit(a.token, teamB, state.version, 400);
  await submit(a.token, teamA, state.version-1, 409);
  const partial = await submit(a.token, teamA, state.version);
  assert.deepEqual(screen.at(-1).sport.ready, [2]);
  assert.deepEqual(phone.at(-1).sport.self.picked, teamA.slice(0,2));
  assert.deepEqual((await read(b.token)).sport.self.picked, []);
  assert.deepEqual(screen.at(-1).sport, owner.at(-1).sport);
  for (const view of [...screen, ...owner]) {
    assert.ok(!view.recoveryCode && !view.sport?.self && !view.sport?.teams && !view.sport?.picks);
  }
  await submit(a.token, teamA, state.version, 409);
  await run('sport', {op:'auto', expectedVersion:state.version}, 409);
  const revealed = await submit(b.token, teamB, state.version);
  assert.equal(revealed.sport.stage, 'race');
  const undo = await run('undo');
  assert.deepEqual(undo.sport.ready, [2]);
  await submit(b.token, teamB, partial.version, 409);
  const before = await run('undo');
  assert.deepEqual(before.sport.ready, []);
  const restored = await run('redo');
  assert.deepEqual(restored.sport.ready, [2]);
  await submit(b.token, teamB, before.version, 409);
  const reopened = await run('undo');
  await submit(a.token, teamA, reopened.version);
  restart();
  await submit(b.token, teamB, reopened.version, 409);
  const back = await call('/recover', {seat:6, code:b.state.recoveryCode});
  await read(b.token, 401);
  assert.deepEqual(back.state.sport.self.team, teamB);
  const race = await submit(back.token, teamB, back.state.version);
  assert.equal(race.sport.stage, 'race');
  restart();
  assert.deepEqual((await read()).sport, (await read(host)).sport);
  assert.equal((await run('reset')).plaza, true);
  assert.equal((await run('undo')).plaza, undefined);
  assert.equal((await run('redo')).sport, undefined);
});

test('胡闹运动会真人最后一条连接断开 180 秒才通知房主，重连或回座使迟到的接管失效', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout'], now:1740000000000});
  const tick = ms => t.mock.timers.tick(ms);
  const {create} = fixture(t);
  const {host, call, read, run, act} = await create({gameId:'sports'});
  const a = await call('/join', {name:'甲', seat:1});
  const b = await call('/join', {name:'乙', seat:6});
  const events = token => call('/events', null, token);
  const screen = await events();
  const player = await events(b.token);
  const start = await run('sport', {op:'start'});
  const auto = {op:'auto', seat:1, offline:true, expectedVersion:start.version};
  tick(180000);
  assert.deepEqual((await read(host)).offlineSeats, []);
  const owner = await events(host);
  const tab1 = await events(a.token);
  const tab2 = await events(a.token);
  tab1.close();
  tick(180000);
  assert.deepEqual(owner.at(-1).offlineSeats, []);
  tab2.close();
  tick(179999);
  await run('sport', auto, 409);
  const counts = [screen.length, player.length];
  tick(1);
  assert.deepEqual(owner.at(-1).offlineSeats, [1]);
  assert.equal(owner.at(-1).version, start.version);
  assert.deepEqual([screen.length, player.length], counts);
  assert.ok(!('offlineSeats' in screen.at(-1)) && !('offlineSeats' in player.at(-1)));
  await act(b.token, 'sport', auto, 403);
  const reconnected = await events(a.token);
  assert.deepEqual(owner.at(-1).offlineSeats, []);
  await run('sport', auto, 409);
  reconnected.close();
  tick(180000);
  assert.deepEqual(owner.at(-1).offlineSeats, [1]);
  const back = await call('/recover', {seat:1, code:a.state.recoveryCode});
  assert.deepEqual(owner.at(-1).offlineSeats, []);
  await run('sport', auto, 409);
  const resumed = await events(back.token);
  resumed.close();
  tick(100000);
  owner.close();
  tick(180000);
  const second = await events(host);
  assert.deepEqual(second.at(-1).offlineSeats, []);
  tick(180000);
  assert.deepEqual(second.at(-1).offlineSeats, [1]);
  const action = await run('sport', auto);
  assert.equal(action.version, start.version + 1);
  assert.equal(action.sport.current, 6);
  await run('reset');
  const length = second.length;
  tick(180000);
  assert.equal(second.length, length);
  assert.equal((await run('undo')).offlineSeats.length, 0);
});

test('胡闹运动会全人机极速赛可从轮抽赛至终局，比赛进度和积分在大屏同步', async t => {
  const {create} = fixture(t);
  const {call, run} = await create({gameId:'sports'});
  await run('capacity', {capacity:3});
  await run('fillBots');
  const screen = await call('/events');
  let state = await run('sport', {op:'start', rounds:2, pool:'first'});
  assert.deepEqual([state.round, state.rounds, state.sport.stage], [1,2,'draft']);
  const stages = new Set();
  while (state.phase !== 'ended') {
    assert.ok(state.version < 1000, '人机未能完成两场比赛');
    const stage = state.sport.stage;
    stages.add(stage);
    state = await run('sport', {op:stage === 'podium' ? 'next' : 'auto'});
    assert.deepEqual(screen.at(-1).sport, state.sport);
  }
  assert.deepEqual([...stages], ['draft','pick','race','podium']);
  assert.deepEqual([state.phase,state.sport.stage,state.round], ['ended','final',2]);
  assert.equal(state.sport.rows.length, 3);
  assert.ok(state.sport.rows.every(row => Number.isFinite(row.total)));
  await run('sport', {op:'auto'}, 409);
  assert.notEqual((await run('undo')).phase, 'ended');
  assert.deepEqual((await run('redo')).sport, state.sport);
  assert.equal((await run('reset')).phase, 'lobby');
});

test('星际之战按座位推送暗标和雷区，重启、撤销和回座保留隐私与公开进度', async t => {
  const {create, restart} = fixture(t, true);
  const {call, run, read, host, star, act} = await create({gameId:'starwar'});
  const a = await call('/join', {name:'甲', seat:2});
  const b = await call('/join', {name:'乙', seat:8});
  const screen = await call('/events');
  const owner = await call('/events', null, host);
  const first = await call('/events', null, a.token);
  await star(a.token, 'start', {}, 403);
  await act(host, 'star', {op:'start'}, 409);
  const start = await star(host, 'start');
  assert.deepEqual([start.phase, start.round, start.rounds, start.star.stage], ['starwar', 1, 4, 'free']);
  assert.equal(start.star.board.length, 144);
  assert.equal(first.at(-1).star.self.gold, 100);
  assert.equal(first.at(-1).star.self.ap, 4);
  await star(a.token, 'advance', {}, 403);
  await act(a.token, 'reset', {expectedVersion:start.version}, 403);
  await run('advance', {}, 409);
  await act(b.token, 'seat', {seat:3}, 409);
  await call('/join', {name:'丙'}, null, 409);
  const auction = await star(host, 'advance');
  const bid = await star(a.token, 'bid', {amount:63});
  assert.equal(bid.star.self.bid, 63);
  assert.deepEqual(screen.at(-1).star.submitted, [2]);
  assert.equal((await read(b.token)).star.self.bid, null);
  await star(b.token, 'bid', {amount:14, expectedVersion:start.version}, 409);
  assert.equal((await star(b.token, 'bid', {amount:14, expectedVersion:auction.version})).star.controller, 2);
  await star(a.token, 'order', {order:[8,2]});
  const planted = await star(b.token, 'mine', {cell:73});
  assert.deepEqual(planted.star.self.mines[0].cells, [73]);
  assert.deepEqual(first.at(-1).star.self.mines, []);
  assert.equal(screen.at(-1).star.current, 2);
  for (const view of [...owner, ...screen]) {
    assert.doesNotMatch(JSON.stringify(view), /"(self|mines|gold|bag|stock|notes|people|radar|recoveryCode)":/);
  }
  restart(dir => {
    const storage = createStorage(dir);
    try {
      const [room] = storage.load();
      assert.throws(() => storage.save({...room, game:{}}), {code:'FLOOR_STORAGE'});
      room.undo.at(-1).flow.game.star.board = [];
      assert.throws(() => storage.save(room), {code:'FLOOR_STORAGE'});
    } finally { storage.close(); }
  });
  assert.deepEqual((await read(b.token)).star, planted.star);
  assert.equal((await run('undo')).star.current, 8);
  assert.deepEqual((await read(b.token)).star.self.mines, []);
  assert.equal((await run('redo')).star.current, 2);
  const back = await call('/recover', {seat:8, code:b.state.recoveryCode});
  assert.deepEqual(back.state.star, planted.star);
  await read(b.token, 401);
  assert.equal((await star(a.token, 'mine', {cell:73})).star.stage, 'discuss');
  await star(host, 'advance');
  await star(a.token, 'order', {order:[8,2]});
  await star(back.token, 'claim', {cell:72});
  assert.equal((await read()).star.board[72], 8);
  const blast = await star(back.token, 'claim', {cell:73});
  assert.equal(blast.star.board[72], 0);
  assert.equal(blast.star.current, 2);
  assert.equal(blast.star.self.gold, 110);
  assert.equal((await read(a.token)).star.self.gold, 47);
  assert.deepEqual((await read()).star, (await read(host)).star);
});

test('星际之战允许同场并发暗标，重拍、撤销、重做或重启后拒绝旧版本', async t => {
  const {create, restart} = fixture(t, true);
  const {call, run, read, host, star, act} = await create({gameId:'starwar'});
  const players = [];
  for (let seat = 1; seat <= 4; seat++) {
    players.push((await call('/join', {name:'玩家' + seat, seat})).token);
  }
  const bid = (who, expectedVersion, amount, status) =>
    act(players[who-1], 'star', {op:'bid', expectedVersion, amount}, status);
  await star(host, 'start');
  const first = await star(host, 'advance');
  await Promise.all([101,2,3,4].map((amount, i) => bid(i + 1, first.version, amount)));
  const second = await read();
  assert.equal(second.star.bidRound, 2);
  assert.deepEqual(second.star.eligible, [2,3,4]);
  await bid(2, second.version - 1, 10, 409);
  const accepted = await bid(2, second.version, 10);
  await bid(2, second.version, 99, 409);
  await bid(3, second.version + 0.5, 20, 409);
  await bid(3, accepted.version + 1, 20, 409);
  await star(host, 'skip', {expectedVersion:second.version}, 409);
  await act(host, 'reset', {expectedVersion:second.version}, 409);
  await run('undo');
  await bid(2, second.version, 99, 409);
  const redone = await run('redo');
  await bid(3, accepted.version, 20, 409);
  const beforeRestart = await bid(3, redone.version, 20);
  restart();
  await bid(4, redone.version, 30, 409);
  const resolved = await bid(4, beforeRestart.version, 30);
  assert.equal(resolved.star.controller, 4);
  assert.equal(resolved.star.stage, 'order');
  assert.equal((await read(players[1])).star.self.bid, 10);
});

test('星战大厅可无真人补齐人机，凭证隔离，增删、行动与返回大厅均可撤销和重做', async t => {
  const {create, restart} = fixture(t, true);
  const {call, run, read, host, act, star} = await create({gameId:'starwar'});
  await run('capacity', {capacity:3});
  await act(host, 'addBot', {seat:9}, 409);
  await run('addBot', {seat:10}, 400);
  const added = await run('addBot', {seat:9});
  const [bot] = added.players;
  assert.ok(bot.bot && bot.ready);
  assert.equal(bot.seat, 9);
  await call('/recover', {seat:9, request:true}, null, 403);
  await call('/join', {name:'甲', seat:9}, null, 409);
  await read(bot.id, 401);
  const full = await run('fillBots');
  assert.deepEqual(full.players.map(p => p.seat), [1,2,9]);
  assert.ok(full.players.every(p => p.bot && p.ready));
  await run('fillBots', {}, 409);
  await run('addBot', {}, 409);
  assert.equal((await run('undo')).players.length, 1);
  assert.deepEqual((await run('redo')).players, full.players);
  assert.equal((await run('remove', {id:bot.id})).players.length, 2);
  restart();
  assert.deepEqual((await run('undo')).players, full.players);
  await run('starBot', {}, 409);
  await star(host, 'start');
  await run('remove', {id:bot.id}, 409);
  await run('starBot', {}, 409);
  const open = await star(host, 'advance');
  const first = await run('starBot');
  assert.deepEqual(first.star.submitted, [1]);
  assert.equal(first.star.self, undefined);
  await run('starBot', {expectedVersion:open.version}, 409);
  restart(dir => {
    const storage = createStorage(dir);
    try {
      const [room] = storage.load();
      assert.deepEqual([room.players.size, room.keys.size, room.pins.size, room.personal.size], [0,1,0,0]);
      room.examples[0].bot = false;
      assert.throws(() => storage.save(room), {code:'FLOOR_STORAGE'});
    } finally { storage.close(); }
  });
  assert.deepEqual((await run('undo')).star, open.star);
  assert.deepEqual((await run('redo')).star, first.star);
  assert.equal((await run('reset')).players.length, 0);
  restart();
  assert.deepEqual((await run('undo')).players, full.players);
  assert.equal((await run('redo')).players.length, 0);
});

for (const human of [false,true]) {
  test('星战四轮' + (human ? '混合对局，人机等待真人操作且不覆盖笔记' : '全人机对局，主持人仅推进讨论和人机步骤'), async t => {
    const {create} = fixture(t);
    const {call, run, read, host, act, star} = await create({gameId:'starwar'});
    await run('capacity', {capacity:3});
    const player = human && await call('/join', {seat:9, name:'甲'});
    if (human) await act(player.token, 'fillBots', {expectedVersion:player.state.version}, 403);
    await run('fillBots');
    let state = await star(host, 'start');
    const seats = state.players.map(p => p.seat);
    const privateText = '只给本人看的预案';
    if (human) {
      const {id} = (await read(player.token)).star.self.notebook;
      await act(player.token, 'starNote', {id, revision:0, text:privateText});
      await act(player.token, 'starBot', {expectedVersion:state.version}, 403);
    }
    const steps = new Set();
    let opened;
    for (let i = 0; i < 400 && state.phase !== 'ended'; i++) {
      const g = state.star;
      assert.equal(g.self, undefined);
      assert.doesNotMatch(JSON.stringify(state), /只给本人看的预案|"(botIntel|mines|stock|bag|notebook)":/);
      steps.add(g.stage === 'order' ? 'order-' + g.next : g.stage);
      if (['free','discuss'].includes(g.stage)) {
        state = await star(host, 'advance');
        if (state.star.stage === 'bid') opened = state.version;
        continue;
      }
      const botsBidding = g.eligible.some(seat => seat !== 9 && !g.submitted.includes(seat));
      if (human && (g.stage === 'bid' ? !botsBidding : g.current === 9)) {
        await run('starBot', {}, 409);
        switch (g.stage) {
          case 'bid': await star(player.token, 'bid', {amount:0, expectedVersion:opened}); break;
          case 'order': await star(player.token, 'order', {order:seats}); break;
          case 'mine': await star(player.token, 'mine', {cell:g.board.indexOf(0)}); break;
          case 'claim': await star(player.token, 'end'); break;
          case 'shop': await star(player.token, 'buy', {item:''}); break;
          default: assert.fail(g.stage);
        }
        state = await read(host);
      } else {
        const version = state.version;
        state = await act(host, 'starBot', {expectedVersion:version});
        assert.equal(state.version, version + 1);
      }
    }
    assert.equal(state.phase, 'ended');
    assert.equal(state.round, 4);
    assert.equal(state.star.ranks.length, 3);
    assert.ok(state.star.log.some(line => line.includes('占领 ')));
    assert.deepEqual(steps, new Set(['free','bid','order-mine','mine','discuss','order-claim','claim','order-shop','shop']));
    assert.deepEqual((await read()).star, state.star);
    if (human) assert.equal((await read(player.token)).star.self.notebook.text, privateText);
    const lobby = await run('reset');
    assert.equal(lobby.players.length, Number(human));
  });
}

test('星战笔记仅发给本人，回座、读档和回退保留，新局拒绝旧局延迟写入', async t => {
  const {create, restart} = fixture(t, true);
  const {call, run, read, host, star, act} = await create({gameId:'starwar'});
  const a = await call('/join', {name:'甲', seat:1});
  const b = await call('/join', {name:'乙', seat:9});
  const book = state => state.star.self.notebook;
  await act(a.token, 'starNote', {revision:0, text:'准备'}, 409);
  const start = await star(host, 'start');
  const screen = await call('/events');
  const owner = await call('/events', null, host);
  const other = await call('/events', null, b.token);
  const self = await call('/events', null, a.token);
  const {id} = book(self[0]);
  assert.match(id, /^[0-9a-f]{24}$/);
  assert.deepEqual(book(self[0]), {id, revision:0, text:'', cells:{}});
  const text = '  私密 <b>行动</b>\r\n  ';
  const fields = {id, revision:0, text, cell:0, mark:'danger', comment:'  疑似叠雷 '};
  await act(host, 'starNote', fields, 403);
  await act(null, 'starNote', fields, 401);
  const saved = await act(a.token, 'starNote', fields);
  assert.equal(saved.version, start.version);
  assert.deepEqual(book(saved), {id, revision:1, text, cells:{0:{mark:'danger', text:fields.comment}}});
  assert.deepEqual(self.at(-1), saved);
  assert.deepEqual([self.length, other.length, screen.length, owner.length], [2,1,1,1]);
  await act(a.token, 'starNote', fields, 409);
  assert.equal(self.length, 2);
  await star(host, 'advance', {expectedVersion:start.version});
  for (const frames of [screen, owner, other]) {
    assert.doesNotMatch(JSON.stringify(frames), /私密|疑似叠雷/);
  }
  assert.deepEqual(book(other.at(-1)).cells, {});
  assert.equal(book(other.at(-1)).text, '');
  assert.doesNotMatch(JSON.stringify([screen,owner]), /"notebook"/);
  assert.equal((await run('undo')).star.stage, 'free');
  const edited = await act(a.token, 'starNote', {id, revision:1, cell:143, mark:'plan', comment:''});
  assert.equal((await run('redo')).star.stage, 'bid');
  assert.deepEqual(book(await read(a.token)), book(edited));
  const back = await call('/recover', {seat:1, code:a.state.recoveryCode});
  await read(a.token, 401);
  assert.deepEqual(book(back.state), book(edited));
  restart();
  assert.deepEqual(book(await read(back.token)), book(edited));
  assert.equal((await run('reset')).phase, 'lobby');
  assert.equal((await read(back.token)).star, undefined);
  await act(back.token, 'starNote', fields, 409);
  restart();
  await run('undo');
  assert.deepEqual(book(await read(back.token)), book(edited));
  await act(back.token, 'starNote', {id, revision:2, text:'更新私密记录'});
  await run('redo');
  await run('undo');
  assert.equal(book(await read(back.token)).text, '更新私密记录');
  await run('reset');
  await star(host, 'start');
  const fresh = book(await read(back.token));
  assert.notEqual(fresh.id, id);
  assert.deepEqual(fresh, {id:fresh.id, revision:0, text:'', cells:{}});
  await act(back.token, 'starNote', fields, 409);
  assert.deepEqual(book(await read(back.token)), fresh);
});

test('星战笔记严格校验格号、标记和 UTF-16 长度，正文保留原样，空格注释可移除', async t => {
  const {create} = fixture(t);
  const {call, act, host, star, read} = await create({gameId:'starwar'});
  const {token} = await call('/join', {name:'甲'});
  const {version} = await star(host, 'start');
  const {id} = (await read(token)).star.self.notebook;
  const note = async (revision, fields, status) =>
    (await act(token, 'starNote', {id, revision, ...fields}, status))?.star.self.notebook;
  const cell = {cell:1, mark:'safe', comment:''};
  for (const fields of [
    {}, {text:null}, {text:'🪐'.repeat(501)}, {text:'\u0000'}, {text:'\ud800'},
    {text:'记录', mark:'plan'}, {cell:1, comment:'缺少标记'}, {cell:1, mark:'safe'},
    {...cell, mark:'__proto__'}, {...cell, comment:false}, {...cell, comment:'🪐'.repeat(41)},
    {...cell, cells:{}}, {...cell, seat:2}, {...cell, ['__proto__']:{danger:true}},
    ...[-1, 144, 0.5, null, '1', '__proto__', 'constructor', {}].map(i => ({...cell, cell:i}))
  ]) await note(0, fields, 400);
  assert.equal((await read(token)).version, version);
  const text = '🪐'.repeat(500), comment = '🪐'.repeat(40);
  const saved = await note(0, {...cell, text, comment});
  assert.deepEqual(saved, {id, revision:1, text, cells:{1:{mark:'safe', text:comment}}});
  const unmarked = await note(1, {cell:1, mark:'', comment:' '});
  assert.deepEqual(unmarked.cells, {1:{mark:'', text:' '}});
  const cleared = await note(2, {cell:1, mark:'', comment:''});
  assert.deepEqual(cleared, {id, revision:3, text, cells:{}});
  const original = await create({});
  const other = await original.call('/join', {name:'乙'});
  await original.act(other.token, 'starNote', {id, revision:0, text:'误操作'}, 409);
});

test('旧星战存档可补记，损坏的格子笔记及重置快照无法入库', async t => {
  const {create, restart} = fixture(t, true);
  const {call, act, host, star, read, run} = await create({gameId:'starwar'});
  const {token, state} = await call('/join', {name:'甲'});
  await star(host, 'start');
  restart(dir => {
    const storage = createStorage(dir);
    try {
      const [room] = storage.load();
      const book = room.personal.get(state.me).notebook;
      book.cells['01'] = {mark:'safe', text:''};
      assert.throws(() => storage.save(room), {code:'FLOOR_STORAGE'});
      room.personal.clear();
      storage.save(room);
    } finally { storage.close(); }
  });
  const legacy = (await read(token)).star.self.notebook;
  assert.deepEqual(legacy, {id:'legacy', revision:0, text:'', cells:{}});
  await act(token, 'starNote', {id:legacy.id, revision:0, text:'旧局私记'});
  await run('reset');
  restart(dir => {
    const storage = createStorage(dir);
    try {
      const [room] = storage.load();
      room.undo.at(-1).personal[0][1].notebook.cells[1] = {mark:'未知', text:''};
      assert.throws(() => storage.save(room), {code:'FLOOR_STORAGE'});
    } finally { storage.close(); }
  });
  await run('undo');
  assert.equal((await read(token)).star.self.notebook.text, '旧局私记');
});

test('星际之战单人练习可托管四轮，结算后重启或返回大厅均能恢复', async t => {
  const {create, restart} = fixture(t, true);
  const {call, run, read, host, star, act} = await create({gameId:'starwar'});
  const {token} = await call('/join', {name:'甲', seat:9});
  await run('settings', {capacity:1, prefs:{plaza:true}});
  let view = await star(host, 'start');
  const shops = [];
  for (let i = 0; i < 60 && view.phase !== 'ended'; i++) {
    const {stage} = view.star;
    const discussing = ['free','discuss'].includes(stage);
    assert.equal(!!view.plaza, discussing);
    if (stage === 'shop') shops.push(view.round);
    view = await star(host, discussing ? 'advance' : 'skip');
  }
  assert.deepEqual(shops, [1,2,3]);
  assert.equal(view.phase, 'ended');
  assert.equal(view.round, 4);
  assert.equal(view.plaza, true);
  assert.equal(view.star.ranks[0].seat, 9);
  const {id} = (await read(token)).star.self.notebook;
  await act(token, 'starNote', {id, revision:0, text:'终局复盘'});
  restart();
  assert.equal((await read(token)).star.self.notebook.text, '终局复盘');
  assert.deepEqual((await read()).star, view.star);
  await star(host, 'advance', {}, 409);
  const lobby = await run('reset');
  assert.equal(lobby.phase, 'lobby');
  assert.equal(lobby.star, undefined);
  assert.equal(lobby.capacity, 1);
  assert.equal(lobby.plaza, true);
  restart();
  assert.deepEqual((await run('undo')).star, view.star);
  assert.equal((await run('redo')).phase, 'lobby');
  await star(host, 'start');
  assert.equal((await read(token)).star.self.gold, 100);
});

test('终局回看只联动同房间投屏，无版本、存档或历史变动，离开终局及重启清空', async t => {
  const {create, restart} = fixture(t, true);
  const {call, run, read, host, star} = await create({gameId:'starwar'});
  const other = await create({});
  const {token} = await call('/join', {name:'甲'});
  await call('/replay', {}, host, 409);
  await other.call('/replay', {}, other.host, 409);
  let state = await star(host, 'start');
  await call('/replay', {}, host, 409);
  while (state.phase !== 'ended') {
    state = await star(host, ['free','discuss'].includes(state.star.stage) ? 'advance' : 'skip');
  }
  const events = state.star.review.events;
  const command = {match:events.at(-1).id, tab:'replay', index:0, playing:true, speed:2};
  const screen = await call('/events');
  const owner = await call('/events', null, host);
  const phone = await call('/events', null, token);
  const foreign = await other.call('/events');
  await call('/replay', null, host, 405);
  await call('/replay', command, null, 401);
  await call('/replay', command, other.host, 401);
  await call('/replay', command, token, 403);
  await call('/replay', {...command, match:events[0].id}, host, 409);
  for (const bad of [{tab:'hidden'}, {index:-1}, {index:0.1}, {index:events.length}, {index:'0'},
    {playing:1}, {speed:3}, {speed:'1'}, {at:12}, {type:'cheer'}]) {
    await call('/replay', {...command, ...bad}, host, 400);
  }
  assert.deepEqual(screen.views, []);
  const before = Date.now();
  assert.deepEqual(await call('/replay', command, host), {ok:true});
  const {at} = screen.views[0];
  assert.ok(Number.isSafeInteger(at) && at >= before && at <= Date.now());
  assert.deepEqual(screen.views, [{...command, at}]);
  const late = await call('/events');
  assert.deepEqual(late.views, screen.views);
  for (const [tab,speed] of [['awards',1],['rank',4]]) {
    const paused = {...command, tab, playing:false, index:events.length-1, speed};
    await call('/replay', paused, host);
    assert.deepEqual(screen.views.at(-1), {...paused, at:screen.views.at(-1).at});
    assert.deepEqual(late.views, screen.views);
  }
  assert.deepEqual([screen.length, late.length, owner.length, phone.length, foreign.length], [1,1,1,1,1]);
  assert.deepEqual([owner.views, phone.views, foreign.views], [[],[],[]]);
  assert.deepEqual(await read(host), state);
  assert.equal((await run('undo')).phase, 'starwar');
  assert.deepEqual((await call('/events')).views, []);
  assert.equal((await run('redo')).phase, 'ended');
  assert.deepEqual((await call('/events')).views, []);
  await call('/replay', command, host);
  assert.equal((await call('/events')).views.length, 1);
  restart();
  assert.equal((await read(host)).phase, 'ended');
  assert.deepEqual((await call('/events')).views, []);
});

test('旧档和旧撤销记录没有游戏字段时，按禁闭逃杀恢复并继续对局', async t => {
  const {DatabaseSync} = require('node:sqlite');
  const {serialize, deserialize} = require('node:v8');
  const {createHash} = require('node:crypto');
  const {create, restart} = fixture(t, true);
  const {call, read, run} = await create({gameId:'escape-hunt'});
  const player = await call('/join', {name:'甲', seat:10});
  await run('start', {guided:true, rounds:2});
  restart(dir => {
    for (const name of ['rooms.sqlite', 'rooms.backup.sqlite']) {
      const db = new DatabaseSync(join(dir, name));
      try {
        const room = deserialize(db.prepare('SELECT payload FROM rooms').get().payload);
        delete room.gameId;
        for (const step of room.undo) delete step.gameId;
        const bytes = serialize(room);
        db.prepare('UPDATE rooms SET payload=?, digest=?').run(bytes, createHash('sha256').update(bytes).digest('hex'));
      } finally { db.close(); }
    }
  });
  const current = await read(player.token);
  assert.equal(current.gameId, 'escape-hunt');
  assert.equal(current.sheet.seat, 10);
  assert.equal((await run('undo')).phase, 'lobby');
  assert.equal((await run('redo')).gameId, 'escape-hunt');
});

test('星战房规按桌保存并公开，支持旧客户端、设置撤销、重启和开新局', async t => {
  const {defaultStarRules} = require('../public/star-rules.js');
  const {create, restart} = fixture(t, true);
  const {state, call, read, run, star, act, host} = await create({gameId:'starwar'});
  assert.deepEqual(state.starRules, defaultStarRules);
  const {token} = await call('/join', {name:'甲', seat:5});
  const rules = {...defaultStarRules, initialGold:0, actionPoints:7, freeSeconds:0, discussSeconds:0, bidSeconds:11};
  const changes = {capacity:4, prefs:{plaza:true, star:rules}};
  await act(token,'settings',{expectedVersion:(await read()).version,...changes},403);
  for(const invalid of [null, {}, {...rules,claimSeconds:0.1}, {...rules,initialGold:-1},
    {...rules,orderSeconds:'3'}, {...rules,actionPoints:9}, {...rules,other:0}]) {
    await run('settings',{capacity:4,prefs:{plaza:false,star:invalid}},400);
  }
  assert.deepEqual((await read()).starRules, defaultStarRules);
  const result = await run('settings', changes);
  assert.deepEqual(result.prefs, changes.prefs);
  assert.deepEqual((await read(token)).starRules, rules);
  assert.equal((await read()).prefs, undefined);
  assert.deepEqual((await run('undo')).starRules, defaultStarRules);
  restart();
  assert.deepEqual((await run('redo')).starRules, rules);
  assert.deepEqual((await run('settings',{capacity:4,prefs:{plaza:false}})).starRules, rules);
  const start = await star(host,'start',{initialGold:999});
  assert.equal(start.deadline,null);
  assert.deepEqual(start.starRules,rules);
  const self = (await read(token)).star.self;
  assert.equal(self.gold,0);
  assert.equal(self.ap,7);
  await run('settings', changes,409);
  await run('extend',{},409);
  const lobby = await run('reset');
  assert.deepEqual(lobby.starRules,rules);
  assert.equal(lobby.deadline,undefined);
  restart();
  assert.deepEqual((await star(host,'start')).starRules,rules);
});

test('星战两段讨论自动结束，暂停、加时、恢复、撤销及提前结束不会重放旧回调', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const tick=ms=>t.mock.timers.tick(ms);
  const {create,restart}=fixture(t,true);
  const {host,read,call,run,star,act}=await create({gameId:'starwar'});
  const {token}=await call('/join',{seat:2,name:'第一位'});
  const frames=await call('/events');
  const start=await star(host,'start');
  assert.equal(start.deadline,Date.now()+300000);
  assert.equal(start.deadline,frames.at(-1).deadline);
  assert.equal(start.deadline,(await read(token)).deadline);
  await act(token,'pause',{expectedVersion:start.version},403);
  await act(host,'pause',{},409);
  tick(25000);
  const paused=await run('pause');
  assert.equal(paused.remaining,275000);
  assert.equal(paused.deadline,null);
  tick(310000);
  assert.equal((await read()).star.stage,'free');
  assert.equal((await run('extend')).remaining,305000);
  const resumed=await run('resume');
  assert.equal(resumed.deadline,Date.now()+305000);
  tick(304999);
  assert.equal((await read()).star.stage,'free');
  tick(1);
  const bid=await read();
  assert.equal(bid.star.stage,'bid');
  assert.equal(bid.deadline,Date.now()+60000);
  await act(host,'extend',{expectedVersion:resumed.version},409);
  tick(120000);
  assert.equal((await read()).version,bid.version);
  assert.equal((await star(token,'bid',{amount:2})).star.stage,'order');
  await star(token,'order',{order:[2]});
  const discussion=await star(token,'mine',{cell:31});
  assert.equal(discussion.star.stage,'discuss');
  assert.equal(discussion.deadline,Date.now()+300000);
  tick(8000);
  const extended=await run('extend');
  assert.equal(extended.deadline,discussion.deadline+30000);
  restart();
  assert.equal((await read()).remaining,322000);
  tick(400000);
  assert.equal((await read()).star.stage,'discuss');
  await run('resume');
  tick(322000);
  const claimed=await read();
  assert.equal(claimed.star.stage,'order');
  assert.equal(claimed.star.next,'claim');
  const back=await run('undo');
  assert.equal(back.star.stage,'discuss');
  assert.equal(back.remaining,0);
  assert.equal((await run('extend')).remaining,30000);
  await run('resume');
  const manual=await star(host,'advance');
  tick(31000);
  assert.equal((await read()).version,manual.version);
  assert.equal((await read()).star.next,'claim');
  assert.equal((await run('reset')).phase,'lobby');
  tick(600000);
  assert.equal((await read()).phase,'lobby');
});

test('星战行动时限只提示，重新竞拍及换人重计时，同一玩家多步占领不重置',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const tick=ms=>t.mock.timers.tick(ms);
  const {create}=fixture(t);
  const {host,read,call,run,star}=await create({gameId:'starwar'});
  const a=(await call('/join',{seat:1,name:'第一位'})).token;
  const b=(await call('/join',{seat:2,name:'第二位'})).token;
  const rules={freeSeconds:3,discussSeconds:4,bidSeconds:5,orderSeconds:6,mineSeconds:7,claimSeconds:8,
    shopSeconds:9,initialGold:45,actionPoints:5};
  await run('settings',{capacity:2,prefs:{star:rules,plaza:false}});
  await star(host,'start');
  tick(3000);
  const first=await read();
  assert.equal(first.deadline,Date.now()+5000);
  tick(1000);
  assert.equal((await star(a,'bid',{amount:46})).deadline,first.deadline);
  tick(6000);
  const second=await star(b,'bid',{amount:1});
  assert.equal(second.star.bidRound,2);
  assert.equal(second.deadline,Date.now()+5000);
  const order=await star(b,'bid',{amount:0});
  assert.equal(order.deadline,Date.now()+6000);
  tick(9000);
  assert.equal((await read()).version,order.version);
  const mine=await star(b,'order',{order:[1,2]});
  assert.equal(mine.deadline,Date.now()+7000);
  tick(9100);
  const mine2=await star(a,'mine',{cell:143});
  assert.equal(mine2.deadline,Date.now()+7000);
  const discuss=await star(b,'mine',{cell:142});
  assert.equal(discuss.deadline,Date.now()+4000);
  tick(4000);
  const claim=await star(b,'order',{order:[1,2]});
  assert.equal(claim.deadline,Date.now()+8000);
  tick(11000);
  assert.equal((await read()).version,claim.version);
  assert.equal((await star(a,'claim',{cell:0})).deadline,claim.deadline);
  assert.equal((await run('extend')).deadline,Date.now()+30000);
  tick(2000);
  await run('pause');
  assert.equal((await star(a,'claim',{cell:1})).remaining,28000);
  const next=await star(a,'end');
  assert.equal(next.deadline,Date.now()+8000);
  assert.equal(next.remaining,null);
  await star(b,'end');
  const shop=await star(b,'order',{order:[1,2]});
  assert.equal(shop.deadline,Date.now()+9000);
  tick(16000);
  assert.equal((await read()).star.current,1);
  assert.equal((await star(a,'buy',{item:''})).deadline,Date.now()+9000);
  const round=await star(b,'buy',{item:''});
  assert.equal(round.round,2);
  assert.equal(round.deadline,Date.now()+3000);
  assert.equal((await read(a)).star.self.ap,8);
});

test('旧星战对局升级后不新增倒计时，回大厅再开始使用新版默认规则，全人机局按演示速度推进',async t=>{
  const {create,restart}=fixture(t,true);
  const {host,call,read,star,run}=await create({gameId:'starwar'});
  const {token}=await call('/join',{name:'原座位'});
  await star(host,'start');
  restart(dir=>{
    const db=createStorage(dir);
    try{
      const [room]=db.load();
      delete room.game.star.rules;
      room.deadline=room.remaining=null;
      db.save(room);
    }finally{db.close()}
  });
  const legacy=await read(token);
  assert.equal(legacy.deadline,null);
  assert.equal(legacy.remaining,null);
  assert.equal(legacy.starRules.freeSeconds,0);
  assert.equal(legacy.star.self.gold,100);
  assert.equal((await star(host,'advance')).deadline,null);
  assert.equal((await run('reset')).starRules.freeSeconds,300);
  assert.ok((await star(host,'start')).deadline>Date.now());
  const demo=await create({gameId:'starwar'});
  await demo.run('addBot');
  assert.equal((await demo.star(demo.host,'start')).deadline,null);
  assert.equal((await demo.star(demo.host,'advance')).deadline,null);
  await demo.run('extend',{},409);
});

test('共用时钟区分不限时、暂停在零秒和已到期，用同一时间基准向上取整', () => {
  const {clockState} = require('../public/match-clock.js');
  const reading = (deadline,remaining=null) => clockState({deadline,remaining},20000);
  assert.equal(reading(null),null);
  assert.deepEqual(reading(null,0),{left:0,paused:true,due:false,expired:false});
  assert.deepEqual(reading(19999),{left:0,paused:false,due:true,expired:true});
  assert.deepEqual(reading(20001),{left:1,paused:false,due:true,expired:false});
  assert.deepEqual(reading(30001),{left:11,paused:false,due:false,expired:false});
});

test('同一服务两桌计时互不影响，星战讨论与禁闭逃杀行动同时到点时仅讨论自动结束', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const {create} = fixture(t);
  const hunt = await create({gameId:'escape-hunt'});
  const star = await create({gameId:'starwar'});
  const {token} = await hunt.call('/join', {seat:1,name:'旧桌玩家'});
  await star.call('/join', {seat:1,name:'新桌玩家'});
  const talk = await hunt.run('start', {rounds:1, durations:{talk:300, turn:60, review:90}});
  const free = await star.star(star.host,'start');
  assert.equal(free.deadline, talk.deadline);
  await star.act(hunt.host,'pause',{expectedVersion:free.version},401);

  // Delaying only the new table by a minute puts both different phases on the same deadline.
  t.mock.timers.tick(15000);
  assert.equal((await star.run('pause')).remaining,285000);
  assert.equal((await star.run('extend')).remaining,315000);
  t.mock.timers.tick(30000);
  const resumed = await star.run('resume');
  assert.equal(resumed.deadline,talk.deadline+60000);
  t.mock.timers.tick(255000);
  assert.equal((await star.read()).star.stage,'free');
  assert.equal((await hunt.read()).version,talk.version);
  const turn = await hunt.run('advance',{phase:'talk', round:1, current:null});
  assert.equal(turn.deadline,resumed.deadline);

  t.mock.timers.tick(60000);
  const bid = await star.read();
  assert.equal(bid.star.stage,'bid');
  assert.equal((await hunt.read()).version,turn.version);
  const position = {phase:'turn', round:1, current:1};
  await hunt.run('advance',position,409);
  assert.equal((await hunt.run('extend')).deadline,Date.now()+30000);
  await hunt.act(token,'done',position);
  assert.equal((await hunt.run('advance',position)).phase,'review');
  assert.deepEqual(await star.read(),bid);
});

test('森林笔记允许只猜血量、花色或点数，身份范围和本局牌堆一致', () => {
  const {parseMark, makeMark, validMark} = require('../public/forest-mark.js');
  const {identities} = require('../public/forest-rules.js');
  for (let count = 6; count <= 14; count++) {
    const deck = identities(count);
    for (const identity of ['', 'K', 'Q', 'J', 'Joker', '♠', '♥K', '♣', '♦Q', ...deck]) {
      for (const hp of [null, 0, 16, 9999]) {
        const mark = makeMark(hp, identity);
        assert.deepEqual(parseMark(mark), {hp, identity});
        assert.equal(validMark(mark, count), !identity || deck.some(card => card.includes(identity)));
      }
    }
  }
  assert.equal(makeMark(null, ''), '');
  assert.equal(makeMark(0, ''), '0|');
  assert.equal(makeMark(null, '♥'), '|♥');
  assert.deepEqual(parseMark('0016|♥K'), {hp:16, identity:'♥K'});
  for (const mark of [null, false, {}, [], '|', '16', '♥K', '1|J|', '1|K♥', '-1|K', '2.5|', '10000|',
    '1e2|J', '1|♠Joker', '1|joker', '1|♠♠', '1|Q\n', '1|♥A', '1|o', '16|♥ K']) {
    assert.equal(validMark(mark, 14), false);
  }
});

test('森林笔记仅向本人推送，迁徙、回座、重启和终局保留，下一局清空', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout'], now:1740000000000});
  const {create, restart} = fixture(t, true);
  const {host, read, call, run, act} = await create({gameId:'forest'});
  await run('settings',{capacity:6,prefs:{plaza:false,forest:autoForestRules}});
  const people = [];
  for (let i = 1; i <= 6; i++) {
    const player = await call('/join', {name:'玩家' + i});
    await act(player.token, 'ready', {ready:true});
    people.push(player);
  }
  const [a, b] = people;
  const book = state => state.forest.self.notebook;
  const me = a.state.me, cell = b.state.me;
  const seat = (state, id) => state.forest.people.find(p => p.id === id).seat;
  await act(a.token, 'forestNote', {text:'未开始'}, 409);
  const started = await run('forest', {op:'start'});
  const id = started.forest.match;
  const [self, other, owner, screen] = await Promise.all([a.token, b.token, host, null]
    .map(token => call('/events', null, token)));
  assert.deepEqual(book(self[0]), {id, revision:0, text:'', cells:{}});
  const fields = {id, revision:0, text:'秘密推理', cell, mark:'16|♥K', comment:'私下交换过情报'};
  await act(host, 'forestNote', fields, 403);
  await act(null, 'forestNote', fields, 401);
  await act(a.token, 'starNote', fields, 409);
  for (const bad of [
    {cell:me}, {cell:'__proto__'}, {cell:'不存在'}, {cell:2}, {cell:null}, {cell:[cell]},
    {mark:'|Joker'}, {mark:'|♣'}, {mark:'|♦J'}, {mark:'10000|'}, {mark:'danger'}, {mark:null},
    {mark:undefined}, {comment:undefined}, {comment:'备注'.repeat(41)}, {text:'长'.repeat(1001)},
    {comment:'\u202e'}, {text:'\ud800'}, {owner:cell}
  ]) await act(a.token, 'forestNote', {...fields, ...bad}, 400);
  t.mock.timers.tick(7000);
  const saved = await act(a.token, 'forestNote', fields);
  const expected = {id, revision:1, text:fields.text, cells:{[cell]:{mark:fields.mark, text:fields.comment}}};
  assert.deepEqual(book(saved), expected);
  assert.equal(saved.version, started.version);
  assert.equal(saved.deadline, started.deadline);
  assert.equal(saved.forest.step, started.forest.step);
  assert.deepEqual(self.at(-1), saved);
  await act(a.token, 'forestNote', fields, 409);
  assert.deepEqual([self.length, other.length, owner.length, screen.length], [2, 1, 1, 1]);
  await act(a.token, 'forest', {match:id, step:started.forest.step, nonce:'done', op:'done', done:true});
  assert.deepEqual(book(other.at(-1)), {id, revision:0, text:'', cells:{}});
  assert.doesNotMatch(JSON.stringify([screen, owner, other]), /秘密推理|私下交换过情报|16\|♥K/);
  assert.doesNotMatch(JSON.stringify([screen, owner]), /notebook/);
  for (const frames of [screen, owner, other, self]) frames.close();

  // One winning bid gives A a unique HP total and the right to swap seats.
  async function until(stage) {
    for (let i = 0; i < 200; i++) {
      const state = await read();
      if (state.forest.stage === stage) return state.forest;
      assert.ok(state.deadline > Date.now());
      t.mock.timers.tick(state.deadline - Date.now());
    }
    assert.fail('未进入 ' + stage);
  }
  const auction = await until('auction');
  await act(a.token, 'forest', {match:id, step:auction.step, nonce:'bid', op:'bid', price:1});
  const move = await until('move');
  assert.equal(move.actor, me);
  const moved = await act(a.token, 'forest', {match:id, step:move.step, nonce:'swap', op:'move', target:cell});
  assert.equal(seat(moved, me), seat(started, cell));
  assert.equal(seat(moved, cell), seat(started, me));
  assert.deepEqual(book(moved), expected);
  const back = await call('/recover', {seat:seat(moved, me), code:a.state.recoveryCode});
  await read(a.token, 401);
  assert.deepEqual(book(back.state), expected);
  restart(dir => {
    const db = createStorage(dir);
    try {
      const [room] = db.load();
      const personal = room.personal.get(me);
      assert.deepEqual(personal.notebook, expected);
      for (const patch of [
        {id:'不同局'}, {cells:{[me]:expected.cells[cell]}}, {cells:{unknown:expected.cells[cell]}},
        {cells:{[cell]:{mark:'|Joker', text:''}}}, {cells:{[cell]:{mark:'|♦Q', text:''}}}
      ]) {
        personal.notebook = {...expected, ...patch};
        assert.throws(() => db.save(room), {code:'FLOOR_STORAGE'});
      }
    } finally { db.close(); }
  });
  assert.deepEqual(book(await read(back.token)), expected);
  await until('ended');
  assert.deepEqual(book(await read(back.token)), expected);
  const edit = await act(back.token, 'forestNote', {id, revision:1, cell, mark:'', comment:''});
  assert.deepEqual(book(edit), {...expected, revision:2, cells:{}});
  await act(back.token, 'forestNote', {id, revision:2, text:'终局推理'});
  restart();
  assert.equal(book(await read(back.token)).text, '终局推理');
  assert.doesNotMatch(JSON.stringify([await read(), await read(host), await read(b.token)]), /终局推理/);
  await run('reset');
  for (const p of people) await act(p === a ? back.token : p.token, 'ready', {ready:true});
  const fresh = await run('forest', {op:'start'});
  assert.notEqual(fresh.forest.match, id);
  await act(back.token, 'forestNote', fields, 409);
  assert.deepEqual(book(await read(back.token)), {id:fresh.forest.match, revision:0, text:'', cells:{}});
});

test('森林之战房主没有裁决权限，14 人随机发牌，私密交易仅双方可见，重连和重启后继续当前计时',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const tick=ms=>t.mock.timers.tick(ms);
  const {create,restart}=fixture(t,true);
  const {host,read,call,run,act}=await create({gameId:'forest'});
  await run('capacity',{capacity:14});
  const credentials=new Map();
  for(let i=1;i<=14;i++){
    const {state,token}=await call('/join',{name:'玩家'+i});
    credentials.set(state.me,token);
    if(i===14)await run('forest',{op:'start'},409);
    await act(token,'ready',{ready:true});
    if(i===5)await run('forest',{op:'start'},409);
  }
  const screen=await call('/events');
  const started=await run('forest',{op:'start'});
  assert.equal(started.deadline,Date.now()+300000);
  for(const snapshot of [started,screen.at(-1),await read()]){
    assert.equal(snapshot.forest.people.length,14);
    assert.doesNotMatch(JSON.stringify(snapshot),/"(hp|identity|cards|self|insight|receipts|offers|recoveryCode)":/);
  }
  const [a,b,c]=started.players.map(p=>credentials.get(p.id));
  const all=await Promise.all([...credentials.values()].map(token=>read(token)));
  assert.equal(all.filter(p=>p.forest.self.identity==='Joker').length,2);
  assert.ok(all.every(p=>p.forest.self.hp===20&&p.forest.self.cards.length===14));
  await call('/join',{name:'迟到'},null,409);
  await call('/recover',{seat:2,request:true},null,403);
  for(const type of ['undo','redo','reset','extend','pause','advance','publish','seat','recovery'])await run(type,{},409);
  await run('forest',{op:'skip'},403);
  const {match,step}=started.forest;
  const base={match,step,nonce:'01'};
  await act(a,'forest',{...base,op:'offer',to:started.players[1].id,give:{hp:3,cards:[5]},want:{hp:2,cards:[4]}});
  const offer=(await read(b)).forest.self.offers[0];
  assert.ok(offer);
  assert.deepEqual((await read(c)).forest.self.offers,[]);
  assert.doesNotMatch(JSON.stringify(screen.at(-1)),/offers|receipts|cards/);
  const confirm={...base,op:'confirm',id:offer.id,version:1,nonce:'02'};
  await act(b,'forest',confirm);
  await act(a,'forest',confirm);
  await act(a,'forest',confirm,409);
  const privateA=await read(a);
  assert.equal(privateA.forest.self.hp,19);
  tick(7000);
  const back=await call('/recover',{seat:1,code:privateA.recoveryCode});
  assert.equal(back.state.me,privateA.me);
  await read(a,401);
  restart(()=>tick(501000));
  const resumed=await read(back.token);
  assert.deepEqual(resumed.forest,privateA.forest);
  assert.equal(resumed.deadline,Date.now()+293000);
  tick(293000);
  const current=await read();
  assert.equal(current.forest.stage,'hunt');
  assert.equal(current.deadline,Date.now()+30000);
  assert.deepEqual(current.forest.order.length,14);
  assert.equal((await read(host)).forest.self,undefined);
  await act(back.token,'forest',{...base,op:'done',done:true,nonce:'03'},409);
});

test('森林之战无房主在线也自动推进，竞价按截止时刻结算，死亡终局亮牌且可重开',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const tick=ms=>t.mock.timers.tick(ms);
  const {create}=fixture(t);
  const {read,call,run,act}=await create({gameId:'forest'});
  await run('settings',{capacity:6,prefs:{plaza:false,forest:autoForestRules}});
  const tokens=[];
  for(let i=1;i<=6;i++){
    const {token}=await call('/join',{name:'玩家'+i});
    await act(token,'ready',{ready:true});tokens.push(token);
  }
  const start=await run('forest',{op:'start'});
  for(const [i,token] of tokens.entries())await act(token,'forest',{
    match:start.forest.match,step:1,nonce:'n'+i,op:'done',done:true
  });
  assert.equal((await read()).forest.stage,'hunt');
  for(let i=0;i<12;i++)tick(i<6?30000:15000);
  const a=await read();
  assert.equal(a.forest.stage,'auction');
  const d={op:'bid',price:1,match:a.forest.match,step:a.forest.step,nonce:'bid'};
  tick(9800);
  const high=await act(tokens[0],'forest',d);
  assert.equal(high.deadline,Date.now()+10000);
  tick(5000);
  await act(tokens[1],'forest',d,400);
  assert.equal((await read()).deadline,high.deadline);
  tick(5000);
  await act(tokens[1],'forest',{...d,price:2},409);
  const winner=await read(tokens[0]);
  assert.equal(winner.forest.self.hp,17);
  assert.equal(winner.forest.auction.index,1);
  for(let i=0;i<200;i++){
    const s=await read();
    if(s.phase==='ended')break;
    tick(s.deadline-Date.now());
  }
  const end=await read();
  assert.equal(end.phase,'ended');
  assert.ok(end.forest.people.every(p=>p.identity&&Number.isInteger(p.hp)));
  assert.equal(end.deadline,null);
  const lobby=await run('reset');
  assert.equal(lobby.phase,'lobby');
  assert.equal(lobby.forest,undefined);
  assert.ok(lobby.players.every(p=>!p.ready));
  await run('undo',{},409);
});

test('森林之战在断尾倒计时中重启，保留出牌和剩余时间，弃牌后再读档不重复结算',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const tick=ms=>t.mock.timers.tick(ms);
  const {create,restart,checkpoint}=fixture(t,true);
  const {read,call,run,act}=await create({gameId:'forest'});
  await run('settings',{capacity:9,prefs:{plaza:false,forest:autoForestRules}});
  const credentials=new Map();
  for(let i=1;i<=9;i++){
    const {state,token}=await call('/join',{name:'玩家'+i});
    credentials.set(state.me,token);
    await act(token,'ready',{ready:true});
  }
  await run('forest',{op:'start'});
  const game=require('../server/forest.cjs');
  let attacker,defender;
  restart(dir=>{
    const db=createStorage(dir);
    try{
      const [room]=db.load();
      const f=room.game.forest;
      for(let i=0;i<100&&(f.round!==3||f.stage!=='hunt');i++)game.timeout(room);
      assert.equal(f.round,3);
      assert.equal(f.stage,'hunt');
      const a=f.people.find(p=>p.id===f.actor),b=f.people.find(p=>p.identity[1]===({K:'Q',Q:'J',J:'K'})[a.identity[1]]);
      b.skills.push(17);
      attacker=a.id;defender=b.id;
      db.save(room);
    }finally{db.close()}
  });
  const attack=credentials.get(attacker),defend=credentials.get(defender);
  const {match,step}=(await read()).forest;
  await act(attack,'forest',{op:'attack',match,step,nonce:'attack',targets:[defender]});
  const pending=await read(defend);
  assert.equal(pending.forest.stage,'tail');
  assert.equal(pending.forest.self.reaction.loss,4);
  assert.equal((await read(attack)).forest.self.cards.length,8);
  tick(3000);
  checkpoint();
  restart(()=>tick(86000));
  const after=await read(defend);
  assert.deepEqual(after.forest,pending.forest);
  assert.equal(after.deadline,Date.now()+5000);
  const opts={op:'react',match,step:after.forest.step,nonce:'cut',yes:true};
  const result=await act(defend,'forest',opts);
  assert.equal(result.forest.stage,'result');
  assert.deepEqual(result.forest.result.event.hunt.effects,[]);
  assert.equal(result.forest.self.cards.length,9);
  assert.equal(result.deadline,Date.now()+3000);
  tick(1000);
  checkpoint();
  restart(()=>tick(50000));
  const restored=await read(defend);
  assert.deepEqual(restored.forest,result.forest);
  assert.equal(restored.deadline,Date.now()+2000);
  await act(defend,'forest',opts,409);
  tick(1999);
  assert.equal((await read()).forest.stage,'result');
  tick(1);
  const skill=await read(defend);
  assert.equal(skill.forest.result.event.cue.skill,17);
  assert.equal(skill.deadline,Date.now()+1800);
  assert.deepEqual(skill.forest.events.findLast(e=>e.hunt).hunt.effects,['断尾']);
  tick(1800);
  const cut=await read(defend);
  assert.equal(cut.forest.stage,'hunt');
  assert.equal(cut.forest.step,result.forest.step+2);
  assert.equal(cut.deadline,Date.now()+30000);
  assert.equal(cut.forest.self.cards.length,7);
  assert.equal(cut.forest.self.hp,pending.forest.self.hp);
  assert.doesNotMatch(JSON.stringify((await read()).forest),/弃掉号码卡|receipts|reaction/);
  restart();
  assert.deepEqual((await read(defend)).forest,cut.forest);
  await act(defend,'forest',opts,409);
  assert.equal((await read(attack)).forest.self.cards.length,8);
});

// Seed a real persisted room so the router, streams and timer use identical
// credentials and a reproducible three-target fight across service restarts.
async function huntRoom(t, setup) {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const {create,restart,checkpoint}=fixture(t,true);
  const api=await create({gameId:'forest'}),keys=new Map();
  for(let i=1;i<=9;i++){
    const {state,token}=await api.call('/join',{name:'玩家'+i});
    keys.set(state.me,token);
    await api.act(token,'ready',{ready:true});
  }
  await api.run('forest',{op:'start'});
  let attacker,targets;
  restart(dir=>{
    const db=createStorage(dir);
    try{
      const [room]=db.load(),f=room.game.forest;
      const a=f.people.find(p=>p.identity==='♠K');
      const victims=f.people.filter(p=>p.identity[1]==='Q');
      attacker=a.id;
      targets=victims.map(p=>p.id);
      Object.assign(f,{actor:a.id,stage:'hunt',index:0,
        order:[a.id,...f.people.filter(p=>p!==a).map(p=>p.id)]});
      setup(room,f,a,victims);
      db.save(room);
    } finally { db.close(); }
  });
  const {match,step}=(await api.read()).forest;
  const attack=ids=>api.act(keys.get(attacker),'forest',{match,step,nonce:'attack',op:'attack',targets:ids});
  return {...api,attack,keys,attacker,targets,match,step,restart,checkpoint,tick:ms=>t.mock.timers.tick(ms)};
}

const forestTimings={
  autoAdvance:false, autoHunt:false, resultMs:1400, cueMs:900,
  seconds:{free:6,first:4,hunt:7,retry:2,extra:3,goat:5,dodge:8,tail:9,auction:11,move:13}
};
const advanceForest=({forest,version})=>({op:'advance',match:forest.match,step:forest.step,expectedVersion:version});

test('森林默认自由阶段自动结束，捕食到时仍可操作，最后一次补问由房主处理后等待开始竞拍',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const tick=ms=>t.mock.timers.tick(ms);
  const {create,restart,checkpoint}=fixture(t,true);
  const {read,call,run,act}=await create({gameId:'forest'}),keys=new Map();
  for(let i=0;i<6;i++){
    const {state,token}=await call('/join',{name:'玩家'+i});
    await act(token,'ready',{ready:true});keys.set(state.me,token);
  }
  const start=await run('forest',{op:'start'});
  const skip=s=>act(keys.get(s.forest.actor),'forest',{
    op:'skip',step:s.forest.step,match:s.forest.match,nonce:'skip'
  });
  await run('forest',advanceForest(start),409);
  tick(300000);
  const first=await read();
  assert.equal(first.forest.stage,'hunt');
  await run('forest',advanceForest(first),409);
  tick(35000);
  checkpoint();restart();tick(20000);
  assert.equal((await read()).version,first.version);
  await skip(first);
  for(let i=1;i<11;i++)await skip(await read());
  const last=await read();
  assert.equal(last.forest.stage,'retry');
  assert.equal(last.forest.index,5);
  const key=keys.get(last.forest.actor);
  tick(50000);
  assert.equal((await read(key)).forest.self.hp,20);
  const waiting=await run('forest',advanceForest(last));
  assert.equal((await read(key)).forest.self.hp,18);
  assert.deepEqual(waiting.forest.waiting,{stage:'auction',round:1,n:2});
  assert.equal(waiting.deadline,null);
  assert.equal(waiting.forest.auction,undefined);
  restart();tick(50000);
  assert.deepEqual((await read()).forest,waiting.forest);
  await run('forest',advanceForest(last),409);
  const auction=await run('forest',advanceForest(waiting));
  assert.equal(auction.forest.stage,'auction');
  assert.equal(auction.deadline,Date.now()+10000);
  await run('forest',advanceForest(auction),409);
  await act(key,'forest',{op:'bid',price:1,step:auction.forest.step,match:auction.forest.match,nonce:'bid'});
  for(let i=0;i<5;i++)tick(10000);
  const move=await read();
  assert.equal(move.forest.stage,'move');
  assert.equal(move.deadline,Date.now()+30000);
  tick(29999);
  assert.equal((await read()).version,move.version);
  tick(1);
  assert.equal((await read()).forest.stage,'free');
});

test('森林默认断尾超时不做决定，房主处理后播完战果，重启后等待进入下一点数',async t=>{
  const {attack,targets,read,run,tick,restart}=await huntRoom(t,(room,f,a,[b])=>{
    room.round=f.round=4;f.n=6;
    f.order.push(f.order.shift());f.index=f.order.length-1;
    b.skills=[17];
  });
  const ask=await attack([targets[0]]);
  assert.equal(ask.forest.stage,'tail');
  tick(24000);
  assert.equal((await read()).version,ask.version);
  const win=await run('forest',advanceForest(ask));
  assert.equal(win.forest.result.event.hunt.outcome,'win');
  await run('forest',advanceForest(win),409);
  restart();
  tick(3000);
  const waiting=await read();
  assert.deepEqual(waiting.forest.waiting,{stage:'hunt',round:4,n:7});
  assert.equal(waiting.forest.n,6);
  assert.equal(waiting.deadline,null);
  restart();tick(30000);
  assert.deepEqual(await read(),waiting);
  const resumed=await run('forest',advanceForest(waiting));
  assert.equal(resumed.forest.n,7);
  assert.equal(resumed.deadline,Date.now()+30000);
});

test('森林房间时限按桌保存，旧版大厅、撤销、重启和重新开局均保留设置',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const {create,restart}=fixture(t,true);
  const {state,read,run,call,act}=await create({gameId:'forest'});
  assert.deepEqual(state.forestRules,defaultForestRules);
  assert.equal(state.forestRules.autoAdvance,true);
  assert.equal(state.forestRules.autoHunt,false);
  const settings=forest=>({capacity:6,prefs:{plaza:false,forest}});
  const timers=forestTimings.seconds;
  await run('settings',settings(null),400);
  await run('settings',settings({}),400);
  for(const invalid of [{autoAdvance:'false'}, {autoHunt:'false'}, {autoHunt:undefined}, {seconds:{...timers,wrong:3}},
    {seconds:{...timers,hunt:1.5}}, {seconds:{...timers,free:0}}, {seconds:{...timers,move:3601}},
    {seconds:{free:3}}, {cueMs:499}, {resultMs:10001}, {resultMs:505}, {stage:'waiting'}]){
    await run('settings',settings({...forestTimings,...invalid}),400);
  }
  const other=await create({gameId:'forest'});
  await run('settings',settings(forestTimings));
  assert.deepEqual((await read()).forestRules,forestTimings);
  assert.deepEqual((await other.read()).forestRules,defaultForestRules);
  assert.deepEqual((await run('undo')).forestRules,defaultForestRules);
  restart();
  assert.deepEqual((await run('redo')).forestRules,forestTimings);
  await run('settings',{capacity:6,prefs:{plaza:true}});
  restart();
  const {state:player,token}=await call('/join',{name:'青杉'});
  assert.equal(player.prefs,undefined);
  assert.deepEqual(player.forestRules,forestTimings);
  await act(token,'settings',settings(defaultForestRules),403);
  const fast={...forestTimings,autoAdvance:true,autoHunt:true};
  await run('settings',settings(fast));
  await act(token,'ready',{ready:true});
  const keys=new Map([[player.me,token]]);
  for(let i=0;i<5;i++){
    const {state,token}=await call('/join',{name:'玩家'+i});
    keys.set(state.me,token);await act(token,'ready',{ready:true});
  }
  const start=await run('forest',{op:'start'});
  await run('settings',settings(defaultForestRules),409);
  await run('forest',advanceForest(start),409);
  assert.equal(start.deadline,Date.now()+6000);
  t.mock.timers.tick(6000);
  const hunt=await read();
  assert.equal(hunt.forest.stage,'hunt');
  assert.equal(hunt.deadline,Date.now()+7000);
  t.mock.timers.tick(7000);
  await act(keys.get(hunt.forest.actor),'forest',{op:'skip',match:hunt.forest.match,step:hunt.forest.step,nonce:'late'},409);
  for(let i=0;i<200;i++){
    const next=await read();
    if(next.phase==='ended')break;
    const {stage}=next.forest;
    assert.equal(next.deadline,Date.now()+fast.seconds[stage]*1000);
    t.mock.timers.tick(next.deadline-Date.now());
  }
  assert.equal((await read()).phase,'ended');
  assert.deepEqual((await run('reset')).forestRules,fast);
});

test('森林手动推进到时仍可操作，确认完毕和跨阶段时等待房主，出价后重新计时',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const tick=ms=>t.mock.timers.tick(ms);
  const {create,restart,checkpoint}=fixture(t,true);
  const {read,act,call,run}=await create({gameId:'forest'}),keys=new Map();
  await run('settings',{capacity:6,prefs:{forest:forestTimings,plaza:false}});
  for(let i=0;i<6;i++){
    const {state,token}=await call('/join',{name:'玩家'+i});
    keys.set(state.me,token);await act(token,'ready',{ready:true});
  }
  const start=await run('forest',{op:'start'});
  const {match,step}=start.forest;
  await act([...keys.values()][0],'forest',advanceForest(start),403);
  tick(7000);
  assert.equal((await read()).version,start.version);
  checkpoint();
  restart(()=>tick(30000));
  assert.equal((await read()).deadline,Date.now());
  for(const key of keys.values())await act(key,'forest',{op:'done',done:true,match,step,nonce:'done'});
  const waiting=await read();
  assert.deepEqual(waiting.forest.waiting,{stage:'hunt',round:1,n:2});
  assert.equal(waiting.forest.actor,null);
  assert.equal(waiting.deadline,null);
  assert.equal(waiting.remaining,null);
  assert.doesNotMatch(JSON.stringify(waiting.forest),/随机抽中|先手/);
  await act([...keys.values()][0],'forest',{op:'done',done:false,match,step:waiting.forest.step,nonce:'late'},409);
  restart();tick(123000);
  assert.deepEqual(await read(),waiting);
  await run('forest',{...advanceForest(waiting),match:'bad'},409);
  const first=await run('forest',advanceForest(waiting));
  assert.equal(first.deadline,Date.now()+7000);
  await run('forest',advanceForest(waiting),409);
  await run('forest',advanceForest(first),409);
  tick(9000);
  assert.equal((await read()).version,first.version);
  await act(keys.get(first.forest.actor),'forest',{op:'skip',nonce:'late',match,step:first.forest.step});
  const second=await read();
  assert.equal(second.forest.stage,'hunt');
  assert.equal(second.deadline,Date.now()+7000);
  tick(7000);
  const third=await run('forest',advanceForest(second));
  assert.equal(third.forest.index,2);
  for(let i=2;i<12;i++){
    const {forest,deadline}=await read();
    assert.equal(forest.stage,i<6?'hunt':'retry');
    assert.equal(deadline,Date.now()+(i<6?7000:2000));
    await act(keys.get(forest.actor),'forest',{op:'skip',nonce:'pass',match,step:forest.step});
  }
  const before=await read();
  assert.deepEqual(before.forest.waiting,{stage:'auction',round:1,n:2});
  assert.equal(before.forest.auction,undefined);
  assert.equal(before.deadline,null);
  restart();
  const lot=await run('forest',advanceForest(before));
  assert.equal(lot.deadline,Date.now()+11000);
  const [a,b]=[...keys.values()];
  tick(12000);
  const d={op:'bid',price:1,nonce:'one',match,step:lot.forest.step};
  const one=await act(a,'forest',d);
  assert.equal(one.deadline,Date.now()+11000);
  await run('forest',advanceForest(lot),409);
  tick(1000);
  await act(b,'forest',d,400);
  assert.equal((await read()).deadline,one.deadline);
  const two=await act(b,'forest',{...d,price:2});
  assert.equal(two.deadline,Date.now()+11000);
  for(let i=0;i<5;i++)await run('forest',advanceForest(await read()));
  const move=await read();
  assert.equal(move.forest.stage,'move');
  assert.equal(move.deadline,Date.now()+13000);
  const actor=move.forest.actor,other=move.forest.people.find(p=>p.id!==actor);
  await act(keys.get(actor),'forest',{op:'move',target:other.id,step:move.forest.step,match,nonce:'swap'});
  restart();
  const swapped=await read();
  assert.equal(swapped.forest.people.find(p=>p.id===actor).seat,other.seat);
  assert.deepEqual(swapped.forest.waiting,{stage:'free',round:2,n:3});
  assert.equal(swapped.round,1);
  const free=await run('forest',advanceForest(swapped));
  assert.equal(free.round,2);
  assert.equal(free.deadline,Date.now()+6000);
  const hunt=await run('forest',advanceForest(free));
  assert.equal(hunt.forest.stage,'hunt');
  assert.equal(hunt.deadline,Date.now()+7000);
});

test('森林手动推进跨段先播完胜负和技能，房主确认后才开始下一段的计时',async t=>{
  const {attack,targets,read,run,act,keys,match,tick,restart}=await huntRoom(t,(room,f,a,[b,c])=>{
    room.prefs={plaza:false,forest:forestTimings};
    room.round=f.round=4;f.n=6;
    f.order.push(f.order.shift());f.index=f.order.length-1;
    c.skills=[2,15,17,19];
  });
  const asked=await attack([targets[0]]),token=keys.get(targets[1]);
  assert.equal(asked.forest.stage,'goat');
  assert.equal(asked.deadline,Date.now()+5000);
  const react=state=>act(token,'forest',{op:'react',yes:true,nonce:'ok',match,step:state.forest.step});
  tick(9000);
  const goat=await react(asked);
  assert.equal(goat.forest.result.event.cue.skill,15);
  assert.equal(goat.deadline,Date.now()+900);
  await run('forest',advanceForest(goat),409);
  tick(900);tick(900);
  const tail=await read();
  assert.equal(tail.forest.stage,'tail');
  assert.equal(tail.deadline,Date.now()+9000);
  const win=await react(tail);
  assert.equal(win.deadline,Date.now()+1400);
  restart();
  tick(1400);
  assert.equal((await read()).forest.result.event.cue.skill,17);
  tick(900);
  const waiting=await read();
  assert.deepEqual(waiting.forest.waiting,{stage:'hunt',round:4,n:7});
  assert.equal(waiting.forest.n,6);
  assert.equal(waiting.deadline,null);
  restart();
  const first=await run('forest',advanceForest(waiting));
  assert.equal(first.forest.stage,'first');
  assert.equal(first.deadline,Date.now()+4000);
  assert.equal(first.forest.n,7);
  tick(4000);
  const hunt=await run('forest',advanceForest(first));
  assert.equal(hunt.forest.stage,'hunt');
  assert.equal(hunt.deadline,Date.now()+7000);
});

test('森林手动混合局到时后人机仍正常行动，真人可继续选择，等待期间没有后台任务',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const tick=ms=>t.mock.timers.tick(ms);
  const {create,restart}=fixture(t,true);
  const {read,call,run,act}=await create({gameId:'forest'});
  const timers={...forestTimings,seconds:{...forestTimings.seconds,free:1,hunt:1}};
  await run('settings',{capacity:6,prefs:{plaza:false,forest:timers}});
  const {token,state:{me}}=await call('/join',{name:'玩家'});
  await act(token,'ready',{ready:true});
  await run('fillBots');
  const {forest:{match,step}}=await run('forest',{op:'start'});
  for(let i=0;i<5;i++)tick(350);
  const free=await read(token);
  assert.equal(free.forest.people.filter(p=>p.done).length,5);
  assert.ok(free.deadline<Date.now());
  const ready=await act(token,'forest',{match,step,nonce:'done',op:'done',done:true});
  restart();tick(120000);
  assert.equal((await read()).version,ready.version);
  await run('forest',advanceForest(ready));
  let human=false,bot=false;
  for(let i=0;i<24;i++){
    const state=await read(),f=state.forest;
    if(f.stage==='waiting')break;
    if(f.result){tick(1400);continue}
    if(f.actor===me){
      human=true;
      tick(120000);
      assert.equal((await read()).version,state.version);
      await act(token,'forest',{match,step:f.step,nonce:'pass',op:'skip'});
    }else{
      bot=true;
      tick(1449);
      assert.equal((await read()).version,state.version);
      tick(1);
      assert.equal((await read()).version,state.version+1);
    }
  }
  assert.ok(human&&bot);
  const end=await read();
  assert.equal(end.forest.waiting.stage,'auction');
  tick(3600000);
  assert.equal((await read()).version,end.version);
});

test('森林手动全人机局按段等待，拍品只由房主结算，最后一段结束直接进入终局',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const {create}=fixture(t);
  const {run,call,read}=await create({gameId:'forest'});
  const screen=await call('/events');
  await run('settings',{capacity:10,prefs:{plaza:false,forest:forestTimings}});
  await run('fillBots');
  await run('forest',{op:'start'});
  let hunts=0,auctions=0,lots=0;
  for(let i=0;i<1000;i++){
    const state=screen.at(-1),f=state.forest;
    if(state.phase==='ended')break;
    if(f.waiting){
      if(f.waiting.stage==='hunt')hunts++;
      if(f.waiting.stage==='auction')auctions++;
      t.mock.timers.tick(20000);
      assert.equal(screen.at(-1),state);
      await run('forest',advanceForest(state));
    }else if(f.stage==='auction'){
      t.mock.timers.tick(20000);
      if(screen.at(-1)!==state)continue;
      await run('forest',advanceForest(state));
      lots++;
    }else{
      t.mock.timers.tick(2000);
      assert.ok(screen.at(-1).version>state.version);
    }
  }
  const done=await read();
  assert.equal(done.phase,'ended');
  assert.ok(hunts>=1);
  assert.equal(lots,auctions*5);
  assert.equal(done.deadline,null);
});

test('森林替罪羊先展示改向、尖刺，再开始断尾询问；胜负后单独播放断尾且重连不跳幕', async t=>{
  const {attack,targets,keys,attacker,act,match,read,tick,restart,checkpoint}=await huntRoom(t,(room,f,a,[b,c])=>{
    room.round=f.round=4;f.n=6;
    c.skills=[2,15,17];
  });
  const [target,substitute]=targets,token=keys.get(substitute);
  const ask=await attack([target]);
  assert.equal(ask.forest.stage,'goat');
  const react=step=>({match,step,op:'react',yes:true,nonce:'respond'+step});
  const first=await act(token,'forest',react(ask.forest.step));
  const {cue}=first.forest.result.event;
  assert.equal(first.forest.stage,'result');
  assert.deepEqual([cue.skill,cue.owner.id,cue.subject.id,cue.attacker.id,cue.defender.id,cue.target.id],
    [15,substitute,target,attacker,substitute,target]);
  assert.equal(first.deadline,Date.now()+1800);
  assert.doesNotMatch(JSON.stringify((await read()).forest),/尖刺|断尾|战胜|hp|cards|identity|strike|reaction/);
  await act(token,'forest',react(first.forest.step),409);
  tick(850);
  const note=await act(token,'forestNote',{id:match,revision:0,text:'私密推理记录'});
  assert.equal(note.deadline,first.deadline);
  assert.doesNotMatch(JSON.stringify(await read()),/私密推理记录/);
  checkpoint();restart(()=>tick(50000));
  const restored=await read(token);
  assert.deepEqual(restored.forest,note.forest);
  assert.equal(restored.deadline,Date.now()+950);
  tick(950);
  const spike=await read(token);
  assert.equal(spike.forest.result.event.cue.skill,2);
  assert.equal(spike.forest.result.event.cue.hitId,cue.hitId);
  assert.equal(spike.forest.self.reaction,undefined);
  assert.equal(spike.deadline,Date.now()+1800);
  tick(1800);
  const tail=await read(token);
  assert.equal(tail.forest.stage,'tail');
  assert.equal(tail.deadline,Date.now()+8000);
  assert.equal(tail.forest.self.reaction.loss,6);
  const win=await act(token,'forest',react(tail.forest.step));
  assert.equal(win.forest.result.event.hunt.hitId,cue.hitId);
  assert.equal(win.forest.result.event.hunt.outcome,'win');
  assert.equal(win.deadline,Date.now()+3000);
  assert.doesNotMatch(JSON.stringify((await read()).forest),/断尾|弃掉号码卡/);
  tick(3000);
  const cut=await read();
  assert.equal(cut.forest.result.event.cue.skill,17);
  assert.equal(cut.deadline,Date.now()+1800);
  tick(1800);
  const next=await read(token);
  assert.equal(next.forest.stage,'hunt');
  assert.equal(next.deadline,Date.now()+30000);
  assert.equal(next.forest.self.cards.length,7);
  assert.equal(next.forest.self.notebook.text,'私密推理记录');
  assert.deepEqual(next.forest.events.filter(e=>(e.cue||e.hunt)?.hitId===cue.hitId)
    .map(e=>e.cue?.skill??e.hunt.outcome),[15,2,'win',17]);
});

test('森林三连击逐击展示，下一击的断尾询问和计时不能提前出现，重启不重复结算', async t=>{
  const {read,call,act,run,keys,attack,attacker,targets,match,step,tick,restart,checkpoint}=await huntRoom(t,(room,f,a,[b,c])=>{
    room.prefs={plaza:false,forest:autoForestRules};
    room.round=f.round=4;f.n=6;
    a.skills=[13];b.hp=1;c.skills=[17];
  });
  const screen=await call('/events');
  const [b,c,d]=targets,me=keys.get(c);
  const opening=await attack(targets);
  assert.equal(opening.forest.result.event.cue.skill,13);
  assert.equal(opening.deadline,Date.now()+1800);
  tick(1800);
  const first=await read(keys.get(attacker));
  assert.equal(first.forest.stage,'result');
  assert.equal(first.forest.step,step+2);
  assert.equal(first.forest.actor,null);
  assert.deepEqual(first.forest.order,[]);
  assert.equal(first.forest.result.event.hunt.target.id,b);
  assert.equal(first.forest.result.total,2);
  assert.equal(first.forest.self.hp,20);
  assert.equal(first.forest.self.cards.length,9);
  assert.equal(first.forest.self.receipts.length,0);
  assert.equal(first.deadline,Date.now()+3000);
  assert.equal((await read(keys.get(b))).forest.self.hp,1);
  assert.ok(screen.at(-1).forest.people.every(p=>p.alive));
  assert.doesNotMatch(JSON.stringify(screen.at(-1).forest),/identity|cards|receipts|"hp"|reaction|strike|"next"/);
  assert.equal((await read(me)).forest.self.reaction,undefined);
  for(const invalidStep of [step,step+1,step+2]){
    await act(me,'forest',{op:'react',yes:true,match,step:invalidStep,nonce:'early'},409);
  }
  await run('pause',{},409);
  tick(2999);
  assert.equal((await read()).version,first.version);
  tick(1);
  const tail=await read(me);
  assert.equal(tail.forest.stage,'tail');
  assert.equal(tail.forest.self.reaction.defender,c);
  assert.equal(tail.deadline,Date.now()+8000);
  assert.equal(tail.forest.people.find(p=>p.id===b).alive,false);
  tick(8000);
  const second=await read(me);
  assert.equal(second.forest.stage,'result');
  assert.equal(second.forest.step,step+4);
  assert.equal(second.forest.result.index,0);
  assert.equal(second.forest.result.total,2);
  assert.equal(second.forest.result.event.hunt.target.id,c);
  assert.equal(second.forest.self.reaction,undefined);
  assert.equal(second.forest.self.hp,20);
  assert.equal(second.deadline,Date.now()+3000);
  assert.deepEqual(second.forest.events.filter(e=>e.hunt).map(e=>e.hunt.target.id),[b,c]);
  assert.deepEqual((await call('/events')).at(-1).forest,screen.at(-1).forest);
  tick(500);
  checkpoint();
  restart(()=>tick(15000));
  const resumed=await read(me);
  assert.deepEqual(resumed.forest,second.forest);
  assert.equal(resumed.deadline,Date.now()+2500);
  tick(2500);
  const third=await read();
  assert.equal(third.forest.stage,'result');
  assert.equal(third.forest.result.index,1);
  assert.equal(third.forest.result.total,2);
  assert.equal(third.forest.result.event.hunt.target.id,d);
  assert.equal(third.forest.result.event.hunt.action,first.forest.result.event.hunt.action);
  assert.equal(third.deadline,Date.now()+3000);
  tick(3000);
  const next=await read(me);
  assert.equal(next.forest.stage,'hunt');
  assert.equal(next.forest.step,step+6);
  assert.equal(next.forest.self.hp,14);
  assert.equal((await read(keys.get(attacker))).forest.self.hp,41);
  assert.deepEqual(next.forest.events.filter(e=>e.hunt).map(e=>e.hunt.target.id),[b,c,d]);
  assert.equal(next.deadline,Date.now()+30000);
});

for(const round of [1,4])test('森林捕食结果展示完才公布'+(round===1?'竞拍顺序并计时':'终局排名和身份'),async t=>{
  const {run,attack,targets,read,tick,restart}=await huntRoom(t,(room,f,a)=>{
    room.prefs={plaza:false,forest:autoForestRules};
    room.round=f.round=round;f.n=round===1?2:7;
    f.order.push(f.order.shift());
    f.index=f.order.length-1;
  });
  await attack([targets[0]]);
  restart();
  const view=await read();
  assert.equal(view.phase,'forest');
  assert.equal(view.forest.stage,'result');
  assert.deepEqual(view.forest.result.event,view.forest.events.at(-1));
  assert.doesNotMatch(JSON.stringify(view.forest),/identity|"hp"|rank|获胜|进化竞拍|auction|lots/);
  await run('reset',{},409);
  tick(3000);
  const next=await read();
  assert.equal(next.forest.result,undefined);
  if(round===1){
    assert.equal(next.forest.stage,'auction');
    assert.equal(next.deadline,Date.now()+10000);
    assert.equal(next.forest.auction.lots.length,5);
  }else{
    assert.equal(next.phase,'ended');
    assert.equal(next.deadline,null);
    assert.ok(next.forest.people.every(p=>p.identity&&Number.isInteger(p.hp)));
  }
});

test('森林大厅默认 10 人，扩容和缩容保留成员、回座码与人机，撤销后可读档', async t => {
  const {create, restart} = fixture(t, true);
  const {run, call, act, read, state} = await create({gameId:'forest'});
  assert.equal(state.capacity, 10);
  const a = await call('/join', {name:'青杉',seat:10});
  await act(a.token,'ready',{ready:true});
  await act(a.token,'seat',{seat:11},400);
  await act(a.token,'addBot',{expectedVersion:(await read()).version},403);
  await run('addBot',{seat:11},400);
  const mixed = await run('fillBots');
  assert.equal(mixed.players.length, 10);
  assert.equal(mixed.players.filter(p=>p.bot&&p.ready).length, 9);
  await call('/join',{name:'满座'},null,409);
  await run('capacity',{capacity:9},409);
  await run('capacity',{capacity:14});
  const big = await run('fillBots');
  assert.deepEqual(big.players.map(p=>p.seat), Array.from({length:14},(_,i)=>i+1));
  assert.equal(new Set(big.players.map(p=>p.name)).size,14);
  assert.doesNotMatch(JSON.stringify(big),/undefined/);
  await call('/recover',{seat:14,request:true},null,403);
  const bot = big.players.at(-1);
  await run('remove',{id:bot.id});
  await run('undo');
  for (const p of big.players.slice(0,8)) await run('remove',{id:p.id});
  const pending = await call('/recover',{seat:10,request:true});
  const small = await run('settings',{capacity:6,prefs:{plaza:true}});
  assert.deepEqual(small.players.map(p=>p.seat), [1,2,3,4,5,6]);
  assert.ok(small.players.some(p=>p.id===bot.id&&p.bot));
  assert.ok(small.players.every(p=>p.ready));
  await call('/recover',{ticket:pending.ticket},null,410);
  restart();
  const original = await run('undo');
  assert.equal(original.capacity,14);
  assert.deepEqual(original.players.map(p=>p.seat),[9,10,11,12,13,14]);
  restart();
  const again = await run('redo');
  assert.deepEqual(again.players,small.players);
  const seat = again.players.find(p=>p.id===a.state.me).seat;
  const back = await call('/recover',{seat,code:a.state.recoveryCode});
  assert.equal(back.state.me,a.state.me);
  assert.equal(back.state.capacity,6);
  assert.equal((await create({gameId:'forest'})).state.capacity,10);
});

test('森林混合局 · 人机分步准备和回复交易，房主离线仍会捕食，到真人停下', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const tick=ms=>t.mock.timers.tick(ms);
  const {create,restart}=fixture(t,true);
  const {run,call,act,read}=await create({gameId:'forest'});
  const {token,state:{me}}=await call('/join',{name:'青杉'});
  await run('fillBots');
  await run('forest',{op:'start'},409);
  await act(token,'ready',{ready:true});
  const screen=await call('/events');
  const start=await run('forest',{op:'start'});
  const ready=s=>s.forest.people.filter(p=>p.done).length;
  assert.equal(ready(start),0);
  tick(350);
  assert.equal(ready(screen.at(-1)),1);
  for(let i=1;i<9;i++)tick(350);
  const waiting=await read(token),f=waiting.forest;
  assert.equal(ready(waiting),9);
  assert.equal(waiting.deadline,start.deadline);
  assert.equal(f.people.filter(p=>p.bot).length,9);
  const bot=f.people.find(p=>p.bot);
  const send=(op,fields={})=>act(token,'forest',{op,step:f.step,match:f.match,nonce:op,...fields});
  const give={hp:1,cards:[]},want={hp:0,cards:[bot.seat]};
  await send('offer',{to:bot.id,give,want});
  tick(1450);
  const offer=(await read(token)).forest.self.offers[0];
  assert.deepEqual(offer.confirmed,[bot.id]);
  assert.equal((await send('confirm',{id:offer.id,version:offer.version})).forest.self.hp,19);
  assert.doesNotMatch(JSON.stringify(screen),/notebook|confirmed|receipts|"identity"|"cards"/);
  const hunt=await send('done',{done:true});
  assert.equal(hunt.forest.stage,'hunt');
  await run('botAct',{},409);
  await run('forest',{op:'skip',step:hunt.forest.step,match:f.match,nonce:'fake'},403);
  restart();
  for(let i=0;i<10;i++){
    const prev=await read();
    if(prev.forest.actor===me)break;
    assert.equal(prev.forest.stage,'hunt');
    tick(1449);
    assert.equal((await read()).version,prev.version);
    tick(1);
    const next=await read();
    assert.equal(next.version,prev.version+1);
    assert.equal(next.forest.step,prev.forest.step+1);
    assert.ok(!next.forest.self);
    if(next.forest.stage==='result'){
      assert.equal(next.forest.actor,null);
      assert.equal(next.forest.result.event.hunt.attacker.id,prev.forest.actor);
      tick(2999);
      assert.equal((await read()).version,next.version);
      tick(1);
      const turn=await read();
      assert.equal(turn.forest.step,next.forest.step+1);
      assert.equal(turn.deadline,Date.now()+30000);
    }
  }
  const mine=await read(token);
  assert.equal(mine.forest.actor,me);
  tick(5000);
  assert.equal((await read()).version,mine.version);
  assert.equal(mine.forest.self.hp>0,true);
  assert.ok(mine.forest.self.notebook);
});

test('森林全人机演示 · 服务器从开局推进至终局，逐次竞价且可重开',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const {create}=fixture(t);
  const {run,call,read}=await create({gameId:'forest'});
  const screen=await call('/events');
  const full=await run('fillBots');
  assert.ok(full.players.every(p=>p.bot));
  const start=await run('forest',{op:'start'});
  let state=start, bids=0,hunts=0;
  for(let i=0;i<3000&&state.phase!=='ended';i++){
    const before=state;
    t.mock.timers.tick(500);
    state=screen.at(-1);
    if(state.version===before.version)continue;
    assert.equal(state.version,before.version+1);
    assert.equal(state.forest.self,undefined);
    if(before.forest.stage==='hunt')hunts++;
    if(before.forest.stage==='auction'&&state.forest.step===before.forest.step){
      assert.ok(state.forest.auction.price>before.forest.auction.price);
      assert.equal(state.deadline,Date.now()+10000);
      bids++;
    }
  }
  assert.equal(state.phase,'ended');
  assert.ok(hunts>=10&&bids>0);
  assert.ok(state.forest.people.every(p=>p.bot&&p.identity&&Number.isInteger(p.hp)));
  assert.deepEqual((await read()).forest,state.forest);
  const lobby=await run('reset');
  assert.equal(lobby.capacity,10);
  assert.equal(lobby.players.length,0);
  t.mock.timers.tick(300000);
  assert.equal((await read()).version,lobby.version);
  await run('fillBots');
  assert.notEqual((await run('forest',{op:'start'})).forest.match,start.forest.match);
});

const {defaults:classicSettings} = require('../public/match-settings.js');
const {defaultTwinRules} = require('../public/twin-rules.js');
const twinPrefs = { ...classicSettings, map:'twins', twins:defaultTwinRules, autoAdvance:false };
const twinBuild = {strength:4,speed:4,load:2,start:'W32',item:'cloak'};
const twinRequest = (state,op,fields={}) => ({
  match:state.twins.match, step:state.twins.step, expectedVersion:state.version, op, ...fields
});

function checkTwinOrder(state) {
  const {seats,turnOrder} = state.twins;
  const {revealed,pending} = state.initiative;
  assert.equal(pending,false);
  assert.deepEqual(revealed.map(r=>r.back).sort((a,b)=>a-b),seats.map((_,i)=>i));
  const order = revealed.slice().sort((a,b)=>a.rank-b.rank);
  assert.deepEqual(order.map(r=>r.rank),seats.map(p=>p.id));
  assert.deepEqual(order.map(r=>r.seat),turnOrder.map(id=>seats[id-1].seat));
}

test('双塔在禁闭逃杀大厅选图，经典默认不变，切图和缩容撤销后仍能回到 14 号座位', async t => {
  const {create,restart} = fixture(t,true);
  const {state,run,read,call,act,host} = await create({});
  assert.equal(state.gameId,'escape-hunt');
  assert.equal(state.map ?? 'classic','classic');
  assert.equal(state.twins,undefined);
  await run('capacity',{capacity:14},400);
  await run('demo',{map:'twins'},409);
  for (const patch of [
    {map:'unknown'}, {guided:false}, {rounds:5}, {turn:0}, {talk:0}, {autoAdvance:1}, {skipDiscussion:1},
    {twins:undefined}, {twins:{...defaultTwinRules,auction:true}},
    {twins:{...defaultTwinRules,mask:0}}, {twins:{...defaultTwinRules,extra:true}}
  ]) await run('settings',{capacity:10,prefs:{...twinPrefs,...patch}},400);
  for (const capacity of [1,2.5,15]) await run('settings',{capacity,prefs:twinPrefs},400);
  const switched = await run('settings',{capacity:14,prefs:twinPrefs});
  assert.deepEqual(switched.twinRules,defaultTwinRules);
  assert.equal(switched.twinRules.gas,false);
  assert.equal(switched.map,'twins');
  assert.equal((await read()).gameId,'escape-hunt');
  await run('start',{},409);
  await run('start',{map:'twins'},409);
  await call('/join',{name:'越界',seat:15},null,400);
  const a = await call('/join',{name:'青梅',seat:14});
  await act(a.token,'ready',{ready:true});
  await run('start',{map:'twins'},409);
  await run('addBot',{seat:13});
  await run('demo',{map:'twins'},409);
  const small = await run('capacity',{capacity:2});
  assert.deepEqual(small.players.map(p=>p.seat),[1,2]);
  assert.ok(small.players.every(p=>p.ready));
  await act(a.token,'seat',{seat:3},400);
  restart();
  const undo = await run('undo');
  assert.deepEqual(undo.players.map(p=>p.seat),[13,14]);
  assert.equal(undo.capacity,14);
  assert.equal((await run('redo')).capacity,2);
  await run('undo');
  const back = await call('/recover',{seat:14,code:a.state.recoveryCode});
  assert.equal(back.state.me,a.state.me);
  await read(a.token,401);
  const classic = await run('settings',{capacity:10,prefs:classicSettings});
  assert.equal(classic.map ?? 'classic','classic');
  assert.ok(classic.players.every(p=>p.seat<=10));
  assert.equal(classic.twinRules,undefined);
  restart();
  assert.deepEqual((await run('undo')).players.map(p=>p.seat),[13,14]);
  assert.equal((await read(host)).prefs.map,'twins');
  assert.equal((await run('redo')).capacity,10);
  await run('start',{map:'twins'},409);
});

test('双塔空房可开 2 至 14 人演示或补满人机，手动模式逐轮结算并可同房重开', async t => {
  const {create} = fixture(t);
  const {run,call} = await create({});
  for (let capacity=2; capacity<=14; capacity++) {
    await run('settings',{capacity,prefs:twinPrefs});
    if (capacity%2) await run('fillBots');
    let state = await run(capacity%2?'start':'demo',{map:'twins'});
    const {match} = state.twins;
    assert.equal(state.twins.stage,'build');
    assert.equal(state.players.length,capacity);
    assert.ok(state.players.every(p=>p.bot && p.ready && !p.name.includes('undefined')));
    assert.equal(new Set(state.players.map(p=>p.name)).size,capacity);
    await call('/recover',{seat:capacity,request:true},null,403);
    for (let i=0; i<6*(capacity+2) && state.phase!=='ended'; i++) {
      const {stage,ready,current,turnOrder} = state.twins;
      assert.ok(['build','move','report'].includes(stage));
      if (stage==='build') assert.equal(ready.length,capacity);
      if (stage==='move') {
        assert.deepEqual(turnOrder.slice().sort((a,b)=>a-b),state.twins.seats.map(p=>p.id));
        assert.deepEqual(ready,turnOrder.slice(0,ready.length));
        assert.equal(current,turnOrder[ready.length]??0);
      }
      const next = await run('twin',twinRequest(state,'advance'));
      assert.equal(next.twins.step,state.twins.step+1);
      assert.equal(next.twins.match,match);
      assert.equal(next.twins.results.length,state.twins.results.length+Number(stage==='move'&&!current));
      if (stage==='move' && current) assert.deepEqual(next.twins.ready,[...ready,current]);
      state = next;
    }
    assert.equal(state.phase,'ended');
    assert.equal(state.deadline,null);
    assert.equal(state.twins.replay.length,state.round);
    assert.equal(state.twins.ranks.length,capacity);
    assert.ok(state.twins.replay.every(r=>r.turns.length===capacity));
    const lobby = await run('reset');
    assert.equal(lobby.map,'twins');
    assert.equal(lobby.capacity,capacity);
    assert.deepEqual(lobby.players,[]);
    assert.equal(lobby.twins,undefined);
    assert.equal(lobby.undoLabel,'');
  }
});

test('双塔两部手机并行加点，每轮抽顺位再逐人行动，查货、改票和待结算行动能读档，六轮结束才公布路线', async t => {
  const {create,restart} = fixture(t,true);
  const {run,read,call,act,host} = await create({});
  const twins = {...defaultTwinRules, gas:true, engineer:false, auction:true, power:false, dynamic:false, bounty:false};
  await run('settings',{capacity:14,prefs:{...twinPrefs,twins}});
  const b = await call('/join',{name:'乙',seat:14});
  const a = await call('/join',{name:'甲',seat:2});
  let screen,owner,phone;
  const publicFrames = [];
  async function connect() {
    screen = await call('/events');
    owner = await call('/events',null,host);
    phone = await call('/events',null,a.token);
    publicFrames.push(screen,owner);
  }
  await connect();
  const start = await run('start',{map:'twins'});
  assert.equal(start.twins.self,0);
  assert.deepEqual(start.twins.seats.map(({id,seat})=>[id,seat]),[[1,2],[2,14]]);
  assert.equal(start.twins.engineer,0);
  const build = (token,fields) => act(token,'twin',twinRequest(start,'build',{build:{...twinBuild,...fields}}));
  await Promise.all([build(a.token,{}),build(b.token,{strength:3,speed:5,start:'E22',item:'flask'})]);
  const prepared = await read(host);
  assert.deepEqual([...prepared.twins.ready].sort(),[1,2]);
  assert.deepEqual(prepared.twins,screen.at(-1).twins);
  assert.equal(phone.at(-1).twins.me.item,'cloak');
  assert.equal((await read(b.token)).twins.me.item,'flask');
  await run('twin',twinRequest(start,'advance'),409);
  let state = await run('twin',twinRequest(prepared,'advance'));
  assert.deepEqual(state.twins.opening,{sites:[]});
  const paths = [['W22','W32','W22','W41','W22','W32'], ['E32','E22','E32','E43','E22','E32']];
  const votes = ['W8','E8','W7','E7','W6','E6'];
  const tokens = [a.token,b.token];
  for (let r=0; r<6; r++) {
    assert.equal(state.twins.stage,'deal');
    assert.equal(state.round,r+1);
    assert.equal(state.twins.current,0);
    assert.deepEqual(state.twins.turnOrder,[]);
    assert.deepEqual(state.initiative,{pending:true,revealed:[]});
    const first = await act(a.token,'twin',twinRequest(state,'draw',{back:1}));
    assert.equal(first.twins.stage,'deal');
    assert.equal(first.initiative.revealed.length,1);
    assert.equal(first.initiative.revealed[0].seat,2);
    assert.equal(first.initiative.revealed[0].back,1);
    await act(b.token,'twin',twinRequest(first,'draw',{back:1}),409);
    await act(a.token,'twin',twinRequest(first,'draw',{back:0}),409);
    const talk = await act(b.token,'twin',twinRequest(state,'draw',{back:0}));
    assert.equal(talk.twins.stage,'talk');
    checkTwinOrder(talk);
    state = await run('twin',twinRequest(talk,'advance'));
    assert.deepEqual(state.twins.turnOrder,talk.twins.turnOrder);
    for (const id of talk.twins.turnOrder) {
      assert.equal(state.twins.stage,'move');
      assert.equal(state.twins.current,id);
      const index = id-1, token = tokens[index], otherToken = tokens[1-index];
      const other = await read(otherToken);
      const move = {to:paths[index][r], ...(index===1&&r===1?{bid:2,level:4}:{})};
      const request = twinRequest(state,'move',{move});
      await act(otherToken,'twin',request,409);
      if (r===2 && index===0) {
        const counts = [screen.length,owner.length,phone.length];
        const scout = twinRequest(state,'scout',{to:'W23'});
        const privateView = await act(token,'twin',scout);
        assert.equal(privateView.twins.me.cash,3);
        assert.equal(privateView.twins.me.scout.cards.length,2);
        assert.equal(privateView.version,state.version);
        assert.deepEqual([screen.length,owner.length,phone.length],[counts[0],counts[1],counts[2]+1]);
        assert.deepEqual((await read(otherToken)).twins,other.twins);
        await act(token,'twin',scout,400);
        restart();
        await connect();
        assert.deepEqual((await read(token)).twins,privateView.twins);
      }
      const arrived = await act(token,'twin',request);
      assert.equal(arrived.version,state.version+1);
      assert.equal(arrived.twins.step,state.twins.step);
      assert.equal(arrived.twins.plan.to,move.to);
      assert.equal(arrived.twins.current,id);
      await act(token,'twin',request,409);
      await act(token,'twin',twinRequest(arrived,'done'),409);
      if (r>0) await act(token,'twin',twinRequest(arrived,'vote',{vote:votes[r-1]}),400);
      const voted = await act(token,'twin',twinRequest(arrived,'vote',{vote:'W5'}));
      assert.equal(voted.version,arrived.version+1);
      assert.equal(voted.twins.plan.vote,'W5');
      assert.equal(voted.twins.current,id);
      const changed = await act(token,'twin',twinRequest(voted,'vote',{vote:votes[r]}));
      assert.equal(changed.version,voted.version+1);
      assert.equal(changed.twins.plan.vote,votes[r]);
      assert.equal(changed.twins.step,state.twins.step);
      for (const viewer of [host,undefined,otherToken]) {
        const visible = (await read(viewer)).twins;
        assert.deepEqual(visible.plan,viewer===otherToken?other.twins.plan:undefined);
      }
      if (r===2 && index===0) {
        restart();
        await connect();
        assert.deepEqual((await read(token)).twins,changed.twins);
        assert.equal((await read(token)).twins.me.cash,3);
      }
      state = await act(token,'twin',twinRequest(changed,'done'));
      assert.equal(state.twins.step,changed.twins.step+1);
      assert.equal(state.twins.ready.at(-1),id);
      if (r===2 && state.twins.ready.length===1) {
        restart();
        await connect();
        assert.deepEqual((await read()).twins.ready,[id]);
      }
    }
    const committed = await read(host);
    assert.equal(committed.twins.current,0);
    assert.deepEqual(committed.twins.ready,committed.twins.turnOrder);
    assert.deepEqual(committed.twins, (await read()).twins);
    assert.deepEqual(committed.twins.replay,[]);
    assert.equal(committed.twins.results.length,r);
    state = await run('twin',twinRequest(committed,'advance'));
    assert.equal(state.twins.stage,r===5?'ended':'report');
    assert.deepEqual(state.twins.gas,votes.slice(0,r+1));
    assert.deepEqual(Object.keys(state.twins.results.at(-1)).sort(),['gas','news','now','round']);
    for (const [i,token] of [a.token,b.token].entries()) {
      const mine = (await read(token)).twins;
      assert.equal(mine.self,i+1);
      assert.equal(mine.results.at(-1).loc,paths[i][r]);
      if (r<5) assert.deepEqual(mine.replay,[]);
    }
    if (r<5) state = await run('twin',twinRequest(state,'advance'));
  }
  for (const frame of publicFrames.flat()) if (frame.twins && frame.phase!=='ended') {
    assert.doesNotMatch(JSON.stringify(frame.twins), /"(me|seed|pending|plan|vote|stock|turns|decisions|path|ledger|cash|item|origin|bag|load|speed|strength)":/);
  }
  assert.equal(state.phase,'ended');
  assert.equal(state.twins.replay.length,6);
  for (let i=0;i<2;i++) assert.deepEqual(state.twins.replay.map(r=>r.turns[i].loc),paths[i]);
  assert.equal(state.twins.replay[1].turns[1].stats.paid,2);
  assert.equal(state.twins.replay[2].turns[0].stats.inspected,'W23');
  restart();
  assert.deepEqual((await read()).twins,state.twins);
  const lobby = await run('reset');
  assert.equal(lobby.players.length,2);
  assert.ok(lobby.players.every(p=>!p.ready));
  assert.equal(lobby.twins,undefined);
  const again = await run('start',{map:'twins'});
  assert.notEqual(again.twins.match,start.twins.match);
  await act(a.token,'twin',twinRequest(again,'build',{match:start.twins.match,build:twinBuild}),409);
});

test('双塔同房出生按武力差扣血，禁止代选与越权，抵达后独立投票，整层受毒后首轮可决出胜者', async t => {
  const {create} = fixture(t);
  const {run,call,act,host,read} = await create({});
  await run('settings',{capacity:2,prefs:{...twinPrefs,skipDiscussion:true}});
  const a = await call('/join',{name:'甲'});
  const b = await call('/join',{name:'乙'});
  await act(a.token,'start',{map:'twins',expectedVersion:b.state.version},403);
  const start = await run('start',{map:'twins'});
  await call('/join',{name:'迟到'},null,409);
  await run('settings',{capacity:3,prefs:twinPrefs},409);
  await act(host,'pause',{phase:'twins',round:1},409);
  await run('twin',twinRequest(start,'auto'),403);
  await run('twin',twinRequest(start,'advance'),409);
  await run('twin',twinRequest(start,'advance',{force:true}),409);
  await act(a.token,'twin',twinRequest(start,'auto'),409);
  await act(b.token,'twin',twinRequest(start,'advance',{force:true}),403);
  await act(a.token,'twin',twinRequest(start,'move',{move:{to:'W22'}}),409);
  for (const patch of [{start:'W23'}, {speed:0,load:6}, {load:4}, {item:'knife'}]) {
    await act(a.token,'twin',twinRequest(start,'build',{build:{...twinBuild,...patch}}),400);
  }
  assert.equal((await read()).version,start.version);
  const request = twinRequest(start,'build',{build:{...twinBuild,strength:9,speed:1,load:0}});
  const first = await act(a.token,'twin',request);
  await act(a.token,'twin',request,409);
  const edited = await act(a.token,'twin',twinRequest(first,'build',{build:{...twinBuild,start:'E22'}}));
  assert.equal(edited.twins.me.loc,'E22');
  assert.equal(edited.twins.me.power,twinBuild.strength);
  assert.deepEqual(edited.twins.ready,[1]);
  assert.equal((await read(host)).twins.me,undefined);
  await act(a.token,'twin',twinRequest(edited,'build',{build:request.build}));
  const built = await act(b.token,'twin',twinRequest(start,'build',{build:{
    ...twinBuild,strength:0,speed:1,load:9,item:'flask'
  }}));
  const deal = await run('twin',twinRequest(built,'advance'));
  assert.equal(deal.twins.stage,'deal');
  assert.deepEqual(deal.twins.opening.sites,['W32']);
  assert.deepEqual(deal.twins.players.map(p=>p.hp),[10,1]);
  assert.equal(deal.twins.players.filter(p=>p.slots).length,0);
  await act(a.token,'twin',request,409);
  await run('twin',twinRequest(deal,'draw',{back:0}),403);
  await run('twin',twinRequest(deal,'advance',{force:true}),409);
  for (const back of [-1,0.5,2,'1']) await act(a.token,'twin',twinRequest(deal,'draw',{back}),400);
  const partial = await act(a.token,'twin',twinRequest(deal,'draw',{back:0}));
  const moving = await act(b.token,'twin',twinRequest(partial,'draw',{back:1}));
  assert.equal(moving.twins.stage,'move');
  checkTwinOrder(moving);
  let all = moving;
  for (const id of moving.twins.turnOrder) {
    const [token,other] = id===1?[a.token,b.token]:[b.token,a.token];
    const choose = twinRequest(all,'move',{move:{to:'W22'}});
    assert.equal(all.twins.current,id);
    await run('twin',twinRequest(all,'advance'),409);
    await run('twin',twinRequest(all,'advance',{force:true}),409);
    await act(token,'twin',twinRequest(all,'auto'),409);
    await act(token,'twin',twinRequest(all,'vote',{vote:'W2'}),409);
    await act(token,'twin',twinRequest(all,'done'),409);
    await act(other,'twin',choose,409);
    for (const fields of [{step:1},{match:'old'},{expectedVersion:start.version},{expectedVersion:all.version+1}]) {
      await act(token,'twin',{...choose,...fields},409);
    }
    for (const extra of [{to:'W32'},{to:'E22'},{use:true},{vote:'W2'},{service:'rush'},{bid:1,level:2}]) {
      await act(token,'twin',twinRequest(all,'move',{move:{to:'W22',...extra}}),400);
    }
    await act(token,'twin',twinRequest(all,'scout',{to:'W23'}),400);
    assert.equal((await read(host)).version,all.version);
    const arrived = await act(token,'twin',choose);
    await act(other,'twin',twinRequest(arrived,'vote',{vote:'W2'}),409);
    await act(token,'twin',twinRequest(arrived,'vote',{vote:'E9'}),400);
    await act(token,'twin',twinRequest(arrived,'done'),409);
    const voted = await act(token,'twin',twinRequest(arrived,'vote',{vote:'W2'}));
    await act(other,'twin',twinRequest(voted,'done'),409);
    all = await act(token,'twin',twinRequest(voted,'done'));
    await act(token,'twin',twinRequest(voted,'done'),409);
  }
  assert.equal(all.twins.current,0);
  await run('twin',twinRequest(moving,'advance'),409);
  const done = await run('twin',twinRequest(all,'advance'));
  assert.equal(done.phase,'ended');
  assert.equal(done.round,1);
  assert.equal(done.deadline,null);
  assert.equal(done.twins.replay.length,1);
  assert.deepEqual(done.twins.gas,['W2','E2']);
  assert.deepEqual(done.twins.ranks.map(({id,hp,rank})=>[id,hp,rank]),[[1,9,1],[2,0,2]]);
  await run('twin',twinRequest(done,'advance'),409);
  await run('reset',{expectedVersion:moving.version},409);
  assert.equal((await run('reset')).players.length,2);
});

test('双塔暗影仍抽顺位和移动，免投毒气票，其他人不能改投已污染楼层的另一塔', async t => {
  const {create} = fixture(t);
  const {run,call,act} = await create({});
  await run('settings',{capacity:3,prefs:{...twinPrefs,skipDiscussion:true}});
  const tokens = [];
  for (const name of ['甲','乙','丙']) tokens.push((await call('/join',{name})).token);
  let state = await run('start',{map:'twins'});
  const builds = [
    {...twinBuild,strength:9,speed:1,load:0},
    {...twinBuild,strength:0,speed:1,load:9},
    {...twinBuild,start:'E72'}
  ];
  for (const [index,token] of tokens.entries()) {
    state = await act(token,'twin',twinRequest(state,'build',{build:builds[index]}));
  }
  for (const round of [1,2]) {
    state = await run('twin',twinRequest(state,'advance'));
    assert.equal(state.twins.stage,'deal');
    for (const [back,token] of tokens.entries()) {
      state = await act(token,'twin',twinRequest(state,'draw',{back}));
    }
    checkTwinOrder(state);
    const destinations = round===1?['W22','W22','E62']:['W32','W52','E72'];
    for (const id of state.twins.turnOrder) {
      const token = tokens[id-1], to = destinations[id-1];
      state = await act(token,'twin',twinRequest(state,'move',{move:{to}}));
      if (round===2 && id===2) {
        assert.equal(state.twins.me.shadow,true);
        await act(token,'twin',twinRequest(state,'vote',{vote:'W8'}),409);
      } else {
        if (round===2) await act(token,'twin',twinRequest(state,'vote',{vote:'E2'}),400);
        state = await act(token,'twin',twinRequest(state,'vote',{vote:round===1?'W2':'W8'}));
      }
      state = await act(token,'twin',twinRequest(state,'done'));
    }
    state = await run('twin',twinRequest(state,'advance'));
    assert.equal(state.twins.stage,'report');
    assert.equal(state.twins.players[1].shadow,true);
  }
  assert.deepEqual(state.twins.gas,['W2','E2','W8','E8']);
});

test('双塔整层投票并列时两层都放毒，所有楼层已有毒气后活人也免投', async t => {
  const {create} = fixture(t);
  const {run,call,act} = await create({});
  await run('settings',{capacity:2,prefs:{...twinPrefs,skipDiscussion:true}});
  const tokens = [(await call('/join',{name:'甲'})).token,(await call('/join',{name:'乙'})).token];
  let state = await run('start',{map:'twins'});
  for (const [i,token] of tokens.entries()) {
    const build = {...twinBuild,start:i?'E22':'W32',speed:6,strength:2};
    state = await act(token,'twin',twinRequest(state,'build',{build}));
  }
  const moves = [
    ['W22','E32','W8','E7'], ['W41','E43','W6','E5'], ['W22','E32','W4','E1'],
    ['W43','E51','W3','E2'], ['W22','E32']
  ];
  for (const [r,options] of moves.entries()) {
    state = await run('twin',twinRequest(state,'advance'));
    for (const [back,token] of tokens.entries()) {
      state = await act(token,'twin',twinRequest(state,'draw',{back}));
    }
    for (const id of state.twins.turnOrder) {
      const token = tokens[id-1], to = options[id-1], vote = options[id+1];
      state = await act(token,'twin',twinRequest(state,'move',{move:{to}}));
      assert.equal(state.twins.me.shadow,false);
      if (vote) state = await act(token,'twin',twinRequest(state,'vote',{vote}));
      else await act(token,'twin',twinRequest(state,'vote',{vote:'W2'}),409);
      state = await act(token,'twin',twinRequest(state,'done'));
    }
    state = await run('twin',twinRequest(state,'advance'));
    assert.equal(new Set(state.twins.gas).size,Math.min(16,(r+1)*4));
    assert.equal(state.twins.gas.length,new Set(state.twins.gas).size);
  }
});

test('双塔旧版同时行动存档保留真人已提交的终点与票，人机占位不算完成', async t => {
  const {create,restart} = fixture(t,true);
  const {run,read,call,act} = await create({});
  await run('settings',{capacity:3,prefs:{...twinPrefs,skipDiscussion:true}});
  const a = await call('/join',{name:'甲',seat:1});
  const b = await call('/join',{name:'乙',seat:2});
  await run('fillBots');
  let state = await run('start',{map:'twins'});
  state = await act(a.token,'twin',twinRequest(state,'build',{build:twinBuild}));
  state = await act(b.token,'twin',twinRequest(state,'build',{build:{...twinBuild,start:'E22'}}));
  state = await run('twin',twinRequest(state,'advance'));
  state = await act(a.token,'twin',twinRequest(state,'draw',{back:1}));
  restart();
  assert.deepEqual((await read()).initiative,state.initiative);
  state = await act(b.token,'twin',twinRequest(state,'draw',{back:0}));
  assert.equal(state.twins.stage,'move');
  restart(dir=>{
    const storage = createStorage(dir);
    try {
      const [room] = storage.load(), t = room.game.twins;
      delete t.engine.order;
      delete t.draw;
      t.ready = [3,2];
      t.pending = {2:{to:'E32',vote:'E8',use:false}};
      storage.save(room);
    } finally { storage.close(); }
  });
  state = await read();
  assert.deepEqual(state.twins.ready,[2]);
  assert.deepEqual(state.twins.turnOrder,[2,1,3]);
  assert.equal(state.twins.current,1);
  assert.equal(state.twins.plan,undefined);
  assert.deepEqual((await read(b.token)).twins.plan,{to:'E32',vote:'E8',use:false});
  state = await act(a.token,'twin',twinRequest(state,'move',{move:{to:'W22'}}));
  state = await act(a.token,'twin',twinRequest(state,'vote',{vote:'W8'}));
  state = await act(a.token,'twin',twinRequest(state,'done'));
  assert.equal(state.twins.current,3);
  state = await run('twin',twinRequest(state,'advance'));
  assert.equal(state.twins.current,0);
  state = await run('twin',twinRequest(state,'advance'));
  assert.deepEqual(state.twins.gas,['W8','E8']);
  assert.equal((await read(b.token)).twins.results[0].loc,'E32');
});

test('双塔自动推进等待真人，讨论可提前结束或到时结束，暂停加时与断线恢复保留剩余时间', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const tick = ms => t.mock.timers.tick(ms);
  const {create,restart,checkpoint} = fixture(t,true);
  const {run,call,read,act} = await create({});
  await run('settings',{capacity:3,prefs:{...twinPrefs,autoAdvance:true,opening:15,turn:16,review:17,talk:18}});
  const {token} = await call('/join',{name:'青梅',seat:3});
  await run('fillBots');
  const start = await run('start',{map:'twins'});
  assert.equal(start.deadline,Date.now()+15000);
  assert.deepEqual(start.twins.ready,[1,2]);
  await act(token,'pause',{expectedVersion:start.version},403);
  tick(16000);
  assert.equal((await read()).version,start.version);
  const confirmed = await act(token,'twin',twinRequest(start,'build',{build:twinBuild}));
  tick(1199);
  assert.equal((await read()).version,confirmed.version);
  tick(1);
  const deal = await read();
  assert.equal(deal.twins.stage,'deal');
  assert.deepEqual(deal.initiative.revealed,[]);
  tick(30000);
  assert.equal((await read()).version,deal.version);
  const talk = await act(token,'twin',twinRequest(deal,'draw',{back:2}));
  assert.equal(talk.twins.stage,'talk');
  checkTwinOrder(talk);
  assert.equal(talk.deadline,Date.now()+18000);
  const discussed = await act(token,'twin',twinRequest(talk,'talk'));
  tick(1199);
  assert.equal((await read()).version,discussed.version);
  tick(1);
  let moving = await read();
  assert.equal(moving.twins.stage,'move');
  for (const id of talk.twins.turnOrder) {
    assert.equal(moving.twins.current,id);
    assert.equal(moving.deadline,Date.now()+16000);
    if (id===3) {
      tick(5000);
      const paused = await run('pause');
      assert.equal(paused.remaining,11000);
      assert.equal(paused.deadline,null);
      await run('pause',{},409);
      assert.equal((await run('extend')).remaining,41000);
      tick(50000);
      assert.equal((await read()).twins.current,id);
      const running = await run('resume');
      assert.equal(running.deadline,Date.now()+41000);
      tick(42000);
      assert.equal((await read()).version,running.version);
      await run('twin',twinRequest(running,'advance',{force:true}),409);
      const arrived = await act(token,'twin',twinRequest(running,'move',{move:{to:'W22'}}));
      tick(2000);
      assert.equal((await read()).version,arrived.version);
      const voted = await act(token,'twin',twinRequest(arrived,'vote',{vote:'W7'}));
      tick(2000);
      assert.equal((await read()).version,voted.version);
      moving = await act(token,'twin',twinRequest(voted,'done'));
    } else {
      const prev = moving;
      tick(1799);
      assert.equal((await read()).version,prev.version);
      tick(1);
      moving = await read();
      assert.equal(moving.version,prev.version+1);
      assert.equal(moving.twins.step,prev.twins.step+1);
    }
    assert.equal(moving.twins.ready.at(-1),id);
  }
  assert.equal(moving.twins.current,0);
  tick(1199);
  assert.equal((await read()).version,moving.version);
  tick(1);
  const report = await read();
  assert.equal(report.twins.stage,'report');
  assert.equal(report.deadline,Date.now()+17000);
  tick(3000);
  checkpoint();
  restart(()=>tick(60000));
  const restored = await read();
  assert.deepEqual(restored.twins,report.twins);
  assert.equal(restored.remaining,14000);
  await run('resume');
  tick(13999);
  assert.equal((await read()).twins.stage,'report');
  tick(1);
  const next = await read();
  assert.equal(next.round,2);
  assert.equal(next.twins.stage,'deal');
  assert.deepEqual(next.initiative.revealed,[]);
  const again = await act(token,'twin',twinRequest(next,'draw',{back:0}));
  assert.equal(again.twins.stage,'talk');
  tick(17999);
  assert.equal((await read()).version,again.version);
  tick(1);
  assert.equal((await read()).twins.current,again.twins.turnOrder[0]);
  const reset = await run('reset');
  assert.deepEqual(reset.players.map(p=>p.seat),[3]);
  tick(120000);
  assert.equal((await read()).version,reset.version);
});

test('双塔十四人自动演示逐人行动、逐轮公示，无房主连接也能完成并从存档重开', async t => {
  t.mock.timers.enable({apis:['Date','setTimeout'],now:1740000000000});
  const {create,restart} = fixture(t,true);
  const {run,call,read} = await create({});
  await run('settings',{capacity:14,prefs:{...twinPrefs,autoAdvance:true,review:15}});
  const screen = await call('/events');
  const start = await run('demo',{map:'twins'});
  for (let i=0;i<6*(14+2) && screen.at(-1).phase!=='ended';i++) {
    const state = screen.at(-1);
    const {stage,current,ready} = state.twins;
    const delay = stage==='report'?15000:stage==='move'&&current?1800:1200;
    t.mock.timers.tick(delay-1);
    assert.equal(screen.at(-1).version,state.version);
    t.mock.timers.tick(1);
    assert.equal(screen.at(-1).version,state.version+1);
    if (stage==='move'&&current) assert.deepEqual(screen.at(-1).twins.ready,[...ready,current]);
  }
  const done = screen.at(-1);
  assert.equal(done.phase,'ended');
  assert.equal(done.twins.ranks.length,14);
  assert.ok(done.twins.replay.every(r=>r.turns.length===14));
  restart();
  assert.deepEqual((await read()).twins,done.twins);
  const lobby = await run('reset');
  assert.deepEqual(lobby.players,[]);
  assert.equal(lobby.capacity,14);
  const again = await run('demo',{map:'twins'});
  assert.notEqual(again.twins.match,start.twins.match);
});
