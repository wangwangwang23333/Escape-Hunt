'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {WebSocket}=require('../vendor/ws');
const {createServer}=require('../server.cjs');

// All seats are ordinary HTTP clients. The WebSockets never see the room
// object, so these assertions cover the actual committed game transitions.
async function table(t,n,password,enable=true,gameId) {
  const server=createServer({HOST:'127.0.0.1'});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const sockets=new Set();
  t.after(async()=>{
    for(const ws of sockets)ws.terminate();
    const closed=once(server,'close');
    server.close();
    server.closeAllConnections();
    await closed;
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const tokens=new Map();
  async function api(path,body,token,status=200) {
    const response=await fetch(origin+'/api/rooms'+path,{
      method:body?'POST':'GET',
      headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},
      body:body?JSON.stringify(body):undefined
    });
    const data=await response.json();
    assert.equal(response.status,status,data.error||body?.op||body?.type||path);
    return data;
  }
  const {code,token,state}=await api('',{password,gameId});
  tokens.set('host',token);
  const request=(tail,body,token,status)=>api('/'+code+tail,body,token,status);
  const grant=async purpose=>(await request('/access',{password,purpose})).token;
  const guest=password?await grant('seat'):undefined;
  if(n>state.capacity)await request('/action',{type:'capacity',expectedVersion:state.version,capacity:n},token);
  for(let seat=1;seat<=n;seat++){
    const login=await request('/join',{seat,name:'访客'+seat},guest);
    tokens.set(seat,login.token);
  }
  const read=who=>request('',undefined,tokens.get(who));
  async function act(who,type,data={},status) {
    const {round,phase,current,version}=await read(who);
    return (await request('/action',{round,phase,current,type,expectedVersion:version,...data},tokens.get(who),status)).state;
  }
  const host=(type,data)=>act('host',type,data);
  const sheet=(who,op,data,status)=>act(who,'sheet',{op,...data},status);
  const connect=async(key,source=origin)=>{
    const ws=new WebSocket(origin.replace('http:','ws:')+'/api/rooms/'+code+'/plaza',{origin:source});
    sockets.add(ws);
    const peer={ws,frames:[],locked:0};
    ws.on('message',(bytes,binary)=>{
      if(binary)peer.frames.push(bytes);
      else {
        const data=JSON.parse(bytes);
        if(data.t==='world')peer.world=data;
        if(data.t==='locked')peer.locked++;
      }
    });
    peer.closed=new Promise(resolve=>ws.once('close',resolve));
    await once(ws,'open',{signal:AbortSignal.timeout(6000)});
    ws.send(JSON.stringify({token:key}));
    return peer;
  };
  const join=async seat=>{
    const p=await connect(tokens.get(seat));
    await until(p,w=>w?.seat===seat);
    return p;
  };
  const toggle=plaza=>host('settings',{capacity:10,prefs:{guided:true,opening:600,turn:60,talk:300,review:90,rounds:6,jobs:[],showJobs:true,plaza}});
  if(enable)await toggle(true);
  return {request,api,read,host,act,sheet,connect,join,grant,tokens,guest,toggle,origin,code};
}

async function until(p,check) {
  // Check retained state first. An HTTP response and its associated world
  // update can reach the same test client in either order.
  const signal=AbortSignal.timeout(6000);
  while(!check(p.world)) {
    assert.equal(p.ws.readyState,WebSocket.OPEN,'广场连接已关闭');
    await once(p.ws,'message',{signal});
  }
}
const self=w=>w.people.find(person=>person.seat===w.seat);
const zone=(p,name)=>until(p,w=>w.zone===name);
const send=(p,t,fields={})=>p.ws.send(JSON.stringify({t,z:p.world.z,...fields}));
async function voice(p,mic=true,listen=true) {
  send(p,'voice',{mic,listen});
  await until(p,w=>self(w).listen===listen && self(w).mic===mic);
}
async function walk(p,x,y) {
  send(p,'go',{x,y});
  await until(p,w=>!self(w).walking && self(w).x===x && self(w).y===y);
}
async function flush(p) {
  const ack=once(p.ws,'pong',{signal:AbortSignal.timeout(3000)});
  p.ws.ping();
  await ack;
}
// A ping after the audio forces the server to process it before the pong.
// A subsequent ping on every recipient drains forwarded frames, including
// unexpected packets. Negative checks never rely on an arbitrary sleep.
async function audio(sender,peers,heard,epoch=sender.world.epoch) {
  for(const p of peers)p.frames.length=0;
  const frame=Buffer.alloc(1284,0x5a);
  frame.writeUInt32LE(epoch);
  sender.ws.send(frame);
  await flush(sender);
  await Promise.all(peers.map(flush));
  for(const p of peers){
    const expect=heard.includes(p);
    assert.equal(p.frames.length,Number(expect),p.world.seat+' 号收到语音包的数量不符');
    if(expect){
      assert.equal(p.frames[0][0],sender.world.seat);
      assert.deepEqual(p.frames[0].subarray(1),frame.subarray(4));
    }
  }
}

test('游戏大厅默认关闭。开关和回退立即停止连接，重新启用不恢复开麦或锁门',async t=>{
  const {toggle,read,join,host,connect,tokens}=await table(t,2,undefined,false);
  assert.equal((await read(1)).plaza,undefined);
  await assert.rejects(connect(tokens.get(1)));
  await toggle(true);
  assert.equal((await read(1)).plaza,true);
  const a=await join(1);
  await voice(a);
  send(a,'door',{door:'a'});
  await zone(a,'a');
  send(a,'lock',{locked:true});
  await until(a,w=>w.locked);
  await voice(a);
  await toggle(false);
  await a.closed;
  await assert.rejects(connect(tokens.get(2)));
  assert.equal((await read('host')).prefs.plaza,false);
  await host('undo');
  const b=await join(1);
  assert.equal(b.world.zone,'square');
  assert.equal(self(b.world).mic,false);
  assert.deepEqual(b.world.booths.a,{count:0,locked:false});
  await host('redo');
  await b.closed;
  await assert.rejects(connect(tokens.get(1)));
});

test('星际之战只在大厅与讨论时开放语音，竞拍或占领前断开，回退后重新鉴权',{timeout:15000},async t=>{
  const {host,act,join,connect,tokens}=await table(t,1,undefined,false,'starwar');
  await host('settings',{capacity:9,prefs:{plaza:true}});
  const a=await join(1);
  await host('star',{op:'start'});
  await zone(a,'square');
  const bid=await host('star',{op:'advance'});
  assert.equal(bid.plaza,undefined);
  await a.closed;
  await assert.rejects(connect(tokens.get(1)));
  assert.equal((await host('undo')).plaza,true);
  const b=await join(1);
  assert.equal(b.world.zone,'square');
  await host('redo');
  await b.closed;
  const player=(op,fields)=>act(1,'star',{op,...fields});
  await player('bid',{amount:0});
  await player('order',{order:[1]});
  await assert.rejects(connect(tokens.get(1)));
  assert.equal((await player('mine',{cell:30})).plaza,true);
  const c=await join(1);
  assert.equal(c.world.zone,'square');
  await voice(c);
  await host('star',{op:'advance'});
  await c.closed;
  await assert.rejects(connect(tokens.get(1)));
});

test('广场只向同房、听距内且开启收听的玩家转发，移动和更换听众阻断在途语音',async t=>{
  const {join,read}=await table(t,3);
  const {version}=await read('host');
  const a=await join(1),b=await join(2),c=await join(3),all=[a,b,c];
  await Promise.all([voice(a),voice(b,false),voice(c)]);
  await until(a,w=>w.listeners.includes(2));
  assert.deepEqual(a.world.near,[2]);
  const first=a.world.epoch;
  await audio(a,all,[b]);
  await audio(b,all,[]); // receive-only peers cannot transmit
  await Promise.all([walk(b,414,254),walk(c,204,254)]);
  await until(a,w=>w.listeners.length===1&&w.listeners[0]===3);
  assert.notEqual(a.world.epoch,first);
  await audio(a,all,[],first);
  await audio(a,all,[c]);
  const before=a.world.epoch;
  await voice(c,false,false);
  await until(a,w=>!w.listeners.length);
  await audio(a,all,[]);
  await voice(c);
  await until(a,w=>w.listeners.includes(3));
  await audio(a,all,[],before);
  assert.equal((await read('host')).version,version);
  assert.doesNotMatch(JSON.stringify(await read('host')),/"(epoch|mic|listen|booths|walking|listeners)"/);
});

test('私聊间支持多人，任一成员可锁门，门外不能解锁，最后一人离开自动开锁',async t=>{
  const {join}=await table(t,4);
  const a=await join(1),b=await join(2),c=await join(3),d=await join(4),all=[a,b,c,d];
  const enter=p=>send(p,'door',{door:'b'});
  const lock=(p,locked)=>send(p,'lock',{locked});
  await voice(a);
  const stale=a.world.z;
  enter(a);enter(b);
  await Promise.all([zone(a,'b'),zone(b,'b')]);
  assert.equal(self(a.world).listen,false);
  send(a,'voice',{mic:true,listen:true,z:stale});
  await flush(a);
  assert.equal(self(a.world).mic,false);
  lock(b,true);
  await until(a,w=>w.locked);
  await until(c,w=>w.booths.b.locked);
  lock(c,false);enter(c);
  await until(c,()=>c.locked===1);
  assert.deepEqual(c.world.booths.b,{count:2,locked:true});
  assert.equal(c.world.zone,'square');
  assert.ok(!c.world.people.some(p=>p.seat===1));
  lock(a,false);
  await until(c,w=>!w.booths.b.locked);
  enter(c);
  await zone(c,'b');
  await until(d,w=>w.booths.b.count===3);
  // Lock while someone is walking to the door. Testing only the instant
  // lock check at the start of a trip would miss the race on arrival.
  enter(d);
  await until(d,w=>self(w).walking);
  lock(c,true);
  await until(d,w=>w.booths.b.locked);
  await Promise.all(all.map(p=>voice(p)));
  await until(a,w=>w.listeners.length===2);
  await audio(a,all,[b,c]);
  await walk(c,self(a.world).x<240?300:180,96);
  await until(a,w=>w.listeners.length===1);
  await audio(a,all,[b]);
  await walk(c,240,96);
  await until(b,w=>w.listeners.includes(3));
  await until(d,()=>d.locked===1);
  assert.equal(d.world.zone,'square');
  const old=a.world.epoch;
  send(a,'exit');
  await zone(a,'square');
  assert.equal(self(a.world).mic,false);
  assert.deepEqual(a.world.booths.b,{count:2,locked:true});
  await walk(d,240,235);
  await voice(a);
  await until(a,w=>w.listeners.includes(4));
  await audio(a,all,[],old);
  await audio(a,all,[d]);
  await audio(b,all,[c]);
  send(b,'exit');
  await until(d,w=>w.booths.b.count===1);
  assert.ok(d.world.booths.b.locked);
  c.ws.close();
  await until(d,w=>w.booths.b.count===0);
  assert.equal(d.world.booths.b.locked,false);
  enter(d);
  await zone(d,'b');
});

test('10 人可进入同一间房，隔墙或超过半径都收不到，开门不会跨墙传声',async t=>{
  const {join,origin,code}=await table(t,10);
  for(const path of ['/join/'+code,'/join','/host/'+code,'/screen/'+code,'/']){
    const res=await fetch(origin+path);
    assert.equal(res.status,200);
    const canUse=path.startsWith('/join');
    assert.ok(res.headers.get('permissions-policy').includes(canUse?'microphone=(self)':'microphone=()'));
    if(canUse)assert.ok(res.headers.get('content-security-policy').includes(origin.replace('http:','ws:')));
    await res.arrayBuffer();
  }
  const peers=await Promise.all(Array.from({length:10},(_,i)=>join(i+1)));
  const [a,b,...rest]=peers;
  send(a,'door',{door:'a'});
  send(b,'door',{door:'b'});
  for(const p of rest)send(p,'door',{door:'c'});
  await Promise.all([zone(a,'a'),zone(b,'b'),...rest.map(p=>zone(p,'c'))]);
  await Promise.all([walk(a,140,110),walk(b,180,110)]);
  await Promise.all(peers.map(p=>voice(p)));
  assert.ok(a.world.people.some(q=>q.seat===2&&q.zone==='b'));
  await audio(a,peers,[]);
  await Promise.all([a,b].map(async p=>{
    send(p,'exit');
    await zone(p,'square');
    send(p,'door',{door:'c'});
    await zone(p,'c');
    await voice(p);
  }));
  await until(a,w=>w.booths.c.count===10&&w.people.every(q=>q.listen));
  assert.equal(new Set(a.world.people.map(q=>q.x+','+q.y)).size,10);
  await walk(a,400,120);
  await until(a,w=>w.listeners.length===9);
  await audio(a,peers,peers.slice(1));
  await Promise.all([walk(a,341,120),walk(b,457,120)]);
  await until(a,w=>w.listeners.includes(2));
  await audio(a,peers,peers.slice(1)); // exactly 116 is audible
  await walk(b,458,120);
  await until(a,w=>!w.listeners.includes(2));
  await audio(a,peers,rest);
});

test('森林之战 14 人可同时加入广场和同一私聊间，11–14 号按听距传声',async t=>{
  const {host,join}=await table(t,14,undefined,false,'forest');
  await host('settings',{capacity:14,prefs:{plaza:true}});
  const peers=await Promise.all(Array.from({length:14},(_,i)=>join(i+1)));
  const last=peers.at(-1);
  await Promise.all(peers.map(p=>voice(p)));
  await Promise.all(peers.map(p=>until(p,w=>w.people.length===14&&w.people.every(q=>q.listen))));
  const square=last.world.people;
  assert.equal(new Set(square.map(q=>q.x+','+q.y)).size,14);
  assert.ok(square.every(q=>q.zone==='square'&&q.x>=26&&q.x<=454&&q.y>=219&&q.y<=426));
  for(const sender of peers.slice(10)){
    const {x,y}=self(sender.world);
    const heard=peers.filter(p=>{
      const q=self(p.world);
      return p!==sender&&Math.hypot(q.x-x,q.y-y)<=sender.world.radius;
    });
    assert.ok(heard.length>0&&heard.length<13);
    await audio(sender,peers,heard);
  }
  for(const p of peers)send(p,'door',{door:'b'});
  await Promise.all(peers.map(p=>zone(p,'b')));
  await until(last,w=>w.booths.b.count===14);
  const booth=last.world.people;
  assert.equal(new Set(booth.map(q=>q.x+','+q.y)).size,14);
  assert.ok(booth.every(q=>q.x>=180&&q.x<=300&&q.y>=96&&q.y<=145));
  await walk(last,240,120);
  await Promise.all(peers.map(p=>voice(p)));
  await until(last,w=>w.listeners.length===13);
  await audio(last,peers,peers.slice(0,13));
});

test('当事人单独行动，投票且完成行动才可互听。撤销、重做、代过及下一轮同步分区',async t=>{
  const {join,host,sheet,act}=await table(t,4);
  const a=await join(1),b=await join(2),c=await join(3),d=await join(4),all=[a,b,c,d];
  await host('start',{guided:true,rounds:3,jobs:['入殓师','雇佣兵','化学家','私家侦探']});
  for(const [i,location] of ['103','B103','B307','B402'].entries()){
    await sheet(i+1,'build',{location,power:3,speed:3,load:4});
  }
  await host('order',{order:[1,2,3,4]});
  await Promise.all(all.map(p=>voice(p)));
  await until(a,w=>w.listeners.includes(2));
  const talkEpoch=a.world.epoch;
  await host('advance');
  await zone(a,'solo');
  assert.deepEqual(a.world.people.map(p=>p.seat),[1]);
  send(a,'voice',{listen:true,mic:true});
  await audio(a,all,[]);
  assert.equal(self(a.world).mic,false);
  await sheet(2,'vote',{level:'B7'},403);
  await sheet(1,'move',{path:['104']});
  assert.equal(a.world.zone,'solo');
  await sheet(1,'vote',{level:'B7'});
  await flush(a);
  assert.equal(a.world.zone,'solo');
  await act(1,'done');
  await zone(a,'voted');
  assert.equal(c.world.zone,'square');
  await voice(a);
  await audio(a,all,[]);
  await zone(b,'solo');
  await sheet(2,'move',{path:['B102']});
  await sheet(2,'vote',{level:'B7'});
  send(b,'voice',{listen:true,mic:true});
  await audio(a,all,[]);
  assert.equal(b.world.zone,'solo');
  await act(2,'done');
  await zone(b,'voted');
  await walk(a,36,600);
  await voice(b);
  await audio(a,all,[]);
  await walk(a,181,550);
  send(b,'door',{door:'a'});
  send(b,'exit');
  await voice(b);
  await until(a,w=>w.listeners.includes(2));
  await audio(a,all,[],talkEpoch);
  await audio(a,all,[b]);
  assert.equal(b.world.zone,'voted');
  assert.doesNotMatch(JSON.stringify(a.world),/B7|vote"|location|plan|bag/);
  const epoch=a.world.epoch;
  await host('undo');
  await zone(b,'solo');
  await until(a,w=>!w.listeners.length);
  await audio(a,all,[]);
  await host('redo');
  await zone(b,'voted');
  assert.equal(self(b.world).mic,false);
  await voice(b);
  await until(a,w=>w.listeners.includes(2));
  await audio(a,all,[],epoch);
  await audio(b,all,[a]);
  await zone(c,'solo');
  await host('advance',{force:true});
  await zone(d,'solo');
  send(c,'voice',{listen:true,mic:true});
  await audio(a,all,[b]);
  assert.equal(c.world.zone,'solo');
  assert.equal(self(c.world).listen,false);
  assert.equal((await host('advance',{force:true})).phase,'review');
  assert.equal((await host('advance')).round,2);
  await Promise.all(all.map(p=>zone(p,'square')));
  for(const p of all)assert.equal(self(p.world).listen,false);
  await voice(a);await voice(b);
  await until(a,w=>w.listeners.includes(2));
  await audio(a,all,[b]);
});

test('暗影正常完成移动也没有投票资格，无法加入已投票者的房间',async t=>{
  const {join,host,sheet,act,read}=await table(t,3);
  await host('start',{guided:true,rounds:3,openingBattle:true,jobs:['驯兽师','富豪','雇佣兵']});
  const roles={};
  for(const i of [1,2,3])roles[(await read(i)).sheet.job]=i;
  const {驯兽师:strong,富豪:shadow,雇佣兵:other}=roles;
  await sheet(strong,'build',{location:'B307',power:9,speed:1,load:0});
  await sheet(shadow,'build',{location:'B307',power:0,speed:2,load:8});
  await sheet(other,'build',{location:'B603',power:4,speed:2,load:4});
  assert.deepEqual((await host('advance')).checks.shadows,[shadow]);
  const a=await join(strong),b=await join(shadow);
  await host('order',{order:[strong,shadow,other]});
  await host('advance');
  await sheet(strong,'move',{path:['B308']});
  await sheet(strong,'vote',{level:'B7'});
  await act(strong,'done');
  await zone(a,'voted');
  await zone(b,'solo');
  await sheet(shadow,'move',{path:['B602']});
  await sheet(shadow,'vote',{level:'B7'},409);
  await act(shadow,'done');
  await voice(a);
  await audio(a,[a,b],[]);
  assert.equal(b.world.zone,'solo');
  assert.deepEqual(a.world.people.map(p=>p.seat),[strong]);
});

test('只接受同源且已入座的凭证，屏幕、其他对局、换机前及移出后的旧凭证不能收听',{timeout:15000},async t=>{
  const {grant,tokens,guest,join,connect,api,request,read,host,act}=await table(t,2,'私聊测试');
  await assert.rejects(connect(tokens.get(1),'https://other.invalid'));
  const other=await api('',{});
  const foreign=(await api('/'+other.code+'/join',{name:'异桌'})).token;
  for(const key of [tokens.get('host'),await grant('screen'),guest,foreign,'']){
    const p=await connect(key);
    assert.equal(await p.closed,4001);
    assert.equal(p.world,undefined);
  }
  const a=await join(1),b=await join(2);
  await voice(a);await voice(b);
  await until(a,w=>w.listeners.includes(2));
  const epoch=a.world.epoch;
  const next=await join(2);
  assert.equal(await b.closed,4009);
  await voice(next);
  await until(a,w=>w.listeners.includes(2)&&w.epoch!==epoch);
  await audio(a,[a,next],[],epoch);
  await audio(a,[a,next],[next]);
  const old=tokens.get(2),state=await read(2);
  const recovered=await request('/recover',{seat:2,code:state.recoveryCode},guest);
  assert.equal(await next.closed,4001);
  assert.equal(await (await connect(old)).closed,4001);
  tokens.set(2,recovered.token);
  const restored=await join(2);
  await act(2,'seat',{seat:10});
  await until(restored,w=>w.seat===10);
  await host('remove',{id:state.me});
  assert.equal(await restored.closed,4001);
  await until(a,w=>w.people.length===1);
});

test('森林广场随机分座后沿用玩家凭据，捕食开始自动断开语音',{timeout:15000},async t=>{
  const {host,act,join,read,connect,tokens}=await table(t,6,undefined,false,'forest');
  await host('settings',{capacity:14,prefs:{plaza:true}});
  const p=await join(1);
  for(let i=1;i<=6;i++)await act(i,'ready',{ready:true});
  const start=await host('forest',{op:'start'});
  assert.equal(start.plaza,true);
  const me=await read(1);
  const seat=me.players.find(player=>player.id===me.me).seat;
  await until(p,w=>w.seat===seat&&w.zone==='square');
  for(let i=1;i<=6;i++)await act(i,'forest',{op:'done',match:start.forest.match,step:1,done:true,nonce:'ready'});
  await p.closed;
  assert.equal((await read(1)).plaza,undefined);
  await assert.rejects(connect(tokens.get(1)));
});
