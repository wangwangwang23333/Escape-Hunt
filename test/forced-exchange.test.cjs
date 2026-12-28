'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {createRooms} = require('../server/rooms.cjs');
const {createStorage} = require('../server/persistence.cjs');

// Use the HTTP handlers without a listener. Only the restart case creates a
// temporary save. Each seat has its own credentials and the screen has none.
async function table(t, {disk=false, fail=false, skipDonor=false,drink=false}={}) {
  const dir = disk && mkdtempSync(join(tmpdir(),'forced-swap-'));
  let storage, rooms, base='/api/rooms';
  const keys = new Map();
  function open() {
    storage=dir ? createStorage(dir) : undefined;
    rooms=createRooms({storage});
  }
  function close() { rooms.close(); storage?.close(); }
  open();
  t.after(()=>{ close(); if(dir)rmSync(dir,{recursive:true,force:true}); });

  function request(who, suffix='', data) {
    const req=Readable.from(data ? [Buffer.from(JSON.stringify(data))] : []);
    req.method=data ? 'POST' : 'GET';
    req.headers=keys.has(who) ? {authorization:'Bearer '+keys.get(who)} : {};
    return new Promise((resolve,reject)=>{
      const res={
        writeHead(status){this.status=status;},
        end(body){
          const result=JSON.parse(body);
          if(this.status===200)resolve(result);
          else reject(Object.assign(new Error(result.error),{status:this.status}));
        }
      };
      assert.ok(rooms.handle(req,res,new URL(base+suffix,'http://local')));
    });
  }
  const {code,token}=await request(null,'',{});
  base+='/'+code;
  keys.set('host',token);
  for(const seat of [1,4,7])keys.set(seat,(await request(null,'/join',{seat,name:'测试'+seat})).token);
  const read=who=>request(who);
  const act=async(who,type,fields={})=>{
    const {version,round,phase,current}=await read(who);
    return (await request(who,'/action',{type,expectedVersion:version,round,phase,current,...fields})).state;
  };
  const host=(type,fields)=>act('host',type,fields);
  const sheet=(seat,op,fields)=>act(seat,'sheet',{op,...fields});
  const start=await host('start',{guided:true,rounds:6,jobs:['慈善家','富豪','入殓师']});
  const seats={};
  for(const n of start.order)seats[(await read(n)).sheet.job]=n;
  const {慈善家:a,富豪:b,入殓师:c}=seats;
  const order=fail?[c,a,b]:[b,a,c],gift={to:order[0],item:'水'};
  for(const n of order)await sheet(n,'build',{location:n===a?'B103':n===b?(drink?'B603':'103'):'B402',power:3,speed:2,load:5});
  await host('order',{order});
  await host('advance');
  if(fail){
    await sheet(c,'move',{path:['B401']});
  }else if(drink){
    await sheet(b,'move',{path:['B602','B601']});
    await sheet(b,'draw',{count:1});
  }else{
    await sheet(b,'move',{path:['104','202']});
    await sheet(b,'air',{round:1});
  }
  await sheet(order[0],'vote',{level:'B7'});
  await act(order[0],'done');
  await sheet(a,'move',{path:['B102','101']});
  await sheet(a,'draw',{count:1});
  await denied(sheet(a,'skill',{to:order[2],item:'水'}));
  await sheet(a,'skill',gift);
  assert.equal((await read(order[0])).sheet.gift,null);
  await denied(sheet(order[0],'donate',{item:'金条'}));
  await sheet(a,'vote',{level:'B7'});
  if(!skipDonor)await act(a,'done');
  return {a,b,c,gift,act,sheet,host,read,restart(){close();open();}};
}

function denied(action) {
  return assert.rejects(action,e=>[400,403,409].includes(e.status));
}

test('前置位收到回牌请求后暂停换人，断线重进、立即换牌、回溯和重做均不重复交付',async t=>{
  const {a,b,c,gift,sheet,host,read,restart}=await table(t,{disk:true});
  const before=(await read(b)).sheet;
  assert.deepEqual(before.gift,{...gift,from:a,choices:['金条','刀']});
  assert.match((await read('host')).checks.warning,/回牌/);
  for(const who of [undefined,a,c]){
    const state=await read(who);
    assert.equal(state.swapPending,true);
    assert.equal(state.checks.warning,'');
    assert.equal(state.current,a);
    assert.deepEqual(state.finished,[b,a]);
  }
  await denied(host('advance'));
  await denied(sheet(c,'move',{path:['B401']}));
  await denied(sheet(a,'cancelGift'));
  await denied(sheet(b,'donate',{item:'水'}));
  await denied(sheet(b,'donate',{stat:'power'}));
  await denied(sheet(c,'donate',{item:'刀'}));
  await denied(sheet('host','donate',{item:'刀'}));
  restart();
  assert.deepEqual((await read(b)).sheet.gift,before.gift);
  const locked=await read(a);
  assert.deepEqual(locked.sheet.plan.gift,{...gift,from:a,locked:true});
  assert.doesNotMatch(JSON.stringify(locked),/"fallback"|"reply"/);
  const final=await sheet(b,'donate',{item:'刀'});
  assert.equal(final.current,c);
  assert.equal(final.swapPending,undefined);
  await denied(sheet(b,'donate',{item:'金条'}));
  restart();
  const swapped=(await read(b)).sheet;
  assert.deepEqual(swapped.bag,['金条','金条','金条','刀','水']);
  assert.deepEqual((await read(a)).sheet.bag,['刀']);
  assert.deepEqual(swapped.swapResult,{round:1,from:a,to:b,success:true,give:'刀',receive:'水'});
  assert.deepEqual((await read(a)).sheet.targeted,[b]);
  for(const who of ['host',undefined,c])
    assert.doesNotMatch(JSON.stringify(await read(who)),/swapResult|"gift":\{|"reply"|"fallback"|回牌|获得刀|交出水/);
  await host('undo');
  assert.deepEqual((await read(b)).sheet.bag,before.bag);
  assert.deepEqual((await read(b)).sheet.gift,before.gift);
  assert.deepEqual((await read(a)).sheet.bag,['水']);
  assert.deepEqual((await read(a)).sheet.targeted,[]);
  await denied(sheet(b,'donate',{item:'金条',expectedVersion:locked.version}));
  await host('redo');
  assert.deepEqual((await read(b)).sheet.bag,swapped.bag);
  await host('undo');
  await sheet(b,'donate',{item:'金条'});
  assert.deepEqual((await read(a)).sheet.bag,['金条']);
  await denied(host('redo'));
});

test('强制结束行动不等于允许代交，房主再次确认才执行，回退不重抽',async t=>{
  const {a,b,c,host,read}=await table(t,{skipDonor:true});
  const skipped=await host('advance',{force:true});
  assert.equal(skipped.current,a);
  assert.ok((await read(b)).sheet.gift.choices.length);
  await denied(host('advance'));
  assert.equal((await host('advance',{force:true})).current,c);
  const result=(await read(a)).sheet.swapResult;
  assert.ok(['刀','金条'].includes(result.receive));
  await host('undo');
  await host('advance',{force:true});
  assert.deepEqual((await read(a)).sheet.swapResult,result);
});

test('空背包立即判失败，保留原牌，不打开额外窗口',async t=>{
  const {a,b,c,gift,sheet,read}=await table(t,{fail:true});
  assert.equal((await read(c)).sheet.gift,null);
  await denied(sheet(a,'skill',gift));
  assert.equal((await read()).current,b);
  assert.equal((await read(c)).sheet.swapResult.success,false);
  assert.deepEqual((await read(c)).sheet.bag,[]);
  assert.deepEqual((await read(a)).sheet.bag,['水']);
});

test('仅慈善家可使用换来的道具，等待期间下一位不可抢跑，使用、跳过和房主代跳均可继续',async t=>{
  const {a,b,c,host,read,sheet,restart}=await table(t,{drink:true,disk:true});
  const swap=await sheet(b,'donate',{item:'果汁'});
  assert.equal(swap.current,a);assert.equal(swap.sheet.swapUse,undefined);
  assert.equal((await read(a)).sheet.swapUse,'果汁');
  assert.match((await read('host')).checks.warning,/新道具/);
  await denied(sheet(a,'use',{item:'果汁',count:2}));
  await denied(sheet(b,'use',{item:'水',count:1}));
  await denied(sheet(b,'passSwapUse'));
  await denied(sheet(a,'vote',{level:'B4'}));
  await denied(sheet(c,'move',{path:['B401']}));
  await denied(host('advance'));
  restart();
  const used=await sheet(a,'use',{item:'果汁',count:1});
  assert.equal(used.current,c);assert.equal(used.sheet.swapUse,undefined);
  assert.deepEqual(used.sheet.plan.use,['果汁']);
  await denied(sheet(a,'use',{item:'果汁',count:1}));
  await host('undo');
  assert.equal((await sheet(a,'passSwapUse')).current,c);
  assert.deepEqual((await read(a)).sheet.plan.use,[]);
  await host('undo');
  assert.equal((await host('advance',{force:true})).current,c);
  assert.deepEqual((await read(a)).sheet.bag,['果汁']);
});
