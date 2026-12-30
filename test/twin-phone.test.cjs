'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
globalThis.EscapeGenes=require('../public/genes.js');
const T=globalThis.Twins=require('../public/twins/core.js');
const {panes}=require('../public/play.js');
const {twinBirth,twinPhone,twinSubmission,twinAction}=require('../public/twin-ui.js');
const {twinDesk}=require('../public/twin-desk.js');
const {roomNumber,roomText}=require('../public/twin-rooms.js');
const {defaultTwinRules}=require('../public/twin-rules.js');
const {project}=require('../server/twins.cjs');

function setup(overrides={}){
  const rules={...defaultTwinRules,...overrides};
  const engine=T.create({...rules,seed:59,n:2,human:false,multiplayer:true});
  const match={engine,step:1,stage:'build',ready:[],engineer:0,match:'m'};
  const players=[{seat:2,name:'甲',id:'a'},{seat:14,name:'乙',id:'b'}];
  const get=(me='a')=>project({round:engine.round,rounds:6,game:{twins:match},phase:'twins',prefs:{twins:rules}},
    {players,me,phase:'twins',code:'0123'});
  return {engine,match,get};
}

test('双塔复用经典出生弹窗的三属性控件、初始值和底部快捷操作',()=>{
  const {get}=setup();
  const s=get(),html=twinBirth(s.twins,'E72');
  const classic=panes('build',{sheet:{...globalThis.EscapeGenes.initial,bag:[]}})[1];
  const controls=h=>h.slice(h.indexOf('<div class="gene-set"')).split('</div></div>')[0];
  assert.match(html,/id="build" data-sheet/);
  assert.equal(controls(html),controls(classic));
  assert.deepEqual([...html.matchAll(/data-birth="(\w+)"/g)].map(m=>m[1]),T.spawn);
  assert.match(html,/data-birth="E72" aria-pressed="true">705</);
  assert.match(html,/确认出生 · 705/);
  assert.match(html,/name="item" required value="rope" checked/);
  assert.doesNotMatch(html,/select name="item"/);
  assert.equal((html.match(/type="radio" name="item"/g)||[]).length,4);
  for(const {name} of Object.values(T.items))assert.ok(html.includes('<b>'+name+'</b>'));
  assert.match(twinPhone(s),/选出生地 · 分配 10 点/);
  assert.doesNotMatch(twinPhone(s),/data-twin-form|修改出生/);
  const off=setup({gear:false}).get();
  assert.doesNotMatch(twinBirth(off.twins,'W22'),/name="item"/);
});

test('出生确认后本人能修改三项，公屏不显示出生地点和背包，行动阶段不能再修改',()=>{
  const {engine,match,get}=setup();
  const {build}=twinSubmission({dataset:{twinForm:'build'}},{location:'E72',power:'0',speed:'10',load:'0',item:'cloak'});
  T.configure(engine,1,build);
  match.ready.push(1);
  assert.equal(engine.people[0].item,'');
  const html=twinBirth(get().twins,'E72');
  assert.match(html,/name="speed"[^>]*value="10"/);
  assert.match(twinPhone(get()),/705 · 修改出生与加点/);
  const screen=twinDesk(get(null),false);
  assert.equal((screen.match(/data-room=/g)||[]).length,48);
  assert.doesNotMatch(screen,/aria-pressed="true"|修改出生|twinAdvance|背包/);
  T.open(engine);
  Object.assign(match,{step:2,stage:'move',ready:[]});
  assert.doesNotMatch(twinPhone(get()),/修改出生|twinBuild/);
  assert.match(twinPhone(get()),/data-twin-form="move"/);
  const {move}=twinSubmission({dataset:{twinForm:'move'}},{to:'E71',vote:'W2'});
  assert.equal(T.validate(engine,1,move).to,'E71');
});

test('每层房号从 01 到 06，战报能读取旧存档中的房间和分区',()=>{
  for(let floor=1;floor<=8;floor++){
    assert.deepEqual(T.ids.filter(k=>+k[1]===floor).map(roomNumber),
      Array.from({length:6},(_,i)=>floor+'0'+(i+1)));
  }
  assert.deepEqual(T.spawn.map(roomNumber),['202','205','302','605','702','705']);
  assert.equal(roomText('从 W53 到 E41，E2 中毒，W73 与 E21 合作'),'从 503 到 404，东塔2 层 中毒，703 与 204 合作');
  assert.equal(roomText('B103，W24，E90，NEW22'),'B103，W24，E90，NEW22');
  assert.equal(roomText('抵达 W32 走廊'),'抵达 302 楼梯');
});

test('双塔改选道具可回显，开局、选房和战报使用同一组房号',()=>{
  const {engine,match,get}=setup();
  for(const item of Object.keys(T.items)){
    const {build}=twinSubmission({dataset:{twinForm:'build'}},{location:'E22',power:'3',speed:'3',load:'4',item});
    T.configure(engine,1,build);
    match.ready=[1];
    const html=twinBirth(get().twins,'E22');
    assert.ok(html.includes('name="item" required value="'+item+'" checked'));
    assert.equal((html.match(/ checked/g)||[]).length,1);
    assert.ok(html.includes(T.items[item].text));
  }
  T.configure(engine,2,{start:'E22',strength:3,speed:3,load:4,item:'flask'});
  T.open(engine);
  Object.assign(match,{step:2,stage:'move',ready:[]});
  assert.match(twinPhone(get()),/多人出生 · 205/);
  const move={to:'E21',vote:'W2'};
  T.step(engine,null,{1:move,2:move});
  Object.assign(match,{step:3,stage:'report'});
  const phone=twinPhone(get());
  assert.match(phone,/205 → 204/);
  assert.match(phone,/本轮路线.*生命.*我的战况.*完整明细/);
  let receipt;
  twinAction(get(),{act:'twinReceipt'},{dialog:(_,html)=>{receipt=html}});
  assert.match(receipt,/出生于 205/);
  assert.match(receipt,/毒气票 · 2 层/);
  assert.match(phone,/204 战斗/);
  assert.doesNotMatch(phone.replace(/<[^>]+>/g,''),/\b[WE]\d{1,2}\b/);
});

test('双塔确认移动后在原地图按整层投票，允许改票，完成后只读',()=>{
  const {twinBallot}=require('../public/twin-ui.js');
  const {engine,match,get}=setup();
  T.configure(engine,1,{strength:3,speed:3,load:4,start:'W32',item:'flask'});
  T.open(engine);
  engine.order=[1,2];
  Object.assign(match,{stage:'move',pending:{}});
  assert.doesNotMatch(twinPhone(get()),/自动投票|代选|twinVote|twinDone|name="vote"/);
  assert.doesNotMatch(twinPhone(get('b')),/tw-move|twinVote|twinDone/);
  const {move}=twinSubmission({dataset:{twinForm:'move'}},{to:'W22',vote:'W3'});
  assert.equal(Object.hasOwn(move,'vote'),false);
  match.pending[1]=T.validate(engine,1,move);
  assert.match(twinPhone(get()),/选择毒气楼层.*点地图任意一行.*tw-voting/);
  assert.doesNotMatch(twinPhone(get()),/vote-grid|data-act="twinRoom"|twinVote/);
  assert.doesNotMatch(twinPhone(get()),/twinDone|tw-move/);
  engine.gas=['W7','E7'];
  const html=twinBallot(get().twins);
  assert.equal((html.match(/class="tw-zone"/g)||[]).length,8);
  const openMap=()=>twinAction(get(),{act:'twinMap'},{dialog:(_,body)=>body,root:{querySelector:()=>null}});
  assert.equal(openMap(),html);
  assert.equal((html.match(/data-act="twinCast"/g)||[]).length,7);
  assert.match(html,/7 层 · 有毒/);
  assert.doesNotMatch(html,/data-id="W7"|data-id="E[1-8]"/);
  assert.match(html,/disabled aria-pressed="false" aria-label="7 层 · 有毒"/);
  match.pending[1].vote='W6';
  const voted=twinPhone(get());
  assert.match(voted,/已投 6 层.*点其他楼层可改票/);
  assert.match(voted,/data-id="W6" aria-pressed="true"/);
  const votes=[];
  const cast=id=>twinAction(get(),{act:'twinCast',id},{perform:(_,data)=>votes.push(data)});
  cast('W6');cast('W7');cast('W8');
  assert.deepEqual(votes,[{op:'vote',vote:'W8'}]);
  assert.match(voted,/我已完成/);
  assert.equal((voted.match(/投毒选择/g)||[]).length,12);
  assert.doesNotMatch(twinPhone(get('b')),/投毒选择|毒气票/);
  match.ready.push(1);
  assert.doesNotMatch(twinPhone(get()),/twinCast|twinDone|tw-move/);
  assert.doesNotMatch(openMap(),/twinCast/);
  cast('W5');
  assert.equal(votes.length,1);
  assert.match(twinPhone(get('b')),/tw-move/);
});

test('双塔分区票只标记对应塔，暗影和无可投区域时可以直接完成',()=>{
  const {twinBallot}=require('../public/twin-ui.js');
  const {engine,match,get}=setup({gas:true});
  T.configure(engine,1,{strength:3,speed:3,load:4,start:'W32',item:'flask'});
  T.open(engine);
  engine.order=[1,2];
  Object.assign(match,{stage:'move',pending:{1:T.validate(engine,1,{to:'W22'})}});
  engine.gas=['E7'];
  const html=twinBallot(get().twins);
  assert.match(html,/东塔 7 层 · 有毒/);
  assert.match(html,/tw-zone-W/);
  assert.match(html,/tw-zone-E/);
  assert.doesNotMatch(html,/data-id="E7"/);
  assert.match(html,/西塔 7 层<\/button>/);
  assert.equal((html.match(/data-act="twinCast"/g)||[]).length,15);
  match.pending[1].vote='W6';
  assert.equal((twinPhone(get()).match(/投毒选择/g)||[]).length,6);
  match.pending[1].vote='';
  engine.gas.push(...T.voteOptions(engine));
  assert.match(twinPhone(get()),/无需投票.*我已完成/);
  engine.gas=[];
  Object.assign(engine.people[0],{hp:0,shadow:true});
  assert.match(twinPhone(get()),/暗影无需投票.*我已完成/);
  assert.doesNotMatch(twinPhone(get()),/twinCast/);
});
