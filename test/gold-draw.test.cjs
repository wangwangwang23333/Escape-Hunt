'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const {mkdtempSync,rmSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {createRooms} = require('../server/rooms.cjs');
const {createStorage} = require('../server/persistence.cjs');
const stock = require('../server/stock.cjs');

function supply() {
  const s = {seat:1,job:'富豪',location:'B501',load:6,plan:{moved:true,use:[]}};
  const room = {phase:'turn',round:1,current:1,game:{blocked:[]},sheets:new Map([['p',s]])};
  stock.init(room);
  stock.onRound(room);
  const act = (op,data={}) => stock.action(room,s,{op,...data});
  return {room,s,act,loot:()=>stock.view(room,s)};
}

test('金库和垃圾场即使有可选道具也禁用金条，空堆、纯金条、封房均不扣费',()=>{
  const {room,s,act,loot}=supply();
  const {stock:piles,spent}=room.game;
  piles.B206.push('刀');
  const unavailable=()=>{
    assert.equal(loot().canGold,false);
    assert.equal(loot().gold,null);
    assert.ok(!('goldCount' in loot()));
    assert.throws(()=>act('gold'),/无法使用金条/);
    assert.deepEqual(spent,[]);
    assert.deepEqual(s.bag,['金条','金条','金条']);
  };
  for(const id of ['B206','B503','B701','202','104']){
    s.location=id;
    unavailable();
  }
  s.location='B701';
  piles.B701.push('金条','金条');
  unavailable();
  piles.B701.push('药片');
  room.game.blocked.push('B701');
  unavailable();
  room.game.blocked=[];
  act('gold');
  assert.deepEqual(loot().gold,['药片']);
  assert.equal(loot().goldCount,2);
  act('pick',{item:'药片'});
  assert.deepEqual(piles.B701,['金条','金条']);
  assert.ok(!('goldCount' in loot()));
  assert.equal(loot().canGold,false);
  assert.equal(loot().canDraw,true);
});

test('普通抽卡后可以逐根花金条，弃牌只改变库存，重复取牌不能再获得道具',()=>{
  const {room,s,act,loot}=supply();
  const {stock:piles,spent}=room.game;
  act('draw',{count:3,indices:[7,0,3]});
  const drawn=structuredClone(s.lastDraw);
  const item=drawn.cards[0];
  act('gold');
  assert.equal(loot().gold.length,18);
  act('discard',{item:'金条'});
  act('discard',{item});
  assert.equal(loot().goldCount,1);
  assert.equal(loot().gold.length,19);
  assert.throws(()=>act('pick',{item:'金条'}),/非金条/);
  act('pick',{item});
  assert.throws(()=>act('pick',{item}),/非金条/);
  act('gold');
  act('pick',{item:loot().gold[0]});
  assert.deepEqual(spent,['金条','金条']);
  assert.equal(s.bag.length,4);
  assert.equal(piles.B501.length,18);
  assert.equal(piles.B501.filter(x=>x==='金条').length,1);
  assert.equal(loot().canDraw,false);
  assert.equal(loot().canGold,false);
  assert.deepEqual(s.lastDraw,drawn);
  assert.throws(()=>act('gold'),/数量不足/);
});

// Send requests through the room router and SQLite, without a network port.
test('检视只给付款本人，重启和回座保留待选牌，撤销重做恢复付款和选牌，之后仍可抽满三张',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'floor-gold-'));
  let storage,rooms,path='/api/rooms';
  function open(){storage=createStorage(dir);rooms=createRooms({storage})}
  function close(){rooms.close();storage.close()}
  open();
  t.after(()=>{close();rmSync(dir,{recursive:true,force:true})});
  async function request(token,suffix='',body,status=200){
    const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
    req.method=body?'POST':'GET';
    req.headers=token?{authorization:'Bearer '+token}:{};
    const res=await new Promise(resolve=>{
      const response={writeHead(code){this.status=code},end(bytes){resolve({status:this.status,bytes})}};
      assert.ok(rooms.handle(req,response,new URL(path+suffix,'http://local')));
    });
    const data=JSON.parse(res.bytes);
    assert.equal(res.status,status,data.error||body?.op);
    return data;
  }
  async function act(token,type,fields={},status){
    const {round,current,phase,version}=await request(token);
    const body={type,round,current,phase,expectedVersion:version,...fields};
    return (await request(token,'/action',body,status)).state;
  }
  const {token:host,code}=await request(null,'',{});
  path+='/'+code;
  const a=(await request(null,'/join',{seat:1,name:'甲'})).token;
  const b=(await request(null,'/join',{seat:2,name:'乙'})).token;
  await act(host,'start',{guided:true,rounds:6,jobs:['富豪','黑客']});
  const seat=(await request(a)).sheet.job==='富豪'?1:2;
  let player=seat===1?a:b;
  const other=seat===1?b:a;
  const play=(op,data,status)=>act(player,'sheet',{op,...data},status);
  const mine=async()=> (await request(player)).sheet;
  await play('build',{location:'B402',power:1,speed:3,load:6});
  await act(other,'sheet',{op:'build',location:'103',power:3,speed:3,load:4});
  await act(host,'order',{order:[seat,3-seat]});
  await act(host,'advance');
  await play('move',{path:['B503','B502','B501']});
  const before=await play('discard',{item:'金条'});
  assert.equal(before.sheet.loot.gold,null);
  assert.ok(!('goldCount' in before.sheet.loot));
  await play('pick',{item:'霰弹枪'},409);
  const paid=await play('gold');
  const {loot,bag}=paid.sheet;
  assert.deepEqual(bag,['金条']);
  assert.equal(loot.goldCount,1);
  assert.equal(loot.gold.length,21);
  assert.ok(!loot.gold.includes('金条'));
  assert.equal(loot.canDraw,false);
  for(const token of [null,host,other])
    assert.doesNotMatch(JSON.stringify(await request(token)),/goldCount|霰弹枪|drawOrder|库存|检视/);
  await act(other,'sheet',{op:'pick',item:'霰弹枪'},403);
  await act(host,'sheet',{op:'pick',item:'霰弹枪'},403);
  await play('gold',{},409);
  await play('draw',{count:1},409);
  await play('pick',{item:'金条'},409);
  await play('pick',{item:'次元口袋'},409);
  await act(player,'done',{},409);
  assert.equal((await request(player)).version,paid.version);
  close();open();
  const restored=await request(null,'/recover',{seat,code:paid.recoveryCode});
  await request(player,'',null,401);
  player=restored.token;
  assert.deepEqual(restored.state.sheet,paid.sheet);
  await act(host,'undo');
  assert.deepEqual(await mine(),before.sheet);
  await act(host,'redo');
  assert.deepEqual(await mine(),paid.sheet);
  const picked=await play('pick',{item:'霰弹枪'});
  assert.deepEqual(picked.sheet.bag,['金条','霰弹枪']);
  assert.equal(picked.sheet.loot.limit,3);
  assert.equal(picked.sheet.loot.gold,null);
  assert.ok(!('goldCount' in picked.sheet.loot));
  await act(host,'undo');
  assert.deepEqual(await mine(),paid.sheet);
  await act(host,'redo');
  assert.deepEqual(await mine(),picked.sheet);
  // A paid pick can also be the only card taken. Normal drawing is optional.
  await play('vote',{level:'B1'});
  const skipped=await act(player,'done');
  assert.ok(skipped.finished.includes(seat));
  assert.deepEqual(skipped.sheet.bag,['金条','霰弹枪']);
  assert.equal(skipped.sheet.drew,false);
  await act(host,'undo');
  const drawn=await play('draw',{count:3,indices:[0,4,7]});
  assert.equal(drawn.sheet.bag.length,5);
  assert.ok(!drawn.sheet.lastDraw.cards.includes('霰弹枪'));
  assert.equal(drawn.sheet.loot.canDraw,false);
});
