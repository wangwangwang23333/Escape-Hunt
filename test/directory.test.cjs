'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const catalog = import('../public/directory.js');
const views = import('../public/views.js');
const targetIds = html => [...html.matchAll(/data-dir-room="([^"]+)"/g)].map(m => m[1]);
function sections(html) {
  const headings = [...html.matchAll(/<section class="dir-links[^"]*"><h3>([^<]+)<\/h3>(.*?)<\/section>/g)];
  return Object.fromEntries(headings.map(m => [m[1],targetIds(m[2])]));
}

test('九层范围与 42 个唯一房号一致，只在主持界面显示公开标记按钮', async () => {
  const { roomIds, roomName, floorRange } = await catalog;
  const { mapPage, floorPage } = await views;
  const state = {phase:'talk',flags:['B1']};
  const map = mapPage(state);
  const collected = [];
  for (const f of ['2F','1F','B1','B2','B3','B4','B5','B6','B7']) {
    assert.ok(map.includes('>'+floorRange(f)+'</strong>'));
    const page = floorPage(f,state,false);
    assert.doesNotMatch(page,/data-act="mark"/);
    collected.push(...targetIds(page));
  }
  assert.deepEqual(collected,roomIds);
  assert.equal(new Set(collected).size,42);
  assert.equal(roomIds.filter(roomName).length,18);
  assert.equal(roomName('B102'),'');
  assert.equal(roomName('B701'),'停尸间');
  assert.match(floorPage('B1',state,true),/取消 B1 的公开标记/);
  assert.match(floorPage('B2',state,true),/向全场标记 B2/);
  assert.doesNotMatch(floorPage('B1',{...state,phase:'lobby'},true),/data-act="mark"/);
  assert.doesNotThrow(()=>floorPage('B1',null,false));
});

test('搜索兼容全角、小写、间隔和房名，具体房号优先', async () => {
  const { searchRooms } = await catalog;
  assert.deepEqual(searchRooms('ｂ１ ０５号'),['B105']);
  assert.deepEqual(searchRooms('回收'),['B105']);
  assert.deepEqual(searchRooms('201'),['201','B201']);
  assert.deepEqual(searchRooms('2F'),['201','202']);
  assert.deepEqual(searchRooms('B7层'),['B701']);
  assert.deepEqual(searchRooms('<script>'),[]);
  assert.deepEqual(searchRooms('  '),[]);
});

test('逐间校验同层、楼梯与廊桥的双向文字索引，特殊通路保留方向和条件', async () => {
  const { roomPage, roomIds } = await catalog;
  const reverse = {同层相邻:'同层相邻',楼梯上行:'楼梯下行',楼梯下行:'楼梯上行',廊桥:'廊桥'};
  const totals = {};
  for (const id of roomIds) {
    const page = roomPage(id);
    assert.doesNotMatch(page,/data-act="(mark|move|publish)"/);
    for (const [type,ids] of Object.entries(sections(page))) {
      for (const target of ids) {
        assert.ok(roomIds.includes(target));
        if (reverse[type]) assert.ok(sections(roomPage(target))[reverse[type]].includes(id));
      }
      totals[type]=(totals[type]||0)+ids.length;
    }
  }
  assert.equal(totals['同层相邻'],50);
  assert.equal(totals['廊桥'],4);
  assert.equal(totals['楼梯下行'],18);
  assert.deepEqual(sections(roomPage('B204'))['楼梯下行'],['B304','B305']);
  assert.deepEqual(sections(roomPage('202'))['有条件通路'],['B101','101','B103','201','B105']);
  assert.match(roomPage('202'),/下一轮/);
  assert.match(roomPage('B105'),/单向管道 · 通往 B503/);
  assert.match(roomPage('B503'),/仅从 B105 进入/);
  assert.match(roomPage('B403'),/任意普通房间/);
  assert.deepEqual(sections(roomPage('B403'))['有条件通路'],[]);
});

test('查阅链接会保存原查询词和滚动位置，逐级返回后可以清空搜索', async () => {
  const handlers = {};
  const previous = globalThis.document;
  try {
    globalThis.document = {addEventListener(name,fn){ handlers[name] = fn; }};
    await import('../public/directory.js?test-events');
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document=previous;
  }
  const heading = {textContent:'九层剖面图'};
  const dialog = {scrollTop:100,querySelector:()=>heading};
  const input = {value:'回收站',parentElement:{},focus(){},matches:()=>true,closest:()=>root};
  const home = {}, results = {};
  const nodes = {
    '[data-dir-home]':home,'[data-dir-results]':results,
    '[data-dir-clear]':{},'[data-dir-search]':input
  };
  const root = {
    dataset:{directory:''}, closest:()=>dialog,
    querySelector:key=>nodes[key]||{focus(){}}
  };
  function click(action,id) {
    const button = {dataset:{dirRoom:id},closest:()=>root,hasAttribute:key=>key===action};
    handlers.click({target:{closest:()=>button}});
  }
  handlers.input({target:input});
  assert.deepEqual(targetIds(results.innerHTML),['B105']);
  click('data-dir-room','B105');
  dialog.scrollTop=40;
  click('data-dir-room','B503');
  assert.match(results.innerHTML,/仅从 B105 进入/);
  click('data-dir-back');
  assert.match(results.innerHTML,/通往 B503/);
  assert.equal(dialog.scrollTop,40);
  click('data-dir-back');
  assert.equal(dialog.scrollTop,100);
  assert.equal(input.value,'回收站');
  assert.deepEqual(targetIds(results.innerHTML),['B105']);
  click('data-dir-clear');
  assert.equal(home.hidden,false);
  assert.equal(input.value,'');
  assert.equal(heading.textContent,'九层剖面图');
});
