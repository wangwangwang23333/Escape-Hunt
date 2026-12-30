// node balance-build.cjs > evidence/balance-build.json
'use strict';
const T=require('./core.js'),assert=require('node:assert/strict');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const N=Number(process.argv[2]||3600),offset=Number(process.argv[3]||19870001);
assert(Number.isSafeInteger(N)&&N>=12&&Number.isSafeInteger(offset));
const fmt=n=>+n.toFixed(3);
const mean=v=>v.reduce((a,b)=>a+b,0)/v.length;
function contrast(a,b){
 const ds=a.map((x,i)=>100*(x-b[i])),d=mean(ds);
 const m=1.96*Math.sqrt(mean(ds.map(x=>(x-d)**2))/(ds.length-1));
 return {pp:fmt(d),paired95:[fmt(d-m),fmt(d+m)]};
}
const regular=[[5,3,2],[4,4,2],[3,5,2]],extra=[[4,3,3],[2,6,2],[6,2,2],[6,3,1],[5,5,0],[6,4,0]];
const all=[];
for(let speed=1;speed<=10;speed++)for(let load=0;load<=10-speed;load++)all.push([10-speed-load,speed,load]);
assert.equal(all.length,55);
const play=(cfg,build,legacy)=>{
 const g=T.create(cfg),p=g.people[0];
 const [power,speed,load]=build;
 Object.assign(p,{power,speed,base:speed,load});
 if(!load)p.item="";
 // Set the old dodge AFTER dealing the same builds. Only combat dodge and
 // the corresponding bot crossing preference differ in the paired arms.
 if(legacy)g.cfg.freeBuild=false;
 while(!g.ended)T.step(g);
 assert(g.people.every(x=>x.load>=x.bag.length&&x.load+x.power+x.base===10));
 const champs=g.ranks.filter(x=>x.rank===1),live=champs[0].hp>0;
 const best=g.ranks.filter(x=>x.hp===champs[0].hp);
 return {hp:p.hp,win:+(live&&champs.some(x=>x.id===1))/champs.length,
   hpOnly:+(live&&p.hp===champs[0].hp)/best.length,allDead:+!live,dead:+p.shadow};
};
function batch({n,start,count,mode}){
 const full=mode==='grid',auctions=mode!=='engineer';
 const group=full?all:auctions?[...regular,...extra]:regular;
 const entries={},values={};
 for(const build of group)for(const legacy of (full||!regular.includes(build)?[false]:[false,true])){
  const key=build.join('/')+(legacy?'@old':''),rows=[];
  for(let i=0;i<count;i++){
   const cfg={n,human:false,seed:start+i,mask:true,auction:auctions,economy:auctions,engineer:!auctions};
   rows.push(play(cfg,build,legacy));
  }
  const wins=rows.map(x=>x.win),pct=k=>fmt(100*mean(rows.map(x=>x[k])));
  values[key]=wins;
  entries[key]={winPct:pct('win'),hp:fmt(mean(rows.map(x=>x.hp))),hpOnlyPct:pct('hpOnly'),
    deadPct:pct('dead'),allDead:rows.reduce((n,r)=>n+r.allDead,0)};
 }
 const summary={n,mode,start,count,games:Object.keys(entries).length*count,entries};
 if(!full){
  const gaps={};
  for(const suffix of ['@old','']){
   const [slow,mid,fast]=regular.map(x=>values[x.join('/')+suffix]);
   const rates=[slow,mid,fast].map(x=>mean(x)*100);
   gaps[suffix?'old':'now']={range:fmt(Math.max(...rates)-Math.min(...rates)),
     slowVsMid:contrast(slow,mid),slowVsFast:contrast(slow,fast),midVsFast:contrast(mid,fast)};
  }
  const delta=s=>values[s].map((x,i)=>x-values[s+'@old'][i]);
  gaps.slowVsMidChange=contrast(delta('5/3/2'),delta('4/4/2'));
  summary.gaps=gaps;
 }
 return summary;
}
if(!isMainThread)parentPort.postMessage(batch(workerData));
else{
 const tasks=[6,10,14].map(n=>({n,start:offset,count:N,mode:'coins'}));
 tasks.push({n:10,start:offset+N,count:Math.floor(N/4),mode:'grid'},
            {n:10,start:offset+2*N,count:Math.floor(N/2),mode:'engineer'});
 const run=t=>new Promise((resolve,reject)=>{
  const w=new Worker(__filename,{argv:process.argv.slice(2),workerData:t});w.once('message',resolve);w.once('error',reject);
  w.once('exit',code=>{if(code)reject(Error('Simulation failed '+code))});
 });
 Promise.all(tasks.map(run)).then(results=>console.log(JSON.stringify({N,offset,
   games:results.reduce((n,t)=>n+t.games,0),protocol:[
   'Power/speed/capacity. Same seed, seat 1 only. Hold starting room, style, gear, opponents and public schedules fixed at setup. Everyone replans from round 1. One commemorative coin, no opening damage, no gear at zero capacity, tower morgues and shadow movement in all arms. The grid and engineer arms use separate seeds.',
   'Old: only speed 5 dodges. New: speed 4 or higher gains one extra point of dodge after walking across; speed 5 gains 1 and 6+ gains 2 even locally. Bot crossing preferences reflect the applicable dodge. Opponents use identical free-build pools in both arms.',
   'Win is one share divided among tied champions. Zero credit for all-dead games. hpOnlyPct rescores fixed moves with no power tiebreak. Paired unadjusted 95% intervals, percentage points. Whole percentages describe simulations, not human skill.',
   'The 55-build screen is exploratory. The engineer arm has no auctions and lets seat 1 add bridges. This is not a comparison of the effect of money alone.'
 ],results},null,2))).catch(e=>{console.error(e);process.exitCode=1});
}
