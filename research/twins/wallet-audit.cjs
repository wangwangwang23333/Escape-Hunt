// node wallet-audit.cjs 1000 8160001 > evidence/wallet.json
// No saves or engine changes. Add mode names after the seed to restrict the 10-seat tests.
'use strict';
const assert = require('node:assert/strict');
const T = require('./core.js');
const N = Number(process.argv[2] || 1000), offset = Number(process.argv[3] || 8160001);
assert(Number.isSafeInteger(N) && N > 1 && Number.isSafeInteger(offset));
const round = x => +x.toFixed(4);
const pct = (x,n) => n ? round(100*x/n) : null;
const rewards = {bounty:3, delivery:2, bridge:2};
const prices = {rush:2, boat:3, order:4};
const strategies = {
  noWallet:'All seats, no bridge funding, shopping or cash.',
  noBounty:'All seats, remove current and forecast bounty targets before every round. Keep all other prices and rewards.',
  ignoreBounty:'Only seat 1 plans without seeing bounties. Accidental awards count as usual.',
  chase:'Before earning the bounty, divert to the nearest reachable bounty room when safe. No other spending or scouting on forced moves.',
  courier:'Before the delivery reward, seek a reachable post office in R1–4, then a safe landing on the other tower by R5. No other spending or scouting on forced moves.',
  penny:'Bid exactly one coin on a bridge the normal planner supports, to try to earn the two-coin sponsor reward.',
  free:'Abstain from all bridge funding. Inspections and services are unchanged.',
  save:'Retain at least three coins if possible until R5, with no services or scouting through R4.',
  allIn:'In R2 and R4 bid the entire balance when the planner suggests a useful level. No paid inspection or service in bidding rounds.',
  rush:'Always request priority on an eligible planned landing if affordable, ahead of other services and bridge bids.',
  order:'Order a market item at the first affordable opportunity on the planned route. Prefer cloak, flask, whistle, rope in that order, even if replacing an item.'
};
const requested = process.argv.slice(4);
const modes = requested.length ? requested : Object.keys(strategies);
for (const mode of modes) assert(Object.hasOwn(strategies, mode), 'Unknown strategy '+mode);
const hide = day => day && {...day,bounties:[]};
const blind = g => ({...g,now:hide(g.now),next:hide(g.next)});
const noScout = g => ({...g,cfg:{...g.cfg,scout:false}});
const bucket = service => service?.split(':')[0];
function divert(g,p,mode) {
  const target = p.parcel;
  const bounty = mode==='chase';
  if (g.round>5 || (bounty ? p.earned.bounty : p.earned.delivery || (!target && g.round>4))) return;
  const row = T.graph(g.now.bridges)[p.loc];
  const options = T.ids.filter(k => {
    if (k===p.loc || row[k].length>(p.boost?10:p.speed)+(p.item==='rope'&&p.loc[0]!==k[0]?3:0)) return false;
    const kind = g.board[k]?.kind;
    if (g.gas.includes(k.slice(0,2)) && !p.revived && !p.maskUntil && kind!=='shelter') return false;
    return bounty ? g.now.bounties.includes(k) : target ? k[0]===target : kind==='parcel';
  });
  if (!options.length) return;
  const to = options.sort((a,b)=>row[a].length-row[b].length)[0];
  return {to,...T.equip(T.knowledge(g),p,to)};
}
function choose(g,p,mode) {
  if (p.shadow) return T.botMove(g,p);
  if (mode==='ignoreBounty') return T.botMove(blind(g),p);
  if (mode==='chase' || mode==='courier') {
    const m = divert(g,p,mode);
    if (m) return m;
  }
  const all = mode==='allIn' && [2,4].includes(g.round);
  const save = mode==='save' && g.round<=4;
  const m = T.botMove(all||save ? noScout(g) : g,p);
  if (all || save) {
    assert(!m.inspect);
    m.service='';
    m.bid=!m.level?0:all?p.cash:Math.min(m.bid||0,Math.max(0,p.cash-3));
  }
  if (mode==='penny' && m.bid) m.bid=1;
  if (mode==='free') m.bid=0;
  if ((mode==='rush' || mode==='order') && p.cash>=prices[mode]) {
    const balance=p.cash-(m.inspect?3:0);
    const offers=T.services(T.view(g),m.to);
    const ids=mode==='rush'?['rush']:['order:cloak','order:flask','order:whistle','order:rope'];
    const pick=ids.map(id=>offers.find(x=>x.id===id && x.price<=balance)).find(Boolean);
    if (pick) {
      m.service=pick.id;
      m.bid=Math.min(m.bid||0,balance-pick.price);
    }
  }
  if (!m.bid) delete m.level;
  return m;
}
function startSeat(p) {
  return {start:p.cash,spend:0,income:0,bids:0,paid:0,pledged:0,bridgeSpend:0,scout:0,rush:0,boat:0,order:0,services:0};
}
function play(n,seed,mode,counts) {
  const auction=mode!=='noWallet', economy=auction && mode!=='legacy';
  const cfg={freeBuild:false,oneCoin:false,n,seed,human:false,mask:true,engineer:false,auction,scout:true,economy};
  const g=T.create(cfg);
  const add=(k,x=1)=>counts[k]=(counts[k]||0)+x;
  const seats=g.people.map(startSeat);
  const compare=mode==='current', individual=mode!=='current'&&mode!=='legacy'&&mode!=='noWallet'&&mode!=='noBounty';
  assert.equal(seats[0].start,economy?6:auction?10:0);
  let leaders=[],low=[];
  while(!g.ended) {
    const r=g.round;
    if (mode==='noBounty') {g.now=hide(g.now);g.next=hide(g.next);}
    const predictions = [];
    if (compare && r<=5) {
      const counterfactual=blind(g);
      const data=T.knowledge(counterfactual);
      for (const p of g.people) if(!p.shadow) {
        predictions[p.id]=T.botMove(counterfactual,p,data).to;
        add('choices');
      }
    }
    const move=individual ? choose(g,g.people[0],mode) : undefined;
    T.step(g,move);
    const turn=g.log.at(-1), levels={};
    const crossings=turn.turns.filter(t=>!t.wasShadow && turn.now.extra && t.path.some((k,j)=>
      k[0]!== (t.path[j-1]||t.from)[0] && Number(k[1])===turn.now.extra));
    if (turn.now.extra) {add('bridges');if (crossings.length) add('bridgesUsed');}
    for(const t of turn.turns) {
      const i=t.id-1,p=g.people[i],a=seats[i],s=t.stats;
      if (predictions[t.id] && predictions[t.id]!==t.loc) {
        add('changed'); if (turn.now.bounties.includes(t.loc)) add('changedToBounty');
      }
      if (s.bid) {a.bids++;a.pledged+=s.bid;levels[s.level]=(levels[s.level]||0)+s.bid;}
      if (s.paid) {a.paid++;a.bridgeSpend+=s.paid;}
      if (s.inspected) a.scout++;
      if (s.service) {
        const key=bucket(s.service);
        assert.equal(s.cost,prices[key]);
        a[key]++;a.services++;
        if (key==='order') add(s.service);
      }
      const cost=(s.paid||0)+(s.inspected?3:0)+(s.cost||0);
      assert((s.bid||0)+(s.inspected?3:0)+(s.cost||0)<=a.start+a.income-a.spend);
      a.spend+=cost;a.income+=s.income||0;
      assert.equal(p.cash,a.start+a.income-a.spend,'ledger '+[n,seed,mode,r,t.id].join('/'));
      assert(p.cash>=0 && Number.isInteger(p.cash));
      if (economy) {
        assert.equal(a.income,Object.entries(rewards).reduce((v,[k,x])=>v+(p.earned[k]?x:0),0));
        assert.equal(a.order,Number(!!p.ordered));
      }
      if (!t.wasShadow) {add('moves');if(s.fight)add('fights');}
    }
    if (auction && (r===2 || r===4)) {
      const amounts=Object.values(levels).sort((a,b)=>b-a);
      add('auctions');if (amounts.length) add('sold');
      if (amounts.length>1 && amounts[0]===amounts[1]) add('ties');
    }
    if (r===2) {
      const hp=g.people.map(x=>x.hp);
      leaders=g.people.filter(x=>x.hp===Math.max(...hp)).map(x=>x.id);
      low=g.people.filter(x=>x.hp<=5 && !x.shadow).map(x=>x.id);
    }
  }
  if (compare && seed-offset<3) assert.deepEqual(T.replay(cfg,g.decisions).log,g.log);
  const first=g.ranks.filter(p=>p.rank===1);
  const share=id=>Number(first.some(x=>x.id===id))/first.length;
  for (const [i,p] of g.people.entries()) {
    const a=seats[i];
    for (const target of i?['all']:['all','first']) {
      for(const [name,x] of Object.entries(a)) add(target+name,x);
      for(const key of Object.keys(rewards)) if(p.earned?.[key]) add(target+key+'Earned');
      for(const key of ['spend','income','bids','paid','services']) if(a[key]) add(target+key+'Users');
      add(target+'hp',p.hp);add(target+'cash',p.cash);add(target+'shadow',+p.shadow);
      if (a.spend && a.income) add(target+'both');
    }
    add('speed'+p.base+'Seats');add('speed'+p.base+'Wins',share(p.id));
    if (low.includes(p.id)) {add('lowSeats');add('lowWins',share(p.id));}
  }
  add('leaders',leaders.length);
  return {seat1:share(1),leader:leaders.reduce((x,id)=>x+share(id),0),hp:g.people[0].hp};
}
function difference(rows,ref,key) {
  const d=rows.map((r,i)=>r[key]-ref[i][key]);
  const mean=d.reduce((x,y)=>x+y,0)/N;
  const e=1.96*Math.sqrt(d.reduce((v,x)=>v+(x-mean)**2,0)/(N*(N-1)));
  const scale=key==='hp'?1:100;
  return {delta:round(mean*scale),paired95:[round((mean-e)*scale),round((mean+e)*scale)]};
}
function report(n,mode,rows,c) {
  function group(s,total) {
    const value=k=>c[s+k]||0;
    const per=k=>round(value(k)/total);
    const rate=k=>pct(value(k),total);
    return {
      seats:total,meanHP:per('hp'),shadowPct:rate('shadow'),meanStart:per('start'),meanIncome:per('income'),
      meanSpend:per('spend'),meanBalance:per('cash'),earnedPct:rate('incomeUsers'),spentPct:rate('spendUsers'),bothPct:rate('both'),
      earned:Object.fromEntries(Object.keys(rewards).map(k=>[k,value(k+'Earned')])),
      purchases:Object.fromEntries(['paid','scout','rush','boat','order'].map(k=>[k,value(k)])),
      serviceUsersPct:rate('servicesUsers'),bidderPct:rate('bidsUsers'),payerPct:rate('paidUsers'),
      bidsPerSeat:per('bids'),meanPledge:per('pledged'),bridgeSpendPerSeat:per('bridgeSpend')
    };
  }
  const win=k=>pct(rows.reduce((x,r)=>x+r[k],0),N);
  return {
    mode,n,all:group('all',n*N),seat1:{...group('first',N),winPct:win('seat1')},
    speedWinPct:Object.fromEntries([3,4,5].map(s=>[s,pct(c['speed'+s+'Wins'],c['speed'+s+'Seats'])])),
    leaderWinPct:win('leader'),meanLeaders:round((c.leaders||0)/N),lowSeats:c.lowSeats||0,lowWinPct:pct(c.lowWins||0,c.lowSeats),
    combatPct:pct(c.fights||0,c.moves),bridge:{auctions:c.auctions||0,sold:c.sold||0,tiePct:pct(c.ties||0,c.sold),
      meanBids:c.auctions?round((c.allbids||0)/c.auctions):null,opened:c.bridges||0,usedPct:pct(c.bridgesUsed||0,c.bridges)},
    orders:Object.fromEntries(Object.keys(T.items).map(k=>[k,c['order:'+k]||0])),
    ...(c.choices?{bounty:{choices:c.choices,changed:c.changed||0,changedPct:pct(c.changed||0,c.choices),changedToBounty:c.changedToBounty||0}}:{})
  };
}
const result={};
for (const n of [6,10,14]) {
  const refs={};
  const group=result[n]={};
  for (const mode of ['legacy','current',...(n===10?modes:[])]) {
    const counts={},rows=[];
    for(let i=0;i<N;i++) rows.push(play(n,offset+i,mode,counts));
    const stats=group[mode]=report(n,mode,rows,counts);
    if (mode==='current' || mode==='legacy') refs[mode]=rows;
    if (mode!=='legacy') {
      const ref=mode==='current'?'legacy':'current';
      stats['vs'+(ref==='legacy'?'Legacy':'Current')]=Object.fromEntries(
        ['seat1','leader','hp'].map(k=>[k,difference(rows,refs[ref],k)]));
    }
  }
}
console.log(JSON.stringify({N,offset,protocol:[
  'Matched seeds, humans and engineer off, masks and scouting on. Legacy starts at 10 with funding and inspections. Current starts at 6 with bounties and services. Unless specified only seat 1 adopts the test strategy.',
  'First-place ties share one win. Leader group includes ALL seats tied at maximum HP after R2. Low seats are living players at <=5 HP after R2. Group membership may differ across arms. Speed and low-seat percentages are descriptive per seat.',
  'Current reruns each living R1–5 choice without current/forecast bounties, preserving all prior state and random preference. Changed counts compare final targets, including replanning after inspections. noBounty instead removes these opportunities from the full game.',
  'Earned and purchases count actual awards and charges. paid counts successful bridge payments. Percentage denominators are seats unless otherwise indicated. Bids and pledges include rejected offers. Ledger checked every seat and round.',
  'vsLegacy and vsCurrent are test arm minus named control. Changes in champion share in percentage points, HP in points. Approximate paired 95% intervals, not adjusted for multiple comparisons. Human negotiation is not simulated.'
],strategies,result},null,2));
