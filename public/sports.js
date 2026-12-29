import {btn,esc,num,icon,clockControls} from './shared.js';
import {sportIntermissionSeconds,athletes,pools,awards,sportStages,tracks,trackName,trackFor,portalTo} from './sport-rules.js';
import {twists,twistHint} from './sport-twists.js';
import {sprite} from './sport-sprites.js';
import {mark,dice,nameplate,raceName} from './sport-art.js';
import {draft,picks} from './sport-draft.js';
export {sportSetup} from './sport-settings.js';
export {sportDetails} from './sport-draft.js';
export {sportGuide,sportTrackGuide,bindSportGuide} from './sport-guide.js';

const player=(s,n)=>s.players.find(p=>p.seat===n);
const nick=(s,n)=>esc(player(s,n)?.name);
const badge=n=>'<b class="sp-no" data-team="'+n+'">'+num(n)+'</b>';
const own=s=>s.players.find(p=>p.id===s.me)?.seat;
const raceLabel=s=>'第 '+s.round+' / '+s.rounds+' 场';
const scoreLabel=s=>{const [gold,silver]=awards(s.round,s.rounds);return '金 +'+gold+'　银 +'+silver};
const medal=r=>r.rank===1?'冠军':r.rank===2?'亚军':r.out?'淘汰':r.tripped?'绊倒':r.pos+' 格';
function scores(s,final=false){
  const g=s.sport;
  return '<div class="sp-scores">'+g.rows.map(p=>{
    const state=g.stage==='pick'?(g.ready.includes(p.seat)?'已锁定':'选择中'):g.stage==='draft'?p.count+' / '+(s.players.length===2?8:4)+' 人':
      '金 '+p.gold+'　银 '+p.silver+'　★ '+p.stars;
    return '<div data-score="'+p.seat+'" class="'+(p.seat===g.current?'is-on':'')+'">'+(final?'<strong>'+p.place+'</strong>':'')+badge(p.seat)+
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
  return '<div class="sp-history">'+g.results.map(({medals,twist},i)=>'<div>第 '+(i+1)+' 场'+(medals.length?
    medals.map(p=>'<span>'+badge(p.seat)+athletes[p.id].name+(p.rank===1?' 金':' 银')+'</span>').join(''):'　未颁奖')+
    (twist?'<span class="sp-drawn" title="'+esc(twists[twist.key].text)+'">'+mark('twist')+twists[twist.key].name+'</span>':'')+'</div>').join('')+'</div>';
}

const tiles={star:'铜星 +1 分',double:'双星 +2 分',trip:'踩到石头，绊倒一次',swap:'旋风 · 与最靠前的其他选手换位'};
function windHint(g){
  if(g.sprint)return '';
  if(g.track==='whirl')return '<span class="sp-wind">'+mark('portal')+'停在门上才传送，数字是出口格号。</span>';
  if(g.track!=='twist')return '';
  const line=Object.keys(g.cells??tracks.twist)[0];
  return '<span class="sp-wind">'+mark('twist')+(g.twist?twistHint(g.twist.key):
    '首位跑到或越过第 '+line+' 格的人抽牌，仅一次。')+'</span>';
}
function tileLabel(i,effect,g) {
  if(i===0)return '起点';
  if(i===30)return '终点';
  const dest=portalTo(effect);
  if(dest)return '停在这里，传到第 '+dest+' 格';
  if(effect==='twist')return g.twist?'已抽到「'+twists[g.twist.key].name+'」':'第一个跑到或越过这里的人抽牌';
  return tiles[effect]||(effect>0?'前进 '+effect+' 格':effect<0?'退回 '+(-effect)+' 格':'普通跑道');
}
function terrain(g,i){
  if(g.stage==='race'&&g.sprint)return;
  return (g.cells??tracks[g.track])[i];
}
export function sportTile(s,i){
  const g=s.sport,effect=terrain(g,i);
  const group=g.runners.filter(p=>p.pos===i&&!p.out);
  return '<h3>'+mark(i===0?'shoe':i===30?'flag':typeof effect==='number'?null:portalTo(effect)?'portal':effect)+' '+tileLabel(i,effect,g)+'</h3>'+
    (effect==='twist'&&g.twist?'<p>'+athletes[g.twist.id].name+' 抽到 · '+twists[g.twist.key].text+'</p>':'')+
    (group.length?group.map(r=>'<article class="sp-bio">'+sprite(r.id)+'<div>'+badge(r.seat)+' '+nick(s,r.seat)+
      '<p>'+athletes[r.id].name+'<small>'+athletes[r.id].when+'</small></p><p>'+esc(athletes[r.id].summary)+'</p></div></article>').join(''):g.stage==='race'?'<p>这里还没有选手</p>':'');
}
function track(s){
  const g=s.sport;
  const shared=[];
  const cells=Array.from({length:32},(_,i)=>{
    const row=Math.floor(i/8), col=row%2?7-i%8:i%8;
    if(i===31)return '<div class="sp-flag" style="grid-row:4;grid-column:1"></div>';
    const effect=terrain(g,i), group=g.runners.filter(p=>p.pos===i&&!p.out);
    if(group.length>1){
      const place=i===0?'起点':i===30?'终点':i+'格';
      for(const r of group)shared.push('<span data-team="'+r.seat+'"><b>'+place+'</b>'+sprite(r.id)+'<em>'+esc(raceName(player(s,r.seat)?.name))+'</em></span>');
    }
    const label=tileLabel(i,effect,g);
    const identity=r=>num(r.seat)+' 号 '+nick(s,r.seat)+' · '+athletes[r.id].name;
    const details=group.length?'，'+group.map(identity).join('，'):'';
    const sign=i===0?'shoe':i===30?'flag':effect;
    const band=portalTo(effect)?' sp-gate-'+Math.floor((i-2)/9):effect==='twist'&&g.twist?' sp-used':'';
    return '<button type="button" data-act="sportTile" data-id="'+i+'" class="sp-tile'+band+(group.length?' occupied':'')+'" data-tile="'+(effect||'')+'" data-pos="'+i+'" title="'+num(i)+' '+label+details+'" aria-label="第 '+i+' 格，'+label+details+'" style="grid-row:'+(row+1)+';grid-column:'+(col+1)+'">'+
      '<small>'+num(i)+'</small><strong>'+mark(sign)+(i===0||i===30?label:'')+'</strong>'+
      (group.length?'<span class="sp-pack" data-n="'+group.length+'">'+group.map(r=>'<span data-runner="'+r.id+'" title="'+identity(r)+'" class="'+(r.tripped?'fallen':'')+(r.id===g.responding?' active':'')+'" data-team="'+r.seat+'">'+sprite(r.id)+nameplate(r.seat,player(s,r.seat)?.name)+'</span>').join('')+'</span>':'')+'</button>';
  });
  const crowd=shared.length?'<div class="sp-crowd" data-size="'+shared.length+'" aria-label="同格选手">'+shared.join('')+'</div>':'';
  return '<div class="sp-park" data-course="'+g.track+'">'+crowd+(g.stage==='race'?'':windHint(g))+'<div class="sp-track" aria-label="赛道，从左上角沿蛇形前进">'+cells.join('')+'<div class="sp-bends" aria-hidden="true">'+('<i class="sp-bend"></i>').repeat(3)+'</div></div></div>';
}
export function sportPreview(s){
  const {layout,track:key}=s.sport;
  return '<section class="sp-map-preview"><h3>'+mark('flag')+'第 '+s.round+' 场 · '+trackName[key]+
    '<small>'+(layout==='random'?'随机布局':'经典布局')+'</small></h3>'+
    track(s)+'<div class="sp-map-caption" role="status">点格子查看效果。</div></section>';
}

function runners(s,presenting,sign=''){
  const g=s.sport;
  return '<section class="sp-order"><h3>行动顺序'+sign+
    btn('sportLineup','全员技能','sp-look','skill',presenting?'disabled':'')+'</h3>'+
    '<div class="sp-runners" data-count="'+g.runners.length+'">'+g.runners.map(r=>{
      const extra=g.self?.powers.find(p=>p.id===r.id)?.abilities.filter(id=>id!==r.id).map(id=>athletes[id].name);
      const title=athletes[r.id].name;
      const detail=extra?.length?' · '+extra.join('、'):r.wolf?' · 狼人':g.hog===r.id?' · 骑乘':'';
      return btn('sportInfo',badge(r.seat)+sprite(r.id)+'<span><em>'+esc(raceName(player(s,r.seat)?.name))+'</em>'+title+'<small>'+medal(r)+
        (!r.out&&!r.rank&&r.tripped?' · '+r.pos+' 格':'')+esc(detail)+'</small></span>',
        (r.id===g.responding?'is-on ':'')+(own(s)===r.seat?'sp-mine':''),'',
        'data-id="'+r.id+'" data-team="'+r.seat+'" style="--distance:'+r.pos/30*100+'%"'+
        ' aria-label="'+num(r.seat)+' 号 '+nick(s,r.seat)+' · '+title+'，'+medal(r)+esc(detail)+'，查看技能"'+(presenting?' disabled':''));
    }).join('')+'</div></section>';
}
function status(s){
  const g=s.sport;
  if(g.stage==='final')return '共 '+s.rounds+' 场';
  if(g.stage==='podium')return '下一场 · '+trackName[trackFor(s.round+1,s.rounds,g.circuit)];
  if(g.stage==='pick')return g.ready.length+' / '+s.players.length+' 队已选好';
  const mine=g.current===own(s);
  return mine?'轮到你选人':badge(g.current)+nick(s,g.current)+' 正在选人';
}
function prompt(s,presenting){
  const g=s.sport,pr=g.self?.prompt;
  if(presenting)return '<section class="sp-broadcast"><span role="status"></span>'+skipButton()+'</section>';
  const active=g.runners.find(r=>r.id===g.responding);
  if(!pr)return '<section class="sp-wait">'+sprite(active.id)+'<div><b>'+badge(active.seat)+nick(s,active.seat)+' 正在行动</b>'+
    '<small>'+athletes[active.id].name+' · '+medal(active)+'</small></div>'+lastDie(g)+'</section>';
  const basic=pr.title.endsWith(' · 主移动');
  const power=g.self.powers?.find(p=>p.id===active.id)?.abilities[0];
  const hint=athletes[power??active.id];
  const faces=pr.options.every(o=>/^\d 点$/.test(o.label));
  return '<section class="sp-ask'+(basic&&pr.options.length===1?' sp-roll-only':'')+'"><h3><strong>轮到你</strong>'+(basic?athletes[active.id].name+' · '+medal(active):esc(pr.title))+(g.lastDie?'<span class="sp-prev" aria-label="'+athletes[g.lastDie.id].name+'上次掷骰 '+g.lastDie.value+' 点" title="'+athletes[g.lastDie.id].name+'上次掷骰">'+dice(g.lastDie.value)+'</span>':'')+'</h3>'+
    (basic&&!g.sprint?'<p class="sp-hint">'+icon('skill')+esc(hint.when)+' · '+esc(hint.cue)+'</p>':'')+
    '<div'+(faces?' class="sp-faces"':'')+'>'+pr.options.map(o=>{
      const id=Number(o.value.split(':').at(-1));
      const target=!faces&&g.runners.find(r=>r.id===id&&o.label.includes(athletes[id].name));
      const owner=target?' · '+nick(s,target.seat):'';
      const art=o.value==='roll'?dice(5):faces?dice(+o.value):target||o.hint?sprite(id):'';
      return btn('sportChoose',art+(faces?'':'<span>'+esc(o.label)+owner+
        (o.hint?'<small>'+esc(o.hint)+'</small>':'')+'</span>'),
        o.value===pr.auto?'primary':'secondary','','data-id="'+esc(o.value)+'" aria-label="'+esc(o.label)+owner+'"');
    }).join('')+'</div></section>';
}
function lastDie(g){
  return g.lastDie?'<div class="sp-recent">'+dice(g.lastDie.value)+'<span>上次掷骰<b>'+athletes[g.lastDie.id].name+' · '+g.lastDie.value+' 点</b></span></div>':'';
}
const skipButton=()=>btn('sportSkip','跳过动画','secondary','next');
function race(s,host,phone,opts){
  const g=s.sport,live=opts.presenting;
  const actor=g.runners.find(r=>r.id===(live?g.active:g.responding))||g.runners[0];
  const course='<div class="sp-course">'+mark('flag')+'<span>'+raceLabel(s)+(g.layout==='random'?' · 随机':'')+'<b>'+(g.sprint?'冲线加赛':trackName[g.track])+'</b></span></div>';
  const title='<div class="sp-meet">'+course+'<span class="sp-prizes">'+scoreLabel(s)+'</span>';
  const field=track(s);
  const order=runners(s,live,phone?'':windHint(g));
  if(phone){
    const mine=g.rows.find(r=>r.seat===own(s));
    return '<main class="sp-phone sp-race has-dock">'+title+'<b class="sp-points">'+mark('crown')+'我 '+mine.total+' 分</b>'+windHint(g)+'</div>'+
      field+'<section class="sp-hand">'+prompt(s,live)+order+'</section></main>';
  }
  const turn='<div class="sp-focus">'+sprite(actor.id)+'<span><small>'+(live?'赛场实况':g.responding!==g.active?'技能响应':'当前行动')+'</small><b>'+athletes[actor.id].name+'</b></span>'+
    badge(actor.seat)+'<strong>'+nick(s,actor.seat)+'</strong><em class="sp-hint">'+(g.sprint?'技能暂停':esc(athletes[actor.id].cue))+'</em></div>';
  return '<main class="sp-desk sp-race">'+title+turn+(live?skipButton():lastDie(g))+'</div>'+
    '<section class="sp-field">'+field+order+'</section>'+
    '<aside><h2>'+mark('crown')+'积分榜</h2>'+scores(s,true)+
      '<section class="sp-updates"><h3>赛况速报</h3>'+logs(g,5)+'</section>'+(host?controls(s,opts):'')+'</aside></main>';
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
  if(!g||g.stage==='final'||g.stage==='podium')return;
  const p=s.players.find(p=>(g.stage==='pick'?!g.ready.includes(p.seat):p.seat===g.current)&&(p.bot||s.offlineSeats?.includes(p.seat)));
  if(p)return {op:'auto',seat:p.seat,...(!p.bot?{offline:true}:{})};
}
export function intermissionText({left,paused}){
  if(paused)return '已暂停 · 剩余 '+Math.min(left,sportIntermissionSeconds)+' 秒';
  if(left>sportIntermissionSeconds)return '等待冲线回放结束';
  return left?left+' 秒后自动进入下一场':'正在进入下一场';
}
function controls(s,opts){
  const g=s.sport;
  if(g.stage==='final')return btn('reset','返回大厅','primary','back');
  if(g.stage==='podium'){
    const toggle=s.deadline!=null||s.remaining!=null?clockControls(s.remaining!=null,{extend:false,suffix:'倒计时'}):'';
    return '<div class="sp-controls sp-intermission">'+toggle+btn('sportNext','下一场','primary','next')+'</div>';
  }
  const auto=s.players.some(p=>p.bot)||s.offlineSeats?.length;
  return '<div class="sp-controls">'+btn('sportAuto',botTask(s)?'单步':'代行一步','secondary','play',opts.presenting?'disabled':'')+
    (auto?btn('sportPause',opts.paused?'继续自动':'暂停自动','secondary')+btn('sportSpeed',(opts.speed||1)+'×','secondary'):'')+'</div>';
}
export function sportsView(s,host,phone,opts={}){
  const g=s.sport,done=['podium','final'].includes(g.stage);
  if(g.stage==='race')return race(s,host,phone,opts);
  const showMap=g.stage==='pick'&&!phone&&(g.layout==='random'||g.track==='twist'||g.track==='whirl');
  const preview=!done&&!showMap?btn('sportPreview',g.layout==='random'?'预览随机图':'预览赛道','sp-peek','map'):'';
  const interval=g.stage==='podium'?(s.deadline!=null||s.remaining!=null?
    '<small data-time role="timer"></small>':'<small>等待房主开始下一场</small>'):'';
  const head='<div class="sp-head"><div><span>'+sportStages[g.stage]+'</span><b>'+status(s)+'</b></div>'+
    (interval||(g.stage==='draft'?'<small>'+pools[g.pool]+'</small>':'<small>'+raceLabel(s)+' · '+trackName[g.track]+'　'+scoreLabel(s)+'</small>'))+preview+'</div>';
  const content=g.stage==='draft'?draft(s,phone):g.stage==='pick'?picks(s,phone,opts.chosen||[],showMap?track(s):''):result(s);
  if(phone)return '<main class="sp-phone has-dock">'+head+content+(done?scores(s,true):'')+'</main>';
  return '<main class="sp-desk">'+head+content+'<aside><h2>'+(done?'总排名':g.stage==='draft'?'队伍':'积分榜')+'</h2>'+
    scores(s,done)+(g.stage==='draft'?logs(g,4):'')+(host?controls(s,opts):'')+'</aside></main>';
}
