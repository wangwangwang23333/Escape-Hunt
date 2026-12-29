'use strict';

const { randomInt } = require('node:crypto');
const { athletes, pools, roster, awards, compare, validSportRules } = require('../public/sport-rules.js');
const { deal, validTwists } = require('./sport-twists.cjs');
const { motion } = require('./sport-moves.cjs');
const { turn } = require('./sport-turn.cjs');
const { capture, emit, validEvents } = require('./sport-events.cjs');
const { trackFor, cellsFor, makeLayouts, validLayouts } = require('./sport-tracks.cjs');

function check(ok, message, status = 409) {
  if (!ok) throw Object.assign(new Error(message), {status});
}
const name = r => athletes[r.id].name;
const remaining = r => !r.out && !r.rank;
const byId = (g, id) => g.runners.find(r => r.id === id);
const row = (g, seat) => g.rows.find(p => p.seat === seat);
const seats = g => g.rows.map(p => p.seat);
const pending = g => seats(g).filter(s => !g.picks[s]);
const width = g => g.rows.length === 2 ? 2 : 1;
const rotate = (array, i) => array.slice(i).concat(array.slice(0, i));
function log(g, text) {
  g.log.push(text);
  if (g.log.length > 50) g.log.shift();
}
function shuffle(pool) {
  const a = roster(pool);
  for (let i=a.length-1; i>0; i--) {
    const j=randomInt(i+1);
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}

function validPrefs(prefs) {
  return typeof prefs?.plaza==='boolean' &&
    Object.keys(prefs).every(k=>k==='plaza'||k==='sport') &&
    (!Object.hasOwn(prefs,'sport') || validSportRules(prefs.sport));
}

function start(room, {rounds=4,pool='all',layout='classic',circuit='base',autoNext=true}) {
  check(room.phase === 'lobby', '请先回到大厅');
  const players = [...room.players.values()].sort((a,b) => a.seat-b.seat);
  check(players.length >= 2 && players.length <= 6, '需要 2 至 6 位玩家');
  check(validSportRules({rounds,pool,layout,circuit,autoNext}), '请检查比赛设置', 400);
  const rows = players.map(({seat}) => ({seat, gold:0, silver:0, stars:0, total:0}));
  const order = rows.map(p=>p.seat), snake = order.concat(order.slice().reverse());
  const draft = [...snake,...snake];
  if (order.length === 2) draft.push(...draft);
  const deck = shuffle(pool);
  return {
    pool, rounds, round:1, stage:'draft', autoNext, circuit, track:trackFor(1,rounds,circuit), rows, draft, deck,
    layout, ...(layout==='random' ? {layouts:makeLayouts(rounds,circuit)} : {}),
    twistDeck:deal(rounds,circuit),
    market:deck.splice(0, order.length===2 ? 8 : draft.length),
    teams:Object.fromEntries(order.map(seat => [seat,[]])), picks:{}, results:[], log:[],
    runners:[], current:null, turn:null, prompt:null, horse:[], replay:[]
  };
}
function openPicks(g, version) {
  g.stage='pick';
  g.picks={};
  g.track=trackFor(g.round,g.rounds,g.circuit);
  delete g.twist;
  g.sprint=false;
  g.runners=[];
  g.current=null;
  g.openedAt=version+1;
  log(g, '第 '+g.round+' 场 · 秘密选择出战选手');
}
function recruit(g, id, version) {
  check(g.market.includes(id),'请从当前候选中挑选一位',400);
  const seat = g.draft.shift();
  g.teams[seat].push(id);
  g.market.splice(g.market.indexOf(id),1);
  log(g, seat+' 号已选 '+g.teams[seat].length+' 位');
  if (!g.draft.length) openPicks(g,version);
  else if (!g.market.length) g.market=g.deck.splice(0,8);
}

// Race order is independent of the player's current roster. A control swap
// changes the owner of a lane, not its turn in the rotation.
function lineUp(g) {
  const order=seats(g);
  const previous=g.results.at(-1);
  const first=previous ? g.rows.slice().sort((a,b)=>a.total-b.total ||
    previous.order.indexOf(b.seat)-previous.order.indexOf(a.seat))[0].seat : order[randomInt(order.length)];
  const lanes=rotate(order,order.indexOf(first));
  const add=(seat,id,abilities=[id])=>{
    g.runners.push({id,seat,pos:0,rank:0,tripped:false,out:false,abilities});
  };
  for(let k=0;k<width(g);k++) for (const seat of lanes) {
    const id=g.picks[seat][k], team=g.teams[seat];
    team.splice(team.indexOf(id),1);
    add(seat,id);
  }
  // An egg or twin can inherit Re-Runner. Keep the original standee, not
  // another copy of card 61, and don't repeat its pre-race selection.
  for(const {seat,id} of g.replay) add(seat,id,[61]);
  g.picks={};
  g.stage='race';
  g.current=g.runners[0].id;
  g.prep=g.runners.map(r=>r.id);
  g.hog=null;
  g.intercepted=false;
  g.turnCount=0;
  g.lastDie=null;
  g.best=0;
  g.stalled=0;
  g.sprint=false;
  log(g, '第 '+g.round+' 场亮牌！'+first+' 号的'+name(g.runners[0])+'先行动');
}

function podium(g) {
  if (g.stage!=='race') return;
  const ranked=g.runners.filter(r=>r.rank).sort((a,b)=>a.rank-b.rank);
  if(ranked[0]?.sweep) ranked.push({...ranked[0],rank:2});
  const order=g.runners.slice().sort((a,b)=>(a.rank||3)-(b.rank||3) || Number(a.out)-Number(b.out) || b.pos-a.pos);
  const medals=awards(g.round,g.rounds);
  for (const r of ranked) {
    const p=row(g,r.seat);
    if (r.rank===1) p.gold++; else p.silver++;
    p.total+=medals[r.rank-1];
    log(g, name(r)+(r.rank===1?' 拿到金奖':' 拿到银奖')+'，'+r.seat+' 号 +'+medals[r.rank-1]+' 分');
  }
  g.horse=[];
  g.replay=[];
  for (const r of g.runners) {
    // Understudy and Mush receive no post-race rewards for copied powers.
    const after=id=>!r.copied && r.abilities.includes(id) && !r.drawn?.includes(id);
    if (r.id===61||after(61)) g.replay.push({seat:r.seat,id:r.id});
    if (after(86) && !r.rank) g.horse.push(r.seat);
    if (r.out||r.rank) continue;
    if ((after(43)&&r.pos<=15) ||
        (after(80)&&g.runners.every(p=>p.out||p.pos>=r.pos))) {
      stars(g,r,3);
      log(g,name(r)+' 在本场结束时获得 3 枚铜星');
    }
  }
  g.results.push({
    ...(g.twist ? {twist:g.twist} : {}),
    order:[...new Set(order.map(r=>r.seat))],
    medals:ranked.map(r=>({id:r.id,seat:r.seat,rank:r.rank})),
    champion:ranked[0]?.abilities.slice()||[],
    totals:g.rows.map(({seat,total})=>({seat,total}))
  });
  g.prompt=g.current=g.turn=null;
  g.stage=g.round===g.rounds?'final':'podium';
}
function stars(g,r,n) {
  const p=row(g,r.seat);
  const change=Math.max(n,-p.stars,-p.total);
  p.stars+=change;
  p.total+=change;
  if(change) emit(g,'stars',r,{pos:r.pos,amount:change});
}

// Each call uses the latest positions and owners. Copy Cat reads the actual
// leader's abilities without following another chain of copies.
function context(g) {
  const live=()=>rotate(g.runners,Math.max(0,g.runners.findIndex(r=>r.id===g.current))).filter(remaining);
  function powers(r) {
    if (!r.abilities.includes(8)) return r.abilities;
    const lead=live().filter(p=>p!==r).sort((a,b)=>b.pos-a.pos)[0];
    return lead && lead.pos>=r.pos ? [...r.abilities,...lead.abilities] : r.abilities;
  }
  const has=(r,id)=>remaining(r) && powers(r).includes(id) &&
    !g.runners.some(p=>remaining(p)&&p.pos<r.pos&&powers(p).includes(57));
  let reacting=false;
  function skill(r,id,text) {
    if (g.stage!=='race') return;
    // The animation needs the effect, never the ability ID, prediction or
    // either private number selected before the Cheatah's reveal.
    emit(g,'skill',r,{text:id===39?'猜点结束':text});
    log(g,name(r)+' · '+text);
    if (reacting || id===30) return;
    reacting=true;
    try {
      for (const other of live()) if (other!==r && has(other,30)) {
        if (g.stage==='race') emit(g,'skill',other,{text:'蹭到'+name(r)+'的技能，前进 1 格'});
        api.move(other,1);
      }
    } finally { reacting=false; }
  }
  function die(r) {
    const stunner=live().find(p=>p!==r && has(p,68) && Math.abs(r.pos-p.pos)<=1);
    if (stunner) {
      g.lastDie={id:r.id,value:1};
      emit(g,'roll',r,{value:1});
      skill(stunner,68,'离得太近，'+name(r)+'这次只能掷出 1 点');
      return 1;
    }
    let value=randomInt(1,7);
    emit(g,'roll',r,{value});
    for (let i=0;value===6 && i<20 && g.stage==='race';i++) {
      const veto=live().find(p=>has(p,59));
      if (!veto) break;
      skill(veto,59,'6 点不算！'+name(r)+'重掷，自己前进 1 格');
      api.move(veto,1);
      for (const p of live()) if(p!==r && has(p,9)) {
        skill(p,9,name(r)+'重掷，自己前进 1 格');
        api.move(p,1);
      }
      value=randomInt(1,7);
      if (g.stage==='race' && remaining(r)) emit(g,'roll',r,{value});
    }
    g.lastDie={id:r.id,value};
    return value;
  }
  function eliminate(r) {
    if (!remaining(r)||g.stage!=='race') return;
    r.out=true;
    emit(g,'out',r,{pos:r.pos});
    log(g,name(r)+' 本场出局');
    if (!live().length) podium(g);
  }
  function finish(r) {
    if (!remaining(r)||g.stage!=='race') return;
    const first=!g.runners.some(p=>p.rank===1);
    const thief=first&&!g.sprint&&!g.intercepted&&live().find(p=>p!==r&&has(p,42));
    if (thief) {
      g.intercepted=true;
      thief.abilities=r.abilities.slice();
      eliminate(r);
      skill(thief,42,'截胡！'+name(r)+'出局，自己接手对方的能力');
      return;
    }
    const coaches=first&&!g.sprint ? live().filter(p=>has(p,66) && p!==r && following(g,p)===r) : [];
    const prophet=first&&!g.sprint && live().find(p=>p.prediction===r.id&&has(p,25));
    r.rank=first?1:2;
    emit(g,'finish',r,{pos:r.pos,rank:r.rank});
    log(g,name(r)+(first?' 率先冲线！':' 第二个冲线！'));
    for(const coach of coaches) stars(g,coach,3);
    if(prophet) {
      // The self-prediction exception awards both prizes to the same runner.
      if (prophet===r) {
        r.sweep=true;
      } else prophet.rank=2;
      emit(g,'finish',prophet,{pos:prophet.pos,rank:2});
      log(g,name(prophet)+(prophet===r?' 押中自己，包揽金银双奖！':' 猜中冠军，直接拿下银奖！'));
    }
    if(!first||prophet||!live().length) podium(g);
  }
  function endTurn(nextId) {
    if (g.stage!=='race') return;
    const runner=byId(g,g.current);
    const next=byId(g,nextId);
    const target=next&&remaining(next)?next:following(g,runner);
    if (!target) return podium(g);
    g.current=target.id;
    g.turn=null;
    g.prompt=null;
    g.turnCount++;
    // A permanent die lock or a cycle of forced turns can make a legal
    // finish impossible. Preserve the current order, positions and awards.
    const best=g.runners.reduce((total,p)=>total+p.pos,0);
    if(best>g.best){g.best=best;g.stalled=0}
    else g.stalled++;
    if(!g.sprint && (g.stalled>=Math.max(30,g.runners.length*10)||g.turnCount>=300)){
      g.sprint=true;
      log(g,'比赛僵持，进入冲线加赛！从原位轮流掷骰前进，途中只看骰点。');
    }
  }
  const api={live,has,name,log:text=>log(g,text),skill,die,finish,eliminate,endTurn,
    stars:(r,n)=>stars(g,r,n),score:r=>row(g,r.seat).total,
    transfer:(r,p)=>{
      const payer=row(g,r.seat);
      if (payer.total<1) return false;
      payer.total--;
      row(g,p.seat).total++;
      return true;
    },
    cancel:r=>{if(g.stage==='race'){stars(g,r,3);log(g,name(r)+' 取消本场，获得 3 枚铜星');podium(g)}},
    draw:r=>{
      const id=g.deck.pop();
      if(id) {
        (r.drawn??=[]).push(id);
        r.abilities.push(id);
        log(g,name(r)+' 获得'+athletes[id].name+'的本领');
      }
      return id;
    }
  };
  Object.assign(api,motion(g,api));
  return api;
}
function following(g,r) {
  return rotate(g.runners,g.runners.indexOf(r)+1).find(remaining);
}

// Keep private pre-race decisions in the server snapshot. Only the owner
// receives the options, even if another player owns a copy ability.
function prepare(g,choice) {
  while(g.prep.length) {
    const r=byId(g,g.prep[0]);
    if(!r.prepared) r.prepared=[];
    const ability=r.abilities.find(id=>[11,36,63,72].includes(id)&&!r.prepared.includes(id));
    if(!ability) {g.prep.shift();continue}
    const replace=id=>{r.abilities=r.abilities.filter(n=>n!==ability);if(id&&!r.abilities.includes(id))r.abilities.push(id)};
    let list,title;
    if(ability===11) {
      r.eggs??=g.deck.splice(0,3);
      list=r.eggs;
      title='神秘蛋 · 暗选一名选手，继承其能力';
    } else if(ability===36) {
      list=[...new Set(g.results.flatMap(p=>p.champion))].filter(n=>n!==36);
      if(!list.length) {
        replace(g.deck.pop());
        r.prepared.push(ability);
        continue;
      }
      title='双胞胎 · 想复制哪位往届冠军的能力？';
    } else {
      list=g.runners.filter(p=>p!==r && (ability===72 || p.seat!==r.seat)).map(p=>p.id);
      title=ability===63?'灵魂伴侣 · 选定对手，回合开始时相距不超过 5 格就瞬移过去':'替补 · 想复制哪位选手的能力？';
    }
    if(list.length && choice==null) {
      g.prompt={runner:r.id,title,secret:true,
        options:list.map(id=>({value:String(id),label:athletes[id].name,hint:athletes[id].summary})),
        auto:String(list[0])};
      return;
    }
    const id=Number(choice);
    if(ability===63) r.partner=id;
    else {
      replace(id);
      if(ability===72) r.copied=true;
    }
    r.prepared.push(ability);
    delete r.eggs;
    choice=null;
  }
  delete g.prep;
  for(const r of g.runners) {
    if(r.abilities.includes(56)) {
      emit(g,'warp',r,{from:r.pos,to:10});
      r.pos=10;
    }
    if(r.abilities.includes(44)) {
      g.hog=r.id;
      emit(g,'skill',r,{text:'骑上野猪！骑乘时主移动 +2 格'});
    }
    if(r.abilities.includes(31)) stars(g,r,4);
  }
}

function drive(g, choice) {
  const api=context(g);
  g.prompt=null;
  if(g.prep) {
    prepare(g,choice);
    if(g.prompt) return;
    choice=null;
  }
  while(g.stage==='race' && !g.prompt) {
    if(!api.live().length) {podium(g);break}
    if(!g.turn&&!remaining(byId(g,g.current))) {api.endTurn();choice=null;continue}
    if(g.sprint){
      const racer=byId(g,g.current);
      if(!choice){
        g.prompt={runner:racer.id,title:'冲线加赛 · '+name(racer)+'还差 '+(30-racer.pos)+' 格到终点',options:[{value:'roll',label:'掷骰前进'}],auto:'roll'};
        return;
      }
      const n=randomInt(1,7);
      g.lastDie={id:racer.id,value:n};
      emit(g,'roll',racer,{value:n});
      const from=racer.pos;
      racer.pos=Math.min(30,racer.pos+n);
      emit(g,'move',racer,{from,to:racer.pos});
      log(g,name(racer)+' 加赛掷出 '+n+' 点，抵达第 '+racer.pos+' 格');
      if(racer.pos===30)api.finish(racer);
      api.endTurn();
      choice=null;
      continue;
    }
    const count=g.turnCount;
    turn(g,api,choice);
    choice=null;
    if (g.stage!=='race') {
      g.prompt=g.turn=g.current=null;
      break;
    }
    if (!g.prompt && g.turnCount===count) throw Error('未能完成本次行动');
  }
}
function actor(g) {
  if(g.stage==='draft') return g.draft[0];
  if(g.stage==='race') return byId(g,g.prompt.runner).seat;
  return null;
}
function pick(g,seat,ids) {
  check(!g.picks[seat],'已经锁定本场阵容');
  check(Array.isArray(ids) && ids.length===width(g) && new Set(ids).size===ids.length &&
    ids.every(id=>g.teams[seat].includes(id)), '请选择自己的未出战选手',400);
  g.picks[seat]=ids.slice();
  if(!pending(g).length) {
    lineUp(g);
    drive(g,null);
  }
}
function act(room, me, data) {
  const host=me==='host', auto=data.op==='auto';
  if(auto||['next','start'].includes(data.op)) check(host,'仅房主可以操作',403);
  if(data.op==='start') {
    const g=start(room,data);
    capture(g,room.version+1,1);
    room.game.sport=g;
    room.phase='sports';
    room.round=1;
    room.rounds=g.rounds;
    return;
  }
  check(room.phase==='sports','比赛未开始或已结束');
  const g=room.game.sport;
  capture(g,room.version+1,auto?data.speed:1,()=>apply(g,room,me,data,auto));
  room.round=g.round;
  if(g.stage==='final') room.phase='ended';
}
function apply(g,room,me,data,auto) {
  const seat=auto?(data.seat??(g.stage==='pick'?pending(g)[0]:actor(g))):room.players.get(me)?.seat;
  if(data.op==='next') {
    check(g.stage==='podium','请先完成本场比赛');
    g.round++;
    openPicks(g,room.version);
  } else {
    check(seat && row(g,seat) && (g.stage==='pick'||actor(g)===seat), '当前无需你行动',403);
    if(g.stage==='draft'&&(auto||data.op==='draft')) {
      recruit(g,auto?g.market[randomInt(g.market.length)]:data.id,room.version);
    } else if(g.stage==='pick'&&(auto||data.op==='pick')) {
      pick(g,seat,auto?g.teams[seat].slice(0,width(g)):data.ids);
    } else if(g.stage==='race'&&(auto||data.op==='choose')) {
      const value=auto?(g.prompt.auto??g.prompt.options[0].value):data.value;
      check(g.prompt.options.some(o=>o.value===value),'请从本次行动中选择',400);
      drive(g,value);
    } else check(false,'当前阶段不能这样操作');
  }
}

function project(room,me) {
  const g=room.game.sport, seat=room.players.get(me)?.seat;
  const current=actor(g);
  const rows=g.rows.slice().sort(compare).map((p,i,a)=>({...p,place:a.findIndex(other=>!compare(other,p))+1,
    count:g.teams[p.seat].length}));
  const results=g.results.map(({medals,totals,twist})=>({medals,totals,...(twist ? {twist} : {})}));
  const view={stage:g.stage,autoNext:g.autoNext??true,track:g.track,pool:g.pool,current,rows,results,log:g.log,
    circuit:g.circuit??'base',twist:g.twist??null,
    layout:g.layout??'classic',cells:{...cellsFor(g)},
    events:g.events??[],eventVersion:g.eventVersion??0,eventSpeed:g.eventSpeed??1,
    market:g.market,upcoming:g.draft.slice(0,8), ready:seats(g).filter(s=>g.picks[s]),
    active:g.current,responding:g.prompt?.runner??null,hog:g.hog??null,sprint:!!g.sprint,lastDie:g.stage==='race'?g.lastDie:null,
    runners:g.runners.map(({id,seat,pos,rank,out,tripped,wolf})=>({id,seat,pos,rank,out,tripped,wolf:!!wolf}))};
  if(seat) {
    view.self={team:g.teams[seat],picked:g.picks[seat]||[],
      powers:g.runners.filter(r=>r.seat===seat).map(r=>({id:r.id,abilities:r.abilities}))};
    if(g.prompt&&current===seat) view.self.prompt=g.prompt;
  }
  return view;
}

function valid(state,players) {
  const g=state.game.sport;
  if(!g || (Object.hasOwn(g,'autoNext') && typeof g.autoNext!=='boolean') || !['draft','pick','race','podium','final'].includes(g.stage) ||
      (g.stage==='final')!==(state.phase==='ended') || !Object.hasOwn(pools,g.pool) ||
      ![2,4].includes(g.rounds)||state.rounds!==g.rounds || state.round!==g.round ||
      !Number.isInteger(g.round)||g.round<1||g.round>g.rounds ||
      g.track!==trackFor(g.round,g.rounds,g.circuit) || !validLayouts(g)) return false;
  const seatsSet=new Set([...players.values()].map(p=>p.seat));
  const all=new Set(roster(g.pool));
  const ids=a=>Array.isArray(a)&&a.every(n=>all.has(n));
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  if(!Array.isArray(g.replay)||!g.replay.every(r=>all.has(r.id)&&seatsSet.has(r.seat))||
     new Set(g.replay.map(r=>r.id)).size!==g.replay.length) return false;
  if(g.lastDie!=null&&(!all.has(g.lastDie.id)||!count(g.lastDie.value)||g.lastDie.value<1||g.lastDie.value>6))return false;
  if(!Array.isArray(g.rows)||g.rows.length!==players.size||seatsSet.size!==players.size||
    !g.rows.every(p=>seatsSet.has(p.seat)&&[p.total,p.stars,p.gold,p.silver].every(count))||
    new Set(seats(g)).size!==players.size||!g.teams||!g.picks||
    !Array.isArray(g.draft)||!g.draft.every(s=>seatsSet.has(s))||!ids(g.deck)||!ids(g.market)||
    !Array.isArray(g.log)||!g.log.every(s=>typeof s==='string')||
    !Array.isArray(g.results)||g.results.length!==g.round-Number(!['podium','final'].includes(g.stage))||
    !g.results.every(r=>Array.isArray(r.order)&&r.order.length===players.size&&
      new Set(r.order).size===players.size&&r.order.every(s=>seatsSet.has(s))&&ids(r.champion)&&
      Array.isArray(r.medals)&&r.medals.length<=2&&r.medals.every((m,i)=>m.rank===i+1&&all.has(m.id)&&seatsSet.has(m.seat))&&
      Array.isArray(r.totals)&&r.totals.length===players.size&&r.totals.every(p=>seatsSet.has(p.seat)&&count(p.total)))||
    !Array.isArray(g.runners)||!g.runners.every(r=>all.has(r.id)&&seatsSet.has(r.seat)&&ids(r.abilities)&&
      (!r.drawn||ids(r.drawn))&&
      count(r.pos)&&r.pos<=30&&[0,1,2].includes(r.rank)&&typeof r.tripped==='boolean'&&typeof r.out==='boolean'))return false;
  if(!validTwists(g,all)||!validEvents(g)) return false;
  const inventory=[...g.deck,...g.market,...Object.values(g.teams).flat(),...g.runners.map(r=>r.id)];
  if(new Set(inventory).size!==inventory.length||!seats(g).every(s=>ids(g.teams[s]))||
      !Object.entries(g.picks).every(([s,a])=>seatsSet.has(+s)&&ids(a)&&a.length===width(g)&&
        new Set(a).size===a.length&&a.every(id=>g.teams[s].includes(id))))return false;
  if(g.stage==='draft') return !!g.market.length&&!!g.draft.length&&!g.runners.length&&!g.prompt;
  if(g.draft.length||g.market.length) return false;
  if(g.stage==='pick') return !g.prompt&&count(g.openedAt)&&!!pending(g).length&&!g.runners.length;
  if(!g.runners.length) return false;
  if(g.stage!=='race') return !g.prompt;
  return !!byId(g,g.current)&&!!g.prompt&&!!byId(g,g.prompt.runner)&&
    typeof g.prompt.title==='string'&&Array.isArray(g.prompt.options)&&
    g.prompt.options.some(o=>o.value===g.prompt.auto)&&g.prompt.options.every(o=>typeof o.value==='string'&&typeof o.label==='string');
}

module.exports={act,project,valid,validPrefs};
