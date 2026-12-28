'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {starPhone,phoneAction}=require('../public/star-phone.js');
const engine=require('../server/starwar.cjs');

let code=7200;
function session(stage,bag,round=2){
  const players=[{seat:1,id:'one',name:'星河'},{seat:2,id:'two',name:'小禾'}];
  const room={phase:'lobby',players:new Map(players.map(p=>[p.id,p])),game:{},code:String(++code)};
  engine.start(room);
  room.round=round;
  const g=room.game.star,p=g.people[1],cells={};
  Object.assign(g,{stage,current:1,order:[1,2]});
  Object.assign(p.bag,bag);
  function state(me='one'){
    const star=engine.project(room,me);
    star.self.notebook={cells:me==='one'?cells:{}};
    return {phase:room.phase,code:room.code,round,players,star,me};
  }
  const html=me=>starPhone(state(me));
  const press=(op,id='')=>phoneAction(state(),{act:'sw'+op,id:String(id)},(op,args)=>{
    if(op)engine.act(room,'one',{op,...args});
  },assert.fail);
  async function tap(op,id=''){
    const tag=html().match(new RegExp('<button[^>]*data-act="sw'+op+'"[^>]*data-id="'+id+'"[^>]*>'));
    assert.ok(tag&&!tag[0].includes(' disabled'),op+' '+id+' 应可用');
    await press(op,id);
  }
  return {g,p,cells,html,tap,press};
}

test('未用装备提醒 · 埋雷只计可用余额，返回开雷达保留普通雷和已添加的特殊雷',async()=>{
  const {g,p,html,tap,press}=session('mine',{matrix:1,chase:1,radar:1,purge:1},4);
  await tap('Cell',0);
  await tap('Tool','matrix');await tap('Cell',2);await tap('Add');
  await tap('Mine');await press('Mine');
  assert.deepEqual(g.mines,[]);
  const reminder=html().split('swp-unused')[1].split('swp-buttons')[0];
  assert.match(reminder,/最后一次使用机会/);
  assert.match(reminder,/净化地雷、探测雷达/);
  assert.doesNotMatch(reminder,/矩阵|追击/);
  await tap('UseTools');
  assert.match(html(),/确认埋雷 · A1 等 2 枚/);
  await tap('Tool','radar');await tap('Radar');
  assert.match(html(),/雷达已开启/);
  await tap('Mine');
  assert.deepEqual(g.mines.map(m=>m.cells),[[0],[2,3,14,15]]);
  assert.equal(p.bag.purge,1);
  assert.equal(p.bag.radar,0);
});

test('未用装备提醒 · 追击无目标、雷达已开时不拦截，跳过提醒不消耗库存',async()=>{
  const first=session('mine',{chase:1,radar:1});
  await first.tap('Tool','radar');await first.tap('Radar');
  await first.tap('Cell',32);await first.tap('Mine');
  assert.equal(first.g.current,2);
  const second=session('mine',{spore:1});
  await second.tap('Cell',5);await second.tap('Mine');await second.tap('Continue');
  assert.equal(second.p.bag.spore,1);
  assert.deepEqual(second.g.mines.map(m=>m.cells),[[5]]);
  assert.doesNotMatch(second.html('two'),/swp-unused|孢子地雷/);
});

test('未用装备提醒 · 第一格返回扫雷和探路，行车中不打扰，完成后恢复预选坐标',async()=>{
  const {g,p,html,tap,press}=session('claim',{robot:1,car:1,lens:1});
  p.ap=2;
  await tap('Cell',6);await tap('Step');await press('Step');
  assert.match(html(),/冲锋车、扫雷机器人/);assert.equal(p.ap,2);
  await tap('UseTools');await tap('Tool','robot');await tap('Cancel');
  assert.match(html(),/占领 G1/);
  await tap('Tool','robot');await tap('Cell',13);await tap('Step');
  assert.match(html(),/占领 G1/);
  await tap('Tool','car');await tap('Cell',0);await tap('Step');
  assert.equal(g.carLeft,1);
  assert.doesNotMatch(html(),/swp-unused|swContinue|swUseTools/);
  await tap('Cell',1);await tap('Step');
  assert.match(html(),/占领 G1/);
  assert.equal(p.bag.car,1);assert.equal(p.carsUsed,1);
  await tap('Step');
  assert.deepEqual(g.path,[6]);
  assert.match(html(),/可先用透视仪/);
  await tap('Cell',7);await tap('Step');
  assert.equal(g.current,2);
});

test('未用装备提醒 · 风险和道具合并确认，普通雷触发排雷手，混合雷直接引爆',async()=>{
  const {g,p,html,tap}=session('claim',{defuse:1,car:1},4);
  g.mines.push({owner:1,kind:'normal',cells:[0]});
  assert.match(html(),/混合雷会直接引爆/);
  await tap('Cell',0);await tap('Step');
  assert.match(html(),/这里有你埋的地雷/);
  assert.match(html(),/最后一次使用机会/);
  assert.equal(html().match(/class="swp-prompt/g).length,1);
  assert.doesNotMatch(html(),/swContinue/);
  await tap('Risk');
  assert.equal(g.pending,0);
  assert.match(html(),/此格只有普通雷/);
  assert.match(html(),/data-act="starItem"[^>]*data-id="defuse"/);
  assert.doesNotMatch(html(),/swp-unused/);
  await tap('Defuse');
  assert.deepEqual(g.path,[0]);assert.equal(p.bag.car,1);
  const other=session('claim',{defuse:1});
  other.g.mines.push({owner:2,kind:'normal',cells:[0]},{owner:2,kind:'purge',cells:[0]});
  await other.tap('Cell',0);await other.tap('Step');
  assert.equal(other.g.current,2);
  assert.equal(other.p.bag.defuse,1);
});

test('未用装备提醒 · 直接结束时在原确认里说明可用装备，取消后仍可使用',async()=>{
  const {html,tap}=session('claim',{robot:1,car:1,defuse:1});
  await tap('Stop');
  assert.match(html(),/还可用冲锋车、扫雷机器人/);
  assert.doesNotMatch(html(),/swp-unused/);
  await tap('Cancel');await tap('Tool','robot');
  assert.match(html(),/扫整行/);
});

test('未用装备提醒 · 确认时重验笔记，改选后旧确认失效，末轮可直接继续',async()=>{
  const {g,html,cells,tap,press}=session('claim',{robot:1},4);
  await tap('Cell',3);await tap('Step');
  assert.match(html(),/最后一次使用机会/);
  cells[3]={mark:'danger'};
  await tap('Continue');
  assert.match(html(),/疑似有雷/);
  await tap('Cell',4);await press('Continue');await press('Risk');
  assert.deepEqual(g.path,[]);
  await tap('Step');
  assert.deepEqual(g.path,[4]);
  const direct=session('claim',{car:1},4);
  await direct.tap('Cell',0);await direct.tap('Step');await direct.tap('Continue');
  assert.deepEqual(direct.g.path,[0]);
  assert.equal(direct.p.bag.car,1);
});
