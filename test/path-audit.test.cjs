'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {ids,pathTo,neighbors,distance}=require('../public/routes.mjs');
const sheets=require('../server/sheets.cjs');

// Map audit fixture read from the supplied board, not derived from the
// production graph. Each row links consecutive rooms, including bridges.
const rows=[
  '201','202','101','102','103 104',
  'B101 B102 B103 B104 B105 B106 B107','B201 B202 B203 B204 B205','B206',
  'B301 B302 B303 B304 B305 B306 B307 B308','B401 B402','B403 B404 B405',
  'B501 B502 B503','B504 B505','B601 B602 B603 B604','B701'
].map(row=>row.split(' '));
const rooms=rows.flat();
// The documented fork below B204 leads to both B304 and B305.
const stairs={
  '201':'102','202':'104','101':'B102','102':'B104','103':'B106',
  B102:'B201',B105:'B205',B106:'B206',B204:'B304 B305',B206:'B308',
  B304:'B401',B307:'B404',B402:'B503',B405:'B505',B501:'B601',
  B504:'B604',B602:'B701'
};
// Additional top/bottom contacts. The double-height warehouse shares its
// ceiling with three rooms. Corner-only contacts do not form a passage.
const climb={
  '202':'103','104':'B106 B107',B101:'B201',B102:'B202',B103:'B202',
  B104:'B203 B204',B107:'B206',B201:'B301 B302',B202:'B302 B303',
  B203:'B303 B304',B205:'B305',B206:'B306 B307',B301:'B501',B302:'B501',
  B303:'B501',B305:'B401 B402',B306:'B403',B307:'B403',B308:'B405',
  B401:'B502 B503',B403:'B504',B404:'B504 B505',B502:'B601',B503:'B601 B602'
};
const air=['B101','101','B103','201','B105'];
const portals=['103','104','B102','B103','B104','B106','B201','B203','B205','B302','B303',
  'B305','B306','B307','B308','B401','B402','B404','B405','B502','B504','B602','B603','B604'];

function oracle(mode){
  const edges=new Map(rooms.map(room=>[room,new Set()]));
  function link(a,b){edges.get(a).add(b);edges.get(b).add(a)}
  function connect(sets){
    for(const [above,below] of Object.entries(sets))for(const id of below.split(' '))link(above,id);
  }
  for(const row of rows)for(let i=1;i<row.length;i++)link(row[i-1],row[i]);
  connect(stairs);
  if(!mode.forced&&(mode.rope||mode.shadow))connect(climb);
  const enabled=id=>!mode.forced&&!mode.shadow&&!mode.blocked?.includes(id);
  if(enabled('B105'))edges.get('B105').add('B503');
  if(enabled('B403'))for(const to of portals)edges.get('B403').add(to);

  // Independent all-pairs closure. Flying is available once, at departure
  // only. Adding it to the matrix itself would admit flights in mid-route.
  const d=rooms.map(a=>rooms.map(b=>a===b?0:edges.get(a).has(b)?1:Infinity));
  for(let k=0;k<rooms.length;k++)for(let i=0;i<rooms.length;i++)for(let j=0;j<rooms.length;j++)
    d[i][j]=Math.min(d[i][j],d[i][k]+d[k][j]);
  const flight=mode.round>1&&enabled('202');
  return {
    edges(from,first){
      return first&&from==='202'&&flight?new Set([...edges.get(from),...air]):edges.get(from);
    },
    steps(from,to){
      const j=rooms.indexOf(to), normal=d[rooms.indexOf(from)][j];
      if(from!=='202'||!flight)return normal;
      return Math.min(normal,...air.map(id=>1+d[rooms.indexOf(id)][j]));
    }
  };
}

// Every attempt gets a separate player and plan. Validation and movement
// effects use the real server handler, including the hidden closure list.
function fixture(mode,from,to,speed){
  const actor={
    seat:1,location:from,job:'暗影使者',hp:mode.shadow?0:4,load:4,power:3,speed,
    plan:{moved:false,path:[],use:[]},log:[],bag:mode.rope?['绳索']:[],bundle:[],
    forced:mode.forced?to:'',boost:!!mode.boost,shadow:!!mode.shadow
  };
  const room={
    phase:'turn',round:mode.round,current:1,finished:[],hazards:[],
    game:{blocked:mode.blocked||[],trades:[],stock:{},drops:[],spent:[]},
    sheets:new Map([['phone',actor]])
  };
  return {room,actor};
}
function verdict(mode,from,to,path,speed,allowed){
  const {room,actor}=fixture(mode,from,to,speed);
  const label=from+' → '+to+' 经 '+path.join('、')+'，速度 '+speed;
  let error;
  try{sheets.modify(room,'phone',{op:'move',path})}catch(e){error=e}
  if(!allowed){
    assert.equal(error?.status,409,label+' 应拒绝');
    assert.equal(actor.plan.moved,false,label);
    assert.equal(actor.location,from,label);
    return;
  }
  assert.ifError(error);
  assert.equal(actor.plan.moved,true,label);
  assert.equal(actor.location,to,label);
  assert.deepEqual(actor.plan.path,path,label);
  const active=id=>!mode.shadow&&!mode.blocked?.includes(id);
  const damage=active('102')?path.filter(id=>id==='102').length:0;
  assert.equal(actor.hp,mode.shadow?0:4-damage,label+' 激光室');
  const gene=Number(to==='201'&&active('201'));
  assert.deepEqual([actor.power,actor.speed,actor.load],[3+gene,speed+gene,4+gene],label+' 基因库');
}

const modes=[
  ['首轮普通行动',{round:1}],
  ['次轮开放直升机',{round:2}],
  ['携带绳索',{round:2,rope:true}],
  ['暗影跨层',{round:2,shadow:true}],
  ['催眠指定终点，绳索与肾上腺素不覆盖五步限制',{round:2,forced:true,rope:true,boost:true}],
  ...['202','B105','B403'].map(id=>['肾上腺素十步，秘密关闭 '+id,{round:2,boost:true,blocked:[id]}])
];
for(const [label,mode] of modes)test('移动全点对 · '+label,t=>{
  assert.equal(rooms.length,42);
  assert.deepEqual(new Set(ids),new Set(rooms));
  const reference=oracle(mode);
  let pairs=0,direct=0,accepted=0,reroute=0;
  for(const from of rooms){
    const {room}=fixture(mode,from,from,3);
    const {travel,maxSteps,loot}=sheets.view(room,'phone');
    assert.equal(maxSteps,mode.forced?5:mode.boost?10:3);
    assert.deepEqual(travel.blocked,[]);
    assert.equal(loot.blocked,false);
    // A hidden shutdown cannot be preannounced on the mover's map. Check
    // both their unprivileged suggestion and a legal replacement below.
    const options=mode.blocked?{...travel,blocked:mode.blocked}:travel;
    const exits=reference.edges(from,true);
    assert.deepEqual(new Set(neighbors(from,options)),exits,from+' 的直接出口');
    for(const to of rooms){
      pairs++;
      const steps=reference.steps(from,to);
      const path=pathTo(from,to,options);
      const key=from+' → '+to;
      assert.ok(Number.isFinite(steps)&&Array.isArray(path),key+' 不可达');
      assert.equal(path.length,steps,key+' 的最少步数错误');
      if(mode.forced)assert.equal(distance(from,to),steps,key+' 技能距离');
      let at=from;
      for(const [i,id] of path.entries()){
        assert.ok(reference.edges(at,i===0).has(id),key+' 含非法通路 '+at+' → '+id);
        at=id;
      }
      assert.equal(at,to,key);
      // Try every possible direct jump, even if the planner would avoid it.
      verdict(mode,from,to,[to],1,exits.has(to));
      if(exits.has(to))direct++;
      const budget=mode.boost||mode.forced?maxSteps:Math.max(1,steps);
      const allowed=steps<=budget&&(from!==to||!!mode.forced);
      verdict(mode,from,to,path,mode.boost?3:budget,allowed);
      if(allowed)accepted++;
      if(!mode.boost&&!mode.forced&&steps>1)verdict(mode,from,to,path,steps-1,false);
      if(mode.blocked){
        const suggested=pathTo(from,to,travel);
        const legal=suggested.every((id,i)=>reference.edges(i?suggested[i-1]:from,i===0).has(id));
        verdict(mode,from,to,suggested,3,legal&&from!==to&&suggested.length<=maxSteps);
        if(!legal)reroute++;
      }
    }
  }
  assert.equal(pairs,42*42);
  if(mode.blocked)assert.ok(reroute>0);
  t.diagnostic(JSON.stringify({pairs,direct,accepted,reroute}));
});

test('中途经过或折返停机坪不能起飞，催眠可以留在原地但不能擅自改终点',()=>{
  verdict({round:2},'104','201',['202','201'],2,false);
  verdict({round:2},'202','201',['104','202','201'],3,false);
  verdict({round:2},'202','202',['104','202'],2,false);
  verdict({round:2,forced:true},'202','202',[],2,true);
  verdict({round:2,forced:true},'202','202',['104'],2,false);
});

test('关闭激光室或基因库只禁用该房间效果，仍可穿过或抵达',()=>{
  for(const id of ['102','201'])verdict({round:2,blocked:[id]},'B104','201',['102','201'],2,true);
});

test('水塔与控制室只在拐角相接，跨层到控制室需要经过 B102',()=>{
  for(const special of [{rope:true},{shadow:true}]){
    const mode={round:2,...special};
    assert.deepEqual(pathTo('101','B101',special),['B102','B101']);
    verdict(mode,'101','B101',['B101'],1,false);
    verdict(mode,'B101','101',['101'],1,false);
    verdict(mode,'101','B101',['B102','B101'],2,true);
  }
});
