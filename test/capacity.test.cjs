'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const {mkdtempSync,rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {createRooms} = require('../server/rooms.cjs');
const {createStorage} = require('../server/persistence.cjs');

// No listener. Only these temporary database copies are opened.
async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'capacity-'));
  let storage, rooms, base = '/api/rooms', number = 0;
  function open() { storage = createStorage(dir); rooms = createRooms({storage}); }
  function close() { rooms.close(); storage.close(); }
  open();
  t.after(() => { close(); rmSync(dir,{recursive:true,force:true}); });

  function request(suffix,token,data,status=200) {
    const req = Readable.from(data?[Buffer.from(JSON.stringify(data))]:[]);
    req.method = data?'POST':'GET';
    req.headers = token?{authorization:'Bearer '+token}:{};
    return new Promise((resolve,reject)=>{
      const res = {
        writeHead(n) { this.status = n; },
        end(chunk) {
          try {
            const body = JSON.parse(chunk);
            assert.equal(this.status,status,body.error || data?.type || suffix);
            if (status >= 400) assert.deepEqual(Object.keys(body),['error']);
            resolve(body);
          } catch(error) { reject(error); }
        }
      };
      assert.ok(rooms.handle(req,res,new URL(base+suffix,'http://test')));
    });
  }
  const {code,token:host,state} = await request('',null,{});
  assert.equal(state.capacity,9);
  base += '/'+code;
  const get = token => request('',token);
  const act = async (token,body,status) => (await request('/action',token,body,status)).state;
  const run = async (type,fields={},status) =>
    act(host,{type,expectedVersion:(await get(host)).version,...fields},status);
  return {
    get,act,run,host,
    limit:(capacity,status)=>run('capacity',{capacity},status),
    join:(seat,status)=>request('/join',null,{seat,name:'玩家'+(++number)},status),
    recover:(seat,code)=>request('/recover',null,{seat,code}),
    restart(change){close(); if(change) change(dir); open();}
  };
}

test('大厅只有房主可设置人数。容量和座号独立，回座、换座不占新增名额',async t=>{
  const api = await fixture(t);
  const {get,host,act,run,limit} = api;
  await act(host,{type:'capacity',capacity:2},409);
  for (const value of [0,10,1.5,'3',false,null]) await limit(value,400);
  const old = (await get()).version;
  await limit(3);
  await act(host,{type:'capacity',capacity:5,expectedVersion:old},409);
  const player = await api.join(9);
  assert.equal(player.state.capacity,3);
  await act(player.token,{type:'capacity',capacity:5,expectedVersion:player.state.version},403);
  await run('addBot',{seat:8});
  const full = await run('fillBots');
  assert.deepEqual(full.players.map(p=>p.seat),[1,8,9]);
  assert.equal(full.capacity,3);
  assert.equal(full.demo,false);
  assert.equal((await get()).capacity,3);
  const before = await get();
  await api.join(7,409);
  await run('addBot',{},409);
  await run('fillBots',{},409);
  await limit(2,409);
  assert.deepEqual(await get(),before);
  const rotated = await api.recover(9,player.state.recoveryCode);
  await act(rotated.token,{type:'seat',seat:7});
  await run('remove',{id:full.players[0].id});
  await api.join(9);
  assert.deepEqual((await get()).players.map(p=>p.seat),[7,8,9]);
  await limit(4);
  assert.equal((await get(rotated.token)).capacity,4);
  api.restart();
  assert.equal((await get(host)).capacity,4);
  assert.equal((await get(rotated.token)).capacity,4);
  const game = await run('start',{guided:true,rounds:6});
  assert.equal(game.players.length,3);
  assert.equal(game.capacity,4);
  await limit(5,409);
  assert.equal((await run('reset')).capacity,4);
  await limit(2);
  api.restart();
  assert.equal((await get()).capacity,2);
  assert.equal((await run('undo')).capacity,4);
  const restored = await run('undo');
  assert.equal(restored.capacity,4);
  assert.equal(restored.players.length,3);
  assert.equal(restored.phase,'talk');
  assert.equal((await run('redo')).capacity,4);
  assert.equal((await run('redo')).capacity,2);
});

test('单人容量下的空厅演示仍显示九席，重启与退回大厅不覆盖配置',async t=>{
  const api = await fixture(t);
  await api.limit(1);
  const demo = await api.run('demo',{guided:true});
  assert.equal(demo.capacity,9);
  assert.equal(demo.demo,true);
  assert.equal(demo.players.length,9);
  api.restart();
  assert.equal((await api.get()).capacity,9);
  assert.equal((await api.run('reset')).capacity,1);
  assert.equal((await api.run('undo')).capacity,9);
  assert.equal((await api.run('redo')).capacity,1);
  await api.join(9);
  await api.join(1,409);
  await api.run('fillBots',{},409);
  await api.run('addBot',{},409);
  assert.equal((await api.run('start',{guided:true,rounds:1})).capacity,1);
});

test('缺少容量字段的旧局按九席恢复，保留原有设备令牌及座号',async t=>{
  const {DatabaseSync} = require('node:sqlite');
  const {serialize,deserialize} = require('node:v8');
  const {createHash} = require('node:crypto');
  const api = await fixture(t);
  const a = await api.join(9);
  api.restart(dir => {
    for (const file of ['rooms.sqlite','rooms.backup.sqlite']) {
      const db = new DatabaseSync(join(dir,file));
      try {
        const room = deserialize(db.prepare('SELECT payload FROM rooms').get().payload);
        delete room.capacity;
        const bytes = serialize(room);
        db.prepare('UPDATE rooms SET payload=?,digest=?').run(bytes,createHash('sha256').update(bytes).digest('hex'));
      } finally { db.close(); }
    }
  });
  const s = await api.get(a.token);
  assert.equal(s.capacity,9);
  assert.equal(s.players[0].seat,9);
  assert.equal(s.recoveryCode,a.state.recoveryCode);
  assert.equal((await api.run('fillBots')).players.length,9);
});
