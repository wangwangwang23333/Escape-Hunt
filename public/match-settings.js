import {esc,icon} from './shared.js';
import {skills} from './skill-card.js';

// A preset for home games. A saved empty list still means the entire pool.
export const recommendedJobs=Object.freeze(['富豪','雇佣兵','驯兽师','黑客','饮品师','私家侦探','病毒携带者','慈善家','化学家']);
export const defaults={guided:true,rounds:6,opening:600,talk:300,turn:60,review:90,jobs:recommendedJobs,showJobs:true,showJobSeats:true};

// Older host tabs saved partial settings. Missing visibility fields must not
// upgrade an existing hidden or list-only deal to a seat-by-seat reveal.
export function restorePrefs(saved){
  return saved?{...defaults,jobs:[],showJobs:false,showJobSeats:false,...saved}:defaults;
}
const visibility=[
  ['hidden','不公开','每人只能查看自己的职业。'],
  ['list','仅职业名单','大屏和手机显示本局职业，不标座位。'],
  ['seats','按座位公开','发牌后，所有人都能看到每个座位的昵称和职业。']
];
export function visibilityMode(p){
  if(p.showJobs!==true||p.guided===false&&!p.jobs?.length)return 'hidden';
  return p.showJobSeats===true?'seats':'list';
}
export const visibilityTitle=p=>({hidden:'职业保密',list:'仅公开职业名单',seats:'按座位公开职业'})[visibilityMode(p)];
const timers={opening:'开局准备',talk:'每轮讨论',turn:'每人行动',review:'抽卡与结算'};
const presets=[15,30,45,60,90,120,180,240,300,360,480,600,900,1200,1800];
const jobs=Object.keys(skills);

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
  return '<form id="settings"><div class="match-basics">'+
    '<label>主持模式<select name="guided">'+option('1','职业版 · 自动结算',p.guided?'1':'0')+option('0','手动计时与公示',p.guided?'1':'0')+'</select></label>'+
    '<label>人数上限<select name="capacity">'+counts(9,cap,'人',min)+'</select></label>'+
    '<label>总轮数<select name="rounds">'+counts(12,p.rounds,'轮')+'</select></label></div>'+
    '<div class="match-times">'+Object.keys(timers).map(k=>duration(k,p[k])).join('')+'</div>'+
    '<fieldset class="match-visibility" aria-describedby="visibility-hint"><legend>职业公开范围</legend><div>'+
    visibility.map(([key,name])=>'<label><input type="radio" name="visibility" value="'+key+'"'+
      (key===visibilityMode(p)?' checked':'')+'><span>'+name+'</span></label>').join('')+
    '</div><small id="visibility-hint" aria-live="polite"></small></fieldset>'+
    '<details class="match-pool"><summary>候选职业 <span data-pool-count></span>'+icon('down')+'</summary>'+
    '<div data-guided-pool><div class="pool-actions"><span>随机发牌，不重复</span>'+
    '<button type="button" data-pool-recommended>推荐 9 个</button><button type="button" data-pool-all>全选</button></div><div class="pool-options">'+
    jobs.map(job=>'<label><input type="checkbox" name="candidate" value="'+esc(job)+'"'+
      (pool.includes(job)?' checked':'')+'><span>'+esc(job)+'</span></label>').join('')+'</div></div>'+
    '<label data-manual-pool>留空由玩家自填，指定发牌时每行一个职业名<textarea name="jobs" rows="3" maxlength="1600">'+esc(p.guided?'':p.jobs.join('\n'))+'</textarea></label></details>'+
    '<button class="primary">保存设置</button></form>';
}

function jobList(form){
  if(form.elements.guided.value==='1')return [...form.querySelectorAll('[name=candidate]:checked')].map(el=>el.value);
  return [...new Set(form.elements.jobs.value.split(/[\n,，、]/).map(x=>x.trim()).filter(Boolean))];
}
export function bindSettings(form){
  const el=form.elements;
  function update(){
    const guided=el.guided.value==='1', pool=jobList(form),count=pool.length;
    const recommended=guided&&count===recommendedJobs.length&&recommendedJobs.every(job=>pool.includes(job));
    form.querySelector('[data-guided-pool]').hidden=!guided;
    form.querySelector('[data-manual-pool]').hidden=guided;
    form.querySelector('[data-timer=opening]').hidden=!guided;
    form.querySelector('[data-pool-count]').textContent=guided?(recommended?'推荐 · ':'')+count+' / '+jobs.length:count?count+' 种':'玩家自填';
    form.querySelector('[data-pool-recommended]').disabled=recommended;
    form.querySelector('[data-pool-all]').disabled=count===jobs.length;
    const canDeal=guided||count>0;
    for(const radio of el.visibility)radio.disabled=!canDeal&&radio.value!=='hidden';
    if(!canDeal)el.visibility.value='hidden';
    form.querySelector('#visibility-hint').textContent=canDeal?
      visibility.find(([key])=>key===el.visibility.value)[2]:'玩家自填的职业保密。填写候选职业后可选择公开范围。';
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
}
export function readSettings(form,players){
  const el=form.elements,guided=el.guided.value==='1',pool=jobList(form);
  if(!guided&&players.some(p=>p.bot))throw Error('请先移除人机，再切换手动模式。');
  const minimum=Math.max(1,players.length);
  if((guided||pool.length)&&pool.length<minimum){
    form.querySelector('details').open=true;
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
