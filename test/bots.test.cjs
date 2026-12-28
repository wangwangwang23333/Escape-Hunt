'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const crypto = require('node:crypto');
const {neighbors} = require('../public/routes.mjs');

test('一部手机与八个人机完整六轮，48 次人机行动，水粮和掷骰都不等虚拟手机', async t => {
  // Use a reproducible table that survives all six rounds. Random UUIDs,
  // HTTP tokens and all production modules remain unmodified on disk.
  t.mock.timers.enable({apis:['setTimeout']});
  let seed = 627;
  t.mock.method(crypto, 'randomInt', (min, max) => {
    if (max === undefined) { max = min; min = 0; }
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return min + Math.floor(seed / 2 ** 32 * (max - min));
  });
  const rooms = require('../server/rooms.cjs').createRooms();
  t.after(() => rooms.close());
  let base = '/api/rooms';
  function request(token, suffix, body) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.method = body ? 'POST' : 'GET';
    req.headers = token ? {authorization:'Bearer ' + token} : {};
    return new Promise((resolve,reject) => {
      const res = {
        writeHead(n) { this.status = n; },
        end(bytes) {
          const data = JSON.parse(bytes);
          if (this.status !== 200) reject(Error((body?.op || body?.type || suffix) + ' ' + data.error));
          else resolve(data);
        }
      };
      rooms.handle(req,res,new URL(base + suffix,'http://local'));
    });
  }
  const {token:host,code} = await request(null,'',{});
  base += '/' + code;
  const {token:human, state:initial} = await request(null,'/join',{seat:1,name:'真人'});
  let s = initial;
  async function act(token, type, fields={}) {
    s = (await request(token,'/action',{type, expectedVersion:s.version, ...fields})).state;
    if (token === host) {
      assert.doesNotMatch(JSON.stringify(s), /"(sheet|private|stock|drawOrder|sheets|plan|bag|job|location|lastDraw)"/);
    }
  }
  const sheet = (op, data) => act(human,'sheet',{op,...data});
  const at = () => ({phase:s.phase,round:s.round,current:s.current});
  const next = () => act(host,'advance',at());
  await act(host,'capacity',{capacity:9});
  await act(host,'fillBots');
  const jobs = ['饮品师','预言家','驯兽师','黑客','雇佣兵','入殓师','意见领袖','富豪','暗影使者'];
  await act(host,'start',{guided:true, interactive:true, jobs, rounds:6});
  assert.equal(s.players.filter(p=>p.bot).length,8);
  await sheet('build',{location:'103', power:3,speed:3,load:4});
  let turns = 0, bills = 0, dice = 0, reviews = 0, safety = 0;
  while (s.phase !== 'ended') {
    assert.ok(++safety < 140);
    if (s.phase === 'talk') {
      const {points} = (await request(human,'')).sheet;
      if (points) await sheet('bonus',{power:points, speed:0, load:0});
      assert.deepEqual(s.checks.ready.slice().sort(),[1,2,3,4,5,6,7,8,9]);
      await next();
    } else if (s.phase === 'turn') {
      if (s.finished.length === 9) {
        await next();
      } else if (s.current !== 1) {
        const seat = s.current;
        await act(host,'botAct');
        assert.equal(s.finished.at(-1),seat);
        turns++;
      } else {
        const person = (await request(human,'')).sheet;
        const destination = neighbors(person.location,{basic:true})[0];
        await sheet('move',{path:[destination]});
        const level = ['B7','B6','B5','B4','B3','B2','B1','1F','2F'].find(f=>!s.checks.hazards.includes(f));
        if (level && !s.sheet.shadow) await sheet('vote',{level});
        await act(human,'done',at());
      }
    } else if (s.phase === 'rations') {
      const {required,confirmed} = s.checks.rations;
      assert.deepEqual(confirmed.slice().sort(),required.filter(n=>n!==1).sort());
      if (required.includes(1)) await act(human,'ration',{water:false,food:false});
      bills++;
      await next();
    } else if (s.phase === 'dice') {
      const die = s.checks.dice;
      assert.notEqual(die.seat,1);
      if(!dice){
        await act(host,'pause');
        t.mock.timers.tick(3000);
        assert.equal((await request(host,'')).checks.dice.result,null,'暂停后不代投');
        await act(host,'resume');
      }
      t.mock.timers.tick(1300);
      s=await request(host,'');
      assert.equal(s.checks.dice.id,die.id);
      const rolled=s.checks.dice.result;
      assert.ok(rolled>=1&&rolled<=6,'人机在服务器自行投骰');
      if(!dice){
        const originalVersion=s.version;
        t.mock.timers.tick(3000);
        assert.equal((await request(host,'')).version,originalVersion,'同一瓶只结算一次');
        await act(host,'undo');
        assert.equal(s.checks.dice.result,null);
        t.mock.timers.tick(2500);
        assert.equal((await request(host,'')).checks.dice.result,null,'回溯后等待继续');
        await act(host,'resume');
        t.mock.timers.tick(1300);
        s=await request(host,'');
        assert.equal(s.checks.dice.result,rolled,'回溯锁定原始点数');
      }
      dice++;
      await next();
    } else {
      assert.equal(s.phase,'review');
      assert.equal(s.checks.report.length,8);
      reviews++;
      await next();
    }
  }
  assert.equal(turns,48);
  assert.equal(reviews,6);
  assert.ok(bills > 0 && dice > 0);
  assert.equal(s.history.length,6);
  assert.equal(s.checks.ranks.length,9);
});

test('人机在行动结束后用原有同名牌交换，交易占重与奖励加点不会卡在讨论阶段', () => {
  const sheets = require('../server/sheets.cjs');
  const stock = require('../server/stock.cjs');
  const bots = require('../server/bots.cjs');
  const room = {
    phase:'talk', round:1, rounds:6, order:[1,2,3], current:null, finished:[], hazards:[],
    players:new Map([['a',{id:'a',seat:1}],['b',{id:'b',seat:2}]]),
    examples:[{id:'c',seat:3,bot:true}],
    personal:new Map([['a',{job:'慈善家'}],['b',{job:'富豪'}]]), sheets:new Map(), game:{}
  };
  sheets.init(room,new Map([['c','预言家']]));
  sheets.onRound(room);
  for (const id of ['a','b']) sheets.modify(room,id,{op:'build',location:'103',power:3,speed:4,load:3});
  bots.prepare(room);
  const bot = room.sheets.get('c'), giver = room.sheets.get('a');
  assert.equal(room.personal.has('c'),false);
  assert.equal(new Set([...room.sheets.values()].map(s=>s.job)).size,3);
  assert.equal(bot.power+bot.speed+bot.load,10);
  sheets.modify(room,'b',{op:'offer',to:3,item:'金条'});
  bots.respond(room);
  assert.deepEqual(bot.bag,['金条']);
  assert.deepEqual(room.game.trades,[]);
  sheets.modify(room,'b',{op:'offer',to:1,item:'金条'});
  sheets.modify(room,'a',{op:'accept',from:2});
  room.phase='turn'; room.order=[3,1,2];room.finished=[3];room.current=1;
  sheets.modify(room,'a',{op:'move',path:['104']});
  sheets.modify(room,'a',{op:'skill',to:3,item:'金条'});
  bots.respond(room);
  assert.ok(!sheets.view(room,'c').gift);
  room.finished.push(1);
  bots.respond(room);
  assert.ok(!sheets.view(room,'c').gift);
  assert.deepEqual(giver.targeted,[3]);
  assert.equal(sheets.blockers(room),'');
  room.current=2;room.finished.push(2);
  sheets.resolve(room);
  assert.deepEqual(giver.targeted,[3]);
  assert.deepEqual(giver.bag,['金条']);
  assert.deepEqual(bot.bag,['金条']);
  assert.equal(bot.power+bot.speed+bot.load,10);
  room.phase='talk';room.round=2;room.finished=[];
  sheets.onRound(room);
  bot.points=2;
  bot.bag.push(...Array(7).fill('垃圾'));
  assert.equal(stock.over(bot),true);
  bots.prepare(room);
  assert.equal(bot.points,0);
  assert.equal(stock.over(bot),false);
  assert.equal(sheets.blockers(room),'');
});
