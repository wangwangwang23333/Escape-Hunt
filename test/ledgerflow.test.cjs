'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { EventEmitter } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createRooms } = require('../server/rooms.cjs');
const { createStorage } = require('../server/persistence.cjs');
const sheets = require('../server/sheets.cjs');

const settings = {rounds:2, durations:{talk:180, turn:60, review:90}};
const position = ({round, phase, current}) => ({round, phase, current});
const build = {op:'build', power:3, speed:3, load:4, location:'103'};

// Run the HTTP handlers in memory, with an isolated temporary disk only
// for restart coverage. No listener or connection to a running room is used.
async function setup(t, {disk = false} = {}) {
  const dir = disk && mkdtempSync(join(tmpdir(), 'ledgerflow-'));
  let storage = disk ? createStorage(dir) : undefined;
  let rooms = createRooms({storage});
  function close() { rooms.close(); storage?.close(); }
  t.after(() => {
    close();
    if (dir) rmSync(dir, {recursive:true, force:true});
  });
  let base = '/api/rooms';
  function request(suffix, token, body, expected = 200) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.headers = token ? { authorization:'Bearer ' + token } : {};
    req.method = body ? 'POST' : 'GET';
    return new Promise((resolve, reject) => {
      const res = new EventEmitter();
      res.frames = [];
      res.writeHead = status => { res.status = status; };
      res.write = chunk => {
        if (chunk.startsWith('data: ')) res.frames.push(JSON.parse(chunk.slice(6)));
        resolve(res);
      };
      res.destroy = () => reject(new Error('响应异常关闭'));
      res.end = chunk => {
        res.writableEnded = true;
        res.emit('close');
        if (!chunk) return;
        try {
          const result = JSON.parse(chunk);
          assert.equal(res.status, expected, result.error || suffix);
          if (expected >= 400) assert.deepEqual(Object.keys(result), ['error']);
          resolve(result);
        } catch (err) { reject(err); }
      };
      assert.ok(rooms.handle(req, res, new URL(base + suffix, 'http://local')));
    });
  }
  const {token:host, code} = await request('', null, {});
  base += '/' + code;
  const state = token => request('', token);
  const action = async (token, data, status) => (await request('/action', token, data, status)).state;
  const act = async (token, type, data = {}, status) =>
    action(token, {type, expectedVersion:(await state(token)).version, ...data}, status);
  const run = (type, data, status) => act(host, type, data, status);
  return {
    host, state, run, act, action,
    joinSeat: seat => request('/join', null, {seat, name:'测试' + seat}),
    recover: (seat, code) => request('/recover', null, {seat, code}),
    unavailable: seat => request('/recover', null, {seat, request:true}, 403),
    stream: token => request('/events', token),
    next: (s, force = false, status) => run('advance', {...position(s), force}, status),
    restart() { close(); storage = createStorage(dir); rooms = createRooms({storage}); }
  };
}

test('普通房间保持手动流程，只有显式开启后才创建个人记录', async t => {
  const {host, state, joinSeat, run, action, act, next} = await setup(t);
  const a = await joinSeat(3), b = await joinSeat(5);
  let s = await run('start', settings);
  assert.equal(s.guided, false);
  assert.equal(s.step, 0);
  for (const v of [s, await state(), await state(a.token)]) {
    for (const key of ['steps', 'checks', 'sheet']) assert.ok(!(key in v));
  }
  await act(a.token, 'sheet', build, 409);
  await run('order', {order:[3,5]});
  s = await action(host, {type:'advance', ...position(s)});
  s = await action(a.token, {type:'done', ...position(s)});
  assert.equal(s.current, 3);
  s = await next(s);
  assert.equal(s.current, 5);
  s = await act(b.token, 'done', position(s));
  s = await next(s);
  assert.equal(s.phase, 'review');
  s = await next(s);
  assert.equal(s.round, 2);
  assert.ok(!('report' in s.history[0]));
});

test('记录和职业只发给本人，旧版本与代操作被拒，撤销、重做及换机仍绑定同一人', async t => {
  const {host, joinSeat, run, act, action, state, stream, recover} = await setup(t);
  const a = await joinSeat(2), b = await joinSeat(7);
  const screen = await stream(), owner = await stream(host), other = await stream(b.token);
  const start = await run('start', {...settings, guided:true, jobs:['非公开职业甲','非公开职业乙']});
  assert.equal(start.guided, true);
  assert.equal(start.steps.length, 8);
  assert.equal(start.step, 0);
  const before = await state(a.token);
  assert.ok(before.sheet);
  await act(a.token, 'save', {job:'更换职业'}, 403);
  await act(a.token, 'save', {notes:'未公开笔记'});
  await run('sheet', build, 403);
  await action(a.token, {type:'sheet', ...build}, 409);
  const updated = await act(a.token, 'sheet', {...build, seat:7, id:b.state.me});
  assert.equal(updated.version, start.version + 1);
  assert.ok(updated.checks.ready.includes(2));
  assert.ok(!updated.checks.ready.includes(7));
  assert.match((await state(host)).undoLabel, /第 1 轮 · 02 号的操作/);
  assert.doesNotMatch((await state(host)).undoLabel, /103|加点|职业/);
  await act(a.token, 'sheet', {...build, expectedVersion:start.version}, 409);
  for (const frame of [...screen.frames, ...owner.frames]) {
    assert.ok(!('sheet' in frame) && !('sheets' in frame) && !('private' in frame));
    assert.doesNotMatch(JSON.stringify(frame), /未公开笔记|非公开职业/);
  }
  assert.doesNotMatch(JSON.stringify(other.frames), /未公开笔记/);
  await run('undo');
  assert.deepEqual((await state(a.token)).sheet, before.sheet);
  await run('redo');
  assert.deepEqual((await state(a.token)).sheet, updated.sheet);
  const fresh = await recover(2, before.recoveryCode);
  assert.deepEqual(fresh.state.sheet, updated.sheet);
  await run('reset');
  assert.ok(!('sheet' in await state(fresh.token)));
  await act(fresh.token, 'save', {job:'大厅新职业', notes:'新笔记'});
  await run('undo');
  const restored = await state(fresh.token);
  assert.deepEqual(restored.sheet, updated.sheet);
  assert.equal(restored.private.job, before.private.job);
  assert.equal(restored.private.notes, '新笔记');
  await run('redo');
  assert.equal((await state(fresh.token)).private.job, '大厅新职业');
});

test('公开职业只列实际发出的职业，所有视角同序，重启、换机和回退均不带出座位或私密记录', async t => {
  const api = await setup(t, {disk:true});
  const a = await api.joinSeat(7), b = await api.joinSeat(2);
  await api.act(a.token, 'save', {job:'自填职业', notes:'我的笔记'});
  const screen = await api.stream();
  const jobs = ['富豪', '预言家', '驯兽师', '黑客', '暗影使者'];
  const start = await api.run('start', {guided:true, rounds:6, jobs, showJobs:true});
  const first = await api.state(a.token), second = await api.state(b.token);
  const actual = [first.sheet.job, second.sheet.job].sort();
  assert.equal(new Set(actual).size, 2);
  assert.ok(actual.every(name => jobs.includes(name)));
  for (const frame of [start, screen.frames.at(-1), await api.state(), first, second]) {
    assert.deepEqual(frame.publicJobs, actual);
    assert.ok(frame.players.every(p => !('job' in p)));
  }
  for (const frame of [start, screen.frames.at(-1), await api.state()]) {
    const {publicJobs, ...rest} = frame;
    assert.doesNotMatch(JSON.stringify(rest), /富豪|预言家|驯兽师|黑客|暗影使者|自填职业|我的笔记/);
  }
  assert.ok(!('publicJobs' in await api.run('undo')));
  api.restart();
  assert.ok(!('publicJobs' in await api.state()));
  assert.deepEqual((await api.run('redo')).publicJobs, actual);
  api.restart();
  assert.deepEqual((await api.state()).publicJobs, actual);
  const fresh = await api.recover(7, first.recoveryCode);
  assert.deepEqual(fresh.state.publicJobs, actual);
  assert.equal(fresh.state.sheet.job, first.sheet.job);
  assert.ok(!('publicJobs' in await api.run('reset')));
  assert.deepEqual((await api.run('undo')).publicJobs, actual);
  assert.ok(!('publicJobs' in await api.run('redo')));
  for (const showJobs of [undefined, false, 'false']) {
    const hidden = await api.run('start', {guided:true, rounds:6, jobs, showJobs});
    assert.ok(!('publicJobs' in hidden));
    assert.ok(!('publicJobs' in await api.state()));
    assert.ok(!('publicJobs' in await api.state(fresh.token)));
    await api.run('reset');
  }
});

test('实际职业含人机与演示的随机发牌，手动模式只公开开局分配的职业', async t => {
  const api = await setup(t);
  const demo = await api.run('demo', {guided:true, showJobs:true});
  assert.equal(new Set(demo.publicJobs).size, 9);
  await api.run('reset');
  const a = await api.joinSeat(5);
  await api.act(a.token, 'save', {job:'自填职业'});
  assert.ok(!('publicJobs' in await api.run('start', {...settings, showJobs:true})));
  await api.run('reset');
  const manual = await api.run('start', {...settings, jobs:['富豪'], showJobs:true});
  assert.deepEqual(manual.publicJobs, ['富豪']);
  await api.act(a.token, 'save', {job:'个人修改'});
  assert.deepEqual((await api.state()).publicJobs, ['富豪']);
  await api.run('reset');
  await api.run('fillBots');
  const automatic = await api.run('start', {guided:true, rounds:6, showJobs:true});
  const names = automatic.publicJobs;
  assert.equal(new Set(names).size, 10);
  assert.deepEqual(names, [...names].sort());
  assert.ok(names.includes((await api.state(a.token)).sheet.job));
  assert.ok(automatic.players.every(p => !('job' in p)));
});

test('逐人公开只展示开局发牌，手动修改和私人笔记不外发，重置和换档清空对应关系', async t => {
  const api = await setup(t);
  const a = await api.joinSeat(7), b = await api.joinSeat(2);
  await api.act(a.token, 'save', {job:'自填职业', notes:'保密草稿'});
  const reveal = {...settings, showJobs:true, showJobSeats:true};
  const noDeal = await api.run('start', reveal);
  assert.ok(!('publicJobs' in noDeal));
  assert.ok(noDeal.players.every(p => !('job' in p)));
  await api.run('reset');
  const jobs = ['角色一', '角色二', '角色三'];
  const stream = await api.stream();
  const game = await api.run('start', {...reveal, jobs});
  const assigned = [await api.state(b.token), await api.state(a.token)].map(v => v.private.job);
  assert.equal(new Set(assigned).size, 2);
  assert.deepEqual(game.publicJobs, [...assigned].sort());
  await api.act(a.token, 'save', {job:'修改职业', notes:'保密草稿'});
  const recovered = await api.recover(7, a.state.recoveryCode);
  assert.equal(recovered.state.private.job, '修改职业');
  for (const frame of [game, recovered.state, stream.frames.at(-1), await api.state(), await api.state(b.token)]) {
    assert.deepEqual(frame.players.map(p => p.job), assigned);
    assert.doesNotMatch(JSON.stringify(frame.players), /保密草稿|修改职业|自填职业/);
  }
  assert.doesNotMatch(JSON.stringify(await api.state()), /保密草稿|修改职业|自填职业|publicJobSeats/);
  assert.ok((await api.run('reset')).players.every(p => !('job' in p)));
  assert.deepEqual((await api.run('undo')).players.map(p => p.job), assigned);
  assert.ok((await api.run('redo')).players.every(p => !('job' in p)));
  for (const options of [{showJobs:false}, {showJobSeats:false}, {showJobSeats:'true'}]) {
    const next = await api.run('start', {...reveal, jobs, ...options});
    assert.equal('publicJobs' in next, options.showJobs !== false);
    assert.ok(next.players.every(p => !('job' in p)));
    await api.run('reset');
  }
});

test('逐人公开覆盖九人演示和十人混合房，按玩家身份匹配实际发牌', async t => {
  const api = await setup(t);
  const {defaults,startOptions}=require('../public/match-settings.js');
  const demo = await api.run('demo', startOptions(defaults,true));
  assert.deepEqual(demo.players.map(p => p.job).sort(), demo.publicJobs);
  assert.deepEqual(demo.publicJobs,[...defaults.jobs].sort());
  await api.run('reset');
  const a = await api.joinSeat(7);
  await api.run('fillBots');
  const game = await api.run('start', startOptions(defaults,false));
  assert.deepEqual(game.publicJobs,[...defaults.jobs,'催眠师'].sort());
  assert.equal(game.players.filter(p => p.bot).length, 9);
  assert.deepEqual(game.players.map(p => p.job).sort(), game.publicJobs);
  assert.equal(game.players.find(p => p.seat === 7).job, (await api.state(a.token)).sheet.job);
  assert.deepEqual((await api.state()).players, game.players);
});

test('本人确认自动换位，末位等待房主，一次进入核对并完整回退，跨轮存档保留', async t => {
  const {host, state, joinSeat, action, act, run, next, restart} = await setup(t, {disk:true});
  const a = await joinSeat(2), b = await joinSeat(8);
  const validation = t.mock.method(sheets, 'validateDone', () => {});
  const resolve = t.mock.method(sheets, 'resolve', room => {
    room.report = Array.from({length:8}, (_, i) => '已核对项目' + i);
    room.hazards = ['B2'];
    room.players.get(a.state.me).score = 7;
  });
  const finish = t.mock.method(sheets, 'finish', () => {});
  let s = await run('start', {...settings, guided:true});
  assert.ok((await state(a.token)).private.job);
  await action(host, {type:'advance', ...position(s), force:true}, 409);
  await next(s, false, 409);
  await act(a.token, 'sheet', build);
  await act(b.token, 'sheet', build);
  s = await run('order', {order:[2,8]});
  s = await next(s);
  assert.equal(s.current, 2);
  await action(a.token, {type:'done', ...position(s)}, 409);
  await act(b.token, 'done', position(s), 403);
  s = await act(a.token, 'done', position(s));
  assert.equal(s.current, 8);
  assert.deepEqual(s.finished, [2]);
  assert.equal(validation.mock.callCount(), 1);
  s = await run('undo');
  assert.equal(s.current, 2);
  assert.deepEqual(s.finished, []);
  assert.equal(s.deadline, null);
  s = await run('redo');
  assert.equal(s.current, 8);
  s = await act(b.token, 'done', position(s));
  assert.equal(s.phase, 'turn');
  assert.equal(s.current, 8);
  assert.deepEqual(s.finished, [2,8]);
  assert.equal(validation.mock.callCount(), 2);
  assert.equal(resolve.mock.callCount(), 0);
  const old = {type:'advance', ...position(s), expectedVersion:s.version};
  s = await action(host, old);
  await action(host, old, 409);
  assert.equal(resolve.mock.callCount(), 1);
  assert.equal(s.phase, 'review');
  assert.equal(s.step, 7);
  assert.equal(s.history.length, 0);
  assert.equal(s.checks.report.length, 8);
  assert.equal(s.players[0].score, 7);
  await act(a.token, 'sheet', build, 409);
  await run('publish', {scores:[{seat:2, score:8}]}, 403);
  await run('publish', {scores:[{seat:2, score:7}], notice:'已核对'});
  await run('undo');
  s = await run('undo');
  assert.equal(s.phase, 'turn');
  assert.equal(s.players[0].score, 10);
  assert.equal(s.step, 0);
  assert.deepEqual(s.finished, [2,8]);
  const reviewed = await run('redo');
  assert.equal(resolve.mock.callCount(), 1);
  const personal = await state(a.token);
  restart();
  s = await state(host);
  assert.deepEqual(s.checks, reviewed.checks);
  assert.equal(s.step, 7);
  assert.deepEqual((await state(a.token)).sheet, personal.sheet);
  assert.equal(finish.mock.callCount(), 0);
  s = await next(s);
  assert.equal(finish.mock.callCount(), 1);
  assert.equal(s.phase, 'talk');
  assert.equal(s.step, 0);
  assert.equal(s.round, 2);
  assert.deepEqual(s.history[0].report, reviewed.checks.report);
  s = await run('undo');
  assert.equal(s.step, 7);
  assert.deepEqual(s.checks.report, reviewed.checks.report);
  assert.equal(s.history.length, 0);
});

test('跳过未就绪席位不代替本人确认，异常核对不落半笔记录，演示没有可领取的卡', async t => {
  const {host, state, joinSeat, run, act, next, stream} = await setup(t);
  const a = await joinSeat(1);
  const validation = t.mock.method(sheets, 'validateDone', () => {
    throw Object.assign(new Error('尚未完成个人记录'), {status:409});
  });
  const check = t.mock.method(sheets, 'resolve', room => {
    room.report = ['仅在异常的草稿中出现'];
    room.players.get(a.state.me).score = 99;
    throw Object.assign(new Error('本次核对失败'), {status:409});
  });
  let s = await run('start', {...settings, rounds:1, guided:true});
  s = await next(s, true);
  assert.equal(s.current, 1);
  await act(a.token, 'done', position(s), 409);
  assert.equal(validation.mock.callCount(), 1);
  const screen = await stream();
  const before = await state(host);
  await next(s, true, 409);
  assert.equal(check.mock.callCount(), 1);
  assert.equal(validation.mock.callCount(), 1);
  assert.deepEqual(await state(host), before);
  assert.equal(screen.frames.length, 1);
  check.mock.restore();
  s = await next(s, true);
  assert.equal(s.phase, 'review');
  assert.equal(s.step, 7);
  assert.equal(validation.mock.callCount(), 1);
  const report = s.checks.report;
  s = await next(s, true);
  assert.equal(s.phase, 'ended');
  assert.equal(s.history.length, 1);
  assert.deepEqual(s.history[0].report, report);
  assert.ok(!('sheet' in s));
  await run('reset');
  await act(a.token, 'leave');
  s = await run('demo', {guided:true});
  assert.equal(s.guided, true);
  assert.ok(!('sheet' in s));
  assert.equal(s.players.length, 9);
  s = await next(s);
  assert.equal(s.phase, 'turn');
  for (let i = 0; i < 9; i++) s = await next(s, true);
  assert.equal(s.phase, 'review');
  assert.equal(s.step, 7);
  assert.equal(validation.mock.callCount(), 1);
});

test('旧版双份存档无记账字段，原地读取时保留当轮和回退记录', t => {
  const { DatabaseSync } = require('node:sqlite');
  const { serialize } = require('node:v8');
  const { createHash } = require('node:crypto');
  const dir = mkdtempSync(join(tmpdir(), 'legacy-floor-fixture-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  createStorage(dir).close();
  // Construct a fresh file pair from the prior public-flow schema. No
  // production archive is accessed or rewritten by this fixture.
  const now = Date.now();
  const flow = {
    phase:'talk', round:1, rounds:2, order:[4], finished:[], current:null,
    deadline:null, remaining:10_000, durations:settings.durations,
    flags:[], notice:'旧公示', history:[], examples:[]
  };
  const player = {id:'example', seat:4, name:'测试玩家', ready:true, score:5};
  const previous = {
    ...flow, code:'5678', version:8, savedAt:now, lastUsed:now,
    players:new Map([[player.id, player]]), personal:new Map(),
    keys:new Map([['a'.repeat(64),'host'],['b'.repeat(64),player.id]]),
    pins:new Map([[player.id,'654321']]), retiredPins:[],
    undo:[{type:'publish', label:'修改公示', flow:{...flow,notice:''}, participants:[player]}],
    redo:[]
  };
  const payload = serialize(previous);
  const checksum = createHash('sha256').update(payload).digest('hex');
  for (const name of ['rooms.sqlite', 'rooms.backup.sqlite']) {
    const db = new DatabaseSync(join(dir, name));
    try { db.prepare('INSERT INTO rooms(code,payload,digest) VALUES (?,?,?)').run(previous.code, payload, checksum); }
    finally { db.close(); }
  }
  const storage = createStorage(dir);
  try {
    const [old] = storage.load();
    assert.equal(old.guided, false);
    assert.equal(old.step, 0);
    assert.deepEqual(old.sheets, new Map());
    assert.deepEqual(old.report, []);
    assert.deepEqual(old.hazards, []);
    assert.deepEqual(old.undo, previous.undo);
    assert.equal(old.notice, flow.notice);
    assert.equal(old.round, flow.round);
    assert.equal(old.version, previous.version);
    storage.save(old);
    assert.deepEqual(storage.load()[0].players, previous.players);
  } finally { storage.close(); }
});

test('实际移动与空投库存一起撤销、重做并存盘，水塔抽卡超重后才能确认', async t => {
  const {host, state, run, next, act, joinSeat, restart} = await setup(t, {disk:true});
  const a = await joinSeat(1);
  const use = (op, fields, status) => act(a.token, 'sheet', {op, ...fields}, status);
  await run('start', {...settings, guided:true, jobs:['暗影使者']});
  await act(a.token, 'sheet', build);
  await next(await state(host));
  await use('move', {path:['104','202']});
  const arrival = await state(a.token);
  assert.equal(arrival.sheet.loot.drops.length, 1);
  let s = await use('air', {round:1});
  assert.deepEqual(s.sheet.bag, ['刀','刀']);
  assert.equal(s.sheet.weight, 1);
  assert.deepEqual(s.sheet.loot.drops, []);
  await run('undo');
  assert.deepEqual((await state(a.token)).sheet, arrival.sheet);
  await run('redo');
  restart();
  assert.deepEqual((await state(a.token)).sheet, s.sheet);
  await use('air', {round:1}, 409);
  for (const token of [host, null]) {
    const view = await state(token);
    assert.doesNotMatch(JSON.stringify(view), /"bag"|"location"|"sheet"|"stock"|"drops"|暗影使者/);
  }
  s = await use('vote', {level:'B1'});
  s = await act(a.token, 'done', position(s));
  s = await next(s);
  assert.equal(s.checks.report.length, 8);
  s = await next(s);
  assert.equal(s.round, 2);
  await next(s);
  await use('move', {path:['101']});
  s = await use('draw', {count:4});
  assert.equal(s.sheet.weight, 5);
  assert.equal(s.sheet.over, true);
  s = await use('vote', {level:'B2'});
  await act(a.token, 'done', position(s), 409);
  s = await use('discard', {item:'水'});
  assert.equal(s.sheet.over, false);
  s = await use('use', {item:'水'});
  s = await act(a.token, 'done', position(s));
  s = await next(s);
  assert.equal(s.phase, 'review');
  assert.deepEqual((await state(a.token)).sheet.bag, ['刀','刀','水','水']);
  assert.equal((await next(s)).phase, 'ended');
});

test('饮品师两瓶果汁须分给不同玩家，重复目标、重复效果卡、超量和越权目标均不会扣道具', async t => {
  const api=await setup(t,{disk:true});
  const seats=[await api.joinSeat(1),await api.joinSeat(2)];
  await api.run('start',{...settings,guided:true,jobs:['饮品师','暗影使者']});
  if((await api.state(seats[0].token)).sheet.job!=='饮品师')seats.reverse();
  const [a,b]=seats.map(q=>q.token);
  const first=(await api.state(a)).sheet.seat, last=3-first;
  for (const token of [a,b])await api.act(token,'sheet',build);
  let s=await api.run('order',{order:[first,last]});
  await api.next(s);
  await api.act(a,'sheet',{op:'move',path:['104']});
  const bottle=(to,faces,status)=>api.act(a,'sheet',{op:'juice',to,faces},status);
  await bottle(last,[1,2,2],409);
  await bottle(8,[3,4,5],409);
  await bottle(last,[3,4,5]);
  await bottle(last,[3,4,5],409);
  s=await bottle(first,[3,4,5]);
  await bottle(first,[2,4,6],409);
  assert.deepEqual(s.sheet.plan.juice.map(b=>b.to),[last,first]);
  assert.deepEqual(s.sheet.plan.use,['果汁','果汁']);
  assert.equal(s.sheet.bag.length,2);
  await api.act(a,'sheet',{op:'vote',level:'B7'});
  await api.act(a,'done',position(s));
  await api.act(b,'sheet',{op:'move',path:['B106']});
  s=await api.act(b,'sheet',{op:'vote',level:'B7'});
  s=await api.act(b,'done',position(s));
  await api.next(s);
  const after=await api.state(a);
  assert.equal(after.sheet.bag.length,0);
  for(const token of [a,b]){
    const x=(await api.state(token)).sheet;
    assert.equal(x.power+x.speed+x.load,11);
  }
  await api.run('undo');
  assert.equal((await api.state(a)).sheet.bag.length,2);
  api.restart();await api.run('redo');
  assert.deepEqual((await api.state(a)).sheet,after.sheet);
});

test('顺位和同名道具交换均由手机确认，结果私密，撤销恢复原样',async t=>{
  const api=await setup(t);
  const seats=[await api.joinSeat(1),await api.joinSeat(2)];
  await api.run('start',{...settings,guided:true,jobs:['慈善家','富豪']});
  if((await api.state(seats[0].token)).sheet.job!=='慈善家')seats.reverse();
  const [a,b]=seats.map(q=>q.token);
  const first=(await api.state(a)).sheet.seat,last=3-first;
  const use=(token,op,d={},status)=>api.act(token,'sheet',{op,...d},status);
  for(const k of [a,b])await api.act(k,'sheet',build);
  await api.run('order',{order:[last,first]});
  await use(b,'offer',{to:first,item:'顺位卡'});
  let s=await use(a,'accept',{from:last});
  assert.deepEqual(s.order,[first,last]);
  await use(b,'offer',{to:first,item:'金条'});s=await use(a,'accept',{from:last});
  assert.deepEqual(s.sheet.bag,['金条']);
  s=await api.run('order',{order:[last,first]});
  await api.next(s);
  await use(b,'move',{path:['B106']});s=await use(b,'vote',{level:'B7'});s=await api.act(b,'done',position(s));
  await use(a,'move',{path:['104']});await use(a,'skill',{to:last,item:'金条'});
  s=await use(a,'vote',{level:'B7'});await api.act(a,'done',position(s));
  s=await api.state(b);
  await api.next(s,false,409);
  await use(b,'donate',{stat:'power'},409);s=await use(b,'donate',{item:'金条'});
  const pub=await api.next(s);
  assert.doesNotMatch(JSON.stringify(pub),/金条|慈善家|富豪/);
  const after=(await api.state(a)).sheet,other=(await api.state(b)).sheet;
  assert.equal(after.power,3);
  assert.equal(other.power,3);
  assert.deepEqual(after.targeted,[last]);
  assert.deepEqual(after.bag,['金条']);
  assert.deepEqual(other.bag,['金条','金条']);
  assert.equal(other.swapResult.success,true);
  await api.run('undo');assert.deepEqual((await api.state(b)).sheet,s.sheet);
});

test('默认首轮准备十分钟，顺位抽取九十秒，抽完才开始五分钟讨论', async t => {
  const now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const api = await setup(t);
  const {token} = await api.joinSeat(1);
  const opened = await api.run('start', {guided:true, rounds:6, openingBattle:true, initiative:true});
  assert.equal(opened.deadline, now + 600000);
  const deal = await api.next(await api.act(token, 'sheet', build));
  assert.equal(deal.deadline, now + 90000);
  const talk = await api.act(token, 'initiative', {round:1, back:0});
  assert.equal(talk.deadline, now + 300000);
  assert.equal(talk.initiative.pending, false);
});

test('引导首轮准备独立计时，提前进入行动、撤销、重启和重新开局均保留正确时长', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const {host, state, run, next, joinSeat, restart} = await setup(t, {disk:true});
  await joinSeat(1);
  const guided = {guided:true, rounds:2};
  let s = await run('start', guided);
  assert.deepEqual(s.durations, {opening:600, talk:300, turn:60, review:90});
  assert.equal(s.deadline, now + 600000);
  now += 34000;
  s = await next(s, true);
  assert.equal(s.deadline, now + 60000);
  s = await run('undo');
  assert.equal(s.phase, 'talk');
  assert.equal(s.remaining, 566000);
  restart();
  s = await state(host);
  assert.equal(s.durations.opening, 600);
  assert.equal(s.remaining, 566000);
  s = await run('resume');
  assert.equal(s.deadline, now + 566000);
  s = await run('reset');
  assert.deepEqual(s.durations, {talk:300, turn:60, review:90});
  s = await run('undo');
  assert.equal(s.durations.opening, 600);
  assert.equal(s.remaining, 566000);
  await run('redo');
  for (const opening of [14, 1801, 60.5, '180', null]) {
    await run('start', {...guided, durations:{...settings.durations, opening}}, 400);
  }
  s = await run('start', {...guided, durations:{...settings.durations, opening:1800}});
  assert.equal(s.deadline, now + 1800000);
  await run('reset');
  const durations = {...settings.durations, talk:95};
  s = await run('start', {...guided, durations});
  assert.equal(s.deadline, now + 95000);
  await run('reset');
  s = await run('start', {rounds:2, durations:{...durations, opening:600}});
  assert.deepEqual(s.durations, durations);
  assert.equal(s.deadline, now + 95000);
});

test('抽牌仅本人可见，前后存盘与回退重抽沿用原牌位，换轮清空并切回普通讨论', async t => {
  const api = await setup(t, {disk:true});
  const a = (await api.joinSeat(1)).token, b = (await api.joinSeat(2)).token;
  const use = (token, op, fields, status) => api.act(token, 'sheet', {op,...fields}, status);
  await api.run('start', {rounds:2, guided:true, jobs:['暗影使者','入殓师'],
    durations:{...settings.durations, opening:420}});
  for (const token of [a,b]) await api.act(token, 'sheet', build);
  await api.next(await api.run('order', {order:[1,2]}));
  const arrival = await use(a, 'move', {path:['B106','B107']});
  assert.equal(arrival.sheet.loot.remaining, 8);
  assert.equal(arrival.sheet.loot.deckSize, 8);
  assert.equal(arrival.sheet.loot.limit, 2);
  assert.equal(arrival.sheet.lastDraw, null);
  assert.doesNotMatch(JSON.stringify(arrival), /drawOrder|刀|手枪|霰弹枪/);
  const request = {type:'sheet', op:'draw', count:2, indices:[7,1], expectedVersion:arrival.version};
  await api.action(a, {...request, indices:[7,7]}, 400);
  await api.action(b, request, 403);
  await api.action(api.host, request, 403);
  assert.deepEqual(await api.state(a), arrival);
  const streams = await Promise.all([api.host, null, a, b].map(token => api.stream(token)));
  let s = await api.action(a, request);
  const record = {round:1, location:'B107', indices:[7,1], cards:s.sheet.bag};
  assert.equal(record.cards.length, 2);
  assert.deepEqual(s.sheet.lastDraw, record);
  assert.equal(s.sheet.loot.remaining, 6);
  assert.equal(streams[2].frames.at(-1).sheet.loot.remaining, 6);
  assert.deepEqual(streams[2].frames.at(-1).sheet.lastDraw, record);
  for (const i of [0,1,3]) {
    const snap = streams[i].frames.at(-1);
    assert.doesNotMatch(JSON.stringify(snap), /drawOrder|indices|刀|手枪|霰弹枪/);
    if (i === 3) {
      assert.equal(snap.sheet.lastDraw, null);
      assert.ok(!('remaining' in snap.sheet.loot));
    } else assert.ok(!('sheet' in snap));
  }
  await api.action(a, request, 409);
  await use(a, 'draw', {count:1, indices:[0]}, 409);
  api.restart();
  assert.deepEqual((await api.state(a)).sheet, s.sheet);
  await api.run('undo');
  assert.deepEqual((await api.state(a)).sheet, arrival.sheet);
  await api.run('redo');
  assert.deepEqual((await api.state(a)).sheet, s.sheet);
  await api.run('undo');
  api.restart();
  s = await use(a, 'draw', {count:2, indices:[1,7]});
  assert.deepEqual(s.sheet.lastDraw.cards, record.cards.slice().reverse());
  s = await use(a, 'vote', {level:'B7'});
  await api.act(a, 'done', position(s));
  assert.ok(!('remaining' in (await api.state(a)).sheet.loot));
  await use(b, 'move', {path:['B106']});
  s = await use(b, 'vote', {level:'B7'});
  s = await api.act(b, 'done', position(s));
  s = await api.next(s);
  assert.equal(s.phase, 'review');
  const review = (await api.state(a)).sheet.lastDraw;
  const before = Date.now();
  s = await api.next(s);
  assert.equal(s.phase, 'talk');
  assert.equal(s.round, 2);
  assert.ok(s.deadline >= before + 180000 && s.deadline <= Date.now() + 180000);
  assert.equal((await api.state(a)).sheet.lastDraw, null);
  await api.run('undo');
  assert.deepEqual((await api.state(a)).sheet.lastDraw, review);
});

test('混合房人机不能占用真人身份，不能领取回座码，未完成首轮准备的真人仍需确认', async t => {
  const api=await setup(t,{disk:true});
  await api.run('addBot', {}, 409);
  await api.run('fillBots', {}, 409);
  const {token, state:initial} = await api.joinSeat(4);
  await api.act(token, 'addBot', {}, 403);
  await api.run('addBot', {seat:4}, 409);
  const added = await api.run('addBot', {seat:2});
  assert.equal(added.demo, false);
  const bot = added.players.find(p => p.seat === 2);
  assert.equal(bot.bot, true);
  assert.equal(bot.ready, true);
  assert.equal(added.players.length, 2);
  assert.deepEqual(Object.keys(bot).sort(), ['bot','id','name','ready','score','seat']);
  await api.unavailable(2);
  await api.act(token,'seat',{seat:2},409);
  await api.run('start',settings,409);
  await api.run('remove',{id:bot.id});
  let s=await api.run('fillBots');
  assert.equal(s.players.filter(p=>p.bot).length,9);
  assert.deepEqual(s.players.map(p=>p.seat),[1,2,3,4,5,6,7,8,9,10]);
  await api.run('fillBots',{},409);
  api.restart();
  assert.deepEqual((await api.state()).players,s.players);
  assert.equal((await api.state(token)).recoveryCode,initial.recoveryCode);
  await api.act(token,'leave');
  assert.deepEqual((await api.state()).players,[]);
  const {token:a}=await api.joinSeat(4);
  await api.run('addBot',{seat:2});
  s=await api.run('start',{...settings, guided:true, jobs:['富豪','预言家']});
  assert.equal(s.demo,false);
  assert.deepEqual(s.checks.ready,[2]);
  await api.unavailable(2);
  assert.equal((await api.state(a)).sheet.ready,false);
  await api.next(s,false,409);
  await api.act(a,'sheet',build);
  s=await api.next(await api.run('order',{order:[2,4]}));
  assert.equal(s.current,2);
  await api.act(a,'botAct',{},403);
  await api.action(api.host,{type:'botAct'},409);
  const paused=await api.run('pause');
  const packet={type:'botAct',expectedVersion:paused.version};
  s=await api.action(api.host,packet);
  assert.equal(s.current,4);
  assert.equal(s.deadline,null);
  assert.equal(s.remaining,60000);
  assert.deepEqual(s.finished,[2]);
  assert.doesNotMatch(JSON.stringify(s),/富豪|预言家|drawOrder|bag|lastDraw|plan/);
  await api.action(api.host,packet,409);
  await api.run('botAct',{},409);
  api.restart();
  s=await api.run('undo');
  assert.equal(s.current,2);
  assert.deepEqual(s.finished,[]);
  s=await api.run('redo');
  assert.deepEqual(s.finished,[2]);
  assert.equal(s.current,4);
  const lobby=await api.run('reset');
  assert.deepEqual(lobby.players.map(p=>p.seat),[4]);
  s=await api.run('undo');
  assert.equal(s.players.filter(p=>p.bot).length,1);
  assert.deepEqual(s.finished,[2]);
});
