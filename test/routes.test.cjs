'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ids, spawn, bounds, floor, name, neighbors, distance, pathTo, air } = require('../public/routes.mjs');

test('42 个热点都落在原图中，不重叠，6 个出生点均可查询', () => {
  assert.equal(new Set(ids).size,42);
  assert.deepEqual(spawn,['103','B103','B303','B307','B402','B603']);
  for (const id of ids) {
    const [x,y,w,h] = bounds(id);
    assert.ok(!!floor(id) && x>=0 && y>=0 && w>0 && h>0 && x+w<=1080 && y+h<=761);
    for (const other of ids) if (other!==id) {
      const [a,b,c,d] = bounds(other);
      assert.ok(x+w<=a || a+c<=x || y+h<=b || b+d<=y, id+' vs '+other);
    }
  }
  assert.equal(name('B501'),'大仓库');
  assert.equal(name('B505'),'粮仓');
  assert.equal(name('B605'),'');
  assert.deepEqual(neighbors('unknown'),[]);
  assert.equal(pathTo('unknown','201'),null);
  assert.equal(distance('201','unknown'),Infinity);
});

test('所有普通通路互通，距离与最短路径一致，基础路径不走捷径', () => {
  const opts={basic:true};
  for (const from of ids) {
    const direct=neighbors(from,opts);
    assert.equal(new Set(direct).size,direct.length);
    assert.ok(!direct.includes(from));
    for (const to of direct) assert.ok(neighbors(to,opts).includes(from));
    for (const to of ids) {
      const steps=pathTo(from,to,opts);
      assert.ok(steps);
      assert.equal(steps.length,distance(to,from));
      let at=from;
      for (const step of steps) {
        assert.ok(neighbors(at,opts).includes(step));
        at=step;
      }
      assert.equal(at,to);
    }
  }
  assert.equal(distance('B105','B106'),1);
  assert.equal(distance('B305','B306'),1);
  assert.equal(distance('B204','B304'),1);
  assert.equal(distance('B204','B305'),1);
  assert.equal(distance('201','102'),1);
  assert.equal(distance('B602','B701'),1);
  assert.ok(distance('B105','B503')>1);
  assert.ok(distance('202','201')>1);
  assert.ok(distance('B403','B103')>1);
  assert.deepEqual(pathTo('202','202'),[]);
});

test('管道、传送与航线分别受方向、起点、暗影和房间关闭影响', () => {
  assert.deepEqual(pathTo('B105','B503'),['B503']);
  assert.ok(!neighbors('B503').includes('B105'));
  assert.ok(!neighbors('B105',{blocked:['B105']}).includes('B503'));
  assert.ok(neighbors('B105',{blocked:['B105']}).includes('B106'));
  assert.ok(neighbors('B403').includes('B103'));
  assert.ok(!neighbors('B403').includes('B107'));
  assert.ok(!neighbors('B403',{blocked:['B403']}).includes('B103'));
  assert.deepEqual(neighbors('202'),['104']);
  assert.deepEqual(neighbors('202',{helicopter:true}),['104',...air]);
  assert.deepEqual(neighbors('202',{helicopter:true,blocked:['202']}),['104']);
  assert.deepEqual(pathTo('202','201',{helicopter:true}),['201']);
  assert.ok(pathTo('104','201',{helicopter:true}).length>2);
  assert.ok(!neighbors('B105',{shadow:true}).includes('B503'));
  assert.ok(!neighbors('B403',{shadow:true}).includes('B103'));
  assert.ok(!neighbors('202',{helicopter:true,shadow:true}).includes('201'));
});

test('绳索与暗影沿上下相接房间通行，基础模式忽略特殊能力', () => {
  for (const opts of [{rope:true},{shadow:true}]) {
    assert.ok(neighbors('B104',opts).includes('B203'));
    assert.ok(neighbors('B203',opts).includes('B104'));
    assert.ok(!neighbors('B104',opts).includes('B206'));
    assert.ok(!neighbors('B104',opts).includes('B304'));
    assert.ok(neighbors('B501',opts).includes('B302'));
  }
  for (const id of ids) assert.deepEqual(
    neighbors(id,{rope:true,shadow:true,helicopter:true,basic:true}),neighbors(id,{basic:true})
  );
});

test('公共地图只含原图与公开通路，行动表单只包含本人路径', async () => {
  const {atlas,miniMap,moveForm}=await import('../public/atlas.js');
  const s={me:'private-id',phase:'turn',current:1,finished:[],guided:true,
    sheet:{seat:1,plan:{moved:false},location:'103',bag:['私密道具'],maxSteps:3,travel:{}}};
  for (const html of [atlas(s),miniMap(s)]) {
    assert.match(html,/src="\/map.png"/);
    assert.equal((html.match(/class="am-id /g)||[]).length,42);
    assert.doesNotMatch(html,/私密道具|private-id|name="path"|section.svg/);
    assert.match(html,/楼梯.*廊桥.*单向管道/);
  }
  const markup=moveForm(s);
  assert.equal((markup.match(/data-map-room=/g)||[]).length,42);
  assert.match(markup,/name="path" value=""/);
  assert.match(markup,/type="submit" disabled/);
  assert.deepEqual(destinations(markup),['104','B106']);
  assert.doesNotMatch(markup,/data-am-mode=|data-planning-room=/);
  s.sheet.forced='B105';
  const forced=moveForm(s);
  assert.match(forced,/name="path" value=""/);
  assert.match(forced,/type="submit" disabled/);
  assert.deepEqual(destinations(forced),['104','B106']);
  s.sheet.forced='103';
  const stay=moveForm(s);
  assert.match(stay,/name="path" value=""/);
  assert.match(stay,/type="submit"/);
  assert.doesNotMatch(stay,/type="submit" disabled/);
});

function destinations(markup){
  return [...markup.matchAll(/data-dest="([^"]+)"/g)].map(m=>m[1]).sort();
}

// Exercise the delegated handler with the same start, budget and travel
// options as the rendered form. Nothing is posted and no browser is needed.
async function routeEditor() {
  const handlers = {};
  const previous = globalThis.document;
  let moveForm;
  try {
    globalThis.document={addEventListener(type,handler){handlers[type]=handler;}};
    ({moveForm}=await import('../public/atlas.js?movement-handlers'));
  } finally {
    if (previous===undefined) delete globalThis.document;
    else globalThis.document=previous;
  }
  return (patch={})=>{
    const s={me:'p',phase:'turn',current:1,finished:[],guided:true,
      sheet:{seat:1,location:'B103',maxSteps:3,travel:{},plan:{moved:false},...patch}};
    const markup=moveForm(s);
    const options=markup.match(/data-am-options="([^"]+)"/)[1].replaceAll('&quot;','"');
    const input={value:markup.match(/name="path" value="([^"]*)"/)[1],disabled:false};
    const submit={disabled:/type="submit" disabled/.test(markup)};
    const nodes={'[type="submit"]':submit,'.am-dests':{innerHTML:markup}};
    const form={
      id:'move',dataset:{amOptions:options},elements:{namedItem:()=>input},
      querySelectorAll:()=>[],querySelector:key=>nodes[key]??={}
    };
    const click=(dataset,attribute='')=>{
      const button={dataset,type:'button',closest:()=>form,hasAttribute:key=>key===attribute};
      handlers.click({target:{closest:()=>button}});
    };
    return {
      map:mapRoom=>click({mapRoom}),card:dest=>click({dest}),
      undo:()=>click({},'data-am-undo'),
      reset(){
        assert.equal(nodes['[data-am-reset]'].hidden,false);
        click({},'data-am-reset');
      },
      rooms:()=>destinations(nodes['.am-dests'].innerHTML),
      tip:()=>nodes['.am-tips'].textContent,
      valid(path){
        assert.equal(input.value,path);
        assert.equal(input.disabled,false);
        assert.equal(submit.disabled,false);
      },
      rejected(path){
        assert.equal(input.value,path);
        assert.equal(input.disabled,true);
        assert.equal(submit.disabled,true);
      },
      pending(path){
        assert.equal(input.value,path);
        assert.equal(submit.disabled,true);
      }
    };
  };
}

test('地图可规划或逐间走，越界后保留草稿并锁定，重选、退一步和重置可恢复', async t => {
  const editor=await routeEditor();
  await t.test('点终点补全途经房号，下一步按钮仍然只走相邻一步',()=>{
    const e=editor();
    e.pending('');
    assert.deepEqual(e.rooms(),['B102','B104']);
    e.map('101');e.valid('B102,101');
    e.reset();e.pending('');
    e.card('101');e.rejected('');
    e.map('B102');e.valid('B102');
    assert.deepEqual(e.rooms(),neighbors('B102').sort());
    e.card('101');e.valid('B102,101');
    assert.deepEqual(e.rooms(),['B102']);
    e.map('B701');e.rejected('B102,101');
    e.map('101');e.valid('B102,101');
    e.card('B104');e.rejected('B102,101');
    e.card('B102');e.valid('B102,101,B102');
    assert.deepEqual(e.rooms(),[]);
    e.map('B101');e.rejected('B102,101,B102');
    e.undo();e.valid('B102,101');
    e.map('B102');e.valid('B102,101,B102');
    e.map('B101');e.rejected('B102,101,B102');
    e.reset();e.pending('');
    assert.deepEqual(e.rooms(),['B102','B104']);
    e.card('B104');e.valid('B104');
    e.undo();e.pending('');
  });
  await t.test('可以途经起点但不能停在那里，折返也要扣步数',()=>{
    const e=editor();
    e.card('B102');e.map('B103');e.pending('B102,B103');
    e.card('B104');e.valid('B102,B103,B104');
    assert.deepEqual(e.rooms(),[]);
    e.undo();e.pending('B102,B103');
    e.undo();e.valid('B102');
  });
  await t.test('手选路段不被重写，地图规划受剩余步数和单向管道限制',()=>{
    const e=editor({maxSteps:5});
    e.map('B102');e.map('B205');e.valid('B102,B103,B104,B105,B205');
    e.reset();e.map('B501');e.valid('B104,B105,B503,B502,B501');
    e.undo();e.valid('B104,B105,B503,B502');
    const reverse=editor({location:'B503',maxSteps:2});
    reverse.map('B105');reverse.rejected('');
    const blocked=editor({location:'B105',maxSteps:2,travel:{blocked:['B105']}});
    blocked.map('B402');blocked.rejected('');
  });
  await t.test('催眠只允许指定终点，可按普通通路规划，指定本人原地可直接确认零步',()=>{
    const e=editor({forced:'101',maxSteps:1});
    e.pending('');
    assert.deepEqual(e.rooms(),['B102','B104']);
    e.map('101');e.valid('B102,101');e.reset();
    e.card('B102');e.pending('B102');
    e.map('101');e.valid('B102,101');
    e.undo();e.pending('B102');
    e.card('101');e.valid('B102,101');
    e.map('B102');e.pending('B102,101,B102');
    e.reset();e.pending('');
    const stay=editor({forced:'B103'});
    stay.valid('');
    stay.map('B104');stay.pending('B104');
    stay.undo();stay.valid('');
  });
  await t.test('规划和手选都按路线计算激光，折返、撤回、暗影和肾上腺素保底均生效',()=>{
    const planned=editor({hp:7});
    planned.map('201');planned.valid('B104,102,201');
    assert.match(planned.tip(),/激光室.*最多扣 1 血/);
    const e=editor({location:'B104',hp:7});
    e.map('102');e.valid('102');
    assert.match(e.tip(),/激光室.*最多扣 1 血/);
    e.card('201');e.map('102');e.valid('102,201,102');
    assert.match(e.tip(),/最多扣 2 血/);
    e.undo();assert.match(e.tip(),/最多扣 1 血/);
    e.undo();e.undo();e.card('B103');assert.equal(e.tip(),'');
    for(const extra of [{travel:{shadow:true}},{travel:{blocked:['102']}},{hp:1,boost:true}]){
      const safe=editor({location:'B104',...extra});
      safe.map('102');safe.valid('102');assert.equal(safe.tip(),'');
    }
    const start=editor({location:'102'});
    start.map('201');start.valid('201');assert.equal(start.tip(),'');
  });
  await t.test('仅允许当前一步具备的特殊通路，折返停机坪后不再显示航线',()=>{
    const airfield=editor({location:'202',travel:{helicopter:true}});
    assert.deepEqual(airfield.rooms(),['104',...air].sort());
    airfield.map('104');airfield.card('202');airfield.pending('104,202');
    assert.deepEqual(airfield.rooms(),['104']);
    airfield.map('201');airfield.rejected('104,202');
    const rope=editor({location:'B104',travel:{rope:true}});
    assert.ok(rope.rooms().includes('B203'));
    rope.card('B203');rope.valid('B203');
    const forced=editor({location:'B104',travel:{rope:true},forced:'B203'});
    assert.ok(!forced.rooms().includes('B203'));
    forced.map('B203');forced.valid('B105,B205,B204,B203');
  });
});

test('矢量图的 42 个房间与不同类型的通道均可见，方框和编号没有重复',async()=>{
 const {diagram,W,H,box}=await import('../public/schematic.js');
 const {ids,name}=await import('../public/routes.mjs');
 const markup=diagram();
 for(const id of ids){
  const a=box(id);
  assert.ok(a.x>=0&&a.r<=W&&a.t>0&&a.b<=H&&a.w>=100&&a.h>=74);
  assert.equal(markup.split('>'+id+'</text>').length,2);
  if(name(id))assert.ok(markup.includes('>'+name(id)+'</text>'));
  for(const other of ids)if(other!==id){
   const b=box(other);
   assert.ok(a.r<b.x||b.r<a.x||a.b<b.t||b.b<a.t,id+' and '+other);
  }
 }
 for(const [cls,n] of [['same',25],['stair',18],['bridge',2],['chute',1]]){
   assert.equal(markup.split('class="sm-link '+cls+'"').length-1,n);
 }
 assert.ok(!markup.includes('undefined')&&!markup.includes('NaN'));
});
