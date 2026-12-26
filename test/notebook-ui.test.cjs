'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');

const state={
  code:'1234',me:'me',guided:true,phase:'talk',round:3,rounds:6,
  private:{notes:''},checks:{shadows:[3]},notice:'楼层公示',
  players:[{id:'me',seat:1,name:'甲'},{id:'b',seat:2,name:'乙<img>'},{id:'c',seat:3,name:'丙'}]
};

test('笔记默认显示玩家格和正文，工具折叠，公屏无私人标注',async()=>{
  const {notebook}=await import('../public/notebook.js');
  const text='\n</textarea><img src=x>原文';
  const html=notebook({...state,private:{notes:text}});
  assert.equal((html.match(/data-nb="player"/g)||[]).length,4);
  assert.match(html,/nb-grid.*avatar-shadow.*data-nb-text/s);
  assert.match(html,/<details class="nb-more"><summary>.*data-nb-find/s);
  assert.match(html,/<button type="submit"[^>]*aria-live="polite">保存<\/button>/);
  assert.doesNotMatch(html,/保存并(?:关闭|收起)/);
  assert.doesNotMatch(html,/<img|name="job"/);
  assert.match(html,/&lt;img src=x&gt;原文/);
  assert.match(notebook({...state,guided:false}),/name="job"/);
  for(const me of ['host','screen',null])assert.equal(notebook({...state,me}),'');
});

test('选座不写空笔记，标记可逆，保持旧记录、草稿、自动保存及房间隔离',async t=>{
  const {notebook,initNotebook,focusPlayer,restoreNotebook,syncNotebook,noteStatus}=await import('../public/notebook.js');
  const listeners={},nodes={},changes=[];
  const html=notebook(state);
  const form={
    id:'notes',dataset:{nbRoot:html.match(/data-nb-root="(\d+)"/)[1]},
    elements:{notes:{value:'',dispatchEvent(e){assert.equal(e.type,'input');assert.ok(e.bubbles);changes.push(this.value)}}},
    querySelector:k=>k==='.nb-job'?null:(nodes[k]??={dataset:{}}),
    closest:()=>null,remove(){this.removed=true}
  };
  const original=globalThis.document;
  t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original});
  globalThis.document={getElementById:()=>form,addEventListener:(name,fn)=>{listeners[name]=fn}};
  initNotebook();
  const body=Object.assign(form.querySelector('[data-nb-text]'),{
    value:'',form,hasAttribute:k=>k==='data-nb-text',setSelectionRange(){}
  });
  function type(text){body.value=text;listeners.input({target:body})}
  function tap(nb,key){listeners.click({target:{closest:()=>({form,dataset:{nb,key}})}})}
  assert.equal(focusPlayer(9),false);
  type('随手记原文');
  assert.ok(focusPlayer(2));
  assert.equal(body.value,'');
  focusPlayer(3);focusPlayer(2);
  assert.deepEqual(changes,['随手记原文']);
  type('位置 B301');
  tap('mark','可信');tap('mark','存疑');
  assert.equal(body.value,'【存疑】 位置 B301');
  listeners.change({target:{form,value:'1',hasAttribute:k=>k==='data-estimate-round'}});
  const button=form.querySelector('.nb-save button[type=submit]');
  body.selectionStart=2;body.scrollTop=40;
  noteStatus(form,'pending');
  assert.equal(button.textContent,'保存中…');
  noteStatus(form,'failed');
  assert.equal(button.textContent,'重新保存');
  assert.match(form.querySelector('.draft-hint').textContent,/保存失败/);
  syncNotebook({...state,private:{notes:changes.at(-1)}});
  noteStatus(form,'saved');
  assert.equal(button.textContent,'已保存');
  assert.equal(form.querySelector('.draft-hint').textContent,'');
  assert.match(form.querySelector('.nb-estimates').innerHTML,/data-seat="2" data-round="1"/);
  assert.deepEqual([body.value,body.selectionStart,body.scrollTop],['【存疑】 位置 B301',2,40]);
  noteStatus(form,'dirty');
  assert.equal(button.textContent,'保存');
  syncNotebook({...state,round:4,notice:'新的消息'});
  assert.equal(body.value,'【存疑】 位置 B301');
  focusPlayer(0);assert.equal(body.value,'随手记原文');
  focusPlayer(2);tap('mark','存疑');
  assert.equal(body.value,'位置 B301');
  type('');assert.equal(changes.at(-1),'随手记原文');
  type('重新记录');
  assert.deepEqual(JSON.parse(changes.at(-1)).entries.at(-1),['重新记录',0,[2],0]);
  const old=[['旧的多人记录',2,[1,3],1],['旧记录 A',1,[2],0],['旧记录 B',2,[2],1]];
  const draft=JSON.stringify({floorNotes:1,entries:old});
  restoreNotebook(draft);
  focusPlayer(3);assert.equal(body.value,'');
  focusPlayer(2);assert.equal(body.value,'旧记录 B');
  type('更新 B');
  assert.deepEqual(JSON.parse(changes.at(-1)).entries,[old[0],old[1],['更新 B',2,[2],1]]);
  const saved=changes.length;
  type('超'.repeat(10001));assert.equal(changes.length,saved);assert.equal(body.value,'更新 B');
  syncNotebook({...state,code:'9999'});
  assert.ok(form.removed);assert.equal(focusPlayer(1),false);
});
