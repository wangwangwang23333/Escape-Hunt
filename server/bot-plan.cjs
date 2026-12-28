'use strict';

// The planner can read this player's sheet, the public board and its own
// previous intention. Never use the other sheets, stock, votes or secret detox.
const {byFloor, floor, neighbors, pathTo} = require('../public/routes.mjs');
const {styleFor} = require('./bot-style.cjs');
const {depleted} = require('./bot-memory.cjs');
const {LIMIT} = require('./stock.cjs');
const {surgeryTraffic} = require('./bot-combat.cjs');
const {futureCosts} = require('./bot-vote.cjs');
const {gasDamage} = require('./settle.cjs');
const levels = Object.keys(byFloor);

function pressure(room,s) {
  const first = room.round === 1, final = room.round >= room.rounds;
  const opponents = [...room.players.values(), ...room.examples]
    .filter(p=>p.seat!==s.seat && (!s.eligible || s.eligible.includes(p.seat)));
  const hurt = opponents.filter(p=>p.score>0 && p.score<=6).length;
  const jobs = room.game.publicJobSeats
    ? opponents.map(p=>room.game.publicJobSeats.get(p.id))
    : (room.game.publicJobs || []).filter(job=>job!==s.job);
  const sites = {
    '101':first ? 5 : 9, '201':first ? 17 : final ? 3 : 9, '202':[0,10,7,17,15,6,13][room.round] || 8,
    B101:room.hazards.length ? 6 : 3, B107:first ? 15 : final ? 6 : 10,
    B202:Math.min(7,hurt*2), B204:first ? 2 : 16, B206:final ? 11 : 4,
    B301:(room.round>=3 ? 10 : 5)+Math.min(12,4*hurt), B501:11, B503:5, B505:first ? 5 : 8, B601:3
  };
  if (jobs.includes('雇佣兵')) sites.B107+=6;
  if (jobs.includes('富豪')) sites.B107+=3;
  if (jobs.includes('饮品师')) sites.B601+=6;
  if (final) {
    // Spare speed can be converted into permanent power. A public death
    // can draw looters to the morgue, even if we never saw the items.
    sites.B304=6;
    if (room.history?.some(h=>h.report?.[7]?.includes('成为暗影'))) sites.B701=6;
  }
  // A fight confirms multiple visitors, not their identities. Anyone still
  // nearby must move, so adjacent supply sites matter on the following turn.
  const last = room.history?.at(-1);
  if (last?.round===room.round-1) {
    for (const [,id] of (last.report?.[1]||'').matchAll(/\b(B?\d{3}) (?:战斗|乱斗)/g)) {
      if (sites[id]) sites[id]=Math.max(1,sites[id]-4);
      const nearby = new Set(neighbors(id,{basic:true}));
      for (const at of [...nearby]) for (const next of neighbors(at,{basic:true})) nearby.add(next);
      nearby.delete(id);
      for (const target of nearby) if (sites[target]) sites[target]+=4;
    }
    // Public ration reports reveal shortfalls, not inventories. Exempt
    // players could also have revived. Never infer an exact seat position.
    const others = new Set(opponents.map(p=>p.seat));
    let missingWater=0, missingFood=0;
    for (const [,seat,paid] of (last.report?.[5]||'').matchAll(/(\d+) 号(未交|交水和粮食|交水|交粮食)/g)) {
      if (!others.has(+seat)) continue;
      if (!paid.includes('水')) missingWater++;
      if (!paid.includes('粮食')) missingFood++;
    }
    sites['101']+=Math.min(9,missingWater*3);
    sites.B505+=Math.min(9,missingFood*3);
    sites.B204+=Math.min(5,missingFood+missingWater);
  }
  // The rest of the table need not know what this seat found. In the
  // finale an empty stock is no reason to assume a safe or unpopular floor.
  if (!final) for (const id in sites) if (depleted(room,s.seat,id)) sites[id]*=.35;
  return sites;
}

// Rocket and blackout use the same forecasts, but only a blackout needs
// a valuable room effect. Do not waste both on a closed, empty target.
function chooseSite(room,s,kind='rocket') {
  const sites=pressure(room,s);
  const value = id => sites[id] - (s.gas.includes(id)&&id!=='202'?10:0)
    + (kind==='block' && ['202','B204','201'].includes(id)?3:0);
  return Object.keys(sites).filter(id=>id!==s.location && id!==s.plan.blockedRoom &&
    !(kind==='block' && (id===s.plan.rocket || depleted(room,s.seat,id)))).sort((a,b)=>value(b)-value(a))[0];
}

function destinationValues(room,s,next=false) {
  const round=room.round+Number(next), final=round>=room.rounds;
  // Cards about to be consumed are not a reserve for the next round.
  const due=next && room.round>1 && !s.revived && (s.location!=='B204'||s.loot?.blocked);
  const missing=item=>s.bag.filter(x=>x===item).length<=Number(due)+Number(s.plan.gift?.item===item);
  const water=missing('水'), food=missing('粮食'), hungry=water||food;
  const armed=s.combat?.gun, rich=s.bag.includes('金条');
  const needsMeal=round>1 && hungry && (next || !s.revived);
  const stockedJuice=s.bag.filter(x=>x==='果汁').length>Number(next);
  const values={
    '101':water?16:2,B505:food?16:2,B501:hungry?16:7,
    '202':round===3 && hungry?22:round===4 && !armed?19:15,
    B204:needsMeal?(water && food?23:13):1,
    B301:s.hp<=6?30:s.hp<=8?21:10,
    B107:armed?7:s.job==='雇佣兵'?23:rich&&!final?20:16,
    B503:s.bag.includes('防毒面具')?4:10,
    B206:final?19:9, B601:s.job==='饮品师'?(stockedJuice?0:18):6,
    B701:round>2?8:1,'201':final?5:17,B101:s.job==='化学家'?14:6,
    B304:final && s.speed>2?13:3
  };
  // Today's operation is scored from full outcomes in selectPath. Only
  // allow a speculative future visit to count as a reason to move closer.
  if (next && s.hp<10) {
    const {pair,melee}=surgeryTraffic(room,s,true);
    values.B202=Math.max(0,9*Math.min(4,10-s.hp)*pair-12*melee);
  }
  // A recently emptied deck is still a legal transit room. No other
  // player's visit reveals whether the pile has since been replenished.
  const stock=s.loot?.lastStock;
  for (const id in values) {
    if (depleted(room,s.seat,id)) values[id]=0;
    else if (stock && LIMIT[id] && stock.counts[id]<LIMIT[id]) {
      // Thin piles are riskier when several opponents have already moved.
      // We cannot know if anyone actually drew from or added to the pile.
      const late=room.finished.length/Math.max(1,room.order.length);
      values[id]*=1-(1-stock.counts[id]/LIMIT[id])*(.3+.55*late);
    }
  }
  if (stock) values['202']+=Math.min(4,2*stock.air+stock.counts['202']);
  return values;
}

// Forecast one turn using only exits the player knows. Temporary speed and
// hypnosis expire at the end of this turn. No skill or draw is assumed.
function nextGoal(room,s,allowGas=false) {
  if (room.round>=room.rounds || s.shadow) return;
  const speed=s.speed, dist=new Map([[s.location,0]]);
  for (const [at,d] of dist) {
    if (d>=speed) continue;
    const options={rope:s.bag.includes('绳索'), helicopter:!d && at==='202'};
    for(const id of neighbors(at,options)) {
      if (dist.has(id) || (id==='102' && s.hp<=3)) continue;
      dist.set(id,d+1);
    }
  }
  const values=destinationValues(room,s,true), style=styleFor(room,s.seat);
  const priority = id => values[id] - dist.get(id) - (id==='201'?6:0)
    + (style==='aggressive' && id==='B107' && !s.combat?.gun && s.hp>4?10:0)
    + (style==='cautious' && id==='B301' && s.hp<=8?7:0)
    + (id==='B204' && values[id]>1 && style==='cautious'?8:0);
  const choices=Object.keys(values).filter(id=>id!==s.location && dist.has(id) && values[id]>0
    && (allowGas||id==='202'||s.bag.includes('防毒面具')||!s.gas.includes(id)));
  const target=choices.sort((a,b)=>priority(b)-priority(a))[0];
  return target && priority(target)>=10 ? target : undefined;
}

function atRisk(room,id,level) {
  if (id==='202') return false;
  if (id==='B501') return level==='B4' && room.hazards.includes('B5') ||
    level==='B5' && room.hazards.includes('B4');
  return floor(id)===level;
}

// A risk estimate, not the ballots. Use the same public attraction a
// voter would see. Less certainty when many levels are still available.
function forecastGas(room,s,sites) {
  if (s.revived || s.bag.includes('防毒面具')) return {};
  const free=levels.filter(level=>!room.hazards.includes(level));
  const final=room.round>=room.rounds;
  if (s.job==='意见领袖' && (!final || free.length>1)) return {};
  const forecast={};
  let total=0;
  for (const level of free) {
    const traffic=Object.keys(sites).filter(id=>atRisk(room,id,level)).map(id=>sites[id]);
    const score=Math.max(0,...traffic)*.65+traffic.reduce((a,b)=>a+b,0)*.35;
    // Multiple popular rooms on a single floor are correlated destinations,
    // not independent votes. Keep uncertainty about quiet floors as well.
    forecast[level]=final ? 3+score : Math.exp(score/5);
    total+=forecast[level];
  }
  for (const level of free) forecast[level]/=total;
  if (final && free.length>1 && room.game.publicJobSeats &&
      [...room.players.values(),...room.examples].some(p=>s.eligible?.includes(p.seat) &&
        room.game.publicJobSeats.get(p.id)==='意见领袖')) {
    // A dominant voter generally avoids their own floor. Approximate their
    // possible destinations by demand, without reading their move or vote.
    let sum=0;
    for (const level of free) {
      forecast[level]*=1-forecast[level];
      sum+=forecast[level];
    }
    for (const level of free) forecast[level]/=sum;
  }
  return forecast;
}

function voteRisk(room,s,id,forecast) {
  if (s.clearedGas?.includes(id) || id==='202') return 0;
  if (id==='B501') {
    if (room.hazards.includes('B5')) return forecast.B4 || 0;
    if (room.hazards.includes('B4')) return forecast.B5 || 0;
    return 0;
  }
  return forecast[floor(id)] || 0;
}

// Use the same decision for the predicted one-HP recovery and the move.
function selfHypnosis(room,s,target) {
  if (s.job!=='催眠师' || s.hypnotized || (s.used.hypnosis||0)>=4 || s.hp>=10) return;
  const canAmbush=(s.bag.includes('火箭筒') || (s.gas.length && room.round>=3 && s.hp>=6)) &&
    s.eligible.some(n=>n!==s.seat && !room.finished.includes(n) && !s.targeted.includes(n));
  if (canAmbush && s.hp>3) return;
  const path=pathTo(s.location,target,{basic:true});
  if (path?.length<=5 && !path.includes('102')) return path;
}

function publicRivals(room,s) {
  return [...room.players.values(),...room.examples]
    .filter(p=>p.seat!==s.seat && s.eligible.includes(p.seat)).map(p=>p.score || 0);
}

function defending(room,s,scores) {
  if (room.round<room.rounds) return false;
  scores??=publicRivals(room,s);
  return scores.length>0 && s.hp>=Math.max(...scores);
}

// Forecast from public demand, never actual ballots. A mask, revival, or
// a clear we made ourselves lets us safely push for extra damage.
function shouldAmplify(room,s,vulnerable) {
  const free=levels.filter(level=>!room.hazards.includes(level));
  const exposed=level=>atRisk(room,s.location,level) ||
    (s.location==='202' && level==='2F' && s.loot.blocked);
  if (!free.some(level=>!exposed(level))) return false;
  if (!vulnerable || s.clearedGas.includes(s.location) || s.plan.control===s.location ||
      (s.boost && s.hp===1)) return true;
  const expose=free.filter(exposed);
  if (!expose.length) return true;
  const base=gasDamage(room.round);
  const shortage=room.round>1 && (s.location!=='B204'||s.loot.blocked)
    ? Number(!s.bag.includes('水'))+Number(!s.bag.includes('粮食')) : 0;
  const margin=s.hp-shortage-base;
  if (!s.boost && s.hp>base && margin<=2) return false;
  if (s.hp<=base+Number(s.boost)) return true;
  const forecast=forecastGas(room,s,pressure(room,s));
  const risk=expose.reduce((sum,level)=>sum+(forecast[level]||0),0);
  const style=styleFor(room,s.seat);
  return risk < (style==='aggressive' ? .7 : style==='cautious' ? .25 : .5);
}

function vote(room,s,goal) {
  const free=levels.filter(level=>!room.hazards.includes(level));
  if (!free.length) return;
  const safe=free.filter(level=>level!==floor(s.location) && !(s.location==='B501' && level==='B4'));
  if (!safe.length) return free.find(x=>!atRisk(room,s.location,x))||free[0];
  const sites=pressure(room,s);
  const costs=futureCosts(room,s,goal);
  // Shadows are immune. Only a public death suggests loot that might
  // attract a living visitor to the morgue. Never inspect the actual pile.
  if (!sites.B701 && !depleted(room,s.seat,'B701') && room.history?.some(h=>h.report?.[7]?.includes('成为暗影'))) {
    sites.B701=4;
  }
  // The same public evidence makes overlapping votes likely without sharing
  // private ballots. Target the most attractive room, not the largest floor.
  const score = level => {
    let best=0, extra=0, cost=0;
    for (const [id,value] of costs) if (atRisk(room,id,level)) cost=Math.max(cost,value);
    for (const [id,value] of Object.entries(sites)) {
      if (!atRisk(room,id,level)) continue;
      const demand=id===s.plan.blockedRoom ? 0 : value;
      best=Math.max(best,demand);
      extra+=demand;
    }
    // Only actions the voter took itself can add targeting evidence.
    if (atRisk(room,s.plan.rocket,level)) best+=6;
    if (s.plan.hypnosisTarget && s.plan.hypnosisTarget.to!==s.seat && atRisk(room,s.plan.hypnosisTarget.room,level)) best+=20;
    return best+(extra-best)*0.35-cost;
  };
  return safe.map(level=>({level,points:score(level)})).sort((a,b)=>b.points-a.points)[0].level;
}

module.exports={pressure,chooseSite,destinationValues,nextGoal,vote,forecastGas,voteRisk,shouldAmplify,
  publicRivals,defending,selfHypnosis};
