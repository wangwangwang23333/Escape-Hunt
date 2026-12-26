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
async function table(t, {disk=false, sent=false, count=2}={}) {
  const dir = disk && mkdtempSync(join(tmpdir(),'makeup-test-'));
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
  const deal=()=>host('initiative',{fill:true});
  const start=await host('start',{guided:true,openingBattle:true,initiative:true,rounds:6,
    jobs:['慈善家','化学家','入殓师']});
  const seats={};
  for(const n of start.order)seats[(await read(n)).sheet.job]=n;
  const {慈善家:a,化学家:b,入殓师:c}=seats;
  const gift={to:b,item:'水'};
  for(const n of [a,b,c])await sheet(n,'build',n===a ?
    {location:'B103',power:3,speed:3,load:4} : {location:'103',power:3,speed:1,load:6});
  await host('advance');
  await deal();
  assert.equal((await read(a)).sheet.makeup,undefined);
  const {order}=await host('advance');
  for(const n of order){
    await sheet(n,'move',{path:n===a ? ['B102','101'] : ['104']});
    if(n===a){
      await sheet(a,'draw',{count});
      if(sent){
        await sheet(a,'skill',gift);
        await sheet(b,'donate',{stat:'power'});
      }
    }
    await sheet(n,'vote',{level:'B7'});
    await act(n,'done');
  }
  assert.equal((await host('advance')).phase,'review');
  const pending=await host('advance');
  assert.equal(pending.round,2);
  assert.ok(pending.initiative.pending);
  assert.equal((await read(a)).sheet.makeup,undefined);
  await denied(sheet(a,'makeupGift',gift));
  await deal();
  return {a,b,c,gift,act,sheet,host,read,restart(){close();open();}};
}

function denied(action) {
  return assert.rejects(action,e=>[400,403,409].includes(e.status));
}

test('补送须三方确认，重启、撤销、重做不重复交付，也不回算已结算的伤害',async t=>{
  const {a,b,c,gift,act,sheet,host,read,restart}=await table(t,{disk:true});
  const before=await read();
  assert.equal((await read(a)).sheet.makeup.stage,'available');
  const sent=await sheet(a,'makeupGift',gift);
  assert.equal(sent.sheet.makeup.stage,'sent');
  assert.equal((await read(b)).sheet.makeup.stage,'receive');
  for(const n of [a,b])assert.equal((await read(n)).sheet.makeup.item,'水');
  const waiting=await read('host');
  assert.deepEqual(waiting.giftReview,{from:a,to:b,stat:null});
  await denied(host('approveMakeup'));
  await denied(host('advance',{force:true}));
  await sheet(b,'makeupStat',{stat:'power'});
  await assert.rejects(host('approveMakeup',{expectedVersion:waiting.version}),{status:409});
  await assert.rejects(host('approveMakeup',{expectedVersion:undefined}),{status:409});
  restart();
  const pending=await read('host');
  assert.deepEqual(pending.giftReview,{from:a,to:b,stat:'power'});
  assert.doesNotMatch(JSON.stringify(pending),/"水"|"item"/);
  for(const p of [await read(),await read(c)])assert.doesNotMatch(JSON.stringify(p),/"makeup"|"giftReview"|"水"/);
  const verify=async done=>{
    const left=(await read(a)).sheet, right=(await read(b)).sheet;
    assert.deepEqual(left.bag,done ? ['水'] : ['水','水']);
    assert.deepEqual(right.bag,done ? ['水'] : []);
    assert.deepEqual([left.power,right.power],done ? [4,2] : [3,3]);
    assert.deepEqual(left.targeted,done ? [b] : []);
    assert.deepEqual((await read('host')).giftReview,done ? undefined : pending.giftReview);
    const screen=await read();
    assert.deepEqual(screen.history,before.history);
    assert.deepEqual(screen.players,before.players);
    assert.equal(screen.checks.news.length,Number(done));
    if(done){
      assert.match(screen.checks.news[0],/武力/);
      assert.doesNotMatch(screen.checks.news[0],/水/);
    }
    assert.doesNotMatch(JSON.stringify(screen),/"makeup"|"giftReview"|"水"/);
  };
  await verify(false);
  await host('approveMakeup');
  await verify(true);
  await denied(host('approveMakeup'));
  await denied(sheet(a,'makeupGift',{to:c,item:'水'}));
  await host('undo');
  await verify(false);
  await host('redo');
  restart();
  await verify(true);

  // The normal gift is still available to a different recipient this round.
  await host('order',{order:[a,b,c]});
  await host('advance');
  await denied(sheet(a,'skill',gift));
  await sheet(a,'skill',{to:c,item:'水'});
  await sheet(c,'donate',{stat:'load'});
  for(const n of [a,b,c]){
    await sheet(n,'move',{path:[n===a?'B102':'103']});
    await sheet(n,'vote',{level:'B6'});
    await act(n,'done');
  }
  await host('advance');
  assert.deepEqual((await read(a)).sheet.targeted,[b,c]);
  assert.equal((await read(c)).sheet.load,5);
});

test('补送只允许本人发起、受赠者选基因、房主审批，撤回与驳回不消耗机会',async t=>{
  const {a,b,c,gift,act,sheet,host,read}=await table(t,{count:1});
  await denied(sheet(c,'makeupGift',gift));
  await denied(sheet(a,'makeupGift',{...gift,to:a}));
  await denied(sheet(a,'makeupGift',{...gift,item:'金条'}));
  await sheet(a,'makeupGift',gift);
  await denied(sheet(a,'makeupGift',{...gift,to:c}));
  await denied(sheet(a,'discard',{item:'水'}));
  await denied(sheet(a,'offer',{item:'水',to:c}));
  await denied(sheet(c,'cancelMakeup'));
  await denied(sheet(c,'makeupStat',{stat:'power'}));
  await denied(sheet(b,'makeupStat',{stat:'speed'}));
  await denied(act(b,'rejectMakeup'));
  await sheet(b,'makeupStat',{stat:'load'});
  await denied(act(a,'approveMakeup'));
  await sheet(a,'cancelMakeup');
  assert.equal((await read(b)).sheet.makeup,undefined);
  await sheet(a,'makeupGift',gift);
  await host('rejectMakeup');
  const left=(await read(a)).sheet;
  assert.equal(left.makeup.stage,'available');
  assert.deepEqual(left.bag,['水']);
  assert.deepEqual(left.targeted,[]);
  assert.equal((await read(b)).sheet.load,6);
  assert.equal((await read('host')).giftReview,undefined);
  await sheet(a,'offer',{item:'水',to:c});
  await denied(sheet(a,'makeupGift',gift));
});

test('上轮已正常赠送时，即使尚有道具和未受赠目标也不能额外补送',async t=>{
  const {a,b,c,sheet,read}=await table(t,{sent:true});
  const left=(await read(a)).sheet;
  assert.deepEqual(left.targeted,[b]);
  assert.deepEqual(left.bag,['水']);
  assert.equal(left.makeup,undefined);
  await denied(sheet(a,'makeupGift',{to:c,item:'水'}));
});

test('同名牌可各用一张交易和补送，但即使再漏一轮也不能补办第二次',async t=>{
  const {a,b,c,gift,act,sheet,host,read}=await table(t,{count:3});
  await sheet(a,'offer',{to:c,item:'水'});
  await sheet(a,'makeupGift',gift);
  assert.equal((await read(a)).sheet.loot.free.水,1);
  await sheet(c,'accept',{from:a});
  await sheet(b,'makeupStat',{stat:'power'});
  await host('approveMakeup');
  for(const n of [a,b,c])assert.deepEqual((await read(n)).sheet.bag,['水']);
  const {order}=await host('advance');
  for(const n of order){
    await sheet(n,'move',{path:[n===a?'B102':'103']});
    await sheet(n,'vote',{level:'B6'});
    await act(n,'done');
  }
  await host('advance');
  await host('advance');
  const next=await host('initiative',{fill:true});
  assert.equal(next.round,3);
  const donor=(await read(a)).sheet;
  assert.deepEqual(donor.targeted,[b]);
  assert.deepEqual(donor.bag,['水']);
  assert.equal(donor.makeup,undefined);
  await denied(sheet(a,'makeupGift',{to:c,item:'水'}));
});
