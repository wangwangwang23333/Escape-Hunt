import {durationLabel,inRange} from './match-clock.js';
import {defaultStarRules,starTimeRange,goldRange,actionPointRange} from './star-rules.js';
import {esc,icon} from './shared.js';

const actions={
  bidSeconds:'每场竞拍',orderSeconds:'每次排序',mineSeconds:'每人埋雷',
  claimSeconds:'每人占领',shopSeconds:'每人购买'
};
const fields={
  initialGold:{title:'初始金币',...goldRange,step:10},
  actionPoints:{title:'每轮行动点',...actionPointRange,step:1}
};
for(const [key,title] of Object.entries({freeSeconds:'每轮自由讨论',discussSeconds:'埋雷后讨论',...actions})){
  fields[key]={title,...starTimeRange};
}
const duration=n=>durationLabel(n,'分');
function actionSummary(values){
  const times=Object.keys(actions).map(key=>values[key]);
  if(times.some(n=>!inRange(n,starTimeRange)))return '请核对时长';
  const unique=new Set(times);
  if(unique.size===1)return times[0]?'每项 '+duration(times[0]):'全部不限时';
  const rest=Object.keys(actions).filter(key=>key!=='claimSeconds');
  if(rest.every(key=>values[key]===values.bidSeconds)){
    return '占领 '+duration(values.claimSeconds)+' · 其余 '+duration(values.bidSeconds);
  }
  const min=Math.min(...times),max=Math.max(...times);
  return min?duration(min)+' 至 '+duration(max):times.filter(n=>!n).length+' 项不限时 · 最长 '+duration(max);
}

export function starSettings(values){
  const rules={...defaultStarRules,...values};
  function field(key){
    const {title,min,max,step}=fields[key],value=rules[key],action=Object.hasOwn(actions,key);
    const hint=step?'limit-'+key:action?'sw-action-hint':'sw-time-hint';
    const input='<input id="sw-'+key+'" name="'+key+'" type="number" inputmode="numeric" required min="'+min+'" max="'+max+
      '" step="1" value="'+esc(value)+'" aria-describedby="'+hint+'">';
    const label='<label for="sw-'+key+'">'+title+'</label>';
    const control=(change,glyph)=>'<button type="button" data-sw-delta="'+change+'" aria-label="'+title+(change>0?'增加':'减少')+step+'">'+icon(glyph)+'</button>';
    if(step)return '<div data-sw-field="'+key+'"><div class="ss-label">'+label+'<small id="limit-'+key+'">'+min+'–'+max+'</small></div>'+
      '<div class="ss-step">'+control(-step,'minus')+input+control(step,'plus')+'</div></div>';
    const presets=action?[0,30,60,120,180]:[0,30,60,180,300];
    return '<div data-sw-field="'+key+'" class="ss-time">'+label+
      '<div class="ss-presets" role="group" aria-label="'+title+'预设">'+presets.map(n=>
        '<button type="button" data-sw-value="'+n+'" aria-pressed="'+(value===n)+'">'+duration(n)+'</button>').join('')+'</div>'+
      '<div class="ss-seconds">'+input+'<span aria-hidden="true">秒</span></div></div>';
  }
  return '<section class="ss-rules" aria-labelledby="sw-rules-heading"><div class="ss-title"><h3 id="sw-rules-heading">'+
    icon('settings')+'对局规则</h3><button type="button" data-sw-reset>'+icon('back')+'恢复默认规则</button></div>'+
    '<div class="ss-resources">'+field('initialGold')+field('actionPoints')+'</div>'+
    field('freeSeconds')+field('discussSeconds')+
    '<small id="sw-time-hint">讨论到时自动推进。可填 1–3600 秒，填 0 不限时。</small></section>'+
    '<details class="ss-actions"><summary>'+icon('clock')+'行动限时<em>仅提醒</em>'+
    '<small data-sw-summary>'+actionSummary(rules)+'</small>'+icon('down')+'</summary>'+
    '<div class="ss-action-fields"><small id="sw-action-hint">行动到时只提醒，玩家可继续操作。占领按整次行动计时，移动时不重新计时。</small>'+
    Object.keys(actions).map(field).join('')+
    '<div class="ss-shortcuts"><small>可填 1–3600 秒，填 0 不限时。</small>'+
    '<button type="button" data-sw-clear-actions>行动全部不限时</button></div></div></details>';
}

export function bindStarSettings(form){
  const all=form.querySelectorAll('[data-sw-field]');
  const panel=form.querySelector('.ss-actions');
  const summary=panel.querySelector('[data-sw-summary]');
  panel.open=matchMedia('(min-width:1080px)').matches;
  panel.addEventListener('invalid',()=>{panel.open=true},true);
  panel.addEventListener('toggle',()=>{
    if(panel.open&&panel.getBoundingClientRect().bottom>innerHeight-80)panel.scrollIntoView({block:'start'});
  });
  function refresh(){
    const values={};
    for(const row of all){
      const key=row.dataset.swField,{min,max}=fields[key],value=form.elements[key].valueAsNumber;
      values[key]=value;
      for(const preset of row.querySelectorAll('[data-sw-value]')){
        preset.setAttribute('aria-pressed',String(value===Number(preset.dataset.swValue)));
      }
      for(const button of row.querySelectorAll('[data-sw-delta]')){
        button.disabled=Number(button.dataset.swDelta)<0?value<=min:value>=max;
      }
    }
    summary.textContent=actionSummary(values);
  }
  form.addEventListener('input',e=>{if(e.target.closest('[data-sw-field]'))refresh()});
  form.addEventListener('click',e=>{
    if(e.target.closest('[data-sw-reset]')){
      for(const key of Object.keys(fields))form.elements[key].value=defaultStarRules[key];
      return refresh();
    }
    if(e.target.closest('[data-sw-clear-actions]')){
      for(const key of Object.keys(actions))form.elements[key].value=0;
      return refresh();
    }
    const button=e.target.closest('[data-sw-value],[data-sw-delta]');
    if(!button)return;
    const key=button.closest('[data-sw-field]').dataset.swField;
    const input=form.elements[key],{min,max}=fields[key];
    if(button.dataset.swValue!==undefined)input.value=button.dataset.swValue;
    else{
      const start=Number.isInteger(input.valueAsNumber)?input.valueAsNumber:defaultStarRules[key];
      input.value=Math.min(max,Math.max(min,start+Number(button.dataset.swDelta)));
    }
    refresh();
  });
  refresh();
}

export function readStarSettings(elements){
  const rules={};
  for(const [key,{title,min,max}] of Object.entries(fields)){
    const raw=elements[key].value,n=Number(raw);
    if(raw.trim()===''||!inRange(n,fields[key]))throw Error(title+'须为 '+min+' 至 '+max+' 的整数。');
    rules[key]=n;
  }
  return rules;
}
