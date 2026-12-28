'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const sheets=require('../server/sheets.cjs');
const stock=require('../server/stock.cjs');

function table(){
  const jobs=['慈善家','黑客','入殓师','化学家','私家侦探','暗影使者'];
  const order=jobs.map((_,i)=>i+1);
  const r={phase:'talk',round:1,rounds:6,order,current:null,finished:[],hazards:[],
    players:new Map(order.map(n=>[n,{id:n,seat:n}])),examples:[],version:1,
    personal:new Map(order.map(n=>[n,{job:jobs[n-1]}])),sheets:new Map(),game:{autoAdvance:true}};
  sheets.init(r);
  const [a,b,c]=r.sheets.values();
  const view=n=>sheets.view(r,n);
  const act=(n,op,fields)=>sheets.modify(r,n,{op,...fields});
  const offer=(to=2,item='垃圾')=>act(1,'skill',{to,item});
  const reply=(item,n=2)=>act(n,'donate',{item});
  const done=()=>{r.finished=r.order.slice();r.current=r.order.at(-1);require('../server/forced-exchange.cjs').lock(r)};
  const resolve=()=>{r.phase=sheets.resolve(r)};
  function start(){
    r.phase='talk';r.finished=[];r.current=null;
    sheets.onRound(r);
    for(const p of r.sheets.values()){
      p.ready=true;p.location=['104','B104','B203','B302','B401','B602'][p.seat-1];
      p.hp=10;
    }
    sheets.prepare(r);r.phase='turn';r.order=[2,3,4,5,6,1];r.finished=r.order.slice(0,-1);r.current=1;a.plan.moved=true;
  }
  start();
  return {r,a,b,c,view,act,offer,reply,done,resolve,next(){r.round++;start()}};
}

test('每轮锁定一次，超过三次仍可交换，已成交座位不可再选',()=>{
  const {r,a,view,offer,reply,done,resolve,next}=table();
  for(const n of [2,3,4,5,6]){
    a.bag=['垃圾'];r.sheets.get(n).bag=['刀'];
    if(n>2)assert.throws(()=>offer(n-1),/未成功交换/);
    offer(n);
    assert.throws(()=>offer(n),/本轮已安排/);
    done();
    assert.throws(()=>offer(n),/不能更改/);
    reply('刀',n);resolve();
    assert.deepEqual(a.bag,['刀']);assert.deepEqual(r.sheets.get(n).bag,['垃圾']);
    assert.equal(a.targeted.length,n-1);
    next();assert.equal(view(1).swapResult,undefined);
  }
  assert.throws(()=>offer(2),/未成功交换/);
});

test('空背包、全是垃圾均失败，保留双方原牌且下一轮可再选',()=>{
  const {a,b,r,view,offer,reply,done,resolve,next}=table();
  a.bag=['手枪'];
  for(const bag of [[],['垃圾','垃圾']]){
    b.bag=bag.slice();
    offer(2,'手枪');done();
    assert.equal(view(2).gift,null);
    assert.throws(()=>reply('手枪'),/待确认/);
    assert.equal(sheets.blockers(r),'');
    assert.throws(()=>offer(3,'手枪'),/不能更改/);
    resolve();
    assert.equal(view(1).swapResult.success,false);assert.equal(view(2).swapResult.success,false);
    assert.deepEqual(a.targeted,[]);assert.deepEqual(a.bag,['手枪']);
    assert.deepEqual(b.bag,bag);
    next();
  }
  b.bag=['刀'];offer(2,'手枪');done();reply('刀');resolve();
  assert.deepEqual(a.targeted,[2]);assert.deepEqual(b.bag,['手枪']);
});

test('只能选其他存活玩家，预留单张道具，行动中可取消，交牌前无法探查目标背包',()=>{
  const {a,b,c,r,view,act,offer,reply,done}=table();
  a.bag=['垃圾','垃圾'];b.bag=['刀'];c.shadow=true;
  for(const n of [1,3,7])assert.throws(()=>offer(n),/存活玩家/);
  assert.throws(()=>offer(2,'刀'),/不可交换/);
  offer();
  assert.equal(stock.give(r,a,'垃圾'),1);
  assert.equal(view(2).gift,null);
  assert.throws(()=>reply('刀'),/待确认/);
  act(1,'cancelGift');assert.equal(stock.give(r,a,'垃圾'),2);
  offer();done();
  assert.throws(()=>act(1,'cancelGift'),/不能更改|锁定/);
  assert.throws(()=>reply('刀',3),/待确认/);
  assert.throws(()=>reply('垃圾'),/非垃圾/);
  assert.throws(()=>act(2,'donate',{stat:'power'}),/非垃圾/);
  assert.throws(()=>sheets.resolve(r),/回牌/);
  assert.deepEqual(a.bag,['垃圾','垃圾']);assert.deepEqual(b.bag,['刀']);
});

test('回牌只看原背包，交出即生效，背包和空投各移走一张，交换不改变属性',()=>{
  const {a,b,r,view,offer,reply,done,resolve}=table();
  a.bag=['刀','刀'];a.bundle=[a.bag.slice()];
  b.bag=['垃圾','水','手枪','水'];
  offer(2,'刀');done();
  assert.deepEqual(view(2).gift.choices,['水','手枪']);
  assert.throws(()=>reply('刀'),/非垃圾/);
  assert.deepEqual(view(1).plan.gift,{from:1,to:2,item:'刀',locked:true});
  reply('手枪');
  assert.throws(()=>reply('水'),/待确认/);
  assert.equal(view(2).gift,null);assert.equal(sheets.blockers(r),'');
  resolve();
  assert.deepEqual(a.bag,['刀','手枪']);assert.deepEqual(a.bundle,[]);
  assert.deepEqual(b.bag,['垃圾','水','水','刀']);
  for(const s of [a,b])assert.deepEqual([s.power,s.speed,s.load],[3,3,4]);
  assert.equal(a.swapResult.receive,'手枪');assert.equal(b.swapResult.receive,'刀');
  assert.equal(view(3).swapResult,undefined);
});

test('交换先于战斗，手枪的战力和压制归换入方',()=>{
  const {a,b,offer,reply,done,resolve}=table();
  b.location=a.location;a.bag=['垃圾'];b.bag=['手枪'];
  offer();done();reply('手枪');resolve();
  assert.equal(a.hp-b.hp,5);
  assert.deepEqual(a.bag,['手枪']);assert.deepEqual(b.bag,['垃圾']);
});

test('预选不能藏牌，交出唯一火箭筒会取消袭击，原有同名牌换回仍能发动',()=>{
  for(const item of ['垃圾','火箭筒']){
    const {a,b,c,view,offer,reply,done,resolve,act}=table();
    a.bag=[item];b.bag=['火箭筒'];b.plan.rocket=c.location;
    offer(2,item);done();
    assert.deepEqual(view(2).gift.choices,['火箭筒']);
    assert.deepEqual(view(2).gift.cancels,item==='垃圾'?['火箭筒']:undefined);
    reply('火箭筒');
    assert.equal(b.plan.rocket,item==='垃圾'?'':c.location);
    if(a.swapUse)act(1,'passSwapUse');
    resolve();
    assert.deepEqual(a.bag,['火箭筒']);
    assert.equal(c.hp,item==='垃圾'?10:6);
  }
});

test('已安排两瓶果汁时交出一瓶只取消后一瓶，交其他牌不影响原计划',()=>{
  for(const card of ['果汁','刀']){
    const {a,b,c,view,offer,reply,done,resolve,act}=table();
    b.job='饮品师';a.bag=['垃圾'];b.bag=['果汁','果汁','刀'];
    b.plan.use=['果汁','果汁'];b.plan.juice=[{to:b.seat},{to:c.seat}];
    offer();done();
    assert.deepEqual(view(2).gift.cancels,['果汁']);
    reply(card);
    if(a.swapUse)act(1,'passSwapUse');
    resolve();
    assert.deepEqual(b.plan.juice.map(j=>j.to),card==='果汁'?[2]:[2,3]);
  }
});
