// node balance-opening.cjs > evidence/balance-opening.json
'use strict';
const T=require('./core.js'),assert=require('node:assert/strict');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const count=Number(process.argv[2]||1600),offset=Number(process.argv[3]||21010001);
const fmt=x=>+x.toFixed(3);
const regular=['532','442','352'],items=Object.keys(T.items);
function trial(seed,n,start,key,rule,forceForge=false){
 const [strength,speed,load]=key.split('').map(Number);
 const item=items[Math.floor((seed-offset)/6)%items.length];
 const g=T.create({strength,speed,load,n,seed,start,item,auction:true,economy:true,mask:true});
 if(rule!=='safe')for(const p of g.people){
  const diff=Math.max(...g.people.filter(x=>x.origin===p.origin).map(x=>x.power-p.power));
  if(diff>0)p.hp-=rule==='full'?diff:1;
 }
 if(forceForge)T.step(g,{to:'W61',...T.equip(T.knowledge(g),g.people[0],'W61')});
 while(!g.ended)T.step(g);
 const top=g.ranks.filter(t=>t.rank===1);
 return top.some(t=>t.id===1)?100/top.length:0;
}
function run(n){
 const results={};
 for(const rule of ['safe','oneDamage','full']){
  const shares={};
  for(const key of regular){
   let wins=0;
   for(let i=0;i<count;i++)wins+=trial(offset+i,n,T.spawn[i%6],key,rule);
   shares[key]=fmt(wins/count);
  }
  const rates=Object.values(shares);
  results[rule]={shares,range:fmt(Math.max(...rates)-Math.min(...rates))};
 }
 const byStart={};
 for(const k of [...T.spawn,'forceForge']){
  let wins=0;
  for(let i=0;i<count;i++)wins+=trial(offset+count+i,n,k==='forceForge'?'W72':k,'442','safe',k==='forceForge');
  byStart[k]=fmt(wins/count);
 }
 return {n,results,byStart};
}
assert(Number.isSafeInteger(count)&&count>0);
if(!isMainThread)parentPort.postMessage(run(workerData));
else Promise.all([6,10,14].map(n=>new Promise((resolve,reject)=>{
 const w=new Worker(__filename,{argv:process.argv.slice(2),workerData:n});w.once('message',resolve);w.once('error',reject);
}))).then(data=>console.log(JSON.stringify({count,offset,games:count*16*3,
 protocol:'Seat 1, power/speed/load. Matched seeds, rotating starts and gear, coins enabled. Safe opening vs one damage vs full power deficit on every lower-power co-occupant, no evasion before moving. Tied champions split 100%. Independent byStart arm uses 4/4/2 and all starts; forceForge fixes the W72 first move to W61.',data},null,2)));
