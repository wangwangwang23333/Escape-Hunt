'use strict';

// A room password unlocks the public board or the seat picker. It never
// authenticates a player, restores a seat, or grants a host action.
const {randomBytes,scrypt,timingSafeEqual}=require('node:crypto');
const {promisify}=require('node:util');
const derive=promisify(scrypt);
const algorithm='scrypt-v1';
const options={N:32768,r:8,p:3,maxmem:64*1024*1024};
const sessions=new WeakMap();
const lifetime=12*60*60*1000;
let working=0;
const queue=[];
function reject(status,message){throw Object.assign(new Error(message),{status})}
function valid(record){
  return record==null||record.algorithm===algorithm&&typeof record.salt==='string'&&/^[a-f0-9]{32}$/.test(record.salt)&&
    typeof record.hash==='string'&&/^[a-f0-9]{64}$/.test(record.hash);
}
function normalize(value){
  if(typeof value!=='string')reject(400,'请输入房间密码');
  const text=value.normalize('NFC').trim();
  if([...text].length<4||text.length>64||/[\u0000-\u001f\u007f]/.test(text))
    reject(400,'房间密码需为 4 至 64 个字符');
  return text;
}
// Bound memory when several phones scan the same code together. Keep the
// event loop responsive for timers, messages and other rooms.
async function key(text,salt,check){
  if(working>=3){
    if(queue.length>=24)reject(429,'验证繁忙，请稍后再试');
    await new Promise(resolve=>queue.push(resolve));
  }else working++;
  try{check?.();return await derive(text,Buffer.from(salt,'hex'),32,options)}
  finally{if(queue.length)queue.shift()();else working--}
}
async function protect(password){
  if(password===undefined||password==='')return null;
  const salt=randomBytes(16).toString('hex');
  const hash=await key(normalize(password),salt);
  return {algorithm,salt,hash:hash.toString('hex')};
}
async function unlock(room,req,{password,purpose}){
  if(!['screen','seat'].includes(purpose))reject(400,'请选择入座或大屏模式');
  const access=room.access;
  if(!access)return {token:''};
  if(!password)reject(403,'请输入房间密码');
  const text=normalize(password);
  const now=Date.now(),address=req.socket?.remoteAddress||'local';
  const id='access:'+address;
  // Invalid guesses are limited per peer and per room. Several people
  // behind a single router can still sign in together.
  for(const [k,times] of room.attempts){
    if(k.startsWith('access:')&&times.at(-1)<=now-60000)room.attempts.delete(k);
  }
  const recent=k=>(room.attempts.get(k)||[]).filter(t=>t>Date.now()-60000);
  const check=()=>{
    if(room.access?.salt!==access.salt)reject(409,'房间密码已变更，请重新输入');
    if(recent(id).length>=8||recent('access').length>=40)reject(429,'密码错误次数过多，请一分钟后再试');
  };
  // Recheck at dequeue and after derivation: concurrent submissions must
  // respect the same failure budget without counting ten valid phones.
  check();
  const hash=await key(text,access.salt,check);
  check();
  if(!timingSafeEqual(hash,Buffer.from(access.hash,'hex'))){
    for(const k of [id,'access'])room.attempts.set(k,[...recent(k),Date.now()]);
    reject(403,'房间密码不正确');
  }
  const grants=sessions.get(room)||new Map();
  for(const [k,t] of grants)if(t.until<=now||t.salt!==access.salt)grants.delete(k);
  if(grants.size>=256)grants.delete(grants.keys().next().value);
  const token=randomBytes(32).toString('hex');
  grants.set(token,{purpose,until:now+lifetime,salt:access.salt});
  sessions.set(room,grants);
  return {token};
}
function allowed(room,token,purpose){
  if(!room.access)return true;
  const grant=sessions.get(room)?.get(token);
  return !!grant&&grant.until>Date.now()&&grant.salt===room.access.salt&&grant.purpose===purpose;
}
function clear(room){
  sessions.delete(room);
  for(const k of room.attempts.keys())if(k==='access'||k.startsWith('access:'))room.attempts.delete(k);
}
module.exports={protect,unlock,allowed,clear,valid};
