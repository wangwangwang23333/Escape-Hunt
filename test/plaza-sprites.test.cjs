'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');

test('34 个头像在入座、换头像和广场展示同一个像素小人',async()=>{
  const {sprite}=await import('../public/plaza-sprites.js');
  const {facePicker,joinFace}=await import('../public/avatars.js');
  const unique=new Set();
  for(const [tab,n] of [['toon',12],['meme',12],['original',10]]){
    const picker=facePicker(tab+'-3',tab);
    assert.equal((picker.match(/class="px-sprite"/g)||[]).length,n);
    for(let i=1;i<=n;i++){
      const id=tab+'-'+i;
      const art=sprite(10,id);
      unique.add(art);
      assert.match(art,/^<svg class="px-sprite" viewBox="0 0 24 32" shape-rendering="crispEdges"/);
      assert.doesNotMatch(art,/href=|url\(|<script|\sid=|undefined|NaN/i);
      for(const part of ['upper','arm-a','arm-b','leg-a','leg-b']){
        assert.ok(art.includes('<g class="px-'+part+'"><'));
      }
      const button=picker.split('data-id="'+id+'"')[1].split('</button>')[0];
      assert.ok(button.includes(art));
      assert.ok(joinFace(id).includes(art));
      assert.equal(sprite(2,id),art);
    }
  }
  assert.equal(unique.size,34);
});

test('跟随座位兼容旧档，未知头像使用安全的座位小人，暗影仍可辨认',async()=>{
  const {sprite}=await import('../public/plaza-sprites.js');
  const shadow=new Set();
  for(let seat=1;seat<=10;seat++){
    const original=sprite(1,'original-'+seat);
    for(const value of [undefined,'default',null,'toon-13','<img>','constructor','__proto__',{}]){
      assert.equal(sprite(seat,value),original);
    }
    const ghost=sprite(seat,undefined,true);
    assert.match(ghost,/px-spirit/);
    assert.notEqual(ghost,original);
    shadow.add(ghost);
  }
  assert.equal(shadow.size,10);
  assert.equal(sprite('bad','unknown'),sprite(1,'original-1'));
});
