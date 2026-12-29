import {btn,esc,num,icon} from './shared.js';
import {athletes,pools,awards,sportStages,tracks,trackName} from './sport-rules.js';
import {sprite} from './sport-sprites.js';
import {mark,dice} from './sport-art.js';

const player=(s,n)=>s.players.find(p=>p.seat===n);
const nick=(s,n)=>esc(player(s,n)?.name);
const badge=n=>'<b class="sp-no" data-team="'+n+'">'+num(n)+'</b>';
const own=s=>s.players.find(p=>p.id===s.me)?.seat;
const raceLabel=s=>'第 '+s.round+' / '+s.rounds+' 场';
const scoreLabel=s=>{const [gold,silver]=awards(s.round,s.rounds);return '金 +'+gold+'　银 +'+silver};
const medal=r=>r.rank===1?'冠军':r.rank===2?'亚军':r.out?'淘汰':r.tripped?'绊倒':r.pos+' 格';
const guideTile=(id,extra='')=>'<article class="sp-bio">'+sprite(id)+'<div><b>'+athletes[id].name+'</b><small>'+athletes[id].when+'</small><p>'+esc(athletes[id].summary)+'</p>'+extra+'</div></article>';
export function sportSetup(s){
  const n=s.players.length;
  return '<form id="sport-start" class="sp-setup"><div>'+n+' 人 · '+(n===2?'每队 8 人，每场上阵 2 位，双方交替行动':'每队 4 人，每场上阵 1 位')+'</div>'+
    '<fieldset><legend>赛程</legend><label><input type="radio" name="rounds" value="4" checked>标准 · 4 场</label>'+
    '<label><input type="radio" name="rounds" value="2">极速 · 2 场</label></fieldset>'+
    '<label>运动员卡池<select name="pool">'+Object.entries(pools).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+'</select></label>'+
    (s.players.some(p=>p.bot)?'<p>请保持房主页打开，方便人机自动行动。</p>':'')+
    '<button class="primary">开始轮抽'+icon('next')+'</button></form>';
}
export function sportGuide(){
  return '<section class="sp-guide"><h3>组队、亮牌、抢前二</h3>'+
    '<p>依次选人，到末位后折返。3–6 人每人选 4 位，每场派 1 位。2 人分两批轮抽，每人每批选 4 位，每场暗选 2 位，按选中顺序交替行动。上过场的选手通常不能再选。</p>'+
    '<p>全员锁定后一起亮牌。首场随机先手，之后总分低者先走，同分时上场落后者优先。轮到你时掷骰前进，按提示发动技能。绊倒通常跳过一次主移动，仍能触发被动。</p>'+
    '<p>第 30 格是终点，第二位冲线时立即颁奖。金银分值逐场为 3/1、4/2、5/3、6/4，极速采用第 2、4 场分值。总分相同依次比金奖、银奖、铜星，全部相同共享冠军。</p>'+
    '<h3>赛道标记</h3><p>点格子能看地形和同格选手。★ 每颗加 1 分，箭头按数字进退，石头使人绊倒，旋风与领先对手换位。同一时机先处理当前选手，再按行动顺序处理其他人，最后触发格子。</p>'+
    '<div class="sp-key">'+[['star','铜星'],['double','双星'],[2,'加速'],[-1,'倒退'],['trip','绊倒'],['swap','换位']].map(([k,v])=>'<span>'+mark(k)+v+'</span>').join('')+'</div>'+
    '<p>若长期无人推进，屏幕会提示进入冲线加赛。保留位置和得分，暂时停用赛中技能和特殊格，依次掷骰直到决出名次。</p>'+
    '<h3>运动员图鉴</h3><input type="search" data-sport-search placeholder="搜名字或能力，如「重掷」" aria-label="查找运动员"><p data-sport-empty hidden>没找到匹配的选手，换个名字或技能试试。</p>'+
    Object.values(athletes).map(c=>guideTile(c.id)).join('')+'</section>';
}
export function sportDetails(s,id){
  const g=s.sport;
  const pick=g.stage==='draft'&&g.current===own(s)&&g.market.includes(id);
  return guideTile(id)+(pick?btn('sportDraft','选入我的队伍','primary','plus','data-id="'+id+'"'):'');
}
function scores(s,final=false){
  const g=s.sport;
  return '<div class="sp-scores">'+g.rows.map(p=>{
    const state=g.stage==='pick'?(g.ready.includes(p.seat)?'已锁定':'选择中'):g.stage==='draft'?p.count+' / '+(s.players.length===2?8:4)+' 人':
      '金 '+p.gold+'　银 '+p.silver+'　★ '+p.stars;
    return '<div class="'+(p.seat===g.current?'is-on':'')+'">'+(final?'<strong>'+p.place+'</strong>':'')+badge(p.seat)+
      '<span>'+nick(s,p.seat)+(p.seat===own(s)?' · 我':'')+'<small>'+state+'</small></span>'+
      (['draft','pick'].includes(g.stage)&&s.round===1?'':'<b>'+p.total+'<small> 分</small></b>')+'</div>';
  }).join('')+'</div>';
}
function logs(g,max=50){
  return '<ol class="sp-events">'+g.log.slice(-max).reverse().map(text=>'<li>'+esc(text)+'</li>').join('')+'</ol>';
}
export function sportLog(s){
  return scores(s)+history(s.sport)+logs(s.sport);
}
function history(g){
  return '<div class="sp-history">'+g.results.map(({medals},i)=>'<div>第 '+(i+1)+' 场'+(medals.length?
    medals.map(p=>'<span>'+badge(p.seat)+athletes[p.id].name+(p.rank===1?' 金':' 银')+'</span>').join(''):'　未颁奖')+'</div>').join('')+'</div>';
}

function card(id,index=0,select=false){
  const c=athletes[id];
  return btn(select?'sportSelect':'sportInfo',sprite(id)+'<span>'+c.name+'<small>'+c.when+'</small></span>'+(index?'<b>'+index+'</b>':''),
    'sp-card','','data-id="'+id+'"'+(select?' aria-pressed="'+!!index+'"':''));
}
function draft(s,phone){
  const g=s.sport,team=g.self?.team;
  return '<div class="sp-draft"><div class="sp-sequence"><span>轮抽顺序</span>'+g.upcoming.map(badge).join('')+'</div>'+
    '<div class="sp-grid">'+g.market.map(id=>card(id)).join('')+'</div>'+
    (phone&&team.length?'<details data-roster="team"><summary>我的队伍 · '+team.length+' 位</summary>'+team.map(id=>guideTile(id)).join('')+'</details>':'')+'</div>';
}
function picks(s,phone,chosen){
  const g=s.sport,locked=g.self?.picked,required=s.players.length===2?2:1;
  if(phone){
    if(locked.length) return '<div class="sp-lock"><h2>已锁定 · '+g.ready.length+' / '+s.players.length+'</h2>'+
      '<p>其他人选好后一起亮牌</p>'+locked.map(id=>guideTile(id)).join('')+'</div>';
    return '<div class="sp-lineup"><h3>'+(required===2?'按出场顺序选 2 位':'选 1 位出战')+'</h3>'+
      '<div class="sp-grid">'+g.self.team.map(id=>card(id,chosen.indexOf(id)+1,true)).join('')+'</div>'+
      btn('sportPick','锁定阵容 · '+chosen.length+' / '+required,'primary','lock',chosen.length===required?'':'disabled')+
      (chosen.length?chosen.map(id=>guideTile(id)).join(''):'<p>点选查看技能，再点一次取消</p>')+'</div>';
  }
  return '<section class="sp-secret"><div><h2>秘密选将</h2><strong>'+g.ready.length+' / '+s.players.length+'</strong>'+
    '<p>每队派出 '+required+' 位选手，锁定后一起亮牌</p></div></section>';
}

const tiles={star:'铜星 +1 分',double:'双星 +2 分',trip:'踩到石头，绊倒一次',swap:'旋风 · 与最靠前的其他选手换位'};
function tileLabel(i,effect) {
  if(i===0)return '起点';
  if(i===30)return '终点';
  return tiles[effect]||(effect>0?'前进 '+effect+' 格':effect<0?'退回 '+(-effect)+' 格':'普通跑道');
}
export function sportTile(s,i){
  const g=s.sport,effect=!g.sprint&&tracks[g.track][i];
  const group=g.runners.filter(p=>p.pos===i&&!p.out);
  return '<h3>'+mark(i===0?'shoe':i===30?'flag':typeof effect==='number'?null:effect)+' '+tileLabel(i,effect)+'</h3>'+
    (group.length?group.map(r=>'<article class="sp-bio">'+sprite(r.id)+'<div>'+badge(r.seat)+' '+nick(s,r.seat)+
      '<p>'+athletes[r.id].name+' · '+medal(r)+'</p><p>'+esc(athletes[r.id].summary)+'</p></div></article>').join(''):'<p>这里还没有选手</p>');
}
function track(s){
  const g=s.sport;
  const cells=Array.from({length:32},(_,i)=>{
    const row=Math.floor(i/8), col=row%2?7-i%8:i%8;
    if(i===31)return '<div class="sp-flag" style="grid-row:4;grid-column:1"></div>';
    const effect=!g.sprint&&tracks[g.track][i], group=g.runners.filter(p=>p.pos===i&&!p.out);
    const label=tileLabel(i,effect);
    const sign=i===0?'shoe':i===30?'flag':effect;
    return '<button type="button" data-act="sportTile" data-id="'+i+'" class="sp-tile'+(group.length?' occupied':'')+'" data-tile="'+(effect||'')+'" data-pos="'+i+'" title="'+num(i)+' '+label+'" aria-label="第 '+i+' 格，'+label+'，'+group.length+' 位选手" style="grid-row:'+(row+1)+';grid-column:'+(col+1)+'">'+
      '<small>'+num(i)+'</small><strong>'+mark(sign)+(i===0||i===30?label:'')+'</strong>'+
      (group.length?'<span class="sp-pack" data-n="'+group.length+'">'+group.map(r=>'<span data-runner="'+r.id+'" title="'+num(r.seat)+' 号 · '+athletes[r.id].name+'" class="'+(r.tripped?'fallen':'')+(r.id===g.responding?' active':'')+'" data-team="'+r.seat+'">'+sprite(r.id)+'<i>'+r.seat+'</i></span>').join('')+'</span>':'')+'</button>';
  });
  return '<div class="sp-park" data-course="'+g.track+'"><div class="sp-track" aria-label="赛道，从左上角沿蛇形前进">'+cells.join('')+'<div class="sp-bends" aria-hidden="true">'+('<i class="sp-bend"></i>').repeat(3)+'</div></div></div>';
}
function runners(s){
  const g=s.sport;
  return '<div class="sp-runners" aria-label="行动顺序">'+g.runners.map(r=>btn('sportInfo',badge(r.seat)+sprite(r.id)+
    '<span>'+athletes[r.id].name+'<small>'+medal(r)+(!r.out&&!r.rank&&r.tripped?' · '+r.pos+' 格':'')+(r.wolf?' · 狼人':'')+(!r.out&&!r.rank&&g.hog===r.id?' 骑乘':'')+'</small></span>',
    r.id===g.responding?'is-on':'','','data-id="'+r.id+'"')).join('')+'</div>';
}
function status(s){
  const g=s.sport;
  if(g.stage==='final')return '比赛结束';
  if(g.stage==='podium')return '本场结束';
  if(g.stage==='pick')return '锁定阵容 · '+g.ready.length+'/'+s.players.length;
  const mine=g.current===own(s);
  const who=mine?'轮到你':badge(g.current)+nick(s,g.current);
  return who+(g.stage==='draft'?' 选人':' · '+athletes[g.responding].name);
}
function prompt(s){
  const g=s.sport,pr=g.self.prompt;
  if(!pr)return '';
  return '<section class="sp-ask"><h3>'+esc(pr.title)+'</h3><div>'+pr.options.map(o=>
    btn('sportChoose',(o.value==='roll'?'<b>⚄</b> ':'')+esc(o.label)+(o.hint?'<small>'+esc(o.hint)+'</small>':''),
      o.value===pr.auto?'primary':'secondary','','data-id="'+esc(o.value)+'"')).join('')+'</div></section>';
}
function result(s){
  const g=s.sport,final=g.stage==='final', medals=g.results.at(-1).medals;
  const trophy=final?g.rows.filter(p=>p.place===1).map(p=>{
    const best=g.results.flatMap(r=>r.medals).filter(r=>r.seat===p.seat).sort((a,b)=>a.rank-b.rank)[0];
    return {seat:p.seat,total:p.total,id:best?.id??g.runners.find(r=>r.seat===p.seat)?.id};
  }):medals;
  return '<div class="sp-finish"><h2>'+mark('crown')+(final?'全场冠军':raceLabel(s)+' · 领奖台')+'</h2>'+
    '<div>'+trophy.map(p=>'<article data-rank="'+(p.rank||1)+'">'+badge(p.seat)+(p.id?sprite(p.id):mark('crown'))+
      '<b>'+nick(s,p.seat)+'</b><span>'+(final?p.total+' 分':athletes[p.id].name+' · '+(p.rank===1?'金奖':'银奖'))+'</span></article>').join('')+
    (!trophy.length?'<p>本场未颁发金银奖</p>':'')+'</div>'+history(g)+'</div>';
}
export function botTask(s){
  const g=s.sport;
  if(!g||g.stage==='final')return;
  if(g.stage==='podium')return s.players.every(p=>p.bot)?{op:'next'}:undefined;
  const p=s.players.find(p=>(g.stage==='pick'?!g.ready.includes(p.seat):p.seat===g.current)&&(p.bot||s.offlineSeats?.includes(p.seat)));
  if(p)return {op:'auto',seat:p.seat,...(!p.bot?{offline:true}:{})};
}
function controls(s,opts){
  const g=s.sport;
  if(g.stage==='final')return btn('reset','返回大厅','primary','back');
  const advance=g.stage==='podium';
  const auto=s.players.some(p=>p.bot)||s.offlineSeats?.length;
  return '<div class="sp-controls">'+(advance?btn('sportNext','下一场','primary','next'):
    btn('sportAuto',botTask(s)?'单步':'代行一步','secondary','play'))+
    (auto?btn('sportPause',opts.paused?'继续自动':'暂停自动','secondary')+btn('sportSpeed',(opts.speed||1)+'×','secondary'):'')+'</div>';
}
export function sportsView(s,host,phone,opts={}){
  const g=s.sport,done=['podium','final'].includes(g.stage);
  const die=g.lastDie?'<div class="sp-last">'+dice(g.lastDie.value)+'<span>'+athletes[g.lastDie.id].name+' · '+g.lastDie.value+' 点</span></div>':'';
  const head='<div class="sp-head"><div><span>'+(g.sprint&&g.stage==='race'?'冲线加赛':sportStages[g.stage])+'</span><b>'+status(s)+'</b></div>'+die+
    (g.stage==='draft'?'<small>'+pools[g.pool]+'</small>':'<small>'+raceLabel(s)+' · '+trackName[g.track]+'　'+scoreLabel(s)+'</small>')+'</div>';
  const content=g.stage==='draft'?draft(s,phone):g.stage==='pick'?picks(s,phone,opts.chosen||[]):done?result(s):
    '<section class="sp-field">'+track(s)+runners(s)+'</section>';
  if(phone)return '<main class="sp-phone has-dock">'+head+
    (g.stage==='race'?prompt(s):'')+content+(done?scores(s,true):'')+
    (g.stage==='race'?logs(g,3)+g.self.powers.map(p=>'<details data-roster="'+p.id+'"><summary>我的选手 · '+athletes[p.id].name+'</summary>'+p.abilities.map(id=>guideTile(id)).join('')+'</details>').join(''):'')+'</main>';
  return '<main class="sp-desk">'+head+content+'<aside><h2>'+(done?'总排名':g.stage==='draft'?'队伍':'积分榜')+'</h2>'+
    scores(s,done)+(g.stage==='pick'?'':logs(g,4))+(host?controls(s,opts):'')+'</aside></main>';
}
