'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {ITEMS}=require('../public/star-rules.js');
const {itemGuide,itemTip,itemWhen}=require('../public/star-item-guide.js');

test('星际之战 · 各道具图解沿用商店价格与全局限量，列表提示为简短纯文本',()=>{
  for(const [id,item] of Object.entries(ITEMS)){
    const html=itemGuide(id);
    assert.ok(html.includes(item.name)&&html.includes(item.price+' 金币')&&html.includes('全局限量 '+item.stock),id);
    assert.match(html,/role="img" aria-label="效果示意图/);
    assert.doesNotMatch(html,/undefined|<button|data-act|data-cell/);
    assert.match(itemWhen(id),/^[^<>]{2,7}$/u);
    assert.match(itemTip(id),/^[^<>]{15,40}$/u);
  }
  for(const fn of [itemGuide,itemTip,itemWhen]){
    for(const invalid of ['','normal','toString','__proto__','<img>'])assert.equal(fn(invalid),'');
  }
});

test('星际之战 · 区分混雷判定、扫除范围、公开透视和私有雷达',()=>{
  assert.match(itemGuide('defuse'),/孢子算普通雷。混有矩阵、追击或净化雷时直接引爆/);
  assert.match(itemGuide('robot'),/整行或整列的普通雷，包括孢子/);
  assert.match(itemGuide('purge'),/周围八格.*普通雷和特殊雷/);
  assert.match(itemGuide('lens'),/全员可见/);
  assert.match(itemGuide('radar'),/仅你可见，本次埋雷结束后读数消失/);
});
