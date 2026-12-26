'use strict';

const {before,test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {ids,name,neighbors,pathTo}=require('../public/routes.mjs');
const sheets=require('../server/sheets.cjs');
let play,atlas,moveForm,actionBar;
before(async()=>{
  play=await import('../public/play.js');
  play.setManual(readFileSync(require.resolve('../public/manual.txt'),'utf8'));
  ({atlas,moveForm}=await import('../public/atlas.js'));
  ({actionBar}=await import('../public/player-turn.js'));
});

function visit(start,job='雇佣兵'){
  const players=[{id:'me',seat:1,name:'甲'},{id:'peer',seat:2,name:'乙'}];
  const r={phase:'turn',round:2,rounds:6,current:1,order:[1,2],finished:[],hazards:[],
    players:new Map(players.map(p=>[p.id,p])),examples:[],sheets:new Map(),
    personal:new Map([['me',{job}],['peer',{job:'私家侦探'}]]),game:{interactive:true}};
  sheets.init(r);
  sheets.onRound(r);
  const actor=r.sheets.get('me');
  actor.location=start;
  r.sheets.get('peer').location='B603';
  const phone=(me='me')=>({players,me,guided:true,phase:r.phase,round:r.round,current:r.current,
    finished:r.finished,order:r.order,sheet:sheets.view(r,me),checks:sheets.summary(r)});
  const submit=(id,data)=>sheets.modify(r,'me',play.sheetData({id,querySelector:()=>null},
    new URLSearchParams(data)));
  const move=(...steps)=>submit('move',{path:steps.join(',')});
  return {r,actor,phone,move,submit};
}
const exits=html=>[...html.matchAll(/data-dest="([^"]+)"/g)].map(m=>m[1]);

test('逐间走进 42 个房间，手机地图、行动页和服务端开放的入口一致',()=>{
  const draws=['101','B107','B206','B301','B501','B503','B505','B601'];
  const effects=['B101','B304'];
  const functions=ids.filter(name);
  assert.equal(functions.length,18);
  assert.equal(ids.length-functions.length,24);
  for(const id of ids){
    const [from]=neighbors(id,{basic:true});
    const {phone,move}=visit(from);
    assert.ok(exits(moveForm(phone())).includes(id),from+' → '+id);
    move(id);
    const s=phone(),d=play.dashboard(s),m=atlas(s);
    assert.equal(s.sheet.location,id);
    assert.ok(m.includes('data-room-facts="'+id+'"'),id);
    assert.ok(m.includes(name(id)||'普通房'),id);
    assert.equal(d.includes('data-act="effect"'),effects.includes(id),id);
    assert.equal(d.includes('data-act="scan"'),id==='201',id);
    assert.equal(d.includes('class="room-loot"'),draws.includes(id)||id==='202',id);
    assert.equal(s.sheet.loot.canDraw,draws.includes(id),id);
    assert.equal(s.sheet.hp,id==='102'?9:10,id);
    assert.doesNotMatch(d+m,/undefined|NaN/,id);
  }
});

test('停机坪下一轮可飞到回收站再滑入垃圾场，不能倒滑或在同轮折返起飞',()=>{
  const {r,phone,move}=visit('104');
  move('202');
  assert.match(play.dashboard(phone()),/下轮可搭直升机/);
  r.round++;
  sheets.onRound(r);
  assert.deepEqual(exits(moveForm(phone())).sort(),['101','104','201','B101','B103','B105']);
  assert.throws(()=>move('104','202','B105'),/通路不可用/);
  move('B105','B503');
  assert.deepEqual(phone().sheet.plan.path,['B105','B503']);
  assert.equal(phone().sheet.loot.limit,5);
  r.round++;
  sheets.onRound(r);
  assert.ok(!exits(moveForm(phone())).includes('B105'));
  assert.throws(()=>move('B105'),/通路不可用/);
});

test('传送室一跳覆盖 24 个普通房，绳索可接传送，暗影只能跨层',()=>{
  const standard=ids.filter(id=>!name(id));
  const portal=visit('B403');
  assert.deepEqual(exits(moveForm(portal.phone())).sort(),standard.slice().sort());
  const climber=visit('B306');
  climber.actor.bag.push('绳索');
  assert.match(moveForm(climber.phone()),/B403<\/b><span>传送室 · 绳索/);
  climber.move('B403','B103');
  assert.equal(climber.phone().sheet.location,'B103');
  const ghost=visit('B306');
  Object.assign(ghost.actor,{shadow:true,hp:0});
  assert.match(moveForm(ghost.phone()),/B403<\/b><span>传送室 · 暗影/);
  assert.throws(()=>ghost.move('B403','B103'),/通路不可用/);
  ghost.move('B403','B504');
  assert.equal(ghost.phone().sheet.location,'B504');
});

test('激光室每次进入扣血，路过基因库不强化，停留后快照不泄露且下轮只保留属性',()=>{
  const {r,actor,phone,move}=visit('B104');
  move('102','201','102');
  assert.equal(actor.hp,8);
  assert.equal(actor.scan,null);
  r.round++;
  sheets.onRound(r);
  move('201');
  assert.equal(actor.hp,8);
  assert.deepEqual(actor.scan,[[1,4,4,5],[2,3,3,4]]);
  assert.match(play.panes('scan',phone())[1],/data-scan-seat="1".*data-scan-seat="2"/s);
  assert.equal(phone('peer').sheet.scan,null);
  assert.doesNotMatch(JSON.stringify(sheets.summary(r)),/scan|基因强化/);
  r.round++;
  sheets.onRound(r);
  assert.equal(actor.scan,null);
  assert.deepEqual([actor.power,actor.speed,actor.load],[4,4,5]);
});

test('操作室仅在终点可重分一次，保留基因总量，负重不足时手机先引导弃牌',()=>{
  const {actor,phone,move,submit}=visit('B303');
  actor.bag.push('水','粮食');
  const change=(power,speed,load)=>submit('effect',{power,speed,load});
  assert.throws(()=>change(6,3,1),/确认移动/);
  move('B304');
  assert.match(play.panes('effect',phone())[1],/data-total="10".*name="power".*name="speed".*name="load"/s);
  assert.throws(()=>change(8,3,1),/分完/);
  assert.throws(()=>change(9,0,1),/速度/);
  change(6,3,1);
  assert.deepEqual([actor.power,actor.speed,actor.load],[6,3,1]);
  assert.throws(()=>change(5,3,2),/不可用/);
  assert.match(actionBar(phone()),/超重 1 点/);
  submit('discard',{item:'水'});
  assert.match(actionBar(phone()),/选择毒气楼层/);
  assert.doesNotMatch(play.dashboard(phone()),/data-act="effect"/);
});

test('控制室加票只修改基础票，领袖额外票保留，不能兼选解毒或重复使用',()=>{
  const {r,phone,move,submit}=visit('B102','意见领袖');
  r.hazards=['B2'];
  move('B101');
  const choices=play.panes('effect',phone())[1];
  assert.match(choices,/value="votes".*value="B204"/s);
  assert.equal(phone().sheet.plan.weight,3);
  submit('effect',{room:'votes'});
  assert.match(actionBar(phone()),/12 票/);
  assert.throws(()=>submit('effect',{room:'B204'}),/不可用/);
  assert.deepEqual(r.game.safe,[]);
  submit('vote',{level:'B7'});
  sheets.validateDone(r,'me');
  r.round++;
  sheets.onRound(r);
  assert.equal(phone().sheet.plan.weight,3);
});

test('关闭后仍可走进控制室、操作室、基因库，手机隐藏对应功能，服务端也拒绝提交',()=>{
  for(const [from,id] of [['B102','B101'],['B303','B304'],['102','201']]){
    const {r,phone,move,submit}=visit(from);
    r.game.blocked.push(id);
    assert.deepEqual(phone().sheet.travel.blocked,[]);
    move(id);
    const d=play.dashboard(phone());
    assert.match(d,/房间功能关闭/);
    assert.doesNotMatch(d,/data-act="(effect|scan)"/);
    assert.equal(phone().sheet.power,3);
    assert.equal(phone().sheet.scan,null);
    assert.throws(()=>submit('effect',{room:'votes',power:6,speed:2,load:2}),/不可用/);
    assert.deepEqual(phone('peer').sheet.travel.blocked,[]);
  }
});

test('黑客封锁捷径后自己的下一步和自动规划立即避开该捷径，其他人行动前仍不知情',()=>{
  for(const [id,target] of [['B105','B503'],['B403','B103'],['202','201']]){
    const {r,phone,submit}=visit(id,'黑客');
    r.sheets.get('peer').location=id;
    assert.ok(exits(moveForm(phone())).includes(target));
    submit('skill',{mode:'block',room:id});
    const own=phone(),peer=phone('peer');
    assert.deepEqual(own.sheet.travel.blocked,[id]);
    assert.ok(!exits(moveForm(own)).includes(target));
    assert.ok(pathTo(id,target,own.sheet.travel).length>1);
    assert.deepEqual(peer.sheet.travel.blocked,[]);
    assert.deepEqual(pathTo(id,target,peer.sheet.travel),[target]);
    assert.doesNotMatch(JSON.stringify(sheets.summary(r)),/blockedRoom|本轮已关闭/);
    r.round++;
    sheets.onRound(r);
    assert.deepEqual(phone().sheet.travel.blocked,[]);
    assert.ok(exits(moveForm(phone())).includes(target));
  }
});
