'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const sheets=require('../server/sheets.cjs');
const stock=require('../server/stock.cjs');
const journey=require('../server/journey.cjs');
const {createRooms}=require('../server/rooms.cjs');
const {pathTo}=require('../public/routes.mjs');

const seats=[1,10,3];
function table(){
  const room={
    guided:true,phase:'talk',round:2,rounds:6,game:{},order:seats.slice(),finished:[],hazards:[],
    history:[{round:1,scores:seats.map(seat=>({seat,score:10}))}],
    players:new Map(seats.map(seat=>[seat,{id:seat,seat}])),examples:[],sheets:new Map(),
    personal:new Map([[1,{job:'慈善家'}],[10,{job:'私家侦探'}],[3,{job:'意见领袖'}]])
  };
  sheets.init(room);sheets.onRound(room);journey.begin(room);
  const [a,b,c]=seats.map(n=>Object.assign(room.sheets.get(n),{ready:true,location:'B103',load:1}));
  a.bag=['水'];b.bag=['粮食'];
  const act=(seat,op,data)=>sheets.modify(room,seat,{op,...data});
  const offer=(from=1,to=10,item='水',want='粮食')=>{
    act(from,'offer',{to,item,want});
    return room.game.trades.find(t=>t.from===from);
  };
  const accept=(t,overrides={},seat=t.to)=>act(seat,'accept',{from:t.from,tradeId:t.id,want:t.want,...overrides});
  const denied=(fn,status=409)=>{
    const before=structuredClone(room);
    assert.throws(fn,{status});
    assert.deepEqual(room,before,'拒绝交易不得修改背包、组合包、锁定、日志或记录');
  };
  return {room,a,b,c,act,offer,accept,denied};
}

test('水粮可双向等量交换，满负重真人可换出最后一张，双方各记一进一出',()=>{
  for(const reverse of [false,true]){
    const {room,a,b,c,offer,accept,denied}=table();
    const t=reverse?offer(10,1,'粮食','水'):offer();
    assert.equal(stock.free(room,room.sheets.get(t.from),t.item),0);
    assert.equal(stock.free(room,room.sheets.get(t.to),t.want),1);
    assert.deepEqual(sheets.view(room,3).trades,[]);
    accept(t);
    assert.deepEqual(a.bag,['粮食']);assert.deepEqual(b.bag,['水']);
    assert.deepEqual(room.game.trades,[]);
    assert.match(a.plan.tradeReply.text,/交出水，获得粮食/);
    assert.match(b.log.at(-1),/交出粮食，获得水/);
    assert.equal(c.plan.tradeReply,undefined);
    assert.deepEqual(room.game.journey.entries[1].actions,['交易给 10 号 · 水','从 10 号交易获得 粮食']);
    assert.deepEqual(room.game.journey.entries[10].actions,['交易给 1 号 · 粮食','从 1 号交易获得 水']);
    assert.deepEqual(room.game.journey.entries[3].actions,[]);
    denied(()=>accept(t));
  }
});

test('发起时不读取或锁定对方背包，接收方没有对应物资可直接拒绝',()=>{
  const {room,b,offer,accept,act,denied}=table();
  for(const key of ['bag','load','bundle'])Object.defineProperty(b,key,{configurable:true,get(){throw Error('越权查看 '+key)}});
  const t=offer();
  for(const [key,value] of Object.entries({bag:[],load:1,bundle:[]}))Object.defineProperty(b,key,{value,writable:true,enumerable:true});
  denied(()=>accept(t));
  act(10,'reject',{from:1,tradeId:t.id});
  assert.equal(room.game.trades.length,0);
  assert.equal(stock.free(room,room.sheets.get(1),'水'),1);
});

test('非法对价、旧客户端、冒领与旧请求均不能扣款，改发失败保留原单',()=>{
  const {room,offer,act,accept,denied}=table();
  const first=offer(),t=offer();
  assert.notEqual(first.id,t.id);
  denied(()=>accept(first));
  for(const fields of [{want:undefined},{want:'水'},{tradeId:undefined},{tradeId:'旧单'}])
    denied(()=>accept(t,fields));
  denied(()=>accept(t,{},1));
  denied(()=>accept(t,{},3));
  for(const [item,want] of [['顺位卡','水'],['药片','粮食'],['水','水'],['水','金条'],['水',null],['水','']])
    denied(()=>offer(1,3,item,want),400);
  assert.deepEqual(room.game.trades,[t]);
  act(1,'reject',{from:1,tradeId:t.id});
  denied(()=>accept(t));
  const pending=offer();
  sheets.prepare(room);
  denied(()=>accept(pending));
  assert.match(room.sheets.get(1).log.at(-1),/失效/);
});

test('讨论时其他交易预留一张，额外副本可用，行动时已到期的预留不影响强制交换',()=>{
  const {room,a,b,offer,accept,act,denied}=table();
  const t=offer();
  act(10,'offer',{to:3,item:'粮食'});
  denied(()=>accept(t));
  b.bag.push('粮食');b.load=2;
  accept(t);
  assert.deepEqual(a.bag,['粮食']);
  assert.deepEqual(b.bag,['粮食','水']);
  assert.equal(stock.free(room,b,'粮食'),0);
  assert.equal(room.game.trades[0].to,3);
  sheets.prepare(room);
  room.phase='turn';room.order=[10,1,3];room.finished=[10];room.current=1;
  act(1,'skill',{to:10,item:'粮食'});
  assert.equal(stock.free(room,a,'粮食'),0);
  room.finished.push(1);
  assert.deepEqual(sheets.view(room,10).gift.choices,['粮食','水']);
  act(10,'donate',{item:'水'});
  assert.deepEqual(a.bag,['水']);
  assert.deepEqual(b.bag,['粮食','粮食']);
  if(sheets.view(room,1).swapUse) act(1,'passSwapUse');
  assert.equal(sheets.blockers(room),'');
});

test('发起和接受均试算拆包负重，任一方超重则原样保留，散牌先支付',()=>{
  const {room,a,b,offer,accept,denied}=table();
  const pack=['水','粮食'];
  for(const s of [a,b]){s.bag=pack.slice();s.bundle=[pack.slice()]}
  denied(()=>offer());
  a.load=2;
  const t=offer();
  denied(()=>accept(t));
  b.load=2;a.load=1;
  denied(()=>accept(t));
  a.load=2;a.bag.push('水');
  accept(t);
  assert.deepEqual(a.bundle,[pack]);assert.deepEqual(b.bundle,[]);
  assert.deepEqual(a.bag.toSorted(),['水','粮食','粮食'].toSorted());
  assert.deepEqual(b.bag,['水','水']);
  assert.equal(stock.weight(a),2);assert.equal(stock.weight(b),2);
  assert.deepEqual(room.game.trades,[]);
});

test('省略 want 保持普通赠送与顺位交换，过时的付款指令不能接受新赠送',()=>{
  const {room,a,b,act,offer,accept,denied}=table();
  const stale=offer();
  act(1,'offer',{to:10,item:'水'});
  const gift=room.game.trades[0];
  assert.equal(Object.hasOwn(gift,'want'),false);
  denied(()=>accept(stale,{tradeId:gift.id}));
  act(10,'accept',{from:1});
  assert.deepEqual(a.bag,[]);assert.deepEqual(b.bag,['粮食','水']);
  act(1,'offer',{to:10,item:'顺位卡'});
  act(10,'accept',{from:1});
  assert.deepEqual(room.order,[10,1,3]);
});

// Play through a real opening and draw the two supplies from their own
// piles. Check room projections and checkpoints, without editing any state.
test('房间接口水粮交换对大屏和旁人保密，撤销恢复原请求，重做只交割一次',async t=>{
  const rooms=createRooms(),tokens=new Map();
  t.after(()=>rooms.close());
  let path='/api/rooms';
  function send(seat,tail='',data,status=200){
    const req=Readable.from(data?[Buffer.from(JSON.stringify(data))]:[]);
    req.method=data?'POST':'GET';
    req.headers=tokens.has(seat)?{authorization:'Bearer '+tokens.get(seat)}:{};
    return new Promise((resolve,reject)=>{
      const res={
        writeHead(code){this.status=code},
        end(bytes){
          try{
            const r=JSON.parse(bytes);
            assert.equal(this.status,status,r.error||data?.op||data?.type);
            if(status!==200)assert.deepEqual(Object.keys(r),['error']);
            resolve(r);
          }catch(error){reject(error)}
        }
      };
      assert.ok(rooms.handle(req,res,new URL(path+tail,'http://local')));
    });
  }
  const {code,token}=await send(null,'',{});
  path+='/'+code;tokens.set('host',token);
  for(const seat of seats)tokens.set(seat,(await send(null,'/join',{seat,name:'玩家'+seat})).token);
  async function act(who,type,data={},status){
    const {version,round,phase,current}=await send(who);
    return (await send(who,'/action',{type,expectedVersion:version,round,phase,current,...data},status)).state;
  }
  const sheet=(seat,op,data,status)=>act(seat,'sheet',{op,...data},status);
  const host=(type,data)=>act('host',type,data);
  const trips=[[1,'B103','101'],[10,'B307','B505'],[3,'103','104']];
  await host('start',{guided:true,rounds:3,jobs:['入殓师','私家侦探','化学家']});
  for(const [seat,location] of trips)await sheet(seat,'build',{location,power:3,speed:3,load:4});
  await host('order',{order:seats});
  await host('advance');
  for(const [seat,start,end] of trips){
    await sheet(seat,'move',{path:pathTo(start,end,{basic:true})});
    if(seat!==3)await sheet(seat,'draw',{count:1});
    await sheet(seat,'vote',{level:'B7'});
    await act(seat,'done');
  }
  assert.equal((await host('advance')).phase,'review');
  assert.equal((await host('advance')).phase,'talk');
  const {sheet:owner}=await sheet(1,'offer',{to:10,item:'水',want:'粮食'});
  const {id:tradeId,want}=owner.trades[0];
  const privateOnly=async()=>{
    for(const viewer of [null,'host',3]){
      const s=await send(viewer);
      assert.doesNotMatch(JSON.stringify(s),/交换成功|交出水|交出粮食|"want"/);
      assert.ok(!JSON.stringify(s).includes(tradeId));
      if(viewer===3)assert.deepEqual(s.sheet.trades,[]);
      else assert.doesNotMatch(JSON.stringify(s),/"(sheet|trades|tradeReply|private|bag)"/);
    }
  };
  const bags=async()=>{
    const a=(await send(1)).sheet,b=(await send(10)).sheet;
    return [a.bag,b.bag,a.trades[0]?.id,b.trades[0]?.id];
  };
  const open=[['水'],['粮食'],tradeId,tradeId],closed=[['粮食'],['水'],undefined,undefined];
  await privateOnly();
  await sheet(10,'accept',{from:1,tradeId},409);
  assert.deepEqual(await bags(),open);
  await sheet(10,'accept',{from:1,tradeId,want});
  assert.deepEqual(await bags(),closed);await privateOnly();
  await host('undo');
  assert.deepEqual(await bags(),open);await privateOnly();
  await host('redo');
  assert.deepEqual(await bags(),closed);
  await sheet(10,'accept',{from:1,tradeId,want},409);
  assert.deepEqual(await bags(),closed);await privateOnly();
});
