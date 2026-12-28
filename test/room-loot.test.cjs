'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const sheets=require('../server/sheets.cjs');
const {endChoices}=require('../public/player-turn.js');
const {reveal}=require('../public/cards.js');
const {atlas}=require('../public/atlas.js');
const {dashboard,panes,padLoot}=require('../public/play.js');

function setup(job='私家侦探',location='202'){
  const players=[{seat:1,id:'one',name:'甲'},{seat:2,id:'two',name:'乙'}];
  const r={players:new Map(players.map(p=>[p.id,p])),personal:new Map([['one',{job}],['two',{job:'富豪'}]]),
    examples:[],sheets:new Map(),game:{},hazards:[],phase:'turn',round:4,rounds:6,current:1,order:[1,2],finished:[]};
  sheets.init(r);
  for(const round of [4,5,6]){r.round=round;sheets.onRound(r)}
  const me=r.sheets.get('one');
  for(const x of r.sheets.values()){
    x.location=location;
    Object.assign(x.plan,{moved:true,vote:'B5'});
  }
  const phone=(id='one')=>({players,me:id,guided:true,phase:r.phase,round:r.round,rounds:r.rounds,
    current:r.current,finished:r.finished,order:r.order,sheet:sheets.view(r,id),checks:sheets.summary(r)});
  const act=(op,args={})=>sheets.modify(r,'one',{op,...args});
  const leaveGold=()=>{
    r.current=2;
    sheets.modify(r,'two',{op:'discard',item:'金条'});
    r.current=1;
  };
  return {r,me,phone,act,leaveGold,confirm:()=>endChoices(phone()),bag:()=>panes('bag',phone())[1]};
}

test('手机区分真实库存、随机牌背和抽取上限，抽后与丢弃后同步到当前位置',()=>{
  const {r,me,phone,act,confirm,bag}=setup('暗影使者','B501');
  r.game.stock.B501=[...Array(13).fill('粮食'),'药片'];
  r.game.drawOrder.B501=[...r.game.stock.B501.keys()];
  const check=n=>{
    const label='库存 '+n+' 张';
    for(const html of [dashboard(phone()),bag(),atlas(phone())])assert.ok(html.includes(label),label);
    assert.doesNotMatch(atlas(phone('two'))+dashboard(phone('two')), /库存 \d+ 张/);
  };
  check(14);
  assert.match(dashboard(phone()),/抽卡 · 最多 3 张/);
  assert.equal(bag().match(/name="indices"/g).length,8);
  assert.match(bag(),/已选 0 \/ 3.*库存 14 张/);
  assert.doesNotMatch(bag(),/随机发|随机展示|data-fd-tip/);
  assert.doesNotMatch(bag(),/药片/);
  assert.match(confirm(),/库存 14 张，还可抽 3 张/);
  act('draw',{count:3,indices:[1,2,6]});
  check(11);
  assert.match(reveal(phone()),/库存 11 张/);
  assert.doesNotMatch(bag(),/id="take"/);
  act('discard',{item:'粮食'});
  check(12);
  r.finished=[me.seat];
  assert.doesNotMatch(dashboard(phone())+bag()+atlas(phone())+reveal(phone()),/库存 \d+ 张/);
});

test('库存为零时不显示抽卡入口，未到场、封锁和停机坪不能显示普通库存',()=>{
  const {r,me,phone,bag}=setup('暗影使者','B301');
  r.game.stock.B301=[];
  const html=()=>dashboard(phone())+bag()+atlas(phone());
  assert.match(html(),/库存 0 张/);
  assert.doesNotMatch(html(),/id="take"|抽卡 · 最多/);
  r.game.blocked=['B301'];
  assert.doesNotMatch(html(),/库存 \d+ 张/);
  r.game.blocked=[];
  me.location='202';
  assert.doesNotMatch(html(),/库存 \d+ 张/);
  me.location='B301';me.plan.moved=false;
  assert.doesNotMatch(html(),/库存 \d+ 张/);
});

test('末轮 202 投票后提示三份空投，取药后不再提醒，也不能再拿一份',()=>{
  const {r,me,phone,act,confirm,bag}=setup();
  me.load=2;
  assert.match(dashboard(phone()),/空投 3 选 1/);
  assert.doesNotMatch(dashboard(phone()),/下轮可搭直升机/);
  assert.match(confirm(),/B5.*空投 3 选 1.*手枪.*肾上腺素.*药片.*data-act="bag".*检查物资.*跳过物资并提交/);
  assert.match(bag(),/任选 1 份.*data-act="air"[^>]*data-id="6".*第 6 轮 · 药片/);
  assert.doesNotThrow(()=>sheets.validateDone(r,'one'));
  assert.equal(r.game.drops.length,3);
  act('air',{round:6});
  assert.deepEqual(me.bag,['药片']);
  assert.equal(phone().sheet.weight,1);
  assert.throws(()=>act('air',{round:4}),/不可领取/);
  assert.doesNotMatch(confirm(),/检查物资|跳过物资|空投/);
  assert.match(confirm(),/确认提交/);
});

test('202 两张相同弃牌逐张拾取，先从地上拿再选空投，两个提醒各自消失',()=>{
  const {phone,act,leaveGold,confirm,bag}=setup();
  leaveGold();leaveGold();
  assert.match(dashboard(phone()),/空投 3 份 · 遗落 2 件/);
  assert.match(confirm(),/空投 3 选 1.*遗落物品.*金条 × 2/);
  assert.equal(bag().match(/data-act="ground"/g).length,1);
  act('take',{item:'金条'});
  assert.match(confirm(),/空投 3 选 1.*遗落物品.*金条/);
  act('air',{round:6});
  assert.doesNotMatch(confirm(),/空投/);
  assert.match(confirm(),/遗落物品.*金条.*检查物资/);
  assert.match(bag(),/拾取/);
  act('take',{item:'金条'});
  assert.deepEqual(phone().sheet.bag,['金条','药片','金条']);
  assert.equal(padLoot(phone()),undefined);
  assert.doesNotMatch(dashboard(phone()),/room-loot/);
});

test('超重、封房、未移动、暗影、他人及已提交的界面不出现未领物资',()=>{
  const {r,me,phone,confirm,bag,leaveGold}=setup();
  leaveGold();
  for(const change of [{me:'screen'},{me:'host'},{me:null},phone('two'),{current:2},{finished:[1]},{phase:'talk'}]){
    assert.equal(padLoot({...phone(),...change}),undefined);
  }
  const hidden=()=>{
    assert.doesNotMatch(bag(),/data-act="(ground|air)"/);
    assert.doesNotMatch(confirm(),/检查物资|跳过物资|遗落物品|空投/);
  };
  r.game.blocked=['202'];hidden();r.game.blocked=[];
  me.shadow=true;hidden();me.shadow=false;
  me.plan.moved=false;hidden();me.plan.moved=true;
  me.load=0;me.bag.push('水');hidden();
});

test('满负重仍能选空投、免重道具或次元口袋，其他遗落物品置灰',()=>{
  for(const [job,item] of [['雇佣兵','刀'],['饮品师','果汁'],['私家侦探','次元口袋']]){
    const {r,me,act,bag,confirm}=setup(job);
    me.load=0;r.game.stock['202'].push('药片',item);
    assert.match(bag(),/data-id="药片" disabled/);
    assert.doesNotMatch(bag(),new RegExp('data-id="'+item+'" disabled|data-act="air"[^>]*disabled'));
    assert.throws(()=>act('take',{item:'药片'}),/超重/);
    act('take',{item});
    if(item==='次元口袋'){
      assert.doesNotMatch(bag(),/data-id="药片" disabled/);
      act('take',{item:'药片'});
    }else assert.match(confirm(),/空间不足/);
  }
});

test('有待用技能和未领物资时保留两个入口，放弃不消费物资',()=>{
  const {r,confirm,leaveGold}=setup('化学家');
  leaveGold();
  assert.match(confirm(),/检查物资.*调节毒气.*跳过两项并提交/);
  sheets.validateDone(r,'one');
  assert.deepEqual(r.game.stock['202'],['金条']);
  assert.equal(r.game.drops.length,3);
});

test('普通抽卡房只剩弃牌时仍提示盲抽，不透露弃牌内容或开放直选',()=>{
  const {r,bag,act,leaveGold,confirm,phone}=setup('暗影使者','B301');
  r.game.stock.B301=[];
  assert.doesNotMatch(confirm(),/去抽卡/);
  leaveGold();
  assert.match(confirm(),/还可抽 1 张.*去抽卡/);
  assert.doesNotMatch(confirm(),/弃牌/);
  assert.doesNotMatch(confirm()+bag(),/金条|遗落物品|检查物资|data-act="ground"/);
  assert.throws(()=>act('take',{item:'金条'}),/不可拾取/);
  act('draw',{count:1,indices:[0]});
  assert.deepEqual(phone().sheet.bag,['金条']);
  assert.doesNotMatch(confirm(),/去抽卡|检查物资/);
});

test('全都装不下时只显示一次空间不足，整理背包和按原计划提交都可用',()=>{
  const {me,r,confirm,bag,act}=setup();
  me.load=1;
  r.game.stock['202'].push('水','水','刀');
  act('air',{round:6});
  assert.equal((bag().match(/空间不足/g)||[]).length,1);
  assert.match(bag(),/负重 1 \/ 1/);
  assert.doesNotMatch(bag(),/fd-total|剩余 0 点|× 1|腾出|负重已满/);
  assert.match(bag(),/水 × 2/);
  assert.match(confirm(),/空间不足.*整理背包.*确认提交/);
  assert.doesNotMatch(confirm(),/跳过物资|检查物资/);
  act('discard',{item:'药片'});
  assert.doesNotMatch(bag(),/空间不足/);
  assert.match(confirm(),/检查物资.*跳过物资并提交/);
});

test('两张同包共用一点负重，超重和无限容量仍然可见',()=>{
  const {me,bag,act}=setup();
  me.load=0;
  act('air',{round:4});
  assert.match(bag(),/负重 1 \/ 0.*超重 1 点/);
  me.load=1;
  me.bag=['水','粮食'];me.bundle=[['水','粮食']];
  assert.match(bag(),/负重 1 \/ 1.*<h3>水<\/h3>.*<h3>粮食<\/h3>/);
  assert.doesNotMatch(bag(),/fd-total|剩余 0 点|超重/);
  me.bag.push('次元口袋');
  assert.match(bag(),/负重 2 \/ ∞/);
  assert.doesNotMatch(bag(),/fd-meter|超重/);
});
