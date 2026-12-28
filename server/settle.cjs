'use strict';

// Settlement follows sections 8–17 of the supplied rulebook. Only the eight
// report lines, HP and the final ranking are intended for the public display.
const crypto = require('node:crypto');
const {byFloor, floor} = require('../public/routes.mjs');
const {remove} = require('./stock.cjs');
const {styleFor} = require('./bot-style.cjs');
const journey = require('./journey.cjs');
const MAX_HP = 10;
const GAS = [1, 2, 2, 3, 3, 4];
const gasDamage = round => GAS[Math.min(round,GAS.length)-1];
const FLOORS = Object.keys(byFloor);
const list = players => players.map(p => p.seat + ' 号').join('、');
const enabled = (room, id) => !room.game.blocked.includes(id);
const ordered = room => [...room.sheets.values()].sort((a, b) => a.seat - b.seat);

const {append:log} = require('./personal-records.cjs');

function hp(p, delta, source) {
  const before = p.hp;
  p.hp = Math.max(p.boost ? 1 : 0, Math.min(MAX_HP, before + delta));
  const amount = p.hp - before;
  log(p, source + ' · 生命 ' + (amount >= 0 ? '+' : '') + amount + '，现为 ' + p.hp);
  return amount;
}

// Record the actual loss at this step. Later damage, healing or a move to
// B701 can all make the final sheet misleading during playback.
function takeDamage(p, damage, source) {
  const loss = -hp(p, -damage, source);
  if (!damage) return '未扣血';
  if (!loss && !p.hp) return '未扣血（生命已为 0）';
  const text = loss ? '扣 ' + loss + ' 血' : '未扣血';
  return p.boost && loss < damage ? text + '，肾上腺素保留 1 血' : text;
}

function spend(room, p, item) {
  if (!p.bag.includes(item)) return false;
  remove(p, item);
  room.game.spent.push(item);
  return true;
}

function drop(p) {
  p.bundle = [];
  return p.bag.splice(0);
}

function showHP(room, players) {
  const bySeat = new Map(players.map(p => [p.seat, p.hp]));
  for (const player of [...room.players.values(), ...room.examples]) {
    if (bySeat.has(player.seat)) player.score = bySeat.get(player.seat);
  }
}

// The server often resolves several steps in one request. Keep the public
// numbers at each boundary, separate from the current (possibly later) HP.
// Never store a room, damage source, skill target or card in these rows.
function reportStep(room, text) {
  const index = room.report.length;
  const steps = room.game.hpSteps ??= [];
  const previous = steps[index - 1];
  steps[index] = ordered(room).map(p => {
    const before = index ? previous?.find(row => row.seat === p.seat)?.hp : p.shadow ? 0 : p.lastHp;
    const row = {seat:p.seat, hp:p.hp, delta:Number.isInteger(before) ? p.hp - before : 0};
    if (p.shadow) row.shadow = true;
    else {
      if (p.infect > 0) row.infected = p.infect;
      if (!room.game.ended && p.boost) row.active = true;
      if (!room.game.ended && p.nextBoost) row.pending = true;
    }
    return row;
  });
  room.report.push(text);
}

function revive(p) {
  p.shadow = false;
  p.hp = Math.min(MAX_HP, p.blood);
  p.blood = 0;
  log(p, '在 ' + p.location + ' 复活，生命 ' + p.hp);
}

function onRound(room) {
  room.report = [];
  delete room.game.hpSteps;
  delete room.game.settlement;
  const players = ordered(room);
  for (const p of players) {
    delete p.plan.recap;
    // Older saves deferred the revival itself until the following turn.
    const deferred = p.shadow && p.blood >= 2;
    if (deferred) revive(p);
    p.revived = deferred || (!p.shadow && p.protectNext === true);
    delete p.protectNext;
    if (p.revived) log(p, '复活后首轮，免毒气和水粮，须离开原房间');
    p.boost = !p.shadow && !!p.nextBoost;
    p.nextBoost = false;
    if (!p.shadow) p.lastHp = p.hp;
    if (p.boost) log(p, '肾上腺素生效，本轮速度 10，生命最低为 1');
  }
  showHP(room, players);
}

function combatant(p) {
  let strength = p.power, gun = false;
  for (const card of p.bag) {
    if (card === '霰弹枪') strength += 4;
    if (card === '刀' || card === '手枪') strength += 2;
    if (card === '霰弹枪' || card === '手枪' || (card === '刀' && p.job === '雇佣兵')) gun = true;
  }
  return {p, strength, gun};
}

function groupByRoom(living) {
  const groups = new Map();
  for (const p of living) {
    if (!groups.has(p.location)) groups.set(p.location, []);
    groups.get(p.location).push(p);
  }
  return groups;
}

function roomsAndCombat(room, groups) {
  // Immediate movement and draw effects have already run at the table.
  const surgery = groups.get('B202') || [];
  const open = enabled(room, 'B202');
  const operating = surgery.length === 2 && open;
  for (const p of surgery) {
    const recap = p.plan.recap;
    if (operating) {
      const gain = hp(p, 4, '手术');
      recap.room = gain ? '手术回复 ' + gain + ' 血，免战' : '已满血，手术免战';
      recap.combat = '手术免战';
      journey.note(room, p, 'surgery');
    } else if (!open) {
      recap.room = '手术室已关闭，未手术';
    } else {
      recap.room = surgery.length === 1 ? '只有一名存活者，未手术' : '存活者超过两人，转入乱斗';
    }
  }
  // Section 8.3 does not disclose surgery or rooms disabled by a hacker.
  reportStep(room, '房间效果无公开项目');
  const events = combat(room, groups, {operating});
  reportStep(room, events.join('；') || '未发生战斗');
}

function combat(room, groups, {operating=false, opening=false}) {
  const publicEvents = [];
  const infections = opening ? [] : publicEvents;
  // Legacy sessions did not have a separate birth encounter. Their first
  // movement remains the initial, mark-only encounter for compatibility.
  const marksOnly = opening || (room.round === 1 && !room.game.opening);
  for (const [id, group] of groups) {
    if (group.length < 2) continue;
    if (!(id === 'B202' && operating)) {
      const kind = group.length > 2 ? '乱斗' : '战斗';
      const fighters = group.map(combatant);
      const best = Math.max(...fighters.map(f => f.strength));
      const leaders = fighters.filter(f => f.strength === best);
      const suppression = leaders.some(f => f.gun);
      for (const {p, strength, gun} of fighters) {
        journey.note(room, p, 'battle', group.length, opening);
        // Snapshot the owner's numbers here. Later gifts, juice and death
        // can change the sheet. Neither public report nor journey gets them.
        const bonus = strength - p.power;
        const stats = '武力 ' + p.power + (bonus ? ' + 武器 ' + bonus + ' = ' + strength : '');
        const detail = (opening ? '出生' : '') + kind + ' · ' + stats + (gun ? ' · 持枪 · ' : ' · 无枪 · ');
        if (strength === best) {
          const result = detail + (leaders.length > 1 ? '战力并列最高' : '战力最高') + '，未扣血';
          log(p, result);
          if (!opening) p.plan.recap.combat = result;
          continue;
        }
        const full = suppression && !gun;
        const gap = best - strength;
        const reason = detail + (full ? '遭枪械压制' : '战力差 ' + gap);
        const loss = takeDamage(p, full ? best : gap, reason);
        if (!opening) p.plan.recap.combat = reason + '，' + loss;
      }
      publicEvents.push(id + ' ' + kind);
    }
    for (const carrier of group.filter(p => p.job === '病毒携带者')) {
      for (const p of group) {
        if (p === carrier) continue;
        p.infect++;
        if (!opening) {
          p.plan.recap.combat += ' · 感染' + (marksOnly ? '仅加标记' : takeDamage(p, group.length - 1, '感染'));
        }
        infections.push(p.seat + ' 号感染 ' + p.infect + ' 层');
      }
    }
  }
  // Sort room names independently of seat order. Never interleave private
  // starting groups with the public list of infection markers.
  return opening ? [...publicEvents.sort(), ...infections.sort()] : publicEvents;
}

function drain(room, living, shadows, groups) {
  const sites = new Set();
  let total = 0;
  for (const shadow of shadows) {
    const victims = (groups.get(shadow.location) || []).filter(p => p.job !== '暗影使者');
    if (!victims.length) continue;
    sites.add(shadow.location);
    for (const target of victims) hp(target, -1, '暗影吸血');
    shadow.blood += victims.length;
    journey.note(room, shadow, 'drain', victims.length);
    total += victims.length;
    log(shadow, '本轮吸取 ' + victims.length + '，累计 ' + shadow.blood);
  }
  if (total) {
    for (const p of living) if (p.job === '暗影使者') hp(p, total, '暗影恢复');
  }
  reportStep(room, sites.size ? '发生暗影吸血 · ' + [...sites].join('、') : '未发生暗影吸血');
}

function rockets(room, living, groups) {
  const sites = [];
  for (const p of living) {
    const site = p.plan.rocket;
    if (!site || !p.bag.includes('火箭筒')) continue;
    sites.push(site);
    journey.note(room, p, 'rocket', site);
    for (const target of groups.get(site) || []) hp(target, -4, '火箭筒');
  }
  reportStep(room, sites.length ? '火箭筒袭击 · ' + sites.join('、') : '无火箭筒袭击');
}

function gasProtection(room, p, level) {
  const site = p.location;
  if (!room.hazards.includes(level)) return '所在楼层无毒气';
  if (site === 'B501' && !room.hazards.includes('B4')) return 'B4 无毒气，大仓库安全';
  if (p.revived) return '复活后首轮免疫毒气';
  if (p.bag.includes('防毒面具')) return '防毒面具挡住毒气';
  if (site === '202' && enabled(room, site)) return '停机坪免疫毒气';
  // Do not disclose a secret detox or the action that caused it.
  if (room.game.safe.includes(site)) return '未受毒气伤害';
  return '';
}

function gas(room, living) {
  const votes = new Map();
  for (const p of living) {
    const {vote, weight} = p.plan;
    if (!FLOORS.includes(vote) || room.hazards.includes(vote)) continue;
    const count = Number.isSafeInteger(weight) && weight > 0 ? weight : 1;
    votes.set(vote, (votes.get(vote) || 0) + count);
    journey.note(room, p, 'vote', vote, count);
  }
  const high = Math.max(0, ...votes.values());
  const added = FLOORS.filter(f => votes.get(f) === high);
  room.hazards.push(...added);
  const modifiers = living.filter(p => p.job === '化学家').map(p => p.plan.chem);
  for (const p of living) {
    const site = p.location, level = floor(site);
    const protection = gasProtection(room, p, level);
    if (protection) {
      p.plan.recap.gas = protection;
      continue;
    }
    let damage = gasDamage(room.round);
    for (const effect of modifiers) {
      if (effect === 'plus' && added.includes(level)) damage += 2;
      if (effect === site) damage -= 2;
    }
    p.plan.recap.gas = '毒气' + takeDamage(p, Math.max(0, damage), '毒气');
  }
  reportStep(room, added.length ? '新增毒气楼层 · ' + added.join('、') : '没有新增毒气楼层');
}

function check(ok, message, status=409) {
  if (!ok) throw Object.assign(new Error(message), {status});
}

function owesRations(room, p) {
  return room.round >= 2 && !p.shadow && !p.revived &&
    !(p.location === 'B204' && enabled(room, 'B204'));
}

function availableRations(p) {
  return {water:p.bag.includes('水'), food:p.bag.includes('粮食')};
}

function beginChoices(room, stage, required) {
  room.game.settlement = {
    stage, required:required.map(p => p.seat), openedAt:room.version + 1, changed:{}
  };
}

function choiceStatus(room, stage, key) {
  const state = room.game.settlement;
  if (state?.stage !== stage) return null;
  const confirmed = ordered(room).filter(p => state.required.includes(p.seat) && p.plan[key]);
  return {required:state.required, confirmed:confirmed.map(p => p.seat)};
}

function checkChoiceVersion(room, p, expectedVersion, label) {
  // Two seats may answer the same version concurrently. A stale answer for
  // this seat, or one from a previous phase or undo, cannot replace it.
  const state = room.game.settlement;
  const minimum = Math.max(state.openedAt, state.changed[p.seat] || 0);
  check(Number.isSafeInteger(expectedVersion) && expectedVersion >= minimum &&
    expectedVersion <= room.version, label + '选择已更新，请刷新后再试');
}

function prepareRations(room, living) {
  const required = living.filter(p => owesRations(room, p));
  if (!required.length) return false;
  const bots = new Set(room.examples.filter(p => p.bot).map(p => p.seat));
  for (const p of required) {
    p.plan.ration = bots.has(p.seat) ? availableRations(p) : null;
    // After combat and gas, keep supplies if spending every remaining
    // ration gives the same HP as skipping. Never override a human choice.
    if (p.plan.ration && room.round<room.rounds) {
      const floor=p.boost?1:0;
      const missing=Number(!p.plan.ration.water)+Number(!p.plan.ration.food);
      if (p.hp-missing<=floor) p.plan.ration={water:false,food:false};
    }
  }
  beginChoices(room, 'rations', required);
  return true;
}

function rationStatus(room) {
  return choiceStatus(room, 'rations', 'ration');
}

function chooseRation(room, me, {water, food, expectedVersion}) {
  const p = room.sheets.get(me);
  const state = room.game.settlement;
  check(state?.stage === 'rations', '已结束水粮确认');
  check(p && state.required.includes(p.seat), '本轮无需提交水粮', 403);
  checkChoiceVersion(room, p, expectedVersion, '水粮');
  check(typeof water === 'boolean' && typeof food === 'boolean', '请选择是否上交水和粮食', 400);
  check(!water || p.bag.includes('水'), '没有可上交的水');
  check(!food || p.bag.includes('粮食'), '没有可上交的粮食');
  p.plan.ration = {water, food};
  state.changed[p.seat] = room.version + 1;
}

function rations(room, living) {
  const lines = [];
  if (room.round >= 2) {
    for (const p of living) {
      const seat = p.seat + ' 号';
      if (!owesRations(room, p)) {
        lines.push(seat + '免交');
        continue;
      }
      const supplied = ['水', '粮食'].filter(item => {
        const chosen = room.game.interactive
          ? p.plan.ration?.[item === '水' ? 'water' : 'food']
          : p.plan.use.includes(item);
        return chosen && spend(room, p, item);
      });
      const missing = ['水','粮食'].filter(item => !supplied.includes(item));
      if (supplied.length) journey.note(room, p, 'ration', supplied);
      if (missing.length) hp(p, -missing.length, '未上交' + missing.join('和'));
      lines.push(seat + (supplied.length ? '交' + supplied.join('和') : '未交'));
    }
  }
  reportStep(room, lines.join('；') || (room.round === 1 ? '首轮免交水粮' : '无需上交水粮'));
}

function itemStatus(room) {
  return choiceStatus(room, 'items', 'items');
}

function copies(cards, name) {
  return cards.filter(item => item === name).length;
}

// A host can skip an unplayed turn. Legacy completed plans did not
// carry a moved flag, so only an explicit false cancels the recovery.
const hypnoticRecovery=p=>p.plan.hypno && p.plan.moved!==false;
// Decide only after combat, gas, gifts and rations. The free hypnosis heal
// is queued first; adrenaline protects next round, never this death check.
function botItems(room,p,hazardCount=room.hazards.length) {
  const final = room.round >= room.rounds;
  const style = styleFor(room,p.seat);
  const held = item => copies(p.bag,item);
  const hp = Math.min(MAX_HP, p.hp + Number(!!hypnoticRecovery(p)));
  const missing = MAX_HP - hp;
  // Before the finale stop at nine rather than spending the last pill
  // for a single point. This also applies after taking multiple pills.
  const pills = Math.min(held('药片'),final ? Math.ceil(missing/2) : Math.floor(missing/2));
  const healed = Math.min(MAX_HP, hp + 2*pills);
  const bottles = held('果汁');
  const mixer = p.job === '饮品师';
  // A normal roll of one loses *all* equipment. Risk it to survive at
  // zero, but protect gold for the final conversion and valuable gear.
  const valuable = held('金条') || (!final && (held('药片')>pills ||
    (p.job==='雇佣兵' && held('刀')) || p.bag.some(item=>
      ['手枪','霰弹枪','防毒面具','次元口袋','循环回收装置'].includes(item))));
  let juice = Math.min(1,bottles);
  if (mixer || !healed) juice = bottles;
  else if (valuable) juice = 0;
  else if (final) juice = bottles;
  else if (style==='cautious' && healed>3 && p.bag.length>bottles) juice = 0;
  else if (style==='aggressive') juice = Math.min(2,bottles);
  const danger = healed <= 5 || p.speed < 3 || hazardCount >= 3 ||
    (!held('水') && !held('粮食') && healed <= 7);
  const adrenaline = !final && !!held('肾上腺素') && !!(healed || juice) &&
    (danger || style==='aggressive' || room.round+1 === room.rounds || held('肾上腺素') > 1);
  const choices = mixer ? Array.from({length:juice},()=>({
    to:p.seat,faces:healed < MAX_HP ? [3,p.speed < 4 ? 4 : 5,6] : [3,4,5]
  })) : [];
  return {pills,adrenaline,juice,choices};
}

function prepareItems(room, living) {
  if (!living.length) return false;
  const bots = new Set(room.examples.filter(p => p.bot).map(p => p.seat));
  for (const p of living) {
    // Everyone still alive at this boundary gets the same prompt, including
    // seats with zero HP or an empty bag. Only the owner sees card choices.
    if (bots.has(p.seat)) p.plan.items = botItems(room,p);
    else if (room.game.itemStage) p.plan.items = null;
  }
  if (!room.game.itemStage) return false;
  beginChoices(room, 'items', living);
  return true;
}

// null explicitly opts into a standard die. An omitted field or malformed
// subset must never silently change the odds of a submitted bottle.
function validJuiceFaces(faces) {
  return faces === null || (Array.isArray(faces) && faces.length === 3 && new Set(faces).size === 3 &&
    faces.every(n => Number.isInteger(n) && n >= 1 && n <= 6));
}

function chooseItems(room, me, {pills, adrenaline, juice, choices, expectedVersion}) {
  const p = room.sheets.get(me);
  const state = room.game.settlement;
  check(state?.stage === 'items', '已结束道具确认');
  check(p && !p.shadow && state.required.includes(p.seat), '本轮无需提交道具', 403);
  checkChoiceVersion(room, p, expectedVersion, '道具');
  check([pills, juice].every(n => Number.isSafeInteger(n) && n >= 0) &&
    typeof adrenaline === 'boolean' && Array.isArray(choices), '请选择有效的道具和数量', 400);
  check(pills <= copies(p.bag, '药片') && juice <= copies(p.bag, '果汁') &&
    (!adrenaline || p.bag.includes('肾上腺素')), '背包中没有足够的道具');
  check(choices.length === (p.job === '饮品师' ? juice : 0), '果汁使用数量与选择不一致', 400);
  const targets = new Set(ordered(room).filter(s => !s.shadow).map(s => s.seat));
  const selected = choices.map(choice => {
    const {to, faces} = choice || {};
    check(targets.has(to), '请选择存活玩家');
    check(validJuiceFaces(faces), '请选择普通投骰或三张不同的效果卡', 400);
    return {to, faces:faces === null ? null : [...faces]};
  });
  p.plan.items = {pills, adrenaline, juice, choices:selected};
  state.changed[p.seat] = room.version + 1;
}

function juice(room, p, roll) {
  const status = ['丢弃全部道具', '无事发生', '武力 +1', '速度 +1', '负重 +1', '生命 +2'];
  log(p, '果汁抽中 ' + roll + ' · ' + status[roll - 1]);
  switch (roll) {
    case 1: (room.game.stock[p.location] ??= []).push(...drop(p)); break;
    case 3: p.power++; break;
    case 4: p.speed++; break;
    case 5: p.load++; break;
    case 6: hp(p, 2, '果汁'); break;
  }
}

// Each queued instruction contains only values. A checkpoint between bottles
// must survive serialization without rerunning earlier healing or card costs.
function itemQueue(living) {
  const queue = [];
  for (const p of living) {
    if (hypnoticRecovery(p)) queue.push({seat:p.seat, item:'催眠恢复'});
    let bottle = 0;
    // A submitted zero is a deliberate opt-out. Only a missing response
    // (forced advance) or a legacy session retains the original plan.
    const selected = p.plan.items;
    const cards = selected ? [
      ...Array(selected.pills).fill('药片'),
      ...(selected.adrenaline ? ['肾上腺素'] : []),
      ...Array(selected.juice).fill('果汁')
    ] : p.plan.use;
    const choices = selected?.choices ?? p.plan.juice;
    for (const item of cards) {
      if (!['药片', '肾上腺素', '果汁'].includes(item)) continue;
      const choice = item === '果汁' && p.job === '饮品师' ? choices?.[bottle++] : null;
      queue.push({seat:p.seat, item, target:choice?.to ?? p.seat, faces:choice?.faces});
    }
  }
  return queue;
}

function consumeJuice(room, state, owner, target, faces) {
  check(spend(room, owner, '果汁'), '这瓶果汁已不可用');
  const roll = state.locked ?? (faces ? faces[crypto.randomInt(3)] : crypto.randomInt(1, 7));
  delete state.locked;
  juice(room, target, roll);
  journey.note(room, owner, 'juice', target.seat, roll, target !== owner);
  if (target !== owner) log(owner, target.seat + ' 号的果汁抽中 ' + roll);
  state.used.push(owner.seat + ' 号使用果汁（' + roll + ' 点）');
  return roll;
}

function rollDice(room, me, id) {
  const state = room.game.settlement;
  const die = state?.dice;
  check(state?.stage === 'dice' && die && die.result === null, '请等待房主继续结算');
  check(id === undefined || id === die.id, '这一瓶已结算，请刷新后再试');
  check(me === 'host' || room.players.get(me)?.seat === die.seat, '请由本人或房主掷骰', 403);
  const players = ordered(room);
  const owner = players.find(p => p.seat === die.seat);
  const target = players.find(p => p.seat === die.target);
  die.result = consumeJuice(room, state, owner, target, state.queue[0].faces);
  state.queue.shift();
  showHP(room, players);
}

function items(room, living, state) {
  const bySeat = new Map(living.map(p => [p.seat,p]));
  while (state.queue.length) {
    const {seat, item, target, faces} = state.queue[0];
    const p = bySeat.get(seat);
    if (item === '果汁' && p.bag.includes(item) && bySeat.has(target)) {
      if (room.game.interactive || room.game.itemStage) {
        state.stage = 'dice';
        state.dice = {id:crypto.randomUUID(), index:++state.index, seat, target, result:null};
        room.game.settlement = state;
        return false;
      }
      consumeJuice(room, state, p, bySeat.get(target), faces);
    } else if (item === '催眠恢复') {
      hp(p, 1, item);
    } else if (item !== '果汁' && spend(room, p, item)) {
      journey.note(room, p, 'use', item);
      if (item === '药片') hp(p, 2, '药片');
      if (item === '肾上腺素') {
        p.nextBoost = true;
        log(p, '肾上腺素将在下一轮生效');
      }
      state.used.push(seat + ' 号使用' + item);
    }
    // A roll of 1 can discard the remaining cards, including a later bottle.
    state.queue.shift();
  }
  reportStep(room, state.used.join('；') || '没有使用公开结算道具');
  return true;
}

function deaths(room, living, opening=false) {
  // Freeze the death set once. Roles earlier in seat order cannot change
  // which players were alive at this boundary.
  const lost = living.filter(p => p.hp === 0);
  const survivors = living.filter(p => p.hp > 0);
  const loot = [];
  const infection = lost.reduce((sum, p) => sum + p.infect, 0);
  for (const p of lost) {
    journey.note(room, p, 'shadow', opening);
    loot.push(...drop(p));
    Object.assign(p, {shadow:true, location:'B701', blood:0, infect:0, nextBoost:false, revived:false});
    if (opening) log(p, '成为暗影，首轮从 B701 出发');
  }
  for (const p of survivors) {
    if (p.job === '入殓师' && lost.length) {
      p.load += lost.length;
      log(p, '负重 +' + lost.length);
      // Birth combat and the normal death check can both occur in round 1.
      if (loot.length && p.used?.relicRound !== room.round) {
        const [item] = loot.splice(crypto.randomInt(loot.length), 1);
        (p.used ??= {}).relicRound = room.round;
        p.bag.push(item);
        journey.note(room, p, 'relic', item);
        log(p, '收取遗物 · ' + item);
      }
    }
    if (p.job === '病毒携带者' && infection) hp(p, infection, '感染恢复');
    if (p.job === '预言家') {
      const count = lost.filter(v => p.plan.forecast.includes(v.seat)).length;
      if (count) {
        journey.note(room, p, 'hit', count);
        p.points += count * 2;
        hp(p, count, '预告命中');
        log(p, '获得 ' + (count * 2) + ' 点自由基因');
      }
    }
  }
  if (loot.length) (room.game.stock.B701 ??= []).push(...loot);
  return { lost, survivors };
}

function openingBattle(room) {
  check(room.round === 1 && room.game.openingPending && !room.game.opening, '出生战斗已结束');
  journey.birth(room);
  const players = ordered(room);
  const living = players.filter(p => !p.shadow);
  const before = players.map(p => p.hp);
  const events = combat(room, groupByRoom(living), {opening:true});
  const {lost, survivors} = deaths(room, living, true);
  if (lost.length) events.push(list(lost) + '成为暗影');
  for (const p of survivors) p.lastHp = p.hp;
  for (const p of players) log(p, '出生战斗结束，生命 ' + p.hp);
  const scores = players.map((p,i) => ({seat:p.seat, hp:p.hp, loss:before[i] - p.hp}));
  room.game.opening = {events, scores};
  room.game.openingPending = false;
  showHP(room, players);
}

function rank(room, players, survivors) {
  if (survivors.length && room.round >= room.rounds) {
    for (const p of survivors) {
      const before = p.hp;
      while (p.hp < MAX_HP && spend(room, p, '金条')) p.hp++;
      if (p.hp > before) journey.note(room, p, 'convert', p.hp - before);
      if (p.hp > before) log(p, '金条兑换 · 生命 +' + (p.hp - before));
    }
  }
  function compare(a, b) {
    if (!survivors.length) return b.lastHp - a.lastHp;
    if (a.shadow !== b.shadow) return a.shadow ? 1 : -1;
    return b.hp - a.hp || b.power - a.power;
  }
  const sorted = [...players].sort(compare);
  let place = 1;
  room.game.ranks = sorted.map((p, index) => {
    if (index && compare(sorted[index - 1], p) !== 0) place = index + 1;
    return {seat:p.seat, hp:p.hp, rank:place, score:10 - place};
  });
}

function resolve(room) {
  const game = room.game;
  if (game.ended || game.resolvedRound === room.round) return 'review';
  if (game.settlement) return game.settlement.stage;
  journey.lockRoutes(room);
  const players = ordered(room);
  const living = players.filter(p => !p.shadow), shadows = players.filter(p => p.shadow);
  const groups = groupByRoom(living);
  room.report = [];
  game.hpSteps = [];
  // The plan belongs to one player, is restored with undo and is never
  // copied to the public report. Capture location before the death check.
  for (const p of players) {
    p.plan.recap = {
      round:room.round, location:p.location, room:'',
      combat:p.shadow ? '暗影不参战' : '未发生战斗',
      gas:p.shadow ? '暗影免疫毒气' : ''
    };
  }
  roomsAndCombat(room, groups);
  drain(room, living, shadows, groups);
  rockets(room, living, groups);
  gas(room, living);
  if (game.interactive && prepareRations(room, living)) {
    showHP(room, players);
    return 'rations';
  }
  return continueSettlement(room);
}

function continueSettlement(room, force=false, fallbackRations) {
  const game = room.game;
  if (game.ended || game.resolvedRound === room.round) return 'review';
  const players = ordered(room);
  const living = players.filter(p => !p.shadow), shadows = players.filter(p => p.shadow);
  let state = game.settlement;
  if (state?.stage === 'dice') {
    check(state.dice.result !== null, '请先掷骰，再继续结算');
  } else if (state?.stage === 'items') {
    const status = itemStatus(room);
    check(force === true || status.required.length === status.confirmed.length, '请等待所有人确认道具');
    state = {queue:itemQueue(living), used:[], index:0};
  } else {
    const status = rationStatus(room);
    check(!status || force || status.required.length === status.confirmed.length, '请等待所有人确认水粮');
    if (status && force === true && fallbackRations === 'available') {
      for (const p of living) {
        // A confirmed refusal (including false/false) is binding. Deduction
        // still occurs once in rations(), through the normal inventory path.
        if (status.required.includes(p.seat) && p.plan.ration == null) p.plan.ration = availableRations(p);
      }
    }
    rations(room, living);
    if (prepareItems(room, living)) {
      showHP(room, players);
      return 'items';
    }
    state = {queue:itemQueue(living), used:[], index:0};
  }
  if (!items(room, living, state)) {
    showHP(room, players);
    return 'dice';
  }
  delete game.settlement;
  const {lost, survivors} = deaths(room, living);
  // Only shadows from the start of settlement can return. They miss this
  // round's living-role rewards, but count for every end condition and rank.
  const revived = shadows.filter(p => p.blood >= 2);
  for (const p of revived) {
    revive(p);
    journey.note(room, p, 'revive');
    survivors.push(p);
  }
  game.ended = room.round >= room.rounds || (players.length > 1 && survivors.length < 2);
  if (game.ended) rank(room, players, survivors);
  else for (const p of revived) p.protectNext = true;
  for (const p of lost) log(p, game.ended ? '成为暗影' : '成为暗影，下轮从 B701 出发');
  const changes = [lost.length ? list(lost) + '成为暗影' : '没有新增暗影'];
  if (revived.length) changes.push(list(revived) + '复活');
  if (game.ended) changes.push('本局结束');
  for (const p of players) p.boost = false;
  reportStep(room, changes.join('；'));
  showHP(room, players);
  game.resolvedRound = room.round;
  return 'review';
}

// The host confirms an already committed result. Replaying the result must
// not roll dice or consume items a second time.
function finish() {}

module.exports = {resolve, onRound, finish, openingBattle, combatant, gasDamage, continueSettlement, owesRations, rationStatus, chooseRation,
  itemStatus, chooseItems, rollDice, validJuiceFaces, botItems};
