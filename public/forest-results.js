import {btn,esc,icon,num} from './shared.js';
import {avatar} from './avatars.js';
import {forestName} from './forest-cards.js';
import {huntResults} from './forest-duels.js';

export function involves(h,id){
  return [h.attacker,h.defender,h.target].some(p=>p?.id===id);
}

const winner=h=>h.outcome==='win'?h.attacker:h.outcome==='loss'?h.defender:null;
const outcomes={draw:'战平',void:'已作废',skip:'已跳过',spike:'尖刺出局'};

// A redirected target or an interrupted hit must never imply an identity matchup.
export function recordFor(hits,id,round){
  const attack=[0,0,0],defend=[0,0,0];
  let missed=0;
  for(const e of hits){
    const h=e.hunt;
    if((round&&e.round!==round)||!involves(h,id))continue;
    const score=h.attacker.id===id?attack:h.defender.id===id?defend:null;
    const win=winner(h);
    if(!score||!win&&h.outcome!=='draw')missed++;
    else score[!win?2:win.id===id?0:1]++;
  }
  const line=([w,l,d])=>w+' 胜 '+l+' 负 '+d+' 平';
  return '<div class="fh-stats"><span>进攻 <b>'+line(attack)+'</b></span><span>迎战 <b>'+line(defend)+'</b></span>'+
    (missed?'<span>另有 '+missed+' 击未交手，不计胜负</span>':'')+'</div>';
}

function verdict(h,me){
  const win=winner(h);
  if(!win)return outcomes[h.outcome];
  if(win.id===me)return '你赢了';
  if(h.attacker.id===me||h.defender.id===me)return '你输了';
  return num(win.seat)+' 号胜';
}
function context({round,hunt:h}){
  return '第 '+round+' 轮'+(h.n?' · '+h.n+' 点':'')+(h.total>1?' · '+(h.index+1)+'/'+h.total:'');
}
function effects(h,me,brief=false){
  const target=h.target;
  const redirect=target&&target.id!==h.defender.id;
  const parts=[
    redirect?'原目标 '+num(target.seat)+' 号'+(target.id===me?'（你）':brief?'':' '+target.name):'',
    h.extra&&!h.wolf?'额外捕食':'',
    ...h.effects
  ].filter(Boolean);
  if(!parts.length)return '';
  return '<span class="fh-effects">'+parts.map(esc).join(' · ')+'</span>';
}

// IDs link the same person after migration. Always use the number at the time
// of the hit, including for a redirected or skipped attack.
function side(s,h,p,attacks,large){
  const current=s.forest.people.find(q=>q.id===p.id);
  const won=winner(h)?.id===p.id;
  const mine=p.id===s.forest.self?.id;
  const change=current&&current.seat!==p.seat?'现 '+num(current.seat)+' 号':'';
  const title=attacks?'进攻':h.outcome==='skip'||h.outcome==='void'||h.outcome==='spike'?'目标':'迎战';
  const name=forestName({...p,bot:current?.bot},true);
  const detail=(large?avatar(p.seat,false,s.players?.find(q=>q.id===p.id)?.avatar):'')+
    '<span><span class="fh-seat"><b>'+num(p.seat)+'</b>'+title+(mine?'<em>我</em>':'')+'</span>'+
    name+(change?'<span class="fh-moved">'+change+'</span>':'')+'</span>';
  const cls='fh-side'+(won?' fh-won':'')+(mine?' fh-self':'');
  return large?'<span class="'+cls+'">'+detail+'</span>':
    '<button type="button" class="'+cls+'" data-participant="'+esc(p.id)+'" title="只看 '+esc(p.name)+' 的捕食记录">'+detail+'</button>';
}

export function duelLine(s,h,large=false){
  return '<span class="fh-duel">'+side(s,h,h.attacker,true,large)+
    '<span class="fh-verdict">'+icon('next')+'<strong>'+verdict(h,s.forest.self?.id)+'</strong></span>'+
    side(s,h,h.defender,false,large)+'</span>';
}

export function resultRow(s,e,index){
  const h=e.hunt;
  return '<article class="fh-row" data-hit="'+index+'">'+
    '<div class="fh-head"><span>第 '+(index+1)+' 击 · '+context(e)+'</span>'+
    btn('forestReplay','重看','fh-replay','play','data-id="'+index+'" aria-label="重看第 '+(index+1)+' 击"')+'</div>'+
    duelLine(s,h)+effects(h,s.forest.self?.id)+'</article>';
}

function summary(s,e){
  const h=e.hunt;
  const who=p=>num(p.seat)+' 号'+(p.id===s.me?'（我）':'');
  const line=h.target?.id===s.me&&h.defender.id!==s.me?
    num(h.attacker.seat)+' → '+num(h.defender.seat)+' · 原目标是我':
    who(h.attacker)+' → '+who(h.defender);
  return '<span class="fh-brief"><span>'+line+'</span><b>'+verdict(h,s.me)+'</b></span>';
}

export function latestHunt(s){
  const f=s.forest,hits=huntResults(f),latest=hits.at(-1);
  if(!latest||latest.round!==s.round)return {};
  const h=latest.hunt;
  const head='<span class="fh-head"><span>'+icon('swords')+'上一击 · '+context(latest)+'</span><b>查看战报 '+icon('next')+'</b></span>';
  const card=head+duelLine(s,h,true)+effects(h,s.me,true);
  let html='<section class="fh-latest">'+btn('forestLog',card,'fh-open','','data-id="hunt"')+'</section>';
  if(f.actor===s.me){
    const short='上一击 '+num(h.attacker.seat)+' → '+num(h.defender.seat)+' · '+verdict(h,s.me);
    return {html,compact:btn('forestLog',short,'fh-short','','data-id="hunt"')};
  }
  if(f.stage==='ended'||f.stage==='auction'||f.stage==='move')return {html};
  const previous=hits.slice(-3,-1).filter(e=>e.round===s.round).reverse();
  const recent=previous.map(e=>summary(s,e)).join('');
  const mine=hits.findLast(e=>e.round===s.round&&involves(e.hunt,s.me));
  if(recent)html+=btn('forestLog',recent,'fh-previous','','data-id="hunt"');
  if(mine&&mine!==latest&&!previous.includes(mine)){
    html+=btn('forestLog','与我相关'+summary(s,mine)+icon('next'),'fh-mine','','data-id="mine"');
  }
  return {html};
}
