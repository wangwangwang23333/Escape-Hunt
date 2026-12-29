'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const ui=import('../public/recap.js');

function sample(){
  return {
    guided:true,code:'0216',round:2,version:70,phase:'review',
    players:[{seat:1,name:'<桂花>'},{seat:2,name:'橘子'},{seat:3,name:'梨'}],
    checks:{report:['房间效果已结算','B301 战斗；1 号感染 1 层','未发生暗影吸血',
      '无火箭筒袭击','新增毒气楼层 · B3','1 号交水和粮食；2 号交粮食；3 号免交',
      '1 号使用药片；2 号使用果汁（4 点）；1 号使用肾上腺素','没有新增暗影；本局结束'],
      ranks:[{seat:1,rank:1,hp:9,score:9},{seat:2,rank:1,hp:9,score:9},{seat:3,rank:3,hp:6,score:7}]},
    get sheet(){throw Error('不应访问私人记录')},
    get private(){throw Error('不应访问私人笔记')},
    get game(){throw Error('不应访问内部库存或骰子队列')}
  };
}

test('只显示当前一步，不提前展示之后的内容。水粮、骰子和道具按公开记录汇总',async()=>{
  const {recapData,recapHTML}=await ui;
  const source=sample();
  const data=recapData(source);
  assert.deepEqual(data.frames.map(f=>f.title),['房间效果','战斗','暗影','火箭筒','毒气','水粮','道具与状态','死亡与复活']);
  const render=index=>recapHTML(data,{index,paused:false});
  assert.equal(data.start,1);
  assert.doesNotMatch(render(0),/房间效果已结算|未触发|未手术/);
  assert.match(render(0),/手术结果仅通知当事人/);
  assert.doesNotMatch(render(0),/B301|果汁|本局结束|桂花|data-act=/);
  assert.match(render(5),/交齐水粮.*01 号.*只交粮食.*02 号.*免交.*03 号/);
  assert.match(render(6),/药片.*果汁.*4 点.*肾上腺素/);
  assert.match(render(7),/没有新增暗影.*本局结束/);
  source.checks.report[5]='<img src="x">未知格式';
  const safe=recapHTML(recapData(source),{index:5,paused:true});
  assert.match(safe,/&lt;img src=&quot;x&quot;&gt;未知格式/);
  assert.doesNotMatch(safe,/<img/);
});

test('回顾只解释本步实际发生的缺粮、用药和新增暗影',async()=>{
  const {recapData,recapHTML}=await ui;
  const s=sample();
  const show=(index,line)=>{
    s.checks.report[index]=line;
    return recapHTML(recapData(s),{index,paused:false});
  };
  assert.doesNotMatch(show(5,'1 号交水和粮食；2 号免交'),/每缺/);
  assert.match(show(5,'1 号交水；2 号免交'),/每缺一项扣 1 血/);
  assert.doesNotMatch(show(6,'没有使用公开结算道具'),/药片|肾上腺素/);
  assert.doesNotMatch(show(6,'1 号使用药片'),/肾上腺素/);
  assert.match(show(6,'2 号使用肾上腺素'),/下轮速度 10，生命保底 1/);
  assert.doesNotMatch(show(7,'没有新增暗影'),/B701/);
  assert.match(show(7,'1 号成为暗影'),/下轮从 B701/);
  assert.doesNotMatch(show(7,'1 号成为暗影；本局结束'),/B701/);
  s.rounds=s.round;
  assert.match(show(6,'2 号使用肾上腺素'),/末轮使用无效/);
  assert.doesNotMatch(show(6,'2 号使用肾上腺素'),/下轮速度/);
});

test('九宫格与大屏翻页取同一组逐步生命，0 血可以获救，最终才标注新增暗影',async()=>{
  const {recapData,recapHTML}=await ui;
  const {leaderboard}=await import('../public/standings.js');
  const {report}=await import('../public/play.js');
  const s=sample();
  s.order=[3,1,2];s.rounds=2;
  s.me=s.players[0].id='me';
  s.players.forEach((p,i)=>p.score=[2,0,10][i]);
  s.checks.shadows=[2];
  s.checks.hpSteps=Array.from({length:8},(_,i)=>[
    {seat:1,hp:i<1?9:i<4?4:i<6?0:2,delta:[0,-5,0,0,-4,0,2,0][i]},
    {seat:2,hp:i<5?2:0,delta:i===5?-2:0,shadow:i===7},
    {seat:3,hp:10,delta:i===0?3:0}
  ]);
  const board=recapData(s);
  assert.equal(board.start,0);
  assert.match(board.frames[0].text,/1 人生命变化/);
  assert.doesNotMatch(board.frames[0].text,/手术|B202/);
  assert.match(leaderboard(s,false,board.frames[1]),/战斗 · 生命.*data-seat="1".*?4 血.*?−5/);
  assert.doesNotMatch(leaderboard(s,false,board.frames[5]),/avatar-shadow/);
  assert.match(leaderboard(s,true,board.frames[7]),/avatar-shadow/);
  assert.deepEqual(s.players.map(p=>p.score),[2,0,10]);
  assert.deepEqual(s.checks.shadows,[2]);
  Object.defineProperty(s,'sheet',{value:{},enumerable:false});
  s.history=[{round:1,scores:[{seat:1,score:9},{seat:2,score:2},{seat:3,score:7}]}];
  const phone=recapData(s,true);
  const page=index=>recapHTML(phone,{index,paused:true});
  assert.match(page(1),/hp-seat mid mine.*01 号 4 血 −5/);
  assert.match(page(5),/01 号 0 血.*02 号 0 血/);
  assert.doesNotMatch(page(5),/hp-seat ghost|存活者每根金条/);
  assert.match(page(7),/积分按名次.*01 号 2 血.*02 号 0 血 暗影/);
  assert.match(page(8),/本轮累计变化.*01 号 2 血 −7/);
  assert.doesNotMatch(page(7),/本轮累计变化/);
  assert.equal((report(s.checks.report,null,s.checks.hpSteps).match(/class="hp-record"/g)||[]).length,8);
  delete s.checks.hpSteps[1];
  assert.doesNotMatch(recapHTML(recapData(s,true),{index:1}),/hp-seat/);
});

test('回顾最后一页只留一个总览入口，分段结算写清汇总截止步骤',async()=>{
  const {recapData,recapHTML}=await ui;
  const s=sample();
  s.phase='playback';s.playback={from:0,to:5};
  s.me=s.players[0].id='self';
  Object.defineProperty(s,'sheet',{value:{},enumerable:false});
  s.checks.hpSteps=Array.from({length:5},()=>s.players.map(p=>({seat:p.seat,hp:8,delta:0})));
  s.history=[{round:1,scores:s.players.map(p=>({seat:p.seat,score:10}))}];
  const data=recapData(s,true);
  const show=index=>recapHTML(data,{index,paused:true});
  assert.match(show(2),/无人被吸血/);
  assert.match(show(3),/无人发射.*data-recap="next"/);
  assert.doesNotMatch(show(4),/data-recap="next"/);
  assert.match(show(4),/data-recap="all"/);
  assert.match(show(5),/截至第 5 步.*本轮累计变化.*01 号 8 血 −2/);
  assert.doesNotMatch(show(5),/本步结算后生命|本轮结算后/);
});

test('按名次倒序揭晓，并列玩家同屏，沿用服务端分数、不读取额外字段',async()=>{
  const {recapData,recapHTML}=await ui;
  const s=sample();
  s.phase='ended';
  s.players[0].job='不公开职业';
  s.checks.ranks[0].detail='不公开项目';
  const data=recapData(s);
  assert.deepEqual(data.frames.map(f=>f.rank),[3,1]);
  assert.doesNotMatch(JSON.stringify(data),/不公开/);
  const first=recapHTML(data,{index:0});
  assert.match(first,/第 3 名.*梨.*6 血.*7 分/);
  assert.doesNotMatch(first,/桂花|橘子/);
  const last=recapHTML(data,{index:1});
  assert.match(last,/并列第 1 名.*&lt;桂花&gt;.*9 分.*橘子/);
  assert.doesNotMatch(last,/<桂花>|梨/);
  assert.equal(s.checks.ranks[0].seat,1);
});

test('中途公示只展示已落定条目，手动局与残缺记录保留默认视图',async()=>{
  const {recapData,recapHTML}=await ui;
  const s=sample();
  for(const phase of ['rations','items','dice']){
    s.phase=phase;
    const count=phase==='rations'?5:6;
    s.checks.report=sample().checks.report.slice(0,count);
    const prior=recapData(s);
    assert.equal(prior.frames.length,count);
    assert.match(recapHTML(prior),/房间效果.*战斗.*暗影.*火箭筒.*毒气/);
    assert.doesNotMatch(recapHTML(prior),/药片|果汁|本局结束|data-act/);
  }
  for(const phase of ['review','lobby','turn','talk']){
    s.phase=phase;
    assert.equal(recapData(s),null);
  }
  s.phase='ended';
  s.guided=false;
  assert.equal(recapData(s),null);
  assert.equal(recapData(null),null);
});

test('逐条自动播放，手动翻页停留，最终回到原始列表并可重播',async()=>{
  const {moveRecap}=await ui;
  let at={index:0,paused:false};
  const go=action=>(at=moveRecap(8,at,action));
  assert.deepEqual(go('next'),{index:1,paused:true});
  assert.deepEqual(go('auto'),{index:1,paused:true});
  assert.deepEqual(go('prev'),{index:0,paused:true});
  go('toggle');
  for(let i=1;i<=8;i++)assert.deepEqual(go('auto'),{index:i,paused:i===8});
  assert.equal(go('auto').index,8);
  assert.deepEqual(go('prev'),{index:7,paused:true});
  assert.deepEqual(go('all'),{index:8,paused:true});
  assert.deepEqual(go('replay'),{index:0,paused:false});
});

// Only simulate the mount point, actual list and button delegation. Timers are
// virtual, and this test never opens a server or uses a real browser profile.
function screen(){
  const screen={hidden:false,personalMoved:false};
  const list={
    parentElement:{querySelector:()=>({before:target=>{screen.personalMoved=target===list}})},
    before:child=>{screen.shell=child},
    append:child=>{screen.shell=child},
    classList:{contains:()=>false,toggle:(_,value)=>screen.hidden=value,remove:()=>screen.hidden=false}
  };
  const ownerDocument={createElement:()=>({
    contains:()=>false,setAttribute(){},remove(){screen.shell=null},
    addEventListener(event,fn){this[event]=fn}
  })};
  screen.root={ownerDocument,querySelector:()=>list};
  screen.press=recap=>screen.shell.click({target:{closest:()=>({dataset:{recap}})}});
  return screen;
}
function inMemory(t){
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1});
  const storage=new Map();
  const prior=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    getItem:key=>storage.get(key)??null,
    setItem:(key,val)=>storage.set(key,val),
    removeItem:key=>storage.delete(key)
  }});
  t.after(()=>prior?Object.defineProperty(globalThis,'sessionStorage',prior):delete globalThis.sessionStorage);
  return storage;
}
test('重绘保留剩余时间，暂停刷新不跳步，查看全部还原原列表，房主回溯时停止旧计时器',async t=>{
  const {syncRecap}=await ui;
  const storage=inMemory(t),s=sample(),phone=screen();
  syncRecap(phone.root,s);
  assert.ok(phone.hidden&&phone.personalMoved);
  t.mock.timers.tick(2000);
  s.version++;
  syncRecap(phone.root,s);
  t.mock.timers.tick(2000);
  assert.match(phone.shell.innerHTML,/rc-tile duel" data-room="B301"/);
  phone.press('toggle');
  t.mock.timers.tick(30000);
  assert.match(phone.shell.innerHTML,/已暂停.*rc-tile duel" data-room="B301"/);
  assert.doesNotMatch([...storage.values()].join(''),/B301|果汁|橘子|桂花/);
  const afterReload=screen();
  syncRecap(afterReload.root,s);
  assert.match(afterReload.shell.innerHTML,/已暂停.*rc-tile duel" data-room="B301"/);
  afterReload.press('all');
  assert.equal(afterReload.hidden,false);
  assert.match(afterReload.shell.innerHTML,/重播/);
  afterReload.press('replay');
  assert.equal(afterReload.hidden,true);
  s.phase='turn';
  syncRecap(afterReload.root,s);
  t.mock.timers.tick(30000);
  assert.equal(afterReload.hidden,false);
  assert.equal(afterReload.shell,null);
  assert.equal(storage.size,0);
});

test('公示逐帧通知，跳步只通知落点，重绘、刷新、暂停继续和排行榜不重播',async t=>{
  const {syncRecap}=await ui;
  inMemory(t);
  const wall=screen(),s=sample(),seen=[];
  let signal;
  s.phase='playback';
  s.playback={from:0,to:5};
  s.checks.report[3]='火箭筒袭击 · B204';
  const show=view=>syncRecap(view.root,s,false,null,(index,frame,at)=>{
    assert.equal(frame.text,s.checks.report[index]);
    signal=at.signal;
    seen.push([index,at.action,at.paused]);
  });
  show(wall);
  show(wall);
  assert(!signal.aborted);
  wall.press('toggle');
  assert(signal.aborted);
  wall.press('toggle');
  t.mock.timers.tick(8000);
  assert.deepEqual(seen,[[1,'enter',false],[2,'auto',false]]);
  const previous=signal;
  wall.press('step-4');
  assert(previous.aborted);
  wall.press('step-4');
  wall.press('prev');
  show(wall);
  const reload=screen();
  show(reload);
  syncRecap(wall.root,null);
  reload.press('next');
  reload.press('all');
  assert(signal.aborted);
  reload.press('replay');
  assert(!signal.aborted);
  s.autoAdvance=true;
  s.remaining=3000;
  show(reload);
  assert(signal.aborted);
  s.remaining=null;
  show(reload);
  s.phase='rations';
  show(reload);
  s.phase='ended';
  show(reload);
  t.mock.timers.tick(30000);
  assert.deepEqual(seen.slice(2),[[4,'step-4',true],[3,'prev',true],[4,'next',true],[1,'replay',false]]);
});

test('终局自动揭晓并还原完整排行榜，阶段变化清理旧画面',async t=>{
  const {syncRecap}=await ui;
  inMemory(t);
  const wall=screen(),s=sample();
  syncRecap(wall.root,s);
  s.phase='ended';
  syncRecap(wall.root,s);
  assert.match(wall.shell.innerHTML,/第 3 名/);
  t.mock.timers.tick(3700);
  assert.match(wall.shell.innerHTML,/并列第 1 名/);
  t.mock.timers.tick(4500);
  assert.match(wall.shell.innerHTML,/完整排名/);
  assert.equal(wall.hidden,false);
  syncRecap(wall.root,null);
  assert.equal(wall.shell,null);
});

test('公开地图只标本步事件。手机标记死亡前房间，不泄露个人手术、战损、装备和其他步骤',async()=>{
  const {recapData,recapHTML}=await ui;
  const s=sample();
  s.checks.report[0]='房间效果无公开项目';
  s.checks.report[1]='104 战斗；B102 战斗；B302 乱斗；1 号感染 1 层';
  s.checks.hazards=['B3','B4','B5'];
  s.me='me';
  s.players[0].id='me';
  const mine={round:2,location:'B202',room:'手术回复 2 血，免战',combat:'手术免战',gas:'防毒面具挡住毒气'};
  Object.defineProperty(s,'sheet',{value:{location:'B701',plan:{recap:mine}}});
  const screen=recapData(s),phone=recapData(s,true);
  const render=(data,index)=>recapHTML(data,{index,paused:true});
  assert.equal(screen.start,1);
  assert.equal(phone.start,0);
  assert.doesNotMatch(JSON.stringify(screen),/免战|手术回复|防毒面具/);
  assert.match(render(phone,0),/B202 手术室 · 手术回复 2 血，免战/);
  const fight=render(screen,1);
  assert.equal((fight.match(/class="rc-tile/g)||[]).length,42);
  assert.match(fight,/rc-tile duel" data-room="B102"/);
  assert.match(fight,/rc-tile melee" data-room="B302"/);
  assert.match(fight,/1 号感染 1 层/);
  assert.doesNotMatch(fight,/rc-mine|rc-here|rc-tile (fresh|prior)|新增毒气/);
  assert.match(render(phone,1),/rc-tile mine" data-room="B202".*我在 B202 手术室.*手术免战/);
  assert.doesNotMatch(render(phone,1),/防毒面具/);
  assert.match(render(phone,4),/rc-tile fresh" data-room="B302".*rc-tile prior" data-room="B501".*防毒面具/);
  assert.doesNotMatch(render(screen,4),/rc-mine|rc-here|面具|rc-tile (duel|melee)/);
  mine.round--;
  assert.doesNotMatch(render(recapData(s,true),1),/rc-here|手术免战/);
});

test('手机地图、逐步移动与毒气回放同步解毒，公开地图与他人视角仍标整层',async()=>{
  const {recapData,recapHTML}=await ui;
  const {atlas,miniMap,moveForm}=await import('../public/atlas.js');
  const s=sample();
  s.me=s.players[0].id='seat';
  s.checks.hazards=['B1','B3'];
  const sheet={location:'B102',maxSteps:3,travel:{},plan:{},clearedGas:['B101']};
  Object.defineProperty(s,'sheet',{value:sheet,enumerable:false});
  const affected=/sm-node [^"]*gas[^"]*" data-room="B101"/;
  const cleared=/sm-node [^"]*cleared[^"]*" data-room="B101"/;
  for(const view of [atlas(s),atlas(s,'B1'),moveForm(s)]){
    assert.match(view,cleared);
    assert.doesNotMatch(view,affected);
    assert.match(view,/sm-node [^"]*gas[^"]*" data-room="B102"/);
  }
  assert.match(moveForm(s),/data-dest="B101"><b>B101<\/b><span>控制室 · 已解毒/);
  const observer=me=>atlas({me,checks:s.checks,sheet});
  for(const view of [miniMap(s),observer('host'),observer('screen')]){
    assert.match(view,affected);
    assert.doesNotMatch(view,/已解毒|clearedGas/);
  }
  const frame=phone=>recapHTML(recapData(s,phone),{index:4,paused:true});
  assert.match(frame(true),/rc-tile" data-room="B101"/);
  assert.match(frame(false),/rc-tile prior" data-room="B101"/);
  sheet.clearedGas=[];
  assert.match(frame(true),/rc-tile prior" data-room="B101"/);
  assert.match(moveForm(s),/data-dest="B101" class="am-risk"/);
});

test('毒区沿用旧层，大仓库须两层皆有毒。无新增、并列、旧存档与无效战报均不猜测伤害',async()=>{
  const {recapData,recapHTML}=await ui;
  const s=sample();
  s.checks.report[4]='没有新增毒气楼层';
  s.checks.hazards=['B5'];
  s.me=s.players[0].id='seat';
  Object.defineProperty(s,'sheet',{value:{location:'B701',shadow:true,plan:{path:['B501']}}});
  const render=i=>recapHTML(recapData(s,true),{index:i,paused:true});
  assert.match(render(4),/rc-tile mine" data-room="B501".*rc-tile prior" data-room="B502"/);
  assert.doesNotMatch(render(4),/毒气扣|未扣血/);
  s.checks.report[4]='新增毒气楼层 · B4、2F';
  assert.match(render(4),/rc-tile fresh mine" data-room="B501"/);
  s.checks.report[1]='B302 战斗；B999 乱斗；<img src=q>';
  assert.match(render(1),/&lt;img/);
  assert.doesNotMatch(render(1),/<img|data-room="B999"/);
  s.checks.report[4]='新增毒气楼层 · B4、<img>';
  assert.doesNotMatch(render(4),/<img|rc-plan/);
});

test('没有公开房间效果时跳过占位页，允许点步骤暂停并复看，水粮分段仍从水粮开始',async t=>{
  const {recapData,syncRecap}=await ui;
  inMemory(t);
  const wall=screen(),s=sample();
  s.phase='playback';
  s.playback={from:0,to:5};
  syncRecap(wall.root,s);
  assert.match(wall.shell.innerHTML,/rc-fights/);
  wall.press('step-4');
  assert.match(wall.shell.innerHTML,/已暂停.*rc-fumes/);
  wall.press('all');
  wall.press('replay');
  assert.match(wall.shell.innerHTML,/自动播放.*rc-fights/);
  s.playback={from:5,to:6};
  assert.equal(recapData(s).start,5);
});
