'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {itemsView,stepItem,resetItems,selection,changeDrink,stageDrinks}=require('../public/items.js');
const {moreDrinks}=require('../public/play.js');
const {ritual}=require('../public/ritual.js');

function game(phase){
  return {
    code:'0017',round:2,phase,me:'p1',
    players:[{seat:1,id:'p1',name:'青空'},{seat:2,id:'p2',name:'可可'}],
    checks:{interactive:true,[phase]:{required:[1,2],confirmed:[]}},
    sheet:{seat:1,bag:['药片','肾上腺素','水'],hp:9,plan:{use:[],juice:[]}}
  };
}
test('选药才显示回血和溢出，已提交仅在改选后可再次确认',()=>{
  resetItems();
  const s=game('items');
  const phone=()=>itemsView(s,true);
  assert.match(phone(),/生命 9 \/ 10/);
  assert.doesNotMatch(phone(),/用药后|浪费/);
  stepItem(s,'pills|1');
  assert.match(phone(),/用药后 10 \/ 10.*浪费 1 点回复/);
  stepItem(s,'adrenaline');
  assert.match(phone(),/下轮速度 10，生命保底 1.*aria-pressed="true".*使用 2 张/);
  s.sheet.plan.items=structuredClone(selection(s));
  s.checks.items.confirmed=[1];
  assert.match(phone(),/data-act="itemsDone"[^>]*disabled.*已提交<\/button>/);
  assert.doesNotMatch(phone(),/已提交 ·|使用 2 张/);
  stepItem(s,'pills|-1');
  assert.match(phone(),/修改未提交.*重新确认 · 使用 1 张/);
  assert.doesNotMatch(phone(),/用药后|浪费|data-act="itemsDone"[^>]*disabled/);
  assert.doesNotMatch(itemsView(s),/用药后|肾上腺素|浪费|药片/);
});

test('末轮选用肾上腺素前说明没有下一轮可生效',()=>{
  resetItems();
  const s=game('items');
  s.rounds=s.round;
  assert.match(itemsView(s,true),/末轮使用无效/);
  assert.doesNotMatch(itemsView(s,true),/下轮速度/);
});

test('水粮标明库存和扣血，提交后不复述选项，保底仍有提示',()=>{
  const s=game('rations');
  const phone=()=>ritual(s,true);
  assert.match(phone(),/水 × 1.*粮食 × 0.*−1 血.*生命 9 → 8/);
  assert.doesNotMatch(phone(),/背包暂无/);
  s.sheet.hp=1;
  s.sheet.boost=true;
  s.sheet.plan.ration={water:true,food:false};
  assert.match(phone(),/肾上腺素保底 1 血.*type="submit" disabled>已提交<\/button>/);
  assert.doesNotMatch(phone(),/已提交 ·/);
  assert.doesNotMatch(ritual(s),/水 × 1|粮食 × 0|肾上腺素/);
});

test('公屏投骰只列一次玩家，手机区分自用、给你和他人',()=>{
  const s=game('dice');
  s.checks.dice={seat:1,target:2,index:1,result:null};
  assert.equal(ritual(s).match(/01 号/g).length,1);
  assert.match(ritual(s,true),/给 02 号.*data-act="roll"/);
  s.me='p2';
  assert.match(ritual(s,true),/给你.*等待.*青空.*投骰/);
  assert.doesNotMatch(ritual(s,true),/生效对象|data-act="roll"/);
  s.checks.dice.target=1;
  s.checks.dice.result=6;
  assert.match(ritual(s),/自用.*青空.*6 点.*上限 10 血/);
});

test('饮品师逐瓶安排时隐藏已选目标，所有人都喝过后不再提示安排，公屏不含预选',()=>{
  resetItems();
  const s=game('items');
  s.sheet.job='饮品师';
  s.sheet.eligible=[1,2];
  s.sheet.bag=Array(3).fill('果汁');
  const me={to:1,faces:[3,4,5]};
  s.sheet.plan.juice=[me];
  assert.equal(moreDrinks(s,selection(s).choices),true);
  assert.match(stageDrinks(s),/每人限 1 瓶.*option value="2"/);
  assert.doesNotMatch(stageDrinks(s),/option value="1"/);
  assert.throws(()=>changeDrink(s,me),/限安排/);
  changeDrink(s,{to:2,faces:null});
  assert.equal(moreDrinks(s,selection(s).choices),false);
  assert.doesNotMatch(stageDrinks(s),/form id="juice"/);
  const html=itemsView(s,true);
  assert.match(html,/自己.*武力永久 \+1.*速度永久 \+1.*负重永久 \+1.*02 号.*普通投骰/);
  assert.match(html,/使用 2 瓶/);
  assert.doesNotMatch(itemsView(s),/drink-targets|三选一|饮品师|普通投骰/);
  changeDrink(s);
  assert.match(stageDrinks(s),/option value="1".*option value="2"/);
});

test('服药前计入已按催眠要求完成移动的回复，未行动不加血，公屏不显示该效果',()=>{
  resetItems();
  const s=game('items');
  s.sheet.hp=8;
  Object.assign(s.sheet.plan,{hypno:true,moved:true});
  assert.match(itemsView(s,true),/催眠恢复后 9/);
  stepItem(s,'pills|1');
  assert.match(itemsView(s,true),/用药后 10.*催眠.*浪费 1 点回复/);
  assert.doesNotMatch(itemsView(s),/催眠|浪费/);
  s.sheet.plan.moved=false;
  assert.doesNotMatch(itemsView(s,true),/催眠|浪费/);
});
