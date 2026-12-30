'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {initial,points,allocationError}=require('../public/genes.js');
const classic=require('../server/sheets.cjs');
const T=require('../public/twins/core.js');

function games(){
  const r={phase:'talk',round:1,players:new Map([['me',{id:'me',seat:1}]]),examples:[],
    sheets:new Map(),personal:new Map([['me',{job:'雇佣兵'}]]),game:{}};
  classic.init(r);
  const g=T.create({multiplayer:true,human:false,n:2});
  return {
    classic:r.sheets.get('me'),twin:g.people[0],
    buildClassic:d=>classic.modify(r,'me',{op:'build',location:'B103',...d}),
    buildTwin:({power,speed,load})=>T.configure(g,1,{start:'W22',item:'rope',strength:power,speed,load})
  };
}
const stats=({power,speed,load})=>({power,speed,load});

test('经典与双塔接受相同的 55 种三属性加点，允许零武力、零负重和全速度',()=>{
  const g=games();
  assert.deepEqual(initial,{power:3,speed:3,load:4});
  assert.equal(points,10);
  assert.deepEqual(stats(g.classic),initial);
  let count=0;
  for(let speed=0;speed<=10;speed++)for(let power=0;power<=10;power++)for(let load=0;load<=10;load++){
    const d={power,speed,load};
    const valid=speed>0&&power+speed+load===10;
    assert.equal(!allocationError(d),valid);
    assert.equal(!allocationError(d,{brief:true}),valid);
    if(!valid)continue;
    g.buildClassic(d);
    g.buildTwin(d);
    assert.deepEqual(stats(g.classic),d);
    assert.deepEqual(stats(g.twin),d);
    assert.equal(g.twin.base,speed);
    assert.equal(g.twin.item,load?'rope':'');
    count++;
  }
  assert.equal(count,55);
});

test('开局非法加点保持各地图的错误提示，且不修改已提交的属性',()=>{
  const g=games();
  g.buildClassic(initial);
  g.buildTwin(initial);
  for(const [patch,classicError,twinError] of [
    [{speed:0,power:6},'每轮必须移动，请至少保留 1 点速度','速度至少 1 点'],
    [{load:10},'负重最多可分配 9 点','请分完 10 点'],
    [{speed:11},'速度最多可分配 10 点','属性须为 0～10 的整数'],
    [{power:2},'请分完 10 点','请分完 10 点'],
    ...['3',3.5,-1,null,true,NaN].map(power=>[{power},'属性须为非负整数','属性须为 0～10 的整数'])
  ]){
    const d={...initial,...patch};
    assert.throws(()=>g.buildClassic(d),{message:classicError,status:409});
    assert.throws(()=>g.buildTwin(d),{message:twinError});
    assert.deepEqual(stats(g.classic),initial);
    assert.deepEqual(stats(g.twin),initial);
  }
});

test('奖励可全部加给单项，重分仍需保留速度且使用实际可支配点数',()=>{
  assert.equal(allocationError({power:3,speed:0,load:0},{total:3,extra:true}),'');
  assert.equal(allocationError({power:14,speed:1,load:0},{total:15}),'');
  assert.match(allocationError({power:9,speed:0,load:0},{total:9}),/速度/);
  assert.match(allocationError(initial,{total:9}),/请分完 9 点/);
});
