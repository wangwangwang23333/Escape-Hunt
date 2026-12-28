'use strict';
const {validStarRules,defaultStarRules} = require('../public/star-rules.js');

// Old lobbies stored only the plaza switch. Never share a host preference
// object as a substitute for the explicitly public rule fields.
function validPrefs(prefs) {
  return typeof prefs?.plaza === 'boolean' &&
    Object.keys(prefs).every(k => k === 'plaza' || k === 'star') &&
    (!Object.hasOwn(prefs, 'star') || validStarRules(prefs.star));
}

// In-progress saves from before configurable rules keep their untimed play.
const legacyRules = Object.freeze(Object.fromEntries(Object.entries(defaultStarRules)
  .map(([key, value]) => [key, key.endsWith('Seconds') ? 0 : value])));

function rules(room) {
  if (room.phase === 'lobby') return room.prefs?.star ?? defaultStarRules;
  return room.game.star.rules ?? legacyRules;
}

// The host paces a bot-only demonstration. With a human seated, the clock
// runs for one whole auction, ordering decision or seat's turn.
function seconds(state, players) {
  const g = state.game.star;
  if (state.phase !== 'starwar' || !players.size || !g?.rules) return 0;
  return g.rules[g.stage + 'Seconds'] ?? 0;
}
function turnKey(room) {
  if (room.phase !== 'starwar') return null;
  const g = room.game.star;
  return [room.round, g.stage, g.next, g.current, g.bidRound].join('/');
}

module.exports = {validPrefs, rules, seconds, turnKey};
