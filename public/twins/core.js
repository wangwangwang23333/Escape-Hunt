// Shared deterministic rules for live rooms and the offline table.
(function(root,build){
  if(typeof module!=='undefined' && module.exports) module.exports=build(require('../genes.js'),require('../gas.js'));
  else root.Twins=build(root.EscapeGenes,root.EscapeGas);
})(globalThis,function(genes,gas){
'use strict';
const {gasDamage:damage,gasWinners}=gas;
const ids=[], spawn=['W22','E22','W32','E62','W72','E72'];
for(let f=8;f>=1;f--)for(const t of 'WE')for(let i=1;i<=3;i++)ids.push(t+f+i);
const rooms={};
function put(id,name,kind,text,powered='',cards=[],take=0) {
  rooms[id]={name,kind,text,powered,cards,take};
}
const both=(...groups)=>groups.flatMap(([card,n])=>Array(n).fill(card));
const store=()=>both(['水',3],['粮',3],['药片',1],['刀',1],['肾上腺素',1],['金条',1]);
put('W81','药房','pharmacy','抽 2 张，药片回复 2 血，针剂下轮加速保命。','先补 1 张药片。',both(['药片',3],['肾上腺素',2]),2);
put('W83','加速站','pilot','下轮速度 +2，不占背包。','');
put('W71','水塔','water','抽 2 张水。从第 2 轮起缺水扣 1 血。','',Array(8).fill('水'),2);
put('W63','西合作舱','sync','水和粮合计只交 1 张。东西两舱都有人时，双方都免交。','');
put('W61','熔铸室','forge','把一件非金条道具炼成金条，每人限一次。','');
put('W53','中转柜','parcel','下轮停在另一座塔，快递替你交齐水粮。','送达后再回复 1 血。');
put('W41','餐厅','canteen','本轮免交水和粮。');
put('W43','隔离舱','shelter','本轮免毒气，仍会受到战斗伤害。','通电时，水和粮合计最多交 1 张。');
put('W31','武器库','armory','抽 1 把武器，刀 +2，枪 +3。只计最好的一把。','',both(['刀',4],['手枪',2]),1);
put('W23','补给库','depot','抽取 2 件混合物资。','先补水和粮各 1 张。',store(),2);
put('W13','手术室','surgery','恰好两名活人，免战且各回 4 血。三人以上乱斗。','单人也能回 2 血。');
put('E81','粮仓','food','抽 2 张粮。从第 2 轮起缺粮扣 1 血。','',Array(8).fill('粮'),2);
put('E73','手术室','surgery','恰好两名活人，免战且各回 4 血。三人以上乱斗。','单人也能回 2 血。');
put('E71','补给库','depot','抽取 2 件混合物资。','先补水和粮各 1 张。',store(),2);
put('E63','金库','vault','取 1 根金条，终局存活才兑换 1 血。','',Array(4).fill('金条'),1);
put('E51','隔离舱','shelter','本轮免毒气，仍会受到战斗伤害。','通电时，水和粮合计最多交 1 张。');
put('E41','中转柜','parcel','下轮停在另一座塔，快递替你交齐水粮。','送达后再回复 1 血。');
put('E43','配餐间','canteen','本轮免交水和粮。');
put('E31','东合作舱','sync','水和粮合计只交 1 张。东西两舱都有人时，双方都免交。','');
put('E23','药房','pharmacy','抽 2 张，药片回复 2 血，针剂下轮加速保命。','先补 1 张药片。',both(['药片',3],['肾上腺素',2]),2);
put('E11','加速站','pilot','下轮速度 +2，不占背包。','');
put('E13','武器库','armory','抽 1 把武器，刀 +2，枪 +3。只计最好的一把。','',both(['刀',4],['手枪',2]),1);
const draftRooms=JSON.parse(JSON.stringify(rooms));
for(const [from,to] of [['W63','W73'],['W53','W63'],['E31','E21'],['E41','E31']]){
 rooms[to]=rooms[from];delete rooms[from];
}
[rooms.E63,rooms.E73]=[rooms.E73,rooms.E63];
for(const r of Object.values(rooms)){
 if(r.kind==='canteen')r.text='从第 2 轮起免交水粮，每人每塔限一次。';
 if(r.kind==='parcel')r.text='下轮多走 1 步，停在另一座塔就免交水粮。';
}
rooms.W33=rooms.W71;delete rooms.W71;
// Keep the two original boards for paired comparison.
const priorRooms=JSON.parse(JSON.stringify(rooms));
[rooms.W81,rooms.W23]=[rooms.W23,rooms.W81];
const forgeText=count=>'用西塔餐票换 '+count+' 枚纪念币。币不占背包，死亡也保留。第 6 轮结束时活着就回 '+count+' 血。';
Object.assign(rooms.W61,{text:forgeText(1),forgeWeight:.75});
for(const r of Object.values(rooms))if(r.kind==='pilot')r.text='下轮速度 +2。本轮有其他活人走过这层的桥，你就免交水粮。';
// The twin towers keep visible landmarks fixed. Only traffic, stock and power change.
const landmarks={
 W81:'西仓库',W83:'西加速站',E81:'粮仓',W73:'西机房',E71:'东仓库',E73:'金库',
 W61:'铸币厂',W63:'西邮局',E63:'东医院',E51:'东防毒室',W41:'西餐厅',W43:'西防毒室',E43:'东餐厅',
 W31:'西武器库',W33:'水站',E31:'东邮局',W23:'西药房',E21:'东机房',E23:'东药房',
 W13:'西医院',E11:'东加速站',E13:'东武器库'
};
for(const [k,name] of Object.entries(landmarks)) rooms[k].name=name;
const cooling=(power,ferry)=>['跨塔',power&&'去通电房',ferry&&'去发船的码头'].filter(Boolean).join('、').replace(/、([^、]+)$/,'或$1');
function duetText(id,power=true,ferry=true,me={},last=false){
 const otherRoom=id==='W73'?'E21 东机房':'W73 西机房';
 if(me.syncUsed&&me.soloUsed)return '你的两次奖励都已用完，仍可帮另一座塔的玩家。';
 if(me.syncUsed)return '合作奖励已用完。用单人奖励，水和粮合计只交 1 张。';
 const together=otherRoom+' 也有人时，双方免交水粮。';
 const alone=me.soloUsed?'单人奖励已用完。':'对面没人时，水和粮合计只交 1 张。两种奖励各限一次。';
 return together+alone+(last?'':'合作后下轮要'+cooling(power,ferry)+'降温，否则扣 1 血。');
}
for(const k of ['W73','E21'])rooms[k].text=duetText(k);
const docks={W53:'E41',E41:'W53'};
const items={
 rope:{name:'飞钩',text:'跨塔还差 1～3 步时自动补足。使用当轮，水和粮合计最多交 1 张。'},
 cloak:{name:'烟雾弹',text:'最多抵挡 4 点战斗伤害，挡不住毒气和吸血。'},
 flask:{name:'罐头',text:'抵 1 张水或粮。两样都没有时，只扣 1 血。'},
 whistle:{name:'吸血哨',text:'战后从同房战力最高的对手身上吸取 1 血。战力相同，选座号小的。'}
};
const keys=Object.keys(items);
for(const [k,name] of [['W21','西夜市'],['E61','东夜市']])put(k,name,'market','可挑一件随身道具，下轮起可用。每人每局限领一次，替换旧道具。');
for(const [k,name] of [['W53','西码头'],['E41','东码头']])put(k,name,'dock','在发船码头，水和粮合计最多交 1 张。轮末还活着就乘船过塔，下轮从对岸出发。');
const morgues={W:'W51',E:'E53'};
const cache=new Map();
function graph(bridges,shadow=false){
 const key=(shadow?'shadow:':'')+bridges.join();
 if(cache.has(key))return cache.get(key);
 const net=Object.fromEntries(ids.map(k=>[k,[]])),result={};
 function link(a,b){net[a].push(b);net[b].push(a)}
 for(let n=1;n<=8;n++){
  for(let t of 'WE'){
   link(t+n+1,t+n+2);link(t+n+2,t+n+3);
   if(n<8)link(t+n+2,t+(n+1)+2);
   if(shadow&&n<8)for(const col of [1,3])link(t+n+col,t+(n+1)+col);
  }
  if(bridges.includes(n))link('W'+n+3,'E'+n+1);
 }
 for(const a of ids){
  const list=[a],dist=result[a]={[a]:[]};
  for(const b of list)for(const c of net[b])if(!dist[c]){
    dist[c]=dist[b].concat(c);list.push(c)
  }
 }
 cache.set(key,result);return result;
}
const path=(a,b,bridges,shadow=false)=>graph(bridges,shadow)[a][b].slice();
const sectors=Array.from(new Set(ids.map(k=>k.slice(0,2))));
const styles=['均衡','补给','探险','稳健','对抗'];
const check=(ok,msg)=>{if(!ok)throw new Error(msg)};
function random(seed){
 let n=seed>>>0;
 return ()=>{
  n=(n+0x6d2b79f5)>>>0;
  let v=n;v=Math.imul(v^v>>>15,v|1);v^=v+Math.imul(v^v>>>7,v|61);
  return ((v^v>>>14)>>>0)/4294967296;
 };
}
function shuffle(values,rnd){
 const a=values.slice();
 for(let i=a.length-1;i>0;i--){
  let j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]];
 }
 return a;
}
function cycle(values,rnd){
 const a=shuffle(values,rnd),b=shuffle(values,rnd);
 if(a[2]===b[0])b.reverse();
 return a.concat(b);
}
const other=t=>t==='E'?'W':'E';
const zone=k=>k.slice(0,2);
const cap=x=>Math.min(10,x);
const title=z=>(z[0]==='W'?'西塔':'东塔')+z[1]+' 层';
function makeDay(g,i){
 if(i>6)return null;
 const {cfg,board}=g,bridges=cfg.dynamic?[1,g.lower[i-1],g.upper[i-1],8]:[1,3,6,8],power=[];
 if(cfg.power)for(const t of 'WE'){
  let all=Object.keys(board).filter(k=>k[0]===t&&board[k].powered);
  let fresh=all.filter(k=>!g.now?.power.includes(k)&&(!g.gas.includes(zone(k))||board[k].kind==='shelter'));
  const pool=fresh.length?fresh:all;
  power.push(pool[Math.floor(random(cfg.seed+8500+i*7+(t==='W'?1:0))()*pool.length)]);
 }
 const ferry=cfg.ferry&&i<6?((i+cfg.seed)%2?'W53':'E41'):'';
 const market=cfg.gear&&i<6?shuffle(keys,random(cfg.seed+6107+i*29)):[];
 // Announce the targets with the forecast. New gas or a stock shortage never
 // moves a target after it has been announced.
 const bounties=[];
 if(cfg.bounty&&i<6){
  for(const t of 'WE'){
   const eligible=Object.keys(board).filter(k=>k[0]===t&&board[k].kind!=='morgue'&&!g.gas.includes(zone(k)));
   const fresh=eligible.filter(k=>!g.now?.bounties?.includes(k)&&!power.includes(k)&&
    (!board[k].take||g.stock[k].length));
   const pool=fresh.length?fresh:eligible;
   if(pool.length)bounties.push(pool[Math.floor(random(cfg.seed+44873+i*37+(t==='W'?1:0))()*pool.length)]);
  }
 }
 return {bridges,power,extra:0,ferry,market,bounties};
}
// [strength, speed, capacity]. Shuffle separately from starting rooms and gear.
const builds=[[5,3,2],[4,4,2],[3,5,2],[4,3,3],[3,4,3],[5,4,1],[3,3,4],[2,6,2],[5,2,3],[4,5,1]];
// Only movement before combat counts. A later ferry, temporary speed or a hook cannot raise base speed.
function dodge(base,cross,freeBuild=true){
 if(!freeBuild)return base===5?(cross?2:1):0;
 return base<4?0:Math.min(2,base-4)+Number(cross);
}
// A shared starting room is public. Occupants, builds and solo starts stay private.
function openingRooms(people){
 return {sites:spawn.filter(room=>people.filter(p=>p.origin===room).length>1)};
}
const economyOptions=['bounty','delivery','traffic','rush','boat','order'];
function checkBuild({strength,speed,load}){
 // The twin config reserves "power" for its facility power switch.
 const error=genes.allocationError({power:strength,speed,load},{brief:true});
 check(!error,error);
}
function participant(g,id){
 check(Number.isSafeInteger(id)&&id>=1&&id<=g.people.length,'玩家编号无效');
 return g.people[id-1];
}
// Live setup is sealed once, after all players have chosen. No preview of
// other players' starts or engineer assignment while builds can still change.
function configure(g,id,setup){
 check(g.cfg.multiplayer&&!g.opening&&!g.ended,'不在开局准备阶段');
 const p=participant(g,id);
 check(setup&&spawn.includes(setup.start),'出生点无效');
 checkBuild(setup);
 const {strength,speed,load,start,item}=setup;
 const equipped=g.cfg.gear&&load>0;
 check(!equipped||keys.includes(item),'未知的起始道具');
 Object.assign(p,{origin:start,loc:start,power:strength,base:speed,speed,load,item:equipped?item:''});
 return p;
}
function open(g){
 if(g.cfg.multiplayer&&!g.opening){
  g.opening=openingRooms(g.people);
  // No movement, draw, dodge or item activation at birth. The allocation
  // budget and mandatory speed cap the strength gap at 9, below initial HP.
  for(const site of g.opening.sites){
   const group=g.people.filter(p=>p.origin===site);
   const best=Math.max(...group.map(p=>p.power));
   for(const p of group){
    p.birthLoss=best-p.power;
    p.hp-=p.birthLoss;
   }
  }
  if(g.cfg.engineer){
   const chosen=Math.floor(random(g.cfg.seed+29347)()*g.people.length);
   g.people[chosen].slots=2;
  }
 }
 return g;
}
function makeBoard(cfg={},live=true){
 const board={...(cfg.draft?draftRooms:cfg.prior?priorRooms:rooms)};
 if(live)for(const id of ['W31','E13']){
  board[id]={...board[id],text:'抽 1 把武器。每把刀或手枪都加 2 点战力，可以叠加。'};
 }
 if(cfg.shadowPaths??(cfg.freeBuild!==false&&!cfg.draft&&!cfg.prior))for(const [tower,k] of Object.entries(morgues)){
  board[k]={kind:'morgue',name:(tower==='W'?'西':'东')+'停尸间',text:'在这座塔阵亡，下轮以暗影身份从这里出发。活人停留没有额外效果。'};
 }
 if(cfg.oneCoin===false&&!cfg.draft&&!cfg.prior)board.W61={...board.W61,text:forgeText(2),forgeWeight:1};
 if(cfg.ferry===false){delete board.W53;delete board.E41}
 if(cfg.gear===false){delete board.W21;delete board.E61}
 return board;
}
function create(params={}){
 const cfg={seed:9870,n:10,dynamic:true,power:true,gas:!params.multiplayer,engineer:true,human:true,start:'W32',speed:4,draft:false,prior:false,unlimited:false,repeatSync:false,ferry:true,gear:true,heat:true,item:'rope',
  mask:false,auction:false,scout:true,economy:false,oneCoin:true,freeBuild:true,...params};
 check(Number.isInteger(cfg.seed)&&Number.isInteger(cfg.n)&&cfg.n>=2&&cfg.n<=14,'人数限 2 至 14，种子须为整数');
 check(spawn.includes(cfg.start),'出生点无效');
 cfg.freeBuild=cfg.freeBuild===true&&!cfg.draft&&!cfg.prior;
 cfg.opening=cfg.opening??cfg.freeBuild;
 cfg.shadowPaths=cfg.shadowPaths??cfg.freeBuild;
 if(!cfg.freeBuild){
  check([3,4,5].includes(cfg.speed),'旧版速度无效');
  cfg.load=2;cfg.strength=8-cfg.speed;
 }else{
  // Power is the facility switch. Never treat that boolean as player strength.
  if(!('load' in params))cfg.load=2;
  if(!('strength' in params))cfg.strength=10-cfg.speed-cfg.load;
  checkBuild(cfg);
 }
 if(cfg.draft||cfg.prior){cfg.gear=false;cfg.ferry=false;cfg.heat=false;cfg.mask=false;cfg.auction=false}
 if(cfg.auction)cfg.engineer=false;
 cfg.economy=!!(cfg.auction&&cfg.economy);
 for(const key of economyOptions)cfg[key]=cfg.economy&&cfg[key]!==false;
 cfg.boat=cfg.boat&&cfg.ferry;
 cfg.order=cfg.order&&cfg.gear;
 cfg.oneCoin=cfg.oneCoin===true&&!cfg.draft&&!cfg.prior;
 check(!cfg.gear||keys.includes(cfg.item),'未知的起始道具');
 const board=makeBoard(cfg,!!cfg.multiplayer);
 const g={cfg,board,round:1,gas:[],results:[],ranks:[],ended:false,decisions:[],people:[],stock:{},log:[],last:[],reported:[],
   lower:cycle([2,3,4],random(cfg.seed+192)),upper:cycle([5,6,7],random(cfg.seed+991))};
 for(const [i,k] of ids.entries())if(board[k]?.take)g.stock[k]=shuffle(board[k].cards,random(cfg.seed+440+i*23));
 const kit=shuffle(keys,random(cfg.seed+8187));
 const seats=shuffle(spawn,random(cfg.seed+220)),mix=shuffle(styles,random(cfg.seed+312)),speeds=shuffle([3,4,5],random(cfg.seed+128));
 const rng=random(cfg.seed+5371);
 const pool=cfg.freeBuild?[...shuffle(builds,rng),...shuffle(builds,rng)]:[];
 const birth=random(cfg.seed+19067);
 for(let i=0;i<cfg.n;i++){
   const player=!i&&cfg.human,start=player?cfg.start:cfg.opening?spawn[Math.floor(birth()*spawn.length)]:seats[i%6],s=speeds[i%3];
   const [power,base,load]=player?[cfg.strength,cfg.speed,cfg.load]:cfg.freeBuild?pool[i]:[8-s,s,2];
   g.people.push({id:i+1,loc:start,origin:start,hp:10,base,speed:base,power,load,bag:[],shadow:false,blood:0,
    item:cfg.gear&&load?(!i&&cfg.human?cfg.item:kit[i%kit.length]):'',traded:false,heat:false,
    boost:false,revived:false,parcel:'',express:false,meals:[],forged:false,style:mix[i%mix.length],
    maskUntil:0,maskTaken:false,cash:cfg.economy?6:cfg.auction?10:0,scout:null,
    earned:{bounty:false,delivery:false,bridge:false},ordered:false,sponsored:0,
    empty:[],slots:i===0&&cfg.engineer&&!cfg.multiplayer?2:0});
 }
 if(cfg.opening&&!cfg.multiplayer)g.opening=openingRooms(g.people);
 g.now=makeDay(g,1);g.next=makeDay(g,2);return g;
}
function options(g,p){
 return !p.shadow&&p.slots&&g.next?[2,3,4,5,6,7].filter(i=>!g.next.bridges.includes(i)):[];
}
const updated=g=>!g.cfg.draft&&!g.cfg.prior;
const depleted=g=>updated(g)?Object.keys(g.stock).filter(k=>!g.stock[k].length&&!g.now.power.includes(k)):[];
const publicPlayers=g=>g.people.map(({id,hp,shadow,style})=>({id,hp,shadow,style}));
function view(g,id=1){
 const p=id===0?undefined:participant(g,id);
 // A public result must never inherit the first player's logs or wallet.
 const results=g.results.map(({round,news,now,gas},i)=>{
  const result={round,news,now,gas};
  if(!p)return result;
  const t=g.log[i].turns[id-1];
  return {...result,sailed:t.sailed,loc:t.loc,from:t.from,path:t.path,log:t.events,hp:t.hp,
   ...(g.cfg.auction?{cash:t.cash,ledger:t.ledger}:{}),...(t.morgue?{morgue:t.morgue}:{})};
 });
 const toggles=economyFlags(g.cfg);
 return JSON.parse(JSON.stringify({round:g.round,ended:g.ended,empty:depleted(g),me:p,now:g.now,next:g.next,gas:g.gas,gasDamage:damage(g.round),
  slots:p?.slots,options:p?options(g,p):[],lots:p?lots(g,p):[],canScout:p?scoutable(g,p):[],economy:g.cfg.economy,freeBuild:g.cfg.freeBuild,oneCoin:g.cfg.oneCoin,
  ...toggles,opening:g.opening,players:publicPlayers(g),results,ranks:g.ranks,replay:g.ended?g.log:[]}));
}
const isWeapon=card=>card==='手枪'||card==='刀';
const combatPower=p=>p.power+2*p.bag.filter(isWeapon).length;
// Offline recordings only counted the strongest weapon.
const strength=(g,p)=>g.cfg.multiplayer?combatPower(p):p.power+(p.bag.includes('手枪')?3:p.bag.includes('刀')?2:0);
const canEat=(p,k,r,cfg)=>r>1&&(cfg.draft||!p.meals.includes(k[0]));
function effect(g,k){
 const room=g.board[k];return room?.kind||'ordinary';
}
function missing(p){return +!p.bag.includes('水')+ +!p.bag.includes('粮')}
function supply(g,p,k){
 if(g.round===1||p.revived||p.parcel===k[0])return 0;
 if(effect(g,k)==='canteen'&&canEat(p,k,g.round,g.cfg))return 0;
 return missing(p);
}
const boostOf=p=>p.boost?Math.max(10,p.speed):p.speed;
const canUseFlask=(v,to)=>v.round>1&&!v.me.revived&&v.me.parcel!==to[0];
function usable(v,to){
 const {me:p,now}=v;
 if(!p||!p.item||p.shadow||v.ended||!ids.includes(to)||p.loc===to)return false;
 if(p.item==='flask'){
  const kind=rooms[to]?.kind;
  return canUseFlask(v,to)&&now.ferry!==to&&!(kind==='shelter'&&now.power.includes(to))&&
   !(kind==='sync'&&!p.soloUsed)&&!(kind==='canteen'&&canEat(p,to,v.round,v.rules||{}));
 }
 if(p.item==='rope'){
  const d=graph(now.bridges)[p.loc][to].length-boostOf(p);
  return to[0]!==p.loc[0]&&d>0&&d<=3;
 }
 return true;
}
function offer(v,to){
 if(!v.me?.load||v.ended||v.me.shadow||v.me.traded||v.round>=6||rooms[to]?.kind!=='market')return [];
 return to==='W21'?v.now.market.slice(0,2):v.now.market.slice(2);
}
function equip(g,p,to){
 const v={me:p,now:g.now,round:g.round};
 const kind=g.board[to]?.kind;
 const use=usable(v,to)&&(p.item!=='whistle'||p.hp<10||g.round>=5)&&(p.item!=='flask'||(supply(g,p,to)>0&&
   (g.round===6||p.hp<=4||missing(p)===2&&!['depot','water','food','sync','pilot','dock'].includes(kind))));
 const picks=offer(v,to);
 const take=!p.item||use?['flask','cloak','whistle','rope'].find(k=>picks.includes(k))||'':'';
 return {use,take};
}
const hot=(g,k)=>g.now.power.includes(k);
const cloneDay=day=>day&&({...day,bridges:[...day.bridges],power:[...day.power],bounties:[...day.bounties]});
// Planners can read only public information plus a single private sheet.
// Only a paid scout report can affect a planner's knowledge of the stock order.
function economyFlags({bounty,delivery,traffic,rush,boat,order}){
 return {bounty,delivery,traffic,rush,boat,order};
}
function knowledge(g){
 return {cfg:{...economyFlags(g.cfg),multiplayer:g.cfg.multiplayer,draft:g.cfg.draft,prior:g.cfg.prior,unlimited:g.cfg.unlimited,gas:g.cfg.gas,mask:g.cfg.mask,economy:g.cfg.economy,freeBuild:g.cfg.freeBuild,oneCoin:g.cfg.oneCoin,shadowPaths:g.cfg.shadowPaths},cleared:depleted(g),board:g.board,gas:g.gas,now:g.now,next:g.next,round:g.round,
   reported:g.reported,living:g.people.filter(p=>!p.shadow).length,peopleCount:g.people.length};
}
function value(g,p,k){
 const room=g.board[k]?.kind==='morgue'?null:g.board[k],kind=room?.kind,final=g.round===6,up=hot(g,k);
 const left=supply(g,p,k),need=g.round===1?0:missing(p),cross=k[0]!==p.loc[0];
 const power=strength(g,p),empty=(updated(g)?g.cleared.includes(k):p.empty.includes(k))&&!(up&&['pharmacy','depot'].includes(kind));
 const base=g.gas.includes(zone(k))&&kind!=='shelter'&&!p.revived&&!p.maskUntil?(p.boost ? 0.45:1)*damage(g.round):0;
 let score=-base-left;
 if(g.cfg.mask&&kind==='shelter'&&!final&&!p.shadow&&!p.maskTaken)score+=.65;
 if(p.heat&&!cross&&!up&&g.now.ferry!==k)score-=1;
 if(p.item==='flask'&&left&&kind!=='canteen'&&(final||p.hp<=4))score+=.75;
 if(p.shadow){
  if(!g.cfg.shadowPaths)return (room?1:0)+(kind==='canteen'||kind==='pharmacy'?1.1:0)+(up ? 0.6:0);
  // Predict popular destinations from the same signals the human can see.
  return (room?1:0)+(kind==='canteen'||kind==='pharmacy'?1.1:0)+
   (up ? .6:0)+(g.now.bounties.includes(k) ? .4:0)-(empty?1.3:0)-(base?1.6:0);
 }
 if(g.cfg.economy&&!final){
  const needMoney=p.cash<4;
  if(g.cfg.bounty&&!p.earned.bounty&&g.now.bounties.includes(k))score+=needMoney?1.15:.72;
  if(g.cfg.delivery&&!p.earned.delivery&&p.parcel===k[0])score+=needMoney ? .35 : .18;
  if(g.cfg.boat&&kind==='dock'&&docks[k]===g.now.ferry&&p.cash>=3&&g.next){
   const dest=docks[k],row=graph(g.next.bridges)[dest];
   if(g.next.power.some(x=>row[x].length>0&&row[x].length<=p.base&&!g.gas.includes(zone(x))))score+=.85;
  }
 }
 if(p.scout?.round===g.round&&p.scout.to===k){
  const cards=p.scout.cards;
  const useful=cards.some(c=>c==='药片'&&(p.hp<10||left>0)||c==='肾上腺素'&&!final||
   (c==='水'||c==='粮')&&left&&!p.bag.includes(c)||c==='手枪'&&!p.bag.includes('手枪')||c==='金条');
  score+=useful ? .5 : -1.6;
 }
 if(empty)score-=.4;
 if(!empty&&(p.load||!room?.take))switch(kind){
  case 'surgery':score+=Math.min(Math.max(0,10-p.hp),up?2.45:.85);break;
  case 'pharmacy':
   score+=updated(g) ? 0.2+Math.min(1.9,Math.max(10-p.hp+left,final?0:1.15))+(up ? 0.16:0):.3+Math.min(2.4,Math.max(10-p.hp+left,final?0:1.45))+(up ? 0.4:0);
   break;
  case 'depot':score+=.85+.48*left+(up ? 0.3:0);break;
  case 'armory':score+=final ? 0.2:power>p.power ? 0.12:1.36;break;
  case 'water':case 'food':score+=p.bag.includes(kind==='water'?'水':'粮') ? 0.03:left||!final?1.23:.05;break;
  case 'vault':score+=p.bag.filter(x=>x==='金条').length>=2 ? 0.05:final?1.36:.94;break;
  case 'forge':
   if(!p.forged&&updated(g)&&!p.meals.includes(k[0])&&p.hp>2)score+=(final?1.83:1.37)*(room.forgeWeight??1);
   else if(!updated(g)&&!p.forged&&p.bag.some(x=>x!=='金条'))score+=.68;
   break;
  case 'pilot':score+=updated(g)?Math.min(1,left)+(final?0:.71):final?0:.54;break;
  case 'sync':score+=Math.min(left,p.soloUsed ? (p.syncUsed ? 0 : .65) : 1.32);break;
  case 'shelter':if(up&&left)score+=1;break;
  case 'market':if(p.load&&!p.traded&&g.now.market.length&&!p.item)score+=1.59;break;
  case 'dock':if(g.now.ferry===k)score+=.79+Math.min(left,1);break;
  case 'parcel':if(!final)score+=1.19+(up ? 0.55:0);break;
 }
 if(updated(g)&&cross&&dodge(p.base,cross,g.cfg.freeBuild))score+=.18;
 if(updated(g)&&kind==='parcel'&&!final&&p.parcel!==k[0])score+=.18;
 if(p.express&&p.parcel===k[0])score+=Math.min(1,10-p.hp+left);
 if(room&&g.reported.includes(k))score+=power>=6 ? 0.16:-.27;
 if(kind==='canteen'&&canEat(p,k,g.round,g.cfg)&&need)score+=power>=6 ? 0.14:-.18;
 if(g.next&&!final&&room){
  // Look for a reachable powered room tomorrow. Reward a delivery only when feasible.
  const nextMap=graph(g.next.bridges)[k],reach=p.base+(kind==='pilot'?2:kind==='parcel'&&!g.cfg.draft?1:0);
  let possible=false;
  for (const b of g.next.power)if(k!==b&&nextMap[b].length<=reach&&!g.gas.includes(zone(b))){
   possible=true;break
  }
  if(possible)score+=.25;
  if(kind==='parcel'&&!ids.some(b=>b[0]!==k[0]&&nextMap[b].length<=reach&&!g.gas.includes(zone(b))))score-=1.6;
 }
 if(p.load&&p.style==='补给'&&['depot','water','food','pharmacy'].includes(kind))score+=.36;
 if(p.style==='探险')score+=(cross ? 0.6:0)+(up ? 0.3:0);
 if(p.style==='稳健')score+=kind==='shelter' ? 0.32:!left&&need ? 0.2:0;
 if(p.style==='对抗')score+=p.load&&kind==='armory'&&power===p.power ? 0.9:kind==='canteen'&&power>=6 ? 0.33:0;
 return score;
}
function plan(g,p,rnd){
 const row=graph(g.now.bridges,g.cfg.shadowPaths&&p.shadow)[p.loc],speed=boostOf(p);
 let best=-Infinity,to;
 for(const k of ids){
  const hook=p.item==='rope'&&k[0]!==p.loc[0]&&row[k].length>speed;
  if(k===p.loc||row[k].length>speed+(hook?3:0))continue;
  const score=value(g,p,k)+rnd()*(p.style==='探险'?1.75:1.3)-.035*row[k].length+(hook?(g.round===1?-.55:.25):0);
  if(score>best){best=score;to=k}
 }
 let bridge=0;
 if(options(g,p).length){
  const candidates=options(g,p).map(i=>{
   const links=g.next.bridges.concat(i);
   const across=ids.filter(k=>g.board[k]&&g.board[k].kind!=='morgue'&&k[0]!==to[0]&&!g.gas.includes(zone(k)));
   const extra=across.filter(k=>graph(links)[to][k].length<=p.base&&graph(g.next.bridges)[to][k].length>p.base);
   return [i,extra.length+extra.filter(k=>g.next.power.includes(k)).length*2];
  }).sort((a,b)=>b[1]-a[1]);
  if(candidates[0][1]&&(g.round>=4||candidates[0][1]>=2))bridge=candidates[0][0];
 }
 return {to,bridge,...equip(g,p,to)};
}
// Whole-floor votes use W as the canonical key. Earlier saves can contain
// an E vote from a bot, which counts for the same floor.
const voteKey=(g,z)=>(g.cfg||g.rules)?.gas===false?'W'+z[1]:z;
function voteOptions(g){
 const unavailable=g.gas.map(z=>voteKey(g,z));
 return sectors.filter(z=>z===voteKey(g,z)&&!unavailable.includes(z));
}
function validateVote(g,id,vote=''){
 checkRound(g);
 const p=participant(g,id);
 if(p.shadow){check(vote==='','暗影不能投票');return ''}
 const options=voteOptions(g);
 if(!options.length){check(vote==='','已无可投区域');return ''}
 check(vote!=='','请先提交本轮毒气票');
 check(sectors.includes(vote)&&options.includes(voteKey(g,vote)),'请选择未受毒气影响的区域');
 return voteKey(g,vote);
}
function ballot(g,to,rnd,live){
 // Offline simulations historically sampled both towers even in floor mode.
 const available=live?voteOptions(g):sectors.filter(z=>!g.gas.includes(z));
 const own=voteKey(g,zone(to)),safe=available.filter(k=>voteKey(g,k)!==own);
 const same=(a,k)=>live?voteKey(g,zone(a))===k:zone(a)===k;
 return safe.map(k=>[k,rnd()*2+g.now.power.filter(a=>same(a,k)).length*.49+g.reported.filter(a=>same(a,k)).length*.32])
  .sort((a,b)=>b[1]-a[1])[0]?.[0]||(live&&available[0])||'';
}
function dose(p,amount,why){
 const before=p.hp;
 p.hp=Math.max(p.boost?1:0,cap(p.hp+amount));
 const delta=p.hp-before;
 p.log.push(why+(delta?' '+(delta>0?'+':'')+delta+' 血':' · 生命不变'));
}
function consume(p,item){
 const index=p.bag.indexOf(item);
 if(index<0)return false;
 p.bag.splice(index,1);return true;
}
function trim(g,p,keep){
 if(p.bag.length<=p.load)return;
 const seen=new Set(),v=p.bag.map(k=>{
  const same=seen.has(k);seen.add(k);
  const price={'水':same?1:6,'粮':same?1:6,'药片':10,'金条':g.round===6?7:4.5,'刀':!g.cfg.multiplayer&&(same||p.bag.includes('手枪'))?0:5,'手枪':same?(g.cfg.multiplayer?5:0):8,'肾上腺素':g.round===6?0:4};
  const protect=keep==='gold'&&k==='金条'||keep==='weapon'&&isWeapon(k)||keep==='ration'&&!same&&['水','粮'].includes(k);
  return {k,v:price[k]+(protect?15:0)};
 });
 p.bag=v.sort((a,b)=>b.v-a.v).map(o=>o.k);
 p.log.push('超重，放弃 '+p.bag.splice(p.load).join('、'));
}
// Pool funding is independent of gold bars and commemorative coins.
const scoutPrice=3;
function lots(g,p){
 if(!g.cfg.auction||g.ended||!g.next||p.shadow||!p.cash||![2,4].includes(g.round))return [];
 return [2,3,4,5,6,7].filter(level=>!g.next.bridges.includes(level));
}
function refill(g,k){
 if(!hot(g,k)||!g.board[k]?.take)return [];
 return effect(g,k)==='depot'?['水','粮']:['药片'];
}
function scoutable(g,p){
 if(!g.cfg.auction||!g.cfg.scout||g.ended||g.round<3||p.shadow||p.scout||p.cash<scoutPrice)return [];
 const distance=graph(g.now.bridges)[p.loc];
 return Object.keys(g.stock).filter(k=>k!==p.loc&&['pharmacy','depot'].includes(effect(g,k))&&
  (g.stock[k].length||hot(g,k))&&distance[k].length<=boostOf(p)+(p.item==='rope'&&k[0]!==p.loc[0]?3:0));
}
function scoutReport(g,to){
 return {round:g.round,to,cards:refill(g,to).concat(g.stock[to]).slice(0,2)};
}
function buyReport(p,report){
 p.cash-=scoutPrice;
 p.scout=report;
}
function scout(g,to,id=1){
 const p=participant(g,id);
 check(scoutable(g,p).includes(to),'当前无法查看该房间库存');
 buyReport(p,scoutReport(g,to));
}
// The same service menu is used by the UI, order validation and the bots.
const rush={id:'rush',name:'优先搜集',price:2,text:'多人抢物资时先抽。多人购买时按行动顺序抽取。独自到场或没抽到牌不扣钱。'};
const boat={id:'boat',name:'叫船',price:3,text:'从靠岸码头反向过塔。照常交水粮，活到轮末才乘船扣款。'};
const orders=Object.fromEntries(keys.map(k=>[k,{id:'order:'+k,name:'送货 · '+items[k].name,price:4,
 text:items[k].text+' 活到轮末才收货扣款，替换旧道具，下轮可用。每局限一次。'}]));
function services(v,to){
 const p=v.me;
 if(!v.economy||v.ended||!p||p.shadow||to===p.loc||!ids.includes(to))return [];
 const reachable=boostOf(p)+(p.item==='rope'&&p.loc[0]!==to[0]?3:0);
 if(graph(v.now.bridges)[p.loc][to].length>reachable)return [];
 const list=[],room=rooms[to];
 if(v.rush!==false&&p.load&&room?.take&&!v.empty.includes(to))list.push(rush);
 if(v.round<6){
  if(v.boat!==false&&v.now.ferry&&docks[to]===v.now.ferry)list.push(boat);
  if(v.order!==false&&p.load&&!p.ordered&&room?.kind!=='market'){
   const offset=to[0]==='W'?0:2;
   for(const k of v.now.market.slice(offset,offset+2))list.push(orders[k]);
  }
 }
 return list;
}
function serviceMenu(d,p,to){
 return services({me:p,economy:d.cfg.economy,rush:d.cfg.rush,boat:d.cfg.boat,order:d.cfg.order,now:d.now,empty:d.cleared,round:d.round},to);
}
function chooseService(d,p,move){
 if(!d.cfg.economy||p.shadow||p.cash<2)return;
 const options=serviceMenu(d,p,move.to).filter(x=>x.price<=p.cash);
 const candidates=options.filter(x=>x.id.startsWith('order:'));
 if(options.includes(boat))return boat;
 const contested=hot(d,move.to)||d.reported.includes(move.to)||d.now.bounties.includes(move.to);
 if(p.load&&options.includes(rush)&&(contested||d.round>=5||p.hp<=4||p.style==='对抗'))return rush;
 if(candidates.length&&(!p.item||move.use&&p.item==='rope')){
  const wants=p.hp<=5||d.round===5?['flask','cloak','whistle','rope']:
   p.base===3?['rope','whistle','flask','cloak']:['whistle','cloak','flask','rope'];
  return candidates.sort((a,b)=>wants.indexOf(a.id.slice(6))-wants.indexOf(b.id.slice(6)))[0];
 }
}
function pay(p,item){
 check(p.cash>=item.price,'金币不足');
 p.cash-=item.price;
 p.ledger.push({name:item.name,delta:-item.price});
 p.stats.service=item.id;p.stats.cost=item.price;
 p.log.push(item.name+' −'+item.price+' 金币');
}
function reward(p,kind,name,coins){
 if(p.earned[kind])return;
 p.earned[kind]=true;p.cash+=coins;
 p.ledger.push({name,delta:coins});
 p.stats.income=(p.stats.income||0)+coins;
 p.log.push(name+' +'+coins+' 金币');
}
function crossed(p,floor){
 return p.walk.some((k,i)=>Number(k[1])===floor&&k[0]!== (p.walk[i-1]||p.from)[0]);
}
function settleIncome(g,actors){
 const {now,round}=g;
 for(const p of actors){
  if(p.hp>0&&round<=5){
   if(g.cfg.bounty&&now.bounties.includes(p.loc))reward(p,'bounty','到达悬赏房',3);
   if(g.cfg.delivery&&p.stats.delivery)reward(p,'delivery','跨塔送件',2);
   if(g.cfg.traffic&&p.sponsored&&p.sponsored===now.extra&&actors.some(q=>p!==q&&crossed(q,now.extra))){
    reward(p,'bridge','有人走了你出资的桥',2);
   }
  }
 }
 // Only the immediately following round can earn the traffic reward.
 for(const p of g.people)p.sponsored=g.cfg.traffic&&p.stats.paid&&p.hp>0?p.stats.level:0;
}
// Compare new routes from the intended landing. Never look at another seat's move.
function pledge(g,d,p,to,service){
 const levels=lots(g,p);
 if(!levels.length)return {};
 const at=to===d.now.ferry||service===boat?docks[to]:to,kind=effect(d,to);
 const speed=p.base+(kind==='pilot'?2:kind==='parcel'?1:0);
 const usual=graph(d.next.bridges)[at],rng=random((g.cfg.seed*111+g.round*9191+p.id*377)^0x3be3829);
 let best=0,level=0;
 for(const floor of levels){
  const extra=graph(d.next.bridges.concat(floor).sort((a,b)=>a-b))[at];
  let score=0;
  for(const k of Object.keys(d.board)){
   if(effect(d,k)==='morgue'||usual[k].length<=speed||extra[k].length>speed||d.cleared.includes(k))continue;
   if(d.gas.includes(zone(k))&&effect(d,k)!=='shelter'&&p.maskUntil<=d.round)continue;
   score+=1+Number(d.next.power.includes(k))+Number(p.hp<8&&effect(d,k)==='pharmacy');
  }
  if(score)score+=rng()*.2;
  if(score>best){best=score;level=floor}
 }
 if(!level)return {};
 const reserve=g.cfg.scout&&!p.scout&&p.style!=='对抗'&&p.style!=='探险'?
  (g.cfg.economy?Math.min(scoutPrice,Math.max(0,p.cash-1)):scoutPrice):0;
 const bid=Math.min(Math.max(0,p.cash-reserve),Math.max(1,Math.round(best*2+(rng()-.5)*4)));
 return bid?{bid,level}:{};
}
function botMove(g,p,data=knowledge(g)){
 const move=botAction(g,p,data);
 if(g.cfg.multiplayer&&!p.shadow)move.vote=ballot(data,move.to,random(g.cfg.seed*111+g.round*9191+(100+p.id)*377),true);
 return move;
}
function botAction(g,p,data){
 const pick=who=>plan(data,who,random(g.cfg.seed*111+g.round*9191+p.id*377));
 let move=pick(p);
 if(!g.cfg.auction||p.shadow)return move;
 let who=p;
 // First choose a target without knowing any stock. Only then commit to the purchase.
 if(p.load&&scoutable(g,p).includes(move.to)&&!hot(g,move.to)&&(p.hp<=7||g.round>=4)&&
    !(g.cfg.economy&&p.cash<5&&(p.hp<=4||data.reported.includes(move.to)||g.round===6))){
  who={...p};
  buyReport(who,scoutReport(g,move.to));
  move=pick(who);
 }
 const service=chooseService(data,who,move);
 if(service)who={...who,cash:who.cash-service.price};
 return {...move,...pledge(g,data,who,move.to,service),inspect:who.scout?.round===g.round?who.scout.to:'',
  ...(service?{service:service.id}:{})};
}
function fund(g,moves,news){
 if(!g.cfg.auction||![2,4].includes(g.round))return;
 const totals=new Map();
 for(const {level,bid} of moves)if(bid)totals.set(level,(totals.get(level)||0)+bid);
 if(!totals.size){news.push('无人出资，下轮不加桥');return}
 const high=Math.max(...totals.values());
 const tied=[...totals.keys()].filter(k=>totals.get(k)===high).sort((a,b)=>a-b);
 const winner=tied[Math.floor(random(g.cfg.seed*73+g.round*3217)()*tied.length)];
 g.next.bridges.push(winner);g.next.bridges.sort((a,b)=>a-b);g.next.extra=winner;
 news.push((tied.length>1?'最高金额并列，抽签选中 ':'集资成功 · ')+winner+' 层，共 '+high+' 金币，下轮通桥');
 moves.forEach(({level,bid},i)=>{
  if(!bid)return;
  const p=g.people[i],paid=level===winner;
  if(paid){
   p.cash-=bid;
   p.ledger.push({name:'集资开桥',delta:-bid});
  }
  p.stats.level=level;p.stats.bid=bid;p.stats.paid=paid?bid:0;
  p.log.push('支持 '+level+' 层 '+bid+' 金币，'+(paid?'已扣款':'未中选，不扣款')+'，剩 '+p.cash+' 金币');
 });
}
function checkRound(g){
 check(!g.ended,'已结算');
 check(!g.cfg.multiplayer||g.opening,'请先完成开局准备');
}
function validate(g,id,move){
 checkRound(g);
 return validatedMove(g,participant(g,id),move,knowledge(g));
}
function validatedMove(g,p,move,data){
  const {cfg,round,now}=g;
  check(move&&typeof move==='object'&&!Array.isArray(move),'请提交有效行动');
  check(ids.includes(move.to),'目的地无效');
  const {bid=0,level=0}=move;
  // On replay, reconstruct a paid preview without reserving or drawing cards.
  const paid=p.scout?.round===round?p.scout.to:'',inspect=move.inspect||paid;
  if(inspect&&inspect!==paid)check(scoutable(g,p).includes(inspect),'当前无法查看该房间库存');
  const {service=''}=move;
  check(typeof service==='string','请选择一项有效服务');
  const item=service&&serviceMenu(data,p,move.to).find(s=>s.id===service);
  check(!service||item,'这个房间无法使用该服务');
  const balance=p.cash-(inspect&&!paid?scoutPrice:0)-(item?item.price:0);
  check(Number.isSafeInteger(bid)&&bid>=0&&bid<=balance,'出资金额无效或余额不足');
  if(bid)check(lots(g,p).includes(level),'当前不能为该楼层出资');
  const {to,bridge=0,use=false,take=''}=move;
  if(cfg.multiplayer){
   check(typeof use==='boolean'&&typeof take==='string','道具选择无效');
   check([undefined,'','weapon','ration','gold'].includes(move.keep),'超重保留选项无效');
   check(Number.isSafeInteger(bridge)&&Number.isSafeInteger(level),'楼层无效');
   check(move.vote===undefined||typeof move.vote==='string','投票选项无效');
  }
  const v={me:p,round,now};
  // Keep previously submitted flask choices valid. The settlement consumes
  // one only if a ration is still owed after all room effects.
  check(!use||(p.item==='flask'&&!p.shadow?canUseFlask(v,to):usable(v,to)),'当前无法使用这件道具');
  check(!take||offer(v,to).includes(take),'夜市没有这件道具或次数已用完');
  const reach=boostOf(p)+(use&&p.item==='rope'?3:0);
  check(to!==p.loc&&graph(now.bridges,cfg.shadowPaths&&p.shadow)[p.loc][to].length<=reach,'本轮无法抵达 '+to);
  check(!bridge||options(g,p).includes(bridge),'架桥楼层不可用');
  let vote=move.vote||'';
  if(cfg.multiplayer){
   if(vote)vote=validateVote(g,p.id,vote);
  }else{
   vote=p.shadow?'':vote||ballot(data,to,random(cfg.seed*111+round*9191+(100+p.id)*377),false);
   if(vote)check(sectors.includes(vote)&&!g.gas.includes(vote),'请改投尚未受污染的分区');
  }
  return {to,bridge,vote,keep:move.keep,use,take,...(bid?{bid,level}:{}),...(inspect?{inspect}:{}),...(service?{service}:{})};
}
function step(g,choice,overrides={}){
 checkRound(g);
 const {cfg,people,round,board,now}=g,oldGas=g.gas.slice();
 const data=knowledge(g),news=[],actors=people.filter(p=>!p.shadow),shadows=people.filter(p=>p.shadow);
 const roll=i=>random((cfg.seed*111+round*9191+i*377)>>>0);
 // Validate every seat before the first mutation. A bad order cannot spend
 // another player's money or partially resolve the round.
 const moves=people.map((p,i)=>validatedMove(g,p,(i===0&&choice)||overrides[p.id]||botMove(g,p,data),data));
 g.decisions.push(cfg.multiplayer?moves:{...moves[0]});
 const engineer=moves.findIndex(m=>m.bridge);
 if(engineer>=0){
  const i=moves[engineer].bridge;g.next.bridges.push(i);g.next.bridges.sort((a,b)=>a-b);g.next.extra=i;
  people[engineer].slots--;news.push('工程师为下轮加开 '+i+' 层的桥');
 }
 const groups={},reports=new Set();
 const order=g.order?.length?actors.slice().sort((a,b)=>g.order.indexOf(a.id)-g.order.indexOf(b.id)):shuffle(actors,roll(21));
 for(const p of people){
  p.ledger=[];
  const chosen=moves[p.id-1].use?p.item:'';
  p.sailed='';
  p.log=[];p.stats={budget:boostOf(p)+(chosen==='rope'?3:0),item:chosen,power:now.power.includes(moves[p.id-1].to)};p.from=p.loc;p.loc=moves[p.id-1].to;
  p.walk=path(p.from,p.loc,now.bridges,cfg.shadowPaths&&p.shadow);p.wasShadow=p.shadow;
  p.morgue='';p.lastHp=p.hp;
  if(round===1&&g.opening)p.log.push('出生于 '+p.origin+(g.opening.sites.includes(p.origin)?' · 多人同房':' · 独自出生'));
  if(round===1&&p.birthLoss!==undefined)p.log.push('出生战斗 · '+(p.birthLoss?'扣 '+p.birthLoss+' 血，剩 '+p.hp+' 血':'未扣血'));
  p.log.push('抵达 '+p.loc+' '+(board[p.loc]?.name||'走廊'));
  const vote=moves[p.id-1].vote;
  if(cfg.multiplayer&&vote)p.log.push('毒气票 · '+(cfg.gas?title(vote):vote[1]+' 层'));
  const inspect=moves[p.id-1].inspect;
  if(inspect){
   if(!p.scout)buyReport(p,scoutReport(g,inspect));
   p.ledger.push({name:'查库存',delta:-scoutPrice});
   p.stats.inspected=inspect;
   p.log.push('花 3 金币查看'+board[inspect].name+'库存 · '+p.scout.cards.join('、'));
  }
  if(chosen==='rope'){p.stats.effective=true;p.log.push('消耗飞钩，跨塔补了 '+(p.walk.length-boostOf(p))+' 步')}
  if(!p.shadow)(groups[p.loc]??=[]).push(p);
 }
 fund(g,moves,news);
 for(const k of now.power)if(board[k].take)g.stock[k].unshift(...refill(g,k));
 // Preserve turn order within each priority group.
 if(cfg.economy)order.sort((a,b)=>Number(moves[b.id-1].service==='rush')-Number(moves[a.id-1].service==='rush'));
 for(const p of order){
  const k=p.loc,r=board[k];
  if(!r?.take)continue;
  const cards=g.stock[k].splice(0,r.take);
  if(moves[p.id-1].service==='rush'){
   if(cards.length&&groups[k].length>1)pay(p,rush);
   else p.log.push((cards.length?'无人争抢':'未抽到牌')+'，优先搜集不扣款');
  }
  if(!g.stock[k].length&&!p.empty.includes(k))p.empty.push(k);
  if(cards.length){p.bag.push(...cards);p.log.push('抽到 '+cards.join('、'))}
  else{p.stats.dry=true;p.log.push('库存已空')}
  trim(g,p,moves[p.id-1].keep);
 }
 const synced=Object.keys(groups).filter(k=>effect(g,k)==='sync').length===2;
 if(synced)news.push('两座机房合作成功');
 for(const [k,ps] of Object.entries(groups)){
  const kind=effect(g,k);
  if(kind==='surgery'&&ps.length===2){
   for(const p of ps){dose(p,4,'双人手术');p.stats.surgery=true}
   continue;
  }
  if(kind==='surgery'&&ps.length===1){
   if(hot(g,k))dose(ps[0],2,'通电单人手术');
   else ps[0].log.push('只有你一人，未施术');
  }
  if(kind==='surgery'&&ps.length>2)for(const p of ps)p.log.push('超过两人，转为乱斗');
  if(ps.length<2)continue;
  const scores=ps.map(p=>strength(g,p)),top=Math.max(...scores);
  const gun=ps.some((p,i)=>scores[i]===top&&p.bag.includes('手枪'));
  reports.add(k);news.push(k+(ps.length===2?' 战斗':' 乱斗'));
  ps.forEach((p,i)=>{
   p.stats.fight=true;
   const diff=top-scores[i],loss=diff&&gun&&!p.bag.includes('手枪')?top:diff;
   if(loss){
    const evasion=updated(g)?dodge(p.base,p.loc[0]!==p.from[0],cfg.freeBuild):0;
    const why=(loss>diff?'枪械压制':'战斗')+'原伤 '+loss+(evasion?'，闪避 '+Math.min(loss,evasion):'');
    const block=p.stats.item==='cloak'?Math.min(4,Math.max(0,loss-evasion)):0;
    if(block){p.stats.effective=true;p.log.push('烟雾弹抵挡 '+block+' 战伤')}
    if(loss<=evasion+block)p.log.push(why+'，未扣血');
    else dose(p,-(loss-evasion-block),why+'，实际');
   }
   else p.log.push('战力 '+top+'，未受战伤');
  });
 }
 // Resolve whistles from the post-combat snapshot. A point can only be stolen once.
 const drains=new Map(),gains=[];
 for(const p of actors)if(p.stats.item==='whistle'){
  const targets=groups[p.loc].filter(q=>q!==p&&q.hp>(q.boost?1:0));
  const target=targets.sort((a,b)=>strength(g,b)-strength(g,a)||a.id-b.id)[0];
  if(!target||(drains.get(target)||0)>=target.hp-(target.boost?1:0))continue;
  drains.set(target,(drains.get(target)||0)+1);gains.push(p);p.stats.effective=true;
 }
 for(const [q,n] of drains)dose(q,-n,'被吸血哨吸取');
 for(const p of gains)dose(p,1,'吹响吸血哨');
 for(const p of shadows){
  const victims=groups[p.loc]||[];
  if(victims.length){
   for(const v of victims)dose(v,-1,'暗影吸血');
   p.blood+=victims.length;reports.add(p.loc);
   const msg=p.loc+' 暗影吸血';if(!news.includes(msg))news.push(msg);
  }
  p.log.push('本轮吸血 '+victims.length+' 点，累计 '+p.blood+' 点'+(p.blood<2?'，还差 '+(2-p.blood)+' 点复活':''));
 }
 let targets=voteOptions(g),ballots=moves;
 if(!cfg.multiplayer){
  // Preserve seeded one-target recordings from the offline playtest.
  ballots=moves.filter(m=>m.vote).map(m=>({vote:voteKey(g,m.vote)}));
  const cast=[...new Set(ballots.map(m=>m.vote))];
  targets=shuffle(cfg.gas?cast:cast.sort(),roll(26));
 }
 const added=gasWinners(targets,ballots);
 if(!cfg.multiplayer&&added.length>1)added.length=1;
 for(const z of added)g.gas.push(...(cfg.gas?[z]:[z,'E'+z[1]]));
 if(added.length)news.push('新增污染 · '+added.map(z=>cfg.gas?title(z):z[1]+' 层两塔').join('、'));
 else if(cfg.multiplayer)news.push('没有新增毒气区域');
 for(const p of actors){
  const k=p.loc,t=k[0],kind=effect(g,k),up=hot(g,k),stat=p.stats;
  if(g.gas.includes(zone(k))){
   if(kind==='shelter'||p.revived)p.log.push('免受毒气伤害');
   else if(p.maskUntil){
    p.maskUntil=0;stat.maskUsed=true;
    p.log.push('防毒口罩挡住本轮毒气，已用完');
   }
   else dose(p,-damage(round),'毒气');
  }
  const delivery=p.parcel===t,sailing=now.ferry===k;
  if(p.heat){
   if(p.from[0]!==t||up||sailing)p.log.push('降温完成');
   else dose(p,-1,'未能降温');
   p.heat=false;
  }
  let free=0;
  if(delivery){free=2;stat.delivery=true;p.log.push('跨塔签收，免交水粮')}
  else if(p.parcel)p.log.push('未到另一座塔，快递失效');
  if(round===1||p.revived){free=2;p.log.push(round===1?'首轮免交水粮':'复活保护 · 免交水粮')}

  if(sailing&&free<2){free=1;p.log.push('乘船，水和粮合计只交 1 张')}
  if(kind==='canteen'&&free<2&&canEat(p,k,round,cfg)){
   free=2;p.meals.push(t);p.log.push('使用本塔餐票，免交水粮')
  }else if(kind==='sync'){
   stat.sync=synced;
   if(free===2)p.log.push('本轮已免交，保留合作奖励');
   else if(synced&&!p.syncUsed){
    free=2;p.syncUsed=updated(g)&&!cfg.repeatSync;p.log.push('合作成功，免交水粮');
    p.heat=cfg.heat&&round<6;
    if(p.heat)p.log.push('下轮要'+cooling(cfg.power,!!g.next?.ferry)+'降温，否则扣 1 血');
   }else if(!p.soloUsed){
    free=1;p.soloUsed=updated(g)&&!cfg.unlimited;
    p.log.push('机房单人奖励，水和粮合计只交 1 张');
   }else p.log.push(p.syncUsed?'机房奖励均已用完':'另一间机房没人，单人奖励已用完');
  }else if(kind==='shelter'&&up&&free<2){free=Math.max(free,1);p.log.push('防毒室通电，水和粮合计只交 1 张')}
  if(updated(g)&&kind==='pilot'&&actors.some(v=>v!==p&&crossed(v,Number(k[1])))){
   free=2;stat.pilot=true;p.log.push('有人从本层过桥，免交水粮');
  }else if(updated(g)&&kind==='pilot')p.log.push('本层没有其他人过桥');
  if(!free&&(stat.item==='flask'||stat.item==='rope')){
   free=1;stat.effective=true;p.log.push(items[stat.item].name+'抵了 1 张'+(p.bag.includes('水')?'粮':'水'));
  }
  const paid=[];
  for(const item of ['水','粮'])if(free+paid.length<2&&consume(p,item))paid.push(item);
  if(paid.length)p.log.push('上交 '+paid.join('、'));
  if(free+paid.length<2)dose(p,free+paid.length-2,'缺少水粮');
  if(delivery&&p.express)dose(p,1,'加急快递');
  p.speed=p.base;p.parcel='';p.express=false;
  if(kind==='parcel'&&round<6){
   p.parcel=other(t);p.express=up;p.speed+=cfg.draft?0:1;
   p.log.push((up?'已取加急件':'已取件')+'，下轮送往'+(t==='W'?'东塔':'西塔'));
  }
  if(kind==='pilot'&&round<6){p.speed+=2;p.log.push('下轮多走 2 步')}
  if(updated(g)&&kind==='forge'&&!p.forged&&!p.meals.includes(t)){
   p.forged=true;p.meals.push(t);stat.forge=true;p.log.push('用西塔餐票换币，获得'+(cfg.oneCoin?'一':'两')+'枚纪念币');
  }
  if(!updated(g)&&kind==='forge'&&!p.forged){
   const item=['水','粮','肾上腺素','刀','手枪','药片'].find(i=>p.bag.includes(i));
   if(item){consume(p,item);p.bag.push('金条');p.forged=true;p.log.push(item+' 熔成金条');stat.forge=true}
  }
  while(p.hp<=8&&consume(p,'药片'))dose(p,2,'药片');
  if(round===6&&p.hp===9&&consume(p,'药片'))dose(p,2,'末轮用药');
  p.boost=round!==6&&p.hp>0&&consume(p,'肾上腺素');
  if(p.boost)p.log.push('肾上腺素 · 下轮速度 '+boostOf(p)+'，至少保留 1 血');
  if(stat.item){
   if(stat.effective)p.item='';
   else p.log.push(items[stat.item].name+'未生效，已保留');
  }
  if(moves[p.id-1].take&&p.hp>0){
   stat.take=moves[p.id-1].take;p.item=stat.take;p.traded=true;
   p.log.push('夜市领到'+items[p.item].name+'，下轮可用');
  }
  const service=moves[p.id-1].service;
  if(service&&service!=='rush'){
   if(!p.hp)p.log.push('未能存活，'+(service==='boat'?'叫船':'送货')+'不扣款');
   else if(service==='boat')pay(p,boat);
   else{
    const item=service.slice(6);
    pay(p,orders[item]);
    if(p.item)p.log.push('替换原有的'+items[p.item].name);
    p.item=item;p.ordered=true;
   }
  }
  if((sailing||service==='boat')&&p.hp>0){p.sailed=docks[k];p.log.push('乘船过塔，下轮从 '+p.sailed+' '+board[p.sailed].name+' 出发')}
  if(p.maskUntil&&(p.hp===0||round===p.maskUntil)){
   p.maskUntil=0;
   p.log.push(p.hp===0?'失去防毒口罩':'防毒口罩已到期');
  }
  if(cfg.mask&&kind==='shelter'&&round<6&&p.hp>0&&!p.maskTaken){
   p.maskTaken=true;p.maskUntil=Math.min(6,round+2);stat.maskIssued=true;
   p.log.push('领到防毒口罩，可挡一次毒气，第 '+p.maskUntil+' 轮结束时到期');
  }
  p.revived=false;
  if(p.hp===0){
   p.shadow=true;p.blood=0;p.bag=[];p.heat=false;p.item='';p.speed=cfg.multiplayer?p.base:4;p.parcel='';p.express=false;
   news.push(p.id+' 号成为暗影');p.log.push('成为暗影'+(round<6?'，吸血累计 2 点可复活':''))
  }
 }
 if(cfg.economy)settleIncome(g,actors);
 for(const p of shadows)if(p.blood>=2){
  p.shadow=false;p.hp=cap(p.blood);p.blood=0;p.revived=true;p.speed=p.base;
  news.push(p.id+' 号复活');p.log.push('在 '+p.loc+' 复活，恢复至 '+p.hp+' 血');
 }
 g.ended=round===6||people.filter(p=>!p.shadow).length<=1;
 if(g.ended){
  if(round===6)for(const p of people)if(!p.shadow){
   if(updated(g)&&p.forged)dose(p,cfg.oneCoin?1:2,'纪念币回血');
   while(p.hp<10&&consume(p,'金条'))dose(p,1,'金条回血');
  }
  const wiped=cfg.freeBuild&&people.every(p=>p.shadow);
  const cmp=(a,b)=>wiped?b.lastHp-a.lastHp:b.hp-a.hp||b.power-a.power;
  const sorted=people.slice().sort(cmp);
  let r=1;
  g.ranks=sorted.map((p,i)=>{
   if(i&&cmp(sorted[i-1],p))r=i+1;
   return {id:p.id,hp:p.hp,power:p.power,rank:r,...(wiped?{lastHp:p.lastHp}:{}),...(cfg.freeBuild?{base:p.base,load:p.load}:{})};
  });
 }
 if(!g.ended&&cfg.shadowPaths)for(const p of actors)if(p.shadow){
  p.morgue=morgues[p.loc[0]];
  p.log.push('下轮从 '+p.morgue+' 停尸间出发，可沿任意一列穿楼');
 }
 const aftermath=p=>({...(cfg.auction?{cash:p.cash,ledger:p.ledger}:{}),...(p.morgue?{morgue:p.morgue}:{})});
 const turns=people.map(p=>({id:p.id,from:p.from,loc:p.loc,sailed:p.sailed,path:p.walk.slice(),events:p.log.slice(),hp:p.hp,shadow:p.shadow,wasShadow:p.wasShadow,stats:p.stats,...aftermath(p)}));
 g.results.push({round,sailed:people[0].sailed,loc:people[0].loc,from:people[0].from,path:people[0].walk.slice(),log:people[0].log,news,now:cloneDay(now),gas:g.gas.slice(),hp:people[0].hp,...aftermath(people[0])});
 g.log.push({round,now:cloneDay(now),gas:g.gas.slice(),before:oldGas,turns});
 for(const p of actors)if(p.sailed||p.morgue)p.loc=p.sailed||p.morgue;
 g.reported=Array.from(reports);
 if(g.ended)g.next=null;
 else{g.round++;g.now=g.next;g.next=makeDay(g,g.round+1)}
 return g;
}

// A blind playtest recorded through the player view, replayed with the same engine.
const example={
 config:{oneCoin:false,freeBuild:false,gear:true,ferry:true,item:'rope',seed:58362,start:'W32',speed:4,n:10,engineer:true,human:true,gas:true,dynamic:true,power:true,mask:false,auction:false,economy:false},
 moves:[
  {to:'E61',bridge:6,vote:'W2',use:true,take:'whistle'},
  {to:'W63',vote:'E4',use:true}, {to:'E51',vote:'E7'},
  {to:'E41',bridge:5,vote:'E2'}, {to:'E43',vote:'W4'}, {to:'E51'}
 ]
};
function replay(settings,decisions){
 const copy=create(settings);
 for(const move of decisions)step(copy,move);
 return copy;
}
// Scripted example. Retry round 2 to compare the route with and without a contribution.
const fundingExample={
 config:{...example.config,seed:903,engineer:false,auction:true,scout:true,mask:true,item:'cloak'},
 moves:[
  {to:'W43',vote:'E7'},
  {to:'W63',vote:'W1',use:true,bid:7,level:7},
  {to:'E71',vote:'W3',inspect:'E71'},
  {to:'W63',vote:'E8'},{to:'E61',vote:'W8',take:'cloak'},{to:'E43',vote:'W2',use:true}
 ]
};
// Selected for the replay because all three payouts and all three services occur.
const walletExample={
 config:{...fundingExample.config,seed:26,item:'flask',economy:true},
 moves:[
  {to:'E41',vote:'E7',service:'boat'},
  {to:'W41',vote:'E6',bid:4,level:3},
  {to:'W23',vote:'W4',use:true},
  {to:'E31',vote:'E2',bid:2,level:3,service:'order:whistle'},
  {to:'W31',vote:'W8',use:true},
  {to:'W23',vote:'E5',use:true,service:'rush'}
 ]
};
return {ids,rooms,board:makeBoard,dodge,combatPower,draftRooms,priorRooms,spawn,path,create,configure,open,view,validate,voteOptions,validateVote,step,options,plan,knowledge,graph,example,fundingExample,walletExample,replay,docks,items,offer,usable,equip,cooling,duetText,scout,botMove,services};
});
