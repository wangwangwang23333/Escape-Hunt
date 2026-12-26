'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {Readable} = require('node:stream');
const {mkdtempSync,rmSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {createRooms} = require('../server/rooms.cjs');
const {createStorage} = require('../server/persistence.cjs');

const durations={talk:60,opening:90,turn:45,review:37};
const position=({phase,round,current})=>({phase,round,current});
const none={pills:0,adrenaline:false,juice:0,choices:[]};
const bottle={to:1,faces:[3,4,5]};
const noPrompt=s=>{
  assert.equal(s.checks.warning,'');
  for(const field of ['rations','items','dice'])assert.equal(s.checks[field],null);
};
function playback(s,from,to,next){
  assert.equal(s.phase,'playback');
  assert.deepEqual(s.playback,{from,to,next});
  assert.equal(s.checks.report.length,to);
  assert.equal(s.step,from);
  assert.deepEqual([s.current,s.deadline,s.remaining],[null,null,null]);
  assert.equal(s.playedThrough,undefined);
  noPrompt(s);
}
function opened(s,phase){
  assert.equal(s.phase,phase);
  assert.equal(s.playback,undefined);
  assert.equal(s.remaining,null);
  assert.equal(s.deadline,Date.now()+durations.review*1000);
}
function reviewed(s,seen){
  assert.equal(s.phase,'review');
  assert.equal(s.playback,undefined);
  assert.equal(s.playedThrough??0,seen);
  assert.equal(s.checks.report.length,8);
  noPrompt(s);
}

// Real room handler, synthetic HTTP streams, isolated SQLite only when a
// restart is required. A fixed clock distinguishes presentation time from
// the full duration that must be available when the prompt actually opens.
async function table(t,{disk=false,jobs=['饮品师'],itemStage=true,interactive=true,rounds=2}={}){
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const directory=disk?mkdtempSync(join(tmpdir(),'floor-playback-')):null;
  const keys=new Map();
  let rooms,storage,base='/api/rooms';
  function open(){
    storage=disk?createStorage(directory):null;
    rooms=createRooms({storage});
  }
  function close(){rooms.close();storage?.close()}
  open();
  t.after(()=>{close();if(directory)rmSync(directory,{recursive:true,force:true})});
  function request(who,tail='',data,status=200){
    const req=Readable.from(data?[Buffer.from(JSON.stringify(data))]:[]);
    req.method=data?'POST':'GET';
    req.headers=keys.has(who)?{authorization:'Bearer '+keys.get(who)}:{};
    return new Promise((resolve,reject)=>{
      const res={
        writeHead(n){this.status=n},
        end(bytes){
          try{
            const result=JSON.parse(bytes);
            assert.equal(this.status,status,result.error||data?.op||data?.type||tail);
            if(status>=400)assert.deepEqual(Object.keys(result),['error']);
            if(who==='host'||(!who&&!data))assert.doesNotMatch(JSON.stringify(result.state||result),
              /"(sheet|sheets|job|private|stock|spent|location|plan|queue|faces|locked|bag|recoveryCode)"\s*:/);
            resolve(result);
          }catch(e){reject(e)}
        }
      };
      assert.ok(rooms.handle(req,res,new URL(base+tail,'http://local')));
    });
  }
  const made=await request(null,'',{});
  keys.set('host',made.token);
  base+='/'+made.code;
  for(let seat=1;seat<=jobs.length;seat++){
    const join=await request(null,'/join',{seat,name:'测试'+seat});
    keys.set(seat,join.token);
  }
  const read=who=>request(who);
  async function act(who,type,fields={},status=200){
    const s=await read(who);
    const data={type,...position(s),expectedVersion:s.version,...fields};
    return (await request(who,'/action',data,status)).state;
  }
  const host=(type,data,status)=>act('host',type,data,status);
  const advance=(data,status)=>host('advance',{showSteps:true,...data},status);
  const sheet=(seat,op,data,status)=>act(seat,'sheet',{op,...data},status);
  async function build(seat,location){
    return sheet(seat,'build',{location,power:2,speed:5,load:3});
  }
  async function play(seat,path,level,actions=[]){
    await sheet(seat,'move',{path});
    for(const [op,args] of actions)await sheet(seat,op,args);
    await sheet(seat,'vote',{level});
    return act(seat,'done');
  }
  async function reconnect(seat){
    const {recoveryCode:code}=await read(seat);
    const recovered=await request(null,'/recover',{seat,code});
    await request(seat,'',undefined,401);
    keys.set(seat,recovered.token);
    return recovered.state;
  }
  const roles={};
  if(jobs.length){
    await host('start',{guided:true,rounds,durations,jobs,itemStage,interactive});
    for(let seat=1;seat<=jobs.length;seat++)roles[(await read(seat)).sheet.job]=seat;
  }
  return {read,act,host,advance,sheet,build,play,roles,reconnect,
    wait(ms){now+=ms},restart(){close();open()}};
}

test('首轮免水粮先公示六步，暂停计时操作无效，重启、回座和回溯不重复扣毒气',async t=>{
  const {read,act,host,advance,build,play,wait,restart,reconnect}=await table(t,{disk:true});
  await build(1,'103');
  await advance();
  await play(1,['104'],'1F');
  const first=await advance();
  playback(first,0,6,'items');
  assert.deepEqual(first.checks.hpSteps.map(step=>step[0].hp),[10,10,10,10,9,9]);
  assert.deepEqual((await read()).checks.hpSteps,first.checks.hpSteps);
  assert.equal(first.players[0].score,9);
  assert.match(first.checks.report[5],/免交/);
  playback(await read(),0,6,'items');
  const phone=await read(1);
  playback(phone,0,6,'items');
  const personal=phone.sheet.plan.recap;
  assert.equal(personal.location,'104');
  assert.equal(personal.gas,'毒气扣 1 血');
  for(const publicState of [first,await read()])assert.doesNotMatch(JSON.stringify(publicState),/毒气扣 1 血|"recap":/);
  for(const type of ['pause','resume','extend','roll'])await host(type,{},409);
  for(const type of ['ration','items','roll','sheet','done'])await act(1,type,{},409);
  await act(1,'advance',{},403);
  assert.equal((await read()).version,first.version);
  wait(180000);
  restart();
  playback(await read('host'),0,6,'items');
  const rejoined=await reconnect(1);
  playback(rejoined,0,6,'items');
  assert.deepEqual(rejoined.checks.hpSteps,first.checks.hpSteps);
  assert.deepEqual(rejoined.sheet.plan.recap,personal);
  playback(await host('publish',{notice:'请先看完公示'}),0,6,'items');
  assert.equal((await host('reset')).phase,'lobby');
  playback(await host('undo'),0,6,'items');
  const prior=await read('host');
  wait(85000);
  const open=await advance();
  opened(open,'items');
  assert.match(open.undoLabel,/结算公示/);
  assert.equal(open.players[0].score,9);
  assert.deepEqual(open.checks.items,{required:[1],confirmed:[]});
  await act(1,'items',{...none,expectedVersion:prior.version},409);
  await host('advance',{...position(prior),expectedVersion:prior.version,showSteps:true},409);
  wait(5000);
  const back=await host('undo');
  playback(back,0,6,'items');
  assert.deepEqual(back.checks.hpSteps,first.checks.hpSteps);
  assert.match(back.redoLabel,/道具确认/);
  const forward=await host('redo');
  assert.equal(forward.phase,'items');
  assert.equal(forward.deadline,null);
  assert.equal(forward.remaining,32000);
  playback(await host('undo'),0,6,'items');
  opened(await advance(),'items');
  await act(1,'items',{...none,juice:1,choices:[bottle]});
  const pending=await advance();
  opened(pending,'dice');
  await act(1,'roll',{id:pending.checks.dice.id});
  const review=await advance();
  reviewed(review,6);
  assert.deepEqual(review.checks.report.slice(0,6),first.checks.report);
  assert.equal(review.players[0].score,9);
  restart();
  reviewed(await read(),6);
  const next=await advance();
  assert.equal(next.phase,'talk');
  assert.equal(next.round,2);
  assert.equal(next.playedThrough,undefined);
  assert.deepEqual(next.history[0].report,review.checks.report);
  assert.equal(next.checks.hpSteps,undefined);
  assert.equal(next.history[0].hpSteps.length,8);
  assert.deepEqual(next.history[0].hpSteps,review.checks.hpSteps);
  assert.deepEqual(next.history[0].hpSteps.slice(0,6),first.checks.hpSteps);
  assert.equal((await read(1)).sheet.plan.recap,undefined);
  assert.doesNotMatch(JSON.stringify(next.history),/毒气扣 1 血|"recap":/);
  reviewed(await host('undo'),6);
});

test('第二轮五步、水粮、独立第六步、道具、最后两步，强制代交与本人确认的结果一致',async t=>{
  const {read,act,host,advance,build,play,wait,restart}=await table(t,{disk:true,jobs:['暗影使者']});
  await build(1,'B307');
  await advance();
  await play(1,['B404','B405','B505'],'B7',[['draw',{count:1,indices:[0]}]]);
  playback(await advance(),0,6,'items');
  opened(await advance(),'items');
  await act(1,'items',none);
  reviewed(await advance(),6);
  await advance();await advance();
  await play(1,['B405','B404','B403','B102','101'],'1F',[['draw',{count:1,indices:[1]}]]);
  const early=await advance();
  playback(early,0,5,'rations');
  assert.equal(early.players[0].score,8);
  assert.deepEqual((await read(1)).sheet.bag,['粮食','水']);
  await act(1,'ration',{water:true,food:true},409);
  wait(500000);
  restart();
  playback(await read(),0,5,'rations');
  const openedAt=await advance();
  opened(openedAt,'rations');
  assert.deepEqual(openedAt.checks.rations,{required:[1],confirmed:[]});
  await act(1,'ration',{water:true,food:true,expectedVersion:early.version},409);
  await advance({},409);
  const fallback=await advance({force:true,fallbackRations:'available'});
  playback(fallback,5,6,'items');
  assert.equal(fallback.players[0].score,8);
  assert.match(fallback.checks.report[5],/1 号交水和粮食/);
  assert.deepEqual((await read(1)).sheet.bag,[]);
  assert.equal((await host('undo')).phase,'rations');
  assert.deepEqual((await read(1)).sheet.bag,['粮食','水']);
  playback(await host('redo'),5,6,'items');
  assert.deepEqual((await read(1)).sheet.bag,[]);
  await host('undo');
  await act(1,'ration',{water:true,food:true});
  const sixth=await advance();
  playback(sixth,5,6,'items');
  assert.deepEqual(sixth.checks.report,fallback.checks.report);
  restart();
  playback(await read(1),5,6,'items');
  wait(80000);
  opened(await advance(),'items');
  await act(1,'items',none);
  const review=await advance();
  reviewed(review,6);
  assert.equal(review.players[0].score,8);
  assert.deepEqual((await read(1)).sheet.bag,[]);
  const end=await advance();
  assert.equal(end.phase,'ended');
  assert.equal(end.history.length,2);
  assert.deepEqual(end.history[1].report,review.checks.report);
  reviewed(await host('undo'),6);
  assert.equal((await host('redo')).phase,'ended');
});

test('直接等投骰时先播六步且不提前公布骰子，连续两瓶之间不重复公示',async t=>{
  const {read,act,host,advance,build,play,roles,restart,wait}=await table(t,{
    disk:true,jobs:['饮品师','黑客'],itemStage:false
  });
  const owner=roles.饮品师;
  await build(owner,'103');
  await build(roles.黑客,'B103');
  const turn=await advance();
  for(const seat of turn.order){
    if(seat===owner)await play(seat,['104'],'B7',[['juice',bottle],['juice',{...bottle,to:2}]]);
    else await play(seat,['B102'],'B7');
  }
  const first=await advance();
  playback(first,0,6,'dice');
  assert.doesNotMatch(JSON.stringify(await read()),/"(target|result|queue|locked|faces)"\s*:/);
  await act(owner,'roll',{},409);
  restart();wait(87000);
  playback(await read(),0,6,'dice');
  let dropped=0,previous,rolls=0;
  t.mock.method(crypto,'randomInt',n=>{assert.equal(n,3);return rolls++%3});
  for(const seat of [1,2]){
    const prompt=await advance();
    opened(prompt,'dice');
    const die=prompt.checks.dice;
    assert.equal(prompt.current,owner);
    assert.equal(die.target,seat);
    assert.equal(die.result,null);
    if(previous)await act(owner,'roll',{id:previous},409);
    await advance({force:true},409);
    const result=await act(owner,'roll',{id:die.id});
    dropped++;
    assert.equal(result.sheet.bag.length,2-dropped);
    assert.ok(bottle.faces.includes(result.checks.dice.result));
    if(seat===1){
      const undone=await host('undo');
      assert.equal(undone.checks.dice.result,null);
      assert.equal((await read(owner)).sheet.bag.length,2);
      const pre=await host('undo');
      playback(pre,0,6,'dice');
      restart();
      const reopened=await advance();
      assert.deepEqual(reopened.checks.dice,die);
      const repeated=await act(owner,'roll',{id:die.id});
      assert.equal(repeated.checks.dice.result,result.checks.dice.result);
      assert.equal(repeated.sheet.bag.length,1);
    }
    previous=die.id;
  }
  const review=await advance();
  reviewed(review,6);
  assert.equal(rolls,2);
  assert.equal(review.checks.report[6].match(/使用果汁/g).length,2);
});

test('水粮后直达投骰先播第六步，无后续操作时 review 从第五步后续播',async t=>{
  for(const dice of [false,true]){
    await t.test(dice?'需投骰':'不需投骰',async t=>{
      const {advance,act,play,build}=await table(t,{itemStage:false});
      await build(1,'103');
      await advance();await play(1,['104'],'B7');
      reviewed(await advance(),0);
      await advance();await advance();
      await play(1,['103'],'B6',dice?[['juice',bottle]]:[]);
      playback(await advance(),0,5,'rations');
      opened(await advance(),'rations');
      await act(1,'ration',{water:false,food:false});
      let review=await advance();
      if(dice){
        playback(review,5,6,'dice');
        assert.equal(review.players[0].score,8);
        const ask=await advance();
        opened(ask,'dice');
        await act(1,'roll',{id:ask.checks.dice.id});
        review=await advance();
      }
      reviewed(review,dice?6:5);
      assert.equal(review.players[0].score,8);
    });
  }
});

test('旧请求依旧直接进入操作，中途改用新版也不会在道具和投骰之间重播既有报告',async t=>{
  const {host,advance,act,build,play}=await table(t);
  await build(1,'103');
  await host('advance');await play(1,['104'],'B7');
  opened(await host('advance'),'items');
  await act(1,'items',{...none,juice:1,choices:[bottle]});
  const prompt=await advance();
  opened(prompt,'dice');
  await act(1,'roll',{id:prompt.checks.dice.id});
  reviewed(await host('advance'),0);
  await host('advance');await host('advance');
  await play(1,['103'],'B6');
  opened(await host('advance'),'rations');
  await act(1,'ration',{water:false,food:false});
  opened(await host('advance'),'items');
  await act(1,'items',none);
  const previous=await host('advance');
  reviewed(previous,0);
  assert.equal(previous.playedThrough,undefined);
});

test('强制跳过最后一席可单独等待结算，手动局操作保持原状',async t=>{
  const {advance,host,build,act}=await table(t);
  await build(1,'103');
  await advance();
  const skip=await advance({force:true,waitForSettlement:true});
  assert.equal(skip.phase,'turn');
  assert.deepEqual(skip.finished,[1]);
  assert.deepEqual(skip.checks.report,[]);
  playback(await advance(),0,6,'items');
  opened(await advance(),'items');
  reviewed(await advance({force:true}),6);
  await host('reset');
  await host('start',{rounds:2,durations});
  await advance();
  await act(1,'done');
  const s=await advance();
  assert.equal(s.phase,'review');
  assert.equal(s.playback,undefined);
  assert.equal(s.playedThrough,undefined);
  assert.equal(s.checks,undefined);
});
