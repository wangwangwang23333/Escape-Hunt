'use strict';
// Fixed route against an adaptive bot in seat 1. Both use automatic voting.
// Destinations never change with the day's bridges, power or other players.
// Once the seat begins a turn as a shadow the bot takes over for the rest
// of that match. shadowControl reports the percentage of games affected.
// The paired interval is a normal approximation, per route, in percentage
// points. No adjustment for multiple comparisons. Tied wins are split.
const assert = require('node:assert/strict');
const T = require('./core.js');
const N = Number(process.argv[2] || 500);
const offset = Number(process.argv[3] || 71000);
const n = Number(process.argv[4] || 10);
const repeatSync=process.argv.includes("--repeat");
const unlimited=process.argv.includes('--unlimited');
assert(Number.isInteger(N) && N > 0 && Number.isInteger(offset));
const cases = [
  ['西补给合作', 'W72',3,'W81 W73 W81 W73 W81 W73'],
  ['西合作起手', 'W72',3,'W73 W81 W73 W81 W73 W81'],
  ['东药房往返', 'E22',3,'E23 E21 E23 E21 E23 E21'],
  ['东先武器', 'E22',3,'E13 E21 E23 E21 E23 E21'],
  ['东武器配餐', 'E22',4,'E13 E23 E43 E21 E23 E21'],
  ['西先武器', 'W22',3,'W31 W33 W23 W33 W31 W41'],
  ['西水与药房', 'W22',3,'W33 W23 W33 W23 W33 W23'],
  ['东金库补给', 'E72',3,'E71 E73 E71 E73 E71 E73'],
  ['西高层跨桥', 'W72',3,'W81 E81 W81 E81 W81 E81'],
  ['西高层转场', 'W72',3,'W81 E81 E71 E73 E71 E73'],
  ['东高层转场', 'E72',3,'E81 W81 W73 W81 W73 W81'],
  ['西高层混合', 'W72',3,'W81 W73 W81 E81 W81 W73'],
  ['西药房武器', 'W32',3,'W23 W31 W23 W31 W23 W31'],
  ['西药房配餐', 'W32',4,'W23 W41 W23 W41 W23 W41'],
  ['东药房配餐', 'E22',4,'E23 E43 E23 E43 E23 E43'],
  ['西铸币补给', 'W72',4,'W61 W81 W73 W81 W73 W81'],
  ['引航抢粮', 'W72',3,'W83 E81 W83 E81 W83 E81'],
  ['西快递冲顶', 'W72',4,'W63 W73 W81 E81 W81 W73'],
  ['西引航转场', 'E72',4,'E81 W83 W81 W83 E81 E71'],
  ['东引航转场', 'E22',4,'E11 W13 E11 E23 E21 E23'],
  ['五速西侧收割', 'W32',5,'W23 W41 W33 W31 W23 W41'],
  ['五速东侧收割', 'E22',5,'E23 E43 E73 E71 E73 E71']
];
function run(seed,start,speed,script) {
  const g=T.create({freeBuild:false,oneCoin:false,seed,n,start,speed,unlimited,repeatSync,engineer:false,human:true});
  let forced=0;
  while(!g.ended){
    let move;
    if(script){
      const p=g.people[0],to=script[g.round-1];
      if(p.shadow||forced)forced++;
      else {
        assert.notEqual(p.loc,to);
        assert(T.path(p.loc,to,g.now.bridges).length <= (p.boost?10:p.speed),script.join(' '));
        move={to,...T.equip(T.knowledge(g),p,to)};
      }
    }
    T.step(g,move);
  }
  const m=g.ranks.find(p=>p.id===1);
  return {hp:m.hp,rank:m.rank,share:Number(m.rank===1)/g.ranks.filter(p=>p.rank===1).length,
          forced};
}
const mean = (a,fn)=>a.reduce((s,v)=>s+fn(v),0)/a.length;
const pct=x=>+(100*x).toFixed(2);
const baselines=new Map();
const results=[];
for(const [label,start,speed,fixed] of (process.argv.includes('--focus')?cases.filter((row,i)=>[0,2,15].includes(i)):cases)){
  const script=fixed.split(' ');
  const sample=s=>Array.from({length:N},(_,i)=>run(offset+i,start,speed,s));
  const key=start+'/'+speed;
  if(!baselines.has(key))baselines.set(key,sample());
  const ref=baselines.get(key),runs=sample(script);
  const diff=runs.map((x,i)=>x.share-ref[i].share),delta=mean(diff,x=>x);
  const se=Math.sqrt(mean(diff,x=>(x-delta)**2)/Math.max(N-1,1));
  results.push({label,start,speed,fixed,win:pct(mean(runs,p=>p.share)),matchedBot:pct(mean(ref,p=>p.share)),
    delta:pct(delta),paired95:[pct(delta-1.96*se),pct(delta+1.96*se)],
    hp:+mean(runs,p=>p.hp).toFixed(3),meanRank:+mean(runs,p=>p.rank).toFixed(3),
    shadowControl:pct(mean(runs,p=>+(p.forced>0)))});
}
console.log(JSON.stringify({N,offset,n,engineer:false,unlimited,repeatSync,results},null,2));
