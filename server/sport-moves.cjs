'use strict';

const {portalTo} = require('../public/sport-rules.js');
const {drawTwist} = require('./sport-twists.cjs');
const {cellsFor} = require('./sport-tracks.cjs');
const {emit} = require('./sport-events.cjs');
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
    emit(g, 'trip', r, {pos:r.pos});
    log(name(r) + (r.pos ? ' 在第 ' + r.pos + ' 格绊倒' : ' 在起点绊倒'));
    if (has(r, 76)) {
      const nearby = live().filter(p => p !== r && Math.abs(p.pos - r.pos) <= 2);
      skill(r, 76, '这一跤震倒了 2 格内的其他选手');
      for (const p of nearby) trip(p);
    }
    return true;
  });

  function domino(owner, target, passing) {
    if (pushed.has(target)) return 0;
    pushed.add(target);
    skill(owner, 75, owner === target ? '被推 1 格，还能再走 1 格' : '推着' + name(target) + '前进 1 格，自己也走 1 格');
    move(target, 1);
    // Finish the owner's current move before taking their bonus step.
    if (owner === passing) return 1;
    move(owner, 1);
    return 0;
  }

  // Only a real forward step crosses the line. Stop the animation at
  // that step even if there is nobody to pass and the move continues.
  function crosses(pos,dir) {
    return dir>0 && g.track==='twist' && !g.twist && cellsFor(g)[pos]==='twist';
  }
  function arrive(r,pos,dir) {
    emit(g,'move',r,{from:r.pos,to:pos});
    r.pos=pos;
    if (crosses(pos,dir)) drawTwist(g,r,api);
    return active(r) && r.pos===pos;
  }

  // Only runners strictly between the two ends of the path were passed.
  // React in path order, breaking simultaneous effects by turn order.
  function pass(r, from, to, tripPassed) {
    const dir = Math.sign(to - from);
    let rewarded = false, bonus = 0;
    for (let pos = from + dir; pos !== to && active(r); pos += dir) {
      const draw = crosses(pos,dir);
      let peers = company(r,pos);
      if (!draw && !peers.length) continue;
      if (!arrive(r,pos,dir)) return null;
      if (draw) peers = company(r,pos);
      if (!peers.length) continue;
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
              skill(r, 37, '超过' + name(other) + '，将其淘汰');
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
            skill(p, 60, '被' + name(r) + '超车，脚下一滑！');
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
      skill(giant, 17, '挤不下啦！把' + name(p) + '挤退 1 格');
      if (has(p, 3)) {
        skill(p, 3, '被挤走，顺脚绊倒' + name(giant));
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
    skill(p, 10, '与' + name(other) + '决斗 ' + a + ' 比 ' + b + '，' + (a === b ? '平局发起方胜，' : '') + name(winner) + '前进 2 格');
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
        skill(p, 29, name(r) + '和' + name(peers[0]) + '同格，自己前进 2 格');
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
            skill(p, 26, '一口吞掉' + name(other) + '，对方淘汰！');
            if (active(other)) api.eliminate(other);
          }
        }
        if (p !== r && active(p) && active(r) && p.pos === pos && r.pos === pos) {
          if (p.id === g.hog) {
            g.hog = r.id;
            skill(r, 44, '抢走' + name(p) + '的野猪，骑乘时主移动 +2 格');
          }
          if (has(p, 46) && !(g.rows.length === 2 && p.seat === r.seat)) {
            const paid = api.transfer(r, p);
            skill(p, 46, name(r) + (paid ? '付了 1 分房费' : '付不起 1 分房费，绊倒了'));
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
    const effect = cellsFor(g)[pos];
    if (!effect || effect==='twist') return;
    const destination = portalTo(effect);
    // A swap must not immediately swap the incoming runner back. Arrow loops
    // are local to a runner, so a second runner can still use the same arrow.
    // Hold both ends for this runner while resolving the exit's powers.
    const key = (effect === 'swap' ? 'swap' : r.id) + ':' + (destination ? Math.min(pos,destination) : pos);
    if (turns.has(key)) return;
    turns.add(key);
    try {
      emit(g, 'tile', r, {pos, effect});
      if (destination) {
        warp(r,destination,true);
      } else if (effect === 'star' || effect === 'double') {
        const n = effect === 'double' ? 2 : 1;
        log(name(r) + ' 踩中第 ' + pos + ' 格，获得 ' + n + ' 枚铜星');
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
        skill(judge, 33, name(r) + '会超出终点 ' + remaining + ' 格，这一步不算');
        return;
      }
    }
    const riders = from && dir > 0 ? company(r).filter(p => has(p, 34)) : [];
    if (skipped) skill(r, 21, '只数空格，跳过 ' + skipped + ' 个有人的格子');
    if (!active(r) || r.pos !== from) return;
    log(name(r) + (opts.main ? ' 主移动' : '') + (dir > 0 ? ' 前进' : ' 后退') + '（' + from + ' → ' + to + '）');
    const bonus = pass(r, from, to, opts.tripPassed);
    if (bonus === null || !active(r)) return;
    if (!arrive(r,to,dir)) return;
    landing(r, from);
    for (const p of riders) {
      if (!active(p) || p.pos !== from) continue;
      skill(p, 34, '跟随' + name(r) + '抵达第 ' + to + ' 格');
      warp(p, to);
    }
    for (let i = 0; i < bonus; i++) move(r, 1);
  });

  const warp = chain((r, pos, portal = false) => {
    if (!Number.isInteger(pos)) return;
    const from = r.pos;
    r.pos = Math.max(0, Math.min(FINISH, pos));
    if (r.pos === from) return;
    emit(g, 'warp', r, {from, to:r.pos});
    log(name(r) + (portal ? ' 穿过传送门 ' : ' 瞬移 ') + from + ' → ' + r.pos);
    landing(r, from);
  });

  const swap = chain((r, other) => {
    if (!active(other) || r.pos === other.pos) return;
    const order = live().filter(p => p === r || p === other);
    const a = r.pos, b = other.pos;
    r.pos = b;
    other.pos = a;
    emit(g, 'swap', r, {from:a, to:b, other:other.id});
    log(name(r) + ' 和' + name(other) + '换位（' + a + ' ↔ ' + b + '）');
    for (const p of order) {
      if (p.pos === (p === r ? b : a)) landing(p, p === r ? a : b);
    }
  });

  return {move, warp, swap, trip};
}

module.exports = {motion};
