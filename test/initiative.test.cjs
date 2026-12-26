'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const {mkdtempSync,rmSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {createRooms} = require('../server/rooms.cjs');
const {createStorage} = require('../server/persistence.cjs');

const durations = {talk:75,opening:420,turn:60,review:90};
const position = ({round,phase,current}) => ({round,phase,current});
const natural = (n) => Array.from({length:n},(_,i)=>i+1);

// Authenticate each phone separately. Only the restart case touches disk,
// using a new temporary directory for the primary and backup databases.
async function setup(t, n, disk=false) {
  const dir=disk ? mkdtempSync(join(tmpdir(),'birth-check-')) : null;
  const keys=new Map();
  let rooms,storage,path='/api/rooms';
  function open() {
    storage=disk ? createStorage(dir) : null;
    rooms=createRooms({storage});
  }
  function close() { rooms.close();storage?.close(); }
  open();
  t.after(()=>{close();if(dir)rmSync(dir,{recursive:true,force:true});});
  function request(who, suffix='', body, expected=200) {
    const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
    req.method=body?'POST':'GET';
    req.headers=keys.has(who)?{authorization:'Bearer '+keys.get(who)}:{};
    return new Promise((resolve,reject)=>{
      const res={
        writeHead(status) { this.status=status; },
        end(text) {
          try {
            const result=JSON.parse(text);
            assert.equal(this.status,expected,result.error || body?.op || body?.type || suffix);
            if(expected>=400)assert.deepEqual(Object.keys(result),['error']);
            resolve(result);
          } catch(err) {reject(err);}
        }
      };
      assert.ok(rooms.handle(req,res,new URL(path+suffix,'http://local')));
    });
  }
  const room=await request(null,'',{});
  keys.set('host',room.token);
  path+='/'+room.code;
  for(const seat of natural(n)) {
    const login=await request(null,'/join',{seat,name:'玩家'+seat});
    keys.set(seat,login.token);
  }
  const read=who=>request(who);
  async function act(who,type,data={},status) {
    const s=await read(who);
    return (await request(who,'/action',{type,expectedVersion:s.version,...data},status)).state;
  }
  const host=(type,data,status)=>act('host',type,data,status);
  const sheet=(who,op,data,status)=>act(who,'sheet',{op,...data},status);
  const build=(seat,location,power,speed=2,status)=>
    sheet(seat,'build',{location,power,speed,load:10-power-speed},status);
  const advance=async(force=false,status)=>host('advance',{...position(await read('host')),force},status);
  const start=(jobs,options={})=>host('start',{
    guided:true,interactive:true,openingBattle:true,durations,rounds:6,jobs,...options
  });
  async function roles() {
    const names={};
    for(const seat of natural(n))names[(await read(seat)).sheet.job]=seat;
    return names;
  }
  return {read,act,host,sheet,build,advance,start,roles,restart(){close();open()}};
}

const draw=(v,back,round=1)=>({back,expectedVersion:v,round});
test('顺位抽取按牌背发放，允许同时提交，未翻的牌与底牌不公开',async t=>{
 const {start,build,advance,act,host,read,sheet,roles}=await setup(t,3);
 const begin=await start(['慈善家','意见领袖','富豪'],{initiative:true});
 assert.equal(begin.initiative,undefined);
 for(const [i,r] of ['103','B103','B603'].entries())await build(i+1,r,3);
 const {version:v}=await advance();
 const s=await read();
 assert.deepEqual(s.initiative,{pending:true,revealed:[]});
 assert.ok(s.deadline-Date.now()<=durations.review*1000);
 assert.deepEqual(s.order,[1,2,3]);
 const names=await roles();
 await sheet(names['意见领袖'],'order',{order:[1,3,2]},409);
 await sheet(1,'offer',{item:'顺位卡',to:2},409);
 await host('order',{order:[1,3,2]},409);
 await advance(true,409);
 await act(1,'initiative',draw(v,3),400);
 await act(1,'initiative',{...draw(v,1),fill:true},403);
 const first=await act(1,'initiative',draw(v,2));
 assert.equal(first.initiative.revealed[0].back,2);
 assert.equal(first.initiative.revealed.length,1);
 assert.deepEqual(Object.keys(first.initiative),['pending','revealed']);
 await act(1,'initiative',draw(v,0),409);
 await act(2,'initiative',draw(v,2),409);
 await act(2,'initiative',draw(v,1));
 const result=await act(3,'initiative',draw(v,0));
 assert.equal(result.initiative.pending,false);
 assert.deepEqual(result.order.slice().sort(),[1,2,3]);
 assert.ok(result.deadline-Date.now()<=durations.talk*1000);
 for(const c of result.initiative.revealed)assert.equal(result.order[c.rank-1],c.seat);
 await act(1,'initiative',draw(v,0),409);
 await sheet(names['意见领袖'],'order',{order:[1,3,2]});
 await sheet(1,'offer',{item:'顺位卡',to:2});
 const trade=await sheet(2,'accept',{from:1});
 assert.deepEqual(trade.order,[2,3,1]);
 const turn=await advance();
 assert.equal(turn.current,2);
});
test('代抽、离线恢复、撤销和重做都保留已翻顺位及牌背映射',async t=>{
 const {read,host,act,advance,build,start,restart}=await setup(t,2,true);
 await start(['预言家','入殓师'],{initiative:true});
 await build(1,'103',4);await build(2,'B103',4);
 const {version:v}=await advance();
 const first=await act(1,'initiative',draw(v,1));
 restart();
 const copy=await read();
 assert.deepEqual(copy.initiative,first.initiative);
 const result=await host('initiative',{fill:true,round:1});
 assert.equal(result.remaining,durations.talk*1000);
 assert.deepEqual(result.initiative.revealed[0],first.initiative.revealed[0]);
 const pending=await host('undo');
 assert.deepEqual(pending.initiative,first.initiative);
 await act(2,'initiative',draw(v,0),409);
 assert.deepEqual((await host('redo')).order,result.order);
 await host('undo');await host('undo');
 const again=await act(1,'initiative',{round:1,back:1});
 assert.deepEqual(again.initiative,first.initiative);
});
test('单人练习也能从 10 张中选择，人机补抽余牌，下一轮重新抽',async t=>{
 const {read,host,act,advance,build,start}=await setup(t,1);
 await host('fillBots');await start([],{initiative:true,interactive:false});
 await build(1,'103',3);
 const first=await advance();
 assert.deepEqual(first.initiative.revealed,[]);
 const after=await act(1,'initiative',{round:1,back:9});
 assert.equal(after.initiative.revealed.length,10);
 assert.equal(after.initiative.pending,false);
 assert.equal(after.initiative.revealed[0].seat,1);
 assert.deepEqual(after.order.slice().sort((a,b)=>a-b),natural(10));
 let s=await advance();
 for(let i=0;i<11&&s.phase==='turn';i++){
   if(s.players.find(p=>p.seat===s.current).bot&&!s.finished.includes(s.current))s=await host('botAct');
   else s=await advance(true);
 }
 assert.equal(s.phase,'review');
 s=await advance();
 assert.equal(s.round,2);
 assert.deepEqual(s.initiative,{pending:true,revealed:[]});
 await act(1,'initiative',{round:1,back:0},409);
 assert.equal((await act(1,'initiative',{round:2,back:0})).initiative.revealed.length,10);
 assert.equal((await read()).initiative.pending,false);
});

test('跳过最后一名真人只结束行动，房主再次确认前不结算。退回后可以补做行动',async t=>{
  const {start,build,advance,act,host,read}=await setup(t,1);
  await start(['雇佣兵'],{initiative:true,itemStage:true});
  await build(1,'103',3);
  const deal=await advance();
  await act(1,'initiative',draw(deal.version,0));
  const turn=await advance();
  const skip={...position(turn),waitForSettlement:true,force:true};
  const pending=await host('advance',skip);
  assert.equal(pending.phase,'turn');
  assert.deepEqual(pending.finished,[1]);
  assert.deepEqual(pending.checks.report,[]);
  assert.deepEqual(pending.checks.hazards,[]);
  assert.equal(pending.history.length,0);
  const before=await host('undo');
  assert.deepEqual(before.finished,[]);
  assert.equal(before.phase,'turn');
  const after=await host('redo');
  assert.deepEqual(after.finished,[1]);
  const items=await advance();
  assert.equal(items.phase,'items');
  assert.equal(items.checks.report.length,6);
  await host('advance',{...position(turn),expectedVersion:turn.version,waitForSettlement:true},409);
  assert.deepEqual((await read()).checks.report,items.checks.report);
});
