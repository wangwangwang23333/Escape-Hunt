'use strict';

const notes = require('./star-notes.cjs');
const {validMark} = require('../public/forest-mark.js');

// Seats can change during migration. A mark always follows the same player.
function rules(f, owner) {
  const other = id => typeof id === 'string' && id !== owner && f.people.some(p => p.id === id);
  return {
    label:'玩家',
    validId:id => id === f.match,
    validKey:other,
    validCell:other,
    validMark:mark => validMark(mark, f.count)
  };
}

module.exports = {
  blank:notes.blank,
  valid:(note, f, owner) => notes.valid(note, rules(f, owner)),
  update:(note, data, f, owner) => notes.update(note, data, rules(f, owner))
};
