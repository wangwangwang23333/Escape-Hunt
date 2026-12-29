'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {createRooms} = require('../server/rooms.cjs');
const {createStorage} = require('../server/persistence.cjs');

const defaults = {rounds:4, circuit:'tour', layout:'classic', pool:'all', autoNext:true};
// Legacy four-field settings should still start a race with the default intermission.
const sport = {rounds:2, circuit:'wind', layout:'random', pool:'second'};

async function table(t, disk=false) {
  const dir = disk && mkdtempSync(join(tmpdir(), 'floor-sport-settings-'));
  let storage, rooms;
  function open() {
    if (dir) storage = createStorage(dir);
    rooms = createRooms({storage});
  }
  function close() { rooms.close(); storage?.close(); }
  open();
  t.after(() => { close(); if (dir) rmSync(dir, {recursive:true, force:true}); });
  function request(path, body, token, status=200) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.method = body ? 'POST' : 'GET';
    req.headers = token ? {authorization:'Bearer '+token} : {};
    return new Promise((resolve,reject)=>{
      const res = {writeHead(n){this.status=n},end(text){
        if (this.status!==status) return reject(new Error('HTTP '+this.status+' '+text));
        resolve(JSON.parse(text));
      }};
      assert.ok(rooms.handle(req,res,new URL('/api/rooms'+path,'http://local')));
    });
  }
  const {code,token:host,state} = await request('',{gameId:'sports'});
  const path = '/'+code;
  const read = token => request(path,null,token);
  const joinPlayer = (name='蓝莓') => request(path+'/join',{name});
  const run = async (type,fields,status,token=host) => (await request(path+'/action',
    {type,expectedVersion:(await read(host)).version,...fields},token,status)).state;
  return {state,read,run,host,joinPlayer,restart(){close();open();}};
}

test('胡闹运动会可在空房保存赛程，支持撤销、重做、旧端修改语音和重启后开赛',async t=>{
  const {state,read,run,host,joinPlayer,restart} = await table(t,true);
  assert.deepEqual(state.sportRules,defaults);
  const prefs = {plaza:false,sport};
  const saved = await run('settings',{capacity:3,prefs});
  assert.deepEqual(saved.prefs,prefs);
  assert.deepEqual((await read()).sportRules,sport);
  assert.equal((await read()).prefs,undefined);
  assert.deepEqual((await run('undo')).sportRules,defaults);
  restart();
  assert.deepEqual((await run('redo')).sportRules,sport);
  const {token} = await joinPlayer();
  const legacy = await run('settings',{capacity:3,prefs:{plaza:true}});
  assert.deepEqual(legacy.prefs,{plaza:true,sport});
  restart();
  const player = await read(token);
  assert.deepEqual(player.sportRules,sport);
  assert.equal(player.prefs,undefined);
  await run('fillBots');
  const started = await run('sport',{op:'start'});
  assert.equal(started.sport.autoNext,true);
  assert.equal(started.rounds,2);
  assert.equal(started.sport.circuit,'wind');
  assert.equal(started.sport.layout,'random');
  assert.equal(started.sport.track,'twist');
  assert.equal(started.sport.pool,'second');
  assert.ok(started.sport.market.every(id=>id>=37 && id<=72));
  await run('settings',{capacity:3,prefs},409);
  restart();
  assert.deepEqual((await read(host)).sport.cells,started.sport.cells);
  assert.deepEqual((await run('reset')).sportRules,sport);
  await run('fillBots');
  const manual = {...sport,autoNext:false};
  await run('settings',{capacity:3,prefs:{plaza:true,sport:manual}});
  restart();
  assert.equal((await read()).sportRules.autoNext,false);
  const once = await run('sport',{op:'start',circuit:'base',layout:'classic',autoNext:true});
  assert.equal(once.sport.autoNext,true);
  assert.equal(once.rounds,2);
  assert.equal(once.sport.pool,'second');
  assert.equal(once.sport.track,'mild');
  assert.equal(once.sport.layout,'classic');
  assert.deepEqual((await run('reset')).prefs.sport,manual);
});

test('胡闹运动会只有房主能设置比赛，非法参数不得覆盖已保存设置或人数上限',async t=>{
  const {host,read,run,joinPlayer} = await table(t);
  const {token} = await joinPlayer();
  const saved = await run('settings',{capacity:3,prefs:{plaza:false,sport}});
  const update = rules => ({capacity:4,prefs:{plaza:true,sport:rules}});
  await run('settings',update(defaults),403,token);
  for (const invalid of [null, {}, {...sport,rounds:'2'}, {...sport,rounds:3},
    {...sport,circuit:['tour']}, {...sport,circuit:'twist'}, {...sport,layout:'fixed'},
    {...sport,pool:'__proto__'}, {...sport,pool:['first']}, {...sport,extra:true},
    {...sport,autoNext:0}, {...sport,autoNext:null}, {...sport,autoNext:'false'}]) {
    await run('settings',update(invalid),400);
  }
  assert.deepEqual(await read(host),saved);
  await run('fillBots');
  await run('sport',{op:'start',autoNext:'false'},400);
  assert.equal((await read()).phase,'lobby');
});

// Only send race actions. There is no host tab to advance the podium.
async function finishRace(run) {
  for(let i=0;i<1000;i++){
    const s=await run('sport',{op:'auto',speed:4});
    if(['podium','final'].includes(s.sport.stage))return s;
  }
  assert.fail('比赛没有结束');
}

test('混合房默认自动进入下一场，4 倍速仍展示 10 秒，暂停、重启和恢复后只推进一次',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout','setInterval'],now:1740000000000});
  const {run,read,joinPlayer,restart}=await table(t,true);
  const {token}=await joinPlayer();
  await run('settings',{capacity:3,prefs:{plaza:false}});
  await run('fillBots');
  const start=await run('sport',{op:'start',rounds:2,pool:'first'});
  assert.equal(start.sport.autoNext,true);
  assert.equal(start.deadline,null);
  const first=await finishRace(run);
  assert.equal(first.sport.stage,'podium');
  assert.ok(first.deadline-Date.now()>=10000);
  assert.equal((await read(token)).deadline,first.deadline);
  assert.equal((await read()).deadline,first.deadline);
  await run('pause',{},403,token);
  await run('sport',{op:'next'},403,token);
  t.mock.timers.tick(first.deadline-Date.now()-4000);
  const paused=await run('pause');
  assert.equal(paused.deadline,null);
  assert.equal(paused.remaining,4000);
  t.mock.timers.tick(30000);
  assert.equal((await read()).version,paused.version);
  const resumed=await run('resume');
  assert.equal(resumed.deadline,Date.now()+4000);
  restart();
  assert.equal((await read()).remaining,4000);
  t.mock.timers.tick(30000);
  assert.equal((await read()).version,resumed.version);
  const running=await run('resume');
  t.mock.timers.tick(3999);
  assert.equal((await read()).sport.stage,'podium');
  t.mock.timers.tick(1);
  const next=await read(token);
  assert.equal(next.version,running.version+1);
  assert.equal(next.round,2);
  assert.equal(next.sport.stage,'pick');
  assert.deepEqual(next.sport.results,first.sport.results);
  assert.equal(next.deadline,null);
  assert.equal(next.remaining,null);
  t.mock.timers.tick(30000);
  assert.equal((await read()).version,next.version);
  const final=await finishRace(run);
  assert.equal(final.sport.stage,'final');
  assert.equal(final.deadline,null);
  assert.equal(final.remaining,null);
  t.mock.timers.tick(30000);
  assert.equal((await read()).version,final.version);
});

test('全人机房可关闭自动进场，临时开启后房主提前进入下一场会取消旧倒计时',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout','setInterval'],now:1740000000000});
  const {run,read}=await table(t);
  const prefs={plaza:false,sport:{...defaults,rounds:2,circuit:'base',pool:'first',autoNext:false}};
  await run('settings',{capacity:3,prefs});
  assert.equal((await read()).sportRules.autoNext,false);
  await run('fillBots');
  await run('sport',{op:'start'});
  const manual=await finishRace(run);
  assert.equal(manual.sport.stage,'podium');
  assert.equal(manual.sport.autoNext,false);
  assert.equal(manual.deadline,null);
  assert.equal(manual.remaining,null);
  t.mock.timers.tick(30000);
  assert.equal((await read()).version,manual.version);
  assert.equal((await run('sport',{op:'next'})).round,2);
  await run('reset');
  await run('fillBots');
  await run('sport',{op:'start',autoNext:true});
  const first=await finishRace(run);
  assert.ok(first.deadline>Date.now());
  const next=await run('sport',{op:'next'});
  assert.equal(next.round,2);
  assert.equal(next.deadline,null);
  assert.equal(next.remaining,null);
  t.mock.timers.tick(first.deadline-Date.now()+1000);
  assert.equal((await read()).version,next.version);
  assert.equal((await run('reset')).sportRules.autoNext,false);
});

test('全真人房也自动进入下一场，返回大厅立即取消场间计时',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout','setInterval'],now:1740000000000});
  const {run,read,joinPlayer}=await table(t);
  for(const name of ['蓝莓','草莓','黑莓'])await joinPlayer(name);
  await run('sport',{op:'start',pool:'first'});
  const first=await finishRace(run);
  assert.ok(first.deadline-Date.now()>=10000);
  t.mock.timers.tick(first.deadline-Date.now());
  assert.equal((await read()).round,2);
  const second=await finishRace(run);
  assert.ok(second.deadline>Date.now());
  const lobby=await run('reset');
  t.mock.timers.tick(second.deadline-Date.now()+1000);
  assert.equal((await read()).version,lobby.version);
  assert.equal((await read()).phase,'lobby');
});
