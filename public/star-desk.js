import {starTask,botControls} from './star-auto.js';
import {finalView,badge} from './star-review.js';
import {starClock} from './star-clock.js';
import {glyph} from './star-icons.js';
import {itemWhen} from './star-item-guide.js';
import {ITEMS,coord,starStage,defaultStarRules,isStarDiscussion} from './star-rules.js';
import {seatColor,starBoard} from './star-board.js';
import {avatar} from './avatars.js';
import {esc,btn,num,icon,seat,time,clockControls} from './shared.js';

const count=g=>g.stats.reduce((sum,p)=>sum+p.land,0);
const lines=history=>'<ol class="sd-lines">'+history.slice().reverse().map(line=>'<li>'+esc(line)+'</li>').join('')+'</ol>';

function auction(g){
  if(g.stage==='free')return '尚未竞拍';
  if(g.stage==='bid')return '已提交 '+g.submitted.length+' / '+g.eligible.length+' · 出价保密';
  if(!g.controller)return '无人中标 · 按座号行动';
  return num(g.controller)+' 号 · 成交 '+g.winnerBid+' 金币';
}
function turnOrder(g){
  const bid=g.stage==='bid';
  const queue=bid?g.eligible:g.order, done=bid?g.submitted:g.finished;
  if(!queue.length||isStarDiscussion(g.stage))return '';
  const seats=queue.map(n=>{
    const past=done.includes(n),current=n===g.current;
    const status=past?(bid?' 已出价':' 已完成'):current?' 行动中':'';
    return '<span class="'+(past?'sd-past':current?'sd-on':'')+'" aria-label="'+num(n)+' 号'+status+'">'+num(n)+'</span>';
  }).join('');
  return '<div class="sd-queue"><div><span>'+(bid?'已出价':'行动顺序')+'</span><strong>'+
    done.length+' / '+queue.length+(bid?'':' 完成')+'</strong></div><div>'+seats+'</div></div>';
}
export function starLog(s,personal=false){
  const g=s.star,{log,self}=g;
  const tab=(key,label,ico,checked)=>'<label><input type="radio" name="sl-panel" id="sl-'+key+'"'+(checked?' checked':'')+'><span>'+icon(ico)+label+'</span></label>';
  const tabs=self?'<div class="sl-tabs" role="group" aria-label="记录范围">'+tab('public','公开战况','screen',!personal)+tab('private','我的记录','lock',personal)+'</div>':'';
  const order=self&&['bid','mine','claim','shop'].includes(g.stage)?turnOrder(g):'';
  const summary='<section class="sl-public"><div class="sl-auction"><div>第 '+s.round+' 轮 · 控制权<strong>'+auction(g)+'</strong></div>'+
    '<span>已占领<b>'+count(g)+' / 144</b></span></div>'+order+roster(s,{compact:true})+
    '<p class="sl-legend">占领和最大连片实时公开。仅公开竞拍成交价，剩余金币在终局公布。</p>'+
    '<h3>公开动态</h3>'+lines(log)+'</section>';
  const mine=self?'<section class="sl-private"><h3>'+icon('lock')+' 仅自己可见</h3>'+
    '<p class="sl-legend">个人收支、购物清单和埋雷位置。其他玩家和房主看不到这份记录。</p>'+
    (self.notes.length?lines(self.notes):'<p>暂无个人记录</p>')+'</section>':'';
  return '<div class="sd-history">'+tabs+summary+mine+'</div>';
}
function itemIndex(){
  const ids=['matrix','chase','spore','purge','radar','robot','car','lens','defuse'];
  const tile=id=>btn('starItem',glyph(id)+'<strong>'+ITEMS[id].name+'</strong><small>'+itemWhen(id)+'</small>',
    'sl-tile','','data-id="'+id+'" aria-haspopup="dialog"');
  return '<section class="sl-index"><h3>道具图解<small>点道具查看用法</small></h3>'+
    '<div>'+ids.map(tile).join('')+'</div>'+
    '<details class="sl-compare"><summary>排雷手、扫雷机器人和净化雷有什么区别？</summary>'+
    '<p><b>排雷手</b>　自己踩中一格，只有普通雷时才会询问。消耗一名就能清掉整格，混有特殊雷则直接引爆。</p>'+
    '<p><b>扫雷机器人</b>　占领第一格前，公开清扫一行或一列。只移除普通雷。扫过的格子仍可能有特殊雷。</p>'+
    '<p><b>净化地雷</b>　埋下后被动触发。同格雷全部引爆，周围八格的地雷和领地一起清空。被清除的雷不会引爆。</p>'+
    '<p><b>孢子按普通雷处理。</b>矩阵、追击和净化属于特殊雷。排雷和清除都不给雷主金币。</p></details></section>';
}
export function starGuide(s){
  const rules=s?.starRules??defaultStarRules;
  const {initialGold,actionPoints,freeSeconds,discussSeconds}=rules;
  const demo=s?.players?.length&&s.players.every(p=>p.bot);
  const talk=(seconds,next)=>demo?'':seconds?
    '限时 '+time(seconds)+'，到时自动'+next+'。房主可提前结束讨论。':
    '不限时，由房主结束讨论。';
  const action=(key,scope='每人')=>demo?'':'<small>'+scope+' '+(rules[key]?time(rules[key]):'不限时')+'</small>';
  const timed=(key,text)=>!demo&&rules[key]?text:'';
  const timers=demo?'纯人机演示按主持台设置的速度自动推进。':
    '限时讨论到点自动结束。竞拍、排序、埋雷、占领和购买超时只提醒，仍可继续操作。房主可暂停计时或加时。';
  return '<article class="sd-guide"><div class="sd-intro"><strong>在 12 × 12 星图上争夺领地</strong><p>每人初始 '+initialGold+' 金币，每轮获得 '+actionPoints+' 行动点和 1 枚普通地雷。最多四轮，星图提前占满则立即结算。领地加上连通奖励最多的玩家获胜。</p></div>'+
    itemIndex()+
    '<details><summary>哪些信息会公开？</summary>'+
    '<h3>全桌可见</h3><p>星图、每人占领数和最大连片实时更新。竞拍时显示谁已提交，成交后公开控制者和成交价。还会公开行动顺序、冲锋车路线、机器人清扫的行列、透视仪查到的雷数和爆炸结果。</p>'+
    '<h3>局中仅本人可见</h3><p>未成交的报价、局中余额、地雷奖励、背包、购买内容、布雷位置、雷达结果、排雷手询问和笔记。商店余量只有当前买家看得到。</p>'+
    '<h3>终局公开</h3><p>排名会公开剩余金币。回放可查看每轮每位玩家的雷种、埋雷位置和追击目标。</p></details>'+
    '<details'+(s?.me&&s.me!=='host'?'':' open')+'><summary>一轮怎么玩</summary><p>'+timers+'</p>'+
    '<h3>自由交流</h3><p>可以交流策略和情报。行动点、金币和道具都不能交易。'+talk(freeSeconds,'开始竞拍')+'</p>'+
    '<h3>竞拍控制权'+action('bidSeconds','全员共用')+'</h3><p>在手机上秘密出价，最高者付款。最高者付不起，则失去整局竞拍资格，其余人重新出价。'+timed('bidSeconds','重拍时重新计时。')+'</p>'+
    '<h3>安排行动顺序'+action('orderSeconds','每次')+'</h3><p>控制者在本轮埋雷、占领和购买前分别排序。'+timed('orderSeconds','每次排序单独计时。')+'</p>'+
    '<h3>秘密埋雷'+action('mineSeconds')+'</h3><p>按顺序私下选格。普通雷必须埋，特殊雷可以保留。只能埋在无主格，允许叠雷。手机星图用「普、矩、追、孢、净」标出自己的雷，点选格子可查看雷种、数量和追击目标。</p>'+
    '<h3>埋雷后讨论</h3><p>所有人完成埋雷后可再次交流。'+talk(discussSeconds,'进入占领阶段')+'</p>'+
    '<h3>公开占领'+action('claimSeconds')+'</h3><p>'+timed('claimSeconds','每人从探路到占领结束共用一次计时。')+'首格任选空格，随后沿上下左右连续走，不能回头。每走一格消耗 1 点，未用的行动点可留到下一轮。随时可以主动结束。</p>'+
    '<p>触雷会失去本轮占领的全部格子并立即结束行动。同格的雷同时引爆并移除，每枚雷的主人秘密获得 10 金币。</p>'+
    '<h3>购买道具'+action('shopSeconds')+'</h3><p>轮到你进店时才可查看库存。每轮限购一件，也可跳过。第四轮占领后直接结算。</p></details>'+
    '<details><summary>连通奖励与排名</summary><p>只算上下左右相连的最大一片领地。最大连片第一名加 3 格，第二名加 1 格。按加成后的总格数排名，同分比剩余金币，第一至第九名分别得 9 至 1 金魔方积分。</p></details>'+
    '<details><summary>本桌约定</summary><p>出价相同（包括全员出 0）时，按已入座的座号循环优先，首轮从最低座号开始，每轮顺移一位。无人有资格时按座号行动。</p>'+
    '<p>连片数相同则并列，占用对应名次。两人并列第一时都加 3 格，下一位排第三。零领地不加分。总格数和金币都相同则并列。少于九人时仍按 10 减名次计分。</p>'+
    '<p>有玩家临时离开时，房主可以代行。确认前会说明本次代行的结果。进度可由房主撤销或重做。</p></details></article>';
}

function progress(s,projector){
  const g=s.star;
  const phases=[['free','自由'],['bid','竞拍'],['mine','埋雷'],['discuss','讨论'],['claim','占领'],s.round<4?['shop','购买']:['ended','结算']];
  const now=g.stage==='order'?g.next:g.stage;
  const current=phases.findIndex(([key])=>key===now);
  const strip=projector&&turnOrder(g)||'<div class="sd-steps">'+
    phases.map(([,name],i)=>'<span '+(i===current?'aria-current="step"':i<current?'class="sd-done"':'')+'><i>'+
      (i<current?icon('check'):i+1)+'</i>'+name+'</span>').join('')+'</div>';
  return '<div class="sd-progress"><strong>第 <b>'+s.round+'</b> / 4 轮</strong>'+strip+
    '<span class="sd-total">已占领 <b>'+count(g)+'</b> / 144</span></div>';
}
function hints(s){
  const g=s.star;
  if(g.stats.length>5)return '';
  const tip={
    free:'先观察星图，商量本轮路线。每人获得 '+(s.starRules??defaultStarRules).actionPoints+' 行动点和 1 枚普通雷。',
    bid:'每人私下出价一次。最高者付款，获得本轮各阶段的排序权。',
    order:'控制者按先后顺序点选玩家，也可以一键按座号或倒序排列。',
    mine:'在手机上选一个空格埋普通雷。特殊雷可以保留，也可以和其他雷叠放。',
    discuss:'所有人都已埋雷。商量路线，在星图笔记里标记可疑格子。',
    claim:'第一格可以任选，之后只能上下左右相连。踩雷会失去本轮新占的全部格子。',
    shop:'每人最多买一件，余量仅在进店时可见。买到的道具从下一轮开始可用。'
  }[g.stage];
  return '<section class="sd-hint"><h3>'+icon('book')+'本阶段提示</h3><p>'+tip+'</p>'+
    (g.stats.length<=3?'<p>星图中的数字对应座号，白框标出当前路径。最大连片只算上下左右连通的领地。</p>':'')+'</section>';
}
function roster(s,{compact=false,showHints=false}={}){
  const g=s.star;
  const lead=Math.max(1,...g.stats.map(p=>p.land));
  const rows=g.stats.map(({seat:n,land,largest})=>{
    const p=seat(s,n);
    return '<div class="sd-player'+(n===g.current?' sd-current':'')+'" style="--seat:'+seatColor(n)+';--land:'+100*land/lead+'%">'+
      '<span>'+avatar(n,false,p.avatar)+badge(n)+'<strong>'+esc(p.bot?p.name.replace(/^人机[·\s]+/,''):p.name)+'</strong>'+(p.bot?'<i title="人机" aria-label="人机">'+icon('screen')+'</i>':'')+'</span>'+
      '<b>'+land+'</b><b>'+largest+'</b></div>';
  }).join('');
  return '<section class="box sd-roster"><div class="sd-label"><strong>'+(compact?'公开领地':'领地概况')+'</strong><span>占领</span><span>最大连片</span></div>'+
    '<div class="sd-list" style="--players:'+g.stats.length+'">'+rows+'</div>'+(showHints?hints(s):'')+'<div class="sd-share" aria-hidden="true">'+g.stats.map(r=>'<i style="width:'+r.land/144*100+'%;background:'+seatColor(r.seat)+'"></i>').join('')+'</div></section>';
}
export function skipWarning(g){
  if(g.stage==='bid')return '所有尚未出价的玩家将按 0 金币提交，立即结算本次竞拍。';
  if(g.stage==='order')return '本阶段所有玩家将按座号从小到大行动。';
  return num(g.current)+' 号将'+({mine:'在随机空格埋入本轮普通雷，保留特殊雷。',claim:'结束占领并保留剩余行动点。若有冲锋车会自动走完，若需排雷则放弃排雷。',shop:'跳过本轮购买。'})[g.stage];
}
function countdown(clock,host){
  if(!clock)return '';
  const {paused,face,title,next}=clock;
  const actions=!host?'':'<div class="sd-time-actions">'+
    clockControls(paused,{suffix:'计时'})+'</div>';
  return '<div class="sd-countdown'+(paused?' sd-paused':'')+'">'+face+
    '<div><strong>'+icon(paused?'pause':'clock')+title+'</strong><span>'+next+'</span></div></div>'+actions;
}
function screenStatus(s,clock,controller,summary){
  const g=s.star;
  const active=g.order.indexOf(g.current);
  const next=active<0||active+1===g.order.length?null:seat(s,g.order[active+1]);
  const current=seat(s,g.current);
  const actor=p=>badge(p.seat)+'<b>'+esc(p.bot?p.name.replace(/^人机[·\s]+/,''):p.name)+'</b>';
  const together=g.stage==='bid'?'同时出价':'全员讨论';
  const after={free:'竞拍控制权',bid:'安排埋雷顺序',mine:'埋雷后讨论',discuss:g.controller?'安排占领顺序':'公开占领',
    order:starStage({stage:g.next}),claim:s.round===4?'最终结算':g.controller?'安排购买顺序':'购买道具',shop:'下一轮自由交流'};
  const timer=clock?countdown(clock,false):'<div class="sd-untimed">'+icon('clock')+
    (s.players.every(p=>p.bot)?'人机演示':'不限时')+'</div>';
  const effect=g.event?.effect||g.event?.type;
  const recent=effect==='blast'?g.log.slice(-3).findLast(line=>line.includes('触雷')):
    g.event?.type==='robot'?g.event.text:'';
  const note=recent||summary;
  return '<aside class="sd-tv-status box" aria-label="当前阶段">'+
    '<div class="sd-orbit"><h2>'+starStage(g)+'</h2></div>'+timer+
    '<div class="sd-now"><div class="sd-actor">'+(current?actor(current):icon('people')+'<b>'+together+'</b>')+'</div>'+
    '<p'+(effect==='blast'?' class="sd-blast"':'')+'>'+esc(note)+'</p></div>'+
    '<div class="sd-next"><span>'+(next?'下一位':'接下来')+'</span>'+(next?actor(next):'<b>'+after[g.stage]+'</b>')+'</div>'+
    controller+'</aside>';
}
function stageCard(s,host,options){
  const g=s.star, current=seat(s,g.current), bid=g.stage==='bid', talk=isStarDiscussion(g.stage);
  const clock=starClock(s);
  const summary=bid?'第 '+g.bidRound+' 次出价':g.stage==='free'?'每人 +'+(s.starRules??defaultStarRules).actionPoints+' 行动点 · +1 普通雷':
    g.stage==='discuss'?'全员已埋雷，交流后开始占领':g.carLeft?'冲锋车探路 · 还可走 '+g.carLeft+' 格':
    g.scan?'透视仪 · '+coord(g.scan.cell)+' 有 '+g.scan.count+' 枚雷':
    g.path.length?'本次占领 '+g.path.length+' 格 · '+coord(g.path.at(-1)):
    g.stage==='order'?'由控制者在手机上排序':g.stage==='shop'?'每人限购一件道具':g.stage==='mine'?'在手机上秘密选格':'从任意空格开始';
  const controller=g.controller?'<div class="sd-controller">'+icon('skill')+'控制权 '+num(g.controller)+' 号<span>成交 '+g.winnerBid+' 金币</span></div>':'';
  if(!host)return screenStatus(s,clock,controller,summary);
  const controls=starTask(s)?'':talk?btn('starAdvance',(g.stage==='free'?(clock?'立即开始竞拍':'开始竞拍'):'结束讨论，进入占领')+icon('next'),'primary'):
    btn('starSkip',bid?'未出价按 0 金币结算':'代行此步','secondary');
  return '<section class="sd-card box"><div class="sd-orbit"><h2>'+starStage(g)+'</h2>'+
    (current?'<div class="sd-actor">'+badge(g.current)+'<b>'+esc(current.name)+'</b></div>':'')+
    '<p>'+summary+'</p></div>'+countdown(clock,true)+controller+turnOrder(g)+controls+botControls(s,options)+'</section>';
}
function map(s){
  return '<section class="sd-map" aria-label="公开领地">'+starBoard(s)+'</section>';
}
export function starFinal(s,options={}){
  return finalView(s,options,true);
}
export function starDesk(s,host,options={}){
  if(s.phase==='ended')return finalView(s,{...options,host});
  const card=stageCard(s,host,options);
  const side=host?'<aside class="sd-side">'+card+'<section class="box sd-feed"><h3>'+icon('history')+'公开动态</h3>'+
    lines(s.star.log.slice(-10))+'</section></aside>':card;
  return '<main class="sd-desk'+(host?'':' sd-tv')+'" data-phase="'+s.star.stage+'">'+progress(s,!host)+'<div class="sd-area"><div class="sd-columns">'+
    roster(s,{showHints:host})+map(s)+side+'</div></div></main>';
}
