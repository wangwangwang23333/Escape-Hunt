'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {defaults,restorePrefs,settings,readSettings,startOptions,startSummary}=require('../public/match-settings.js');
const {defaultTwinRules,validTwinRules}=require('../public/twin-rules.js');
const {bindTwinSettings,readTwinSettings}=require('../public/twin-settings.js');
const {twinDesk}=require('../public/twin-desk.js');
const {twinState}=require('../public/standings.js');
const {dealPanel,turnBadge}=require('../public/initiative.js');
const {stage}=require('../public/handset.js');
const T=globalThis.Twins=require('../public/twins/core.js');

const twins={...defaults,map:'twins',twins:defaultTwinRules,autoAdvance:true};
const funded={...defaultTwinRules,engineer:false,auction:true};
const capacityOptions=html=>[...html.match(/name="capacity">([^]*?)<\/select>/)[1]
  .matchAll(/value="(\d+)"([^>]*)>/g)].map(([,n,attrs])=>({n:+n,selected:attrs.includes('selected'),disabled:attrs.includes('disabled')}));
function controls(html){
  const elements={};
  for(const [,type,key,attrs] of html.matchAll(/<input type="(\w+)"[^>]*?name="(\w+)"([^>]*)>/g)){
    if(type==='checkbox')elements[key]={checked:attrs.includes('checked'),parentElement:{}};
    if(type==='radio'&&attrs.includes('checked'))elements[key]={value:attrs.match(/value="(\w+)"/)[1]};
  }
  for(const [,key,options] of html.matchAll(/<select name="(\w+)"[^>]*>([^]*?)<\/select>/g)){
    elements[key]={value:options.match(/value="(\d+)" selected/)[1]};
  }
  return {elements,dataset:{preset:'true'},querySelectorAll:()=>defaults.jobs.map(value=>({value}))};
}

test('双塔规则要求完整的 19 项布尔值，工程师和金币集资可都关，不能同时开',()=>{
  assert.equal(Object.keys(defaultTwinRules).length,19);
  assert.deepEqual(Object.keys(defaultTwinRules).filter(k=>!defaultTwinRules[k]),['gas','auction']);
  for(const r of [defaultTwinRules,funded,{...defaultTwinRules,engineer:false},
    {...funded,economy:false,scout:true}]){
    assert.equal(validTwinRules(r),true);
  }
  for(const r of [null,undefined,'',[],{},{...defaultTwinRules,auction:true},{...funded,extra:true}]){
    assert.equal(validTwinRules(r),false);
  }
  for(const key of Object.keys(defaultTwinRules)){
    const partial={...defaultTwinRules};
    delete partial[key];
    assert.equal(validTwinRules(partial),false);
    assert.equal(validTwinRules({...partial,[key]:1}),false);
  }
});

test('旧房间沿用经典地图，双塔上限可选 2～14 人，默认 10 人，低于已入座人数的选项禁用',()=>{
  for(const prefs of [defaults,restorePrefs({guided:true}),restorePrefs(null)]){
    const html=settings(prefs,{players:[]});
    assert.match(html,/name="map" value="classic" checked/);
    assert.equal(capacityOptions(html).length,10);
    assert.equal(startOptions(prefs,false).twins,undefined);
  }
  for(const s of [{map:'twins'},{prefs:{map:'twins'}}]){
    const html=settings(defaults,{...s,players:[{},{},{}]});
    const choices=capacityOptions(html);
    assert.match(html,/name="map" value="twins" checked/);
    assert.deepEqual(choices.map(x=>x.n),Array.from({length:13},(_,i)=>i+2));
    assert.deepEqual(choices.filter(x=>x.disabled).map(x=>x.n),[2]);
    assert.equal(choices.find(x=>x.selected).n,10);
    assert.match(html,/name="twinAutoAdvance" checked/);
    assert.doesNotMatch(html,/data-timer="talk" hidden/);
    assert.match(html,/开局准备[^]*每轮讨论[^]*每人行动[^]*抽顺位与公示/);
  }
  for(const gameId of ['starwar','sports','forest']){
    assert.doesNotMatch(settings({},{gameId,players:[]}),/name="map"|双塔逃生/);
  }
});

test('双塔保存与回填完整规则，14 人不受经典候选职业数量限制，密码、广场和自定义计时仍生效',()=>{
  const players=Array.from({length:14},(_,i)=>({seat:i+1,bot:i>0}));
  const rules={...funded,oneCoin:false,mask:false,heat:false,scout:false,order:false};
  const form=controls(settings(defaults,{players,capacity:14,map:'twins',twinRules:rules}));
  const el=form.elements;
  el.password={value:'test123'};
  el.plaza.checked=true;
  el.twinAutoAdvance.checked=false;
  el.rounds.value='9';
  for(const key of ['opening','turn','review','talk']){
    el[key].value='custom';
    el[key+'Seconds']={value:'73',defaultValue:String(defaults[key])};
  }
  const saved=readSettings(form,players);
  assert.deepEqual(saved,{capacity:14,password:'test123',prefs:{...twins,twins:rules,
    autoAdvance:false,plaza:true,opening:73,talk:73,turn:73,review:73}});
  const restored=controls(settings(saved.prefs,{players,capacity:saved.capacity}));
  assert.deepEqual(readSettings(restored,players).prefs,saved.prefs);
  for(const value of ['','14','1801','20.5']){
    el.turnSeconds.value=value;
    assert.throws(()=>readSettings(form,players),/每人行动/);
  }
  el.turnSeconds.value='90';
  for(const value of ['1','15']){
    el.capacity.value=value;
    assert.throws(()=>readSettings(form,players),/人数上限/);
  }
  el.map.value='classic';
  assert.throws(()=>readSettings(form,players),/最多 10 人/);
});

test('金币玩法只展示可用奖励和服务，切换模式保留选项，恢复默认可还原全部机制',()=>{
  const form=controls(settings(twins,{players:[]}));
  const el=form.elements,details={},coins={querySelector:()=>details},reset={};
  form.querySelector=s=>({'.twin-coins':coins,'[data-twin-reset]':reset})[s]??{};
  const update=bindTwinSettings(form);
  update();
  assert.equal(coins.hidden,true);
  assert.deepEqual(readTwinSettings(el),defaultTwinRules);
  el.extraBridge.value='auction';
  el.economy.checked=false;
  el.traffic.checked=false;
  update();
  assert.deepEqual([coins.hidden,details.hidden],[false,true]);
  assert.deepEqual(readTwinSettings(el),{...funded,economy:false,traffic:false});
  el.economy.checked=true;
  el.ferry.checked=el.gear.checked=false;
  update();
  assert.deepEqual([coins.hidden,details.hidden,el.boat.parentElement.hidden,el.order.parentElement.hidden],
    [false,false,true,true]);
  el.extraBridge.value='none';
  update();
  assert.equal(coins.hidden,true);
  assert.equal(readTwinSettings(el).traffic,false);
  reset.onclick();
  assert.deepEqual(readTwinSettings(el),defaultTwinRules);
});

test('双塔讨论时长默认五分钟，跳过讨论时保留上次计时，分区毒气可选',()=>{
  const form=controls(settings(twins,{players:[]}));
  const el=form.elements;
  assert.equal(el.talk.value,'300');
  assert.equal(el.skipDiscussion.checked,false);
  assert.equal(el.gas.checked,false);
  el.talk.value='custom';
  el.talkSeconds={defaultValue:'180',value:''};
  assert.throws(()=>readSettings(form,[]),/每轮讨论/);
  el.skipDiscussion.checked=true;
  el.gas.checked=true;
  const {prefs}=readSettings(form,[]);
  assert.equal(prefs.talk,180);
  assert.equal(prefs.twins.gas,true);
  assert.equal(startOptions(prefs,false,2).skipDiscussion,true);
  assert.match(settings(prefs,{players:[]}),/data-timer="talk" hidden/);
  const summary=startSummary(prefs,[{seat:1},{seat:2}],false);
  assert.match(summary,/跳过讨论/);
  assert.match(summary,/分东西塔投票/);
});

test('双塔开局传四段时长，按人数上限演示，未准备提示和金币数准确',()=>{
  const players=[{seat:1,ready:true,bot:true},{seat:12,ready:false}];
  for(const demo of [true,false]){
    const prefs={...twins,twins:funded,opening:99,turn:60,review:45};
    assert.deepEqual(startOptions(prefs,demo,2),{map:'twins',twins:funded,guided:true,rounds:6,
      durations:{opening:99,talk:300,turn:60,review:45},skipDiscussion:false,autoAdvance:true});
    const html=startSummary(prefs,demo?[]:players,demo,14);
    assert.match(html,/双塔逃生.*6 轮/);
    assert.match(html,/金币集资 · 每人 6 金币/);
    assert.match(html,demo?/准备 01:39 · 每人行动 01:00 · 公示 00:45/:/准备 01:39 · 讨论 05:00 · 每人行动 01:00 · 抽顺位与公示 00:45/);
    assert.match(html,demo?/14 个人机/:/1 名玩家 \+ 1 个人机.*12 号未准备/);
    assert.doesNotMatch(html,/职业|交易|人机风格/);
  }
  assert.match(startSummary({...twins,twins:{...funded,economy:false}},[],true),/每人 10 金币/);
  assert.match(startSummary({...twins,autoAdvance:false},players,false),/房主推进/);
});

test('双塔大屏和手机复用经典顺位，真人操作时没有代选，公屏不显示行程和票',()=>{
  const engine=T.create({...defaultTwinRules,seed:82,n:3,human:false,multiplayer:true});
  const seats=[{id:1,seat:2,name:'甲'}, {id:2,seat:8,name:'<乙>'}, {id:3,seat:14,name:'人机',bot:true}];
  const v={...T.view(engine,1),rules:defaultTwinRules,seats,self:1,ready:[3],stage:'build',turnOrder:[]};
  const s={phase:'twins',twins:v,round:1,rounds:6};
  const host=()=>twinDesk(s,true);
  assert.doesNotMatch(host(),/twinAdvance|代选/);
  v.ready.push(1,2);
  assert.match(host(),/结算出生战斗/);
  s.initiative={pending:true,revealed:[{seat:8,rank:1,back:0}]};
  Object.assign(v,{stage:'deal',ready:[2]});
  assert.match(host(),/已抽 1 \/ 3/);
  assert.match(host(),/第 1 位/);
  assert.doesNotMatch(host(),/twinAdvance|代抽/);
  assert.match(dealPanel(twinState(s)),/08 号，第 1 位/);
  s.initiative.pending=false;
  Object.assign(v,{stage:'talk',turnOrder:[2,3,1],ready:[3,2]});
  assert.match(host(),/已结束 1 \/ 2/);
  assert.match(host(),/首位 08 号/);
  assert.doesNotMatch(host(),/调整顺位/);
  assert.match(turnBadge(twinState(s)),/>03<\/b>/);
  assert.equal(stage(s),'自由讨论');
  Object.assign(v,{stage:'move',ready:[],current:2,plan:{to:'W22',vote:'E7'}});
  const moving=host();
  assert.match(moving,/08 号 · &lt;乙&gt; 行动中/);
  assert.match(moving,/下一位 14 号/);
  assert.doesNotMatch(moving,/twinAdvance|代选|aria-pressed="true"|<乙>|东塔7 层/);
  assert.equal(stage(s),'08 号行动中');
  Object.assign(v,{ready:[2],current:3});
  assert.match(host(),/让人机行动/);
  assert.doesNotMatch(twinDesk(s,false),/twinAdvance/);
  Object.assign(v,{ready:[2,3],current:1});
  assert.equal(stage(s),'毒气投票');
  delete v.plan;
  assert.equal(stage(s),'选择目的地');
  assert.match(host(),/最后一位/);
  v.ready.push(1);
  v.current=0;
  assert.match(host(),/结算本轮/);
  assert.doesNotMatch(host(),/下一位/);
});
