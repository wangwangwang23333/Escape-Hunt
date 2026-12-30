'use strict';

// Live-only side channel. No positions, voice buffers or connections enter
// the match snapshots. Authorization always comes from the committed game.
const {WebSocketServer,WebSocket}=require('../vendor/ws');
const {isStarDiscussion}=require('../public/star-rules.js');
const {STARWAR, SPORTS, FOREST}=require('../public/games.js');
const RADIUS=116, SPEED=185, FRAME=1280;
const DOORS={a:80,b:240,c:400};
const spawn=[[182,278],[270,278],[360,362],[153,375],[57,267],
  [416,259],[240,402],[62,398],[428,419],[330,220],
  [440,338],[118,226],[312,419],[96,329]];
const waiting=[[181,550],[268,550],[356,550],[94,550],[434,550],
  [48,607],[140,607],[232,607],[324,607],[416,607]];
const indoors=[[-54,144],[54,144],[0,96],[0,144],[-54,96],[54,96],
  [-28,96],[28,96],[-28,144],[28,144],
  [-41,120],[41,120],[-14,120],[14,120]];
function boothSpawn(all,zone) {
  const others=all.filter(p=>p.zone===zone);
  const [dx,y]=indoors.find(([dx,y])=>others.every(p=>distance({x:DOORS[zone]+dx,y},p)>25))||
    indoors[others.length%indoors.length];
  return [DOORS[zone]+dx,y];
}
// One shared 480 × 630 floor. A direct movement command never crosses a
// wall. Walking through a door requires another check at the threshold.
function point(zone,x,y){
  const center=DOORS[zone];
  const inside=privateZone(zone), voted=zone==='voted';
  return {
    x:inside?Math.max(center-60,Math.min(center+60,x)):Math.max(26,Math.min(454,x)),
    y:inside?Math.max(96,Math.min(145,y)):voted?Math.max(550,Math.min(607,y)):Math.max(219,Math.min(426,y))
  };
}
const privateZone=zone=>Object.hasOwn(DOORS,zone);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const near=(a,b)=>a!==b && a.zone!=='solo' && a.zone===b.zone && distance(a,b)<=RADIUS;
// Use the same gate at HTTP upgrade, seat authentication and each transition.
// A socket opened during discussion must not survive into private actions.
function plazaEnabled(room) {
  if (room?.prefs?.plaza!==true) return false;
  if (room.gameId===FOREST) return ['lobby','ended'].includes(room.phase) ||
    (room.phase==='forest' && room.game.forest.stage==='free');
  if (room.phase==='twins') return ['talk','report'].includes(room.game.twins.stage);
  if (room.gameId===SPORTS) return ['lobby','ended'].includes(room.phase);
  return room.gameId!==STARWAR || ['lobby','ended'].includes(room.phase) ||
    (room.phase==='starwar' && isStarDiscussion(room.game.star.stage));
}
function group(room,id) {
  if (room.gameId===FOREST || room.gameId===STARWAR || ['lobby','talk','ended','twins'].includes(room.phase)) return 'square';
  const seat=room.players.get(id).seat;
  // Ballots are editable until the action is committed. A skipped seat or
  // shadow may finish without a ballot, so both conditions are necessary.
  const finished=room.finished.includes(seat);
  if (finished && room.guided && room.sheets.get(id)?.plan?.vote) return 'voted';
  if (room.phase==='turn' && seat!==room.current && !finished) return 'square';
  return 'solo';
}
const writable=ws=>ws.readyState===WebSocket.OPEN;
function send(p,event) {
  if (!writable(p.ws)) return;
  if (p.ws.bufferedAmount>96*1024) return p.ws.terminate();
  p.ws.send(JSON.stringify(event));
}
function setZone(p,zone,at) {
  p.zone=zone;
  [p.x,p.y]=at||(zone==='voted'?waiting:spawn)[p.seat-1];
  p.goal=null;
  p.mic=false;
  p.listen=false;
  p.zoneId++;
  p.audience=null;
  p.left=false;
}

function createPlaza() {
  const spaces=new Map(), sockets=new Set();
  const wss=new WebSocketServer({noServer:true,clientTracking:false,perMessageDeflate:false,maxPayload:FRAME+4});
  let nextId=0;
  function publish(space) {
    const all=[...space.peers.values()];
    const booths={};
    for (const z of Object.keys(DOORS)) {
      const count=all.filter(q=>q.zone===z).length;
      if (!count) space.locked.delete(z);
      booths[z]={count,locked:space.locked.has(z)};
    }
    for (const p of all) {
      const visible=all.filter(q=>q===p || (p.zone!=='solo' && (q.zone===p.zone ||
        (p.group==='square' && q.group==='square' && !space.locked.has(q.zone)))));
      const close=visible.filter(q=>near(p,q));
      const listeners=close.filter(q=>q.listen);
      // A new socket in a reused seat is a different listener. An old
      // audio frame must never cross a room or audience boundary.
      const audience=listeners.map(q=>q.session).join(',');
      if (p.audience!==audience) {
        p.audience=audience;
        p.epoch=(p.epoch+1)>>>0;
      }
      p.listeners=listeners;
      const event={t:'world',seat:p.seat,zone:p.zone,z:p.zoneId,epoch:p.epoch,radius:RADIUS,
        near:close.map(q=>q.seat),listeners:listeners.map(q=>q.seat),
        ...(p.group==='square'?{booths}:{}),
        ...(privateZone(p.zone)?{locked:space.locked.has(p.zone)}:{}),
        people:visible.map(q=>({seat:q.seat,zone:q.zone,x:Math.round(q.x),y:Math.round(q.y),left:q.left,
          walking:!!q.goal,listen:q.zone===p.zone&&q.listen,mic:q.zone===p.zone&&q.mic}))};
      const hash=JSON.stringify(event);
      if (p.last!==hash) {p.last=hash;send(p,event)}
    }
  }
  function remove(space,p) {
    if(space.peers.get(p.id)!==p)return;
    space.peers.delete(p.id);
    if (!space.peers.size) {
      clearInterval(space.timer);
      spaces.delete(space.room);
    } else publish(space);
  }
  function sync(room) {
    if(!plazaEnabled(room))return drop(room);
    const space=spaces.get(room);
    if (!space) return;
    let dirty=false;
    for(const p of space.peers.values()) {
      const current=room.players.get(p.id);
      if(!current || room.keys.get(p.key)!==p.id) {
        remove(space,p);
        p.ws.close(4001,'seat expired');
        continue;
      }
      const next=group(room,p.id);
      if(p.seat!==current.seat || p.group!==next || p.round!==room.round || p.ended!==(room.phase==='ended')) {
        p.seat=current.seat;
        p.group=next;
        p.round=room.round;
        p.ended=room.phase==='ended';
        setZone(p,next);
        dirty=true;
      }
    }
    if(dirty)publish(space);
  }
  function tick(space) {
    const now=performance.now();
    const speed=Math.min(0.12,(now-space.time)/1000)*SPEED;
    space.time=now;
    let moved=false;
    for(const p of space.peers.values()){
      const goal=p.goal;
      if(!goal)continue;
      moved=true;
      const d=distance(goal,p);
      if(Math.abs(goal.x-p.x)>1)p.left=goal.x<p.x;
      if(d>speed){
        p.x+=(goal.x-p.x)*speed/d;
        p.y+=(goal.y-p.y)*speed/d;
        continue;
      }
      p.x=goal.x;p.y=goal.y;p.goal=null;
      if(goal.exit && privateZone(p.zone)){
        setZone(p,'square',[DOORS[p.zone],219]);
        if(goal.next)p.goal=goal.next;
      }else if(goal.door && p.zone==='square'){
        if(space.locked.has(goal.door))send(p,{t:'locked'});
        else setZone(p,goal.door,boothSpawn([...space.peers.values()],goal.door));
      }
    }
    if(moved)publish(space);
  }
  function join(room,id,key,ws) {
    let space=spaces.get(room);
    if(!space){
      space={room,peers:new Map(),locked:new Set(),time:performance.now()};
      space.timer=setInterval(()=>tick(space),50).unref();
      spaces.set(room,space);
    }
    const old=space.peers.get(id);
    const p={id,key,ws,session:++nextId,seat:room.players.get(id).seat,epoch:0,zoneId:0,
      group:group(room,id),round:room.round,ended:room.phase==='ended'};
    setZone(p,p.group,old?.zone===p.group?[old.x,old.y]:undefined);
    space.peers.set(id,p);
    if(old)old.ws.close(4009,'seat in use');
    ws.once('close',()=>remove(space,p));
    publish(space);
    return {space,p};
  }
  function packet({space,p},buf,binary) {
    if(space.peers.get(p.id)!==p || space.room.keys.get(p.key)!==p.id)return;
    if(binary){
      if(buf.length!==FRAME+4 || !p.mic || p.zone==='solo' || buf.readUInt32LE(0)!==p.epoch)return;
      // Omit out-of-range peers entirely, rather than trusting client volume.
      const out=Buffer.allocUnsafe(FRAME+1);
      out[0]=p.seat;
      buf.copy(out,1,4);
      for(const q of p.listeners){
        if(near(p,q) && q.listen && writable(q.ws) && q.ws.bufferedAmount<FRAME*6 &&
          space.peers.get(q.id)===q && space.room.keys.get(q.key)===q.id) q.ws.send(out);
      }
      return;
    }
    let msg;
    try{msg=JSON.parse(buf.toString())}catch{return}
    if(!msg || msg.z!==p.zoneId)return;
    if(msg.t==='ping')return send(p,{t:'pong'});
    if(p.zone==='solo')return;
    if(msg.t==='voice' && typeof msg.listen==='boolean' && typeof msg.mic==='boolean'){
      p.listen=msg.listen;
      p.mic=msg.listen && msg.mic;
      publish(space);
    }else if(msg.t==='go' && Number.isFinite(msg.x) && Number.isFinite(msg.y)){
      p.goal=point(p.zone,msg.x,msg.y);
    }else if(msg.t==='stop'){
      p.goal=null;publish(space);
    }else if(msg.t==='door' && p.zone==='square' && typeof msg.door==='string' && privateZone(msg.door)){
      if(space.locked.has(msg.door))return send(p,{t:'locked'});
      p.goal={x:DOORS[msg.door],y:219,door:msg.door};
    }else if(msg.t==='lock' && privateZone(p.zone) && typeof msg.locked==='boolean'){
      if(msg.locked)space.locked.add(p.zone);
      else space.locked.delete(p.zone);
      publish(space);
    }else if(msg.t==='exit' && privateZone(p.zone)) {
      const next=Number.isFinite(msg.x)&&Number.isFinite(msg.y)?point('square',msg.x,msg.y):null;
      p.goal={x:DOORS[p.zone],y:145,exit:true,next};
    }
  }
  function connect(room,ws){
    sockets.add(ws);
    ws.on('error',()=>ws.terminate());
    const deadline=setTimeout(()=>ws.terminate(),5000).unref();
    let live=true,actor,windowStart=performance.now(),count=0;
    ws.on('pong',()=>{live=true});
    const heartbeat=setInterval(()=>{
      if(!live || !writable(ws))return ws.terminate();
      live=false;ws.ping();
    },15000).unref();
    ws.once('close',()=>{clearInterval(heartbeat);clearTimeout(deadline);sockets.delete(ws)});
    ws.on('message',(buf,binary)=>{
      if(!writable(ws))return;
      if(performance.now()-windowStart>1000){windowStart=performance.now();count=0}
      if(++count>90)return ws.close(4008,'rate');
      if(!actor){
        let key;
        if(!binary)try{key=JSON.parse(buf.toString())?.token}catch{}
        const id=room.keys.get(key);
        if(!plazaEnabled(room) || typeof key!=='string' || !room.players.has(id) || room.players.get(id).bot)
          return ws.close(4001,'seat required');
        clearTimeout(deadline);
        actor=join(room,id,key,ws);
        return;
      }
      packet(actor,buf,binary);
    });
  }
  function upgrade(room,req,socket,head) {
    if(sockets.size>=512)return socket.destroy();
    wss.handleUpgrade(req,socket,head,ws=>connect(room,ws));
  }
  function drop(room) {
    const space=spaces.get(room);
    if(!space)return;
    clearInterval(space.timer);
    spaces.delete(room);
    for(const p of space.peers.values())p.ws.terminate();
    space.peers.clear();
  }
  function close() {
    for(const room of spaces.keys())drop(room);
    for(const ws of sockets)ws.terminate();
    wss.close();
  }
  return {upgrade,sync,drop,close};
}
module.exports={createPlaza,plazaEnabled};
