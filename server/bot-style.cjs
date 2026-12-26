'use strict';

const {randomInt} = require('node:crypto');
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

module.exports = {readBotSettings, configureBots, styleFor};
