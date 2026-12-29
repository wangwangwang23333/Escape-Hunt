'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {esc}=require('../public/shared.js');
const {randomUUID}=require('node:crypto');
const {forestPhone,forestPhoneAction,concealForest}=require('../public/forest-phone.js');
const engine=require('../server/forest.cjs');
const {defaultForestRules}=require('../public/forest-rules.js');

// Follow the browser contract. Only tap enabled controls, and read every
// private view through the server even when several seats share a test.
function table(count=14){
  const players=new Map(Array.from({length:count},(_,i)=>{
    const id='p'+i;
    return [id,{name:'<玩家'+i+'>',seat:i+1,id,ready:true}];
  }));
  const room={players,requests:new Map(),game:{},prefs:{forest:{...defaultForestRules,autoHunt:true}}};
  engine.start(room);
  const f=room.game.forest,people=f.people;
  const current=()=>people.find(p=>p.id===f.actor);
  const tick=()=>engine.timeout(room);
  const state=p=>({gameId:'forest',code:'8888',round:f.round,phase:room.phase,deadline:room.deadline,me:p.id,
    players:[...room.players.values()],forestRules:room.prefs.forest,forest:engine.project(f,p.id)});
  const draw=p=>forestPhone(state(p));
  const send=(p,op,fields={})=>engine.act(room,p.id,{op,...fields,match:f.match,step:f.step,nonce:randomUUID()});
  const controls=p=>[...draw(p).matchAll(/<button[^>]*data-act="fp\w+"[^>]*>/g)]
    .filter(([tag])=>!tag.includes(' disabled')).map(([tag])=>
      Object.fromEntries([...tag.matchAll(/data-(\w+)="([^"]*)"/g)].map(([,k,v])=>[k,v])));
  async function tap(p,name,id=''){
    const control=controls(p).find(c=>c.act==='fp'+name&&c.id===String(id));
    assert.ok(control,name+' '+id+' should be selectable in '+f.stage+' by '+p.name);
    await forestPhoneAction(state(p),control,(op,fields)=>{
      if(op)send(p,op,fields);
      draw(p);
    },assert.fail);
  }
  return {room,f,people,current,tick,state,draw,controls,tap,send};
}

test('手机默认隐藏身份，点开身份、手牌和公开座位时保留选择，淘汰不公开其他身份',async()=>{
  const {draw,tap,people:[a,b]}=table();
  a.identity='♦J';b.identity='♠K';
  b.death={index:1,reason:'剧毒',round:1};b.hp=0;
  assert.doesNotMatch(draw(a),/♦J|♠K|<玩家/);
  await tap(a,'Reveal');
  await tap(a,'Cards');
  await tap(a,'Roster');
  assert.match(draw(a),/♦J/);
  assert.match(draw(a),/aria-label="14 号卡，1 张"/);
  assert.doesNotMatch(draw(a),/×1/);
  assert.match(draw(a),/class="fc-suit fc-red"/);
  concealForest();
  assert.doesNotMatch(draw(a),/♦J|fp-cards/);
  assert.match(draw(a),/&lt;玩家/);
  assert.doesNotMatch(draw(a),/♠K|<玩家/);
  assert.match(draw(b),/第 1 轮出局/);
  b.death.reason='对决落败';
  assert.doesNotMatch(draw(b),/对决落败/);
  assert.doesNotMatch(draw(b),/fpTrade|fpDone|♠K/);
});

test('交易中因物种消亡出局，手机退出报价页并保留观战入口',async()=>{
  const {draw,tap,people:[a,b]}=table();
  await tap(a,'Trade');
  await tap(a,'Pick',b.id);
  assert.match(draw(a),/发送报价/);
  a.death={index:1,reason:'物种消亡',round:1};a.hp=0;
  assert.match(draw(a),/第 1 轮出局/);
  assert.doesNotMatch(draw(a),/发送报价|我付出|我收到/);
});

test('人机用图标区分，选人、笔记、交易和座位名单保留昵称与迎战状态',async()=>{
  const {noteRows}=require('../public/forest-notes.js');
  for(const count of [6,10,14]){
    const {state,people:[a]}=table(count);
    const s=state(a),f=s.forest,p=f.people[1];
    Object.assign(p,{bot:true,name:'人机·松子'});
    f.people[2].name='人机·真人';
    const draw=()=>forestPhone(s);
    const tap=(act,id='')=>forestPhoneAction(s,{act,id},()=>{},assert.fail);
    await tap('fpTrade');
    assert.match(draw(),/class="fc-bot" role="img" aria-label="人机".*?<\/span>松子<\/bdi>/);
    assert.match(draw(),/<bdi>人机·真人<\/bdi>/);
    assert.match(noteRows(s,{cells:{}}),/class="fc-bot".*?<\/span>松子<\/bdi>/);
    await tap('fpPick',p.id);
    assert.match(draw(),/人机只考虑等值交换/);
    assert.match(draw(),/data-act="fpOffer"[^>]* disabled/);
    await tap('fpCard','1');
    assert.doesNotMatch(draw(),/data-act="fpOffer"[^>]* disabled/);
    Object.assign(f,{stage:'hunt',actor:s.me,step:f.step+1});
    f.self.legal=[p.id];
    p.defended=true;
    await tap('fpRoster');
    const html=draw();
    assert.match(html,/aria-label="02 号，人机·松子，已迎战/);
    assert.equal(html.match(/class="fc-bot"/g).length,2);
    assert.match(html,/松子<\/bdi><span class="fp-fought"/);
  }
});

test('双向报价可以修改，同号卡独立计数，改价后旧确认失效',async()=>{
  const {f,tap,controls,draw,state,people:[a,b,c]}=table();
  a.cards.push(2);a.received=9;
  await tap(a,'Trade');
  await tap(a,'Pick',b.id);
  await tap(a,'Card',2);await tap(a,'Card',2);
  await tap(a,'HP',1);
  await tap(a,'Side','want');await tap(a,'HP',1);
  assert.equal(controls(a).some(c=>c.act==='fpHP'&&c.id==='1'),false);
  assert.match(draw(a),/02 号卡，2 张/);
  await tap(a,'Card',5);await tap(a,'Card',7);
  await tap(a,'Remove',7);
  await tap(a,'Offer');
  const offer=f.offers[0];
  assert.deepEqual(offer.give,{cards:[2,2],hp:1});
  assert.deepEqual(offer.want,{cards:[5],hp:1});
  assert.doesNotMatch(draw(c),/02 号卡，2 张|fpConfirm/);
  const prior=controls(a).find(x=>x.act==='fpConfirm');
  await tap(a,'Confirm',offer.id);
  await tap(b,'Edit',offer.id);await tap(b,'Card',3);await tap(b,'Offer');
  assert.deepEqual(offer.confirmed,[]);
  await forestPhoneAction(state(a),prior,assert.fail,msg=>assert.match(msg,/更新/));
  await tap(a,'Confirm',offer.id);await tap(b,'Confirm',offer.id);
  assert.equal(f.offers.length,0);
  assert.equal(a.cards.filter(n=>n===2).length,0);
  assert.equal(b.cards.filter(n=>n===2).length,3);
  assert.equal(a.received,10);
  assert.match(draw(a),/成交/);
});

test('结束前提醒未绑定，免疫者不能被鹰眼查验，小狼和宿主不可改选，消亡只列本局花色',async()=>{
  const {draw,tap,controls,people:[a,b,c,d]}=table(10);
  a.skills.push(1,7,10,14);b.skills.push(3);
  await tap(a,'Done','yes');
  assert.match(draw(a),/尚未绑定/);
  await tap(a,'Back');await tap(a,'Skill',1);
  assert.equal(controls(a).some(x=>x.act==='fpPick'&&x.id===b.id),false);
  await tap(a,'Pick',c.id);await tap(a,'Use',1);
  assert.equal(a.insight.identity,c.identity);
  assert.ok(draw(a).includes(c.identity));
  await tap(a,'Skill',7);await tap(a,'Pick',c.id);await tap(a,'Use',7);
  assert.equal(a.host,c.id);
  await tap(a,'Skill',14);await tap(a,'Pick',d.id);await tap(a,'Pick',c.id);await tap(a,'Use',14);
  assert.deepEqual(a.wolves,[d.id,c.id]);
  await tap(a,'Skill',10);
  assert.deepEqual(controls(a).filter(x=>x.act==='fpSuit').map(x=>x.id),['♠','♥','♣']);
  await tap(a,'Suit','♣');await tap(a,'Use',10);
  assert.doesNotMatch(draw(a),/data-act="fpSkill"/);
  await tap(a,'Done','yes');assert.ok(a.done);
  await tap(a,'Done','no');assert.ok(!a.done);
});

test('主动选择按点击顺序付款，查验和刷新不打断选择。改向、断尾和下一击逐次回应',async()=>{
  const {f,people:[a,b,c,d,e],controls,draw,tap,tick}=table();
  a.skills.push(13,19,1);b.skills.push(9);c.skills.push(17,15);
  a.identity='♠K';c.identity='♥Q';
  tick();await tap(a,'Pick',a.id);await tap(a,'Select');
  await tap(a,'Pick',b.id);await tap(a,'Pick',d.id);
  await tap(a,'Skill',1);await tap(a,'Pick',d.id);await tap(a,'Use',1);
  await tap(a,'Pick',e.id);
  assert.match(draw(a),/使用<span[^>]+>02<.*04<.*05</);
  assert.doesNotMatch(draw(a),/可选|卡 ×|已选|每个目标/);
  await tap(a,'Select');
  assert.equal(f.stage,'goat');
  assert.equal(controls(a).some(x=>x.act==='fpReact'),false);
  assert.ok(!a.cards.some(n=>[2,4,5].includes(n)));
  await tap(c,'React','yes');
  assert.match(draw(c),/本次损失 2 血/);
  await tap(c,'React','yes');
  assert.equal(c.cards.length,12);
  assert.equal(c.hp,20);
  assert.equal(b.dodged,false);
});

test('竞拍显示实付，抢先出价不会替玩家抬价，迁徙和过期目标采用稳定的玩家标识',async()=>{
  const {tick,f,people:[a,b],draw,controls,send,state,current,tap}=table(8);
  a.skills.push(4);
  while(f.stage!=='auction')tick();
  await tap(a,'Price',3);
  assert.match(draw(a),/实付 1 血/);
  const old=controls(a).find(x=>x.act==='fpBid');
  send(b,'bid',{price:4});
  await forestPhoneAction(state(a),old,assert.fail,msg=>assert.match(msg,/价格已变/));
  assert.doesNotMatch(draw(a),/data-act="fpBid"/);
  await tap(a,'Raise',5);
  await tap(a,'Bid',5);
  assert.doesNotMatch(draw(a),/data-act="fpBid"/);
  while(f.stage!=='move')tick();
  assert.equal(current(),a);
  const target=controls(a).find(x=>x.act==='fpPick'&&x.id===b.id);
  await tap(a,'Pick',b.id);await tap(a,'Select');
  assert.equal(a.seat,2);
  await forestPhoneAction(state(a),target,assert.fail,msg=>assert.match(msg,/下一步/));
});

test('从自由阶段到终局，全部手机按钮可连续完成六段补问，最后公开并列排名',async()=>{
  const {f,tick,current,people,tap,draw}=table(6);
  for(const p of people)p.hp=40;
  for(let i=0;i<180&&f.stage!=='ended';i++){
    if(f.stage==='auction')tick();
    else if(f.stage==='free'){
      for(const p of people)await tap(p,'Done','yes');
    }else{
      const a=current(),retry=f.stage==='retry';
      await tap(a,'Skip');
      if(retry)await tap(a,'Pass');
    }
  }
  assert.equal(f.stage,'ended');
  const html=draw(people[0]);
  assert.match(html,/并列第一/);
  for(const p of people){
    assert.equal(p.hp,13);
    assert.ok(html.includes(p.identity));
    assert.equal(html.split(esc(p.name)).length,2);
  }
});

test('补问提示饥饿，攻击改向只显示当前反应，旧按钮不能对下一击生效',async()=>{
  const {f,people:[a,b,c],draw,controls,state,tap,tick}=table(9);
  a.skills.push(19);
  b.skills.push(9);
  c.skills.push(17);
  a.identity='♠K';c.identity='♥Q';
  tick();await tap(a,'Pick',a.id);await tap(a,'Select');
  assert.match(draw(b),/正在捕食/);
  for(let i=0;i<9;i++)tick();
  assert.match(draw(b),/正在回应补问/);
  assert.match(draw(a),/放弃或超时扣 2 血/);
  await tap(a,'Skip');
  assert.match(draw(a),/确认放弃/);
  await tap(a,'Back');await tap(a,'Pick',b.id);await tap(a,'Select');
  assert.equal(f.stage,'dodge');
  assert.match(draw(b),/转给 03 号/);
  const old=controls(b).find(x=>x.act==='fpReact'&&x.id==='yes');
  await tap(b,'React','yes');
  assert.equal(f.stage,'tail');
  await forestPhoneAction(state(b),old,assert.fail,msg=>assert.match(msg,/下一步/));
  await tap(c,'React','no');
  assert.equal(c.hp,18);
  assert.equal(b.defended,false);
  assert.doesNotMatch(draw(c),/undefined|NaN/);
});

test('额外捕食可选闪避者，但须确认本击会作废，牌照常扣除',async()=>{
  const {f,people:[a,b],draw,tap,tick}=table(10);
  a.skills.push(8);b.skills.push(9);
  while(f.stage!=='extra')tick();
  await tap(a,'Pick',b.id);await tap(a,'Select');
  assert.match(draw(a),/作废/);
  assert.ok(a.cards.includes(b.seat));
  await tap(a,'Risk');
  assert.equal(f.stage,'auction');
  assert.ok(!a.cards.includes(b.seat));
  assert.equal(b.dodged,false);
});

test('绑定目标中途淘汰，清除选择，避免自动缩减小狼人数',async()=>{
  const {people:[a,b,c,d],draw,tap,send}=table();
  a.skills.push(14);b.hp=5;b.identity='♣Q';d.skills.push(10);
  await tap(a,'Skill',14);await tap(a,'Pick',b.id);await tap(a,'Pick',c.id);
  send(d,'skill',{skill:10,suit:'♣'});
  assert.match(draw(a),/目标已淘汰，请重新选择/);
  assert.match(draw(a),/data-act="fpUse"[^>]*disabled/);
  await tap(a,'Pick',c.id);await tap(a,'Use',14);
  assert.deepEqual(a.wolves,[c.id]);
});

test('竞拍没有手动加价时也保留草稿，新高价不直接替换出价按钮',async()=>{
  const {tick,f,people:[a,b],draw,controls,send,tap}=table(6);
  while(f.stage!=='auction')tick();
  assert.match(draw(a),/出价 1 血/);
  send(b,'bid',{price:16});
  assert.doesNotMatch(draw(a),/fpBid|最多出/);
  await tap(a,'Raise',17);
  assert.match(draw(a),/出价 17 血/);
  assert.equal(controls(a).some(c=>c.act==='fpPrice'&&c.id==='1'),false);
});
test('免卡不出现出牌提示，已迎战者有标志，手机能查看自己被谁绑定',async()=>{
  const {tick,current,people,draw,tap}=table(6);
  tick();
  const a=current(),b=people.find(p=>p!==a);
  b.wolves=[a.id];b.host=a.id;b.defended=true;
  await tap(a,'Roster');
  assert.match(draw(a),/已迎战/);
  assert.match(draw(a),/被 .* 号 寄生/);
  assert.match(draw(a),/狼王 .* 号/);
  await tap(a,'Pick',b.id);
  assert.match(draw(a),/直接捕食/);
  assert.doesNotMatch(draw(a),/fc-number|未迎战|跟人走|可选/);
});

test('等待别人时只显示上一击，完整记录从战报进入。自己行动时直接选人',async()=>{
  const {forestLog}=require('../public/forest-log.js');
  const {f,state,tap,people:[me,attacker,defender,other]}=table(10);
  const snapshot=({id,seat,name})=>({id,seat,name});
  const add=(a,d,outcome='win')=>f.events.push({round:1,kind:'duel',text:'对决',people:[a,d].map(snapshot),
    hunt:{n:2,attacker:snapshot(a),defender:snapshot(d),target:snapshot(d),outcome,effects:[]}});
  Object.assign(f,{stage:'hunt',actor:other.id,order:[other.id,me.id]});
  add(me,attacker);add(attacker,other);add(other,defender,'draw');add(attacker,defender,'loss');
  const view=()=>forestPhone(state(me));
  assert.match(view(),/上一击 · 第 1 轮 · 2 点/);
  assert.match(view(),/03 号胜/);
  assert.doesNotMatch(view(),/战平|你赢了|fp-order/);
  assert.match(forestLog(state(me)),/战平/);
  assert.match(forestLog(state(me),'mine'),/你赢了/);
  assert.doesNotMatch(view(),/<玩家/);
  await tap(me,'Roster');
  assert.match(view(),/行动顺序/);
  Object.assign(f,{actor:me.id,index:1,step:f.step+1});
  const html=view();
  assert.match(html,/轮到你.*data-act="fpSelect"/);
  assert.doesNotMatch(html,/上一击|fh-latest|fh-previous|fp-order/);
  Object.assign(f,{actor:null,stage:'result',result:{index:1,total:3},step:f.step+1});
  assert.match(view(),/捕食结果 · 第 2 \/ 3 幕/);
  assert.doesNotMatch(view(),/fpSelect|看身份|手牌|20 血|undefined/);
});

test('战报按击次重看，改向前后均可按玩家筛选，换座后保留当时座号',()=>{
  const {forestLog}=require('../public/forest-log.js');
  const {f,state,people:[a,b,c,d]}=table(10);
  const snap=({id,seat,name})=>({id,seat,name});
  f.events.push({round:1,text:'01 号 战胜 03 号',people:[a,c].map(snap),hunt:{
    attacker:snap(a),target:snap(b),defender:snap(c),outcome:'win',effects:['闪避','断尾','<效果>'],n:2,index:0,total:2
  }},{round:1,text:'04 号 战胜 01 号',people:[d,a].map(snap),hunt:{
    attacker:snap(a),target:snap(d),defender:snap(d),outcome:'loss',effects:['尖刺'],n:2,index:1,total:2
  }});
  [c.seat,d.seat]=[d.seat,c.seat];
  b.receipts.push('弃掉号码卡 8、9');
  const all=forestLog(state(a));
  assert.match(all,/共 2 击/);
  assert.match(forestLog(state(a),'mine'),/进攻 <b>1 胜 1 负 0 平/);
  assert.ok(all.indexOf('data-hit="1"')<all.indexOf('data-hit="0"'));
  assert.match(all,/第 1 击 · 第 1 轮 · 2 点 · 1\/2/);
  assert.match(all,/data-act="forestReplay"[^>]+data-id="0"/);
  assert.match(all,/03<\/b>迎战.*现 04 号/);
  assert.match(all,/原目标 02 号 .*闪避 · 断尾 · &lt;效果&gt;/);
  assert.doesNotMatch(all,/弃掉号码卡|<玩家|<效果>/);
  for(const p of [b,c,d]){
    const mine=forestLog(state(p),'mine');
    assert.match(mine,/共 1 击/);
    if(p===b)assert.match(mine,/另有 1 击未交手/);
    if(p===c)assert.match(mine,/迎战 <b>0 胜 1 负 0 平/);
    assert.equal(mine.includes('data-hit="0"'),p!==d);
    assert.equal(mine.includes('弃掉号码卡'),p===b);
    if(p===b)assert.doesNotMatch(mine,/你赢了|你输了/);
  }
  const screen=state(b);delete screen.forest.self;screen.me=null;
  assert.doesNotMatch(forestLog(screen),/只看我|你赢了|你输了|弃掉号码卡/);
  assert.match(forestLog(screen,'all'),/公开战报 · 按当时座号显示/);
});

test('战平与未交手分开统计，尖刺致死、作废和跳过均不能推断身份胜负',()=>{
  const {forestLog}=require('../public/forest-log.js');
  const {f,state,people:[a,d]}=table(10);
  const snap=({id,seat,name})=>({id,seat,name});
  for(const outcome of ['draw','spike','void','skip']){
    f.events.push({round:1,text:'结算',hunt:{attacker:snap(a),target:snap(d),defender:snap(d),outcome,effects:[]}});
  }
  const mine=forestLog(state(d),'mine');
  assert.match(mine,/迎战 <b>0 胜 0 负 1 平/);
  assert.match(mine,/另有 3 击未交手/);
  assert.match(mine,/已跳过.*已作废.*尖刺出局.*战平/);
  assert.doesNotMatch(mine,/你赢了|你输了/);
});

test('自由行动页默认收起交易对象、技能说明和名单，报价达成前仍可查看其他报价',async()=>{
  const {draw,tap,send,people:[a,b,c]}=table(10);
  a.skills.push(2,5);
  assert.match(draw(a),/发起交易.*我已完成.*座位.*我的技能/);
  assert.doesNotMatch(draw(a),/fpPick|fp-player|嗜血/);
  await tap(a,'Mine');
  assert.match(draw(a),/嗜血/);
  await tap(a,'Roster');
  assert.match(draw(a),/fp-player/);
  assert.equal(draw(a).match(/嗜血/g).length,1);
  await tap(a,'Roster');
  await tap(a,'Trade');
  assert.match(draw(a),/选择交易对象.*fpPick/);
  assert.doesNotMatch(draw(a),/我已完成/);
  await tap(a,'Back');
  const offer={to:a.id,give:{hp:1,cards:[]},want:{hp:0,cards:[2]}};
  send(b,'offer',offer);
  send(c,'offer',offer);
  assert.match(draw(a),/收到报价.*确认报价.*另有 1 笔报价/);
  assert.equal(draw(a).match(/data-act="fpConfirm"/g).length,1);
  await tap(a,'Offers');
  assert.equal(draw(a).match(/data-act="fpConfirm"/g).length,2);
});

test('只显示当前拍品，展开后能查看本轮全部技能，调价不影响展开状态',async()=>{
  const {tick,f,draw,tap,people:[a]}=table(10);
  while(f.stage!=='auction')tick();
  assert.doesNotMatch(draw(a),/fp-lots/);
  assert.match(draw(a),/第 1 \/ 5 项/);
  await tap(a,'Lots');await tap(a,'Price',1);
  assert.match(draw(a),/fp-lots.*出价 2 血/);
  await tap(a,'Lots');
  assert.doesNotMatch(draw(a),/fp-lots/);
});

test('默认捕食计时归零也能操作，手动推进不显示自动超时处罚，等待阶段保留本人资料和公开座位',async()=>{
  const {tick,room,f,people:[a],draw,tap}=table(10);
  a.skills.push(19,1);
  room.prefs.forest=defaultForestRules;
  tick();
  assert.equal(f.stage,'first');
  assert.match(draw(a),/到时仅提醒/);
  assert.doesNotMatch(draw(a),/超时随机/);
  await tap(a,'Pick',a.id);await tap(a,'Select');
  room.deadline=Date.now()-100;
  assert.match(draw(a),/到时仅提醒.*轮到你/);
  await tap(a,'Skip');
  assert.notEqual(f.actor,a.id);
  Object.assign(f,{stage:'retry',actor:a.id,step:f.step+1});
  assert.match(draw(a),/放弃扣 2 血/);
  assert.doesNotMatch(draw(a),/超时/);
  Object.assign(f,{stage:'waiting',actor:null,order:[],step:f.step+1,waiting:{stage:'hunt',round:3,n:5}});
  room.deadline=null;
  assert.match(draw(a),/等待房主开启.*第 3 轮 · 5 点捕食.*看身份.*手牌/);
  assert.doesNotMatch(draw(a),/fpPick|fpSelect|fpSkill|data-time|00:00/);
  await tap(a,'Roster');
  assert.match(draw(a),/fp-player/);
});
