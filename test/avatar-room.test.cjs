'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const {EventEmitter} = require('node:events');
const {mkdtempSync,rmSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const {createRooms} = require('../server/rooms.cjs');
const {createStorage} = require('../server/persistence.cjs');

// Real router and SSE subscribers, without touching a running host's database.
async function table(t,{disk=false,storage}={}) {
  const dir=disk?mkdtempSync(join(tmpdir(),'floor-avatar-')):null;
  let rooms,path='/api/rooms';
  function open() {
    if (dir) storage=createStorage(dir);
    rooms=createRooms({storage});
  }
  function close() {rooms.close();if (dir) storage.close()}
  open();
  t.after(()=>{close();if (dir) rmSync(dir,{recursive:true,force:true})});
  function request(token,suffix='',body,status=200) {
    const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
    req.method=body?'POST':'GET';
    req.headers=token?{authorization:'Bearer '+token}:{};
    return new Promise((resolve,reject)=>{
      const res=new EventEmitter(), events=[];
      res.writeHead=n=>{res.status=n};
      res.write=chunk=>{
        if (chunk.startsWith('data: ')) events.push(JSON.parse(chunk.slice(6)));
        resolve(events);
      };
      res.end=chunk=>{
        res.emit('close');
        if (!chunk) return;
        try {
          const data=JSON.parse(chunk);
          assert.equal(res.status,status,data.error||body?.type||suffix);
          if (status!==200) assert.deepEqual(Object.keys(data),['error']);
          resolve(data);
        } catch(err) {reject(err)}
      };
      assert.ok(rooms.handle(req,res,new URL(path+suffix,'http://local')));
    });
  }
  const {code,token:host}=await request(null,'',{});
  path+='/'+code;
  const act=async(token,data,status)=>(await request(token,'/action',data,status)).state;
  return {
    host,act,request,restart(){close();open()},
    seat:(seat,avatar,status)=>request(null,'/join',{seat,name:'玩家'+seat,avatar},status),
    set:(token,avatar,status)=>act(token,{type:'avatar',avatar},status),
    read:token=>request(token),stream:token=>request(token,'/events')
  };
}

const portraits=s=>s.players.map(p=>p.avatar);
const command=(s,type,fields={})=>({
  type,expectedVersion:s.version,phase:s.phase,current:s.current,round:s.round,...fields
});

test('头像仅接受 33 个内置编号与默认值，旧客户端省略字段；非法请求不占座且不改记录',async t=>{
  const {seat,read,set}=await table(t);
  const bad=[null,0,[],['toon-1'],{},false,'','default ','original-0','original-11','toon-13',
    'meme-01','toon-0','meme-1\n','meme-13','data:image/svg+xml,xx','https://example.com/a.png','../toon-1'];
  for(const value of bad) await seat(1,value,400);
  const {token,state}=await seat(1);
  assert.deepEqual(Object.keys(state.players[0]).sort(),['id','name','ready','score','seat']);
  assert.ok(!('avatarRevision' in state));
  for(const value of [...bad,undefined]) await set(token,value,400);
  assert.deepEqual(await read(token),state);
  const other=await seat(2,'default');
  assert.ok(!('avatar' in other.state.players[1]));
  let revision=0;
  for(const [group,n] of [['original',9],['toon',12],['meme',12]]) {
    for(let i=1;i<=n;i++) {
      const id=group+'-'+i;
      const updated=await set(token,id);
      assert.deepEqual(portraits(updated),[id,undefined]);
      assert.equal(updated.avatarRevision,++revision);
      assert.equal(updated.version,other.state.version);
    }
  }
  assert.equal((await set(token,'meme-12')).avatarRevision,revision);
  const reset=await set(token,'default');
  assert.ok(!('avatar' in reset.players[0]));
  assert.equal(reset.avatarRevision,revision+1);
});

test('玩家只能换自己的头像，公屏、房主和其他手机同时收到更新，隐私内容不随头像广播',async t=>{
  const {host,seat,stream,set,read,act}=await table(t);
  const a=await seat(1,'original-4'), b=await seat(3,'meme-11');
  await act(a.token,{type:'save',notes:'个人内容',job:'隐藏职业'});
  const watched=await Promise.all([null,host,b.token,a.token].map(stream));
  await set(null,'toon-4',401);
  await set(host,'toon-4',403);
  await act(b.token,{type:'avatar',id:a.state.me,avatar:'toon-4'},403);
  await act(a.token,{type:'avatar',seat:3,avatar:'toon-4'},403);
  assert.ok(watched.every(events=>events.length===1));
  const updated=await act(a.token,{type:'avatar',avatar:'toon-4',name:'改名',score:99,job:'伪造'});
  assert.equal(updated.private.notes,'个人内容');
  assert.equal(updated.private.job,'隐藏职业');
  assert.equal(updated.players[0].name,'玩家1');
  assert.equal(updated.players[0].score,0);
  for(const events of watched) {
    assert.equal(events.length,2);
    const [before,after]=events;
    assert.deepEqual(portraits(after),['toon-4','meme-11']);
    assert.equal(after.version,before.version);
    assert.equal(after.avatarRevision,1);
    if(after.me!==a.state.me) assert.doesNotMatch(JSON.stringify(after),/个人内容|隐藏职业/);
  }
  const responses=await Promise.all([set(a.token,'meme-12'),set(b.token,'toon-12')]);
  assert.deepEqual(responses.map(s=>s.avatarRevision).sort(),[2,3]);
  assert.deepEqual(portraits(await read()),['meme-12','toon-12']);
  assert.deepEqual(watched[0].map(s=>s.avatarRevision),[undefined,1,2,3]);
});

test('自动局准备、抽顺位、移动、结算公示、道具、投骰、水粮、终局均可修改，不使已打开的操作失效',async t=>{
  const {host,seat,read,set,act}=await table(t);
  const {token}=await seat(1,'toon-2');
  const start=await act(host,{type:'start',guided:true,rounds:2,jobs:['饮品师'],interactive:true,
    itemStage:true,initiative:true,openingBattle:true,showJobs:true,showJobSeats:true});
  const seen=new Set();
  async function play(owner,type,data={}) {
    const before=await read(token);
    const avatar=before.players[0].avatar==='toon-2'?'meme-2':'toon-2';
    const after=await set(token,avatar);
    assert.deepEqual(after,{...before,avatarRevision:(before.avatarRevision??0)+1,players:[{...before.players[0],avatar}]});
    assert.equal(after.players[0].job,'饮品师');
    seen.add(after.phase);
    return act(owner,command(before,type,data));
  }
  const advance=(extra={})=>play(host,'advance',{showSteps:true,...extra});
  assert.ok(start.checks.openingPending);
  await play(token,'sheet',{op:'build',location:'103',power:2,speed:4,load:4});
  await advance();
  for (let round=1;round<=2;round++) {
    await play(token,'initiative',{back:0});
    await advance();
    const moved=await play(token,'sheet',{op:'move',path:[round===1?'104':'103']});
    await act(token,command(moved,'sheet',{op:'vote',level:'B'+round}));
    await act(token,command(moved,'sheet',{op:'vote',level:'B7'}),409);
    await play(token,'done');
    await advance();
    await advance();
    if(round===2) {
      await play(token,'ration',{water:false,food:false});
      await advance();
      await advance();
    }
    const choices=round===1?[{to:1,faces:[2,3,4]}]:[];
    await play(token,'items',{pills:0,adrenaline:false,juice:choices.length,choices});
    const result=await advance();
    if(round===1) {
      await play(token,'roll',{id:result.checks.dice.id});
      await advance();
    }
    await advance();
  }
  await play(host,'reset');
  assert.deepEqual([...seen],['talk','turn','playback','items','dice','review','rations','ended']);
});

test('换座、保存重启、回座、手动局撤销重做与重开均保留头像，离座后新玩家不继承',async t=>{
  const {host,seat,restart,read,request,set,act}=await table(t,{disk:true});
  const {token,state}=await seat(1,'meme-10');
  await act(token,{type:'seat',seat:7});
  const started=await act(host,{type:'start',rounds:1,durations:{talk:60,turn:60,review:60}});
  assert.equal(started.players[0].seat,7);
  assert.deepEqual(portraits(started),['meme-10']);
  const published=await act(host,command(started,'publish',{scores:[{seat:7,score:12}]}));
  const undone=await act(host,command(published,'undo'));
  const one=await set(token,'original-9');
  assert.equal(one.avatarRevision,1);
  assert.equal(one.version,undone.version);
  restart();
  const recovered=await request(null,'/recover',{seat:7,code:state.recoveryCode});
  await set(token,'default',401);
  assert.deepEqual(portraits(recovered.state),['original-9']);
  assert.equal(recovered.state.avatarRevision,1);
  const redone=await act(host,command(undone,'redo'));
  assert.equal(redone.players[0].score,12);
  assert.deepEqual(portraits(redone),['original-9']);
  const reset=await act(host,command(redone,'reset'));
  assert.equal(reset.avatarRevision,1);
  const two=await set(recovered.token,'toon-7');
  assert.equal(two.avatarRevision,2);
  const restored=await act(host,command(reset,'undo'));
  assert.deepEqual(portraits(restored),['toon-7']);
  assert.equal(restored.avatarRevision,2);
  const lobby=await act(host,command(restored,'redo'));
  const again=await act(host,command(lobby,'start',{guided:true,rounds:6}));
  assert.deepEqual(portraits(again),['toon-7']);
  assert.equal(again.avatarRevision,2);
  await act(host,command(again,'reset'));
  await act(recovered.token,{type:'leave'});
  await seat(7);
  assert.deepEqual(portraits(await read()),[undefined]);
});

test('头像未落盘时保留原值，不向任何人广播',async t=>{
  let fail=false;
  const storage={load:()=>[],save(){if(fail)throw Error('写入失败')}};
  const {seat,set,stream,read}=await table(t,{storage});
  const {token,state}=await seat(1,'meme-6');
  const events=await stream();
  fail=true;
  await set(token,'toon-1',503);
  assert.deepEqual(await read(token),state);
  assert.equal(events.length,1);
});
