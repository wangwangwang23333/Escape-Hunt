'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {huntScene,createHuntMotion}=require('../public/forest-motion.js');
const {huntResults}=require('../public/forest-duels.js');
const {cueMs,resultMs}=require('../public/forest-rules.js');

const a={id:'a',seat:9,name:'松<树>'},b={id:'b',seat:7,name:'白露'},c={id:'c',seat:10,name:'枫叶'};
function hit(outcome='loss'){
  return {round:3,kind:'duel',hunt:{attacker:a,defender:b,target:c,n:4,index:1,total:3,outcome,effects:['替罪羊','断尾']}};
}
function view(step,result){
  const events=[hit()];
  if(result)events.push(result.event);
  return {version:step,code:'1234',players:[{...a,seat:13,name:'新名字'},b,c],deadline:3000,
    forest:{match:'run',step,events,result,self:{id:b.id,hp:15,identity:'♣K',cards:[10],secret:'私有'}}};
}
const first={event:hit(),index:0,total:2},second={event:hit('win'),index:1,total:2};

test('结果保留当时座号、攻守顺序、真实迎战者和改向，不渲染手牌或身份',()=>{
  const html=huntScene(view(1,first),first);
  assert.match(html,/第 3 轮 · 4 点捕食/);
  assert.match(html,/第 1 \/ 2 幕/);
  assert.match(html,/进攻.*松&lt;树&gt;.*迎战<b>我<\/b>.*白露/);
  assert.match(html,/<em>07 号<\/em> 战胜 09 号/);
  assert.match(html,/目标 2 \/ 3.*原目标 10 号.*替罪羊.*断尾/);
  assert.doesNotMatch(html,/新名字|13 号|♣K|私有|data-dismiss|<树>/);
  assert.match(huntScene(view(1),second,true),/<em>09 号<\/em> 战胜 07 号.*结束重看/);
});

test('平局、免疫、跳过和尖刺致死都不标注赢家',()=>{
  for(const [kind,title] of Object.entries({draw:'双方战平',void:'捕食作废',skip:'跳过此击',spike:'尖刺致死'})){
    const html=huntScene(view(1),{...first,event:hit(kind)});
    assert.ok(html.includes(title));
    assert.doesNotMatch(html,/fd-crown|战胜/);
  }
});

test('旧战报按当时出手顺序识别迎战获胜及小狼跟打，缺少进攻证据不猜测',()=>{
  const entry=(text,people,kind)=>({round:2,text,people,kind});
  const duel=entry('7 号 战胜 9 号 · 嗜血',[b,a],'duel');
  const events=[duel,entry('3 点捕食 · 7 号先手',[]),entry('9 号 捕食 7 号',[a,b]),duel,
    entry('小狼 10 号 跟随攻击 7 号',[c,b]),entry('10 号 与 7 号 战平',[c,b],'duel'),
    {...duel,round:3},hit('win')];
  const rows=huntResults({events}).map(e=>e.hunt);
  assert.deepEqual(rows.map(h=>[h.attacker.id,h.defender.id,h.outcome,h.n]),[['a','b','loss',3],['c','b','draw',3],['a','b','win',4]]);
  assert.deepEqual(rows[0].effects,['嗜血']);
  assert.ok(rows[1].wolf);
  assert.equal(duel.hunt,undefined);
});

function setup(t){
  t.mock.timers.enable({apis:['setTimeout']});
  global.document={hidden:false};
  t.after(()=>{delete global.document});
  const audio=[],listeners={},wait={},css={};
  const panel={opens:0,style:{setProperty:(k,v)=>css[k]=v},addEventListener:(e,fn)=>listeners[e]=fn,
    showModal(){this.open=true;this.opens++},close(){this.open=false},replaceChildren(){this.innerHTML=''},querySelector(){return wait}};
  let elapsed=0;
  const motion=createHuntMotion(panel,{skill:id=>audio.push(id),strike:()=>audio.push('strike'),result:id=>audio.push(id)},()=>elapsed);
  return {motion,panel,wait,css,audio,listeners,tick(ms){elapsed+=ms;t.mock.timers.tick(ms)}};
}

test('服务器逐击放行。重复推送、返回键或本地时钟到期均不能中断或重播',t=>{
  const {motion,panel,wait,audio,listeners,tick}=setup(t);
  const s=view(2,first);
  motion.sync(s,view(1));
  assert.ok(panel.open);
  motion.sync({...s},s);
  let prevented=false;
  listeners.cancel({preventDefault(){prevented=true}});
  assert.ok(prevented&&panel.open);
  tick(resultMs+500);
  assert.equal(panel.opens,1);
  assert.equal(wait.textContent,'等待同步…');
  assert.ok(panel.open);
  const next={...view(3,second),deadline:resultMs*2+500};
  motion.sync(next,s);
  tick(500);
  assert.deepEqual(audio,['strike','loss','strike','win']);
  assert.equal(panel.opens,2);
  assert.match(panel.innerHTML,/第 2 \/ 2 幕/);
  motion.sync(view(4),next);
  assert.equal(panel.open,false);
});

test('切回前台或重连从剩余时间继续展示，不补播音效',t=>{
  const {motion,panel,css,tick,audio}=setup(t);
  const s=view(3,second);
  tick(1370);
  motion.reconnect(s);
  motion.sync(s,view(2,first));
  assert.equal(css['--elapsed'],'-1370ms');
  document.hidden=true;
  motion.sync(s,s);
  assert.equal(panel.open,false);
  tick(200);
  document.hidden=false;
  motion.sync({...s},s);
  assert.ok(panel.open);
  assert.equal(css['--elapsed'],'-1570ms');
  tick(800);
  assert.deepEqual(audio,[]);
});

test('重看可退出或自动关闭，遇到新操作或新结果立即让位，未播放的音效跟随取消',t=>{
  const {motion,panel,tick,listeners,audio}=setup(t);
  const s=view(1);
  motion.replay(s,0);
  listeners.cancel({preventDefault(){}});
  assert.equal(panel.open,false);
  motion.replay(s,0);
  motion.sync(view(2,first),s);
  assert.doesNotMatch(panel.innerHTML,/结束重看/);
  tick(550);
  assert.deepEqual(audio,['strike','strike','strike','loss']);
  motion.sync(view(3),view(2,first));
  motion.replay(view(3),0);
  motion.sync(view(4),view(3));
  assert.equal(panel.open,false);
  motion.replay(view(4),0);
  tick(resultMs);
  assert.equal(panel.open,false);
});

function cue(skill,owner,subject,label,hitId='40/0/9'){
  return {round:3,kind:'cue',cue:{skill,owner,subject,label,hitId,action:40,n:4,attacker:a,defender:b,target:c,also:[]}};
}

test('替罪羊、闪避展示原目标和最终接手的玩家，免疫额外捕食不做改向',()=>{
  for(const info of [cue(15,b,c,'代替迎战'),cue(9,c,b,'转移攻击')]){
    const html=huntScene(view(1),{event:info,index:0,total:3});
    assert.match(html,/fd-redirect.*进攻.*松&lt;树&gt;.*原目标.*枫叶.*接替迎战.*白露/s);
    assert.match(html,/07 号 替 10 号 迎战|10 号 闪避，改由 07 号 迎战/);
    assert.doesNotMatch(html,/fd-crown|战胜|♣K/);
  }
  assert.doesNotMatch(huntScene(view(1),{event:cue(9,b,a,'额外捕食作废'),index:0,total:1}),/fd-redirect|接替迎战/);
});

test('重看跨过技能询问，还原出手、替挡、胜负、断尾，排除同次攻击的其他目标',t=>{
  const {motion,panel,tick,audio}=setup(t);
  const opening=cue(13,a,c,'多目标捕食','40/0/9');
  opening.cue.opening=true;
  opening.cue.total=3;
  const duel=hit('win');
  Object.assign(duel.hunt,{action:40,hitId:'40/1/9'});
  const s=view(10);
  s.forest.events=[opening,cue(2,c,a,'尖刺反伤'),hit(),cue(15,b,c,'代替迎战','40/1/9'),duel,
    cue(17,b,a,'免除损失','40/1/9')];
  motion.replay(s,1);
  assert.match(panel.innerHTML,/三头犬/);
  tick(cueMs);
  assert.match(panel.innerHTML,/替罪羊/);
  tick(cueMs);
  assert.match(panel.innerHTML,/战胜/);
  assert.doesNotMatch(panel.innerHTML,/断尾/);
  tick(resultMs);
  assert.match(panel.innerHTML,/断尾.*弃两张牌/);
  tick(cueMs);
  assert.equal(panel.open,false);
  assert.deepEqual(audio,[13,15,'strike','win',17]);
  assert.ok(duel.hunt.effects.includes('断尾'));
});

test('技能播放只按服务器时间解锁，同步下一个操作时有权打断本机重看',t=>{
  const {motion,panel,css,tick,audio}=setup(t);
  const s=view(2,{event:cue(2,b,a,'尖刺反伤'),index:0,total:1});
  s.deadline=cueMs;
  motion.sync(s,view(1));
  tick(cueMs+500);
  assert.equal(css['--duration'],cueMs+'ms');
  assert.match(panel.innerHTML,/09 号 受到 1 点反伤/);
  assert.deepEqual(audio,[2]);
  assert.ok(panel.open);
  motion.sync(view(3),s);
  assert.equal(panel.open,false);
});

test('自定义动画按房间时长播放，最短时长直接显示完整结果，重看也按新时长关闭',t=>{
  const {motion,panel,tick,css,audio}=setup(t);
  const rules={cueMs:700,resultMs:500};
  const stage={...view(2,{event:cue(15,b,c,'代替迎战'),index:0,total:1}),deadline:700,forestRules:rules};
  motion.sync(stage,view(1));
  assert.equal(css['--duration'],'700ms');
  assert.match(panel.innerHTML,/data-quick/);
  tick(700);
  const next={...view(3,first),deadline:1200,forestRules:rules};
  motion.sync(next,stage);
  assert.equal(css['--duration'],'500ms');
  tick(500);
  assert.deepEqual(audio,[15,'loss']);
  assert.ok(panel.open);
  const last={...view(4),forestRules:rules};
  motion.sync(last,next);
  motion.replay(last,0);
  tick(499);
  assert.ok(panel.open);
  tick(1);
  assert.equal(panel.open,false);
});
