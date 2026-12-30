import {btn,esc,icon,num} from './shared.js';
import {avatar} from './avatars.js';
import {dock,playerTimer} from './handset.js';
import {startChart,spawnChoice} from './atlas.js';
import {attributes,birthForm,report,tally} from './play.js';
import {itemChoice,thumbnail} from './cards.js';
import {roomNumber,roomText,publicNews} from './twin-rooms.js';
import {dealPanel,turnBadge} from './initiative.js';
import {twinState} from './standings.js';
import {birthAction,turnSummary} from './player-turn.js';
import {twinMap} from './twin-map.js';
import {twinReplay} from './twin-replay.js';

const seat=(v,id)=>v.seats[id-1];
const submitted=v=>v.ready.includes(v.self);
const progress=v=>'已提交 '+v.ready.length+' / '+v.seats.length;
const tower=t=>t==='W'?'西塔':'东塔';
const steps=m=>m.boost?Math.max(10,m.speed):m.speed;
const label=(v,k)=>roomNumber(k)+' '+(globalThis.Twins.board(v.rules)[k]?.name||(k[2]==='2'?'楼梯':'走廊'));
const field=(name,title,options,value='')=>'<label class="tw-field">'+title+'<select name="'+name+'">'+
  options.map(([k,text,disabled])=>'<option value="'+esc(k)+'"'+(disabled?' disabled':'')+
    (k===value?' selected':'')+'>'+esc(text)+'</option>').join('')+'</select></label>';
const tip=text=>text?'<p class="tw-tip">'+esc(text)+'</p>':'';
const formTag=v=>' data-twin-form="'+v.stage+'" data-step="'+v.step+'"';
const progressLabel=v=>'<small data-tw-ready>'+progress(v)+'</small>';
const acting=v=>v.stage==='move'&&v.current===v.self&&!submitted(v);
const voteLabel=(v,z)=>(v.rules.gas?tower(z[0])+' ':'')+z[1]+' 层';
const spawnMap=(v,id='',inside=false)=>startChart(twinMap(v,{compact:true,spawn:true,to:id}),inside,'双塔通路','twinMap');

function gearChoices(name,keys,selected){
  const items=globalThis.Twins.items,market=name==='take';
  const heading=market?'夜市换领':'随身道具';
  const cards=keys.map(k=>itemChoice(name,k,items[k].name,k===selected)).join('');
  const skip=market?'<label class="tw-skip"><input type="radio" name="take" value="" checked>不领取</label>':'';
  return '<div class="tw-gear" role="radiogroup" aria-label="'+heading+'"><div class="pa-gene-head"><b>'+heading+'</b>'+
    (skip||'<small>任选 1 件</small>')+'</div>'+
    '<div class="fd-keep">'+cards+'</div>'+
    '<p class="tw-tip" aria-live="polite" data-tw-item>'+esc(items[selected]?.text)+'</p></div>';
}

export function twinBirth(v,id){
  const {items,spawn}=globalThis.Twins;
  const ready=submitted(v),m=v.me;
  const gene=ready?m:globalThis.EscapeGenes.initial;
  const item=ready&&m.item||'rope';
  const gear=v.rules.gear?gearChoices('item',Object.keys(items),item):'';
  return birthForm({id,locations:spawn,number:roomNumber,map:spawnMap(v,id,true),values:[gene.power,ready?m.base:gene.speed,gene.load],
    extra:gear,attributes:formTag(v)});
}
function chooseStart(v,id){
  const T=globalThis.Twins;
  spawnChoice(id,{
    locations:T.spawn,
    draw:(map,k)=>{map.querySelector('.tw-map').outerHTML=twinMap(v,{compact:true,spawn:true,to:k})},
    hint:k=>'相邻房间　'+T.ids.filter(to=>T.path(k,to,v.now.bridges).length===1).map(roomNumber).join('、')
  });
  const form=document.querySelector('#build');
  tally();
  twinInput({twins:v},form.elements.load);
}
function buildScreen(s){
  const v=s.twins,m=v.me,ready=submitted(v);
  return '<section class="player-card is-opening">'+
    btn('twinGuide','<span><b>'+icon('map')+'双塔逃生</b><small>本局规则'+icon('next')+'</small></span>'+
      '<span>点红色房间出生。同房会交战，武力低的人按差值扣血。</span>','skill-intro')+
    (ready?btn('twinBuild',roomNumber(m.loc)+' · 修改出生与加点','secondary','edit')+stats(s,true):'')+
    spawnMap(v,ready?m.loc:'')+'</section>'+(ready?'<div class="row tw-foot">'+progressLabel(v)+'等待开局</div>':birthAction('twinBuild'));
}
function stats(s,compact=false){
  const v=s.twins,m=v.me;
  const gun=m.bag.includes('手枪'),strength=globalThis.Twins.combatPower(m);
  const info=attributes({...m,seat:seat(v,v.self).seat,weight:m.bag.length,combat:{gun,strength}},s,steps(m));
  const extras=[m.bag.join('、'),m.item&&globalThis.Twins.items[m.item].name,v.rules.auction&&m.cash+' 金币',
    m.forged&&'纪念币 ×'+(v.oneCoin?1:2),m.maskUntil&&'口罩至第 '+m.maskUntil+' 轮',
    m.parcel&&'送往'+tower(m.parcel),m.heat&&'本轮须降温',v.engineer===m.id&&'工程师 · 剩 '+m.slots+' 次'].filter(Boolean);

  if(!compact)return info+(extras.length?tip(extras.join(' · ')):'');
  const room=label(v,v.plan?.to||m.loc);
  const short=[m.item&&globalThis.Twins.items[m.item].name,v.rules.auction&&m.cash+' 金币',v.engineer===m.id&&'工程师',
    m.heat&&'须降温',m.maskUntil&&'口罩',m.parcel&&'送往'+tower(m.parcel)].filter(Boolean);
  const line='<b>'+esc(room)+'</b><span>'+esc(short.join(' · ')||'查看背包')+'</span>';
  return '<section class="tw-status">'+info+btn('twinPack',line+icon('next'),'tw-pack','','aria-label="'+esc(room+'，查看背包和个人状态')+'"')+'</section>';
}
function routes(v){
  const T=globalThis.Twins,m=v.me;
  const row=T.graph(v.now.bridges,m.shadow&&v.rules.shadowPaths)[m.loc];
  const reachable=T.ids.filter(k=>k!==m.loc&&(row[k].length<=steps(m)||m.item==='rope'&&T.usable(v,k)));
  return {row,reachable};
}
function moveMap(v,to=''){
  const {row,reachable}=routes(v);
  return twinMap(v,{compact:true,from:v.me.loc,to,reachable,path:to?row[to]:[]});
}
function forecasts(v){
  const next=v.stage==='report'?v.now:v.next;
  if(!next||v.ended)return '';
  const facts=[(v.rules.dynamic||v.rules.engineer||v.rules.auction)&&'通桥 '+next.bridges.join('、')+' 层',
    next.power.length&&'通电 '+next.power.join('、'),next.ferry&&'发船 '+next.ferry,
    next.bounties.length&&'悬赏 '+next.bounties.join('、')].filter(Boolean);
  return facts.length?'<div class="tw-forecast"><b>下轮</b><span>'+esc(roomText(facts.join(' · ')))+'</span></div>':'';
}
function roomEffect(v,k,now=v.now){
  const T=globalThis.Twins,r=T.board(v.rules)[k],m=v.me||{};
  if(!r)return k[2]==='2'?'可沿楼梯上下楼。':'可以通行，停留没有额外效果。';
  if(r.kind==='sync')return roomText(T.duetText(k,v.rules.power,!!v.next?.ferry,m,v.round===6||!v.rules.heat));
  if(r.kind==='armory')return '抽 1 把武器，每把战力 +2，可叠加。';
  if(r.kind==='market'&&(!now.market.length||m.traded))return m.traded?'本局已领过道具。':'夜市已收摊。';
  if(r.kind==='dock'&&now.ferry!==k)return now.ferry?'本轮从对岸发船。':'本轮没有渡轮。';
  if(m.meals?.includes(k[0])&&['forge','canteen'].includes(r.kind))return '本塔餐票已用完。';
  if(['talk','move'].includes(v.stage)&&v.empty.includes(k))return '库存已空。';
  const mask=r.kind==='shelter'&&v.rules.mask&&v.round<6&&!m.maskTaken?'可领一个一次性防毒口罩。':'';
  return roomText(r.text+(now.power.includes(k)?r.powered:'')+mask);
}
function destination(v,to){
  const T=globalThis.Twins,m=v.me,r=T.board(v.rules)[to];
  const {row,reachable}=routes(v);
  if(!reachable.includes(to))return {summary:tip(label(v,to)+' · '+(to===m.loc?'本轮必须换房。':'距离 '+row[to].length+' 步，超出本轮移动范围。'))};
  const cross=m.loc[0]!==to[0],evade=T.dodge(m.base,cross);
  const gas=v.gas.includes(to.slice(0,2));
  const risks=[gas&&(r?.kind==='shelter'||m.revived?'本轮免毒':m.maskUntil?'将消耗口罩':'毒区扣 '+v.gasDamage+' 血'),
    m.heat&&!cross&&!v.now.power.includes(to)&&v.now.ferry!==to&&'无法降温，扣 1 血'].filter(Boolean);
  const effect=m.shadow?'同房每有一名活人吸 1 血，累计 2 血复活。':roomEffect(v,to);
  const summary='<div class="tw-target"><div><b>'+esc(label(v,to))+'</b><span>'+row[to].length+' 步</span>'+
    (!m.shadow&&risks.length?'<strong>'+esc(risks.join(' · '))+'</strong>':'')+
    (!m.shadow&&evade?'<small>战伤 −'+evade+'</small>':'')+'</div>'+
    (effect.length>26&&effect.includes('。')?btn('twinEffect',esc(effect.split('。')[0])+'。'+icon('next'),'tw-effect','','data-id="'+to+'"'):tip(effect))+'</div>';
  let use='',extras='';
  const titles=[];
  if(m.shadow)return {summary};
  if(T.usable(v,to)){
    const x=T.items[m.item],rope=m.item==='rope';
    const title=rope?'飞钩补 '+(row[to].length-steps(m))+' 步':'使用'+x.name;
    use='<label class="tw-use" title="'+esc(x.text)+'"><input type="checkbox" name="use"'+(rope||m.item==='cloak'?' checked':'')+
      (rope?' disabled':'')+'>'+thumbnail(x.name)+'<span>'+esc(title)+'</span></label>';
    if(rope)use+='<input type="hidden" name="use" value="on">';
  }
  const offer=v.rules.gear?T.offer(v,to):[];
  if(offer.length){extras+=gearChoices('take',offer,'');titles.push('夜市换领')}
  if(m.load&&r?.take&&m.bag.length+r.take>m.load&&!v.empty.includes(to)){
    extras+=field('keep','超重时优先保留',[['','自动选择'],['weapon','武器'],['ration','水粮'],['gold','金条']]);
    titles.push('留牌');
  }
  if(v.canScout.includes(to)){
    extras+=btn('twinScout','查库存 · 3 金币','secondary','list','data-id="'+to+'"');
    titles.push('查库存');
  }
  const services=T.services(v,to);
  if(services.length){
    extras+=field('service','金币服务',[['','不使用'],...services.map(x=>[x.id,x.name+' · '+x.price+' 金币',x.price>m.cash])])+
      '<p data-tw-service class="tw-tip"></p>';
    titles.push('金币服务');
  }
  return {summary,use,extras,titles};
}
function decisions(v){
  if(v.me.shadow)return '';
  let html='';
  const levels=list=>list.map(i=>[i,i+' 层']);
  if(v.options.length)html+=field('bridge','工程师 · 下轮加桥',[['','保留次数'],...levels(v.options)]);
  if(v.lots.length)html+='<div class="tw-fund"><p class="tw-tip">集资最多的楼层下轮通桥。只扣中选楼层的出资。</p>'+field('level','集资加桥',[['','不出资'],...levels(v.lots)])+
    '<label>金币<input type="number" name="bid" min="0" max="'+v.me.cash+'" inputmode="numeric" value="0" disabled required></label></div>';
  return html;
}
function scoutNote(v){
  const x=v.me.scout;
  return x?.round===v.round?tip(roomNumber(x.to)+' 库存 · '+x.cards.join('、')):'';
}
function moveScreen(s){
  const v=s.twins,m=v.me;
  const shared=v.round===1&&v.opening?.sites;
  const instruction=m.shadow?'点选房间寻找活人':m.heat?'本轮须'+globalThis.Twins.cooling(v.rules.power,!!v.now.ferry)+'降温':'点房间查看路线和效果';
  return stats(s,true)+'<form id="tw-move"'+formTag(v)+'>'+
    '<div class="tw-route">'+moveMap(v)+'</div><input type="hidden" name="to">'+
    '<div class="tw-choice" aria-live="polite">'+tip(instruction)+
      (shared?.length?tip('多人出生 · '+shared.map(roomNumber).join('、')):'')+
      (v.lots.length||v.options.length?tip(v.lots.length?'选房后可集资加桥':'选房后可为下轮加桥'):'')+'</div>'+
    '<div class="tw-actions"><div data-tw-use></div>'+
    btn('twinExtras','<span></span>'+icon('up'),'tw-more','','hidden aria-haspopup="dialog"')+'</div>'+
    '<div data-tw-scout>'+scoutNote(v)+'</div>'+
    '<dialog class="tw-options" aria-labelledby="tw-options-title"><div class="dialog-head"><h2 id="tw-options-title"></h2>'+
      '<span class="panel-time" data-panel-time></span></div><div class="dialog-body"><div class="tw-fields"></div>'+decisions(v)+
      '<div data-tw-balance aria-live="polite"></div>'+btn('twinSaveOptions','完成设置','secondary','check')+'</div></dialog>'+
    '<div class="turn-action"><button type="submit" class="primary" disabled>请选择目的地</button></div></form>';
}
function optionPanel(form){
  return form.querySelector('.tw-options');
}
function birthResult(v){
  if(v.round!==1)return '';
  const sites=v.opening?.sites??[];
  return '<section class="tw-birth"><b>出生战斗</b><strong>'+
    roomNumber(v.me.loc)+' · '+(v.me.birthLoss?'损失 '+v.me.birthLoss+' 血':'未受伤')+'</strong>'+
    tip(sites.length?sites.map(roomNumber).join('、')+' 发生战斗':'无人同房')+'</section>';
}
function plannedMap(v,ballot=false){
  const {to,vote}=v.plan;
  return twinMap(v,{compact:true,from:v.me.loc,to,vote,path:routes(v).row[to],ballot});
}
const canCast=v=>!v.me.shadow&&globalThis.Twins.voteOptions(v).length>0;
export function twinBallot(v){
  const {vote}=v.plan, split=v.rules.gas;
  const target=split?'分区':'楼层';
  const hit=vote&&vote[1]===v.plan.to[1]&&(!split||vote[0]===v.plan.to[0]);
  const instructions=vote?(hit?'你也在这一范围内，点其他'+target+'可改票':'点其他'+target+'可改票。最高票并列时都放毒。'):
    split?'点地图左半层选西塔，右半层选东塔':'点地图任意一行，两塔同层一起放毒';
  return '<div class="tw-ballot" aria-live="polite"><div><b>'+icon(vote?'check':'notice')+
    (vote?'已投 '+voteLabel(v,vote):'选择毒气'+target)+'</b><span>毒区扣 '+v.gasDamage+' 血</span></div>'+
    tip(instructions)+'</div>'+plannedMap(v,true);
}
function choices(v){
  const p=v.plan,T=globalThis.Twins;
  const values=[['终点',label(v,p.to)]];
  if(!v.me.shadow){
    values.push(['毒气票',p.vote?voteLabel(v,p.vote)+' · 1 票':'无可投楼层']);
    if(p.use)values.push(['随身道具',T.items[v.me.item].name]);
    if(p.take)values.push(['夜市换领',T.items[p.take].name]);
    if(p.bridge)values.push(['下轮加桥',p.bridge+' 层']);
    if(p.bid)values.push(['集资加桥',p.level+' 层 · '+p.bid+' 金币']);
    if(p.service)values.push(['金币服务',T.services(v,p.to).find(x=>x.id===p.service)?.name]);
  }
  return values;
}
function arrival(s){
  const v=s.twins,{to,vote}=v.plan;
  const cast=canCast(v);
  const waiting=submitted(v);
  const state=waiting?'已完成行动，等待结算'+(vote?' · 已投 '+voteLabel(v,vote):''):
    v.me.shadow?'暗影无需投票':'所有区域都已中毒，无需投票';
  const map=cast&&!waiting?twinBallot(v):'<div class="tw-ballot"><b>'+esc(state)+'</b></div>'+plannedMap(v);
  const action=cast&&!vote?'<button type="button" disabled class="primary">请在地图上投 1 票</button>':
    btn('twinDone','我已完成','primary','check');
  const flags=choices(v).slice(2).map(([k,name])=>k+' · '+name);
  return '<div class="tw-arrival">'+map+'<div class="tw-arrived"><b>'+icon('map')+'已抵达 '+esc(label(v,to))+'</b>'+
    (flags.length?tip(flags.join('　')):'')+'</div></div>'+
    (waiting?'':'<div class="turn-action">'+action+'</div>');
}

function roundReport(r){
  const receipt=r.loc?'<h3>'+esc(roomNumber(r.from)+' → '+roomNumber(r.loc))+' · '+r.hp+' 血</h3>'+report(r.log.map(roomText))+
    (Number.isInteger(r.cash)?tip([...r.ledger.map(x=>x.name+' '+(x.delta>0?'+':'')+x.delta),'剩余 '+r.cash+' 金币'].join(' · ')):''):'';
  return receipt+'<h3>公开事件</h3>'+(report(r.news.map(roomText))||tip('本轮无公开事件'));
}
function reportSummary(s){
  const v=s.twins,r=v.results.at(-1),before=v.results.at(-2)?.hp??10;
  const diff=r.hp-before;
  const route=roomNumber(r.from)+' → '+label(v,r.loc);
  const row=(text,tone,svg)=>'<div class="tw-event '+tone+'">'+icon(svg)+'<span>'+esc(roomText(text))+'</span></div>';
  // Keep the full chronological record available for older saves and rare outcomes.
  const personal=[];
  for(const line of r.log){
    if(/^(出生于|抵达 |毒气票|首轮免交|出生战斗 · 未扣血)/.test(line))continue;
    const loss=/-\d+ 血|扣 \d+ 血|成为暗影/.test(line);
    const good=/\+\d+ 血|复活，恢复/.test(line);
    const combat=/战斗|战力|原伤|战伤|吸血/.test(line);
    const loot=/^抽到|上交 |夜市领到|库存已空|超重|挡住|领到防毒|肾上腺素/.test(line);
    personal.push({priority:loss||good?0:combat||loot?1:2,
      html:row(line,loss?'loss':good?'gain':'',combat?'swords':loss?'alert':loot?'list':'check')});
  }
  const important=personal.sort((a,b)=>a.priority-b.priority).slice(0,4).map(x=>x.html).join('');
  const events=publicNews(r.news).map(text=>row(text,text.startsWith('新增毒区')?'loss':'',
    /战斗|乱斗/.test(text)?'swords':'notice')).join('');
  return '<section class="tw-summary"><div class="tw-trip"><div><small>本轮路线</small><b>'+esc(route)+'</b></div>'+
    '<div class="tw-hp '+(diff<0?'loss':diff>0?'gain':'')+'"><small>生命</small><b>'+before+' → '+r.hp+'</b></div></div>'+
    '<div class="row"><h3>我的战况</h3>'+btn('twinReceipt','完整明细'+icon('next'),'text')+'</div>'+
    '<div class="tw-results">'+(important||tip('本轮没有额外事件'))+'</div>'+
    '<h3>公开事件</h3><div class="tw-results">'+(events||tip('本轮无公开事件'))+'</div>'+
    stats(s,true)+forecasts(v)+tip(v.autoAdvance?'公示结束后进入下一轮':'等待房主开始下一轮')+'</section>';
}
export function twinRoster(v,ranked=false){
  return '<div class="endrows hl-board">'+(ranked?v.ranks:v.players).map(p=>{
    const who=seat(v,p.id),shadow=p.hp===0;
    const badge=ranked?'武力 '+p.power:v.stage==='move'?(v.current===p.id?'行动中':v.ready.includes(p.id)?'已完成':'等待'):
      v.stage==='build'?(v.ready.includes(p.id)?'已提交':'选择中'):'';
    return '<div class="hl-rank"'+(v.self===p.id?' data-self':'')+' data-rank="'+(p.rank||0)+'"><strong>'+(ranked?'#'+p.rank:num(who.seat))+'</strong>'+
      avatar(who.seat,shadow,who.avatar)+'<span class="hl-who"><bdi>'+esc(who.name)+'</bdi><small>'+
      [ranked&&num(who.seat)+' 号',v.engineer===p.id&&'工程师'].filter(Boolean).join(' · ')+'</small></span>'+
      '<span class="hl-hp">'+(shadow&&p.lastHp==null?'暗影':(p.lastHp??p.hp)+' 血')+'</span><b>'+badge+'</b></div>';
  }).join('')+'</div>';
}
function logs(v){
  return '<div class="tw-log">'+twinRoster(v)+[...v.results].reverse().map((r,i)=>
    '<details'+(i?'':' open')+'><summary>第 '+r.round+' 轮</summary>'+roundReport(r)+'</details>').join('')+
    (v.opening?.sites.length?tip('多人出生 · '+v.opening.sites.map(roomNumber).join('、')):'')+'</div>';
}
export function twinPhone(s){
  const v=s.twins,m=v.me;
  let body=v.ended?'':playerTimer(s);
  switch(v.stage){
    case 'build':body+=buildScreen(s);break;
    case 'deal':body+=birthResult(v)+dealPanel(twinState(s))+stats(s,true);break;
    case 'talk':{
      const state=twinState(s),{confirmed,total}=state.discussion;
      body+=turnBadge(state)+'<section class="player-card tw-overview">'+stats(s,true)+
        twinMap(v,{compact:true,from:m.loc})+forecasts(v)+'</section>'+
        '<div class="turn-action">'+btn('twinTalk',(submitted(v)?'撤回':'结束讨论')+' · '+confirmed.length+'/'+total,
          submitted(v)?'secondary discussion-ready':'primary',submitted(v)?'back':'check')+'</div>';
      break;
    }
    case 'move':
      if(!v.plan||v.current)body+=turnBadge(twinState(s));
      if(v.plan)body+=arrival(s);
      else if(acting(v))body+=moveScreen(s);
      else body+='<section class="player-card tw-overview">'+stats(s,true)+twinMap(v,{compact:true,from:m.loc})+forecasts(v)+'</section>';
      break;
    case 'report':body+=reportSummary(s);break;
    case 'ended':{
      const mine=v.ranks.find(p=>p.id===v.self);
      body+='<div class="row tw-end"><h2>最终排名</h2>'+btn('twinReplay','对局回放','secondary','history')+'</div>'+
        '<div class="tw-standing"><b>我排第 '+mine.rank+' 名</b>'+btn('twinReceipt','末轮明细'+icon('next'),'text')+'</div>'+
        twinRoster(v,true)+tip(v.ranks[0].lastHp!=null?'全员阵亡，按本轮开始时的生命排名':'同血比基础武力，不计武器');
      break;
    }
  }
  return '<main class="phone has-dock tw-phone" data-phase="twins" data-stage="'+v.stage+'"><section class="box personal">'+body+'</section></main>'+dock(s);
}

// Keep a route and all unsent fields mounted across unrelated room updates.
export function refreshTwinPhone(root,s,old){
  const v=s.twins,prior=old?.twins;
  if(!prior||prior.match!==v.match||prior.step!==v.step||s.me!==old.me||s.plaza!==old.plaza||
    submitted(v)!==submitted(prior)||s.avatarRevision!==old.avatarRevision||!root.querySelector('.tw-phone'))return false;
  if(v.current!==prior.current||JSON.stringify(v.plan)!==JSON.stringify(prior.plan)||
     (['deal','talk'].includes(v.stage)&&v.ready.length!==prior.ready.length))return false;
  if(v.stage==='build'&&submitted(v)&&JSON.stringify(v.me)!==JSON.stringify(prior.me))return false;
  for(const node of root.querySelectorAll('[data-tw-ready]'))node.textContent=progress(v);
  if(v.me.scout?.round!==prior.me.scout?.round){
    const form=root.querySelector('#tw-move');
    if(!form)return false;
    const data=Object.fromEntries(new FormData(form));
    root.querySelector('.tw-status').outerHTML=stats(s,true);
    form.querySelector('[data-tw-scout]').innerHTML=scoutNote(v);
    if(data.to)selectRoom(v,form,data.to,data);
  }
  return true;
}
function redraw(v,form){
  form.querySelector('.tw-route').innerHTML=moveMap(v,form.elements.to.value);
}
function selectRoom(v,form,to,restore){
  const valid=routes(v).reachable.includes(to);
  if(valid&&form.elements.to.value===to&&!restore)return;
  form.elements.to.value=valid?to:'';
  const {summary,use='',extras='',titles=[]}=destination(v,to);
  form.querySelector('.tw-choice').innerHTML=summary;
  form.querySelector('[data-tw-use]').innerHTML=use;
  form.querySelector('.tw-fields').innerHTML=extras;
  const more=form.querySelector('.tw-more');
  if(titles.length>1&&v.lots.length)titles.splice(0,titles.length,'房间选项');
  if(v.options.length||v.lots.length)titles.push(v.lots.length?'集资加桥':'加桥');
  more.hidden=!valid||!titles.length;
  more.dataset.default=titles.join(' · ');
  form.querySelector('#tw-options-title').textContent=label(v,to)+' · 行动选项';
  const submit=form.querySelector('.primary');
  submit.disabled=!valid;
  submit.textContent=valid?'确认前往 · '+label(v,to):'请选择目的地';
  if(restore){
    for(const name of ['keep','service']){
      const el=form.elements.namedItem(name);
      if(el&&[...el.options].some(o=>!o.disabled&&o.value===restore[name]))el.value=restore[name];
    }
    if(form.elements.take&&restore.take)form.elements.take.value=restore.take;
    const use=form.querySelector('[name=use]:not(:disabled)[type=checkbox]');
    if(use)use.checked=!!restore.use;
  }
  redraw(v,form);
  updateExtras(v,form);
}
// Only chosen extras are reflected under the map. Native form controls stay
// associated while the options sheet is closed or the player checks the log.
function updateExtras(v,form,changed){
  const T=globalThis.Twins,{service,bid,level,take,to}=form.elements;
  const item=service&&T.services(v,to.value).find(x=>x.id===service.value);
  if(service)form.querySelector('[data-tw-service]').textContent=item?.text||'';
  if(take)form.querySelector('[data-tw-item]').textContent=T.items[take.value]?.text||'';
  if(bid){
    bid.max=v.me.cash-(item?.price||0);
    level.disabled=+bid.max<1&&!level.value;
    bid.disabled=!level.value;
    bid.min=level.value?1:0;
    if(!level.value)bid.value=0;
    else if(changed==='level'&&+bid.value<1)bid.value=1;
  }
  const {bridge,keep}=form.elements;
  const choices=[take?.value&&T.items[take.value].name,keep?.value&&'留'+keep.selectedOptions[0].textContent,
    item?.name,bridge?.value&&bridge.value+' 层加桥',level?.value&&level.value+' 层投 '+(bid.value||0)+' 币'].filter(Boolean);
  const more=form.querySelector('.tw-more');
  more.querySelector('span').textContent=choices.join(' · ')||more.dataset.default;
  more.classList.toggle('is-set',!!choices.length);
  const remaining=v.me.cash-(item?.price||0)-Number(bid?.value||0);
  const balance=form.querySelector('[data-tw-balance]');
  balance.textContent=service||bid?'持有 '+v.me.cash+' 金币　'+(remaining<0?'金币不足，请减少出资或取消服务':'最多花费 '+(v.me.cash-remaining)+' 金币'):'';
  balance.classList.toggle('loss',remaining<0);
}
export function twinInput(s,el){
  const form=el.form,v=s.twins;
  if(form.id==='build'){
    const gear=form.querySelector('.tw-gear');
    if(!gear)return;
    const empty=+form.elements.load.value===0;
    gear.querySelector('.fd-keep').hidden=empty;
    gear.querySelector('small').hidden=empty;
    for(const radio of gear.querySelectorAll('input'))radio.disabled=empty;
    gear.querySelector('[data-tw-item]').textContent=empty?'负重为 0，无法携带随身道具。':
      globalThis.Twins.items[form.elements.namedItem('item').value].text;
  }else{
    updateExtras(v,form,el.name);
  }
}
export function twinSubmission(form,d){
  if(form.dataset.twinForm==='build')return {op:'build',build:{
    start:d.location,strength:+d.power,speed:+d.speed,load:+d.load,item:+d.load?d.item||'':''
  }};
  return {op:'move',move:{to:d.to,use:d.use==='on',take:d.take||'',keep:d.keep||'',
    service:d.service||'',bid:Number(d.bid||0),level:Number(d.level||0),bridge:Number(d.bridge||0)}};
}

function replay(v,act,id,room,{modal,dialog,phone}){
  if(!v.ended)return;
  let round=0,focus=v.self;
  if(act!=='twinReplay'){
    if(!modal.open||modal.dataset.kind!=='twinReplay')return;
    round=+modal.dataset.round;focus=+modal.dataset.focus;
    if(act==='twinRound')round=+id;
    if(act==='twinFocus')focus=+id;
    if(room){
      const ids=v.replay[round].turns.filter(t=>t.loc===room).map(t=>t.id);
      if(!ids.length)return;
      focus=ids[(ids.indexOf(focus)+1)%ids.length];
    }
  }
  const html=twinReplay(v,round,focus,phone);
  if(act==='twinReplay')dialog('对局回放',html,'twinReplay');
  else{
    const y=modal.querySelector('.jr-list').scrollTop;
    modal.querySelector('.dialog-body').innerHTML=html;
    modal.querySelector('.jr-list').scrollTop=y;
  }
  modal.dataset.round=round;modal.dataset.focus=focus;
}
function openBuild(v,room,{drafts,modal,dialog,reference}){
  const initial=room||(submitted(v)?v.me.loc:globalThis.Twins.spawn[0]);
  reference.close();
  if(!drafts.restore('twinBuild')){
    dialog('出生地与加点',twinBirth(v,initial),'twinBuild');
    drafts.mark('twinBuild');
  }
  chooseStart(v,room||modal.querySelector('#build').elements.location.value);
}
export function twinAction(s,{act,id,room},ctx){
  const {root,modal,reference,phone,dialog,confirm,perform,notify}=ctx;
  const v=s.twins,T=globalThis.Twins;
  const send=(op,data={})=>perform('twin',{op,...data});
  if(act==='twinEffect'&&T.ids.includes(id))return dialog(label(v,id),tip(roomEffect(v,id)),'twinInfo');
  if(act==='twinPack')return dialog('背包与状态',stats(s)+(v.me.item?tip(T.items[v.me.item].name+' · '+T.items[v.me.item].text):'')+forecasts(v),'twinPack');
  if(act==='twinReceipt'&&v.results.length)return dialog('第 '+v.results.at(-1).round+' 轮明细',roundReport(v.results.at(-1)),'twinReceipt');
  if(act==='twinExtras'&&acting(v)&&!v.plan){
    const form=root.querySelector('#tw-move');
    const panel=optionPanel(form);
    if(form.elements.to.value){
      panel.querySelector('[data-panel-time]').textContent=root.querySelector('[data-time]').textContent;
      panel.oncancel=e=>{if(!form.reportValidity())e.preventDefault()};
      panel.showModal();
    }
    return;
  }
  if(act==='twinSaveOptions'){
    const form=root.querySelector('#tw-move');
    if(form.reportValidity())optionPanel(form).close();
    return;
  }
  if(act==='twinLog')return dialog('对局记录',logs(v),'twinLog');
  if(act==='twinMap'){
    if(acting(v)&&v.plan&&canCast(v))return dialog('双塔楼层图',twinBallot(v),'twinMap');
    const form=root.querySelector('#tw-move');
    const chart=form?moveMap(v,form.elements.to.value):v.plan?plannedMap(v):
      twinMap(v,{compact:true,from:v.stage==='build'&&!submitted(v)?'':v.me?.loc});
    return dialog('双塔楼层图',chart+'<div data-tw-detail>'+tip('点房间查看效果')+'</div>'+forecasts(v),'twinMap');
  }
  if(act==='twinBuild'&&v.stage==='build')return openBuild(v,'',ctx);
  if(act==='twinRoom'){
    if(!T.ids.includes(room))return;
    if(modal.open&&modal.dataset.kind==='twinReplay')return replay(v,act,id,room,ctx);
    if(phone&&v.stage==='build'&&T.spawn.includes(room)){
      if(modal.open&&modal.dataset.kind==='twinBuild')return chooseStart(v,room);
      return openBuild(v,room,ctx);
    }
    const info=roomEffect(v,room,v.stage==='report'?v.results.at(-1).now:v.now);
    if(reference.open&&reference.dataset.kind==='twinMap'){
      reference.querySelector('[data-tw-detail]').innerHTML='<b>'+esc(label(v,room))+'</b>'+tip(info)+
        (acting(v)&&!v.plan&&routes(v).reachable.includes(room)?btn('twinPick','选择此房间','primary','','data-id="'+room+'"'):'');
      return;
    }
    if(modal.open&&modal.dataset.kind==='twinBuild')return notify(label(v,room)+' · 请选择红色出生房');
    const form=root.querySelector('#tw-move');
    if(form)return selectRoom(v,form,room);
    return dialog(label(v,room),tip(info),'twinInfo');
  }
  if(act==='twinPick'&&acting(v)&&!v.plan){
    reference.close();
    return selectRoom(v,root.querySelector('#tw-move'),id);
  }
  if(['twinReplay','twinRound','twinFocus'].includes(act))return replay(v,act,id,null,ctx);
  if(act==='twinTalk')return send('talk',{withdraw:submitted(v)});
  if(act==='twinAdvance')return send('advance');
  if(acting(v)&&v.plan){
    if(act==='twinCast'&&id!==v.plan.vote&&!v.me.shadow&&T.voteOptions(v).includes(id)){
      if(reference?.open&&reference.dataset.kind==='twinMap')reference.close();
      return send('vote',{vote:id});
    }
    if(act==='twinDone')return dialog('确认结束行动？',turnSummary(choices(v))+
      '<div class="actions">'+btn('close','返回','secondary')+btn('twinDoneOK','确认提交','primary')+'</div>','twinEnd');
    if(act==='twinDoneOK')return send('done');
  }
  if(act==='twinScout'){
    optionPanel(root.querySelector('#tw-move')).close();
    return confirm('查看'+label(v,id)+'库存？','立即支付 3 金币，只有你能看到前两张牌。不会预留物资，每局限一次。','twinScoutOK','确认查看',id);
  }
  if(act==='twinScoutOK')return send('scout',{to:id});
}
