'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {forestScreen}=require('../public/forest-screen.js');
const {forestGuide,forestStage,forestSkill,skillTips}=require('../public/forest-guide.js');
const {stageNames,skillNames,seconds,defaultForestRules}=require('../public/forest-rules.js');

function table(stage){
  const people=Array.from({length:14},(_,i)=>({
    id:'id'+i,seat:i+1,name:i===1?'<个性昵称>':'玩家'+(i+1),skills:[],used:[],alive:true,
    done:i%2===0,death:null,host:null,wolves:null
  }));
  const order=people.map(p=>p.id);
  const forest={stage,people,n:6,actor:order[1],order,index:1,
    events:[{round:3,text:'04 号与 12 号互换座位'},{round:4,text:'<战报> & 结果'}]};
  if(stage==='auction')forest.auction={lots:[11,12,13,14,15],index:2,price:7,leader:order[5]};
  if(['goat','dodge','tail'].includes(stage)){
    forest.strike={attacker:order[3],defender:order[12],actor:order[0],targets:[order[1],order[7],order[12]],index:2,wolf:true};
  }
  return {gameId:'forest',players:people,phase:stage==='ended'?'ended':'forest',forest,round:['move','auction'].includes(stage)?3:4,rounds:4,deadline:Date.now()+12345};
}

test('森林公共屏按现号显示 14 席，覆盖所有计时阶段，战报保留当时号码',()=>{
  for(const stage of Object.keys(seconds)){
    const state=table(stage);
    const html=forestScreen(state);
    assert.equal(html.match(/class="ft-seat"/g).length,14);
    assert.equal(html.match(/data-time/g).length,1);
    assert.match(html,/04 号与 12 号互换座位/);
    assert.match(html,/&lt;个性昵称&gt;/);
    assert.match(html,/&lt;战报&gt; &amp; 结果/);
    assert.ok(html.includes(stageNames[stage]));
    assert.doesNotMatch(html,/data-act="(reset|pause|extend|undo|forestStart)"/);
    if(stage==='auction')assert.match(html,/7 血<\/strong> · 06 号领先/);
    if(stage==='dodge')assert.match(html,/小狼 04 号.*aria-label="攻击".*13 号.*目标顺序　02 → 08 → <strong>13/);
    state.forest.self={identity:'♣J',hp:1234,cards:[14],insight:{identity:'♠K'}};
    Object.assign(state.forest.people[2],{identity:'Joker',hp:2345});
    assert.doesNotMatch(forestScreen(state),/♣J|♠K|Joker|1234|2345/);
  }
});

test('只有实际防守者显示盾牌，本段结束后清除。战报不重复当前阶段公告和竞价',()=>{
  const state=table('hunt'),f=state.forest;
  f.people[3].defended=true;
  f.events.push({round:4,text:'09 号 战胜 04 号',kind:'duel'},
    {round:4,text:'测试阶段公告',kind:'stage'},{round:4,text:'重复报价',kind:'bid'});
  const html=forestScreen(state);
  assert.equal(html.match(/class="ft-defended"/g)?.length,1);
  assert.match(html,/玩家4<\/bdi><span class="ft-defended"/);
  assert.match(html,/09 号 战胜 04 号/);
  assert.doesNotMatch(html,/本段未迎战|测试阶段公告|重复报价/);
  f.stage='move';
  assert.doesNotMatch(forestScreen(state),/class="ft-defended"|无主动权|可被换位/);
});

test('出局卡片只显示轮次，普通落败不重复说明，特殊原因留在详情',()=>{
  const state=table('hunt');
  const p=state.forest.people[3];
  for(const reason of ['对战落败','对决落败','物种消亡']){
    Object.assign(p,{alive:false,defended:true,death:{index:1,round:3,reason}});
    const html=forestScreen(state);
    const [seat,profile]=html.split('data-seat="4"')[1].split('</aside>')[0].split('<aside');
    assert.match(seat,/第 3 轮出局/);
    assert.doesNotMatch(seat,/ft-caption|物种消亡|已迎战/);
    assert.doesNotMatch(html,/落败|已迎战/);
    assert.match(profile,/第 3 轮出局/);
    if(reason==='物种消亡')assert.match(profile,/物种消亡/);
  }
});

test('人机在大屏、行动提示和个人详情使用同一图标，保留迎战与出局轮次',()=>{
  for(const count of [6,10,14]){
    const state=table('hunt'),f=state.forest;
    f.people.length=f.order.length=count;
    Object.assign(f.people[1],{name:'人机·阿夏',bot:true,defended:true});
    Object.assign(f.people[4],{name:'人机·松子',bot:true,alive:false,death:{index:1,round:3,reason:'尖刺'}});
    const html=forestScreen(state);
    assert.equal(html.match(/class="fc-bot"/g).length,5);
    assert.match(html,/阿夏<\/bdi><span class="ft-defended"/);
    assert.match(html,/松子<\/bdi><em class="ft-status">第 3 轮出局/);
    assert.doesNotMatch(html,/>人机·/);
  }
});

test('森林结算展示并列名次、公开身份和出局顺序，全灭时没有冠军',()=>{
  const state=table('ended');
  const people=state.forest.people;
  people.forEach((p,i)=>Object.assign(p,{rank:i<2?1:i+1,hp:i<2?18:16-i,identity:i<2?'Joker':'♠Q'}));
  const out=p=>Object.assign(p,{alive:false,hp:0,rank:null,death:{index:1,round:4,reason:'剧毒'}});
  out(people[13]);
  out(people[12]);
  people[12].death={index:2,round:4,reason:'对决落败'};
  const html=forestScreen(state);
  assert.match(html,/2 人并列获胜/);
  assert.match(html,/Joker/);
  assert.equal(html.match(/class="fc-id /g)?.length,14);
  assert.match(html,/data-seat="14".*第 1 位出局.*0 血 · 第 4 轮.*data-seat="13".*第 2 位出局/);
  assert.doesNotMatch(html,/对决落败/);
  assert.match(html,/第 4 轮出局 · 剧毒/);
  assert.equal(html.match(/剧毒/g).length,1);
  assert.doesNotMatch(html,/data-time/);
  people.forEach(out);
  assert.match(forestScreen(state),/本局平局/);
});

test('森林技能速查包含各轮技能、简介、时机和人数限制',()=>{
  const guide=forestGuide();
  for(let i=1;i<skillNames.length;i++){
    const body=forestSkill(i);
    assert.ok(skillTips[i] && body.includes(skillTips[i]));
    assert.ok(body.includes(skillNames[i])&&guide.includes(skillNames[i]));
    assert.equal(body.includes('9 人起'),[1,10].includes(i));
  }
  assert.match(guide,/14 人扩展使用四花色和两张 Joker/);
  assert.match(guide,/补问或额外捕食<b>15 秒/);
  assert.match(guide,/迁徙<b>30 秒/);
  assert.match(guide,/每段捕食结束后等房主继续/);
  assert.equal(forestSkill(21),'');
});

test('规则首屏区分全场公开、终局揭晓与私人信息，不读个人身份、交易和查验结果',()=>{
  const s=table('free');
  Object.defineProperty(s.forest,'self',{get(){throw Error('公开规则不应访问个人信息')}});
  const html=forestGuide(s);
  assert.match(html,/血量与身份<b>终局揭晓/);
  assert.match(html,/技能与出价<b>全场公开/);
  assert.match(html,/手牌与笔记<b>仅自己可见/);
  assert.match(html,/交易内容仅双方可见/);
  assert.match(html,/鹰眼和断尾会公开发动/);
  assert.match(html,/寄生关系和小狼名单/);
  assert.match(html,/只有使用者知道查了谁、查到什么/);
  assert.match(html,/aria-current="true">12～14 人/);
  assert.match(html,/data-fg-stage/);
  for(const stage of Object.keys(seconds)){
    s.forest.stage=stage;
    const text=forestStage(s);
    assert.ok(text.includes(stageNames[stage]));
    assert.ok(text.includes(stage==='free'?'5 分钟':seconds[stage]+' 秒'));
  }
});

test('花色克制按开局人数显示，不受淘汰人数影响',()=>{
  for(const count of [6,8,9,11,12,13,14]){
    const s=table('hunt');
    s.forest.people.length=count;
    s.forest.people[0].alive=false;
    const guide=forestGuide(s);
    const range=count<9?'6～8 人':count<12?'9～11 人':'12～14 人';
    assert.ok(guide.includes('aria-current="true">'+range));
    assert.equal(guide.match(/aria-current="true"/g)?.length,1);
  }
});

test('附录 190 组交互可双向查询，首项预填当前技能',()=>{
  const {updatePair}=require('../public/forest-guide.js');
  const {pairNotes}=require('../public/forest-pairs.js');
  assert.equal(Object.keys(pairNotes).length,190);
  for(let a=1;a<=20;a++){
    assert.ok(forestSkill(a).includes('value="'+a+'" selected'));
    for(let b=a+1;b<=20;b++){
      const output={};
      updatePair({querySelectorAll:()=>[{value:String(b)},{value:String(a)}],querySelector:()=>output});
      assert.ok(pairNotes[a+'-'+b]?.length>5);
      assert.equal(output.innerHTML,pairNotes[a+'-'+b]);
    }
  }
});

test('房主手动推进，投屏、自动模式及终局没有推进按钮',()=>{
  for(const stage of Object.keys(seconds)){
    const s=table(stage);
    s.forest.step=17;
    const manualHunt=!['free','auction','move'].includes(stage);
    assert.equal(forestScreen(s,true).includes('forestAdvance'),manualHunt);
    assert.equal(forestStage(s).includes('到时仅提醒'),manualHunt);
    s.forest.people.forEach(p=>p.bot=true);
    assert.doesNotMatch(forestScreen(s,true),/forestAdvance/);
    assert.doesNotMatch(forestStage(s),/到时仅提醒/);
    s.forest.people.forEach(p=>delete p.bot);
    s.forestRules={...defaultForestRules,autoHunt:true};
    assert.doesNotMatch(forestScreen(s,true),/forestAdvance/);
    s.forestRules={...defaultForestRules,autoAdvance:false};
    assert.doesNotMatch(forestScreen(s),/forestAdvance/);
    const control=forestScreen(s,true).match(/<button[^>]*data-act="forestAdvance"[^>]*>/)?.[0];
    assert.match(control,/data-step="17"/);
    assert.equal(control.includes('disabled'),!['auction','free'].includes(stage));
    s.deadline=Date.now()-500;
    assert.doesNotMatch(forestScreen(s,true),/data-act="forestAdvance"[^>]*disabled/);
  }
  const s=table('ended');
  s.forest.people.forEach((p,i)=>Object.assign(p,{identity:'♠Q',hp:20-i,rank:i+1}));
  s.forestRules={...defaultForestRules,autoAdvance:false};
  assert.doesNotMatch(forestScreen(s,true),/forestAdvance/);
});

test('等待开始时三端显示下一阶段，不提前显示计时或行动对象',()=>{
  const s=table('waiting');
  s.forestRules={...defaultForestRules,autoAdvance:false};
  s.deadline=null;
  Object.assign(s.forest,{actor:null,order:[],step:9,waiting:{round:4,n:7,stage:'hunt'}});
  assert.match(forestScreen(s,true),/第 4 轮 · 7 点捕食.*forestAdvance.*开始下一阶段/);
  for(const html of [forestScreen(s),forestStage(s)]){
    assert.match(html,/等待房主/);
    assert.match(html,/第 4 轮 · 7 点捕食/);
    assert.doesNotMatch(html,/data-time|行动顺序|forestAdvance|undefined/);
  }
});

test('规则按本房间的时长区分技能、捕食和动画',()=>{
  const s=table('tail');
  s.forestRules={autoAdvance:false,autoHunt:false,resultMs:1500,cueMs:700,
    seconds:{...seconds,free:90,goat:12,dodge:13,tail:14,retry:17,move:11}};
  const html=forestGuide(s);
  assert.match(html,/到时仅提醒/);
  assert.match(html,/自由交流<b>90 秒/);
  assert.match(html,/替罪羊<b>12 秒.*闪避<b>13 秒.*断尾<b>14 秒/);
  assert.match(html,/补问<b>17 秒.*额外捕食<b>15 秒/);
  assert.match(html,/进化竞拍<b>10 秒.*迁徙<b>11 秒/);
  assert.match(html,/展示 1.5 秒.*展示 0.7 秒/);
});
