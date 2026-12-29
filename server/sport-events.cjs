'use strict';

const {twists} = require('../public/sport-twists.js');
const {cellsFor} = require('./sport-tracks.cjs');

// Record only public facts during a single synchronous command. Never let an
// invalid choice replace the last accepted batch, or store partial animations.
const pending = new WeakMap();
const LIMIT = 256;
function capture(g, version, speed, action) {
  const events = [];
  pending.set(g, events);
  try {
    action?.();
  } finally {
    pending.delete(g);
  }
  g.events = events.length > LIMIT ? [] : events;
  g.eventVersion = version;
  g.eventSpeed = speed === 2 || speed === 4 ? speed : 1;
}

function emit(g, type, runner, fields) {
  const events = pending.get(g);
  if (!events || events.length > LIMIT) return;
  // Passing another runner only splits a path when it causes an actual
  // reaction. Leave turns and reversals visible as separate segments.
  const id = runner.id, last = events.at(-1);
  if (type === 'move' && last?.type === 'move' && last.id === id &&
      last.to === fields.from && (last.to - last.from) * (fields.to - fields.from) > 0) {
    last.to = fields.to;
    return;
  }
  events.push({type, id, ...fields});
}

const pos = n => Number.isInteger(n) && n >= 0 && n <= 30;
function validEvents(g) {
  if (g.events === undefined && g.eventVersion === undefined && g.eventSpeed === undefined) return true;
  if (!Array.isArray(g.events) || g.events.length > LIMIT ||
      !Number.isSafeInteger(g.eventVersion) || g.eventVersion < 1 || ![1,2,4].includes(g.eventSpeed)) return false;
  const runner = id => g.runners.some(r => r.id === id);
  return g.events.every(e => {
    if (!e || !runner(e.id)) return false;
    const n = Object.keys(e).length, other = e.other !== e.id && runner(e.other);
    const path = pos(e.from) && pos(e.to) && e.from !== e.to;
    switch (e.type) {
      case 'roll': return n === 3 && Number.isInteger(e.value) && e.value >= 1 && e.value <= 6;
      case 'move': case 'warp': return n === 4 && path;
      case 'swap': return n === 5 && path && other;
      case 'control': return n === 3 && other;
      case 'skill': return n === 3 && typeof e.text === 'string' && e.text.length <= 100;
      case 'stand': return pos(e.pos) && (n === 3 || (n === 4 && e.skipped === true));
      case 'trip': case 'out': return n === 3 && pos(e.pos);
      case 'finish': return n === 4 && pos(e.pos) && [1,2].includes(e.rank);
      case 'stars': return n === 4 && pos(e.pos) && Number.isSafeInteger(e.amount) && e.amount !== 0;
      case 'bonus': return n === 3 && twists[g.twist?.key]?.ongoing && [-2,2,3].includes(e.amount);
      case 'twist': return n === 3 && g.track === 'twist' && g.twist?.id === e.id && e.key === g.twist.key;
      case 'tile': return n === 4 && pos(e.pos) && e.effect != null && e.effect !== 'twist' && cellsFor(g)[e.pos] === e.effect;
      default: return false;
    }
  });
}

module.exports = {capture, emit, validEvents};
