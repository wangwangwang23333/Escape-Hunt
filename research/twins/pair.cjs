// Two-seat stress test, run with node pair.cjs 1600 812000 > evidence/paired.json
// Common seeds, seats and attributes. Scripts read only their own location and
// public information. No shared inventory, target, vote or private position.
'use strict';
const T=require('./core.js'),assert=require('node:assert/strict');
const args=process.argv.slice(2).filter(s=>!s.startsWith('--'));
const n=Number(args[0]||1600),offset=Number(args[1]||812000);
assert(Number.isInteger(n)&&n>1&&Number.isInteger(offset));
const starts=['W72','E22'],supply=['W81','E23'],sync=['W73','E21'];
const routes=starts.map((_,i)=>Array.from({length:6},(_,r)=>r%2?sync[i]:supply[i]));
const repeatSync=process.argv.includes('--repeat');
const heat=!process.argv.includes('--cold');
const modes=['adaptive','both','westOnly','eastOnly','westBreaksAt6','eastBreaksAt6','untilGas','onlyRound2','bothThenStop','lootThenFree','onlyRound2West','onlyRound2East','onlyRound6'];
const round=x=>+x.toFixed(3);
const avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
const diff=(a,b)=>{
 const deltas=a.map((v,i)=>v-b[i]),d=avg(deltas),margin=1.96*Math.sqrt(avg(deltas.map(x=>(x-d)**2))/(deltas.length-1));
 return {pp:round(d*100),paired95:a.length<2?null:[round((d-margin)*100),round((d+margin)*100)]};
};
function reachable(g,p,to){
 const bonus=p.item==='rope'&&p.loc[0]!==to[0]?3:0;
 return !p.shadow&&p.loc!==to&&T.path(p.loc,to,g.now.bridges).length<=(p.boost?10:p.speed)+bonus;
}
function run(mode,seed) {
 const g=T.create({freeBuild:false,oneCoin:false,seed,repeatSync,heat,n:10,human:false,engineer:false});
 starts.forEach((loc,i)=>Object.assign(g.people[i],{loc,origin:loc,speed:3,base:3,power:5,load:2}));
 const lost=[false,false];let breaks=false,paired=0,reachableAt6=-1;
 while(!g.ended){
   const overrides={};
   if(g.round===6)reachableAt6=sync.filter((k,i)=>reachable(g,g.people[i],k)).length;
   if(mode==='untilGas'&&sync.some(k=>g.gas.includes(k.slice(0,2))))breaks=true;
   for(let i=0;i<2;i++) {
     const p=g.people[i];
     if(mode==='onlyRound6'){
       const to=sync[i];
       if(g.round===6&&reachable(g,p,to))overrides[i+1]={to,...T.equip(T.knowledge(g),p,to)};
       continue;
     }
     if(p.shadow)lost[i]=true;
     if(lost[i]||breaks||mode==='adaptive'||(mode==='westOnly'&&i===1)||(mode==='eastOnly'&&i===0))continue;
     if((mode.startsWith('onlyRound2')||mode==='lootThenFree')&&g.round>(mode==='lootThenFree'?1:2))continue;
     if(g.round===2&&mode===(i?'onlyRound2West':'onlyRound2East'))continue;
     if(mode==='bothThenStop'&&g.round>4)continue;
     // A seat breaking its promise in R6 chooses a local non-sync room.
     // Prefer a safe pharmacy / supply cache, then a safe alternative.
     let to=routes[i][g.round-1];
     if(g.round===6&&mode===(i?'eastBreaksAt6':'westBreaksAt6')){
       const alternatives=i?['E23','E11','E13','E31']:['W81','W83','W61','W63'];
       to=alternatives.find(k=>k!==p.loc&&!g.gas.includes(k.slice(0,2))&&
         T.path(p.loc,k,g.now.bridges).length<=(p.boost?10:p.speed));
       if(!to)to=i?'E11':'W83';
     }
     overrides[i+1]={to,...T.equip(T.knowledge(g),p,to)};
   }
   T.step(g,null,overrides);
   if(g.log.at(-1).turns.slice(0,2).every((t,i)=>t.loc===sync[i]&&!t.wasShadow))paired++;
 }
 const ties=g.ranks.filter(v=>v.rank===1).length;
 const win=id=>Number(g.ranks.find(x=>x.id===id).rank===1)/ties;
 return {west:win(1),east:win(2),combined:win(1)+win(2),paired,reachableAt6,hpW:g.people[0].hp,hpE:g.people[1].hp};
}
const all={},results={};
for (const mode of modes) {
 const sample=Array.from({length:n},(_,i)=>run(mode,i+offset));
 const values=Object.fromEntries(Object.keys(sample[0]).map(k=>[k,sample.map(s=>s[k])]));
 all[mode]=values;
 const summary={meanJointVisits:round(avg(values.paired)),meanHP: [round(avg(values.hpW)),round(avg(values.hpE))]};
 for(const k of ['west','east','combined'])summary[k]={
   sharePercent:round(100*avg(values[k])),
   vsAdaptive:diff(values[k],all.adaptive[k]),
   ...(all.both?{vsBoth:diff(values[k],all.both[k])}:{})
 };
 results[mode]=summary;
}
results.onlyRound2.combined.vsLootThenFree=diff(all.onlyRound2.combined,all.lootThenFree.combined);
assert.deepEqual(all.adaptive.reachableAt6,all.onlyRound6.reachableAt6);
const byReachability={};
for(const count of [-1,0,1,2]){
 const match=(_,i)=>all.adaptive.reachableAt6[i]===count;
 const f=all.onlyRound6.combined.filter(match),ref=all.adaptive.combined.filter(match);
 if(f.length)byReachability[count===-1?'endedEarly':count]={n:f.length,combined:round(100*avg(f)),adaptive:round(100*avg(ref)),vsAdaptive:diff(f,ref)};
}
results.onlyRound6.byReachability=byReachability;
console.log(JSON.stringify({n,offset,repeatSync,heat,players:10,start:starts,speed:3,power:5,load:2,engineer:false,routes,
  protocol:['One full share split between champions. Normal paired intervals in percentage points, unadjusted for multiple comparisons.',
  'Both: alternate loot and sync every round. Only: other seat adaptive from start and may happen to visit sync. BreaksAt6: both follow through R5, named seat avoids sync in R6.',
  'OnlyRound2: follow first two moves then play freely. Suffix West/East: only that seat keeps the promise on turn 2. LootThenFree: both follow only the first move. BothThenStop: free after turn 4.',
  'OnlyRound6: adaptive through R5. In R6 each living seat commits to its own sync cabin when reachable, independently of the partner. Eligibility counts are measured before R6 in both matched runs. Both seats receive the seeded bot loadout. All scripted moves use automatic gear.',
  'UntilGas: both switch permanently to adaptive as soon as either sync zone is publicly polluted. A shadow switches permanently to adaptive in scripted openings. Automatic votes.'],
  results},null,2));
