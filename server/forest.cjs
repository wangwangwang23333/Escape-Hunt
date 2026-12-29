'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const {seatFace}=require('../public/seats.js');
const {setClock}=require('./clock.cjs');
const {roster}=require('./roster.cjs');
const {check,shuffle,log,label}=require('./forest-common.cjs');
const combat=require('./forest-combat.cjs');
const bots=require('./forest-bots.cjs');
const {trade,prune}=require('./forest-trade.cjs');
const {identities,segments,skillPool,defaultForestRules,forestAutomatic,skillNames,suitNames,suits}=require('../public/forest-rules.js');

const rules=room=>room.prefs?.forest??defaultForestRules;
const allBots=f=>f.people.every(p=>p.bot);
const automatic=room=>forestAutomatic(rules(room),room.game.forest.stage,allBots(room.game.forest));
const living=f=>f.people.filter(p=>p.hp>0).sort((a,b)=>a.seat-b.seat);
const person=(f,id)=>f.people.find(p=>p.id===id);
const owner=(f,skill)=>living(f).find(p=>p.skills.includes(skill));
const choice=(f,id)=>{const p=person(f,id);check(p?.hp,'请选择存活的玩家');return p};
const byId=p=>p.id;
const responseStages=['goat','dodge','tail'];
const activeStages=['hunt','retry','extra'];

function windowFor(f,stage,actor=null,order=[],index=0){
  Object.assign(f,{stage,actor,order,index});
  f.step++;
}
function beginRound(f){
  f.round++;
  f.n=segments[f.round-1][0];
  f.auction=null;
  for(const p of f.people)Object.assign(p,{protected:false,sleeping:false,received:0,done:false,defended:false,dodged:false});
  windowFor(f,'free');
  log(f,'第 '+f.round+' 轮自由阶段开始',[],'stage');
}
function finish(f){
  const alive=living(f).sort((a,b)=>b.hp-a.hp || b.skills.length-a.skills.length);
  alive.forEach((p,i)=>{
    const last=alive[i-1];
    p.rank=last && last.hp===p.hp && last.skills.length===p.skills.length ? last.rank : i+1;
  });
  Object.assign(f,{offers:[],battle:null,reaction:null,auction:null});
  windowFor(f,'ended');
  const winners=alive.filter(p=>p.rank===1);
  log(f,winners.length?winners.map(label).join('、')+(winners.length>1?' 并列第一':' 获胜'):'全员淘汰，本局平局',winners,'stage');
}
function chooseFirst(f,target){
  const list=living(f);
  const p=target==null?list[randomInt(list.length)]:choice(f,target);
  const i=list.indexOf(p);
  log(f,f.n+' 点捕食 · '+(target==null?'随机抽中':'森林权杖指定')+label(p)+' 先手',[p]);
  windowFor(f,'hunt',p.id,list.slice(i).concat(list.slice(0,i)).map(byId));
}
function beginHunt(f){
  f.offers=[];
  f.skipped=[];
  for(const p of f.people)Object.assign(p,{done:false,defended:false,dodged:false});
  const staff=owner(f,19);
  if(staff)windowFor(f,'first',staff.id);
  else chooseFirst(f);
}
function startAuction(f){
  f.auction={lots:shuffle(skillPool(f.round,f.count)).slice(0,5),index:0,price:0,leader:null};
  windowFor(f,'auction');
  log(f,'进化竞拍 · '+f.auction.lots.map(n=>skillNames[n]).join(' → '),[],'stage');
}
// Delay the next draw, first seat and round reset until the host continues.
// The public waiting state contains only the upcoming phase and no clock.
function startPhase(f,next){
  if(next.stage==='free')beginRound(f);
  else if(next.stage==='auction')startAuction(f);
  else {f.n=next.n;beginHunt(f)}
}
function transition(f,manual,stage,n=f.n){
  const round=f.round+Number(stage==='free');
  const next={stage,round,n:stage==='free'?segments[round-1][0]:n};
  if(!manual)return startPhase(f,next);
  f.offers=[];
  f.waiting=next;
  windowFor(f,'waiting');
}
function endHunt(f,manual){
  if(f.n<segments[f.round-1].at(-1))transition(f,manual,'hunt',f.n+1);
  else if(f.round<4)transition(f,manual,'auction');
  else finish(f);
}
function advanceTurn(f,manual){
  if(living(f).length<=1)return finish(f);
  for(let i=f.index+1;i<f.order.length;i++){
    if(person(f,f.order[i]).hp)return windowFor(f,f.stage,f.order[i],f.order,i);
  }
  if(f.stage==='hunt'){
    const again=f.skipped.filter(id=>person(f,id).hp);
    if(again.length){
      log(f,'首圈结束，依次补问跳过的玩家',[],'stage');
      return windowFor(f,'retry',again[0],again);
    }
  }
  const extra=owner(f,8);
  if(f.stage!=='extra' && extra)return windowFor(f,'extra',extra.id,[extra.id]);
  endHunt(f,manual);
}
function pass(f,p,manual=false){
  const first=f.stage==='hunt';
  if(first)f.skipped.push(p.id);
  if(f.stage==='retry' && !p.defended){
    log(f,label(p)+' 放弃捕食，因饥饿失去 '+f.n+' 点生命',[p]);
    p.hp-=f.n;
    combat.eliminate(f,'饥饿');
  }else log(f,label(p)+(first?' 暂时跳过':f.stage==='extra'?' 放弃额外捕食':' 放弃捕食，已迎战免于饥饿'),[p]);
  advanceTurn(f,manual);
}
function beginMove(f){
  f.auction=null;
  const alive=living(f);
  const order=alive.filter(p=>!alive.some(q=>q!==p&&q.hp===p.hp))
    .sort((a,b)=>b.hp-a.hp).map(byId);
  if(!order.length){log(f,'本轮没人能主动换座');return beginRound(f)}
  log(f,'迁徙顺序 · '+order.map(id=>label(person(f,id))).join(' → '),order.map(id=>person(f,id)),'stage');
  windowFor(f,'move',order[0],order);
}
function move(f,p,id,manual=false){
  const q=choice(f,id);
  if(p===q)log(f,label(p)+' 留在原位',[p]);
  else{
    log(f,label(p)+' '+p.name+' 与 '+label(q)+' '+q.name+' 互换座位',[p,q]);
    [p.seat,q.seat]=[q.seat,p.seat];
  }
  if(f.index+1<f.order.length)windowFor(f,'move',f.order[f.index+1],f.order,f.index+1);
  else transition(f,manual,'free');
}
function bid(f,p,price){
  const a=f.auction;
  check(!p.skills.includes(3),'百毒不侵生效后不能继续竞拍');
  check(a.leader!==p.id,'你已领先，无需继续出价');
  check(Number.isSafeInteger(price) && price>a.price && price<p.hp,'报价须高于当前价，并至少留下 1 血');
  a.leader=p.id;
  a.price=price;
  log(f,label(p)+' 为「'+skillNames[a.lots[a.index]]+'」出价 '+price+' 血',[p],'bid');
}
function award(f){
  const a=f.auction,skill=a.lots[a.index],name=skillNames[skill];
  const p=person(f,a.leader);
  if(!p)log(f,'「'+name+'」无人出价，流拍');
  else{
    const cost=p.skills.includes(4)?Math.max(1,a.price-3):a.price;
    p.hp-=cost;
    p.skills.push(skill);
    p.receipts.push('第 '+f.round+' 轮 · 拍得「'+name+'」实付 '+cost+' 血');
    log(f,label(p)+' 以 '+a.price+' 点拍得「'+name+'」',[p]);
  }
  if(++a.index===a.lots.length)return beginMove(f);
  Object.assign(a,{price:0,leader:null});
  windowFor(f,'auction');
}
function skill(f,p,d){
  const n=d.skill,targets=d.targets;
  check(p.skills.includes(n)&&!p.used.includes(n)&&[1,7,10,14].includes(n),'此技能当前无法发动');
  check(n===1||f.stage==='free','请在自由阶段发动');
  if(n===10){
    check(suits.slice(0,Math.floor(f.count/3)).includes(d.suit),'请选开局存在的花色');
    const hits=living(f).filter(q=>!q.skills.includes(3)&&q.identity[0]===d.suit);
    log(f,label(p)+' 发动物种消亡 · '+suitNames[d.suit]+' · '+(hits.length?hits.map(label).join('、')+' 各失去 5 点生命':'无人命中'),[p,...hits.filter(q=>q!==p)]);
    for(const q of hits)q.hp-=5;
    combat.eliminate(f,'物种消亡');
    prune(f);
  }else{
    check(Array.isArray(targets)&&targets.length>=1&&targets.length<=(n===14?2:1)&&
      new Set(targets).size===targets.length,'请核对目标人数');
    const list=targets.map(id=>choice(f,id));
    check(list.every(q=>q!==p&&!q.skills.includes(3)),'不能选择自己或百毒不侵的玩家');
    if(n===1){
      const [q]=list;
      p.insight={id:q.id,identity:q.identity};
      log(f,label(p)+' 发动鹰眼',[p]);
    }else{
      if(n===7)p.host=targets[0];
      else p.wolves=targets.slice();
      log(f,label(p)+(n===7?' 寄生于 ':' 指定小狼 ')+list.map(label).join('、'),[p,...list]);
    }
  }
  p.used.push(n);
}
function nextReaction(f,completed,manual=false){
  if(completed)advanceTurn(f,manual);
  else f.step++;
}
// Each choice window has its own serial. Concurrent bids and free actions intentionally
// share one serial, while a late confirmation cannot land on another hit or another lot.
function apply(f,p,d,manual){
  if(d.op==='skill')skill(f,p,d);
  else if(f.stage==='free'){
    if(d.op==='done'){
      check(typeof d.done==='boolean','请选择是否结束自由阶段');
      p.done=d.done;
    }else{
      check(['offer','confirm','cancel'].includes(d.op),'自由阶段只能交易、发动技能或确认结束');
      trade(f,p,d);
    }
  }else if(f.stage==='auction'){
    check(d.op==='bid','当前只能出价');
    bid(f,p,d.price);
  }else{
    check(p.id===f.actor,'请等轮到你再操作',403);
    if(f.stage==='first'&&d.op==='first')chooseFirst(f,choice(f,d.target).id);
    else if(f.stage==='move'&&d.op==='move')move(f,p,d.target,manual);
    else if(activeStages.includes(f.stage)&&d.op==='skip')pass(f,p,manual);
    else if(activeStages.includes(f.stage)&&d.op==='attack')
      nextReaction(f,combat.attack(f,p.id,d.targets),manual);
    else if(responseStages.includes(f.stage)&&d.op==='react'&&typeof d.yes==='boolean')
      nextReaction(f,combat.respond(f,p.id,d.yes),manual);
    else check(false,'当前步骤已变，请重新选择',409);
    return;
  }
  if(living(f).length<=1)finish(f);
  else if(f.stage==='free'&&living(f).every(a=>a.done))transition(f,manual,'hunt');
}

function sync(room,refresh){
  const f=room.game.forest;
  room.phase=f.stage==='ended'?'ended':'forest';
  room.round=f.round;
  room.rounds=4;
  const seats=new Map(f.people.map(p=>[p.id,p.seat]));
  for(const p of roster(room))p.seat=seats.get(p.id);
  for(const [ticket,r] of room.requests)if(room.players.get(r.owner)?.seat!==r.seat)room.requests.delete(ticket);
  if(refresh)setClock(room,room.phase==='ended'||f.waiting?null:rules(room).seconds[f.stage]*1000);
}
function start(room){
  const list=shuffle(roster(room)),count=list.length;
  check(count>=6&&count<=14 && list.every(p=>p.ready),'需要 6～14 人全部准备后开局',409);
  // Anchor unchosen portraits to the lobby seat before shuffling the numbers.
  for(const p of list)p.avatar??=seatFace(p.seat);
  const deck=shuffle(identities(count)),cards=Array.from({length:count},(_,i)=>i+1);
  const people=list.map(({id,name,bot},i)=>({
    id,name,...(bot?{bot:true}:{}),seat:i+1,identity:deck[i],cards:cards.slice(),hp:20,received:0,skills:[],used:[],
    host:null,wolves:null,death:null,insight:null,receipts:[],rank:null
  }));
  const f=room.game.forest={people,count,match:randomUUID(),round:0,step:0,events:[],offers:[],
    battle:null,reaction:null,skipped:[],requests:[]};
  beginRound(f);
  sync(room,true);
}
function act(room,me,d,now=Date.now()){
  const f=room.game.forest,p=person(f,me);
  check(f.stage!=='result','捕食结果展示中，请稍候',409);
  check(!f.waiting,'等待房主开始下一阶段',409);
  check(p?.hp,'仅存活玩家可以操作',403);
  const manual=!automatic(room);
  check(d.match===f.match&&d.step===f.step&&(manual||now<room.deadline),'本次选择已结束，请按最新进度操作',409);
  check(typeof d.nonce==='string' && d.nonce.length>0 && d.nonce.length<=80,'需要有效的操作编号');
  check(!f.requests.some(r=>r.id===me && r.nonce===d.nonce),'这次操作已处理',409);
  const step=f.step;
  apply(f,p,d,manual);
  if(f.step!==step)f.requests=[];
  else f.requests.push({id:me,nonce:d.nonce});
  sync(room,step!==f.step||d.op==='bid');
}

const isReveal=e=>e.hunt||e.cue;
const duration=(room,e)=>e.cue?rules(room).cueMs:rules(room).resultMs;

// The room commits each action once, including any random outcomes.
// Hold its continuation privately and reveal the log only through this scene.
// The previous player list keeps the next reaction, deaths and final scores
// off every screen until the full sequence has played.
function presentResults(room,before){
  const next=room.game.forest;
  if(before.stage==='result'||next.events.length===before.events.length)return;
  const scenes=next.events.slice(before.events.length).filter(isReveal);
  if(!scenes.length)return;
  const events=next.events.splice(0,next.events.indexOf(scenes[0],before.events.length)+1);
  next.step+=scenes.length;
  room.game.forest={
    ...before,events,stage:'result',step:before.step+1,actor:null,order:[],index:0,
    battle:null,reaction:null,requests:[],result:{next,index:0,total:scenes.length}
  };
  room.phase='forest';
  room.round=before.round;
  setClock(room,duration(room,scenes[0]));
}
function advanceResult(room,f){
  const {next}=f.result;
  const i=next.events.findIndex(isReveal);
  if(i>=0){
    f.events.push(...next.events.splice(0,i+1));
    f.result.index++;
    f.step++;
    setClock(room,duration(room,f.events.at(-1)));
  }else{
    next.events=f.events.concat(next.events);
    room.game.forest=next;
    sync(room,true);
  }
}
function endWindow(room,manual=false){
  const f=room.game.forest,p=person(f,f.actor);
  if(f.waiting){
    const next=f.waiting;
    delete f.waiting;
    startPhase(f,next);
  }else if(f.stage==='free')beginHunt(f);
  else if(f.stage==='auction')award(f);
  else if(f.stage==='first')chooseFirst(f);
  else if(f.stage==='move')move(f,p,p.id);
  else if(responseStages.includes(f.stage))nextReaction(f,combat.respond(f,p.id,false),manual);
  else pass(f,p,manual);
  f.requests=[];
  sync(room,true);
}
function timeout(room){
  if(!automatic(room))return;
  const f=room.game.forest;
  if(f.stage==='result')return advanceResult(room,f);
  endWindow(room);
}
// Resolving the final overdue combat choice must not also open the next
// segment or reveal its auction lots. Starting that phase is a separate act.
function advance(room,_data,now=Date.now()){
  const f=room.game.forest;
  check(f.stage!=='result','捕食结果展示中，请稍候',409);
  check(!automatic(room),'已开启自动推进',409);
  check(f.waiting||f.stage==='free'||f.stage==='auction'||now>=room.deadline,'请等待玩家行动或倒计时结束',409);
  endWindow(room,true);
}

function project(f,me){
  const {stage,n,step,actor,order,index,match,events}=f;
  const people=f.people.map(p=>{
    const {id,name,seat,skills,used,protected:safe,sleeping,defended,dodged,host,wolves,done,death}=p;
    return {id,name,...(p.bot?{bot:true}:{}),seat,skills,used,protected:safe,sleeping,defended,dodged,host,wolves,done,death,alive:p.hp>0,
      ...(stage==='ended'?{identity:p.identity,hp:p.hp,rank:p.rank}:{})};
  }).sort((a,b)=>a.seat-b.seat);
  const out={stage,n,step,actor,order,index,match,events,people};
  if(f.waiting)out.waiting=f.waiting;
  if(stage==='result'){
    const {index,total,next}=f.result;
    const event=events.at(-1);
    // A duel row will eventually summarize all side effects, including
    // casualties. Keep that summary out of live views until its last cue.
    const hitId=isReveal(event).hitId;
    if(hitId&&next.events.some(e=>e.cue?.hitId===hitId)){
      const i=events.findLastIndex(e=>e.hunt?.hitId===hitId);
      if(i>=0){
        const row=events[i];
        out.events=events.slice();
        out.events[i]={...row,text:row.text.split(' · ')[0],hunt:{...row.hunt,effects:[]}};
      }
    }
    out.result={event:out.events.at(-1),index,total};
  }
  if(f.auction)out.auction=f.auction;
  if(f.reaction){
    const {attacker,defender}=f.reaction;
    const {actor,targets,index,hit}=f.battle;
    out.strike={attacker,defender,actor,targets,index,wolf:hit.wolf};
  }
  const p=person(f,me);
  if(p){
    const {id,identity,hp,cards,received,insight,receipts}=p;
    const legal=actor!==id?[]:['first','move'].includes(stage)?living(f):
      activeStages.includes(stage)?living(f).filter(q=>combat.canTarget(f,p,q)):[];
    out.self={id,identity,hp,cards,received,insight,receipts,legal:legal.map(byId),freeCards:combat.freeCards(f,p),
      offers:f.offers.filter(o=>o.from===me||o.to===me),
      ...(f.reaction&&actor===id?{reaction:f.reaction}:{})};
  }
  return out;
}

// Only the active seat can act during a turn. Free play and auctions allow
// concurrent decisions, but publish one action at a time to every screen.
function botAction(room){
  const f=room.game.forest;
  if(!room.examples?.length||room.phase!=='forest'||f.stage==='result'||f.waiting)return null;
  const ids=new Set(room.examples.map(p=>p.id));
  if(f.actor&&!ids.has(f.actor))return null;
  const seats=f.actor?[f.actor]:[...ids];
  // Rotate the first bidder so no seat always wins equal bids.
  const offset=f.auction?(f.step%seats.length):0;
  let ready=null;
  for(let i=0;i<seats.length;i++){
    const id=seats[(offset+i)%seats.length];
    const move=bots.choose(project(f,id),f.round,ids);
    if(!move)continue;
    if(move.op!=='done')return {id,move};
    ready??={id,move};
  }
  return ready;
}

function valid(f,players,phase,round,options=defaultForestRules){
  if(!f || f.count!==players.size || f.count<6 || f.count>14 || f.people.length!==f.count ||
    f.round!==round || !segments[round-1]?.includes(f.n) || !Number.isSafeInteger(f.step) || f.step<1 ||
    typeof f.match!=='string' || !Array.isArray(f.events) || !Array.isArray(f.requests) ||
    (phase==='ended'?f.stage!=='ended':phase!=='forest'||(!['result','waiting'].includes(f.stage)&&!Object.hasOwn(defaultForestRules.seconds,f.stage))))return false;
  const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
  const known=id=>players.has(id);
  const ids=a=>unique(a)&&a.every(known);
  const cards=a=>Array.isArray(a)&&a.every(n=>Number.isInteger(n)&&n>=1&&n<=f.count);
  const skills=f.people.flatMap(p=>p.skills);
  const validSkills=[1,2,3].flatMap(r=>skillPool(r,f.count));
  const deck=identities(f.count).sort();
  if(!unique(skills)||!skills.every(n=>validSkills.includes(n))||!ids(f.people.map(byId))||
    !f.people.map(p=>p.identity).sort().every((v,i)=>v===deck[i]))return false;
  const counts=Array(f.count+1).fill(0);
  for(const p of f.people){
    const registered=players.get(p.id);
    if(p.bot!==registered.bot || p.seat!==registered.seat || p.seat>f.count || p.name!==registered.name ||
      !Number.isSafeInteger(p.hp) || p.hp<0 || !!p.death!==(p.hp===0) ||
      !cards(p.cards)||p.cards.some(n=>++counts[n]>f.count) ||
      !unique(p.skills)||!unique(p.used)||!p.used.every(n=>p.skills.includes(n))||
      !Number.isInteger(p.received)||p.received<0||p.received>10 ||
      (p.host!==null&&!known(p.host)) || (p.wolves!==null&&!ids(p.wolves)) ||
      (p.insight && (!known(p.insight.id)||person(f,p.insight.id).identity!==p.insight.identity)) ||
      !Array.isArray(p.receipts))return false;
  }
  if(!ids(f.skipped)||!ids(f.order)||!Number.isInteger(f.index)||f.index<0)return false;
  if(['free','auction','ended','result','waiting'].includes(f.stage)?f.actor!==null:!person(f,f.actor)?.hp)return false;
  if([...activeStages,'move'].includes(f.stage)&&f.order[f.index]!==f.actor)return false;
  if(!Array.isArray(f.offers)||f.offers.length&&f.stage!=='free'||f.offers.some(o=>
    !known(o.from)||!known(o.to)||o.from===o.to||!ids(o.confirmed)||!cards(o.give.cards)||!cards(o.want.cards)))return false;
  const a=f.auction;
  if(!!a!==(f.stage==='auction') || a&&(!unique(a.lots)||a.lots.length!==5||
    !a.lots.every(n=>skillPool(round,f.count).includes(n))||!a.lots[a.index]||
    !Number.isSafeInteger(a.price)||a.price<0||(a.price===0?a.leader!==null:!(person(f,a.leader)?.hp>a.price))))return false;
  const b=f.battle,r=f.reaction;
  if(f.stage==='waiting'){
    const w=f.waiting;
    if(!w||Object.keys(w).length!==3||!Number.isInteger(w.n)||
      b||r||f.order.length||f.requests.length||f.index!==0)return false;
    const points=segments[round-1];
    const previous=w.stage==='free'?'move':w.stage==='hunt'&&w.n===f.n?'free':'hunt';
    if(forestAutomatic(options,previous,allBots(f)))return false;
    if(w.stage==='free')return round<4&&w.round===round+1&&w.n===segments[round][0]&&f.n===points.at(-1);
    if(w.stage==='auction')return round<4&&w.round===round&&w.n===f.n&&f.n===points.at(-1);
    return w.stage==='hunt'&&w.round===round&&f.n===points[0]&&(w.n===f.n||w.n===points[1]);
  }
  if(f.waiting)return false;
  if(f.stage==='result'){
    const {index,total,next}=f.result??{};
    const event=f.events.at(-1);
    return !b&&!r&&!f.order.length&&!!event&&isReveal(event)?.n===f.n&&
      Number.isInteger(index)&&Number.isInteger(total)&&index>=0&&index<total&&
      next?.match===f.match&&next.stage!=='result'&&next.step===f.step+total-index&&
      valid(next,players,next.stage==='ended'?'ended':'forest',round,options)&&
      next.events.filter(isReveal).length===total-index-1;
  }
  if(!responseStages.includes(f.stage))return !b&&!r;
  return !!(b&&r&&activeStages.includes(b.stage)&&b.actor===f.order[f.index]&&
    ids(b.targets)&&b.targets[b.index]&&ids(b.met)&&ids(b.wolves)&&
    (b.follow===null||known(b.follow))&&known(r.attacker)&&known(r.defender)&&
    typeof b.hit.wolf==='boolean'&&r.attacker===b.hit.attacker&&r.defender===b.hit.defender&&
    [b.actor,r.attacker,r.defender].every(id=>person(f,id)?.hp>0)&&
    f.actor===(f.stage==='goat'?r.to:r.defender)&&
    (f.stage==='tail'?Number.isInteger(r.loss)&&person(f,f.actor).cards.length>=2:person(f,r.to)?.hp>0));
}
module.exports={start,act,timeout,advance,automatic,project,valid,botAction,presentResults};
