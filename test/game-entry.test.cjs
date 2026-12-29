'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {games,getGame}=require('../public/games.js');
const {homePath,canCreate}=require('../public/game-entry.js');
const {home,header,entry,board,phoneView}=require('../public/views.js');
const {phoneTabs}=require('../public/handset.js');
const {createForm,screenForm}=require('../public/access.js');
const {settings}=require('../public/match-settings.js');
const star=getGame('starwar');

test('只有建房时选择游戏，加入和投屏沿用房号，最近的房间单独显示游戏名',()=>{
  assert.equal(getGame().id,'escape-hunt');
  assert.equal(getGame('other'),undefined);
  for(const game of games){
    const html=home({code:'1234',gameId:'escape-hunt'},true,game);
    assert.equal(html.match(/aria-pressed="true"/g).length,1);
    assert.ok(html.includes('data-id="'+game.id+'" aria-pressed="true"'));
    assert.match(html,/返回 禁闭逃杀 1234/);
    assert.match(html,/href="\/join"/);
    assert.match(html,/href="\/screen"/);
    assert.ok(createForm(game).includes('name="gameId" value="'+game.id+'"'));
    assert.ok(canCreate(game,{gameIds:games.map(g=>g.id),playableGames:games.map(g=>g.id)}));
  }
  assert.equal(homePath(star),'/?game=starwar');
  assert.doesNotMatch(home(null,true,star),/tutorial.html|team.png|自动结算/);
  assert.match(home(null,true,star),/规则与道具/);
  assert.ok(!canCreate(star,{gameIds:['escape-hunt','starwar']}));
  assert.doesNotMatch(entry('1234','')+screenForm('1234'),/gameId|chooseGame|禁闭逃杀|星际之战|胡闹运动会|森林之战/);
});

test('森林之战可建房和投屏，6～14 位真人准备后可开局',()=>{
  const game=getGame('forest'),config={gameIds:['forest'],playableGames:['forest']};
  assert.deepEqual(['escape-hunt','starwar','sports','forest'].map(id=>getGame(id).maxSeats),[10,9,6,14]);
  assert.equal(game.lobbyOnly,false);
  assert.equal(game.minPlayers,6);
  assert.ok(!canCreate(game,{gameIds:['forest'],playableGames:[]}));
  assert.equal(homePath(game),'/?game=forest');
  assert.ok(canCreate(game,config));
  assert.ok(!canCreate(game,{gameIds:['escape-hunt','starwar','sports']}));
  assert.match(createForm(game),/6～14 人/);
  const s={code:'1234',gameId:'forest',phase:'lobby',capacity:14,players:[{id:'a',seat:14,name:'甲',ready:true}]};
  const form=settings({},s);
  assert.match(form,/<option value="14" selected>14 人/);
  assert.doesNotMatch(form,/<option value="15"/);
  for(const host of [true,false]){
    const html=header(s,host,false)+board(s,host,config,'/join/1234');
    assert.match(html,/森林之战/);
    assert.match(html,/再有 5 人/);
    assert.doesNotMatch(html,/forestStart/);
    const players=Array.from({length:6},(_,i)=>({seat:i+1,id:'p'+i,name:'甲'+i,ready:true}));
    assert.equal(board({...s,players},host,config,'/join/1234').includes('forestStart'),host);
    players[5].ready=false;
    assert.doesNotMatch(board({...s,players},host,config,'/join/1234'),/forestStart/);
    assert.equal(html.match(/class="person( filled)?"/g).length,14);
    assert.equal(html.includes('data-act="settings"'),host);
    assert.doesNotMatch(html,/data-act="(start|demo|starStart|sportSetup|addBot|fillBots)"/);
  }
  const phone={...s,me:'a',plaza:true};
  const html=phoneView(phone);
  assert.equal(html.match(/data-act="seat"/g).length,14);
  assert.match(html,/14 号我的座位/);
  assert.deepEqual(phoneTabs(phone).map(([tab])=>tab),['home','plaza','forestGuide']);
  assert.deepEqual(phoneTabs({...phone,plaza:false}).map(([tab])=>tab),['home','forestGuide']);
});

test('新前端配合未重启的旧服务时，阻止将星际之战误建成禁闭逃杀',()=>{
  assert.ok(canCreate(getGame(),{}));
  assert.equal(canCreate(star,{}),false);
  const page=home(null,true,star,canCreate(star,{}));
  assert.match(page,/data-act="create"[^>]+disabled/);
  assert.match(page,/重启主持台/);
});

test('星际之战房主和大屏共用入座码，只有房主能改设置或移出玩家',()=>{
  for(const players of [[],[{id:'a',name:'甲',seat:9,ready:true}]]){
    const s={code:'1234',gameId:'starwar',phase:'lobby',players,capacity:3};
    for(const host of [true,false]){
      const html=header(s,host,false)+board(s,host,{lan:false,playableGames:['starwar']},'/join/1234');
      assert.match(html,/星际之战/);
      assert.match(html,/4 轮争夺/);
      assert.equal(html.includes('data-act="starStart"'),host&&players.length>0);
      assert.match(html,/扫码入座/);
      assert.equal(html.match(/class="person( filled)?"/g).length,9);
      assert.doesNotMatch(html,/禁闭逃杀|开局准备|data-act="(demo|start|map|guide|sound)"/);
      assert.equal(html.includes('data-act="settings"'),host);
      assert.equal(html.includes('data-act="addBot"'),host);
      assert.equal(html.includes('data-act="fillBots"'),host);
      assert.equal(html.includes('在本机打开玩家页'),host);
      assert.equal(html.includes('data-act="remove"'),host&&players.length>0);
      assert.equal(html.includes('data-act="leaveScreen"'),!host);
    }
  }
});

test('星际之战玩家可换座、准备、回座，点击和滑动使用同一份导航',()=>{
  const s={code:'1234',gameId:'starwar',phase:'lobby',me:'a',players:[{id:'a',name:'甲',seat:9,ready:true}],capacity:2};
  for(const plaza of [false,true]){
    const room={...s,plaza};
    const html=header(room,false,true)+phoneView(room);
    assert.equal(html.match(/data-act="seat"/g).length,9);
    for(const act of ['ready','leave','pin','avatar','cheer'])assert.ok(html.includes('data-act="'+act+'"'));
    assert.doesNotMatch(html,/仅开放大厅|地图|手册|公示|笔记|10 号/);
    assert.equal(html.includes('data-tab="plaza"'),plaza);
    assert.deepEqual(phoneTabs(room).map(([tab])=>tab),plaza?['home','plaza','starGuide']:['home','starGuide']);
  }
});

test('星际大厅三端一致显示本桌金币、行动点和两段讨论时长',()=>{
  const s={code:'1234',gameId:'starwar',phase:'lobby',me:'a',players:[{id:'a',seat:1,name:'青禾'}],
    starRules:{initialGold:0,actionPoints:2,freeSeconds:300,discussSeconds:0}};
  for(const html of [board(s,true,{playableGames:['starwar']},'/join/1234'),board(s,false,{},'/join/1234'),phoneView(s)]){
    assert.match(html,/初始 0 金币 · 每轮 2 行动点/);
    assert.match(html,/自由讨论 5 分钟 · 埋雷后 不限时/);
    assert.doesNotMatch(html,/100 金币/);
  }
});
