'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {Readable} = require('node:stream');
const {byFloor, floor, spawn, pathTo, distance} = require('../public/routes.mjs');

// Replay another group with SIM_SEED=42 node --test test/simulation.test.cjs.
// SIM_SETS=10 sweeps ten consecutive groups with all games set to six rounds.
// No socket, archive or real tokens.
const jobs = ['饮品师','慈善家','富豪','驯兽师','预言家','雇佣兵','催眠师','黑客',
  '病毒携带者','意见领袖','私家侦探','暗影使者','化学家','入殓师'];
const supply = [['刀','刀'],['果汁','果汁'],['水','粮食'],['手枪'],['肾上腺素'],['药片']];
const original = {水:15,刀:8,手枪:3,霰弹枪:2,金条:5,药片:5,肾上腺素:5,粮食:15,果汁:8,
  垃圾:20,绳索:1,防毒面具:1,火箭筒:1,次元口袋:1,循环回收装置:1};
const destinations = ['B301','101','B505','B501','202','B601','B503','B107','B206','201','B204','B701'];
const count = (items,item) => items.filter(x=>x===item).length;
const pos = ({phase,round,current}) => ({phase,round,current});
const range = n => Array.from({length:n},(_,i)=>i+1);
const hidden = /"(sheet|private|stock|drawOrder|sheets|plan|bag|job|location|lastDraw|faces|deck|pins|recoveryCode|botVisits|botGoals|botStyles)"\s*:/;

// Count physical cards, not their UI mirrors (bundle, lastDraw, use and queue).
function audit(room, state, size) {
  const {game,round,phase}=room;
  const expected={...original}, actual={};
  for(const card of supply.slice(0,round).flat())expected[card]++;
  const add = list => { for(const item of list)actual[item]=(actual[item]||0)+1 };
  for(const pile of Object.values(game.stock))add(pile);
  for(const pack of game.drops)add(pack.items);
  add(game.spent);
  assert.equal(room.sheets.size,size);
  for(const p of room.sheets.values()){
    add(p.bag);add(p.choices);
    const loose=p.bag.slice();
    for(const item of p.bundle.flat()){
      const index=loose.indexOf(item);
      assert.notEqual(index,-1,'空投占重引用了不存在的道具');
      loose.splice(index,1);
    }
    assert.ok(Number.isInteger(p.hp)&&p.hp>=0&&p.hp<=10,'生命值超出范围');
    assert.ok(p.speed>=1&&p.power>=0&&p.load>=0,'基因点数无效');
    if(p.shadow)assert.equal(p.bag.length,0,'暗影仍持有遗物');
    if(phase!=='turn')assert.equal(state.players.find(x=>x.seat===p.seat).score,p.hp,'公示生命不同步');
    if(['review','ended','talk'].includes(phase))assert.equal(p.shadow,p.hp===0);
  }
  assert.deepEqual(actual,expected,'库存、消耗堆、背包、待选、空投的逐项总数发生异常变化');
  assert.equal(room.order.length,size);
  assert.equal(new Set(room.order).size,size);
  assert.deepEqual(room.finished,room.order.slice(0,room.finished.length));
  assert.equal(new Set(room.hazards).size,room.hazards.length);
}

// Between two dice prompts the server processes an ascending range of seats.
// A roll of 1 may already have emptied a later seat's bag, so count usable
// cards at this boundary rather than trusting the original selection.
function auditHealing(before,after,summary){
  const from=before.phase==='dice'?before.current:0;
  const to=after.phase==='dice'?after.current:Infinity;
  const consumed=after.game.spent.slice(before.game.spent.length);
  let pills=0,boosts=0;
  for(const [id,p] of before.sheets){
    if(p.shadow){
      const end=after.sheets.get(id);
      const returns=after.phase==='review'&&p.blood>=2;
      assert.deepEqual([end.shadow,end.hp,end.blood,end.location],
        [!returns,returns?Math.min(10,p.blood):0,returns?0:p.blood,p.location],'暗影应在第八步原地复活');
      continue;
    }
    if(p.seat<=from||p.seat>to)continue;
    const actual=after.sheets.get(id);
    const dose=Math.min(p.plan.items.pills,count(p.bag,'药片'));
    const boosted=p.plan.items.adrenaline&&p.bag.includes('肾上腺素');
    const hp=Math.min(10,p.hp+dose*2+Number(p.plan.hypno));
    pills+=dose;
    boosts+=Number(boosted);
    if(!actual.shadow)assert.equal(actual.nextBoost,boosted,'肾上腺素预约不同步');
    // Death bonuses and the final gold conversion may also heal survivors.
    if(after.phase==='review'&&(['预言家','病毒携带者'].includes(p.job)||after.game.ended))
      assert.ok(actual.hp>=hp,'道具回复后生命异常减少');
    else assert.equal(actual.hp,hp,'药片或催眠回血错误');
  }
  assert.equal(count(consumed,'药片'),pills,'药片消耗数量错误');
  assert.equal(count(consumed,'肾上腺素'),boosts,'肾上腺素消耗数量错误');
  summary.pills+=pills;
  summary.boosts+=boosts;
}

async function play(createRooms,size,seed,summary,rounds){
  // The storage observer reads commits only to verify invariants. It never
  // writes to a game object or supplies information to a seat's strategy.
  let committed, state, base='/api/rooms';
  const rooms=createRooms({storage:{load:()=>[],save:room=>{committed=room}}});
  const tokens=new Map();
  const humans=size===2 || size===5 ? [1,size] : [1];
  const pool=range(size).map(n=>jobs[(size*(size-1)/2+n-1)%jobs.length]);
  function send(who,suffix='',body){
    const req=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
    req.method=body?'POST':'GET';
    req.headers=tokens.has(who)?{authorization:'Bearer '+tokens.get(who)}:{};
    return new Promise((resolve,reject)=>{
      const res={
        writeHead(status){this.status=status},
        end(text){
          try{
            const result=JSON.parse(text);
            assert.equal(this.status,200,[who,body?.op||body?.type||suffix,result.error].join(' '));
            if((!who&&!body)||who==='host')assert.doesNotMatch(JSON.stringify(result.state||result),hidden);
            resolve(result);
          }catch(error){reject(error)}
        }
      };
      assert.ok(rooms.handle(req,res,new URL(base+suffix,'http://local')));
    });
  }
  const phone=async seat=>(await send(seat)).sheet;
  const act=async(who,type,data={})=>{
    const v=state.version;
    state=(await send(who,'/action',{type,expectedVersion:v,...data})).state;
    assert.equal(state.version,v+1);
    if(state.guided)audit(committed,state,size);
    summary.actions++;
    return state;
  };
  const host=(type,data)=>act('host',type,data);
  const sheet=async(seat,op,fields)=>(await act(seat,'sheet',{op,...fields})).sheet;
  const next=()=>host('advance',{...pos(state),initiative:true,settlementMode:'confirm',itemStage:true});
  async function lighten(seat,p){
    while(p.over){
      assert.ok(p.loot.canDiscard);
      const item=p.bag.includes('垃圾')?'垃圾':p.bag.at(-1);
      const remaining=p.bag.length-1;
      p=await sheet(seat,'discard',{item});
      assert.equal(p.bag.length,remaining);
    }
    return p;
  }
  async function talk(){
    if(state.checks.openingPending){
      await next();
      assert.equal(state.checks.opening.scores.length,size);
      assert.equal(state.initiative.pending,true);
    }
    const {round,version}=state;
    assert.deepEqual(state.initiative,{pending:true,revealed:[]});
    for(const seat of humans)await act(seat,'initiative',{round,back:size-seat,expectedVersion:version});
    assert.equal(state.initiative.pending,false);
    assert.equal(state.initiative.revealed.length,size);
    const drawn = state.initiative.revealed.slice().sort((a,b)=>a.rank-b.rank).map(card=>card.seat);
    const leader = [...committed.sheets.values()].find(p=>p.job==='意见领袖'&&!p.shadow&&!humans.includes(p.seat));
    assert.deepEqual(state.order,leader ? [leader.seat,...drawn.filter(n=>n!==leader.seat)] : drawn);
    for(const seat of humans){
      let p=await phone(seat);
      if(p.points)p=await sheet(seat,'bonus',{power:0,speed:0,load:p.points});
      await lighten(seat,p);
      assert.equal(p.plan.weight,p.job==='意见领袖'?1+2*(size-1):1,'轮初额外毒气票仅属于意见领袖');
      if(!p.shadow&&p.job==='意见领袖')await sheet(seat,'order',{order:[...state.order].reverse()});
    }
    if(size===2&&round===1){
      const rich=(await phone(1)).job==='富豪'?1:2;
      await sheet(rich,'offer',{to:3-rich,item:'金条'});
      await sheet(3-rich,'accept',{from:rich});
    }
    assert.equal(state.checks.warning,'');
    await next();
    assert.equal(state.phase,'turn');
  }
  async function turn(seat){
    if(!humans.includes(seat)){
      await host('botAct');
      summary.botTurns++;
      return;
    }
    let p=await lighten(seat,await phone(seat));
    const skill=args=>sheet(seat,'skill',args);
    const others=p.eligible.filter(n=>n!==seat);
    const target=others.find(n=>!p.targeted.includes(n) &&
      (p.job!=='慈善家'||state.finished.includes(n)));
    const start=(seed+state.round*3+seat)%destinations.length;
    const candidates=destinations.slice(start).concat(destinations.slice(0,start));
    const route=p.forced?pathTo(p.location,p.forced,{basic:true}):
      [...candidates,...spawn].map(id=>pathTo(p.location,id,{basic:true})).find(path=>path?.length&&path.length<=p.maxSteps);
    assert.ok(route,'找不到可行的移动路线');
    if(!p.shadow){
      // The simulated phone cannot know whether a tracking target is still
      // at the revival site. Walk a legal path on the compulsory exit turn.
      if(p.job==='私家侦探'&&target&&!p.revived&&!p.forced&&(p.used.track||0)<3)p=await skill({to:target});
      if(p.job==='催眠师'&&!p.hypnotized&&route.length<=5)p=await skill({to:seat,room:route.at(-1)});
      if(p.job==='预言家'&&others.length&&(p.used.predict||0)<3)
        p=await skill({targets:others.slice(0,3-(p.used.predict||0))});
      if(p.job==='化学家')p=await skill({room:'plus'});
      if(p.job==='黑客'&&!p.used.remote){await skill({mode:'block',room:'B403'});p=await skill({mode:'201'})}
      if(p.job==='驯兽师'&&(p.used.dog||0)<2){
        const room=candidates.find(id=>id!==p.location&&distance(p.location,id)<=5);
        if(room)p=await skill({room});
      }
    }
    if(!p.plan.moved)p=await sheet(seat,'move',{path:route});
    if(!p.shadow){
      if(p.loot.canGold&&p.job!=='慈善家'){
        p=await sheet(seat,'gold');
        p=await sheet(seat,'pick',{item:p.loot.gold[0]});
      }
      if(p.loot.canDraw){
        const indices=range(p.loot.limit).map(i=>p.loot.deckSize-i);
        p=await sheet(seat,'draw',{indices,count:indices.length});
        assert.deepEqual(p.lastDraw.indices,indices);
        assert.equal(p.lastDraw.cards.length,indices.length);
        assert.equal(p.loot.canDraw,false);
        if(p.choices.length)p=await sheet(seat,'keep',{items:p.choices.slice(0,2)});
        summary.draws++;
      }
      if(p.loot.drops.length)p=await sheet(seat,'air',{round:p.loot.drops.at(-1).round});
      p=await lighten(seat,p);
      if(p.loot.canRecycle)p=await sheet(seat,'recycle');
      if(p.bag.includes('火箭筒'))p=await sheet(seat,'rocket',{room:'101'});
      if(p.job==='慈善家'&&target){
        const item=p.bag.find(x=>p.loot.give[x]>0);
        if(item){
          p=await skill({to:target,item});
          assert.equal(p.plan.gift.to,target);
          if(humans.includes(target))assert.ok(!(await phone(target)).gift);
        }
      }
      const free=Object.keys(byFloor).reverse().filter(x=>!state.checks.hazards.includes(x));
      if(free.length)await sheet(seat,'vote',{level:free.find(x=>x!==floor(p.location))||free[0]});
    }
    await act(seat,'done',pos(state));
  }
  async function handleSwap(){
    // Earlier recipients may need to act before the next seat moves.
    // Use only the private view of the phone that is answering.
    for(const seat of humans){
      const p=await phone(seat);
      if(!p.gift)continue;
      const cards=[...new Set(p.bag)].filter(x=>x!=='垃圾'&&p.loot.free[x]>0);
      assert.deepEqual(p.gift.choices,cards);
      assert.ok(state.finished.indexOf(seat)<state.finished.indexOf(p.gift.from));
      const reply=await sheet(seat,'donate',{item:cards[0]});
      assert.ok(!reply.gift);
      const expected=p.bag.toSpliced(p.bag.indexOf(cards[0]),1).concat(p.gift.item);
      assert.deepEqual(reply.bag,expected);
    }
    for(const seat of humans){
      const p=await phone(seat);
      if(!p.swapUse)continue;
      const done=p.swapUse==='火箭筒' ? await sheet(seat,'rocket',{room:'101'}) :
        p.swapUse==='循环回收装置' && p.loot.canRecycle ? await sheet(seat,'recycle') :
        await sheet(seat,'passSwapUse');
      assert.ok(!done.swapUse);
    }
  }
  async function confirm(){
    const {phase,version}=state;
    const {required,confirmed}=state.checks[phase];
    assert.deepEqual(confirmed,required.filter(n=>!humans.includes(n)));
    for(const seat of required.filter(n=>humans.includes(n))){
      const p=await phone(seat);
      if(phase==='rations'){
        await act(seat,'ration',{expectedVersion:version,water:p.bag.includes('水'),food:p.bag.includes('粮食')});
      }else{
        const pills=Math.min(count(p.bag,'药片'),Math.ceil((10-p.hp)/2));
        const adrenaline=p.bag.includes('肾上腺素')&&state.round<state.rounds;
        const bottles=count(p.bag,'果汁');
        const choices=p.job==='饮品师'?p.eligible.slice(0,bottles).map(to=>({to,faces:[3,4,6]})):[];
        const juice=p.job==='饮品师'?choices.length:bottles;
        await act(seat,'items',{expectedVersion:version,pills,adrenaline,juice,choices});
      }
    }
    assert.equal(state.checks.warning,'');
    const before=committed;
    await next();
    if(phase==='rations'){
      assert.equal(state.phase,'items');
      for(const [id,p] of before.sheets){
        const after=committed.sheets.get(id);
        const owes=required.includes(p.seat);
        const supplies=['水','粮食'];
        const floorHP=p.boost?1:0;
        const missing=supplies.filter(item=>!p.bag.includes(item)).length;
        const afterPayment=Math.max(floorHP,p.hp-missing);
        const keep=!humans.includes(p.seat) && before.round<before.rounds &&
          afterPayment===Math.max(floorHP,p.hp-2);
        for(const item of supplies){
          const amount=count(p.bag,item);
          const pay=owes && amount>0 && !keep;
          if(owes) assert.equal(p.plan.ration[item==='水'?'water':'food'],pay);
          assert.equal(count(after.bag,item),amount-Number(pay));
        }
        assert.equal(after.hp,owes?afterPayment:p.hp,'水粮扣血错误');
      }
      summary.rations++;
    }else{
      auditHealing(before,committed,summary);
      summary.items++;
    }
  }
  async function roll(){
    const die=state.checks.dice;
    assert.equal(die.result,null);
    const before=count(committed.game.spent,'果汁');
    const [id,recipient]=[...committed.sheets].find(([,p])=>p.seat===die.target);
    await act(humans.includes(die.seat)?die.seat:'host','roll',{id:die.id});
    const after=state.checks.dice;
    assert.ok(after.result>=1&&after.result<=6);
    assert.equal(count(committed.game.spent,'果汁'),before+1);
    assert.equal(committed.sheets.get(id).hp,Math.min(10,recipient.hp+(after.result===6?2:0)));
    if(after.result===1)assert.equal(committed.sheets.get(id).bag.length,0);
    if(!summary.rolls){
      await host('undo');
      assert.equal(state.checks.dice.result,null);
      assert.equal(count(committed.game.spent,'果汁'),before);
      await host('redo');
      assert.deepEqual(state.checks.dice,after);
      assert.equal(count(committed.game.spent,'果汁'),before+1);
    }
    summary.rolls++;
    const rolled=committed;
    await next();
    auditHealing(rolled,committed,summary);
  }
  try{
    const made=await send(null,'',{});
    tokens.set('host',made.token);
    base+='/'+made.code;
    state=made.state;
    await host('capacity',{capacity:size});
    for(const seat of humans){
      const joined=await send(null,'/join',{seat,name:'练习'+seat});
      tokens.set(seat,joined.token);
      state=joined.state;
    }
    if(size>humans.length)await host('fillBots');
    const botStyle=['mixed','balanced','cautious','aggressive'][(seed+size)%4];
    await host('start',{guided:true,openingBattle:true,initiative:true,interactive:true,itemStage:true,jobs:pool,rounds,botStyle});
    assert.deepEqual(new Set([...committed.sheets.values()].map(p=>p.job)),new Set(pool));
    for(const name of pool)summary.jobs.add(name);
    for(const seat of humans){
      const location=spawn[(seed+seat)%spawn.length];
      await sheet(seat,'build',{location,power:3,speed:4,load:3});
    }
    for(let limit=160;state.phase!=='ended';limit--){
      assert.ok(limit>0,'未能完成六轮，疑似阶段死锁');
      switch(state.phase){
        case 'talk':await talk();break;
        case 'turn':
          if(state.finished.length===size){
            // Each bot must reason from its own seat. Even a mixed group
            // needn't agree, but a safe alternative beats poisoning oneself.
            const votes=[];
            const free=Object.keys(byFloor).filter(f=>!committed.hazards.includes(f));
            for(const bot of committed.examples) {
              const p=committed.sheets.get(bot.id);
              if (!p || p.shadow || !free.length) continue;
              const level=p.plan.vote;
              assert.ok(free.includes(level),'人机不能把票投给已中毒的楼层');
              const safe=free.filter(f=>f!==floor(p.location) && !(p.location==='B501' && f==='B4'));
              if (safe.length) assert.ok(safe.includes(level),'存在安全选项时不投自己所在层');
              votes.push(level);
            }
            if (votes.length>=5 && free.length>=4) {
              summary.ballots+=votes.length;
              summary.ballotRounds++;
              summary.votedFloors+=new Set(votes).size;
            }
            await next();
          }
          else{
            const seat=state.current;
            await turn(seat);
            assert.equal(state.finished.at(-1),seat);
            await handleSwap();
          }
          break;
        case 'rations':case 'items':await confirm();break;
        case 'dice':await roll();break;
        case 'review':{
          const {round,checks}=await send(null);
          assert.equal(checks.report.length,8);
          assert.ok(checks.report.every(x=>typeof x==='string'&&x.trim()));
          assert.equal(checks.ended,round===rounds||(size>1&&size-checks.shadows.length<2));
          await next();
          assert.deepEqual(state.history.at(-1).report,checks.report);
          assert.equal(state.history.length,round);
          summary.rounds++;
          break;
        }
        default:assert.fail('未知阶段 '+state.phase);
      }
    }
    assert.equal(state.checks.ranks.length,size);
    assert.deepEqual(state.checks.ranks.map(x=>x.seat).sort((a,b)=>a-b),range(size));
    for(const row of state.checks.ranks){
      assert.equal(row.hp,state.players.find(p=>p.seat===row.seat).score);
      assert.equal(row.score,10-row.rank);
    }
    if(size===1)assert.equal(state.round,6);
    if(state.round===6)summary.full++;
  }catch(error){
    throw new Error('人数 '+size+'，随机种子 '+seed+'，第 '+state?.round+' 轮 '+state?.phase+'，当前 '+state?.current+' 号。'+error.message,{cause:error});
  }finally{rooms.close()}
}

test('固定种子全流程模拟，覆盖 14 个职业、1 到 10 人、开局战斗、顺位、人机与交互结算',async t=>{
  const seed=Number(process.env.SIM_SEED??73);
  const sets=Number(process.env.SIM_SETS??1);
  assert.ok(Number.isSafeInteger(seed)&&seed>=0&&Number.isSafeInteger(sets)&&sets>0);
  const saved=crypto.randomInt;
  let random;
  t.after(()=>{crypto.randomInt=saved});
  crypto.randomInt=(min,max)=>{
    if(max===undefined){max=min;min=0}
    assert.ok(Number.isInteger(min)&&Number.isInteger(max)&&max>min);
    random=(Math.imul(random,1664525)+1013904223)>>>0;
    return min+Math.floor(random/2**32*(max-min));
  };
  const {createRooms}=require('../server/rooms.cjs');
  const summary={jobs:new Set(),actions:0,botTurns:0,ballotRounds:0,ballots:0,votedFloors:0,draws:0,rations:0,items:0,pills:0,boosts:0,rolls:0,rounds:0,full:0};
  for(let pass=seed;pass<seed+sets;pass++){
    for(const size of range(10)){
      random=(Math.imul(pass,1031)+size)>>>0;
      // Normal CI mixes short and full games. Explicit sweeps always use
      // the six-round setting, including automatic early endings.
      const rounds=process.env.SIM_SETS||[1,2,5,9,10].includes(size)?6:3;
      await play(createRooms,size,pass,summary,rounds);
    }
  }
  assert.equal(summary.jobs.size,14);
  for(const n of [summary.botTurns,summary.draws,summary.rations,summary.items,summary.rolls,summary.full])assert.ok(n>0);
  t.diagnostic(JSON.stringify({games:10*sets,...summary,jobs:summary.jobs.size}));
});
