'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {board,header,phoneView}=require('../public/views.js');
const {starLog,starGuide}=require('../public/star-desk.js');
const {starBoard}=require('../public/star-board.js');
const {ITEMS}=require('../public/star-rules.js');
const {turnAlert}=require('../public/turn-alert.js');
const game=require('../server/starwar.cjs');

function fixture(){
  const players=[{id:'a',seat:1,name:'<青禾>'},{id:'b',seat:8,name:'云雀'}];
  const room={phase:'lobby',players:new Map(players.map(p=>[p.id,p])),game:{}};
  game.start(room);
  const state=me=>({code:'9800',gameId:'starwar',players,me,phase:room.phase,round:room.round,star:game.project(room,me)});
  return {room,state,act:(me,op,extra)=>game.act(room,me,{op,...extra})};
}
test('星际大屏 · 与房主使用相同星图，隐藏私有数据和房主操作',()=>{
  const {state,act}=fixture();
  const screen=()=>header(state(null),false,false)+board(state(null),false);
  const host=()=>header(state('host'),true,false)+board(state('host'),true);
  assert.equal((screen().match(/class="sb-cell/g)||[]).length,144);
  assert.match(screen(),/第 <b>1<\/b> \/ 4 轮/);
  assert.match(screen(),/&lt;青禾&gt;/);
  assert.match(host(),/starAdvance/);
  act('host','advance');act('a','bid',{amount:97});
  assert.match(screen(),/1 \/ 2/);
  assert.match(host(),/starSkip/);
  assert.doesNotMatch(screen()+host(),/97 金币|我的雷|仅自己可见/);
  act('b','bid',{amount:5});act('a','order',{order:[1,8]});
  act('a','mine',{cell:143});
  assert.match(starLog(state('a')),/普通地雷 L12/);
  assert.match(starBoard(state('a'),{own:true}),/我的雷 1/);
  assert.doesNotMatch(starBoard(state('a'))+screen()+host()+starLog(state('b')),/我的雷|普通地雷 L12|sb-own/);
  assert.doesNotMatch(screen(),/starAdvance|starSkip|data-act="(reset|publish|swCell)"/);
  assert.match(host(),/data-act="reset"/);
  assert.match(screen(),/秘密埋雷/);
  for(const {name} of Object.values(ITEMS))assert.ok(starGuide().includes(name));
});
test('投屏按实际顺序展示当前和下一位，记录保留在房主和记录页',()=>{
  const {state,act}=fixture();
  const screen=()=>board(state(null),false);
  assert.match(screen(),/sd-tv-status/);
  assert.match(screen(),/不限时/);
  assert.doesNotMatch(screen(),/sd-hint|sd-feed|sd-lines|sd-queue/);
  assert.match(board(state('host'),true),/sd-feed/);
  assert.match(starLog(state(null)),/公开动态/);
  act('host','advance');act('b','bid',{amount:11});
  assert.match(screen(),/08 号 已出价/);
  assert.doesNotMatch(screen(),/11 金币|下一位/);
  act('a','bid',{amount:17});
  assert.match(screen(),/成交 17 金币/);
  assert.doesNotMatch(screen(),/sd-queue|下一位/);
  act('a','order',{order:[8,1]});
  assert.match(screen(),/sd-on" aria-label="08 号 行动中"/);
  assert.match(screen(),/下一位<\/span>.*>01<\/b><b>&lt;青禾&gt;/);
  act('b','mine',{cell:140});
  assert.match(screen(),/08 号 已完成.*01 号 行动中/);
  assert.match(screen(),/接下来<\/span><b>埋雷后讨论/);
  act('a','mine',{cell:142});
  assert.doesNotMatch(screen(),/sd-queue|下一位|sb-own/);
  assert.match(screen(),/aria-current="step"><i>4<\/i>讨论/);
  act('host','advance');act('a','order',{order:[1,8]});
  act('a','claim',{cell:0});
  assert.match(screen(),/本次占领 1 格 · A1/);
  assert.match(screen(),/下一位<\/span>.*>08<\/b><b>云雀/);
  act('a','claim',{cell:1});
  assert.match(screen(),/本次占领 2 格 · B1/);
});
test('公开战况提供实时占领和连片，成交前隐藏暗标，成交后只披露中标金额',()=>{
  const {state,act}=fixture();
  act('host','advance');
  act('a','bid',{amount:47});
  for(const me of ['host',null,'b']){
    const log=starLog(state(me));
    assert.match(log,/已提交 1 \/ 2 · 出价保密/);
    assert.doesNotMatch(log,/47 金币|成交 0 金币/);
  }
  act('b','bid',{amount:31});
  act('a','order',{order:[1,8]});
  act('a','mine',{cell:100});
  act('b','mine',{cell:101});
  act('host','advance');
  act('a','order',{order:[1,8]});
  act('a','claim',{cell:0});
  act('a','claim',{cell:1});
  for(const me of ['host',null,'a','b']){
    const log=starLog(state(me));
    assert.match(log,/01 号 · 成交 47 金币/);
    assert.match(log,/&lt;青禾&gt;<\/strong><\/span><b>2<\/b><b>2<\/b>/);
    assert.doesNotMatch(log,/31 金币|53 金币/);
    if(me==='host'||!me)assert.doesNotMatch(log,/sl-private|仅自己可见|普通地雷 E9/);
  }
  assert.match(phoneView(state('b')),/查看全桌公开战况/);
  assert.match(starLog(state('a'),true),/id="sl-private" checked/);
  assert.doesNotMatch(starLog(state('b')),/普通地雷 E9/);
});
test('星际大屏 · 第四轮直接显示排名，手机端标注本人，结果不带旧游戏信息',()=>{
  const {room,state,act}=fixture();
  for(let i=0;i<100&&room.phase!=='ended';i++){
    const g=room.game.star;
    if(room.round===4&&g.stage==='claim')assert.doesNotMatch(board(state(null),false),/购买<\/span>/);
    act('host',['free','discuss'].includes(g.stage)?'advance':'skip');
  }
  assert.equal(room.phase,'ended');
  const phone=phoneView(state('b'));
  assert.match(phone,/sd-rank sd-mine/);
  assert.match(phone,/<details data-seat="\d+"><summary class="sd-rank sd-mine">/);
  assert.match(phone,/最大连片 \d+ 格 · 奖励 \+\d+ 格/);
  const screen=board(state(null),false);
  assert.doesNotMatch(screen,/sr-standings/);
  assert.match(screen,/占领<\/span><span>连片<\/span><span>奖励/);
  for(const html of [screen,phone]){
    assert.match(html,/最终排名/);assert.match(html,/总格/);assert.match(html,/金魔方积分/);
    assert.doesNotMatch(html,/undefined|NaN|职业|血量|星际之战操作/);
  }
});
test('星际提醒 · 轮到本人、暗标重拍、不同阶段重新排序各提醒一次',()=>{
  const {state,act}=fixture();
  const fire=turnAlert(),mine=()=>fire(state('a'),{});
  assert.equal(mine(),false);
  act('host','advance');assert.ok(mine());assert.ok(!mine());
  act('a','bid',{amount:7});assert.ok(!mine());
  act('b','bid',{amount:101});assert.ok(mine());assert.ok(!mine());
  assert.ok(!fire(state('b'),{}));
  act('a','bid',{amount:0});assert.ok(mine());
  act('a','order',{order:[1,8]});assert.ok(mine());
  act('a','mine',{cell:6});assert.ok(!mine());
});

test('星际讨论计时 · 主持台可提前结束、暂停、加时，大屏只读，暂停后保留秒数',t=>{
  t.mock.method(Date,'now',()=>50000);
  const {state}=fixture();
  const s={...state('host'),starRules:{freeSeconds:75,discussSeconds:30,initialGold:0,actionPoints:8},
    deadline:125000,remaining:null};
  const host=board(s,true),screen=board({...s,me:null},false);
  for(const view of [host,screen]){
    assert.match(view,/data-star-clock[^>]*>01:15/);
    assert.match(view,/到时自动开始竞拍/);
    assert.match(view,/每人 \+8 行动点/);
    assert.doesNotMatch(view,/已暂停|每人 \+4 行动点/);
  }
  for(const act of ['starAdvance','pause','extend'])assert.ok(host.includes('data-act="'+act+'"'));
  assert.doesNotMatch(screen,/data-act="(starAdvance|pause|extend|resume)"/);
  const guide=starGuide(s);
  assert.match(guide,/初始 0 金币，每轮获得 8 行动点/);
  assert.match(guide,/限时 01:15/);
  assert.match(guide,/限时 00:30/);
  assert.match(guide,/星图提前占满则立即结算/);
  s.star.stage='discuss';
  s.remaining=12001;
  s.deadline=null;
  const paused=board(s,true);
  assert.match(paused,/data-star-clock[^>]*>00:13/);
  assert.match(paused,/已暂停/);
  assert.match(paused,/到时自动进入占领阶段/);
  assert.match(paused,/data-act="resume"/);
  assert.match(paused,/data-act="extend"/);
  assert.match(paused,/data-act="starAdvance"/);
  assert.doesNotMatch(paused,/data-act="pause"/);
  s.remaining=0;
  assert.match(board(s,true),/data-star-clock[^>]*>00:00/);
});

test('星际讨论计时 · 旧房间默认手动推进，纯人机演示按人机速度推进',()=>{
  const {state}=fixture();
  const s=state('host');
  assert.match(starGuide(),/初始 100 金币，每轮获得 4 行动点/);
  assert.doesNotMatch(board(s,true),/data-star-clock|data-act="(pause|resume|extend)"/);
  const demo={...s,players:s.players.map(p=>({...p,bot:true})),deadline:Date.now()+30000,remaining:null};
  const view=board(demo,true);
  assert.doesNotMatch(view,/data-star-clock|data-act="(starAdvance|pause|resume|extend)"/);
  assert.match(view,/data-act="saSpeed"/);
  assert.match(starGuide(demo),/纯人机演示按主持台设置的速度自动推进/);
});

test('星际行动计时 · 五个行动阶段超时只提醒，混合局仍可代行、暂停和加时',t=>{
  t.mock.method(Date,'now',()=>10000);
  const {state}=fixture();
  const s={...state('host'),deadline:9999,remaining:null};
  s.players[1].bot=true;
  for(const stage of ['bid','order','mine','claim','shop']){
    Object.assign(s.star,{stage,current:stage==='bid'?0:1,submitted:[8],next:'mine'});
    const host=board(s,true),screen=board({...s,me:null},false);
    for(const html of [host,screen]){
      assert.match(html,/data-star-clock-status>已超时/);
      assert.match(html,/data-star-clock[^>]*>00:00/);
      assert.match(html,/超时可继续操作/);
      assert.doesNotMatch(html,/到时自动|starAdvance/);
    }
    for(const act of ['pause','extend','starSkip'])assert.ok(host.includes('data-act="'+act+'"'));
    assert.doesNotMatch(screen,/data-act="(pause|extend|starSkip)"/);
  }
  s.star.current=8;
  assert.match(board({...s,deadline:70000},true),/data-star-clock[^>]*>01:00/);
  assert.match(board({...s,deadline:null,remaining:0},true),/data-star-clock-status>已暂停/);
  assert.doesNotMatch(board({...s,deadline:null},true),/data-star-clock/);
});

test('星际规则 · 显示默认时长、各阶段计时范围和当前桌不限时选项',()=>{
  const guide=starGuide();
  assert.equal((guide.match(/限时 05:00/g)||[]).length,2);
  assert.match(guide,/竞拍控制权<small>全员共用 01:00/);
  assert.match(guide,/安排行动顺序<small>每次 01:00/);
  assert.match(guide,/秘密埋雷<small>每人 01:00/);
  assert.match(guide,/公开占领<small>每人 02:00/);
  assert.match(guide,/购买道具<small>每人 01:00/);
  assert.match(guide,/超时只提醒/);
  const custom=starGuide({starRules:{freeSeconds:0,discussSeconds:60,initialGold:90,actionPoints:7,
    bidSeconds:75,orderSeconds:45,mineSeconds:90,claimSeconds:0,shopSeconds:30}});
  assert.match(custom,/竞拍控制权<small>全员共用 01:15/);
  assert.match(custom,/公开占领<small>每人 不限时/);
  assert.match(custom,/购买道具<small>每人 00:30/);
});
