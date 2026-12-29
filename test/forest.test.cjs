'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {identities,skillPool,seconds,defaultForestRules}=require('../public/forest-rules.js');
const game=require('../server/forest.cjs');
function deal(count=14){
  const players=new Map(Array.from({length:count},(_,i)=>['id'+i,{id:'id'+i,name:'玩家'+i,seat:i+1,ready:true}]));
  const room={prefs:{forest:{...defaultForestRules,autoHunt:true}},players,requests:new Map(),game:{}};
  game.start(room);
  const f=room.game.forest;
  const send=(p,op,params={})=>game.act(room,p.id,{match:f.match,step:f.step,nonce:randomUUID(),op,...params});
  const view=p=>game.project(f,p?.id);
  const tick=()=>game.timeout(room);
  const actor=()=>f.people.find(p=>p.id===f.actor);
  return {f,room,send,tick,view,actor,people:f.people};
}

test('6～14 人按实际人数发身份和号码，14 人四花色两张 Joker，短桌移除两项技能',()=>{
  for(let n=6;n<=14;n++){
    const {f,room,view,tick,actor}=deal(n);
    assert.deepEqual(f.people.map(p=>p.identity).sort(),identities(n).sort());
    assert.equal(f.people.filter(p=>p.identity==='Joker').length,n%3);
    assert.equal(new Set(f.people.map(p=>p.seat)).size,n);
    assert.equal(new Set([...room.players.values()].map(p=>p.avatar)).size,n);
    assert.equal(room.players.get('id0').avatar,'original-1');
    assert.equal(f.people.flatMap(p=>p.cards).length,n*n);
    for(const p of f.people){
      assert.equal(p.hp,20);
      assert.deepEqual(p.cards,Array.from({length:n},(_,i)=>i+1));
    }
    assert.equal(skillPool(1,n).includes(1),n>=9);
    assert.equal(skillPool(2,n).includes(10),n>=9);
    tick();
    assert.equal(view(actor()).self.freeCards,n<=8);
    assert.equal(game.valid(f,room.players,room.phase,1),true);
  }
});

test('每段两圈、四轮六段、饥饿即时生效，完整超时能结束且同分并列',()=>{
  const {f,room,people,tick,view}=deal(9);
  people.forEach(p=>p.hp=50);
  const segments=[],auctions=[];
  for(let i=0;i<300&&f.stage!=='ended';i++){
    assert.ok(game.valid(f,room.players,room.phase,f.round),f.stage);
    assert.ok(Math.abs(room.deadline-Date.now()-seconds[f.stage]*1000)<500);
    if(f.stage==='hunt'&&!f.index)segments.push(f.n);
    if(f.stage==='auction'){
      auctions.push(f.auction.lots[f.auction.index]);
      assert.equal(new Set(f.auction.lots).size,5);
    }
    tick();
  }
  assert.deepEqual(segments,[2,3,4,5,6,7]);
  assert.equal(auctions.length,15);
  assert.equal(new Set(auctions).size,15);
  assert.equal(room.phase,'ended');
  assert.equal(room.deadline,null);
  assert.ok(view().people.every(p=>p.rank===1&&p.hp===23&&p.identity));
});

const assets=(hp=0,...cards)=>({hp,cards});
test('交易改版清空双签，双向按毛额计收血，禁止垫付和用已转出的卡二次成交',()=>{
  const {f,people:[a,b,c],send,view,tick}=deal();
  const swap={to:b.id,give:assets(5,5),want:assets(8,5)};
  send(a,'offer',swap);
  const old={...f.offers[0]};
  assert.deepEqual(view(c).self.offers,[]);
  assert.equal(view().offers,undefined);
  send(a,'confirm',old);
  send(b,'offer',{id:old.id,version:1,to:a.id,give:swap.want,want:swap.give});
  assert.deepEqual(f.offers[0].confirmed,[]);
  assert.throws(()=>send(a,'confirm',old),/报价已更新/);
  send(a,'offer',{to:c.id,give:assets(0,5),want:assets()});
  send(a,'confirm',f.offers[1]);
  send(b,'confirm',f.offers[0]);
  send(a,'confirm',f.offers[0]);
  assert.deepEqual([a.hp,a.received,b.hp,b.received],[23,8,17,5]);
  assert.equal(f.offers.length,0);
  assert.throws(()=>send(a,'offer',{to:b.id,give:assets(),want:assets(3)}),/收血/);
  b.hp=2;
  assert.throws(()=>send(b,'offer',{to:a.id,give:assets(2),want:assets(4)}),/保留/);
  send(c,'offer',{to:a.id,give:assets(1),want:assets()});
  tick();
  assert.deepEqual(f.offers,[]);
});

test('绑定与查验按本人保存，免疫、一次性和私密记录受控，消亡整批移除死者的报价',()=>{
  const {f,people:[a,b,c,d],send,view,room}=deal();
  a.skills=[1,7,14,10]; b.skills=[3]; c.identity='♠K'; b.identity='♠Q'; c.hp=5;
  const start=room.deadline;
  assert.throws(()=>send(a,'skill',{skill:1,targets:[b.id]}),/百毒/);
  assert.deepEqual(a.used,[]);
  send(a,'skill',{skill:1,targets:[c.id]});
  assert.deepEqual(view(a).self.insight,{id:c.id,identity:c.identity});
  assert.equal(view(d).self.insight,null);
  assert.doesNotMatch(JSON.stringify(view()),/♠K/);
  assert.equal(view().events.at(-1).people.length,1);
  assert.equal(room.deadline,start);
  assert.throws(()=>send(a,'skill',{skill:1,targets:[d.id]}));
  send(a,'skill',{skill:7,targets:[c.id]});
  send(a,'skill',{skill:14,targets:[c.id,d.id]});
  send(d,'offer',{to:c.id,give:assets(1),want:assets()});
  send(a,'skill',{skill:10,suit:'♠'});
  assert.equal(c.hp,0);
  assert.equal(b.hp,20);
  assert.equal(f.offers.length,0);
  assert.throws(()=>send(a,'skill',{skill:7,targets:[d.id]}));
  assert.throws(()=>send(a,'skill',{skill:14,targets:[d.id]}));
});
test('竞拍只有新高价重计时，突变不减自身且不抬报价上限，免疫禁拍，迁徙按实付后的生命一次定序',()=>{
  const {f,people:[a,b,c,d],send,tick,room}=deal(9);
  while(f.stage!=='auction')tick();
  f.auction.lots=[4,3,1,2,5];
  const deadline=room.deadline;
  assert.throws(()=>send(a,'bid',{price:0}));
  assert.throws(()=>send(a,'bid',{price:2.5}));
  assert.equal(room.deadline,deadline);
  send(a,'bid',{price:1});
  assert.throws(()=>send(a,'bid',{price:2}));
  assert.throws(()=>send(b,'bid',{price:1}));
  send(b,'bid',{price:2});send(a,'bid',{price:3});
  tick();
  assert.equal(a.hp,15);
  assert.throws(()=>send(a,'bid',{price:15}));
  send(a,'bid',{price:4});tick();
  assert.equal(a.hp,14);
  assert.throws(()=>send(a,'bid',{price:2}),/百毒/);
  send(c,'bid',{price:1});tick();tick();tick();
  assert.deepEqual(f.order,[c.id,a.id]);
  const [aseat,bseat,cseat]=[a.seat,b.seat,c.seat],cards=a.cards.slice(),before=f.step;
  send(c,'move',{target:b.id});
  assert.equal(f.actor,a.id);
  assert.throws(()=>send(a,'move',{target:d.id,step:before}),/选择/);
  send(a,'move',{target:c.id});
  assert.deepEqual([a.seat,b.seat,c.seat],[bseat,cseat,aseat]);
  assert.deepEqual(a.cards,cards);
  assert.equal(room.players.get(c.id).seat,aseat);
  assert.equal(f.round,2);
  assert.equal(f.events.findLast(e=>e.text.includes('互换')).people[0].seat,aseat);
});

test('连续响应有独立时限，鹰眼不重置原窗口，旧回应、重复提交和到点指令均无效',()=>{
  const {f,room,send,tick,actor,view}=deal(10);
  const p=f.people[0];
  p.skills=[19,1];
  tick();assert.equal(f.stage,'first');
  send(p,'first',{target:p.id});
  const [,defender,goat]=f.people;
  defender.skills=[9];goat.skills=[15];
  send(actor(),'attack',{targets:[defender.id]});
  assert.equal(f.stage,'goat');
  const deadline=room.deadline,step=f.step;
  assert.equal(view().strike.attacker,p.id);
  assert.equal(view(defender).self.reaction,undefined);
  assert.ok(view(goat).self.reaction);
  send(p,'skill',{skill:1,targets:[goat.id]});
  assert.equal(room.deadline,deadline);
  assert.throws(()=>game.act(room,goat.id,{match:f.match,step,op:'react',yes:true,nonce:'at'},deadline));
  tick();
  assert.equal(f.stage,'dodge');
  assert.throws(()=>send(defender,'react',{yes:true,step}));
  send(defender,'react',{yes:true});
  assert.ok(defender.dodged);
  assert.equal(defender.defended,false);
  const other=deal(6);
  const done={done:true,nonce:'one'};
  other.send(other.people[0],'done',done);
  assert.throws(()=>other.send(other.people[0],'done',done),/已处理/);
  assert.throws(()=>other.send(other.people[1],'done',{...done,match:f.match}),/已结束/);
});
