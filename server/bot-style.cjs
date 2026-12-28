'use strict';

const {randomInt} = require('node:crypto');
const {spawn} = require('../public/routes.mjs');
const styles = ['balanced','cautious','aggressive'];

function readBotSettings(data) {
  const out = {};
  if (data.botStyle !== undefined) {
    if (data.botStyle !== 'mixed' && !styles.includes(data.botStyle)) {
      throw Object.assign(Error('请选择人机风格'), {status:400});
    }
    out.botStyle = data.botStyle;
  }
  if (data.botOffers !== undefined) {
    if (typeof data.botOffers !== 'boolean') {
      throw Object.assign(Error('请确认人机能否主动交易'), {status:400});
    }
    out.botOffers = data.botOffers;
  }
  return out;
}

// Deal a shuffled set of three before repeating any style. Seats can be
// nonconsecutive. Keep assignments in game state through saves and undo.
function configureBots(room, data) {
  const options = {...readBotSettings(room.prefs || {}), ...readBotSettings(data)};
  if (!room.guided || !room.examples.some(p=>p.bot)) return;
  Object.assign(room.game, options);
  if (options.botStyle !== 'mixed') return;
  const assignment = room.game.botStyles = {};
  const bag = [];
  for (const p of room.examples) {
    if (!p.bot) continue;
    if (!bag.length) bag.push(...styles);
    assignment[p.seat] = bag.splice(randomInt(bag.length), 1)[0];
  }
}

function styleFor(room, seat) {
  const mode = room.game?.botStyle;
  if (mode === 'mixed') return room.game.botStyles?.[seat] ?? 'balanced';
  return styles.includes(mode) ? mode : 'balanced';
}

// Weights in balanced / cautious / aggressive order. Keep multiple viable
// builds and starting rooms even when the host sets a single style.
const builds = {
  私家侦探: [[5,3,2], [6,2,2], [4,3,3]],
  化学家:   [[5,3,2], [6,2,2], [4,3,3]],
  雇佣兵:   [[5,3,2], [6,3,1], [4,4,2]]
};
const weights = {
  私家侦探: [[7,2,1], [6,1,3], [5,4,1]],
  化学家:   [[3,6,1], [4,5,1], [2,7,1]],
  雇佣兵:   [[7,2,1], [7,1,2], [6,3,1]]
};
const mercWings = ['103','B307','B402','B603'];
const mercWeights = [[2,1,5,2], [1,1,2,6], [6,1,2,1]];
// A slow chemist can reach the cellar from B603 or hunt for a mask from
// B402. Three steps also puts the granary within reach from B307.
const chemWings = ['103','B103','B303','B307','B402','B603'];
const starts = {
  富豪:['103','B402','B603'],
  驯兽师:['B103','103','B307'],
  饮品师:['B603','B402'],
  慈善家:['B103','B307','B603','B402']
};

function openingBuild(job,style,roll=randomInt) {
  const index=styles.indexOf(style);
  const sample=(items,chances)=>{
    if (!chances) return items[roll(items.length)];
    let draw=roll(chances.reduce((a,b)=>a+b,0));
    return items[chances.findIndex(weight=>(draw-=weight)<0)];
  };
  // The rich must fit all three starting gold bars, including in attack mode.
  const [power,speed,load]=Object.hasOwn(builds,job) ? sample(builds[job],weights[job][index]) :
    style==='aggressive' ? (job==='富豪' ? [4,3,3] : [5,3,2]) :
    style==='cautious' ? [2,4,4] : job==='富豪' ? [3,3,4] :
    sample([[3,4,3],[4,3,3],[3,3,4],[2,4,4]]);
  const location=job==='雇佣兵' ? sample(mercWings,mercWeights[index]) :
    job==='化学家' ? sample(chemWings,speed===2 ? [1,3,3,2,4,7] : [1,1,1,3,2,2]) :
    sample(Object.hasOwn(starts,job) ? starts[job] : spawn);
  return {power,speed,load,location};
}

module.exports = {readBotSettings, configureBots, styleFor, openingBuild};
