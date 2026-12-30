// node audit-coin.cjs 2000 5370001 > evidence/audit-coin.json
'use strict';
const T=require('./core.js'),assert=require('node:assert/strict');
const n=Number(process.argv[2]||2000),offset=Number(process.argv[3]||5370001);
assert(Number.isSafeInteger(n)&&n>1&&Number.isSafeInteger(offset));
const round=n=>+n.toFixed(3),avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
function diff(a,b){
 const ds=a.map((v,i)=>v.win-b[i].win);
 const d=avg(ds),e=1.96*Math.sqrt(avg(ds.map(x=>(x-d)**2))/(n-1));
 return {pp:round(100*d),paired95:[round(100*(d-e)),round(100*(d+e))]};
}
function play(seed,force,reward,weight){
 const g=T.create({freeBuild:false,seed,human:false,n:10,engineer:false,oneCoin:reward===1});
 // The historical audit also varied bot valuation independently of the payout.
 if(weight!==(g.board.W61.forgeWeight??1))g.board.W61={...g.board.W61,forgeWeight:weight};
 const p=g.people[0];p.loc=p.origin='W72';
 T.step(g,force?{to:'W61',...T.equip(T.knowledge(g),p,'W61')}:undefined);
 const forged=Number(p.forged),r1Opponents=g.people.slice(1).filter(q=>q.forged).length;
 const hp1=p.hp,r1fight=Number(!!p.stats.fight),r1Loc=g.log[0].turns[0].loc;
 if(force)assert.equal(forged,1);
 while(!g.ended)T.step(g);
 const top=g.ranks.filter(r=>r.rank===1);
 return {forged,r1Opponents,hp1,r1fight,r1Loc,forgedAny:Number(p.forged),
    win:Number(top.some(x=>x.id===1))/top.length,hp:p.hp};
}
function summarize(xs){
 const mean=k=>avg(xs.map(z=>z[k]));
 return {winPct:round(100*mean('win')),hp:round(mean('hp')),forgePct:round(100*mean('forgedAny')),
  r1ForgePct:round(100*mean('forged')),r1FightPct:round(100*mean('r1fight')),r1Hp:round(mean('hp1')),
  r1OtherForgeMean:round(mean('r1Opponents')),r1OtherForgeNonePct:round(100*avg(xs.map(x=>+!x.r1Opponents))),
  r1Destinations:xs.reduce((o,x)=>{o[x.r1Loc]=(o[x.r1Loc]||0)+1;return o},{})};
}
const arms={};
let refAuto,refForce;
for(const [label,reward,weight] of [['baseline',2,1],['payoutOnly',1,1],['reduced75',1,.75],['reduced50',1,.5]]){
 const auto=[],force=[];
 for(let i=0;i<n;i++){
  auto.push(play(offset+i,false,reward,weight));force.push(play(offset+i,true,reward,weight));
  assert.equal(auto[i].r1Opponents,force[i].r1Opponents);
 }
 if(label==='payoutOnly'){refAuto=auto;refForce=force}
 arms[label]={reward,weight,auto:summarize(auto),force:summarize(force),forceVsAuto:diff(force,auto)};
 if(refAuto){
  arms[label].autoVsPayoutOnly=diff(auto,refAuto);
  arms[label].forcedVsPayoutOnly=diff(force,refForce);
 }
}
console.log(JSON.stringify({n,offset,games:n*8,protocol:[
 '10 players. Engineer disabled. Seat 1 starts at W72. Same seed and speed, inventory and opponents across all arms. Opening gear and speed vary naturally between seeds.',
 'Forced opener uses W61 with automatic equipment, then resumes normal bot play. Adaptive opener is fully automatic. All other players adapt their moves to the policy in each arm.',
 'Only the final payout and AI valuation factor are changed in memory. A one-HP payout does not grant an extra bag slot. All first-place ties split one win.',
 'Paired 95% intervals are approximate and unadjusted, in percentage points.'
],arms},null,2));
