// Same real starting position and opponents. All alternate moves chosen before the actual reveal.
'use strict';
const T=require('./core.js'),assert=require('node:assert/strict');
const N=Number(process.argv[2]||4000),start=Number(process.argv[3]||1310001);
function random(seed){
 let n=seed>>>0;return ()=>{n=(n+0x6d2b79f5)>>>0;let v=n;
 v=Math.imul(v^v>>>15,v|1);v^=v+Math.imul(v^v>>>7,v|61);
 return ((v^v>>>14)>>>0)/4294967296;};
}
const zone=k=>k.slice(0,2);
const permit=(net,p,k)=>p.loc!==k&&net[k].length<=(p.boost?10:p.speed)+(p.item==='rope'&&k[0]!==p.loc[0]?3:0);
const randpick=(bag,rng)=>bag[Math.floor(bag.length*rng())];
const seats=(g,p)=>T.ids.filter(k=>permit(T.graph(g.now.bridges)[p.loc],p,k));
const clean=(g,k)=>!g.gas.includes(zone(k))&&g.board[k]?.kind!=='shelter';
const stats={},alt={},byRound={},paired={},groups={};
const inc=(d,k,n=1)=>d[k]=(d[k]||0)+n;
const rnd=n=>+n.toFixed(4);
function fork(g){return structuredClone({...g,results:[],log:[],decisions:[]})}
function outcome(g,id){
 const p=g.people[id-1],hp=p.hp,fight=+!!p.stats.fight,death=+p.shadow,gas=+p.log.some(s=>s.startsWith('毒气 -'));
 while(!g.ended)T.step(g);
 const first=g.ranks.filter(r=>r.rank===1);
 return {hp,death,gas,fight,finalHP:p.hp,win:+first.some(r=>r.id===id)/first.length};
}
function accumulate(name,r){
 const ctr=alt[name]??={};inc(ctr,'n');for(const [k,v] of Object.entries(r))inc(ctr,k,v);
}
function pair(name,a,b,seed){
 const v=paired[name]??={};const x=v[seed]??={n:0,win:0,hp:0};
 x.n++;x.hp+=a.hp-b.hp;x.win+=a.win-b.win;
}
function contrast(rows){
 const groups=Object.values(rows),n=groups.reduce((a,b)=>a+b.n,0);
 function ci(key,mul){
  const d=groups.reduce((a,b)=>a+b[key],0)/n;
  const se=Math.sqrt(groups.reduce((a,b)=>a+(b[key]-d*b.n)**2,0))/n;
  return {delta:rnd(d*mul),cluster95:[rnd((d-1.96*se)*mul),rnd((d+1.96*se)*mul)]};
 }
 return {n,games:groups.length,hp:ci('hp',1),winPP:ci('win',100)};
}
for(let seed=start;seed<start+N;seed++){
 const g=T.create({freeBuild:false,oneCoin:false,seed,n:10,human:false,engineer:false});
 while(!g.ended){
  const r=g.round,d=T.knowledge(g),candidates=[];
  for(const p of g.people){
   if(p.shadow)continue;
   inc(stats,'choices');
   const salt=(seed*111+r*9191+p.id*377)>>>0,move=T.plan(d,p,random(salt));
   if(g.board[move.to]?.kind!=='shelter')continue;
   const to=move.to,safe=seats(g,p).filter(k=>clean(g,k)),zones=[...new Set(safe.map(zone))];
   const useful=safe.filter(k=>!!g.board[k]&&!d.cleared.includes(k)&&!(g.board[k].kind==='dock'&&k!==g.now.ferry)&&
     !(g.board[k].kind==='market'&&(p.traded||r===6))&&!(g.board[k].kind==='parcel'&&r===6)&&
     !(g.board[k].kind==='canteen'&&(p.meals.includes(k[0])||r===1)));
   const known=g.gas.includes(zone(to)),up=g.now.power.includes(to);
   const v={id:p.id,to,known,up,revived:p.revived,delivery:p.parcel===to[0],cases:{}};
   inc(stats,'visits');inc(stats,'known',+known);inc(stats,'powered',+up);
   inc(stats,'safe',+(safe.length>0));inc(stats,'hasFacility',+(useful.length>0));
   inc(stats,'choicesOfZone',zones.length);
   inc(stats,'safeSameTower',+safe.some(x=>x[0]===to[0]));
   if(p.parcel===to[0]){
    inc(stats,'parcel');inc(stats,'onlyDelivery',+!safe.some(x=>x[0]===to[0]));
   }
   if(safe.length){
    const same=safe.filter(k=>k[0]===to[0]);
    if(same.length){
     const sameK=randpick(same,random(salt^0x43557a));
     v.cases.sameWing={to:sameK,...T.equip(d,p,sameK)};
    }
    const rng=random(salt^0x62ae341),z=randpick(zones,rng),k=randpick(safe.filter(k=>zone(k)===z),rng);
    v.cases.randomSafe={to:k,...T.equip(d,p,k)};
    // The original planner walks every reachable cell once, with uniform additive jitter.
    // Forbid uncleared gas and both shelters, preserving the random draw for every other cell.
    const all=seats(g,p),allowed=new Set(safe),draw=random(salt);let i=0;
    const smart=T.plan(d,p,()=>{const noise=draw();return allowed.has(all[i++])?noise:-1000;});
    assert.ok(allowed.has(smart.to));v.cases.plannedSafe=smart;
   }
   candidates.push(v);
  }
  const saved=candidates.length?fork(g):null;
  T.step(g);
  for(const v of candidates){
   const p=g.people[v.id-1];assert.equal(p.walk.at(-1),v.to);
   const hit=g.gas.includes(zone(v.to)),fresh=hit&&!v.known,block=hit&&!v.revived,free=p.log.some(s=>s.includes('防毒室通电'));
   const row={n:1,known:+v.known,newZone:+fresh,gas:+hit,protected:+block,powerUsed:+free,neither:+(!free&&!block),fight:+!!p.stats.fight};
   for(const q of [byRound[r]??={},groups[v.up?'powered':'normal']??={},groups.all??={}])for(const [k,x] of Object.entries(row))inc(q,k,x);
   const actual=outcome(fork(g),v.id);accumulate('actual',actual);
   if(!v.up&&!v.known){
    const copy=fork(saved);delete copy.board[v.to];
    // Hold all plans fixed and treat that room as a corridor only during this settlement.
    const overrides={};
    for(const q of saved.people)overrides[q.id]=T.plan(T.knowledge(saved),q,random((seed*111+r*9191+q.id*377)>>>0));
    T.step(copy,null,overrides);
    copy.board[v.to]=saved.board[v.to];
    // Keep the same public forecast: temporary deletion must not remove a future power candidate.
    if(!copy.ended)copy.next=structuredClone(g.next);
    const ctrl=outcome(copy,v.id);pair('sameCellNoProtection',actual,ctrl,seed);
   }
   for(const [name,move] of Object.entries(v.cases)){
    const copy=fork(saved);T.step(copy,null,{[v.id]:move});
    const cmp=outcome(copy,v.id);accumulate(name,cmp);pair(name,actual,cmp,seed);
    if(!v.up)pair(name+'Normal',actual,cmp,seed);
    if(!v.known&&!v.up){
     pair(name+'NormalClean',actual,cmp,seed);
     if(!v.delivery)pair(name+'NormalCleanNoDelivery',actual,cmp,seed);
    }
    if(!hit&&!v.up)pair(name+'NormalNoHit',actual,cmp,seed);
   }
  }
 }
}
for(const a of Object.values(alt))for(const k in a)if(k!=='n')a[k]=rnd(a[k]/a.n);
for(const k in paired)paired[k]=contrast(paired[k]);
console.log(JSON.stringify({N,start,engineer:false,stats,byRound,groups,alt,paired,notes:[
 'Conditional on a living bot choosing a shelter in a standard game. Known and fresh refer to the zone before and after the vote, not HP saved. Revived players already have gas immunity.',
 'Each alternative replaces only this move before the reveal. Bots, automatic voting and later actions still follow their own policies. The new destination may change this voter’s automatic vote.',
 'Random safe samples a distinct reachable known-clean tower/floor uniformly then a non-shelter room uniformly. Planned safe uses the same policy and the same room-level jitter, restricted to those destinations. Includes available grapples.',
 'NormalClean = no power and not already in gas at selection. NoDelivery also excludes turns satisfying an active delivery. sameWing randomizes a cell on the original target tower. sameCellNoProtection keeps all choices fixed but disables shelter for the room for this settlement only.',
 'hasFacility counts nonempty facilities, excluding spent tickets, closing markets, inactive docks and last-round parcels. It need not provide an actual benefit. Outcome win is a share, not a percent.',
 'Paired deltas are shelter minus alternative. Intervals are normal approximations clustered by seed. NormalNoHit is retrospective, not information available before acting.'
]},null,2));
