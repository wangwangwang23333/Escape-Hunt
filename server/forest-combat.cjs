'use strict';

const {randomInt} = require('node:crypto');
const {check, label, log, snapshot} = require('./forest-common.cjs');
const {skillNames} = require('../public/forest-rules.js');

const person = (f, id) => f.people.find(p => p.id === id);
const alive = p => p?.hp > 0;
const has = (p, skill) => p.skills.includes(skill);
const immune = p => has(p, 3);
const spikes = (a, d) => has(d, 2) && !immune(a);
const smallTableFree = f => f.count <= 8 && f.round <= 2;
const freeCards = (f, p) => smallTableFree(f) || has(p, 20);
const available = (p, q) => alive(p) && alive(q) && p.id !== q.id && !q.protected && !q.sleeping;
const canTarget = (f, p, q) => available(p, q) && (freeCards(f, p) || p.cards.includes(q.seat));

// The suit ring is fixed at the deal, even when only a few players remain.
function compare(f, a, d) {
  const x = a.identity, y = d.identity;
  if (x === y) return 0;
  if (x === 'Joker' || y === 'Joker') return 1;
  if (x[1] !== y[1]) return 'KQJK'.includes(x[1] + y[1]) ? 1 : -1;
  if (has(a, 6) && !immune(d)) return 1;
  if (has(d, 6) && !immune(a)) return -1;
  if (f.count <= 8) return 0;
  const suits = f.count >= 12 ? '♠♥♣♦♠' : '♠♥♣♠';
  return suits.includes(x[0] + y[0]) ? 1 : suits.includes(y[0] + x[0]) ? -1 : 0;
}

// Each main target and each wolf has its own hit. Redirecting, pausing for
// a response and restoring the game must all preserve that hit's identity.
function publicHit(f, hit) {
  const b = f.battle, {action, index, targets, follow, stage} = b;
  const target = person(f, hit.wolf ? follow : targets[index]);
  const attacker = person(f, hit.attacker), defender = person(f, hit.defender);
  const origin = action ?? (b.legacyOrigin ??= 'old-' + f.events.length);
  return {
    action, hitId:[origin,index,attacker.seat].join('/'), index, total:targets.length,
    n:f.n, wolf:hit.wolf, extra:stage === 'extra',
    attacker:snapshot(attacker), defender:snapshot(defender), target:snapshot(target)
  };
}

function effect(skill, owner, subject, label) {
  return {skill, owner:snapshot(owner), subject:snapshot(subject), label};
}

// Only this synthetic entry drives the skill reveal. Ordinary log entries
// stay in the history. Simultaneous modifiers share one presentation window.
function cue(f, first, also = [], opening = false) {
  const event = log(f, label(first.owner) + ' ' + skillNames[first.skill] + ' · ' + first.label,
    [first.owner,first.subject], 'cue');
  event.cue = {...publicHit(f, f.battle.hit), ...first, also, opening};
}

function openingCue(f, a, d) {
  const {hit, actor, stage, targets, index} = f.battle;
  if (hit.wolf) return cue(f, effect(14, person(f, actor), a, '小狼跟随'));
  if (index) return;
  const skills = [];
  if (stage === 'extra') skills.push(effect(8, a, d, '额外捕食'));
  if (targets.length > 1) skills.push(effect(13, a, d, '多目标捕食'));
  if (has(a, 20) && !smallTableFree(f)) skills.push(effect(20, a, d, '免交号码卡'));
  if (skills.length) cue(f, skills[0], skills.slice(1), true);
}

function recordHit(f, event, outcome, hit = f.battle.hit) {
  const attacker = person(f, hit.attacker), defender = person(f, hit.defender);
  const effects = [];
  if (hit.wolf) effects.push('小狼跟随');
  event.hunt = {...publicHit(f, hit), outcome, effects};
  if (event.hunt.target.id !== defender.id) effects.push(hit.redirect || '改向');
  if (outcome !== 'skip' && outcome !== 'void' && spikes(attacker, defender)) effects.push('尖刺');
  return effects;
}

// Determine the entire batch before applying inheritance or scavenging.
function eliminate(f, reason, duel = null, effects) {
  const dead = f.people.filter(p => !p.death && p.hp <= 0);
  if (!dead.length) return;
  const index = f.people.filter(p => p.death).length + 1;
  for (const p of dead) {
    const cause = duel?.winner === p ? '剧毒' : reason;
    p.death = {index, reason:cause, round:f.round};
    p.hp = 0;
    p.protected = p.sleeping = false;
    p.wolves = p.host = null;
    log(f, label(p) + (cause === '对决落败' ? ' 出局' : ' 因' + cause + '出局'), [p]);
    effects?.push(label(p) + (cause === '剧毒' ? '因剧毒出局' : '出局'));
  }
  if (duel && alive(duel.winner) && dead.includes(duel.loser)) {
    const {winner, loser} = duel;
    winner.hp += 3;
    winner.cards.push(...loser.cards);
    winner.receipts.push('第 ' + f.round + ' 轮 · 击败 ' + label(loser) + ' 获得额外 3 血' +
      (loser.cards.length ? '，继承号码卡 ' + loser.cards.join('、') : '，对方没有余牌'));
    log(f, label(winner) + ' 获得击杀奖励，继承 ' + label(loser) + ' 的余牌', [winner, loser]);
    effects?.push(label(winner) + '获得击杀奖励');
  }
  for (const p of dead) p.cards = [];
  for (const p of f.people) {
    if (!alive(p)) continue;
    // The binding remains spent even when all its targets are gone.
    if (p.host && !alive(person(f, p.host))) p.host = null;
    if (p.wolves) p.wolves = p.wolves.filter(id => alive(person(f, id)));
    if (has(p, 12)) {
      p.hp += 5 * dead.length;
      log(f, label(p) + ' 触发食腐', [p]);
      if (effects) cue(f, effect(12, p, dead[0], dead.length > 1 ? '两人出局获益' : '淘汰获益'));
      effects?.push(label(p) + '触发食腐');
    }
  }
}

function outcome(f, winner, loser) {
  const amphibious = has(winner, 6) && !immune(loser) && winner.identity !== loser.identity &&
    winner.identity[1] === loser.identity[1];
  const blood = has(winner, 5) && !immune(loser);
  const gain = has(winner, 11) && !immune(loser);
  const resist = has(loser, 11) && !immune(winner);
  const effects = [amphibious && '两栖', blood && '嗜血', gain && '巨大化增收', resist && '巨大化减损'];
  const modifiers = [];
  if (amphibious) modifiers.push(effect(6, winner, loser, '同点获胜'));
  if (blood) modifiers.push(effect(5, winner, loser, '额外吸取'));
  if (gain) modifiers.push(effect(11, winner, loser, '增加收益'));
  if (resist) modifiers.push(effect(11, loser, winner, '减少损失'));
  // Never reveal a suppressed amphibious comparison. That would disclose a hidden rank.
  if (immune(loser) && (has(winner, 5) || has(winner, 11))) modifiers.push(effect(3, loser, winner, '免疫增益'));
  if (immune(winner) && has(loser, 11)) modifiers.push(effect(3, winner, loser, '免疫减损'));
  const value = Math.max(0, f.n + (blood ? 2 : 0) + (gain ? 2 : 0) - (resist ? 2 : 0));
  const {actor, hit} = f.battle;
  const king = person(f, actor);
  const share = hit.wolf && winner.id === hit.attacker ? Math.min(3, value) : 0;
  const parasite = f.people.find(p => alive(p) && has(p, 7) && p.host === winner.id);
  return {effects:effects.filter(Boolean), modifiers, value, king, share, parasite};
}

function settle(f, winner, loser, cut) {
  const {effects, modifiers, value, king, share, parasite} = outcome(f, winner, loser);
  const event = log(f, label(winner) + ' 战胜 ' + label(loser) + (effects.length ? ' · ' + effects.join('、') : ''), [winner, loser], 'duel');
  const tags = recordHit(f, event, winner.id === f.battle.hit.attacker ? 'win' : 'loss');
  tags.push(...effects);
  if (modifiers.length) cue(f, modifiers[0], modifiers.slice(1));
  if (cut) {
    const discard = () => loser.cards.splice(randomInt(loser.cards.length), 1)[0];
    const dropped = [discard(), discard()];
    loser.receipts.push('第 ' + f.round + ' 轮 · 断尾免除 ' + value + ' 点损失，弃掉号码卡 ' + dropped.join('、'));
    log(f, label(loser) + ' 发动断尾，免除本次损失', [loser]);
    cue(f, effect(17, loser, winner, '免除损失'));
    tags.push('断尾');
  } else {
    loser.hp -= value;
  }
  // The loser can also be the parasite or the wolf king. All credits are
  // included before testing for death, even if the debit would have killed.
  winner.hp += value - share;
  if (share) {
    king.hp += share;
    log(f, label(winner) + ' 将部分收益分给狼王 ' + label(king), [winner, king]);
    cue(f, effect(14, king, winner, '狼王分成'));
    tags.push('狼王 ' + label(king) + '获得分成');
  }
  if (parasite && value > share) {
    parasite.hp += value - share;
    log(f, label(parasite) + ' 通过寄生获得收益', [parasite]);
    cue(f, effect(7, parasite, winner, '复制收益'));
    tags.push(label(parasite) + '触发寄生');
  }
  if (loser.hp <= 0 && has(loser, 16)) {
    if (immune(winner)) cue(f, effect(3, winner, loser, '免疫剧毒'));
    else {
      winner.hp = 0;
      cue(f, effect(16, loser, winner, '同归于尽'));
    }
  }
  eliminate(f, '对决落败', {winner, loser}, tags);
  if (f.round <= 2 && alive(loser)) {
    loser.protected = true;
    log(f, label(loser) + ' 进入自然保护区', [loser]);
    tags.push(label(loser) + '进入保护区');
  }
  if (alive(winner) && !f.battle.hit.wolf && winner === king && has(winner, 18) && !winner.sleeping) {
    winner.sleeping = true;
    log(f, label(winner) + ' 进入冬眠', [winner]);
    cue(f, effect(18, winner, loser, '进入冬眠'));
    tags.push(label(winner) + '进入冬眠');
  }
}

// A follow-up is an independent hit. Its redirects never change the target
// saved for the remaining wolves and do not take a slot in the main attack.
function queueWolves(f, a, d) {
  const b = f.battle;
  if (b.hit.wolf || !alive(a) || !alive(d) || !has(a, 14) || !a.wolves) return;
  if (immune(d)) {
    if (a.wolves.some(id => id !== d.id && alive(person(f,id)))) cue(f, effect(3, d, a, '阻止跟随'));
    return;
  }
  b.follow = d.id;
  b.wolves = f.people.filter(p => alive(p) && a.wolves.includes(p.id) && p !== d)
    .sort((x, y) => x.seat - y.seat).map(p => p.id);
}

function nextHit(f) {
  const b = f.battle, king = person(f, b.actor);
  if (!alive(king) || f.people.filter(alive).length <= 1) return null;
  while (b.wolves.length && alive(person(f, b.follow))) {
    const wolf = person(f, b.wolves.shift());
    if (!alive(wolf)) continue;
    const d = person(f, b.follow);
    log(f, '小狼 ' + label(wolf) + ' 跟随攻击 ' + label(d), [wolf, d]);
    return {attacker:wolf.id, defender:d.id, wolf:true};
  }
  b.follow = null;
  b.wolves = [];
  while (++b.index < b.targets.length) {
    const d = person(f, b.targets[b.index]);
    if (available(king, d)) return {attacker:king.id, defender:d.id, wolf:false};
    const event = log(f, label(d) + ' 已不能被捕食，跳过这一击', [d]);
    const tags = recordHit(f, event, 'skip', {attacker:king.id, defender:d.id, wolf:false});
    tags.push(!alive(d) ? '目标已出局' : d.protected ? '目标已受保护' : '目标已冬眠');
  }
  return null;
}

function voidExtra(f, d) {
  const b = f.battle;
  if (b.stage !== 'extra' || b.hit.wolf || !(immune(d) || has(d, 9))) return false;
  cue(f, effect(immune(d) ? 3 : 9, d, person(f,b.actor), '额外捕食作废'));
  const event = log(f, '大胃王对 ' + label(d) + ' 的额外捕食作废', [d]);
  recordHit(f, event, 'void').push(immune(d) ? '百毒不侵' : '持有闪避');
  return true;
}

function redirectable(b, a, d, p) {
  return available(a, p) && p !== d && !immune(p) &&
    (b.hit.wolf || (!b.targets.includes(p.id) && !b.met.includes(p.id)));
}

function ask(f, stage, actor, options) {
  const {attacker, defender} = f.battle.hit;
  f.reaction = {attacker, defender, ...options};
  f.stage = stage;
  f.actor = actor.id;
  return false;
}

function duel(f, a, d) {
  const b = f.battle;
  if (has(d, 2) && immune(a)) cue(f, effect(3, a, d, '免疫尖刺'));
  if (spikes(a, d)) {
    a.hp--;
    cue(f, effect(2, d, a, '尖刺反伤'));
    const event = log(f, label(a) + ' 触发 ' + label(d) + ' 的尖刺', [a, d]);
    if (!alive(a)) {
      eliminate(f, '尖刺', null, recordHit(f, event, 'spike'));
      return true;
    }
  }
  d.defended = true;
  if (!b.hit.wolf) b.met.push(d.id);
  const result = compare(f, a, d);
  if (result === 0) {
    const event = log(f, label(a) + ' 与 ' + label(d) + ' 战平', [a, d], 'duel');
    recordHit(f, event, 'draw');
  } else if (result > 0 && has(d, 17) && d.cards.length >= 2) {
    const {value, share, king, parasite} = outcome(f, a, d);
    const credit = (king === d ? share : 0) + (parasite === d ? value - share : 0);
    return ask(f, 'tail', d, credit ? {loss:value, credit} : {loss:value});
  } else {
    settle(f, result > 0 ? a : d, result > 0 ? d : a, false);
  }
  queueWolves(f, a, d);
  return true;
}

function dodgeOrDuel(f, a, d) {
  if (has(d, 9) && !d.dodged) {
    const distance = p => (p.seat - d.seat + f.count) % f.count;
    const to = f.people.filter(p => redirectable(f.battle, a, d, p))
      .sort((x, y) => distance(x) - distance(y))[0];
    if (to) return ask(f, 'dodge', d, {to:to.id});
  }
  return duel(f, a, d);
}

// Resume from the last committed hit, stopping only at a new response or
// after the full sequence. Everything needed on a restart lives in f.battle.
function advance(f) {
  const b = f.battle;
  while ((b.hit = nextHit(f))) {
    const a = person(f, b.hit.attacker), d = person(f, b.hit.defender);
    openingCue(f, a, d);
    if (voidExtra(f, d)) continue;
    const goat = !immune(d) && f.people.find(p =>
      has(p, 15) && !p.used.includes(15) && redirectable(b, a, d, p));
    if (goat) return ask(f, 'goat', goat, {to:goat.id});
    if (!dodgeOrDuel(f, a, d)) return false;
  }
  f.stage = b.stage;
  f.actor = b.actor;
  f.battle = f.reaction = null;
  return true;
}

function attack(f, actorId, ids) {
  const a = person(f, actorId);
  check(!f.battle && f.actor === actorId && alive(a) && ['hunt', 'retry', 'extra'].includes(f.stage),
    '现在没有轮到你捕食');
  check(f.stage !== 'extra' || has(a, 8), '没有额外捕食机会');
  const limit = has(a, 13) ? 3 : 1;
  check(Array.isArray(ids) && ids.length > 0 && ids.length <= limit && new Set(ids).size === ids.length,
    limit === 3 ? '请选择一至三名不同的目标' : '请选择一名目标');
  const targets = Array.from(ids, id => person(f, id));
  check(targets.every(q => canTarget(f, a, q)), '请检查目标是否可捕食，以及对应号码卡是否充足');
  if (!freeCards(f, a)) {
    for (const q of targets) a.cards.splice(a.cards.indexOf(q.seat), 1);
  }
  const action = f.events.length;
  log(f, label(a) + (f.stage === 'extra' ? ' 额外捕食 ' : ' 捕食 ') +
    targets.map(p => label(p)).join(' → '), [a, ...targets]);
  f.battle = {action, actor:actorId, stage:f.stage, targets:[...ids], index:-1, met:[], wolves:[], follow:null, hit:null};
  return advance(f);
}

function respond(f, actorId, yes) {
  const b = f.battle;
  check(b && f.reaction && f.actor === actorId && ['goat', 'dodge', 'tail'].includes(f.stage),
    '这次响应已经结束');
  check(typeof yes === 'boolean', '请选择是否发动技能');
  const a = person(f, b.hit.attacker), d = person(f, b.hit.defender);
  const {stage, reaction} = f;
  f.reaction = null;
  if (stage === 'tail') {
    settle(f, a, d, yes);
    queueWolves(f, a, d);
  } else if (yes) {
    const to = person(f, reaction.to);
    b.hit.defender = to.id;
    b.hit.redirect = stage === 'goat' ? '替罪羊' : '闪避';
    if (stage === 'goat') {
      to.used.push(15);
      log(f, label(to) + ' 发动替罪羊，替 ' + label(d) + ' 迎战', [to, d]);
      cue(f, effect(15, to, d, '代替迎战'));
    } else {
      d.dodged = true;
      log(f, label(d) + ' 闪避，改由 ' + label(to) + ' 迎战', [d, to]);
      cue(f, effect(9, d, to, '转移攻击'));
    }
    if (!voidExtra(f, to) && !duel(f, a, to)) return false;
  } else if (!(stage === 'goat' ? dodgeOrDuel(f, a, d) : duel(f, a, d))) {
    return false;
  }
  return advance(f);
}

module.exports = {attack, respond, eliminate, compare, freeCards, canTarget};
