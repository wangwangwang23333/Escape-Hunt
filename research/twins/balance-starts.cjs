// node balance-starts.cjs > evidence/balance-starts.json
'use strict';
const assert=require('node:assert/strict');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const T=require('./core.js');
const count=Number(process.argv[2]||3000),offset=Number(process.argv[3]||22500001);
const builds=['442','532','352'],items=Object.keys(T.items);
const forced={E22:['E13','E23','E31'],E72:['E81','E71','E73','W83','W63','E51'],W72:['E81','W63','W81','W61','W83']};
const fmt=x=>+x.toFixed(3);
function trial(i,start,key,to){
 const [strength,speed,load]=key.split('').map(Number);
 const item=items[Math.floor(i/6)%items.length];
 const g=T.create({n:6,seed:offset+i,start,strength,speed,load,item,auction:true,economy:true,mask:true});
 if(to){
  const p=g.people[0],kit=T.equip(T.knowledge(g),p,to);
  if(T.path(start,to,g.now.bridges).length>speed+(kit.use&&item==='rope'?3:0))return null;
  // Same opening policy as the bot for these rooms. A hook may also trigger delivery.
  const move={to,...kit};
  if(g.board[to].take&&(g.now.power.includes(to)||g.now.bounties.includes(to)||p.style==='对抗'))move.service='rush';
  else if(kit.use&&item==='rope'){
   const choices=g.now.market.slice(to[0]==='W'?0:2,to[0]==='W'?2:4);
   move.service='order:'+['whistle','cloak','flask','rope'].find(k=>choices.includes(k));
  }
  T.step(g,move);
 }
 while(!g.ended)T.step(g);
 const top=g.ranks.filter(p=>p.rank===1),first=g.log[0].turns[0];
 const second=g.log[1]?.turns[0];
 return {to:first.loc,win:top.some(p=>p.id===1)?100/top.length:0,fight:Number(!!first.stats.fight),hp:first.hp,
  hp2:second?.hp??first.hp,final:g.people[0].hp};
}
function delta(a,b){
 const n=a.length;
 assert.equal(n,b.length);
 const d=a.map((t,i)=>t.win-b[i].win);
 const mean=d.reduce((s,x)=>s+x,0)/n;
 const width=1.96*Math.sqrt(d.reduce((s,x)=>s+(x-mean)**2,0)/n/(n-1));
 return {pp:fmt(mean),ci95:n<2?null:[fmt(mean-width),fmt(mean+width)]};
}
function describe(a){
 const avg=k=>a.reduce((s,t)=>s+t[k],0)/a.length;
 return {n:a.length,winPct:fmt(avg('win')),fightPct:fmt(100*avg('fight')),hp1:fmt(avg('hp')),hp2:fmt(avg('hp2')),hpFinal:fmt(avg('final'))};
}
function run(key){
 const rows=Array.from({length:count},(_,i)=>i);
 const byStart=Object.fromEntries(T.spawn.map(start=>[start,rows.map(i=>trial(i,start,key))]));
 const natural={},fixedFirst={};
 let games=rows.length*T.spawn.length;
 for(const [start,results] of Object.entries(byStart)){
  const first={},groups=new Map();
  results.forEach(({to},i)=>{
   if(!groups.has(to))groups.set(to,[]);
   groups.get(to).push(i);
  });
  for(const [to,idx] of [...groups].sort((a,b)=>b[1].length-a[1].length)){
   const subset=idx.map(i=>results[i]);
   const diff=delta(subset,idx.map(i=>byStart.E22[i]));
   first[to]={name:T.rooms[to]?.name||'走廊',...describe(subset),pickPct:fmt(100*idx.length/count),
    vsE22pp:diff.pp,contributionPP:fmt(diff.pp*idx.length/count)};
  }
  natural[start]={...describe(results),vsE22:delta(results,byStart.E22),first};
 }
 if(key==='442')for(const [start,targets] of Object.entries(forced)){
  const arms=fixedFirst[start]={};
  for(const to of targets){
   const fixed=[],normal=[];
   for(const i of rows){
    const t=trial(i,start,key,to);
    if(!t)continue;
    fixed.push(t);normal.push(byStart[start][i]);
   }
   games+=fixed.length;
   if(fixed.length)arms[to]={name:T.rooms[to].name,...describe(fixed),baselinePct:describe(normal).winPct,vsNatural:delta(fixed,normal)};
  }
 }
 return {key,games,natural,...(key==='442'?{fixedFirst}:{})};
}
assert(Number.isSafeInteger(count)&&count>1&&Number.isSafeInteger(offset));
if(!isMainThread)parentPort.postMessage(run(workerData));
else Promise.all(builds.map(key=>new Promise((resolve,reject)=>{
 const worker=new Worker(__filename,{argv:process.argv.slice(2),workerData:key});
 worker.once('message',resolve);worker.once('error',reject);
}))).then(data=>console.log(JSON.stringify({count,offset,games:data.reduce((s,x)=>s+x.games,0),items,
 protocol:[
  'Six players, seat 1 power/speed/load, coin economy, one commemorative coin, mask. Matched seeds and opponents across builds and all six spawns. Each item rotates every six seeds.',
  'Bots play all turns. Tied champions split 100%. Paired differences in percentage points use approximate unadjusted 95% intervals.',
  'Natural first rooms are selected by the bot. Each contribution is pick frequency times the win difference from the matched E22 baseline. These are descriptive, not causal.',
  'Fixed first move for 4/4/2 uses only reachable seeds, with the same equipment and service policy. Baseline uses the identical spawn and seed with free bot choice. Later turns use bot choices.'
 ],data},null,2)));
