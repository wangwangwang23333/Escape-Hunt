'use strict';
const T=require('./core.js'),assert=require('node:assert/strict');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const n=Number(process.argv[2]||2400),offset=Number(process.argv[3]||22510001),players=Number(process.argv[4]||6);
const mapKeys=['baseline','E23-E71','W23-W81','E23-E81'],builds=['442','532','352'],items=Object.keys(T.items);
const fmt=x=>+x.toFixed(3);
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const range=a=>Math.max(...a)-Math.min(...a);
function run(swap){
 if(swap!=='baseline'){
  const [a,b]=swap.split('-');
  assert.equal(T.rooms[a].kind,'pharmacy');
  [T.rooms[a],T.rooms[b]]=[T.rooms[b],T.rooms[a]];
  const g=T.create({n:players,seed:offset,auction:true,economy:true,mask:true});
  for(const room of [a,b]){
   assert.deepEqual([...g.stock[room]].sort(),[...T.rooms[room].cards].sort());
   assert.equal(g.board[room].kind,T.rooms[room].kind);
   assert.equal(g.board[room].name,T.rooms[room].name);
  }
  assert.equal(T.rooms[b].kind,'pharmacy');
 }
 const byBuild={};
 for(const key of builds){
  const [strength,speed,load]=key.split('').map(Number);
  const wins={};
  for(const start of T.spawn){
   let sum=0;
   for(let i=0;i<n;i++){
    const item=items[Math.floor(i/6)%items.length];
    const g=T.create({n:players,seed:offset+i,start,strength,speed,load,item,auction:true,economy:true,mask:true});
    while(!g.ended)T.step(g);
    const top=g.ranks.filter(p=>p.rank===1);if(top.some(p=>p.id===1))sum+=100/top.length;
   }
   wins[start]=fmt(sum/n);
  }
  const values=Object.values(wins);
  byBuild[key]={...wins,average:fmt(mean(values)),spread:fmt(range(values)),highMinusLow:fmt(mean(values.slice(3))-mean(values.slice(0,3)))};
 }
 const avg=T.spawn.map(k=>fmt(mean(builds.map(b=>byBuild[b][k]))));
 return {swap,byBuild,byStart:avg,spread:fmt(range(avg)),byBuildSpread:fmt(range(builds.map(b=>byBuild[b].average))),meanSpread:fmt(mean(builds.map(b=>byBuild[b].spread)))};
}
if(!isMainThread)parentPort.postMessage(run(workerData));
else Promise.all(mapKeys.map(k=>new Promise((resolve,reject)=>{const w=new Worker(__filename,{workerData:k,argv:process.argv.slice(2)});w.once('message',resolve);w.once('error',reject)}))).then(data=>console.log(JSON.stringify({n,offset,players,items,order:T.spawn,data},null,2)));
