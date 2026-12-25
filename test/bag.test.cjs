'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {panes,sheetData}=require('../public/play.js');
const {deck,reveal,initCards}=require('../public/cards.js');
const stock=require('../server/stock.cjs');

function player(bag,job='富豪') {
  return {
    me:'me',round:2,phase:'turn',current:1,finished:[],players:[{seat:1,name:'我'},{seat:2,name:'乙'}],
    checks:{interactive:true,itemStage:true},game:{stock:{B501:[]},trades:[],spent:[],blocked:[],drops:[]},
    sheet:{bag,job,seat:1,location:'B501',load:6,weight:bag.length,eligible:[1,2],
      plan:{moved:true,use:[],juice:[]},trades:[],bundle:[]}
  };
}
function view(s,act='bag',id) {
  const x=s.sheet;
  x.weight=stock.weight(x);
  x.over=stock.over(x);
  x.trades=s.game.trades;
  x.loot=stock.view(s,x);
  return panes(act,s,id)[1];
}
test('背包按实有牌归类，职业、催眠与暗影改变效果说明',()=>{
  const s=player(['刀','刀','霰弹枪','绳索'],'雇佣兵');
  let html=view(s);
  assert.match(html,/负重 1 \/ 6/);
  assert.match(html,/刀 <b>× 2/);
  assert.match(html,/战斗力 \+2，按枪处理 · 免负重/);
  assert.match(html,/上下相接[\s\S]*每层 1 步/);
  assert.doesNotMatch(html,/自动生效|>持有</);
  assert.doesNotMatch(html,/依据职业卡使用/);
  assert.equal(html.match(/class="item-card fd-item"/g).length,3);
  assert.equal(html.match(/class="fd-thumb /g).length,4); // Three stacks and the backpack itself.
  s.sheet.forced='103';
  assert.match(view(s),/催眠指定路线只能走普通通路/);
  s.sheet.shadow=true;s.sheet.bag=[];
  assert.match(view(s),/暗影不能携带道具，可直接跨层/);
  const drink=player(['果汁','果汁'],'饮品师');
  assert.match(view(drink),/投骰 1～6 点，或选目标和 3 种效果，随机抽 1 种 · 免负重/);
  assert.match(view(drink),/data-act="juice"/);
  assert.doesNotMatch(view(drink),/data-act="use"/);
});
test('回收装置展示个别状态，满载仍可尝试，空堆、未移动、已使用、超重或待选时说明原因',()=>{
  const s=player(['水','循环回收装置']);
  const reason=()=>{
    const html=view(s);
    assert.ok(s.sheet.loot.recycleReason);
    assert.ok(html.includes(s.sheet.loot.recycleReason));
    assert.doesNotMatch(html,/data-act="recycle"/);
  };
  reason();
  s.game.spent.push('药片');
  s.sheet.plan.moved=false;reason();
  s.sheet.plan.moved=true;s.sheet.recycled=true;reason();
  s.sheet.recycled=false;s.sheet.choices=['绳索'];reason();
  s.sheet.choices=[];s.sheet.load=1;reason();
  s.sheet.load=2;
  const full=view(s);
  assert.ok(full.indexOf('循环回收装置')<full.indexOf('水 <b>'));
  assert.match(full,/背包已满/);
  assert.match(full,/data-act="recycle" class="primary"/);
  s.sheet.plan.gift={item:'循环回收装置',to:2,from:1};
  assert.match(view(s),/交付前仍可回收/);
  assert.match(view(s),/data-act="recycle"/);
  assert.doesNotMatch(view(s),/data-act="discard"[^>]+data-id="循环回收装置"/);
  s.current=2;
  assert.doesNotMatch(view(s),/data-act="recycle"|道具堆为空/);
});
test('单张预留与同名余量分开处理，丢弃、赠送取消、交易撤回和预选数量保持一致',()=>{
  const s=player(['药片','药片','药片'],'慈善家');
  const x=s.sheet;
  x.plan.gift={item:'药片',to:2,from:1};
  let html=view(s);
  assert.match(html,/药片 <b>× 3/);
  assert.match(html,/待赠 02 号 1 张 · 可用 2 张/);
  for(const key of ['use','discard','cancelGift'])assert.ok(html.includes('data-act="'+key+'"'));
  assert.match(view(s,'use','药片'),/option value="2"/);
  assert.doesNotMatch(view(s,'use','药片'),/option value="3"/);
  x.bag=['药片'];
  html=view(s);
  assert.match(html,/可用 0 张/);assert.match(html,/data-act="cancelGift"/);
  assert.doesNotMatch(html,/data-act="(?:use|discard)"/);
  delete x.plan.gift;
  s.phase='talk';s.game.trades=[{item:'药片',from:1,to:2}];
  assert.match(view(s),/data-act="reject"[^>]*data-id="1"/);
  assert.doesNotMatch(view(s),/data-act="discard"/);
  x.bag.push('药片');
  assert.match(view(s),/data-act="discard"/);
});
test('物资表单保留抽卡、翻牌、金条、丢弃和垃圾场选择的提交接口',()=>{
  const s=player(['金条']);
  s.game.stock.B501=['水','刀','手枪','药片'];
  assert.match(view(s),/<form id="take" data-sheet/);
  assert.match(view(s),/data-act="gold"/);
  assert.doesNotMatch(deck(s),/刀|手枪|药片/);
  s.sheet.lastDraw={location:'B501',round:2,cards:['药片','水','水'],indices:[1,2,3]};
  const html=reveal(s);
  assert.match(html,/data-act="collect"/);
  assert.equal(html.match(/class="fd-name"/g).length,3);
  assert.match(html,/水 × 2/);
  assert.match(view(s),/data-act="drawHistory"/);
  s.sheet.goldOpen=true;s.sheet.goldAt='B501';
  assert.match(view(s),/id="pick" data-sheet/);
  s.sheet.goldOpen=false;s.sheet.choices=['绳索','防毒面具','次元口袋'];
  assert.match(view(s),/id="keep" data-sheet/);
  assert.equal(view(s).match(/name="items"/g).length,3);
  const payload=new FormData();
  for(const item of s.sheet.choices.slice(0,2))payload.append('items',item);
  assert.deepEqual(sheetData({id:'keep'},payload),{op:'keep',items:['绳索','防毒面具']});
  for(const me of ['host','screen',null]){
    assert.equal(panes('bag',{...s,me})[1],'');
    assert.equal(reveal({...s,me}),'');
  }
});
test('同一次抽牌支持取消、清空和重选，垃圾场至多保留两张',t=>{
  const hooks={};
  global.document={addEventListener(k,fn){hooks[k]=fn}};
  t.after(()=>{delete global.document});
  initCards();
  const fields={output:{},'[data-fd-tip]':{},'[data-fd-clear]':{},'[type="submit"]':{}};
  const form={dataset:{fdMax:'2'},querySelector:k=>fields[k],querySelectorAll:()=>cards};
  const cards=Array.from({length:4},()=>({form,checked:false,matches:k=>k.startsWith('#take')}));
  function toggle(i){cards[i].checked=!cards[i].checked;hooks.change({target:cards[i]})}
  toggle(0);toggle(2);assert.ok(cards[3].disabled);
  toggle(2);assert.ok(!cards[3].disabled);
  hooks.click({target:{closest:()=>({form})}});
  assert.ok(cards.every(card=>!card.checked&&!card.disabled));
  assert.ok(fields['[type="submit"]'].disabled);
  cards.forEach(c=>c.matches=k=>k.startsWith('#keep'));
  toggle(1);toggle(2);assert.ok(cards[0].disabled);
  toggle(1);assert.ok(!cards[0].disabled);
  assert.equal(fields.output.textContent,'已选 1 / 2');
});
