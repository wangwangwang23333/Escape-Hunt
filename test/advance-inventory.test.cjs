'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const {createRooms} = require('../server/rooms.cjs');

// Real room requests, separate credentials and a restartable in-memory save.
async function table(t, jobs, options = {}) {
  let saved, base = '/api/rooms';
  const storage = {
    save(room) { saved = structuredClone(room); },
    load() { return saved ? [structuredClone(saved)] : []; }
  };
  let rooms = createRooms({storage});
  t.after(() => rooms.close());
  function restart(edit = () => {}) {
    rooms.close();
    edit(saved);
    rooms = createRooms({storage});
  }
  const keys = new Map();
  function request(who, suffix = '', data) {
    const req = Readable.from(data ? [Buffer.from(JSON.stringify(data))] : []);
    req.method = data ? 'POST' : 'GET';
    req.headers = keys.has(who) ? {authorization:'Bearer ' + keys.get(who)} : {};
    return new Promise((resolve, reject) => {
      const res = {
        writeHead(status) { this.status = status; },
        end(body) {
          const result = JSON.parse(body);
          if (this.status === 200) resolve(result);
          else reject(Object.assign(new Error(result.error), {status:this.status}));
        }
      };
      assert.ok(rooms.handle(req, res, new URL(base + suffix, 'http://local')));
    });
  }
  const created = await request(null, '', {});
  base += '/' + created.code;
  keys.set('host', created.token);
  for (const seat of [1,4]) keys.set(seat, (await request(null, '/join', {seat, name:'测试' + seat})).token);
  const read = who => request(who);
  async function act(who, type, fields = {}) {
    const {version, round, phase, current} = await read(who);
    return (await request(who, '/action', {type, expectedVersion:version, round, phase, current, ...fields})).state;
  }
  const host = (type, data) => act('host', type, data);
  const sheet = (who, op, data) => act(who, 'sheet', {op, ...data});
  const build = (who, location, load) => sheet(who, 'build', {location, speed:4, power:6-load, load});
  const force = () => host('advance', {force:true, waitForSettlement:true});
  async function recover(seat) {
    const code = (await read(seat)).recoveryCode;
    const {token, state} = await request(null, '/recover', {seat, code});
    keys.set(seat, token);
    return state;
  }
  async function blocked(seat) {
    const before = await read('host');
    assert.match(before.advanceBlocked, new RegExp(seat + ' 号.*回座.*撤销'));
    assert.doesNotMatch(before.advanceBlocked, /金条|垃圾场|刀|霰弹枪|B\d+/);
    for (const who of [null,1,4]) assert.equal((await read(who)).advanceBlocked, undefined);
    for (const data of [{}, {force:true}, {force:true, waitForSettlement:true}]) {
      await assert.rejects(host('advance', data), {status:409, message:before.advanceBlocked});
    }
    assert.deepEqual(await read('host'), before);
  }
  await host('start', {guided:true, rounds:6, jobs, ...options});
  const a = (await read(1)).sheet.job === jobs[0] ? 1 : 4, b = 5-a;
  if (!options.openingBattle) await host('order', {order:[a,b]});
  return {a,b,act,host,read,sheet,build,force,recover,blocked,restart};
}

test('超重武器不能通过代确认参加战斗，离线可撤销抽牌后跳过，平战力双方无伤', async t => {
  const {a,b,act,host,read,sheet,build,force,blocked} = await table(t, ['化学家','私家侦探']);
  await build(a, '103', 0);
  await build(b, 'B307', 0);
  await host('advance');
  await sheet(a, 'move', {path:['B106','B107']});
  const draw = await sheet(a, 'draw', {count:2});
  assert.equal(draw.sheet.over, true);
  await assert.rejects(act(a, 'done'), /超重/);
  await blocked(a);
  assert.equal((await host('undo')).advanceBlocked, undefined);
  await host('redo');
  await blocked(a);
  await host('undo');
  assert.equal((await force()).current, b);
  assert.deepEqual((await read(a)).sheet.bag, []);
  await sheet(b, 'move', {path:['B308','B206','B106','B107']});
  await sheet(b, 'vote', {level:'B7'});
  await act(b, 'done');
  const review = await host('advance');
  assert.deepEqual(review.checks.hpSteps[1].map(p => p.hp), [10,10]);
});

test('付金条后未选牌不能代确认，重启回座后可继续选且只支付一次', async t => {
  const {a,b,sheet,build,host,force,blocked,restart,recover} = await table(t, ['富豪','化学家']);
  await build(a, '103', 3);
  await build(b, 'B307', 3);
  await host('advance');
  await sheet(a, 'move', {path:['B106','B107']});
  const paid = await sheet(a, 'gold');
  await blocked(a);
  restart();
  await blocked(a);
  assert.deepEqual((await recover(a)).sheet.loot.gold, paid.sheet.loot.gold);
  const picked = await sheet(a, 'pick', {item:'霰弹枪'});
  assert.deepEqual(picked.sheet.bag, ['金条','金条','霰弹枪']);
  assert.equal((await force()).current, b);
});

test('末位垃圾场选留未完成时不可跳过，选留后仍可单独等待结算', async t => {
  const {a,b,host,sheet,build,force,blocked,restart} = await table(t, ['化学家','私家侦探']);
  await build(a, '103', 3);
  await build(b, 'B402', 3);
  await host('advance');
  assert.equal((await force()).current, b);
  await sheet(b, 'move', {path:['B503']});
  // Force only the draw order. The real draw must remove the physical cards.
  restart(({game}) => {
    game.drawOrder.B503.sort((i,j) => Number(game.stock.B503[i] === '垃圾') - Number(game.stock.B503[j] === '垃圾'));
  });
  const draw = await sheet(b, 'draw', {count:3});
  assert.equal(draw.sheet.loot.choose.length, 3);
  assert.equal(draw.sheet.over, false);
  await blocked(b);
  await sheet(b, 'keep', {items:draw.sheet.loot.choose.slice(0,2)});
  const skipped = await force();
  assert.equal(skipped.phase, 'turn');
  assert.deepEqual(skipped.finished, [a,b]);
  assert.equal((await host('advance')).phase, 'review');
});

test('讨论交易导致的超重不能强推，回座整理后可推进', async t => {
  const {a,b,host,sheet,build,force,blocked,recover} = await table(t, ['富豪','化学家']);
  await build(a, '103', 3);
  await build(b, 'B307', 0);
  await sheet(a, 'offer', {to:b, item:'金条'});
  await sheet(b, 'accept', {from:a});
  await blocked(b);
  await recover(b);
  await sheet(b, 'discard', {item:'金条'});
  assert.equal((await host('advance')).phase, 'turn');
  assert.equal((await force()).current, b);
});

test('出生战也不能携带超重物资，仍允许房主为未分配的玩家使用默认加点', async t => {
  const {a,build,blocked,force} = await table(t, ['富豪','化学家'], {openingBattle:true});
  await build(a, 'B307', 2);
  await blocked(a);
  await build(a, 'B307', 3);
  const opened = await force();
  assert.equal(opened.advanceBlocked, undefined);
  assert.ok(opened.checks.opening);
  assert.equal((await force()).phase, 'turn');
});

test('旧存档已跳过未完成选牌的座位，结算前可撤销跳过并回座继续', async t => {
  const {a,b,build,host,sheet,force,restart,recover,read} = await table(t, ['富豪','化学家']);
  await build(a, '103', 3);
  await build(b, 'B307', 3);
  await host('order', {order:[b,a]});
  await host('advance');
  await force();
  await sheet(a, 'move', {path:['B106','B107']});
  await sheet(a, 'gold');
  // A legacy host skip only appended the last seat to finished. Reuse a
  // genuine checkpoint from this point so undo restores the paid choice.
  await host('publish', {notice:'等待结算'});
  restart(room => room.finished.push(a));
  const state = await read('host');
  assert.match(state.advanceBlocked, /撤销到.*回座/);
  await assert.rejects(force(), {status:409, message:state.advanceBlocked});
  assert.deepEqual((await host('undo')).finished, [b]);
  assert.ok((await recover(a)).sheet.loot.gold.includes('手枪'));
  await sheet(a, 'pick', {item:'手枪'});
  assert.deepEqual((await force()).finished, [b,a]);
  assert.equal((await host('advance')).phase, 'review');
});
