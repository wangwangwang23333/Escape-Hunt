// node balance-map.cjs 3600 12740001 > evidence/balance-map.json
'use strict';
const T = require('./core.js'), assert = require('node:assert/strict');
const N = Number(process.argv[2] || 3600), offset = Number(process.argv[3] || 12740001);
assert(Number.isSafeInteger(N) && N >= 2 && Number.isSafeInteger(offset));
const round = x => +x.toFixed(3);
const pct = (k,n) => n ? round(100*k/n) : null;
const mean = xs => xs.reduce((s,x) => s+x,0)/xs.length;
const add = (o,k,n=1) => {o[k] = (o[k]||0)+n};
const object = (keys,fn) => Object.fromEntries(keys.map(k => [k,fn(k)]));
function frequent(counts,k=3) {
  const total = Object.values(counts).reduce((a,b)=>a+b,0);
  return {total,top:Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,k)
    .map(([id,count])=>({id,count,pct:pct(count,total)}))};
}
function diff(a,b,metric='win') {
  const scale = metric==='hp'?1:100;
  assert.equal(a.length,b.length);
  const d = a.map((v,i)=>scale*(v[metric]-b[i][metric]));
  const delta = mean(d), e = 1.96*Math.sqrt(mean(d.map(x=>(x-delta)**2))/(d.length-1));
  return {delta:round(delta),paired95:[round(delta-e),round(delta+e)]};
}
function summarize(a) {
  const average = (k,scale=100) => round(scale*mean(a.map(v=>v[k])));
  return {winPct:average('win'),hp:average('hp',1),hpOnlyPct:average('hpOnly'),
    oneCoinPct:average('oneCoin'),firstForgePct:average('firstForge'),shadowPct:average('shadow')};
}
function vs(a,b) {
  return object(['win','hp','hpOnly','oneCoin'],k=>diff(a,b,k));
}
// Rescore the same final standings, leaving everyone’s moves fixed.
function share(scores) {
  const top = Math.max(...scores);
  return Number(scores[0]===top)/scores.filter(v=>v===top).length;
}
function oneCoin(p,round) {
  if(round!==6 || !p.forged || !p.hp) return p.hp;
  // At 10 HP, a truncated award or an unused gold bar can absorb the change.
  const entry = p.log.find(s=>s.startsWith('纪念币回血'));
  assert(entry);
  const gained = Number(entry.match(/[+](\d+)/)?.[1]||0);
  return Math.min(10,p.hp-gained+1+p.bag.filter(x=>x==='金条').length);
}
function finish(g) {
  while(!g.ended) T.step(g);
  const first = g.people[0];
  const win = share(g.people.map(p=>10*p.hp+p.power));
  assert.equal(win,Number(g.ranks.some(r=>r.id===1&&r.rank===1))/g.ranks.filter(r=>r.rank===1).length);
  return {win,hp:first.hp,shadow:+first.shadow,firstForge:+!!g.log[0].turns[0].stats.forge,
    hpOnly:share(g.people.map(p=>p.hp)),
    oneCoin:g.cfg.oneCoin?win:share(g.people.map(p=>10*oneCoin(p,g.round)+p.power))};
}
// This arm replans from R1, unlike rescoring the historical log.
function forgeTrial(cfg,force) {
  const g = T.create({...cfg,oneCoin:true}),p = g.people[0];
  assert.equal(g.board.W61.forgeWeight,0.75);
  p.loc = p.origin = 'W72';
  if(force) {
    T.step(g,{to:'W61',...T.equip(T.knowledge(g),p,'W61')});
    assert(p.forged);
  }
  return finish(g);
}
function track(g,m) {
  for(const r of g.log) {
    const actors = r.turns.filter(t=>!t.wasShadow);
    const at = {};
    for(const t of actors) add(at,t.loc);
    add(m,'rounds');
    if(Object.values(at).some(n=>n>=3)) add(m,'roundsCrowded');
    for(const t of actors) {
      add(m,'actions');
      add(m.rooms,t.loc);
      add(m.byRound[r.round],t.loc);
      if(at[t.loc]>1) add(m,'shared');
      if(at[t.loc]>=3) add(m,'crowded');
      if(t.stats.fight) add(m,'combat');
    }
  }
  for(const p of g.people) {
    add(m,'seats');
    const turns = g.log.map(r=>r.turns[p.id-1]);
    const seq = turns.map(t=>!t.wasShadow?t.loc:null);
    if(turns.some(t=>!t.wasShadow&&(t.sailed||t.from[0]!==t.loc[0]))) add(m,'crossed');
    if(seq.some((k,i)=>k&&i>=2&&seq[i-1]&&k!==seq[i-1]&&seq[i-2]===k)) add(m,'aba');
    if(seq.some((k,i)=>k&&i>=3&&seq[i-1]&&k!==seq[i-1]&&seq[i-2]===k&&seq[i-3]===seq[i-1])) add(m,'abab');
    add(m.first[p.origin],seq[0]);
    if(seq.length>=2&&seq[1]) add(m.pair[p.origin],seq.slice(0,2).join('-'));
  }
}
function report(m) {
  const rates = (keys,den) => object(keys,k=>pct(m[k]||0,den));
  return {seats:m.seats,actions:m.actions,rounds:m.rounds,
    actionPct:rates(['shared','crowded','combat'],m.actions),
    anyCrowdRoundPct:pct(m.roundsCrowded,m.rounds),seatPct:rates(['crossed','aba','abab'],m.seats),
    rooms:frequent(m.rooms,10),byRound:object(Object.keys(m.byRound),k=>frequent(m.byRound[k])),
    byStart:object(T.spawn,k=>({first:frequent(m.first[k]),firstTwo:frequent(m.pair[k])}))};
}
function run(n) {
  const m = {rooms:{},byRound:object([1,2,3,4,5,6],()=>({})),first:object(T.spawn,()=>({})),pair:object(T.spawn,()=>({}))};
  const builds = object([3,4,5],()=>[]),starts = object(T.spawn,()=>[]),force = [],replanAuto = [],replanForce = [];
  for(let seed=offset;seed<offset+N;seed++){
    const cfg = {freeBuild:false,oneCoin:false,n,seed,human:false,mask:true,engineer:false,auction:true,economy:true,scout:true};
    const g = T.create(cfg),p = g.people[0];
    const base = finish(g);
    track(g,m);
    // The natural setup is identical to one level in each factor. Reuse its outcome.
    for(const speed of [3,4,5]) {
      if(p.base===speed) {builds[speed].push(base);continue}
      const alt = T.create(cfg);
      Object.assign(alt.people[0],{base:speed,speed,power:8-speed});
      builds[speed].push(finish(alt));
    }
    for(const start of T.spawn) {
      if(p.origin===start) {starts[start].push(base);continue}
      const alt = T.create(cfg);
      Object.assign(alt.people[0],{origin:start,loc:start});
      starts[start].push(finish(alt));
    }
    const alt = T.create(cfg),who = alt.people[0];
    who.loc = who.origin = 'W72';
    T.step(alt,{to:'W61',...T.equip(T.knowledge(alt),who,'W61')});
    assert(who.forged);
    force.push(finish(alt));
    replanAuto.push(forgeTrial(cfg,false));
    replanForce.push(forgeTrial(cfg,true));
  }
  const matched = object(T.spawn,k=>{
    const others = T.spawn.filter(s=>s!==k);
    const control = starts[k].map((_,i)=>object(['win','hp','hpOnly','oneCoin'],metric=>mean(others.map(s=>starts[s][i][metric]))));
    return {...summarize(starts[k]),vsOthers:vs(starts[k],control)};
  });
  return {natural:report(m),seat1:{speed:object([3,4,5],k=>summarize(builds[k])),
    speed3vs4:vs(builds[3],builds[4]),speed3vs5:vs(builds[3],builds[5]),starts:matched,
    w72Forge:{...summarize(force),vsW72Auto:vs(force,starts.W72)},
    replanOneCoin:{estimateScale:0.75,auto:summarize(replanAuto),force:summarize(replanForce),
      forceVsAuto:diff(replanForce,replanAuto),hpDiff:diff(replanForce,replanAuto,'hp')}}};
}
const result = object([6,10,14],run);
console.log(JSON.stringify({N,offset,games:N*3*11,protocol:[
  'Natural: all bots, 6 coins, masks, scouting, moving bridges and all non-engineer mechanics enabled. Descriptive frequencies use the natural runs only. Choices are pre-boarding destinations of players who started the round alive.',
  'Shared = at least 2, crowded = at least 3 living players in the same destination. Combat excludes cooperative surgeries. Crossed includes walking or sailing at least once. ABA and ABAB count a player once for any uninterrupted sequence of distinct alternating destinations.',
  'Matched runs keep the same seed and opponents and change only seat 1. Builds replace base speed and power together. Starts change only the spawn of seat 1, holding other players in place, so local crowding may change. Each start contrast uses the mean of its five alternatives within seed.',
  'The forced W72 opening goes to W61 with automatic equipment then resumes normal planning, compared to automatic planning at W72. All actors replan subsequent turns. Opponents, gear, styles and world features vary across seeds.',
  'Win splits equal first places after the power tiebreak. HP-only splits among all players tied for most HP. OneCoin changes the forge payout from two to one HP for all players, keeping the power tiebreak and counting unused gold. Both alternatives rescore fixed actions, with no player adaptation.',
  'replanOneCoin separately runs both W72 opening policies with the forge payout set to 1 HP and all bots multiplying their forge score bonus by 0.75 from round 1. The lower weight is a modeling assumption. Here oneCoinPct equals winPct.',
  'Contrasts are paired by seed. HP is in points, other comparisons are percentage-point deltas. Approximate 95% intervals are unadjusted for multiple comparisons. Bot strategies need not predict human play.'
],result},null,2));
