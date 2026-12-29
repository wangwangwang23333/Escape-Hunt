'use strict';

const {randomInt} = require('node:crypto');
const {twists} = require('../public/sport-twists.js');
const {trackFor} = require('./sport-tracks.cjs');
const {emit} = require('./sport-events.cjs');

// Reserve one face-down card per event race, including races that might
// end early. Undoing a crossing or reloading a save can't reroll it.
function eventRounds(rounds,circuit) {
  return Array.from({length:rounds},(_,i)=>i+1).filter(n=>trackFor(n,rounds,circuit)==='twist');
}
function deal(rounds,circuit) {
  const bag = Object.keys(twists);
  return eventRounds(rounds,circuit).map(()=>bag.splice(randomInt(bag.length),1)[0]);
}

function validTwists(g,ids) {
  const rounds = eventRounds(g.rounds,g.circuit);
  const deck = g.twistDeck === undefined && !rounds.length ? [] : g.twistDeck;
  if (!Array.isArray(deck) || deck.length!==rounds.length || new Set(deck).size!==deck.length ||
      !deck.every(key=>typeof key==='string' && Object.hasOwn(twists,key))) return false;
  const valid = (card,round) => card==null || (Object.keys(card).length===2 && ids.has(card.id) &&
    typeof card.key==='string' && card.key===deck[rounds.indexOf(round)]);
  if (!g.results.every((result,i)=>valid(result.twist,i+1)) || !valid(g.twist,g.round)) return false;
  if (g.twist && !g.runners.some(r=>r.id===g.twist.id)) return false;
  if (g.results.length===g.round) {
    const saved=g.results.at(-1).twist;
    if (saved?.key!==g.twist?.key || saved?.id!==g.twist?.id) return false;
  }
  return true;
}

function drawTwist(g,r,api) {
  const key = g.twistDeck[eventRounds(g.rounds,g.circuit).indexOf(g.round)];
  const card = twists[key];
  // Mark the line used before applying any effects that can move others.
  g.twist = {id:r.id,key};
  emit(g,'twist',r,{key});
  api.log(api.name(r)+' 抽到「'+card.name+'」'+(card.ongoing?'，持续到本场结束。':'。')+card.text);
  const racers=api.live();
  const last=Math.min(...racers.map(p=>p.pos));
  switch (key) {
    case 'ribbon': return api.stars(r,2);
    case 'relay':
      for (const p of racers) if (p.pos===last) api.stars(p,2);
      return;
    case 'podium': {
      const lowest=Math.min(...g.rows.map(p=>p.total));
      for (const row of g.rows) if (row.total===lowest) api.stars(g.runners.find(p=>p.seat===row.seat),2);
      return;
    }
    case 'confetti':
      api.stars(r,1);
      return api.trip(r);
    case 'ambulance':
      for (const p of racers) if (p.tripped) {
        p.tripped=false;
        emit(g,'stand',p,{pos:p.pos});
      }
      for (const p of racers.filter(p=>p.pos===last && p.pos<r.pos)) api.move(p,2);
      return;
    case 'wave': case 'spring': {
      const spring=key==='spring';
      const targets=racers.filter(p=>r.pos-p.pos>=(spring?4:1));
      for (const p of targets) api.move(p,spring?3:1);
    }
  }
}

// Only a main move gets the modifier. This is a track rule, so it must
// not activate athletes who react to another athlete using a skill.
function twistBonus(key,r,others,face) {
  switch (key) {
    case 'tailwind': return others.every(p=>p.pos>=r.pos)?2:0;
    case 'drafting': return others.some(p=>p.pos>r.pos && p.pos<=r.pos+2)?2:0;
    case 'odd': return r.pos%2?2:0;
    case 'tiny': return face===1 || face===2 ? 3 : 0;
    case 'brakes': return others.every(p=>p.pos<r.pos)?-2:0;
    case 'turbo': return r.pos>=20?2:0;
    default: return 0;
  }
}
module.exports = {deal,validTwists,drawTwist,twistBonus};
