'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {actionBar,endChoices}=require('../public/player-turn.js');
const {moveForm}=require('../public/atlas.js');
const {journeyMap}=require('../public/journey-map.js');
const {paneMemory}=require('../public/pane-memory.js');
const {box}=require('../public/schematic.js');
const {ids,neighbors}=require('../public/routes.mjs');
const {dashboard,sheetData}=require('../public/play.js');

function turn(){
  return {code:'0001',me:'alice',phase:'turn',round:1,current:1,finished:[],guided:true,checks:{hazards:[]},
    players:[{seat:1},{seat:2}],sheet:{job:'私家侦探',seat:1,location:'B103',bag:[],maxSteps:3,
      plan:{moved:false,use:[],weight:1},loot:{},targeted:[],used:{}}};
}
test('复盘所有相邻通路、单向管道、跳跃和折返的路线与动画经过房间中心',()=>{
  const point=id=>box(id).cx+' '+box(id).cy;
  const routes=ids.flatMap(from=>neighbors(from,{rope:true,helicopter:true}).map(to=>[from,to]));
  routes.push(['B105','B503'],['103','104','103','B106'],['202','B103'],['B403','B603']);
  assert(routes.length>130);
  for(const route of routes){
    const html=journeyMap([{seat:1,route},{seat:2,route:[route.at(-1)]}],1);
    const d=html.match(/class="jm-line" d="([^"]+)"/)[1];
    assert.ok(d.startsWith('M'+point(route[0])));
    assert.ok(d.endsWith(' '+point(route.at(-1)))||d.endsWith('L'+point(route.at(-1))));
    assert.ok(html.includes('<animateMotion path="'+d+'"'));
    for(const id of route){
      assert.ok(html.includes('data-jm-node="'+id+'"'));
      assert.ok(d.includes(point(id)));
    }
  }
});
test('移动在行动页内逐步选择，底栏按条件显示跟踪、超重、选留、投票和结束',()=>{
  const s=turn(),x=s.sheet,html=()=>actionBar(s);
  assert.match(html(),/data-act="skill"[^>]*>.*改用跟踪/);
  assert.doesNotMatch(html(),/data-act="move"/);
  x.targeted=[2];assert.equal(html(),'');x.targeted=[];
  x.used.track=3;assert.equal(html(),'');x.used.track=0;
  x.forced='101';assert.equal(html(),'');
  x.job='暗影使者';assert.equal(html(),'');
  x.forced='';assert.equal(html(),'');
  x.over=true;assert.match(html(),/整理背包/);x.over=false;
  x.loot.choose=['药片'];assert.match(html(),/选留/);
  x.plan.moved=true;assert.match(html(),/选留/);
  x.loot.choose=null;x.loot.gold=['水'];assert.match(html(),/兑换/);
  x.loot.gold=null;assert.match(html(),/选择毒气/);
  x.plan.vote='B3';assert.match(html(),/我已完成/);
  x.plan.vote='';x.shadow=true;assert.match(html(),/我已完成/);
  x.shadow=false;assert.match(html(),/选择毒气/);
  s.current=2;s.finished=[1,2];x.gift={from:2,to:1,item:'垃圾',choices:['药片']};
  assert.match(html(),/选择交出的道具/);
  x.gift=null;assert.equal(html(),'');
  for(const me of ['host','screen',null]){
    const state={...turn(),me};
    assert.equal(actionBar(state),'');
  }
});
test('可抽牌时保留返回抽卡和跳过两种结果，背包与目标都不强制使用',()=>{
  const s=turn();s.sheet.location='101';s.sheet.plan.vote='B5';
  s.sheet.loot={canDraw:true,limit:3};
  assert.match(endChoices(s),/101 水塔.*B5.*可抽 3 张.*去抽卡.*跳过抽卡并提交/);
  s.sheet.loot.canDraw=false;
  assert.doesNotMatch(endChoices(s),/去抽卡|跳过/);
  assert.match(endChoices(s),/确认提交/);
  assert.doesNotMatch(endChoices(s),/预选道具|提交后轮到下一位/);
  s.sheet.plan.forecast=[2,3];s.sheet.plan.use=['药片'];
  assert.match(endChoices(s),/死亡预告.*2 人.*预选道具.*药片/);
});
test('手机只有一张行动图，从 B103 出发只展示 B102 和 B104 两个相邻按钮',()=>{
  const s=turn();
  const view=dashboard(s);
  assert.equal((view.match(/<form id="move"/g)||[]).length,1);
  assert.ok(view.includes(moveForm(s)));
  assert.equal((view.match(/data-map-room=/g)||[]).length,42);
  assert.doesNotMatch(view,/data-planning-room=|data-am-mode=|data-dest="101"/);
  assert.deepEqual([...view.matchAll(/data-dest="([^"]+)"/g)].map(m=>m[1]).sort(),['B102','B104']);
  assert.match(view,/name="path" value=""/);
  assert.match(view,/data-am-undo/);assert.match(view,/data-am-reset/);
  assert.match(view,/<button[^>]*type="submit"[^>]*disabled/);
  assert.doesNotMatch(dashboard({...s,current:2}),/<form id="move"/);
  assert.doesNotMatch(dashboard({...s,finished:[1]}),/<form id="move"/);
  s.sheet.forced='101';
  assert.match(dashboard(s),/<form id="move"/);
  s.sheet.over=true;
  assert.doesNotMatch(dashboard(s),/<form id="move"/);
});
test('禁用路径或确认按钮均不能提交，保留催眠指定原地的合法零步与实际逐步路径',()=>{
  const fd=new FormData();
  const form={id:'move',querySelector:()=>({disabled:false})};
  assert.throws(()=>sheetData(form,fd),/重新选择/);
  fd.set('path','');assert.deepEqual(sheetData(form,fd),{op:'move',path:[]});
  fd.set('path','B102,101');assert.deepEqual(sheetData(form,fd),{op:'move',path:['B102','101']});
  form.querySelector=()=>({disabled:true});assert.throws(()=>sheetData(form,fd),/重新选择/);
});
test('技能表单草稿可以跨笔记操作，切换座位、回合、阶段或改变可行动条件后自动清除',()=>{
  const f={open:true,dataset:{},children:[],scrollTop:14,querySelector:k=>k.includes('form')?{}:null,
    replaceChildren(...items){this.children=items}};
  for(const change of [s=>s.me='bob',s=>s.round++,s=>s.phase='review',s=>s.sheet.forced='B101',s=>s.sheet.plan.moved=true]){
    const s=turn(),draft=paneMemory(f);
    draft.sync(s);f.children=['chosen'];draft.mark('skill');draft.hold();
    assert.deepEqual(f.children,[]);
    draft.sync({...s,private:{notes:'new'}});
    assert(draft.restore('skill'));assert.deepEqual(f.children,['chosen']);
    draft.hold();change(s);draft.sync(s);assert(!draft.restore('skill'));
  }
});
