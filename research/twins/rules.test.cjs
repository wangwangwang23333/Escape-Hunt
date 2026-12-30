'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('./core.js');
const {config,moves} = T.example;
const main = g => g.people[0];
const sample = n => T.replay(config,moves.slice(0,n));
function duel(loc='W32',other='E62',round=2,item='rope'){
 const g=T.create({n:2,dynamic:false,power:false,item,seed:123});
 Object.assign(main(g),{loc});
 Object.assign(g.people[1],{loc:other,speed:4,base:4,power:4});
 g.round=round;
 return g;
}
function go(g,to,other,options={},vote='W8'){
 T.step(g,{to,vote,...options},{2:{to:other,vote}});
 return main(g);
}

test('26 distinct named landmarks and connected paths',()=>{
 assert.equal(new Set(Object.values(T.rooms).map(r=>r.name)).size,26);
 assert.equal(T.ids.length,48);
 for(const a of T.ids)for(const b of T.ids){
  const forward=T.path(a,b,[1,3,6,8]);
  assert.equal(forward.length,T.path(b,a,[1,3,6,8]).length);
  assert.equal(forward.at(-1)||a,b);
 }
});
test('every switch combination runs and can branch deterministically',()=>{
 for(let mask=0;mask<64;mask++){
  const cfg={seed:14200+mask,n:[6,8,9,10,12,14][mask%6],speed:3+mask%3};
  ['gear','ferry','dynamic','gas','engineer','power'].forEach((k,i)=>cfg[k]=!!(mask&(1<<i)));
  const g=T.create(cfg);
  assert.equal(!!g.board.W21,cfg.gear);assert.equal(!!main(g).item,cfg.gear);
  assert.equal(!!g.board.E41,cfg.ferry);
  while(!g.ended){
   const {now,next}=g;
   assert.equal(now.power.length,cfg.power?2:0);
   assert.equal(!!now.ferry,cfg.ferry&&g.round<6);
   assert.equal(now.market.length,cfg.gear&&g.round<6?4:0);
   T.step(g);
   if(!g.ended)assert.deepEqual(g.now,next);
   assert.equal(g.gas.length,g.results.length*(cfg.gas?1:2));
   for(const p of g.people){
    assert.ok(p.hp>=0&&p.hp<=10);
    assert.ok(p.bag.length<=p.load);
    assert.equal(p.shadow,p.hp===0);
    if(p.shadow)assert.equal(p.item,'');
   }
  }
  assert.deepEqual(T.view(T.replay(cfg,g.decisions)),T.view(g));
  assert.equal(g.ranks.length,cfg.n);
  assert.throws(()=>T.step(g),/已结算/);
 }
});
test('reject invalid decisions before changing state',()=>{
 const g=sample(0),copy=JSON.stringify(g);
 for(const choice of [{to:'W32'},{to:'W33',take:'flask'},{to:'W23',use:true},{to:'W33',vote:'E9'},{to:'W33',bridge:8},{to:'E61'},{to:'W21',take:'unknown'}]){
  assert.throws(()=>T.step(g,choice));
  assert.equal(JSON.stringify(g),copy);
 }
});
test('no secret positions, item usage or forecasts beyond the next round',()=>{
 const g=sample(3),v=T.view(g),ai=T.knowledge(g);
 assert.deepEqual(v.replay,[]);
 for(const k of ['stock','log','decisions','lower','upper','people'])assert.equal(k in v,false);
 for(const k of ['stock','log','decisions','lower','upper','people','results'])assert.equal(k in ai,false);
 for(const p of v.players)assert.deepEqual(Object.keys(p).sort(),['hp','id','shadow','style']);
 assert.equal(v.results.some(r=>r.turns),false);
 v.me.bag.push('刀');v.now.power.length=0;
 assert.notDeepEqual(v.me.bag,main(g).bag);assert.equal(g.now.power.length,2);
 assert.equal(T.view(sample(6)).replay.length,6);
});
test('grapple and market purchase on the same turn, no repeat collection',()=>{
 const g=sample(0),v=T.view(g);
 assert.ok(T.usable(v,'E61'));assert.ok(T.offer(v,'E61').includes('whistle'));
 T.step(g,moves[0]);const me=main(g);
 assert.equal(me.walk.length,7);assert.equal(me.item,'whistle');
 assert.equal(me.stats.item,'rope');assert.equal(me.traded,true);
 assert.deepEqual(T.offer(T.view(g),'W21'),[]);
 assert.equal(g.now.extra,6);assert.equal(me.slots,1);
 T.step(g,moves[1]);
 assert.equal(me.walk.length,1);assert.equal(me.item,'');assert.equal(me.stats.effective,true);
 assert.equal(g.now.extra,0);
});
test('smoke absorbs only actual battle damage and has a four point limit',()=>{
 const g=duel('W22','W32',1,'cloak');
 const me=go(g,'W33','W31',{use:true});
 assert.equal(me.item,'cloak');
 Object.assign(g.people[1],{power:5,bag:['手枪']});g.people[0].bag=[];
 go(g,'W32','W32',{use:true},'E8');
 assert.equal(me.hp,4);assert.equal(me.item,'');assert.ok(me.log.some(s=>s.includes('抵挡 4')));
});
test('soup is retained when a ticket applies, otherwise covers exactly one',()=>{
 const g=duel('W32','E72',2,'flask');
 const me=go(g,'W41','E62',{use:true});
 assert.equal(me.hp,10);assert.equal(me.item,'flask');
 go(g,'W42','E72',{use:true},'E8');assert.equal(me.hp,9);assert.equal(me.item,'');
});
test('a whistle never drains through the minimum HP of a protected target',()=>{
 const g=duel('W32','W12',1,'whistle');
 Object.assign(g.people[1],{hp:1,boost:true});
 const me=go(g,'W22','W22',{use:true});
 assert.equal(g.people[1].hp,1);assert.equal(me.item,'whistle');
});
test('heat, duet and independent backup are per player and cannot be farmed',()=>{
 const g=duel('W72','E22');
 const me=go(g,'W73','E21');assert.ok(me.heat&&me.syncUsed&&!me.soloUsed);
 go(g,'W72','E22',{},'W1');assert.equal(me.hp,7);assert.ok(!me.heat);
 go(g,'W73','E21',{},'E8');assert.equal(me.hp,6);assert.ok(me.soloUsed&&!me.heat);
 go(g,'W72','E22',{},'E7');go(g,'W73','E21',{},'E6');
 assert.equal(me.hp,2);
 const h=duel('W72','E22');main(h).parcel='W';
 const who=go(h,'W73','E21');assert.ok(!who.soloUsed&&!who.syncUsed&&!who.heat);
 assert.equal(h.people[1].heat,true);
});
test('power, an actual crossing, and departure docks each release heat',()=>{
 for(const to of ['E31','W33','W53']){
  const g=duel('W32','E62',2);main(g).heat=true;
  if(to==='W33')g.now.power=['W33'];
  if(to==='W53')g.now.ferry='W53';
  const me=go(g,to,'E72');
  assert.ok(me.log.includes('降温完成'));assert.ok(!me.heat);
 }
});
test('sailing occurs after combat and supplies, no second reward or destination gas',()=>{
 const g=duel('W52','E62');g.now.ferry='W53';main(g).parcel='E';
 const me=go(g,'W53','E72',{},'E4');
 assert.equal(me.hp,9);assert.equal(me.loc,'E41');assert.ok(!me.stats.delivery);
 assert.equal(g.log[0].turns[0].loc,'W53');assert.equal(g.log[0].turns[0].sailed,'E41');
 const h=duel('W52','E62');h.now.ferry='W53';main(h).hp=1;
 const ghost=go(h,'W53','E72');
 assert.ok(ghost.shadow);assert.equal(ghost.loc,'W53');assert.ok(!ghost.sailed);
});
test('forge spends the west ticket, coins survive death and apply on final revival',()=>{
 const g=duel('W62','E62');
 const me=go(g,'W61','E72');assert.deepEqual(me.meals,['W']);assert.equal(me.forged,true);
 g.round=6;Object.assign(me,{loc:'E62',hp:0,shadow:true,blood:1});
 go(g,'E52','E52',{},'W1');
 assert.equal(me.hp,3);assert.equal(me.revived,true);
});
test('powered delivery and gas shelter work in the same round',()=>{
 const g=duel('W62','E72');g.now.power=['W63'];
 const me=go(g,'W63','E62');
 assert.ok(me.express&&me.speed===5);
 go(g,'E51','E72',{},'E5');
 assert.equal(me.hp,9);assert.ok(me.stats.delivery);assert.equal(me.speed,4);
});
test('blind game 58362 and a different fourth-round choice reproduce',()=>{
 const g=sample(6);assert.deepEqual(g.results.map(r=>r.hp),[10,8,9,1,0,0]);
 assert.equal(g.ranks.find(p=>p.id===1).rank,9);
 const retry=sample(3);T.step(retry,{...moves[3],to:'E43'});
 while(!retry.ended)T.step(retry);
 assert.deepEqual(retry.results.map(r=>r.hp),[10,8,9,9,6,7]);
 assert.equal(retry.ranks.find(p=>p.id===1).rank,5);
});
