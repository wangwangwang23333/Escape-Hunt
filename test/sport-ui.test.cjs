'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {act, project} = require('../server/sports.cjs');
const {SPORTS, getGame} = require('../public/games.js');
const {home, header, board, phoneView} = require('../public/views.js');
const {sportSetup, sportGuide, sportDetails, sportLog, sportTile, botTask} = require('../public/sports.js');
const {athletes, pools, tracks} = require('../public/sport-rules.js');
const {sprite} = require('../public/sport-sprites.js');
const {esc} = require('../public/shared.js');
const {turnAlert} = require('../public/turn-alert.js');

// Exercise the same public projections and entry points as each device.
function table(n) {
  const players = Array.from({length:n}, (_,i) => ({
    id:'p'+(i+1), seat:i+1, name:i ? '玩家'+(i+1) : '<队长>'
  }));
  const room = {players:new Map(players.map(p=>[p.id,p])), phase:'lobby', game:{}, version:1};
  const id = seat => typeof seat === 'number' ? 'p'+seat : seat;
  function state(seat) {
    const {phase,round,rounds,version} = room, me = id(seat);
    return {code:'3210',gameId:SPORTS,players,capacity:6,phase,round,rounds,version,me,
      ...(phase==='lobby' ? {} : {sport:project(room,me)})};
  }
  function play(seat, op, fields) {
    act(room,id(seat),{op,...fields});
    room.version++;
  }
  function desk(host=false) {
    const s = state(host ? 'host' : null);
    return header(s,host,false)+board(s,host,{playableGames:[SPORTS]},'/join/3210');
  }
  function phone(seat, chosen=[]) {
    const s = state(seat);
    return header(s,false,true)+phoneView(s,{chosen});
  }
  function draft(first=[], reserve=[]) {
    play('host','start',{rounds:2});
    const g = room.game.sport;
    const rest = [...g.market,...g.deck].filter(i=>!first.includes(i) && !reserve.includes(i));
    g.market = first.concat(rest.splice(0,g.market.length-first.length));
    g.deck = reserve.concat(rest);
    while (g.stage==='draft') play(g.draft[0],'draft',{id:g.market[0]});
  }
  return {players,state,play,desk,phone,draft};
}

const buttons = (html,act) => (html.match(/<button\b[^>]*>/g)||[]).filter(t=>t.includes('data-act="'+act+'"'));
const enabled = (html,act) => buttons(html,act).some(t=>!t.includes(' disabled'));
const ids = (html,act) => buttons(html,act).map(t=>t.match(/data-id="([^"]+)"/)[1]);
const numbers = (html,act) => ids(html,act).map(Number);
const hostOnly = ['sportSetup','sportAuto','sportSpeed','sportPause','sportNext','settings','addBot','fillBots','reset'];
function noControls(html, actions) {
  for (const action of actions) assert.equal(buttons(html,action).length,0,action);
}

test('运动会大厅仅房主能开局，满 2 人可开始，满 6 人不再补人机，提供两种赛程和五种卡池', () => {
  assert.ok(enabled(home(null,false,getGame(SPORTS)), 'sportGuide'));
  for (const n of [1,2,6]) {
    const {desk,phone,state} = table(n);
    const host = desk(true), screen = desk();
    assert.equal(enabled(host,'sportSetup'), n>=2);
    assert.equal(enabled(host,'addBot'), n<6);
    assert.ok(host.includes('/screen/3210'));
    for (const html of [screen,phone(1)]) {
      noControls(html,hostOnly);
      assert.ok(enabled(html,'sportGuide'));
      assert.ok(html.includes('&lt;队长&gt;') && !html.includes('<队长>'));
    }
    assert.deepEqual(numbers(phone(1),'seat'),[1,2,3,4,5,6]);
    const setup = sportSetup(state('host'));
    assert.deepEqual([...setup.matchAll(/name="rounds" value="(\d+)"/g)].map(m=>Number(m[1])).sort(),[2,4]);
    assert.deepEqual([...setup.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]),Object.keys(pools));
  }
});

test('运动员图鉴可搜索，86 位选手的图像、名字、时机和技能说明逐个对应', () => {
  const guide = sportGuide();
  assert.ok(guide.includes('data-sport-search'));
  const articles = guide.match(/<article\b[^>]*>[\s\S]*?<\/article>/g);
  assert.equal(articles.length,86);
  const portraits = new Set();
  for (const {id,name,when,summary} of Object.values(athletes)) {
    const picture = sprite(id);
    assert.ok(picture && !portraits.has(picture),name);
    portraits.add(picture);
    assert.ok(articles.some(card => [name,when,esc(summary),picture].every(value=>card.includes(value))),name);
  }
  assert.equal(portraits.size,86);
});

for (const n of [2,6]) {
  test('运动会 '+n+' 人轮抽各端共享候选名单，仅轮到的手机可选入', () => {
    const {state,play,desk,phone} = table(n);
    play('host','start');
    const {market,current} = state(null).sport;
    assert.equal(market.length,n===2 ? 8 : 24);
    for (const html of [desk(),desk(true),phone(current),phone(2)]) {
      assert.deepEqual(numbers(html,'sportInfo'),market);
      noControls(html,['sportSelect','sportPick','sportChoose','publish','starStart']);
    }
    const pick = market[0];
    for (const seat of [null,'host',1,2]) {
      const details = sportDetails(state(seat),pick);
      assert.equal(enabled(details,'sportDraft'),seat===current);
    }
    play(current,'draft',{id:pick});
    assert.ok(phone(current).includes(athletes[pick].name));
    assert.ok(!numbers(desk(),'sportInfo').includes(pick));
    assert.ok(!enabled(sportDetails(state(2),pick),'sportDraft'));
  });

  test('运动会 '+n+' 人暗选按出场人数启用锁定，大屏和其他手机不显示阵容', () => {
    const {state,draft,play,desk,phone} = table(n);
    draft([2,3,5,7,22,51]);
    const team = state(1).sport.self.team;
    const chosen = team.slice(0,n===2 ? 2 : 1).reverse();
    assert.equal(team.length,n===2 ? 8 : 4);
    assert.deepEqual(numbers(phone(1),'sportSelect'),team);
    assert.ok(!enabled(phone(1,chosen.slice(1)),'sportPick'));
    const ready = phone(1,chosen);
    assert.ok(enabled(ready,'sportPick'));
    for (const tag of buttons(ready,'sportSelect')) {
      const id = Number(tag.match(/data-id="(\d+)"/)[1]);
      assert.equal(tag.includes('aria-pressed="true"'),chosen.includes(id));
    }
    const alert = turnAlert();
    assert.ok(alert(state(1)));
    assert.ok(!alert(state(1)));
    play(1,'pick',{ids:chosen});
    assert.ok(!alert(state(1)));
    noControls(phone(1),['sportSelect','sportPick']);
    assert.ok(phone(1).includes(athletes[2].name));
    for (const html of [desk(),desk(true),sportLog(state(null)),phone(2)]) {
      assert.ok(!html.includes(athletes[2].name));
    }
    noControls(desk(),[...hostOnly,'sportSelect','sportPick','sportChoose']);
    assert.deepEqual(numbers(phone(2),'sportSelect'),state(2).sport.self.team);
    for (let seat=2; seat<=n; seat++) {
      const ids = state(seat).sport.self.team.slice(0,chosen.length);
      play(seat,'pick',{ids});
    }
    const {runners} = state(null).sport;
    assert.equal(runners.length,n===2 ? 4 : 6);
    assert.deepEqual(runners.filter(r=>r.seat===1).map(r=>r.id),chosen);
    for (const html of [desk(),desk(true),phone(1),phone(n)]) {
      assert.deepEqual(numbers(html,'sportInfo'),runners.map(r=>r.id));
      noControls(html,['sportPick','sportSelect']);
    }
  });
}

test('赛前神秘蛋只有本人可操作，公开赛道含起终点共 31 格，玩家与大屏看到相同站位', () => {
  const {draft,play,state,phone,desk} = table(3);
  draft([11,2,3],[22,51,46]);
  [11,2,3].forEach((id,i)=>play(i+1,'pick',{ids:[id]}));
  const owner = phone(1), host = desk(true), screen = desk();
  const tile=sportTile(state(2),0);
  assert.ok(tile.includes('&lt;队长&gt;')&&!tile.includes('<队长>'));
  for(const id of [11,2,3])assert.ok(tile.includes(athletes[id].name));
  for(const id of [22,51,46])assert.ok(!tile.includes(athletes[id].name));
  assert.deepEqual(numbers(owner,'sportTile'),Array.from({length:31},(_,i)=>i));
  assert.deepEqual(numbers(owner,'sportChoose'),[22,51,46]);
  for (const id of [22,51,46]) assert.ok(owner.includes(athletes[id].name));
  for (const html of [host,screen,phone(2),sportLog(state(3))]) {
    noControls(html,['sportChoose']);
    for (const id of [22,51,46]) assert.ok(!html.includes(athletes[id].name));
  }
  noControls(screen,hostOnly);
  assert.ok(enabled(host,'sportAuto'));
  play(1,'choose',{value:'22'});
  assert.ok(phone(1).includes(athletes[22].name));
  assert.ok(!phone(2).includes(athletes[22].name));
  play(state(null).sport.current,'choose',{value:'roll'});
  const {sport} = state(null);
  const expected = new Map(sport.runners.map(r=>[r.id,r.pos]));
  for (const html of [desk(),desk(true),phone(1),phone(2),phone(3)]) {
    assert.deepEqual([...html.matchAll(/data-pos="(\d+)"/g)].map(m=>Number(m[1])),Array.from({length:31},(_,i)=>i));
    const locations = new Map();
    let pos;
    for (const [,key,value] of html.matchAll(/data-(pos|runner)="(\d+)"/g)) {
      if (key==='pos') pos=Number(value);
      else locations.set(Number(value),pos);
    }
    assert.deepEqual(locations,expected);
    assert.ok(html.includes('aria-label="'+sport.lastDie.value+' 点"'));
    for (const effect of Object.values(tracks[sport.track])) assert.ok(html.includes('data-tile="'+effect+'"'));
  }
  for (const seat of [1,2,3]) {
    const s=state(seat);
    assert.equal(enabled(phone(seat),'sportChoose'),sport.current===seat);
    assert.deepEqual(ids(phone(seat),'sportChoose'),s.sport.self.prompt?.options.map(o=>o.value) || []);
    assert.ok(enabled(phone(seat),'sportLog'));
  }
});

test('房主只托管当前人机和已超时的真人，就绪后不再代选，领奖台区分混合局和全人机局', () => {
  const {players,draft,play,state,desk,phone} = table(3);
  draft([2,3,5]);
  assert.equal(botTask(state('host')),undefined);
  assert.deepEqual(botTask({...state('host'),offlineSeats:[2]}),{op:'auto',seat:2,offline:true});
  players[2].bot = true;
  assert.deepEqual(botTask(state('host')),{op:'auto',seat:3});
  assert.ok(enabled(desk(true),'sportPause') && enabled(desk(true),'sportSpeed'));
  play('host','auto',{seat:3});
  assert.equal(botTask(state('host')),undefined);
  for (let i=0;i<2;i++) {
    for (let step=0; ['pick','race'].includes(state(null).sport.stage); step++) {
      assert.ok(step<1000);
      play('host','auto');
    }
    const host = desk(true), screen = desk(), s = state('host');
    for (const html of [host,screen,phone(1),sportLog(s)]) {
      for (const race of s.sport.results) for (const medal of race.medals) assert.ok(html.includes(athletes[medal.id].name));
    }
    noControls(screen,hostOnly);
    noControls(phone(1),hostOnly);
    assert.equal(botTask(s),undefined);
    if (!i) {
      assert.ok(enabled(host,'sportNext'));
      assert.deepEqual(botTask({...s,players:players.map(p=>({...p,bot:true}))}),{op:'next'});
      play('host','next');
    } else {
      assert.equal(s.phase,'ended');
      assert.ok(enabled(host,'reset'));
      noControls(host,['sportNext','sportAuto']);
    }
  }
});
