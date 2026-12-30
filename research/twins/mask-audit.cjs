// node mask-audit.cjs 700 1268000 > evidence/mask-audit.json
// node mask-audit.cjs 700 1268000 --two > evidence/mask-two.json
// node mask-audit.cjs 700 1268000 --carry > evidence/mask-carry.json
// All modifications apply only to the in-memory copy of this prototype.
'use strict';
const fs=require('node:fs'), assert=require('node:assert/strict');
const N=Number(process.argv[2]||700),offset=Number(process.argv[3]||1268000);
assert(Number.isInteger(N)&&N>1&&Number.isInteger(offset));
const persistent=process.argv.includes('--carry'),two=process.argv.includes('--two');
assert(!(persistent&&two),'Select a single mask duration');
const lifespan=persistent?Infinity:two?2:1;
let src=fs.readFileSync(require.resolve('../../public/twins/core.js'),'utf8');
function edit(a,b){
 assert.equal(src.split(a).length,2,a);
 src=src.replace(a,()=>b);
}
// Use the live rules for consumption, expiry and death, varying only the parameters
// in the in-memory simulator. Log a counterfactual target without the mask.
edit("g.cfg.mask&&kind==='shelter'&&!final&&!p.shadow&&!p.maskTaken)score+=.65;",
 "g.cfg.mask&&kind==='shelter'&&!final&&!p.shadow&&!p.maskUntil&&(p.repeatMask||!p.maskTaken))score+=p.preference||0;");
edit("p.hp>0&&!p.maskTaken){", "p.hp>0&&!p.withoutMask&&(p.repeatMask||!p.maskTaken)){");
edit("p.maskTaken=true;p.maskUntil=Math.min(6,round+2);",
 `p.maskTaken=true;p.maskRound=round;p.maskUntil=Math.min(6,round+${lifespan});`);
edit("  const {to,bridge=0,use=false,take=''}=move;",`  if(p.maskUntil){
    p.withoutMask=plan(data,{...p,maskUntil:0},random(cfg.seed*111+round*9191+p.id*377)).to;
  }else p.withoutMask=null;
  const {to,bridge=0,use=false,take=''}=move;`);
const moduleCopy={exports:{}};
const coreRequire=require('node:module').createRequire(require.resolve('../../public/twins/core.js'));
new Function('module','require',src)(moduleCopy,coreRequire);
const T=moduleCopy.exports, clean=require('./core.js');
const pct=(a,b)=>b?+(100*a/b).toFixed(3):null;
function setup(seed,pref,repeat=false,params={}){
 const g=T.create({freeBuild:false,oneCoin:false,n:10,human:false,engineer:false,seed,mask:pref!==null,...params});
 for(const p of g.people)Object.assign(p,{preference:pref,repeatMask:repeat});
 return g;
}
function measure(pref,repeat=false){
 const m={decisions:0,visits:0,issued:0,active:0,knowingly:0,enteredNewGas:0,changed:0,protected:0,visitors:0,
          oldGasPlayers:0,returners:0,threeOrMore:0,ABA:0,shadowAtEnd:0,hp:0},destinations={};
 if(two)Object.assign(m,{usedNext:0,usedSecond:0});
 for(let i=0;i<N;i++){
   const g=setup(offset+i,pref,repeat);
   const people=g.people.map(()=>({visits:0,old:false,aba:false,h:[]}));
   while(!g.ended){
     T.step(g);
     const r=g.log.at(-1);
     for(const t of r.turns){
       const p=g.people[t.id-1],h=people[t.id-1];
       if(t.wasShadow){h.h.push('');continue;}
       m.decisions++;
       const shelter=g.board[t.loc]?.kind==='shelter';
       if(t.stats.maskIssued){
         assert(!h.issued||repeat);
         h.issued=true;m.issued++;assert(!t.shadow&&shelter&&r.round<6);
       }
       h.h.push(t.loc);
       if(shelter){
         h.visits++;m.visits++;
         if(h.h.length>=3&&h.h.at(-3)===t.loc&&h.h.at(-2))h.aba=true;
       }
       if(p.withoutMask){
         m.active++;
         const age=r.round-p.maskRound;
         assert(age>=1&&age<=lifespan);
         assert.equal(!!p.maskUntil,!t.shadow&&!t.stats.maskUsed&&age<lifespan&&r.round<6);
         if(p.withoutMask!==t.loc)m.changed++;
         const old=r.before.includes(t.loc.slice(0,2));
         if(t.stats.maskUsed){
           assert(!shelter&&r.gas.includes(t.loc.slice(0,2)));
           if(two)m[age===1?'usedNext':'usedSecond']++;
           m.protected++;
           if(old){m.knowingly++;h.old=true;destinations[t.loc]=(destinations[t.loc]||0)+1}
           else m.enteredNewGas++;
         }
       }
     }
   }
   for(const h of people){
     m.visitors+=+(h.visits>0);m.returners+=+(h.visits>=2);m.threeOrMore+=+(h.visits>=3);
     m.ABA+=+h.aba;m.oldGasPlayers+=+h.old;
   }
   for(const p of g.people){m.shadowAtEnd+=+p.shadow;m.hp+=p.hp}
   if(pref===null&&i<10){
     const control=clean.create({freeBuild:false,oneCoin:false,n:10,human:false,engineer:false,seed:offset+i});
     while(!control.ended)clean.step(control);
     assert.deepEqual(control.log,g.log);
   }
 }
 if(!repeat)assert(m.issued<=N*10);
 assert(m.protected<=m.issued);
 return {pref,repeat,m,visitPct:pct(m.visits,m.decisions),visitorPct:pct(m.visitors,N*10),revisitPct:pct(m.returners,N*10),threeOrMorePct:pct(m.threeOrMore,N*10),
  shelterABAPct:pct(m.ABA,N*10),oldGasPlayersPct:pct(m.oldGasPlayers,N*10),oldGasPerActiveMaskPct:pct(m.knowingly,m.active),changedPerActiveMaskPct:pct(m.changed,m.active),
  protectedPerActiveMaskPct:pct(m.protected,m.active),protectedPerIssuedPct:pct(m.protected,m.issued),shadowPct:pct(m.shadowAtEnd,N*10),meanHP:+(m.hp/(N*10)).toFixed(3),destinations};
}
const results={classic:measure(null),noAttraction:measure(0),moderate:measure(.65),strong:measure(1.2),repeat:measure(.65,true)};
const scripts=[['W32','W43','W23'],['W32','W43','W33'],['E62','E51','E71'],['E62','E51','E31']];
function stress([start,a,b],repeat){
 const wins=[0,0,0],vals=[];
 for(let i=0;i<N;i++){
   const trial=[];
   for(const length of [0,2,6]){
     const g=setup(offset+i,.65,repeat);
     const p=g.people[0];Object.assign(p,{loc:start,origin:start,base:4,speed:4,power:4});
     let dead=false;
     while(!g.ended){
       if(p.shadow)dead=true;
       let move;
       if(g.round<=length&&!dead){
         const to=g.round%2?a:b;
         move={to,...T.equip(T.knowledge(g),p,to)};
       }
       T.step(g,move);
     }
     const top=g.ranks.filter(p=>p.rank===1);
     trial.push(Number(top.some(p=>p.id===1))/top.length);
   }
   trial.forEach((x,i)=>wins[i]+=x);vals.push(trial[2]-trial[0]);
 }
 const delta=(wins[2]-wins[0])/N,margin=1.96*Math.sqrt(vals.reduce((s,x)=>s+(x-delta)**2,0)/(N*(N-1)));
 return {start,route:[a,b],repeat,adaptivePct:pct(wins[0],N),firstTwoForcedPct:pct(wins[1],N),fullForcedPct:pct(wins[2],N),
         fullVsAdaptive95pp:[pct(delta-margin,1),pct(delta+margin,1)]};
}
const routes=[...scripts.map(s=>stress(s,false)),...scripts.map(s=>stress(s,true))];
console.log(JSON.stringify({N,offset,persistent,...(two?{lifespan}:{}),method:[
 '10 seats, all bots, engineer disabled. Survive a shelter visit in rounds 1-5, once per seat. Repeat mode allows another mask after consumption but cannot stack or renew an active mask.',
 persistent?'Carry until first non-shelter gas exposure or death. Automatic, no bag slot. Active is counted in turns, not masks.':
 two?'One automatic use in the two turns after issue. No bag slot. A shelter or revival immunity avoids spending it, but the clock still runs. Lost on death. usedNext and usedSecond count triggers one or two turns after issue.':'Mask expires after one turn.',
 'The attraction bonus for obtaining a mask is 0, 0.65, or 1.2 bot evaluation units. Other choices and rules are unchanged. These are sensitivity assumptions, not learned human preferences.',
 'On each turn with an active mask, repeat only that decision without its protection, same state, exact same per-seat RNG. Active masks are counted only in real available turns; known-gas entry excludes shelters. Protected includes newly voted gas, not necessarily positive HP saved.',
 'Each stress branch fixes seat 1 at speed 4 and given origin. Alternate the two destinations for 2 or 6 turns then play freely. On shadow transformation resume normal bot play. Automatic voting and items. All other seats are unchanged across matched seeds.',
 'Ties split each win. Reported 95% intervals are paired normal approximations, not adjusted for multiple comparisons.'
],results,routes},null,2));
