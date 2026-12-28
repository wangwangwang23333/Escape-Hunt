'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {tradePanel,tradeBanner,tradeResponse,offerCaption}=require('../public/trade.js');
const {sheetData}=require('../public/play.js');

const swap={id:'swap-a',from:1,to:2,item:'水',want:'粮食'};
function player(seat,bag=[],trades=[swap]){
  return {phase:'talk',me:'player',order:[1,2,10],
    players:[{seat:1,name:'<红豆>'},{seat:2,name:'小兔纸'},{seat:10,name:'大头'}],
    sheet:{seat,eligible:[1,2,10],bag,loot:{give:Object.fromEntries(bag.map(item=>[item,1]))},trades}};
}
function send(choice){
  const fd=new FormData();
  fd.set('to','2');fd.set('item',choice);
  return sheetData({id:'offer'},fd);
}

test('交易选择器按库存列出水粮互换，赠送和顺位不附带索要物品',()=>{
  const html=tradePanel(player(1,['水','粮食'],[]));
  for(const [item,want] of [['水','粮食'],['粮食','水']]){
    const choice=item+'换'+want;
    assert.ok(html.includes('<option value="'+choice+'">用'+choice+' · 各 1 张'));
    assert.ok(html.includes('<option value="'+item+'">送出'+item));
    assert.equal(offerCaption(2,choice),'发给 02 号 · 用'+choice);
    assert.deepEqual(send(choice),{op:'offer',to:2,item,want});
    assert.deepEqual(send(item),{op:'offer',to:2,item});
    assert.doesNotMatch(tradePanel(player(1,[want],[])),new RegExp('value="'+choice+'"'));
  }
  assert.deepEqual(send('顺位卡'),{op:'offer',to:2,item:'顺位卡'});
  assert.doesNotMatch(tradePanel(player(1,[],[])),/换水|换粮食/);
});
test('替换旧请求可复用已预留的卡，但不能动用补发中的赠品',()=>{
  const s=player(1,['水','粮食']);
  s.sheet.loot.give={};
  s.sheet.makeup={stage:'sent',item:'粮食'};
  const html=tradePanel(s);
  assert.match(html,/value="水换粮食"/);
  assert.match(html,/替换已发出/);
  assert.doesNotMatch(html,/value="粮食换水"|value="粮食"/);
});
test('双方交易卡各自显示付出和获得，接受必须带原请求编号与本人的代价',()=>{
  const from=player(1,['水']),to=player(2,['粮食']);
  for(const render of [tradePanel,tradeBanner]){
    assert.match(render(from),/你付出.*水 × 1.*你获得.*粮食 × 1/);
    const html=render(to);
    assert.match(html,/你付出.*粮食 × 1.*你获得.*水 × 1/);
    assert.match(html,/data-act="accept".*data-trade-id="swap-a".*确认交换/);
    assert.doesNotMatch(html,/<红豆>/);
  }
  assert.deepEqual(tradeResponse(to,'accept','1','swap-a'),{op:'accept',from:1,tradeId:'swap-a',want:'粮食'});
  assert.deepEqual(tradeResponse(from,'reject',1,'swap-a'),{op:'reject',from:1,tradeId:'swap-a'});
  assert.throws(()=>tradeResponse(to,'accept',1,'过期'),/重新确认/);
  assert.throws(()=>tradeResponse(from,'accept',1,'swap-a'),/重新确认/);
  for(const item of ['水','顺位卡']){
    const s=player(2,[],[{id:'b',from:1,to:2,item}]);
    assert.deepEqual(tradeResponse(s,'accept',1,'b'),{op:'accept',from:1,tradeId:'b'});
  }
});
test('缺货和已预留都不可接受交换，仍能拒绝',()=>{
  for(const [bag,reason] of [[[],'缺少粮食'],[['粮食'],'粮食已预留']]){
    const s=player(2,bag);
    s.sheet.loot.give={};
    const html=tradeBanner(s);
    assert.match(html,new RegExp('data-act="accept"[^>]* disabled[^>]*>'+reason));
    assert.match(html,/data-act="reject"[^>]*>拒绝/);
    assert.throws(()=>tradeResponse(s,'accept',1,'swap-a'),new RegExp(reason));
    assert.deepEqual(tradeResponse(s,'reject',1,'swap-a'),{op:'reject',from:1,tradeId:'swap-a'});
  }
});
test('其他座位看不到交易，大屏和房主不读取私人背包',()=>{
  const other=player(10);
  assert.equal(tradeBanner(other),'');
  assert.doesNotMatch(tradePanel(other),/tr-swap|swap-a|你付出/);
  for(const me of ['screen','host',null]){
    const s={phase:'talk',me,get sheet(){throw Error('访问私人数据')}};
    assert.equal(tradeBanner(s),'');
    assert.equal(tradePanel(s),'');
  }
});

test('发给人机的交易只显示一次回复时间，保留替换提示',()=>{
  const s=player(1,['水']);
  s.players[1].bot=true;
  const panel=tradePanel(s);
  assert.equal(panel.match(/约 3 秒/g)?.length,1);
  assert.match(panel,/新请求将替换已发出的请求/);
  assert.doesNotMatch(panel,/人机待回复|可用 1 张/);
});
