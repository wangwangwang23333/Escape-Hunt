import {escapeTimes,openingSeconds,escapeTimeRange,durationLabel,inRange} from './match-clock.js';
import {bindChoices} from './choice-menu.js';
import {passwordField} from './access.js';
import {getGame,ESCAPE_HUNT,STARWAR,SPORTS,FOREST} from './games.js';
import {forestSettings,bindForestSettings,readForestSettings} from './forest-settings.js';
import {sportRoomSettings,readSportSettings} from './sport-settings.js';
import {starSettings,bindStarSettings,readStarSettings} from './star-settings.js';
import {btn,esc,icon,num,time} from './shared.js';
import {skills} from './skill-card.js';
import {MAX_SEATS,DEMO_SEATS,recommendedJobs,extraJob,isProgram,jobsFor} from './seats.js';
export {recommendedJobs,jobsFor};

export const defaults={guided:true,plaza:false,autoAdvance:false,skipDiscussion:false,rounds:6,opening:openingSeconds,...escapeTimes,jobs:recommendedJobs,showJobs:true,showJobSeats:true,botStyle:'mixed',botOffers:true};

// Older host tabs saved partial settings. Missing visibility fields must not
// upgrade an existing hidden or list-only deal to a seat-by-seat reveal.
export function restorePrefs(saved){
  return saved?{...defaults,jobs:[],showJobs:false,showJobSeats:false,...saved}:defaults;
}
const botStyles=[
  ['mixed','混合','稳健、均衡、进取随机分配，整局不变。'],
  ['cautious','稳健','优先找补给，少走危险路线。'],
  ['balanced','均衡','根据血量和装备权衡风险。'],
  ['aggressive','进取','优先拿武器，争夺热门房间。']
];
const currentStyle=p=>botStyles.find(([id])=>id===p.botStyle)??botStyles[0];
function botSettings(p){
  const current=currentStyle(p);
  return '<section class="match-bots" aria-labelledby="bot-heading"'+(p.guided?'':' hidden')+'>'+
    '<div class="bot-heading"><h3 id="bot-heading">人机风格</h3>'+
    '<label data-bot-offers'+(p.skipDiscussion?' hidden':'')+'>主动交易<input type="checkbox" role="switch" name="botOffers"'+(p.botOffers===false?'':' checked')+'></label></div>'+
    '<div class="bot-options" role="radiogroup" aria-labelledby="bot-heading" aria-describedby="bot-hint">'+
    botStyles.map(([key,title])=>'<label><input type="radio" name="botStyle" value="'+key+'"'+
      (key===current[0]?' checked':'')+'><span>'+title+'</span></label>').join('')+
    '</div><small id="bot-hint" aria-live="polite">'+current[2]+'</small></section>';
}
const visibility=[
  ['hidden','不公开','每人只看到自己的职业。'],
  ['list','仅职业名单','公布本局职业，隐藏对应座位。'],
  ['seats','按座位公开','大屏和手机同时显示昵称与职业。']
];
export function visibilityMode(p){
  if(p.showJobs!==true||p.guided===false&&!p.jobs?.length)return 'hidden';
  return p.showJobSeats===true?'seats':'list';
}
export const visibilityTitle=p=>({hidden:'职业保密',list:'仅公开职业名单',seats:'按座位公开职业'})[visibilityMode(p)];
const timers={opening:'开局准备',talk:'每轮讨论',turn:'每人行动',review:'抽卡与结算'};
const presets=[15,30,45,60,90,120,180,240,300,360,480,600,900,1200,1800];
const jobs=[...recommendedJobs,...Object.keys(skills).filter(job=>!recommendedJobs.includes(job))];
export function poolTitle(p,seated){
  if(!p.guided)return p.jobs?.length?'自定职业':'玩家自填';
  if(isProgram(p.jobs))return seated===MAX_SEATS?'推荐配置 + '+extraJob:'推荐配置';
  return p.jobs?.length&&p.jobs.length<jobs.length?'自选 '+p.jobs.length+' 职业':'全部 '+jobs.length+' 职业';
}

function option(value,label,current,disabled=false){
  return '<option value="'+esc(value)+'"'+(value===current?' selected':'')+(disabled?' disabled':'')+'>'+esc(label)+'</option>';
}
function flowHint(auto,skip){
  if(skip)return auto?'全员确认后推进，跳过交易。':'保留开局准备和抽顺位，跳过交易。';
  return auto?'全员确认后推进，讨论到时自动结束。':'';
}
function flowSettings(p){
  const toggle=(name,label)=>'<label>'+label+'<input type="checkbox" role="switch" aria-describedby="flow-hint" name="'+name+'"'+(p[name]===true?' checked':'')+'></label>';
  return '<div class="match-flow"'+(p.guided?'':' hidden')+'>'+
    toggle('autoAdvance','自动推进')+toggle('skipDiscussion','跳过自由讨论')+
    '<small id="flow-hint" aria-live="polite">'+flowHint(p.autoAdvance,p.skipDiscussion)+'</small></div>';
}
function duration(key,seconds,hidden){
  const choices=[...new Set([...presets,seconds])].sort((a,b)=>a-b);
  return '<div class="timer-choice" data-timer="'+key+'"'+(hidden?' hidden':'')+'><label>'+timers[key]+
    '<select name="'+key+'"'+(hidden?' disabled':'')+'>'+choices.map(n=>option(n,durationLabel(n),seconds)).join('')+
    '<option value="custom">自定义秒数…</option></select></label>'+
    '<label hidden>秒数<input type="number" name="'+key+'Seconds" required disabled min="'+escapeTimeRange.min+'" max="'+escapeTimeRange.max+'" inputmode="numeric" value="'+esc(seconds)+'"></label></div>';
}
const timerHidden=(key,guided,skip)=>key==='opening'?!guided:key==='talk'&&guided&&skip;

export function settings(p,s){
  const game=getGame(s.gameId),min=s.players.length;
  const counts=(max,current,unit,min=1,start=1)=>Array.from({length:max-start+1},(_,i)=>option(i+start,(i+start)+' '+unit,current,i+start<min)).join('');
  const capacity='<label>人数上限<select name="capacity">'+counts(game.maxSeats,s.capacity??game.defaultCapacity,'人',min,game.minPlayers)+'</select></label>';
  const access=passwordField('settings',s.passwordRequired)+
    '<div class="plaza-setting"><label><span>'+(game.id!==ESCAPE_HUNT?'语音广场<small>玩家入座后可使用附近语音与多人私聊':'游戏大厅<small>附近语音与多人私聊 · 保存后可生成开麦二维码')+'</small></span>'+
    '<input type="checkbox" role="switch" name="plaza"'+(p.plaza===true?' checked':'')+'></label></div>';
  if(game.id!==ESCAPE_HUNT)return '<form id="settings" data-seated="'+min+'" class="lobby-settings">'+
    (game.id===SPORTS?sportRoomSettings(capacity+access,s.sportRules??p.sport):
    '<div class="match-general">'+capacity+access+(game.id===STARWAR?starSettings(s.starRules??p.star):
      game.id===FOREST?forestSettings(s.forestRules??p.forest):'')+'</div>')+
    '<div class="match-save"><button class="primary">保存设置</button></div></form>';
  const preset=!p.guided||isProgram(p.jobs);
  const pool=preset?jobsFor(defaults,min):p.jobs.length&&p.jobs.every(job=>jobs.includes(job))?p.jobs:jobs;
  return '<form id="settings" data-seated="'+min+'" data-preset="'+preset+'"><div class="match-layout"><div class="match-general"><div class="match-basics">'+
    '<label>主持模式<select name="guided">'+option('1','职业版 · 自动结算',p.guided?'1':'0')+option('0','手动计时与公示',p.guided?'1':'0')+'</select></label>'+
    capacity+'<label>总轮数<select name="rounds">'+counts(12,p.rounds,'轮')+'</select></label></div>'+access+
    '<div class="match-times">'+flowSettings(p)+Object.keys(timers).map(k=>duration(k,p[k],timerHidden(k,p.guided,p.skipDiscussion))).join('')+'</div>'+
    '<fieldset class="match-visibility" aria-describedby="visibility-hint"><legend>职业公开范围</legend><div>'+
    visibility.map(([key,name])=>'<label><input type="radio" name="visibility" value="'+key+'"'+
      (key===visibilityMode(p)?' checked':'')+'><span>'+name+'</span></label>').join('')+
    '</div><small id="visibility-hint" aria-live="polite"></small></fieldset></div>'+
    '<section class="match-pool" aria-labelledby="pool-heading"><h3 id="pool-heading">候选职业 <span data-pool-count></span></h3>'+
    '<div data-guided-pool><div class="pool-actions">'+
    '<button type="button" data-pool-recommended>推荐配置</button><button type="button" data-pool-all>全选</button></div><div class="pool-options">'+
    jobs.map(job=>'<label><input type="checkbox" name="candidate" value="'+esc(job)+'"'+
      (pool.includes(job)?' checked':'')+'><span>'+icon('check')+esc(job)+'</span></label>').join('')+'</div></div>'+
    '<label data-manual-pool>每行一个职业，留空由玩家自填<textarea name="jobs" rows="6" maxlength="1600">'+esc(p.guided?'':p.jobs.join('\n'))+'</textarea></label>'+botSettings(p)+'</section></div>'+
    '<div class="match-save"><small data-pool-hint role="status"></small><button class="primary">保存设置</button></div></form>';
}

function jobList(form){
  if(form.elements.guided.value==='1')return [...form.querySelectorAll('[name=candidate]:checked')].map(el=>el.value);
  return [...new Set(form.elements.jobs.value.split(/[\n,，、]/).map(x=>x.trim()).filter(Boolean))];
}
export function bindSettings(form){
  const el=form.elements,refreshChoices=bindChoices(form);
  function refreshSeats(count){
    form.dataset.seated=count;
    for(const o of el.capacity.options)o.disabled=+o.value<count;
    if(+el.capacity.value<count)el.capacity.value=String(count);
    if(!el.guided)refreshChoices();
    else if(form.dataset.preset==='true')selectPool(true);
    else update();
  }
  if(!el.guided){
    if(el.initialGold)bindStarSettings(form);
    if(el.huntSeconds)bindForestSettings(form);
    return refreshSeats;
  }
  let visibilityBeforeManual;
  function update(){
    const guided=el.guided.value==='1', pool=jobList(form),count=pool.length;
    const recommended=guided&&form.dataset.preset==='true';
    form.querySelector('[data-guided-pool]').hidden=!guided;
    form.querySelector('[data-manual-pool]').hidden=guided;
    form.querySelector('.match-bots').hidden=!guided;
    form.querySelector('#bot-hint').textContent=currentStyle({botStyle:el.botStyle.value})[2];
    const skip=guided&&el.skipDiscussion.checked;
    form.querySelector('.match-flow').hidden=!guided;
    form.querySelector('#flow-hint').textContent=flowHint(el.autoAdvance.checked,skip);
    form.querySelector('[data-bot-offers]').hidden=skip;
    form.querySelector('[data-pool-count]').textContent=guided?'已选 '+count+' / '+jobs.length:count?count+' 种':'玩家自填';
    form.querySelector('[data-pool-recommended]').setAttribute('aria-pressed',String(recommended));
    form.querySelector('[data-pool-all]').setAttribute('aria-pressed',String(count===jobs.length));
    const canDeal=guided||count>0;
    const minimum=Math.max(1,Number(form.dataset.seated)),short=canDeal&&count<minimum;
    const hint=form.querySelector('[data-pool-hint]');
    hint.textContent=short?'还需选 '+(minimum-count)+' 个职业':!canDeal?'':
      recommended&&+el.capacity.value===MAX_SEATS?'10 人时自动加入'+extraJob:'职业随机分配，不重复';
    hint.classList.toggle('pool-warning',short);
    form.querySelector('.match-save button').disabled=short;
    if(!canDeal){
      visibilityBeforeManual??=el.visibility.value;
      el.visibility.value='hidden';
    }else if(visibilityBeforeManual!==undefined){
      el.visibility.value=visibilityBeforeManual;
      visibilityBeforeManual=undefined;
    }
    for(const radio of el.visibility)radio.disabled=!canDeal&&radio.value!=='hidden';
    form.querySelector('#visibility-hint').textContent=canDeal?
      visibility.find(([key])=>key===el.visibility.value)[2]:'填写候选职业后可选择公开范围。';
    for(const key of Object.keys(timers)){
      const input=el[key+'Seconds'];
      const hidden=timerHidden(key,guided,skip);
      form.querySelector('[data-timer='+key+']').hidden=hidden;
      el[key].disabled=hidden;
      input.disabled=el[key].value!=='custom'||hidden;
      input.parentElement.hidden=input.disabled;
    }
    refreshChoices();
  }
  function selectPool(preset){
    form.dataset.preset=String(preset);
    const pool=preset?jobsFor(defaults,+form.dataset.seated):jobs;
    for(const box of form.querySelectorAll('[name=candidate]'))box.checked=pool.includes(box.value);
    update();
  }
  form.querySelector('[data-pool-all]').onclick=()=>selectPool(false);
  form.querySelector('[data-pool-recommended]').onclick=()=>selectPool(true);
  form.addEventListener('input',e=>{
    if(e.target.name==='candidate')form.dataset.preset=String(isProgram(jobList(form))&&+form.dataset.seated<=DEMO_SEATS);
    update();
  });
  form.addEventListener('change',update);
  update();
  return refreshSeats;
}
export function readSettings(form,players){
  const el=form.elements,plaza=el.plaza.checked;
  const changed=el.removePassword?.checked?{password:''}:el.password?.value?{password:el.password.value}:{};
  const room={capacity:+el.capacity.value,...changed};
  if(el.circuit)return {...room,prefs:{plaza,sport:readSportSettings(el)}};
  if(el.huntSeconds)return {...room,prefs:{plaza,forest:readForestSettings(el)}};
  if(!el.guided)return {...room,prefs:el.initialGold?{plaza,star:readStarSettings(el)}:{plaza}};
  const guided=el.guided.value==='1',pool=jobList(form);
  if(!guided&&players.some(p=>p.bot))throw Error('请先移除人机，再切换手动模式。');
  const minimum=Math.max(1,players.length);
  if((guided||pool.length)&&pool.length<minimum){
    throw Error('请至少选择 '+minimum+' 个不同职业。');
  }
  const mode=el.visibility.value;
  const prefs={guided,plaza,botStyle:el.botStyle.value,botOffers:el.botOffers.checked,rounds:+el.rounds.value,showJobs:mode==='list'||mode==='seats',showJobSeats:mode==='seats',
    autoAdvance:guided&&el.autoAdvance.checked,skipDiscussion:guided&&el.skipDiscussion.checked,
    jobs:guided&&form.dataset.preset==='true'?recommendedJobs:guided&&pool.length===jobs.length?[]:pool};
  for(const key of Object.keys(timers)){
    const seconds=el[key+'Seconds'];
    const n=+(el[key].value==='custom'?seconds.value:el[key].value);
    // A hidden, unfinished custom field must not prevent saving unrelated settings.
    prefs[key]=timerHidden(key,guided,prefs.skipDiscussion)&&!inRange(n,escapeTimeRange)?+seconds.defaultValue||defaults[key]:n;
  }
  return {...room,prefs};
}
export function startOptions(prefs,demo,seated){
  const {rounds,guided,talk,turn,review,opening}=prefs;
  const jobs=jobsFor(prefs,demo?DEMO_SEATS:seated);
  const mode=visibilityMode(prefs);
  const interactive=guided&&!demo;
  const skipDiscussion=interactive&&prefs.skipDiscussion===true;
  return {rounds,guided,showJobs:mode!=='hidden',showJobSeats:mode==='seats',durations:{talk,turn,review,...(guided?{opening}:{})},
    autoAdvance:interactive&&prefs.autoAdvance===true,skipDiscussion,
    ...(interactive?{botStyle:currentStyle(prefs)[0],botOffers:!skipDiscussion&&prefs.botOffers!==false}:{}),
    interactive,openingBattle:interactive,itemStage:interactive,initiative:interactive,...(!demo||guided&&(!jobs.length||jobs.length>=DEMO_SEATS)?{jobs}:{})};
}

export function startSummary(p,players,demo){
  const n=demo?DEMO_SEATS:players.length,bots=players.filter(x=>x.bot).length;
  const mode=demo?'演示':!p.guided?'手动模式':p.rounds!==6||n<DEMO_SEATS?'练习局':n===MAX_SEATS?'10 人扩展局':'职业版';
  const missing=players.filter(x=>!x.ready).map(x=>num(x.seat));
  const row=(key,value)=>'<div><dt>'+key+'</dt><dd>'+value+'</dd></div>';
  // A nine-seat demo cannot deal from a smaller pool.
  const fallback=demo&&p.guided&&p.jobs.length&&p.jobs.length<DEMO_SEATS;
  const pool=fallback?{...p,jobs:recommendedJobs}:p;
  const skip=p.guided&&!demo&&p.skipDiscussion;
  const auto=p.guided&&!demo&&p.autoAdvance;
  return '<dl class="start-summary">'+row(mode+' · '+p.rounds+' 轮',bots?n-bots+' 名玩家 + '+bots+' 个人机':n+' 人')+
    (p.guided||!demo&&p.jobs.length?row(poolTitle(pool,n),visibilityTitle(p)):'')+
    (!demo&&p.plaza?row('游戏大厅','附近语音与多人私聊'):'')+
    (bots?row('人机风格',currentStyle(p)[1]+(skip?'':' · '+(p.botOffers===false?'仅回应交易':'可主动交易'))):'')+
    (auto?row('自动推进',skip?'全员确认后推进':'全员确认后推进，讨论到时自动结束'):'')+
    row('计时',(p.guided&&!demo?'开局 '+time(p.opening)+' · ':'')+(skip?'跳过讨论和交易':'讨论 '+time(p.talk)))+'</dl>'+
    (missing.length?'<p class="start-warning">'+missing.join('、')+' 号未准备。开局后不能再加入新玩家。</p>':
      fallback?'<p>候选职业不足 9 个，演示使用推荐配置。</p>':'')+
    '<div class="actions">'+btn('close','取消','secondary')+btn('begin',demo?'开始演示':missing.length?'仍要开始':'确认开始','primary','','data-id="'+(demo?'demo':'start')+'"')+'</div>';
}
