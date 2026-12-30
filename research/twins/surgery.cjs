// Independent two-seat stress test. Run: node surgery.cjs 1000 921000 > evidence/surgery.json
'use strict';
const T=require('./core.js');
const assert=require('node:assert/strict');
const n=Number(process.argv[2]||1000), offset=Number(process.argv[3]||921000);
assert(Number.isSafeInteger(n)&&n>=2&&Number.isSafeInteger(offset));
const scripts=[
  {start:'E62',speed:3,hospital:'E63',odd:[['E73','E71'],['E71','E73'],['E73','E71']]},
  {start:'W22',speed:3,hospital:'W13',odd:[['W23','E11'],['E11','W23'],['W23','E11']]},
  {start:'W22',speed:4,hospital:'W13',odd:[['W31','W23'],['W23','E23'],['E23','W33']]}
];
const modes=['adaptive','meet','leaveIfGassed'];
const round=x=>+x.toFixed(3);
const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
function paired(sample,ref) {
  const delta=sample.map((x,i)=>100*(x-ref[i]));
  const center=avg(delta);
  const margin=1.96*Math.sqrt(avg(delta.map(x=>(x-center)**2))/(n-1));
  return {pp:round(center),paired95:[round(center-margin),round(center+margin)]};
}

function run(script,seed,mode) {
  const {start,speed,hospital,odd}=script;
  const g=T.create({freeBuild:false,oneCoin:false,seed,n:10,start,speed,engineer:false,human:true});
  const pair=g.people.slice(0,2);
  Object.assign(pair[1],{loc:start,origin:start,base:speed,speed,power:8-speed,load:2});
  assert.equal(g.board[hospital].kind,'surgery');
  let surgeries=0,visits=0,crowded=0,stop=false;
  while(!g.ended){
    const r=g.round;
    // Use only previously public gas and death outcomes. Never read destinations,
    // hands, private positions of adversaries or responses to the current move.
    if(pair.some(p=>p.shadow)||mode==='leaveIfGassed'&&g.gas.includes(hospital.slice(0,2)))stop=true;
    const forced=mode!=='adaptive'&&!stop;
    const orders={};
    if(forced)for(const p of pair){
      // Alternate which seat gets the first choice across seeds.
      const side=(p.id-1)^(seed&1);
      const to=r%2?odd[(r-1)/2][side]:hospital;
      assert(g.board[to]);
      assert.notEqual(p.loc,to);
      assert(T.path(p.loc,to,g.now.bridges).length<=(p.boost?10:p.speed),[r,p.loc,to]);
      orders[p.id]={to,...T.equip(T.knowledge(g),p,to)};
    }
    T.step(g,null,orders);
    if(pair.every(p=>!p.wasShadow&&p.loc===hospital)){
      visits++;
      if(pair.every(p=>p.stats.surgery))surgeries++;
      else crowded++;
    }
  }
  const first=g.ranks.filter(r=>r.rank===1);
  const shares=pair.map(p=>+first.some(x=>p.id===x.id)/first.length);
  return {one:shares[0],two:shares[1],joint:shares[0]+shares[1],visits,surgeries,crowded,
    triple:Number(surgeries===3),hp:avg(pair.map(p=>p.hp)),survival:avg(pair.map(p=>+!p.shadow))};
}

const results=scripts.map(script=>{
  const out={...script,results:{}};
  let baseline;
  for(const mode of modes){
    const records=Array.from({length:n},(_,i)=>run(script,i+offset,mode));
    const cols=Object.fromEntries(Object.keys(records[0]).map(k=>[k,records.map(r=>r[k])]));
    baseline??=cols.joint;
    out.results[mode]={
      jointSharePct:round(100*avg(cols.joint)),seatSharePct:[cols.one,cols.two].map(a=>round(100*avg(a))),
      differenceVsAdaptive:paired(cols.joint,baseline),
      meanJointVisits:round(avg(cols.visits)),meanSuccessfulPairs:round(avg(cols.surgeries)),
      meanCrowdedVisits:round(avg(cols.crowded)),allThreePct:round(100*avg(cols.triple)),
      meanFinalHP:round(avg(cols.hp)),survivalPct:round(100*avg(cols.survival))
    };
  }
  return out;
});
console.log(JSON.stringify({n,offset,players:10,engineer:false,matches:n*modes.length*scripts.length,
  rules:{surgery:T.rooms.E63.text,sync:T.rooms.W73.text},
  protocol:[
    'Two seats with identical start and build in every arm. Other eight seats adaptive. Split each first-place tie evenly. Seeds reused in all arms and scripts.',
    'Both allies follow the specified odd-round routes, swapping assignments across seeds. They meet at hospital on rounds 2, 4, 6. Stop the script permanently on public shadow transformation of either ally.',
    'In leaveIfGassed, also stop permanently if the hospital was publicly polluted before this round. Votes and item use automatic. Both seats always adaptive in the baseline.',
    'Approximate paired 95% intervals for joint share difference in percentage points. No correction for multiple scripts. Only measures the tested prototype policies.'
  ],results},null,2));
