'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {tracks, trackFor, portalTo, validCircuit} = require('../public/sport-rules.js');
const {cellsFor, makeLayouts, validLayouts} = require('../server/sport-tracks.cjs');

test('线上赛程与卡池无关，旧存档保持一代，巡回极速赛直接跑两张新图',()=>{
  for (const [circuit,schedule] of [
    [undefined,['mild','wild','mild','wild']],
    ['base',['mild','wild','mild','wild']],
    ['tour',['mild','wild','twist','whirl']],
    ['wind',['twist','whirl','twist','whirl']]
  ]) {
    if (circuit!==undefined) assert.ok(validCircuit(circuit));
    for (const rounds of [2,4]) {
      const g = {rounds,circuit,layout:'classic'};
      assert.ok(validLayouts(g));
      schedule.slice(-rounds).forEach((expected,i)=>{
        const track = trackFor(i+1,rounds,circuit);
        assert.equal(track,expected);
        assert.deepEqual(cellsFor({...g,round:i+1,track}),tracks[expected]);
      });
    }
  }
  for (const circuit of [null,false,'whirl','',{},['tour']]) {
    assert.equal(validCircuit(circuit),false);
    assert.equal(validLayouts({circuit}),false);
  }
});

test('中场奇遇只有一个触发点，传送门双向连通且给开场起跑和冲线留出空位',()=>{
  assert.deepEqual(tracks.twist,{14:'twist'});
  function checkGates(cells) {
    assert.equal(Object.keys(cells).length,6);
    for (const start of [2,11,20]) {
      const pair = Object.keys(cells).map(Number).filter(pos=>pos>=start && pos<=start+7);
      assert.equal(pair.length,2);
      const [a,b] = pair;
      assert.ok(b-a>=5 && b-a<=7);
      assert.equal(portalTo(cells[a]),b);
      assert.equal(portalTo(cells[b]),a);
    }
  }
  checkGates(tracks.whirl);
  for (const circuit of ['tour','wind']) for (const rounds of [2,4]) {
    const layouts = makeLayouts(rounds,circuit);
    const g = JSON.parse(JSON.stringify({rounds,circuit,layout:'random',layouts}));
    assert.ok(validLayouts(g));
    const previous = {...tracks};
    for (let round=1;round<=rounds;round++) {
      const track = trackFor(round,rounds,circuit);
      const cells = cellsFor({...g,round,track});
      assert.deepEqual(cells,layouts[round-1]);
      assert.notDeepEqual(cells,previous[track]);
      previous[track] = cells;
      if (track==='twist') {
        assert.deepEqual(Object.values(cells),['twist']);
        assert.ok([13,14,15,16,17].includes(Number(Object.keys(cells)[0])));
      }
      if (track==='whirl') checkGates(cells);
    }
  }
});

test('拒绝中场线越界、赛道错序、传送门单向、自环、错配和越界的存档',()=>{
  const valid = (mid,doors) => validLayouts({rounds:2,circuit:'wind',layout:'random',layouts:[mid,doors]});
  assert.ok(valid(tracks.twist,tracks.whirl));
  assert.equal(valid(tracks.whirl,tracks.twist),false);
  for (const mid of [{18:'twist'},{14:'star'},{14:'twist',15:'twist'}]) {
    assert.equal(valid(mid,tracks.whirl),false);
  }
  for (const bad of [null,0,'portal:09','portal:0','portal:30','portal:9a',['portal:9']]) {
    assert.equal(portalTo(bad),0);
  }
  for (const effect of [null,'portal:8','portal:3','portal:18','portal:09','portal:30']) {
    assert.equal(valid(tracks.twist,{...tracks.whirl,3:effect}),false);
  }
  const misplaced = {...tracks.whirl,3:'portal:10',10:'portal:3'};
  delete misplaced[9];
  assert.equal(valid(tracks.twist,misplaced),false);
});
