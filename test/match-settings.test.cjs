'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {defaults,restorePrefs,settings,startOptions,visibilityMode,programNames,poolTitle,startSummary}=require('../public/match-settings.js');
const {board,publicInfo,phoneView,publish}=require('../public/views.js');
const {leaderboard}=require('../public/standings.js');

test('大厅仅房主有一个设置入口，人数、轮次、计时、职业与三档公开范围一起编辑',()=>{
  const s={phase:'lobby',code:'1234',capacity:8,players:[{seat:2,name:'甲'},{seat:3,name:'乙'}]};
  const host=board(s,true,{lan:false},'',defaults);
  assert.equal(host.match(/data-act="settings"/g).length,1);
  assert.doesNotMatch(host,/data-act="capacity"/);
  assert.match(host,/讨论 05:00/);
  assert.match(host,/按座位公开职业/);
  assert.doesNotMatch(board(s,false,{lan:false},'',defaults),/对局设置|职业名单|按座位公开职业|候选职业/);
  const html=settings(defaults,s);
  assert.match(html,/name="capacity"><option value="1" disabled/);
  assert.match(html,/<option value="8" selected>8 人/);
  assert.match(html,/name="talk">[^]*?<option value="300" selected>5 分钟/);
  assert.equal(html.match(/name="candidate"/g).length,14);
  assert.match(html,/name="visibility" value="seats" checked/);
  assert.equal(html.match(/name="visibility"/g).length,3);
  const custom=settings({...defaults,showJobSeats:false,jobs:['黑客','富豪'],turn:73},s);
  assert.match(custom,/name="visibility" value="list" checked/);
  assert.match(settings({...defaults,showJobs:false,showJobSeats:false},s),/name="visibility" value="hidden" checked/);
  assert.match(custom,/<option value="73" selected>73 秒/);
  assert.equal(custom.match(/name="candidate"[^>]+ checked/g).length,2);
});

test('新房与演示默认节目阵容，全选、旧房自选和手动设置仍生效',()=>{
  const names=['驯兽师','饮品师','化学家','雇佣兵','富豪','慈善家','入殓师','私家侦探','暗影使者'];
  assert.deepEqual(names.map(job=>programNames[job]||job),['驯兽师','调酒师','化学家','武器专家','霸道总裁','慈善家','入殓师','私家侦探','暗影猎人']);
  assert.equal(poolTitle({...defaults,jobs:[...names].reverse()}),'节目阵容');
  for(const demo of [true,false])assert.deepEqual(startOptions(defaults,demo).jobs,names);
  const form=p=>settings(p,{players:[]});
  const checked=p=>[...form(p).matchAll(/name="candidate" value="([^"]+)" checked/g)].map(m=>m[1]);
  assert.deepEqual(checked(defaults),names);
  assert.match(form(defaults),/data-pool-recommended>节目阵容/);
  assert.match(form(defaults),/<textarea name="jobs"[^>]*><\/textarea>/);
  assert.equal(checked(restorePrefs({jobs:[]})).length,14);
  assert.deepEqual(checked(restorePrefs({jobs:['预言家']})),['预言家']);
  const old=['富豪','雇佣兵','驯兽师','黑客','饮品师','私家侦探','病毒携带者','慈善家','化学家'];
  assert.deepEqual(checked(restorePrefs({jobs:old})).sort(),old.slice().sort());
  assert.doesNotMatch(poolTitle(restorePrefs({jobs:old})),/节目/);
  assert.match(form(restorePrefs({guided:false,jobs:['自拟']})),/>自拟<\/textarea>/);
});

test('大厅显示真实入座状态，开局提醒列出未准备座号，公屏隐藏设置和本机入口',()=>{
  const players=Array.from({length:9},(_,i)=>({id:String(i),name:'姓名'+i,seat:i+1,ready:i!==0,bot:i>=2}));
  const s={phase:'lobby',code:'1234',capacity:9,me:'0',players};
  assert.match(board(s,true,{lan:false},'',defaults),/节目阵容.*在本机打开玩家页/s);
  assert.doesNotMatch(board(s,false,{lan:false},'',defaults),/节目阵容|在本机打开玩家页/);
  assert.match(startSummary(defaults,players,false),/01 号未准备/);
  assert.doesNotMatch(startSummary(defaults,players,false),/姓名|黑客|富豪/);
  assert.doesNotMatch(phoneView(s),/点空座换位/);
  assert.match(phoneView({...s,players:players.slice(0,3)}),/点空座换位/);
  assert.doesNotMatch(publish({...s,guided:true,flags:[]}),/score-edit|name="score1"/);
  assert.match(publish({...s,guided:false,flags:[]}),/name="score1"/);
});

test('开局参数分开传递五分钟讨论、十分钟准备、候选职业和名单可见性',()=>{
  const start=startOptions(defaults,false);
  assert.deepEqual(start.durations,{opening:600,talk:300,turn:60,review:90});
  assert.equal(start.showJobs,true);
  assert.equal(start.showJobSeats,true);
  assert.equal(startOptions({...defaults,showJobs:false},false).showJobSeats,false);
  const prefs={...defaults,jobs:['黑客','预言家'],showJobSeats:false};
  for(const demo of [false,true]){
    const options=startOptions(prefs,demo);
    assert.equal(options.showJobs,true);
    assert.equal(options.showJobSeats,false);
    assert.equal(startOptions({...prefs,showJobSeats:true},demo).showJobSeats,true);
    assert.equal(options.initiative,!demo);
    assert.deepEqual(options.jobs,demo?undefined:prefs.jobs);
    assert.ok(!('showJobs' in options.durations));
  }
  const manual=startOptions({...prefs,guided:false,talk:95},false);
  assert.deepEqual(manual.durations,{talk:95,turn:60,review:90});
});

test('新玩家加入导致候选职业不足时，房主可以直接补选，投屏不显示职业设置',()=>{
  const s={phase:'lobby',code:'1234',players:[{seat:1,name:'甲'},{seat:2,name:'乙'}]};
  const opts={...defaults,jobs:['入殓师']};
  const host=board(s,true,{lan:false},'',opts);
  assert.match(host,/还需选 1 个职业/);
  assert.doesNotMatch(host,/data-act="start"/);
  assert.doesNotMatch(board(s,false,{lan:false},''),/还需选|入殓师|对局设置/);
  assert.match(board(s,true,{lan:false},'',{...opts,jobs:[]}),/data-act="start"/);
});

test('手机公示按大屏血量档位着色，手动计分不显示血量标记',()=>{
  const players=[3,4,6,7].map((score,i)=>({seat:i+1,name:'玩家'+i,score}));
  const s={phase:'turn',me:'screen',players,guided:true,current:1,order:[1,2,3,4],finished:[],history:[],flags:[],checks:{report:[]}};
  const html=publicInfo(s);
  assert.deepEqual([...html.matchAll(/data-hp-tone="(\w+)"/g)].map(m=>m[1]),['danger','warn','warn','safe']);
  assert.doesNotMatch(publicInfo({...s,guided:false}),/data-hp-tone/);
});

test('新房间默认按座位公开，旧设置不放宽公开范围，手动自填仍保密',()=>{
  assert.equal(visibilityMode(restorePrefs(null)),'seats');
  assert.equal(visibilityMode(restorePrefs({talk:180})),'hidden');
  assert.equal(restorePrefs({talk:180}).talk,180);
  assert.equal(visibilityMode(restorePrefs({showJobs:false,showJobSeats:true})),'hidden');
  assert.equal(visibilityMode(restorePrefs({showJobs:true})),'list');
  assert.equal(visibilityMode(restorePrefs({showJobs:true,showJobSeats:true})),'seats');
  const manual=startOptions({...defaults,guided:false,jobs:[]},false);
  assert.equal(manual.showJobs,false);
  assert.equal(manual.showJobSeats,false);
});

test('公屏和手机公示只使用本局实际名单，职业名独立于座位并对手动职业名转义',()=>{
  const s={phase:'turn',me:'screen',players:[{seat:1,name:'晴',score:9}],guided:true,
    current:1,order:[1],finished:[],history:[],flags:[],checks:{report:[]},
    prefs:{jobs:['未发出']},sheet:{job:'个人职业'},private:{notes:'私密笔记'}};
  for(const render of [value=>leaderboard(value,false),value=>leaderboard(value,true),publicInfo]){
    assert.doesNotMatch(render(s),/本局职业|未发出|个人职业|私密笔记/);
    const html=render({...s,publicJobs:['富豪','自拟<甲>']});
    assert.match(html,/本局职业/);
    assert.match(html,/富豪<\/span><span>自拟&lt;甲&gt;/);
    assert.doesNotMatch(html,/未发出|个人职业|私密笔记|自拟<甲>/);
    assert.doesNotMatch(html.match(/<section class="public-jobs"[^]*?<\/section>/)[0],/晴|号|data-seat/);
  }
});

test('按座位公开时，名单不重复，职业随玩家显示，调整顺位和转为暗影后仍正确',()=>{
  const players=[{seat:1,id:'a',name:'甲',job:'黑客',score:0},{seat:7,id:'b',name:'乙',job:'目标<乙>',score:6}];
  const s={phase:'turn',me:'screen',players,guided:true,current:7,order:[7,1],finished:[],history:[],flags:[],
    checks:{report:[],shadows:[1]},publicJobs:['目标<乙>','黑客']};
  for(const render of [v=>leaderboard(v,false),v=>leaderboard(v,true),publicInfo]){
    const html=render(s);
    assert.doesNotMatch(html,/class="public-jobs"|目标<乙>/);
    assert.equal(html.match(/class="seat-job"/g).length,2);
    assert.match(html,/07 号[^]*?乙[^]*?目标&lt;乙&gt;[^]*?01 号[^]*?甲[^]*?黑客/);
    assert.doesNotMatch(render({...s,publicJobs:undefined}),/黑客|目标&lt;乙&gt;/);
  }
});
