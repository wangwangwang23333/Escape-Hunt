// Re-run with node choice-audit.cjs 1200 1162000 > evidence/choice-audit.json
// Every counterfactual starts at the same decision. It never advances the real game.
'use strict';
const T = require('./core.js');
const assert = require('node:assert/strict');
const games = Number(process.argv[2] || 1200), start = Number(process.argv[3] || 1162000);
assert(Number.isSafeInteger(games) && games > 0 && Number.isSafeInteger(start));
const pct = (a, b) => b ? Number((a * 100 / b).toFixed(3)) : null;
const stats = {}, items = {}, facilities = {};
const roomKind = k => T.rooms[k]?.kind || 'empty';
function random(seed) {
  let n = seed >>> 0;
  return () => {
    n = (n + 0x6d2b79f5) >>> 0;
    let v = n;
    v = Math.imul(v ^ v >>> 15, v | 1);
    v ^= v + Math.imul(v ^ v >>> 7, v | 61);
    return ((v ^ v >>> 14) >>> 0) / 4294967296;
  };
}
function reachable(bridges, p) {
  const dist = T.graph(bridges)[p.loc], speed = p.boost ? 10 : p.speed;
  return T.ids.filter(k => k !== p.loc && dist[k].length <= speed +
    (p.item === 'rope' && p.loc[0] !== k[0] ? 3 : 0));
}
function without(data, kind) {
  const board = {...data.board};
  for(const k in board) if(board[k].kind === kind) delete board[k];
  return {...data, board};
}
function alterDay(data, fn) {
  return {...data, now:fn(data.now), next:data.next && fn(data.next)};
}
const auctions={};
function buildAuction(data,g){
  const rng=random(g.cfg.seed*157+g.round*611);
  const bridgeOptions=[2,3,4,5,6,7].filter(k=>!data.now.bridges.includes(k));
  const bridge=bridgeOptions[Math.floor(rng()*bridgeOptions.length)];
  const powerOptions=T.ids.filter(k=>data.board[k]?.powered&&!data.now.power.includes(k)&&
      (data.board[k].kind==='shelter'||!data.gas.includes(k.slice(0,2))));
  const power=powerOptions[Math.floor(rng()*powerOptions.length)];
  assert(power);
  return {
    extraBridge:{...data,now:{...data.now,bridges:[...data.now.bridges,bridge].sort((a,b)=>a-b)}},
    extraPower:{...data,now:{...data.now,power:[...data.now.power,power]},
      cleared:data.cleared.filter(k=>k!==power)}
  };
}
function branches(data, g) {
  const noPower = alterDay(data, d => ({...d,power:[]}));
  // With power switched off even empty powered rooms show the public empty flag.
  noPower.cleared = Object.keys(g.stock).filter(k => !g.stock[k].length);
  const noMarket = alterDay(without(data, 'market'), d => ({...d, market:[]}));
  return {
    ...buildAuction(data,g),
    fixedBridge:alterDay(data,d => ({...d,bridges:[1,3,6,8]})),
    noFerry:alterDay(without(data,'dock'),d=>({...d,ferry:''})),
    noGear:noMarket,
    noMarket,
    noPower,
    noSync:without(data,'sync'),
    noPilot:without(data,'pilot'),
    noParcel:without(data,'parcel'),
    noForge:without(data,'forge'),
    noShelter:without(data,'shelter'),
  };
}
function bump(out,k) {
  if(!out[k])out[k]={eligible:0,changed:0,forced:0,switchedTower:0,players:0,
    rounds:Array.from({length:6},()=>({eligible:0,changed:0}))};
  return out[k];
}
function tally(counter, row, orig, next, r) {
  counter.eligible++;
  const turn = counter.rounds[r-1];
  turn.eligible++;
  if(next === orig)return false;
  counter.changed++;
  turn.changed++;
  if(!row.includes(orig))counter.forced++;
  if(next[0]!==orig[0])counter.switchedTower++;
  return true;
}
function summarize(out) {
  for(const s of Object.values(out)){
    s.changedPct=pct(s.changed,s.eligible);
    s.forcedPct=pct(s.forced,s.eligible);
    s.voluntaryPct=pct(s.changed-s.forced,s.eligible);
    s.switchedTowerPct=pct(s.switchedTower,s.eligible);
    s.playersPct=pct(s.players,10*games);
    s.rounds.forEach(v=>v.changedPct=pct(v.changed,v.eligible));
  }
}
let decisions=0;
for(let j=0;j<games;j++){
  const seed=start+j;
  const g=T.create({freeBuild:false,oneCoin:false,seed,n:10,human:false,engineer:false});
  const affected=g.people.map(()=>new Set());
  while(!g.ended){
    const base=T.knowledge(g), cases=branches(base,g), round=g.round;
    const orig=[],changes={extraBridge:0,extraPower:0};
    for(const p of g.people){
      if(p.shadow)continue;
      decisions++;
      const salt=(seed*111 + round*9191 + p.id*377)>>>0;
      const rng=random(salt), extra=random(salt ^ 0xa37bc0ff);
      const row=reachable(base.now.bridges,p), noise=Object.create(null);
      for(const k of row)noise[k]=rng();
      for(const k of T.ids)if(!(k in noise))noise[k]=extra();
      function choose(data, player, options) {
        let index=0;
        const selected=T.plan(data,player,()=>noise[options[index++]]).to;
        assert.equal(index,options.length);
        return selected;
      }
      const target=orig[p.id]=choose(base,p,row);
      for(const [name,data] of Object.entries(cases)){
        const actor=name==='noGear'?{...p,item:''}:p;
        const available=name==='fixedBridge'||name==='extraBridge'||(name==='noGear'&&p.item==='rope')?
          reachable(data.now.bridges,actor):row;
        const next=choose(data,actor,available);
        if(tally(bump(stats,name),available,target,next,round)){
          affected[p.id-1].add(name);
          if(name in changes)changes[name]++;
        }
      }
      if(p.item){
        const actor={...p,item:''};
        const available=p.item==='rope'?reachable(base.now.bridges,actor):row;
        const next=choose(base,actor,available);
        const name='item_'+p.item;
        if(tally(bump(items,name),available,target,next,round))affected[p.id-1].add(name);
      }
    }
    if(round>=2&&round<=5)for(const [name,n] of Object.entries(changes)){
      const lot=auctions[name]??={turns:0,changed:0,counts:Array(11).fill(0)};
      lot.turns++;lot.changed+=n;lot.counts[n]++;
    }
    T.step(g);
    for(const t of g.log.at(-1).turns){
      if(t.wasShadow)continue;
      assert.equal(orig[t.id],t.loc,'matched RNG must reproduce every original destination');
      const k=roomKind(t.loc);
      const entry=facilities[k]??={visits:0,fights:0,deaths:0,viaGun:0,activated:0};
      entry.visits++;
      if(t.stats.fight)entry.fights++;
      if(t.shadow)entry.deaths++;
      if(t.events.some(e=>e.includes('枪械压制')))entry.viaGun++;
      const hit={dock:t.sailed,market:t.stats.take,sync:t.stats.sync,pilot:t.stats.pilot,
        forge:t.stats.forge,parcel:t.events.some(e=>e.includes('已取'))&&!t.shadow,
        shelter:t.events.some(e=>e.includes('免受毒气伤害')),surgery:t.stats.surgery};
      if(hit[k])entry.activated++;
    }
  }
  for(const seen of affected)for(const k of seen)(stats[k]||items[k]).players++;
}
summarize(stats);summarize(items);
for(const lot of Object.values(auctions)){
 lot.changedPerTurn=+(lot.changed/lot.turns).toFixed(3);
 lot.nonePct=pct(lot.counts[0],lot.turns);
 lot.twoOrMorePct=pct(lot.turns-lot.counts[0]-lot.counts[1],lot.turns);
}
for(const [k,v] of Object.entries(facilities)){
  v.fightPct=pct(v.fights,v.visits);
  v.deathPct=pct(v.deaths,v.visits);
  if(['sync','pilot','market','dock','forge','shelter','surgery','parcel'].includes(k))v.activationPct=pct(v.activated,v.visits);
  else delete v.activated;
}
console.log(JSON.stringify({
  games,start,playersPerGame:10,engineer:false,decisions,
  method:[
    'Only living decisions. Each test changes one condition for this choice and its preview, holding past state fixed. The real default-policy game advances normally.',
    'Each room retains its original random preference. Newly reachable cells use a second deterministic stream. Every real target is checked against the engine.',
    'FixedBridge uses 1,3,6,8. Disabling a room function makes it an ordinary corridor. NoGear removes the held item and markets. NoMarket leaves the held item alone.',
    'Forced counts original destinations no longer reachable. Voluntary counts changes while the original destination remains reachable. PlayersPct counts seats affected at least once divided by all starting seats.',
    'Item-specific results remove the held item while leaving night markets open. Denominator for changedPct is decisions with that item. This can cause a market visit.',
    'Activation means boarding, taking a market item, simultaneous duet including redundant ones, spotting a crossing, forging, taking a parcel while alive, sheltering in a gas zone, or having exactly two living hospital visitors.',
    'ExtraBridge and extraPower add a single uniformly selected eligible public upgrade now only. Auctions summarizes the number of changed destinations on rounds 2 through 5. No bids, advance notice, player selection or coin costs simulated here.',
    'Changes are policy sensitivity, not fun scores or full-game causal effects. Past parcels, speed boosts, spent tickets, etc. are retained. Reported visit outcomes are observational.'
  ],stats,auctions,items,facilities
},null,2));
