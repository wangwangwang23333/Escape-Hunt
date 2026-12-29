'use strict';

// Seat changes must update the original members. Keep credentials and
// private streams on room.players, which contains only human participants.
function roster({players, examples = []}) {
  return [...players.values(), ...examples].sort((a, b) => a.seat - b.seat);
}

module.exports = {roster};
