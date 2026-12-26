'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {effectHTML}=require('../public/effects.js');
const {ids,byFloor}=require('../public/routes.mjs');

const locations=html=>[...html.matchAll(/<b>([^<]+)<\/b>/g)].map(m=>m[1]);
test('第 4、5 步仅使用本步公开战报，保留目标顺序与同房多次命中',()=>{
  const cases=[
    [3,'火箭筒袭击 · B204','rocket',['B204']],
    [3,'火箭筒袭击 · 101、B301、101','rocket',['101','B301','101']],
    [4,'新增毒气楼层 · B3','gas',['B3']],
    [4,'新增毒气楼层 · 2F、B2、B7','gas',['2F','B2','B7']]
  ];
  for(const [step,line,type,expected] of cases){
    const html=effectHTML(step,line);
    assert.match(html,new RegExp('^<div class="fx-scene fx-'+type+'"'));
    assert.match(html,/<svg .*viewBox=/);
    assert.deepEqual(locations(html),expected);
    assert.doesNotMatch(html,/href=|src=|<audio|<script|data-act=|<foreignObject|<image/);
    for(let i=0;i<8;i++)if(i!==step)assert.equal(effectHTML(i,line),'');
  }
  assert.match(effectHTML(3,cases[0][1]),/餐厅/);
  assert.match(effectHTML(3,cases[0][1]),/fx-flight/);
  assert.match(effectHTML(3,cases[0][1]),/fx-burst/);
  assert.match(effectHTML(4,cases[2][1]),/fx-cloud/);
});

test('从实际结算读取袭击与并列毒区，在对应的回放步骤才出现',()=>{
  const {resolve}=require('../server/settle.cjs');
  const {recapData,recapHTML}=require('../public/recap.js');
  const room={round:1,rounds:6,players:new Map(),sheets:new Map(),examples:[],hazards:[],
    game:{stock:{B701:[]},spent:[],blocked:[],safe:[]}};
  for(const seat of [1,2]){
    room.players.set(seat,{seat});
    room.sheets.set(seat,{seat,hp:10,power:3,location:seat===1?'101':'B204',log:[],bag:seat===1?['火箭筒']:[],
      plan:{rocket:seat===1?'B204':'',use:[],vote:seat===1?'B3':'B4',weight:1}});
  }
  assert.equal(resolve(room),'review');
  const data=recapData({guided:true,phase:'review',round:1,checks:{report:room.report}});
  const html=index=>recapHTML(data,{index,paused:true},1200);
  assert.match(html(3),/fx-rocket[\s\S]*火箭筒袭击 · B204/);
  assert.match(html(4),/rc-fumes[\s\S]*新增 <b>B3、B4/);
  assert.doesNotMatch(html(3),/fx-gas|B3、B4/);
  assert.doesNotMatch(html(4),/fx-rocket|火箭筒袭击/);
  assert.match(html(4),/rc-tile" data-room="B204"/);
  assert.doesNotMatch(html(5),/fx-scene/);
});

test('所有房号、全部九层并列及十个目标都有完整标签',()=>{
  for(const id of ids)assert.deepEqual(locations(effectHTML(3,'火箭筒袭击 · '+id)),[id]);
  const floors=Object.keys(byFloor);
  assert.equal(floors.length,9);
  assert.deepEqual(locations(effectHTML(4,'新增毒气楼层 · '+floors.join('、'))),floors);
  const targets=ids.slice(-10);
  assert.deepEqual(locations(effectHTML(3,'火箭筒袭击 · '+targets.join('、'))),targets);
});

test('未袭击、无新增毒气、混入无效房号或不可信文本时不播放',()=>{
  const invalid=[null,undefined,{},['B3'],12,'','无火箭筒袭击','没有新增毒气楼层',
    '火箭筒袭击 · ','火箭筒袭击 · B2','新增毒气楼层 · B302','新增毒气楼层 · B1、B8',
    '新增毒气楼层 · B3、','火箭筒袭击 · B204、B999','火箭筒袭击 · B204<img src=x>',
    '新增毒气楼层 · <b>B3</b>','公示 · 新增毒气楼层 · B3','发生暗影吸血 · B107'];
  for(const line of invalid)for(const step of [3,4])assert.equal(effectHTML(step,line),'');
});

test('插画跟随回顾计时和暂停，系统减少动态效果时保留静态图',()=>{
  const css=fs.readFileSync(path.join(__dirname,'../public/effects.css'),'utf8');
  assert.match(css,/animation-delay:\s*var\(--rc-delay/);
  assert.match(css,/\.rc-held\s+\.fx-scene[^}]+animation-play-state:\s*paused/);
  assert.match(css,/prefers-reduced-motion:\s*reduce[^}]+animation:\s*none/);
  assert.doesNotMatch(css,/url\(|@import/);
});
