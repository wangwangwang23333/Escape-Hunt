'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('../server.cjs');

async function setup(t, options = {}) {
  const server = createServer({HOST:'127.0.0.1'});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  let base = origin + '/api/rooms';
  const headers = token => token ? {Authorization:'Bearer ' + token} : {};
  async function raw(path, data, token) {
    return fetch(base + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers: {...headers(token), 'Content-Type':'application/json'},
      body: JSON.stringify(data)
    });
  }
  async function request(path, data, token, status = 200) {
    const res = await raw(path, data, token);
    const body = await res.json();
    assert.equal(res.status, status, body.error || path);
    if (status !== 200) assert.deepEqual(Object.keys(body), ['error']);
    return body;
  }
  const {code, token:host} = await request('', options);
  assert.match(code, /^\d{4}$/);
  base += '/' + code;
  async function stream(token) {
    const res = await raw('/events', undefined, token);
    assert.equal(res.status, 200);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let text = '';
    return async () => {
      while (true) {
        const end = text.indexOf('\n\n');
        if (end < 0) {
          const {value, done} = await reader.read();
          if (done) return null;
          text += value;
          continue;
        }
        const event = text.slice(0, end);
        text = text.slice(end + 2);
        if (event.startsWith('data: ')) return JSON.parse(event.slice(6));
      }
    };
  }
  return {
    origin, code, host, raw, stream,
    join: (name, seat, status) => request('/join', {name, seat}, null, status),
    state: (token, status) => request('', undefined, token, status),
    recover: (data, status) => request('/recover', data, null, status),
    action: async (token, data, status) => (await request('/action', data, token, status)).state
  };
}

test('配置与邀请二维码仅使用本机加入链接，拒绝跨站写入和非公开文件', async t => {
  const {origin, code} = await setup(t);
  const config = await (await fetch(origin + '/api/config')).json();
  assert.equal(config.base, origin);
  assert.deepEqual(config.gameIds, ['escape-hunt','starwar','sports','forest']);
  assert.deepEqual(config.playableGames, ['escape-hunt','starwar','sports']);
  assert.equal(config.lan, false);
  assert.equal(typeof config.serverTime, 'number');
  const homepage = await (await fetch(origin + '/')).text();
  assert.match(homepage, /<script type="module" src="\/app\.js"/);
  for (const path of ['/join', '/join/' + code, '/host/' + code, '/screen/' + code]) {
    assert.equal(await (await fetch(origin + path)).text(), homepage);
  }
  const qr = link => fetch(origin + '/qr.svg?link=' + encodeURIComponent(link));
  const good = await qr(config.base + '/join/' + code);
  assert.equal(good.status, 200);
  assert.match(good.headers.get('content-type'), /^image\/svg\+xml/);
  assert.match(await good.text(), /^<svg .*<path /);
  assert.equal((await qr(origin + '/join/' + code + '?token=private')).status, 400);
  assert.equal((await qr('https://example.com/join/' + code)).status, 400);
  for (const route of ['/server.cjs', '/server/rooms.cjs', '/vendor/qrcode.js', '/.env']) {
    assert.equal((await fetch(origin + route)).status, 404);
  }
  for (const headers of [{'Content-Type':'text/plain'}, {'Content-Type':'application/json', Origin:'https://example.com'}]) {
    const res = await fetch(origin + '/api/rooms', {method:'POST', headers, body:'{}'});
    assert.equal(res.status, 403);
  }
});

test('胡闹运动会开赛断开大厅语音，撤销回大厅后可重连，重做再次断开', {timeout:10000}, async t => {
  const {WebSocket} = require('../vendor/ws');
  const {origin, code, host, join, state, action} = await setup(t, {gameId:'sports'});
  const {token} = await join('甲', 1);
  await join('乙', 6);
  const run = async (type, fields) => action(host, {type, expectedVersion:(await state(host)).version, ...fields});
  const connect = async () => {
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/api/rooms/' + code + '/plaza', {origin});
    t.after(() => ws.terminate());
    await once(ws, 'open');
    const welcome = once(ws, 'message');
    ws.send(JSON.stringify({token}));
    assert.equal(JSON.parse((await welcome)[0]).seat, 1);
    return ws;
  };
  await run('settings', {capacity:2, prefs:{plaza:true}});
  const closed = once(await connect(), 'close');
  await run('sport', {op:'start'});
  await closed;
  await assert.rejects(connect());
  assert.equal((await run('undo')).plaza, true);
  const closedAgain = once(await connect(), 'close');
  await run('redo');
  await closedAgain;
  await assert.rejects(connect());
});

test('入座、换座及退出校验权限，凭码回座轮换令牌并关闭旧手机连接', {timeout:5000}, async t => {
  const {host, join, action, state, raw, stream, recover} = await setup(t);
  await join(' ', 1, 400);
  await join('甲'.repeat(2000), 1, 413);
  const a = await join('甲', 2);
  const b = await join('乙');
  await join('甲', 3, 409);
  await join('丙', 2, 409);
  await action(null, {type:'ready', ready:true}, 401);
  await action(a.token, {type:'reset'}, 403);
  await action(a.token, {type:'seat', seat:1}, 409);
  await action(a.token, {type:'seat', seat:3});
  await action(a.token, {type:'ready', ready:true});
  const code = a.state.recoveryCode;
  assert.match(code, /^\d{6}$/);
  assert.notEqual(b.state.recoveryCode, code);
  for (const token of [null, host, b.token]) {
    const view = await state(token);
    if (token !== b.token) assert.ok(!('recoveryCode' in view));
    assert.ok(view.players.every(p => !('recoveryCode' in p) && !('token' in p)));
  }
  const old = await stream(a.token);
  assert.equal((await old()).recoveryCode, code);
  await recover({seat:2, code}, 403);
  await recover({seat:1, code}, 403);
  const pair = await Promise.all([1, 2].map(() => raw('/recover', {seat:3, code})));
  assert.deepEqual(pair.map(r => r.status).sort(), [200, 403]);
  const next = await pair.find(r => r.ok).json();
  assert.equal(next.state.me, a.state.me);
  assert.notEqual(next.state.recoveryCode, code);
  assert.notEqual(next.token, a.token);
  assert.equal(next.state.players.find(p => p.seat === 3).ready, true);
  const cleared = await old();
  assert.equal(cleared.me, null);
  assert.ok(!('recoveryCode' in cleared));
  assert.equal(await old(), null);
  await state(a.token, 401);
  await action(a.token, {type:'leave'}, 401);
  await action(next.token, {type:'leave'});
  await state(next.token, 401);
  await action(host, {type:'remove', id:b.state.me});
  await state(b.token, 401);
  assert.deepEqual((await state()).players, []);
});

test('忘码申请仅房主可核验，核验数字由申请手机出示，票据一次有效', async t => {
  const {host, join, action, state, recover} = await setup(t);
  const a = await join('甲', 4);
  const requestSeat = () => recover({seat:4, request:true});
  const cancel = await requestSeat();
  await recover({ticket:cancel.ticket, cancel:true});
  await recover({ticket:cancel.ticket}, 410);
  const {ticket, verify, expires} = await requestSeat();
  assert.match(verify, /^\d{4}$/);
  assert.deepEqual(await recover({ticket}), {pending:true});
  await recover({seat:4, request:true}, 409);
  for (const key of [null, a.token]) assert.ok(!('recoveryRequests' in await state(key)));
  const requests = (await state(host)).recoveryRequests;
  const [{id}] = requests;
  assert.deepEqual(requests, [{id, seat:4, expires}]);
  assert.notEqual(id, ticket);
  const review = {type:'recovery', id, approve:true, verify};
  await action(a.token, review, 403);
  await action(host, {...review, verify:'0000'}, 403);
  await action(host, review);
  await state(a.token, 401);
  await recover({seat:4, code:a.state.recoveryCode}, 403);
  const next = await recover({ticket});
  assert.equal(next.state.me, a.state.me);
  await recover({ticket}, 410);
  const pending = await requestSeat();
  await recover({seat:4, code:next.state.recoveryCode});
  await recover({ticket:pending.ticket}, 410);
});

const durations = {talk: 180, turn: 60, review: 90};
const start = {type:'start', rounds:2, durations};
const advance = ({round, phase, current}, force = false) => ({
  type:'advance', round, phase, current, force
});
const done = ({round, phase, current}) => ({type:'done', round, phase, current});

test('手动重排、本人确认、强制跳过和防重放。复盘归档后新轮保留标记与分数', async t => {
  const {host, join, state, action} = await setup(t);
  await action(host, start, 409);
  const a = await join('阿甲', 8);
  const b = await join('阿乙', 3);
  const run = (data, status) => action(host, data, status);
  await run({type:'demo'}, 409);
  await run({...start, rounds:13}, 400);
  await run({...start, durations:{...durations, talk:14}}, 400);
  await run({...start, durations:{...durations, turn:1801}}, 400);
  await run({type:'publish', flags:[]}, 409);
  let s = await run(start);
  assert.equal(s.phase, 'talk');
  assert.equal(s.round, 1);
  assert.equal(s.current, null);
  assert.deepEqual([...s.order].sort(), [3, 8]);
  await join('迟到', 4, 409);
  await run({type:'order', order:[3,3]}, 400);
  await run({type:'order', order:[1,3]}, 400);
  await run({type:'advance', round:1}, 409);
  await action(b.token, {type:'order', order:[8,3]}, 403);
  s = await run({type:'order', order:[8,3]});
  assert.deepEqual(s.order, [8,3]);
  s = await run(advance(s));
  assert.equal(s.current, 8);
  assert.equal(s.phase, 'turn');
  await run({type:'order', order:[3,8]}, 409);
  await run(advance(s), 409);
  await action(b.token, done(s), 403);
  await action(a.token, {type:'done'}, 409);
  await action(a.token, {...done(s), round:2}, 409);
  s = await action(a.token, done(s));
  assert.equal(s.current, 8);
  assert.deepEqual(s.finished, [8]);
  assert.deepEqual((await action(a.token, done(s))).finished, [8]);
  const old = advance(s);
  s = await run(old);
  assert.equal(s.current, 3);
  await run(old, 409);
  await run({...advance(s), force:'true'}, 409);
  s = await run(advance(s, true));
  assert.equal(s.phase, 'review');
  assert.equal(s.current, null);
  assert.deepEqual(s.finished, [8,3]);
  const report = {
    type:'publish', notice:'本轮公示\n按现场记录', flags:['2F','B7'],
    scores:[{seat:3, score:-1.5}, {seat:8, score:5}]
  };
  await run({...report, flags:['3F']}, 400);
  await run({...report, notice:'字'.repeat(241)}, 400);
  await run({...report, scores:[{seat:3, score:6}, {seat:1, score:4}]}, 400);
  assert.deepEqual(await state(host), s);
  await action(a.token, report, 403);
  await run(report);
  s = await run(advance(s));
  assert.equal(s.phase, 'talk');
  assert.equal(s.round, 2);
  assert.deepEqual(s.finished, []);
  assert.deepEqual([...s.order].sort(), [3,8]);
  assert.deepEqual(s.flags, report.flags);
  assert.equal(s.notice, '');
  assert.equal(s.players[0].score, -1.5);
  assert.deepEqual(s.history, [{round:1, notice:report.notice, flags:report.flags, scores:report.scores}]);
  await run({type:'order', order:[8,3], round:1}, 409);
  for (let i = 0; i < 3; i++) s = await run(advance(s, true));
  assert.equal(s.phase, 'review');
  const end = await run({type:'publish', flags:['1F'], notice:'已完成', scores:[{seat:8, score:11}]});
  s = await run(advance(end));
  assert.equal(s.phase, 'ended');
  assert.equal(s.deadline, null);
  assert.equal(s.history.length, 2);
  assert.equal(s.history[0].scores[1].score, 5);
  assert.equal(s.history[1].scores[1].score, 11);
  assert.equal(s.history[1].notice, '已完成');
  await run(advance(s), 409);
  s = await run({type:'publish', scores:[{seat:3, score:10}]});
  assert.equal(s.history[1].scores[0].score, 10);
  assert.equal(s.history[1].notice, '已完成');
  assert.equal(s.history[0].scores[0].score, -1.5);
  s = await run({type:'reset'});
  assert.equal(s.phase, 'lobby');
  assert.deepEqual(s.history, []);
  assert.deepEqual(s.flags, []);
  assert.ok(s.players.every(p => !p.ready && p.score === 0));
});

test('单人练习的倒计时可暂停、继续和延长，计时结束等待房主推进', async t => {
  const {host, join, state, action} = await setup(t);
  const a = await join('练习玩家', 9);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const run = (data, status) => action(host, data, status);
  let s = await run({...start, rounds:1, durations:{talk:15, turn:20, review:1800}});
  assert.equal(s.deadline, now + 15_000);
  now += 5_000;
  s = await run({type:'pause'});
  assert.equal(s.remaining, 10_000);
  assert.equal(s.deadline, null);
  await run({type:'pause'}, 409);
  now += 60_000;
  assert.equal((await run({type:'extend'})).remaining, 40_000);
  s = await run({type:'resume'});
  assert.equal(s.remaining, null);
  assert.equal(s.deadline, now + 40_000);
  now += 55_000;
  assert.equal((await state()).phase, 'talk');
  s = await run({type:'extend'});
  assert.equal(s.deadline, now + 30_000);
  s = await run(advance(s));
  assert.equal(s.current, 9);
  assert.equal(s.deadline, now + 20_000);
  now += 60_000;
  assert.equal((await state()).phase, 'turn');
  s = await action(a.token, done(s));
  assert.equal(s.phase, 'turn');
  s = await run(advance(s));
  assert.equal(s.phase, 'review');
  assert.equal(s.deadline, now + 1_800_000);
  s = await run(advance(s));
  assert.equal(s.phase, 'ended');
  await run({type:'extend'}, 409);
});

test('职业与笔记仅本人可见，定向更新、开局保留、无重复分配、回座后可读、重置清空', {timeout:5000}, async t => {
  const {host, join, state, action, stream, recover} = await setup(t);
  const a = await join('甲', 2), b = await join('乙', 5);
  const display = await stream(), phone = await stream(a.token);
  const before = await display();
  await phone();
  const personal = {job:'自定义职业', notes:'个人事项\n勿显示'};
  const saved = await action(a.token, {type:'save', ...personal});
  assert.equal(saved.version, before.version);
  assert.deepEqual((await phone()).private, personal);
  assert.deepEqual((await state(b.token)).private, {job:'', notes:''});
  await action(host, start);
  assert.equal((await display()).phase, 'talk');
  assert.deepEqual((await phone()).private, personal);
  for (const key of [null, host]) {
    const view = await state(key);
    assert.ok(!('private' in view));
    assert.doesNotMatch(JSON.stringify(view), /个人事项|自定义职业/);
  }
  const next = await recover({seat:2, code:a.state.recoveryCode});
  assert.deepEqual(next.state.private, personal);
  const last = await phone();
  assert.equal(last.me, null);
  assert.ok(!('private' in last));
  assert.equal(await phone(), null);
  await action(host, {type:'reset'});
  assert.deepEqual((await state(next.token)).private, {job:'', notes:''});
  const full = {job:'山'.repeat(64), notes:'🌁'.repeat(10000)};
  assert.deepEqual((await action(next.token, {type:'save', ...full})).private, full);
  await action(next.token, {type:'save', notes:full.notes + '字'}, 400);
  await action(next.token, {type:'save', notes:'个人草稿'});
  const jobs = ['职业甲', '职业乙', '职业丙'];
  await action(host, {...start, jobs:['职业甲','职业甲']}, 400);
  const hostView = await action(host, {...start, jobs});
  const one = (await state(next.token)).private;
  const two = (await state(b.token)).private;
  assert.equal(one.notes, '个人草稿');
  assert.ok(jobs.includes(one.job) && jobs.includes(two.job));
  assert.notEqual(one.job, two.job);
  for (const view of [hostView, await state()]) {
    assert.doesNotMatch(JSON.stringify(view), /职业甲|职业乙|职业丙|个人草稿/);
  }
});

test('空大厅演示使用九个示例座位，不可通过回座获取身份，重置清空', async t => {
  const {host, action, recover, join} = await setup(t);
  let s = await action(host, {type:'demo'});
  assert.equal(s.demo, true);
  assert.equal(s.phase, 'talk');
  assert.equal(s.rounds, 6);
  assert.deepEqual(s.durations, {talk:300, turn:60, review:90});
  assert.equal(s.players.length, 9);
  assert.equal(new Set(s.players.map(p => p.name)).size, 9);
  await recover({seat:1, code:'123456'}, 403);
  await recover({seat:1, request:true}, 403);
  await join('甲', 1, 409);
  for (let i = 0; i < 10; i++) s = await action(host, advance(s, true));
  assert.equal(s.phase, 'review');
  assert.deepEqual(s.finished, s.order);
  s = await action(host, {type:'reset'});
  assert.equal(s.demo, false);
  assert.equal(s.players.length, 0);
  await join('甲', 1);
});
