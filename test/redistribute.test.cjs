'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const sheets=require('../server/sheets.cjs');
const {panes,sheetData,tally}=require('../public/play.js');
const {actionBar}=require('../public/player-turn.js');

function table(job='雇佣兵'){
  const players=[{id:'me',seat:1,name:'甲'},{id:'other',seat:2,name:'乙'}];
  const r={phase:'talk',round:1,rounds:6,current:1,order:[1,2],finished:[],hazards:[],
    players:new Map(players.map(p=>[p.id,p])),examples:[],sheets:new Map(),
    personal:new Map([['me',{job}],['other',{job:'私家侦探'}]]),game:{interactive:true}};
  sheets.init(r);
  sheets.onRound(r);
  const s=r.sheets.get('me');
  const phone=()=>({players,me:'me',guided:true,phase:r.phase,round:r.round,current:r.current,
    finished:[],order:r.order,sheet:sheets.view(r,'me'),checks:sheets.summary(r)});
  const act=(op,data={})=>sheets.modify(r,'me',{op,...data});
  const submit=(id,fields)=>sheets.modify(r,'me',sheetData({id},new URLSearchParams(fields)));
  const move=(...path)=>act('move',{path});
  function geneBank(){
    act('build',{location:'B103',power:3,speed:5,load:2});
    r.phase='turn';
    move('B104','102','201');
    r.round++;
    sheets.onRound(r);
  }
  return {s,r,phone,act,submit,move,geneBank};
}

function fields(html){
  const inputs=[...html.matchAll(/<input name="(power|speed|load)"[^>]*min="(\d+)" max="(\d+)"[^>]*value="(\d+)"/g)];
  assert.equal(inputs.length,3);
  return inputs.map(([,name,min,max,value])=>({name,min,max,value}));
}
const stats=s=>[s.power,s.speed,s.load];

test('B304 现场重分基因库和职业奖励后的全部点数，三项各自可超过 10，速度至少为 1',()=>{
  for(const [job,total] of [['雇佣兵',13],['驯兽师',15]]){
    for(const [power,speed,load] of [[total-1,1,0],[0,total,0],[0,1,total-1]]){
      const {s,phone,submit,move,geneBank}=table(job);
      geneBank();
      move('102','B104','B105','B205','B204','B304');
      const html=panes('effect',phone())[1];
      assert.ok(html.includes('data-total="'+total+'"'));
      assert.deepEqual(fields(html).map(f=>[+f.min,+f.max]),[[0,total-1],[1,total],[0,total-1]]);
      assert.equal([...html.matchAll(/data-act="plusGene"[^>]*disabled/g)].length,3);
      const original=stats(s);
      for(const invalid of [[total,1,0],[0,1,total],[0,total+1,0],[total,0,0],[0,10,0],[0,1.5,total-1.5],[-1,2,total-1]]){
        assert.throws(()=>submit('effect',{power:invalid[0],speed:invalid[1],load:invalid[2]}),{status:409});
        assert.deepEqual(stats(s),original);
        assert.equal(s.plan.effect,undefined);
      }
      submit('effect',{power,speed,load});
      assert.deepEqual(stats(s),[power,speed,load]);
      assert.throws(()=>submit('effect',{power,speed,load}),/不可用/);
    }
  }
});

test('黑客远程重分沿用永久基因，肾上腺素和次元口袋不计入点数，失败不消耗次数',()=>{
  const {s,r,phone,submit,geneBank}=table('黑客');
  geneBank();
  s.boost=true;
  s.bag.push('手枪','次元口袋');
  const form=panes('skill',phone(),'B304')[1];
  assert.match(form,/data-total="13"/);
  assert.doesNotMatch(form,/data-min-load/);
  assert.deepEqual(fields(form).map(f=>+f.value),[4,6,3]);
  const remote=(power,speed,load)=>submit('skill',{mode:'B304',power,speed,load});
  assert.throws(()=>remote(12,0,1),/速度/);
  assert.throws(()=>remote(4,10,3),/分完 13 点/);
  assert.equal(s.used.remote,undefined);
  assert.equal(s.plan.remote,undefined);
  remote(12,1,0);
  assert.equal(s.location,'201');
  assert.equal(s.plan.moved,false);
  assert.equal(s.used.remote,1);
  assert.equal(phone().sheet.over,false);
  assert.equal(phone().sheet.maxSteps,10);
  assert.throws(()=>remote(0,13,0),/次数上限/);
  r.round++;
  sheets.onRound(r);
  assert.equal(phone().sheet.maxSteps,1);
  assert.deepEqual(stats(s),[12,1,0]);
});

test('转出基因后不足 10 点不能补回，黑客重分负重后先处理超重再移动',()=>{
  const {s,r,phone,act,submit,move}=table('黑客');
  act('build',{location:'B303',power:3,speed:3,load:4});
  s.power--; // A permanent gene was transferred at the previous settlement.
  s.bag.push('水','粮食');
  r.phase='turn';
  const html=panes('skill',phone(),'B304')[1];
  assert.match(html,/data-total="9"/);
  assert.match(html,/data-min-load="2"/);
  assert.throws(()=>submit('skill',{mode:'B304',power:6,speed:3,load:1}),/分完 9 点/);
  submit('skill',{mode:'B304',power:5,speed:3,load:1});
  assert.match(actionBar(phone()),/超重 1 点/);
  assert.throws(()=>move('B304'),/超重/);
  act('discard',{item:'水'});
  move('B304');
  assert.equal(phone().sheet.over,false);
  assert.deepEqual(r.game.stock.B303,['水']);
});

test('手机加点器分满后锁加号，减点后放开，手输超额、少分或速度归零均不可提交',()=>{
  const {s,phone,move,geneBank}=table();
  geneBank();
  s.bag.push('水','粮食','手枪');
  move('102','B104','B105','B205','B204','B304');
  const html=panes('effect',phone())[1];
  const inputs=fields(html).map(f=>({...f,previousElementSibling:{},nextElementSibling:{},validity:{valid:true}}));
  const warning={dataset:{minLoad:html.match(/data-min-load="(\d+)"/)[1]}};
  assert.equal(warning.dataset.minLoad,'2'); // The mercenary's gun is weightless.
  const btn={},status={classList:{toggle(){}}};
  const form={id:'effect',elements:{load:inputs[2]},querySelector:q=>q==='.primary'?btn:warning};
  const box={dataset:{total:'13'},closest:()=>form,querySelectorAll:()=>inputs,querySelector:()=>status};
  const prev=globalThis.document;
  try{
    globalThis.document={querySelector:()=>box};
    tally();
    assert.ok(inputs.every(i=>i.nextElementSibling.disabled));
    inputs[2].value='1';
    tally();
    assert.equal(btn.disabled,true);
    assert.match(status.textContent,/剩余 2 点/);
    assert.ok(inputs.every(i=>!i.nextElementSibling.disabled));
    assert.match(warning.textContent,/超重 1 点/);
    inputs[0].value='7';
    tally();
    assert.match(status.textContent,/超出 1 点/);
    assert.ok(btn.disabled&&inputs.every(i=>i.nextElementSibling.disabled));
    inputs[0].value='6';
    tally();
    assert.equal(btn.disabled,false);
    inputs[1].value='0';
    inputs[1].validity={valid:false,rangeUnderflow:true};
    tally();
    assert.match(status.textContent,/速度至少 1 点/);
    assert.equal(btn.disabled,true);
  }finally{
    if(prev===undefined)delete globalThis.document;
    else globalThis.document=prev;
  }
});

test('奖励加点可全部放在任一属性，初始分配仍为 10 点',()=>{
  const {s,phone,act}=table('预言家');
  assert.deepEqual(fields(panes('build',phone())[1]).map(i=>+i.max),[9,10,9]);
  act('build',{location:'B303',power:9,speed:1,load:0});
  s.points=4;
  assert.deepEqual(fields(panes('bonus',phone())[1]).map(i=>[+i.min,+i.max]),[[0,4],[0,4],[0,4]]);
  act('bonus',{power:4,speed:0,load:0});
  assert.deepEqual(stats(s),[13,1,0]);
});
