'use strict';
// Geometry audit. All legal bridge pairs receive equal weight. No player actions,
// private positions, effects, combat, or gas are needed for this check.
const assert = require('node:assert/strict');
const core = require('./core.js');
const ids = [];
for (const tower of 'WE') for (let f = 1; f <= 8; ++f) {
  for (let c = 1; c <= 3; ++c) ids.push(tower + f + c);
}
const index = new Map(ids.map((id, i) => [id, i]));
const setups = [2,3,4].flatMap(lo => [5,6,7].map(hi => [1,lo,hi,8]));
const round = n => Math.round(n * 100) / 100;
const mean = xs => round(xs.reduce((s, x) => s + x, 0) / xs.length);
const stats = xs => ({min:Math.min(...xs), mean:mean(xs), max:Math.max(...xs)});
const cross = (a,b) => a[0] !== b[0];

// Reconstruct the board from the specification instead of reusing the engine's
// graph. Independent all-pairs shortest paths via Floyd–Warshall.
function reconstruct(bridges) {
  const D = ids.map((a,i) => ids.map((b,j) => i === j ? 0 : Infinity));
  function edge(a,b) {
    const i = index.get(a), j = index.get(b);
    D[i][j] = D[j][i] = 1;
  }
  for (let f = 1; f <= 8; f++) {
    for (const t of 'WE') {
      edge(t+f+1, t+f+2);
      edge(t+f+2, t+f+3);
      if (f !== 8) edge(t+f+2, t+(f+1)+2);
    }
    if (bridges.includes(f)) edge('W'+f+3, 'E'+f+1);
  }
  for (let k=0;k<D.length;k++) for (const row of D) for (let j=0;j<D.length;j++) {
    row[j] = Math.min(row[j],row[k]+D[k][j]);
  }
  assert(D.every(row => row.every(Number.isFinite)), 'disconnected floor plan');
  return (a,b) => D[index.get(a)][index.get(b)];
}

const layouts = setups.map(bridges => ({bridges,dist:reconstruct(bridges)}));
const transitions = layouts.flatMap(l => layouts.filter(m =>
  l.bridges[1]!==m.bridges[1] && l.bridges[2]!==m.bridges[2]).map(m=>[l,m]));
assert.equal(transitions.length,36);

function audit(speed, origins, destinations, sustenance, reference) {
  const canStop = (layout, a, b) => a!==b && layout.dist(a,b) <= speed;
  const stops = (layout, a, ds) => ds.filter(b => canStop(layout, a, b));
  const bySpawn = {};
  for (const a of origins) {
    const count = layouts.map(l => stops(l,a,destinations).length);
    const across = layouts.map(l => stops(l,a,destinations).filter(b => cross(a,b)).length);
    const food = layouts.map(l => stops(l,a,sustenance).length);
    bySpawn[a] = {
      choices:stats(count), across:stats(across), supplies:stats(food),
      fixed:stops(reference,a,destinations).length
    };
  }
  const counts = layouts.map(l => destinations.reduce((n,a) => n +
    stops(l,a,destinations).filter(b => cross(a,b)).length,0) / 2);
  const pairs = destinations.filter(a=>a[0]==='W').flatMap(a =>
    destinations.filter(b=>b[0]==='E').map(b=>[a,b]));
  const reachable = pairs.filter(([a,b])=>layouts.some(l=>canStop(l,a,b)));
  const changing = reachable.filter(([a,b])=>layouts.some(l=>!canStop(l,a,b)));
  // Each deck cycles through three distinct floors. Both bridges change in
  // every transition, including the boundary between third and fourth turns.
  const switched = transitions.map(([l,m]) => {
    const diff = changing.filter(([a,b])=>canStop(l,a,b)!==canStop(m,a,b));
    const gain = diff.filter(([a,b])=>canStop(m,a,b));
    return {
      changed:diff.length,
      originRooms:new Set(diff.flat()).size,
      newlyPossible:gain.length
    };
  });
  const crossTower = {
    totalPairs:pairs.length,
    reachableSome:reachable.length,
    reachableAlways:reachable.length-changing.length,
    dependsOnBridges:changing.length,
    changingPairs:changing.map(([a,b])=>a+'-'+b),
    accessibleCount:stats(counts),
    nextRoundPairsChanged:stats(switched.map(row=>row.changed)),
    nextRoundPairsGained:stats(switched.map(row=>row.newlyPossible)),
    nextRoundRoomsAffected:stats(switched.map(row=>row.originRooms)),
    fixedCount:counts[layouts.indexOf(reference)]
  };
  return {speed,bySpawn,crossTower};
}

assert.deepStrictEqual([...core.ids].sort(), [...ids].sort(), 'Expected 8 × 2 × 3 rooms');
assert.equal(new Set(core.spawn).size,6);
assert(core.spawn.every(id=>index.has(id)));
for (const {bridges,dist} of layouts) {
  for (const a of ids) for (const b of ids) {
    const path = core.path(a,b,bridges);
    const check = a+'→'+b+' via '+bridges.join('/');
    assert.equal(path.length,dist(a,b), 'shortest path '+check);
    let prev = a;
    for (const step of path) {
      assert.equal(dist(prev,step),1,'illegal edge '+prev+'→'+step+' in '+check);
      prev=step;
    }
    assert.equal(prev,b,'wrong destination '+check);
  }
}
const reference = layouts.find(l=>l.bridges.join() === '1,3,6,8');
function evaluate(rooms, bonus) {
  const places = Object.keys(rooms);
  assert(places.every(x=>index.has(x)));
  const supplyKinds = ['water','food','depot','canteen','sync','parcel','aid','pharmacy'];
  const supplies = places.filter(k=>supplyKinds.includes(rooms[k].kind));
  assert(supplies.length);
  const food = places.filter(k=>['water','food','canteen'].includes(rooms[k].kind));
  const sites = kind => places.filter(k=>rooms[k].kind===kind);
  const oldRoute = sites('pharmacy').flatMap(a => sites('canteen').flatMap(b =>
    sites('vault').map(c=>[a,b,c])));
  // This checks only geometry. The same route may be unattractive once a room
  // is exhausted or gassed. A shipment can still arrive at an ordinary room.
  function mobility(speed) {
    const oldRouteTransitions = oldRoute.map(([a,b,c])=>({
      via:[a,b,c], count:transitions.filter(([l,m])=>l.dist(a,b)<=speed && m.dist(b,c)<=speed).length
    }));
    const parcelLandings = sites('parcel').map(a => {
      const targets = layouts.map(l => places.filter(b => cross(a,b) && l.dist(a,b)<=speed+bonus));
      const counts = targets.map(row=>row.length);
      for (const [i,l] of layouts.entries()) {
        const viaEngine = places.filter(b => cross(a,b) && core.path(a,b,l.bridges).length<=speed+bonus);
        assert.deepStrictEqual(targets[i],viaEngine);
      }
      return {
        from:a,
        effectiveSpeed:speed+bonus,
        anyLanding:layouts.filter(l=>ids.some(b=>cross(a,b)&&l.dist(a,b)<=speed+bonus)).length,
        functionalLanding:counts.filter(Boolean).length,
        choices:stats(counts),
        singleOption:counts.filter(n=>n===1).length,
        byBridges:Object.fromEntries(layouts.map((l,i)=>[l.bridges.join('/'),targets[i]]))
      };
    });
    return {speed,oldRouteTransitions,parcelLandings};
  }
  return {
    pathChecks:layouts.length * ids.length ** 2,
    transitions:transitions.length,
    rooms:places.length,
    bridgeLayouts:layouts.map(l=>l.bridges.join('/')),
    fixed:reference.bridges.join('/'),
    survivalRooms:supplies,
    foodWaterCanteen:food,
    mobility:[2,3,4,5].map(mobility),
    audit:[3,4].map(speed => {
      const report = audit(speed,core.spawn,places,supplies,reference);
      for (const a of core.spawn) {
        const bySpawn = report.bySpawn[a];
        bySpawn.foodWaterCanteen=stats(layouts.map(l=>food.filter(b=>a!==b&&l.dist(a,b)<=speed).length));
      }
      return report;
    })
  };
}

// In the design revision, being at the parcel locker grants one additional
// movement point next round. Speed here is the pre-bonus speed. No items.
const result = evaluate(core.rooms,core.draftRooms ? 1 : 0);
if (core.draftRooms) {
  result.draft = evaluate(core.draftRooms,0);
  for (const row of result.mobility.filter(r => r.speed===3 || r.speed===4)) {
    assert.equal(row.parcelLandings.length,2);
    assert(row.parcelLandings.every(p=>p.functionalLanding===layouts.length),
      'Parcel has no eligible landing place in one of the layouts');
    assert(row.oldRouteTransitions.every(p=>!p.count),
      'Old drugstore → canteen → vault loop is reachable in two moves');
  }
}
console.log(JSON.stringify(result,null,2));
