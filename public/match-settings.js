import {btn,esc,icon,num,time} from './shared.js';
import {skills} from './skill-card.js';

// Use the nine show slots in reveal order. Game state always uses handbook names.
export const programNames=Object.freeze({饮品师:'调酒师',雇佣兵:'武器专家',富豪:'霸道总裁',暗影使者:'暗影猎人'});
export const recommendedJobs=Object.freeze(['驯兽师','饮品师','化学家','雇佣兵','富豪','慈善家','入殓师','私家侦探','暗影使者']);
export const defaults={guided:true,rounds:6,opening:600,talk:300,turn:60,review:90,jobs:recommendedJobs,showJobs:true,showJobSeats:true};

// Older host tabs saved partial settings. Missing visibility fields must not
// upgrade an existing hidden or list-only deal to a seat-by-seat reveal.
export function restorePrefs(saved){
  return saved?{...defaults,jobs:[],showJobs:false,showJobSeats:false,...saved}:defaults;
}
const visibility=[
  ['hidden','不公开','每人只看到自己的职业。'],
  ['list','仅职业名单','只公布本局抽到的职业，不标座位。'],
  ['seats','按座位公开','大屏和手机按座位显示昵称与职业。']
];
export function visibilityMode(p){
  if(p.showJobs!==true||p.guided===false&&!p.jobs?.length)return 'hidden';
  return p.showJobSeats===true?'seats':'list';
}
export const visibilityTitle=p=>({hidden:'职业保密',list:'仅公开职业名单',seats:'按座位公开职业'})[visibilityMode(p)];
const timers={opening:'开局准备',talk:'每轮讨论',turn:'每人行动',review:'抽卡与结算'};
const presets=[15,30,45,60,90,120,180,240,300,360,480,600,900,1200,1800];
const jobs=[...recommendedJobs,...Object.keys(skills).filter(job=>!recommendedJobs.includes(job))];
const isProgram=pool=>pool?.length===recommendedJobs.length&&recommendedJobs.every(job=>pool.includes(job));
export function poolTitle(p){
  if(!p.guided)return p.jobs?.length?'自定职业':'玩家自填';
  if(isProgram(p.jobs))return '节目阵容';
  return p.jobs?.length&&p.jobs.length<jobs.length?'自选 '+p.jobs.length+' 职业':'全部 '+jobs.length+' 职业';
}

function option(value,label,current,disabled=false){
  return '<option value="'+esc(value)+'"'+(value===current?' selected':'')+(disabled?' disabled':'')+'>'+esc(label)+'</option>';
}
function duration(key,seconds){
  const choices=[...new Set([...presets,seconds])].sort((a,b)=>a-b);
  return '<div class="timer-choice" data-timer="'+key+'"><label>'+timers[key]+
    '<select name="'+key+'">'+choices.map(n=>option(n,n%60?n+' 秒':n/60+' 分钟',seconds)).join('')+
    '<option value="custom">自定义秒数…</option></select></label>'+
    '<label hidden>秒数<input type="number" name="'+key+'Seconds" required disabled min="15" max="1800" inputmode="numeric" value="'+esc(seconds)+'"></label></div>';
}

export function settings(p,s){
  const cap=s.capacity||9, min=s.players.length;
  const pool=!p.guided?recommendedJobs:p.jobs.length&&p.jobs.every(job=>jobs.includes(job))?p.jobs:jobs;
  const counts=(max,current,unit,min=1)=>Array.from({length:max},(_,i)=>option(i+1,(i+1)+' '+unit,current,i+1<min)).join('');
  return '<form id="settings" data-seated="'+min+'"><div class="match-layout"><div class="match-general"><div class="match-basics">'+
    '<label>主持模式<select name="guided">'+option('1','职业版 · 自动结算',p.guided?'1':'0')+option('0','手动计时与公示',p.guided?'1':'0')+'</select></label>'+
    '<label>人数上限<select name="capacity">'+counts(9,cap,'人',min)+'</select></label>'+
    '<label>总轮数<select name="rounds">'+counts(12,p.rounds,'轮')+'</select></label></div>'+
    '<div class="match-times">'+Object.keys(timers).map(k=>duration(k,p[k])).join('')+'</div>'+
    '<fieldset class="match-visibility" aria-describedby="visibility-hint"><legend>职业公开范围</legend><div>'+
    visibility.map(([key,name])=>'<label><input type="radio" name="visibility" value="'+key+'"'+
      (key===visibilityMode(p)?' checked':'')+'><span>'+name+'</span></label>').join('')+
    '</div><small id="visibility-hint" aria-live="polite"></small></fieldset></div>'+
    '<section class="match-pool" aria-labelledby="pool-heading"><h3 id="pool-heading">候选职业 <span data-pool-count></span></h3>'+
    '<div data-guided-pool><div class="pool-actions">'+
    '<button type="button" data-pool-recommended>节目阵容</button><button type="button" data-pool-all>全选</button></div><div class="pool-options">'+
    jobs.map(job=>'<label'+(programNames[job]?' title="节目称呼 · '+programNames[job]+'"':'')+'><input type="checkbox" name="candidate" value="'+esc(job)+'"'+
      (pool.includes(job)?' checked':'')+'><span>'+icon('check')+esc(job)+'</span></label>').join('')+'</div></div>'+
    '<label data-manual-pool>每行一个职业，留空由玩家自填<textarea name="jobs" rows="6" maxlength="1600">'+esc(p.guided?'':p.jobs.join('\n'))+'</textarea></label></section></div>'+
    '<div class="match-save"><small data-pool-hint role="status"></small><button class="primary">保存设置</button></div></form>';
}

function jobList(form){
  if(form.elements.guided.value==='1')return [...form.querySelectorAll('[name=candidate]:checked')].map(el=>el.value);
  return [...new Set(form.elements.jobs.value.split(/[\n,，、]/).map(x=>x.trim()).filter(Boolean))];
}
export function bindSettings(form){
  const el=form.elements;
  let visibilityBeforeManual;
  function update(){
    const guided=el.guided.value==='1', pool=jobList(form),count=pool.length;
    const recommended=guided&&isProgram(pool);
    form.querySelector('[data-guided-pool]').hidden=!guided;
    form.querySelector('[data-manual-pool]').hidden=guided;
    form.querySelector('[data-timer=opening]').hidden=!guided;
    form.querySelector('[data-pool-count]').textContent=guided?'已选 '+count+' / '+jobs.length:count?count+' 种':'玩家自填';
    form.querySelector('[data-pool-recommended]').setAttribute('aria-pressed',String(recommended));
    form.querySelector('[data-pool-all]').setAttribute('aria-pressed',String(count===jobs.length));
    const canDeal=guided||count>0;
    const minimum=Math.max(1,Number(form.dataset.seated)),short=canDeal&&count<minimum;
    const hint=form.querySelector('[data-pool-hint]');
    hint.textContent=short?'还需选 '+(minimum-count)+' 个职业':!canDeal?'玩家自行填写职业':'每人随机发 1 张，不重复';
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
      input.disabled=el[key].value!=='custom'||key==='opening'&&!guided;
      input.parentElement.hidden=input.disabled;
    }
  }
  function selectPool(pool){
    for(const box of form.querySelectorAll('[name=candidate]'))box.checked=pool.includes(box.value);
    update();
  }
  form.querySelector('[data-pool-all]').onclick=()=>selectPool(jobs);
  form.querySelector('[data-pool-recommended]').onclick=()=>selectPool(recommendedJobs);
  form.addEventListener('input',update);
  form.addEventListener('change',update);
  update();
  return count=>{
    form.dataset.seated=count;
    for(const o of el.capacity.options)o.disabled=+o.value<count;
    if(+el.capacity.value<count)el.capacity.value=String(count);
    update();
  };
}
export function readSettings(form,players){
  const el=form.elements,guided=el.guided.value==='1',pool=jobList(form);
  if(!guided&&players.some(p=>p.bot))throw Error('请先移除人机，再切换手动模式。');
  const minimum=Math.max(1,players.length);
  if((guided||pool.length)&&pool.length<minimum){
    throw Error('请至少选择 '+minimum+' 个不同职业。');
  }
  const mode=el.visibility.value;
  const prefs={guided,rounds:+el.rounds.value,showJobs:mode==='list'||mode==='seats',showJobSeats:mode==='seats',
    jobs:guided&&pool.length===jobs.length?[]:pool};
  for(const key of Object.keys(timers)){
    const n=+(el[key].value==='custom'?el[key+'Seconds'].value:el[key].value);
    prefs[key]=key==='opening'&&!guided&&(!Number.isInteger(n)||n<15||n>1800)?defaults.opening:n;
  }
  return {capacity:+el.capacity.value,prefs};
}
export function startOptions(prefs,demo){
  const {rounds,guided,jobs,talk,turn,review,opening}=prefs;
  const mode=visibilityMode(prefs);
  const interactive=guided&&!demo;
  return {rounds,guided,showJobs:mode!=='hidden',showJobSeats:mode==='seats',durations:{talk,turn,review,...(guided?{opening}:{})},
    interactive,openingBattle:interactive,itemStage:interactive,initiative:interactive,...(!demo||guided&&jobs.length>=9?{jobs}:{})};
}

export function startSummary(p,players,demo){
  const n=demo?9:players.length,bots=players.filter(x=>x.bot).length;
  const mode=demo?'演示':p.guided?(n===9&&p.rounds===6?'职业版':'练习局'):'手动模式';
  const missing=players.filter(x=>!x.ready).map(x=>num(x.seat));
  const row=(key,value)=>'<div><dt>'+key+'</dt><dd>'+value+'</dd></div>';
  // A nine-seat demo cannot deal from a smaller pool.
  const fallback=demo&&p.guided&&p.jobs.length&&p.jobs.length<9;
  const pool=fallback?{...p,jobs:[]}:p;
  return '<dl class="start-summary">'+row(mode+' · '+p.rounds+' 轮',bots?n-bots+' 名玩家 + '+bots+' 个人机':n+' 人')+
    (p.guided||!demo&&p.jobs.length?row(poolTitle(pool),visibilityTitle(p)):'')+
    row('计时',(p.guided&&!demo?'开局 '+time(p.opening)+' · ':'')+'讨论 '+time(p.talk))+'</dl>'+
    (missing.length?'<p class="start-warning">'+missing.join('、')+' 号未准备。开局后不能再加入新玩家。</p>':
      fallback?'<p>候选职业不足 9 个，演示从全部职业中抽取。</p>':'')+
    '<div class="actions">'+btn('close','取消','secondary')+btn('begin',demo?'开始演示':missing.length?'仍要开始':'确认开始','primary','','data-id="'+(demo?'demo':'start')+'"')+'</div>';
}
