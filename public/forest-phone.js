import {btn,esc,icon,num,time} from './shared.js';
import {identityCard as face,numberCard,suitMark,shield,noteTag,forestName} from './forest-cards.js';
import {parseMark} from './forest-mark.js';
import {avatar} from './avatars.js';
import {clockState} from './match-clock.js';
import {skillTips} from './forest-guide.js';
import {skillNames,stageNames,suits,suitNames,forestNext,forestAutoStage} from './forest-rules.js';
import {skillEmblem} from './forest-emblems.js';
import {latestHunt} from './forest-results.js';

const person=(f,id)=>f.people.find(p=>p.id===id);
const label=p=>num(p.seat)+' 号';
const named=p=>label(p)+' · '+forestName(p);
const codes=(f,ids)=>ids.map(id=>num(person(f,id).seat)).join(' → ');
const has=(p,id)=>p.skills.includes(id);
const count=(cards,n)=>cards.filter(c=>c===n).length;
const key=(act,id,text,cls='fp-key',props='')=>btn('fp'+act,text,cls,'','data-id="'+esc(id)+'" '+props);
const on=value=>'aria-pressed="'+!!value+'"';
const disabled=ok=>ok?'':' disabled';
const primary=(act,title,enabled=true,id='',props='')=>key(act,id,title,'fp-main',props+disabled(enabled));
const pair=(left,right)=>'<div class="fp-pair">'+left+right+'</div>';
const hint=(text,risk=false)=>'<p'+(risk?' class="fp-risk"':'')+'>'+text+'</p>';
const section=html=>'<section class="fp-box">'+html+'</section>';
const title=(text,sub='')=>'<h2>'+text+'</h2>'+(sub?hint(sub):'');
const skillLink=(id,text=skillNames[id],cls='fp-key')=>btn('forestSkill',text,cls,'','data-id="'+id+'"');
const hunt=stage=>['hunt','retry','extra'].includes(stage);
const readySkills=p=>[7,14,10].filter(id=>has(p,id)&&!p.used.includes(id));
const usable=(p,n)=>p.alive&&has(p,n)&&!p.used.includes(n);
const current=f=>'data-step="'+f.step+'" data-match="'+esc(f.match)+'"';

// Keep selections across live updates, never across action windows, seats or games.
let draft;
function choices(s){
  const f=s.forest, p=person(f,s.me), owner=JSON.stringify([s.code,f.match,s.me]);
  if(draft?.owner!==owner||draft.step!==f.step||draft.seat!==p.seat){
    draft={owner,step:f.step,seat:p.seat,targets:[],skillTargets:[]};
  }
  if(!p.alive&&(draft.trade||draft.quote||draft.skill||draft.ask))resetMenu(draft);
  if(draft.skill&&!usable(p,draft.skill))draft.skill=0;
  if(draft.skill&&draft.skillTargets.some(id=>!person(f,id)?.alive)){
    draft.skillTargets=[];
    draft.changed=true;
  }
  return draft;
}

export function concealForest(){
  if(draft)draft.revealed=draft.cards=draft.insight=false;
}
function identityTip(x,n){
  if(x==='Joker')return '遇到普通身份，进攻方赢。两张 Joker 打平。';
  const ring=suits.slice(0,Math.floor(n/3)),i=ring.indexOf(x[0]);
  const beats={K:'Q',Q:'J',J:'K'},rank=x[1];
  const suit=ring.length===2?'同字母平局':suitMark(x[0])+' 胜 '+suitMark(ring[(i+1)%ring.length])+
    (ring.length===4?'，与 '+suitMark(ring[(i+2)%4])+' 平局':'');
  return '<b>'+rank+' 胜 '+beats[rank]+'，负于 '+beats[beats[rank]]+'</b> · '+suit;
}
function status(s,d,p,manual){
  const f=s.forest,h=f.self, clock=clockState(s);
  const stage=(hunt(f.stage)||f.stage==='first'||f.strike?f.n+' 点 · ':'')+stageNames[f.stage];
  const timer=clock?'<b id="time" data-time role="timer" aria-label="剩余时间">'+time(clock.left)+'</b>':'';
  if(d.quote&&p.alive)return '<div class="fp-line fp-mini"><strong>自由阶段</strong><span>'+h.hp+' 血</span>'+timer+'</div>';
  const eye=usable(p,1)&&!d.skill&&!f.waiting?key('Skill',1,'鹰眼','fp-eye','aria-label="鹰眼，查验身份"'):'';
  const tools=key('Reveal','',d.revealed?face(h.identity)+icon('up'):icon('lock')+'看身份','fp-info',on(d.revealed)+' aria-label="'+(d.revealed?'收起身份 '+esc(h.identity):'看身份')+'"')+
    '<strong class="fp-health"><span aria-hidden="true">♥</span> '+h.hp+' 血</strong>'+
    key('Cards','','手牌 '+h.cards.length+icon(d.cards?'up':'down'),'fp-info',on(d.cards));
  const hand=d.cards?'<div class="fp-cards">'+f.people.map(({seat})=>numberCard(seat,count(h.cards,seat))).join('')+'</div>':'';
  const insight=h.insight&&d.insight?'<div class="fp-insight">鹰眼 · '+named(person(f,h.insight.id))+' '+face(h.insight.identity)+'</div>':'';
  const viewEye=h.insight?key('Insight','',d.insight?'收起':'鹰眼','fp-eye',on(d.insight)+' aria-label="查看鹰眼结果"'):'';
  const context=f.waiting?'等待房主开启':('第 '+s.round+' / '+(s.rounds||4)+' 轮'+
    (!p.alive?' · 观战':manual?' · 到时仅提醒':''));
  return '<section class="fp-box fp-top"><div class="fp-banner"><div><small>'+context+
    '</small><h2>'+(f.waiting?forestNext(f.waiting):stage)+'</h2></div>'+eye+viewEye+timer+'</div><div class="fp-stats">'+tools+'</div>'+
    (d.revealed?hint(identityTip(h.identity,f.people.length)):'')+hand+insight+'</section>';
}
function grid(f,allowed,selected,{reason,paid=false,ordered=false}={}){
  return '<div class="fp-grid">'+f.people.map(p=>{
    const k=selected.indexOf(p.id),ok=allowed.includes(p.id);
    const state=!p.alive?'淘汰':p.id===f.self.id?'我':reason?.(p,ok)||'';
    const copies=count(f.self.cards,p.seat);
    const serial=paid?numberCard(p.seat,copies):'<b>'+num(p.seat)+'</b>';
    const cell=f.self.notebook?.cells[p.id];
    const tag=state?'<small>'+state+'</small>':noteTag(cell);
    const fought=p.alive&&hunt(f.stage)&&p.defended;
    const {hp,identity}=parseMark(cell?.mark);
    const note=cell&&!state?'笔记 '+[hp===null?'':hp+' 血',identity].filter(Boolean).join(' '):'';
    const name='<span class="fp-person">'+forestName(p)+tag+'</span>';
    const done=f.stage==='free'&&p.alive&&p.done;
    const mark=k>=0?'<i aria-hidden="true">'+(ordered?k+1:icon('check'))+'</i>':
      done?'<i class="fp-finished" aria-label="已完成">'+icon('check')+'</i>':'';
    const guard=fought?'<span class="fp-guard">'+shield+'</span>':'';
    const desc=[label(p),esc(p.name),state,note,fought?'已迎战':'',paid?copies+' 张卡':'',ordered&&k>=0?'第 '+(k+1)+' 位':''].filter(Boolean).join('，');
    return key('Pick',p.id,serial+name+mark+guard,'fp-pick',
      current(f)+' '+on(k>=0)+disabled(ok)+' aria-label="'+desc+'"');
  }).join('')+'</div>';
}
function order(f){
  if(!f.order.length)return '';
  return '<div class="fp-order" aria-label="行动顺序">'+f.order.map((id,i)=>{
    const p=person(f,id);
    return '<b class="'+(i===f.index?'fp-now':i<f.index||!p.alive?'fp-past':'')+
      (id===f.self.id?' fp-you':'')+'" title="'+esc(p.name)+'">'+num(p.seat)+'</b>';
  }).join('')+'</div>';
}
function traits(f,p){
  const list=[];
  if(!p.alive)return '第 '+p.death.round+' 轮出局';
  if(f.stage==='free'&&p.id!==f.self.id&&p.done)list.push('已完成');
  if(hunt(f.stage)&&p.sleeping)list.push('冬眠');
  if(hunt(f.stage)&&p.protected)list.push('保护区');
  if(p.host)list.push('宿主 '+label(person(f,p.host)));
  if(p.wolves?.length)list.push('小狼 '+p.wolves.map(id=>label(person(f,id))).join('、'));
  for(const other of f.people){
    if(other.host===p.id)list.push('被 '+label(other)+' 寄生');
    if(other.wolves?.includes(p.id))list.push('狼王 '+label(other));
  }
  if(hunt(f.stage)&&p.dodged)list.push('已闪避');
  return list.join(' · ');
}
function roster(s,d,me){
  const f=s.forest,skills=me.alive&&me.skills.length;
  const seats=key('Roster','',icon('people')+(f.order.length?'顺序与座位':skills?'座位':'座位和技能')+
    ' · '+f.people.filter(p=>p.alive).length+' 人存活'+icon(d.roster?'up':'down'),'fp-toggle','aria-expanded="'+!!d.roster+'"');
  const mine=skills?key('Mine','',icon('skill')+'我的技能 '+skills+icon(d.mine?'up':'down'),
    'fp-toggle','aria-expanded="'+!!d.mine+'"'):'';
  const list=d.roster?order(f)+f.people.map(p=>{
      const a=s.players.find(q=>q.id===p.id);
      return '<article class="fp-player">'+avatar(p.seat,false,a?.avatar)+'<div><b>'+named(p)+(p.id===s.me?'（我）':'')+(p.alive&&hunt(f.stage)&&p.defended?'<span class="fp-fought" role="img" aria-label="已迎战">'+shield+'</span>':'')+'</b>'+
        '<small>'+traits(f,p)+'</small>'+(p.alive&&p.skills.length?skillList(p):'')+'</div>'+
        (p.id===s.me?'':btn('forestNotes',noteTag(f.self.notebook?.cells[p.id])||icon('edit'),'fp-mark','',
          'aria-label="给 '+label(p)+' 记笔记" data-id="'+esc(p.id)+'"'))+'</article>';
    }).join(''):'';
  const traitsShown=traits(f,me);
  return '<section class="fp-more"><div class="fp-tools">'+seats+mine+'</div>'+
    (mine&&d.mine?(traitsShown?hint(traitsShown):'')+skillList(me):'')+list+'</section>';
}
function skillList(p){
  return '<div class="fp-tags">'+p.skills.map(n=>{
    const linked=n===7?p.host:p.wolves?.length;
    const state=!p.used.includes(n)?'':[7,14].includes(n)?(linked?' · 已绑定':' · 关系结束'):' · 已用';
    return skillLink(n,skillNames[n]+state+icon('next'),'fp-chip');
  }).join('')+'</div>';
}
const skillTargets=(f,p)=>f.people.filter(q=>q.alive&&q!==p&&!has(q,3)).map(q=>q.id);
const skillActions={7:'绑定宿主',10:'物种消亡',14:'指定小狼'};
const quick=n=>key('Skill',n,skillEmblem(n)+skillActions[n],'fp-quick');
const availableSuits=f=>suits.slice(0,Math.floor(f.people.length/3));
function chooseSkill(f,d,p){
  const n=d.skill,ids=skillTargets(f,p);
  const body=n===10?'<div class="fp-suits">'+availableSuits(f).map(suit=>
    key('Suit',suit,suitMark(suit)+suitNames[suit],'fp-key',on(suit===d.suit))).join('')+'</div>'+
      hint('每局一次，你也可能损失 5 血。',true):
    grid(f,ids,d.skillTargets,{reason:(_,ok)=>ok?'':'免疫'})+
    (!ids.length?hint('没有合适的目标。'):'');
  const chosen=n===10?suitNames[d.suit]:d.skillTargets.map(id=>label(person(f,id))).join('、');
  const note=n===1?'查验一人的身份，仅你可见。':
    n===7?'选择宿主，确认后不能更换。':n===14?'指定 1～2 名小狼，不能补选。':skillTips[n];
  return section(title(skillNames[n],note)+(d.changed?hint('目标已淘汰，请重新选择。',true):'')+body+pair(key('Back','','返回'),
    primary('Use',({1:'查验',7:'绑定',10:'发动',14:'指定'})[n]+(chosen?' '+chosen:''),!!chosen,n,current(f))));
}

function terms(t,edit=false){
  const cards=[...new Set(t.cards)].sort((a,b)=>a-b).map(n=>{
    const card=numberCard(n,count(t.cards,n));
    return edit?key('Remove',n,card+icon('minus'),'fp-remove','aria-label="移除一张 '+num(n)+' 号卡"'):card;
  });
  return [(t.hp?'<span class="fp-life">♥ '+t.hp+'</span>':''),...cards].join('')||'—';
}
function ownQuote(f,o){
  const own=o.from===f.self.id;
  return {id:o.id,version:o.version,to:own?o.to:o.from,give:own?o.give:o.want,want:own?o.want:o.give};
}
function quoteError(f,q,empty='选择要交换的生命或号码卡。'){
  if(!q.give.hp&&!q.want.hp&&!q.give.cards.length&&!q.want.cards.length)return empty;
  if(q.give.hp>=f.self.hp)return '付出后至少要保留 1 血。';
  if(q.want.hp>10-f.self.received)return '超过本轮可收取的生命。';
  if(q.give.cards.some(n=>count(q.give.cards,n)>count(f.self.cards,n)))return '手里没有足够的号码卡。';
  return '';
}
const quoteSummary=q=>'<div class="fp-terms"><span>我付出</span><b>'+terms(q.give)+'</b><span>我收到</span><b>'+terms(q.want)+'</b></div>';
function offerList(f,d){
  const offers=[...f.self.offers].reverse();
  if(!offers.length)return '';
  // Keep the first actionable proposal in view, even if a newer one is waiting on the other seat.
  const pending=o=>o.confirmed.includes(f.self.id)?2:o.confirmed.length?0:1;
  offers.sort((a,b)=>pending(a)-pending(b));
  const rest=offers.length>1?key('Offers','',d.offers?'收起其他报价':'另有 '+(offers.length-1)+' 笔报价',
    'fp-toggle','aria-expanded="'+!!d.offers+'"'):'';
  return (d.offers?offers:offers.slice(0,1)).map(o=>{
    const q=ownQuote(f,o), mine=o.confirmed.includes(f.self.id), other=o.confirmed.includes(q.to);
    const props=current(f)+' data-version="'+o.version+'"';
    const error=quoteError(f,q);
    return section('<div class="fp-offer"><strong>'+named(person(f,q.to))+'</strong><small>'+
      (mine?'等对方确认':other?'对方已确认':o.to===f.self.id?'收到报价':'已发出')+'</small></div>'+
      quoteSummary(q)+(error?hint(error,true):'')+'<div class="fp-deal-actions">'+
      key('Cancel',o.id,'撤销','fp-key',props)+key('Edit',o.id,'改价','fp-key',props)+
      primary('Confirm',mine?'已确认':other?'确认成交':'确认报价',!mine&&!error,o.id,props)+'</div>');
  }).join('')+rest;
}
function tradeEditor(f,d){
  const q=d.quote,peer=person(f,q.to),self=f.self;
  const stale=q.id&&!self.offers.some(o=>o.id===q.id&&o.version===q.version);
  if(!peer?.alive||stale)return section(title('报价已变化','请重新查看最新报价。')+key('Back','','返回','fp-main'));
  const side=q[d.side],giving=d.side==='give',max=giving?Math.min(self.hp-1,10):10-self.received;
  const botTip=peer.bot?'人机只考虑等值交换，1 血约合 1 张卡。':undefined;
  const error=quoteError(f,q,botTip);
  const tip=error||botTip||(q.id?'改价后，双方需重新确认。':'双方确认后成交。');
  const tab=(k,name)=>'<div class="fp-side">'+key('Side',k,name+icon(d.side===k?'check':'next'),'fp-key',on(d.side===k))+
    '<div>'+terms(q[k],d.side===k)+'</div></div>';
  const pick=f.people.map(({seat})=>{
    const held=count(self.cards,seat),n=count(side.cards,seat),available=giving?held:f.people.length;
    return key('Card',seat,numberCard(seat,giving?held-n:1),
      'fp-num',on(n)+' aria-label="'+num(seat)+' 号卡，已选 '+n+(giving?'，剩 '+(held-n):'')+'"'+disabled(n<available));
  }).join('');
  return section('<div class="fp-line"><strong>与 '+named(peer)+' 交易</strong>'+key('Back','','取消','fp-link')+'</div>'+
    '<div class="fp-sides">'+tab('give','我付出')+tab('want','我收到')+'</div>'+
    '<div class="fp-line"><b>生命</b><div class="fp-step">'+
    key('HP',-1,icon('minus'),'fp-key','aria-label="少 1 血"'+disabled(side.hp))+'<output>'+side.hp+'</output>'+
    key('HP',1,icon('plus'),'fp-key','aria-label="多 1 血"'+disabled(side.hp<max))+'</div></div>'+
    '<div class="fp-grid fp-deck">'+pick+'</div>'+
    hint(tip,!!error&&(side.hp>0||side.cards.length>0))+
    primary('Offer',q.id?'发送新报价':'发送报价',!error,'',current(f)));
}
function free(f,d,p){
  if(d.quote)return tradeEditor(f,d);
  const alive=f.people.filter(a=>a.alive),skills=readySkills(p);
  if(d.trade){
    const traders=alive.filter(q=>q!==p).map(q=>q.id);
    return section('<div class="fp-line"><h2>选择交易对象</h2>'+key('Back','','取消','fp-link')+'</div>'+
      grid(f,traders,[])+hint('本轮还可收 '+(10-f.self.received)+' 血'));
  }
  const finished=alive.filter(a=>a.done).length;
  const warn=skills.filter(n=>n===7||n===14).map(n=>skillNames[n]);
  const caution=[warn.length?warn.join('、')+'尚未绑定':'',f.self.offers.length?'自由阶段结束后，未成交的报价会取消':''].filter(Boolean).join('。');
  const trade=key('Trade','',icon('sort')+'发起交易','fp-key',current(f));
  const done=p.done?key('Done','no','撤回完成','fp-key',current(f)):primary('Done','我已完成',true,'yes',current(f));
  const actions=d.ask==='done'&&caution?hint(caution+'。仍要结束吗？',true)+pair(key('Back','','先等等'),
    primary('Finish','仍要结束',true,'',current(f))):pair(trade,done);
  return section('<div class="fp-line"><h2>'+finished+' / '+alive.length+' 人已完成</h2>'+
    (p.done?'<small class="fp-next">已确认</small>':'')+'</div>'+
    '<progress max="'+alive.length+'" value="'+finished+'" aria-label="自由阶段已完成"></progress>'+
    (skills.length?'<div class="fp-tags">'+skills.map(quick).join('')+'</div>':'')+actions)+offerList(f,d);
}
function choosePlayer(f,d,p,manual){
  const battle=hunt(f.stage),multi=battle&&has(p,13),paid=battle&&!f.self.freeCards;
  const first=f.stage==='first',retry=f.stage==='retry';
  const allowed=f.self.legal.filter(id=>f.stage!=='move'||id!==p.id);
  const board=grid(f,allowed,d.targets,{paid,ordered:multi,reason:(q,ok)=>!battle?'':
    q.sleeping?'冬眠':q.protected?'保护区':!ok?'缺卡':f.stage==='extra'&&(has(q,3)||has(q,9))?'会作废':
    has(q,2)&&!has(p,3)?'尖刺':''});
  const skip=f.stage==='hunt'?'先跳过':retry||f.stage==='extra'?'放弃':'留在原位';
  const picked=d.targets.length>0,target=picked?person(f,d.targets[0]):null;
  const name=first?'谁先行动？':battle?multi?'按顺序选 1～3 人':'选择捕食目标':'和谁换座？';
  const cost=d.targets.map(id=>numberCard(person(f,id).seat)).join('<span>→</span>');
  const action=paid?(picked?'使用'+cost:'确认捕食'):battle?'直接捕食'+(picked?' '+codes(f,d.targets):''):
    first?(picked?'指定 '+label(target):'指定先手'):(picked?'换到 '+label(target):'换座');
  const confirm=primary('Select',action,picked,'',current(f));
  const warning=d.ask==='skip'?hint('放弃会失去 '+f.n+' 血'+(f.self.hp<=f.n?'，你将出局。':'。'),true)+
    pair(key('Back','','返回'),primary('Pass','确认放弃',true,'',current(f))):
    d.ask==='risk'?hint(risk(f,p,d.targets)+(paid?' 已出的牌不退。':''),true)+
      pair(key('Back','','返回'),primary('Risk','仍要捕食',true,'',current(f))):'';
  const note=retry?(p.defended?'已迎战，放弃不扣血':(manual?'放弃扣 ':'放弃或超时扣 ')+f.n+' 血'):
    first&&!manual?'超时随机指定':'轮到你';
  const heading='<div class="fp-line"><h2>'+name+'</h2><small class="'+(retry&&!p.defended?'fp-risk':'fp-next')+'">'+note+'</small></div>';
  return section(heading+(f.stage==='move'&&target?hint(named(p)+' ⇄ '+named(target)):'')+
    board+(!allowed.length?hint('没有人可以'+(battle?'捕食':'换座')+'。'):'')+
    (warning||(first?confirm:pair(key('Skip','',skip,'fp-key',current(f)),confirm))));
}
function react(f){
  const r=f.self.reaction,a=person(f,r.attacker),b=person(f,r.defender);
  const credit=r.credit??0,tail=f.stage==='tail',fatal=tail&&f.self.hp+credit<=r.loss;
  const ask=f.stage==='goat'?'替 '+label(b)+' 迎战？':f.stage==='dodge'?'转给 '+named(person(f,r.to))+'？':
    '本次损失 '+r.loss+' 血'+(credit?'，同时获得 '+credit+' 血':'');
  const text=f.stage==='goat'?'整局只能替人迎战一次。':f.stage==='dodge'?'每段仅限一次。':
    fatal?'不发动将出局。':'';
  const accept=tail?'随机弃 2 张免伤':f.stage==='goat'?'代为迎战':'转移攻击';
  return section(title(ask,(f.strike.wolf?'小狼跟随 · ':'')+named(a)+' → '+named(b))+
    (text?hint(text,fatal):'')+pair(key('React','no','不用','fp-key',current(f)),primary('React',accept,true,'yes',current(f))));
}

function auction(f,d,p){
  const {lots,index,price,leader}=f.auction;
  const id=lots[index],hp=f.self.hp,max=hp-1,min=price+1;
  const cost=n=>has(p,4)?Math.max(1,n-3):n;
  const queue='<div class="fp-line">'+skillLink(id,skillEmblem(id)+skillNames[id]+icon('next'),'fp-lot')+
    key('Lots','', '第 '+(index+1)+' / '+lots.length+' 项'+icon(d.lots?'up':'down'),'fp-link','aria-label="本轮拍品" aria-expanded="'+!!d.lots+'"')+'</div>'+
    (d.lots?'<div class="fp-lots">'+lots.map((n,i)=>skillLink(n,skillNames[n],
      'fp-chip'+(i===index?' fp-now':i<index?' fp-past':''))).join('')+'</div>':'');
  const line=leader?'<div class="fp-line"><strong>'+(leader===p.id?'你领先':named(person(f,leader))+' 领先')+'</strong><em>'+price+' 血</em></div>':
    '<div class="fp-line"><strong>起拍</strong><em>1 血</em></div>';
  const leading=leader===p.id;
  const locked=has(p,3)?'百毒不侵生效，不能再出价。':max<min?'生命不足，需保留 1 血。':'';
  // Keep a player's draft fixed when a higher bid lands, including before the first tap.
  const amount=d.bid??=min,chosen=leading?price:amount;
  const preview='<div class="fp-pay">'+(cost(chosen)!==chosen?'实付 '+cost(chosen)+' 血 · ':'')+'成交后剩 '+(hp-cost(chosen))+' 血</div>';
  const controls='<div class="fp-step fp-bid">'+[-3,-1,0,1,3].map(delta=>
    delta?key('Price',delta,(delta>0?'+':'')+delta,'fp-key',disabled(delta<0?amount>min:amount<max)):
    '<output>'+amount+'</output>').join('')+'</div>';
  const keys=!p.alive?'':leading?preview:locked?hint(locked):amount<min?
      primary('Raise','调至 '+min+' 血',true,min,current(f)):
      controls+primary('Bid','出价 '+amount+' 血',true,amount,current(f))+preview;
  return section(queue+hint(skillTips[id])+line+keys);
}
function waiting(s,p){
  const f=s.forest;
  const a=person(f,f.actor);
  const next=f.order.slice(f.index+1).map(id=>person(f,id)).find(q=>q.alive);
  const headline=f.strike?named(person(f,f.strike.attacker))+' → '+named(person(f,f.strike.defender)):
    a?named(a)+' 正在'+({first:'指定先手',move:'选择座位',retry:'回应补问',hunt:'捕食',extra:'额外捕食'})[f.stage]:'';
  const turn=f.strike?'等待 '+label(a)+' 回应':
    !p.alive?'':f.stage==='move'&&!f.order.includes(p.id)?'有人和你血量相同，本轮不能主动换座。':
    next?.id===p.id?'<strong class="fp-next">下一位是你</strong>':next?'下一位 '+named(next):'';
  const strike=f.strike;
  const queue=strike?.targets?.length>1?hint('原目标 '+codes(f,strike.targets)+' · 第 '+(strike.index+1)+' 位'+(strike.wolf?'，小狼跟随':'')):'';
  const portrait=a&&!strike?avatar(a.seat,false,s.players.find(q=>q.id===a.id)?.avatar):'';
  return section('<div class="fp-actor">'+portrait+'<div>'+title(headline||'等待其他玩家',turn)+queue+'</div></div>');
}
function results(f){
  const alive=f.people.filter(p=>p.alive).sort((a,b)=>a.rank-b.rank);
  const gone=f.people.filter(p=>!p.alive).sort((a,b)=>a.death.index-b.death.index);
  const winners=alive.filter(p=>p.rank===1);
  const headline=!alive.length?'全员出局 · 平局':winners.length>1?winners.length+' 人并列第一':winners[0].id===f.self.id?'你获胜了！':'最终排名';
  const row=p=>'<div class="fp-result'+(p.id===f.self.id?' fp-own':'')+'"><b>'+(p.alive?'#'+p.rank:'第 '+p.death.index+' 位')+'</b><span>'+
    named(p)+'<small>'+p.hp+' 血 · '+(p.alive?p.skills.length+' 项技能':'第 '+p.death.round+' 轮出局')+'</small></span>'+face(p.identity)+'</div>';
  return section('<div class="fp-banner"><div><small>森林之战 · 终局</small><h2>'+headline+'</h2></div></div>'+
    alive.map(row).join(''))+(gone.length?section('<h2>淘汰记录</h2>'+gone.map(row).join('')):'');
}

export function forestPhone(s){
  const f=s.forest,h=f.self,p=person(f,s.me),d=choices(s);
  const receipt=h.receipts.at(-1);
  const recent=receipt?.startsWith('第 '+s.round+' 轮')&&
    (f.stage==='free'&&receipt.includes('与 ')||f.stage==='auction'&&receipt.includes('拍得')||
      hunt(f.stage)&&(receipt.includes('断尾')||receipt.includes('击败')));
  let body='';
  if(f.result){
    // During playback the server still holds the previous private snapshot.
    // Never present the old hand or totals as the outcome of this hit.
    const cue=f.result.event?.cue;
    body=cue?section(title(label(cue.owner)+' · '+skillNames[cue.skill])):section(title('捕食结果 · 第 '+(f.result.index+1)+' / '+f.result.total+' 幕'));
  }else if(f.stage==='ended')body=results(f);
  else{
    const picking=d.skill||d.quote||d.trade,manual=!forestAutoStage(s);
    const action=f.waiting?'':d.skill?chooseSkill(f,d,p):
      f.stage==='auction'?auction(f,d,p):
      !p.alive&&f.stage==='free'?section(title('第 '+p.death.round+' 轮出局')):
      f.stage==='free'?free(f,d,p):
      f.actor!==s.me?waiting(s,p):
      h.reaction?react(f):choosePlayer(f,d,p,manual);
    body=status(s,d,p,manual)+action;
    if(!picking){
      if(f.waiting||hunt(f.stage)&&f.actor!==s.me)body+=latestHunt(s);
      if(recent)body+='<p class="fp-event fp-private">'+icon('lock')+'<span>'+esc(receipt)+'</span></p>';
      body+=roster(s,d,p);
    }
  }
  return '<main class="phone has-dock fp" data-stage="'+f.stage+'">'+body+'</main>';
}
function beginDeal(to){
  return {to,give:{cards:[],hp:0},want:{cards:[],hp:0}};
}
function select(list,id,max){
  if(list.includes(id))return list.filter(x=>x!==id);
  return max===1?[id]:list.length<max?[...list,id]:list;
}
function risk(f,p,targets){
  for(const id of targets){
    const q=person(f,id);
    if(f.stage==='extra'&&(has(q,3)||has(q,9)))return label(q)+' 有'+(has(q,3)?'百毒不侵':'闪避')+'，这一击会作废。';
    if(has(q,2)&&!has(p,3)&&f.self.hp<=1)return label(q)+' 有尖刺，迎战时会让你出局。';
  }
  return '';
}
function resetMenu(d){
  d.ask='';d.skill=0;d.suit='';d.skillTargets=[];d.quote=null;d.side='give';d.changed=d.trade=false;
}
function stepPrice(f,d,change){
  const min=f.auction.price+1,max=f.self.hp-1;
  d.bid=Math.min(max,Math.max(min,Math.max(min,d.bid||0)+change));
}

export async function forestPhoneAction(s,{act,id,version,step,match},send,notify){
  const f=s.forest,p=person(f,s.me),d=choices(s),h=f.self,n=Number(id);
  if(f.stage==='ended'||f.result)return;
  if(step!=null&&(+step!==f.step||match!==f.match))return notify('已经进入下一步，请重新选择。');
  const redraw=async(scroll=false)=>{
    await send();
    if(scroll&&typeof window!=='undefined')window.scrollTo(0,0);
  };
  const submit=async(op,fields={})=>{
    await send(op,fields);
    // Some actions leave this window open. Return to the same hand and its live offers.
    if(d===draft&&(op==='skill'||d.quote||d.ask)){
      if(op==='skill'&&fields.skill===1)d.insight=true;
      resetMenu(d);await redraw(true);
    }
  };
  if(act==='fpPick'||act==='fpSuit')d.cards=d.revealed=d.insight=false;
  if(act==='fpBack'){resetMenu(d);return redraw(true)}
  const k={fpReveal:'revealed',fpCards:'cards',fpRoster:'roster',fpInsight:'insight',fpMine:'mine',fpOffers:'offers',fpLots:'lots'}[act];
  if(k){
    d[k]=!d[k];
    if(k==='roster')d.mine=false;
    if(k==='mine')d.roster=false;
    return redraw();
  }
  if(!p.alive||f.waiting)return;
  if(act==='fpSkill'&&usable(p,n)&&(n===1||f.stage==='free'&&[7,14,10].includes(n))){
    resetMenu(d);d.skill=n;return redraw(true);
  }
  if(d.skill){
    if(act==='fpSuit'&&d.skill===10&&availableSuits(f).includes(id))d.suit=id;
    else if(act==='fpPick'&&d.skill!==10&&skillTargets(f,p).includes(id)){
      if(d.skill===14&&d.skillTargets.length===2&&!d.skillTargets.includes(id))return notify('最多选两名小狼，再点已选玩家可以取消。');
      d.changed=false;d.skillTargets=select(d.skillTargets,id,d.skill===14?2:1);
    }
    else if(act==='fpUse'&&d.skill===n){
      if(n===10&&d.suit)return submit('skill',{skill:n,suit:d.suit});
      if(n!==10&&d.skillTargets.length)return submit('skill',{skill:n,targets:d.skillTargets});
    }
    return redraw();
  }
  if(f.stage==='free'){
    if(d.quote){
      const q=d.quote,t=q[d.side];
      if(act==='fpSide'&&['give','want'].includes(id))d.side=id;
      if(act==='fpRemove'){
        const i=t.cards.indexOf(n);
        if(i>=0)t.cards.splice(i,1);
      }
      if(act==='fpHP'&&[-1,1].includes(n)){
        const max=d.side==='give'?Math.min(h.hp-1,10):10-h.received;
        if(n<0?t.hp>0:t.hp<max)t.hp+=n;
      }
      if(act==='fpCard'&&Number.isInteger(n)&&n>0&&n<=f.people.length){
        const max=d.side==='give'?count(h.cards,n):f.people.length;
        if(count(t.cards,n)<max)t.cards.push(n);
      }
      if(act==='fpOffer'&&!quoteError(f,q))return submit('offer',q);
      return redraw();
    }
    if(act==='fpTrade'){resetMenu(d);d.trade=true;concealForest();return redraw(true)}
    if(d.trade&&act==='fpPick'&&id!==p.id&&person(f,id)?.alive){resetMenu(d);d.quote=beginDeal(id);return redraw(true)}
    if(act==='fpDone'&&(id==='yes')!==p.done){
      if(id==='yes'&&(h.offers.length||readySkills(p).some(k=>k!==10))){d.ask='done';return redraw()}
      return submit('done',{done:id==='yes'});
    }
    if(act==='fpFinish'&&d.ask==='done')return submit('done',{done:true});
    if(['fpEdit','fpConfirm','fpCancel'].includes(act)){
      const o=h.offers.find(q=>q.id===id&&q.version===+version);
      if(!o)return notify('报价已更新，请重新查看。');
      if(act==='fpEdit'){resetMenu(d);d.quote=structuredClone(ownQuote(f,o));return redraw(true)}
      return submit(act==='fpConfirm'?'confirm':'cancel',{id,version:o.version});
    }
    return;
  }
  if(f.stage==='auction'){
    if(f.auction.leader===p.id||has(p,3))return;
    if(act==='fpPrice'&&[-3,-1,1,3].includes(n)){stepPrice(f,d,n);return redraw()}
    if(act==='fpRaise'){d.bid=n;return redraw()}
    if(act==='fpBid'){
      if(n<=f.auction.price||n>=h.hp)return notify('当前价格已变，请核对出价。');
      return submit('bid',{price:n});
    }
    return;
  }
  if(f.actor!==p.id)return;
  if(h.reaction){
    if(act==='fpReact'&&['yes','no'].includes(id))return submit('react',{yes:id==='yes'});
    return;
  }
  if(act==='fpPick'&&h.legal.includes(id)){
    d.ask='';
    const max=hunt(f.stage)&&has(p,13)?3:1;
    if(max===3&&d.targets.length===3&&!d.targets.includes(id))return notify('最多选三人，再点已选玩家可以取消。');
    d.targets=select(d.targets,id,max);return redraw();
  }
  if(act==='fpSkip'){
    if(f.stage==='move')return submit('move',{target:p.id});
    if(f.stage==='retry'&&!p.defended){d.ask='skip';return redraw()}
    if(hunt(f.stage))return submit('skip');
  }
  if(act==='fpPass'&&d.ask==='skip')return submit('skip');
  if(d.targets.length&&(act==='fpSelect'||act==='fpRisk'&&d.ask==='risk')){
    if(hunt(f.stage)){
      if(act==='fpSelect'&&risk(f,p,d.targets)){d.ask='risk';return redraw()}
      return submit('attack',{targets:[...d.targets]});
    }
    return submit(f.stage,{target:d.targets[0]});
  }
}
