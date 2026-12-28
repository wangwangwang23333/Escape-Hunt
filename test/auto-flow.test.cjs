'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {createRooms}=require('../server/rooms.cjs');
const {createStorage}=require('../server/persistence.cjs');

const durations={opening:60,talk:30,turn:30,review:30};
const noItems={pills:0,adrenaline:false,juice:0,choices:[]};
const noRations={water:false,food:false};
const jobs=['暗影使者','雇佣兵'];

// Drive the room through the same requests as a host and separate phones.
// No host tab is running. Only the server clock can advance these games.
async function table(t,{players=2,disk=false}={}){
  t.mock.timers.enable({apis:['Date','setTimeout','setInterval'],now:1740000000000});
  const dir=disk?mkdtempSync(join(tmpdir(),'auto-flow-')):null;
  const tokens=new Map();
  let rooms,storage,path='/api/rooms';
  function open(){
    storage=disk?createStorage(dir):null;
    rooms=createRooms({storage});
  }
  function close(){rooms.close();storage?.close()}
  open();
  t.after(()=>{close();if(dir)rmSync(dir,{recursive:true,force:true})});
  const request=(id,suffix='',body,status=200)=>{
    const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
    req.method=body?'POST':'GET';
    req.headers=tokens.has(id)?{authorization:'Bearer '+tokens.get(id)}:{};
    return new Promise((resolve,reject)=>{
      const res={
        writeHead(code){this.status=code},
        end(bytes){
          try{
            const result=JSON.parse(bytes);
            assert.equal(this.status,status,result.error||body?.type||suffix);
            resolve(result);
          }catch(e){reject(e)}
        }
      };
      assert.ok(rooms.handle(req,res,new URL(path+suffix,'http://local')));
    });
  };
  const room=await request(null,'',{});
  path+='/'+room.code;
  tokens.set('host',room.token);
  for(let n=1;n<=players;n++){
    const player=await request(null,'/join',{seat:n,name:'玩家'+n});
    tokens.set(n,player.token);
  }
  const read=who=>request(who);
  const act=async(who,type,data={},status)=>{
    const {version,round,phase,current}=await read(who);
    return (await request(who,'/action',{type,round,phase,current,expectedVersion:version,...data},status)).state;
  };
  const host=(type,data,status)=>act('host',type,data,status);
  const sheet=(who,op,data)=>act(who,'sheet',{op,...data});
  const tick=ms=>{for(;ms>0;ms-=100)t.mock.timers.tick(Math.min(ms,100))};
  async function waitFor(phase,check=()=>true){
    let s;
    for(let i=0;i<90;i++){
      s=await read();
      if(s.phase===phase&&check(s))return s;
      tick(1000);
    }
    assert.fail('等待 '+phase+' 超时，第 '+s.round+' 轮，当前 '+s.phase+'，座位 '+s.current+'，'+s.checks?.warning);
  }
  async function unchanged(ms=100000){
    const before=await read();
    tick(ms);
    assert.equal((await read()).version,before.version,'不应自动代操作或推进 '+before.phase);
  }
  const start=(options={},status)=>host('start',{rounds:2,guided:true,interactive:true,openingBattle:true,
    initiative:true,itemStage:true,jobs:jobs.slice(0,players),durations,...options},status);
  const build=n=>sheet(n,'build',{location:n===1?'103':'B103',power:3,speed:3,load:4});
  const draw=n=>act(n,'initiative',{back:n-1});
  const deal=async()=>{
    await waitFor('talk',s=>s.initiative?.pending);
    for(let n=1;n<=players;n++)await draw(n);
  };
  async function move(n){
    const {round}=await read(n);
    const dest=round===1?['104','B104']:['103','B103'];
    await sheet(n,'move',{path:[dest[n-1]]});
    await sheet(n,'vote',{level:round===1?'B7':'B6'});
    return act(n,'done');
  }
  return {read,act,host,sheet,start,build,draw,deal,move,tick,waitFor,unchanged,restart(){close();open()}};
}

test('自动推进等齐开局、抽卡、逐人行动和结算选择，二轮结算各记一次',async t=>{
  const {act,start,build,draw,deal,move,waitFor,unchanged,read}=await table(t);
  await start({autoAdvance:true,skipDiscussion:true});
  await build(1);
  await unchanged();
  await build(2);
  await waitFor('talk',s=>s.initiative?.pending);
  await draw(1);
  await unchanged();
  await draw(2);
  for(const round of [1,2]){
    const turn=await waitFor('turn');
    assert.equal(turn.round,round);
    assert.deepEqual(turn.finished,[]);
    await unchanged();
    const [a,b]=turn.order;
    await move(a);
    assert.equal((await read()).current,b);
    await unchanged();
    await move(b);
    const segment=await waitFor('playback');
    assert.equal(segment.playback.next,round===1?'items':'rations');
    assert.equal(segment.checks.report.length,round===1?6:5);
    if(round===2){
      await waitFor('rations');
      await act(1,'ration',noRations);
      await unchanged();
      await act(2,'ration',noRations);
    }
    const items=await waitFor('items');
    assert.deepEqual(items.checks.items.confirmed,[]);
    await act(2,'items',noItems);
    await unchanged();
    await act(1,'items',noItems);
    const review=await waitFor('review');
    assert.equal(review.checks.report.length,8);
    assert.equal(review.history.length,round-1);
    if(round===1)await deal();
  }
  const end=await waitFor('ended');
  assert.deepEqual(end.history.map(r=>r.round),[1,2]);
  assert.equal((await read(1)).sheet.hp,8);
  assert.equal((await read(2)).sheet.hp,8);
  await unchanged();
});

test('仅跳过讨论时，仍由房主结算出生战斗和本轮行动',async t=>{
  const {start,build,host,deal,move,waitFor,unchanged}=await table(t);
  await start({skipDiscussion:true});
  await build(1);await build(2);
  await unchanged();
  await host('advance');
  await deal();
  const {order}=await waitFor('turn');
  for(const n of order)await move(n);
  await unchanged();
  assert.equal((await host('advance',{showSteps:true})).phase,'playback');
  await unchanged();
});

test('保留讨论时，允许所有真人提前确认，撤回后继续等待',async t=>{
  const {start,build,deal,act,host,unchanged,waitFor,read}=await table(t);
  await start({autoAdvance:true});
  await build(1);await build(2);
  await deal();
  const {version,deadline}=await read();
  await host('discussion',{ready:true},403);
  await act(1,'discussion',{ready:true,expectedVersion:version});
  await unchanged(4000);
  await act(2,'discussion',{ready:true,expectedVersion:version});
  await act(1,'discussion',{ready:false,expectedVersion:version},409);
  await act(1,'discussion',{ready:false});
  await unchanged(4000);
  assert.deepEqual((await read()).discussion,{confirmed:[2],total:2});
  await act(1,'discussion',{ready:true});
  await waitFor('turn');
  assert.ok(Date.now()<deadline,'提前确认不应等满整段讨论');
  const undo=await host('undo');
  assert.equal(undo.phase,'talk');
  await act(1,'discussion',{ready:false,expectedVersion:undo.version-1},409);
  await unchanged();
});

test('定时讨论遵守加时和暂停，讨论到时自动开始，单人行动到时不代提交',async t=>{
  const {start,build,deal,host,tick,read,unchanged}=await table(t);
  await start({autoAdvance:true});
  await build(1);await build(2);
  await deal();
  tick(20000);
  await host('extend');
  await unchanged(20000);
  const paused=await host('pause');
  assert.equal(paused.remaining,20000);
  await unchanged();
  await host('resume');
  tick(19000);
  assert.equal((await read()).phase,'talk');
  tick(1000);
  const turn=await read();
  assert.equal(turn.phase,'turn');
  assert.deepEqual(turn.finished,[]);
  await unchanged();
});

test('暂停、回退、重启都拦住旧定时任务，恢复后只结算一次',async t=>{
  const {start,build,deal,move,host,read,waitFor,unchanged,restart}=await table(t,{players:1,disk:true});
  await start({autoAdvance:true,skipDiscussion:true});
  await build(1);
  await host('pause');
  await unchanged();
  assert.ok((await read()).checks.openingPending);
  await host('resume');
  await deal();
  await waitFor('turn');
  await move(1);
  const segment=await waitFor('playback');
  assert.equal(segment.playback.next,'items');
  const previous=await host('undo');
  assert.equal(previous.phase,'turn');
  assert.deepEqual(previous.finished,[1]);
  await unchanged();
  const restored=await host('redo');
  assert.equal(restored.phase,'playback');
  await unchanged();
  const running=await host('resume');
  assert.ok(running.deadline>Date.now());
  restart();
  const loaded=await read();
  assert.equal(loaded.phase,'playback');
  assert.equal(loaded.remaining,running.deadline-Date.now());
  await unchanged();
  await host('resume');
  const opened=await waitFor('items');
  assert.deepEqual(opened.checks.report,segment.checks.report);
  assert.deepEqual(opened.checks.hpSteps,segment.checks.hpSteps);
});

test('真人果汁等待本人投骰，揭晓后自动完成结算',async t=>{
  const {start,build,deal,move,act,waitFor,unchanged}=await table(t,{players:1});
  await start({autoAdvance:true,skipDiscussion:true,rounds:1,jobs:['饮品师']});
  await build(1);await deal();await waitFor('turn');await move(1);
  await waitFor('items');
  await act(1,'items',{...noItems,juice:1,choices:[{to:1,faces:[3,4,5]}]});
  const dice=await waitFor('dice');
  assert.equal(dice.checks.dice.result,null);
  await unchanged();
  await act(1,'roll',{id:dice.checks.dice.id});
  const end=await waitFor('ended');
  assert.equal(end.history.length,1);
  assert.equal(end.history[0].report.length,8);
});

test('无房主在线时，人机也能行动并提交，真人仍需亲自确认',async t=>{
  const {host,start,build,deal,move,act,waitFor,unchanged}=await table(t,{players:1});
  await host('addBot',{seat:2});
  await start({autoAdvance:true,skipDiscussion:true,rounds:1,jobs});
  await build(1);await deal();
  await waitFor('turn',s=>s.current===1);
  await unchanged();
  await move(1);
  const items=await waitFor('items');
  assert.deepEqual(items.checks.items.confirmed,[2]);
  await unchanged();
  await act(1,'items',noItems);
  assert.equal((await waitFor('ended')).history.length,1);
});

test('旧房间默认手动确认，讨论到时仍等待房主',async t=>{
  const {start,build,deal,host,unchanged,read}=await table(t);
  await start();
  await build(1);await build(2);
  await unchanged();
  await host('advance');
  await deal();
  await unchanged();
  const s=await read();
  assert.equal(s.phase,'talk');
  assert.equal(s.initiative.pending,false);
  assert.equal((await host('advance')).phase,'turn');
});

test('流程设置独立保存，拒绝非布尔开关和畸形开局参数',async t=>{
  const {host,read,start}=await table(t);
  const prefs={guided:true,rounds:2,jobs,showJobs:false,...durations,autoAdvance:true,skipDiscussion:false};
  const settings=(data,status)=>host('settings',{capacity:9,prefs:{...prefs,...data}},status);
  await settings({});
  for(const option of ['autoAdvance','skipDiscussion']){
    await settings({[option]:'false'},400);
    await start({[option]:1},400);
  }
  const state=await read('host');
  assert.equal(state.phase,'lobby');
  assert.equal(state.prefs.autoAdvance,true);
  assert.equal(state.prefs.skipDiscussion,false);
  assert.equal((await read()).prefs,undefined);
  assert.equal((await start()).autoAdvance,true);
  await host('reset');
  const manual=await start({autoAdvance:false,skipDiscussion:true});
  assert.ok(!manual.autoAdvance);
  assert.equal(manual.skipDiscussion,true);
});

async function pendingGift(t){
  const game=await table(t);
  const {start,deal,sheet,read,act,waitFor,unchanged}=game;
  await start({autoAdvance:true,skipDiscussion:true,jobs:['慈善家','富豪']});
  const donor=(await read(1)).sheet.job==='慈善家'?1:2,receiver=3-donor;
  await sheet(donor,'build',{location:'103',power:3,speed:3,load:4});
  await sheet(receiver,'build',{location:'B103',power:5,speed:3,load:2});
  assert.equal((await read(receiver)).sheet.over,true);
  await unchanged();
  await sheet(receiver,'discard',{item:'金条'});
  await deal();
  const {order}=await waitFor('turn');
  for(const seat of order){
    await sheet(seat,'move',{path:seat===donor?['104','202']:['B104']});
    if(seat===donor)await sheet(donor,'air',{round:1});
    await sheet(seat,'vote',{level:'B7'});
    await act(seat,'done');
  }
  await unchanged();
  assert.equal((await read(donor)).giftDecision,true);
  for(const who of [undefined,'host',receiver]){
    const state=await read(who);
    assert.equal(state.giftDecision,undefined);
    assert.doesNotMatch(JSON.stringify(state),/慈善家|passGift/);
  }
  return {...game,donor,receiver};
}

test('自动模式不绕过开局超重、赠礼选基因或下一轮的强制弃牌',async t=>{
  const {sheet,donor,receiver,unchanged,read,waitFor,act,deal}=await pendingGift(t);
  await sheet(donor,'skill',{to:receiver,item:'刀'});
  await unchanged();
  assert.equal((await read(receiver)).sheet.gift.item,'刀');
  await sheet(receiver,'donate',{stat:'power'});
  await waitFor('items');
  await act(1,'items',noItems);
  await act(2,'items',noItems);
  await deal();
  assert.equal((await read(receiver)).sheet.over,true);
  await unchanged();
  await sheet(receiver,'discard',{item:'刀'});
  assert.equal((await waitFor('turn')).round,2);
});

test('仅慈善家本人可放弃结算前赠送，操作后自动结算且不转移物品',async t=>{
  const {act,donor,receiver,unchanged,read,waitFor}=await pendingGift(t);
  await act('host','sheet',{op:'passGift'},403);
  await act(receiver,'sheet',{op:'passGift'},409);
  await unchanged();
  const passed=await act(donor,'sheet',{op:'passGift'});
  assert.equal(passed.giftDecision,undefined);
  await waitFor('items');
  assert.deepEqual((await read(donor)).sheet.bag,['刀','刀']);
  assert.deepEqual((await read(receiver)).sheet.bag,['金条','金条']);
});

test('跳过讨论保留意见领袖排顺位的机会，按确认后的顺序行动',async t=>{
  const {start,build,deal,sheet,read,waitFor,unchanged,act}=await table(t);
  await start({autoAdvance:true,skipDiscussion:true,jobs:['意见领袖','雇佣兵']});
  await build(1);await build(2);await deal();
  const leader=(await read(1)).sheet.job==='意见领袖'?1:2;
  await unchanged();
  await act(1,'sheet',{op:'offer',to:2,item:'顺位卡'},409);
  await act(1,'discussion',{ready:true},409);
  const reversed=[...(await read()).order].reverse();
  await sheet(leader,'order',{order:reversed});
  const next=await waitFor('turn');
  assert.deepEqual(next.order,reversed);
  assert.equal(next.current,reversed[0]);
});

test('仅传自动开关仍保留每次手机确认，暂停时手动推进一步不会恢复自动计时',async t=>{
  const {host,read,build,draw,move,waitFor,unchanged,act}=await table(t,{players:1});
  const s=await host('start',{guided:true,autoAdvance:true,skipDiscussion:true,rounds:1,jobs:[jobs[0]]});
  assert.ok(s.checks.openingPending&&s.checks.itemStage&&s.checks.interactive);
  await host('pause');
  await build(1);
  const drawPhase=await host('advance');
  assert.ok(drawPhase.initiative.pending);
  assert.equal(drawPhase.deadline,null);
  const prep=await draw(1);
  assert.ok(prep.remaining>0);
  assert.equal(prep.deadline,null);
  await unchanged();
  await host('resume');
  await waitFor('turn');
  await move(1);
  await waitFor('playback');
  await host('pause');
  const items=await host('advance');
  assert.equal(items.phase,'items');
  assert.ok(items.remaining>0);
  await act(1,'items',noItems);
  await unchanged();
  assert.equal((await read()).phase,'items');
  await host('resume');
  await waitFor('ended');
});

test('保留讨论时手机可结束和撤回，大屏显示进度，只有房主有推进和暂停按钮',async t=>{
  const {phoneView,board}=require('../public/views.js');
  const {start,build,deal,act,read,host}=await table(t);
  await start({autoAdvance:true});
  await build(1);await build(2);await deal();
  const first=phoneView(await read(1));
  assert.match(first,/结束讨论 · 0\/2/);
  assert.match(first,/交易道具或顺位卡/);
  await act(1,'discussion',{ready:true});
  assert.match(phoneView(await read(1)),/撤回 · 1\/2/);
  assert.match(phoneView(await read(2)),/结束讨论 · 1\/2/);
  const screen=board(await read(),false);
  assert.match(screen,/已结束 1 \/ 2/);
  assert.doesNotMatch(screen,/data-act="(discussion|advance|pause|resume)"/);
  assert.match(board(await read('host'),true),/data-act="pause"/);
  assert.match(board(await host('pause'),true),/data-act="resume"/);
});

test('跳过讨论时各端不显示讨论倒计时或交易入口，仍提示排顺位、加点和赠礼',async t=>{
  const {phoneView,board}=require('../public/views.js');
  const {actionBar}=require('../public/player-turn.js');
  const {stageTrack}=require('../public/sound.js');
  const {start,build,read,draw,waitFor}=await table(t);
  await start({autoAdvance:true,skipDiscussion:true,jobs:['意见领袖','雇佣兵']});
  await build(1);await build(2);
  const pending=await waitFor('talk',s=>s.initiative?.pending);
  assert.match(phoneView(await read(1)),/data-act="drawSeat"/);
  await draw(1);await draw(2);
  assert.equal(stageTrack(await read(),pending),undefined);
  const leader=await read((await read(1)).sheet.job==='意见领袖'?1:2);
  for(const html of [board(await read(),false),board(await read('host'),true),phoneView(leader)]){
    assert.match(html,/行动准备/);
    assert.doesNotMatch(html,/data-time\b|data-act="(trade|extend|discussion)"|自由讨论/);
  }
  assert.match(actionBar(leader),/决定本轮顺位/);
  assert.match(actionBar({...leader,sheet:{...leader.sheet,points:1}}),/分配 1 点奖励/);
  const donor={...leader,phase:'turn',current:2,finished:[1,2],giftDecision:true};
  assert.match(actionBar(donor),/本轮不送.*赠送道具/);
  assert.equal(actionBar({...donor,me:'screen'}),'');
});
