'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {EventEmitter}=require('node:events');
const {createRooms}=require('../server/rooms.cjs');

test('点赞从座位生成，只给本房间投屏和房主，不改进度，不接受任意弹幕',async t=>{
  const rooms=createRooms();
  t.after(()=>rooms.close());
  function send(path,data,token,expected=200) {
    const req=Readable.from(data?[Buffer.from(JSON.stringify(data))]:[]);
    req.method=data?'POST':'GET'; req.headers=token?{authorization:'Bearer '+token}:{};
    const res=new EventEmitter(), lines=[];
    return new Promise((resolve,reject)=>{
      res.writeHead=n=>{if(n!==expected)reject(Error(n+' vs '+expected+' '+path))};
      res.end=b=>{res.emit('close');resolve(b?JSON.parse(b):null)};
      res.write=b=>{lines.push(b);resolve(lines)};
      rooms.handle(req,res,new URL('/api/rooms'+path,'http://local'));
    });
  }
  const host=await send('',{}), base='/'+host.code;
  const player=await send(base+'/join',{name:'阿宝'});
  const other=await send('',{});
  const version=player.state.version;
  const wall=await send(base+'/events'), owner=await send(base+'/events',null,host.token);
  const mine=await send(base+'/events',null,player.token), away=await send('/'+other.code+'/events');
  const like={type:'cheer',name:'伪造身份',seat:7,message:'不应出现'};
  await send(base+'/action',like,undefined,401);
  await send(base+'/action',like,host.token,403);
  await send(base+'/action',like,player.token);
  await send(base+'/action',like,player.token,429);
  assert.equal(away.length,1);assert.equal(mine.length,1);
  for(const lines of [wall,owner]){
    assert.equal(lines.length,2);
    assert.equal(lines[1],':cheer {"seat":1,"name":"阿宝"}\n\n');
  }
  const s=await send(base,null,host.token);
  assert.equal(s.version,version);
  assert.ok(!s.undoLabel);
  assert.equal((await send(base+'/events')).length,1);
});

test('点选牌背按零起始下标提交，抽取前不传道具，公屏不出现翻牌结果',async()=>{
  const {deck,reveal}=await import('../public/cards.js');
  const {sheetData}=await import('../public/play.js');
  const state={me:'me',sheet:{location:'B501',loot:{canDraw:true,deckSize:8,limit:3},lastDraw:{location:'B501',indices:[4,7],cards:['手枪','粮食'],round:1}}};
  const backs=deck(state);
  assert.equal((backs.match(/name="indices"/g)||[]).length,8);
  assert.doesNotMatch(backs,/手枪|粮食/);assert.match(reveal(state),/手枪/);
  for(const me of ['host','screen']){
    assert.equal(deck({...state,me}),'');
    assert.equal(reveal({...state,me}),'');
  }
  const values=new FormData();
  values.append('indices','4');values.append('indices','7');
  assert.deepEqual(sheetData({id:'take',querySelector:()=>true},values),{op:'draw',indices:[4,7],count:2});
});

test('定位和公示相互隔离，不展示职业、位置、草稿、隐藏牌或行动计划',async()=>{
  const {mapPage,publicInfo}=await import('../public/views.js');
  const {miniMap}=await import('../public/atlas.js');
  const {dock}=await import('../public/handset.js');
  const s={code:'3333',guided:true,round:1,phase:'turn',me:'player',players:[{seat:1,name:'甲<同学>',score:9}],
    current:1,flags:['B1'],order:[1],history:[],finished:[],notice:'当前公示',
    checks:{news:[],report:[],infected:[[1,2]],shadows:[],hazards:['B6']},
    private:{notes:'我的草稿'},sheet:{job:'驯兽师',location:'B204',bag:['手枪'],log:['昨天行动'],plan:{vote:'2F'}}};
  assert.match(mapPage(s),/我在 B204 餐厅/);
  for(const view of [miniMap(s),mapPage({...s,me:'host'}),mapPage({...s,me:null,sheet:undefined})]){
    assert.doesNotMatch(view,/am-me|定位自己|我在 B204/);
  }
  const info=publicInfo(s);
  for(const text of ['当前公示','B1','B6','9 血','感染 2 层','行动中','甲&lt;同学&gt;'])assert.ok(info.includes(text));
  assert.doesNotMatch(info,/驯兽师|我的草稿|手枪|B204|昨天行动|2F|<同学>/);
  for(const name of ['公示','笔记','地图','技能','行动'])assert.ok(dock(s).includes(name));
});
