'use strict';

const {randomInt}=require('node:crypto');
const {styleFor}=require('./bot-style.cjs');
const meal=require('./bot-meal.cjs');
const {defending}=require('./bot-plan.cjs');

// A new shadow starts at B701. Only that transition is public, and the
// inference expires as soon as the shadow takes its first turn.
function freshShadows(room,s) {
  const last=room.history?.at(-1);
  if (last?.round!==room.round-1 || !last.hpSteps?.[6] || !last.hpSteps[7]) return [];
  const alive=new Set(last.hpSteps[6].filter(p=>!p.shadow).map(p=>p.seat));
  return last.hpSteps[7].filter(p=>p.shadow && alive.has(p.seat) && p.seat!==s.seat &&
    room.order.includes(p.seat) && !s.eligible.includes(p.seat) &&
    !room.finished.includes(p.seat) && !s.targeted.includes(p.seat)).map(p=>p.seat);
}

function canPursue(room,s) {
  const {strength,gun}=s.combat;
  const cautious=styleFor(room,s.seat)==='cautious';
  return s.hp>=(cautious?6:4) && strength>=(gun ? (cautious?8:7) : 9);
}

// A public list of jobs alone never tells us who holds a weapon.
function chaseable(room,player) {
  const job=room.game.publicJobSeats?.get(player.id);
  return !['雇佣兵','驯兽师','病毒携带者'].includes(job);
}

function trackTarget(room,s,goal,roll=randomInt) {
  if (s.revived || s.forced || s.shadow || s.plan.moved || (s.used.track||0)>=3) return;
  const missing=meal.missing(s).length;
  const resupply=meal.due(room,s) && missing && meal.sites.has(goal);
  const danger=meal.knownGas(room,s,goal);
  // Tracking replaces the planned route with somebody else's unknown room.
  if (defending(room,s) && (s.boost || s.bag.includes('药片') ||
      s.hp>danger+meal.shortages(room,s,goal).reduce((sum,p,n)=>sum+n*p,0))) return;
  // Don't spend a use getting to the same destination or give up a safe
  // meal or urgent medicine just to gamble on a corpse's unknown cards.
  if (goal==='B701' || (!danger && ((goal==='B301' && s.hp<7) ||
      (resupply && goal!=='B501' && (s.hp<=6 || goal==='B204'))))) return;
  if ((!resupply || goal==='B501') && (s.weight<s.load || s.bag.includes('次元口袋')) &&
      (!s.combat.gun || missing || s.hp<=4) &&
      (!meal.knownGas(room,s,'B701') || (s.boost && s.hp===1))) {
    const shadows=freshShadows(room,s);
    if (shadows.length) return shadows[roll(shadows.length)];
  }

  const escape=danger>=s.hp && !s.boost && !s.bag.includes('药片');
  if (!escape && (!canPursue(room,s) || (resupply && s.hp<=6))) return;
  const rivals=[...room.players.values(),...room.examples].filter(p=>p.seat!==s.seat &&
    room.finished.includes(p.seat) && s.eligible.includes(p.seat) &&
    !s.targeted.includes(p.seat) && chaseable(room,p));
  if (!rivals.length) return;
  const best=Math.max(...rivals.map(p=>p.score??0));
  const close=rivals.filter(p=>(p.score??0)>=best-1);
  return close[roll(close.length)].seat;
}

module.exports={trackTarget,canPursue,chaseable};
