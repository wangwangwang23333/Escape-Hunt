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

function checkTalk(s, pending) {
  assert.deepEqual(position(s),{phase:'talk',round:1,current:null});
  assert.equal(s.step,0);
  assert.equal(s.checks.openingPending,pending);
  assert.equal(s.history.length,0);
  assert.deepEqual(s.finished,[]);
  assert.deepEqual(s.checks.hazards,[]);
  assert.deepEqual(s.checks.report,[]);
  assert.equal(s.checks.rations,null);
  assert.equal(s.checks.dice,null);
}

function assertPublic(s) {
  assert.doesNotMatch(JSON.stringify(s),
    /"(private|job|sheet|sheets|location|log|power|speed|load|bag|plan|stock|recoveryCode)"|意见领袖|富豪|病毒携带者|驯兽师/);
}

test('准备和第一轮讨论分别计时，出生点保密，出生无感染、首轮只标记，开局结果跨轮保留',async t=>{
  const {read,act,host,sheet,build,advance,start,roles,restart}=await setup(t,5,true);
  const before=Date.now();
  const ready=await start(['病毒携带者','意见领袖','富豪','雇佣兵','催眠师']);
  checkTalk(ready,true);
  assert.equal(ready.checks.opening,null);
  assert.deepEqual(ready.order,natural(5));
  assert.ok(ready.deadline>=before+durations.opening*1000);
  const {病毒携带者:virus,意见领袖:leader,富豪:rich,雇佣兵:merc,催眠师:hypno}=await roles();
  const left=[virus,leader,rich];
  await build(virus,'B303',3);
  await build(leader,'B303',5);
  await build(rich,'B303',3);
  await build(merc,'103',2);
  await build(hypno,'B307',4);
  await build(hypno,'103',4);
  const cards=(await read(rich)).sheet.bag;
  assert.deepEqual(cards,['金条','金条','金条']);
  const reverse=natural(5).reverse();
  await host('order',{order:reverse},409);
  await sheet(leader,'order',{order:reverse},409);
  await sheet(rich,'offer',{item:'金条',to:merc},409);
  await sheet(merc,'accept',{from:rich},409);
  const pending=await read('host');
  assert.equal(pending.checks.warning,'');
  assertPublic(pending);
  assert.doesNotMatch(JSON.stringify(pending.checks),/B303|103/);
  restart();
  assert.equal((await read('host')).checks.openingPending,true);
  const startTime=Date.now();
  const opened=await advance();
  checkTalk(opened,false);
  assert.ok(opened.deadline>=startTime+durations.talk*1000);
  assert.ok(opened.deadline<=Date.now()+durations.talk*1000);
  await host('advance',{...position(pending),expectedVersion:pending.version},409);
  const expected={
    events:['103 战斗','B303 乱斗'],
    scores:natural(5).map(seat=>{
      const loss=[virus,rich,merc].includes(seat)?2:0;
      return {seat,hp:10-loss,loss};
    })
  };
  assert.deepEqual(opened.checks.opening,expected);
  assert.deepEqual(opened.checks.infected,[]);
  assert.deepEqual(opened.players.map(p=>p.score),expected.scores.map(p=>p.hp));
  assert.deepEqual((await read(rich)).sheet.bag,cards);
  for (const who of [null,'host']) {
    const view=await read(who);
    assertPublic(view);
    assert.deepEqual(view.checks.opening,expected);
    assert.deepEqual(view.order,opened.order);
  }
  const privateBefore=(await read(virus)).sheet;
  assert.match(privateBefore.log.join(' '),/出生乱斗 · 武力 3 · 无枪 · 战力差 2/);
  assert.equal(privateBefore.plan.moved,false);
  assert.equal(privateBefore.plan.vote,'');
  assert.equal(privateBefore.hp,8);
  await build(virus,'B303',4,2,409);
  restart();
  const restored=await read('host');
  checkTalk(restored,false);
  assert.equal(restored.deadline,null);
  assert.deepEqual(restored.checks.opening,expected);
  assert.deepEqual(restored.order,opened.order);
  const undone=await host('undo');
  checkTalk(undone,true);
  assert.deepEqual(undone.order,natural(5));
  assert.equal(undone.checks.opening,null);
  assert.deepEqual(undone.checks.infected,[]);
  assert.ok(undone.players.every(p=>p.score===10));
  assert.equal((await read(rich)).sheet.hp,10);
  const replay=await host('redo');
  assert.deepEqual(replay.checks,opened.checks);
  assert.deepEqual(replay.order,opened.order);
  assert.deepEqual((await read(virus)).sheet,privateBefore);

  await host('order',{order:natural(5)});
  await sheet(leader,'order',{order:reverse});
  await sheet(rich,'offer',{item:'金条',to:merc});
  await sheet(merc,'accept',{from:rich});
  assert.deepEqual((await read(merc)).sheet.bag,['金条']);
  const turn=await advance();
  assert.equal(turn.phase,'turn');
  assert.deepEqual(turn.order,reverse);
  for (const seat of turn.order) {
    const target=left.includes(seat)?'B304':'104';
    await sheet(seat,'move',{path:[target]});
    const voted=await sheet(seat,'vote',{level:'B7'});
    await act(seat,'done',position(voted));
  }
  const review=await advance();
  assert.equal(review.phase,'review');
  assert.equal(review.round,1);
  assert.equal(review.checks.report.length,8);
  assert.deepEqual(review.checks.hazards,['B7']);
  assert.deepEqual(review.checks.opening,expected);
  assert.deepEqual(review.checks.infected, [leader,rich].sort().map(seat=>[seat,1]));
  assert.equal((await read(leader)).sheet.hp,10);
  assert.equal((await read(rich)).sheet.hp,6);
  assert.equal((await read(virus)).sheet.hp,6);
  const own=(await read(virus)).sheet.plan.recap.combat;
  assert.match(own,/乱斗 · 武力 3 · 无枪 · 战力差 2，扣 2 血/);
  assert.doesNotMatch((await read(leader)).sheet.plan.recap.combat,/武力 3/);
  for(const who of [null,'host'])assert.doesNotMatch(JSON.stringify(await read(who)),/战力差|持枪|无枪|战力最高/);
  const next=await advance();
  assert.equal(next.round,2);
  assert.equal(next.history.length,1);
  assert.deepEqual(next.checks.opening,expected);
  assert.deepEqual(next.history[0].report,review.checks.report);
});

test('逐人公开按最初发牌展示，转为暗影、重启和回退均保留职业且不泄露物资与位置',async t=>{
  const {read,host,build,advance,start,roles,restart}=await setup(t,3,true);
  const jobs=['驯兽师','富豪','雇佣兵'];
  const opened=await start(jobs,{showJobs:true,showJobSeats:true});
  const byJob=await roles();
  const {驯兽师:strong,富豪:victim,雇佣兵:third}=byJob;
  const check = s => {
    assert.deepEqual(s.publicJobs,[...jobs].sort());
    assert.deepEqual(Object.fromEntries(s.players.map(p=>[p.job,p.seat])),byJob);
    assert.doesNotMatch(JSON.stringify(s),/"(private|sheet|location|bag|notes|plan|publicJobSeats)"|金条|B603|B701/);
  };
  check(opened);
  await build(strong,'B307',9,1);
  await build(victim,'B307',0);
  await build(third,'B603',4);
  const result=await advance();
  assert.deepEqual(result.checks.shadows,[victim]);
  check(result);
  restart();
  check(await read());
  check(await host('undo'));
  const restored=await host('redo');
  assert.deepEqual(restored.checks.shadows,[victim]);
  check(restored);
  const lobby=await host('reset');
  assert.ok(lobby.players.every(p=>!('job' in p)));
  const hidden=await start(jobs);
  assertPublic(hidden);
});

test('出生战斗归零成为暗影并交出遗物，第一轮从停尸间移动，其他玩家出生房间不公开',async t=>{
  const {read,act,host,sheet,build,advance,start,roles}=await setup(t,3);
  await start(['驯兽师','富豪','雇佣兵']);
  const {驯兽师:strong,富豪:victim,雇佣兵:third}=await roles();
  await build(strong,'B307',9,1);
  await build(victim,'B307',0);
  await build(third,'B603',4);
  const result=await advance();
  checkTalk(result,false);
  assertPublic(result);
  assert.deepEqual(result.checks.shadows,[victim]);
  assert.deepEqual(result.checks.opening.scores.find(s=>s.seat===victim),{seat:victim,hp:0,loss:10});
  assert.doesNotMatch(JSON.stringify(result.checks.opening),/B603|B701|金条/);
  const sh=(await read(victim)).sheet;
  assert.equal(sh.shadow,true);
  assert.equal(sh.location,'B701');
  assert.deepEqual(sh.bag,[]);
  await host('undo');
  assert.equal((await read(victim)).sheet.bag.length,3);
  assert.deepEqual((await host('redo')).checks,result.checks);
  await host('order',{order:[victim,third,strong]});
  await advance();
  const moved=await sheet(victim,'move',{path:['B602']});
  await act(victim,'done',position(moved));
  await sheet(third,'move',{path:['B602','B701']});
  const picked=await sheet(third,'draw',{count:3});
  assert.deepEqual(picked.sheet.bag,['金条','金条','金条']);
});

test('未准备不能正常结算，强制推进补齐默认加点后同房战斗，撤销恢复未准备状态',async t=>{
  const {read,host,build,advance,start}=await setup(t,2);
  await start(['暗影使者','雇佣兵']);
  await build(1,'103',7);
  await advance(false,409);
  const result=await advance(true);
  checkTalk(result,false);
  assert.deepEqual(result.checks.opening.events,['103 战斗']);
  assert.deepEqual(result.players.map(p=>p.score),[10,6]);
  assert.equal((await read(2)).sheet.location,'103');
  await host('undo');
  assert.equal((await read(2)).sheet.ready,false);
  await build(2,'B103',3);
  assert.deepEqual((await advance()).checks.opening.events,[]);
  assert.equal((await advance()).phase,'turn');
});

test('混合房十人都参与出生战斗，公示只给战斗事件与生命变化',async t=>{
  const {read,host,build,advance,start}=await setup(t,1);
  await host('fillBots');
  const ready=await start();
  assert.equal(ready.checks.ready.length,9);
  assert.equal(ready.checks.openingPending,true);
  await build(1,'103',3,3);
  const opened=await advance();
  checkTalk(opened,false);
  assertPublic(opened);
  assert.ok(opened.checks.opening.events.some(line=>/战斗|乱斗/.test(line)));
  assert.deepEqual(opened.checks.opening.scores,opened.players.map(p=>({seat:p.seat,hp:p.score,loss:10-p.score})));
  assert.deepEqual((await read()).checks.opening,opened.checks.opening);
  assert.equal((await advance()).phase,'turn');
});

test('旧版开局和演示在第一次讨论后直接进入行动',async t=>{
  const legacy=await setup(t,1);
  await legacy.start(['富豪'],{openingBattle:undefined});
  await legacy.build(1,'103',2);
  assert.equal((await legacy.advance()).phase,'turn');
  const demo=await setup(t,0);
  const init=await demo.host('demo',{guided:true,interactive:true,openingBattle:true});
  assert.equal(init.checks.openingPending,false);
  assert.equal(init.checks.opening,null);
  assert.equal((await demo.advance()).phase,'turn');
});
