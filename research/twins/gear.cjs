// node gear.cjs 3000 864000 > evidence/gear.json
// Same seat and seed. Change only seat 1's opening item. Market access stays on.
'use strict';
const assert=require('node:assert/strict');
const T=require('./core.js');
const n=Number(process.argv[2]||3000),offset=Number(process.argv[3]||864000);
assert(Number.isInteger(n)&&n>1&&Number.isInteger(offset));
const items={none:'',rope:'rope',cloak:'cloak',flask:'flask',whistle:'whistle'};
const rnd=v=>+v.toFixed(3);
const percent=(a,b)=>b?rnd(100*a/b):null;
const average=xs=>xs.reduce((v,x)=>v+x,0)/xs.length;
function interval(xs){
 if(!xs.length)return null;
 const mean=average(xs);
 const margin=1.96*Math.sqrt(average(xs.map(x=>(x-mean)**2))/(xs.length-1));
 return {pp:rnd(100*mean),paired95:xs.length<2?null:[rnd(100*(mean-margin)),rnd(100*(mean+margin))]};
}
function play(seed,item) {
 const g=T.create({freeBuild:false,oneCoin:false,human:false,seed,n:10,engineer:false});
 const p=g.people[0];
 assert('item' in p,'Required gear rules are missing');
 p.item=item;
 const speed=p.base,origin=p.origin;
 while(!g.ended)T.step(g);
 const s=g.log.map(r=>r.turns[0].stats);
 const first=s.findIndex(a=>!!a.item),market=s.findIndex(a=>!!a.take);
 // An opening item used and immediately replaced on that visit is still its first use.
 const used=first>=0,opening=!!item&&used&&s[first].item===item&&(market<0||first<=market);
 const eventual=opening&&s.some((a,i)=>a.item===item&&a.effective&&(market<0||i<=market));
 const won=g.ranks.find(v=>v.id===1).rank===1;
 return {origin,speed,share:won?1/g.ranks.filter(v=>v.rank===1).length:0,hp:p.hp,
   market:market>=0,first:used?first+1:0,opening,eventual,effective:used&&!!s[first].effective};
}
function summary(xs,control) {
 const m=xs.length;
 if(!m)return {n:0};
 const count=f=>xs.filter(f).length;
 const first=count(v=>v.first),effects=count(v=>v.effective);
 const opening=count(v=>v.opening),openEffects=count(v=>v.opening&&v.effective);
 return {n:m,winPercent:rnd(100*average(xs.map(v=>v.share))),meanHP:rnd(average(xs.map(v=>v.hp))),
  vsNone:interval(xs.map((v,i)=>v.share-control[i].share)),
  marketPercent:percent(count(v=>v.market),m),
  firstUse:{n:first,effective:effects,usagePercent:percent(first,m),effectivePercent:percent(effects,first)},
  openingUse:{n:opening,effective:openEffects,usagePercent:percent(opening,m),effectivePercent:percent(openEffects,opening),
   eventualPercentPerGame:percent(count(v=>v.eventual),m)}};
}
const all={},results={};
for(const [name,item] of Object.entries(items)){
 const sample=Array.from({length:n},(_,i)=>play(i+offset,item));
 all[name]=sample;
 const ref=all.none;
 assert(sample.every((v,i)=>v.origin===ref[i].origin&&v.speed===ref[i].speed),'Unmatched starts');
 const bySpeed={};
 for(const speed of [3,4,5]){
  const inGroup=v=>v.speed===speed;
  bySpeed[speed]=summary(sample.filter(inGroup),ref.filter(inGroup));
 }
 results[name]={...summary(sample,ref),bySpeed};
}
console.log(JSON.stringify({n,offset,players:10,engineer:false,seat:1,items,
 protocol:['Same seeds, seats, starts, speeds and automatic choices. Only seat 1 starts in a different gear state. A tie splits one win equally among champions.',
 'firstUse counts the first activation including any later night-market item. openingUse counts the specified item used before its first replacement. Effective percentages are conditional on activation, not per game.',
 'eventualPercentPerGame measures any successful use of the starting item before replacement, including retries, across all games in the arm.',
 'marketPercent counts games with a night-market pickup. No initial item in none. Paired per-seed differences versus none are in percentage points with normal 95% intervals, without multiple testing adjustment.'],
 results},null,2));
