// node strategy-audit.cjs 2000 7630001 > evidence/strategies.json
'use strict';
const assert=require('node:assert/strict');
const T=require('./core.js');
const N=Number(process.argv[2]||2000),offset=Number(process.argv[3]||7630001);
assert(Number.isSafeInteger(N)&&N>1&&Number.isSafeInteger(offset));
const modes=['normal','reserve','early','late','free','noScout','bridgeOnly','noFunding'];
const pct=n=>+(n*100).toFixed(3);
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const summarize=(a,b)=>{
 const ds=a.map((x,i)=>x-b[i]),d=mean(ds);
 const e=1.96*Math.sqrt(mean(ds.map(x=>(x-d)**2))/(N-1));
 return {pp:pct(d),paired95:[pct(d-e),pct(d+e)]};
};
function adjust(g,p,mode){
 const never=mode==='noScout',who=never?{...p,scout:{round:0}}:p;
 const m=T.botMove(g,who);
 if(![2,4].includes(g.round)||mode==='normal'||!m.level)return m;
 const cash=p.cash-(m.inspect?3:0);
 if(mode==='free'||mode==='late'&&g.round===2)m.bid=0;
 if(mode==='early'&&g.round===2||mode==='late'&&g.round===4)m.bid=cash;
 if(mode==='reserve')m.bid=Math.min(m.bid,Math.max(0,cash-(!m.inspect&&!p.scout?3:0)));
 return m;
}
const report={};
let ref;
for(const mode of modes){
 const win=[],leaders=[];
 let casts=0,paid=0,used=0,bidSpend=0,inspected=0,redirect=0,firstHP=0;
 let allInspected=0,allRedirect=0,allPaid=0,allPaidAndChecked=0,usedByOther=0,added=0,usedByAny=0;
 let below=0;
 const examples=[];
 for(let i=0;i<N;i++){
  const seed=offset+i,params={freeBuild:false,oneCoin:false,seed,human:false,n:10,mask:true,engineer:false,auction:mode!=='noFunding',scout:mode!=='bridgeOnly'};
  const g=T.create(params),p=g.people[0],buyers=new Set();
  let top,contributors;
  while(!g.ended){
   const round=g.round;
   const m=adjust(g,p,mode);
   if(m.bid)casts++;
   T.step(g,m);
   if(round===2)top=g.people.filter(x=>x.hp===Math.max(...g.people.map(y=>y.hp))).map(x=>x.id);
   const turn=g.log.at(-1);
   for(const x of turn.turns){
    if(x.stats.paid){
     buyers.add(x.id);
     if(x.id===1){paid++;bidSpend+=x.stats.paid}
    }
    if(x.stats.inspected){
     allInspected++;
     if(x.id===1)inspected++;
     if(x.stats.inspected!==x.loc){
      allRedirect++;
      if(x.id===1){
       redirect++;
       if(examples.length<3)examples.push({seed,round,to:x.loc,scout:p.scout});
      }
     }
    }
   }
   if(turn.now.extra){
    added++;
    const users=turn.turns.filter(x=>!x.wasShadow&&x.path.some((k,j)=>k[0]!== (x.path[j-1]||x.from)[0] && Number(k[1])===turn.now.extra));
    if(users.length)usedByAny++;
    if(users.some(x=>!contributors.has(x.id)))usedByOther++;
    if(users.some(x=>x.id===1))used++;
   }
   contributors=new Set(turn.turns.filter(x=>x.stats.paid).map(x=>x.id));
   if(round===4&&p.cash<3&&!p.scout)below++;
  }
  if(i<10&&mode==='normal'){
   const check=T.create(params);
   while(!check.ended)T.step(check);
   assert.deepEqual(check.log,g.log);
   assert.deepEqual(T.replay(params,g.decisions).log,g.log);
  }
  const firsts=g.ranks.filter(x=>x.rank===1);
  win.push(+firsts.some(x=>x.id===1)/firsts.length);
  leaders.push(firsts.filter(x=>top.includes(x.id)).length/firsts.length);
  firstHP+=p.hp;
  allPaid+=buyers.size;
  for(const id of buyers)if(g.people[id-1].scout)allPaidAndChecked++;
 }
 if(!ref)ref={win,leaders};
 report[mode]={
  seat1:{champion:pct(mean(win)),vsNormal:summarize(win,ref.win),meanHP:+(firstHP/N).toFixed(3),
   bidsPerGame:casts/N,paidPerGame:paid/N,meanBridgeSpend:bidSpend/N,under3AfterR4WithoutScout:pct(below/N),
   scoutPct:pct(inspected/N),scoutSwitchPct:inspected?pct(redirect/inspected):null,usedExtraPerGame:used/N},
  all:{bridges:added,usedByLivingPct:added?pct(usedByAny/added):null,usedByNonContributorsPct:added?pct(usedByOther/added):null,
   paidPct:pct(allPaid/(N*10)),paidAndCheckedPct:pct(allPaidAndChecked/(N*10)),inspections:allInspected,
   switched:allRedirect,switchPct:allInspected?pct(allRedirect/allInspected):null,
   leaderPct:pct(mean(leaders)),vsNormal:summarize(leaders,ref.leaders)},examples};
}
console.log(JSON.stringify({N,offset,method:[
 'Six rounds, 10 bots, masks on, engineer off. Bids restricted to bridges the bot rates as useful. First six arms only vary seat 1. The same seeds and opponents are used for all arms.',
 'Normal uses game AI. Reserve caps bids to retain 3 until an inspection. Early stakes the whole wallet when interested in R2. Late skips R2 and spends the balance if interested in R4. Free abstains but can inspect. noScout never inspects or reserves money. bridgeOnly disables inspections at all seats. noFunding disables pooled bidding and inspections for everyone.',
 'An inspection is initiated only for the original target and the same RNG is reused. Switch means a new target after inspecting. Actual crossings of extra bridges count only living seats; a noncontributor did not pay for that bridge. No claims of causality from crossing counts.',
 'Each game shares one win among tied champions. Leader group includes everyone with tied maximum HP after R2. Intervals are paired approximate 95%, unadjusted. Percentages except counts and means.'
],report},null,2));
