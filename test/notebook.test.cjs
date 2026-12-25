'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const {EventEmitter} = require('node:events');
const {mkdtempSync, rmSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {createRooms} = require('../server/rooms.cjs');
const {createStorage} = require('../server/persistence.cjs');

// Exercise the HTTP and streaming handlers in memory, with an isolated
// temporary archive. Split requests even in the middle of UTF-8 characters.
async function table(t) {
  const dir = mkdtempSync(join(tmpdir(), 'notebook-'));
  let storage, rooms, base = '/api/rooms';
  function open() {
    storage = createStorage(dir);
    rooms = createRooms({storage});
  }
  function close() { rooms.close(); storage.close(); }
  open();
  t.after(() => { close(); rmSync(dir,{recursive:true,force:true}); });

  function request(token, suffix, data, status=200) {
    const chunks = [];
    if (data) {
      const bytes = Buffer.from(JSON.stringify(data));
      for (let i=0; i<bytes.length; i+=503) chunks.push(bytes.subarray(i,i+503));
    }
    const req = Readable.from(chunks);
    req.method = data ? 'POST' : 'GET';
    req.headers = token ? {authorization:'Bearer '+token} : {};
    return new Promise((resolve,reject) => {
      const res = new EventEmitter();
      res.writeHead = n => {res.status=n;};
      res.frames = [];
      res.write = frame => {
        if (frame.startsWith('data: ')) res.frames.push(JSON.parse(frame.slice(6)));
        resolve(res);
      };
      res.end = bytes => {
        res.writableEnded = true;
        res.emit('close');
        if (!bytes) return;
        try {
          const result = JSON.parse(bytes);
          assert.equal(res.status,status,result.error || data?.type || suffix);
          if (status!==200) assert.deepEqual(Object.keys(result),['error']);
          resolve(result);
        } catch (e) { reject(e); }
      };
      assert.ok(rooms.handle(req,res,new URL(base+suffix,'http://table')));
    });
  }
  const {code,token:host} = await request(null,'',{});
  base += '/'+code;
  const read = (token,status) => request(token,'',null,status);
  const act = async (token,data,status) => (await request(token,'/action',data,status)).state;
  return {
    host, read, act,
    seat: seat => request(null,'/join',{seat,name:'座位'+seat}),
    stream: token => request(token,'/events'),
    recover: (seat,code) => request(null,'/recover',{seat,code}),
    save: (token,notes,status) => act(token,{type:'save',notes},status),
    run: async (type,fields={}) => act(host,{type,expectedVersion:(await read(host)).version,...fields}),
    restart() { close(); open(); }
  };
}

test('笔记上限为一万 Unicode 码点，缩进及首尾空行保留，超长或无效请求不覆盖已有内容', async t => {
  const api = await table(t);
  const {token} = await api.seat(2);
  const text = '\n  旧文本\n    仍有缩进\n\t第二条\n   \n';
  assert.equal((await api.save(token,text.replaceAll('\n','\r\n'))).private.notes,text);
  api.restart();
  assert.equal((await api.read(token)).private.notes,text);
  const full = '中文🌁🌄'.repeat(2500);
  const job = '职'.repeat(64);
  assert.equal((await api.act(token,{type:'save', job, notes:full})).private.notes,full);
  await api.save(token,full+'。',400);
  await api.save(token,{sections:[]},400);
  await api.save(token,'控制\u0000字符',400);
  const envelope = {type:'save',notes:full, padding:''};
  envelope.padding = ' '.repeat(64*1024 - Buffer.byteLength(JSON.stringify(envelope)));
  assert.equal((await api.act(token,envelope)).private.notes,full);
  await api.act(token,{...envelope,padding:envelope.padding+' ', notes:'啊'+full.slice(1)},413);
  assert.deepEqual((await api.read(token)).private,{job,notes:full});
  assert.equal((await api.save(token,'')).private.notes,'');
});

test('分类笔记仅推送给本人，同座位换机令牌轮换，重启和撤销保留最新编辑', async t => {
  const api = await table(t);
  const a = await api.seat(1), b = await api.seat(2);
  await api.save(a.token,'  旧版草稿\n  保留空白\n');
  const started = await api.run('start',{guided:true,rounds:2});
  const before = await api.read(a.token);
  assert.equal(before.private.notes,'  旧版草稿\n  保留空白\n');
  const [screen, host, owner, other] = await Promise.all([null,api.host,a.token,b.token].map(api.stream));
  const sections = [
    {category:'推理',title:'仅本人可见',body:'\n  细节 🌁\n'.repeat(600)},
    {category:'线索',title:'第二条记录',body:'  "引号" 与符号 < > & \n'}
  ];
  const notes = JSON.stringify(sections);
  assert.ok(Buffer.byteLength(notes) > 8192);
  const saved = await api.save(a.token,notes);
  assert.equal(saved.version,started.version);
  assert.equal(saved.private.job,before.private.job);
  assert.equal(saved.private.notes,notes);
  assert.deepEqual(JSON.parse(owner.frames.at(-1).private.notes),sections);
  for (const stream of [screen, host, other]) assert.equal(stream.frames.length,1);
  await api.run('order',{order:[2,1]});
  for (const stream of [screen, host, other]) {
    assert.equal(stream.frames.length,2);
    assert.doesNotMatch(JSON.stringify(stream.frames),/仅本人可见|第二条记录|旧版草稿/);
  }
  const fresh = await api.recover(1,a.state.recoveryCode);
  assert.deepEqual(fresh.state.private,saved.private);
  assert.equal(owner.frames.at(-1).me,null);
  assert.ok(!('private' in owner.frames.at(-1)));
  assert.equal(owner.writableEnded,true);
  await api.save(a.token,'过期设备的修改',401);
  api.restart();
  assert.deepEqual((await api.read(fresh.token)).private,saved.private);
  await api.run('undo');
  assert.equal((await api.read(fresh.token)).private.notes,notes);
  await api.run('redo');
  await api.run('reset');
  assert.equal((await api.read(fresh.token)).private.notes,'');
  const changed = JSON.stringify([...sections,{category:'补充',body:'换机后补记'}]);
  await api.save(fresh.token,changed);
  await api.run('undo');
  assert.deepEqual((await api.read(fresh.token)).private,{job:saved.private.job,notes:changed});
  await api.run('redo');
  assert.equal((await api.read(fresh.token)).private.notes,changed);
  await api.act(fresh.token,{type:'leave'});
  const replacement = await api.seat(1);
  assert.equal(replacement.state.private.notes,'');
  for (const token of [null,api.host,b.token]) {
    assert.doesNotMatch(JSON.stringify(await api.read(token)),/仅本人可见|第二条记录|换机后补记/);
  }
});
