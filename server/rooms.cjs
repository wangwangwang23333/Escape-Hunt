'use strict';
const exchange = require('./forced-exchange.cjs');

const { randomBytes, randomInt, randomUUID } = require('node:crypto');
const sheets = require('./sheets.cjs');
const initiative = require('./initiative.cjs');
const {shuffle} = initiative;
const {roster} = require('./roster.cjs');
const twins = require('./twins.cjs');
const {validTwinRules} = require('../public/twin-rules.js');
const flow = require('./flow.cjs');
const {setClock, restoreClock, adjustClock} = require('./clock.cjs');
const {escapeTimes:DEFAULT_TIMES, openingSeconds:OPENING_TIME, escapeTimeRange, inRange, remainingAt} = require('../public/match-clock.js');
const {segmentTime} = require('../public/recap-time.js');
const bots = require('./bots.cjs');
const {readBotSettings, configureBots} = require('./bot-style.cjs');
const trades = require('./bot-trade.cjs');
const journey = require('./journey.cjs');
const records = require('./personal-records.cjs');
const access = require('./access.cjs');
const starwar = require('./starwar.cjs');
const starSettings = require('./star-settings.cjs');
const starNotes = require('./star-notes.cjs');
const forestNotes = require('./forest-notes.cjs');
const starBots = require('./star-bots.cjs');
const forest = require('./forest.cjs');
const {defaultForestRules, validForestPrefs} = require('../public/forest-rules.js');
const sports = require('./sports.cjs');
const { defaultSportRules, sportIntermissionSeconds } = require('../public/sport-rules.js');
const { playbackMs } = require('../public/sport-timing.js');
const { plazaEnabled } = require('./plaza.cjs');
const { over, restoreDraws } = require('./stock.cjs');
const { DEFAULT_GAME, ESCAPE_HUNT, STARWAR, SPORTS, FOREST, getGame } = require('../public/games.js');
const { DEMO_SEATS, recommendedJobs, jobsFor } = require('../public/seats.js');
const LOBBY_ACTIONS = new Set(['avatar', 'seat', 'ready', 'leave', 'remove', 'recovery', 'settings', 'capacity', 'undo', 'redo']);
const IDLE_LIMIT = 12 * 60 * 60 * 1000;
const REQUEST_LIFETIME = 90_000;
const SPORT_RECONNECT_MS = 180_000;
const ATTEMPT_WINDOW = 60_000;
const HISTORY_LIMIT = 160;
const FLOORS = ['2F', '1F', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7'];
const BOT_NAMES = ['小林', '阿夏', '可可', '松子', '北辰', '青禾', '小乔', '阿乐', '风铃', '星河', '山竹', '木棉', '小满', '飞羽'];
const AVATAR_UPDATE = Symbol('avatarUpdate');

function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

function field(value, label, limit) {
  const text = typeof value === 'string' ? value.normalize('NFC').trim() : '';
  check(text && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text),
    '请输入有效的' + label);
  check([...text].length <= limit, label + '最多 ' + limit + ' 个字');
  return text;
}

function multiline(value, label, limit) {
  check(typeof value === 'string' && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value),
    '请输入有效的' + label);
  const text = value.replace(/\r\n?/g, '\n');
  check([...text].length <= limit, label + '最多 ' + limit + ' 个字');
  return text;
}

function issueKey(room, id) {
  const key = randomBytes(32).toString('hex');
  if (id !== 'host') {
    // Avoid another occupied seat's PIN and recently invalidated PINs,
    // including seats vacated and immediately claimed by somebody else.
    const used = new Set([...room.pins.values(), ...room.retiredPins]);
    let pin;
    do { pin = String(randomInt(100000, 1000000)); } while (used.has(pin));
    room.pins.set(id, pin);
  }
  room.keys.set(key, id);
  return key;
}

function bearer(req) {
  return /^Bearer ([a-f0-9]{64})$/i.exec(req.headers.authorization)?.[1];
}

function identity(room, req) {
  if (req.headers.authorization == null) return null;
  const me = room.keys.get(bearer(req));
  check(me, '身份已失效，请重新加入', 401);
  return me;
}

// A host can skip an absent player's move or vote, but cannot commit a
// partial draw or let excess equipment take part in a fight. Never include
// card names, the type of draw or the player's location in the host message.
function inventoryBlocker(room) {
  if (!room.guided || !['talk','turn'].includes(room.phase)) return '';
  const pending = [];
  for (const s of room.sheets.values()) {
    if (s.shadow) continue;
    const finished = room.phase === 'turn' && room.finished.includes(s.seat);
    if (room.phase === 'turn' && s.seat !== room.current && !finished) continue;
    // A completed exchange can split a package or remove a pocket. That
    // excess is handled in the next preparation, never on another seat's turn.
    if (!s.goldOpen && !s.choices?.length && (!over(s) || finished&&s.swapResult?.success)) continue;
    // An older save may already have skipped an unfinished inventory.
    if (finished) return '请先撤销到 ' + s.seat + ' 号的行动，让玩家回座处理背包。';
    pending.push(s.seat);
  }
  return pending.length ? pending.join('、') + ' 号还没整理好背包。请让玩家回座处理，或撤销到操作前。' : '';
}

// Room identity and recovery are shared. Add match data only for the owning game.
function project(room, me) {
  const base = {
    code: room.code, gameId: room.gameId, me, version: room.version, phase: room.phase, capacity: room.capacity, players: roster(room),
    ...(room.access ? {passwordRequired:true} : {}),
    ...(plazaEnabled(room) ? {plaza:true} : {}),
    ...(room.game.avatarRevision ? {avatarRevision:room.game.avatarRevision} : {}),
    ...(room.pins.has(me) ? { recoveryCode: room.pins.get(me) } : {}),
    ...(me === 'host' ? {
      ...(room.phase === 'lobby' ? {prefs: room.prefs ?? null} : {}),
      undoLabel: room.undo.at(-1)?.label || '', redoLabel: room.redo.at(-1)?.label || '',
      savedAt: room.savedAt ?? null,
      recoveryRequests: [...room.requests.values()]
      .filter(r => !r.approved && r.expires > Date.now())
      .map(({id, seat, expires}) => ({id, seat, expires})) } : {})
  };
  if (twins.selected(room)) return twins.project(room,base);
  if (room.gameId === ESCAPE_HUNT) return projectEscapeHunt(room, me, base);
  if (room.gameId === FOREST) {
    base.forestRules = room.prefs?.forest ?? defaultForestRules;
    if (room.phase === 'lobby') return base;
    const view = forest.project(room.game.forest, me);
    if (view.self) view.self.notebook = room.personal.get(me)?.notebook ?? forestNotes.blank(view.match);
    return {...base, round:room.round, rounds:4, deadline:room.deadline, remaining:room.remaining, forest:view};
  }
  if (room.gameId === SPORTS) {
    if (room.phase === 'lobby') return {...base, sportRules:room.prefs?.sport ?? defaultSportRules};
    if (me === 'host') base.offlineSeats = offlineSportSeats(room);
    return {...base, round:room.round, rounds:room.rounds, deadline:room.deadline, remaining:room.remaining,
      sport:sports.project(matchWithBots(room, base.players), me)};
  }
  if (room.gameId === STARWAR) {
    base.starRules = starSettings.rules(room);
    if (room.phase === 'lobby') return base;
    const star = starwar.project(room, me);
    if (star.self) star.self.notebook = room.personal.get(me)?.notebook ?? starNotes.blank();
    return {...base, round:room.round, rounds:room.rounds, star, deadline:room.deadline, remaining:room.remaining};
  }
  return base;
}

function projectEscapeHunt(room, me, base) {
  const byPlayer = room.game.publicJobSeats;
  const players = base.players.map(p => byPlayer?.has(p.id) ? {...p, job:byPlayer.get(p.id)} : p);
  const demo = room.examples.length > 0 && !room.players.size;
  const checks = room.guided ? sheets.summary(room) : null;
  // A pending reply is private. Only the host needs to see why settlement is waiting.
  const swapPending=room.phase==='turn' && !!checks?.warning;
  if (swapPending && me !== 'host') checks.warning = '';
  const advanceBlocked = me === 'host' && inventoryBlocker(room);
  const journeys = journey.view(room);
  const playback = room.phase === 'playback' ? room.game.playback : null;
  const discussion = flow.discussion(room);
  // The next prompt already exists server-side. Don't invite submissions or
  // reveal the coming die, its owner or its target until the host opens it.
  if (playback) Object.assign(checks, {rations:null, items:null, dice:null});
  return {
    ...base, players, demo, capacity: demo ? DEMO_SEATS : room.capacity,
    ...(advanceBlocked ? {advanceBlocked} : {}),
    round: room.round, rounds: room.rounds,
    order: room.game.openingPending ? players.map(p => p.seat) : room.order,
    ...(room.game.initiative ? { initiative: {
      pending:room.game.initiative.pending,
      revealed:room.game.initiative.revealed
    } } : {}),
    current: room.current, finished: room.finished,
    durations: room.durations, deadline: room.deadline, remaining: room.remaining,
    flags: room.flags, notice: room.notice, history: room.history,
    guided: room.guided, step: room.step,
    ...(room.game.autoAdvance ? {autoAdvance:true} : {}),
    ...(room.game.skipDiscussion ? {skipDiscussion:true} : {}),
    ...(discussion ? {discussion} : {}),
    ...(swapPending ? {swapPending:true} : {}),
    ...(room.game.publicJobs ? {publicJobs: room.game.publicJobs} : {}),
    ...(room.guided ? {steps: sheets.steps(room), checks} : {}),
    ...(playback ? {playback: {from:playback.from, to:playback.to, next:playback.next}} : {}),
    ...(room.phase === 'review' && room.game.playedThrough ? {playedThrough:room.game.playedThrough} : {}),
    ...(journeys ? {journeys} : {}),
    ...(room.guided && room.players.has(me) ? {sheet: {...sheets.view(room, me),records:records.view(room, me)}} : {}),
    ...(room.players.has(me) ? { private: room.personal.get(me) || {job:'', notes:''} } : {})
  };
}

function checkSeat(room, seat) {
  const {maxSeats} = twins.roomGame(room);
  check(Number.isInteger(seat) && seat >= 1 && seat <= maxSeats, '请选择 1 至 ' + maxSeats + ' 号座位');
}

function findSeat(room, seat, id) {
  const taken = new Set(roster(room).filter(p => p.id !== id).map(p => p.seat));
  if (seat == null) {
    seat = 1;
    while (taken.has(seat)) seat++;
  }
  checkSeat(room, seat);
  if (room.gameId === FOREST || twins.selected(room)) check(seat <= room.capacity, '请选择 1 至 ' + room.capacity + ' 号座位');
  check(!taken.has(seat), '这个座位刚被选走，请换一个', 409);
  return seat;
}

function setAvatar(player, avatar) {
  check(typeof avatar === 'string' && /^(?:default|original-(?:[1-9]|10)|(?:toon|meme)-(?:[1-9]|1[0-2]))$/u.test(avatar),
    '请选择列表中的头像');
  if (avatar === 'default') delete player.avatar;
  else player.avatar = avatar;
}

function join(room, data) {
  check(room.phase === 'lobby', '本轮已开始，请等房主返回大厅', 409);
  check(roster(room).length < room.capacity, '房间已满', 409);
  const name = field(data.name, '昵称', 12);
  const duplicate = roster(room).some(p => p.name.toLowerCase() === name.toLowerCase());
  check(!duplicate, '昵称已被使用，请换一个', 409);
  const id = randomUUID();
  const player = { id, name, seat: findSeat(room, data.seat), ready: false, score: 0 };
  if (Object.hasOwn(data, 'avatar')) setAvatar(player, data.avatar);
  room.players.set(id, player);
  clearSteps(room);
  return issueKey(room, id);
}

// Automated seats have public IDs, but no device key, PIN or private notes.
function addBots(room, data) {
  requirePhase(room, 'lobby');
  check(twins.roomGame(room).independentBots || room.players.size, '请至少一位真人入座后再添加人机', 409);
  check(roster(room).length < room.capacity, '房间已满', 409);
  const fill = data.type === 'fillBots';
  do {
    const seat = findSeat(room, fill ? null : data.seat);
    const base = '人机·' + BOT_NAMES[seat - 1];
    let name = base;
    for (let i = 2; roster(room).some(p => p.name === name); i++) name = base + i;
    room.examples.push({id:randomUUID(), name, seat, ready:true, score:0, bot:true});
  } while (fill && roster(room).length < room.capacity);
  if (!twins.roomGame(room).independentBots) clearSteps(room);
}

function revokeKeys(room, id) {
  for (const [key, owner] of room.keys) {
    if (owner === id) room.keys.delete(key);
  }
  if (room.pins.has(id)) {
    room.retiredPins.push(room.pins.get(id));
    if (room.retiredPins.length > twins.roomGame(room).maxSeats * 2) room.retiredPins.shift();
    room.pins.delete(id);
  }
}

function dropRequest(room, r) {
  clearTimeout(r.timer);
  room.requests.delete(r.ticket);
}

function cancelRequests(room, id) {
  for (const r of room.requests.values()) {
    if (r.owner !== id) continue;
    // Timer cleanup follows the successful commit of the replacement state.
    room.requests.delete(r.ticket);
    return !r.approved;
  }
  return false;
}

function remove(room, id) {
  const bot = room.examples.findIndex(p => p.bot && p.id === id);
  if (bot !== -1) {
    room.examples.splice(bot, 1);
    if (!twins.roomGame(room).independentBots) clearSteps(room);
    return;
  }
  check(room.players.delete(id), '该玩家已离开', 409);
  if (!twins.roomGame(room).independentBots && !room.players.size) room.examples = [];
  room.personal.delete(id);
  clearSteps(room);
  revokeKeys(room, id);
  cancelRequests(room, id);
}

// Limit by physical seat, including clients behind a shared network address.
function checkAttempts(room, key) {
  const recent = (room.attempts.get(key) || []).filter(t => t > Date.now() - ATTEMPT_WINDOW);
  check(recent.length < 5, '尝试次数过多，请一分钟后再试', 429);
  room.attempts.set(key, recent);
  return recent;
}

function requestSeat(room, player) {
  const seat = player.seat;
  for (const r of room.requests.values()) {
    if (r.expires <= Date.now()) dropRequest(room, r);
    else check(r.seat !== seat, '这个座位已有回座申请，请等房主处理', 409);
  }
  checkAttempts(room, 'request:' + seat).push(Date.now());
  const ticket = randomBytes(32).toString('hex');
  const used = new Set([...room.requests.values()].map(r => r.verify));
  let verify;
  do { verify = String(randomInt(1000, 10000)); } while (used.has(verify));
  const expires = Date.now() + REQUEST_LIFETIME;
  const r = { ticket, id: randomUUID(), owner: player.id, seat, verify, expires, approved: false };
  r.timer = setTimeout(() => {
    const current = room.requests.get(ticket);
    if (!current) return;
    dropRequest(room, current);
    if (!current.approved) update(room, 'host');
  }, REQUEST_LIFETIME).unref();
  room.requests.set(ticket, r);
  update(room, 'host');
  return { ticket, verify, expires };
}

function reviewRequest(room, data) {
  check(typeof data.approve === 'boolean', '请选择同意或拒绝');
  const r = [...room.requests.values()].find(r => r.id === data.id);
  check(r && !r.approved && r.expires > Date.now() &&
    room.players.get(r.owner)?.seat === r.seat, '申请已过期，请重新申请', 410);
  if (data.approve) {
    const attempts = checkAttempts(room, 'verify:' + r.seat);
    if (data.verify !== r.verify) {
      attempts.push(Date.now());
      check(false, '核验数字不正确，请查看申请人的手机', 403);
    }
    // Invalidate the old device now, even if the requester stops polling.
    r.approved = true;
    revokeKeys(room, r.owner);
    return [r.owner, 'host'];
  }
  room.requests.delete(r.ticket);
  return 'host';
}

function reclaim(room, id, change) {
  // The check, ticket consumption and key rotation run without yielding.
  let token;
  change(room, draft => {
    const notifyHost = cancelRequests(draft, id);
    revokeKeys(draft, id);
    token = issueKey(draft, id);
    return notifyHost ? [id, 'host'] : id;
  });
  room.attempts.delete('pin:' + room.players.get(id).seat);
  if (syncSportPresence(room, id)) update(room, 'host');
  return { token, state: project(room, id) };
}

function recover(room, data, change) {
  if ('ticket' in data) {
    const r = room.requests.get(data.ticket);
    check(r && r.expires > Date.now() && room.players.get(r.owner)?.seat === r.seat,
      '申请已结束，请重新申请', 410);
    if (data.cancel === true) {
      dropRequest(room, r);
      if (!r.approved) update(room, 'host');
      return { cancelled: true };
    }
    return r.approved ? reclaim(room, r.owner, change) : { pending: true };
  }
  const {seat, code} = data;
  checkSeat(room, seat);
  // Only this roster contains authenticated, human seats. Automated seats are kept
  // in a separate list and can never receive credentials.
  const player = [...room.players.values()].find(p => p.seat === seat);
  check(player, '请选择已入座的真人座位', 403);
  if (data.request === true) {
    check(room.phase!=='forest','对局中请使用个人回座码',403);
    return requestSeat(room, player);
  }
  check(typeof code === 'string' && /^\d{6}$/.test(code), '请输入六位回座码');
  const attempts = checkAttempts(room, 'pin:' + seat);
  if (code !== room.pins.get(player.id)) {
    attempts.push(Date.now());
    check(false, '座位或回座码不正确', 403);
  }
  return reclaim(room, player.id, change);
}

function requirePhase(room, ...phases) {
  check(phases.includes(room.phase), '房间状态已更新，请重试', 409);
}

function reset(room) {
  Object.assign(room, {
    capacity: room.capacity ?? twins.roomGame(room).defaultCapacity,
    phase: 'lobby', round: 0, rounds: room.gameId === ESCAPE_HUNT ? 6 : 0, order: [], current: null, finished: [],
    guided: false, step: 0, sheets: new Map(), report: [], hazards: [], game: {},
    deadline: null, remaining: null, durations: {...DEFAULT_TIMES},
    flags: [], notice: '', history: [], examples: []
  });
  room.personal.clear();
  for (const p of room.players.values()) {
    p.score = 0;
    p.ready = false;
  }
}

// A manual step in a paused automatic game must not re-arm the scheduler.
function enter(room, phase, current = null, paused = room.game.autoAdvance && room.remaining!==null) {
  room.phase = phase;
  room.current = current;
  const {game:g,durations} = room;
  const opening = room.guided && phase==='talk' && room.round===1 && !g.opening && !g.initiative?.pending;
  const drawOrPrep = phase==='talk' && (g.initiative?.pending || g.skipDiscussion);
  const seconds = opening ? durations.opening ?? durations.talk
    : drawOrPrep ? durations.review : durations[phase] ?? durations.review;
  const untimed = phase==='ended' || (phase==='playback' && !g.autoAdvance);
  const duration = g.autoAdvance && (phase==='playback' || phase==='review')
    ? segmentTime(room.report,g.playedThrough||0) : seconds*1000;
  setClock(room, untimed ? null : duration, paused);
  if (g.autoAdvance && phase==='talk') g.discussionOpenedAt=room.version+1;
}

// A fixed shuffled deck is private until each back is selected. Seat order
// remains the neutral projection throughout preparation and the deal.
function beginDeal(room) {
  const seats=roster(room).map(p=>p.seat);
  room.order=seats;
  room.game.initiative=initiative.deal(room);
  enter(room,'talk');
}
function takeInitiative(room,me,data) {
  requirePhase(room,'talk');
  const draw=room.game.initiative, host=me==='host';
  check(draw?.pending && data.round===room.round,'顺位抽取阶段已结束，请刷新',409);
  check(Number.isSafeInteger(data.expectedVersion) && data.expectedVersion>=draw.openedAt &&
    data.expectedVersion<=room.version && (!host || data.expectedVersion===room.version),
    '房间已更新，请核对顺位卡',409);
  const order=initiative.draw(room,draw,me,data.back);
  if(!order)return;
  room.order=order;
  enter(room,'talk',null,room.remaining!==null);
  botDiscussion(room);
}

// The order is final only when all initiative cards are revealed. Reordering
// first avoids invalidating an exchange proposed by the same bot group.
function botDiscussion(room){
  if (!room.guided || !room.examples.some(p=>p.bot) ||
      room.game.openingPending || room.game.initiative?.pending) return;
  bots.prioritize(room);
  if (!room.game.skipDiscussion) trades.propose(room);
}

function beginRound(room) {
  room.round++;
  room.step = 0;
  delete room.game.playback;
  delete room.game.playedThrough;
  if (room.guided) {
    sheets.onRound(room);
    journey.begin(room);
  }
  room.order = shuffle(roster(room).map(p => p.seat));
  room.finished = [];
  room.notice = '';
  enter(room, 'talk');
  if (room.guided) bots.prepare(room);
  if(room.game.dealEachRound&&!room.game.openingPending)beginDeal(room);
  else botDiscussion(room);
}

function readDurations(times, includeOpening) {
  const durations = {};
  for (const stage of Object.keys(DEFAULT_TIMES)) {
    const n = times?.[stage];
    check(inRange(n, escapeTimeRange), '各阶段须为 15 至 1800 秒的整数');
    durations[stage] = n;
  }
  if (includeOpening) {
    // Older clients set only talk for every discussion, including round one.
    const opening = Object.hasOwn(times, 'opening') ? times.opening : durations.talk;
    check(inRange(opening, escapeTimeRange), '首轮准备须为 15 至 1800 秒的整数');
    durations.opening = opening;
  }
  return durations;
}

function readJobs(values, count, guided = false) {
  check(Array.isArray(values), '职业清单格式无效');
  const jobs = [...new Set(values.map(value => field(value, '职业名', 64)))];
  check(!jobs.length || jobsFor({guided, jobs}, count).length >= count, '不同的职业名数量须不少于入座人数');
  return jobs;
}

function readSettings(room, prefs) {
  if (room.gameId === FOREST) {
    check(validForestPrefs(prefs), '请核对森林之战的设置，时限为 1～3600 秒，动画为 0.5～10 秒');
    // Older lobbies only edit shared settings. Preserve this room's timers.
    const rules = prefs.forest ?? room.prefs?.forest;
    return rules ? {plaza:prefs.plaza,forest:rules} : {plaza:prefs.plaza};
  }
  if (room.gameId === SPORTS) {
    check(sports.validPrefs(prefs), '请检查场数、赛道组合、布局和卡池');
    const sport = prefs.sport ?? room.prefs?.sport;
    return sport ? {plaza:prefs.plaza, sport} : {plaza:prefs.plaza};
  }
  if (room.gameId === STARWAR) {
    check(starSettings.validPrefs(prefs), '请检查星际之战设置，各阶段时长为 0～3600 秒，初始金币为 0～999，每轮行动点为 1～8');
    // A previous client can still change the password or plaza without
    // resetting any custom rules configured from another device.
    const star = prefs.star ?? room.prefs?.star;
    return star ? {plaza:prefs.plaza, star} : {plaza:prefs.plaza};
  }
  if (room.gameId !== ESCAPE_HUNT) {
    check(typeof prefs?.plaza === 'boolean' && Object.keys(prefs).length === 1, '请仅设置是否开启游戏大厅');
    return {plaza:prefs.plaza};
  }
  check(prefs && typeof prefs.guided === 'boolean' && typeof prefs.showJobs === 'boolean', '请确认主持模式和职业公开设置');
  const {guided, rounds, opening, showJobs, showJobSeats, plaza, map} = prefs;
  const dual = map === 'twins';
  check(map === undefined || map === 'classic' || dual, '请选择有效的地图');
  if (dual || prefs.twins !== undefined) check(validTwinRules(prefs.twins), '请核对双塔机制设置');
  if (dual) check(guided && rounds === 6 && typeof prefs.autoAdvance === 'boolean', '双塔逃生为 6 轮，请核对自动推进设置');
  if (!dual && twins.selected(room)) check(room.players.size || !room.examples.length,
    '经典地图需要真人入座，请先移除人机或邀请玩家', 409);
  check(plaza === undefined || typeof plaza === 'boolean', '请确认是否开启游戏大厅');
  check(showJobSeats === undefined || typeof showJobSeats === 'boolean', '请确认是否公开每位玩家的职业');
  check(guided || !room.examples.length, '人机需要职业版模式，请先移除人机', 409);
  check(Number.isInteger(rounds) && rounds >= 1 && rounds <= 12, '轮数须为 1 至 12 的整数');
  check(opening !== undefined, '请填写首轮准备时长');
  const durations = readDurations(prefs, true);
  const jobs = readJobs(prefs.jobs, dual ? 0 : roster(room).length, guided);
  check(jobs.join('\n').length <= 1600, '候选职业清单过长');
  check(!guided || jobs.every(sheets.knownJob), '候选职业须使用手册中的名称');
  return {guided, rounds, ...durations, jobs, showJobs, ...readBotSettings(prefs), ...flow.options(prefs),
    ...(map ? {map} : {}), ...(prefs.twins ? {twins:prefs.twins} : {}),
    ...(plaza===undefined ? {} : {plaza}),
    ...(showJobSeats === undefined ? {} : {showJobSeats:showJobs && showJobSeats})};
}

function start(room, data) {
  requirePhase(room, 'lobby');
  const demo = data.type === 'demo';
  const players = roster(room);
  check(demo ? !players.length : room.players.size > 0,
    demo ? '演示需要空大厅' : '请先邀请至少一位玩家入座', 409);
  check(!room.examples.length || data.guided === true, '人机需要开启自动游戏', 409);
  // Omitted jobs use the same preset as the lobby. An explicit [] selects all jobs.
  const candidates = data.guided === true && data.jobs === undefined ? recommendedJobs : data.jobs;
  const botJobs = new Map();
  const dealt = new Map();
  const rounds = demo && data.rounds === undefined ? room.rounds : data.rounds;
  const defaults = (demo || data.guided === true) && data.durations === undefined;
  const times = defaults ? {...DEFAULT_TIMES, opening:OPENING_TIME} : data.durations;
  check(Number.isInteger(rounds) && rounds >= 1 && rounds <= 12, '轮数须为 1 至 12 的整数');
  const durations = readDurations(times, data.guided === true);
  if (demo) {
    room.examples = BOT_NAMES.slice(0, DEMO_SEATS).map((name, i) => ({
      id: randomUUID(), seat: i + 1, name, ready: true, score: 0
    }));
    if (data.guided === true && candidates?.length) {
      const jobs = readJobs(candidates, room.examples.length);
      check(jobs.every(sheets.knownJob), '候选职业须使用手册中的名称');
      shuffle(jobs);
      room.examples.forEach(({id}, i) => botJobs.set(id, jobs[i]));
    }
  } else if (candidates !== undefined) {
    const pool = readJobs(candidates, players.length, data.guided);
    const jobs = jobsFor({guided:data.guided, jobs:pool}, players.length);
    if (jobs.length) {
      shuffle(jobs);
      players.forEach(({id,bot}, i) => {
        if (data.guided !== true && data.showJobs === true) dealt.set(id, jobs[i]);
        if (bot) botJobs.set(id, jobs[i]);
        else room.personal.set(id, {job: jobs[i], notes: room.personal.get(id)?.notes || ''});
      });
    }
  }
  if (data.guided === true && !demo && !candidates?.length) {
    // Free-form lobby notes never determine the automatic deal.
    for (const {id} of room.players.values()) room.personal.set(id, {job:'', notes:room.personal.get(id)?.notes || ''});
  }
  room.rounds = rounds;
  room.durations = durations;
  room.guided = data.guided === true;
  room.report = [];
  room.hazards = [];
  room.sheets = new Map();
  room.game = {};
  const controls={...flow.options(room.prefs||{}),...flow.options(data)};
  if (room.guided && !demo && room.players.size) {
    Object.assign(room.game,controls);
    // New flow options imply the full phone workflow even if the caller
    // omits legacy feature flags. Existing clients retain their explicit flags.
    const enabled=key=>data[key]===true ||
      (data[key]===undefined && (controls.autoAdvance || controls.skipDiscussion));
    if(enabled('interactive'))room.game.interactive=true;
    if(enabled('itemStage'))room.game.itemStage=true;
    if(enabled('openingBattle'))room.game.openingPending=true;
    if(enabled('initiative'))room.game.dealEachRound=true;
  }
  configureBots(room, data);
  if (room.guided) sheets.init(room, botJobs);
  if (data.showJobs === true) {
    // Snapshot the deal once. Never derive public roles from editable notes.
    if (room.guided) for (const [id, sheet] of room.sheets) dealt.set(id, sheet.job);
    if (dealt.size) {
      room.game.publicJobs = [...new Set(dealt.values())].sort();
      if (data.showJobSeats === true) room.game.publicJobSeats = dealt;
    }
  }
  beginRound(room);
}

function record(room) {
  return {
    round: room.round, notice: room.notice, flags: [...room.flags],
    ...(room.guided ? {report: structuredClone(room.report)} : {}),
    ...(room.guided && room.game.hpSteps?.length ? {hpSteps: structuredClone(room.game.hpSteps)} : {}),
    scores: roster(room).map(({seat, score}) => ({seat, score}))
  };
}

// Compare the rendered turn before applying any change, including a forced skip.
function checkPosition(room, data, required = false) {
  for (const key of ['round', 'phase', 'current']) {
    if (required || key in data) check(room[key] === data[key], '当前阶段或座位已变，请刷新后重试', 409);
  }
}

// A checkpoint never stores credentials, live requests or sockets. Personal
// ledgers stay server-side and are projected only to the authenticated owner.
function clearSteps(room) {
  room.undo = [];
  room.redo = [];
}

function stepLabel(room, type, seatNumber) {
  if (type === 'settings' && room.gameId !== ESCAPE_HUNT) return '修改大厅设置';
  if (type === 'star') return '星际之战操作';
  if (type === 'sport') return '比赛操作';
  if (type === 'advance' && room.game.openingPending) return '出生战斗';
  if(type==='initiative')return seatNumber ? seatNumber+' 号抽取顺位卡' : '房主代抽顺位';
  // Identify the turn without revealing what a player did in private.
  if (type === 'sheet') return '第 ' + room.round + ' 轮 · ' + String(seatNumber).padStart(2, '0') + ' 号的操作';
  if (type === 'discussion') return seatNumber + ' 号的讨论确认';
  if (type === 'ration') return seatNumber + ' 号确认水粮';
  if (type === 'items') return seatNumber + ' 号确认道具';
  if (type === 'roll') return room.current + ' 号掷骰';
  const names = {
    start: '开始主持', demo: '开始演示', reset: '返回大厅',
    addBot: '添加人机', fillBots: '补齐人机', remove: '移除人机', starBot: '星际之战人机行动',
    order: '调整行动顺序', publish: '修改公示', capacity: '调整房间人数', settings: '修改开局设置'
  };
  if (Object.hasOwn(names, type)) return names[type];
  const seat = String(seatNumber ?? room.current).padStart(2, '0');
  if (type === 'botAct') return '第 ' + room.round + ' 轮 · ' + seat + ' 号人机行动';
  const stage = { talk: '讨论', turn: seat + ' 号行动', playback:'结算公示', rations:'水粮', items:'道具确认', dice:'掷骰', review: '结算', ended: '本局结束' };
  return '第 ' + room.round + ' 轮 · ' + (type === 'done' ? seat + ' 号确认完成' : stage[room.phase]);
}

function capture(room, type, seatNumber) {
  const { phase, round, rounds, order, current, finished, durations, flags, notice, history, examples } = room;
  const {journeys, personalRounds, avatarRevision, ...game} = room.game;
  const remaining = remainingAt(room);
  const flow = structuredClone({
    capacity: room.capacity,
    phase, round, rounds, order, current, finished, durations, flags, notice, history, examples,
    guided: room.guided, step: room.step, sheets: room.sheets, report: room.report,
    hazards: room.hazards, game,
    deadline: null, remaining
  });
  // Completed route arrays are immutable, even when a new round is added.
  if (journeys) flow.game.journeys = journeys;
  if (personalRounds) flow.game.personalRounds = personalRounds;
  // Preferences are replaced only by settings and survive games and resets.
  // Avoid copying the entire candidate list into every turn's checkpoint.
  if (type === 'settings') flow.prefs = room.prefs ?? null;
  const participants = [...room.players.values()].map(({id, seat, score, ready}) => ({id, seat, score, ready}));
  // Keep the game identity outside the state restored by Object.assign.
  const step = { gameId:room.gameId, type, label: stepLabel(room, type, seatNumber), flow, participants };
  if (['sheet','done','discussion','ration','items','botAct','initiative'].includes(type)) step.seat = seatNumber ?? room.current;
  if (room.guided) {
    step.jobs = participants.map(({id}) => [id, room.personal.get(id)?.job || '']);
  }
  if (type === 'reset') {
    step.personal = participants.map(({id}) => [id, {...(room.personal.get(id) || {job:'', notes:''})}]);
  }
  return step;
}

function remember(room, step) {
  room.undo.push(step);
  if (room.undo.length > HISTORY_LIMIT) room.undo.shift();
  room.redo = [];
}

function rewind(room, backwards) {
  const from = backwards ? room.undo : room.redo;
  const to = backwards ? room.redo : room.undo;
  const step = from.at(-1);
  check(step, backwards ? '没有可撤销的操作' : '没有可重做的操作', 409);
  check((step.gameId ?? DEFAULT_GAME) === room.gameId && !Object.hasOwn(step.flow, 'gameId'),
    '该记录与当前游戏不符，无法恢复', 409);
  const resize = (room.gameId === FOREST || twins.selected(room) || step.flow.prefs?.map === 'twins') && ['settings','capacity'].includes(step.type);
  check(step.participants.length === room.players.size &&
    step.participants.every(p => resize ? room.players.has(p.id) : room.players.get(p.id)?.seat === p.seat), '座位已变，无法恢复这一步', 409);
  const opposite = capture(room, step.type, step.seat);
  // A phase change names its destination on redo. An individual sheet edit
  // keeps its original action label.
  if(step.type==='sheet')opposite.label=step.label;
  to.push(opposite);
  from.pop();
  // Snapshots written before optional ledgers existed remain usable.
  Object.assign(room, {guided:false, step:0, sheets:new Map(), report:[], hazards:[], game:{}}, step.flow);
  // In-flight answers from a previous timeline cannot overwrite a restored choice.
  if (room.gameId === SPORTS && room.game.sport?.stage === 'pick') room.game.sport.openedAt = room.version + 1;
  if (room.phase === 'rations' || room.phase === 'items') room.game.settlement.openedAt = room.version + 1;
  if(room.game.initiative?.pending)room.game.initiative.openedAt=room.version+1;
  if(flow.discussion(room))room.game.discussionOpenedAt=room.version+1;
  restoreDraws(room);
  sheets.restoreVotes(room);
  for (const {id, seat, score, ready} of step.participants) {
    const player = room.players.get(id);
    if (resize && player.seat !== seat) {
      cancelRequests(room, id);
      player.seat = seat;
    }
    Object.assign(player, {score, ready});
  }
  if (step.personal) room.personal = new Map(step.personal);
  if (step.jobs) {
    for (const [id, job] of step.jobs) {
      room.personal.set(id, {job, notes:room.personal.get(id)?.notes || ''});
    }
  }
}

function savePrivate(room, id, data) {
  const previous = room.personal.get(id) || {job:'', notes:''};
  const {job = previous.job, notes = previous.notes} = data;
  const next = {
    job: typeof job === 'string' && !job.trim() ? '' : field(job, '职业名', 64),
    notes: multiline(notes, '私人笔记', 10_000)
  };
  check(!room.guided || next.job === previous.job, '本局职业已确定，只可修改私人笔记', 403);
  room.personal.set(id, next);
  // If a participant edits a field after a reset (or its undo), keep that
  // edit across both directions of the reset boundary. Never match by seat.
  for (const step of [...room.undo, ...room.redo]) {
    if (!step.personal) continue;
    const row = step.personal.find(([owner]) => owner === id);
    if (!row) continue;
    for (const key of ['job', 'notes']) {
      if (key in data && next[key] !== previous[key]) row[1][key] = next[key];
    }
  }
}

// Only the rule engine gets a combined roster. Recovery, private streams,
// notebooks and voice access continue to use the human-only room.players.
function matchWithBots(room, seats = roster(room)) {
  const players = new Map(seats.map(p => [p.id, p]));
  return {players, game:room.game, phase:room.phase, round:room.round, rounds:room.rounds, version:room.version};
}

function playStarBot(match) {
  const view = starwar.project(match, null);
  const bot = [...match.players.values()].find(p => p.bot && (view.stage === 'bid' ?
    view.eligible.includes(p.seat) && !view.submitted.includes(p.seat) : view.current === p.seat));
  check(bot, '当前没有待行动的人机', 409);
  const own = starwar.project(match, bot.id);
  const memory = match.game.botIntel?.get(bot.seat);
  const action = starBots.choose(own, bot.seat, match.round, memory);
  const next = starBots.remember(memory, own, action);
  if (next) (match.game.botIntel ??= new Map()).set(bot.seat, next);
  starwar.act(match, bot.id, action);
}

function starAction(room, me, data) {
  const entering = data.type === 'star' && data.op === 'start';
  const leaving = data.type === 'reset';
  const automated = data.type === 'starBot';
  if (entering || leaving) check(me === 'host', '仅房主可开始游戏或返回大厅', 403);
  if (automated) check(me === 'host', '仅房主可以推进人机行动', 403);
  // Sealed bids commute only within one auction. This live-only range covers
  // consecutive accepted bids. Undo, redo and all other version changes break
  // the range, and the game engine still requires an eligible, unbid seat.
  const s = room.game.star;
  const bidding = data.type === 'star' && data.op === 'bid' && s?.stage === 'bid';
  const bidRound = s?.bidRound;
  const earliest = room.bidWindow?.through === room.version ? room.bidWindow.from : room.version;
  check(Number.isSafeInteger(data.expectedVersion) && data.expectedVersion >= (bidding ? earliest : room.version) &&
    data.expectedVersion <= room.version, '房间已更新，请核对最新状态后再操作', 409);
  if (entering) {
    requirePhase(room, 'lobby');
    check(room.players.size || room.examples.length, '请先邀请玩家或添加人机', 409);
  } else if (leaving) requirePhase(room, 'starwar', 'ended');
  else requirePhase(room, 'starwar');

  const before = capture(room, data.type);
  if (leaving) {
    reset(room);
    return remember(room, before);
  }
  const match = matchWithBots(room);
  match.starRules = starSettings.rules(room);
  const previousTurn = starSettings.turnKey(room);
  if (entering) {
    starwar.start(match);
    // Keep notebooks outside ordinary turn snapshots. The existing reset
    // checkpoint restores them on undo, but a new match gets a new identity.
    const id = randomBytes(12).toString('hex');
    room.personal.clear();
    for (const player of room.players.keys()) {
      room.personal.set(player, {job:'', notes:'', notebook:starNotes.blank(id)});
    }
    clearSteps(room);
  } else if (automated) playStarBot(match);
  else starwar.act(match, me, data);
  Object.assign(room, {phase:match.phase, round:match.round, rounds:match.rounds});
  if (starSettings.turnKey(room) !== previousTurn) {
    const seconds = starSettings.seconds(room, room.players);
    setClock(room, seconds ? seconds * 1000 : null);
  }
  if (room.phase === 'ended' || room.game.star.stage === 'free') delete room.game.botIntel;
  if ((bidding || automated) && s.stage === 'bid' && s.bidRound === bidRound) {
    room.bidWindow = {from:earliest, through:room.version + 1};
  }
  remember(room, before);
}

function sportAction(room, me, data) {
  const leaving = data.type === 'reset';
  const entering = !leaving && data.op === 'start';
  if (entering || leaving) check(me === 'host', '仅房主可开始比赛或返回大厅', 403);
  if (data.op === 'auto' && data.offline === true) {
    check(me === 'host', '仅房主可以代行', 403);
    check(offlineSportSeats(room).includes(data.seat), '玩家已回座，请刷新比赛进度', 409);
  }
  // A player may submit from the same selection window as another seat.
  // The engine checks ownership and rejects duplicate picks in that window.
  const sport = room.game.sport;
  const picking = !leaving && data.op === 'pick' && sport?.stage === 'pick';
  const earliest = picking ? sport.openedAt : room.version;
  check(Number.isSafeInteger(data.expectedVersion) && data.expectedVersion >= earliest &&
    data.expectedVersion <= room.version, '房间已更新，请核对最新状态后再操作', 409);
  if (entering) requirePhase(room, 'lobby');
  else if (leaving) requirePhase(room, 'sports', 'ended');
  else requirePhase(room, 'sports');

  const before = capture(room, data.type);
  if (leaving) reset(room);
  else {
    const match = matchWithBots(room);
    const reveal = sport?.stage === 'pick';
    // A change at the starting line applies to this match only.
    sports.act(match, me, entering ? {...(room.prefs?.sport ?? defaultSportRules), ...data} : data);
    Object.assign(room, {phase:match.phase, round:match.round, rounds:match.rounds});
    const g = room.game.sport;
    // A pre-setting save may already be on the podium with no running clock.
    // Apply the default only when it reaches a new result.
    if (g.stage === 'podium' && (g.autoNext ??= true)) {
      const finish = playbackMs(g, reveal, !room.players.size);
      setClock(room, finish + sportIntermissionSeconds * 1000);
    } else setClock(room, null);
    if (entering) clearSteps(room);
  }
  remember(room, before);
}

function applyAction(room, me, data, receivedAt) {
  const type = data.type;
  const host = me === 'host';
  const game = twins.roomGame(room);
  if (type === 'twin') {
    check(twins.selected(room), '当前房间未选择双塔逃生');
    requirePhase(room,'twins');
    return twins.act(room,me,data);
  }
  if (game.id === ESCAPE_HUNT && ['start','demo'].includes(type)) {
    check((data.map ?? 'classic') === (room.prefs?.map ?? 'classic'), '请先保存地图设置再开局', 409);
    if (twins.selected(room)) {
      requirePhase(room,'lobby');
      check(host, '仅房主可以开局', 403);
      check(data.expectedVersion === room.version, '请核对最新座位后开局', 409);
      if (type === 'demo') {
        check(!roster(room).length, '演示需要空大厅', 409);
        addBots(room,{type:'fillBots'});
      }
      clearSteps(room);
      room.requests.clear();
      return twins.start(room);
    }
  }
  if (twins.selected(room) && room.phase !== 'lobby') {
    if (host && type === 'reset') {
      check(data.expectedVersion === room.version, '对局已更新，请核对后返回大厅', 409);
      clearSteps(room);
      return reset(room);
    }
    check(['avatar','recovery','pause','resume','extend'].includes(type), '请使用双塔逃生的行动面板', 409);
  }
  if (type === 'forest') {
    check(game.id === FOREST, '当前房间不支持森林之战', 409);
    if (data.op === 'start') {
      requirePhase(room, 'lobby');
      check(host, '仅房主可以开局', 403);
      check(data.expectedVersion === room.version, '请核对最新座位后开局', 409);
      clearSteps(room);
      room.requests.clear();
      return forest.start(room);
    }
    requirePhase(room, 'forest');
    if (data.op === 'advance') {
      check(host, '仅房主可以推进', 403);
      const f = room.game.forest;
      check(data.expectedVersion === room.version && data.match === f.match && data.step === f.step,
        '对局已更新，请确认当前进度', 409);
      return forest.advance(room, data, receivedAt);
    }
    return forest.act(room, me, data, receivedAt);
  }
  if (type === 'forestNote' || type === 'starNote') {
    const inForest = type === 'forestNote';
    check(game.id === (inForest ? FOREST : STARWAR),
      inForest ? '当前游戏不支持森林之战笔记' : '当前游戏不支持星际之战笔记', 409);
    check(room.players.has(me), '只有玩家能修改本人的笔记', 403);
    requirePhase(room, inForest ? 'forest' : 'starwar', 'ended');
    const notes = inForest ? forestNotes : starNotes;
    const previous = room.personal.get(me)?.notebook ?? notes.blank(room.game.forest?.match);
    const notebook = notes.update(previous, data, room.game.forest, me);
    room.personal.set(me, {job:'', notes:'', notebook});
    return me;
  }
  if (game.id === FOREST && room.phase !== 'lobby' && type !== 'avatar' && !(type==='recovery' && room.phase==='ended')) {
    if (host && room.phase === 'ended' && type === 'reset' && data.expectedVersion === room.version) {
      clearSteps(room);
      return reset(room);
    }
    check(false, '系统自动结算，只能由玩家提交本人的选择', 409);
  }
  if (type === 'sport' || (game.id === SPORTS && type === 'reset')) {
    check(game.id === SPORTS, '当前游戏不支持比赛操作', 409);
    return sportAction(room, me, data);
  }
  if (game.independentBots && (type === 'addBot' || type === 'fillBots' ||
      (type === 'remove' && room.examples.some(p => p.id === data.id)))) {
    check(host, '仅房主可以管理人机', 403);
    requirePhase(room, 'lobby');
    check(data.expectedVersion === room.version, '房间已更新，请核对最新座位后再操作', 409);
    const before = capture(room, type);
    hostAction(room, data);
    return remember(room, before);
  }
  if (['pause','resume','extend'].includes(type)) {
    check(host, '仅房主可以调整倒计时', 403);
    // Older Escape Hunt hosts send only the phase and seat.
    if (game.id !== ESCAPE_HUNT || twins.selected(room) || 'expectedVersion' in data) {
      check(data.expectedVersion === room.version, '房间已更新，请核对最新状态后再操作', 409);
    }
    checkPosition(room, data);
    return adjustClock(room, type);
  }
  if (game.id !== ESCAPE_HUNT && !LOBBY_ACTIONS.has(type)) {
    if (game.id === STARWAR && ['star','starBot','reset'].includes(type)) return starAction(room, me, data);
    check(false, game.name + ' 不支持此操作', 409);
  }
  check(type !== 'star' && type !== 'starBot', '当前游戏不支持星际之战操作', 409);
  const navigating = type === 'undo' || type === 'redo';
  if (type === 'avatar') {
    const player = room.players.get(me);
    check(player && (!('id' in data) || data.id === me) && (!('seat' in data) || data.seat === player.seat),
      '只能修改自己的头像', 403);
    const before = player.avatar;
    setAvatar(player, data.avatar);
    return player.avatar === before ? me : AVATAR_UPDATE;
  }
  if(type==='initiative'){
    check(host ? data.fill===true : room.players.has(me)&&!data.fill,'只能为自己抽取顺位卡',403);
    const before=capture(room,type,room.players.get(me)?.seat);
    takeInitiative(room,me,data);
    remember(room,before);
    return;
  }
  if(room.game.initiative?.pending){
    check(!['order','advance'].includes(type) && !(type==='sheet'&&['offer','order','accept','reject'].includes(data.op)),
      '请先完成本轮顺位抽取',409);
  }
  if (type === 'discussion') {
    check(room.players.has(me),'只能修改自己的讨论状态',403);
    checkPosition(room,data,true);
    check(flow.discussion(room) && typeof data.ready==='boolean','当前不能确认讨论',409);
    const {seat,plan}=room.sheets.get(me);
    const minimum=Math.max(room.game.discussionOpenedAt,plan.discussionChanged||0);
    check(Number.isSafeInteger(data.expectedVersion) && data.expectedVersion>=minimum &&
      data.expectedVersion<=room.version,'讨论状态已更新，请重试',409);
    const before=capture(room,type,seat);
    plan.discussionDone=data.ready;
    plan.discussionChanged=room.version+1;
    remember(room,before);
    return;
  }
  if (type === 'ration' || type === 'items') {
    requirePhase(room, type === 'ration' ? 'rations' : 'items');
    check(room.players.has(me), type === 'ration' ? '只能确认本人的水粮' : '只能确认本人的道具', 403);
    checkPosition(room, data);
    const before = capture(room, type, room.players.get(me).seat);
    if (type === 'ration') sheets.chooseRation(room, me, data);
    else sheets.chooseItems(room, me, data);
    remember(room, before);
    return;
  }
  if (type === 'sheet') {
    check(room.players.has(me), '只能由玩家本人操作', 403);
    check(room.guided, '手动模式下请由房主记录结果', 409);
    requirePhase(room, 'talk', 'turn');
  }
  if ('expectedVersion' in data || (host && navigating) || type === 'sheet' || type === 'roll' ||
      (room.guided && (type === 'advance' || type === 'done'))) {
    check(data.expectedVersion === room.version, '房间已更新，请核对最新状态后再操作', 409);
  }
  if (type === 'recovery') {
    check(host, '只有房主可以处理回座申请', 403);
    return reviewRequest(room, data);
  }
  if (host && navigating) return rewind(room, type === 'undo');
  if (type === 'roll') {
    requirePhase(room, 'dice');
    checkPosition(room, data);
    const before = capture(room, type);
    sheets.rollDice(room, me, data.id);
    // The same die can be waiting in earlier playback / notice checkpoints.
    // Reopening it must not give the player a fresh roll.
    const {id, result} = room.game.settlement.dice;
    for (const step of [...room.undo, before]) {
      const pending = step.flow.game?.settlement;
      if (pending?.dice?.id === id && pending.dice.result === null) pending.locked = result;
    }
    remember(room, before);
    return;
  }
  if (type === 'sheet') {
    const before = capture(room, type, room.players.get(me).seat);
    const swapping=room.phase==='turn' && !!exchange.warning(room);
    sheets.modify(room, me, data);
    if (swapping) continueExchange(room);
    remember(room, before);
    return;
  }
  if (!host) {
    const before = type === 'done' && !room.finished.includes(room.current) ? capture(room, type) : null;
    const recipient = playerAction(room, me, data);
    if (before) remember(room, before);
    return recipient;
  }
  const entering = type === 'start' || type === 'demo';
  const track = entering || ['advance', 'publish', 'order', 'reset', 'botAct', 'capacity', 'settings'].includes(type);
  const before = track ? capture(room, type) : null;
  hostAction(room, data);
  if (entering) clearSteps(room);
  if (before) remember(room, before);
}

function enterSettlement(room, phase = 'review', showSteps = false) {
  const from = room.game.playedThrough ?? 0;
  const to = room.report.length;
  if (showSteps && phase !== 'review' && to > from) {
    room.game.playback = {from, to, next:phase};
    room.step = from;
    return enter(room, 'playback');
  }
  room.step = phase === 'rations' ? 5 : ['items','dice'].includes(phase) ? 6 : sheets.steps(room).length - 1;
  enter(room, phase, phase === 'dice' ? room.game.settlement.dice.seat : null);
}

function advance(room, data) {
  requirePhase(room, 'talk', 'turn', 'playback', 'rations', 'items', 'dice', 'review');
  checkPosition(room, data, true);
  if (room.phase === 'playback') {
    // Resume the exact pending operation without resolving the round again.
    const {next, to} = room.game.playback;
    const pending = room.game.settlement;
    check(pending?.stage === next, '结算进度已变，请重新核对', 409);
    room.game.playedThrough = to;
    delete room.game.playback;
    if (next === 'rations' || next === 'items') pending.openedAt = room.version + 1;
    return enterSettlement(room, next);
  }
  if (room.guided) {
    const pending = inventoryBlocker(room);
    check(!pending, pending, 409);
    const warning = sheets.blockers(room);
    check(!warning || data.force === true, warning, 409);
    if (room.phase==='turn' && warning) {
      exchange.forceStep(room);
      continueExchange(room);
      return;
    }
    // Upgrade only an uncommitted round, inside its normal undo checkpoint.
    // A review (including one loaded from an older archive) stays untouched.
    if (data.itemStage === true && room.players.size && !room.game.itemStage &&
        ['talk','turn','rations'].includes(room.phase) && room.game.resolvedRound !== room.round) {
      room.game.itemStage = true;
      for (const {plan} of room.sheets.values()) plan.items = null;
    }
    if (data.settlementMode === 'confirm' && room.players.size && !room.game.interactive &&
        (room.phase === 'talk' || room.phase === 'turn') && !room.game.settlement &&
        room.game.resolvedRound !== room.round) {
      room.game.interactive = true;
      for (const {plan} of room.sheets.values()) {
        plan.ration = null;
        plan.use = plan.use.filter(item => item !== '水' && item !== '粮食');
      }
    }
  }
  if (room.phase === 'talk') {
    if (room.guided) sheets.prepare(room);
    if (room.game.openingPending) {
      sheets.openingBattle(room);
      if(room.game.dealEachRound || data.initiative===true){
        room.game.dealEachRound=true;
        return beginDeal(room);
      }
      enter(room, 'talk');
      return botDiscussion(room);
    }
    if (room.guided) journey.depart(room);
    return enter(room, 'turn', room.order[0]);
  }
  if (room.phase === 'turn') {
    if (!room.finished.includes(room.current)) {
      check(data.force === true, '玩家还没结束行动，请等待或代为确认', 409);
      if (room.guided && room.examples.length && !room.players.size) {
        const example = room.examples.find(p => p.seat === room.current);
        if (example) sheets.auto(room, example.id);
      }
      room.finished.push(room.current);
      if (room.guided && hasExchange(room)) return continueExchange(room);
      // Skipping the last seat must not also spend items or resolve combat.
      if (data.waitForSettlement===true && room.guided && room.players.size &&
          room.finished.length===room.order.length) return;
    }
    const next = room.order[room.finished.length];
    if (next) return enter(room, 'turn', next);
    if (!room.guided) return enter(room, 'review');
    return enterSettlement(room, sheets.resolve(room, data.force === true), data.showSteps === true);
  }
  if (['rations','items','dice'].includes(room.phase)) {
    const previous = room.report.length;
    const phase = sheets.continueSettlement(room, data.force === true, data.fallbackRations);
    return enterSettlement(room, phase, data.showSteps === true && room.report.length > previous);
  }
  if (room.guided) {
    sheets.finish(room);
    records.finish(room);
    journey.finish(room);
  }
  room.history.push(record(room));
  if (room.round < room.rounds && !room.game.ended) {
    if (data.initiative===true&&room.guided&&room.players.size)room.game.dealEachRound=true;
    return beginRound(room);
  }
  room.notice = '';
  enter(room, 'ended');
}

function publish(room, data) {
  requirePhase(room, 'talk', 'turn', 'playback', 'rations', 'items', 'dice', 'review', 'ended');
  checkPosition(room, data);
  const { flags = room.flags, scores = [] } = data;
  const notice = multiline('notice' in data ? data.notice : room.notice, '公示内容', 240);
  check(Array.isArray(flags) && flags.every(f => FLOORS.includes(f)), '楼层标记无效');
  check(Array.isArray(scores), '分数格式无效');
  const bySeat = new Map(roster(room).map(p => [p.seat, p]));
  const seen = new Set();
  for (const row of scores) {
    check(bySeat.has(row?.seat) && !seen.has(row.seat) && Number.isFinite(row.score), '座号或分数无效');
    check(!room.guided || bySeat.get(row.seat).score === row.score, '自动结算时不能手动改分', 403);
    seen.add(row.seat);
  }
  // Publish atomically, after every field has been checked.
  room.flags = [...new Set(flags)];
  room.notice = notice;
  for (const {seat, score} of scores) bySeat.get(seat).score = score;
  if (room.phase === 'ended') {
    const last = record(room);
    if (!('notice' in data)) last.notice = room.history.at(-1).notice;
    room.history[room.history.length - 1] = last;
  }
}

function hasExchange(room) {
  return [...room.sheets.values()].some(p=>p.plan.gift && room.finished.includes(p.seat));
}
function continueExchange(room) {
  exchange.lock(room);
  bots.respond(room);
  // Keep the acting seat until its exchange is complete. Each human decision
  // has its own clock. Expiry is a reminder only, even in automatic mode.
  const hold=room.remaining!==null;
  if (exchange.warning(room)) return enter(room,'turn',room.current,hold);
  const next=room.order[room.finished.length];
  if (next) enter(room,'turn',next,hold);
}

function markDone(room, id) {
  if (room.guided) sheets.validateDone(room, id);
  room.finished.push(room.current);
  if (!room.guided) return;
  if (hasExchange(room)) return continueExchange(room);
  if (room.finished.length === room.order.length) return;
  // A phone may finish while paused. Keep the next automated seat on hold.
  const hold = room.remaining!==null && (room.game.autoAdvance || room.game.skipDiscussion || room.examples.some(p=>p.bot));
  enter(room, 'turn', room.order[room.finished.length], hold);
}

function hostAction(room, data) {
  switch (data.type) {
    case 'settings':
    case 'capacity': {
      requirePhase(room, 'lobby');
      check(data.expectedVersion === room.version, '请核对最新房间人数后重试', 409);
      const wasTwins = twins.selected(room);
      if (data.type === 'settings') room.prefs = readSettings(room, data.prefs);
      const {minPlayers, maxSeats} = twins.roomGame(room);
      check(Number.isInteger(data.capacity) && data.capacity >= minPlayers && data.capacity <= maxSeats,
        '房间人数须为 ' + minPlayers + ' 至 ' + maxSeats + ' 的整数');
      check(data.capacity >= roster(room).length, '房间人数不能小于已入座人数', 409);
      room.capacity = data.capacity;
      if (room.gameId === FOREST || twins.selected(room) || wasTwins) {
        // Preserve occupied numbers that still fit. A moved player's PIN follows their ID.
        for (const player of roster(room)) if (player.seat > room.capacity) {
          cancelRequests(room, player.id);
          player.seat = findSeat(room, null, player.id);
        }
      }
      return;
    }
    case 'addBot':
    case 'fillBots': return addBots(room, data);
    case 'botAct': {
      requirePhase(room, 'turn');
      check(room.version === data.expectedVersion, '请核对最新行动位后重试', 409);
      const bot = room.examples.find(p => p.bot && p.seat === room.current);
      check(room.guided && bot && !room.finished.includes(room.current), '当前没有待行动的人机', 409);
      bots.play(room, bot.id);
      return markDone(room, bot.id);
    }
    case 'remove':
      requirePhase(room, 'lobby');
      return remove(room, data.id);
    case 'reset':
      requirePhase(room, 'talk', 'turn', 'playback', 'rations', 'items', 'dice', 'review', 'ended');
      return reset(room);
    case 'demo':
    case 'start': return start(room, data);
    case 'advance': return advance(room, data);
    case 'publish': return publish(room, data);
    case 'order':
      requirePhase(room, 'talk');
      check(!room.game.openingPending, '请等出生战斗结束后再调整顺位', 409);
      checkPosition(room, data);
      check(Array.isArray(data.order) && data.order.length === room.order.length &&
        room.order.every(seat => data.order.includes(seat)), '顺序须包含全部座位且不能重复');
      sheets.setOrder(room, data.order);
      return;
    default:
      check(false, '不支持的房主操作');
  }
}

function playerAction(room, me, data) {
  const player = room.players.get(me);
  switch (data.type) {
    case 'save':
      savePrivate(room, me, data);
      return me;
    case 'done':
      requirePhase(room, 'turn');
      checkPosition(room, data, true);
      check(player.seat === room.current, '还未轮到你的座位', 403);
      if (room.finished.includes(room.current)) return me;
      return markDone(room, me);
    case 'seat': {
      requirePhase(room, 'lobby');
      check(data.seat != null, '请选择座位');
      const seat = findSeat(room, data.seat, me);
      if (player.seat !== seat) {
        cancelRequests(room, me);
        clearSteps(room);
      }
      player.seat = seat;
      player.ready = false;
      return;
    }
    case 'ready':
      requirePhase(room, 'lobby');
      check(typeof data.ready === 'boolean', '准备状态无效');
      player.ready = data.ready;
      return;
    case 'leave':
      requirePhase(room, 'lobby');
      return remove(room, me);
    default:
      check(false, '没有权限执行此操作', 403);
  }
}

function push(room, stream) {
  const { res, me } = stream;
  if (res.destroyed || res.writableEnded) return;
  if (res.writableLength > 128 * 1024) return res.destroy();
  const removed = me && room.keys.get(stream.key) !== me;
  if (room.access && (removed || (!me && !access.allowed(room, stream.key, 'screen')))) {
    res.end(':locked\n\n');
    return;
  }
  const payload = JSON.stringify(project(room, removed ? null : me));
  res.write('data: ' + payload + '\n\n');
  if (removed) res.end();
}

// Live and draft rooms share the same stream set. Disconnects never enter a
// saved game or its undo history. A null timeout means the grace period elapsed.
const sportDisconnects = new WeakMap();
function offlineSportSeats(room) {
  const missing = sportDisconnects.get(room.streams);
  if (!missing) return [];
  return [...room.players.values()].filter(p => missing.get(p.id) === null).map(p => p.seat).sort((a,b) => a-b);
}

function syncSportPresence(room, recovered) {
  if (room.gameId !== SPORTS) return false;
  const online = new Set();
  for (const {me,key,res} of room.streams) {
    if (me && room.keys.get(key) === me && !res.destroyed && !res.writableEnded) online.add(me);
  }
  const active = room.phase === 'sports' && online.has('host');
  const missing = sportDisconnects.get(room.streams) || new Map();
  let changed = false;
  for (const [id,timer] of missing) {
    if (active && room.players.has(id) && !online.has(id) && id !== recovered) continue;
    if (timer === null) changed = true;
    else clearTimeout(timer);
    missing.delete(id);
  }
  if (active) for (const id of room.players.keys()) {
    if (online.has(id) || missing.has(id)) continue;
    const timer = setTimeout(() => {
      if (missing.get(id) !== timer) return;
      missing.set(id, null);
      update(room, 'host');
    }, SPORT_RECONNECT_MS).unref();
    missing.set(id, timer);
  }
  if (missing.size) sportDisconnects.set(room.streams, missing);
  else sportDisconnects.delete(room.streams);
  return changed;
}

function subscribe(room, me, res, key) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no'
  });
  const stream = { res, me, key };
  room.streams.add(stream);
  if (syncSportPresence(room)) update(room, 'host');
  const timer = setInterval(() => {
    if (!me && !access.allowed(room, key, 'screen')) return res.end(':locked\n\n');
    if (!res.writableNeedDrain) res.write(': heartbeat\n\n');
  }, 15000);
  timer.unref();
  res.once('close', () => {
    clearInterval(timer);
    room.streams.delete(stream);
    syncSportPresence(room);
    room.lastUsed = Date.now();
  });
  push(room, stream);
  sendStarView(room, stream);
}

function update(room, recipient) {
  room.lastUsed = Date.now();
  for (const stream of room.streams) {
    if (recipient === undefined || stream.me === recipient) push(room, stream);
  }
}

// The display cursor is a transient instruction, not part of the match or
// its undo history. A late-joining screen receives it after the public tape.
const starViews = new WeakMap();
function sendStarView(room, stream) {
  const {res, me, key} = stream;
  const event = starViews.get(room);
  if (!event || me !== null || res.destroyed || res.writableEnded) return;
  if (!access.allowed(room, key, 'screen')) return res.end(':locked\n\n');
  if (res.writableNeedDrain) {
    // A large final snapshot may still be flushing. Coalesce rapid seeks.
    if (!stream.waitingView) {
      stream.waitingView = true;
      res.once('drain', () => {
        stream.waitingView = false;
        if (room.streams.has(stream)) sendStarView(room, stream);
      });
    }
    return;
  }
  res.write(event);
}

function replay(room, me, data) {
  check(me === 'host', '仅房主可以控制大屏回看', 403);
  check(room.gameId === STARWAR && room.phase === 'ended', '当前没有可回看的星际之战终局', 409);
  const events = starwar.project(room, null).review?.events;
  const {match, tab, index, playing, speed} = data;
  check(events?.length && match === events.at(-1).id, '终局记录已变更，请刷新后重试', 409);
  check(Object.keys(data).length === 5 && ['rank','awards','replay'].includes(tab) &&
    Number.isInteger(index) && index >= 0 && index < events.length &&
    typeof playing === 'boolean' && [1,2,4].includes(speed), '回看参数无效');
  const message = {match, tab, index, playing, speed, at:Date.now()};
  starViews.set(room, ':starView ' + JSON.stringify(message) + '\n\n');
  for (const stream of room.streams) sendStarView(room, stream);
}

// Cheers are transient spectator messages. They never touch the timeline,
// increment its version or replay after a reconnect. Derive identity here.
const lastCheers = new WeakMap();
function cheer(room, me) {
  const p = room.players.get(me);
  check(p && !p.bot, '仅入座玩家可点赞', 403);
  let last = lastCheers.get(room);
  if (!last) lastCheers.set(room, last = new Map());
  const now = Date.now();
  for (const [id, t] of last) if (now - t >= 1400) last.delete(id);
  check(!last.has(me), '点赞太快了，稍后再试', 429);
  last.set(me, now);
  // Comment lines keep older clients from interpreting a cheer as a snapshot.
  const event = ':cheer ' + JSON.stringify({seat:p.seat, name:p.name}) + '\n\n';
  for (const {res, me:viewer} of room.streams) {
    if (viewer && viewer !== 'host') continue;
    if (res.writableEnded) continue;
    if (!res.destroyed && !res.writableEnded && !res.writableNeedDrain) res.write(event);
  }
}

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(body));
}

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
  }
  check(size <= limit, '提交内容过长', 413);
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    check(false, '数据格式错误');
  }
  check(body && typeof body === 'object' && !Array.isArray(body), '数据格式错误');
  return body;
}

function expired(room) {
  return !room.streams.size && Date.now() - room.lastUsed >= IDLE_LIMIT;
}

function createRooms({storage,plaza} = {}) {
  const rooms = new Map();
  if (storage) {
    for (const room of storage.load()) {
      if (!Object.hasOwn(room, 'gameId')) room.gameId = DEFAULT_GAME;
      room.capacity ??= 9; // Pre-capacity saves originally allowed nine seats.
      room.undo ??= [];
      room.redo ??= [];
      room.guided ??= false;
      room.step ??= 0;
      room.sheets ??= new Map();
      room.report ??= [];
      room.hazards ??= [];
      room.game ??= {};
      if (room.gameId === SPORTS && room.game.sport?.stage === 'pick') room.game.sport.openedAt = room.version;
      restoreDraws(room);
      sheets.restoreVotes(room);
      if (twins.selected(room)) twins.restore(room);
      room.requests = new Map();
      room.attempts = new Map();
      room.streams = new Set();
      restoreClock(room);
      rooms.set(room.code, room);
    }
  }

  function persist(room) {
    if (!storage) return;
    try { storage.save(room); }
    catch { check(false, '保存失败，请房主检查电脑的剩余空间和存档目录权限', 503); }
  }

  // Keep timers outside serializable state. A paused or restored room never
  // auto-accepts an offer before the host resumes. Unrelated saves do not reset
  // the response window, and cancellation invalidates the exact timer.
  const replies = new Map();
  function syncReplies(room) {
    const pending = new Map();
    if (room.phase==='talk' && room.remaining===null && rooms.has(room.code)) {
      for (const trade of room.game.trades || []) {
        if (trade.id && room.examples.some(p=>p.bot && p.seat===trade.to)) pending.set(trade.id,trade);
      }
    }
    const timers = replies.get(room) || new Map();
    for (const [id,timer] of timers) if (!pending.has(id)) {
      clearTimeout(timer);
      timers.delete(id);
    }
    for (const [id,trade] of pending) if (!timers.has(id)) {
      const respond = () => {
        if (timers.get(id)!==handle) return;
        timers.delete(id);
        if (!rooms.has(room.code) || room.phase!=='talk' || room.remaining!==null ||
            !room.game.trades.some(t=>t.id===id)) return;
        try {
          change(room, draft=>{
            const before=capture(draft,'sheet',trade.to);
            bots.respond(draft,id);
            remember(draft,before);
          });
        } catch (error) {
          // A failed write leaves the original offer available for withdrawal.
          if(error.status===503)syncReplies(room);
          else console.error('人机交易未完成',error.message);
        }
      };
      const handle=setTimeout(respond,3000).unref();
      timers.set(id,handle);
    }
    if(timers.size)replies.set(room,timers);
    else replies.delete(room);
  }

  // A bot owns its bottle even when the host tab is asleep. Run the normal
  // roll action so persistence, undo and the locked outcome still apply.
  const rolls = new Map();
  function syncBotRoll(room) {
    const die = room.phase==='dice' && room.remaining===null && rooms.has(room.code)
      ? room.game.settlement?.dice : null;
    const current = rolls.get(room);
    const waiting = die && die.result===null && room.current===die.seat &&
      room.examples.some(p=>p.bot && p.seat===die.seat);
    if (waiting && current?.id===die.id) return;
    if (current) { clearTimeout(current.timer); rolls.delete(room); }
    if (!waiting) return;
    const {id,seat} = die;
    const timer = setTimeout(()=>{
      if (rolls.get(room)?.timer!==timer) return;
      rolls.delete(room);
      const pending=room.game.settlement?.dice;
      if (!rooms.has(room.code) || room.phase!=='dice' || room.remaining!==null ||
          room.current!==seat || pending?.id!==id || pending.result!==null) return;
      try {
        change(room, draft=>applyAction(draft,'host',{
          type:'roll',id,current:seat,phase:'dice',round:draft.round,expectedVersion:draft.version
        }));
      } catch (error) {
        if (error.status===503) syncBotRoll(room);
        else console.error('人机投骰未完成',error.message);
      }
    },1200).unref();
    rolls.set(room,{id,timer});
  }

  const automatic=flow.scheduler(inventoryBlocker,(room,type)=>{
    if (rooms.get(room.code)!==room) return;
    if (type === 'twin') return change(room, draft => twins.advance(draft));
    if (type === 'forest') {
      const now = Date.now();
      if (now >= room.deadline && forest.automatic(room)) return change(room, forest.timeout);
      const action = forest.botAction(room);
      if (!action) return automatic.sync(room);
      return change(room, draft => forest.act(draft, action.id, {
        ...action.move, match:room.game.forest.match, step:room.game.forest.step, nonce:randomUUID()
      }, now));
    }
    if (type === 'star' || type === 'sport') {
      const op = type === 'sport' ? 'next' : 'advance';
      return change(room, draft=>applyAction(draft,'host',{type,op,expectedVersion:draft.version}));
    }
    change(room, draft=>applyAction(draft,'host',{
      type,phase:draft.phase,round:draft.round,current:draft.current,
      expectedVersion:draft.version,showSteps:true
    }));
  });

  // These games have no moderator to resume a checkpoint. Restore exactly the
  // saved interval instead of letting downtime exhaust successive choices.
  for (const room of rooms.values()) if (room.phase === 'forest') {
    setClock(room, room.remaining);
    automatic.sync(room);
  }

  // Commit synchronously before publishing even a private update. A failed
  // write must leave the live room, its tokens and connected browsers intact.
  function change(room, apply) {
    const {streams, requests, attempts, ...saved} = room;
    const draft = {
      ...structuredClone(saved), streams, attempts,
      requests: new Map([...requests].map(([ticket, r]) => [ticket, {...r}]))
    };
    const recipient = apply(draft);
    if (room.phase === 'forest') forest.presentResults(draft, room.game.forest);
    if (recipient === undefined) draft.version++;
    // Cosmetic updates reach everyone without invalidating an in-flight move.
    // Keep this sequence in the persisted game object but outside its timeline:
    // starting, resetting or rewinding a game must preserve the latest avatars.
    const avatarRevision = (room.game.avatarRevision ?? 0) + Number(recipient === AVATAR_UPDATE);
    if (avatarRevision) draft.game.avatarRevision = avatarRevision;
    draft.lastUsed = Date.now();
    persist(draft);
    for (const [ticket, r] of requests) if (!draft.requests.has(ticket)) clearTimeout(r.timer);
    if (room.access?.salt !== draft.access?.salt) access.clear(room);
    Object.assign(room, draft);
    if (room.phase !== 'ended') starViews.delete(room);
    syncSportPresence(room);
    // Revoke old voice routes immediately, including on undo and recovery.
    plaza?.sync(room);
    syncReplies(room);
    syncBotRoll(room);
    automatic.sync(room);
    if (Array.isArray(recipient)) {
      for (const id of recipient) update(room, id);
    } else update(room, recipient === AVATAR_UPDATE ? undefined : recipient);
  }

  function checkpoint() {
    if (!storage) return;
    let failure;
    for (const room of rooms.values()) {
      if (room.deadline === null || room.savedAt >= room.deadline) continue;
      try { persist(room); }
      catch (err) { failure = err; }
    }
    if (failure) throw failure;
  }

  function dispose(room) {
    starViews.delete(room);
    plaza?.drop(room);
    rooms.delete(room.code);
    automatic.cancel(room);
    syncReplies(room);
    syncBotRoll(room);
    for (const r of room.requests.values()) dropRequest(room, r);
    for (const {res} of room.streams) res.end();
    room.streams.clear();
    syncSportPresence(room);
  }
  function collect() {
    if (storage) return;
    for (const room of rooms.values()) if (expired(room)) dispose(room);
  }
  const timer = storage ? null : setInterval(collect, 600_000).unref();

  function create(res, gameId, protection) {
    collect();
    check(rooms.size < 9000, '房间号已用完，请稍后重试', 503);
    let code = String(randomInt(1000, 10000));
    while (rooms.has(code)) code = String(1000 + ((Number(code) - 999) % 9000));
    const room = {
      code, gameId, version: 1, lastUsed: Date.now(),
      players: new Map(), personal: new Map(),
      undo: [], redo: [],
      keys: new Map(), streams: new Set(),
      pins: new Map(), retiredPins: [], requests: new Map(), attempts: new Map()
    };
    reset(room);
    if (protection) room.access = protection;
    const token = issueKey(room, 'host');
    persist(room);
    rooms.set(code, room);
    return send(res, 200, { code, token, state: project(room, 'host') });
  }

  async function route(req, res, path) {
    const match = /^\/api\/rooms(?:\/(\d{4})(?:\/(join|events|action|recover|access|replay))?)?\/?$/.exec(path);
    check(match, '房间地址无效', 404);
    const [, code, mode] = match;
    const post = !code || ['action','join','recover','access','replay'].includes(mode);
    check(req.method === (post ? 'POST' : 'GET'), '请求方法无效', 405);
    const data = post ? await readBody(req, mode === 'action' ? 64 * 1024 : 4096) : null;
    // The request counts once the entire action has arrived, before cloning the log.
    const receivedAt = Date.now();
    if (!code) {
      const {gameId = DEFAULT_GAME} = data;
      check(getGame(gameId), '请选择支持的游戏');
      return create(res, gameId, await access.protect(data.password));
    }
    const room = rooms.get(code);
    if (!storage && room && expired(room)) dispose(room);
    check(rooms.has(code), '房间不存在或已过期', 404);
    if (mode === 'access') return send(res, 200, await access.unlock(room, req, data));
    const key = bearer(req);
    const guest = mode === 'join' || mode === 'recover';
    const authorized = !guest && room.keys.has(key);
    const purpose = guest ? 'seat' : mode === 'events' ? 'screen' : null;
    if (room.access && !authorized) {
      check(purpose ? access.allowed(room,key,purpose) :
        access.allowed(room,key,'screen') || access.allowed(room,key,'seat'), '请先输入房间密码', 401);
    }
    if (guest) room.lastUsed = Date.now();
    if (mode === 'join') {
      let token;
      change(room, draft => { token = join(draft, data); });
      return send(res, 200, { token, state: project(room, room.keys.get(token)) });
    }
    if (mode === 'recover') return send(res, 200, recover(room, data, change));
    const me = room.access && !authorized ? null : identity(room, req);
    room.lastUsed = Date.now();
    if (!mode) return send(res, 200, project(room, me));
    if (mode === 'events') return subscribe(room, me, res, bearer(req));
    check(me, '请先加入房间', 401);
    if (mode === 'replay') {
      replay(room, me, data);
      return send(res, 200, {ok:true});
    }
    if (data.type === 'cheer') {
      cheer(room, me);
      return send(res, 200, {ok:true});
    }
    if (data.type === 'settings' && Object.hasOwn(data,'password')) {
      check(me==='host','仅房主可修改房间密码',403);
      requirePhase(room,'lobby');
      const protection=await access.protect(data.password);
      delete data.password;
      // Versions are checked inside applyAction after the asynchronous
      // password step. The password is deliberately outside the undo log.
      change(room, draft => {
        applyAction(draft,me,data);
        draft.access=protection;
      });
    } else change(room, draft => applyAction(draft, me, data, receivedAt));
    return send(res, 200, { state: project(room, data.type === 'leave' ? null : me) });
  }

  function handle(req, res, url) {
    if (!/^\/api\/rooms(?:\/|$)/.test(url.pathname)) return false;
    route(req, res, url.pathname).catch(err => {
      if (res.destroyed || res.headersSent) return res.destroy();
      const status = err.status || 500;
      send(res, status, { error: status === 500 ? '请求失败，请重试' : err.message });
    });
    return true;
  }
  return {
    handle, checkpoint,
    localVoiceHost(code,req) {
      const room=rooms.get(code);
      return plazaEnabled(room) && room.keys.get(bearer(req))==='host';
    },
    upgrade(code,req,socket,head) {
      const room=rooms.get(code);
      if(!plaza || !plazaEnabled(room) || (!storage && expired(room)))return socket.destroy();
      plaza.upgrade(room,req,socket,head);
    },
    close() {
      clearInterval(timer);
      for (const room of rooms.values()) dispose(room);
    }
  };
}

module.exports = { createRooms };
