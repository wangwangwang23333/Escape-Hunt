'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {starPhone,phoneAction,starBag}=require('../public/star-phone.js');
const {header,phoneView}=require('../public/views.js');
const {starLog}=require('../public/star-desk.js');
const engine=require('../server/starwar.cjs');

// Drive only rendered, enabled controls, and project the real engine after each tap.
// An empty send is a local redraw and must not submit the player's draft.
let roomNo=1234;
function table(seats=[2],stage='free'){
  const players=seats.map(seat=>({seat,id:'p'+seat,name:seat===9?'<img>':'玩家'+seat}));
  const room={code:String(++roomNo),players:new Map(players.map(p=>[p.id,p])),phase:'lobby',game:{}};
  engine.start(room);
  const g=room.game.star,me=players[0].id;
  if(stage!=='free')Object.assign(g,{stage,current:stage==='bid'?0:seats[0],order:seats.slice()});
  if(stage==='order')Object.assign(g,{controller:seats[0],next:'mine',order:[]});
  const cells={};
  const state=()=>{
    const star=engine.project(room,me);
    star.self.notebook={cells};
    return {gameId:'starwar',code:room.code,me,players,round:room.round,phase:room.phase,star};
  };
  const html=()=>starPhone(state());
  const run=(id,op,data)=>engine.act(room,id,{op,...data});
  const press=(name,id='')=>phoneAction(state(),{act:'sw'+name,id:String(id)},(op,fields)=>{if(op)run(me,op,fields)},assert.fail);
  async function tap(name,id=''){
    const tag=html().match(new RegExp('<button[^>]*data-act="sw'+name+'"[^>]*data-id="'+id+'"[^>]*>'));
    assert.ok(tag&&!tag[0].includes(' disabled'),name+' '+id+' 应可用');
    await press(name,id);
  }
  return {room,g,p:g.people[seats[0]],tap,press,html,run,cells,state};
}

test('星战手机 · 行动页只显示本阶段资源，战况和背包各留一个入口',()=>{
  for(const stage of ['free','bid','order','mine','discuss','claim','shop']){
    const {state,p,g}=table([2,9],stage);
    if(stage==='discuss')g.current=0;
    p.gold=123;p.ap=7;p.bag.robot=1;
    g.log.push('测试动态');
    const s=state(),ui=header(s,false,true)+phoneView(s);
    assert.equal(ui.includes('123 金币'),['free','bid','shop'].includes(stage));
    assert.equal(ui.includes('7 行动点'),['discuss','claim'].includes(stage));
    assert.equal(ui.match(/data-act="starLog"/g)?.length,1);
    assert.equal(ui.match(/data-act="starBag"/g)?.length,1);
    assert.match(ui,/data-tab="starLog"[^>]*>[\s\S]*战况/);
    assert.match(ui,/data-act="starMore"/);
    assert.doesNotMatch(ui,/测试动态|swp-stats|sl-held|sd-queue|swp-queue|data-act="(?:pin|cheer|stAudio)"/);
    const log=starLog(s),bag=starBag(s);
    assert.match(log,/测试动态/);
    assert.equal(log.includes('sd-queue'),['bid','mine','claim','shop'].includes(stage));
    assert.match(bag,/金币<\/span><b>123/);
    assert.match(bag,/行动点<\/span><b>7/);
    assert.match(bag,/最大连片/);
    assert.match(bag,/data-act="starItem"[^>]+data-id="robot"/);
    assert.equal(/data-act="swTool"[^>]*data-id="robot"/.test(ui),stage==='claim');
  }
});

test('星战手机 · 单人练习可从自由交流打完四轮，第 4 轮占领后直接结算',async()=>{
  const {room,run,tap,html,g}=table();
  for(let round=1;round<=4;round++){
    assert.match(html(),/等待主持人开始竞拍/);
    run('host','advance');
    await tap('Bid');
    await tap('Order');
    await tap('Cell',143);
    await tap('Mine');
    assert.match(html(),/埋雷完成/);
    run('host','advance');
    await tap('Order');
    await tap('Cell',round-1);
    await tap('Step');
    await tap('Stop');
    await tap('End');
    if(round<4){
      await tap('Order');
      await tap('Pass');
      await tap('Skip');
    }
  }
  assert.equal(room.phase,'ended');
  assert.equal(g.ranks[0].land,4);
});
test('星战手机 · 暗标刷新保留数字，超预算需确认，重拍时清空报价',async()=>{
  const {tap,press,html,run,p,g}=table([2,4,9],'bid');
  await tap('Digit',1);
  run('p4','bid',{amount:999});
  await tap('Digit',5);
  await tap('Digit',2);
  assert.match(html(),/超出余额/);
  await tap('Bid');
  await press('Bid');
  assert.equal(p.bid,null);
  assert.match(html(),/仍出 152 金币/);
  await tap('Overbid');
  assert.equal(p.bid,152);
  assert.doesNotMatch(html(),/swDigit|999/);
  run('p9','bid',{amount:1});
  assert.equal(g.bidRound,2);
  assert.match(html(),/<output>0<\/output>/);
});
test('星战手机 · 控制者可逐个点选、撤回和倒序，等待者不能操作棋盘',async()=>{
  const {tap,g,html}=table([2,9,6],'order');
  assert.match(html(),/&lt;img&gt;/);
  await tap('Seat',9);await tap('Seat',6);await tap('Seat',9);await tap('Seat',2);
  assert.match(html(),/还有 1 位待选/);
  await tap('Seat',9);
  await tap('OrderBy','reverse');
  await tap('Order');
  assert.deepEqual(g.order,[9,2,6]);
  assert.match(html(),/下一位是你/);
  assert.doesNotMatch(html(),/data-act="swCell"|<img>/);
});
test('星战手机 · 可按坐标选普通雷、叠放矩阵雷并指定追击目标，雷达不会丢草稿',async()=>{
  const {tap,g,p,html}=table([2,9],'mine');
  Object.assign(p.bag,{matrix:1,chase:1,radar:1});
  g.board[1]=9;
  await tap('Precise');await tap('Col',0);await tap('Row',0);
  await tap('Tool','matrix');await tap('Cell',0);await tap('Add');
  await tap('Tool','chase');await tap('Cell',0);await tap('Cell',1);await tap('Add');
  await tap('Remove',1);
  await tap('Tool','chase');await tap('Cell',0);await tap('Cell',1);await tap('Add');
  assert.deepEqual(g.mines,[]);
  await tap('Tool','radar');await tap('Radar');
  assert.match(html(),/雷达已开启/);
  assert.match(html(),/确认埋雷 · A1 等 3 枚/);
  await tap('Mine');
  assert.deepEqual(g.mines.map(m=>m.cells),[[0],[0,12,13],[0]]);
  assert.equal(g.mines[2].target,1);
  assert.doesNotMatch(html(),/雷达已开启|swRadar|swTool/);
  assert.match(html(),/>叠<small>3<\/small>/);
  assert.match(html(),/我的雷 3 枚 · 普通地雷、矩阵地雷、追击地雷 → B1/);
  assert.equal((html().match(/>矩<\/button>/g)||[]).length,2);
});
test('星战手机 · 占领选格时显示本人的雷种和追击目标，其他玩家的雷不影响提示',async()=>{
  const {tap,g,html}=table([2,9],'claim');
  g.board[0]=9;
  g.mines.push({owner:2,kind:'chase',cells:[1],target:0},{owner:9,kind:'purge',cells:[1]});
  await tap('Cell',1);
  assert.match(html(),/class="sb-mine-info"[^>]*>B1 · 我的雷 1 枚 · 追击地雷 → A1/);
  assert.doesNotMatch(html(),/净化地雷|data-mine="净"|全格共/);
  await tap('Cell',2);
  assert.doesNotMatch(html(),/sb-mine-info/);
});
test('星战手机 · 扫列、冲锋车连续前进、透视仪和占领分开提交',async()=>{
  const {tap,g,p,html}=table([2],'claim');
  Object.assign(p.bag,{robot:1,car:1,lens:1});p.ap=2;
  g.mines.push({owner:2,kind:'normal',cells:[12]});
  await tap('Tool','robot');await tap('Axis','col');await tap('Cell',0);await tap('Step');
  assert.deepEqual(g.mines,[]);
  await tap('Tool','car');await tap('Cell',0);await tap('Step');
  assert.doesNotMatch(html(),/swStop|swTool/);
  assert.equal(g.carLeft,1);
  await tap('Cell',1);await tap('Step');
  assert.equal(g.carLeft,0);
  assert.equal(p.ap,2);
  await tap('Cell',0);await tap('Step');
  assert.deepEqual(g.path,[0]);
  await tap('Tool','lens');await tap('Cell',1);await tap('Step');
  assert.match(html(),/B1 公开透视 · 0 枚地雷/);
  assert.doesNotMatch(html(),/swTool/);
  await tap('Cell',1);await tap('Step');
  assert.equal(p.ap,0);
  assert.equal(g.stage,'shop');
});
test('星战手机 · A1 触雷可用排雷手，放弃需确认，保留路径后不能透视',async()=>{
  const {tap,press,g,p,html}=table([2],'claim');
  Object.assign(p.bag,{defuse:1,lens:1});
  g.mines.push({owner:2,kind:'normal',cells:[0]});
  await tap('Cell',0);await tap('Step');
  assert.match(html(),/这里有你埋的地雷/);
  await press('Step');
  assert.equal(p.ap,4);
  await tap('Risk');
  assert.match(html(),/A1 触雷/);
  await tap('Decline');assert.equal(g.pending,0);await tap('Cancel');await tap('Defuse');
  assert.deepEqual(g.path,[0]);
  assert.equal(p.bag.defuse,0);
  assert.doesNotMatch(html(),/swTool|swDefuse/);
});
test('星战手机 · 商店显示库存与余额不足提示，购买后下一位的库存不显示',async()=>{
  const {tap,g,p,html}=table([2,9],'shop');
  p.gold=25;g.stock.chase=0;
  await tap('Item','chase');
  assert.match(html(),/disabled>已售罄/);
  await tap('Item','lens');
  assert.match(html(),/disabled>还差 25 金币/);
  await tap('Item','matrix');await tap('Buy');
  assert.equal(p.bag.matrix,1);
  assert.equal(p.gold,5);
  assert.equal(g.stock.matrix,4);
  assert.doesNotMatch(html(),/swBuy|swItem|余 4 件/);
});
test('星战手机 · 改按坐标选格时不得确认上次的地图预选',async()=>{
  for(const stage of ['mine','claim']){
    const {tap,html}=table([2],stage);
    const button=stage==='mine'?'swMine':'swStep';
    await tap('Cell',0);await tap('Precise');await tap('Col',1);
    assert.match(html(),new RegExp('data-act="'+button+'"[^>]+disabled'));
    await tap('Row',2);
    assert.match(html(),/B3/);
    await tap(stage==='mine'?'Mine':'Step');
  }
});

test('商店图解和使用时机不发起购买，末轮孢子和重复透视仪有额外提示',async()=>{
  const {room,p,tap,html}=table([2,9],'shop');
  room.round=3;
  p.bag.lens=1;
  await tap('Item','spore');
  assert.match(html(),/孢子地雷 · 埋雷时/);
  assert.match(html(),/data-act="starItem"[^>]*data-id="spore"/);
  assert.match(html(),/无法扩散/);
  await tap('Item','lens');
  assert.match(html(),/不能在同一步多查一次/);
  assert.equal(p.gold,100);
  assert.equal(p.bag.lens,1);
  assert.equal(p.bag.spore,0);
});
test('星战手机 · 冲锋车前方无路时可从未探过的空格继续',async()=>{
  const {tap,g,p,html}=table([2],'claim');
  p.bag.car=1;p.ap=2;
  g.board[1]=g.board[12]=2;
  await tap('Tool','car');await tap('Cell',0);await tap('Step');
  assert.match(html(),/前方无路/);
  assert.doesNotMatch(html(),/swp-directions/);
  await tap('Cell',143);await tap('Step');
  assert.equal(g.carLeft,0);
  assert.equal(p.ap,2);
  assert.equal(p.bag.car,1);
});
test('星战手机 · 按座号补齐保留前缀，下一阶段可沿用实际提交的顺序',async()=>{
  const {g,tap,html,run}=table([2,9,6],'order');
  assert.doesNotMatch(html(),/沿用上次/);
  await tap('Seat',9);await tap('OrderBy','fill');
  assert.deepEqual(g.order,[]);
  await tap('Order');
  assert.deepEqual(g.order,[9,2,6]);
  for(const n of [9,2,6])run('p'+n,'mine',{cell:n});
  run('host','advance');
  assert.match(html(),/沿用上次/);
  await tap('OrderBy','last');await tap('OrderBy','reverse');
  assert.deepEqual(g.lastOrder,[9,2,6]);
  await tap('OrderBy','last');await tap('Order');
  assert.deepEqual(g.order,[9,2,6]);
});
test('星战手机 · 改选或改笔记后原风险确认失效，安全与计划标记不会触发警告',async()=>{
  const {tap,press,html,g,cells}=table([2],'claim');
  cells[0]={mark:'danger',text:'<img src=x> & "测试"'};
  cells[1]={mark:'safe',text:'路线一'};
  await tap('Cell',0);
  assert.match(html(),/data-act="starNotes"[^>]*data-id="0"/);
  assert.match(html(),/疑似有雷/);
  assert.match(html(),/&lt;img src=x&gt; &amp; &quot;测试&quot;/);
  assert.doesNotMatch(html(),/<img src=x>/);
  await tap('Step');
  assert.match(html(),/这是个人判断/);
  await tap('Cell',1);
  assert.match(html(),/安全（个人判断）/);
  await press('Risk');
  assert.deepEqual(g.path,[]);
  await tap('Cell',0);await tap('Step');
  cells[0].mark='plan';
  assert.match(html(),/A1 笔记 · 计划/);
  assert.doesNotMatch(html(),/swRisk/);
  await press('Risk');
  assert.deepEqual(g.path,[]);
  await tap('Step');await tap('Cell',1);await tap('Step');
  assert.deepEqual(g.path,[0,1]);
});
test('星战手机 · 冲锋车出发和行驶都要核对危险格，取消后可重新选格',async()=>{
  const {tap,html,g,p,cells}=table([2],'claim');
  p.bag.car=1;
  cells[0]={mark:'danger',text:'可能有雷'};
  g.mines.push({owner:2,kind:'normal',cells:[1]});
  await tap('Tool','car');await tap('Cell',0);await tap('Step');
  assert.match(html(),/疑似有雷/);
  assert.match(html(),/损失这辆冲锋车/);
  assert.deepEqual(g.carPath,[]);
  await tap('Risk');
  assert.deepEqual(g.carPath,[0]);
  await tap('Cell',1);await tap('Step');
  assert.match(html(),/这里有你埋的地雷/);
  await tap('Cancel');await tap('Cell',12);await tap('Step');
  assert.deepEqual(g.carPath,[0,12]);
  assert.equal(p.bag.car,1);
});
test('星战手机 · 公开透视确认有雷时，个人安全标记不取消警告',async()=>{
  const {tap,g,p,html,cells}=table([2,9],'claim');
  p.bag.lens=1;
  cells[1]={mark:'safe'};
  g.mines.push({owner:9,kind:'normal',cells:[1]});
  await tap('Cell',0);await tap('Step');
  await tap('Tool','lens');await tap('Cell',1);await tap('Step');
  await tap('Cell',1);await tap('Step');
  assert.match(html(),/公开透视显示这里有 1 枚地雷/);
  assert.match(html(),/失去本轮新占的 1 格/);
  assert.deepEqual(g.path,[0]);
  await tap('Risk');
  assert.equal(g.board[0],0);
});
test('星战手机 · 埋雷可从预选格定位笔记并保留草稿',async()=>{
  const {tap,g,html,cells}=table([2,9],'mine');
  await tap('Cell',143);
  assert.match(html(),/data-act="starNotes"[^>]*data-id="143"/);
  cells[143]={mark:'plan',text:'右下角'};
  assert.match(html(),/L12 笔记 · 计划/);
  assert.match(html(),/右下角/);
  await tap('Mine');
  assert.deepEqual(g.mines[0].cells,[143]);
});
test('星战手机 · 竞拍、排序和商店可展开备用星图，查看后保留当前选择',async()=>{
  for(const stage of ['bid','order','shop']){
    const {tap,html,p,g}=table([2,9],stage);
    assert.match(html(),/data-act="swMap"[^>]+aria-expanded="false"/);
    if(stage==='bid')await tap('Digit',5);
    if(stage==='order')await tap('Seat',9);
    if(stage==='shop')await tap('Item','matrix');
    await tap('Map');
    assert.match(html(),/data-act="swMap"[^>]+aria-expanded="true"/);
    assert.equal((html().match(/data-act="starNotes"/g)||[]).length,144);
    await tap('Map');
    if(stage==='bid'){await tap('Bid');assert.equal(p.bid,5)}
    if(stage==='order'){await tap('Seat',2);await tap('Order');assert.deepEqual(g.order,[9,2])}
    if(stage==='shop'){await tap('Buy');assert.equal(p.bag.matrix,1)}
    assert.doesNotMatch(html(),/data-act="swMap"/);
    assert.equal((html().match(/data-act="starNotes"/g)||[]).length,144);
  }
});
test('星战手机 · 讨论时星图直接可用，进入选格后只对预选坐标提供笔记快捷键',async()=>{
  const {tap,html,g}=table([2,9]);
  assert.doesNotMatch(html(),/data-act="swMap"/);
  assert.equal((html().match(/data-act="starNotes"/g)||[]).length,144);
  Object.assign(g,{stage:'claim',current:2,order:[2,9]});
  await tap('Cell',0);
  assert.equal((html().match(/data-act="starNotes"/g)||[]).length,1);
  assert.match(html(),/data-act="starNotes"[^>]+data-id="0"/);
});

test('星战手机 · 两段讨论有计时提示和自定义行动点，玩家没有房主计时按钮',t=>{
  t.mock.method(Date,'now',()=>50000);
  const {state}=table([2,9]);
  const s={...state(),starRules:{freeSeconds:75,discussSeconds:30,initialGold:225,actionPoints:6},
    deadline:125000,remaining:null};
  let view=starPhone(s);
  assert.match(view,/data-star-clock[^>]*>01:15/);
  assert.match(view,/到时自动开始竞拍/);
  assert.match(view,/本轮获得 6 行动点/);
  assert.doesNotMatch(view,/等待主持人|data-act="(starAdvance|pause|resume|extend)"/);
  s.star.stage='discuss';
  s.deadline=null;
  s.remaining=30000;
  view=starPhone(s);
  assert.match(view,/已暂停/);
  assert.match(view,/data-star-clock[^>]*>00:30/);
  assert.match(view,/到时自动进入占领阶段/);
  assert.doesNotMatch(view,/等待主持人|data-act="(starAdvance|pause|resume|extend)"/);
  s.remaining=null;
  assert.match(starPhone(s),/等待主持人结束讨论/);
  assert.doesNotMatch(starPhone(s),/data-star-clock/);
});

test('星战手机 · 星图接近占满时，冲锋车按可探空格数提示，余一格时提醒提前结算',async()=>{
  const {tap,html,g,p}=table([2],'claim');
  p.ap=8;p.bag.car=1;
  g.board.fill(2);g.board[143]=0;
  assert.match(html(),/占领最后一个空格将立即结算/);
  await tap('Tool','car');
  assert.match(html(),/须走 1 步/);
  await tap('Cell',143);await tap('Step');
  assert.equal(g.carLeft,0);
  assert.equal(p.ap,8);
});

test('星战手机 · 行动超时保留竞拍进度、顺序和操作入口，手机不会接管房主按钮',t=>{
  t.mock.method(Date,'now',()=>10000);
  const stages=[
    ['bid','已出价 0 / 2','swBid'],
    ['order','控制者 02 号','swOrder'],
    ['mine','轮到你了','swMine'],
    ['claim','轮到你了','swStop'],
    ['shop','轮到你了','swPass']
  ];
  for(const [stage,progress,button] of stages){
    const {state}=table([2,9],stage);
    const s={...state(),deadline:9900,remaining:null};
    const view=starPhone(s);
    assert.ok(view.includes(progress));
    assert.match(view,/data-star-clock-status>已超时/);
    assert.match(view,/data-star-clock[^>]*>00:00/);
    assert.doesNotMatch(view,/到时自动|data-act="(pause|resume|extend|starAdvance)"/);
    assert.ok(view.includes('data-act="'+button+'"'));
    const normal=starPhone({...s,deadline:35000});
    assert.match(normal,/data-star-clock-status>行动剩余/);
    assert.match(normal,/data-star-clock[^>]*>00:25/);
  }
});

test('星战手机 · 计时到点和房主加时不改变已选路线',async t=>{
  t.mock.method(Date,'now',()=>10000);
  const {state,tap}=table([2,9],'claim');
  await tap('Cell',5);
  for(const deadline of [9000,40000]){
    const view=starPhone({...state(),deadline,remaining:null});
    assert.match(view,/data-act="swStep"[^>]*>占领 F1/);
  }
});
