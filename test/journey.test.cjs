'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const {EventEmitter} = require('node:events');
const {mkdtempSync,rmSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {createRooms} = require('../server/rooms.cjs');
const {createStorage} = require('../server/persistence.cjs');
const journey = require('../server/journey.cjs');
const {journeyView} = require('../public/journey.js');
const {journeyMap} = require('../public/journey-map.js');
const {ids} = require('../public/routes.mjs');

const noCards = {pills:0,adrenaline:false,juice:0,choices:[]};
const hidden = /"journeys?"\s*:/;
const privateFields = /"(plan|log|job|token|id|name|bag|location|choices|faces|notes|stock|drawOrder|recoveryCode)"\s*:|私密|房主公示|富豪|黑客|饮品师|暗影使者/;
const bySeat = (row,seat) => row.turns.find(t=>t.seat===seat);

// Use the real router but no listeners. The storage observer is used to
// simulate earlier versions which kept checkpoints without a journey field.
async function table(t,seats=[],disk=false) {
  const dir=disk?mkdtempSync(join(tmpdir(),'floor-journey-')):null;
  let rooms,store,committed,url='/api/rooms';
  const keys=new Map();
  function open() {
    store=disk?createStorage(dir):null;
    rooms=createRooms({storage:{
      load:()=>store?store.load():[],
      save:r=>{store?.save(r);committed=r}
    }});
  }
  function close(){rooms.close();store?.close()}
  open();
  t.after(()=>{close();if(dir)rmSync(dir,{recursive:true,force:true})});
  function request(who,suffix='',data) {
    const req=Readable.from(data?[Buffer.from(JSON.stringify(data))]:[]);
    req.headers=keys.has(who)?{authorization:'Bearer '+keys.get(who)}:{};
    req.method=data?'POST':'GET';
    return new Promise((resolve,reject)=>{
      const res=new EventEmitter();
      const frames=[];
      res.writeHead=n=>{res.status=n};
      res.write=chunk=>{
        if(chunk.startsWith('data: '))frames.push(JSON.parse(chunk.slice(6)));
        resolve(frames);
      };
      res.end=bytes=>{
        res.emit('close');
        if(!bytes)return;
        try {
          const out=JSON.parse(bytes);
          assert.equal(res.status,200,[data?.type,data?.op,out.error].join(' '));
          const state=out.state??out;
          if(state.phase!=='ended'||!state.guided)assert.doesNotMatch(bytes,hidden);
          if(state.journeys)assert.doesNotMatch(JSON.stringify(state.journeys),privateFields);
          resolve(out);
        } catch(error) {reject(error)}
      };
      assert.ok(rooms.handle(req,res,new URL(url+suffix,'http://local')));
    });
  }
  const made=await request(null,'',{});
  keys.set('host',made.token);
  url+='/'+made.code;
  for(const seat of seats) {
    const p=await request(null,'/join',{seat,name:'私密玩家'+seat});
    keys.set(seat,p.token);
  }
  const read=who=>request(who);
  async function act(who,type,more={}) {
    const {version,round,current,phase}=await read(who);
    return (await request(who,'/action',{type,round,current,phase,expectedVersion:version,...more})).state;
  }
  const host=(type,more)=>act('host',type,more);
  const next=more=>host('advance',{showSteps:true,...more});
  const sheet=(seat,op,args)=>act(seat,'sheet',{op,...args});
  const build=(seat,location,power=2,speed=5)=>sheet(seat,'build',{location,power,speed,load:10-speed-power});
  const move=(seat,...path)=>sheet(seat,'move',{path});
  const vote=(seat,level)=>sheet(seat,'vote',{level});
  const done=seat=>act(seat,'done');
  async function start(jobs,extra={}) {
    await host('start',{rounds:1,guided:true,jobs,...extra});
    const roles={};
    for(const seat of seats)roles[(await read(seat)).sheet.job]=seat;
    return roles;
  }
  const stream=who=>request(who,'/events');
  async function recover(seat) {
    const {recoveryCode:code}=await read(seat);
    const {token,state}=await request(null,'/recover',{seat,code});
    keys.set(seat,token);
    return state;
  }
  return {act,host,read,next,start,build,move,vote,sheet,done,stream,recover,keys,
    restart(){close();open()}, current:()=>committed};
}

test('仅终局三端展示完整逐步路线与已生效选择，回座、重启、终局回退及开新局隔离',async t=>{
  const {act,host,read,next,start,build,move,vote,sheet,done,stream,restart,recover,keys}=await table(t,[7],true);
  await start(['暗影使者'],{rounds:2,itemStage:true,interactive:true});
  await act(7,'save',{notes:'私密备忘'});
  await build(7,'103');
  await build(7,'B307');
  await next();
  await move(7,'B404','B405','B505');
  await sheet(7,'draw',{count:1,indices:[0],label:'私密文本'});
  await vote(7,'1F');await vote(7,'B7');await done(7);
  assert.equal((await next()).phase,'playback');
  await next();await act(7,'items',noCards);await next();
  assert.equal((await next()).phase,'talk');
  restart();
  assert.equal((await recover(7)).private.notes,'私密备忘');
  const streams=await Promise.all([null,7,'host'].map(stream));
  await next();
  await move(7,'B405','B404','B403','B102','101');
  await sheet(7,'draw',{count:1});
  await vote(7,'1F');await done(7);
  await host('publish',{notice:'房主公示'});
  await next();await next();
  await act(7,'ration',{water:false,food:true});
  await act(7,'ration',{water:true,food:true});
  await next();await next();await act(7,'items',noCards);
  const review=await next();
  assert.equal(review.phase,'review');
  assert.equal(review.checks.ended,true);
  const ended=await next();
  assert.equal(ended.phase,'ended');
  const rows=ended.journeys;
  const base={power:2,speed:5,load:3};
  assert.deepEqual(rows,[
    {round:1,gas:['B7'],turns:[{seat:7,route:['B307','B404','B405','B505'],
      startGenes:base,endGenes:base,inventory:[{item:'粮食',qty:1}],
      actions:['抽取 粮食','向 B7 投 1 票'],hp:10,shadow:false}]},
    {round:2,gas:['B7','1F'],turns:[{seat:7,route:['B505','B405','B404','B403','B102','101'],
      startGenes:base,endGenes:base,inventory:[],
      actions:['抽取 水','向 1F 投 1 票','上交 水和粮食'],hp:8,shadow:false}]}
  ]);
  for(const token of keys.values())assert.ok(!JSON.stringify(rows).includes(token));
  assert.doesNotMatch(JSON.stringify(ended.history),/journey|route|actions|抽取/);
  for(const frames of streams) {
    for(const frame of frames.slice(0,-1))assert.doesNotMatch(JSON.stringify(frame),hidden);
    assert.deepEqual(frames.at(-1).journeys,rows);
  }
  assert.equal((await host('undo')).phase,'review');
  for(const frames of streams)assert.doesNotMatch(JSON.stringify(frames.at(-1)),hidden);
  assert.deepEqual((await host('redo')).journeys,rows);
  restart();
  assert.deepEqual((await recover(7)).journeys,rows);
  for(const who of [null,'host',7])assert.deepEqual((await read(who)).journeys,rows);
  await host('undo');await host('undo');
  assert.equal((await read()).phase,'items');
  await next();assert.deepEqual((await next()).journeys,rows);
  await host('reset');
  await start(['暗影使者']);
  await build(7,'103');await next();
  await next({force:true});
  const clean=await next();
  assert.deepEqual(clean.journeys,[{round:1,gas:[],turns:[{seat:7,route:['103'],actions:[],hp:10,shadow:false,
    startGenes:base,endGenes:base,inventory:[]}]}]);
});

test('按真实顺位记已接受交易、空投、拾取、房间技能、改选后的投票和实际掷骰，不公示未完成选择',async t=>{
  const {start,build,act,sheet,next,host,move,vote,done,read}=await table(t,[1,4,8]);
  const {黑客:h,饮品师:d,富豪:f}=await start(['黑客','饮品师','富豪'],{interactive:true,itemStage:true});
  await build(h,'B103');await build(d,'103');await build(f,'B303');
  await host('order',{order:[f,h,d]});
  await sheet(f,'offer',{to:h,item:'金条'});await sheet(h,'accept',{from:f});
  await sheet(f,'offer',{to:d,item:'金条'});await sheet(d,'reject',{from:f});
  await sheet(h,'offer',{to:d,item:'顺位卡'});await sheet(d,'accept',{from:h});
  await next();
  await move(f,'B302','B301');await vote(f,'B7');await done(f);
  await move(d,'104','202');await sheet(d,'air',{round:1});
  await sheet(d,'discard',{item:'刀'});await sheet(d,'take',{item:'刀'});
  await sheet(d,'juice',{to:f,faces:[1,2,3]});
  await vote(d,'B7');await done(d);
  await sheet(h,'skill',{mode:'block',room:'B104'});
  await sheet(h,'skill',{mode:'201'});
  await move(h,'B102','101');await sheet(h,'gold');await sheet(h,'pick',{item:'水'});
  await vote(h,'1F');await vote(h,'B7');await done(h);
  await next();await next();
  for(const seat of [f,h,d])await act(seat,'items',noCards);
  await act(d,'items',{...noCards,juice:1,choices:[{to:h,faces:[3,4,5]}]});
  const dice=await next();
  const roll=await act(d,'roll',{id:dice.checks.dice.id});
  await next();
  const [row]=(await next()).journeys;
  assert.deepEqual(row.turns.map(p=>p.seat),[f,d,h]);
  assert.deepEqual(bySeat(row,f).actions,['交易给 '+h+' 号 · 金条','向 B7 投 1 票']);
  const owner=bySeat(row,d);
  assert.deepEqual(owner.route,['103','104','202']);
  assert.deepEqual(owner.actions.slice(0,5),['与 '+h+' 号交换顺位','领取空投 刀、刀','在 202 丢弃 刀','拾取 刀','向 B7 投 1 票']);
  assert.equal(owner.actions.length,6);
  assert.deepEqual(owner.inventory,[{item:'果汁',qty:1},{item:'刀',qty:2}]);
  assert.deepEqual(bySeat(row,f).inventory,[{item:'金条',qty:2}]);
  assert.deepEqual(bySeat(row,h).inventory,[{item:'水',qty:1}]);
  const leveled={power:3,speed:6,load:4};
  leveled[['power','speed','load'][roll.checks.dice.result-3]]++;
  assert.deepEqual(bySeat(row,h).startGenes,{power:2,speed:5,load:3});
  assert.deepEqual(bySeat(row,h).endGenes,leveled);
  assert.ok(owner.actions[5].startsWith('给 '+h+' 号使用果汁 · '+roll.checks.dice.result+' 点'));
  assert.deepEqual(bySeat(row,h).actions,['从 '+f+' 号交易获得 金条','与 '+d+' 号交换顺位','关闭 B104 的功能',
    '启动 201 · 三项基因各 +1','消耗金条检视物资','选取 水','向 B7 投 1 票']);
  for(const who of [f,d,h,null])assert.deepEqual((await read(who)).journeys,[row]);
});

test('战死前落点保留，旧局只用所属分支三段完整快照恢复，缺证、混席与未终局都不展示',async t=>{
  const {start,build,host,next,sheet,move,vote,done,current}=await table(t,[2,5]);
  const {雇佣兵:attacker,富豪:victim}=await start(['雇佣兵','富豪'],{rounds:6});
  await build(attacker,'103',8,2);await build(victim,'103',0,3);
  await host('order',{order:[victim,attacker]});await next();
  for(const seat of [victim,attacker]){
    await move(seat,'B106','B107');
    if(seat===attacker)await sheet(seat,'draw',{count:2});
    await vote(seat,'B7');await done(seat);
  }
  await next();
  const ended=await next();
  assert.equal(ended.phase,'ended');
  const turn=bySeat(ended.journeys[0],victim);
  assert.deepEqual(turn.route,['103','B106','B107']);
  assert.equal(turn.hp,0);assert.equal(turn.shadow,true);
  assert.ok(turn.actions.includes('成为暗影'));
  assert.deepEqual(turn.inventory,[]);
  assert.match(journeyView(ended,0,victim),/阵亡掉落后背包 · 空/);
  assert.equal(bySeat(ended.journeys[0],attacker).inventory.reduce((sum,c)=>sum+c.qty,0),2);
  assert.equal(bySeat(ended.journeys[0],attacker).endGenes.power,8);
  const {streams,requests,attempts,...raw}=current();
  const legacy=structuredClone(raw);
  for(const snapshot of [legacy,...legacy.undo.map(step=>step.flow)]) {
    delete snapshot.game.journeys;delete snapshot.game.journey;
    for(const p of snapshot.sheets.values())p.log=['私密文本'];
  }
  const copy=structuredClone(legacy);
  const [restored]=journey.view(legacy);
  assert.equal(restored.legacy,true);
  assert.deepEqual(restored.gas,['B7']);
  assert.deepEqual(restored.turns.map(p=>p.seat),[victim,attacker]);
  assert.deepEqual(bySeat(restored,victim).route,turn.route);
  assert.equal(bySeat(restored,victim).shadow,true);
  assert.deepEqual(bySeat(restored,attacker).inventory,bySeat(ended.journeys[0],attacker).inventory);
  assert.deepEqual(bySeat(restored,victim).startGenes,turn.startGenes);
  assert.deepEqual(bySeat(restored,victim).actions,['向 B7 投 1 票','成为暗影']);
  assert.ok(bySeat(restored,attacker).actions[0].startsWith('抽取 '));
  assert.doesNotMatch(JSON.stringify(restored),privateFields);
  assert.deepEqual(legacy,copy);
  assert.equal(journey.view({...legacy,phase:'review'}),undefined);
  for(const cut of [f=>f.phase==='review',f=>f.phase==='turn'&&!f.finished.length,
    f=>f.phase==='turn'&&f.finished.length===2]){
    const partial={...legacy,undo:legacy.undo.filter(({flow})=>!cut(flow)),redo:legacy.undo};
    assert.equal(journey.view(partial),undefined);
  }
  const end=legacy.undo.findLast(({flow})=>flow.phase==='turn').flow;
  end.sheets.values().next().value.seat=6;
  assert.equal(journey.view(legacy),undefined);
});

test('十号席位重分基因，背包按末轮金条已兑换的实际余量归并',async t=>{
  const {start,build,next,sheet,move,vote,done}=await table(t,[10]);
  await start(['富豪']);await build(10,'B303');await next();
  await move(10,'B304');await sheet(10,'effect',{power:5,speed:2,load:3});
  await vote(10,'B3');await done(10);
  assert.equal((await next()).phase,'review');
  const ended=await next();
  const [p]=ended.journeys[0].turns;
  assert.deepEqual(p.startGenes,{power:2,speed:5,load:3});
  assert.deepEqual(p.endGenes,{power:5,speed:2,load:3});
  assert.deepEqual(p.inventory,[{item:'金条',qty:2}]);
  assert.equal(p.hp,10);
  assert.ok(p.actions.includes('兑换 1 根金条'));
  assert.match(journeyView(ended,0,10),/\+3.*−3.*金条兑换后.*金条.*×2/);
  assert.equal(journeyView({...ended,phase:'review'},0,10),'');
});

test('出生战斗前记录最终确认的初始基因，保留入殓师负重增量和收取的遗物',async t=>{
  const {start,build,next}=await table(t,[1,2,10]);
  const {驯兽师:a,富豪:v,入殓师:m}=await start(['富豪','驯兽师','入殓师'],{openingBattle:true});
  await build(a,'103',9,1);await build(v,'103',0,3);await build(m,'B307');
  assert.equal((await next()).phase,'talk');
  await next();
  for(let i=0;i<3;i++)await next({force:true});
  const [row]=(await next()).journeys;
  assert.equal(bySeat(row,a).startGenes.power,10);
  assert.deepEqual(bySeat(row,v).inventory,[]);
  assert.equal(bySeat(row,m).startGenes.load,3);
  assert.equal(bySeat(row,m).endGenes.load,4);
  assert.deepEqual(bySeat(row,m).inventory,[{item:'金条',qty:1}]);
});

test('终局旧档不从后续背包倒推、只输出许可字段，十人同房十号标签宽度受限',()=>{
  const row={round:1,gas:['B1'],turns:[{seat:10,route:['103'],hp:10,shadow:false,actions:['抽取 水'],
    log:['私密文本'],recoveryCode:'私密',endGenes:{power:3,speed:2,load:5,notes:'私密'},
    inventory:[{item:'私密',qty:1}]}]};
  const room={guided:true,phase:'ended',round:2,game:{journeys:[row]},history:[{round:1}],undo:[],
    sheets:new Map([['x',{seat:10,power:8,speed:1,load:1,bag:['刀']}]])};
  const journeys=journey.view(room);
  assert.deepEqual(journeys[0].turns[0],{seat:10,route:['103'],hp:10,shadow:false,actions:['抽取 水'],
    endGenes:{power:3,speed:2,load:5}});
  const html=journeyView({...room,players:[{seat:10,name:'<img onerror=alert(1)>'}],journeys},0,10);
  assert.match(html,/仅有轮末基因.*背包未记录/);
  assert.doesNotMatch(html,/<img onerror|私密/);
  const map=journeyMap(Array.from({length:10},(_,i)=>({seat:i+1,route:['B101']})),10);
  assert.equal(map.match(/class="jm-badge/g).length,10);
  assert.match(map,/textLength="[.\d]+" lengthAdjust="spacingAndGlyphs">10<\/text>/);
});

test('人机与演示经过同一记录流程，手动局无复盘',async t=>{
  const {start,host,build,next,move,vote,done,act}=await table(t,[3]);
  await host('addBot',{seat:8});
  await start(['暗影使者','雇佣兵']);
  await build(3,'B307');await host('order',{order:[8,3]});await next();
  await host('botAct');
  await move(3,'B308');await vote(3,'B7');await done(3);
  await next();
  const [row]=(await next()).journeys;
  assert.deepEqual(row.turns.map(p=>p.seat),[8,3]);
  assert.ok(row.turns[0].route.length>=2);
  assert.ok(row.turns[0].actions.some(s=>s.includes('投 1 票')));
  await host('reset');
  await host('start',{rounds:1,durations:{talk:180,turn:60,review:90}});
  await next();await done(3);await next();
  assert.equal((await next()).journeys,undefined);
  await host('reset');await act(3,'leave');
  const demo=await host('demo',{rounds:1,guided:true});
  await next();
  for(let i=0;i<9;i++)await next({force:true});
  const turns=(await next()).journeys[0].turns;
  assert.deepEqual(turns.map(p=>p.seat),demo.order);
  for(const turn of turns){
    assert.equal(turn.route.length,2);
    assert.ok(turn.route.every(id=>ids.includes(id)));
    assert.ok(turn.actions.some(s=>s.includes('投 ')));
  }
});
