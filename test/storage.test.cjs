'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { createServer } = require('../server.cjs');
const { createStorage, restoreBackup } = require('../server/persistence.cjs');

function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'floor-desk-storage-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  return dir;
}

async function start(t, dir) {
  const server = createServer({HOST:'127.0.0.1', FLOOR_DATA_DIR:dir});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function close() {
    if (!server.listening) return;
    const stopped = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await stopped;
  }
  t.after(close);
  async function request(route, token, data, status = 200) {
    const headers = {'Content-Type':'application/json', Origin:origin};
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(origin + '/api/rooms' + route, {
      method:data === undefined ? 'GET' : 'POST', headers, body:JSON.stringify(data)
    });
    const response = await res.json();
    assert.equal(res.status,status,route);
    if (status >= 400) {
      assert.deepEqual(Object.keys(response), ['error']);
      assert.doesNotMatch(response.error, /private-|sqlite|\.cjs|Bearer|NOTE_/i);
    }
    return response;
  }
  return { origin, request, close };
}

async function sample(t, dir) {
  const instance = await start(t, dir);
  const {token:host, code} = await instance.request('', null, {});
  const room = '/' + code;
  const player = await instance.request(room + '/join', null, {name:'甲',seat:4});
  await instance.request(room + '/action', player.token, {type:'save',job:'private-job',notes:'NOTE_甲'});
  return { ...instance, room, host, player };
}

test('重启保留多房间、座次、身份凭据与密记，恢复暂停的时间和撤销记录，不带回临时回座票据', async t => {
  const dir = scratch(t);
  const now = Date.now();
  let clock = now;
  t.mock.method(Date,'now',()=>clock);
  const first = await sample(t,dir);
  const {host,player,room,request} = first;
  const other = await request('',null,{});
  const action = room + '/action';
  const begun = await request(action,host,{type:'start',rounds:6,durations:{talk:120,turn:30,review:60}});
  assert.equal(begun.state.deadline,now+120000);
  await request(action,host,{type:'advance',phase:'talk',round:1,current:null});
  const {state:done} = await request(action,player.token,{type:'done',phase:'turn',round:1,current:4});
  const {ticket} = await request(room+'/recover',null,{seat:4,request:true});
  assert.equal((await request(room,host)).recoveryRequests.length,1);
  clock += 4200;
  await first.close();
  clock += 24*3600000;
  const restarted = await start(t,dir);
  const hostView = await restarted.request(room,host);
  assert.equal(hostView.savedAt,now + 4200);
  assert.equal(hostView.version,done.version);
  assert.equal(hostView.current,4);
  assert.equal(hostView.deadline,null);
  assert.equal(hostView.remaining,25800);
  assert.deepEqual(hostView.finished,[4]);
  assert.deepEqual(hostView.recoveryRequests,[]);
  assert.ok(!('private' in hostView));
  assert.doesNotMatch(JSON.stringify(hostView), /NOTE_|private-job/);
  await restarted.request(room+'/recover',null,{ticket},410);
  const snapshot = await restarted.request(room);
  assert.doesNotMatch(JSON.stringify(snapshot),/NOTE_|private-job|savedAt|recoveryCode|undoLabel/);
  assert.equal((await restarted.request('/'+other.code,other.token)).me,'host');
  await restarted.request('/'+other.code,host,undefined,401);
  const phone = await restarted.request(room,player.token);
  assert.deepEqual(phone.private,{job:'private-job',notes:'NOTE_甲'});
  assert.equal(phone.recoveryCode,player.state.recoveryCode);
  const undone = await restarted.request(action,host,{type:'undo',expectedVersion:hostView.version});
  assert.deepEqual(undone.state.finished,[]);
  await restarted.close();
  const third = await start(t,dir);
  const redone = await third.request(action,host,{type:'redo',expectedVersion:undone.state.version});
  assert.deepEqual(redone.state.finished,[4]);
  const newPhone = await third.request(room+'/recover',null,{seat:4,code:phone.recoveryCode});
  assert.deepEqual(newPhone.state.private,phone.private);
  await third.close();
  const fourth = await start(t,dir);
  await fourth.request(room,player.token,undefined,401);
  await fourth.request(room+'/recover',null,{seat:4,code:phone.recoveryCode},403);
  assert.equal((await fourth.request(room,newPhone.token)).recoveryCode,newPhone.state.recoveryCode);
  await fourth.close();
});

test('旧预言家存档重启、撤销和重做均按新票权，未丢失控制室加票和顺位',async t=>{
  const dir=scratch(t);
  const {room,request,player,host,close}=await sample(t,dir);
  const path=room+'/action';
  await request(path,host,{type:'start',rounds:6,guided:true,jobs:['预言家']});
  await request(path,host,{type:'publish',notice:'恢复检查'});
  await close();
  const storage=createStorage(dir);
  try {
    const [archive]=storage.load();
    const seat=flow=>[...flow.sheets.values()][0];
    const earlier=archive.undo.at(-1).flow;
    // Represent a previous release's saved weights in both SQLite files.
    Object.assign(seat(archive).plan,{weight:26,bonusVotes:true});
    Object.assign(seat(earlier).plan,{weight:17});
    storage.save(archive);
  }finally{storage.close();}
  const restored=await start(t,dir);
  const read=()=>restored.request(room,player.token);
  const now=await read();
  assert.equal(now.sheet.plan.weight,10);
  assert.equal(now.notice,'恢复检查');
  await restored.request(path,host,{type:'undo',expectedVersion:now.version});
  const prev=await read();
  assert.equal(prev.sheet.plan.weight,1);
  assert.deepEqual(prev.order,now.order);
  await restored.request(path,host,{type:'redo',expectedVersion:prev.version});
  assert.equal((await read()).sheet.plan.weight,10);
  await restored.close();
  const again=await start(t,dir);
  assert.equal((await again.request(room,player.token)).sheet.plan.weight,10);
});

test('备份文件被锁时整笔回滚，拒绝写入不会改变房间、旧令牌和原密记', async t => {
  const dir = scratch(t);
  const {request,room,player,host,close} = await sample(t,dir);
  const prior = await request(room,host);
  const readLock = new DatabaseSync(path.join(dir,'rooms.backup.sqlite'));
  try {
    readLock.exec('BEGIN; SELECT count(*) FROM rooms');
    await request(room+'/action',player.token,{type:'save',notes:'NOTE_failed'},503);
    await request(room+'/recover',null,{seat:4,code:player.state.recoveryCode},503);
    const current = await request(room,player.token);
    assert.equal(current.private.notes,'NOTE_甲');
    assert.equal(current.recoveryCode,player.state.recoveryCode);
    assert.deepEqual(await request(room,host),prior);
  } finally { readLock.close(); }
  await close();
  const next = await start(t,dir);
  assert.equal((await next.request(room,player.token)).private.notes,'NOTE_甲');
  await next.request(room+'/action',player.token,{type:'save',notes:'NOTE_retried'});
  await next.close();
  restoreBackup(dir);
  const final = await start(t,dir);
  assert.equal((await final.request(room,player.token)).private.notes,'NOTE_retried');
  await final.close();
});

test('同目录拒绝并发实例，非正常退出后系统释放锁，最后确认的存档可读', async t => {
  const dir = scratch(t);
  const {room,host,close} = await sample(t,dir);
  const entry = require.resolve('../server/persistence.cjs');
  const script = 'const s = require(process.argv[1]).createStorage(process.argv[2]); s.load(); process.exit(0)';
  const child = () => spawnSync(process.execPath,['-e',script,entry,dir],{encoding:'utf8',timeout:5000});
  assert.throws(()=>createStorage(dir), /正在使用/);
  assert.throws(()=>restoreBackup(dir), /正在使用/);
  const blocked = child();
  assert.notEqual(blocked.status,0);
  assert.match(blocked.stderr,/正在使用/);
  await close();
  assert.equal(child().status,0);
  const next = await start(t,dir);
  assert.equal((await next.request(room,host)).me,'host');
  await next.close();
  if (process.getuid) {
    for (const file of [dir,...fs.readdirSync(dir).map(x=>path.join(dir,x))])
      assert.equal(fs.statSync(file).mode & 0o077,0);
  }
});

test('主档解析异常时停止加载，不改动任一档案。显式恢复备份并保留损坏文件', async t => {
  const dir = scratch(t);
  const {room,host,player,close,request} = await sample(t,dir);
  const main = path.join(dir,'rooms.sqlite'), backup = path.join(dir,'rooms.backup.sqlite');
  const broken = new DatabaseSync(main);
  broken.exec("UPDATE rooms SET payload=X'000102'");
  broken.close();
  const primaryBytes = fs.readFileSync(main), backupBytes = fs.readFileSync(backup);
  await request(room+'/action',player.token,{type:'save',notes:'NOTE_must_not_overwrite'},503);
  await close();
  assert.throws(()=>createServer({HOST:'127.0.0.1',FLOOR_DATA_DIR:dir}), /校验/);
  assert.deepEqual(fs.readFileSync(main),primaryBytes);
  assert.deepEqual(fs.readFileSync(backup),backupBytes);
  assert.throws(()=>restoreBackup(dir,true),/恢复失败/);
  assert.deepEqual(fs.readFileSync(backup),backupBytes);
  restoreBackup(dir);
  const preserved = fs.readdirSync(dir).find(x=>x.startsWith('rooms.sqlite.retained-'));
  assert.deepEqual(fs.readFileSync(path.join(dir,preserved)),primaryBytes);
  const restored = await start(t,dir);
  assert.equal((await restored.request(room,host)).me,'host');
  assert.equal((await restored.request(room,player.token)).private.notes,'NOTE_甲');
  await restored.close();
  fs.writeFileSync(backup,'not a database');
  assert.throws(()=>createServer({FLOOR_DATA_DIR:dir}), /校验/);
  restoreBackup(dir,true);
  const rebuilt = await start(t,dir);
  assert.equal((await rebuilt.request(room,host)).me,'host');
  await rebuilt.close();
});

test('默认测试服务器不落盘，存档及房间列表不对外提供，只有指定插图可缓存', async t => {
  const memory = await start(t);
  assert.equal((await (await fetch(memory.origin+'/api/config')).json()).persistent,false);
  await memory.close();
  const dir = scratch(t);
  const instance = await start(t,dir);
  const {origin} = instance;
  const config = await (await fetch(origin+'/api/config')).json();
  assert.equal(config.app,'floor-desk');
  assert.equal(config.persistent,true);
  assert.equal(JSON.stringify(config).includes(dir),false);
  for (const name of ['section.svg','skyline.svg','logo.svg','team.png','faces.png','backs.png','supplies.png']) {
    const image = await fetch(origin+'/'+name);
    assert.equal(image.status,200);
    assert.equal(image.headers.get('cache-control'),'public, max-age=86400');
    await image.body.cancel();
  }
  for (const url of ['/', '/app.js', '/style.css', '/api/config','/qr.svg?link='+encodeURIComponent(origin+'/join')]) {
    const res = await fetch(origin+url);
    assert.equal(res.status,200);
    assert.equal(res.headers.get('cache-control'),'no-store');
    await res.body.cancel();
  }
  for (const route of ['/data/rooms.sqlite','/rooms.backup.sqlite','/server/persistence.cjs','/api/rooms']){
    const res=await fetch(origin+route);
    assert.notEqual(res.status,200);
    assert.equal(res.headers.get('cache-control'),'no-store');
    await res.body.cancel();
  }
  await instance.close();
  assert.throws(()=>createStorage(path.resolve(__dirname,'../public')), /校验/);
});
