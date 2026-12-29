'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {notebookModel}=require('../public/star-notes.js');
const {starBoard,mineDetail}=require('../public/star-board.js');
const {blank,update}=require('../server/star-notes.cjs');
const player=notebook=>({code:'1234',me:'member',star:{self:{notebook,mines:[]},board:Array(144).fill(0),blast:[],path:[],carPath:[]}});
const danger={mark:'danger',text:'可能有雷'};
const plan={mark:'plan',text:'第二轮路线'};
const a=blank('a'.repeat(24));
const noop=()=>{};

test('星图笔记 · 私人标记与雷数叠加，公开星图不带备注，文字按原样显示',()=>{
  const state=player({...a,cells:{0:danger,3:{mark:'',text:'"><svg onload=1>'}}});
  const html=starBoard(state,{own:true,notes:true,selectable:[0,3]});
  assert.match(html,/疑似有雷，可能有雷/);
  assert.match(html,/&lt;svg onload=1&gt;/);
  assert.doesNotMatch(html,/<svg|swCell/);
  assert.equal((html.match(/data-act="snCell"/g)||[]).length,144);
  assert.doesNotMatch(starBoard(state),/sb-flag|可能有雷|onload/);
  assert.match(starBoard(state,{own:true,radar:[3],markers:{0:'普'}}),/普<small>3/);
});
test('星图笔记 · 五类已埋地雷按实际覆盖标注，追击目标不标雷，叠雷按类型统计',()=>{
  const state=player(a),g=state.star;
  g.board[0]=2;
  g.self.mines=[
    {kind:'normal',cells:[1]},{kind:'normal',cells:[1]},
    {kind:'matrix',cells:[2,3,14,15]},{kind:'normal',cells:[14]},
    {kind:'chase',cells:[5],target:0},{kind:'spore',cells:[6]},{kind:'purge',cells:[7]}
  ];
  const html=starBoard(state,{own:true,notes:true,selectable:[1,5]});
  for(const mark of ['普<small>2</small>','矩','矩普','追','孢','净']){
    assert.ok(html.includes('>'+mark+'</button>'),mark);
  }
  assert.equal((html.match(/>矩<\/button>/g)||[]).length,3);
  assert.equal(mineDetail(g,0),'');
  assert.match(mineDetail(g,1),/普通地雷 ×2/);
  assert.match(mineDetail(g,5),/追击地雷 → A1/);
  assert.match(mineDetail(g,14),/矩阵地雷、普通地雷/);
  g.self.mines=[];
  assert.equal(mineDetail(g,5),'');
  assert.doesNotMatch(starBoard(state,{own:true}),/sb-own|data-mine/);
});
test('星图笔记 · 雷达和公开透视保留总数，自己的雷种与待埋标记只在私人星图显示',()=>{
  const state=player({...a,cells:{0:danger}}),g=state.star;
  g.self.mines=[{kind:'purge',cells:[0]}];
  g.self.radar=[3,1];
  const opts={radar:g.self.radar,markers:{0:'普'}};
  const html=starBoard(state,{own:true,...opts});
  assert.match(html,/sb-danger[^<]+<\/em>净普<small>3<\/small>/);
  assert.match(mineDetail(g,0),/我的雷 1 枚 · 净化地雷 · 全格共 3 枚/);
  assert.equal(mineDetail(g,1),'');
  assert.doesNotMatch(starBoard(state,opts),/净化|sb-own|sb-flag|sb-scan|data-mine|待埋/);
  g.self.radar=null;
  g.scan={cell:0,count:3};
  assert.match(starBoard(state,{own:true}),/净<small>3<\/small>/);
  assert.match(starBoard(state),/地雷 3 枚[^>]*>3<\/span>/);
  assert.doesNotMatch(starBoard(state),/净化|我的雷|data-mine/);
});
test('星图笔记 · 多格连点、单格修改、撤销与正文分开保存，旧快照不能覆盖',async()=>{
  let remote=a;
  const m=notebookModel({save:t=>remote=update(remote,t),changed:noop});
  m.sync(player(remote));
  m.edit(0,danger,true);m.edit(4,plan,true);m.edit(4,{mark:'',text:''},true);
  assert.equal(m.undo(),4);
  m.edit('text','下轮留 5 金币');
  await m.flush();
  assert.equal(remote.revision,3);
  assert.deepEqual(remote.cells,{0:danger,4:plan});
  m.sync(player(a));assert.deepEqual(m.snapshot(),remote);
  assert.equal(m.status(),'saved');
  m.edit(4,{...plan,text:'新路线'});m.undo();
  await m.flush();assert.deepEqual(remote.cells[4],{mark:'',text:'新路线'});
});
test('星图笔记 · 请求尚未结束时继续输入，依次保存最终文本',async()=>{
  let remote=a,release;
  const stall=new Promise(resolve=>release=resolve);
  const m=notebookModel({save:async t=>{await stall;return remote=update(remote,t)},changed:noop});
  m.sync(player(remote));m.edit(0,danger);
  const done=m.flush();
  m.edit(0,{...danger,text:'新情报'});m.edit(5,plan);
  release();await done;
  assert.equal(remote.cells[0].text,'新情报');
  assert.deepEqual(remote.cells[5],plan);
  assert.equal(m.status(),'saved');
});
test('星图笔记 · 同步冲突只影响被修改的格子，不覆盖其他端笔记',async()=>{
  let remote=a;
  const m=notebookModel({save:t=>remote=update(remote,t),refresh:()=>remote,changed:noop});
  m.sync(player(remote));
  m.edit(0,danger);
  remote={...a,revision:1,cells:{5:plan}};
  await m.flush();
  assert.deepEqual(remote.cells,{0:danger,5:plan});
  m.edit(0,plan);
  remote={...remote,revision:3,cells:{0:{mark:'safe',text:''},5:plan}};
  await m.flush();assert.equal(m.status(),'conflict');
  assert.equal(remote.cells[0].mark,'safe');
  await m.retry();assert.equal(remote.cells[0].mark,'plan');
  assert.deepEqual(remote.cells[5],plan);
});
test('星图笔记 · 断网刷新恢复未提交的备注，不串到其他座位和下一局',async()=>{
  const map=new Map();
  const storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
  const m=notebookModel({storage,save:()=>{throw Error('网络不可用')},changed:noop});
  m.sync(player(a));m.edit(0,danger);await m.flush();assert.equal(m.status(),'offline');
  const next=notebookModel({storage,save:t=>update(a,t),changed:noop});
  next.sync({...player(a),me:'other'});assert.deepEqual(next.snapshot().cells,{});
  next.sync(player(blank('b'.repeat(24))));assert.deepEqual(next.snapshot().cells,{});
  next.sync(player(a));assert.deepEqual(next.snapshot().cells[0],danger);
  await next.flush();assert.equal(next.status(),'saved');assert.equal(map.size,0);
});
test('星图笔记 · 等候时点击整张地图均为记笔记，不会埋雷或占领',()=>{
  const html=starBoard(player(a),{own:true,memo:true});
  assert.equal((html.match(/data-act="starNotes"/g)||[]).length,144);
  assert.doesNotMatch(html,/data-act="swCell"/);
  assert.match(html,/data-id="0"[^>]*A1，空格，记一笔/);
});
