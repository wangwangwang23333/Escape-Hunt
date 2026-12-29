import {huntResults} from './forest-duels.js';
import {duelLine} from './forest-results.js';
import {avatar} from './avatars.js';
import {btn,esc,icon,num,time} from './shared.js';
import {clockState} from './match-clock.js';
import {skillNames,segments,stageNames,suits,forestNext,forestAutoStage} from './forest-rules.js';
import {skillTips} from './forest-guide.js';
import {identityCard,suitMark,shield,forestName} from './forest-cards.js';

const find=(f,id)=>f.people.find(p=>p.id===id);
const number=(f,id)=>num(find(f,id)?.seat);
const name=p=>forestName(p,true);
const face=(s,p)=>avatar(p.seat,false,s.players.find(player=>player.id===p.id)?.avatar);
const skillButton=(id,label,cls)=>btn('forestSkill',label,cls,'','data-id="'+id+'" title="'+esc(skillTips[id])+'"');
const inHunt=f=>['hunt','retry','extra'].includes(f.stage)||!!f.strike;

function progress(s){
  const f=s.forest,alive=f.people.filter(p=>p.alive).length;
  const path=['free',...segments[s.round-1],...(s.round===s.rounds?['ended']:['auction','move'])];
  const next=f.waiting;
  const current=next?(next.round!==s.round?path.length:path.indexOf(next.stage==='hunt'?next.n:next.stage)):
    path.indexOf(path.includes(f.stage)?f.stage:f.n);
  const steps=f.stage==='ended'?'<strong>终局结算</strong>':path.map((key,i)=>{
    const text=typeof key==='number'?key+' 点捕食':stageNames[key];
    return '<span'+(current===i?' aria-current="step"':i<current?' class="ft-complete"':'')+'><i>'+
      (i<current?icon('check'):i+1)+'</i>'+text+'</span>';
  }).join('');
  return '<div class="ft-progress"><strong>第 <b>'+s.round+'</b> / '+s.rounds+' 轮</strong>'+
    '<div class="ft-steps">'+steps+'</div><strong>'+icon('people')+'存活 <b>'+alive+'</b> / '+f.people.length+'</strong></div>';
}

function relation(f,p){
  const links=[];
  if(p.host){
    const q=find(f,p.host);
    links.push(q.alive?'宿主 '+num(q.seat)+' 号':'宿主已出局');
  }else if(p.alive&&p.used.includes(7))links.push('宿主已出局');
  if(p.wolves){
    const pack=p.wolves.map(id=>find(f,id)).filter(q=>q.alive);
    links.push(pack.length?'小狼 '+pack.map(q=>num(q.seat)).join('、')+' 号':'小狼已出局');
  }
  for(const q of f.people){
    if(!q.alive)continue;
    if(q.wolves?.includes(p.id))links.push('狼王 '+num(q.seat)+' 号');
    if(q.host===p.id)links.push('寄生者 '+num(q.seat)+' 号');
  }
  return links;
}

const outRound=p=>'第 '+p.death.round+' 轮';

function status(f,p){
  if(f.stage==='ended')return p.alive?'第 '+p.rank+' 名':'第 '+p.death.index+' 位出局';
  if(!p.alive)return outRound(p)+'出局';
  if(f.stage==='free'&&p.done)return '<span title="已确认结束" role="img" aria-label="已确认结束">'+icon('check')+'</span>';
  if(inHunt(f)){
    if(p.sleeping)return '冬眠';
    if(p.protected)return '保护区';
  }
  return '';
}

function details(p,f){
  if(!p.alive){
    const reason=p.death.reason;
    const special=reason&&!['对决落败','对战落败'].includes(reason);
    return '<span>'+outRound(p)+'出局'+(special?' · '+esc(reason):'')+'</span>';
  }
  const bits=relation(f,p);
  if(inHunt(f)&&p.defended)bits.push('已迎战');
  if(p.protected)bits.push('保护区');
  if(p.sleeping)bits.push('冬眠');
  return bits.map(bit=>'<span>'+bit+'</span>').join('');
}

function profile(p,f,legacy){
  const skills=p.skills.map(id=>{
    const spent=p.used.includes(id)&&![7,14].includes(id)||id===9&&p.dodged;
    const bound=id===7?p.host:p.wolves?.length;
    const label=!p.alive?' · 已失效':spent?' · 已用':p.used.includes(id)?bound?' · 已绑定':' · 绑定已解除':'';
    return skillButton(id,'<strong>'+skillNames[id]+label+'</strong><span>'+skillTips[id]+'</span>','ft-effect');
  }).join('');
  const close=legacy?'':'<button type="button" popovertarget="ft-seat-'+p.seat+
    '" popovertargetaction="hide" aria-label="关闭">'+icon('close')+'</button>';
  return '<aside class="ft-profile" '+(legacy?'':'popover')+' id="ft-seat-'+p.seat+'"><div>'+
    '<h3>'+num(p.seat)+' 号 · '+name(p)+'</h3>'+close+'</div>'+
    '<div class="ft-states">'+details(p,f)+'</div>'+(skills||'<p>尚未获得技能</p>')+'</aside>';
}

function caption(f,p){
  if(f.stage==='ended')return identityCard(p.identity)+'<span>'+p.hp+' 血 · '+(p.alive?p.skills.length+' 项技能':outRound(p))+'</span>';
  if(!p.alive)return '';
  const links=relation(f,p);
  const skills=p.skills.map(id=>skillNames[id]);
  if(links.length||skills.length){
    const bits=[...links,...skills];
    return '<span class="ft-skills">'+bits.slice(0,2).join(' · ')+'</span>'+(bits.length>2?'<em>+'+(bits.length-2)+'</em>':'');
  }
  return '';
}

// Never consult a private sheet. Final numbers and identities come only from
// the end-of-game projection, including simultaneous eliminations.
function player(s,p){
  const f=s.forest,ended=f.stage==='ended';
  const current=p.id===f.actor||p.id===f.auction?.leader;
  const highlighted=ended?p.rank===1:current;
  const label=status(f,p);
  const badge=label?'<em class="ft-status">'+label+'</em>':'';
  const state=!p.alive?'out':highlighted?'active':!label?'':f.stage==='free'?'ok':inHunt(f)?'safe':'';
  const mark=p.alive&&inHunt(f)&&p.defended?'<span class="ft-defended" role="img" aria-label="已迎战" title="已迎战">'+shield+'</span>':'';
  const summary=caption(f,p);
  const legacy=typeof HTMLButtonElement!=='undefined'&&!('popoverTargetElement' in HTMLButtonElement.prototype);
  return '<div class="ft-place" data-seat="'+p.seat+'" data-state="'+state+'">'+
    (legacy?'<details><summary class="ft-seat">':'<button type="button" popovertarget="ft-seat-'+p.seat+'" class="ft-seat">')+
    face(s,p)+'<span class="ft-person"><span class="ft-name"><b>'+num(p.seat)+'</b>'+name(p)+mark+badge+'</span>'+
    (summary?'<span class="ft-caption">'+summary+'</span>':'')+'</span>'+
    (legacy?'</summary>':'</button>')+profile(p,f,legacy)+(legacy?'</details>':'')+'</div>';
}

function sequence(f){
  if(f.stage==='ended'||f.waiting)return '';
  if(f.stage==='auction'){
    const a=f.auction;
    return '<section class="ft-queue ft-lots"><h3>竞拍顺序 <b>'+(a.index+1)+' / '+a.lots.length+'</b></h3><div>'+
      a.lots.map((id,i)=>skillButton(id,skillNames[id],i===a.index?'ft-now':i<a.index?'ft-before':'')).join('')+'</div></section>';
  }
  if(f.stage==='free')return matchups(f.people.length);
  const first=f.stage==='first';
  const ids=first?f.people.filter(p=>p.alive).map(p=>p.id):f.order;
  const title=first?'先手人选':f.stage==='move'?'迁徙顺序':f.stage==='retry'?'补问顺序':'行动顺序';
  const tally=first?'':f.index+1+' / '+ids.length;
  const legend=inHunt(f)&&f.people.some(p=>p.alive&&p.defended)?'<small>'+shield+'已迎战</small>':'';
  return '<section class="ft-queue"><h3>'+title+legend+'<b>'+tally+'</b></h3><div>'+ids.map((id,i)=>{
    const p=find(f,id);
    const state=!p.alive?'ft-out':first?'':i===f.index?'ft-now':i<f.index?'ft-before':'';
    return '<span class="'+state+'" title="'+esc(p.name)+'">'+num(p.seat)+'</span>';
  }).join('')+'</div></section>';
}

function countdown(s){
  const left=clockState(s)?.left??0;
  return '<div class="ft-time">'+icon('clock')+'<b id="time" data-time role="timer" aria-label="剩余时间">'+time(left)+'</b></div>';
}

function auction(f){
  const a=f.auction,id=a.lots[a.index];
  return '<div class="ft-hero-line">'+skillButton(id,skillNames[id]+icon('book'),'ft-skill')+'</div>'+
    '<div class="ft-bid">'+(a.leader?'<strong>'+a.price+' 血</strong> · '+number(f,a.leader)+' 号领先':'1 血起拍')+'</div>'+
    '<p>'+skillTips[id]+'</p>';
}

function final(f){
  const wins=f.people.filter(p=>p.rank===1);
  const title=wins.length>1?wins.length+' 人并列获胜':wins.length?'本局冠军':'本局平局';
  return '<div class="ft-hero-line">'+title+'</div>'+
    (wins.length?'<div class="ft-victory">'+(wins.length===1?num(wins[0].seat)+' 号 '+name(wins[0]):wins[0].hp+' 血 · '+wins[0].skills.length+' 项技能')+'</div>':
      '<p>全员出局</p>');
}

function focus(s){
  const f=s.forest,actor=find(f,f.actor),stage=f.stage;
  if(stage==='free'){
    const alive=f.people.filter(p=>p.alive);
    const confirmed=alive.filter(p=>p.done).length;
    return '<div class="ft-hero-line">交流与交易</div>'+
      '<div class="ft-bid">'+confirmed+' / '+alive.length+' 人已确认结束</div>'+
      '<progress aria-label="已确认结束" value="'+confirmed+'" max="'+alive.length+'"></progress>';
  }
  if(stage==='auction')return auction(f);
  if(stage==='ended')return final(f);
  const who='<div class="ft-hero-line"><b>'+num(actor.seat)+'</b>'+name(actor)+'</div>';
  if(f.strike){
    const h=f.strike;
    const targets=h.targets?.length>1?'<p>目标顺序　'+h.targets.map((id,i)=>i===h.index?'<strong>'+number(f,id)+'</strong>':number(f,id)).join(' → ')+'</p>':'';
    return who+'<div class="ft-bid ft-duel">'+(h.wolf?'小狼 ':'')+number(f,h.attacker)+' 号'+
      '<span role="img" aria-label="攻击">'+icon('next')+'</span>'+number(f,h.defender)+' 号</div>'+targets;
  }
  const next=f.order.slice(f.index+1).map(id=>find(f,id)).find(p=>p.alive);
  const hint=stage==='retry'?(actor.defended?'放弃不扣血':'放弃将扣 '+f.n+' 血'):
    stage==='extra'?'放弃不扣血':stage==='first'?'森林权杖':next?'下一位　'+num(next.seat)+' 号 '+name(next):'';
  return who+(hint?'<div class="ft-bid">'+hint+'</div>':'');
}

function manualAction(s,host){
  const f=s.forest;
  if(f.stage==='ended'||forestAutoStage(s))return '';
  const label={
    free:'结束交流',auction:f.auction?.leader?'确认成交':'确认流拍',first:'随机选先手',
    hunt:'暂时跳过',retry:'放弃捕食',extra:'放弃额外捕食',move:'留在原位',
    goat:'不替挡',tail:'不使用断尾',dodge:'不闪避',waiting:'开始下一阶段'
  }[f.stage];
  const timed=!f.waiting&&!['free','auction'].includes(f.stage);
  const disabled=timed&&!clockState(s)?.expired;
  const info=f.waiting?'等待房主开始':host?(timed?'到时仍可操作，房主可代选':'由房主确认结束'):'到时仅提醒，仍可操作';
  return '<div class="ft-manual"><span>'+info+'</span>'+
    (host?btn('forestAdvance',label+icon('next'),'ft-go','',
      'data-step="'+f.step+'"'+(timed?' data-after-clock':'')+(disabled?' disabled':'')):'')+'</div>';
}

function hero(s,host){
  const f=s.forest;
  if(f.waiting)return '<section class="ft-hero"><div class="ft-scene" aria-live="polite">'+
    '<div class="ft-bid">下一阶段</div><div class="ft-hero-line">'+forestNext(f.waiting)+'</div></div>'+
    manualAction(s,host)+'</section>';
  const title={
    free:'剩余时间',hunt:'选择捕食目标',retry:'补问 · 最后一次机会',extra:'大胃王 · 额外捕食',
    first:'指定先手',goat:'替罪羊 · 是否替挡',dodge:'是否闪避',tail:'是否断尾',auction:'正在竞拍',move:'是否换座'
  }[f.stage];
  return '<section class="ft-hero">'+(title?'<div class="ft-title"><h2>'+title+'</h2>'+countdown(s)+'</div>':'')+
    '<div class="ft-scene" aria-live="polite">'+focus(s)+'</div>'+manualAction(s,host)+'</section>';
}

function matchups(count){
  const ring=suits.slice(0,Math.floor(count/3));
  if(ring.length>2)ring.push(ring[0]);
  return '<section class="ft-aid"><div>字母克制<strong>K → Q → J → K</strong></div>'+
    '<div>同字母比花色<strong>'+ring.map(suitMark).join(count<9?' 平局 ':' → ')+'</strong></div></section>';
}

function feed(s){
  const f=s.forest;
  const hits=huntResults(f),last=hits.at(-1);
  if((inHunt(f)||f.waiting)&&last?.round===s.round){
    const recent=hits.slice(-3,-1).filter(e=>e.round===last.round).reverse().map(({hunt:h})=>{
      const win=h.outcome==='win'?h.attacker:h.outcome==='loss'?h.defender:null;
      const result=win?num(win.seat)+' 号胜':({draw:'战平',void:'作废',skip:'跳过',spike:'尖刺出局'})[h.outcome];
      return '<div><span>'+num(h.attacker.seat)+' → '+num(h.defender.seat)+'</span><b>'+result+'</b></div>';
    }).join('');
    const h=last.hunt;
    const effects=[h.target.id!==h.defender.id?'原目标 '+num(h.target.seat)+' 号':'',...h.effects].filter(Boolean);
    return '<section class="ft-feed fd-latest"><h3>'+icon('swords')+'捕食结果'+
      btn('forestLog','查看战报'+icon('next'),'ft-more','','data-id="hunt"')+'</h3>'+
      btn('forestReplay',duelLine(s,h,true)+'<span class="fd-effects">'+
        esc(effects.join(' · ')||(h.n?h.n+' 点捕食':'捕食'))+'</span><span class="fd-again">'+icon('play')+'重看</span>',
        'fd-slot','','data-id="'+(hits.length-1)+'" aria-label="重看上一击"')+
      (recent?'<div class="fd-recent">'+recent+'</div>':'')+'</section>';
  }
  const events=[];
  let round;
  for(let i=f.events.length-1;i>=0&&events.length<5;i--){
    const e=f.events[i];
    // Stage announcements and bids already have dedicated panels. The full
    // log keeps every entry with the seats that were visible at the time.
    if(e.cue||e.kind==='stage'||e.kind==='bid')continue;
    const marker=e.round!==round?'第 '+e.round+' 轮':'';
    events.push('<li><i>'+marker+'</i>'+(e.kind==='duel'?icon('swords'):'')+'<span>'+esc(e.text)+'</span></li>');
    round=e.round;
  }
  return events.length?'<section class="ft-feed"><h3>'+icon('history')+'最新战报'+
    btn('forestLog','全部记录'+icon('next'),'ft-more','','data-id="all"')+'</h3><ol>'+events.join('')+'</ol></section>':'';
}

export function forestScreen(s,host=false){
  const f=s.forest;
  if(f.result?.event.cue)return '<main class="ft-screen" data-phase="result"><h2>'+
    skillNames[f.result.event.cue.skill]+'</h2></main>';
  if(f.result)return '<main class="ft-screen" data-phase="result"><h2>捕食结果</h2>'+
    duelLine(s,f.result.event.hunt,true)+'</main>';
  const order=f.people.slice().sort((a,b)=>f.stage==='ended'?
    (a.rank??Infinity)-(b.rank??Infinity)||(a.death?.index??0)-(b.death?.index??0)||a.seat-b.seat:a.seat-b.seat);
  const split=Math.ceil(order.length/2);
  const group=people=>'<section class="ft-bank">'+people.map(p=>player(s,p)).join('')+'</section>';
  return '<main class="ft-screen" data-phase="'+f.stage+'">'+progress(s)+
    '<div class="ft-columns">'+group(order.slice(0,split))+
    '<div class="ft-center">'+hero(s,host)+sequence(f)+feed(s)+'</div>'+group(order.slice(split))+'</div></main>';
}
