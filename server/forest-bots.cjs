'use strict';

// Decisions use one participant's projection. In particular, changing a seat
// never invalidates an insight or a past duel between these two players.
const {compare} = require('./forest-combat.cjs');
const {suits} = require('../public/forest-rules.js');
const has = (p, n) => p.skills.includes(n);
const unused = (p, n) => has(p, n) && !p.used.includes(n);

function ranked(view, me, options, score) {
  // Rotate equally good choices around the table. Re-evaluating a pending
  // timer must yield the same decision until the visible position changes.
  const count = view.people.length;
  const offset = (me.seat + view.n) % count;
  return options.map(p => ({p, score:score(p), distance:(p.seat - offset + count) % count}))
    .sort((a,b) => b.score - a.score || a.distance - b.distance);
}

function advantage(view, me, q, attacking) {
  const {self, people, events} = view;
  if (self.insight?.id === q.id) {
    const mine = {skills:me.skills, identity:self.identity};
    const theirs = {skills:q.skills, identity:self.insight.identity};
    const f = {count:people.length};
    return 10 * (attacking ? compare(f, mine, theirs) : -compare(f, theirs, mine));
  }
  if (self.identity === 'Joker') return attacking ? 8 : -8;
  // A previous win is evidence, not proof. Jokers and new skills can flip it.
  const last = events.findLast(e => e.kind === 'duel' &&
    e.people.some(p => p.id === me.id) && e.people.some(p => p.id === q.id));
  if (!last || !last.text.includes('战胜')) return 0;
  return last.people[0].id === me.id ? 5 : -5;
}

function hunt(view, me) {
  const {self, stage, n} = view;
  const optional = stage === 'extra' || me.defended;
  const options = view.people.filter(q => self.legal.includes(q.id) &&
    !(stage === 'extra' && (has(q, 3) || has(q, 9))) &&
    !(has(q, 2) && !has(me, 3) && self.hp === 1));
  const rankedPrey = ranked(view, me, options, q => {
    let score = advantage(view, me, q, true);
    if (!has(me, 3)) {
      if (has(q, 2)) score -= 2;
      if (has(q, 16)) score -= 3;
      if (has(q, 11) || has(q, 5)) score--;
    }
    if (has(q, 9) && !q.dodged) score--;
    if (me.wolves?.includes(q.id)) score--;
    return score;
  });
  // Avoid a known loss. If still exposed to hunger, try a riskier opponent
  // instead of paying N automatically. Reserve optional extra hits for good odds.
  const fatalHunger = stage === 'retry' && !me.defended && self.hp <= n;
  const threshold = fatalHunger ? -4 : optional || self.hp <= n ? 0 : -4;
  const targets = rankedPrey.filter(({score}, i) => score >= (i ? 0 : threshold))
    .slice(0, has(me, 13) ? 3 : 1).map(({p}) => p.id);
  return targets.length ? {op:'attack', targets} : {op:'skip'};
}

function react(view, me) {
  const {reaction, cards, hp} = view.self;
  if (view.stage === 'tail') {
    const {loss, credit = 0} = reaction;
    const spare = cards.length > 2 || has(me, 20) || view.n === 7;
    return {op:'react', yes:loss > 0 && (loss >= hp + credit || spare)};
  }
  const attacker = view.people.find(p => p.id === reaction.attacker);
  const favorable = advantage(view, me, attacker, false) > 0;
  return {op:'react', yes:view.stage === 'goat' ? favorable : !favorable};
}

function migrate(view, me) {
  const {self} = view;
  // Free up a card for our old seat in exchange for a number we cannot use.
  if (!has(me, 20) && self.cards.includes(me.seat)) {
    const options = view.people.filter(q => self.legal.includes(q.id) && !self.cards.includes(q.seat));
    const best = ranked(view, me, options, q => advantage(view, me, q, true))[0];
    if (best && best.score >= 0) return {op:'move', target:best.p.id};
  }
  return {op:'move', target:me.id};
}

// A bot values one usable card at one life. Check physical copies and the
// gross receiving cap using only our half of the exchange, before settlement.
function fair(view, me, {give, want}) {
  const {hp, cards, received} = view.self;
  if (give.hp + give.cards.length !== want.hp + want.cards.length ||
      received + give.hp > 10 || hp <= want.hp) return false;
  if (want.hp > give.hp && (has(me, 20) || hp - want.hp <= view.n + 2)) return false;
  const usable = seat => view.people.some(q => q.alive && q.id !== me.id && q.seat === seat);
  if (!give.cards.every(usable)) return false;
  const rest = cards.slice();
  for (const seat of want.cards) {
    const i = rest.indexOf(seat);
    if (i < 0) return false;
    rest.splice(i, 1);
  }
  return has(me, 20) || !want.cards.some(usable) || give.cards.length > 0 || rest.some(usable);
}

function free(view, me, botIds) {
  const {self, people} = view;
  const offer = self.offers.find(o => o.to === me.id && !botIds.has(o.from) && !o.confirmed.includes(me.id));
  if (offer) return {op:fair(view, me, offer) ? 'confirm' : 'cancel', id:offer.id, version:offer.version};
  const options = people.filter(q => q.alive && q.id !== me.id && !has(q, 3));
  if (options.length && unused(me, 1)) {
    const [best] = ranked(view, me, options, q => Number(self.cards.includes(q.seat)));
    return {op:'skill', skill:1, targets:[best.p.id]};
  }
  if (unused(me, 10)) {
    const choices = suits.slice(0, Math.floor(people.length / 3)).filter(s => s !== self.identity[0]);
    const known = options.find(q => q.id === self.insight?.id) && self.insight.identity[0];
    const suit = choices.includes(known) ? known : choices[me.seat % choices.length];
    return {op:'skill', skill:10, suit};
  }
  for (const skill of [7, 14]) {
    if (!options.length || !unused(me, skill)) continue;
    const allies = ranked(view, me, options, q => [5, 6, 8, 11, 13].filter(n => has(q, n)).length);
    const targets = allies.slice(0, skill === 14 ? 2 : 1).map(({p}) => p.id);
    return {op:'skill', skill, targets};
  }
  return me.done ? null : {op:'done', done:true};
}

function bid(view, me, round) {
  const {auction, self} = view;
  if (auction.leader === me.id || has(me, 3)) return null;
  const skill = auction.lots[auction.index];
  if (skill === 6 && self.identity === 'Joker') return null;
  const strong = [4, 5, 7, 11, 12, 13, 14, 18].includes(skill);
  const synergy = (skill === 20 && (has(me, 8) || has(me, 17) || self.cards.length <= 3)) ||
    (skill === 13 && self.identity === 'Joker') || skill === 6;
  const value = (strong ? 4 : 2) + (me.seat + skill) % 3 + (synergy ? 2 : 0);
  // Bid a bounded price once. Mutation discounts payment, never the HP cap.
  const budget = Math.min(Math.floor(self.hp / 4), self.hp - 2 * round - 5);
  if (budget < 1) return null;
  const price = Math.min(self.hp - 1, Math.min(value, budget) + (has(me, 4) ? 3 : 0));
  return price > auction.price ? {op:'bid', price} : null;
}

function choose(view, round, botIds) {
  if (!view.self || view.stage === 'ended' || !botIds.has(view.self.id)) return null;
  const me = view.people.find(p => p.id === view.self.id);
  if (!me?.alive) return null;
  if (view.stage === 'free') return free(view, me, botIds);
  if (view.stage === 'auction') return bid(view, me, round);
  if (view.actor !== me.id) return null;
  switch (view.stage) {
    case 'first': return {op:'first', target:me.id};
    case 'move': return migrate(view, me);
    case 'hunt': case 'retry': case 'extra': return hunt(view, me);
    case 'goat': case 'dodge': case 'tail': return react(view, me);
    default: return null;
  }
}

module.exports = {choose};
