import {icon} from './shared.js';
import {defaultSportRules,pools,sportIntermissionSeconds,trackFor,trackName,validSportRules} from './sport-rules.js';
import {sprite} from './sport-sprites.js';
import {mark} from './sport-art.js';

const layouts={classic:'经典布局',random:'随机布局'};
const portraits={all:21,official:4,first:15,second:44,mix:83};
const circuits={tour:'巡回赛',base:'一代赛道',wind:'二代赛道'};
const signs={mild:'star',wild:'swap',twist:'twist',whirl:'portal'};

export function sportSummary({rounds,circuit,layout}=defaultSportRules){
  return rounds+' 场 · '+circuits[rounds===2&&circuit==='tour'?'wind':circuit]+' · '+layouts[layout];
}

function itinerary({rounds,circuit}){
  return Array.from({length:rounds},(_,i)=>{
    const track=trackFor(i+1,rounds,circuit);
    return '<li>'+mark(signs[track])+'第 '+(i+1)+' 场<b>'+trackName[track]+'</b></li>';
  }).join('');
}

function autoNextSetting(rules){
  const on=rules.autoNext??defaultSportRules.autoNext;
  return '<label class="sp-auto-next"><span>自动进入下一场<small>领奖台展示 '+sportIntermissionSeconds+' 秒后继续</small></span>'+
    '<input type="checkbox" role="switch" name="autoNext"'+(on?' checked':'')+'></label>';
}

// Only the room form saves defaults.
function choices(rules){
  const quick=rules.rounds===2;
  function choice(name,value,label,picture=''){
    const tour=quick&&value==='tour';
    const selected=quick&&name==='circuit'&&rules.circuit==='tour'?'wind':rules[name];
    return '<label'+(tour?' hidden':'')+'><input type="radio" name="'+name+'" value="'+value+'"'+
      (selected===value?' checked':'')+(tour?' disabled':'')+'>'+
      picture+'<span>'+label+'</span>'+icon('check')+'</label>';
  }
  return '<fieldset><legend>跑几场？</legend>'+
    choice('rounds',4,'标准 · 4 场')+choice('rounds',2,'极速 · 2 场')+'</fieldset>'+
    '<fieldset class="sp-circuit"><legend>赛道组合</legend>'+
    choice('circuit','tour',circuits.tour+'<small>四张图各跑一场</small>')+
    choice('circuit','base',circuits.base+'<small>温和 · 狂野</small>')+
    choice('circuit','wind',circuits.wind+'<small>中场抽牌 · 双向传送</small>')+'</fieldset>'+
    '<fieldset><legend>赛道布局</legend>'+
    choice('layout','classic',layouts.classic+'<small>特殊格的位置固定</small>')+
    choice('layout','random',layouts.random+'<small>每场重排特殊格</small>')+'</fieldset>'+
    '<fieldset><legend>从哪组选手里挑？</legend>'+Object.entries(pools).map(([key,label])=>
      choice('pool',key,label,sprite(portraits[key]))).join('')+'</fieldset>';
}

export function sportRoomSettings(access,rules=defaultSportRules){
  return '<div class="sp-room"><div class="match-general">'+access+autoNextSetting(rules)+
    '<section class="sp-schedule"><h3>赛程预览</h3><ol aria-live="polite">'+itinerary(rules)+'</ol></section></div>'+
    '<section class="sp-setup" aria-label="比赛设置">'+choices(rules)+'</section></div>';
}

export function sportSetup(s){
  const n=s.players.length;
  const rules=s.sportRules??s.prefs?.sport??defaultSportRules;
  return '<form id="sport-start" class="sp-setup">'+
    '<div class="sp-format">'+mark('flag')+n+' 人参赛 · '+(n===2?'每队选 8 位，每场派 2 位交替跑':'每队选 4 位，每场派 1 位出战')+'</div>'+
    autoNextSetting(rules)+choices(rules)+
    (s.players.some(p=>p.bot)?'<p>有电脑选手参赛，请保持房主页面打开。</p>':'')+
    '<button class="primary">开始选人'+icon('next')+'</button></form>';
}

export function readSportSettings(el){
  const rules={rounds:+el.rounds.value,circuit:el.circuit.value,layout:el.layout.value,pool:el.pool.value,
    autoNext:el.autoNext.checked};
  if(!validSportRules(rules))throw Error('请选择场数、赛道组合、布局和卡池。');
  return rules;
}

export function updateCircuit(form){
  const el=form.elements;
  // In the two-race format, the tour and second-generation pair coincide.
  const quick=el.rounds.value==='2';
  const tour=form.querySelector('[value="tour"]');
  if(quick && tour.checked){
    el.circuit.value='wind';
    form.dataset.restoreTour='true';
  }else if(!quick && form.dataset.restoreTour){
    if(el.circuit.value==='wind')tour.checked=true;
    delete form.dataset.restoreTour;
  }
  tour.closest('label').hidden=quick;
  tour.disabled=quick;
  const list=form.querySelector('.sp-schedule ol');
  if(list)list.innerHTML=itinerary(readSportSettings(el));
}
