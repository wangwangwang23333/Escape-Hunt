import {esc,icon} from './shared.js';
import {skills} from './skill-card.js';

export const defaults={guided:true,rounds:6,opening:600,talk:300,turn:60,review:90,jobs:[],showJobs:false};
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
  const pool=p.jobs.length&&p.jobs.every(job=>jobs.includes(job))?p.jobs:jobs;
  const counts=(max,current,unit,min=1)=>Array.from({length:max},(_,i)=>option(i+1,(i+1)+' '+unit,current,i+1<min)).join('');
  return '<form id="settings"><div class="match-basics">'+
    '<label>主持模式<select name="guided">'+option('1','职业版 · 自动结算',p.guided?'1':'0')+option('0','手动计时与公示',p.guided?'1':'0')+'</select></label>'+
    '<label>人数上限<select name="capacity">'+counts(9,cap,'人',min)+'</select></label>'+
    '<label>总轮数<select name="rounds">'+counts(12,p.rounds,'轮')+'</select></label></div>'+
    '<div class="match-times">'+Object.keys(timers).map(k=>duration(k,p[k])).join('')+'</div>'+
    '<label class="match-visibility"><span><b>公开本局职业名单</b><small id="visibility-hint">大屏和手机显示已发职业，不标座位。</small></span>'+
    '<input type="checkbox" role="switch" name="showJobs" aria-label="公开本局职业名单" aria-describedby="visibility-hint"'+(p.showJobs?' checked':'')+'></label>'+
    '<details class="match-pool"><summary>候选职业 <span data-pool-count></span>'+icon('down')+'</summary>'+
    '<div data-guided-pool><div class="pool-actions"><span>从选中的职业中随机发牌</span>'+
    '<button type="button" data-pool-all>全选</button></div><div class="pool-options">'+
    jobs.map(job=>'<label><input type="checkbox" name="candidate" value="'+esc(job)+'"'+
      (pool.includes(job)?' checked':'')+'><span>'+esc(job)+'</span></label>').join('')+'</div></div>'+
    '<label data-manual-pool>留空由玩家自填，指定发牌时每行一个职业名<textarea name="jobs" rows="3" maxlength="1600">'+esc(p.jobs.join('\n'))+'</textarea></label></details>'+
    '<button class="primary">保存设置</button></form>';
}

function jobList(form){
  if(form.elements.guided.value==='1')return [...form.querySelectorAll('[name=candidate]:checked')].map(el=>el.value);
  return [...new Set(form.elements.jobs.value.split(/[\n,，、]/).map(x=>x.trim()).filter(Boolean))];
}
export function bindSettings(form){
  const el=form.elements;
  function update(){
    const guided=el.guided.value==='1', count=jobList(form).length;
    form.querySelector('[data-guided-pool]').hidden=!guided;
    form.querySelector('[data-manual-pool]').hidden=guided;
    form.querySelector('[data-timer=opening]').hidden=!guided;
    form.querySelector('[data-pool-count]').textContent=guided?count+' / '+jobs.length:count?count+' 种':'玩家自填';
    form.querySelector('[data-pool-all]').disabled=count===jobs.length;
    el.showJobs.disabled=!guided&&!count;
    if(el.showJobs.disabled)el.showJobs.checked=false;
    form.querySelector('#visibility-hint').textContent=el.showJobs.disabled?'手动模式需先填写候选职业。':'大屏和手机显示已发职业，不标座位。';
    for(const key of Object.keys(timers)){
      const input=el[key+'Seconds'];
      input.disabled=el[key].value!=='custom'||key==='opening'&&!guided;
      input.parentElement.hidden=input.disabled;
    }
  }
  form.querySelector('[data-pool-all]').onclick=()=>{
    for(const box of form.querySelectorAll('[name=candidate]'))box.checked=true;
    update();
  };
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
  const prefs={guided,rounds:+el.rounds.value,showJobs:el.showJobs.checked&&!el.showJobs.disabled,
    jobs:guided&&pool.length===jobs.length?[]:pool};
  for(const key of Object.keys(timers)){
    const n=+(el[key].value==='custom'?el[key+'Seconds'].value:el[key].value);
    prefs[key]=key==='opening'&&!guided&&(!Number.isInteger(n)||n<15||n>1800)?defaults.opening:n;
  }
  return {capacity:+el.capacity.value,prefs};
}
export function startOptions(prefs,demo){
  const {rounds,guided,jobs,talk,turn,review,opening,showJobs}=prefs;
  const interactive=guided&&!demo;
  return {rounds,guided,showJobs:showJobs===true,durations:{talk,turn,review,...(guided?{opening}:{})},
    interactive,openingBattle:interactive,itemStage:interactive,initiative:interactive,...(demo?{}:{jobs})};
}
