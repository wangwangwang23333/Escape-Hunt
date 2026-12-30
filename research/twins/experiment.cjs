// Reproducible, matched-seed comparisons. Units are games unless otherwise stated.
'use strict';
const T=require('./core.js');
const N=Number(process.argv[2]||1200),from=Number(process.argv[3]||200001);
const fmt=x=>+x.toFixed(2);
function sample(config){
 const total={},times={},kind={},cells={},seq={},by={};
 function score(type,key,won,hp,rank){
  let v=(by[type]??={})[key]??={n:0,win:0,hp:0,rank:0};
  v.n++;v.win+=won;v.hp+=hp;v.rank+=rank;
 }
 function inc(k,n=1){total[k]=(total[k]||0)+n}
 for(let j=0;j<N;j++){
  const g=T.create({freeBuild:false,oneCoin:false,n:10,human:false,seed:from+j,engineer:false,...config});
  while(!g.ended)T.step(g);
  const ties=g.ranks.filter(p=>p.rank===1).length;
  inc('ties',+(ties>1));inc('early',+(g.round<6));inc('topHP',g.ranks[0].hp);
  const fixed=T.graph([1,3,6,8]);
  for(const p of g.people){
   const rank=g.ranks.find(x=>x.id===p.id).rank,win=rank===1?1/ties:0;
   score('spawn',p.origin,win,p.hp,rank);score('tower',p.origin[0],win,p.hp,rank);
   score('speed',p.base,win,p.hp,rank);score('style',p.style,win,p.hp,rank);score('firstSeat',p.id===1?'first':'rest',win,p.hp,rank);
   inc('players');inc('endedShadow',+p.shadow);inc('engineerUse',p.id===1&&config.engineer?2-p.slots:0);
   const trips=g.log.map(r=>r.turns[p.id-1]);
   let across=0,loop=false;
   for(const [i,t] of trips.entries()){
    if(t.wasShadow)continue;
    const k=t.loc,room=g.board[k],type=room?.kind||'blank';
    inc('turns');inc('hp',t.hp);inc('dry',+!!t.stats.dry);inc('blank',+!room);
    inc('down',+t.shadow);inc('fight',+!!t.stats.fight);inc('pairs',+!!t.stats.surgery);
    inc('delivery',+!!t.stats.delivery);inc('sync',+!!t.stats.sync);
    if(type==='parcel'&&i<5&&!t.shadow)inc('sent');
    if (i>=2&&trips[i-2].loc===k) {inc('aba');loop=true}
    if(t.sailed){inc('sailed');across++}
    if(t.stats.take)inc('traded');
    if(t.stats.effective)inc('spent');
    if(t.from[0]!==k[0]){
     across++;inc('cross');inc('extraRoute',+(fixed[t.from][k].length>t.stats.budget));
    }
    if(g.log[i].now.extra&&t.path.some((dest,j)=>dest[0]!== (t.path[j-1]||t.from)[0]&&Number(dest[1])===g.log[i].now.extra))inc('usedExtra');
    if(room&&t.stats.power)inc('powered');
    cells[k]=(cells[k]||0)+1;kind[type]=(kind[type]||0)+1;
    if(i>0&&!trips[i-1].wasShadow){const pair=[t.from,k].join('→');times[pair]=(times[pair]||0)+1}
    if(i>1&&!trips[i-2].wasShadow&&!trips[i-1].wasShadow){const tri=trips.slice(i-2,i+1).map(t=>t.loc).join('→');seq[tri]=(seq[tri]||0)+1;inc('triads')}
    if(['sync','pilot','parcel','forge','shelter'].includes(type))inc('special');
    if(t.stats.pilot)inc('pilot');if(t.stats.forge)inc('forge');
   }
   inc('loop',+loop);inc('traveller',+(across>0));inc('winnerCross',across?win:0);
  }
 }
 for(const group of Object.values(by))for(const entry of Object.values(group)){
  for(const k of ['win','hp','rank'])entry[k]=fmt(entry[k]*(k==='win'?100:1)/entry.n);
 }
 function top(list,n,b){return Object.fromEntries(Object.entries(list).sort((a,b)=>b[1]-a[1]).slice(0,n).map(([k,v])=>[k,fmt(100*v/b)]))}
 const pct=(key,base)=>fmt(100*(total[key]||0)/(base||1));
 return {n:N,from,config,finish:{avgTop:fmt(total.topHP/N),tied:pct('ties',N),early:pct('early',N),shadow:pct('endedShadow',total.players),
   bridgePerGame:fmt(total.engineerUse/N),travel:pct('traveller',total.players),winCross:pct('winnerCross',N),loop:pct('loop',total.players)},
   actions:Object.fromEntries(['fight','down','cross','extraRoute','dry','blank','powered','special','aba','pairs','sailed','traded','spent'].map(k=>[k,pct(k,total.turns)])),
   delivery:pct('delivery',total.sent),sync:pct('sync',kind.sync),pilot:pct('pilot',kind.pilot),coins:pct('forge',kind.forge),roomTypes:top(kind,22,total.turns),topRooms:top(cells,10,total.turns),
   topRoutes:top(seq,4,total.triads),by,raw:total};
}
const opts={draft:{draft:true},prior:{prior:true},unlimited:{unlimited:true,repeatSync:true},repeat:{repeatSync:true},current:{},static:{dynamic:false},dark:{power:false},whole:{gas:false},tech:{engineer:true},eight:{n:8},nine:{n:9},small:{n:6},twelve:{n:12},fourteen:{n:14},nogear:{gear:false},noferry:{ferry:false},plain:{gear:false,ferry:false,heat:false},cold:{heat:false}};
let out={};
for(const name of process.argv.slice(4).length?process.argv.slice(4):Object.keys(opts)){
 if(!opts[name])throw Error('Invalid trial '+name);
 out[name]=sample(opts[name]);
}
console.log(JSON.stringify(out,null,2));
