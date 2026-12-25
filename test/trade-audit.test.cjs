'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {createRooms}=require('../server/rooms.cjs');

const original=[1,2,3,4];
const reply=s=>s.sheet.plan.tradeReply?.text||'';
const offers=s=>s.sheet.trades.map(({from,to,item})=>[from,to,item]);
const requestCard=(from,to)=>[from,to,'顺位卡'];

// Requests pass through the actual room handler with one credential per phone.
// Only the clock is simulated. No listening socket, browser or saved room.
async function table(t,{bot=false}={}){
  t.mock.timers.enable({apis:['Date','setTimeout','setInterval'],now:1740000000000});
  const rooms=createRooms(),tokens=new Map();
  t.after(()=>rooms.close());
  let path='/api/rooms';
  const send=(who,suffix='',body,expected=200)=>{
    const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
    req.method=body?'POST':'GET';
    req.headers=tokens.has(who)?{authorization:'Bearer '+tokens.get(who)}:{};
    return new Promise((resolve,reject)=>{
      const res={
        writeHead(n){this.status=n;},
        end(bytes){
          try{
            const result=JSON.parse(bytes);
            if(expected==='denied'){
              assert.ok([400,403,409].includes(this.status),'该操作本应被拒绝');
              assert.deepEqual(Object.keys(result),['error']);
            }else assert.equal(this.status,expected,result.error||body?.op||body?.type||suffix);
            resolve(result);
          }catch(error){reject(error);}
        }
      };
      assert.ok(rooms.handle(req,res,new URL(path+suffix,'http://local')));
    });
  };
  const data=await send(null,'',{});
  tokens.set('host',data.token);
  path+='/'+data.code;
  const people=original.slice(0,bot?3:4);
  for(const seat of people){
    const {token}=await send(null,'/join',{seat,name:'测试'+seat});
    tokens.set(seat,token);
  }
  const read=who=>send(who);
  async function act(who,type,fields={},expected){
    const {version}=await read(who);
    return (await send(who,'/action',{type,expectedVersion:version,...fields},expected)).state;
  }
  const host=(type,fields,expected)=>act('host',type,fields,expected);
  const sheet=(seat,op,fields,expected)=>act(seat,'sheet',{op,...fields},expected);
  const offer=(from,to,item='顺位卡')=>sheet(from,'offer',{to,item});
  const accept=(who,from,expected)=>sheet(who,'accept',{from},expected);
  const reject=(who,from,expected)=>sheet(who,'reject',{from},expected);
  const tick=ms=>{for(;ms>0;ms-=100)t.mock.timers.tick(Math.min(100,ms));};
  if(bot)await host('addBot',{seat:4});
  await host('start',{guided:true,interactive:true,rounds:6,jobs:['意见领袖','富豪','暗影使者','化学家']});
  const roles={};
  for(const seat of people){
    const s=await sheet(seat,'build',{location:'103',power:3,speed:3,load:4});
    roles[s.sheet.job]=seat;
  }
  await host('order',{order:original});

  async function privateToParticipants(outsider){
    for(const who of [undefined,'host',outsider]){
      const s=await read(who);
      if(who===outsider){
        assert.deepEqual(offers(s),[]);
        assert.equal(reply(s),'');
      }else assert.doesNotMatch(JSON.stringify(s),/"(sheet|trades|tradeReply|private|bag|job)"/);
      assert.doesNotMatch(JSON.stringify(s),/接受|拒绝|撤回|失效/);
    }
  }
  return {read,host,sheet,offer,accept,reject,tick,roles,privateToParticipants};
}

test('人机延迟答复，换到靠前顺位才接受，换回靠后顺位则拒绝',async t=>{
  const {offer,read,tick,privateToParticipants}=await table(t,{bot:true});
  const sent=await offer(1,4);
  assert.deepEqual(sent.order,original);
  assert.deepEqual(offers(sent),[requestCard(1,4)]);
  await privateToParticipants(2);
  tick(2000);
  assert.deepEqual(offers(await read(1)),[requestCard(1,4)]);
  assert.equal((await read()).version,sent.version);
  tick(2000);
  const accepted=await read(1);
  assert.deepEqual(accepted.order,[4,2,3,1]);
  assert.deepEqual(offers(accepted),[]);
  assert.match(reply(accepted),/接受/);
  assert.ok(accepted.version>sent.version);
  await privateToParticipants(3);
  const second=await offer(1,4);
  assert.deepEqual(offers(second),[requestCard(1,4)]);
  assert.deepEqual(second.order,accepted.order);
  tick(4000);
  const refused=await read(1);
  assert.match(reply(refused),/拒绝/);
  assert.deepEqual(refused.order,accepted.order);
  assert.deepEqual(offers(refused),[]);
  await privateToParticipants(2);
  tick(12000);
  assert.equal((await read()).version,refused.version);
});

test('人机答复前撤回或改发真人，旧计时不会事后交换或误处理新请求',async t=>{
  const {offer,read,reject,tick,accept}=await table(t,{bot:true});
  await offer(1,4);
  tick(1000);
  const withdrawn=await reject(1,1);
  assert.match(reply(withdrawn),/撤回/);
  assert.deepEqual(offers(withdrawn),[]);
  tick(5000);
  assert.equal((await read()).version,withdrawn.version);
  assert.deepEqual((await read()).order,original);
  await offer(1,4);
  tick(1000);
  const replacement=await offer(1,2);
  tick(5000);
  const active=await read(1);
  assert.equal(active.version,replacement.version);
  assert.deepEqual(offers(active),[requestCard(1,2)]);
  assert.deepEqual(active.order,original);
  assert.deepEqual((await accept(2,1)).order,[2,1,3,4]);
});

test('暂停冻结人机交易，恢复后只答复一次；撤销答复保持暂停，重做恢复原结果',async t=>{
  const {offer,read,host,tick}=await table(t,{bot:true});
  await offer(1,4);
  tick(1000);
  const paused=await host('pause');
  assert.equal(paused.deadline,null);
  tick(10000);
  const frozen=await read(1);
  assert.equal(frozen.version,paused.version);
  assert.deepEqual(frozen.order,original);
  assert.deepEqual(offers(frozen),[requestCard(1,4)]);
  await host('resume');
  tick(5000);
  const accepted=await read(1);
  assert.deepEqual(accepted.order,[4,2,3,1]);
  assert.match(reply(accepted),/接受/);
  const back=await host('undo');
  assert.equal(back.deadline,null);
  assert.deepEqual(back.order,original);
  tick(12000);
  assert.equal((await read()).version,back.version);
  assert.deepEqual((await read()).order,original);
  const replay=await host('redo');
  assert.deepEqual(replay.order,accepted.order);
  assert.equal(reply(await read(1)),reply(accepted));
  tick(10000);
  assert.equal((await read()).version,replay.version);
});

test('撤销发出请求后即使恢复计时，也不会被旧任务自动换位',async t=>{
  const {offer,read,host,tick}=await table(t,{bot:true});
  await offer(1,4);
  tick(1200);
  const before=await host('undo');
  assert.equal(before.deadline,null);
  assert.deepEqual(offers(await read(1)),[]);
  const resumed=await host('resume');
  tick(10000);
  assert.deepEqual((await read()).order,original);
  assert.equal((await read()).version,resumed.version);
});

test('真人交易只有收件人能接受，发件人撤回、收件人拒绝和第三人尝试都不换位，提示保持私密',async t=>{
  const {read,offer,accept,reject,tick,privateToParticipants}=await table(t);
  const pending=await offer(1,2);
  assert.deepEqual(offers(await read(2)),[requestCard(1,2)]);
  await privateToParticipants(3);
  await accept(1,1,'denied');
  await accept(3,1,'denied');
  await reject(3,1,'denied');
  tick(10000);
  assert.deepEqual((await read()).order,original);
  assert.equal((await read()).version,pending.version);
  const declined=await reject(2,1);
  assert.deepEqual(declined.order,original);
  assert.match(reply(await read(1)),/拒绝/);
  await privateToParticipants(4);
  await offer(1,2);
  assert.match(reply(await reject(1,1)),/撤回/);
  await accept(2,1,'denied');
  assert.deepEqual((await read()).order,original);
  await offer(1,2);
  const yes=await accept(2,1);
  assert.deepEqual(yes.order,[2,1,3,4]);
  assert.deepEqual(offers(yes),[]);
  assert.match(reply(await read(1)),/接受/);
  await accept(2,1,'denied');
  await privateToParticipants(3);
});

test('房主改动请求任意一方的顺位会使人机交易失效，旧回复不能覆盖新顺位',async t=>{
  const {read,offer,host,tick}=await table(t,{bot:true});
  for(const order of [[2,1,3,4],[1,2,4,3]]){
    await host('order',{order:original});
    await offer(1,4);
    tick(1000);
    const changed=await host('order',{order});
    const owner=await read(1);
    assert.match(reply(owner),/失效/);
    assert.deepEqual(offers(owner),[]);
    tick(8000);
    assert.equal((await read()).version,changed.version);
    assert.deepEqual((await read()).order,order);
  }
});

test('职业调整顺位只清除涉及变动的顺位交易，不影响未变动的请求',async t=>{
  const {read,roles,sheet,offer,accept}=await table(t);
  await offer(1,2);
  await offer(3,4);
  await sheet(roles['意见领袖'],'order',{order:[2,1,3,4]});
  assert.deepEqual(offers(await read(1)),[]);
  assert.match(reply(await read(1)),/失效/);
  assert.deepEqual(offers(await read(3)),[requestCard(3,4)]);
  await accept(2,1,'denied');
  assert.deepEqual((await accept(4,3)).order,[2,1,4,3]);
});

test('同一人参与多份顺位请求，先接受的一份生效，其他相关旧请求不能继续交换',async t=>{
  const {read,offer,accept}=await table(t);
  await offer(1,2);
  await offer(3,2);
  assert.equal(offers(await read(2)).length,2);
  const result=await accept(2,3);
  assert.deepEqual(result.order,[1,3,2,4]);
  assert.deepEqual(offers(result),[]);
  assert.match(reply(await read(3)),/接受/);
  assert.match(reply(await read(1)),/失效/);
  await accept(2,1,'denied');
  assert.deepEqual((await read()).order,result.order);
});

test('改顺位不撤回普通道具，真人确认后只交付一张同名金条',async t=>{
  const {read,host,roles,offer,accept}=await table(t);
  const rich=roles['富豪'], recipient=rich===1?2:1;
  await offer(rich,recipient,'金条');
  const order=[4,3,2,1];
  await host('order',{order});
  assert.deepEqual(offers(await read(rich)),[[rich,recipient,'金条']]);
  const yes=await accept(recipient,rich);
  assert.deepEqual(yes.order,order);
  assert.deepEqual(yes.sheet.bag,['金条']);
  assert.deepEqual((await read(rich)).sheet.bag,['金条','金条']);
});

test('同一收件人的新请求使用新编号，旧确认和旧撤回均不能操作替代请求',async t=>{
  const {read,offer,sheet}=await table(t);
  const id=(await offer(1,2)).sheet.trades[0].id;
  const replaced=await offer(1,2);
  const tradeId=replaced.sheet.trades[0].id;
  assert.ok(id&&tradeId&&id!==tradeId);
  await sheet(2,'accept',{from:1,tradeId:id},'denied');
  await sheet(1,'reject',{from:1,tradeId:id},'denied');
  assert.equal((await read()).version,replaced.version);
  assert.equal((await read(2)).sheet.trades[0].id,tradeId);
  const yes=await sheet(2,'accept',{from:1,tradeId});
  assert.deepEqual(yes.order,[2,1,3,4]);
  assert.match(reply(yes),/接受/);
});

test('两人向同一人机发起交易，第一份到期后只换一次，第二份即时失效',async t=>{
  const {read,offer,tick}=await table(t,{bot:true});
  await offer(2,4);
  tick(900);
  await offer(1,4);
  tick(2099);
  assert.deepEqual((await read()).order,original);
  tick(1);
  const accepted=await read(2);
  assert.deepEqual(accepted.order,[1,4,3,2]);
  assert.match(reply(accepted),/接受/);
  const expired=await read(1);
  assert.match(reply(expired),/失效/);
  assert.deepEqual(offers(expired),[]);
  tick(6000);
  assert.equal((await read()).version,accepted.version);
  assert.deepEqual((await read()).order,accepted.order);
});

test('自由讨论结束后待回复请求失效，进入行动后旧计时不会换位',async t=>{
  const {read,offer,tick,host}=await table(t,{bot:true});
  await offer(1,4);
  tick(2500);
  const start=await host('advance',{phase:'talk',round:1,current:null});
  assert.equal(start.phase,'turn');
  assert.equal(start.current,1);
  assert.deepEqual(start.order,original);
  const after=await read(1);
  assert.deepEqual(offers(after),[]);
  assert.match(reply(after),/失效/);
  tick(6000);
  const later=await read();
  assert.equal(later.version,start.version);
  assert.equal(later.current,1);
  assert.deepEqual(later.order,original);
});
