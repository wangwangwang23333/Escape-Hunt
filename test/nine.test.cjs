'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {Readable} = require('node:stream');
const {EventEmitter} = require('node:events');
const {createRooms} = require('../server/rooms.cjs');
const {spawn,neighbors} = require('../public/routes.mjs');

// Follow the job actually dealt to each phone. No random numbers are mocked.
// Each path starts with the birth room, then has one real move per round.
const paths = {
  预言家:  ['B103','B102','101','B102','101','B102','101'],
  黑客:    ['B303','B304','B204','B205','B204','B205','B204'],
  催眠师:  ['103','104','202','104','202','104','202'],
  化学家:  ['B307','B308','B206','B308','B206','B308','B206'],
  意见领袖:['B303','B302','B301','B302','B301','B302','B301'],
  驯兽师:  ['B402','B503','B502','B503','B502','B503','B502'],
  雇佣兵:  ['103','B106','B107','B106','B107','B106','B107'],
  入殓师:  ['B603','B602','B601','B602','B601','B602','B601'],
  暗影使者:['B307','B404','B405','B505','B405','B505','B405']
};
const jobs = Object.keys(paths);
const seats = jobs.map((_, i) => i + 1);
const secret = new RegExp(jobs.join('|') + '|测试私笺|"(private|job|notes|sheet|sheets|location|power|speed|load|bag|plan|log|game|stock|safe|blocked|recoveryCode|startGenes|endGenes|inventory)"');
const position = ({round, phase, current}) => ({round, phase, current});
const note = seat => '测试私笺-' + seat;

function checkPublicFrame(view) {
  const copy=structuredClone(view);
  if(copy.guided && copy.phase==='ended') {
    for(const row of copy.journeys) for(const turn of row.turns) {
      for(const key of ['startGenes','endGenes']) {
        assert.deepEqual(Object.keys(turn[key]).sort(),['load','power','speed']);
        assert.ok(Object.values(turn[key]).every(n=>Number.isSafeInteger(n)&&n>=0));
        delete turn[key];
      }
      assert.ok(Array.isArray(turn.inventory));
      for(const stack of turn.inventory) {
        assert.deepEqual(Object.keys(stack).sort(),['item','qty']);
        assert.ok(Number.isSafeInteger(stack.qty)&&stack.qty>0);
        assert.doesNotMatch(JSON.stringify(stack),secret);
      }
      delete turn.inventory;
    }
  } else assert.equal(copy.journeys,undefined);
  assert.doesNotMatch(JSON.stringify(copy),secret);
}

// Run the same handlers as real HTTP and SSE clients without listening on a
// port. Each subscriber retains only its latest frame, never the room itself.
async function table(t, early) {
  const rooms = createRooms();
  t.after(() => rooms.close());
  let base = '/api/rooms';
  const tokens = new Map(), views = new Map(), jobsBySeat = new Map();
  function request(who, suffix, body, status = 200) {
    const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
    req.method = body ? 'POST' : 'GET';
    req.headers = tokens.has(who) ? {authorization:'Bearer ' + tokens.get(who)} : {};
    return new Promise((resolve,reject) => {
      const res = new EventEmitter();
      res.writeHead = n => {res.status = n};
      res.write = frame => {
        if (!frame.startsWith('data: ')) return;
        const view = JSON.parse(frame.slice(6));
        if (!Number.isInteger(who)) {
          checkPublicFrame(view);
        } else if (view.guided) {
          assert.equal(view.sheet.seat,who);
          assert.equal(view.private.notes,note(who));
          assert.equal(view.sheet.job,view.private.job);
          assert.ok(!view.sheets && !view.game);
          assert.deepEqual(frame.match(/测试私笺-\d+/g),[note(who)]);
        }
        views.set(who,view);
        resolve(view);
      };
      res.end = chunk => {
        res.writableEnded = true;
        res.emit('close');
        if (!chunk) return;
        try {
          const data = JSON.parse(chunk);
          assert.equal(res.status,status,who+' '+(body?.op || body?.type || suffix)+' '+(data.error || ''));
          if (res.status >= 400) assert.deepEqual(Object.keys(data),['error']);
          resolve(data);
        } catch (err) { reject(err); }
      };
      assert.ok(rooms.handle(req,res,new URL(base+suffix,'http://local')));
    });
  }
  const {code,token} = await request(null,'',{});
  tokens.set('host',token);
  base += '/' + code;
  const view = who => views.get(who);
  async function act(who,type,data={},status=200) {
    const v = view(who);
    const response = await request(who,'/action',{type,expectedVersion:v.version,...data},status);
    if (status >= 400) return;
    const s = response.state;
    assert.deepEqual(s,view(who));
    if (s.guided && type !== 'save') {
      for (const client of views.values()) {
        assert.equal(client.version,s.version);
        assert.equal(client.current,s.current);
        assert.deepEqual(client.checks,s.checks);
      }
    }
    return s;
  }
  const sheet = (seat,op,fields,status) => act(seat,'sheet',{op,...fields},status);
  const advance = () => act('host','advance',position(view('host')));
  await request('host','/events');
  await request('screen','/events');
  for (const seat of seats) {
    const login = await request(null,'/join',{seat,name:'玩家'+seat});
    tokens.set(seat,login.token);
    await request(seat,'/events');
    await act(seat,'save',{notes:note(seat)});
    await act(seat,'ready',{ready:true});
  }
  await act('host','start',{guided:true,rounds:6,jobs,durations:{talk:180,turn:60,review:90}});
  assert.equal(view('host').demo,false);
  for (const seat of seats) {
    const job = view(seat).private.job;
    jobsBySeat.set(seat,job);
    const build = early
      ? {power:job==='驯兽师'?8:1,speed:1,load:job==='驯兽师'?1:8,location:'103'}
      : {power:2,speed:2,load:6,location:paths[job][0]};
    await sheet(seat,'build',build);
  }
  assert.deepEqual(new Set(jobsBySeat.values()),new Set(jobs));
  assert.equal(view('screen').checks.ready.length,9);
  const find = name => seats.find(seat => jobsBySeat.get(seat)===name);
  function snapshot() {
    const s = view('screen');
    return {...position(s),players:s.players,checks:s.checks,finished:s.finished,
      history:s.history,order:s.order,sheets:seats.map(n=>view(n).sheet)};
  }
  async function review() {
    const before = snapshot();
    assert.deepEqual(before.finished,before.order);
    const result = await advance();
    assert.equal(result.phase,'review');
    assert.equal(result.step,7);
    assert.equal(result.checks.report.length,8);
    assert.ok(result.checks.report.every(x=>typeof x==='string' && x.length));
    for(const {score,seat} of result.players) assert.equal(score,view(seat).sheet.hp);
    const after = snapshot();
    await act('host','undo');
    assert.deepEqual(snapshot(),before);
    await act('host','redo');
    assert.deepEqual(snapshot(),after);
    for(const who of ['host','screen',...seats]) {
      const read = await request(who,'');
      assert.deepEqual(read,view(who));
    }
    const next = await advance();
    assert.deepEqual(next.history.at(-1).report,result.checks.report);
    return next;
  }
  return {view,act,sheet,advance,review,find};
}

test('九部手机与房主、投屏同步六轮，54 次行动，逐轮撤销重做并核对私密记录',async t=>{
  const {view,act,sheet,advance,review,find} = await table(t,false);
  assert.deepEqual(new Set(seats.map(n=>view(n).sheet.location)), new Set(spawn));
  const oracle=find('预言家'), leader=find('意见领袖');
  const initial=view('screen');
  const proposed=[...initial.order].reverse();
  await sheet(oracle,'order',{order:proposed},409);
  assert.deepEqual(view('screen'),initial);
  await sheet(leader,'order',{order:proposed});
  assert.deepEqual(view('screen').order,proposed);
  const floors = ['B7','B6','B5','B4','B3','B2'];
  const totals = {moves:0, votes:0, draws:0, skills:0, shadows:0};
  for (let round=1; round<=6; round++) {
    assert.equal(view('screen').phase,'talk');
    assert.equal(view('screen').round,round);
    for(const seat of seats) {
      const p=view(seat).sheet;
      if (p.points) await sheet(seat,'bonus',{power:p.points,speed:0,load:0});
    }
    const order = view('screen').order;
    assert.deepEqual(new Set(order),new Set(seats));
    await advance();
    await sheet(order[1],'vote',{level:floors[round-1]},403);
    for(const seat of order) {
      const v=()=>view(seat).sheet;
      const {job,location,shadow}=v();
      assert.equal(view('screen').current,seat);
      const possible = neighbors(location,v().travel);
      const to = shadow || v().revived ? possible[0] : paths[job][round];
      assert.ok(possible.includes(to),location+' → '+to);
      const skill=async data=>{await sheet(seat,'skill',data);totals.skills++};
      if (!shadow) {
        if (job==='预言家') {
          const targets=v().eligible.filter(n=>n!==seat);
          if (round===1) assert.deepEqual(targets,seats.filter(n=>n!==oracle));
          assert.equal(v().plan.weight,1);
          const uses=v().used.predict||0;
          const before=view('screen').checks;
          if(uses<3){
            const chosen=targets.slice(0,round===1?2:1);
            await skill({targets:chosen});
            assert.equal(v().used.predict,uses+chosen.length);
            assert.deepEqual(v().plan.forecast,chosen);
          }else{
            await sheet(seat,'skill',{targets:targets.slice(0,1)},409);
            assert.equal(v().used.predict,3);
            assert.deepEqual(v().plan.forecast,[]);
          }
          assert.deepEqual(view('screen').checks,before);
          for(const who of ['host','screen',...seats.filter(n=>n!==seat)]){
            const client=view(who);
            assert.doesNotMatch(JSON.stringify(client),/预告|预言家|死亡预告/);
            if(client.sheet)assert.deepEqual(client.sheet.plan.forecast,[]);
          }
        }
        if (job==='意见领袖') assert.equal(v().plan.weight,17);
        if (job==='驯兽师' && round===1) await skill({room:'B501'});
        if (job==='化学家' && round===1) await skill({room:'plus'});
        if (job==='催眠师' && round===1) await skill({to:seat,room:to});
        if (job==='黑客' && round===1) await skill({mode:'B101',room:'votes'});
      }
      await sheet(seat,'move',{path:[to]});
      assert.equal(v().location,to);
      totals.moves++;
      if (shadow) {
        totals.shadows++;
        await sheet(seat,'vote',{level:floors[round-1]},409);
      } else {
        if (v().loot.canDraw && v().weight<v().load) {
          await sheet(seat,'draw',{count:1});
          totals.draws++;
        }
        if (to==='202' && v().loot.drops.length) {
          const pack = v().loot.drops.find(d=>d.round===3) || v().loot.drops[0];
          await sheet(seat,'air',{round:pack.round});
        }
        if (round>=2) for(const item of ['水','粮食']) {
          if(v().bag.includes(item)) await sheet(seat,'use',{item});
        }
        await sheet(seat,'vote',{level:floors[round-1]});
        totals.votes++;
      }
      await act(seat,'done',position(view(seat)));
    }
    const next = await review();
    assert.deepEqual(next.checks.hazards,floors.slice(0,round));
    assert.equal(next.history.length,round);
    assert.equal(next.checks.ended,round===6);
    if(round!==6) assert.deepEqual(next.checks.ranks,[]);
  }
  const end = view('host');
  assert.equal(end.phase,'ended');
  assert.equal(totals.moves,54);
  assert.equal(totals.shadows+totals.votes,54);
  assert.ok(totals.shadows>0 && totals.draws>0);
  assert.equal(totals.skills,6); // Two prophecy submissions and four other active roles.
  assert.equal(end.checks.ranks.length,9);
  assert.deepEqual(new Set(end.checks.ranks.map(p=>p.seat)),new Set(seats));
  for(const row of end.checks.ranks) {
    assert.deepEqual(Object.keys(row).sort(),['hp','rank','score','seat']);
    assert.equal(row.hp,view(row.seat).sheet.hp);
    assert.equal(row.score,10-row.rank);
  }
  t.diagnostic(JSON.stringify(totals));
});

test('九个真人席位同房乱斗叠加毒气，首轮只剩一人时立即终局',async t=>{
  const {view,act,sheet,advance,review,find} = await table(t,true);
  await advance();
  for (const seat of view('screen').order) {
    if(seat===find('化学家')) await sheet(seat,'skill',{room:'plus'});
    await sheet(seat,'move',{path:['B106']});
    await sheet(seat,'vote',{level:'B1'});
    await act(seat,'done',position(view(seat)));
  }
  const end=await review();
  assert.equal(end.phase,'ended');
  assert.equal(end.round,1);
  assert.equal(end.history.length,1);
  assert.equal(end.checks.shadows.length,8);
  assert.match(end.checks.report[1],/B106 乱斗/);
  assert.deepEqual(end.checks.ranks[0],{seat:find('驯兽师'),hp:7,rank:1,score:9});
  assert.ok(end.checks.ranks.slice(1).every(p=>p.hp===0));
});
