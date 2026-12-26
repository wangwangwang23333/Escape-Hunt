'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const settle=require('../server/settle.cjs');
const {highlights,highlightsHTML}=require('../public/highlights.js');

const categories=['药片','果汁','肾上腺素','水粮'];
const sorted=values=>[...values].sort((a,b)=>a-b);

function result(round,rations,items){
  return {
    round,notice:'',flags:[],
    scores:[{seat:1,score:7},{seat:2,score:6},{seat:5,score:5},{seat:9,score:4}],
    report:['房间效果已结算','未发生战斗','未发生暗影吸血','无火箭筒袭击',
      '没有新增毒气楼层',rations,items,'没有新增暗影']
  };
}

function sample(){
  const history=[
    result(1,'首轮免交水粮',
      '1 号使用药片；1 号使用药片；2 号使用果汁（6 点）；5 号使用肾上腺素'),
    result(2,'1 号交水；2 号交水和粮食；5 号免交；9 号交水和粮食',
      '2 号使用果汁（2 点）；2 号使用果汁（5 点）；5 号使用药片；9 号使用果汁（6 点）'),
    result(3,'1 号交粮食；2 号交水和粮食；5 号未交；9 号交水和粮食',
      '1 号使用肾上腺素；2 号使用药片；5 号使用药片；5 号使用肾上腺素')
  ];
  const players=[{seat:9,name:'青梨'},{seat:5,name:'<b>桃&杏</b>'},{seat:1,name:'桂花'},{seat:2,name:'橘子'}];
  const ranks=history.at(-1).scores.map(({seat,score},i)=>({seat,hp:score,score:9-i,rank:i+1}));
  return {guided:true,phase:'ended',round:3,rounds:3,players,history,checks:{ended:true,report:history.at(-1).report,ranks}};
}

function expectAward(awards,key,count,seats){
  const matches=awards.filter(entry=>entry.key===key);
  assert.equal(matches.length,1,key);
  const [winner]=matches;
  assert.equal(winner.count,count,key);
  assert.deepEqual(sorted(winner.seats),sorted(seats),key);
}

test('终局按使用张数统计，同轮多张分别计入，并列榜首完整保留，稀疏座号不受名单顺序影响',()=>{
  const state=sample();
  const before=structuredClone(state);
  const list=highlights(state);
  expectAward(list,'药片',2,[1,5]);
  expectAward(list,'果汁',3,[2]);
  expectAward(list,'肾上腺素',2,[5]);
  expectAward(list,'水粮',2,[2,9]);
  assert.deepEqual(state,before);
  assert.deepEqual(highlights(state),list);
});

test('绝地反击首轮与出生战后生命对比，后续只比上轮，缺失旧记录不推算',()=>{
  const state=sample();
  state.checks.opening={scores:[{seat:5,hp:3,loss:7},{seat:1,hp:4,loss:6}]};
  expectAward(highlights(state),'逆转',3,[1]);
  state.history[1].scores.find(p=>p.seat===2).score=9;
  expectAward(highlights(state),'逆转',3,[1,2]);
  delete state.checks.opening;
  expectAward(highlights(state),'逆转',3,[2]);
  state.history.splice(0,1);
  state.checks.opening={scores:[{seat:2,hp:2,loss:8}]};
  assert.equal(highlights(state).some(p=>p.key==='逆转'),false);
});

test('同轮结算被重复收录只算一次，最后一轮在当前报告中再次出现也不重复累计',()=>{
  const state=sample();
  state.history.push(structuredClone(state.history[0]),structuredClone(state.history[1]));
  const list=highlights(state);
  expectAward(list,'药片',2,[1,5]);
  expectAward(list,'果汁',3,[2]);
  expectAward(list,'肾上腺素',2,[5]);
  expectAward(list,'水粮',2,[2,9]);
});

test('同一人单轮齐交最多记一次，缺失报告、名单外座号及自由文本不产生荣誉',()=>{
  const state=sample();
  state.history=[
    {round:1,notice:'9 号使用药片'},
    result(2,'2 号交水和粮食；2 号交水和粮食；8 号交水和粮食','8 号使用药片；9 号使用药片的计划已撤回'),
    result(3,'1 号交水和粮食；2 号未交','有人说：5 号使用肾上腺素；8 号使用果汁（5 点）')
  ];
  const list=highlights(state);
  expectAward(list,'水粮',1,[1,2]);
  assert.deepEqual(list.filter(row=>['药片','果汁','肾上腺素'].includes(row.key)),[]);
  state.history=[];
  assert.deepEqual(highlights(state),[]);
  assert.equal(highlightsHTML(state),'');
});

test('只交水、只交粮、未交和免交均不计齐交，空分类不产生零次荣誉',()=>{
  const state=sample();
  state.history=[
    result(1,'首轮免交水粮','没有使用公开结算道具'),
    result(2,'1 号交水；2 号交粮食；5 号未交；9 号免交','没有使用公开结算道具'),
    result(3,'1 号交粮食；2 号交水；5 号免交；9 号未交','没有使用公开结算道具')
  ];
  // Announcements and other steps can contain words resembling a valid record.
  state.history[0].report[3]='5 号使用果汁（1 点）';
  state.history[1].report[4]='2 号交水和粮食';
  state.history[2].report[0]='1 号使用药片；2 号使用肾上腺素';
  state.history[2].notice='2 号交水和粮食；1 号使用药片';
  state.notice='9 号使用果汁（6 点）';
  assert.deepEqual(highlights(state).filter(row=>categories.includes(row.key)),[]);
  state.history[2].report[5]='1 号交粮食；2 号交水；5 号交水和粮食；9 号未交';
  expectAward(highlights(state),'水粮',1,[5]);
});

test('对局尚未结束、从终局退回结算和手动局都不提前展示荣誉',()=>{
  const state=sample();
  assert.ok(highlights(state).some(row=>row.key==='药片'));
  assert.ok(highlightsHTML(state));
  for(const phase of ['lobby','talk','turn','rations','items','dice','review']){
    state.phase=phase;
    assert.deepEqual(highlights(state),[],phase);
    assert.equal(highlightsHTML(state),'',phase);
  }
  state.phase='ended';
  for(const guided of [false,undefined,null,0]){
    state.guided=guided;
    assert.deepEqual(highlights(state),[]);
    assert.equal(highlightsHTML(state),'');
  }
});

test('统计和完整榜均不访问公告、职业、背包和私人记录，获奖昵称按文本转义',()=>{
  const state=sample();
  const deny=(object,keys)=>{
    for(const key of keys)Object.defineProperty(object,key,{
      enumerable:true,get(){throw Error('荣誉统计访问了 '+key)}
    });
  };
  deny(state,['sheet','private','game','notice','recoveryCode']);
  deny(state.checks,['report','dice']);
  for(const player of state.players)deny(player,['job','notes','plan','bag']);
  for(const round of state.history)deny(round,['notice','private','sheet']);
  const list=highlights(state);
  expectAward(list,'药片',2,[1,5]);
  const html=highlightsHTML(state);
  for(const name of ['桂花','橘子','青梨','&lt;b&gt;桃&amp;杏&lt;/b&gt;'])assert.ok(html.includes(name),name);
  assert.doesNotMatch(html,/<b>桃&杏<\/b>/);
});

test('直接使用后端产生的第六和第七步，饮品师给别人喝的果汁记在使用者名下',t=>{
  t.mock.method(crypto,'randomInt',max=>{assert.equal(max,3);return 1;});
  const players=new Map(),sheets=new Map();
  for(const [seat,location,job,use] of [
    [1,'103','饮品师',['果汁','水']],
    [2,'104','雇佣兵',['药片','药片','水','粮食']],
    [5,'B301','暗影使者',['肾上腺素','粮食']]
  ]){
    const id='p'+seat;
    players.set(id,{id,seat,name:'手机'+seat,score:7});
    sheets.set(id,{seat,location,job,hp:7,lastHp:7,power:3,speed:3,load:4,bag:use.slice(),bundle:[],
      shadow:false,infect:0,blood:0,log:[],plan:{use,forecast:[],juice:seat===1?[{to:5,faces:[1,6,4]}]:[]}});
  }
  const room={players,sheets,examples:[],round:2,rounds:2,hazards:[],
    game:{stock:{B701:[]},blocked:[],safe:[],spent:[],ranks:[]}};
  assert.equal(settle.resolve(room),'review');
  assert.match(room.report[5],/2 号交水和粮食/);
  assert.match(room.report[6],/1 号使用果汁（6 点）/);
  const state={guided:true,phase:'ended',round:2,rounds:2,players:[...players.values()],
    history:[result(1,'首轮免交水粮','没有使用公开结算道具'),
      {round:2,report:room.report,scores:[...players.values()].map(({seat,score})=>({seat,score}))}],
    checks:{ended:true,report:room.report,ranks:room.game.ranks}};
  const list=highlights(state);
  expectAward(list,'药片',2,[2]);
  expectAward(list,'肾上腺素',1,[5]);
  expectAward(list,'果汁',1,[1]);
  expectAward(list,'水粮',1,[2]);
});
