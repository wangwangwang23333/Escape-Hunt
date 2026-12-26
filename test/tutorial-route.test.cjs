'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {routeScenes:{setup,move,special}}=require('../public/tutorial-route.js');
const {ids,spawn,neighbors,pathTo}=require('../public/routes.mjs');

function controls(scene,s,done=false) {
  const {html}=scene.view(s,done,true);
  const buttons=[...html.matchAll(/<button\b[^>]*data-practice="([^"]+)"[^>]*>/g)];
  assert.equal(new Set(buttons.map(m=>m[1])).size,buttons.length);
  return buttons.filter(m=>!m[0].includes('disabled')).map(m=>m[1]);
}

// 自动接手只能点击当前显示且可用的按钮。
function resume(scene,s) {
  for(let i=0;i<12;i++) {
    const [key]=scene.next(s);
    if(key==='submit') {
      assert.equal(scene.view(s,false,true).disabled,false);
      assert.deepEqual(controls(scene,s,true),[]);
      return s;
    }
    assert.ok(controls(scene,s).includes(key),key);
    scene.act(s,key);
  }
  assert.fail('自动演示未能完成');
}

test('教学只允许六个出生房，速度至少 1，基因点必须分完且不超过 10',()=>{
  const s=setup.init();
  assert.deepEqual(controls(setup,s).filter(k=>k.startsWith('birth-')),spawn.map(id=>'birth-'+id));
  setup.act(s,'birth-104');
  assert.equal(s.birth,'');
  for(const k of ['power','speed','load']) {
    for(let n=0;n<10;n++) setup.act(s,'minus-'+k);
    assert.ok(!controls(setup,s).includes('minus-'+k));
  }
  assert.deepEqual(s,{birth:'',power:0,speed:1,load:0});
  for(let n=0;n<11;n++) setup.act(s,'plus-load');
  assert.equal(s.load,9);
  assert.ok(setup.view(s,false,true).disabled);
  for(const id of spawn) {
    setup.act(s,'birth-'+id);
    assert.equal(s.birth,id);
    assert.equal(setup.view(s,false,true).disabled,false);
  }
  setup.act(s,'minus-load');
  assert.ok(setup.view(s,false,true).disabled);
  assert.equal(resume(setup,s).birth,'B603');
  assert.deepEqual(resume(setup,setup.init()),{birth:'103',power:3,speed:3,load:4});
});

for(const [scene,start,budget,rope,demo] of [
  [move,'103',3,false,['B106','B107']],
  [special,'104',1,true,['B107']]
]) test(`教学从 ${start} 出发，地图补全可达路径，按钮仅走一步，走偏或用尽步数后可自动接手`,()=>{
  function walk(s) {
    const here=s.path.at(-1)||start;
    const options=s.path.length<budget?neighbors(here,{rope}):[];
    const keys=controls(scene,s);
    assert.equal(scene.view(s,false,true).disabled,here!=='B107');
    assert.equal(keys.includes('undo'),s.path.length>0);
    for(const id of ids) for(const prefix of ['go-','map-']) {
      const key=prefix+id,copy=structuredClone(s);
      const path=pathTo(here,id,{rope});
      const legal=prefix==='go-'?options.includes(id):!!path?.length&&path.length<=budget-s.path.length;
      assert.equal(keys.includes(key),legal,key);
      scene.act(copy,key);
      assert.deepEqual(copy.path,legal?[...s.path,...path]:s.path);
      if(legal && prefix==='go-') walk(copy);
    }
    assert.deepEqual(resume(scene,structuredClone(s)).path,demo);
  }
  walk(scene.init());
});

test('点地图到武器库补齐两步，手选路段保留，超步不截断，撤销永远只退一步',()=>{
  const direct=move.init();
  move.act(direct,'go-B107');
  assert.deepEqual(direct.path,[]);
  move.act(direct,'map-B107');
  assert.deepEqual(direct.path,['B106','B107']);
  assert.match(move.view(direct).html,/103 → B106 → B107/);
  move.act(direct,'undo');
  assert.deepEqual(direct.path,['B106']);
  move.act(direct,'map-B308');
  assert.deepEqual(direct.path,['B106','B206','B308']);
  move.act(direct,'map-B307');
  assert.deepEqual(direct.path,['B106','B206','B308']);
  const detour=move.init();
  move.act(detour,'go-104');
  move.act(detour,'map-B107');
  assert.deepEqual(detour.path,['104']);
  move.act(detour,'map-B106');
  assert.deepEqual(detour.path,['104','103','B106']);
  assert.deepEqual(move.next(move.init()).slice(0,1),['go-B106']);
});

test('规则案例允许直点地图，途中激光照常扣血；下方按钮和自动演示仍逐步前进',()=>{
  const {exploreLesson}=require('../public/tutorial-explore.js');
  for(const [key,mid,end] of [['steps','B106','B107'],['arrival','102','201']]){
    const a=exploreLesson.cases.find(c=>c.key===key).activity;
    const s=a.init();
    assert.ok(a.view(s).html.includes('data-example="map-'+end+'"'));
    assert.equal(a.next(s)[0],'room-'+mid);
    a.act(s,'room-'+end);
    assert.equal(s.at,0);
    a.act(s,'map-'+end);
    assert.equal(s.at,2);
    assert.match(a.view(s).html,/剩 1 步/);
    if(key==='arrival')assert.match(a.view(s).html,/10 → 9/);
    a.act(s,'undo');
    assert.equal(s.at,1);
    a.act(s,'map-'+end);
    assert.equal(s.at,2);
    a.act(s,'stop');
    a.act(s,'map-'+mid);
    assert.equal(s.at,2);
    assert.equal(a.next(s),null);
  }
});
