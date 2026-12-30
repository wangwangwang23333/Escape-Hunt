// Experimental rules implemented only in this simulation. No writes to the game or its saves.
// node auction-audit.cjs 2000 6220001 > evidence/auction-audit.json
'use strict';
const T=require('./core.js'),assert=require('node:assert/strict');
const N=Number(process.argv[2]||2000),offset=Number(process.argv[3]||6220001);
assert(Number.isSafeInteger(N)&&N>1&&Number.isSafeInteger(offset));
const round=x=>+x.toFixed(4),pct=(a,b)=>b?round(100*a/b):null;
function random(seed){
 let n=seed>>>0;
 return ()=>{n=(n+0x6d2b79f5)>>>0;let v=n;v=Math.imul(v^v>>>15,v|1);v^=v+Math.imul(v^v>>>7,v|61);return ((v^v>>>14)>>>0)/4294967296};
}
function reachable(now,p){
 const row=T.graph(now.bridges)[p.loc],speed=p.boost?10:p.speed;
 return T.ids.filter(k=>k!==p.loc&&row[k].length<=speed+(p.item==='rope'&&p.loc[0]!==k[0]?3:0));
}
// For newly reachable cells draw separate noise, keeping all original cell values identical.
function decide(data,p,seed,ordinary,canPay,cleared){
 const row=reachable(ordinary,p),rng=random(seed),extra=random(seed^0xba2ceaa7);
 const noise={};for(const k of row)noise[k]=rng();
 for(const k of T.ids)if(!(k in noise))noise[k]=extra();
 function choose(d,q){
  const keys=reachable(d.now,q);let i=0;
  const move=T.plan(d,q,()=>noise[keys[i++]]);
  assert.equal(i,keys.length);return move;
 }
 const original=choose({...data,now:ordinary,cleared},p);
 const main=ordinary===data.now?original:choose(data,p);
 let move=main,paid=false;
 // Only purchase when the expanded planner prefers an otherwise inaccessible facility.
 if(canPay&&!p.boost&&!p.shadow&&data.round>=3){
  const longer=choose(data,{...p,speed:p.speed+1,item:p.item==='rope'?'':p.item});
  if(data.board[longer.to]&&!reachable(data.now,p).includes(longer.to)){
   paid=true; move=longer;
  }
 }
 return {move,paid,original,main};
}
const levels=[2,3,4,5,6,7];
function ballot(d,p,move,balance,seed,rule,fine){
 // Commit selection with the destination, before any voting, combat or stock reveal.
 if(p.shadow||balance<=0)return null;
 const at=move.to===d.now.ferry?T.docks[move.to]:move.to,kind=d.board[move.to]?.kind;
 const speed=p.base+(kind==='pilot'?2:kind==='parcel'?1:0);
 const base=T.graph(d.next.bridges)[at],rng=random(seed^0x3be3829);
 let best=-Infinity,lot;
 function consider(id,w){
  const val=w+rng()*.2;
  if(val>best){best=val;lot=id}
 }
 if(rule==='power'){
  for(const k of Object.keys(d.board)){
   if(!d.board[k].powered||d.next.power.includes(k)||k===at||base[k].length>speed)continue;
   if(d.gas.includes(k.slice(0,2))&&d.board[k].kind!=='shelter')continue;
   const kind=d.board[k].kind;
   if(kind==='surgery'&&p.hp>8)continue;
   const w=(kind==='pharmacy'&&p.hp<9||kind==='surgery'&&p.hp<7?2:1)+(d.cleared.includes(k)?1:0);
   consider(k,w);
  }
 }else{
  for(const level of levels){
   if(d.next.bridges.includes(level))continue;
   const more=T.graph([...d.next.bridges,level].sort((a,b)=>a-b))[at];
   let w=0;
   for(const k of Object.keys(d.board)){
    if(base[k].length<=speed||more[k].length>speed||d.gas.includes(k.slice(0,2))||d.cleared.includes(k))continue;
    w+=1+(d.next.power.includes(k)?1:0)+(p.hp<8&&d.board[k].kind==='pharmacy'?1:0);
   }
   if(w)consider(level,w);
  }
 }
 if(!lot)return null;
 const bid=Math.min(balance,fine?Math.max(1,Math.round(2*best+(rng()-.5)*4)):Math.floor(best)+(rng()<.28?1:0));
 return {id:p.id,lot,bid};
}
function sell(bids,rng){
 const top=Math.max(0,...bids.map(x=>x.bid)),tied=bids.filter(x=>x.bid===top);
 return {winner:tied.length?tied[Math.floor(rng()*tied.length)]:null,tie:tied.length>1};
}
function play(seed,mode,settings={}){
 const rule=mode==='power'?'power':'bridge',g=T.create({freeBuild:false,oneCoin:false,seed,human:false,n:10,engineer:false,...settings});
 const pool=['pool','poolEnd','poolAll','poolPass'].includes(mode);
 const fine=pool||['fine','max','pass','bidOnly','pureMax','purePass','endMax'].includes(mode);
 const money=fine?10:3,cost=fine?6:2;
 const wallet=g.people.map(()=>({cash:money,bought:false,earned:false,wins:0})),totals={};
 const inc=(k,n=1)=>totals[k]=(totals[k]||0)+n;
 let previous,leaders=[],firstWinner=0;
 const useAuction=fine||['bridge','power','bonus','high','skip'].includes(mode);

 while(!g.ended){
  const r=g.round;
  const d=T.knowledge(g),ordinary=previous?.ordinary||d.now;
  const moves={},bids=[],paid=[];
  const auction=useAuction&&(r===2||r===4);let changes=0;
  for(const p of g.people){
   const salt=seed*111+r*9191+p.id*377;
   const w=wallet[p.id-1];
   const {move,original,main,paid:buy}=decide(d,p,salt,ordinary,!pool&&!['base','bidOnly','pureMax','purePass','endMax'].includes(mode)&&w.cash>=cost&&!w.bought,previous?.cleared||d.cleared);
   if(!p.shadow&&previous&&original.to!==main.to){
    changes++;inc('newChoices');if(p.id===previous.buyer)inc('winnerChanged');
   }
   if(mode==='base')assert.deepEqual(move,T.plan(d,p,random(salt)));
   if(buy){w.cash-=cost;w.bought=true;paid.push(p);inc('purchase')}
   moves[p.id]=move;
   if(auction&&!p.shadow){
    inc('eligible');if(w.cash>0)inc('financed');
    let bid=ballot(d,p,move,w.cash,salt,rule,fine);
    if(p.id===1&&['skip','pass','purePass'].includes(mode))bid=null;
    if(p.id===1&&['high','max','pureMax'].includes(mode)&&bid)bid.bid=w.cash;
    if((mode==='endMax'||mode==='poolEnd')&&r===4&&bid)bid.bid=w.cash;
    if(mode==='poolAll'&&bid)bid.bid=w.cash;
    if(mode==='poolPass'&&p.id===1)bid=null;
    if(bid){bids.push(bid)}
   }
  }
  if(previous){inc('effects');inc('nobody',+(changes===0));inc('many',+(changes>=2));previous=null}
  let lots=bids;
  if(pool){
   const grouped=new Map();
   for(const {lot,bid} of bids)grouped.set(lot,(grouped.get(lot)||0)+bid);
   lots=Array.from(grouped,([lot,bid])=>({lot,bid}));
  }
  const sale=auction?sell(lots,random(seed*73+r*3217)):null;
  if(auction){
   inc('auctions');inc('bids',bids.length);inc('noBid',+!bids.length);inc('multiple',+(bids.length>1));inc('ties',+sale.tie);
   if(sale.winner){
    const payers=pool?bids.filter(b=>b.lot===sale.winner.lot):[sale.winner];
    inc('soldR'+r);inc('tiesR'+r,+sale.tie);
    // Compare the exact same last-round ballots, grouping by intended level.
    // This count never changes the winning bid, spending or engine state.
    if(r===4&&rule==='bridge'){
     const sums=new Map();
     for(const x of bids)sums.set(x.lot,(sums.get(x.lot)||0)+x.bid);
     const scores=Array.from(sums.values()).sort((a,b)=>b-a);
     inc('sameTotal',+(scores[0]===scores[1]));
     inc('multipleLevels',+(scores.length>1));
    }
    assert.equal(payers.reduce((sum,b)=>sum+b.bid,0),sale.winner.bid);
    for(const {bid,id} of payers){
     const w=wallet[id-1];
     assert(bid>0&&Number.isInteger(bid)&&bid<=w.cash);
     w.cash-=bid;w.wins++;inc('seat1Wins',+(id===1));
     if(r===2&&!pool)firstWinner=id;
    }
    inc('sold');inc('price',sale.winner.bid);
   }
  }
  for(const p of paid)p.speed++;
  T.step(g,null,moves);
  if(r===2){
   const high=Math.max(...g.people.map(p=>p.hp));
   leaders=g.people.filter(p=>p.hp===high).map(p=>p.id);
  }
  if(sale?.winner&&!g.ended){
   const {id,lot}=sale.winner;
   previous={ordinary:g.now,buyer:id,cleared:T.knowledge(g).cleared};
   if(rule==='bridge')g.now={...g.now,bridges:[...g.now.bridges,lot].sort((a,b)=>a-b)};
   else g.now={...g.now,power:[...g.now.power,lot]};
  }
  for(const t of g.log.at(-1).turns){
   if(t.wasShadow)continue;
   inc('actions');inc('fights',+!!t.stats.fight);

   const w=wallet[t.id-1];
   if(mode==='bonus'&&t.stats.delivery&&!w.earned&&!t.shadow){w.cash++;w.earned=true;inc('earn')}
  }
 }
 const first=g.ranks.filter(p=>p.rank===1);
 const share=id=>+first.some(p=>p.id===id)/first.length;
 if(mode==='base'&&seed<offset+5){
  const check=T.create({freeBuild:false,oneCoin:false,seed,human:false,n:10,engineer:false,...settings});
  while(!check.ended)T.step(check);assert.deepEqual(check.log,g.log);
 }
 inc('leaderVictory',leaders.reduce((n,id)=>n+share(id),0));
 inc('firstBuyerWin',share(firstWinner));inc('hadBuyer',+!!firstWinner);
 inc('seat1Share',share(1));
 inc('repeatBuyer',+wallet.some(x=>x.wins===2));
 for(const p of g.people){
  const w=wallet[p.id-1];assert(w.cash>=0&&w.cash<=money+1);
  inc('seats');inc('health',p.hp);inc('shadow',+p.shadow);inc('unused',w.cash);inc('unspent',+(w.cash===(money+Number(w.earned))));
  inc(p.origin+'Sum',share(p.id));inc(p.origin+'N');
  inc('s'+p.base+'Sum',share(p.id));inc('s'+p.base+'N');
 }
 return totals;
}
function summarize(t){
 const entries=['W22','W32','W72','E22','E62','E72','s3','s4','s5'];
 const groups=Object.fromEntries(entries.map(k=>[k,pct(t[k+'Sum'],t[k+'N'])]));
 return {groups,seat1:pct(t.seat1Share,N),topAfterR2WinShare:pct(t.leaderVictory,N),meanHP:round(t.health/t.seats),shadow:pct(t.shadow,t.seats),combat:pct(t.fights,t.actions),
  boughtStep:pct(t.purchase,t.seats),neverPaid:pct(t.unspent,t.seats),meanLeft:round(t.unused/t.seats),
  auctions:t.auctions||0,avgBids:t.auctions?round(t.bids/t.auctions):null,multi:pct(t.multiple,t.auctions),noBid:pct(t.noBid,t.auctions),
  tie:pct(t.ties,t.sold),tieR2:pct(t.tiesR2,t.soldR2),tieR4:pct(t.tiesR4,t.soldR4),levelTieR4:pct(t.sameTotal,t.soldR4),multipleLevelsR4:pct(t.multipleLevels,t.soldR4),price:t.sold?round(t.price/t.sold):null,changeNone:pct(t.nobody,t.effects),changeMultiple:pct(t.many,t.effects),
  changeWinner:pct(t.winnerChanged||0,t.effects),meanChanged:t.effects?round(t.newChoices/t.effects):null,
  bothLots:pct(t.repeatBuyer,N),firstBuyerWinShare:pct(t.firstBuyerWin,t.hadBuyer),seat1Lots:pct(t.seat1Wins,t.auctions)};
}
function difference(a,b,k){
 const dx=a.map((x,i)=>x[k]-b[i][k]),mean=dx.reduce((s,x)=>s+x,0)/N;
 const margin=1.96*Math.sqrt(dx.reduce((s,x)=>s+(x-mean)**2,0)/(N*(N-1)));
 return {pp:round(mean*100),paired95:[round((mean-margin)*100),round((mean+margin)*100)]};
}
const variants=process.argv.slice(4);
const raw={},report={};
for(const mode of (variants.length?variants:['base','cash','bridge','power','bonus','high','skip','fine','max','pass'])){
 const counts={};const rows=raw[mode]=[];
 for(let i=0;i<N;i++){
  const x=play(offset+i,mode);rows.push(x);
  for(const [k,v] of Object.entries(x))counts[k]=(counts[k]||0)+v;
 }
 report[mode]=summarize(counts);
 if(raw.base)report[mode].leaderVsBase=difference(rows,raw.base,'leaderVictory');
 if(raw.bridge)report[mode].seatVsBridge=difference(rows,raw.bridge,'seat1Share');
 if(raw.bidOnly)report[mode].seatVsAuctionOnly=difference(rows,raw.bidOnly,'seat1Share');
 if(mode.startsWith('pool')){
  report[mode].changeWinner=null;
  report[mode].seatVsPool=difference(rows,raw.pool||rows,'seat1Share');
 }
 if(raw.fine)report[mode].seatVsFine=difference(rows,raw.fine,'seat1Share');
}
console.log(JSON.stringify({N,offset,protocol:[
 'Ten bots, engineer off. All rounds use identical unmodified heart/coin settlement. Budget of three points, no end scoring. Once from R3 to R6, buy one step for two points when it unlocks a desired room. Cannot combine with grapple or adrenaline. Only bonus variant pays one point for first survived delivery.',
 'Sealed bids during R2 and R4 with room choice. Spend only on winning, same-price ties by independent seeded draw. Live at submission. Apply next round only, even on death. No access to hidden enemy locations. No bids = no new effect.',
 'Bridge bids target the level opening the most unpolluted facilities from the planned landing. Power bids target one reachable, currently unpowered facility. See heuristic for exact caps, tie noise, priority given to low HP, empty stock or power. High forces seat 1 to bid its entire balance if participating. Skip never bids for seat 1.',
 'Impact counts how many living players switch targets comparing with and without the lot on that turn, holding each room preference fixed before any paid move. Charged buyers pay according to actual choices. Leader victory is total final champion share held by all players tied for highest HP after R2, paired across identical seeds.',
 'Fine/max/pass are an alternate bridge auction with 10 starting points, step price 6, wider and less capped valuation (2x value plus uniform noise from -2 to 2). Max/pass use all-in or no bid for seat 1. Differences include a behavior change, not merely denominations.',
 'bidOnly/pureMax/purePass: same bidding as fine/max/pass; no movement purchases. Slot 1 may always spend its entire balance when bidding (pureMax), or abstain (purePass).',
 'endMax: as bidOnly, but everyone choosing a lot in R4 spends their entire remaining budget if they win.',
 'levelTieR4 and multipleLevelsR4 count ties in highest sum by bridge level and contests with at least two levels from the very same R4 bids, divided by sold lots. This does not resimulate strategies or award a different lot.',
 'pool/poolEnd/poolAll/poolPass: bidOnly wallet, highest total by level wins, ties drawn among levels. Only supporters of winning level pay their own bid. poolEnd goes all-in on the last ballot, poolAll on both, poolPass abstains with seat 1. Price is the winning total, seat1Lots counts payments. Single-buyer statistics do not apply.',
 'Percentages except means and counts. These compare simulated policies, not human willingness to bid. First-buyer share is descriptive, not causal.'
],report},null,2));
