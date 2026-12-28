'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const sheets=require('../server/sheets.cjs');

const bartender='饮品师', regular='雇佣兵';
const pair=['刀','刀'];
const none={juice:0,choices:[],pills:0,adrenaline:false};
function table(job=bartender,{itemStage=true}={}){
  const ids=['owner','guest','other'];
  const room={
    round:1,rounds:6,phase:'talk',current:null,finished:[],order:[1,2,3],version:1,
    players:new Map(ids.map((id,i)=>[id,{id,seat:i+1}])),
    personal:new Map(ids.map((id,i)=>[id,{job:[job,'意见领袖','暗影使者'][i]}])),
    examples:[],sheets:new Map(),game:{interactive:true,itemStage},hazards:[]
  };
  sheets.init(room);sheets.onRound(room);
  ids.forEach((id,i)=>sheets.modify(room,id,{
    op:'build',location:['103','B103','B303'][i],power:3,speed:3,load:4
  }));
  const [owner,guest,other]=room.sheets.values();
  if(job===regular)owner.bag.push(room.game.stock.B601.pop());
  for(const p of [owner,guest]){
    p.hp=7;
    p.bag.push(...pair);
    p.bundle.push([...pair]);
  }
  room.phase='turn';room.current=1;
  const act=data=>sheets.modify(room,'owner',data);
  act({op:'move',path:['104']});
  function stage(phase){room.phase=phase;room.version++;return phase}
  function begin(){
    room.finished=[1,2,3];
    return stage(sheets.resolve(room));
  }
  function items(data={},id='owner'){
    sheets.chooseItems(room,id,{...none,...data,expectedVersion:room.version});
    room.version++;
  }
  function next(force=false){
    return stage(sheets.continueSettlement(room,force));
  }
  function confirm(choices){
    items({juice:1,choices});items({},'guest');items({},'other');
    assert.equal(next(),'dice');
  }
  const die=()=>sheets.summary(room).dice;
  function roll(by='owner',id=die().id){
    sheets.rollDice(room,by,id);
    room.version++;
    return die().result;
  }
  return {room,owner,guest,other,act,begin,items,next,confirm,die,roll};
}

// Mock only the server's draw. The argument list is part of the assertion:
// 1..6 for a full die versus an index into the three submitted faces.
function dice(t){
  const waiting=[];
  const draw=t.mock.method(crypto,'randomInt',(...args)=>{
    const expected=waiting.shift();
    assert.ok(expected,'未轮到掷骰时产生了随机结果');
    assert.deepEqual(args,expected.args);
    return expected.value;
  });
  t.after(()=>assert.deepEqual(waiting,[]));
  return {
    six:value=>waiting.push({args:[1,7],value}),
    three:value=>waiting.push({args:[3],value}),
    count:()=>draw.mock.callCount()
  };
}

function effect(room,p,n,priorHP=7){
  assert.deepEqual([p.power,p.speed,p.load,p.hp],[
    n===3?4:3,n===4?4:3,n===5?5:4,n===6?Math.min(10,priorHP+2):priorHP
  ]);
  assert.deepEqual(p.bundle,n===1?[]:[pair]);
  assert.deepEqual(room.game.stock[p.location],n===1?pair:[]);
  assert.deepEqual(p.bag,n===1?[]:pair);
  assert.equal([...room.players.values()].find(v=>v.seat===p.seat).score,p.hp);
}
function privateChoices(room){
  assert.doesNotMatch(JSON.stringify(sheets.summary(room)),
    /"faces"|"choices"|"juice"|"queue"|"job"|饮品师|雇佣兵/);
}
function rejected(f){
  assert.throws(f,error=>[400,403,409].includes(error.status));
}

for(const job of [regular,bartender]){
  test(job+'不指定点数时，行动预约与第七步都用六面骰，逐点核对受益者、丢牌、能力与生命',t=>{
    const rng=dice(t);
    for(const itemStage of [false,true])for(let n=1;n<=6;n++){
      const {room,owner,guest,act,begin,confirm,die,roll,next}=table(job,{itemStage});
      const special=job===bartender;
      const person=special?guest:owner;
      const choices=special?[{to:2,faces:null}]:[];
      const before=rng.count();
      if(itemStage){
        assert.equal(begin(),'items');
        confirm(choices);
        assert.deepEqual(owner.plan.items.choices,choices);
      }else{
        act(special?{op:'juice',...choices[0]}:{op:'use',item:'果汁',count:1});
        assert.deepEqual(owner.plan.juice,choices);
        assert.equal(begin(),'dice');
      }
      assert.deepEqual([die().seat,die().target,die().result],[1,person.seat,null]);
      assert.deepEqual(room.game.spent,[]);
      assert.equal(rng.count(),before);
      privateChoices(room);
      rejected(()=>roll('other'));
      assert.equal(rng.count(),before);
      rng.six(n);
      assert.equal(roll(),n);
      effect(room,person,n);
      if(special)assert.deepEqual(owner.bag,['果汁',...pair]);
      else assert.deepEqual(guest.bag,pair);
      assert.deepEqual(room.game.spent,['果汁']);
      rejected(()=>roll('host'));
      assert.equal(next(),'review');
      assert.equal(rng.count(),before+1);
      assert.ok(room.report[6].includes(n+' 点'));
      privateChoices(room);
    }
    assert.equal(rng.count(),12);
  });
}

test('饮品师选三张后只在这三张内随机，按提交顺序取下标 0、1、2，两组覆盖全部点数',t=>{
  const rng=dice(t);
  for(const faces of [[4,1,6],[2,5,3]])for(let index=0;index<3;index++){
    const {room,owner,guest,begin,confirm,roll,next}=table();
    assert.equal(begin(),'items');
    confirm([{to:2,faces}]);
    privateChoices(room);
    rng.three(index);
    assert.equal(roll('host'),faces[index]);
    effect(room,guest,faces[index]);
    assert.equal(next(),'review');
    assert.deepEqual(owner.bag,['果汁',...pair]);
    assert.deepEqual(room.game.spent,['果汁']);
  }
  assert.equal(rng.count(),6);
});

test('两瓶混用，未确认时保留普通骰和三选一的先后次序，不可重用上一瓶的编号',t=>{
  const rng=dice(t);
  const {room,owner,guest,act,begin,die,roll,next}=table();
  owner.hp=9;
  act({op:'juice',to:1,faces:null});
  act({op:'juice',to:2,faces:[2,3,5]});
  assert.equal(begin(),'items');
  assert.equal(next(true),'dice');
  const first=die().id;
  assert.deepEqual([die().target,die().index],[1,1]);
  rng.six(6);
  assert.equal(roll(),6);
  assert.equal(owner.hp,10);
  assert.equal(next(),'dice');
  assert.notEqual(die().id,first);
  assert.deepEqual([die().target,die().index],[2,2]);
  rejected(()=>roll('host',first));
  rng.three(2);
  assert.equal(roll(),5);
  assert.equal(guest.load,5);
  assert.equal(next(),'review');
  assert.deepEqual(room.game.spent,['果汁','果汁']);
  assert.deepEqual(owner.bag,pair);
  assert.equal(rng.count(),2);
});

test('第七步可改掉行动时的三张预选，掷出一点丢弃其余果汁，不再为失去的瓶子投骰',t=>{
  const rng=dice(t);
  const {room,owner,guest,act,begin,items,roll,next}=table();
  act({op:'juice',to:2,faces:[3,4,5]});
  assert.equal(begin(),'items');
  items({juice:2,choices:[{to:1,faces:null},{to:2,faces:[1,2,3]}]});
  assert.equal(next(true),'dice');
  rng.six(1);
  assert.equal(roll(),1);
  assert.deepEqual(owner.bag,[]);
  assert.deepEqual(room.game.stock[owner.location],['果汁',...pair]);
  assert.equal(next(),'review');
  assert.deepEqual(room.game.spent,['果汁']);
  assert.deepEqual(guest.bag,pair);
  assert.equal(rng.count(),1);
});

test('饮品师同轮不可重复选人，目标非法、重复卡面或超量均不改计划',t=>{
  const rng=dice(t);
  const {room,owner,other,act,begin,items}=table();
  other.shadow=true;
  const invalid=[{to:2},{to:3,faces:null},{to:0,faces:null},{to:'2',faces:null},{faces:null},
    ...[[],[1],[1,2],[1,2,3,4],[1,2,2],[1,2,0],[1,2,7],[1,2,-1],[1,2,3.5],[1,2,'3'],
      [1,2,null],['1','2','3'],1,'',false,{}].map(faces=>({to:2,faces}))];
  const original=structuredClone(owner.plan);
  for(const choice of invalid)rejected(()=>act({op:'juice',...choice}));
  assert.deepEqual(owner.plan,original);
  act({op:'juice',to:2,faces:null});
  rejected(()=>act({op:'juice',to:2,faces:[1,3,5]}));
  assert.deepEqual(owner.plan.juice,[{to:2,faces:null}]);
  act({op:'juice',to:1,faces:[1,3,5]});
  const both=[{to:2,faces:null},{to:1,faces:[1,3,5]}];
  rejected(()=>act({op:'juice',to:2,faces:null}));
  assert.deepEqual(owner.plan.juice,both);
  assert.deepEqual(owner.plan.use,['果汁','果汁']);
  act({op:'juice',cancel:true});
  assert.deepEqual([owner.plan.use,owner.plan.juice],[[],[]]);
  assert.equal(begin(),'items');
  const saved={juice:1,choices:[{to:2,faces:null}]};
  items(saved);
  for(const choice of invalid)rejected(()=>items({juice:1,choices:[choice]}));
  rejected(()=>items({juice:1,choices:[]}));
  rejected(()=>items({juice:2,choices:[saved.choices[0],{to:2,faces:[1,3,5]}]}));
  rejected(()=>items({juice:2,choices:[saved.choices[0],{to:2,faces:[3,4,3]}]}));
  rejected(()=>items({juice:3,choices:[]}));
  assert.deepEqual(owner.plan.items,{...none,...saved});
  items({juice:2,choices:both});
  rejected(()=>items({juice:3,choices:[...both,both[0]]}));
  assert.deepEqual(owner.plan.items,{...none,juice:2,choices:both});
  assert.deepEqual(room.game.spent,[]);
  assert.equal(rng.count(),0);
});

test('普通玩家不能用饮品师入口或选择列表指定目标和点数',()=>{
  const {act,owner,begin,items}=table(regular);
  const faces=[2,4,6];
  for(const choice of [{to:2,faces:null},{to:2,faces}]){
    rejected(()=>act({op:'juice',...choice}));
  }
  assert.deepEqual(owner.plan.use,[]);
  assert.equal(begin(),'items');
  for(const extra of [{choices:[{to:2,faces:null}]},{choices:[{to:2,faces}]}]){
    rejected(()=>items({juice:1,...extra}));
  }
  assert.equal(owner.plan.items,null);
  items({juice:1});
  assert.deepEqual(owner.plan.items,{...none,juice:1});
});

test('普通玩家额外传入顶层点数或目标也不改变骰子范围、结算对象和实际效果',t=>{
  const rng=dice(t);
  for(const itemStage of [false,true]){
    const {room,act,owner,guest,begin,items,die,roll,next}=table(regular,{itemStage});
    const extra={to:2,target:2,faces:[2,4,6],result:6};
    if(itemStage){
      assert.equal(begin(),'items');
      items({juice:1,...extra});
      assert.deepEqual(owner.plan.items,{...none,juice:1});
      assert.equal(next(true),'dice');
    }else{
      act({op:'use',item:'果汁',count:1,...extra});
      assert.deepEqual(owner.plan.juice,[]);
      assert.equal(begin(),'dice');
    }
    assert.deepEqual([die().seat,die().target],[1,1]);
    rng.six(3);
    assert.equal(roll(),3);
    effect(room,owner,3);
    assert.deepEqual([guest.hp,guest.power],[7,3]);
    assert.equal(next(),'review');
  }
  assert.equal(rng.count(),2);
});
