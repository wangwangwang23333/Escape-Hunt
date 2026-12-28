'use strict';

const {randomInt}=require('node:crypto');
const {neighbors,pathTo,floor}=require('../public/routes.mjs');
const {styleFor}=require('./bot-style.cjs');
const {swapTargets}=require('./bot-bag.cjs');
const {destinationValues,pressure,forecastGas}=require('./bot-plan.cjs');
const {depleted}=require('./bot-memory.cjs');
const meal=require('./bot-meal.cjs');
const {surgeryRisk,shadowRisk}=require('./bot-combat.cjs');
const {gasDamage}=require('./settle.cjs');

// One breadth-first pass yields all routes within this seat's real budget.
// Prefer a longer laser-free route whenever it still fits.
function routes(s,avoidLaser) {
  const paths = new Map([[s.location,[]]]);
  for (const [from,path] of paths) {
    if (path.length >= s.maxSteps) continue;
    const options = path.length ? {...s.travel,helicopter:false} : s.travel;
    for (const next of neighbors(from,options)) {
      if ((avoidLaser && next==='102') || paths.has(next)) continue;
      paths.set(next,[...path,next]);
    }
  }
  paths.delete(s.location);
  return paths;
}

// Estimate the net cost after a likely supply pickup. This is only a forecast:
// the real draw, surgery, combat and secret clears are still resolved normally.
function canHeal(s,target,path) {
  return s.bag.includes('药片') || s.plan.hypno || (s.job==='催眠师' &&
    !s.hypnotized && (s.used.hypnosis||0)<4 && !path.includes('102') &&
    pathTo(s.location,target,{basic:true})?.length<=5);
}
function exposure(room,s,target,path,food=meal.shortages(room,s,target),rescue=canHeal(s,target,path)) {
  const gas=meal.knownGas(room,s,target);
  const shortage=food[1]+2*food[2];
  const laser=Number(path.includes('102'));
  const amount=laser+gas+shortage;
  return {laser,gas,shortage,loss:s.boost?Math.min(s.hp-1,amount):amount,
    fatal:amount>=s.hp && !rescue && !s.boost};
}

// Compare where the route leaves us next turn. A one-step move toward the
// pharmacy may be better than wandering between rooms with no useful exits.
// No x-ray of stocks or the next draw: the forecast uses public connections.
function onward(room,s,target,after) {
  if (room.round>=room.rounds) return 0;
  const travel={rope:s.bag.includes('绳索'),helicopter:target==='202'};
  const paths=routes({location:target,travel,maxSteps:s.speed+Number(target==='201')},s.hp<=3);
  let best=0, supplies=0;
  for (const [id,path] of paths) {
    if (!after[id]) continue;
    if (id!=='202' && s.gas.includes(id) && !s.bag.includes('防毒面具') && id!=='B101') continue;
    // A second exit lets us change plans if one source is gassed.
    // Prefer a staging room with a real route to tomorrow's missing supply.
    if (after[id]>=13 && meal.sites.has(id) && (id!=='202'||room.round===2)) {
      supplies+=id==='B501'||id==='B204'?1.25:1;
    }
    const gain=after[id]-path.length-Number(path.includes('102'))*6;
    best=Math.max(best,gain);
  }
  return best+Math.min(supplies,2)*2;
}

function selectPath(room,s) {
  if (s.forced) return pathTo(s.location,s.forced,{basic:true});
  const paths=routes(s,false);
  if (!s.shadow && paths.has('102')) {
    for (const [target,path] of routes(s,true)) paths.set(target,path);
  }
  const crowd=pressure(room,s);
  if (s.shadow) {
    // A shadow wants company, not loot. Avoid gas only because living
    // players are less likely to visit, even at previously emptied sites.
    const value=([id,path])=>(crowd[id]||0)*2-path.length-(s.gas.includes(id)&&id!=='202'?10:0);
    return [...paths].sort((a,b)=>value(b)-value(a))[0][1];
  }
  const desired=destinationValues(room,s);
  const next=destinationValues(room,{...s,location:''},true);
  const nextAfterMeal=destinationValues(room,{...s,location:'B204'},true);
  const prior=room.game.botGoals?.[s.seat];
  const danger=forecastGas(room,s,crowd);
  const style=styleFor(room,s.seat);
  const armed=s.combat?.gun, strength=s.combat?.strength??s.power;
  const others=[...room.players.values(),...room.examples].filter(p=>p.seat!==s.seat && s.eligible.includes(p.seat));
  const bestRival=Math.max(0,...others.map(p=>p.score||0));
  const final=room.round>=room.rounds;
  const defend=final && others.length>0 && s.hp>bestRival;
  const chase=style==='aggressive' && s.hp>4 && !defend;
  const careful=style==='cautious'||s.hp<=4||defend;
  const missing=meal.missing(s);
  const hungry=meal.due(room,s) && missing.length>0 && !(s.boost && s.hp===1);
  if (!hungry) desired.B204=1;
  const strong=armed && strength>=Math.min(9,5+room.round);
  const unarmed=!armed && strength<4+Math.floor(room.round/2);
  const rivals=Math.min(1,others.length/5);
  // Early seats have better odds of drawing before a pile runs out.
  const late=room.finished.length/room.order.length;
  const hasDeaths=room.history?.some(r=>r.report?.[7]?.includes('成为暗影')) || s.eligible.length<room.order.length;
  const potential=([id,path])=>{
    const food=meal.shortages(room,s,id);
    const rescue=canHeal(s,id,path);
    const risk=exposure(room,s,id,path,food,rescue);
    // B202 evaluates actual group sizes below. Do not also reward or
    // penalize its popularity, even for aggressive bots and the carrier.
    const surgery=id==='B202';
    const activity=surgery?0:crowd[id]||0;
    const exposureToVote=s.clearedGas?.includes(id) || id==='202' ? 0 : id==='B501' ? (room.hazards.includes('B5')?danger.B4:room.hazards.includes('B4')?danger.B5:0)
      :danger[floor(id)];
    const fresh=!depleted(room,s.seat,id);
    let points=(desired[id]||0)-path.length+randomInt(4);
    // Look past this turn, particularly if there is no useful immediate
    // destination. Reassess the previous goal after combat and trades.
    points+=onward(room,s,id,id==='B204'?nextAfterMeal:next)*.45;
    if (prior?.round===room.round && id===prior.target && desired[id]>=10 &&
        (s.hp>3||id==='B301') && !risk.gas) points+=5;
    const feeding=hungry && meal.sites.has(id) && id!==s.plan.blockedRoom;
    if (exposureToVote && !s.boost && !feeding && !surgery) points-=exposureToVote*gasDamage(room.round)*(careful?7:chase?3:5);
    if (chase) {
      points+=activity*.7;
      if (id==='B107' && !armed && fresh) points+=29;
    }
    if (id==='B301' && s.hp<9 && fresh && careful) points+=8;
    if (id==='B601' && s.job==='饮品师' && !s.bag.includes('果汁') && fresh && s.hp<7) points+=6;
    if (id==='B301' && !s.boost && !armed && s.hp>6) points-=rivals*4;
    if (id==='B107' && fresh && !armed && !late) points+=5;
    if (id==='202' && room.round===1 && late<.35) points+=9;
    if (id==='202' && (s.hp<=4 || final || hungry && room.round===3)) points+=5;
    if (id==='201' && !final && s.hp>=7 && !risk.gas) points+=5;
    if (!feeding && fresh && ((id==='101'&&!s.bag.includes('水')) || (id==='B505'&&!s.bag.includes('粮食')))) points+=14;
    if (room.round===1 && id==='B501') points+=8;
    if (id==='B503') {
      const openingGifts=room.round===1 && fresh && swapTargets(room,s).length;
      points+=openingGifts?20:room.round>2?-8:-5;
    }
    if (!feeding && id==='B501' && !strong) points-=rivals*(s.hp<=5?9:5);
    if (id==='B701' && !hasDeaths) points-=9;
    if (strong || (s.job==='病毒携带者' && room.round>=2)) points+=activity*.4;
    if (!feeding && !surgery && others.length) {
      if (careful && !strong) points-=activity*.45;
      if (unarmed && id!=='B107' && !s.boost) points-=activity*rivals*.32;
      if (defend && !strong) points-=activity*.8;
    }
    // A late seat has no guarantee that a contested limited resource remains.
    // Room effects (e.g. the dining hall) are not depleted by earlier visitors.
    if (['B107','B206','B301','202'].includes(id) && room.order.length>1) {
      points-=late*(id==='202'?7:5);
    }
    if (id==='B304') {
      if (final) points+=Math.min(10,s.speed+Math.max(0,s.load-s.weight));
      else {
        if (s.power<=2 && s.speed>=4 && s.weight<s.load) points+=8;
        if (!risk.fatal && !risk.gas && !armed && s.power<=3 &&
            (s.weight<=2 || s.bag.includes('次元口袋'))) points++;
      }
    }
    if (id==='B206' && final && s.hp>=10 && s.bag.includes('金条')) points-=10;
    if (id==='B101' && room.round>1 && !room.hazards.includes('B1') && s.job!=='意见领袖') points+=4;
    // Lethal exposure gets a separate penalty. An unprotected survivor
    // with no safe choice should still try to find treatment.
    const hpValue=hungry ? (careful?13:chase?8:11) : (careful?9:chase?5:7);
    if (!risk.gas || id==='202') points-=hpValue*shadowRisk(room,s,activity);
    if (hungry && !feeding && id!=='B301') points-=5;
    if (feeding && !armed && !s.boost && s.hp<=6) points-=5*rivals;
    if (surgery) {
      const result=surgeryRisk(room,s,risk,exposureToVote||0,rescue);
      points-=hpValue*result.loss+65*result.death;
      risk.fatal=result.death>.65;
    } else if (feeding) {
      const result=meal.mealRisk(room,s,food,activity,risk.gas+risk.laser,exposureToVote||0,rescue);
      // The existing attraction score includes the meal. Replace it with
      // the expected HP saved plus the value of spare cards or other loot.
      const gain=missing.length-risk.shortage;
      if (id==='B204') points+=(careful?24:20)+(missing.length===2?5:0)-desired[id];
      if (id==='101'||id==='B505') points+=(gain ? (final?14:24)+7*gain : 0)-desired[id];
      if (id==='B501' && fresh) points-=gain?4:10;
      points-=hpValue*result.loss+45*result.death;
      // If one missed payment is survivable, a likely gunfight that
      // costs more than the meal is a bad bargain. Other sites can
      // still be worth the risk for future reserves or medicine.
      if (id==='B204' && missing.length===1 && result.loss>1 && s.hp>1) {
        points-=Math.min(32,(result.loss-1)*hpValue*2);
      }
      risk.fatal=result.death>.65;
    } else {
      points-=risk.loss*hpValue;
      if (risk.fatal) points-=id==='B301' && fresh ? 20 : 65;
    }
    if (risk.gas && !(s.boost && s.hp===1)) points-=feeding?12:chase?13:22;
    if (risk.laser) points-=s.hp<=2?45:careful?12:3;
    return {path,points,risk};
  };
  const options=Array.from(paths,potential).sort((a,b)=>b.points-a.points);
  const best=options[0];
  if (others.length<3 || s.hp<=2) return best.path;
  // When several destinations are similarly useful, a whole table always
  // choosing the same one creates avoidable fights. Vary close calls only.
  const close=options.filter(o=>o.points>=best.points-12 && (best.risk.fatal||!o.risk.fatal)
    && o.risk.gas<=best.risk.gas && o.risk.laser<=best.risk.laser);
  if (close.length===1) return best.path;
  const weights=close.map(o=>Math.exp((o.points-best.points)/6));
  let pick=randomInt(10000)/10000*weights.reduce((a,b)=>a+b,0);
  return (close.find((_,i)=>(pick-=weights[i])<0)||best).path;
}

module.exports={selectPath,exposure};
