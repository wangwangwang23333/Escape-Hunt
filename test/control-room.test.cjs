'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {mkdtempSync,rmSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {createRooms}=require('../server/rooms.cjs');
const {createStorage}=require('../server/persistence.cjs');
const sheets=require('../server/sheets.cjs');
const journey=require('../server/journey.cjs');

test('控制室只从操作者的选项移除已解毒房间，同房所有人从当轮起免毒，邻房持续扣血',()=>{
  const jobs=['暗影使者','黑客','化学家','雇佣兵'];
  const room={phase:'turn',round:1,rounds:6,current:1,finished:[],order:[1,2,3,4],examples:[],
    players:new Map(jobs.map((_,i)=>[i,{id:i,seat:i+1}])),
    personal:new Map(jobs.map((job,i)=>[i,{job}])),sheets:new Map(),
    game:{interactive:true},hazards:['B3','B5']};
  sheets.init(room);
  const view=id=>sheets.view(room,id);
  const clear=target=>sheets.modify(room,0,{op:'effect',room:target});
  const hp=()=>[...room.sheets.values()].map(s=>s.hp);
  function place(){
    sheets.onRound(room);
    for(const [id,s] of room.sheets){
      s.plan.moved=true;
      s.location=['B101','B302','B302','B303'][id];
    }
  }
  place();
  const initial=view(0).gas;
  assert.ok(initial.includes('B302')&&!initial.includes('B501'));
  assert.throws(()=>clear('B501'),/毒气房间/);
  assert.deepEqual(view(0).clearedGas,[]);
  clear('B302');
  assert.equal(view(0).plan.control,'B302');
  assert.deepEqual(view(0).clearedGas,['B302']);
  assert.deepEqual(view(0).gas,initial.filter(id=>id!=='B302'));
  assert.throws(()=>clear('B303'),/不可用/);
  for(const id of [1,2,3]){
    assert.deepEqual(view(id).gas,initial);
    assert.deepEqual(view(id).clearedGas,[]);
  }
  // A different secret detox must not be detectable by trying a chemical.
  room.current=3;
  sheets.modify(room,2,{op:'skill',room:'B302'});
  assert.equal(view(2).plan.chem,'B302');
  assert.deepEqual(view(2).gas,initial);
  // A second seat can detox the same room without learning who got there first.
  room.current=2;
  sheets.modify(room,1,{op:'skill',mode:'B101',room:'B302'});
  assert.deepEqual(view(1).clearedGas,['B302']);
  assert.deepEqual(view(1).gas,view(0).gas);
  assert.deepEqual(room.game.safe,['B302']);
  assert.deepEqual(view(3).gas,initial);
  room.current=1;
  assert.equal(sheets.resolve(room),'review');
  assert.deepEqual(hp(),[10,10,10,9]);
  assert.equal(view(1).plan.recap.gas,'未受毒气伤害');
  assert.doesNotMatch(JSON.stringify(sheets.summary(room)),/clearedGas|解毒|safe/);
  room.round++;
  room.hazards.push('B4');
  place();
  assert.equal(view(0).plan.control,undefined);
  assert.ok(view(0).gas.includes('B501'));
  assert.ok(!view(0).gas.includes('B302'));
  assert.throws(()=>clear('B302'),/毒气房间/);
  assert.equal(view(0).plan.effect,undefined);
  clear('B501');
  assert.deepEqual(view(0).clearedGas,['B302','B501']);
  assert.ok(view(1).gas.includes('B501'));
  assert.equal(sheets.resolve(room),'rations');
  assert.deepEqual(hp(),[10,10,10,7]);

  // An older save may have global protection and logs but no attribution.
  delete room.sheets.get(0).clearedGas;
  assert.deepEqual(view(0).clearedGas,[]);
  assert.ok(view(0).gas.includes('B302')&&view(0).gas.includes('B501'));
  assert.deepEqual(room.game.safe,['B302','B501']);
});

// Use real room projections and disk saves without opening any listening port.
test('现场和远程可秘密解除同一房间，重启、撤销与重做不泄露其他玩家的解毒记录',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'floor-control-'));
  let storage,rooms,path='/api/rooms';
  function open(){storage=createStorage(dir);rooms=createRooms({storage})}
  function close(){rooms.close();storage.close()}
  open();
  t.after(()=>{close();rmSync(dir,{recursive:true,force:true})});
  const tokens={};
  async function request(who,suffix='',body,status=200){
    const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
    req.method=body?'POST':'GET';
    req.headers=tokens[who]?{authorization:'Bearer '+tokens[who]}:{};
    const res=await new Promise(resolve=>{
      const response={writeHead(code){this.status=code},end(bytes){resolve({status:this.status,bytes})}};
      assert.ok(rooms.handle(req,response,new URL(path+suffix,'http://local')));
    });
    const data=JSON.parse(res.bytes);
    assert.equal(res.status,status,data.error||body?.op);
    return data;
  }
  async function act(who,type,data={},status){
    const {round,current,phase,version}=await request(who);
    const body={type,round,current,phase,expectedVersion:version,...data};
    return (await request(who,'/action',body,status)).state;
  }
  const host=(type,data)=>act('host',type,data);
  const play=(seat,op,data,status)=>act(seat,'sheet',{op,...data},status);
  const finish=async(seat,level)=>{await play(seat,'vote',{level});await act(seat,'done')};
  const made=await request(null,'',{});
  path+='/'+made.code;
  tokens.host=made.token;
  for(const seat of [1,2,3])tokens[seat]=(await request(null,'/join',{seat,name:'玩家'+seat})).token;
  await host('start',{guided:true,rounds:2,jobs:['黑客','富豪','化学家']});
  const roles={};
  for(const seat of [1,2,3]){
    roles[(await request(seat)).sheet.job]=seat;
    await play(seat,'build',{location:'B103',power:3,speed:3,load:4});
  }
  const {富豪:a,黑客:b,化学家:c}=roles;
  const order=[a,b,c];
  await host('order',{order});
  await host('advance');
  for(const seat of order){
    await play(seat,'move',{path:['B102']});
    await finish(seat,'B3');
  }
  await host('advance');
  await host('advance');
  const previous=(await request(b)).sheet.loot.lastStock;
  assert.equal(previous.round,1);
  assert.equal(previous.counts.B501,21);
  assert.equal(previous.air,1);
  for(const who of ['host',null,a,c])
    assert.doesNotMatch(JSON.stringify(await request(who)),/hackerStock|lastStock/);
  await host('undo');
  assert.equal((await request(b)).sheet.loot.lastStock,undefined);
  await host('redo');
  assert.deepEqual((await request(b)).sheet.loot.lastStock,previous);
  await host('order',{order});
  await host('advance');
  const before=await play(a,'move',{path:['B101']});
  const targets=before.sheet.gas;
  const local=await play(a,'effect',{room:'B301'});
  assert.deepEqual(local.sheet.clearedGas,['B301']);
  assert.deepEqual(local.sheet.gas,targets.filter(id=>id!=='B301'));
  await finish(a,'B4');
  const remote=room=>({mode:'B101',room});
  await play(b,'skill',remote('B401'),409);
  const rejected=(await request(b)).sheet;
  assert.equal(rejected.used.remote,undefined);
  assert.deepEqual(rejected.clearedGas,[]);
  assert.deepEqual(rejected.gas,targets);
  const success=await play(b,'skill',remote('B301'));
  assert.equal(success.sheet.plan.control,undefined);
  assert.deepEqual(success.sheet.clearedGas,['B301']);
  assert.deepEqual(success.sheet.gas,targets.filter(id=>id!=='B301'));
  assert.equal(success.sheet.plan.skillResults.remote,'远程控制室 · B301 已秘密解毒');
  assert.deepEqual((await request(a)).sheet.clearedGas,['B301']);
  await host('undo');
  assert.deepEqual((await request(b)).sheet,rejected);
  await host('redo');
  close();open();
  const recovered=await request(null,'/recover',{seat:b,code:success.recoveryCode});
  tokens[b]=recovered.token;
  assert.deepEqual(recovered.state.sheet,success.sheet);
  assert.deepEqual(recovered.state.sheet.loot.lastStock,previous);
  assert.deepEqual((await request(a)).sheet.clearedGas,['B301']);
  const unchanged=(await request(c)).sheet;
  assert.deepEqual(unchanged.clearedGas,[]);
  assert.deepEqual(unchanged.gas,targets);
  for(const who of ['host',null])
    assert.doesNotMatch(JSON.stringify(await request(who)),/clearedGas|B301|B302|解毒|safe/);
  await play(b,'move',{path:['101']});
  await finish(b,'B4');
  await play(c,'move',{path:['B101']});
  await play(c,'effect',{room:'B401'},409);
  const votes=await play(c,'effect',{room:'votes'});
  assert.equal(votes.sheet.plan.control,'votes');
  assert.equal(votes.sheet.plan.weight,10);
  assert.deepEqual(votes.sheet.clearedGas,[]);
  await finish(c,'B7');
  assert.deepEqual((await host('advance')).checks.hazards,['B3','B7']);
  await host('advance');
  for(const who of ['host',null,a,b,c]){
    const end=await request(who);
    assert.equal(end.phase,'ended');
    const actions=end.journeys.at(-1).turns.flatMap(n=>n.actions);
    assert.equal(actions.filter(a=>a==='使用控制室解毒').length,2);
    assert.doesNotMatch(JSON.stringify([end.journeys,end.history,end.checks]),/clearedGas|B301|B302|safe/);
  }
});

test('旧终局复盘隐藏原解毒房号，保留加票动作且不改动已存记录',()=>{
  const actions=['为 B301 解毒','为 101 解毒','启动 B101 · 获得额外票数'];
  const room={guided:true,phase:'ended',history:[{}],game:{journeys:[{round:1,turns:[{seat:1,actions}]}]}};
  assert.deepEqual(journey.view(room)[0].turns[0].actions,['使用控制室解毒','使用控制室解毒',actions[2]]);
  assert.equal(actions[0],'为 B301 解毒');
});
