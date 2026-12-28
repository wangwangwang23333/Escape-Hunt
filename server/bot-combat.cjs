'use strict';

const {distance}=require('../public/routes.mjs');
const {gasDamage}=require('./settle.cjs');

// Model four possible builds in ascending strength without reading hands.
// In a melee only the strongest rival matters. P(max <= x) = P(rival <= x)^n.
function fightLosses(room,s,n) {
  const armed=Math.min(.5,.14+.055*room.round);
  const threats=[[3,false,(1-armed)*.55],[5,false,(1-armed)*.45],
    [6,true,armed*.65],[9,true,armed*.35]];
  const {strength,gun}=s.combat;
  let cumulative=0, previous=0;
  return threats.map(([power,weapon,p],index)=>{
    cumulative+=p;
    const upto=index===threats.length-1 ? 1 : cumulative**n;
    const probability=upto-previous;
    previous=upto;
    const damage=power<=strength?0:weapon&&!gun?power:power-strength;
    return [damage,probability];
  });
}

// Rates include the chance a seat can reach B202. A public fight nearby
// suggests traffic, never which player was there. Only the public poison
// marker affects other people's odds, even if we cleared the room ourselves.
function surgeryTraffic(room,s,next=false) {
  const last=room.history?.at(-1);
  const combat=!next && last?.round===room.round-1 ? last.report?.[1]||'' : '';
  const nearby=[...combat.matchAll(/\b(B?\d{3}) (?:战斗|乱斗)/g)]
    .some(([,id])=>id!=='B202' && distance(id,'B202')<=2);
  const traffic=room.hazards.includes('B2') ? .25 : combat.includes('B202 ') ? .6 : nearby ? 1.35 : 1;
  const jobs=room.game.publicJobSeats;
  const counts=[1], infected=[0];
  for (const {id,seat,score} of [...room.players.values(),...room.examples]) {
    if (seat===s.seat || !(score>0) || (s.eligible && !s.eligible.includes(seat))) continue;
    // Heuristics, not measured frequencies. Low HP increases demand,
    // but a distant player may be unable to reach the surgery at all.
    const demand=score<=2 ? .30 : score<=4 ? .24 : score<=6 ? .17 : score<=8 ? .065 : .02;
    const chance=traffic*demand;
    const carrier=jobs?.get(id)==='病毒携带者';
    // Convolve independent arrival estimates. infected[n] is the joint
    // probability of n visitors AND a publicly identified virus carrier.
    for (let n=counts.length;n>=0;n--) {
      infected[n]=(infected[n]||0)*(1-chance)+((carrier?counts:infected)[n-1]||0)*chance;
      counts[n]=(counts[n]||0)*(1-chance)+(counts[n-1]||0)*chance;
    }
  }
  // A published pool reveals the job, not its owner. Include shadow seats
  // among the possible owners rather than assuming the carrier survived.
  const pool=room.game.publicJobs;
  if (!jobs && s.job!=='病毒携带者' && pool?.includes('病毒携带者') && pool.length>1) {
    for (let n=1;n<counts.length;n++) infected[n]=counts[n]*Math.min(1,n/(pool.length-1));
  }
  return {counts,infected,solo:counts[0],pair:counts[1]||0,melee:counts.slice(2).reduce((a,b)=>a+b,0)};
}

// Forecast in settlement order. In B202 the missing ration count is fixed.
// A negative loss is a net gain. A pill or hypnosis can still save a player
// at zero; gold cannot. Do not consult the server's hidden room closures.
function surgeryRisk(room,s,risk,vote=0,rescue=false,outcome) {
  const {counts,infected}=surgeryTraffic(room,s);
  const floor=s.boost?1:0;
  const arrival=Math.max(floor,s.hp-risk.laser);
  const gas=gasDamage(room.round);
  let loss=0, death=0;
  for (let n=0;n<counts.length;n++) {
    const surgery=n===1 && s.plan.blockedRoom!=='B202';
    const hp=surgery?Math.min(10,arrival+4):arrival;
    const fights=n && !surgery ? fightLosses(room,s,n) : [[0,1]];
    const infection=room.round>=2?infected[n]:0;
    for (const [damage,p] of fights) {
      for (const [extra,weight] of [[0,counts[n]-infection],[n,infection]]) {
        if (!weight) continue;
        const left=hp-damage-extra-risk.gas-risk.shortage;
        const safe=Math.max(floor,left), hit=Math.max(floor,left-gas);
        if (outcome && p) {
          if (vote<1) outcome(safe,p*weight*(1-vote));
          if (vote>0) outcome(hit,p*weight*vote);
        }
        loss+=p*weight*(s.hp-((1-vote)*safe+vote*hit));
        if (!rescue) death+=p*weight*(safe===0?1:hit===0?vote:0);
      }
    }
  }
  return {loss,death};
}

// Shadows converge on busy supply rooms. Only use public shadow counts
// and estimated traffic. Never budget a heal from a possible drain elsewhere.
function shadowRisk(room,s,activity) {
  if (!activity || s.job==='暗影使者' || (s.boost && s.hp===1)) return 0;
  const shadows=room.order.length-s.eligible.length;
  if (shadows<=0) return 0;
  return Math.min(s.hp-Number(!!s.boost),shadows*Math.min(.24,activity/100));
}

module.exports={fightLosses,surgeryTraffic,surgeryRisk,shadowRisk};
