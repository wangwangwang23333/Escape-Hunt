'use strict';

const {neighbors}=require('../public/routes.mjs');
const {gasDamage,botItems}=require('./settle.cjs');
const {surgeryTraffic}=require('./bot-combat.cjs');
const {depleted}=require('./bot-memory.cjs');
const {styleFor}=require('./bot-style.cjs');

const count=(bag,item)=>bag.filter(x=>x===item).length;
// A third-turn destination is only a fallback, e.g. the sole
// pharmacy on the opposite wing. Do not extrapolate a fixed route.
const horizon=[1,.75,.25];

// Project only costs this seat can see. In particular, a vote must not
// consult the shared detox map, upcoming attacks or another player's hand.
function afterTurn(room,s) {
  const bag=[...s.bag];
  const gift=bag.indexOf(s.plan.gift?.item);
  if (gift>=0) bag.splice(gift,1);
  const floor=s.boost?1:0;
  const open=!s.loot?.blocked && s.plan.blockedRoom!==s.location;
  const immune=s.revived || bag.includes('防毒面具') || (s.location==='202' && open);
  const gas=!immune && s.gas?.includes(s.location)
    ? Math.max(0,gasDamage(room.round)-(s.plan.chem===s.location?2:0)) : 0;
  const due=room.round>1 && !s.revived && !(s.location==='B204' && open);
  const missing=due?Number(!bag.includes('水'))+Number(!bag.includes('粮食')):0;
  const hp=Math.max(floor,s.hp-gas-missing);
  if (due && !(room.game.interactive && hp===floor)) {
    for (const item of ['水','粮食']) {
      const i=bag.indexOf(item);
      if (i>=0) bag.splice(i,1);
    }
  }
  // Reuse the bot's item policy with the projected post-vote hazard count.
  // Neither prediction consumes an item or commits a choice.
  const items=s.plan.items??botItems(room,{...s,hp,bag},room.hazards.length+1);
  const healed=Math.min(10,hp+Number(!!s.plan.hypno)+2*Math.min(items.pills||0,count(bag,'药片')));
  let survival=healed?1:0;
  if (!healed && s.location==='B202' && open && Math.min(10,s.hp+4)>gas+missing) {
    survival=surgeryTraffic(room,s).pair;
  }
  if (!healed && items.juice) {
    const rescue=s.job==='饮品师'?1/3:1/6;
    survival=1-(1-survival)*(1-rescue)**items.juice;
  }
  return {bag,hp:healed,survival,boost:!!(s.nextBoost || (items.adrenaline && bag.includes('肾上腺素')))};
}

// Union of possible endpoints from each previous endpoint. Poison costs
// HP only at the destination. A stop at the helipad unlocks a later flight.
function endpoints(start,speed,rope,low) {
  const result=new Set();
  for (const origin of start) {
    const dist=new Map([[origin,0]]);
    for (const [from,d] of dist) {
      if (d>=speed) continue;
      for (const id of neighbors(from,{rope,helicopter:!d && from==='202'})) {
        if (dist.has(id) || (low && id==='102')) continue;
        dist.set(id,d+1);
        result.add(id);
      }
    }
  }
  return result;
}

// The cost of losing a future destination. We can only stop in one room
// per turn, so keep the strongest reason to preserve each room and floor.
function futureCosts(room,s,goal) {
  const remaining=room.rounds-room.round;
  const costs=new Map();
  if (remaining<1) return costs;
  const {bag,hp,survival,boost}=afterTurn(room,s);
  if (!survival || bag.includes('防毒面具')) return costs;
  const style=styleFor(room,s.seat);
  const weight=style==='cautious' ? 1.2 : style==='aggressive' ? .85 : 1;
  const rope=bag.includes('绳索');
  const pair=surgeryTraffic(room,s,true).pair;
  const relics=room.history?.some(h=>h.report?.[7]?.includes('成为暗影'));
  let starts=new Set([s.location]);
  for (let turn=1;turn<=Math.min(horizon.length,remaining);turn++) {
    const protectedTurn=turn===1 && boost;
    starts=endpoints(starts,protectedTurn?10:s.speed,rope,hp<=3 && !protectedTurn);
    const gas=gasDamage(room.round+turn);
    // Adrenaline only prevents the last point of damage, and only for
    // one turn. A healthy player can still lose the entire gas amount.
    const exposure=protectedTurn?Math.min(1,Math.max(0,hp-1)/gas):1;
    const factor=survival*weight*exposure*horizon[turn-1];
    const water=count(bag,'水')<turn, food=count(bag,'粮食')<turn;
    const values={
      B204:water && food?40:water || food?31:0,
      '101':water?19:0,B505:food?19:0,B501:water||food?18:0,
      B301:hp<=6?30:hp<=8?16:3,
      B202:Math.min(4,10-hp)*pair*12,
      B107:s.combat?.gun?0:s.job==='雇佣兵'?21:7,
      B601:s.job==='饮品师' && count(bag,'果汁')<=turn?18:0,
      B701:relics && (water || food || !s.combat?.gun)?9:0
    };
    if (turn===1 && goal) values[goal]=Math.max(values[goal]||0,44);
    for (const [id,value] of Object.entries(values)) {
      if (!value || !starts.has(id) || s.clearedGas?.includes(id) || depleted(room,s.seat,id)) continue;
      costs.set(id,Math.max(costs.get(id)||0,value*factor));
    }
  }
  return costs;
}

module.exports={futureCosts};
