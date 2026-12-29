import {identities} from './forest-rules.js';

const pattern = /^([0-9]{0,4})\|(Joker|[♠♥♣♦]?[KQJ]?)$/u;

export function parseMark(mark) {
  const parts = typeof mark === 'string' && pattern.exec(mark);
  return {hp:parts?.[1] ? Number(parts[1]) : null, identity:parts?.[2] || ''};
}

export function makeMark(hp, identity = '') {
  const value = hp == null || hp === '' ? '' : Number(hp);
  return value === '' && !identity ? '' : String(value) + '|' + identity;
}

export function validMark(mark, count) {
  if (mark === '') return true;
  if (!Number.isInteger(count) || count < 6 || count > 14) return false;
  const {hp, identity} = parseMark(mark);
  if (!identity) return hp !== null;
  return identities(count).some(card => card === identity ||
    (card !== 'Joker' && (identity === card[0] || identity === card[1])));
}
