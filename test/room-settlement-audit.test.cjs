'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {ids} = require('../public/routes.mjs');
const {resolve} = require('../server/settle.cjs');

const flags = [false, true];
const gasDamage = [1, 2, 2, 3, 3, 4];

function table(location, blocked, rows, round=1, hazards=[], safe=false) {
  const players = new Map(), sheets = new Map();
  rows.forEach((row, i) => {
    const seat = i + 1;
    players.set(seat, {seat, score:0});
    sheets.set(seat, {
      seat, location, hp:10, power:0, shadow:false, log:[], bag:[],
      plan:{use:[], vote:'', forecast:[]}, ...row
    });
  });
  const game = {blocked:blocked ? [location] : [], safe:safe ? [location] : [],
    stock:{B701:[]}, spent:[]};
  const room = {round, rounds:6, players, sheets, examples:[], game, hazards:[...hazards]};
  resolve(room);
  return room;
}

test('全图 42 间房逐轮结算毒气和水粮，核对免伤、解毒与黑客关闭', () => {
  assert.equal(new Set(ids).size, 42);
  for (const id of ids) {
    // Derive the floor independently from the room number (§4.1).
    const level = id.startsWith('B') ? id.slice(0, 2) : id[0] + 'F';
    const zones = id === 'B501' ? [['B4'], ['B5'], ['B4','B5']] : [[], [level], ['B4','B5']];
    for (const hazards of zones) for (const [i, damage] of gasDamage.entries()) {
      const round = i + 1;
      const toxic = id === 'B501' ? hazards.length === 2 : hazards.includes(level);
      for (const blocked of flags) for (const revived of flags)
      for (const mask of flags) for (const safe of flags) {
        const row = {revived, bag:mask ? ['防毒面具'] : []};
        const room = table(id, blocked, [row], round, hazards, safe);
        const immune = revived || mask || safe || (id === '202' && !blocked);
        const exempt = round === 1 || revived || (id === 'B204' && !blocked);
        const hp = 10 - (toxic && !immune ? damage : 0) - (exempt ? 0 : 2);
        const label = JSON.stringify({id, round, hazards, blocked, revived, mask, safe});
        assert.equal(room.sheets.get(1).hp, hp, label);
        assert.equal(room.players.get(1).score, hp, label);
      }
    }
  }
});

test('全图 42 间房分别停留一至五人，仅开放的双人手术室治疗并免战', () => {
  for (const id of ids) for (const blocked of flags) for (let count=1; count<=5; count++) {
    const rows = Array.from({length:count}, (_, power) => ({power, hp:6}));
    const room = table(id, blocked, rows);
    const surgery = id === 'B202' && !blocked && count === 2;
    const expected = rows.map(({hp, power}) => surgery ? hp + 4 : hp - (count - 1 - power));
    const label = JSON.stringify({id, blocked, count});
    assert.deepEqual([...room.sheets.values()].map(s => s.hp), expected, label);
    assert.deepEqual([...room.players.values()].map(p => p.score), expected, label);
    assert.equal(room.report[1].includes(id + ' '), count > 1 && !surgery, label);
  }
});
