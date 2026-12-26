'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const sheets=require('../server/sheets.cjs');
const {summary}=sheets;
const {infectionBadge,statusBadges,statusLabel,orderSeat}=require('../public/avatars.js');
const {leaderboard}=require('../public/standings.js');
const {header,editOrder}=require('../public/views.js');
const {publicNow,playerTimer}=require('../public/handset.js');
const {notebook}=require('../public/notebook.js');
const {tradeBanner}=require('../public/trade.js');

const state={
  me:'p1',private:{notes:''},code:'4159',phase:'turn',guided:true,round:2,rounds:6,
  players:['青空','可可','松子','北辰'].map((name,i)=>({seat:i+1,id:'p'+(i+1),name,score:10-i})),
  current:2,order:[3,2,1,4],finished:[3],flags:[],notice:'',history:[],
  checks:{shadows:[4],news:[],hazards:[],infected:[[1,2],[2,12],[3,0],[4,3]],
    adrenaline:{active:[1,4],pending:[2,4]}}
};

test('头像状态只读公示，排除无效层数、暗影、未开局、终局和已清除的效果',()=>{
  const s={...state,get sheet(){throw Error('职业')},get private(){throw Error('笔记')}};
  assert.equal(statusLabel(s,1),'感染 2 层，肾上腺素');
  assert.equal(statusLabel(s,2),'感染 12 层，肾上腺素·下轮');
  assert.match(infectionBadge(s,2),/>感染 12 层</);
  assert.equal(statusBadges(s,3),'');
  assert.equal(statusBadges(s,4),'');
  assert.match(orderSeat(s,1,'self'),/01 号 · 感染 2 层，肾上腺素/);
  for(const patch of [{phase:'lobby'},{phase:'ended'},{guided:false},{checks:{}},
      {checks:{infected:[[1,'<img>']]}},{checks:{infected:[],adrenaline:{active:[],pending:[]}}}]) {
    assert.equal(statusBadges({...state,...patch},1),'');
  }
  assert.equal(statusBadges({sheet:{infect:5,boost:true,nextBoost:true}},1),'');
  const double={phase:'dice',checks:{adrenaline:{active:[1],pending:[1]}}};
  assert.equal((statusBadges(double,1).match(/adrenaline-badge/g)||[]).length,1);
  assert.equal(statusLabel(double,1),
    '肾上腺素·续至下轮');
});

test('公屏按座号匹配状态，手机公示、笔记头像、顺位和交易都使用同一标识',()=>{
  const s={...state,me:'screen',get sheet(){throw Error('职业')},get private(){throw Error('笔记')}};
  for(const html of [leaderboard(s,true),leaderboard(s,false),publicNow(state),notebook(state),editOrder(s,s.order)]){
    assert.equal((html.match(/class="infection-badge"/g)||[]).length,2);
    assert.equal((html.match(/class="adrenaline-badge /g)||[]).length,2);
    assert.equal((html.match(/>感染 2 层</g)||[]).length,1);
    assert.equal((html.match(/>感染 12 层</g)||[]).length,1);
    assert.match(html,/>肾上腺素<\/span>/);
    assert.doesNotMatch(html,/肾上腺素·生效|感染 0 层|感染 3 层|感染 ×/);
  }
  assert.match(leaderboard(s,false),/data-seat="2"[^]*?可可[^]*?感染 12 层[^]*?肾上腺素·下轮/);
  assert.match(header(state,false,true),/感染 2 层.*肾上腺素/);
  assert.match(playerTimer(state),/02 号行动中.*感染 12 层.*肾上腺素·下轮/);
  assert.doesNotMatch(playerTimer({...state,current:1}),/seat-badges/);
  assert.match(tradeBanner({...state,phase:'talk',sheet:{seat:1,trades:[{from:2,to:1,item:'顺位卡'}]}}),
    /可可.*感染 12 层.*肾上腺素·下轮/);
});

test('公示按实耗区分生效与下轮，屏蔽背包、预选、暗影和终局',()=>{
  const s={phase:'dice',game:{},sheets:new Map([
    ['p1',{seat:1,job:'富豪',boost:true,nextBoost:true}],
    ['p2',{seat:2,location:'B301',bag:['肾上腺素'],plan:{use:['肾上腺素'],items:{adrenaline:true}}}],
    ['p3',{seat:3,shadow:true,boost:true,nextBoost:true}]
  ])};
  assert.deepEqual(summary(s).adrenaline,{active:[1],pending:[1]});
  assert.doesNotMatch(JSON.stringify(summary(s)),/职业|富豪|B301|肾上腺素|plan|bag|boost/);
  for(const patch of [{game:{ended:true}},{phase:'ended'},{phase:'lobby'}]) {
    assert.deepEqual(summary({...s,...patch}).adrenaline,{active:[],pending:[]});
  }
});

test('连续用药时，等待果汁骰期间只公布已扣掉的剂量，结算后切换至下轮',()=>{
  const room={players:new Map([['a',{seat:1,id:'a'}],['b',{seat:2,id:'b'}]]),examples:[],
    personal:new Map([['a',{job:'雇佣兵'}],['b',{job:'驯兽师'}]]),
    game:{itemStage:true},sheets:new Map(),round:2,rounds:6,version:6,hazards:[]};
  sheets.init(room);
  room.sheets.get('a').nextBoost=true;
  sheets.onRound(room);
  Object.assign(room.sheets.get('a'),{location:'103',bag:['肾上腺素','果汁'],infect:2});
  Object.assign(room.sheets.get('b'),{location:'104',bag:['肾上腺素']});
  room.phase=sheets.resolve(room);
  assert.equal(room.phase,'items');
  room.version++;
  const dose={pills:0,juice:0,choices:[],adrenaline:true,expectedVersion:room.version};
  sheets.chooseItems(room,'a',{...dose,juice:1});
  sheets.chooseItems(room,'b',dose);
  assert.deepEqual(summary(room).adrenaline,{active:[1],pending:[]});
  room.phase=sheets.continueSettlement(room);
  assert.equal(room.phase,'dice');
  const checks=summary(room);
  assert.deepEqual(checks.adrenaline,{active:[1],pending:[1]});
  assert.equal(statusLabel({phase:'dice',checks},1),'感染 2 层，肾上腺素·续至下轮');
  sheets.rollDice(room,'a',checks.dice.id);
  room.phase=sheets.continueSettlement(room);
  assert.deepEqual(summary(room).adrenaline,{active:[],pending:[1,2]});
  room.round++;
  sheets.onRound(room);
  assert.deepEqual(summary(room).adrenaline,{active:[1,2],pending:[]});
  room.round++;
  sheets.onRound(room);
  assert.deepEqual(summary(room).adrenaline,{active:[],pending:[]});
});

test('大屏将职业放在昵称下方，与感染和用药标记同排，暗影仍展示开局职业',()=>{
  const publicJobs=['病毒携带者','富豪','预言家','雇佣兵'];
  const s={...state,publicJobs,players:state.players.map((p,i)=>({...p,job:publicJobs[i]}))};
  for(const host of [false,true]){
    const html=leaderboard(s,host);
    const row=seat=>html.split('data-seat="'+seat+'"')[1].split('</li>')[0];
    assert.match(row(1),/青空<\/bdi><\/span><span class="seat-badges"><bdi class="seat-job"[^>]*>病毒携带者<\/bdi><span class="infection-badge">感染 2 层<\/span><span class="adrenaline-badge active">/);
    assert.match(row(4),/北辰<\/bdi><\/span><span class="seat-badges"><bdi class="seat-job"[^>]*>雇佣兵<\/bdi><\/span>/);
    assert.doesNotMatch(leaderboard({...s,publicJobs:undefined},host),/seat-job|lb-named/);
  }
});
