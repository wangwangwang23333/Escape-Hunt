// node spawn-audit.cjs 4000 2310001 > evidence/spawn-audit.json
// Paired-by-seed comparisons of seat 1 across legal starts, builds, and openings.
'use strict';
const T=require('./core.js'),assert=require('node:assert/strict');
const N=Number(process.argv[2]||4000),offset=Number(process.argv[3]||2310001);
assert(Number.isSafeInteger(N)&&N>=100&&Number.isSafeInteger(offset));
const seats=T.spawn,items=Object.keys(T.items),speeds=[3,4,5],outcomes=['W81','W61','W63','W73'];
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const round=n=>+n.toFixed(3), pct=a=>round(100*mean(a));
function interval(xs){
 const d=mean(xs),margin=1.96*Math.sqrt(mean(xs.map(x=>(x-d)**2))/(xs.length-1));
 return {pp:round(d*100),ci95:[round(100*(d-margin)),round(100*(d+margin))]};
}
const wins=a=>a.map(v=>v.win);
function compare(a,b){
 assert.equal(a.length,b.length);
 return interval(a.map((v,i)=>v.win-b[i].win));
}
function aggregate(a){
 return Object.fromEntries([...new Set(a)].map(k=>[k,a.filter(x=>x===k).length]));
}
// Post-hoc payout only. Coin conversion occurs before gold redemption at the end of R6.
// Reconstruct pre-redemption HP and count all gold, including unused bars left at cap.
function payout(g){
 const scores=g.people.map(p=>{
  const coins=g.round===6&&p.hp>0&&p.forged;
  if(!coins)return {p,nerf:p.hp};
  const before=p.log.find(line=>line.includes('纪念币回血'));
  assert(before);
  const minted=Number(before.match(/[+]([0-9]+)/)?.[1]||0);
  const savedGold=p.bag.filter(x=>x==='金条').length;
  return {p,nerf:Math.min(10,p.hp-minted+1+savedGold)};
 });
 const best=Math.max(...scores.map(({p,nerf})=>nerf*10+p.power));
 const top=scores.filter(({p,nerf})=>nerf*10+p.power===best);
 return Number(top.some(({p})=>p.id===1))/top.length;
}
function simulate(seed,n,{start,speed,item,swap=false,opening}={}){
 const g=T.create({freeBuild:false,oneCoin:false,n,seed,human:false,engineer:false});
 const [p,...others]=g.people;
 if(start){
  const old=p.loc;
  if(swap)for(const q of others){
   if(q.loc===start)q.loc=q.origin=old;
   else if(q.loc===old)q.loc=q.origin=start;
  }
  p.loc=p.origin=start;
 }
 if(speed){p.base=p.speed=speed;p.power=8-speed}
 if(item)p.item=item;
 const duplicates=others.filter(q=>q.loc===p.loc).length;
 const maxDup=Math.max(...Object.values(aggregate(g.people.map(q=>q.loc))));
 const mirror=others.filter(q=>q.loc===p.loc&&q.base===p.base).length;
 // Only force the first move; all subsequent moves, supply and votes are automatic.
 T.step(g,opening?{to:opening,...T.equip(T.knowledge(g),p,opening)}:undefined);
 const first=p.loc,firstHP=p.hp,firstFight=Number(!!p.stats.fight),firstForge=Number(p.forged);
 const earlyMarket=Number(p.traded);
 while(!g.ended)T.step(g);
 const top=g.ranks.filter(r=>r.rank===1);
 return {nerf:payout(g),seed,start:p.origin,duplicates,mirror,maxDup,speed:p.base,first,firstFight,firstHP,firstForge,earlyMarket,
   win:Number(top.some(r=>r.id===1))/top.length,rank:g.ranks.find(r=>r.id===1).rank,hp:p.hp,
   forge:Number(p.forged),death:Number(p.shadow),market:Number(p.traded)};
}
function summary(a){
 const avg=k=>mean(a.map(v=>v[k])),rate=k=>round(100*avg(k));
 return {n:a.length,oneCoinPct:rate('nerf'),winPct:rate('win'),hp:round(avg('hp')),meanRank:round(avg('rank')),finalShadowPct:rate('death'),
  r1FightPct:rate('firstFight'),r1HP:round(avg('firstHP')),r1ForgePct:rate('firstForge'),forgePct:rate('forge'),
  marketPct:rate('market'),r1Destinations:aggregate(a.map(v=>v.first)),opponentsAtStart:aggregate(a.map(v=>v.duplicates)),
  sameSpeedOpponentsAtStart:aggregate(a.map(v=>v.mirror)),maxSeatsPerStart:aggregate(a.map(v=>v.maxDup))};
}
function audit(n,count,swap){
 const settings=Object.fromEntries(seats.map(start=>[start,{start,swap}]));
 const samples=Object.fromEntries(Object.entries(settings).map(([k,v])=>[k,Array.from({length:count},(_,i)=>simulate(offset+i,n,v))]));
 const starts=Object.fromEntries(Object.entries(samples).map(([k,a])=>[k,summary(a)]));
 const w=samples.W72,others=seats.filter(s=>s!=='W72');
 const vsOthers=interval(w.map((v,i)=>v.win-mean(others.map(s=>samples[s][i].win))));
 const matched=Object.fromEntries(others.map(s=>[s,compare(w,samples[s])]));
 const density={};
 for(const rivals of new Set(w.map(m=>m.duplicates))){
  const sub=w.filter(v=>v.duplicates===rivals);
  const rest=others.flatMap(s=>samples[s].filter(v=>v.duplicates===rivals));
  density[rivals]={w72:summary(sub),otherFive:{n:rest.length,winPct:pct(wins(rest)),r1FightPct:pct(rest.map(x=>x.firstFight))}};
 }
 return [{count,n,swap,starts,w72VsMeanOfOtherFive:vsOthers,oneCoinVsMeanOfOtherFive:interval(w.map((v,i)=>v.nerf-mean(others.map(s=>samples[s][i].nerf)))),w72VsEachStart:matched,density},w];
}
const [main,w]=audit(10,N,false);
const builds={},raw={};
for(const item of items){
 raw[item]={}; builds[item]={};
 for(const speed of speeds){
  const a=Array.from({length:N},(_,i)=>simulate(offset+i,10,{speed,item}));
  raw[item][speed]=a;
  builds[item][speed]=summary(a);
 }
}
const r=raw.rope[3];
const control=items.filter(k=>k!=='rope');
const contrasts={
 rope3VsRope4:compare(r,raw.rope[4]),
 rope3VsRope5:compare(r,raw.rope[5]),
 rope3VsOtherGear3:interval(r.map((v,i)=>v.win-mean(control.map(k=>raw[k][3][i].win)))),
 rope3VsEachGear3:Object.fromEntries(control.map(k=>[k,compare(r,raw[k][3])])),
 differenceInRopeBenefit3Vs45:interval(r.map((v,i)=>{
  const benefit=s=>raw.rope[s][i].win-mean(control.map(k=>raw[k][s][i].win));
  return benefit(3)-(benefit(4)+benefit(5))/2;
 }))
};
const openings={};
for(const opening of outcomes){
 const a=Array.from({length:N},(_,i)=>simulate(offset+i,10,{start:'W72',opening}));
 openings[opening]={...summary(a),vsW72Auto:compare(a,w),oneCoinVsW72Auto:interval(a.map((v,i)=>v.nerf-w[i].nerf))};
}
const [swapped]=audit(10,N,true);
const smaller=Math.round(N/3);
const [six]=audit(6,smaller,false),[fourteen]=audit(14,smaller,false);
console.log(JSON.stringify({
 N,offset,gameCount:(6+12+outcomes.length+6)*N+12*smaller,
 protocol:[
 'Seat 1, automatic bot, no engineer. Seed-matched worlds. Other settings on. Same seeds reused in each arm. A first-place tie splits one share. Percentages per seat. Positive contrasts favor the first treatment.',
 'main, six and fourteen: override only the start of seat 1, with opponents unchanged. Speed and item vary across seeds but are held within comparisons. Density is observational; strata may differ.',
 'swapped: permute all copies of the requested and original start labels, preserving which seats co-spawn and initial occupancy pattern. Other seats can move. Same speed and item as main.',
 'builds: use seat 1 natural spawn and override only seat 1 speed/power and item as a full 3x4 factorial. Each contrast uses matched seeds.',
 'openings: start at W72, force first destination only, then automatic. Contrast against main W72 bot per seed.',
 'oneCoinPct: counterfactual end-of-match payout of one HP instead of two for coins, all seats. Accounts for unused gold. The original actions are held fixed, no adaptation to the reduced payout.',
 'Approximate paired normal 95% intervals per contrast in percentage points. Multiple comparisons unadjusted. These are properties of these bots and sample starts, not human play.'
 ],main,swapped,builds,contrasts,openings,six,fourteen
},null,2));
