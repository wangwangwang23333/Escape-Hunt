'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {board,phoneView}=require('../public/views.js');
const {defaults}=require('../public/match-settings.js');
const {dealPanel,turnBadge}=require('../public/initiative.js');
const {hpGrid}=require('../public/settlement.js');
const {recapData,recapHTML}=require('../public/recap.js');
const {notebook}=require('../public/notebook.js');
const {highlights}=require('../public/highlights.js');
const {ranking}=require('../public/play.js');

const order=Array.from({length:10},(_,i)=>i+1);
const players=order.map(seat=>({id:'p'+seat,name:'玩家'+seat,seat,score:11-seat,ready:seat!==10}));
const base={me:'p10',players,phase:'lobby',code:'1234',capacity:10,guided:true,order,finished:[],
  round:2,rounds:6,current:1,flags:[],notice:'',history:[],checks:{shadows:[],infected:[]}};
const hp=players.map(({seat,score})=>({seat,hp:score,delta:score-10}));

test('满座后手机、主持台和投屏均列十席，默认职业能开局，自选不足仍要求补齐',()=>{
  const host=prefs=>board(base,true,{lan:false},'',prefs);
  const phone=phoneView(base),screen=board(base,false,{lan:false},'',defaults);
  assert.equal(phone.match(/data-act="seat"/g).length,10);
  assert.match(phone,/aria-label="10 号我的座位"/);
  assert.doesNotMatch(phone,/点空座换位/);
  assert.equal(screen.match(/class="person filled"/g).length,10);
  assert.match(screen,/玩家10/);
  assert.doesNotMatch(screen,/催眠师|data-act="remove"/);
  assert.equal(host(defaults).match(/data-act="remove"/g).length,10);
  assert.match(host(defaults),/data-act="start"/);
  assert.doesNotMatch(host(defaults),/还需选/);
  assert.match(host({...defaults,jobs:defaults.jobs.slice(1)}),/还需选 2 个职业/);
});

test('第十张顺位牌可以翻开并标记为本人，行动顺序覆盖十席',()=>{
  const s={...base,phase:'talk',sheet:{seat:10},initiative:{pending:true,revealed:[]}};
  const deck=dealPanel(s);
  assert.equal(deck.match(/data-act="drawSeat"/g).length,10);
  assert.match(deck,/--cols:5/);
  assert.match(deck,/data-id="9"\s+aria-label="抽取第 10 张顺位牌背"/);
  s.initiative.revealed.push({seat:10,back:9,rank:10});
  assert.match(dealPanel(s),/aria-label="10 号，第 10 位"[^>]*><b>10<\/b><span>我/);
  s.initiative.pending=false;
  assert.match(turnBadge(s),/class="self">10<\/i>/);
});

test('十席水粮与生命结算、荣誉、终局第十名均保留 10 号',()=>{
  const report=['房间效果已结算','未发生战斗','未发生暗影吸血','无火箭筒袭击','没有新增毒气楼层',
    '1 号交水；10 号交水和粮食','10 号使用果汁（6 点）；10 号使用药片','无人死亡'];
  const checks={...base.checks,report,hpSteps:Array(8).fill(hp)};
  const review=recapData({...base,phase:'review',checks},true);
  const html=recapHTML(review,{index:5,paused:true});
  assert.match(html,/交齐水粮<\/b><span>10 号/);
  assert.equal(html.match(/data-seat=/g).length,10);
  assert.match(html,/mine" data-seat="10"/);
  assert.equal(hpGrid([...hp,{seat:11,hp:9,delta:0}]),'');
  const ranks=hp.map(({seat,hp})=>({seat,rank:seat,hp,score:10-seat}));
  const end={...base,phase:'ended',history:[{round:2,report}],checks:{...checks,ranks}};
  const honors=highlights(end);
  assert.deepEqual(honors.map(h=>h.key),['果汁','药片','水粮','好运']);
  for(const award of honors)assert.deepEqual(award.seats,[10]);
  assert.match(recapHTML(recapData(end),{index:0,paused:true}),/第 10 名.*玩家10.*0 分/s);
  assert.match(ranking(end),/data-rank="10".*玩家10.*0 分/s);
  assert.equal(recapData({...end,checks:{ranks:[{...ranks[9],seat:11}]}}),null);
});

test('十人笔记重开后能读出包含十个座位的记录和 10 号数值',()=>{
  const notes=JSON.stringify({floorNotes:1,entries:[['全场观察',2,order,0]],stats:[[10,2,1,15,null,null]]});
  const html=notebook({...base,phase:'turn',private:{notes}});
  assert.match(html,/data-nb-text[^>]*>\s*全场观察<\/textarea>/);
  assert.equal(html.match(/class="nb-portrait/g).length,10);
  assert.match(html,/战15/);
});
