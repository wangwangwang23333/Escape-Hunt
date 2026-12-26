'use strict';

const {pathTo}=require('../public/routes.mjs');
const {pressure,forecastGas}=require('./bot-plan.cjs');
const {depleted}=require('./bot-memory.cjs');
const {gasDamage}=require('./settle.cjs');
const {keep,cheapestSlot}=require('./bot-bag.cjs');
const stock=require('./stock.cjs');

const rations=['水','粮食'];
const missing=s=>rations.filter(x=>!s.bag.includes(x));
const due=(room,s)=>room.round>1 && !s.revived && !s.shadow;
const sites=new Set(['B204','101','B505','B501','202']);

// Use only the printed opening mix. Seeing an empty pile is handled by the
// caller. The draw order and the remaining cards are private until arrival.
function warehouseOdds(room,s) {
  const deck=stock.STOCK.B501, draws=stock.LIMIT.B501;
  const rich=s.job==='富豪'||room.game.publicJobs?.includes('富豪');
  const total=Object.values(deck).reduce((sum,n)=>sum+n,0)-Number(!!rich);
  function none(n) {
    let p=1;
    for (let i=0;i<draws;i++) p*=(total-n-i)/(total-i);
    return p;
  }
  const blank=none(deck.水+deck.粮食);
  const oneKind=none(deck.水)-blank;
  return {oneKind,both:1-blank-2*oneKind};
}

// A full bag can still fit a meal if it is worth dropping something.
// Simulate freeing real slots, including bundled cards and job exemptions.
// Never grant credit for replacing one missing ration with another.
function capacity(room,s,need,bundle=false) {
  if (s.bag.includes('次元口袋')) return need.length;
  let slots=Math.max(0,s.load-s.weight);
  const limit=bundle?1:need.length;
  if (slots<limit) {
    const copy={...s,bag:[...s.bag],bundle:structuredClone(s.bundle)};
    const value=need.reduce((n,item)=>n+keep(room,copy,item,true),0)/(bundle?1:need.length);
    while (slots<limit) {
      const choice=cheapestSlot(room,copy);
      if (!choice || choice.cost>=value || choice.discard.some(x=>rations.includes(x) &&
          copy.bag.filter(item=>item===x).length===1)) break;
      for (const item of choice.discard) stock.remove(copy,item);
      slots++;
    }
  }
  return bundle && slots ? need.length : Math.min(slots,need.length);
}

// Probability of owing zero, one or two cards after visiting this site.
// A forecast of a draw must not turn a chance to survive into a guarantee.
function shortages(room,s,id) {
  const need=missing(s), n=need.length;
  if (!due(room,s) || !n || id==='B204' && s.plan.blockedRoom!==id) return [1,0,0];
  const probs=[0,0,0];
  probs[n]=1;
  if (!sites.has(id) || s.plan.blockedRoom===id || depleted(room,s.seat,id)) return probs;
  const air=id==='202';
  if (air && room.round!==3 || id==='101' && !need.includes('水') ||
      id==='B505' && !need.includes('粮食')) return probs;
  const slots=capacity(room,s,need,air);
  if (!slots) return probs;
  const late=room.finished.length/Math.max(1,room.order.length);
  const supply=(amount,p)=>{probs[n]-=p; probs[n-Math.min(slots,amount)]+=p;};
  if (air) supply(n,Math.pow(0.80,room.finished.length));
  else if (id==='B501') {
    const {both,oneKind}=warehouseOdds(room,s);
    supply(1,n*oneKind);
    supply(n,both);
  } else if (id==='101'||id==='B505') {
    // A single-resource pile starts pure. Later visits can find it empty
    // or polluted by discards, especially after other seats have acted.
    supply(1,1-Math.min(.5,(room.round-2)*.08+late*.20));
  }
  return probs;
}

// Four illustrative opponents, independent of actual hands. Use the
// actual tie and gun suppression rules. The chance of meeting one or more
// rivals grows with public demand, capped for a late game with few survivors.
function clash(room,s,demand) {
  const opponents=Math.max(0,s.eligible.length-1);
  const chance=1-Math.pow(1-Math.min(.24,demand/125),opponents);
  const strength=s.combat.strength;
  const armed=Math.min(.5,.14+.055*room.round);
  const threats=[[3,false,(1-armed)*.55],[5,false,(1-armed)*.45],
    [6,true,armed*.65],[9,true,armed*.35]];
  const losses=[[0,1-chance]];
  for (const [power,gun,prob] of threats) {
    const damage=power<=strength?0:gun&&!s.combat.gun?power:power-strength;
    losses.push([damage,prob*chance]);
  }
  return losses;
}

// Value all alternatives in HP, including simply accepting this turn's
// shortfall. A pill can rescue at zero, a gold bar cannot. Keep fractional
// risk for blind draws, as average damage alone hides lethal outcomes.
function mealRisk(room,s,food,demand,base=0,vote=0,rescue=false) {
  const fights=clash(room,s,demand);
  const floor=s.boost?1:0, cap=Math.max(0,s.hp-floor);
  const protectedLife=s.boost || rescue || s.bag.includes('药片') || s.plan.hypno;
  let loss=0,death=0;
  for (let i=0;i<food.length;i++) if (food[i]) {
    for (const [damage,p] of fights) {
      const total=base+i+damage;
      const hit=total+gasDamage(room.round);
      const probability=p*food[i];
      loss+=probability*((1-vote)*Math.min(cap,total)+vote*Math.min(cap,hit));
      if (!protectedLife) death+=probability*(total>=s.hp?1:hit>=s.hp?vote:0);
    }
  }
  return {loss,death};
}

function knownGas(room,s,target) {
  if (!s.gas.includes(target) || target==='202' || target==='B101' || s.revived ||
      s.bag.includes('防毒面具') || (s.job==='黑客' && !s.used.remote)) return 0;
  return Math.max(0,gasDamage(room.round)-(s.job==='化学家'?2:0));
}

function safeDining(room,s) {
  if (!due(room,s) || !missing(s).length || s.forced || s.plan.blockedRoom==='B204') return false;
  const path=pathTo(s.location,'B204',s.travel);
  if (!path?.length || path.length>s.maxSteps) return false;
  const demand=pressure(room,s);
  const vote=s.clearedGas?.includes('B204')?0:forecastGas(room,s,demand).B2||0;
  const base=knownGas(room,s,'B204')+Number(path.includes('102'));
  const risk=mealRisk(room,s,shortages(room,s,'B204'),demand.B204,base,vote);
  return risk.death<.08 && risk.loss<missing(s).length*.75;
}

module.exports={missing,due,sites,shortages,mealRisk,safeDining,knownGas};
