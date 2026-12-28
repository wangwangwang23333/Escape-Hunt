'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {mkdtempSync,rmSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {createRooms}=require('../server/rooms.cjs');
const {createStorage}=require('../server/persistence.cjs');

// Drive the real room router. Each run has its own SQLite pair and no listener.
async function table(t) {
  const dir=mkdtempSync(join(tmpdir(),'floor-personal-'));
  let rooms,storage,base='/api/rooms';
  const tokens=new Map();
  function open(){storage=createStorage(dir);rooms=createRooms({storage})}
  function close(){rooms.close();storage.close()}
  open();
  t.after(()=>{close();rmSync(dir,{recursive:true,force:true})});
  function request(who,path='',body) {
    const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
    req.headers=tokens.has(who)?{authorization:'Bearer '+tokens.get(who)}:{};
    req.method=body?'POST':'GET';
    return new Promise((resolve,reject)=>{
      const res={
        writeHead(status){this.status=status},
        end(bytes){
          try {
            const result=JSON.parse(bytes);
            assert.equal(this.status,200,result.error||body?.type);
            resolve(result);
          }catch(error){reject(error)}
        }
      };
      assert.ok(rooms.handle(req,res,new URL(base+path,'http://local')));
    });
  }
  const made=await request(null,'',{});
  tokens.set('host',made.token);
  base+='/'+made.code;
  for(const seat of [1,2]) {
    const player=await request(null,'/join',{seat,name:'玩家'+seat});
    tokens.set(seat,player.token);
  }
  async function act(who,type,data) {
    const {round,current,phase,version}=await request(who);
    return (await request(who,'/action',{type,round,current,phase,expectedVersion:version,...data})).state;
  }
  const host=(type,data)=>act('host',type,data);
  const sheet=(who,op,data)=>act(who,'sheet',{op,...data});
  async function recover(seat) {
    const {recoveryCode:code}=await request(seat);
    const joined=await request(null,'/recover',{seat,code});
    tokens.set(seat,joined.token);
    return joined.state;
  }
  return {host,sheet,read:request,recover,restart(){close();open()},
    start:()=>host('start',{guided:true,rounds:2,jobs:['暗影使者','雇佣兵']}),
    next:()=>host('advance'),
    async finish(who,level){
      await sheet(who,'vote',{level});
      const turn=await act(who,'done');
      if(turn.finished.length===turn.order.length)await host('advance');
    }};
}

test('个人记录按轮保留，长回合、换机重启、撤销重做与新开局均按本人和当前时间线隔离',async t=>{
  const {host,sheet,read,recover,restart,start,next,finish}=await table(t);
  const records=async()=> (await read(1)).sheet.records;
  async function privateOnly() {
    for (const who of [null,'host',2]) {
      const state=await read(who);
      if(who!==2)assert.doesNotMatch(JSON.stringify(state),/"records"\s*:/);
      assert.doesNotMatch(JSON.stringify(state),/抵达 202 停机坪|领取空投：刀、刀|丢弃：刀|拾取：刀/);
    }
  }
  await start();
  await sheet(1,'build',{location:'103',speed:3,power:3,load:4});
  await sheet(2,'build',{location:'B307',speed:3,power:3,load:4});
  await host('order',{order:[1,2]});
  await next();
  await sheet(1,'move',{path:['104','202']});
  await sheet(1,'air',{round:1});
  // The helipad permits repeated discards and pickups in the same turn.
  for(let i=0;i<13;i++) {
    await sheet(1,'discard',{item:'刀'});
    await sheet(1,'take',{item:'刀'});
  }
  await privateOnly();
  await finish(1,'B7');
  await sheet(2,'move',{path:['B404']});
  await finish(2,'B7');
  const [first]=await records();
  assert.deepEqual(first.route,['103','104','202']);
  assert.equal(first.hp,10);
  assert.ok(first.logs.includes('抵达 202 停机坪'));
  assert.ok(first.logs.includes('领取空投：刀、刀'));
  assert.deepEqual(first.logs.filter(line=>/^(丢弃|拾取)：刀$/.test(line)),
    Array.from({length:13},()=>['丢弃：刀','拾取：刀']).flat());
  await next();
  assert.deepEqual((await records()).map(r=>r.round),[1,2]);
  await host('undo');
  assert.deepEqual(await records(),[first]);
  await host('redo');
  await host('order',{order:[1,2]});
  await next();
  await sheet(1,'move',{path:['104','103']});
  await host('undo');
  assert.doesNotMatch(JSON.stringify(await records()),/抵达 103/);
  await host('redo');
  await finish(1,'B6');
  await sheet(2,'move',{path:['B405']});
  await finish(2,'B6');
  assert.equal((await next()).phase,'ended');
  const ended=await records();
  assert.deepEqual(ended.map(r=>r.round),[1,2]);
  assert.deepEqual(ended[0],first);
  assert.deepEqual(ended[1].route,['202','104','103']);
  assert.equal(ended[1].hp,8);
  assert.doesNotMatch(ended[1].logs.join(' '),/丢弃：刀|领取空投/);
  assert.match(ended[1].logs.join(' '),/抵达 103.*未上交水和粮食/);
  restart();
  assert.deepEqual((await recover(1)).sheet.records,ended);
  await privateOnly();
  await host('reset');
  assert.ok(!(await read(1)).sheet);
  await start();
  assert.doesNotMatch(JSON.stringify(await records()),/抵达 103|抵达 202|领取空投|丢弃：刀/);
  assert.ok((await records()).every(r=>r.round===1));
});
