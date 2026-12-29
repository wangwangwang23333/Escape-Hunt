'use strict';

const {randomInt} = require('node:crypto');
const {tracks, trackFor, portalTo, validCircuit} = require('../public/sport-rules.js');

const cellsFor = g => g.layout === 'random' ? g.layouts[g.round-1] : tracks[g.track];
const draw = bag => bag.splice(randomInt(bag.length),1)[0];
const starts = [2,11,20];
const midpoints = [13,14,15,16,17];
// One pair per third, spanning 5–7 spaces. Leave a gap between pairs
// and keep the special starting square (10) and the finish approach clear.
const portalPairs = starts.map(start => {
  const pairs = [];
  for (let a=start; a<=start+2; a++) {
    for (let b=a+5; b<=start+7; b++) pairs.push([a,b]);
  }
  return pairs;
});

function randomTrack(track, previous) {
  if (track==='twist') return {[draw(midpoints.filter(pos=>!previous[pos]))]:'twist'};
  const cells = {};
  if (track==='whirl') {
    for (const pairs of portalPairs) {
      const [a,b] = draw(pairs.filter(([a,b])=>portalTo(previous[a])!==b));
      cells[a] = 'portal:'+b;
      cells[b] = 'portal:'+a;
    }
    return cells;
  }
  const effects = Object.values(tracks[track]);
  const arrows = effects.filter(Number.isInteger);
  const arrowsPerBand = arrows.length / starts.length;
  const extras = effects.filter(e => typeof e === 'string').sort();
  const bands = starts.map(start => Array.from({length:9}, (_,i) => start+i));
  for (const free of bands) {
    // Each band has one or two arrows. Reserve the landing square as plain
    // track. Even a 3-step arrow has 6 possible starts before reservations;
    // one other arrow and its landing can exclude at most 4 of those.
    for (let i=0; i<arrowsPerBand; i++) {
      const step = draw(arrows);
      // Move at least one arrow per band compared to the previous heat of
      // this type (or to the classic board on its first appearance).
      const choices = free.filter(pos => free.includes(pos+step) &&
        (i>0 || !Number.isInteger(previous[pos])));
      const pos = draw(choices);
      cells[pos] = step;
      free.splice(free.indexOf(pos),1);
      free.splice(free.indexOf(pos+step),1);
    }
  }
  // Deal identical effects to different bands. Each third gets at least
  // one scoring space and at most one rock and one swap.
  const order = [];
  while (bands.length) order.push(draw(bands));
  extras.forEach((effect,i) => {cells[draw(order[i%order.length])] = effect});
  return cells;
}

function makeLayouts(rounds, circuit='base') {
  // Generate the whole schedule once so rewinding before a heat never
  // rerolls its track. Only the current heat is projected to clients.
  const layouts = [], previous = {...tracks};
  for (let round=1; round<=rounds; round++) {
    const track = trackFor(round,rounds,circuit);
    previous[track] = randomTrack(track,previous[track]);
    layouts.push(previous[track]);
  }
  return layouts;
}

function validLayouts(g) {
  if (g.circuit!==undefined && !validCircuit(g.circuit)) return false;
  // Saves created before the layout selector used the classic boards.
  if (g.layout === undefined || g.layout === 'classic') return g.layouts === undefined;
  if (g.layout !== 'random' || !Array.isArray(g.layouts) || g.layouts.length !== g.rounds) return false;
  for (let i=0; i<g.rounds; i++) {
    const track = trackFor(i+1,g.rounds,g.circuit);
    const cells = g.layouts[i], effects = Object.values(tracks[track]);
    if (!cells || Object.getPrototypeOf(cells) !== Object.prototype ||
        Object.keys(cells).length !== effects.length) return false;
    if (i>=2 && Object.keys(cells).every(pos => g.layouts[i-2][pos]===cells[pos])) return false;
    if (track==='twist') {
      if (!midpoints.some(pos=>cells[pos]==='twist')) return false;
      continue;
    }
    if (track==='whirl') {
      if (!portalPairs.every(pairs=>pairs.some(([a,b])=>
        portalTo(cells[a])===b && portalTo(cells[b])===a))) return false;
      continue;
    }
    const bands = starts.map(() => []);
    const landings = new Set();
    for (const [key,effect] of Object.entries(cells)) {
      const pos = Number(key), index = effects.indexOf(effect);
      if (!Number.isInteger(pos) || String(pos)!==key || pos<2 || pos>28 || index<0) return false;
      effects.splice(index,1);
      const band = Math.floor((pos-2)/9);
      bands[band].push(effect);
      if (Number.isInteger(effect)) {
        const dest = pos+effect;
        if (dest<starts[band] || dest>=starts[band]+9 ||
            Object.hasOwn(cells,dest) || landings.has(dest)) return false;
        landings.add(dest);
      }
    }
    const counts = bands.map(b => b.length);
    if (Math.max(...counts)-Math.min(...counts)>1) return false;
    for (const band of bands) {
      if (band.filter(Number.isInteger).length !== landings.size / starts.length ||
          !band.some(e => e === 'star' || e === 'double') ||
          ['trip','swap'].some(type => band.filter(e => e===type).length>1)) return false;
    }
  }
  return true;
}

module.exports = {trackFor, cellsFor, makeLayouts, validLayouts};
