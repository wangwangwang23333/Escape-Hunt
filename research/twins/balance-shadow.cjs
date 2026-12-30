// node balance-shadow.cjs 1200 20330001 > evidence/balance-shadow.json
'use strict';
const T=require('./core.js');
const assert=require('node:assert/strict');
const N=Number(process.argv[2]||1200),offset=Number(process.argv[3]||20330001);
assert(Number.isSafeInteger(N)&&N>=2&&Number.isSafeInteger(offset));
assert.equal(T.spawn.length,6);
const fmt=n=>+n.toFixed(3);
const pct=(a,b)=>b?fmt(100*a/b):null;

function hasSideStep(turn){
 return turn.path.some((k,i)=>{
  const prev=i?turn.path[i-1]:turn.from;
  return k[0]===prev[0]&&k[2]===prev[2]&&k[2]!=='2'&&k[1]!==prev[1];
 });
}
function hasAlternation(dest){
 return dest.some((k,i)=>i>=3&&k&&dest[i-1]&&k!==dest[i-1]&&k===dest[i-2]&&dest[i-1]===dest[i-3]);
}
function observe(g){
 const r={seats:g.people.length,dead:0,eligible:0,revived:0,backAlive:0,firstDeathR6:0,
  firstDeathEarlyEnd:0,finalShadow:0,shadowActions:0,vertical:0,extraReach:0,
  fourRoomLoop:0,allDead:+g.people.every(p=>p.shadow),earlyEnd:+(g.round<6)};
 for(const [i,p] of g.people.entries()){
  const turns=g.log.map(log=>log.turns[i]);
  const death=turns.findIndex(t=>!t.wasShadow&&t.shadow);
  const active=turns.some(t=>t.wasShadow),revived=turns.some(t=>t.wasShadow&&!t.shadow);
  assert.equal(active,death>=0&&death<turns.length-1);
  r.dead+=+(death>=0);
  r.eligible+=+active;
  r.revived+=+revived;
  r.backAlive+=+(revived&&!p.shadow);
  r.firstDeathR6+=+(death===5);
  r.firstDeathEarlyEnd+=+(death===turns.length-1&&g.round<6);
  r.finalShadow+=+p.shadow;
  r.fourRoomLoop+=+hasAlternation(turns.map(t=>t.wasShadow?null:t.loc));
  for(const [index,t] of turns.entries()){
   const vertical=hasSideStep(t);
   assert(!vertical||(g.cfg.shadowPaths&&t.wasShadow));
   if(!t.wasShadow)continue;
   r.shadowActions++;
   r.vertical+=+vertical;
   const from=turns[index-1];
   if(!from.wasShadow)assert.equal(t.from,g.cfg.shadowPaths?from.morgue:from.loc);
   const ordinary=T.path(t.from,t.loc,g.log[index].now.bridges).length;
   if(ordinary>t.stats.budget){r.extraReach++;assert(vertical)}
  }
 }
 assert.equal(r.dead,r.eligible+r.firstDeathR6+r.firstDeathEarlyEnd);
 assert.equal(r.dead-r.backAlive,r.finalShadow);
 return r;
}
function total(rows){
 const totals={};
 for(const key of Object.keys(rows[0]))totals[key]=rows.reduce((s,r)=>s+r[key],0);
 return totals;
}
const rates={
 eligiblePct:['eligible','seats'],revivePct:['revived','eligible'],
 backAlivePct:['backAlive','eligible'],aliveAmongRevivedPct:['backAlive','revived'],
 firstDeathR6Pct:['firstDeathR6','dead'],finalShadowPct:['finalShadow','seats'],
 verticalPct:['vertical','shadowActions'],extraReachPct:['extraReach','shadowActions'],
 fourRoomLoopPct:['fourRoomLoop','seats']
};
function summary(s){
 return {...s,...Object.fromEntries(Object.entries(rates).map(([key,[a,b]])=>[key,pct(s[a],s[b])]))};
}
// Paired difference of two ratios of totals. Each seed contributes a cluster of players.
function paired(off,on){
 const a=total(off),b=total(on),diff={};
 for(const [key,[num,den]] of Object.entries(rates)){
  if(!a[den]||!b[den]){diff[key]=null;continue}
  const u=a[num]/a[den],v=b[num]/b[den];
  const delta=100*(v-u);
  let variance=0;
  for(let i=0;i<N;i++)variance+=((on[i][num]-v*on[i][den])/b[den]-(off[i][num]-u*off[i][den])/a[den])**2;
  const half=196*Math.sqrt(variance*N/(N-1));
  diff[key]={pp:fmt(delta),paired95:[fmt(delta-half),fmt(delta+half)]};
 }
 return {off:summary(a),on:summary(b),diff};
}
function trial(n,mode){
 const off=[],on=[],coins=mode==='coins';
 const birth={gamesShared:0,gamesThreePlus:0,seatsShared:0,seatsThreePlus:0};
 let divergedBeforeShadows=0;
 for(let seed=offset;seed<offset+N;seed++){
  const cfg={seed,n,human:false,mask:true,auction:coins,economy:coins,engineer:!coins};
  const a=T.create({...cfg,shadowPaths:false}),b=T.create({...cfg,shadowPaths:true});
  assert(a.cfg.oneCoin&&a.cfg.freeBuild&&a.cfg.opening);
  assert.deepEqual(a.people,b.people);
  assert(a.people.every(p=>p.hp===10&&T.spawn.includes(p.origin)));
  const counts=T.spawn.map(id=>a.people.filter(p=>p.origin===id).length);
  const sites=T.spawn.filter((id,i)=>counts[i]>=2);
  assert.deepEqual(a.opening,{sites});
  assert.deepEqual(b.opening,{sites});
  birth.gamesShared+=+(sites.length>0);
  birth.gamesThreePlus+=+counts.some(c=>c>=3);
  birth.seatsShared+=counts.filter(c=>c>=2).reduce((sum,c)=>sum+c,0);
  birth.seatsThreePlus+=counts.filter(c=>c>=3).reduce((sum,c)=>sum+c,0);
  while(!a.ended)T.step(a);
  while(!b.ended)T.step(b);
  for(let i=0;i<Math.min(a.log.length,b.log.length);i++){
   const x=a.log[i].turns,y=b.log[i].turns;
   if(x.some(t=>t.wasShadow)||y.some(t=>t.wasShadow))break;
   if(x.some((t,j)=>t.loc!==y[j].loc||t.hp!==y[j].hp||t.stats.bid!==y[j].stats.bid||t.stats.level!==y[j].stats.level)){
    divergedBeforeShadows++;break;
   }
  }
  off.push(observe(a));on.push(observe(b));
 }
 return {n,mode,birth:{...birth,sharedPct:pct(birth.seatsShared,N*n),threePlusPct:pct(birth.seatsThreePlus,N*n)},
  divergedBeforeShadows,...paired(off,on)};
}
const results=['coins','engineer'].flatMap(mode=>[6,10,14].map(n=>trial(n,mode)));
console.log(JSON.stringify({N,offset,games:12*N,protocol:[
 'Same seeds for both settings of shadowPaths. Six spawn rooms sampled independently with replacement. Full initial HP, single commemorative coin, masks, free builds, no humans. In engineer mode only seat 1 can add bridges. Counts repeated across modes are not independent.',
 'The switch enables same-tower morgue starts, side-column vertical steps and a revised bot choice policy. This comparison cannot isolate any one change.',
 'Seat counts are unique within each game. Eligible means at least one actual action as a shadow. RevivePct and backAlivePct divide ever revived and revived then alive at the end by eligible. AliveAmongRevivedPct divides the latter by ever revived. Each seat counts once even after multiple deaths.',
 'FirstDeathR6Pct divides first deaths in round 6 by all seats ever dead. Early endings before round 6 are counted separately. AllDead counts games with no survivors after revival.',
 'VerticalPct counts shadow actions containing at least one same-tower vertical step outside the middle staircase. ExtraReachPct counts shadow actions whose destination was beyond their budget on ordinary routes. Both use all shadow actions as the denominator.',
 'FourRoomLoopPct counts seats with four consecutive living choices A-B-A-B before boarding, A distinct from B, divided by all seats. Birth rates count seats sharing their starting room with at least one or two other players.',
 'DivergedBeforeShadows counts games with different destinations, final HP, pledge amounts or pledge levels before either arm first acts as a shadow. On minus off differences use percentage points. Approximate 95% intervals cluster paired outcomes by seed, without adjustment for multiple tests.'
],results},null,2));
