'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {pressure,vote,nextGoal,chooseSite}=require('../server/bot-plan.cjs');
const {byFloor}=require('../public/routes.mjs');

function board(fields={},state={}) {
  const room={players:new Map([['rival',{seat:1,id:'rival',score:10}]]),examples:[],
    game:{},round:2,rounds:6,history:[],hazards:[],...state};
  const s={seat:2,speed:3,location:'B104',hp:10,bag:[],gas:[],plan:{},job:'富豪',...fields};
  return {room,s};
}

test('同一起点按上交后可维持的轮数保留餐厅，余粮充足或末轮时允许进攻 B2',()=>{
  const {room,s}=board({load:6},{round:4});
  for (const bag of [[],['水','粮食'],['水','粮食','水','粮食'],['水','粮食','水','粮食','水','粮食']]) {
    s.bag=bag;
    const goal=nextGoal(room,s);
    if(bag.length<=2){
      assert.equal(goal,'B204');
      assert.notEqual(vote(room,s,goal),'B2');
    }else{
      assert.equal(goal,'B107');
      if (bag.length===4) assert.notEqual(vote(room,s,goal),'B2');
      else assert.equal(vote(room,s,goal),'B2');
    }
  }
  room.round=6;
  assert.equal(nextGoal(room,s),undefined);
  s.bag=[];
  assert.equal(vote(room,s),'B2');
});

test('相同局面没有随机散票，公开职业或公开交战地点改变威胁估计，隐藏资料不参与',()=>{
  const {room,s}=board({location:'B601'},{round:1});
  for(const key of ['sheets','personal','undo'])Object.defineProperty(room,key,{get(){throw Error(key)}});
  for(const key of ['stock','safe','blocked','botGoals'])Object.defineProperty(room.game,key,{get(){throw Error(key)}});
  for(let i=0;i<12;i++)assert.equal(vote(room,s),'2F');
  room.game.publicJobSeats=new Map([['rival','雇佣兵']]);
  assert.equal(vote(room,s),'B1');
  assert.equal(chooseSite(room,s),'B107');
  const initial=pressure(room,s);
  room.round=2;
  const quiet=pressure(room,s);
  room.history=[{round:1,report:['','B106 乱斗']}];
  assert.ok(pressure(room,s).B107>quiet.B107);
  assert.ok(initial.B107>quiet.B107);
});

test('血量低的对手可能抢药，自己重伤时优先保留能到达的药房，配合催眠精确投票',()=>{
  const {room,s}=board({location:'B204',hp:3,speed:4},{round:4});
  room.players.get('rival').score=2;
  room.players.set('third',{seat:3,score:3});
  assert.equal(chooseSite(room,s),'B301');
  const goal=nextGoal(room,s);
  assert.equal(goal,'B301');
  assert.notEqual(vote(room,s,goal),'B3');
  s.plan.hypnosisTarget={to:1,room:'B603'};
  assert.equal(vote(room,s,goal),'B6');
});

test('不会投自己或补齐大仓库的毒气，确实只剩一个合法选项时正常提交',()=>{
  const {room,s}=board({location:'B501'});
  room.hazards=['B5'];
  assert.notEqual(vote(room,s),'B4');
  room.hazards=Object.keys(byFloor).filter(x=>x!=='B4');
  assert.equal(vote(room,s),'B4');
  room.hazards.push('B4');
  assert.equal(vote(room,s),undefined);
});
