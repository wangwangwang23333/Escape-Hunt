'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {noteRows,noteEditor,toggleIdentity}=require('../public/forest-notes.js');
const {notebookModel}=require('../public/notebook-model.js');
const {parseMark,makeMark,validMark}=require('../public/forest-mark.js');
const {suits}=require('../public/forest-rules.js');
const {forestPhone}=require('../public/forest-phone.js');
const {forestGuide}=require('../public/forest-guide.js');
const {starNotesView}=require('../public/star-notes.js');
const {phoneTabs}=require('../public/handset.js');
const {start,project,timeout}=require('../server/forest.cjs');
const {blank,update}=require('../server/forest-notes.cjs');

function game(){
  const players=new Map(Array.from({length:14},(_,i)=>{
    const id='player'+i;
    return [id,{id,name:'玩家'+i,seat:i+1,ready:true}];
  }));
  const room={game:{},players,requests:new Map()};
  start(room);
  const f=room.game.forest;
  const state=(me,notebook)=>({code:'3333',gameId:'forest',phase:room.phase,round:f.round,me,
    players:[...players.values()],forest:{...project(f,me),self:{...project(f,me).self,notebook}}});
  return {f,room,state};
}

test('笔记 · 字母和花色均可先标，重复点击取消单项，Joker 独占身份',()=>{
  for(const suit of suits)for(const rank of ['K','Q','J']){
    assert.equal(toggleIdentity(rank,suit),suit+rank);
    assert.equal(toggleIdentity(suit,rank),suit+rank);
    assert.equal(toggleIdentity(suit+rank,rank),suit);
    assert.equal(toggleIdentity(suit+rank,suit),rank);
    assert.equal(toggleIdentity(suit+rank,'Joker'),'Joker');
    assert.equal(toggleIdentity('Joker',rank),rank);
    assert.equal(toggleIdentity('Joker',suit),suit);
    for(const hp of [null,0,16,9999]){
      const value=makeMark(hp,suit+rank);
      assert.ok(validMark(value,14));
      assert.deepEqual(parseMark(value),{hp,identity:suit+rank});
    }
  }
  assert.equal(toggleIdentity('Joker','Joker'),'');
  assert.equal(makeMark(null,''),'');
  assert.equal(validMark('0|Joker',6),false);
});

test('笔记 · 只提供本局存在的花色和身份，星图工具保留',()=>{
  for(let count=6;count<=14;count++){
    const html=noteEditor(count);
    assert.equal(html.match(/class="fc-suit /g).length,Math.floor(count/3));
    assert.equal(html.includes('data-id="Joker"'),count%3!==0);
    for(const rank of ['J','Q','K'])assert.ok(html.includes('data-id="'+rank+'"'));
  }
  assert.match(starNotesView(),/data-act="snUndo"/);
  assert.doesNotMatch(forestGuide(),/都跟人走|最多出\d+血/);
});

test('笔记 · 行动页仅显示本人的标记，蓝盾代表已迎战，备注只在笔记内展开',()=>{
  const {room,f,state}=game();
  timeout(room);
  const a=f.people.find(p=>p.id===f.actor),b=f.people.find(p=>p!==a);
  b.defended=true;
  b.name='阿<七>';
  const book=update(blank(f.match),{id:f.match,revision:0,cell:b.id,mark:'16|♥K',comment:'<私密>约定'},f,a.id);
  const mine=state(a.id,book);
  assert.deepEqual(phoneTabs(mine).map(([tab])=>tab),['home','forestNotes','forestLog','forestGuide']);
  const list=noteRows(mine,book);
  assert.match(list,/阿&lt;七&gt;.*&lt;私密&gt;约定/);
  assert.equal(list.match(/data-act="fnPlayer"/g).length,13);
  assert.ok(!list.includes('data-id="'+a.id+'"'));
  assert.match(forestPhone(mine),/笔记 16 血 ♥K，已迎战/);
  assert.doesNotMatch(forestPhone(mine),/约定|未迎战/);
  assert.doesNotMatch(forestPhone(state(b.id,blank(f.match))),/fn-tag|16 血 ♥K|约定/);
});

test('笔记 · 换座、断线重连与撤销保持玩家归属，切换账号清除本地显示',async()=>{
  const {f,state}=game();
  const [a,b]=f.people;
  let book=blank(f.match);
  const storage=new Map(),opts={game:'forest',validKey:k=>k!==a.id&&f.people.some(p=>p.id===k),
    storage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k),removeItem:k=>storage.delete(k)},
    save:async d=>{assert.equal(d.type,'forestNote');return book=update(book,d,f,a.id)},changed:()=>{}};
  const m=notebookModel(opts);
  m.sync(state(a.id,book));
  m.edit(b.id,{mark:'16|♥K',text:'猜测'},true);
  m.reset();
  [a.seat,b.seat]=[b.seat,a.seat];
  m.sync(state(a.id,book));
  await m.flush();
  assert.equal(book.cells[b.id].mark,'16|♥K');
  assert.equal(storage.size,0);
  m.edit(b.id,{mark:'',text:''},true);
  await m.flush();
  assert.deepEqual(book.cells,{});
  assert.equal(m.undo(),b.id);
  await m.flush();
  assert.equal(book.cells[b.id].text,'猜测');
  m.sync(state(b.id,blank(f.match)));
  assert.deepEqual(m.snapshot().cells,{});
  assert.equal(m.canUndo(),false);
  m.reset();
});
