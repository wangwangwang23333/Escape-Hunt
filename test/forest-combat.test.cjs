'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {attack, respond, eliminate, compare, freeCards, canTarget} = require('../server/forest-combat.cjs');
const game = require('../server/forest.cjs');
const {identities,defaultForestRules} = require('../public/forest-rules.js');

function table(count = 13, round = 4, n = 6) {
  const cards = Array.from({length:count}, (_, i) => i + 1);
  const people = identities(count).map((identity, i) => ({
    id:'id' + (i + 1), name:'玩家' + (i + 1), seat:i + 1, identity,
    hp:20, cards:[...cards], skills:[], used:[], protected:false, sleeping:false, defended:false,
    dodged:false, host:null, wolves:null, death:null, receipts:[]
  }));
  const f = {count, round, n, people, stage:'hunt', actor:people[0].id, battle:null, reaction:null, events:[]};
  return {f, players:people};
}

const results = f => f.events.filter(e => e.hunt).map(e => e.hunt);
const scenes = f => f.events.filter(e => e.cue || e.hunt);
const sequence = f => scenes(f).map(e => e.cue?.skill ?? e.hunt.outcome);

test('开场组合技与同时生效的对决增益各占一幕，技能只记录当时的公开座位', () => {
  const {f, players:[a,b,c,d,e]} = table(12);
  f.stage='extra';
  a.skills=[5,6,8,11,13,18,20];
  const fourth=f.people[9];
  assert.ok(attack(f,a.id,[fourth.id,b.id,c.id]));
  const [opening,win,modifiers,sleep]=scenes(f);
  assert.ok(opening.cue.opening);
  assert.deepEqual([opening.cue.skill,...opening.cue.also.map(x=>x.skill)],[8,13,20]);
  assert.equal(win.hunt.outcome,'win');
  assert.deepEqual([modifiers.cue.skill,...modifiers.cue.also.map(x=>x.skill)],[6,5,11]);
  assert.equal(sleep.cue.skill,18);
  assert.equal(sequence(f).filter(s=>s===18).length,1);
  assert.equal(sequence(f).filter(s=>s===8).length,1);
  assert.equal(scenes(f).filter(e=>e.cue?.opening).length,1);
  const before=structuredClone(f.events);
  [a.seat,d.seat]=[d.seat,a.seat];
  [e.name,b.name]=[b.name,e.name];
  assert.deepEqual(f.events,before);
  for(const e of f.events){
    assert.equal(e.kind==='cue',!!e.cue);
    if(!e.cue)continue;
    assert.equal(e.hunt,undefined);
    assert.ok(results(f).some(h=>h.hitId===e.cue.hitId));
    for(const part of [e.cue,...e.cue.also]){
      for(const p of [part.owner,part.subject])assert.deepEqual(Object.keys(p).sort(),['id','name','seat']);
    }
  }
  assert.doesNotMatch(JSON.stringify(f.events),/identity|cards|receipts|hp|♠|♦/);
});

test('拒绝替挡、放弃断尾、免疫和小局免卡均不误播未发动的技能', () => {
  const {f, players:[a,b,c]}=table(6,2,3);
  a.skills=[3,13,20];
  b.skills=[2,11,17];c.skills=[15];
  assert.equal(attack(f,a.id,[b.id]),false);
  assert.deepEqual(sequence(f),[]);
  assert.equal(respond(f,c.id,false),false);
  assert.deepEqual(sequence(f),[3]);
  assert.ok(respond(f,b.id,false));
  assert.deepEqual(sequence(f),[3,'win',3]);
  assert.deepEqual(scenes(f).filter(e=>e.cue).map(e=>e.cue.label),['免疫尖刺','免疫减损']);
});

test('防守胜的增益指向胜方，剧毒与食腐按同一击的淘汰批次各展示一次', () => {
  const {f,players:[a,b,c]}=table();
  a.skills=[16];a.hp=1;
  b.skills=[12];c.skills=[5];
  assert.ok(attack(f,a.id,[c.id]));
  assert.deepEqual(sequence(f),['loss',5,16,12]);
  assert.deepEqual(scenes(f).map(e=>e.cue?.owner.id),[undefined,c.id,a.id,b.id]);
  assert.equal(new Set(scenes(f).map(e=>(e.hunt||e.cue).hitId)).size,1);
});

test('百毒不侵压制两栖时，公开结果不会泄露双方是否同点', () => {
  const play=seat=>{
    const {f,players:[a,b]}=table(9);
    a.skills=[6];b.skills=[3];
    b.identity=f.people[seat-1].identity;
    attack(f,a.id,[b.id]);
    return f.events;
  };
  // The attacker wins in both cases, once by rank, once by suit.
  assert.deepEqual(play(2),play(4));
});

test('攻守视角固定，战报独立保留当时座号、逐击胜负及公开效果', () => {
  const {f, players:[a,b,c,d]} = table(12);
  a.skills = [13,5,18];
  b.skills = [11];
  d.identity = '♣K';
  assert.ok(attack(f, a.id, [b.id,c.id,d.id]));
  const hits = results(f);
  assert.deepEqual(hits.map(h => [h.outcome,h.index,h.action,h.total,h.n,h.wolf,h.extra]), [
    ['win',0,0,3,6,false,false], ['loss',1,0,3,6,false,false], ['draw',2,0,3,6,false,false]
  ]);
  assert.deepEqual(hits[0].effects, ['嗜血','巨大化减损','01 号进入冬眠']);
  assert.equal(hits[1].effects.length, 0);
  assert.deepEqual(hits[2].effects, []);
  assert.equal(f.events.filter(e => e.kind === 'duel').length, 3);
  const events = structuredClone(f.events);
  [a.seat, c.seat] = [c.seat,a.seat];
  a.name = '新名字';
  assert.deepEqual(f.events, events);
  assert.deepEqual(hits[1].attacker, {id:'id1',seat:1,name:'玩家1'});
  assert.deepEqual(hits[1].target, {id:'id3',seat:3,name:'玩家3'});
  assert.deepEqual(hits[1].defender, hits[1].target);
  assert.deepEqual(f.events.find(e => e.hunt === hits[1]).people[0], hits[1].defender);
});

test('等待回应不预告胜负，读档后只记录一次替挡及断尾，不公开弃牌和血量', () => {
  const {f, players:[a,b,c]} = table(9, 2, 3);
  c.skills = [15,2,17];
  c.identity = '♥Q';
  c.cards = [7,7];
  assert.equal(attack(f, a.id, [b.id]), false);
  assert.equal(results(f).length, 0);
  assert.equal(respond(f, c.id, true), false);
  assert.equal(results(f).length, 0);
  for (const oldSave of [false,true]) {
    const saved = JSON.parse(JSON.stringify(f));
    if (oldSave) {
      delete saved.battle.action;
      delete saved.battle.hit.redirect;
    }
    assert.ok(respond(saved, c.id, true));
    const [hit] = results(saved);
    assert.equal(results(saved).length, 1);
    assert.equal(hit.action, oldSave ? undefined : 0);
    assert.deepEqual([hit.attacker.id,hit.target.id,hit.defender.id,hit.outcome], [a.id,b.id,c.id,'win']);
    assert.deepEqual(hit.effects, [oldSave ? '改向' : '替罪羊','尖刺','断尾','03 号进入保护区']);
    const publicEvents = game.project(saved, null).events;
    assert.doesNotMatch(JSON.stringify(publicEvents), /identity|cards|hp|receipts|♠|♥|7、7/);
    for (const player of [hit.attacker,hit.defender,hit.target]) {
      assert.deepEqual(Object.keys(player).sort(), ['id','name','seat']);
    }
  }
});

test('身份优先级包含双 Joker、字母循环、所有花色环、两栖及免疫', () => {
  for (let count = 6; count <= 14; count++) {
    const {f, players} = table(count);
    const ring = count < 9 ? [] : count < 12 ? ['♠♥', '♥♣', '♣♠'] : ['♠♥', '♥♣', '♣♦', '♦♠'];
    for (const a of players) for (const b of players) {
      if (a === b) continue;
      const x = a.identity, y = b.identity;
      const winner = x === y ? 0 :
        x === 'Joker' || y === 'Joker' ? 1 :
        x[1] !== y[1] ? (['KQ', 'QJ', 'JK'].includes(x[1] + y[1]) ? 1 : -1) :
        ring.includes(x[0] + y[0]) ? 1 : ring.includes(y[0] + x[0]) ? -1 : 0;
      assert.equal(compare(f, a, b), winner);
      a.skills = [6];
      assert.equal(compare(f, a, b), x !== y && x[1] === y[1] ? 1 : winner);
      b.skills = [3];
      assert.equal(compare(f, a, b), winner);
      a.skills = [];
      b.skills = [];
    }
  }
});

test('小局前两轮免卡，第三轮恢复。天敌不能攻击自己、空位、受保护或冬眠者', () => {
  for (let count = 6; count <= 14; count++) for (let round = 1; round <= 4; round++) {
    const {f, players:[a, b]} = table(count, round);
    a.cards = [];
    const free = count <= 8 && round <= 2;
    assert.equal(freeCards(f, a), free);
    assert.equal(canTarget(f, a, b), free);
    a.skills = [20];
    assert.ok(canTarget(f, a, b));
    for (const q of [a, null, {...b, hp:0}, {...b, protected:true}, {...b, sleeping:true}]) {
      assert.equal(canTarget(f, a, q), false);
    }
  }
});

test('同一组捕食完整校验，再一次性按现号付卡，失败不扣资源', () => {
  const {f, players:[a,b,c,d]} = table();
  [b.seat, c.seat] = [c.seat, b.seat];
  a.cards = [3,3,4];
  a.skills = [13];
  const before = structuredClone(f);
  for (const ids of [[], [a.id], [c.id], [b.id, b.id], [b.id, c.id, d.id], [b.id, d.id, 'x']]) {
    assert.throws(() => attack(f, a.id, ids));
    assert.deepEqual(f, before);
  }
  assert.throws(() => attack(f, b.id, [a.id]));
  b.skills = [17];
  assert.equal(attack(f, a.id, [b.id, d.id]), false);
  assert.deepEqual(a.cards, [3]);
  assert.deepEqual(f.events[0].people.map(p => p.seat), [1, 3, 4]);
  assert.throws(() => attack(f, a.id, [b.id]));
  assert.throws(() => respond(f, a.id, true));
  assert.throws(() => respond(f, b.id, 'yes'));
  assert.ok(respond(f, b.id, false));
  assert.throws(() => respond(f, b.id, true));
});

test('主动落败进入保护区，仍能主动出手。平局记防守，卡费和尖刺不退', () => {
  const {f, players:[a,b,c,d]} = table(9, 2, 3);
  assert.ok(attack(f, a.id, [c.id]));
  assert.ok(a.protected);
  assert.equal(a.hp, 17);
  assert.ok(!canTarget(f, b, a));
  assert.ok(canTarget(f, a, b));
  const draw = table(6, 1, 2);
  const [x,,,y] = draw.players;
  y.skills = [2];
  assert.ok(attack(draw.f, x.id, [y.id]));
  assert.deepEqual([x.hp, y.hp, y.defended, x.protected, y.protected], [19,20,true,false,false]);
  assert.equal(x.cards.length, 6);
  assert.equal(d.hp, 20);
});

test('大胃王三连中免疫或持闪避的目标作废，不查替挡、尖刺或防守', () => {
  const {f, players:[a,b,c,d,e]} = table();
  f.stage = 'extra';
  a.skills = [8,13];
  b.skills = [9,2];
  b.dodged = true;
  c.skills = [3];
  e.skills = [15];
  assert.equal(attack(f, a.id, [b.id,c.id,d.id]), false);
  assert.equal(f.stage, 'goat');
  assert.equal(f.reaction.defender, d.id);
  assert.equal(a.hp, 20);
  assert.equal(a.cards.length, 10);
  assert.ok(respond(f, e.id, false));
  assert.deepEqual([b.defended, c.defended, d.defended], [false,false,true]);
  assert.deepEqual(e.used, []);
  assert.deepEqual(results(f).slice(0,2).map(h => [h.outcome,h.extra,h.effects]),
    [['void',true,['持有闪避']],['void',true,['百毒不侵']]]);
});

test('大胃王与替罪羊先改向后复查闪避，作废时不返还替挡次数', () => {
  const {f, players:[a,b,c]} = table();
  f.stage = 'extra';
  a.skills = [8];
  c.skills = [9,15,2];
  assert.equal(attack(f, a.id, [b.id]), false);
  assert.ok(respond(f, c.id, true));
  assert.deepEqual(c.used, [15]);
  assert.deepEqual([a.hp, b.defended, c.defended, c.dodged], [20,false,false,false]);
  const [hit] = results(f);
  assert.deepEqual([hit.target.id,hit.defender.id,hit.outcome,...hit.effects],
    [b.id,c.id,'void','替罪羊','持有闪避']);
});

test('替挡先于闪避，替身的断尾在胜负确定后才询问，快照恢复不重复尖刺', () => {
  const {f, players:[a,b,c]} = table(9, 2, 3);
  b.skills = [9];
  c.skills = [15,2,17];
  c.identity = '♥Q';
  c.cards = [2,2];
  assert.equal(attack(f, a.id, [b.id]), false);
  assert.equal(f.stage, 'goat');
  assert.equal(f.reaction.loss, undefined);
  assert.equal(respond(f, c.id, true), false);
  assert.equal(f.stage, 'tail');
  assert.deepEqual(f.reaction, {attacker:a.id, defender:c.id, loss:3});
  assert.deepEqual([a.hp,b.defended,c.defended,b.dodged], [19,false,true,false]);
  assert.doesNotMatch(JSON.stringify(f.events), /战胜/);
  const restored = JSON.parse(JSON.stringify(f));
  assert.ok(respond(restored, c.id, true));
  const [x,,z] = restored.people;
  assert.deepEqual([x.hp, z.hp, z.cards, z.protected, z.used], [22,20,[],true,[15]]);
  assert.match(z.receipts.at(-1), /弃掉号码卡 2、2/);
  assert.doesNotMatch(JSON.stringify(restored.events), /2、2/);
  assert.deepEqual([restored.stage, restored.actor, restored.battle, restored.reaction], ['hunt',a.id,null,null]);
  assert.doesNotMatch(JSON.stringify(restored.events), /identity|cards|hp|♠|♥/);
});

test('三头犬闪避避开预留目标、已接战主目标和非法落点，原目标付卡', () => {
  const {f, players:[a,b,c,d,e,g,h,i]} = table();
  a.skills = [13];
  b.skills = [9];
  e.sleeping = true;
  g.skills = [3];
  h.protected = true;
  i.skills = [15];
  assert.equal(attack(f, a.id, [b.id,c.id,d.id]), false);
  assert.equal(respond(f, i.id, false), false);
  assert.equal(f.stage, 'dodge');
  assert.equal(f.reaction.to, i.id);
  assert.ok(respond(f, b.id, true));
  assert.deepEqual([b.defended, b.dodged, c.defended, d.defended, i.defended], [false,true,true,true,true]);
  assert.deepEqual(a.cards, [1,5,6,7,8,9,10,11,12,13]);
  assert.deepEqual(i.used, []);
});

test('闪避按现号跨过末尾，找不到合法下家不消耗次数', () => {
  const {f, players:[a,b,c,d,e,g]} = table(6);
  g.skills = [9];
  [b.seat, e.seat] = [e.seat, b.seat];
  assert.equal(attack(f, a.id, [g.id]), false);
  assert.equal(f.reaction.to, e.id);
  assert.ok(respond(f, g.id, false));
  a.skills = [20];
  b.sleeping = c.sleeping = d.sleeping = e.sleeping = true;
  assert.ok(attack(f, a.id, [g.id]));
  assert.equal(g.dodged, false);
});

test('普通进攻免疫者有效，禁止替挡和追加狼群，嗜血和巨大化不改收益', () => {
  const {f, players:[a,b,c,d]} = table();
  a.skills = [14,5,11,13];
  a.wolves = [c.id];
  b.skills = [3];
  d.skills = [15];
  assert.ok(attack(f, a.id, [b.id]));
  assert.deepEqual([a.hp, b.hp, c.hp, d.used], [26,14,20,[]]);
});

test('尖刺先于对决，刺死剧毒者不连坐、不记防守、没有继承。免疫者可继续进攻', () => {
  for (const immune of [false,true]) {
    const {f, players:[a,b,c,d]} = table();
    a.skills = [13,16,...(immune ? [3] : [])];
    a.hp = 1;
    b.skills = [2];
    d.skills = [12];
    assert.ok(attack(f, a.id, [b.id,c.id]));
    assert.deepEqual([b.defended,c.defended], [immune,immune]);
    assert.equal(d.hp, immune ? 20 : 25);
    assert.equal(b.cards.length, 13);
    if (!immune) {
      assert.equal(a.death.reason, '尖刺');
      assert.deepEqual(results(f).map(h => [h.outcome,...h.effects]),
        [['spike','尖刺','01 号出局','04 号触发食腐']]);
      assert.ok(!f.events.some(e => e.kind === 'duel'));
    } else assert.ok(results(f).every(h => !h.effects.includes('尖刺')));
  }
});

test('三头犬先付完三张，击杀后继承，第二击剧毒双死则中止，食腐分批结算', () => {
  const {f, players:[a,b,c,d,e]} = table();
  a.skills = [13];
  b.hp = c.hp = 1;
  c.skills = [16];
  c.identity = '♥Q';
  e.skills = [12];
  assert.ok(attack(f, a.id, [b.id,c.id,d.id]));
  assert.deepEqual([a.hp,b.hp,c.hp,d.hp,e.hp], [0,0,0,20,35]);
  assert.equal(d.defended, false);
  assert.deepEqual([a.cards,b.cards,c.cards], [[],[],[]]);
  assert.deepEqual([a.death.index,b.death.index,c.death.index], [2,1,2]);
  assert.equal(a.death.reason, '剧毒');
  assert.equal(f.events.filter(e => e.text.includes('继承')).length, 1);
  assert.deepEqual(results(f).map(h => h.effects), [
    ['02 号出局','01 号获得击杀奖励','05 号触发食腐'],
    ['01 号因剧毒出局','03 号出局','05 号触发食腐']
  ]);
});

test('大胃王、三头犬、狼王、天敌两组连击共 18 场，小狼按当前号码升序，无连锁或冬眠', () => {
  const {f, players:[a,b,c,d,e,g]} = table(12);
  for (const p of f.people) p.hp = 100;
  a.skills = [8,13,14,20];
  a.cards = [];
  a.wolves = [e.id,g.id];
  [e.seat, g.seat] = [g.seat, e.seat];
  g.skills = [18];
  assert.ok(attack(f, a.id, [b.id,c.id,d.id]));
  f.stage = 'extra';
  assert.ok(attack(f, a.id, [b.id,c.id,d.id]));
  const outcomes = f.events.filter(x => /战胜|战平/.test(x.text));
  assert.equal(outcomes.length, 18);
  const follows = f.events.filter(e => e.text.includes('跟随攻击')).map(e => e.people.map(p => p.id));
  const order = [b,c,d].flatMap(p => [[g.id,p.id],[e.id,p.id]]);
  assert.deepEqual(follows, [...order,...order]);
  const hits = results(f);
  assert.equal(hits.length, 18);
  assert.equal(new Set(hits.map(h=>h.hitId)).size,18);
  assert.notEqual(hits[0].action, hits[9].action);
  for (const [i,h] of hits.entries()) {
    assert.equal(h.wolf, i%3 !== 0);
    assert.equal(h.extra, i>=9);
    assert.equal(h.action, hits[i>=9 ? 9 : 0].action);
    assert.equal(h.index, Math.floor((i%9)/3));
    assert.equal(h.target.id, [b,c,d][h.index].id);
    assert.equal(h.attacker.id, [a,g,e][i%3].id);
    assert.equal(h.effects.includes('小狼跟随'), h.wolf);
    const follow=scenes(f).filter(e=>e.cue?.hitId===h.hitId&&e.cue.label==='小狼跟随');
    assert.equal(follow.length,h.wolf?1:0);
    if(h.wolf){
      assert.equal(follow[0].cue.owner.id,a.id);
      assert.equal(follow[0].cue.subject.id,h.attacker.id);
    }
  }
  assert.ok(!e.sleeping && !g.sleeping && !e.defended && !g.defended);
  assert.deepEqual([e.cards.length,g.cards.length], [12,12]);
});

test('平局也能召狼，闪避小狼不影响下一只的原指向', () => {
  const {f, players:[a,b,c,d,e]} = table(12);
  a.skills = [14];
  a.wolves = [c.id,d.id];
  b.identity = '♣K';
  b.skills = [9];
  assert.equal(attack(f, a.id, [b.id]), false);
  assert.equal(respond(f, b.id, false), false);
  assert.equal(f.reaction.attacker, c.id);
  assert.equal(f.reaction.to, d.id);
  assert.ok(respond(f, b.id, true));
  assert.deepEqual([b.dodged,d.defended,e.defended], [true,true,false]);
  assert.deepEqual(f.events.filter(e => e.text.includes('跟随攻击')).map(e => e.people[1].id), [b.id,b.id]);
  const dodge=f.events.find(e=>e.cue?.skill===9).cue;
  assert.equal(dodge.hitId,results(f)[1].hitId);
  assert.deepEqual([dodge.owner.id,dodge.subject.id,dodge.target.id,dodge.defender.id],[b.id,d.id,b.id,d.id]);
});

test('小狼跟随在每一击独立响应，先分再复制，寄生不复制旁观狼王的分成', () => {
  for (const hostIsWolf of [false,true]) {
    const {f, players:[a,b,c,d]} = table();
    a.skills = [14];
    a.wolves = [c.id];
    c.skills = [5];
    c.identity = '♣K';
    d.skills = [7];
    d.host = hostIsWolf ? c.id : a.id;
    b.skills = [17];
    b.cards = [1,1,2,2];
    assert.equal(attack(f, a.id, [b.id]), false);
    assert.equal(respond(f, b.id, true), false);
    assert.equal(f.reaction.loss, 8);
    assert.ok(respond(f, b.id, true));
    assert.deepEqual([a.hp,b.hp,c.hp,d.hp], [29,20,25,hostIsWolf ? 25 : 26]);
    assert.deepEqual(b.cards, []);
    const share=f.events.find(e=>e.cue?.label==='狼王分成').cue;
    assert.deepEqual([share.owner.id,share.subject.id,share.hitId],[a.id,c.id,results(f)[1].hitId]);
    const parasite=f.events.filter(e=>e.cue?.skill===7);
    assert.equal(parasite.length,1);
    assert.equal(parasite[0].cue.subject.id,d.host);
  }
});

test('寄生者同时为败方时收支合并后再判死。主动冬眠不停止之后的主攻', () => {
  const {f, players:[a,b,c,d]} = table();
  a.skills = [13,18];
  b.skills = [7,16];
  b.host = a.id;
  b.hp = 1;
  d.skills = [12];
  assert.ok(attack(f, a.id, [b.id,c.id]));
  assert.deepEqual([a.hp,b.hp,c.hp,d.hp,a.sleeping], [20,1,26,20,true]);
  assert.equal(b.death, null);
});

test('断尾防守免除 11 点，仍给满额收益，无法免主动失败。毒死胜方不能靠食腐自救', () => {
  const {f, players:[a,b]} = table(13,4,7);
  a.skills = [5,11,12];
  b.hp = 1;
  b.skills = [17,16,20];
  assert.equal(attack(f, a.id, [b.id]), false);
  assert.equal(f.reaction.loss, 11);
  assert.ok(respond(f, b.id, true));
  assert.deepEqual([a.hp,b.hp,b.cards.length], [31,1,11]);
  f.actor = b.id;
  assert.ok(attack(f, b.id, [a.id]));
  assert.deepEqual([a.hp,b.hp], [0,0]);
});

test('足额击杀、继承和食腐不因对手余血减少，免疫可防剧毒', () => {
  const {f, players:[a,b]} = table(13,4,7);
  a.skills = [3,5,11,12];
  b.hp = 1;
  b.skills = [16];
  b.cards = [1,1,2];
  assert.ok(attack(f, a.id, [b.id]));
  assert.deepEqual([a.hp,b.hp], [39,0]);
  assert.deepEqual(a.cards, [1,3,4,5,6,7,8,9,10,11,12,13,1,1,2]);
  assert.match(a.receipts.at(-1), /继承号码卡 1、1、2/);
  assert.doesNotMatch(JSON.stringify(f.events), /1、1、2/);
  assert.deepEqual(b.cards, []);
});

test('消亡先锁定全批死亡，只有存活食腐者受益。重复处理不重复计数', () => {
  for (const survives of [false,true]) {
    const {f, players:[a,b,c]} = table();
    (survives ? c : a).skills = [12];
    b.skills = [16];
    a.hp = -1;
    b.hp = 0;
    c.hp = 1;
    eliminate(f, '物种消亡');
    eliminate(f, '物种消亡');
    assert.deepEqual([a.hp,b.hp,c.hp], [0,0,survives ? 11 : 1]);
    assert.deepEqual([a.death.index,b.death.index], [1,1]);
    assert.equal(a.death.reason, '物种消亡');
  }
});

test('死亡解除寄生、狼群的失效目标，不重置次数，已获技能仍可用于统计', () => {
  const {f, players:[a,b,c,d]} = table();
  a.skills = [7,14];
  a.used = [7,14];
  a.host = b.id;
  a.wolves = [c.id,d.id];
  b.hp = c.hp = 0;
  eliminate(f, '物种消亡');
  assert.deepEqual([a.host,a.wolves,a.used], [null,[d.id],[7,14]]);
  a.hp = -1;
  eliminate(f, '饥饿');
  assert.deepEqual([a.wolves, a.skills], [null,[7,14]]);
});

test('寄生者可以在断尾前获知同时入账的收益，不发动时按净额结算', () => {
  const {f, players:[a,b]} = table();
  b.skills = [7,17];
  b.host = a.id;
  b.hp = 1;
  assert.equal(attack(f, a.id, [b.id]), false);
  assert.deepEqual([f.reaction.loss, f.reaction.credit], [6,6]);
  assert.ok(respond(f, b.id, false));
  assert.deepEqual([a.hp,b.hp], [26,1]);
});

test('跟随被闪回狼王时分成先于判死，狼王出局后立即终止其余狼群和主攻', () => {
  const {f, players:[a,b,c,d,e]} = table(12);
  [a.seat, c.seat] = [c.seat, a.seat];
  a.skills = [13,14,17];
  a.wolves = [c.id,d.id];
  a.hp = 3;
  b.skills = [9];
  b.identity = '♣K';
  assert.equal(attack(f, a.id, [b.id,e.id]), false);
  assert.equal(respond(f, b.id, false), false);
  assert.deepEqual([f.reaction.attacker,f.reaction.to], [c.id,a.id]);
  assert.equal(respond(f, b.id, true), false);
  assert.deepEqual([f.reaction.loss, f.reaction.credit], [6,3]);
  assert.ok(respond(f, a.id, false));
  assert.deepEqual([a.hp,c.hp,d.hp,e.defended], [0,26,20,false]);
  assert.equal(c.cards.length, 22);
  assert.equal(f.events.filter(e => e.text.includes('跟随攻击')).length, 1);
});

test('跟随被替挡时不继承大胃王的作废条件，未消耗的闪避不妨碍已确定的替身应战', () => {
  const {f, players:[a,b,c,d]} = table();
  f.stage = 'extra';
  a.skills = [8,14];
  a.wolves = [c.id];
  d.skills = [9,15];
  assert.equal(attack(f, a.id, [b.id]), false);
  assert.equal(respond(f, d.id, false), false);
  assert.equal(f.reaction.attacker, c.id);
  assert.ok(respond(f, d.id, true));
  assert.deepEqual([b.defended, d.defended, d.used, d.dodged], [true,true,[15],false]);
});

test('防守胜方反杀仅继承预付后的余牌，防守胜不触发冬眠，余下位置停止', () => {
  const {f, players:[a,b,c,d]} = table();
  a.hp = 1;
  a.cards = [1,2,2,3,4];
  a.skills = [13];
  c.skills = [18];
  c.cards = [];
  assert.ok(attack(f, a.id, [c.id,d.id,b.id]));
  assert.deepEqual(c.cards, [1,2]);
  assert.deepEqual([c.sleeping,b.defended,d.defended], [false,false,false]);
});

test('小狼的独立改向可击杀尚未迎战的原目标，轮到该位置时不退款、不补选', () => {
  const {f, players:[a,b,c,d,e]} = table();
  a.skills = [13,14];
  a.wolves = [e.id];
  b.skills = [9];
  c.hp = 1;
  assert.equal(attack(f, a.id, [b.id,c.id,d.id]), false);
  assert.notEqual(f.reaction.to, c.id);
  assert.equal(respond(f, b.id, false), false);
  assert.deepEqual([f.reaction.to, f.reaction.attacker], [c.id, e.id]);
  assert.ok(respond(f, b.id, true));
  assert.deepEqual([a.cards.length,c.hp,e.hp,d.defended], [10,0,20,true]);
  assert.ok(f.events.some(event => event.text.includes('跳过这一击')));
  const [,wolf,skip] = results(f);
  assert.deepEqual([wolf.attacker.id,wolf.target.id,wolf.defender.id], [e.id,b.id,c.id]);
  assert.deepEqual(wolf.effects.slice(0,2), ['小狼跟随','闪避']);
  assert.deepEqual([skip.attacker.id,skip.target.id,skip.outcome,skip.index,skip.wolf],
    [a.id,c.id,'skip',1,false]);
});

test('开启捕食自动推进后，只剩两人时断尾响应读档可恢复。超时触毒同归于尽，免疫则立即胜出', () => {
  for (const immune of [false,true]) {
    const {f, players:[a,b,...others]} = table(13,4,7);
    for (const p of others) p.hp = 0;
    eliminate(f, '饥饿');
    a.skills = immune ? [3] : [];
    b.hp = 1;
    b.skills = [16,17];
    Object.assign(f, {order:[a.id,b.id], index:0, step:30, requests:[], skipped:[], offers:[], match:'match'});
    for (const p of f.people) Object.assign(p, {received:0, rank:null});
    const players = new Map(f.people.map(({id, name, seat}) => [id, {id,name,seat}]));
    const room = {players, requests:new Map(), game:{forest:f}, deadline:Date.now()+30000,
      prefs:{forest:{...defaultForestRules,autoHunt:true}}};
    game.act(room, a.id, {match:f.match, step:f.step, nonce:'hit', op:'attack', targets:[b.id]});
    assert.equal(f.stage, 'tail');
    assert.ok(game.valid(f, players, room.phase, f.round));
    assert.equal(game.project(f,b.id).self.reaction.loss, 7);
    for (const viewer of [null, 'host', a.id]) {
      const v = game.project(f, viewer);
      assert.equal(v.self?.reaction, undefined);
      assert.ok(v.people.every(p => !('hp' in p || 'identity' in p || 'cards' in p)));
    }
    const restored = structuredClone(room);
    game.timeout(restored);
    const end = restored.game.forest;
    assert.equal(restored.phase, 'ended');
    assert.equal(restored.deadline, null);
    assert.ok(game.valid(end, players, restored.phase, end.round));
    const view = game.project(end, null);
    assert.deepEqual(view.people.filter(p => p.alive).map(p => p.rank), immune ? [1] : []);
    assert.ok(view.people.every(p => p.identity && Number.isInteger(p.hp) && !('cards' in p)));
    assert.equal(view.strike, undefined);
    assert.equal(view.events.filter(e => e.text.includes('战胜')).length, 1);
  }
});
