'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const T=require('./core.js');
function scenario(r=1) {
 const g=T.create({n:3,seed:22,mask:true,gear:false,dynamic:false,power:false,ferry:false});
 g.round=r;
 g.people[1].loc='E62';
 g.people[2].loc='E12';
 return g;
}
function turn(g,to,vote) {
 T.step(g,{to,vote},{2:{to:g.people[1].loc==='E62'?'E52':'E62',vote},3:{to:g.people[2].loc==='E12'?'E22':'E12',vote}});
 return g.people[0];
}
test('防毒室保护本人，随后遇毒只消耗一次口罩，两塔不能重复领取',()=>{
 const g=scenario(),p=turn(g,'W43','W4');
 assert.equal(p.maskUntil,3);assert.ok(p.maskTaken);
 assert.deepEqual(p.bag,[]);assert.equal(p.hp,10);
 turn(g,'W41','W8');
 assert.equal(p.hp,10);assert.equal(p.stats.maskUsed,true);assert.equal(p.maskUntil,0);
 turn(g,'W42','E8');assert.equal(p.hp,6);
 turn(g,'W43','E7');assert.equal(p.hp,4);assert.equal(p.maskUntil,0);
 p.loc='E52';turn(g,'E51','E5');assert.equal(p.maskUntil,0);
});
test('经过毒区和复活保护不会消耗，领取后第二轮仍能应对当轮才投出的毒区',()=>{
 const g=scenario(),p=turn(g,'W43','W4');
 turn(g,'W32','E8');
 assert.equal(p.maskUntil,3);assert.equal(p.hp,8);
 turn(g,'W22','W2');
 assert.ok(p.stats.maskUsed);assert.equal(p.hp,6);
 const h=scenario(),q=turn(h,'W43','W4');
 q.revived=true;turn(h,'W42','E7');assert.equal(q.maskUntil,3);assert.equal(q.hp,10);
 turn(h,'W43','E8');
 assert.ok(!q.stats.maskUsed);assert.equal(q.maskUntil,0);
 assert.ok(q.log.includes('防毒口罩已到期'));
});
test('死亡丢失口罩，复活不能再领，最后一轮不发口罩',()=>{
 const g=scenario(),p=turn(g,'W43','W8');p.hp=1;
 turn(g,'W32','E1');assert.ok(p.shadow);assert.equal(p.maskUntil,0);assert.ok(p.maskTaken);
 p.blood=1;g.people[2].loc='W22';
 T.step(g,{to:'W42'},{2:{to:'E52',vote:'E7'},3:{to:'W42',vote:'E7'}});
 assert.ok(p.revived);
 T.step(g,{to:'W43',vote:'E6'},{2:{to:'E62',vote:'E6'},3:{to:'W32',vote:'E6'}});
 assert.equal(p.maskUntil,0);
 const q=turn(scenario(6),'W43','W4');assert.equal(q.maskUntil,0);assert.equal(q.maskTaken,false);
 const last=scenario(5),x=turn(last,'W43','W4');assert.equal(x.maskUntil,6);
 turn(last,'W42','W1');assert.ok(x.stats.maskUsed);assert.equal(x.maskUntil,0);
});
test('903 局可重放，独自为 7 楼开桥缩短 4 步，口罩与送件叠加',()=>{
 const {config,moves}=T.fundingExample;
 const g=T.replay(config,moves);
 assert.deepEqual(g.results.slice(0,3).map(r=>r.hp),[10,8,9]);
 const t=g.log[2].turns[0];
 assert.equal(g.log[2].now.extra,7);assert.equal(t.path.length,4);
 assert.ok(t.stats.delivery&&t.stats.maskUsed);
 assert.equal(g.people[0].cash,0);
 assert.deepEqual(g.people[0].scout.cards,['水','粮']);
 assert.deepEqual(T.replay(config,g.decisions).log,g.log);
 const changed=T.replay(config,[moves[0],{...moves[1],bid:0}]);
 assert.equal(changed.now.extra,3);
 assert.equal(T.path('W63','E71',changed.now.bridges).length,8);
 assert.ok(!T.view(changed).canScout.includes('E71'));
});
