'use strict';

const {randomInt}=require('node:crypto');
const {depleted}=require('./bot-memory.cjs');
const {publicRivals,defending,voteRisk,selfHypnosis}=require('./bot-plan.cjs');
const {styleFor}=require('./bot-style.cjs');
const {shadowRisk,surgeryRisk}=require('./bot-combat.cjs');
const {cheapestSlot}=require('./bot-bag.cjs');
const meal=require('./bot-meal.cjs');

const held=(s,item)=>s.bag.filter(x=>x===item).length;

// Estimate ranks from public HP under a two-card shortfall, a one-card
// shortfall, no change or a small gain. Permanent power breaks HP ties.
function placement(scores,hp,power) {
  const tie=power>5 ? .7 : power<4 ? .3 : .5;
  let ahead=0,first=1;
  for (const score of scores) {
    const beats=change=>{
      const rival=Math.min(10,score+change);
      return hp===rival ? tie : Number(hp>rival);
    };
    const chance=.2*beats(-2)+.4*beats(-1)+.3*beats(0)+.1*beats(1);
    ahead+=chance;
    first*=chance;
  }
  return {ahead,first};
}

// Estimate only immediately useful pickups. The actual pile, airdrop,
// other players' moves and the result of the vote are all unknown.
function pickup(room,s,id,late,slots) {
  if (!slots || s.plan.blockedRoom===id) return;
  const count=s.loot?.lastStock?.counts[id];
  const chance=1-.55*late;
  if (id==='B301') {
    // Opening mix: three pills and three injections. An injection drawn
    // today cannot protect this turn. Discount a late or thin pile.
    return {heal:2,chance:chance*(slots>=2 && count!==1 ? .8 : .5)};
  }
  if (id==='202' && room.round===6) return {heal:2,chance:.82*chance};
  if (id==='B206') return {gold:Math.min(slots,count??2,2),chance:.65*chance};
  if (id==='B501') return {heal:2,chance:.22*chance};
  if (id==='B701' && room.history?.some(h=>h.report?.[7]?.includes('成为暗影')))
    return {heal:2,chance:.15*chance};
}

function finalPath(room,s,paths,crowd,danger,roll=randomInt) {
  const scores=publicRivals(room,s),leader=defending(room,s,scores);
  const rivalBest=Math.max(0,...scores);
  const careful=leader || styleFor(room,s.seat)==='cautious';
  const late=room.finished.length/room.order.length;
  const gold=held(s,'金条'),pills=held(s,'药片');
  const pocket=s.bag.includes('次元口袋');
  const space=pocket ? 3 : Math.max(0,s.load-s.weight);
  const slot=space ? null : cheapestSlot(room,s);
  const slots=space || Number(!!slot && slot.cost<10 &&
    !slot.discard.some(item=>['水','粮食','金条','药片'].includes(item)));
  const need=meal.due(room,s) ? meal.missing(s).length : 0;
  const options=[],ranks=new Map();
  for (const [id,path] of paths) {
    const food=meal.shortages(room,s,id);
    const gas=meal.knownGas(room,s,id),laser=Number(path.includes('102'));
    const vote=voteRisk(room,s,id,danger);
    const surgery=id==='B202';
    const activity=crowd[id]||0;
    const shadow=shadowRisk(room,s,activity);
    const empty=depleted(room,s.seat,id);
    const loot=empty ? null : pickup(room,s,id,late,slots);
    const selfHeal=s.plan.hypno || selfHypnosis(room,s,id);
    const heal=2*pills+Number(!!selfHeal);
    const extraPower=s.plan.blockedRoom===id ? 0 : id==='201' ? 1 :
      id==='B304' ? Math.max(0,s.speed-1)+(pocket?s.load:space) : 0;
    const power=s.power+extraPower;
    const fighter=extraPower ? {...s,combat:{...s.combat,strength:s.combat.strength+extraPower}} : s;
    let points=0,death=0,retain=0;
    function score(hp,p,bonus) {
      if (!p) return;
      const saved=hp+heal+(bonus?.heal||0);
      if (!saved) {death+=p;return;}
      const end=Math.min(10,saved+gold+(bonus?.gold||0));
      const key=power*11+end;
      if (!ranks.has(key)) ranks.set(key,placement(scores,end,power));
      const {ahead,first}=ranks.get(key);
      retain+=p*first;
      // A leader should not trade a secure finish for surplus HP.
      const value=leader ? Math.min(end,rivalBest+1)+4*first : end;
      points+=p*(value+ahead+(careful?2.5:1.5));
    }
    function resolve(hp,p,unpaid) {
      const hit=Math.floor(shadow),fraction=shadow-hit;
      // A ration and a pill from the warehouse cannot occupy the same slot.
      const chance=id==='B501' && need-unpaid>=slots ? 0 : loot?.chance||0;
      const after=(loss,weight)=>{
        const left=Math.max(Number(!!s.boost),hp-loss);
        if (chance) score(left,weight*chance,loot);
        score(left,weight*(1-chance));
      };
      after(hit,p*(1-fraction));
      if (fraction) after(hit+1,p*fraction);
    }
    if (surgery) {
      surgeryRisk(room,s,{laser,gas,shortage:food[1]+2*food[2]},vote,!!heal,resolve);
    } else {
      meal.mealRisk(room,fighter,food,activity,gas+laser,vote,!!heal,resolve);
    }
    // A familiar empty pile can still be the safest shelter or a legal
    // transit point. It earns no loot bonus and does not become less busy.
    if (empty) points-=.35;
    points-=.02*path.length;
    options.push({path,points,death,retain,empty});
  }
  options.sort((a,b)=>b.points-a.points);
  const best=options[0];
  const close=options.filter(o=>o.points>=best.points-(careful ? .22 : .42) &&
    o.death<=best.death+(careful ? .025 : .06) &&
    (!leader || o.retain>=best.retain-.05) && (!o.empty || best.empty));
  return close.length>1 ? close[roll(close.length)].path : best.path;
}

module.exports={finalPath};
