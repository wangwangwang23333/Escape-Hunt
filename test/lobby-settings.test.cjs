'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {settings,bindSettings,readSettings}=require('../public/match-settings.js');

const actions={bidSeconds:60,orderSeconds:60,mineSeconds:60,claimSeconds:120,shopSeconds:60};

test('星际之战房间设置沿用人数、密码及语音广场，两次讨论默认五分钟，行动有独立限时',()=>{
  const room={gameId:'starwar',players:[{seat:2},{seat:9}]};
  const html=settings({plaza:false},room);
  assert.deepEqual([...html.matchAll(/name="([^"]+)"/g)].map(m=>m[1]),['capacity','password','plaza','initialGold','actionPoints','freeSeconds','discussSeconds',...Object.keys(actions)]);
  assert.match(html,/name="initialGold"[^>]*value="100"/);
  assert.match(html,/name="actionPoints"[^>]*value="4"/);
  assert.equal(html.match(/data-sw-value="300" aria-pressed="true"/g).length,2);
  for(const [key,value] of Object.entries(actions)){
    assert.match(html,new RegExp('name="'+key+'"[^>]*value="'+value+'"'));
  }
  assert.match(html,/讨论到时自动推进/);
  assert.match(html,/行动到时只提醒/);
  assert.match(html,/占领 2 分 · 其余 1 分/);
  assert.match(html,/type="button" data-sw-clear-actions/);
  assert.match(html,/type="button" data-sw-reset/);
  assert.doesNotMatch(html,/name="(jobs|botStyle|guided|autoAdvance)"/);
  assert.equal(html.match(/<option /g).length,9);
  assert.match(html,/<option value="1" disabled>1 人/);
  assert.match(html,/<option value="2">2 人/);
  assert.match(html,/<option value="9" selected>9 人/);
  assert.match(html,/name="plaza">/);
  const locked=settings({plaza:true},{...room,capacity:6,passwordRequired:true});
  assert.match(locked,/<option value="6" selected>6 人/);
  assert.match(locked,/name="removePassword"/);
  assert.match(locked,/name="plaza" checked/);
});

test('编辑大厅设置时按实时入座人数调整下限，保留广场开关和密码草稿',()=>{
  const capacity={value:'2',options:Array.from({length:9},(_,i)=>({value:String(i+1)}))};
  const elements={capacity,plaza:{checked:false},password:{value:''},removePassword:{checked:false}};
  const form={elements,dataset:{seated:'2'},querySelectorAll:()=>[]};
  const refresh=bindSettings(form);
  assert.deepEqual(readSettings(form,[{},{}]),{capacity:2,prefs:{plaza:false}});
  elements.plaza.checked=true;
  elements.password.value='abcd';
  refresh(4);
  assert.deepEqual(capacity.options.filter(o=>o.disabled).map(o=>o.value),['1','2','3']);
  assert.deepEqual(readSettings(form,[{},{},{},{}]),{capacity:4,prefs:{plaza:true},password:'abcd'});
  refresh(1);
  assert.ok(capacity.options.every(o=>!o.disabled));
  elements.removePassword.checked=true;
  assert.deepEqual(readSettings(form,[{}]),{capacity:4,prefs:{plaza:true},password:''});
});

test('星际之战显示已保存规则，时长可预设或自定义，零金币也能回填',()=>{
  const star={initialGold:0,actionPoints:7,freeSeconds:180,discussSeconds:47};
  const s={gameId:'starwar',players:[]};
  for(const html of [settings({star},s),settings({}, {...s,starRules:star})]){
    assert.match(html,/name="initialGold"[^>]*min="0" max="999"[^>]*value="0"/);
    assert.match(html,/name="actionPoints"[^>]*min="1" max="8"[^>]*value="7"/);
    assert.match(html,/name="freeSeconds"[^>]*value="180"/);
    assert.match(html,/name="discussSeconds"[^>]*value="47"/);
    assert.equal(html.match(/aria-pressed="true"/g).length,6);
    assert.match(html,/data-sw-value="180" aria-pressed="true"/);
  }
});

test('星际之战保存自定义秒数、资源及入房设置，空值、越界或小数不能提交',()=>{
  const elements={capacity:{value:'5'},plaza:{checked:true},password:{value:'1234'}};
  const star={initialGold:0,actionPoints:8,freeSeconds:3600,discussSeconds:0,...actions};
  for(const [key,value] of Object.entries(star))elements[key]={value:String(value)};
  const read=()=>readSettings({elements},[]);
  assert.deepEqual(read(),{capacity:5,password:'1234',prefs:{plaza:true,star}});
  for(const [key,invalid] of [['initialGold',''],['initialGold','1000'],['initialGold','-1'],['actionPoints','0'],['actionPoints','9'],
    ['freeSeconds','3601'],['freeSeconds','-1'],['discussSeconds','2.5'],['discussSeconds',''],
    ['bidSeconds','-1'],['orderSeconds','3601'],['mineSeconds','0.5'],['claimSeconds',''],['shopSeconds','NaN']]){
    elements[key].value=invalid;
    assert.throws(read,/须为/);
    elements[key].value=String(star[key]);
  }
  elements.actionPoints.value='1';
  elements.initialGold.value='999';
  elements.discussSeconds.value='1';
  assert.deepEqual(read().prefs.star,{initialGold:999,actionPoints:1,freeSeconds:3600,discussSeconds:1,...actions});
});

test('星际之战可将所有行动设为不限时，也可给每种行动设不同秒数',()=>{
  const s={gameId:'starwar',players:[]};
  for(const values of [[0,0,0,0,0],[0,1,93,234,3600]]){
    const star={initialGold:202,actionPoints:6,freeSeconds:65,discussSeconds:300};
    Object.keys(actions).forEach((key,i)=>star[key]=values[i]);
    const html=settings({star},s);
    const elements={capacity:{value:'9'},plaza:{checked:false}};
    for(const [_,key,value] of html.matchAll(/name="(\w+)" type="number"[^>]*value="(\d+)"/g)){
      elements[key]={value};
    }
    assert.equal(html.includes('全部不限时</small>'),values.every(n=>n===0));
    assert.deepEqual(readSettings({elements},[]).prefs.star,star);
  }
});

test('胡闹运动会空房即可设置，房间设置和开始比赛沿用同一套选项',()=>{
  const {sportSetup}=require('../public/sports.js');
  const saved={rounds:2,circuit:'wind',pool:'second',layout:'random'};
  const checked=html=>Object.fromEntries([...html.matchAll(/name="(rounds|circuit|pool|layout)" value="([^"]+)" checked/g)]
    .map(([,key,value])=>[key,key==='rounds'?+value:value]));
  const room={gameId:'sports',players:[],capacity:4};
  assert.deepEqual(checked(settings({},room)),{rounds:4,circuit:'tour',pool:'all',layout:'classic'});
  assert.match(settings({},room),/name="autoNext" checked/);
  const html=settings({plaza:true,sport:saved},room);
  assert.equal(html.match(/<form /g).length,1);
  assert.match(html,/name="plaza" checked/);
  assert.match(html,/中场奇遇/);
  assert.match(html,/双向传送/);
  assert.doesNotMatch(html,/name="(?:initialGold|guided|jobs)"/);
  for(const form of [html,sportSetup({...room,players:[{},{}],sportRules:saved})]){
    assert.deepEqual(checked(form),saved);
    assert.match(form,/name="circuit" value="tour" disabled/);
    assert.match(form,/name="autoNext" checked/);
    assert.match(form,/领奖台展示 10 秒后继续/);
  }
  const elements={capacity:{value:'4'},plaza:{checked:true},password:{value:''},autoNext:{checked:true}};
  for(const [key,value] of Object.entries(saved))elements[key]={value:String(value)};
  for(const autoNext of [true,false]){
    elements.autoNext.checked=autoNext;
    const sport={...saved,autoNext};
    assert.deepEqual(readSettings({elements},[]),{capacity:4,prefs:{plaza:true,sport}});
    for(const form of [settings({plaza:true,sport},room),sportSetup({...room,players:[{},{}],sportRules:sport})]){
      assert.equal(form.includes('name="autoNext" checked'),autoNext);
    }
  }
});

test('自动进入下一场默认开启，兼容旧房间并拒绝非布尔值和未知字段',()=>{
  const {defaultSportRules,validSportRules}=require('../public/sport-rules.js');
  const {autoNext,...legacy}=defaultSportRules;
  assert.equal(autoNext,true);
  for(const rules of [legacy,defaultSportRules,{...legacy,autoNext:false}])assert.ok(validSportRules(rules));
  for(const invalid of [null,undefined,0,1,'false','true'])assert.equal(validSportRules({...legacy,autoNext:invalid}),false);
  assert.equal(validSportRules({...defaultSportRules,unknown:true}),false);
});
