'use strict';
const {remainingAt,extensionSeconds} = require('../public/match-clock.js');

// A running deadline, a paused duration (including 0), or no clock at all.
function setClock(room, ms, paused = false, now = Date.now()) {
  room.deadline = ms === null || paused ? null : now + ms;
  room.remaining = paused ? ms : null;
}

function restoreClock(room) {
  if (room.deadline != null) setClock(room, remainingAt(room, room.savedAt ?? Date.now()), true);
}

function validClock({deadline, remaining}, timed) {
  if (!timed) return deadline === null && remaining === null;
  return (deadline === null) !== (remaining === null) &&
    [deadline, remaining].every(n => n === null || Number.isSafeInteger(n) && n >= 0);
}

function adjustClock(room, type) {
  const now = Date.now();
  const left = remainingAt(room, now);
  const paused = room.remaining !== null;
  const reject = message => { throw Object.assign(new Error(message), {status:409}); };
  if (left === null) reject('当前阶段未设置倒计时');
  if (type === 'extend') return setClock(room, left + extensionSeconds * 1000, paused, now);
  if (type === 'pause' && paused) reject('倒计时已暂停');
  if (type === 'resume' && !paused) reject('倒计时未暂停');
  setClock(room, left, type === 'pause', now);
}

module.exports = {setClock, restoreClock, validClock, adjustClock};
