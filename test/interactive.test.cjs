'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {Readable} = require('node:stream');
const {mkdtempSync, rmSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {createRooms} = require('../server/rooms.cjs');
const {createStorage} = require('../server/persistence.cjs');
const sheets = require('../server/sheets.cjs');

const position = ({round, phase, current}) => ({round, phase, current});
const hp = s => s.players.map(p => p.score);
const meal = (water, food) => ({water, food});

// Exercise the HTTP projection, auth, checkpoints and both SQLite copies.
// Each test owns its temporary directory and never opens a listener.
async function table(t, jobs, {interactive = true, disk = false} = {}) {
  const dir = disk ? mkdtempSync(join(tmpdir(),'desk-steps-')) : null;
  let rooms, storage, base = '/api/rooms';
  const keys = new Map();
  function open() {
    storage = disk ? createStorage(dir) : null;
    rooms = createRooms({storage});
  }
  function close() { rooms.close(); storage?.close(); }
  open();
  t.after(() => { close(); if (dir) rmSync(dir,{recursive:true,force:true}); });
  function request(who, suffix, body, expected=200) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.method = body ? 'POST' : 'GET';
    req.headers = keys.has(who) ? {authorization:'Bearer '+keys.get(who)} : {};
    return new Promise((resolve,reject) => {
      const res = {
        writeHead(n) { this.status = n; },
        end(chunk) {
          try {
            const data = JSON.parse(chunk);
            assert.equal(this.status,expected,(body?.op || body?.type || suffix)+' '+(data.error || ''));
            if (expected >= 400) assert.deepEqual(Object.keys(data),['error']);
            resolve(data);
          } catch (err) { reject(err); }
        }
      };
      assert.ok(rooms.handle(req,res,new URL(base+suffix,'http://local')));
    });
  }
  const {code,token} = await request(null,'',{});
  keys.set('host',token);
  base += '/'+code;
  const read = who => request(who,'');
  const send = async (who,body,status) => (await request(who,'/action',body,status)).state;
  const act = async (who,type,data={},status) => send(who,
    {type,expectedVersion:(await read(who)).version,...data},status);
  const host = (type,data,status) => act('host',type,data,status);
  const sheet = (seat,op,data,status) => act(seat,'sheet',{op,...data},status);
  const build = (seat,location) => sheet(seat,'build',{power:2,speed:4,load:4,location});
  const advance = async (force=false,status) => host('advance',{...position(await read('host')),force},status);
  for(let seat=1;seat<=jobs.length;seat++) {
    keys.set(seat,(await request(null,'/join',{name:'测试'+seat,seat})).token);
  }
  if (jobs.length) await host('start',{guided:true,rounds:3,jobs,...(interactive?{interactive}:{})});
  async function turns(level, takeTurn) {
    const {order} = await advance();
    for(const seat of order) {
      await takeTurn(seat);
      const s = await sheet(seat,'vote',{level});
      await act(seat,'done',position(s));
    }
    return advance();
  }
  return {read,send,act,host,sheet,build,advance,turns,restart(){close();open()}};
}

function checkPublic(s) {
  assert.doesNotMatch(JSON.stringify(s), /"(sheet|private|faces|water|food|chosen|locked|queue|bag|job|plan|location|stock)"|饮品师|入殓师|雇佣兵|暗影使者/);
}

test('第二轮在毒气后并行确认水粮，同席旧请求无效，餐厅免交，可撤销、重做、重启或强制按未交继续',async t=>{
  const {read,act,host,sheet,build,advance,turns,restart,send} =
    await table(t,['雇佣兵','暗影使者','入殓师'],{disk:true});
  await build(1,'B103');await build(2,'B307');await build(3,'B303');
  const first=await turns('B7',async seat=>{
    await sheet(seat,'move',{path:[null,['B102','101'],['B404','B405','B505'],['B304']][seat]});
    if(seat<3)await sheet(seat,'draw',{count:1});
  });
  assert.equal(first.phase,'review');
  assert.equal(first.checks.interactive,true);
  assert.equal(first.checks.report.length,8);
  await advance();
  const start=await turns('B1',async seat=>{
    await sheet(seat,'move',{path:[null,['B102'],['B405'],['B204']][seat]});
    if(seat<3) await sheet(seat,'use',{item:seat===1?'水':'粮食'},409);
  });
  assert.deepEqual([start.phase,start.step,start.current,start.checks.report.length],['rations',5,null,5]);
  assert.deepEqual(hp(start),[8,10,10]);
  assert.deepEqual(start.checks.rations,{required:[1,2],confirmed:[]});
  assert.ok(start.deadline>Date.now());
  assert.equal((await read(1)).sheet.plan.ration,null);
  await advance(false,409);
  await host('ration',meal(false,false),403);
  await act(3,'ration',meal(false,false),403);
  await act(1,'ration',meal(false,true),409);
  await act(1,'ration',meal(1,false),400);
  await send(1,{type:'ration',...meal(false,false)},409);
  await act(1,'sheet',{op:'vote',level:'B2'},409);
  const sameVersion = {type:'ration',expectedVersion:start.version};
  await Promise.all([
    send(1,{...sameVersion,...meal(true,false)}),
    send(2,{...sameVersion,...meal(false,true)})
  ]);
  await send(1,{...sameVersion,...meal(false,false)},409);
  assert.deepEqual((await read(1)).sheet.plan.ration,meal(true,false));
  assert.deepEqual((await read(2)).sheet.plan.ration,meal(false,true));
  for(const who of ['host',null]) {
    const state=await read(who);
    assert.deepEqual(state.checks.rations.confirmed,[1,2]);
    assert.equal(state.checks.warning,'');
    checkPublic(state);
  }
  const changed=await act(1,'ration',meal(false,false));
  assert.deepEqual(changed.sheet.plan.ration,meal(false,false));
  await host('undo');
  assert.deepEqual((await read(1)).sheet.plan.ration,meal(true,false));
  await act(2,'ration',{...meal(false,false),expectedVersion:changed.version},409);
  assert.equal((await host('redo')).deadline,null);
  assert.deepEqual((await read(1)).sheet.plan.ration,meal(false,false));
  await host('resume');
  const paused=await host('pause');
  assert.equal((await host('extend')).remaining,paused.remaining+30000);
  assert.ok((await host('resume')).deadline>Date.now());
  restart();
  assert.equal((await read('host')).deadline,null);
  assert.deepEqual((await read(1)).sheet.plan.ration,meal(false,false));
  const reviewed=await advance();
  assert.equal(reviewed.phase,'review');
  assert.deepEqual(hp(reviewed),[6,9,10]);
  assert.match(reviewed.checks.report[5],/1 号未交.*2 号交粮食.*3 号免交/);
  assert.deepEqual((await read(1)).sheet.bag,['水']);
  assert.deepEqual((await read(2)).sheet.bag,[]);
  const back=await host('undo');
  assert.equal(back.phase,'rations');
  assert.deepEqual(hp(back),[8,10,10]);
  assert.deepEqual((await read(2)).sheet.bag,['粮食']);
  assert.deepEqual((await host('redo')).checks,reviewed.checks);
  await host('undo');
  await host('undo');
  await host('undo');
  const partial=await read('host');
  assert.equal(partial.checks.rations.confirmed.length,1);
  const missing=partial.checks.rations.confirmed.includes(1)?2:1;
  await advance(false,409);
  const forced=await advance(true);
  assert.equal(forced.phase,'review');
  assert.ok(forced.checks.report[5].includes(missing+' 号未交'));
  assert.deepEqual((await read(missing)).sheet.bag,[missing===1?'水':'粮食']);
  await act(1,'ration',meal(false,false),409);
});

test('逐瓶掷骰只接受使用者或房主，服务器抽取指定三面，重复、越权、重启及回退不重投',async t=>{
  const {read,act,host,sheet,build,advance,turns,restart,send} =
    await table(t,['饮品师','雇佣兵'],{disk:true});
  const owner=(await read(1)).sheet.job==='饮品师'?1:2, other=3-owner;
  await build(owner,'B103');await build(other,'B303');
  const first=await turns('B1',async seat=>{
    await sheet(seat,'move',{path:[seat===owner?'B102':'B304']});
    if(seat===owner){
      await sheet(seat,'juice',{to:other,faces:[3,4,6]});
      await sheet(seat,'juice',{to:owner,faces:[2,5,6]});
    }
  });
  const die=first.checks.dice;
  assert.deepEqual([first.phase,first.current,first.step,first.checks.report.length],['dice',owner,6,6]);
  assert.deepEqual(die,{id:die.id,index:1,seat:owner,target:other,result:null});
  assert.ok(die.id);
  assert.equal(first.checks.rations,null);
  assert.deepEqual((await read(owner)).sheet.bag,['果汁','果汁']);
  assert.equal((await read(other)).sheet.plan.juice.length,0);
  checkPublic(first);
  checkPublic(await read());
  const dice=t.mock.method(crypto,'randomInt',max=>{assert.equal(max,3);return 1});
  await act(other,'roll',{id:die.id},403);
  await act(owner,'roll',{id:'another'},409);
  await send(owner,{type:'roll'},409);
  await advance(true,409);
  assert.equal(dice.mock.callCount(),0);
  const paused=await host('pause');
  assert.ok(paused.remaining>0);
  restart();
  assert.equal((await read('host')).remaining,paused.remaining);
  assert.deepEqual((await read('host')).checks.dice,die);
  await host('resume');
  const oldVersion=(await read(owner)).version;
  const rolled=await act(owner,'roll',{id:die.id,result:1,faces:[1,1,1],target:owner});
  assert.deepEqual(rolled.checks.dice,{...die,result:4});
  assert.equal((await read(other)).sheet.speed,5);
  assert.deepEqual(rolled.sheet.bag,['果汁']);
  assert.equal(dice.mock.callCount(),1);
  await act(owner,'roll',{},409);
  await host('roll',{expectedVersion:oldVersion},409);
  restart();
  assert.deepEqual((await read('host')).checks.dice,rolled.checks.dice);
  const before=await host('undo');
  assert.deepEqual(before.checks.dice,die);
  checkPublic(before);
  assert.equal((await read(other)).sheet.speed,4);
  assert.deepEqual((await host('redo')).checks.dice,rolled.checks.dice);
  await host('undo');
  assert.equal((await host('roll')).checks.dice.result,4);
  assert.equal(dice.mock.callCount(),1);
  const next=await advance();
  assert.equal(next.phase,'dice');
  assert.equal(next.checks.dice.index,2);
  assert.equal(next.checks.dice.target,owner);
  assert.notEqual(next.checks.dice.id,die.id);
  await host('roll',{id:die.id},409);
  assert.equal((await host('roll')).checks.dice.result,5);
  assert.equal(dice.mock.callCount(),2);
  const done=await advance();
  assert.equal(done.phase,'review');
  assert.equal(done.checks.dice,null);
  assert.equal(done.checks.report.length,8);
  assert.match(done.checks.report[6],/果汁（4 点）.*果汁（5 点）/);
  checkPublic(done);
  assert.equal((await read(owner)).sheet.load,5);
  assert.deepEqual((await read(owner)).sheet.bag,[]);
  assert.equal((await host('undo')).checks.dice.result,5);
  assert.deepEqual((await host('redo')).checks,done.checks);
  assert.equal(dice.mock.callCount(),2);
});

test('普通六面骰使用者掷出 1 丢弃余下物品，下一瓶直接略过',async t=>{
  const {sheet,build,advance,turns,act,read}=await table(t,['雇佣兵']);
  await build(1,'B603');
  await turns('B7',async seat=>{
    await sheet(seat,'move',{path:['B602','B601']});
    await sheet(seat,'draw',{count:2});
  });
  await advance();
  const phase=await turns('B5',async seat=>{
    await sheet(seat,'move',{path:['B602']});
    await sheet(seat,'use',{item:'果汁',count:2});
  });
  assert.equal(phase.phase,'rations');
  await act(1,'ration',meal(false,false));
  const pending=await advance();
  assert.equal(pending.phase,'dice');
  assert.deepEqual(hp(pending),[8]);
  const dice=t.mock.method(crypto,'randomInt',(a,b)=>{assert.deepEqual([a,b],[1,7]);return 1});
  const rolled=await act(1,'roll');
  assert.equal(rolled.checks.dice.result,1);
  assert.deepEqual((await read(1)).sheet.bag,[]);
  const end=await advance();
  assert.equal(end.phase,'review');
  assert.equal(dice.mock.callCount(),1);
  assert.equal(end.checks.report[6],'1 号使用果汁（1 点）');
});

test('旧局和演示不等待水粮或骰子',async t=>{
  const legacy=await table(t,['饮品师'],{interactive:false});
  await legacy.build(1,'103');
  const review=await legacy.turns('B7',async seat=>{
    await legacy.sheet(seat,'move',{path:['104']});
    await legacy.sheet(seat,'juice',{to:1,faces:[4,5,6]});
  });
  assert.equal(review.checks.interactive,false);
  assert.equal(review.phase,'review');
  assert.equal(review.checks.report.length,8);
  await legacy.advance();
  const second=await legacy.turns('B6',async seat=>legacy.sheet(seat,'move',{path:['103']}));
  assert.equal(second.phase,'review');
  assert.deepEqual(hp(second),[8]);
  const demo=await table(t,[]);
  assert.equal((await demo.host('demo',{interactive:true,guided:true})).checks.interactive,false);
});

test('全免跳过水粮，未成为暗影的零血者仍有权提交，机器人自动上交并由房主掷骰',t=>{
  const person={id:'p',seat:1}, bot={id:'b',seat:2,bot:true};
  const room={version:1,players:new Map([['p',person]]),examples:[bot],sheets:new Map(),
    personal:new Map([['p',{job:'雇佣兵'}]]),game:{interactive:true},round:2,rounds:6,hazards:[]};
  sheets.init(room,new Map([['b','暗影使者']]));
  sheets.onRound(room);
  const a=room.sheets.get('p'),b=room.sheets.get('b');
  a.location='B204';b.revived=true;b.location='103';
  const exempt=structuredClone(room);
  assert.equal(sheets.resolve(exempt),'review');
  assert.equal(exempt.report.length,8);
  b.revived=false;
  b.bag.push('水','粮食','果汁');
  b.plan.use=['果汁'];
  a.location='B303';a.hp=1;a.plan.vote='B3';
  assert.equal(sheets.resolve(room),'rations');
  room.version++;
  assert.equal(a.hp,0);
  assert.equal(a.shadow,false);
  assert.deepEqual(sheets.summary(room).rations,{required:[1,2],confirmed:[2]});
  sheets.chooseRation(room,'p',{...meal(false,false),expectedVersion:room.version});
  assert.equal(sheets.continueSettlement(room),'dice');
  assert.deepEqual(b.bag,['果汁']);
  t.mock.method(crypto,'randomInt',()=>2);
  sheets.rollDice(room,'host');
  assert.equal(sheets.continueSettlement(room),'review');
  assert.deepEqual(room.game.spent,['水','粮食','果汁']);
  assert.equal(a.shadow,true);
  assert.equal(b.hp,10);
});

test('旧局已有水粮，回退至结算前升级后可正常确认、未确认代交，餐厅免交不扣牌', async t => {
  const {read,act,host,sheet,build,advance,turns,restart} =
    await table(t,['雇佣兵','暗影使者','入殓师'],{interactive:false,disk:true});
  const upgrade = async (fields={}, status=200) =>
    host('advance',{...position(await read('host')),settlementMode:'confirm',...fields},status);
  const fallback = {force:true,fallbackRations:'available'};
  const bag = async seat => (await read(seat)).sheet.bag.slice().sort();
  const pair = ['水','粮食'].sort();
  await build(1,'B103'); await build(2,'B307'); await build(3,'B303');
  const first = await turns('B7', async seat => {
    await sheet(seat,'move',{path:[null,['B102','101'],['B404','B405','B505'],['B304']][seat]});
    if (seat < 3) await sheet(seat,'draw',{count:3,indices:[1,4,0]});
  });
  assert.equal(first.phase,'review');
  assert.equal(first.checks.interactive,false);
  const talk = await upgrade();
  assert.equal(talk.phase,'talk');
  assert.equal(talk.checks.interactive,false);
  assert.deepEqual(talk.history[0].report,first.checks.report);
  for (const [from,to,item] of [[1,2,'水'],[2,1,'粮食'],[1,3,'水'],[2,3,'粮食']]) {
    await sheet(from,'offer',{to,item});
    await sheet(to,'accept',{from});
  }
  for (const seat of [1,2,3]) assert.deepEqual(await bag(seat),pair);

  const legacy = await turns('B6', async seat => {
    await sheet(seat,'move',{path:[null,['B102'],['B405'],['B204']][seat]});
  });
  assert.equal(legacy.phase,'review');
  assert.equal(legacy.checks.interactive,false);
  assert.deepEqual(hp(legacy),[8,8,10]);
  restart();
  const archived = await upgrade();
  assert.equal(archived.checks.interactive,false);
  assert.deepEqual(archived.history[1].report,legacy.checks.report);
  await host('undo');
  const restored = await host('undo');
  assert.equal(restored.phase,'turn');
  assert.equal(restored.checks.interactive,false);
  assert.deepEqual(hp(restored),[10,10,10]);
  for (const seat of [1,2,3]) assert.deepEqual(await bag(seat),pair);
  const prompt = await upgrade();
  assert.equal(prompt.phase,'rations');
  assert.equal(prompt.checks.interactive,true);
  assert.deepEqual(prompt.checks.rations,{required:[1,2],confirmed:[]});
  assert.equal(prompt.checks.warning,'还有 2 人未确认水粮。');
  assert.deepEqual(prompt.history,restored.history);
  checkPublic(prompt);
  await upgrade({fallbackRations:'available'},409);
  await act(3,'ration',meal(true,true),403);
  await act(1,'ration',meal(true,true));
  await act(2,'ration',meal(true,true));
  const paid = await upgrade();
  assert.deepEqual(hp(paid),[10,10,10]);
  assert.deepEqual(await bag(1),[]);
  assert.deepEqual(await bag(2),[]);
  assert.deepEqual(await bag(3),pair);
  assert.match(paid.checks.report[5],/1 号交水和粮食.*2 号交水和粮食.*3 号免交/);
  assert.deepEqual(paid.history,restored.history);
  checkPublic(paid);
  await host('undo');
  const pending = await host('undo');
  assert.deepEqual(pending.checks.rations.confirmed,[1]);
  assert.equal(pending.checks.warning,'还有 1 人未确认水粮。');
  restart();
  const covered = await upgrade(fallback);
  assert.deepEqual(hp(covered),[10,10,10]);
  assert.deepEqual(await bag(1),[]);
  assert.deepEqual(await bag(2),[]);
  assert.deepEqual(await bag(3),pair);
  assert.deepEqual(covered.checks.report,paid.checks.report);
  assert.deepEqual((await read(2)).sheet.plan.ration,meal(true,true));
  await host('undo');
  assert.deepEqual((await read(2)).sheet.plan.ration,null);
  await act(1,'ration',meal(false,false));
  const refused = await upgrade(fallback);
  assert.deepEqual(hp(refused),[8,10,10]);
  assert.deepEqual(await bag(1),pair);
  assert.deepEqual(await bag(2),[]);
  assert.deepEqual(await bag(3),pair);
  assert.match((await read(1)).sheet.log.join(' '),/未上交水和粮食/);
  checkPublic(refused);
  await host('undo');
  await act(1,'ration',meal(true,false));
  const partial = await upgrade(fallback);
  assert.deepEqual(hp(partial),[9,10,10]);
  assert.deepEqual(await bag(1),['粮食']);
  assert.match((await read(1)).sheet.log.join(' '),/未上交粮食/);
  await host('undo');
  const oldClient = await advance(true);
  assert.deepEqual(hp(oldClient),[9,8,10]);
  assert.deepEqual(await bag(2),pair);
});

test('旧引导局讨论阶段可升级，撤销后恢复原模式，演示保持无需确认', async t => {
  const old = await table(t,['暗影使者'],{interactive:false});
  await old.build(1,'103');
  const turn = await old.host('advance',{...position(await old.read('host')),settlementMode:'confirm'});
  assert.equal(turn.checks.interactive,true);
  assert.equal((await old.read(1)).sheet.plan.ration,null);
  assert.equal((await old.host('undo')).checks.interactive,false);
  assert.equal((await old.host('redo')).checks.interactive,true);
  const demo = await table(t,[]);
  const lobby = await demo.host('demo',{guided:true, interactive:true});
  const next = await demo.host('advance',{...position(lobby),settlementMode:'confirm'});
  assert.equal(next.checks.interactive,false);
});

test('缺席代交按实际持有各取一张，复活与餐厅不消耗，重复结算不二次扣除', () => {
  const players = [1,2,3,4,5].map(seat=>({id:'p'+seat,seat}));
  const room = {
    version:1,players:new Map(players.map(p=>[p.id,p])),examples:[],sheets:new Map(),
    personal:new Map(players.map((p,i)=>[p.id,{job:['雇佣兵','暗影使者','意见领袖','预言家','入殓师'][i]}])),
    game:{interactive:true},round:2,rounds:6,hazards:[]
  };
  sheets.init(room);
  sheets.onRound(room);
  const group = [...room.sheets.values()];
  const locations = ['103','104','B102','B204','B106'];
  for (const [i,p] of group.entries()) {
    p.location=locations[i];
    p.bag=['水','粮食','水','粮食'];
  }
  group[1].bag=['水','水'];
  group[2].bag=['粮食','粮食'];
  group[4].revived=true;
  assert.equal(sheets.resolve(room),'rations');
  assert.deepEqual(sheets.summary(room).rations.required,[1,2,3]);
  assert.equal(sheets.continueSettlement(room,true,'available'),'review');
  assert.deepEqual(group.map(p=>p.hp),[10,9,9,10,10]);
  assert.deepEqual(group.map(p=>p.bag),[
    ['水','粮食'],['水'],['粮食'],['水','粮食','水','粮食'],['水','粮食','水','粮食']
  ]);
  assert.deepEqual(room.game.spent,['水','粮食','水','粮食']);
  assert.equal(sheets.continueSettlement(room,true,'available'),'review');
  assert.deepEqual(room.game.spent,['水','粮食','水','粮食']);
});

test('旧局回合中已预约的水在升级时转为待确认，撤销找回预约，重做并上交只消耗一次', async t => {
  const {read,sheet,build,turns,advance,host,act} = await table(t,['雇佣兵'],{interactive:false});
  await build(1,'B103');
  await turns('B7',async seat => {
    await sheet(seat,'move',{path:['B102','101']});
    await sheet(seat,'draw',{count:2});
  });
  await advance();
  await advance();
  await sheet(1,'move',{path:['B102']});
  await sheet(1,'use',{item:'水',count:1});
  const voted = await sheet(1,'vote',{level:'B6'});
  const done = await act(1,'done',position(voted));
  const prompt = await host('advance',{...position(done),settlementMode:'confirm'});
  assert.deepEqual(prompt.checks.rations,{required:[1],confirmed:[]});
  assert.deepEqual((await read(1)).sheet.plan.use,[]);
  assert.equal((await host('undo')).checks.interactive,false);
  assert.deepEqual((await read(1)).sheet.plan.use,['水']);
  await host('redo');
  assert.deepEqual((await read(1)).sheet.bag,['水','水']);
  await act(1,'ration',meal(true,false));
  assert.deepEqual(hp(await advance()),[9]);
  assert.deepEqual((await read(1)).sheet.bag,['水']);
});
