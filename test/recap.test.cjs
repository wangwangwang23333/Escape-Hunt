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
  assert.match(render(0),/房间效果已结算/);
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
    classList:{toggle:(_,value)=>screen.hidden=value,remove:()=>screen.hidden=false}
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
  assert.match(phone.shell.innerHTML,/B301 战斗/);
  phone.press('toggle');
  t.mock.timers.tick(30000);
  assert.match(phone.shell.innerHTML,/已暂停.*B301 战斗/);
  assert.doesNotMatch([...storage.values()].join(''),/B301|果汁|橘子|桂花/);
  const afterReload=screen();
  syncRecap(afterReload.root,s);
  assert.match(afterReload.shell.innerHTML,/已暂停.*B301 战斗/);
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
