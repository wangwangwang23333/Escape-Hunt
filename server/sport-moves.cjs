'use strict';

const {tracks} = require('../public/sport-rules.js');
const FINISH = 30;

// live() starts with the current runner and continues clockwise. Every reaction
// can move or remove another runner, or even end the race before we resume.
function motion(g, api) {
  const {live, skill, log, name} = api;
  const active = r => g.stage === 'race' && r && !r.out && !r.rank;
  const has = (r, id) => active(r) && api.has(r, id);
  const company = (r, pos = r.pos) => live().filter(p => p !== r && p.pos === pos);
  // A single chain of collisions can push each runner only once.
  const turns = new Set(), pushed = new Set();
  let depth = 0, actions = 0;
  function chain(fn) {
    return (...args) => {
      if (!active(args[0])) return false;
      if (!depth) {
        actions = 0;
        pushed.clear();
      }
      if (depth >= 48) actions = Math.max(actions, 128);
      if (++actions > 128) {
        if (actions === 129) log('连锁过长，停止追加移动');
        return false;
      }
      depth++;
      try { return fn(...args); } finally { depth--; }
    };
  }

  const trip = chain(r => {
    if (r.tripped) return false;
    r.tripped = true;
    log(name(r) + ' 绊倒');
    if (has(r, 76)) {
      const nearby = live().filter(p => p !== r && Math.abs(p.pos - r.pos) <= 2);
      skill(r, 76, '震倒周围 2 格的选手');
      for (const p of nearby) trip(p);
    }
    return true;
  });

  function domino(owner, target, passing) {
    if (pushed.has(target)) return 0;
    pushed.add(target);
    skill(owner, 75, '推动' + name(target) + '，自己也前进 1 格');
    move(target, 1);
    // Finish the owner's current move before taking their bonus step.
    if (owner === passing) return 1;
    move(owner, 1);
    return 0;
  }

  // Only runners strictly between the two ends of the path were passed.
  // React in path order, breaking simultaneous effects by turn order.
  function pass(r, from, to, tripPassed) {
    const dir = Math.sign(to - from);
    let rewarded = false, bonus = 0;
    for (let pos = from + dir; pos !== to && active(r); pos += dir) {
      const peers = company(r, pos);
      if (!peers.length) continue;
      // Nearby effects use this encounter's location, not the final tile.
      r.pos = pos;
      for (const p of live()) {
        if (!active(r) || r.pos !== pos) return null;
        if (!active(p)) continue;
        if (p === r) {
          if (dir > 0 && has(r, 67) && !rewarded) {
            rewarded = true;
            skill(r, 67, '完成超车，获得 1 枚铜星');
            if (active(r)) api.stars(r, 1);
          }
          for (const other of peers) {
            if (!active(r) || !active(other)) continue;
            if (dir > 0 && tripPassed) trip(other);
            if (dir > 0 && r.wolf && has(r, 37)) {
              skill(r, 37, '追上并淘汰' + name(other));
              if (active(other)) api.eliminate(other);
            } else if (has(r, 5)) {
              skill(r, 5, '踢退' + name(other) + ' 2 格');
              move(other, -2);
            }
          }
        } else if (peers.includes(p)) {
          if (has(p, 3)) {
            skill(p, 3, '绊倒经过的' + name(r));
            trip(r);
          }
          if (dir > 0 && active(p) && has(p, 60)) {
            skill(p, 60, '被超车，滑倒');
            trip(p);
          }
          if (active(p) && has(p, 78)) {
            const roll = api.die(p), victim = roll <= 4 ? r : p;
            if (!active(p) || !active(r)) return null;
            skill(p, 78, '掷出 ' + roll + '，' + name(victim) + ' 绊倒');
            trip(victim);
          }
        }
        if (dir > 0 && active(p) && has(p, 75)) {
          for (const other of peers) if (active(p) && active(other)) bonus += domino(p, other, r);
        }
      }
      if (!active(r) || r.pos !== pos) return null;
    }
    return bonus;
  }

  // A giant's space is never a legal landing for someone else. Resolve the
  // displaced runner's new landing before the giant uses their own space.
  function squeeze(r, pos) {
    const peers = company(r);
    if (!peers.length) return;
    const giant = peers.find(p => has(p, 17)) || (has(r, 17) && r);
    if (!giant) return;
    for (const p of giant === r ? peers : [r]) {
      if (!active(giant) || giant.pos !== pos) break;
      if (!active(p) || p.pos !== pos) continue;
      skill(giant, 17, '把' + name(p) + '挤到身后');
      if (has(p, 3)) {
        skill(p, 3, '绊倒挤过自己的' + name(giant));
        trip(giant);
      }
      if (p.pos === pos) warp(p, pos - 1);
    }
  }

  function duel(p, other) {
    const a = api.die(p);
    if (!active(p) || !active(other)) return;
    const b = api.die(other);
    if (!active(p) || !active(other)) return;
    const winner = a >= b ? p : other;
    skill(p, 10, '与' + name(other) + '决斗 ' + a + ' 比 ' + b + '，' + name(winner) + ' 前进 2 格');
    move(winner, 2);
  }

  function landing(r, from) {
    if (!active(r) || !r.pos || r.pos === from) return;
    const pos = r.pos;
    if (pos === FINISH) return api.finish(r);
    squeeze(r, pos);
    if (!active(r) || r.pos !== pos) return;
    const peers = company(r);
    for (const p of live()) {
      if (g.stage !== 'race') return;
      if (!active(p)) continue;
      if (peers.length === 1 && has(p, 29)) {
        skill(p, 29, '两人相遇，前进 2 格');
        move(p, 2);
      }
      if (!active(r) || r.pos !== pos || !active(p)) continue;
      if (p === r || peers.includes(p) && p.pos === pos) {
        for (const other of p === r ? peers : [r]) {
          if (!active(p) || p.pos !== pos || !active(other) || other.pos !== pos) continue;
          if (has(p, 2)) {
            skill(p, 2, '绊倒同格的' + name(other));
            trip(other);
          }
          if (has(p, 10)) duel(p, other);
          if (p === r && peers.length === 1 && has(p, 26) && other.pos === pos && active(other)) {
            skill(p, 26, '吞掉' + name(other));
            if (active(other)) api.eliminate(other);
          }
        }
        if (p !== r && active(p) && active(r) && p.pos === pos && r.pos === pos) {
          if (p.id === g.hog) {
            g.hog = r.id;
            skill(r, 44, '从' + name(p) + '手里抢走野猪');
          }
          if (has(p, 46) && !(g.rows.length === 2 && p.seat === r.seat)) {
            const paid = api.transfer(r, p);
            skill(p, 46, name(r) + (paid ? '支付 1 分房费' : '付不起房费，绊倒'));
            if (!paid) trip(r);
          }
        }
      }
      if (from < pos && active(p) && has(p, 75)) {
        for (const other of peers) if (active(p) && active(other) && other.pos === pos) domino(p, other);
      }
    }
    if (active(r) && r.pos === pos) tile(r, pos);
  }

  function tile(r, pos) {
    const effect = tracks[g.track][pos];
    if (!effect) return;
    // A swap must not immediately swap the incoming runner back. Arrow loops
    // are local to a runner, so a second runner can still use the same arrow.
    const key = (effect === 'swap' ? 'swap' : r.id) + ':' + pos;
    if (turns.has(key)) return;
    turns.add(key);
    try {
      if (effect === 'star' || effect === 'double') {
        const n = effect === 'double' ? 2 : 1;
        log(name(r) + ' 踩中星格，获得 ' + n + ' 枚铜星');
        api.stars(r, n);
      } else if (effect === 'trip') {
        trip(r);
      } else if (effect === 'swap') {
        const leader = live().filter(p => p !== r).sort((a,b) => b.pos - a.pos)[0];
        if (leader) swap(r, leader);
      } else if (Number.isInteger(effect)) {
        move(r, effect);
      }
    } finally { turns.delete(key); }
  }

  const move = chain((r, steps, opts = {}) => {
    if (!Number.isInteger(steps) || !steps) return;
    const from = r.pos, dir = Math.sign(steps);
    const frog = has(r, 21);
    let to = from, remaining = Math.abs(steps), skipped = 0;
    while (remaining && to + dir >= 0 && to + dir <= FINISH) {
      to += dir;
      if (frog && to && to < FINISH && company(r, to).length) skipped++;
      else remaining--;
    }
    if (from === to) return;
    if (to === FINISH && remaining) {
      const judge = live().find(p => p !== r && has(p, 33));
      if (judge) {
        skill(judge, 33, name(r) + '超出终点，留在原地');
        return;
      }
    }
    const riders = from && dir > 0 ? company(r).filter(p => has(p, 34)) : [];
    if (skipped) skill(r, 21, '跳过 ' + skipped + ' 个有人占据的格子');
    if (!active(r) || r.pos !== from) return;
    log(name(r) + (opts.main ? ' 主移动' : ' 移动') + ' ' + from + ' → ' + to);
    const bonus = pass(r, from, to, opts.tripPassed);
    if (bonus === null || !active(r)) return;
    r.pos = to;
    landing(r, from);
    for (const p of riders) {
      if (!active(p) || p.pos !== from) continue;
      skill(p, 34, '跟随' + name(r) + '抵达第 ' + to + ' 格');
      warp(p, to);
    }
    for (let i = 0; i < bonus; i++) move(r, 1);
  });

  const warp = chain((r, pos) => {
    if (!Number.isInteger(pos)) return;
    const from = r.pos;
    r.pos = Math.max(0, Math.min(FINISH, pos));
    if (r.pos === from) return;
    log(name(r) + ' 瞬移 ' + from + ' → ' + r.pos);
    landing(r, from);
  });

  const swap = chain((r, other) => {
    if (!active(other) || r.pos === other.pos) return;
    const order = live().filter(p => p === r || p === other);
    const a = r.pos, b = other.pos;
    r.pos = b;
    other.pos = a;
    log(name(r) + ' 和' + name(other) + '互换位置');
    for (const p of order) {
      if (p.pos === (p === r ? b : a)) landing(p, p === r ? a : b);
    }
  });

  return {move, warp, swap, trip};
}

module.exports = {motion};
