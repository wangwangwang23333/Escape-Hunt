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
  assert.equal(state.capacity,10);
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

const prefs = {
  guided:true, rounds:5, opening:480, talk:300, turn:75, review:90,
  jobs:['富豪','预言家','黑客'], showJobs:true
};

test('大厅设置只给房主，容量、计时和职业按一次操作保存、撤销和重做，对局结束后沿用', async t => {
  const api = await fixture(t);
  const {host, run, get} = api;
  const player = await api.join(3);
  assert.equal((await get(host)).prefs, null);
  const saved = await run('settings', {capacity:3, prefs});
  assert.deepEqual(saved.prefs, prefs);
  assert.equal(saved.capacity, 3);
  assert.match(saved.undoLabel, /开局设置/);
  for (const view of [await get(), await get(player.token)]) {
    assert.equal(view.capacity, 3);
    assert.doesNotMatch(JSON.stringify(view), /"prefs"|"showJobs"|"publicJobs"|富豪|预言家|黑客/);
  }
  api.restart();
  assert.deepEqual((await get(host)).prefs, prefs);
  const original = await run('undo');
  assert.equal(original.capacity, 10);
  assert.equal(original.prefs, null);
  api.restart();
  const restored = await run('redo');
  assert.equal(restored.capacity, 3);
  assert.deepEqual(restored.prefs, prefs);
  const changed = {...prefs, talk:180, jobs:[], showJobs:false};
  await run('settings', {capacity:5, prefs:changed});
  const undone = await run('undo');
  assert.equal(undone.capacity, 3);
  assert.deepEqual(undone.prefs, prefs);
  await run('redo');
  assert.deepEqual((await api.limit(6)).prefs, changed);
  const started = await run('start', {guided:true, rounds:6});
  assert.ok(!('prefs' in started));
  assert.equal(started.rounds, 6);
  assert.equal(started.durations.talk, 300);
  await run('settings', {capacity:4, prefs}, 409);
  api.restart();
  assert.ok(!('prefs' in await get(host)));
  const lobby = await run('reset');
  assert.equal(lobby.capacity, 6);
  assert.deepEqual(lobby.prefs, changed);
  assert.ok(!('prefs' in await run('undo')));
  assert.deepEqual((await run('redo')).prefs, changed);
});

test('开局设置校验版本和各字段，失败保留旧设置、人数及回退记录', async t => {
  const api = await fixture(t);
  const {host, run, get, act} = api;
  const a = await api.join(1);
  await api.join(2);
  const before = await run('settings', {capacity:4, prefs});
  const change = {type:'settings', capacity:3, prefs};
  await act(a.token, {...change, expectedVersion:before.version}, 403);
  await act(host, change, 409);
  await act(host, {...change, expectedVersion:before.version-1}, 409);
  await run('settings', {...change, capacity:1}, 409);
  await run('settings', {...change, capacity:11}, 400);
  await run('settings', {...change, prefs:null}, 400);
  for (const invalid of [
    {guided:1}, {showJobs:'false'}, {showJobSeats:'true'}, {rounds:0}, {rounds:13}, {opening:undefined},
    {opening:null}, {talk:14}, {turn:45.5}, {review:1801}, {talk:'300'},
    {jobs:'黑客'}, {jobs:['黑客','黑客']}, {jobs:['','黑客']}, {jobs:['自拟职业','黑客']}
  ]) await run('settings', {capacity:3, prefs:{...prefs, ...invalid}}, 400);
  assert.deepEqual(await get(host), before);
  const manual = {...prefs, guided:false, jobs:['自拟职业','另一职业']};
  assert.deepEqual((await run('settings', {capacity:3, prefs:manual})).prefs, manual);
  await run('addBot');
  await run('settings', {capacity:3, prefs:manual}, 409);
  assert.deepEqual((await run('settings', {capacity:3, prefs})).prefs, prefs);
});

test('逐人公开职业设置跨重启存档，改回隐藏后一并关闭，撤销保留旧版设置形状', async t => {
  const {run, restart, get, host} = await fixture(t);
  const save = prefs => run('settings', {capacity:3, prefs});
  await save(prefs);
  const visible = {...prefs, showJobSeats:true};
  assert.deepEqual((await save(visible)).prefs, visible);
  restart();
  assert.deepEqual((await get(host)).prefs, visible);
  assert.ok(!('prefs' in await get()));
  assert.deepEqual((await run('undo')).prefs, prefs);
  assert.deepEqual((await run('redo')).prefs, visible);
  const hidden = await save({...visible, showJobs:false});
  assert.equal(hidden.prefs.showJobs, false);
  assert.equal(hidden.prefs.showJobSeats, false);
});

test('大厅只有房主可设置人数。容量和座号独立，回座、换座不占新增名额',async t=>{
  const api = await fixture(t);
  const {get,host,act,run,limit} = api;
  await act(host,{type:'capacity',capacity:2},409);
  for (const value of [0,11,1.5,'3',false,null]) await limit(value,400);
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

test('未传职业池时，演示与满员开局使用推荐配置，手选仍可同时启用慈善家和饮品师',async t=>{
  const {run,join}=await fixture(t);
  const {recommendedJobs,extraJob}=require('../public/seats.js');
  const options={guided:true,showJobs:true,rounds:6};
  const demo=await run('demo',options);
  assert.deepEqual(demo.publicJobs,[...recommendedJobs].sort());
  await run('reset');
  await join(1);
  await run('fillBots');
  const full=await run('start',options);
  assert.deepEqual(full.publicJobs,[...recommendedJobs,extraJob].sort());
  assert.ok(!full.publicJobs.includes('慈善家')&&!full.publicJobs.includes('饮品师'));
  await run('reset');
  await run('fillBots');
  const jobs=['慈善家','饮品师',...recommendedJobs.slice(2),extraJob];
  assert.deepEqual((await run('start',{...options,jobs})).publicJobs,jobs.slice().sort());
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
        delete room.prefs;
        const bytes = serialize(room);
        db.prepare('UPDATE rooms SET payload=?,digest=?').run(bytes,createHash('sha256').update(bytes).digest('hex'));
      } finally { db.close(); }
    }
  });
  const s = await api.get(a.token);
  assert.equal(s.capacity,9);
  assert.equal((await api.get(api.host)).prefs, null);
  assert.equal(s.players[0].seat,9);
  assert.equal(s.recoveryCode,a.state.recoveryCode);
  assert.equal((await api.run('fillBots')).players.length,9);
});

test('十名真人共用一房，10 号换座、找回、正式发牌与重启，人数上限仍独立于座号',async t=>{
  const api=await fixture(t);
  const {run,get,host,act}=api;
  const {defaults,startOptions}=require('../public/match-settings.js');
  await api.join(11,400);
  const first=await api.join(10);
  const a=await act(first.token,{type:'seat',seat:1});
  assert.equal(a.players[0].seat,1);
  await act(first.token,{type:'seat',seat:10});
  for(let seat=1;seat<10;seat++)await api.join(seat);
  await api.join(null,409);
  await api.limit(9,409);
  await run('fillBots',{},409);
  const saved=await run('settings',{capacity:10,prefs:defaults});
  assert.deepEqual(saved.prefs.jobs,defaults.jobs);
  assert.equal(saved.players.length,10);
  api.restart();
  const restored=await api.recover(10,first.state.recoveryCode);
  assert.equal(restored.state.players.find(p=>p.id===restored.state.me).seat,10);
  await run('start',startOptions({...defaults,jobs:['慈善家',...defaults.jobs.slice(1)]},false,10),400);
  await run('start',startOptions({...defaults,guided:false},false,10),400);
  const started=await run('start',startOptions(defaults,false,10));
  const jobs=[...defaults.jobs,'催眠师'].sort();
  assert.deepEqual(started.publicJobs,jobs);
  assert.deepEqual(started.players.map(p=>p.job).sort(),jobs);
  const tenth=started.players.find(p=>p.seat===10);
  assert.equal((await get(restored.token)).sheet.job,tenth.job);
  api.restart();
  assert.deepEqual((await get(host)).publicJobs,jobs);
  assert.equal((await get(restored.token)).sheet.seat,10);
  const lobby=await run('undo');
  assert.equal(lobby.players.length,10);
  assert.deepEqual(lobby.prefs.jobs,defaults.jobs);
  assert.deepEqual((await run('redo')).players,started.players);
  await run('reset');
  await act(restored.token,{type:'leave'});
  const nine=await run('start',startOptions(defaults,false,9));
  assert.deepEqual(nine.publicJobs,[...defaults.jobs].sort());
});

test('容量 2 仍可使用 10 号座位，10 号人机有姓名并正确保存',async t=>{
  const api=await fixture(t);
  await api.limit(2);
  await api.join(3);
  const s=await api.run('addBot',{seat:10});
  assert.equal(s.players.length,2);
  assert.equal(s.players[1].seat,10);
  assert.match(s.players[1].name,/^人机·星河$/);
  api.restart();
  assert.deepEqual((await api.get()).players,s.players);
});

test('人机设置仅由房主保存，可撤回并跨重启保留，拒绝无效值',async t=>{
  const api=await fixture(t);
  const {run,get,host}=api;
  const player=await api.join(7);
  const selected={...prefs,botStyle:'aggressive',botOffers:false};
  const save=(fields,status)=>run('settings',{capacity:3,prefs:{...selected,...fields}},status);
  assert.deepEqual((await save()).prefs,selected);
  assert.equal((await get(player.token)).prefs,undefined);
  assert.equal((await get()).prefs,undefined);
  await save({botStyle:'???'},400);
  await save({botOffers:'false'},400);
  await save({botStyle:'mixed',botOffers:true});
  assert.deepEqual((await run('undo')).prefs,selected);
  api.restart();
  assert.deepEqual((await get(host)).prefs,selected);
  await run('fillBots');
  for(const bad of [{botStyle:'???'},{botOffers:0}])await run('start',{guided:true,rounds:6,...bad},400);
  const s=await run('start',{guided:true,rounds:6});
  assert.equal(s.players.filter(p=>p.bot).length,2);
  assert.doesNotMatch(JSON.stringify(s),/botStyles?|botOffers/);
  assert.doesNotMatch(JSON.stringify(await get(player.token)),/botStyles?|botOffers/);
});
