'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const game = require('../server/forest.cjs');
const {choose} = require('../server/forest-bots.cjs');

function deal(count = 9, allBots = false) {
  const players = new Map(Array.from({length:count}, (_, i) => {
    const id = 'p' + i;
    return [id, {id, name:'玩家' + i, seat:i + 1, ready:true, ...(allBots ? {bot:true} : {})}];
  }));
  const room = {players:allBots ? new Map() : players, examples:allBots ? [...players.values()] : [],
    requests:new Map(), game:{}};
  game.start(room);
  const f = room.game.forest;
  const bots = new Set(players.keys());
  let nonce = 0;
  const view = p => game.project(f, p?.id);
  const pick = p => choose(view(p), f.round, bots);
  const send = (p, action) => game.act(room, p.id, {match:f.match, step:f.step, nonce:String(++nonce), ...action});
  return {room, f, bots, players, view, pick, send, people:f.people};
}

test('森林人机 · 6～14 人随机整局只有无人加价时才等待结拍，所有动作通过真实裁决和存档校验', () => {
  for (let count = 6; count <= 14; count++) for (let run = 0; run < 3; run++) {
    const {room, f, people, pick, send, players} = deal(count, true);
    const bids = new Set();
    let turns = 0;
    while (f.stage !== 'ended') {
      assert.ok(++turns < 600, '人机对局卡在 ' + f.stage);
      const next = game.botAction(room);
      if (next) {
        const player = people.find(p => p.id === next.id);
        const action = next.move;
        assert.deepEqual(action, pick(player));
        if (action.op === 'bid') {
          const key = f.step + '-' + player.id;
          assert.ok(!bids.has(key), '同一件拍品重复抬价');
          bids.add(key);
          assert.ok(action.price > f.auction.price && action.price < player.hp);
        }
        send(player, action);
      } else {
        assert.equal(f.stage, 'auction');
        game.timeout(room);
      }
      assert.ok(game.valid(f, players, room.phase, f.round), f.stage);
    }
    assert.equal(room.phase, 'ended');
    assert.ok(people.every(p => pick(p) === null));
  }
});

test('森林人机 · 仅用本人投影，同一局面重复决策一致，不区分真人或人机目标', () => {
  const {room, f, view, bots, people:[a,b,c]} = deal();
  assert.equal(choose(view(), f.round, bots), null);
  assert.equal(choose(view(a), f.round, new Set()), null);
  game.timeout(room);
  f.actor = a.id;
  const mine = view(a);
  const before = structuredClone(mine);
  const result = choose(mine, f.round, bots);
  assert.equal(result.op, 'attack');
  assert.deepEqual(mine, before);
  assert.equal(choose(view(b), f.round, bots), null);
  [c.identity, b.identity] = [b.identity, c.identity];
  c.hp = 1;
  b.cards = [];
  assert.deepEqual(view(a), before);
  assert.deepEqual(choose(view(a), f.round, new Set([a.id])), result);
  a.hp = 0;
  assert.equal(choose(view(a), f.round, bots), null);
});

test('森林人机 · 已准备仍会回应真人报价，签字和撤销都带最新版本', () => {
  const {f, bots, send, pick, people:[a,b,c]} = deal();
  bots.delete(b.id);
  send(a, pick(a));
  assert.equal(a.done, true);
  assert.equal(pick(a), null);
  const offer = {op:'offer', to:a.id, give:{hp:1, cards:[]}, want:{hp:0, cards:[c.seat]}};
  send(b, offer);
  const {id} = f.offers[0];
  assert.deepEqual(pick(a), {op:'confirm', id, version:1});
  send(a, pick(a));
  assert.equal(pick(a), null);
  send(b, {...offer, id, version:1, give:{hp:0, cards:[]}});
  assert.deepEqual(pick(a), {op:'cancel', id, version:2});
  send(a, pick(a));
  assert.equal(f.offers.length, 0);
  send(b, offer);
  send(b, {op:'confirm', id:f.offers[0].id, version:1});
  send(a, pick(a));
  assert.equal(a.hp, 21);
  assert.equal(a.received, 1);
  assert.ok(!a.cards.includes(c.seat));
  assert.equal(f.offers.length, 0);
  assert.equal(pick(a), null);
});

test('森林人机 · 交易核对重复号码、收血上限和付款能力，拒绝用空号、赠送或过低价格换资源', () => {
  const {bots, pick, send, people:[a,b,c,d]} = deal();
  bots.delete(b.id);
  const offer = (give, want, op) => {
    send(b, {op:'offer', give, want, to:a.id});
    assert.equal(pick(a).op, op);
    send(a, pick(a));
  };
  const items = (hp, ...cards) => ({hp, cards});
  offer(items(0), items(1), 'cancel');
  offer(items(1), items(0), 'cancel');
  offer(items(1), items(0, c.seat, d.seat), 'cancel');
  offer(items(2), items(0, c.seat, c.seat), 'cancel');
  offer(items(0, a.seat), items(1), 'cancel');
  d.hp = 0;
  offer(items(0, d.seat), items(1), 'cancel');
  a.received = 10;
  offer(items(1), items(0, c.seat), 'cancel');
  a.hp = 1;
  offer(items(0, c.seat), items(1), 'cancel');
  a.hp = 20;
  offer(items(0, c.seat), items(1), 'confirm');
});

test('森林人机 · 自由阶段先查验，消亡避开自身，寄生和小狼都跳过免疫或已出局者', () => {
  const {pick, send, people:[a,b,c,d,e,...rest]} = deal();
  a.skills = [1, 7, 10, 14];
  a.identity = '♠K';
  b.skills = [3];
  c.hp = 0;
  d.identity = '♥Q';
  e.identity = '♥J';
  for (const q of rest) q.hp = 0;
  const eye = pick(a);
  assert.equal(eye.skill, 1);
  assert.ok([d.id, e.id].includes(eye.targets[0]));
  send(a, eye);
  assert.deepEqual(pick(a), {op:'skill', skill:10, suit:'♥'});
  send(a, pick(a));
  assert.equal(a.hp, 20);
  assert.equal(d.hp, 15);
  assert.equal(pick(a).skill, 7);
  send(a, pick(a));
  assert.ok([d.id, e.id].includes(a.host));
  assert.equal(pick(a).skill, 14);
  send(a, pick(a));
  assert.deepEqual(new Set(a.wolves), new Set([d.id, e.id]));
  assert.deepEqual(pick(a), {op:'done', done:true});
  send(a, pick(a));
  assert.equal(pick(a), null);
});

test('森林人机 · 权杖抢先手，优先已知能赢的对手，按当下合法目标三连，额外攻击避开作废目标', () => {
  const {room, f, pick, send, people:[a,b,c,d,e,...rest]} = deal();
  a.identity = '♠K';
  b.identity = '♥Q';
  a.insight = {id:b.id, identity:b.identity};
  a.skills = [1, 8, 13, 19];
  game.timeout(room);
  assert.deepEqual(pick(a), {op:'first', target:a.id});
  send(a, pick(a));
  c.skills = [3];
  d.skills = [9];
  d.dodged = true;
  e.sleeping = true;
  for (const p of rest) p.protected = true;
  const attack = pick(a);
  assert.equal(attack.targets[0], b.id);
  assert.deepEqual(new Set(attack.targets), new Set([b.id, c.id, d.id]));
  f.stage = 'retry';
  assert.deepEqual(pick(a), attack);
  f.stage = 'extra';
  assert.deepEqual(pick(a), {op:'attack', targets:[b.id]});
  a.cards = [c.seat, d.seat];
  assert.deepEqual(pick(a), {op:'skip'});
  f.stage = 'move';
  a.cards = a.cards.concat(a.seat);
  assert.deepEqual(pick(a), {op:'move', target:b.id});
});

test('森林人机 · 反应窗口不被鹰眼占用，已知有利时替挡并保留闪避，致命损失触发断尾', () => {
  const {f, pick, people:[a,b,c]} = deal();
  a.skills = [1, 9, 15, 17];
  a.identity = '♠K';
  f.actor = a.id;
  f.battle = {actor:b.id, targets:[c.id], index:0, hit:{wolf:false}};
  f.reaction = {attacker:b.id, defender:c.id, to:a.id};
  f.stage = 'goat';
  f.events.push({kind:'duel', text:'01 号 战胜 02 号', people:[{id:a.id}, {id:b.id}]});
  assert.deepEqual(pick(a), {op:'react', yes:true});
  f.stage = 'dodge';
  f.reaction = {attacker:b.id, defender:a.id, to:c.id};
  assert.deepEqual(pick(a), {op:'react', yes:false});
  a.insight = {id:b.id, identity:'♣J'};
  assert.deepEqual(pick(a), {op:'react', yes:true});
  f.stage = 'tail';
  a.cards = [1, 2];
  a.hp = 3;
  f.reaction = {attacker:b.id, defender:a.id, loss:3};
  assert.deepEqual(pick(a), {op:'react', yes:true});
  f.reaction.credit = 3;
  assert.deepEqual(pick(a), {op:'react', yes:false});
});

test('森林人机 · 竞价只到自身预算，突变考虑折扣，领先、免疫或生命不足时不举牌', () => {
  const {f, pick, people:[a,b]} = deal();
  f.stage = 'auction';
  const auction = f.auction = {lots:[5], index:0, price:0, leader:null};
  const normal = pick(a);
  assert.ok(normal.price > 0 && normal.price < a.hp);
  auction.price = normal.price;
  auction.leader = b.id;
  assert.equal(pick(a), null);
  a.skills = [4];
  const raised = pick(a);
  assert.equal(raised.price, normal.price + 3);
  auction.leader = a.id;
  assert.equal(pick(a), null);
  auction.leader = b.id;
  a.skills.push(3);
  assert.equal(pick(a), null);
  a.skills = [4];
  a.hp = 2;
  auction.price = 1;
  assert.equal(pick(a), null);
});
