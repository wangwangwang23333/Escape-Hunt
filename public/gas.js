// Both maps resolve gas after combat, before rations. The map supplies the
// still-eligible targets in display order and applies its own protections.
(function(root){
  'use strict';
  const damage = [1, 2, 2, 3, 3, 4];
  const gasDamage = round => damage[Math.min(round, damage.length)-1];

  function gasWinners(options, ballots, record) {
    const votes = new Map();
    ballots.forEach(({vote, weight}, index) => {
      if (!options.includes(vote)) return;
      const count = Number.isSafeInteger(weight) && weight > 0 ? weight : 1;
      votes.set(vote, (votes.get(vote) || 0) + count);
      record?.(index, vote, count);
    });
    if (!votes.size) return [];
    const high = Math.max(...votes.values());
    return options.filter(key => votes.get(key) === high);
  }

  const api = Object.freeze({gasDamage, gasWinners});
  if (typeof module!=='undefined' && module.exports) module.exports=api;
  else root.EscapeGas=api;
})(globalThis);
