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

// Exercise the actual request parser and stream projection without opening a listener.
async function fixture(t, storage) {
  let rooms = createRooms({storage});
  t.after(() => rooms.close());
  let path = '/api/rooms';
  function call(suffix, body, token, status = 200) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.method = body ? 'POST' : 'GET';
    req.headers = token ? {authorization:'Bearer ' + token} : {};
    return new Promise((resolve, reject) => {
      const res = new EventEmitter();
      res.writeHead = code => { res.status = code; };
      res.frames = [];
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
          const data = JSON.parse(chunk);
          assert.equal(res.status, status, data.error || body?.type || suffix);
          if (status !== 200) assert.deepEqual(Object.keys(data), ['error']);
          resolve(data);
        } catch (err) { reject(err); }
      };
      assert.ok(rooms.handle(req, res, new URL(path + suffix, 'http://local')));
    });
  }
  const {code, token:host} = await call('', {});
  path += '/' + code;
  const action = async (key, body, status) => (await call('/action', body, key, status)).state;
  const state = (key, status) => call('', null, key, status);
  return {
    action, state, host, rooms,
    restart(next) { rooms.close(); rooms = createRooms({storage:next}); },
    joinSeat: (seat, status) => call('/join', {seat, name:'玩家' + seat}, null, status),
    recover: (body, status) => call('/recover', body, null, status),
    stream: key => call('/events', null, key),
    run: async (type, fields = {}, status) => {
      const expectedVersion = (await state(host)).version;
      return action(host, {type, expectedVersion, ...fields}, status);
    }
  };
}

const settings = {rounds:2, durations:{talk:90, turn:60, review:30}};
const pos = s => ({phase:s.phase, round:s.round, current:s.current});
const rows = s => s.players.map(({seat, score}) => [seat, score]);

test('回退关键信息只在房主端公开，跨轮、手动顺序、公示和终局都可来回恢复', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const {host, joinSeat, run, action, state} = await fixture(t);
  const a = await joinSeat(5);
  await joinSeat(9);
  let s = await run('start', settings);
  const original = [...s.order];
  assert.ok(s.undoLabel);
  assert.equal(s.redoLabel, '');
  for (const token of [null, a.token]) {
    const view = await state(token);
    for (const k of ['undo','redo','undoLabel','redoLabel','savedAt']) assert.ok(!(k in view));
  }
  await action(a.token, {type:'undo', expectedVersion:s.version}, 403);
  s = await run('order', {order:[5,9]});
  assert.match(s.undoLabel, /顺序/);
  assert.deepEqual((await run('undo')).order, original);
  s = await run('redo');
  assert.deepEqual(s.order, [5,9]);
  s = await run('advance', pos(s));
  now += 13_000;
  s = await action(a.token, {type:'done', ...pos(s)});
  assert.deepEqual(s.finished, [5]);
  s = await run('advance', pos(s));
  now += 2_000;
  assert.equal(s.current, 9);
  s = await run('undo');
  assert.equal(s.current, 5);
  assert.deepEqual(s.finished, [5]);
  assert.equal(s.remaining, 47_000);
  assert.equal(s.deadline, null);
  s = await run('redo');
  assert.equal(s.remaining, 58_000);
  assert.equal(s.current, 9);
  s = await run('resume');
  assert.equal(s.deadline, now + 58_000);
  s = await run('advance', {...pos(s), force:true});
  assert.equal(s.phase, 'review');
  const report = {scores:[{seat:5, score:14}], flags:['B3'], notice:'已确认'};
  s = await run('publish', report);
  assert.match(s.undoLabel, /公示/);
  s = await run('undo');
  assert.deepEqual(s.flags, []);
  assert.deepEqual(rows(s), [[5,0],[9,0]]);
  s = await run('redo');
  assert.deepEqual(s.flags, report.flags);
  assert.deepEqual(rows(s), [[5,14],[9,0]]);
  s = await run('advance', pos(s));
  assert.equal(s.round, 2);
  const shuffled = [...s.order];
  s = await run('undo');
  assert.equal(s.round, 1);
  assert.equal(s.phase, 'review');
  assert.equal(s.history.length, 0);
  assert.equal(s.notice, '已确认');
  s = await run('redo');
  assert.deepEqual(s.order, shuffled);
  assert.equal(s.history[0].notice, '已确认');
  for (let i = 0; i < 4; i++) s = await run('advance', {...pos(s), force:true});
  assert.equal(s.phase, 'ended');
  assert.equal(s.history.length, 2);
  const end = await state(host);
  s = await run('undo');
  assert.equal(s.phase, 'review');
  assert.equal(s.history.length, 1);
  assert.deepEqual(s.finished, shuffled);
  assert.equal(s.remaining, 30_000);
  s = await run('redo');
  assert.deepEqual(s.history, end.history);
  assert.equal(s.phase, 'ended');
  assert.equal(s.remaining, null);
  await run('undo');
  await run('publish', {notice:'重新公示'});
  await run('redo', {}, 409);
});

test('重置回退只恢复相同座位的私有资料，新笔记和轮换后的凭证不会回滚', async t => {
  const {host, joinSeat, run, state, stream, action, recover} = await fixture(t);
  const a = await joinSeat(1), b = await joinSeat(4);
  const display = await stream();
  const owner = await stream(host);
  await action(a.token, {type:'save', notes:'第一条私密记录'});
  assert.equal(display.frames.length, 1);
  assert.equal(owner.frames.length, 1);
  await run('start', {...settings, jobs:['内部甲','内部乙']});
  const job = (await state(a.token)).private.job;
  assert.ok(job);
  await run('undo');
  assert.equal((await state(a.token)).private.job, job);
  await run('redo');
  await action(b.token, {type:'save', notes:'另一个人的记录'});
  const previous = (await state(b.token)).private;
  await run('reset');
  assert.deepEqual((await state(a.token)).private, {job:'',notes:''});
  const fresh = await recover({seat:1, code:a.state.recoveryCode});
  await action(fresh.token, {type:'save', notes:'新记录'});
  await run('undo');
  assert.deepEqual((await state(fresh.token)).private, {job, notes:'新记录'});
  assert.deepEqual((await state(b.token)).private, previous);
  await state(a.token, 401);
  assert.equal((await state(fresh.token)).recoveryCode, fresh.state.recoveryCode);
  await action(fresh.token, {type:'save', job:'内部新职业'});
  await run('redo');
  assert.deepEqual((await state(fresh.token)).private, {job:'内部新职业', notes:'新记录'});
  await run('undo');
  assert.deepEqual((await state(fresh.token)).private, {job:'内部新职业', notes:'新记录'});
  const lobby = await run('reset');
  assert.ok(lobby.undoLabel);
  await action(fresh.token, {type:'leave'});
  const replacement = await joinSeat(1);
  assert.deepEqual(replacement.state.private, {job:'',notes:''});
  assert.equal((await state(host)).undoLabel, '');
  await run('undo', {}, 409);
  for (const stream of [display, owner]) {
    assert.doesNotMatch(JSON.stringify(stream.frames), /私密记录|新记录|内部|另一个人|recoveryCode|"private"/);
  }
});

test('重复或迟到提交只执行一次，同一房间可连续回溯至少 80 次', async t => {
  const {host, run, action, state} = await fixture(t);
  let s = await run('demo');
  const twice = {type:'advance', expectedVersion:s.version, ...pos(s)};
  const first = action(host, twice);
  const second = action(host, twice, 409);
  [s] = await Promise.all([first, second]);
  assert.equal(s.phase, 'turn');
  const version = s.version;
  await action(host, {type:'undo'}, 409);
  await run('undo');
  await run('redo');
  await action(host, {type:'reset', expectedVersion:version}, 409);
  for (let i = 0; i < 84; i++) await run('publish', {notice:String(i)});
  for (let i = 0; i < 80; i++) await run('undo');
  s = await state(host);
  assert.equal(s.notice, '3');
  assert.equal(s.current, s.order[0]);
  assert.ok(s.redoLabel);
});

test('写入失败保留内存、凭证、票据及 SSE，不广播失败的修改', async t => {
  let fail = false;
  const storage = {
    load() { return []; },
    save(room) {
      if (fail) throw new Error('private storage error');
      room.savedAt = Date.now();
    }
  };
  const {host, action, state, stream, run, joinSeat, recover} = await fixture(t, storage);
  const a = await joinSeat(7);
  await run('start', settings);
  const {ticket, verify} = await recover({seat:7, request:true});
  const original = await state(host);
  const [{id}] = original.recoveryRequests;
  const old = await stream(a.token), screen = await stream();
  fail = true;
  await run('recovery', {id, approve:true, verify}, 503);
  await action(a.token, {type:'save', notes:'没有保存成功'}, 503);
  await recover({seat:7, code:a.state.recoveryCode}, 503);
  await run('publish', {notice:'被拒绝的公示'}, 503);
  await run('undo', {}, 503);
  assert.deepEqual(await state(host), original);
  assert.equal((await state(a.token)).private.notes, '');
  assert.deepEqual(await recover({ticket}), {pending:true});
  assert.equal(old.frames.length, 1);
  assert.equal(screen.frames.length, 1);
  fail = false;
  await run('recovery', {id, approve:true, verify});
  assert.equal(old.writableEnded, true);
  await state(a.token, 401);
  const next = await recover({ticket});
  assert.equal(next.state.me, a.state.me);
});

test('独立临时存档重启后恢复已完成、计时、资料和历史，过期票据不会复活', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const dir = mkdtempSync(join(tmpdir(), 'floor-undo-'));
  let storage = createStorage(dir);
  t.after(() => { storage.close(); rmSync(dir, {recursive:true, force:true}); });
  const {host, rooms, restart, run, joinSeat, action, state, recover} = await fixture(t, storage);
  const a = await joinSeat(4);
  const privateData = {job:'测试职业', notes:'测试私密记录'};
  await action(a.token, {type:'save', ...privateData});
  let s = await run('start', settings);
  s = await run('advance', pos(s));
  await action(a.token, {type:'done', ...pos(s)});
  await run('publish', {notice:'归档前修改'});
  s = await run('undo');
  await run('resume');
  const {ticket} = await recover({seat:4, request:true});
  now += 12_000;
  rooms.checkpoint();
  storage.close();
  now += 48 * 3600 * 1000;
  storage = createStorage(dir);
  restart(storage);
  const view = await state(a.token);
  assert.deepEqual(view.private, privateData);
  assert.deepEqual(view.finished, [4]);
  assert.equal(view.phase, 'turn');
  assert.equal(view.remaining, 48_000);
  assert.equal(view.deadline, null);
  assert.equal(view.recoveryCode, a.state.recoveryCode);
  const control = await state(host);
  assert.ok(control.savedAt);
  assert.deepEqual(control.recoveryRequests, []);
  await recover({ticket}, 410);
  assert.equal(control.redoLabel, s.redoLabel);
  assert.equal((await run('redo')).notice, '归档前修改');
  assert.equal((await recover({seat:4, code:view.recoveryCode})).state.me, a.state.me);
});
