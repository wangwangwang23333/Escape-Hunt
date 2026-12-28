'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const {createRooms} = require('../server/rooms.cjs');
const {pathTo, neighbors} = require('../public/routes.mjs');

const emptyItems = {pills:0, adrenaline:false, juice:0, choices:[]};
const skipFood = {water:false, food:false};
const sorted = seats => [...seats].sort((a,b)=>a-b);
const hp = (state, seat) => state.players.find(p=>p.seat===seat).score;

// No test privileges. Even the routes, votes and item refusals use each
// phone's own token. The in-memory store only saves and reloads whole rooms.
async function table(t, roles, rounds) {
  let saved = [];
  const storage = {
    save(room) {
      room.savedAt = Date.now();
      const {streams, requests, attempts, ...data} = room;
      saved = [structuredClone(data)];
    },
    load() { return structuredClone(saved); }
  };
  let rooms = createRooms({storage}), path = '/api/rooms';
  t.after(()=>rooms.close());
  const tokens = new Map();
  const seats = roles.map((_,i)=>i+1);
  function request(who, suffix='', data, expected=200) {
    const req = Readable.from(data ? [Buffer.from(JSON.stringify(data))] : []);
    req.method = data ? 'POST' : 'GET';
    req.headers = tokens.has(who) ? {authorization:'Bearer '+tokens.get(who)} : {};
    return new Promise((resolve,reject)=>{
      const res = {
        writeHead(code) { this.status = code; },
        end(text) {
          try {
            const result = JSON.parse(text);
            assert.equal(this.status,expected, JSON.stringify({who, data, error:result.error}));
            if (expected >= 400) assert.deepEqual(Object.keys(result),['error']);
            resolve(result);
          } catch (err) { reject(err); }
        }
      };
      assert.ok(rooms.handle(req,res,new URL(path+suffix,'http://local')));
    });
  }
  const room = await request(null,'',{});
  tokens.set('host',room.token);
  path += '/'+room.code;
  for (const seat of seats) {
    const join = await request(null,'/join',{seat,name:'玩家'+seat});
    tokens.set(seat,join.token);
  }
  assert.equal(new Set(tokens.values()).size,seats.length+1);
  const read = who=>request(who);
  const mine = async who=>(await read(who)).sheet;
  async function act(who,type,data={},expected=200) {
    const {version:expectedVersion,round,phase,current} = await read(who);
    const result = await request(who,'/action',{expectedVersion,round,phase,current,type,...data},expected);
    if (expected >= 400) assert.equal((await read(who)).version,expectedVersion);
    return result.state;
  }
  const host = type=>act('host',type);
  const advance = ()=>host('advance');
  const op = (seat,op,data,status)=>act(seat,'sheet',{op,...data},status);
  await act('host','start',{rounds,jobs:roles.map(r=>r[0]),guided:true,
    interactive:true,openingBattle:true,initiative:true,itemStage:true});
  const seatOf = {};
  for (const seat of seats) seatOf[(await mine(seat)).job] = seat;
  for (const [job,location,power,speed] of roles) {
    await op(seatOf[job],'build',{location,power,speed,load:10-power-speed});
  }
  async function privacy() {
    for (const viewer of [null,'host',...seats]) {
      const {sheet,private:privateData,recoveryCode,...publicData} = await read(viewer);
      if (typeof viewer==='number') {
        assert.equal(sheet.seat,viewer);
        assert.equal(seatOf[privateData.job],viewer);
      } else {
        assert.equal(sheet,undefined);
        assert.equal(privateData,undefined);
        assert.equal(recoveryCode,undefined);
      }
      const body = JSON.stringify(publicData);
      assert.doesNotMatch(body,/"(sheets|job|bag|bundle|blood|path|location|scan|stock|plan|log|lastDraw|targeted|used|eligible|private|token|keys|pins|notes)":/);
      for (const [job] of roles) assert.ok(!body.includes(job),'不应公示 '+job);
    }
  }
  async function play(level,destinations,{talk,before,after}={}) {
    const publicState = await read(null);
    assert.equal(publicState.phase,'talk');
    assert.equal(publicState.initiative.pending,true);
    for (const seat of seats) await act(seat,'initiative',{back:seat-1});
    await talk?.();
    const {order} = await advance();
    assert.deepEqual(sorted(order),seats);
    for (const seat of order) {
      const state = await read(seat);
      assert.equal(state.current,seat);
      assert.equal(state.phase,'turn');
      const x = state.sheet;
      const target = destinations[seat];
      const path = pathTo(x.location,target,x.travel);
      assert.ok(path && path.length && path.length<=x.maxSteps,x.job+' '+x.location+' → '+target);
      await before?.(seat,x,path);
      const moved = (await op(seat,'move',{path})).sheet;
      assert.equal(moved.location,target);
      await after?.(seat,moved);
      if (!x.shadow) await op(seat,'vote',{level});
      await act(seat,'done');
    }
    await privacy();
    return advance();
  }
  async function confirm(phase,required) {
    const state = await read('host');
    assert.equal(state.phase,phase);
    assert.deepEqual(sorted(state.checks[phase].required),sorted(required));
    for (const seat of seats) {
      const status = required.includes(seat) ? 200 : 403;
      if (phase==='items') await act(seat,'items',emptyItems,status);
      else await act(seat,'ration',skipFood,status);
    }
    assert.deepEqual(sorted((await read(null)).checks[phase].confirmed),sorted(required));
    return advance();
  }
  async function restart() {
    rooms.close();
    rooms = createRooms({storage});
    assert.equal((await read('host')).deadline,null);
    await privacy();
  }
  return {seatOf,seats,read,mine,act,op,host,advance,play,confirm,privacy,restart};
}

test('七人四轮 · 乱斗和毒气致死、双暗影同房吸血、停尸间遗物、重载撤销、复活保护与再次死亡', async t=>{
  const {seatOf,seats,read,mine,act,op,host,advance,play,confirm,privacy,restart} = await table(t,[
    ['富豪','103',1,6], ['饮品师','B103',1,6], ['驯兽师','B402',9,1],
    ['暗影使者','B402',6,4], ['意见领袖','B303',6,4], ['雇佣兵','B307',6,4], ['黑客','B603',2,3]
  ],4);
  const {富豪:a,饮品师:b,驯兽师:k,暗影使者:m,意见领袖:c,雇佣兵:d,黑客:h} = seatOf;
  const shadows = sorted([a,b]), living = sorted([k,m,c,d,h]);
  const opening = await advance();
  assert.equal(hp(opening,m),6);

  // Power 1 against 10, then one point of gas. Zero HP is not death until
  // the item phase ends. The two victims still have their starting cards.
  const items = await play('B5',{[a]:'B503',[b]:'B503',[k]:'B503',[m]:'B401',[c]:'B401',[d]:'B401',[h]:'B602'});
  assert.deepEqual(items.checks.shadows,[]);
  for (const i of shadows) assert.equal(hp(items,i),0);
  assert.deepEqual((await mine(a)).bag,['金条','金条','金条']);
  assert.deepEqual((await mine(b)).bag,['果汁','果汁']);
  const dead = await confirm('items',seats);
  assert.equal(dead.phase,'review');
  assert.deepEqual(sorted(dead.checks.shadows),shadows);
  assert.match(dead.checks.report[1],/B503 乱斗/);
  assert.match(dead.checks.report[7],/成为暗影/);
  assert.equal((await host('undo')).phase,'items');
  assert.equal((await mine(a)).bag.length,3);
  assert.equal((await mine(b)).shadow,false);
  assert.deepEqual((await host('redo')).checks,dead.checks);
  await advance();
  for (const i of shadows) {
    const x = await mine(i);
    assert.deepEqual([x.shadow,x.hp,x.blood,x.location,x.maxSteps,x.travel.shadow],[true,0,0,'B701',6,true]);
    assert.deepEqual(x.bag,[]);
    assert.deepEqual(x.bundle,[]);
    assert.deepEqual(sorted(x.eligible),living);
  }
  const drain = await play('2F',{[a]:'B301',[b]:'B301',[k]:'B402',[m]:'B301',[c]:'B301',[d]:'B301',[h]:'B701'},{
    async talk() {
      await op(a,'offer',{to:h,item:'顺位卡'},409);
      await op(h,'offer',{to:a,item:'顺位卡'},409);
    },
    async before(i,x,path) {
      if (!x.shadow) return;
      await op(i,'move',{path:[]},409);
      await op(i,'move',{path:['B301']},409);
      assert.ok(path.some((to,j)=>!neighbors(j?path[j-1]:x.location,{basic:true}).includes(to)));
    },
    async after(i,x) {
      if (i===h) {
        const scanned = (await op(h,'skill',{mode:'201'})).sheet.scan;
        for (const n of shadows) assert.deepEqual(scanned.find(row=>row[0]===n),[n,0,6,0]);
        assert.equal(x.loot.deckSize,5);
        assert.equal(x.loot.limit,3);
        const taken = await op(h,'draw',{count:3,indices:[0,1,2]});
        assert.equal(taken.sheet.bag.length,3);
        return;
      }
      if (!x.shadow) return;
      assert.equal(x.loot.canDraw,false);
      assert.equal(x.loot.deckSize,0);
      for (const [opName,data] of [['vote',{level:'B1'}],['draw',{count:1}],['skill',{}],
        ['effect',{}],['rocket',{room:'B701'}],['use',{item:'药片'}]]) {
        await op(i,opName,data,409);
      }
      await op(i,'discard',{item:'金条'},403);
      assert.equal((await mine(i)).plan.vote,'');
    }
  });
  assert.equal(drain.phase,'rations');
  assert.deepEqual(drain.checks.hazards,['B5','2F']);
  assert.match(drain.checks.report[2],/B301/);
  assert.doesNotMatch(drain.checks.report[2],/号|累计/);
  assert.deepEqual([hp(drain,c),hp(drain,d),hp(drain,m)],[8,8,7]);
  for (const i of shadows) {
    const x = await mine(i);
    assert.deepEqual([x.shadow,x.hp,x.blood,x.location],[true,0,2,'B301']);
  }
  await restart();
  await host('undo');
  assert.equal((await mine(a)).blood,0);
  assert.deepEqual((await host('redo')).checks,drain.checks);
  assert.equal((await mine(a)).blood,2);
  await confirm('rations',living);
  const revived = await confirm('items',living);
  assert.deepEqual(revived.checks.shadows,[]);
  assert.ok(revived.checks.report[7].includes(shadows.map(i=>i+' 号').join('、')+'复活'));
  for (const i of shadows) assert.equal(hp(revived,i),2);
  const following = await advance();
  assert.deepEqual(following.checks.shadows,[]);
  assert.equal(following.round,3);
  assert.deepEqual((await host('undo')).checks,revived.checks);
  await restart();
  const restored = await mine(b);
  assert.deepEqual([restored.shadow,restored.revived,restored.hp,restored.blood],[false,false,2,0]);
  assert.deepEqual((await host('redo')).checks,following.checks);
  for (const i of shadows) {
    const x = await mine(i);
    assert.deepEqual([x.shadow,x.revived,x.hp,x.blood,x.location,x.power,x.speed,x.load],
      [false,true,2,0,'B301',1,6,3]);
    assert.equal(hp(await read(null),i),2);
  }
  const protectedRound = await play('B3',{[a]:'B302',[b]:'B302',[k]:'B503',[m]:'B401',[c]:'B401',[d]:'B401',[h]:'B602'},{
    async before(i,x) {
      if (!x.revived) return;
      await op(i,'move',{path:[]},409);
      await op(i,'move',{path:['B302','B301']},409);
      await op(i,'move',{path:['B501']},409);
    },
    async after(i,x) { if (x.revived) await act(i,'done',{},409); }
  });
  assert.ok(protectedRound.checks.hazards.includes('B3'));
  for (const i of shadows) assert.equal(hp(protectedRound,i),2);
  await confirm('rations',living);
  const safe = await confirm('items',seats);
  for (const i of shadows) assert.equal(hp(safe,i),2);
  await advance();
  for (const i of shadows) assert.equal((await mine(i)).revived,false);
  const exposed = await play('B1',{[a]:'B303',[b]:'B303',[k]:'B402',[m]:'B204',[c]:'B204',[d]:'B204',[h]:'B701'},{
    async after(i,x) {
      if (i!==h) return;
      assert.equal(x.loot.deckSize,2);
      const last = await op(h,'draw',{count:2,indices:[0,1]});
      assert.deepEqual(last.sheet.bag.sort(),['金条','金条','金条','果汁','果汁'].sort());
    }
  });
  for (const i of shadows) assert.equal(hp(exposed,i),0);
  await confirm('rations',[a,b,k,h]);
  const final = await confirm('items',seats);
  assert.deepEqual(sorted(final.checks.shadows),shadows);
  assert.equal(final.checks.ended,true);
  assert.deepEqual(sorted(final.checks.ranks.slice(-2).map(p=>p.seat)),shadows);
  const ended = await advance();
  assert.equal(ended.phase,'ended');
  assert.equal(ended.history.length,4);
  for (const i of shadows) {
    const turns = ended.journeys.map(round=>round.turns.find(p=>p.seat===i));
    assert.deepEqual([turns[1].hp,turns[1].shadow,turns[1].route.at(-1)],[2,false,'B301']);
    assert.deepEqual(turns.map(t=>t.actions.filter(a=>a==='复活').length),[0,1,0,0]);
  }
  await privacy();
});

test('四人三轮 · 出生战斗转暗影，激光室与基因库无效，跨轮吸血、异地使者不跨轮累计、最后吸血地复活',async t=>{
  const {seatOf,seats,mine,op,advance,play,confirm,privacy} = await table(t,[
    ['意见领袖','B402',0,9], ['驯兽师','B402',9,1], ['暗影使者','B402',5,5], ['雇佣兵','B103',5,5]
  ],3);
  const {意见领袖:s,驯兽师:k,暗影使者:m,雇佣兵:v} = seatOf;
  const born = await advance();
  assert.deepEqual(born.checks.shadows,[s]);
  assert.equal(hp(born,m),5);
  assert.equal((await mine(s)).location,'B701');
  const first = await play('B7',{[s]:'201',[k]:'B503',[m]:'B401',[v]:'201'},{
    async talk() { await op(s,'order',{order:seats},409); },
    async after(i,x) {
      if (i!==s && i!==v) return;
      assert.ok(x.plan.path.includes('102'));
      assert.equal(x.log.some(line=>line.includes('激光室')),i===v);
      assert.equal(!!x.scan,i===v);
      if (i===s) assert.deepEqual([x.hp,x.speed],[0,9]);
    }
  });
  assert.equal(hp(first,m),5);
  assert.equal(hp(first,v),8);
  assert.equal((await mine(s)).blood,1);
  assert.doesNotMatch(first.checks.report[1],/201/);
  const partial = await confirm('items',[k,m,v]);
  assert.doesNotMatch(partial.checks.report[7],/复活/);
  await advance();
  const x = await mine(s);
  assert.deepEqual([x.location,x.shadow,x.blood],['201',true,1]);
  const second = await play('B6',{[s]:'B104',[k]:'B402',[m]:'B304',[v]:'B104'});
  assert.equal(hp(second,m),5);
  assert.equal(hp(second,v),6);
  assert.equal((await mine(s)).blood,2);
  await confirm('rations',[k,m,v]);
  const revived = await confirm('items',[k,m,v]);
  assert.ok(revived.checks.report[7].includes(s+' 号复活'));
  assert.equal(hp(revived,s),2);
  await advance();
  const back = await mine(s);
  assert.deepEqual([back.location,back.hp,back.blood,back.revived],['B104',2,0,true]);
  await play('B1',{[s]:'B103',[k]:'B503',[m]:'B401',[v]:'B205'});
  await confirm('rations',[k,m,v]);
  const final = await confirm('items',seats);
  assert.equal(hp(final,s),2);
  assert.equal((await advance()).phase,'ended');
  await privacy();
});

test('五人同轮 · 两名伤员和一名暗影仍可手术，之后吸血、火箭筒、毒气依次生效',async t=>{
  // Fix only one card back. Keep the original stock, deal, weight, movement,
  // attacks and all HP changes in the normal action/settlement path.
  const stock = require('../server/stock.cjs'), deal = stock.onRound;
  t.mock.method(stock,'onRound',room=>{
    deal(room);
    if (room.round!==1) return;
    const {drawOrder,stock} = room.game;
    const deck = drawOrder.B503, index = deck.indexOf(stock.B503.indexOf('火箭筒'));
    assert.ok(index>=0);
    [deck[0],deck[index]] = [deck[index],deck[0]];
  });
  const {seatOf,mine,op,advance,play,confirm,privacy} = await table(t,[
    ['预言家','B402',0,9], ['驯兽师','B402',9,1], ['化学家','B402',4,6],
    ['雇佣兵','B402',5,5], ['私家侦探','103',3,5]
  ],2);
  const {预言家:s,驯兽师:k,化学家:a,雇佣兵:b,私家侦探:j} = seatOf;
  const born = await advance();
  assert.deepEqual(born.checks.shadows,[s]);
  assert.deepEqual([hp(born,a),hp(born,b)],[4,5]);
  const items = await play('B2',{[s]:'B202',[k]:'B401',[a]:'B202',[b]:'B202',[j]:'B503'},{
    async before(i,x) {
      if (i!==s) return;
      // Shadows can pass through floors but cannot use the recycling chute.
      const route = pathTo(x.location,'B105',x.travel);
      assert.ok(route.length+1<=x.maxSteps);
      await op(s,'move',{path:[...route,'B503']},409);
      await op(s,'skill',{targets:[a,b]},409);
    },
    async after(i) {
      if (i!==j) return;
      await op(j,'draw',{count:1,indices:[0]});
      const planned = await op(j,'rocket',{room:'B202'});
      assert.equal(planned.sheet.plan.rocket,'B202');
    }
  });
  assert.deepEqual([hp(items,a),hp(items,b)],[4+4-1-4-1,5+4-1-4-1]);
  assert.doesNotMatch(items.checks.report[1],/B202/);
  assert.match(items.checks.report[2],/B202/);
  assert.match(items.checks.report[3],/B202/);
  assert.match(items.checks.report[4],/B2/);
  const x = await mine(s);
  assert.deepEqual([x.blood,x.hp,x.shadow],[2,0,true]);
  assert.doesNotMatch(x.log.join(' '),/手术 · 生命|毒气 · 生命|火箭筒 · 生命/);
  await confirm('items',[a,b,k,j]);
  await advance();
  const revived = await mine(s);
  assert.deepEqual([revived.location,revived.revived,revived.hp,revived.blood],['B202',true,2,0]);
  await privacy();
});
