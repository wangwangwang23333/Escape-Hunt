'use strict';

// The two attached SQLite files are a single commit. DELETE journals (not WAL)
// let SQLite recover *both* files after a crash using its super-journal.
const fs = require('node:fs');
const path = require('node:path');
const { serialize, deserialize } = require('node:v8');
const { DEFAULT_GAME, ESCAPE_HUNT, STARWAR, SPORTS, FOREST } = require('../public/games.js');
const { DEMO_SEATS } = require('../public/seats.js');
const { createHash, randomUUID } = require('node:crypto');

const forest = require('./forest.cjs');
const twins = require('./twins.cjs');
const {validForestPrefs} = require('../public/forest-rules.js');
const {validClock, restoreClock} = require('./clock.cjs');
const {inRange, escapeTimeRange} = require('../public/match-clock.js');
const access = require('./access.cjs');
const starwar = require('./starwar.cjs');
const starSettings = require('./star-settings.cjs');
const starNotes = require('./star-notes.cjs');
const forestNotes = require('./forest-notes.cjs');
const sports = require('./sports.cjs');
const MAIN = 'rooms.sqlite', BACKUP = 'rooms.backup.sqlite';
const APP = 0x46444b31;
const SCHEMA = 1;
const SAVE_ERROR = '本次更改未能保存，请检查存档目录权限和磁盘空间后重试。';
const OPEN_ERROR = '存档无法打开或校验未通过。请检查目录权限及主备存档，原文件已保留。';
const RUNNING = '这个存档目录正在使用，请先关闭另一个主持台。';
const fields = [
  'code', 'gameId', 'version', 'lastUsed', 'capacity', 'prefs', 'access', 'players', 'personal', 'keys', 'pins', 'retiredPins',
  'phase', 'round', 'rounds', 'order', 'current', 'finished', 'deadline', 'remaining',
  'durations', 'flags', 'notice', 'history', 'examples', 'undo', 'redo',
  'guided', 'step', 'sheets', 'report', 'hazards', 'game'
];

function failure(message) {
  return Object.assign(new Error(message), {status:503, code:'FLOOR_STORAGE'});
}

function requireValid(value) {
  if (!value) throw failure(OPEN_ERROR);
}

function prepareDirectory(location) {
  requireValid(typeof location === 'string' && location.trim());
  const directory = path.resolve(location);
  const web = fs.realpathSync(path.resolve(__dirname, '../public'));
  const privatePath = name => name !== web && !name.startsWith(web + path.sep);
  requireValid(privatePath(directory));
  fs.mkdirSync(directory, {recursive:true, mode:0o700});
  const stat = fs.lstatSync(directory);
  const real = fs.realpathSync(directory);
  requireValid(stat.isDirectory() && privatePath(real));
  if (process.getuid) {
    requireValid(stat.uid === process.getuid());
    if (stat.mode & 0o077) {
      // Only change permissions on an empty, dedicated directory.
      requireValid(fs.readdirSync(real).length === 0);
      fs.chmodSync(real, 0o700);
    }
  }
  return real;
}

function checkFile(file, create = false) {
  if (create && !fs.existsSync(file)) fs.closeSync(fs.openSync(file, 'wx', 0o600));
  const stat = fs.lstatSync(file);
  requireValid(stat.isFile() && stat.nlink === 1);
  if (process.getuid) requireValid(stat.uid === process.getuid() && !(stat.mode & 0o077));
  return stat;
}

function lockDirectory(location) {
  let lock;
  try {
    const { DatabaseSync } = require('node:sqlite');
    const dir = prepareDirectory(location);
    const file = path.join(dir, 'floor.lock.sqlite');
    checkFile(file, true);
    lock = new DatabaseSync(file);
    // This database contains no room data. SQLite's OS lock disappears even
    // on a forced stop. A leftover file alone never blocks a restart.
    lock.exec('PRAGMA busy_timeout=0; BEGIN EXCLUSIVE');
    return { dir, DatabaseSync, unlock: () => lock.close() };
  } catch (error) {
    lock?.close();
    if (error.errcode === 5 || error.errcode === 6) throw failure(RUNNING);
    if (error.code === 'ERR_UNKNOWN_BUILTIN_MODULE') throw failure('请使用 Node.js 22.13 或更高版本。');
    throw failure(OPEN_ERROR);
  }
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function validateGameState(state, game, players) {
  requireValid(Number.isInteger(state.capacity) && state.capacity >= game.minPlayers && state.capacity <= game.maxSeats);
  if (twins.selected(state)) {
    requireValid(twins.valid(state, players));
    return;
  }
  requireValid(!Object.hasOwn(state.game,'twins'));
  if (game.id !== FOREST) requireValid(!Object.hasOwn(state.game, 'forest'));
  if (game.id === ESCAPE_HUNT) {
    requireValid(['lobby','talk','turn','playback','rations','items','dice','review','ended'].includes(state.phase));
    requireValid(!Object.hasOwn(state.game, 'star') && !Object.hasOwn(state.game, 'sport'));
    return;
  }
  requireValid(!state.guided && !state.sheets.size && Array.isArray(state.examples));
  const roster = new Map(players);
  const seats = new Set([...players.values()].map(p => p.seat));
  for (const p of state.examples) {
    requireValid(game.independentBots && p.bot === true && p.ready === true && p.score === 0 &&
      typeof p.id === 'string' && p.id && p.id !== 'host' && !roster.has(p.id) && typeof p.name === 'string' &&
      Number.isInteger(p.seat) && p.seat >= 1 && p.seat <= game.maxSeats && !seats.has(p.seat));
    roster.set(p.id, p);
    seats.add(p.seat);
  }
  requireValid(state.capacity >= roster.size);
  requireValid(state.prefs == null || (game.id === STARWAR ? starSettings.validPrefs(state.prefs) :
    game.id === SPORTS ? sports.validPrefs(state.prefs) :
    game.id === FOREST ? validForestPrefs(state.prefs) :
    typeof state.prefs.plaza === 'boolean' && Object.keys(state.prefs).length === 1));
  if (game.id === FOREST && state.phase !== 'lobby') {
    requireValid(Object.keys(state.game).every(key => ['forest','avatarRevision'].includes(key)));
    requireValid(state.rounds === 4 && validClock(state, state.phase === 'forest' && state.game.forest?.stage !== 'waiting') &&
      forest.valid(state.game.forest, roster, state.phase, state.round, state.prefs?.forest));
    return;
  }
  if (game.lobbyOnly || game.id === FOREST) {
    requireValid(state.phase === 'lobby' && state.round === 0 && state.rounds === 0 && validClock(state, false));
    requireValid(Object.keys(state.game).every(key => key === 'avatarRevision'));
    return;
  }
  if (game.id === SPORTS) {
    const sport = state.game.sport;
    requireValid(validClock(state, sport?.stage === 'podium' && sport.autoNext === true));
    requireValid(Object.keys(state.game).every(key => ['avatarRevision','sport'].includes(key)));
    if (state.phase === 'lobby') {
      requireValid(state.round === 0 && state.rounds === 0 && !Object.hasOwn(state.game, 'sport'));
    } else {
      requireValid(roster.size >= game.minPlayers && ['sports','ended'].includes(state.phase) &&
        sports.valid(state, roster));
    }
    return;
  }
  // A saved checkpoint holds the time left, never a running timer handle.
  requireValid(validClock(state, starSettings.seconds(state, players) > 0));
  requireValid(Object.keys(state.game).every(key => ['avatarRevision','star','botIntel'].includes(key)));
  if (Object.hasOwn(state.game, 'botIntel')) {
    requireValid(state.phase === 'starwar' && state.game.botIntel instanceof Map);
    for (const [seat, memory] of state.game.botIntel) {
      requireValid(state.examples.some(p => p.seat === seat));
      for (const cells of [memory.safe, memory.danger, memory.swept ?? []]) {
        requireValid(Array.isArray(cells) && cells.length <= 144 && new Set(cells).size === cells.length &&
          cells.every(i => Number.isInteger(i) && i >= 0 && i < 144));
      }
    }
  }
  if (state.phase === 'lobby') {
    requireValid(state.round === 0 && !Object.hasOwn(state.game, 'star'));
  } else {
    // Undo checkpoints are credential-free. Check their game data against
    // the same roster that must still be seated for rewind to succeed.
    requireValid(game.id === STARWAR && starwar.valid({...state, players:roster}));
  }
}

function validatePersonal(room, entries) {
  for (const [id, p] of entries) {
    requireValid(room.players.has(id) && typeof p.notes === 'string' && typeof p.job === 'string');
    if (Object.hasOwn(p, 'notebook')) {
      requireValid((room.gameId === STARWAR && starNotes.valid(p.notebook)) ||
        (room.gameId === FOREST && room.phase !== 'lobby' && forestNotes.valid(p.notebook, room.game.forest, id)));
    }
  }
}

function validate(room, code) {
  requireValid(room && room.code === code && /^[1-9]\d{3}$/.test(code));
  const game = twins.roomGame(room);
  requireValid(game && game.id === room.gameId);
  requireValid(access.valid(room.access));
  requireValid(Number.isSafeInteger(room.savedAt) && Number.isSafeInteger(room.version));
  requireValid(Number.isInteger(room.round) && Number.isInteger(room.rounds) &&
    room.round >= 0 && room.round <= room.rounds && room.rounds <= 12);
  requireValid(['players','keys','pins','personal'].every(k => room[k] instanceof Map));
  requireValid(typeof room.guided === 'boolean' && Number.isSafeInteger(room.step) &&
    room.step >= 0 && room.sheets instanceof Map);
  requireValid(['report','hazards'].every(k => Array.isArray(room[k]) &&
    room[k].every(value => typeof value === 'string')));
  requireValid(room.game && typeof room.game === 'object' && !Array.isArray(room.game));
  if (room.phase === 'playback') {
    const {from, to, next} = room.game.playback || {};
    const clock = validClock(room, room.game.autoAdvance === true);
    requireValid(room.guided && clock && room.current === null &&
      Number.isInteger(from) && from >= 0 && from < to && to === room.report.length &&
      ['rations','items','dice'].includes(next) && room.game.settlement?.stage === next);
  }
  requireValid(['order','finished','flags','history','examples','retiredPins','undo','redo'].every(k => Array.isArray(room[k])));
  requireValid(room.durations && ['talk','turn','review'].every(k => Number.isSafeInteger(room.durations[k])));
  if (Object.hasOwn(room.durations, 'opening')) {
    const {opening} = room.durations;
    requireValid(inRange(opening, escapeTimeRange));
  }
  requireValid(['deadline','remaining'].every(k => room[k] === null ||
    (Number.isSafeInteger(room[k]) && room[k] >= 0)));
  validateGameState(room, game, room.players);
  for (const step of [...room.undo, ...room.redo]) {
    requireValid((step.gameId ?? DEFAULT_GAME) === room.gameId && !Object.hasOwn(step.flow, 'gameId'));
    if (game.id !== ESCAPE_HUNT) {
      const setting = ['settings','capacity'].includes(step.type) ||
        (game.independentBots && ['addBot','fillBots','remove'].includes(step.type));
      requireValid(setting ? step.flow.phase === 'lobby' :
        (game.id === STARWAR && ['star','starBot','reset'].includes(step.type)) ||
        (game.id === SPORTS && ['sport','reset'].includes(step.type)));
      // Forest capacity changes can move human seats. Check bots against the
      // human seats from that same snapshot, not the lobby's current numbers.
      if (game.id === FOREST) {
        requireValid(Array.isArray(step.participants) && step.participants.length === room.players.size);
        const members = new Map(step.participants.map(p => [p.id, p]));
        requireValid(members.size === room.players.size && new Set(step.participants.map(p => p.seat)).size === members.size &&
          step.participants.every(p => room.players.has(p.id) && Number.isInteger(p.seat) && p.seat >= 1 && p.seat <= game.maxSeats));
        validateGameState(step.flow, game, members);
      } else validateGameState(step.flow, game, room.players);
      if (Object.hasOwn(step, 'personal')) {
        requireValid(step.type === 'reset' && Array.isArray(step.personal));
        validatePersonal(room, step.personal);
      }
    }
  }
  const demo = !room.players.size && room.phase !== 'lobby' && room.examples.every(p => !p.bot);
  requireValid(room.players.size + room.examples.length <= (demo ? DEMO_SEATS : room.capacity));
  const seats = new Set();
  for (const p of [...room.players.values(), ...room.examples]) {
    requireValid(Number.isInteger(p.seat) && p.seat >= 1 && p.seat <= game.maxSeats && !seats.has(p.seat));
    seats.add(p.seat);
  }
  for (const [id,p] of room.players) {
    requireValid(id === p.id && typeof p.name === 'string' && (game.id === ESCAPE_HUNT || !p.bot));
  }
  let hosts = 0;
  for (const [key,id] of room.keys) {
    requireValid(/^[a-f0-9]{64}$/.test(key));
    if (id === 'host') hosts++;
    else requireValid(room.players.has(id));
  }
  requireValid(hosts === 1);
  for (const [id,pin] of room.pins) requireValid(room.players.has(id) && /^\d{6}$/.test(pin));
  validatePersonal(room, room.personal);
}

function encode(room, savedAt) {
  const out = {savedAt};
  for (const field of fields) out[field] = room[field];
  validate(out, room.code);
  return serialize(out);
}

function decode(row) {
  requireValid(row.payload && digest(row.payload) === row.digest);
  const room = deserialize(row.payload);
  if (!Object.hasOwn(room, 'gameId')) room.gameId = DEFAULT_GAME;
  // Historical saves predate optional individual records. The legacy
  // action flow remains in effect until a new session opts in explicitly.
  if (!Object.hasOwn(room, 'guided')) {
    room.guided = false;
    room.step = 0;
    room.sheets = new Map();
    room.report = [];
    room.hazards = [];
  }
  if (!Object.hasOwn(room, 'game')) room.game = {};
  if (!Object.hasOwn(room, 'capacity')) room.capacity = 9;
  // Early lobby-only previews allowed capacities below the six-player minimum.
  if (room.gameId === FOREST && room.phase === 'lobby') {
    for (const state of [room,...room.undo.map(s=>s.flow),...room.redo.map(s=>s.flow)]) {
      if (Number.isInteger(state.capacity) && state.capacity>0 && state.capacity<6) state.capacity=6;
    }
  }
  validate(room, row.code);
  restoreClock(room);
  return Object.assign(room, {streams:new Set(), requests:new Map(), attempts:new Map()});
}

function verify(db, schema) {
  const value = key => Object.values(db.prepare('PRAGMA ' + schema + '.' + key).get())[0];
  requireValid(value('application_id') === APP && value('user_version') === SCHEMA);
  requireValid(value('quick_check') === 'ok');
}

function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    fn();
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* SQLite may already have rolled back. */ }
    throw error;
  }
}

function createStorage(location) {
  const {dir, DatabaseSync, unlock} = lockDirectory(location);
  let db, closed = false;
  const files = [MAIN, BACKUP].map(name => path.join(dir, name));
  function close() {
    if (closed) return;
    closed = true;
    try { db?.close(); } finally { unlock(); }
  }
  try {
    const fresh = !files.some(file => fs.existsSync(file));
    const original = files.map(file => checkFile(file, fresh));
    if (!fresh) requireValid(original.every(stat => stat.size > 0));
    db = new DatabaseSync(files[0]);
    db.prepare('ATTACH DATABASE ? AS mirror').run(files[1]);
    const schemas = ['main', 'mirror'];
    if (!fresh) for (const schema of schemas) verify(db, schema);
    db.exec('PRAGMA fullfsync=ON; PRAGMA trusted_schema=OFF');
    for (const schema of schemas) {
      db.exec('PRAGMA ' + schema + '.journal_mode=DELETE; PRAGMA ' + schema +
        '.synchronous=EXTRA; PRAGMA ' + schema + '.secure_delete=ON');
    }
    if (fresh) transaction(db, () => {
      for (const schema of schemas) {
        db.exec('PRAGMA ' + schema + '.application_id=' + APP + '; PRAGMA ' + schema +
          '.user_version=' + SCHEMA + '; CREATE TABLE ' + schema +
          '.rooms (code TEXT PRIMARY KEY, payload BLOB NOT NULL, digest TEXT NOT NULL) STRICT');
      }
    });
    const scan = db.prepare('SELECT code, payload, digest FROM main.rooms ORDER BY code');
    const reads = schemas.map(schema => db.prepare('SELECT payload, digest FROM ' + schema +
      '.rooms WHERE code=?'));
    const writes = schemas.map(schema => db.prepare('INSERT OR REPLACE INTO ' + schema +
      '.rooms(code,payload,digest) VALUES (?,?,?)'));
    let verified = null;

    function load() {
      verified = null;
      try {
        requireValid(!closed);
        const rooms = [], checksums = new Map();
        for (const row of scan.iterate()) {
          const copy = reads[1].get(row.code);
          requireValid(copy && copy.digest === row.digest && digest(copy.payload) === row.digest);
          rooms.push(decode(row));
          checksums.set(row.code, row.digest);
        }
        requireValid(db.prepare('SELECT count(*) AS n FROM mirror.rooms').get().n === rooms.length);
        verified = checksums;
        return rooms;
      } catch { throw failure(OPEN_ERROR); }
    }

    function save(room) {
      try {
        requireValid(!closed);
        if (!verified) load();
        files.forEach((file,i) => {
          const now = checkFile(file);
          requireValid(now.size > 0 && now.ino === original[i].ino && now.dev === original[i].dev);
        });
        const savedAt = Date.now();
        const payload = encode(room, savedAt), checksum = digest(payload);
        transaction(db, () => {
          // Do not replace an externally changed or unreadable row with a
          // new version, even if the in-memory room still looks healthy.
          const expected = verified.get(room.code);
          for (const statement of reads) {
            const prior = statement.get(room.code);
            requireValid(expected ? prior && prior.digest === expected &&
              digest(prior.payload) === expected : !prior);
          }
          for (const statement of writes) statement.run(room.code, payload, checksum);
        });
        verified.set(room.code, checksum);
        room.savedAt = savedAt;
      } catch { throw failure(SAVE_ERROR); }
    }
    return {load, save, close};
  } catch {
    close();
    throw failure(OPEN_ERROR);
  }
}

// Explicit, offline recovery only. Retain a damaged file for inspection and
// validate every saved room in the source before changing any destination.
function restoreBackup(location, fromPrimary = false) {
  const {dir, DatabaseSync, unlock} = lockDirectory(location);
  const source = path.join(dir, fromPrimary ? MAIN : BACKUP);
  const target = path.join(dir, fromPrimary ? BACKUP : MAIN);
  const suffix = randomUUID();
  const temp = target + '.restore-' + suffix;
  let db;
  try {
    requireValid(checkFile(source).size > 0);
    db = new DatabaseSync(source);
    verify(db, 'main');
    const scan = db.prepare('SELECT code, payload, digest FROM rooms');
    for (const row of scan.iterate()) decode(row);
    db.close();
    db = null;
    fs.copyFileSync(source, temp, fs.constants.COPYFILE_EXCL);
    const fd = fs.openSync(temp, 'r+');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    for (const ext of ['-journal','-shm','-wal','']) {
      if (!fs.existsSync(target + ext)) continue;
      checkFile(target + ext);
      fs.renameSync(target + ext, target + '.retained-' + suffix + ext);
    }
    fs.renameSync(temp, target);
    if (process.platform !== 'win32') {
      const fd = fs.openSync(dir, 'r');
      try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    }
  } catch { throw failure('恢复失败，请保留存档目录并检查来源文件。'); }
  finally {
    try { db?.close(); } finally { unlock(); }
  }
}

module.exports = { createStorage, restoreBackup };
