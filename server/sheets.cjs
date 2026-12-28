'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const {ids,floor,name,spawn,neighbors,distance,byFloor}=require('../public/routes.mjs');
const stock=require('./stock.cjs'),settle=require('./settle.cjs');
const journey=require('./journey.cjs');
const {forecastsLeft,DOG_LIMIT}=require('../public/role-limits.js');
const jobs=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/manual.txt'),'utf8').split('### 3.2')[1].split('## 4.')[0].split('\n').filter(l=>l.startsWith('| ')).slice(1).map(l=>l.split('|')[1].trim());
const levels=Object.keys(byFloor);
const steps=()=>['房间效果','战斗','暗影','火箭筒','毒气','水粮','道具与状态','死亡与复活'];
const players=r=>[...r.sheets.values()];
const bySeat=(r,n)=>players(r).find(s=>s.seat===n);
const leader=s=>s.job==='意见领袖';
// A saved turn can still have the old prophet vote bonus. Recompute only
// uncounted ballots, including turns reopened via undo/redo. Never replay gas.
function restoreVotes(room){
 if(!['talk','turn'].includes(room.phase)||room.game?.settlement||room.game?.resolvedRound===room.round)return;
 for(const s of players(room)){
  if(s.job==='预言家'&&s.plan)s.plan.weight=s.plan.bonusVotes?10:1;
 }
}
function check(ok,message,status=409){if(!ok)throw Object.assign(Error(message),{status})}
const records=require('./personal-records.cjs');
const log=records.append;
const seatNo=n=>String(n).padStart(2,'0');
function skillResult(s,key,text){
 // Saved turns from previous versions can still be in progress.
 (s.plan.skillResults??={})[key]=text;
 log(s,text);
}
function init(r,botJobs=new Map()){
 const assigned=new Set(botJobs.values());
 for(const p of r.personal.values())assigned.add(p.job);
 const pool=jobs.filter(j=>!assigned.has(j));
 Object.assign(r.game,{stock:{},spent:[],blocked:[],safe:[],ranks:[],ended:false,trades:[],news:[]});
 for(const p of [...r.players.values(),...r.examples]){
  const prior=r.personal.get(p.id),job=botJobs.get(p.id)||prior?.job||pool.splice(randomInt(pool.length),1)[0];
  if(r.players.has(p.id))r.personal.set(p.id,{job,notes:prior?.notes||''});
  const demo=!r.players.size;
  const s={seat:p.seat,job,ready:demo,hp:10,lastHp:10,power:3,speed:3,load:4,location:demo?spawn[(p.seat-1)%6]:'',
   shadow:false,blood:0,infect:0,revived:false,boost:false,nextBoost:false,bag:[],bundle:[],used:{},targeted:[],clearedGas:[],points:0,log:[],plan:{}};
  if(demo&&job==='驯兽师'){s.power++;s.load++}
  r.sheets.set(p.id,s);
 }
 stock.init(r)
}
function onRound(r){
 records.begin(r);
 settle.onRound(r);
 r.report=[];Object.assign(r.game,{blocked:[],news:[],trades:[]});
 for(const s of players(r)){
  s.plan={moved:false,rocket:'',use:[],juice:[],vote:'',weight:1+(leader(s)?2*(r.sheets.size-1):0),chem:'',forecast:[],hypno:false,path:[],skillResults:{}};
  if(r.game.interactive)s.plan.ration=null;
  if(r.game.itemStage)s.plan.items=null;
  s.scan=null;s.forced='';
  if(s.shadow&&s.location==='')s.location='B701';
  log(s,'第 '+r.round+' 轮 · '+s.hp+' 生命');
 }
 stock.onRound(r);
}
function travel(r,s,secret=false){
 const blocked=secret?r.game.blocked:r.game.blocked.filter(x=>!s.shadow&&
   (s.plan.blockedRoom===x||s.location===x&&s.plan.moved));
 return {rope:s.bag.includes('绳索'),shadow:s.shadow,helicopter:s.location==='202'&&r.round>1,blocked,basic:!!s.forced};
}
function maxSteps(s){return s.forced?5:s.boost?10:s.speed}
function view(r,me){
 const s=r.sheets.get(me);
 // The shared safe list is for settlement only. Older saves have no reliable
 // attribution for past actions, so do not reconstruct it from private logs.
 const clearedGas=s.clearedGas??[];
 const makeup=makeupView(r,s);
 const combat=s.shadow?null:settle.combatant(s);
 return {...s,points:s.shadow?0:s.points,travel:travel(r,s),maxSteps:maxSteps(s),weight:stock.weight(s),over:stock.over(s),loot:stock.view(r,s),
  ...(combat?{combat:{strength:combat.strength,gun:combat.gun}}:{}),
  ...(makeup?{makeup}:{}),
  trades:r.game.trades.filter(t=>[t.from,t.to].includes(s.seat)),
  gift:players(r).find(x=>x.plan.gift?.to===s.seat)?.plan.gift||null,
  eligible:players(r).filter(t=>!t.shadow).map(t=>t.seat),
  clearedGas:[...clearedGas],gas:ids.filter(id=>gassed(r,id,clearedGas))};
}
function gassed(r,id,safe){return r.hazards.includes(floor(id))&&(id!=='B501'||r.hazards.includes('B4'))&&!safe.includes(id)}
function blockers(r){
 if(r.phase==='items'){
  const {required,confirmed}=settle.itemStatus(r);
  const pending=required.length-confirmed.length;
  return pending?'还有 '+pending+' 人未确认道具。':''
 }
 if(r.phase==='rations'){
  const {required,confirmed}=settle.rationStatus(r);
  const pending=required.length-confirmed.length;
  return pending?'还有 '+pending+' 人未确认水粮。':''
 }
 if(r.phase==='turn'&&r.finished.length===r.order.length){
  for(const s of players(r)){
   const g=s.plan.gift;if(!g)continue;
   if(!canDeliver(s,g.item))return '有一份赠礼与其他操作冲突，请撤销检查或取消这份赠礼。';
   if(!canGive(bySeat(r,g.to),g.stat))return '请 '+g.to+' 号在手机完成赠礼基因选择。'
  }
 }
 if(r.phase!=='talk'||(r.examples.length&&!r.players.size))return '';
 const n=players(r).filter(s=>!s.ready||stock.over(s)||(!s.shadow&&s.points>0)).length;
 return n?'还有 '+n+' 人需要确认加点、分配奖励或处理超重。':''
}
function publicAdrenaline(r){
 // Only settled effects are public. An item selection is still editable until
 // spend() consumes the card and sets nextBoost, possibly before a dice pause.
 const living=r.phase==='ended'||r.phase==='lobby'||r.game.ended?[]:players(r).filter(p=>!p.shadow);
 return {
  active:living.filter(p=>p.boost===true).map(p=>p.seat),
  pending:living.filter(p=>p.nextBoost===true).map(p=>p.seat)
 };
}
function summary(r){
 const adrenaline=publicAdrenaline(r);
 return {ready:players(r).filter(s=>s.ready&&!stock.over(s)&&(s.shadow||!s.points)).map(s=>s.seat),warning:blockers(r),
  openingPending:r.game.openingPending===true,opening:r.game.opening??null,
  itemStage:r.game.itemStage===true,items:settle.itemStatus(r),
  interactive:r.game.interactive===true,rations:settle.rationStatus(r),dice:r.game.settlement?.dice??null,
  hazards:r.hazards,report:r.report,news:r.game.news,ranks:r.game.ranks,ended:r.game.ended,
  ...(r.game.hpSteps?.length?{hpSteps:r.game.hpSteps}:{}),
  adrenaline,infected:players(r).filter(s=>s.infect>0).map(s=>[s.seat,s.infect]),shadows:players(r).filter(s=>s.shadow).map(s=>s.seat)};
}
const stats=['power','speed','load'], cn={power:'武力',speed:'速度',load:'负重'};
function allocate(s,d,total,extra=false){
 // Only opening builds have a pool of 10. Redistribution spends permanent
 // genes, never weapon bonuses, temporary speed or unlimited bag capacity.
 check(stats.every(k=>Number.isSafeInteger(d[k])&&d[k]>=0),'属性须为非负整数');
 check(extra||d.speed>=1,'每轮必须移动，请至少保留 1 点速度');
 for(const k of stats){
  const max=total-Number(!extra&&k!=='speed');
  check(d[k]<=max,cn[k]+'最多可分配 '+max+' 点');
 }
 check(stats.reduce((v,k)=>v+d[k],0)===total,'请分完 '+total+' 点');
 for(const k of stats)s[k]=(extra?s[k]:0)+d[k];
}
function effect(r,s,id,d,remote=false){
 const result=text=>remote?skillResult(s,'remote','远程'+name(id)+' · '+text):log(s,text);
 if(id==='201'){
  for(const k of stats)s[k]++;
  s.scan=players(r).map(t=>[t.seat,t.shadow?0:t.power,t.speed,t.shadow?0:t.load]);
  result(remote?'三项属性各 +1':'基因强化完成，三项属性各 +1');
  journey.note(r,s,'boost');
 }else if(id==='B304'){
  allocate(s,d,s.power+s.speed+s.load);result(remote?'武力 '+s.power+'，速度 '+s.speed+'，负重 '+s.load:'已重分基因点');
  journey.note(r,s,'redistribute');
  for(const giver of players(r)){
   const g=giver.plan.gift;
   if(g?.to!==s.seat||!g.stat||canGive(s,g.stat))continue;
   delete g.stat;
   log(s,'原赠礼属性已无法转移，请重新选择基因');
  }
 }else if(id==='B101'){
  if(d.room==='votes'){check(!s.plan.bonusVotes,'本轮已获得十倍基础票');s.plan.weight+=9;s.plan.bonusVotes=true;result('本轮票数 '+s.plan.weight)}
  else{
   // A prior secret detox by another seat must not change this response.
   check(ids.includes(d.room)&&gassed(r,d.room,s.clearedGas??[]),'请选择尚未解毒的毒气房间');
   if(!r.game.safe.includes(d.room))r.game.safe.push(d.room);
   (s.clearedGas??=[]).push(d.room);
   result(d.room+' 已秘密解毒');
  }
  if(!remote)s.plan.control=d.room;
  journey.note(r,s,d.room==='votes'?'votes':'detox',d.room);
 }else check(false,'这里没有可执行的操作');
}
function move(r,s,path,following=0){
 check(!s.plan.moved,'本轮已经移动');
 check(Array.isArray(path)&&path.length<= (following?1:maxSteps(s))&&path.every(x=>ids.includes(x)),'路线或步数无效');
 const dest=path.at(-1)||s.location;
 check(following||(s.forced?dest===s.forced:dest!==s.location),'必须移动到指定的有效终点');
 let loc=s.location;
 const opts=travel(r,s,true);
 for(const next of path){
  check(following||neighbors(loc,opts).includes(next),'通路不可用，可能有房间功能关闭。请重新选路');
  opts.helicopter=false;
  loc=next;
  if(next==='102'&&!s.shadow&&!r.game.blocked.includes(next)){
   s.hp=Math.max(s.boost?1:0,s.hp-1);log(s,'经过激光室，当前生命 '+s.hp)
  }
 }
 s.location=dest;s.plan.moved=true;s.plan.path=path;
 if(path.includes('102')&&!s.shadow&&!r.game.blocked.includes('102'))journey.note(r,s,'laser');
 if(following)skillResult(s,'track','跟踪 '+seatNo(following)+' 号，抵达 '+dest);
 else log(s,'抵达 '+dest+' '+name(dest));
 if(!s.shadow&&dest==='201'&&!r.game.blocked.includes(dest))effect(r,s,dest,{});
}
function reply(s,text){
 s.plan.tradeReply={id:randomUUID(),text};
 log(s,text);
}
// A player offers a specific place in the order, not an unknown future place.
// Invalidate every affected request if a different exchange or a leader moves it.
function setOrder(r,order){
 const old=r.order;
 r.order=[...order];
 if(!r.game.trades)return;
 r.game.trades=r.game.trades.filter(t=>{
  if(t.item!=='顺位卡'||[t.to,t.from].every(n=>old.indexOf(n)===order.indexOf(n)))return true;
  for(const [a,b] of [[t.to,t.from],[t.from,t.to]])reply(bySeat(r,a),b+' 号的顺位交易已失效，请按新顺位重新发起。');
  return false;
 });
}
const supplySwap=(item,want)=>item==='水'&&want==='粮食'||item==='粮食'&&want==='水';
const tradeLabel=t=>t.want?t.item+'换'+t.want:t.item;

// Only the sender reserves a card. Release that one offer in the preview;
// a pending donation or the recipient's own outgoing offer remains locked.
function swappedBag(r,s,item,want,release,remote=false){
 const context=release?{...r,game:{...r.game,trades:r.game.trades.filter(x=>x!==release)}}:r;
 const expired='对方的交易条件已变化，请重新发起。';
 check(stock.give(context,s,item)>0,remote?expired:'没有可交换的'+item+'，请检查背包和预留。');
 const copy={job:s.job,load:s.load,bag:[...s.bag],bundle:structuredClone(s.bundle||[])};
 // Spending part of an airdrop can leave the remaining package at its
 // original weight. The incoming single card always needs its own slot.
 stock.remove(copy,item);
 copy.bag.push(want);
 check(!stock.over(copy),remote?expired:'交换后会超重，请先整理背包。');
 return {bag:copy.bag,bundle:copy.bundle};
}
function changeTrade(r,s,d){
 const t=bySeat(r,d.to),a=r.game.trades;
 if(d.op==='offer'){
  check(t&&t!==s&&!t.shadow&&!s.shadow&&t.ready&&s.ready,'请选择已就绪的存活玩家');
  if(d.want!==undefined)check(supplySwap(d.item,d.want),'只能用水换粮食或用粮食换水。',400);
  check(d.item==='顺位卡'||s.bag.includes(d.item),'未持有这张牌');
  const gift=r.game.makeup;
  if(gift?.from===s.seat&&gift.item===d.item)
   check(s.bag.filter(item=>item===d.item).length>1,'这张牌已用于补送，请先撤回补送');
  const replaced=a.find(x=>x.from===s.seat);
  if(d.want!==undefined)swappedBag(r,s,d.item,d.want,replaced);
  if(replaced&&replaced.to!==t.seat)reply(bySeat(r,replaced.to),s.seat+' 号已撤回'+tradeLabel(replaced)+'交易。');
  delete s.plan.tradeReply;
  r.game.trades=a.filter(x=>x.from!==s.seat);
  r.game.trades.push({id:randomUUID(),from:s.seat,to:t.seat,item:d.item,...(d.want!==undefined?{want:d.want}:{})});
  return;
 }
 const tr=a.find(x=>x.from===d.from&&(x.from===s.seat||x.to===s.seat));
 check(tr&&(!d.tradeId||d.tradeId===tr.id),'请求已过期');
 const owner=bySeat(r,tr.from),receiver=bySeat(r,tr.to);
 if(d.op==='accept'){
  check(s.seat===tr.to,'只能由对方接受');
  if(tr.want!==undefined||d.want!==undefined){
   // Legacy clients that only know "accept gift" must never pay a card.
   check(tr.id&&d.tradeId===tr.id&&supplySwap(tr.item,tr.want)&&d.want===tr.want,'交换条件已变化，请重新确认。');
   check(owner&&receiver&&owner!==receiver&&owner.ready&&receiver.ready&&!owner.shadow&&!receiver.shadow,'请求已过期');
   const outgoing=swappedBag(r,owner,tr.item,tr.want,tr,true);
   const incoming=swappedBag(r,receiver,tr.want,tr.item);
   // Neither hand nor the reservation changes until both previews pass.
   Object.assign(owner,outgoing);
   Object.assign(receiver,incoming);
   r.game.trades=a.filter(x=>x!==tr);
   for(const [p,peer,given,received] of [[owner,receiver,tr.item,tr.want],[receiver,owner,tr.want,tr.item]]){
    journey.note(r,p,'send',peer.seat,given);
    journey.note(r,p,'receive',peer.seat,received);
    reply(p,'与 '+peer.seat+' 号交换成功，交出'+given+'，获得'+received+'。');
   }
   return;
  }
  if(tr.item!=='顺位卡')check(owner.bag.includes(tr.item),'对方已没有这张牌');
 }
 r.game.trades=a.filter(x=>x!==tr);
 if(d.op==='accept'){
  if(tr.item==='顺位卡')setOrder(r,r.order.map(n=>n===s.seat?owner.seat:n===owner.seat?s.seat:n));
  else{stock.remove(owner,tr.item);s.bag.push(tr.item)}
  journey.note(r,owner,tr.item==='顺位卡'?'exchange':'send',receiver.seat,tr.item);
  journey.note(r,receiver,tr.item==='顺位卡'?'exchange':'receive',owner.seat,tr.item);
  const rank=p=>tr.item==='顺位卡'?'，你现在是第 '+(r.order.indexOf(p.seat)+1)+' 位':'';
  reply(owner,s.seat+' 号接受了'+tr.item+'交易'+rank(owner)+'。');
  reply(receiver,'已接受 '+owner.seat+' 号的'+tr.item+'交易'+rank(receiver)+'。');
 }else if(s===owner){
  reply(owner,'已撤回给 '+tr.to+' 号的'+tradeLabel(tr)+'交易。');
  reply(receiver,tr.from+' 号已撤回'+tradeLabel(tr)+'交易。');
 }else{
  const bot=r.examples.some(p=>p.bot&&p.seat===tr.to);
  const why=bot&&tr.item==='顺位卡'?'，人机只换更靠前的顺位':'';
  reply(owner,tr.to+' 号拒绝了'+tradeLabel(tr)+'交易'+why+'。');
  reply(receiver,'已拒绝 '+tr.from+' 号的'+tradeLabel(tr)+'交易。');
 }
}
function skill(r,s,d){
 const p=s.plan,k=s.job,t=bySeat(r,d.to),u=s.used;
 function spend(key,max=1,apply){
  check(!p[key]&&(u[key]||0)<max,'该技能本轮已用或已达次数上限');
  if(apply)apply();
  p[key]=true;u[key]=(u[key]||0)+1;
 }
 check(!s.shadow,'暗影无法使用职业技能');
 if(k==='驯兽师'){
  check(s.location!==d.room&&distance(s.location,d.room)<=5,'猎犬只能前往 5 步内的其他房间');spend('dog',DOG_LIMIT);
  stock.action(r,s,{op:'dog',room:d.room});
 }else if(k==='催眠师'){
  check(t&&!t.shadow&&!t.hypnotized&&!t.plan.moved&&!r.finished.includes(t.seat)&&ids.includes(d.room),'目标必须尚未移动且从未被催眠');
  spend('hypnosis',4);
  if(t.revived&&d.room===t.location){
   skillResult(s,'hypnosis','复活后首轮不能留在原房间，催眠失败');
  }else if(distance(t.location,d.room)<=5){
   p.hypnosisTarget={to:t.seat,room:d.room};
   t.hypnotized=true;s.targeted.push(t.seat);t.forced=d.room;t.plan.hypno=true;
   if(t!==s)log(t,'被催眠，本轮终点为 '+d.room);
   skillResult(s,'hypnosis',seatNo(t.seat)+' 号催眠成功，终点 '+d.room);
   journey.note(r,s,'hypnosis',t.seat,d.room);
  }else skillResult(s,'hypnosis','超过 5 步，催眠失败');
 }else if(k==='黑客'){
  if(d.mode==='block'){check(ids.includes(d.room),'关闭目标无效');spend('block');p.blockedRoom=d.room;r.game.blocked.push(d.room);skillResult(s,'block','本轮已关闭 '+d.room);journey.note(r,s,'block',d.room)}
  else spend('remote',1,()=>effect(r,s,d.mode,d,true));
 }else if(k==='私家侦探'){
  check(!s.forced&&!p.moved&&t&&t!==s&&!s.targeted.includes(t.seat)&&t.location,'无法跟踪该目标');
  check(!s.revived||t.location!==s.location,'复活后首轮必须离开原房间，请改选目标或正常移动');
  spend('track',3);s.targeted.push(t.seat);move(r,s,[t.location],t.seat);
  journey.note(r,s,'track',t.seat);
 }else if(k==='预言家'){
  check(Array.isArray(d.targets)&&d.targets.length&&d.targets.length<r.sheets.size&&d.targets.every(n=>n!==s.seat&&bySeat(r,n)?.shadow===false),'请选择其他存活玩家');
  const targets=[...new Set(d.targets)],left=forecastsLeft(s);
  check(!p.predict&&!p.forecast?.length,'本轮已预告');
  check(left>0,'预告名额已用完');
  check(targets.length<=left,'剩余预告名额 '+left+' 人');
  p.predict=true;u.predict=(u.predict||0)+targets.length;p.forecast=targets;
  skillResult(s,'predict','已预告 '+p.forecast.map(seatNo).join('、')+' 号');
  journey.note(r,s,'predict',p.forecast);
 }else if(k==='化学家'){
  // Validate against the same gas map the chemist sees. Accepting the order
  // must not confirm another player's secret detox. Immunity still wins.
  check(d.room==='plus'||ids.includes(d.room)&&gassed(r,d.room,s.clearedGas??[]),'请选择调节方式');spend('chemical',r.rounds);p.chem=d.room;
  skillResult(s,'chemical',p.chem==='plus'?'新增毒气楼层伤害 +2':p.chem+' 毒气伤害 −2，最低为 0');
  journey.note(r,s,'chem',p.chem);
 }else if(k==='慈善家'){
  check(t&&t!==s&&!t.shadow&&!s.targeted.includes(t.seat)&&s.bag.includes(d.item),'请选择未受赠的存活玩家和道具');
  check(!p.passGift,'本轮已放弃赠送');
  check(!p.gift,'已预订赠礼');
  check(stock.give(r,s,d.item)>0,'这张道具已安排使用，请先修改使用计划');
  p.gift={to:t.seat,from:s.seat,item:d.item};
  log(s,'已预留 1 张'+d.item+'，结算时赠予 '+t.seat+' 号');return;
 }else check(false,'该职业的效果会自动生效');
}
function canGive(s,k){return s&&!s.shadow&&stats.includes(k)&&s[k]>(k==='speed'?1:0)}
function canDeliver(s,item){return s.bag.filter(x=>x===item).length>stock.planned(s,item)}
// Count the donor's living turns, including the turn they died but excluding
// earlier shadow turns. Step one precedes the round's death check. Legacy
// saves without step snapshots use confirmed life on either side of a round.
function livingGiftRounds(r,s){
 const mine=row=>row.seat===s.seat;
 let alive=(r.game.opening?.scores?.find(mine)?.hp??10)>0;
 let count=0;
 for(const h of r.history??[]){
  const first=h.hpSteps?.[0]?.find(mine);
  const survived=h.scores?.find(mine)?.score>0;
  const couldGive=first ? !first.shadow : alive||survived;
  if(couldGive)count++;
  alive=survived;
 }
 return count;
}
// targeted records completed gifts. Withdrawing a reservation never writes it.
function canMakeUp(r,s){
 return r.phase==='talk'&&r.round>1&&!r.game.initiative?.pending&&!r.game.makeupUsed&&
  s?.job==='慈善家'&&!s.shadow&&s.targeted.length<livingGiftRounds(r,s);
}
function makeupView(r,s){
 const g=r.game.makeup;
 if(!g)return canMakeUp(r,s)?{stage:'available'}:null;
 if(s.seat===g.from)return {...g,stage:'sent'};
 if(s.seat===g.to)return {...g,stage:'receive'};
}
function transferGift(r,s,t,g,extra=false){
 stock.remove(s,g.item);t.bag.push(g.item);t[g.stat]--;s[g.stat]++;s.targeted.push(t.seat);
 journey.note(r,s,extra?'makeup':'gift',t.seat,g.item,g.stat);
 journey.note(r,t,'accept',s.seat,g.item,g.stat);
 log(s,(extra?'已补送':'已赠送')+' 1 张'+g.item+'给 '+t.seat+' 号');
 log(t,'收到 '+s.seat+' 号'+(extra?'补送':'赠送')+'的 1 张'+g.item);
 r.game.news.push((extra?'补送 · ':'')+t.seat+' 号转移 1 点'+cn[g.stat]+'给 '+s.seat+' 号');
}
function reviewMakeup(r,approve){
 const g=r.game.makeup;
 check(g&&r.phase==='talk','已没有待处理的补送');
 const s=bySeat(r,g.from),t=bySeat(r,g.to);
 if(approve){
  check(canMakeUp(r,s)&&s!==t&&!s.targeted.includes(g.to),'这次补送已不可用');
  check(canGive(t,g.stat),'请受赠玩家先在手机选择基因');
  // Release only this reservation, then recheck trades and the physical card.
  delete r.game.makeup;
  check(stock.give(r,s,g.item)>0,'道具数量不足，请撤回补送');
  transferGift(r,s,t,g,true);
  r.game.makeupUsed=true;
 }else{
  delete r.game.makeup;
  log(s,'补送已取消，道具和基因未变');
  log(t,'补送已取消，道具和基因未变');
 }
}
function modify(r,id,d){
 const s=r.sheets.get(id),talk=r.phase==='talk',p=s.plan;
 if(d.op==='makeupGift'){
  check(canMakeUp(r,s)&&!r.game.makeup&&!s.choices?.length&&!s.goldOpen,'当前不能补送');
  const t=bySeat(r,d.to);
  check(t&&t!==s&&!t.shadow&&!s.targeted.includes(t.seat),'请选择未受赠的其他存活玩家');
  check(typeof d.item==='string'&&stock.give(r,s,d.item)>0,'请选择未预留的道具');
  r.game.makeup={from:s.seat,to:t.seat,item:d.item,stat:null};
  return;
 }
 if(d.op==='makeupStat'){
  check(talk&&r.game.makeup?.to===s.seat,'没有待确认的补送',403);
  check(canGive(s,d.stat),'不能转移为 0 的基因，速度至少保留 1 点');
  r.game.makeup.stat=d.stat;return;
 }
 if(d.op==='cancelMakeup'){
  check(talk&&r.game.makeup?.from===s.seat,'只有赠送人能撤回补送',403);
  return reviewMakeup(r,false);
 }
 if(d.op==='build'){
  check(!r.game.opening,'出生战斗已结束，不能再修改出生地或初始加点');
  check(talk&&r.round===1&&spawn.includes(d.location),'只能在首轮讨论时选择红色出生房间');
  allocate(s,d,10);if(s.job==='驯兽师'){s.power++;s.load++}
  s.ready=true;s.location=d.location;return;
 }
 if(d.op==='bonus'){
  check(talk&&!s.shadow&&s.points>0,'没有待分配点数');allocate(s,d,s.points,true);
  journey.note(r,s,'bonus',s.points);s.points=0;
  r.game.news.push(s.seat+' 号分配奖励 · '+stats.map(k=>cn[k]+' +'+d[k]).join(' '));return;
 }
 if(r.game.openingPending&&['order','offer','accept','reject'].includes(d.op))
  check(false,'请等出生战斗结束后再交易或调整顺位');
 if(d.op==='order'){
  check(talk&&leader(s)&&!s.shadow&&Array.isArray(d.order)&&d.order.length===r.order.length&&r.order.every(n=>d.order.includes(n)),'当前不能调整顺位');
  setOrder(r,d.order);p.orderSet=true;return;
 }
 if(talk&&['offer','accept','reject'].includes(d.op)){
  check(!r.game.skipDiscussion,'本局跳过自由讨论，不能交易');
  return changeTrade(r,s,d);
 }
 if(d.op==='donate'){
  const a=players(r).find(x=>x.plan.gift?.to===s.seat);
  check(r.phase==='turn'&&a,'当前没有待确认的赠礼');
  check(canGive(s,d.stat),'请保留至少 1 点速度，选择可转移的属性');
  a.plan.gift.stat=d.stat;return;
 }
 // Once the last seat finishes, only the human donor's gift can still
 // change. Keep the normal skill checks and the same single reservation.
 if(!talk&&(r.current!==s.seat||r.finished.includes(s.seat))){
  check(r.phase==='turn'&&r.finished.length===r.order.length&&r.players.has(id)&&
   s.job==='慈善家'&&!s.shadow&&(d.op==='skill'||d.op==='cancelGift'),'当前不能更改行动',403);
  check(!s.choices?.length&&!s.goldOpen,'请先完成物资选择');
 }
 if(d.op==='cancelGift'){
  check(r.phase==='turn'&&p.gift,'当前没有预订的赠礼');
  log(s,'已取消向 '+p.gift.to+' 号赠送'+p.gift.item);delete p.gift;return
 }
 if(d.op==='discard'){check(s.location,'请先选择出生地');return stock.action(r,s,d)}
 check(!talk,'请等待行动阶段');

 if(d.op==='move'){check(!stock.over(s),'请先处理背包超重');return move(r,s,d.path)}
 check(!s.shadow,'暗影不能操作物资、技能和投票');
 if(d.op==='skill'){check(!s.choices?.length&&!s.goldOpen,'请先完成物资选择');return skill(r,s,d)}
 if(d.op==='vote'){
  check(levels.includes(d.level)&&!r.hazards.includes(d.level),'请选择未受毒气影响的楼层');p.vote=d.level;return;
 }
 check(p.moved,'请先确认移动');
 if(d.op==='effect'){
  check(!p.effect&&!r.game.blocked.includes(s.location)&&['B101','B304'].includes(s.location),'当前功能不可用');
  effect(r,s,s.location,d);p.effect=true;return;
 }
 if(d.op==='rocket')check(!d.room||ids.includes(d.room),'目标房间无效');
 if(r.game.interactive&&d.op==='use'&&['水','粮食'].includes(d.item))check(false,'请在水粮阶段确认上交');
 if(d.op==='use'&&d.item==='果汁'&&s.job==='饮品师')check(false,'请在果汁面板选择目标与投骰方式');
 if(d.op==='juice'){
  check(!stock.over(s)&&!s.choices?.length&&!s.goldOpen,'请先处理背包选择或超重');
  check(s.job==='饮品师'&&s.bag.includes('果汁'),'请选择饮品师的果汁');
  if(d.cancel){p.juice=[];p.use=p.use.filter(a=>a!=='果汁');return}
  const t=bySeat(r,d.to);
  check(t&&!t.shadow,'请选择存活玩家');
  check(settle.validJuiceFaces(d.faces),'请选择普通投骰或恰好三张不同的效果卡');
  check(!p.juice.some(choice=>choice.to===d.to),'每人每轮限安排 1 瓶果汁');
  check(p.juice.length<s.bag.filter(a=>a==='果汁').length,'没有更多果汁');
  p.juice.push({to:d.to,faces:d.faces});p.use.push('果汁');return;
 }
 check(['draw','keep','gold','pick','air','take','use','rocket','recycle'].includes(d.op),'道具操作无效',400);
 return stock.action(r,s,d)
}
function prepare(r){
 for(const t of r.game.trades)for(const n of [t.from,t.to])reply(bySeat(r,n),'讨论结束，未确认的'+tradeLabel(t)+'交易已失效。');
 r.game.trades=[];for(const s of players(r)){if(!s.ready){s.ready=true;s.location=spawn[0];if(s.job==='驯兽师'){s.power++;s.load++}}}}
function validateDone(r,id){
 const s=r.sheets.get(id);
 check(s.plan.moved,'请在地图上选择并确认本轮路线');
 check(!s.choices?.length&&!s.goldOpen,'请先完成本次抽卡选择');
 check(!stock.over(s),'请先处理超重的道具');
 check(s.shadow||s.plan.vote||levels.every(f=>r.hazards.includes(f)),'请先提交本轮毒气票');
 if(s.plan.gift)check(canDeliver(s,s.plan.gift.item),'赠品已被使用，请取消使用或赠送');
}
function auto(r,id){
 const s=r.sheets.get(id);
 if(!s.plan.moved)move(r,s,[neighbors(s.location,travel(r,s,true))[0]]);
 if(!s.shadow){const free=levels.filter(x=>!r.hazards.includes(x));s.plan.vote=free.find(x=>x!==floor(s.location))||free[0]||''}
}
function resolve(r,force=false){
 check(!r.report.length,'本轮已经结算');
 for(const s of players(r)){
  const g=s.plan.gift;if(!g)continue;
  const t=bySeat(r,g.to);
  if(force&&(!canGive(t,g.stat)||!canDeliver(s,g.item))){
   log(s,'本轮赠礼未完成，已取消');delete s.plan.gift;continue
  }
  check(canGive(t,g.stat),'请 '+g.to+' 号在手机选择转移的基因后再结算');
  check(canDeliver(s,g.item),'赠送道具不足，请撤销该操作');
  transferGift(r,s,t,g);
  delete s.plan.gift;
 }
 return settle.resolve(r)
}
module.exports={init,setOrder,prepare,onRound,restoreVotes,modify,reviewMakeup,auto,view,validateDone,blockers,steps,summary,resolve,finish:r=>settle.finish(r),
 publicAdrenaline,knownJob:job=>jobs.includes(job),
 openingBattle:settle.openingBattle,
 chooseItems:settle.chooseItems,
 chooseRation:settle.chooseRation,rollDice:settle.rollDice,continueSettlement:settle.continueSettlement};
