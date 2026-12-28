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

const position = ({round,phase,current}) => ({round,phase,current});
const none = {pills:0,adrenaline:false,juice:0,choices:[]};

// Only seed specific cards to remove the randomness of a pharmacy draw.
// All time, phase, command, undo and storage paths are the production ones.
async function setup(t,jobs,{cards={},itemStage=true,interactive=true,disk=false}={}) {
  const init=sheets.init;
  t.mock.method(sheets,'init',(room,botJobs)=>{
    init(room,botJobs);
    for (const p of room.sheets.values()) {
      for (const item of cards[p.job] || []) {
        const deck=Object.values(room.game.stock).find(cards=>cards.includes(item));
        p.bag.push(deck.splice(deck.indexOf(item),1)[0]);
      }
    }
  });
  const dir=disk ? mkdtempSync(join(tmpdir(),'desk-items-')) : null;
  const keys=new Map();
  let rooms,storage,base='/api/rooms';
  function open() {storage=disk?createStorage(dir):null;rooms=createRooms({storage});}
  function close() {rooms.close();storage?.close();}
  open();
  t.after(()=>{close();if(dir)rmSync(dir,{recursive:true,force:true});});
  function request(who,suffix='',body,status=200) {
    const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
    req.method=body?'POST':'GET';
    req.headers=keys.has(who)?{authorization:'Bearer '+keys.get(who)}:{};
    return new Promise((resolve,reject)=>{
      const res={
        writeHead(n) {this.status=n;},
        end(chunk){
          try {
            const out=JSON.parse(chunk);
            assert.equal(this.status,status,out.error||body?.op||body?.type||suffix);
            if(status>=400)assert.deepEqual(Object.keys(out),['error']);
            resolve(out);
          } catch(err){reject(err);}
        }
      };
      assert.ok(rooms.handle(req,res,new URL(base+suffix,'http://local')));
    });
  }
  const room=await request(null,'',{});
  base+='/'+room.code;
  keys.set('host',room.token);
  for(let seat=1;seat<=jobs.length;seat++){
    const {token}=await request(null,'/join',{seat,name:'测试'+seat});
    keys.set(seat,token);
  }
  const read=who=>request(who);
  const send=async(who,body,status)=>(await request(who,'/action',body,status)).state;
  const act=async(who,type,data={},status)=>send(who,{type,expectedVersion:(await read(who)).version,...data},status);
  const host=(type,data,status)=>act('host',type,data,status);
  const sheet=(seat,op,data,status)=>act(seat,'sheet',{op,...data},status);
  const advance=async(data={},status)=>host('advance',{...position(await read('host')),...data},status);
  const roles={};
  if(jobs.length) {
    const start=await host('start',{guided:true,rounds:3,jobs,itemStage,interactive});
    for (const seat of start.order) roles[(await read(seat)).sheet.job]=seat;
  }
  async function turn(paths,callback,level='B7',options={}) {
    const next=await advance();
    for (const seat of next.order) {
      await sheet(seat,'move',{path:paths[seat]});
      if(callback)await callback(seat);
      const v=await sheet(seat,'vote',{level});
      await act(seat,'done',position(v));
    }
    return advance(options);
  }
  return {read,send,act,host,sheet,advance,roles,turn,restart(){close();open();}};
}

function noChoices(s) {
  const {adrenaline,...checks}=s.checks;
  assert.deepEqual(adrenaline,{active:[],pending:[]});
  assert.doesNotMatch(JSON.stringify({...s,checks}),/"(sheet|private|job|plan|bag|pills|adrenaline|juice|choices|faces|stock|location)"|饮品师|雇佣兵|驯兽师/);
}

test('归零仍可用药，空背包同样确认，跨席并行和同席改选，主备重启和回退均不重复扣药',async t=>{
  const {read,send,act,host,sheet,advance,roles,turn,restart}=await setup(t,['雇佣兵','驯兽师'],{
    cards:{雇佣兵:['药片','药片','肾上腺素','果汁']},disk:true
  });
  const patient=roles.雇佣兵,other=roles.驯兽师;
  await sheet(patient,'build',{power:0,speed:1,load:9,location:'103'});
  await sheet(other,'build',{power:9,speed:1,load:0,location:'103'});
  await act(patient,'items',none,409);
  const prompt=await turn({1:['104'],2:['104']},async seat=>{
    if(seat===patient)await sheet(seat,'use',{item:'药片',count:2});
  });
  assert.deepEqual([prompt.phase,prompt.current,prompt.step,prompt.checks.report.length],['items',null,6,6]);
  assert.equal(prompt.checks.itemStage,true);
  assert.equal(prompt.checks.ended,false);
  assert.deepEqual(prompt.checks.shadows,[]);
  assert.deepEqual(prompt.checks.items,{required:[1,2],confirmed:[]});
  assert.equal(prompt.players.find(p=>p.seat===patient).score,0);
  assert.ok(prompt.deadline>Date.now());
  const waiting=(await read(patient)).sheet;
  assert.equal(waiting.hp,0);
  assert.equal(waiting.shadow,false);
  assert.equal(waiting.plan.items,null);
  assert.deepEqual(waiting.plan.use,['药片','药片']);
  await advance({},409);
  await host('items',none,403);
  await act(other,'items',{...none,pills:1},409);
  await act(patient,'items',{...none,pills:3},409);
  await act(patient,'items',{...none,juice:2},409);
  await act(patient,'items',{...none,juice:1,choices:[{to:other,faces:[2,4,6]}]},400);
  for(const patch of [{pills:-1},{juice:1.5},{pills:'1'},{adrenaline:1},{choices:null}]) {
    await act(patient,'items',{...none,...patch},400);
  }
  await send(patient,{type:'items',...none},409);
  const initial={type:'items',expectedVersion:prompt.version,...none};
  await Promise.all([send(patient,initial),send(other,initial)]);
  await send(patient,{...initial,pills:1},409);
  const dose={...none,pills:1,adrenaline:true};
  const update=await act(patient,'items',{...dose,seat:other});
  assert.deepEqual(update.sheet.plan.items,dose);
  assert.deepEqual(update.checks.adrenaline,{active:[],pending:[]});
  assert.deepEqual(update.sheet.bag,waiting.bag);
  assert.equal(update.sheet.hp,0);
  assert.equal(update.checks.warning,'');
  assert.deepEqual((await read(other)).sheet.plan.items,none);
  for(const view of [await read(),await read('host')]) {
    noChoices(view);
    assert.deepEqual(view.checks.items,{required:[1,2],confirmed:[1,2]});
  }
  await host('pause');
  restart();
  assert.deepEqual((await read(patient)).sheet.plan.items,dose);
  assert.equal((await read('host')).deadline,null);
  await host('undo');
  assert.deepEqual((await read(patient)).sheet.plan.items,none);
  await act(patient,'items',{...dose,expectedVersion:update.version},409);
  await host('redo');
  const result=await advance();
  assert.equal(result.phase,'review');
  assert.equal(result.checks.items,null);
  assert.equal(result.checks.report.length,8);
  assert.match(result.checks.report[6],/使用药片.*使用肾上腺素/);
  for(const view of [result,await read(),await read(other)]) {
    assert.deepEqual(view.checks.adrenaline,{active:[],pending:[patient]});
  }
  const saved=(await read(patient)).sheet;
  assert.deepEqual([saved.hp,saved.shadow,saved.nextBoost],[2,false,true]);
  assert.deepEqual(saved.bag,['药片','果汁']);
  assert.equal((await host('undo')).phase,'items');
  assert.deepEqual((await read()).checks.adrenaline,{active:[],pending:[]});
  assert.deepEqual((await read(patient)).sheet.bag,waiting.bag);
  assert.equal((await read(patient)).sheet.hp,0);
  restart();
  assert.deepEqual((await host('redo')).checks,result.checks);
  assert.deepEqual((await read(patient)).sheet,saved);
  await advance();
  assert.equal((await read(patient)).sheet.boost,true);
  assert.deepEqual((await read()).checks.adrenaline,{active:[patient],pending:[]});
  assert.equal((await read(patient)).sheet.plan.items,null);
});

test('旧局在水粮步骤接入，按现有库存补交后才确认道具，撤销不重扣水粮',async t=>{
  const {host,act,read,advance,sheet,turn}=await setup(t,['雇佣兵'],{
    itemStage:false,cards:{雇佣兵:['水','粮食','药片']}
  });
  await sheet(1,'build',{power:2,speed:3,load:5,location:'103'});
  const review=await turn({1:['104']});
  assert.equal(review.phase,'review');
  assert.equal((await advance({itemStage:true})).checks.itemStage,false);
  const water=await turn({1:['103']},null,'1F');
  assert.equal(water.phase,'rations');
  const upgrade={itemStage:true,force:true,fallbackRations:'available'};
  const prompt=await advance(upgrade);
  assert.equal(prompt.phase,'items');
  assert.equal(prompt.checks.itemStage,true);
  assert.equal(prompt.checks.rations,null);
  assert.equal(prompt.players[0].score,8);
  assert.match(prompt.checks.report[5],/交水和粮食/);
  assert.deepEqual((await read(1)).sheet.bag,['药片']);
  const undo=await host('undo');
  assert.equal(undo.phase,'rations');
  assert.equal(undo.checks.itemStage,false);
  assert.deepEqual((await read(1)).sheet.bag,['水','粮食','药片']);
  await host('redo');
  await act(1,'items',{...none,pills:1});
  const healed=await advance();
  assert.equal(healed.phase,'review');
  assert.equal(healed.players[0].score,10);
  assert.deepEqual((await read(1)).sheet.bag,[]);
});

test('果汁改选校验目标和点数，强制推进保留未答预设与已确认不用的选择',async t=>{
  const {act,host,advance,sheet,turn,roles,read}=await setup(t,['饮品师','雇佣兵','富豪'],{
    cards:{雇佣兵:['药片'],富豪:['药片']},itemStage:false,interactive:false
  });
  const owner=roles.饮品师,answer=roles.雇佣兵,missing=roles.富豪;
  for(const seat of [1,2,3])await sheet(seat,'build',{location:'103',power:2,speed:3,load:5});
  const prompt=await turn({1:['104'],2:['104'],3:['104']},async seat=>{
    if(seat===owner)await sheet(seat,'juice',{to:owner,faces:[1,2,3]});
    else await sheet(seat,'use',{item:'药片',count:1});
  },'B7',{itemStage:true,settlementMode:'confirm'});
  assert.equal(prompt.phase,'items');
  assert.equal(prompt.checks.interactive,true);
  const choice={to:answer,faces:[3,4,5]};
  const drink={...none,juice:1,choices:[choice]};
  await act(owner,'items',{...drink,choices:[]},400);
  await act(owner,'items',{...drink,choices:[{to:10,faces:[1,2,3]}]},409);
  await act(owner,'items',{...drink,choices:[{to:answer,faces:[3,3,5]}]},400);
  await act(owner,'items',{...drink,juice:2,choices:[choice,choice]},409);
  const split=[choice,{...choice,to:owner}];
  const two=await act(owner,'items',{...drink,juice:2,choices:split});
  assert.deepEqual(two.sheet.plan.items.choices,split);
  await act(owner,'items',drink);
  await act(answer,'items',none);
  await advance({},409);
  noChoices(await read('host'));
  const dice=t.mock.method(crypto,'randomInt',max=>{assert.equal(max,3);return 0});
  const promptDie=await advance({force:true});
  assert.equal(promptDie.phase,'dice');
  assert.equal(promptDie.checks.dice.target,answer);
  assert.equal(promptDie.checks.dice.seat,owner);
  assert.equal(dice.mock.callCount(),0);
  await host('roll',{id:promptDie.checks.dice.id});
  const result=await advance();
  assert.equal(result.phase,'review');
  assert.equal(dice.mock.callCount(),1);
  assert.equal((await read(answer)).sheet.power,3);
  assert.deepEqual((await read(answer)).sheet.bag,['药片']);
  assert.deepEqual((await read(missing)).sheet.bag,['金条','金条','金条']);
  assert.deepEqual((await read(owner)).sheet.bag,['果汁']);
  assert.match(result.checks.report[6],new RegExp(missing+' 号使用药片'));
  assert.doesNotMatch(result.checks.report[6],new RegExp(answer+' 号使用药片'));
});

test('暗影不能提交，低血人机在受到毒气后自动确认药片，死亡只在第八步判定',()=>{
  const players=new Map([['p',{id:'p',seat:1}],['ghost',{id:'ghost',seat:3}]]);
  const room={players,examples:[{id:'b',seat:2,bot:true}],personal:new Map([
    ['p',{job:'雇佣兵'}],['ghost',{job:'暗影使者'}]
  ]),version:4,sheets:new Map(),game:{interactive:true,itemStage:true},round:1,rounds:6,hazards:['B2']};
  sheets.init(room,new Map([['b','入殓师']]));
  sheets.onRound(room);
  const b=room.sheets.get('b'),ghost=room.sheets.get('ghost');
  Object.assign(ghost,{hp:0,shadow:true,location:'B701'});
  Object.assign(b,{hp:1,location:'B205',bag:['药片','药片']});
  room.sheets.get('p').location='103';
  room.phase=sheets.resolve(room);
  room.version++;
  assert.equal(room.phase,'items');
  assert.deepEqual(sheets.summary(room).items,{required:[1,2],confirmed:[2]});
  assert.equal(b.hp,0);
  assert.equal(b.shadow,false);
  assert.equal(b.plan.items.pills,2);
  const payload={...none,expectedVersion:room.version};
  assert.throws(()=>sheets.chooseItems(room,'ghost',payload),{status:403});
  sheets.chooseItems(room,'p',payload);
  assert.equal(sheets.continueSettlement(room),'review');
  assert.equal(b.hp,4);
  assert.equal(b.shadow,false);
  assert.deepEqual(room.game.spent,['药片','药片']);
});

test('手动和演示模式不接入道具确认',async t=>{
  const {host,advance}=await setup(t,[]);
  const demo=await host('demo',{guided:true,interactive:true,itemStage:true});
  assert.equal(demo.checks.itemStage,false);
  assert.equal((await advance({itemStage:true})).checks.itemStage,false);
  const plain=await setup(t,['雇佣兵']);
  await plain.host('reset');
  const start=await plain.host('start',{rounds:2,guided:false,itemStage:true,durations:{talk:60,turn:60,review:60}});
  assert.equal(start.guided,false);
  assert.ok(!('checks' in start));
  assert.equal((await plain.advance({itemStage:true})).phase,'turn');
});

test('饮品师同轮自己和他人各一瓶，重启和撤销后不重复掷骰',async t=>{
  const {act,host,advance,sheet,turn,read,restart,roles}=await setup(t,['饮品师','雇佣兵'],{disk:true});
  const me=roles.饮品师,other=roles.雇佣兵;
  await sheet(me,'build',{location:'103',power:3,speed:3,load:4});
  await sheet(other,'build',{location:'B103',power:3,speed:3,load:4});
  const choices=[{to:me,faces:[3,4,5]},{to:other,faces:[4,5,6]}];
  const ready=await turn({[me]:['104'],[other]:['B102']},async seat=>{
    if(seat!==me)return;
    await sheet(me,'juice',choices[0]);
    await sheet(me,'juice',{to:me,faces:null},409);
    await sheet(me,'juice',choices[1]);
    assert.deepEqual((await read(me)).sheet.plan.juice,choices);
  });
  assert.equal(ready.phase,'items');
  await act(me,'items',{...none,juice:2,choices:[choices[0],choices[0]]},409);
  await act(me,'items',{...none,juice:2,choices});
  await act(other,'items',none);
  noChoices(await read('host'));
  const first=await advance();
  const dice=t.mock.method(crypto,'randomInt',n=>{assert.equal(n,3);return 0});
  assert.equal(first.checks.dice.target,me);
  await act(me,'roll',{id:first.checks.dice.id});
  const second=await advance();
  assert.equal(second.checks.dice.target,other);
  assert.equal(second.checks.dice.index,2);
  assert.notEqual(first.checks.dice.id,second.checks.dice.id);
  restart();
  await act(me,'roll',{id:first.checks.dice.id},409);
  const half=(await read(me)).sheet;
  assert.deepEqual([half.power,half.speed,half.bag.length],[4,3,1]);
  await act(me,'roll',{id:second.checks.dice.id});
  assert.equal((await advance()).phase,'review');
  const full=(await read(me)).sheet;
  assert.deepEqual([full.power,full.speed,full.bag.length],[4,3,0]);
  assert.equal((await read(other)).sheet.speed,4);
  await host('undo');await host('redo');
  assert.deepEqual((await read(me)).sheet,full);
  assert.equal((await read(other)).sheet.speed,4);
  assert.equal(dice.mock.callCount(),2);
  noChoices(await read('host'));
});

test('普通玩家仍能自饮两瓶，第一瓶掷出 1 会丢掉第二瓶，不再出现下一次投骰',async t=>{
  const {act,advance,sheet,turn,read}=await setup(t,['雇佣兵'],{cards:{雇佣兵:['果汁','果汁']}});
  await sheet(1,'build',{location:'103',power:3,speed:3,load:4});
  await turn({1:['104']});
  await act(1,'items',{...none,juice:2});
  const first=await advance();
  const die=t.mock.method(crypto,'randomInt',()=>1);
  await act(1,'roll',{id:first.checks.dice.id});
  assert.equal((await advance()).phase,'review');
  assert.equal(die.mock.callCount(),1);
  assert.deepEqual((await read(1)).sheet.bag,[]);
});
