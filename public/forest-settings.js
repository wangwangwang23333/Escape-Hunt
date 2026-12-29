import {animationRange,defaultForestRules,timeRange,validForestRules} from './forest-rules.js';
import {esc,icon} from './shared.js';

const clocks={
  free:'自由讨论',hunt:'每人捕食',auction:'每次竞价',move:'每人迁徙',
  first:'指定先手',retry:'补问',extra:'额外捕食',
  goat:'替罪羊',dodge:'闪避',tail:'断尾',
  result:'捕食结果',cue:'技能动画'
};
const animation=key=>key==='result'||key==='cue';
const valueOf=(rules,key)=>animation(key)?rules[key+'Ms']/1000:rules.seconds[key];
const flowText=on=>on?'讨论、竞拍、迁徙自动。纯人机演示全程自动。':'到时仍可操作，所有阶段由房主推进。';
const huntText=on=>on?'捕食到时按规则处理，每段结束自动继续。':'捕食到时仅提醒，每段结束等房主确认。';

function field(rules,key){
  const label=clocks[key],ms=animation(key),name=key+'Seconds';
  const min=ms?animationRange.min/1000:timeRange.min,max=ms?animationRange.max/1000:timeRange.max;
  const delta=ms?0.1:key==='free'?60:['hunt','retry','extra'].includes(key)?5:1;
  const adjust=(n,symbol)=>'<button type="button" data-fs-delta="'+n+'" aria-label="'+
    label+(n>0?'增加':'减少')+delta+' 秒">'+icon(symbol)+'</button>';
  return '<div class="fs-field"><label for="fs-'+key+'">'+label+'</label>'+
    '<div class="fs-step">'+adjust(-delta,'minus')+
    '<input id="fs-'+key+'" name="'+name+'" type="number" inputmode="'+(ms?'decimal':'numeric')+
    '" required min="'+min+'" max="'+max+'" step="'+(ms?0.1:1)+'" value="'+esc(valueOf(rules,key))+
    '" aria-describedby="'+(ms?'fs-motion-range':'fs-time-range')+'"><span>秒</span>'+adjust(delta,'plus')+'</div></div>';
}

export function forestSettings(values){
  const rules=values??defaultForestRules;
  const fields=(...keys)=>'<div class="fs-grid">'+keys.map(key=>field(rules,key)).join('')+'</div>';
  const group=(title,hint,body)=>'<details><summary>'+title+'<small>'+hint+'</small>'+icon('down')+'</summary>'+body+'</details>';
  return '<div class="plaza-setting fs-auto"><label><span>自动进入下一阶段'+
    '<small data-fs-flow aria-live="polite">'+flowText(rules.autoAdvance)+'</small></span>'+
    '<input type="checkbox" role="switch" name="autoAdvance"'+(rules.autoAdvance?' checked':'')+'></label>'+
    '<label class="fs-auto-hunt"'+(rules.autoAdvance?'':' hidden')+'><span>捕食也自动推进'+
    '<small data-fs-hunt aria-live="polite">'+huntText(rules.autoHunt)+'</small></span>'+
    '<input type="checkbox" role="switch" name="autoHunt"'+(rules.autoHunt?' checked':'')+'></label></div>'+
    '<section class="fs-times" aria-labelledby="fs-heading">'+
    '<div class="fs-head"><h3 id="fs-heading">'+icon('clock')+'各环节时长</h3>'+
    '<button type="button" data-fs-reset>'+icon('back')+'恢复默认时长</button></div>'+
    fields('free','hunt','auction','move')+
    '<small id="fs-time-range">可填 '+timeRange.min+'–'+timeRange.max+' 秒。有人加价后重新计时。</small>'+
    group('其他行动与技能响应','先手、补问、额外捕食等',fields('first','retry','extra','goat','dodge','tail'))+
    group('全屏动画','<span data-fs-duration></span>',fields('result','cue')+
      '<small id="fs-motion-range">每幕 '+animationRange.min/1000+'–'+animationRange.max/1000+
      ' 秒。动画播完才开始下一次操作计时。</small>')+'</section>';
}

export function bindForestSettings(form){
  const el=form.elements,section=form.querySelector('.fs-times');
  function updateFlow(){
    form.querySelector('[data-fs-flow]').textContent=flowText(el.autoAdvance.checked);
    form.querySelector('.fs-auto-hunt').hidden=!el.autoAdvance.checked;
    form.querySelector('[data-fs-hunt]').textContent=huntText(el.autoHunt.checked);
  }
  function update(){
    section.querySelector('[data-fs-duration]').textContent=['result','cue'].map(key=>
      clocks[key]+' '+(el[key+'Seconds'].value||'—')+' 秒').join(' · ');
    for(const button of section.querySelectorAll('[data-fs-delta]')){
      const input=button.parentElement.querySelector('input');
      button.disabled=input.validity.valid&&(+button.dataset.fsDelta<0?
        input.valueAsNumber<=+input.min:input.valueAsNumber>=+input.max);
    }
  }
  section.addEventListener('invalid',e=>{
    const details=e.target.closest('details');
    if(details)details.open=true;
  },true);
  for(const group of section.querySelectorAll('details')){
    group.addEventListener('toggle',()=>{
      if(group.open&&!group.matches(':has(:invalid)'))group.scrollIntoView({block:'nearest'});
    });
  }
  section.addEventListener('click',e=>{
    const step=e.target.closest('[data-fs-delta]');
    if(step){
      const input=step.parentElement.querySelector('input');
      input.stepUp(Number(step.dataset.fsDelta)/Number(input.step));
    }else if(e.target.closest('[data-fs-reset]')){
      for(const key in clocks)el[key+'Seconds'].value=valueOf(defaultForestRules,key);
    }else return;
    update();
  });
  section.addEventListener('input',update);
  el.autoAdvance.addEventListener('change',updateFlow);
  el.autoHunt.addEventListener('change',updateFlow);
  updateFlow();
  update();
}

export function readForestSettings(el){
  const read=key=>Number(el[key+'Seconds'].value);
  const seconds=Object.fromEntries(Object.keys(defaultForestRules.seconds).map(key=>[key,read(key)]));
  const rules={autoAdvance:el.autoAdvance.checked,autoHunt:el.autoHunt.checked,
    seconds,resultMs:read('result')*1000,cueMs:read('cue')*1000};
  if(!validForestRules(rules))throw Error('请核对各环节时长，行动按整秒设置，动画最多保留一位小数。');
  return rules;
}
