'use strict';

const {randomInt, randomUUID} = require('node:crypto');
const {ESCAPE_HUNT, getGame} = require('../public/games.js');
const {validTwinRules, twinLimits} = require('../public/twin-rules.js');
const {inRange, escapeTimeRange} = require('../public/match-clock.js');
const T = require('../public/twins/core.js');
const {setClock, validClock} = require('./clock.cjs');
const initiative = require('./initiative.cjs');
const {roster} = require('./roster.cjs');

function check(ok, message, status = 409) {
  if (!ok) throw Object.assign(new Error(message), {status});
}

function selected(room) {
  return room.gameId === ESCAPE_HUNT && room.prefs?.map === 'twins';
}

function roomGame(room) {
  const game = getGame(room.gameId);
  return selected(room) ? {...game, minPlayers:twinLimits.min, maxSeats:twinLimits.max, independentBots:true} : game;
}

// The engine uses dense ids. Initiative cards use lobby seats, which can have gaps.
function current(t) {
  if (t.stage !== 'move') return 0;
  const order = t.engine.order ?? t.engine.people.map(p=>p.id);
  return order[t.ready.length] ?? 0;
}

function project(room, base) {
  const {twins:rules, autoAdvance} = room.prefs;
  if (room.phase === 'lobby') return {...base, map:'twins', twinRules:rules};
  const t = room.game.twins;
  const {engine, match, step, stage, ready, engineer, draw} = t;
  const self = base.players.findIndex(p => p.id === base.me) + 1;
  const seats = base.players.map(({seat,name,bot,avatar},i) => ({id:i+1,seat,name,bot:!!bot,avatar}));
  const snapshot = T.view(engine,self);
  for (const result of snapshot.results) {
    result.news = result.news.map(line => line.replace(/^(\d+) 号/, (_,id) => seats[id-1].seat+' 号'));
  }
  return {...base, map:'twins', round:room.round, rounds:room.rounds, deadline:room.deadline,
    ...(draw ? {initiative:{pending:draw.pending, revealed:draw.revealed}} : {}),
    remaining:room.remaining, twins:{...snapshot, match, step, stage, ready, engineer,
      turnOrder:engine.order ?? [], current:current(t),
      ...(self && t.pending?.[self] ? {plan:t.pending[self]} : {}),
      self, seats, rules, autoAdvance}};
}

// Resume older simultaneous games without discarding a submitted route.
// Only seats with a real plan have acted. Empty placeholder seats still play.
function restore(room) {
  const t = room.game.twins;
  if (!t || t.stage === 'ended') return;
  for (const p of t.engine.people) {
    if (p.shadow && !t.pending[p.id]) p.speed = p.base;
  }
  if (t.stage !== 'move' || t.engine.order) return;
  t.ready = t.ready.filter(id => t.pending[id]);
  t.engine.order = [...t.ready,...t.engine.people.map(p=>p.id).filter(id=>!t.ready.includes(id))];
}

const clocks = {build:'opening', deal:'review', talk:'talk', move:'turn', report:'review'};
function nextClock(room) {
  const t = room.game.twins;
  t.step++;
  t.opened = room.version + 1;
  const ms = t.stage === 'ended' ? null : room.durations[clocks[t.stage]] * 1000;
  setClock(room, ms, ms !== null && room.remaining !== null);
}

function enter(room, stage) {
  const t = room.game.twins;
  t.stage = stage;
  t.pending = {};
  t.ready = stage === 'build' || stage === 'talk' ?
    roster(room).flatMap((p,i) => p.bot ? [i+1] : []) : [];
  room.phase = stage === 'ended' ? 'ended' : 'twins';
  room.round = stage === 'report' ? t.engine.results.length : t.engine.round;
  nextClock(room);
}

function start(room) {
  const n = roster(room).length;
  check(n >= twinLimits.min && n <= room.capacity, '双塔逃生至少需要 2 人，可添加人机');
  const {twins, opening, talk, turn, review} = room.prefs;
  const engine = T.create({...twins, multiplayer:true, human:false, seed:randomInt(2**32), n});
  room.rounds = 6;
  room.durations = {opening, talk, turn, review};
  room.game = {twins:{match:randomUUID(), step:0, engine, engineer:0}};
  enter(room,'build');
}

function beginRound(room) {
  const t = room.game.twins;
  if (!room.players.size) {
    t.engine.order = initiative.shuffle(t.engine.people.map(p=>p.id));
    return enter(room,'move');
  }
  delete t.engine.order;
  t.draw = initiative.deal(room);
  enter(room,'deal');
}

function finishTurn(room,id) {
  const t = room.game.twins;
  t.ready.push(id);
  nextClock(room);
}

function advance(room) {
  const t = room.game.twins;
  if (t.stage === 'report') return beginRound(room);
  if (t.stage === 'talk') return enter(room,'move');
  if (t.stage === 'build') {
    check(t.ready.length === t.engine.people.length, '请等待所有玩家确认出生地和加点');
    T.open(t.engine);
    t.engineer = t.engine.people.find(p => p.slots)?.id ?? 0;
    return beginRound(room);
  }
  check(t.stage === 'move', '请等待所有玩家抽取顺位卡');
  const id = current(t);
  if (id) {
    check(roster(room)[id-1].bot, '请等待当前玩家完成行动');
    t.pending[id] = T.botMove(t.engine,t.engine.people[id-1]);
    return finishTurn(room,id);
  }
  // Never fall through to the engine's simulation defaults on a live seat.
  check(t.engine.people.every(p=>t.pending[p.id]), '还有玩家没有完成行动');
  T.step(t.engine,null,t.pending);
  enter(room,t.engine.ended ? 'ended' : 'report');
}

function act(room, me, data) {
  const t = room.game.twins;
  const {op, expectedVersion:v} = data;
  check(data.match === t.match && data.step === t.step && Number.isSafeInteger(v) &&
    v >= t.opened && v <= room.version, '对局已更新，请核对当前阶段');
  if (op === 'advance') {
    check(me === 'host', '只有房主可以推进', 403);
    check(!data.force, '请等待玩家本人操作');
    check(v === room.version, '进度已更新，请重新确认');
    return advance(room);
  }
  check(room.players.has(me), '只有玩家能提交自己的选择', 403);
  const all = roster(room), id = all.findIndex(p => p.id === me) + 1;
  const editing = t.ready.includes(id);
  if (t.stage === 'deal' && op === 'draw') {
    const order = initiative.draw(room,t.draw,me,data.back);
    if (!order) { t.ready.push(id); return; }
    t.engine.order = order.map(seat => all.findIndex(p => p.seat === seat)+1);
    return enter(room,room.prefs.skipDiscussion ? 'move' : 'talk');
  }
  if (t.stage === 'talk' && op === 'talk') {
    if (data.withdraw === true) t.ready = t.ready.filter(i=>i!==id);
    else if (!editing) t.ready.push(id);
    return;
  }
  const build = op === 'build' && t.stage === 'build';
  check(build || (current(t) === id && ['move','vote','done','scout'].includes(op)),
    '请在自己的行动阶段操作');
  check((build && !editing) || v === room.version, '操作已更新，请重新确认');
  const plan = t.pending[id], g = t.engine;
  if (op === 'move' || op === 'scout') check(!plan, '已经抵达目的地');
  if (op === 'vote' || op === 'done') check(plan, '请先确认移动');
  const voteRequired = plan && !g.people[id-1].shadow && T.voteOptions(g).length > 0;
  if (op === 'done') {
    check(!voteRequired || plan.vote, '请选择毒气楼层');
    return finishTurn(room,id);
  }
  if (op === 'vote') check(voteRequired, '本轮无需投票');
  try {
    if (op === 'scout') {
      T.scout(g,data.to,id);
      return me;
    }
    if (build) {
      T.configure(g,id,data.build);
      if (!editing) t.ready.push(id);
    } else if (op === 'move') {
      check(data.move?.vote === undefined, '抵达后再选择毒气楼层',400);
      check(!data.move?.inspect, '请先单独查看库存',400);
      t.pending[id] = T.validate(g,id,data.move);
    } else {
      plan.vote = T.validateVote(g,id,data.vote);
    }
  } catch (err) {
    throw Object.assign(err, {status:400});
  }
}

function valid(state, players) {
  const {prefs, game, phase, round, rounds, capacity, examples} = state;
  if (!validTwinRules(prefs.twins) || prefs.rounds !== 6 || typeof prefs.autoAdvance !== 'boolean' ||
      !Object.values(clocks).every(k => inRange(prefs[k],escapeTimeRange)) ||
      state.guided || state.sheets.size || rounds !== 6 || !validClock(state, phase === 'twins') ||
      !Object.keys(game).every(key => ['twins','avatarRevision'].includes(key))) return false;
  const seats = roster({players, examples});
  if (seats.length > capacity || seats.some(p => p.seat > capacity) ||
      new Set(seats.map(p => p.id)).size !== seats.length ||
      examples.some(p => !p.bot || !p.ready || typeof p.name !== 'string' || typeof p.id !== 'string')) return false;
  const t = game.twins;
  if (phase === 'lobby') return round === 0 && !t;
  if (!t || !['twins','ended'].includes(phase) || seats.length < twinLimits.min) return false;
  const {match, step, opened, engine:g, stage, ready, pending} = t;
  const ended = phase === 'ended', choosing = !ended && stage !== 'report';
  const validId = id => Number.isInteger(id) && id >= 1 && id <= seats.length;
  const validIds = list => Array.isArray(list) && list.every(validId) && list.length === new Set(list).size;
  if (!validIds(ready) || !pending || typeof pending !== 'object') return false;
  if (g?.order !== undefined && (!validIds(g.order) || g.order.length !== seats.length)) return false;
  if (stage === 'deal' || stage === 'talk') {
    const draw = t.draw;
    if (!draw || draw.pending !== (stage === 'deal') || !validIds(draw.deck) || draw.deck.length !== seats.length ||
        !Array.isArray(draw.revealed) || !validIds(draw.revealed.map(r=>r.rank)) ||
        !draw.revealed.every(r=>draw.deck[r.back] === r.rank && seats.some(p=>p.seat===r.seat)) ||
        new Set(draw.revealed.map(r=>r.seat)).size !== draw.revealed.length) return false;
    if (stage === 'deal' ? ready.length !== draw.revealed.length : !g.order || draw.revealed.length !== seats.length) return false;
  }
  if (stage === 'move' && g?.order && !ready.every((id,i)=>g.order[i]===id && pending[id])) return false;
  return typeof match === 'string' && match && Number.isSafeInteger(step) && step > 0 &&
    Number.isSafeInteger(opened) && opened <= state.version && (ended ? stage === 'ended' : Object.hasOwn(clocks,stage)) &&
    g?.cfg?.multiplayer === true && g.cfg.n === seats.length && g.ended === ended &&
    Boolean(g.opening) === (stage !== 'build') && (t.engineer === 0 || validId(t.engineer)) &&
    g.people.length === seats.length && g.people.every((p,i) => p.id === i+1 && T.ids.includes(p.loc) &&
      Number.isInteger(p.hp) && Array.isArray(p.bag)) &&
    Number.isInteger(round) && round >= 1 && round <= rounds && g.round === round + Number(stage === 'report') &&
    g.log.length === round - Number(choosing) && g.results.length === g.log.length &&
    (choosing || !ready.length) &&
    (!['build','talk'].includes(stage) || seats.every((p,i) => !p.bot || ready.includes(i+1))) &&
    Object.keys(pending).every(id => stage === 'move' && (ready.includes(+id) || current(t)===+id) &&
      T.ids.includes(pending[id]?.to));
}

module.exports = {selected, roomGame, project, start, act, advance, valid, current, restore};
