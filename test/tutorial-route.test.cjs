'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {routeScenes:{setup,move,special}}=require('../public/tutorial-route.js');
const {ids,spawn,neighbors}=require('../public/routes.mjs');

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
]) test(`教学从 ${start} 出发，地图和按钮只能单步移动，走偏或用尽步数后可自动接手`,()=>{
  function walk(s) {
    const here=s.path.at(-1)||start;
    const options=s.path.length<budget?neighbors(here,{rope}):[];
    const keys=controls(scene,s);
    assert.equal(scene.view(s,false,true).disabled,here!=='B107');
    assert.equal(keys.includes('undo'),s.path.length>0);
    for(const id of ids) for(const prefix of ['go-','map-']) {
      const key=prefix+id,legal=options.includes(id),copy=structuredClone(s);
      assert.equal(keys.includes(key),legal,key);
      scene.act(copy,key);
      assert.deepEqual(copy.path,legal?[...s.path,id]:s.path);
      if(legal && prefix==='map-') walk(copy);
    }
    assert.deepEqual(resume(scene,structuredClone(s)).path,demo);
  }
  walk(scene.init());
});
