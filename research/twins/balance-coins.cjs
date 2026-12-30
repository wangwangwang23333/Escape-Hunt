// node balance-coins.cjs 4000 9450001 > evidence/balance-coins.json
'use strict';
const assert = require('node:assert/strict');
const T = require('./core.js');
const N = Number(process.argv[2] || 4000), start = Number(process.argv[3] || 9450001);
assert(Number.isSafeInteger(N) && N > 1 && Number.isSafeInteger(start));
const fmt = n => +n.toFixed(5);
const pct = (n,d) => d ? fmt(100*n/d) : null;
const cfg = {n:10,human:false,mask:true,engineer:false,auction:true,economy:true,scout:true};
const prices = {rush:2,boat:3,order:4};
const opportunities = Object.fromEntries(Object.keys(prices).map(k=>[k,{
  decisions:0, affordable:0, reachable:0, selected:0, requested:0, paid:0
}]));
const bySeed = new Map();
const paired = (key, seed, current, control) => {
  if (!bySeed.has(key)) bySeed.set(key,new Map());
  const rows = bySeed.get(key);
  if (!rows.has(seed)) rows.set(seed,{n:0,buy:{},skip:{}});
  const row = rows.get(seed);
  row.n++;
  for (const k of Object.keys(current)) {
    row.buy[k]=(row.buy[k]||0)+current[k];
    row.skip[k]=(row.skip[k]||0)+control[k];
  }
};
function summary(rows) {
  // Cluster on seed. Cancelling several players' purchases separately within
  // one world creates correlated pairs with different counts in each world.
  const all = [...rows.values()], pairs = all.reduce((n,r)=>n+r.n,0);
  const out = {seeds:all.length,pairs};
  for (const k of Object.keys(all[0].buy)) {
    const mean = mode => all.reduce((n,r)=>n+r[mode][k],0)/pairs;
    const a=mean('buy'), b=mean('skip'), d=a-b;
    const ss=all.reduce((n,r)=>n+(r.buy[k]-r.skip[k]-d*r.n)**2,0);
    const half=1.96*Math.sqrt(ss*N/(N-1))/pairs;
    out[k]={with:fmt(a),without:fmt(b),delta:fmt(d),paired95:[fmt(d-half),fmt(d+half)]};
  }
  return out;
}
function outcome(g,i) {
  const winners=g.ranks.filter(x=>x.rank===1);
  return {hp:g.people[i].hp,winPct:winners.some(x=>x.id===i+1)?100/winners.length:0,
    cash:g.people[i].cash};
}
function inspectOptions(g,d,p,m) {
  if (p.shadow) return;
  const view={me:p,round:g.round,now:g.now,empty:d.cleared,economy:true};
  const row=T.graph(g.now.bridges)[p.loc];
  const canReach=k=>k!==p.loc && row[k].length<=(p.boost?10:p.speed)+
    (p.item==='rope'&&k[0]!==p.loc[0]?3:0);
  const selected=T.services(view,m.to);
  for (const [name,price] of Object.entries(prices)) {
    if (g.round>5 && name!=='rush') continue;
    const o=opportunities[name];
    o.decisions++;
    if (p.cash<price) continue;
    o.affordable++;
    const dest=name==='boat' ? [T.docks[g.now.ferry]] :
      name==='rush' ? Object.keys(g.stock) : p.ordered ? [] : T.ids;
    const matches=x=>x.id.split(':')[0]===name;
    if (!dest.some(k=>canReach(k)&&T.services(view,k).some(matches))) continue;
    o.reachable++;
    if (!selected.some(matches)) continue;
    o.selected++;
    if (m.service?.split(':')[0]===name) o.requested++;
  }
}
const stock = t => t.events.find(e=>e.startsWith('抽到 ')) || '';
const bridge = {pledges:0, paid:0, rewarded:0, profit:0, neutral:0, loss:0};
function measureBridge(g,i) {
  const ledgers = g.log.map(r=>r.turns[i]);
  const paid=ledgers.reduce((v,t)=>v+(t.stats.paid||0),0);
  const reward=Number(g.people[i].earned.bridge)*2;
  return {...outcome(g,i),pledges:ledgers.filter(t=>t.stats.bid).length,paid,reward,net:reward-paid};
}
function trial(seed) {
  const g=T.create({freeBuild:false,oneCoin:false,...cfg,seed}), rounds=[];
  while (!g.ended) {
    const data=T.knowledge(g);
    const moves=Object.fromEntries(g.people.map(p=>[p.id,T.botMove(g,p,data)]));
    for (const p of g.people) inspectOptions(g,data,p,moves[p.id]);
    // History is append-only. Do not copy it into thousands of forks.
    const snap=structuredClone({...g,results:[],log:[],decisions:[]});
    T.step(g,undefined,moves);
    rounds.push({snap,moves});
  }
  if (seed===start) {
    const auto=T.create({freeBuild:false,oneCoin:false,...cfg,seed});
    while (!auto.ended) T.step(auto);
    assert.deepEqual(auto.log,g.log);
  }
  for (const [r,{snap,moves}] of rounds.entries()) {
    for (const [i,t] of g.log[r].turns.entries()) {
      const service=t.stats.service;
      if (!service) continue;
      const k=service.split(':')[0], id=i+1;
      assert.equal(t.stats.cost,prices[k]);
      assert.equal(moves[id].service,service);
      opportunities[k].paid++;
      const f=structuredClone(snap);
      T.step(f,undefined,{...moves,[id]:{...moves[id],service:''}});
      const alt=f.log[0].turns[i];
      assert.equal(alt.loc,t.loc);
      while (!f.ended) T.step(f);
      const a=outcome(g,i),b=outcome(f,i);
      if (k==='rush') {
        a.drewPct=stock(t)?100:0;b.drewPct=stock(alt)?100:0;
        a.changedDrawPct=stock(t)!==stock(alt)?100:0;b.changedDrawPct=0;
      }
      paired(k,seed,a,b);
      if (k==='order') paired(service,seed,a,b);
    }
  }
  // Pick one seat before analysing any bids. Track two rounds as one strategy.
  const seat=(Math.imul(seed,0x9e3779b1)>>>0)%cfg.n;
  const run=amount=>{
    const f=T.create({freeBuild:false,oneCoin:false,...cfg,seed});
    while (!f.ended) {
      const p=f.people[seat],move=T.botMove(f,p);
      if (move.bid) {
        move.bid=p.earned.bridge?0:amount;
        if (!move.bid) delete move.level;
      }
      T.step(f,undefined,{[p.id]:move});
    }
    return measureBridge(f,seat);
  };
  const one=run(1), none=run(0), normal=measureBridge(g,seat);
  assert.equal(none.net,0);
  bridge.pledges+=one.pledges;bridge.paid+=one.paid;bridge.rewarded+=one.reward/2;
  bridge[one.net>0?'profit':one.net<0?'loss':'neutral']++;
  paired('oneVsNone',seed,one,none);
  paired('oneVsNormal',seed,one,normal);
}
for(let i=0;i<N;i++) trial(start+i);
for (const o of Object.values(opportunities)) {
  assert(o.decisions>=o.affordable && o.affordable>=o.reachable && o.reachable>=o.selected &&
    o.selected>=o.requested && o.requested>=o.paid);
  o.reachablePct=pct(o.reachable,o.decisions);
  o.selectedOfReachablePct=pct(o.selected,o.reachable);
  o.requestedOfSelectedPct=pct(o.requested,o.selected);
  o.paidOfRequestedPct=pct(o.paid,o.requested);
}
console.log(JSON.stringify({N,start,cfg,protocol:[
  'Standard bot games. All living decisions in R1–5 (rush R1–6). Opportunities use available cash before other commitments. Reachable includes rope when legal. Selected means the planned destination has the affordable service.',
  'For each paid transaction fork the exact pre-turn state, remove only that seat’s service, hold all other choices fixed for that turn, then resume normal bots. Others can react in later turns. Deltas measure one paid use versus skipping it at the same destination, conditional on payment, not enabling the whole feature or changing routes.',
  'Rush changedDrawPct compares the ordered card names before inventory trimming. It includes a different card order and a missed draw. The skip column is zero by definition.',
  'Bridge test: one predetermined seat per seed offers one coin when its planner wants a bridge until first reward, or declines every bid, or bids normally. Net counts only bridge rewards minus paid bids. Results include seats that never bid.',
  'Win ties share one win. Delta with minus without in HP, percentage points, or coins. Approximate paired 95% intervals clustered by seed, no multiple testing correction. Bot play does not model negotiation.'
],opportunities,bridge,paired:Object.fromEntries([...bySeed].map(([k,v])=>[k,summary(v)]))},null,2));
