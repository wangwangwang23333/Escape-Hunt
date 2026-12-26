'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {defaults,settings,startOptions}=require('../public/match-settings.js');
const {board,publicInfo}=require('../public/views.js');
const {leaderboard}=require('../public/standings.js');

test('大厅仅房主有一个设置入口，人数、轮次、计时、职业与三档公开范围一起编辑',()=>{
  const s={phase:'lobby',code:'1234',capacity:8,players:[{seat:2,name:'甲'},{seat:3,name:'乙'}]};
  const host=board(s,true,{lan:false},'',defaults);
  assert.equal(host.match(/data-act="settings"/g).length,1);
  assert.doesNotMatch(host,/data-act="capacity"/);
  assert.match(host,/讨论 05:00/);
  assert.match(host,/职业保密/);
  assert.doesNotMatch(board(s,false,{lan:false},'',defaults),/对局设置|职业名单|候选职业/);
  const html=settings(defaults,s);
  assert.match(html,/name="capacity"><option value="1" disabled/);
  assert.match(html,/<option value="8" selected>8 人/);
  assert.match(html,/name="talk">[^]*?<option value="300" selected>5 分钟/);
  assert.equal(html.match(/name="candidate"/g).length,14);
  assert.match(html,/name="visibility" value="hidden" checked/);
  assert.equal(html.match(/name="visibility"/g).length,3);
  const custom=settings({...defaults,showJobs:true,jobs:['黑客','富豪'],turn:73},s);
  assert.match(custom,/name="visibility" value="list" checked/);
  assert.match(settings({...defaults,showJobs:true,showJobSeats:true},s),/name="visibility" value="seats" checked/);
  assert.match(custom,/<option value="73" selected>73 秒/);
  assert.equal(custom.match(/name="candidate"[^>]+ checked/g).length,2);
});

test('开局参数分开传递五分钟讨论、十分钟准备、候选职业和名单可见性',()=>{
  const start=startOptions(defaults,false);
  assert.deepEqual(start.durations,{opening:600,talk:300,turn:60,review:90});
  assert.equal(start.showJobs,false);
  assert.equal(start.showJobSeats,false);
  assert.equal(startOptions({...defaults,showJobSeats:true},false).showJobSeats,false);
  const prefs={...defaults,jobs:['黑客','预言家'],showJobs:true};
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
