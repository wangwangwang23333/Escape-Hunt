import {btn, esc, icon, num} from './shared.js';

import {thumbnail,juiceEffects} from './cards.js';
const waterArt=thumbnail('水').replace('fd-thumb ','fd-thumb rt-art '),foodArt=thumbnail('粮食').replace('fd-thumb ','fd-thumb rt-art ');
const gesture = '<svg class="rt-gesture" viewBox="0 0 72 64" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+
  '<path d="M13 25a23 23 0 0 1 24-16M9 17l4 8 8-5" stroke="#83e9ee" stroke-width="3.3"/>'+
  '<path d="M29 52 14 39c-5-5 0-10 5-8l9 6-6-17c-2-7 5-9 8-3l5 12c-1-7 5-9 8-4q1-6 8-3c3-5 7-4 10 2 6 14 3 20 2 24l2 6-24 7-2-4Z" fill="#253b5f" stroke="#fff" stroke-width="3"/>'+
  '<path d="m43 25 2 5m6-8 2 5m-14 30 24-8" stroke="#d7eaff" stroke-width="3"/></svg>';

let draft;
let listening = false;
function preview(water, food, hp, boost) {
  const loss = 2 - Number(water) - Number(food);
  const next = Math.max(boost ? 1 : 0, hp - loss);
  const note = boost && hp - loss < 1 ? '肾上腺素保底 1 血' : next<hp ? '−'+(hp-next)+' 血' : '不扣血';
  return '<strong>'+note+'</strong><span>生命 '+hp+(next===hp?'':' → '+next)+'</span>';
}

function item(field, label, count, checked) {
  return '<label class="rt-item rt-'+field+'">'+
    '<input type="checkbox" name="'+field+'"'+(count ? (checked ? ' checked' : '') : ' disabled')+'>'+
    '<span class="rt-item-face">'+(field==='water' ? waterArt : foodArt)+
      '<span class="rt-tick">'+icon('check')+'</span><b>'+label+' × '+count+'</b>'+
      (count ? '<span class="rt-give">交 1 张</span><span class="rt-keep">不交</span>' : '')+
    '</span></label>';
}

const rationChoice=(water,food)=>water?(food?'交水和粮食':'只交水'):(food?'只交粮食':'不交水粮');
function rationStatus(saved,water,food) {
  if(!saved)return {hint:'每缺一项扣 1 血',label:'确认水粮',sent:false};
  const sent=saved===rationChoice(water,food);
  return sent?{hint:'每缺一项扣 1 血',label:'已提交',sent}:
    {hint:'修改未提交',label:'重新确认水粮',sent};
}

function myRation(s) {
  const {bag, plan, boost} = s.sheet;
  const answer = plan.ration;
  const hp = Number(s.sheet.hp);
  // Only changes to this seat's answer invalidate an unsaved edit.
  const key = JSON.stringify([s.code, s.round, s.me, answer?.water, answer?.food]);
  if (draft?.key !== key) draft = null;
  const selected = draft ?? answer ?? {water:true, food:true};
  const waters = bag.filter(x=>x==='水').length;
  const foods = bag.filter(x=>x==='粮食').length;
  const water = waters>0 && selected.water;
  const food = foods>0 && selected.food;
  const saved=answer?rationChoice(answer.water,answer.food):'';
  const status=rationStatus(saved,water,food);
  return '<form id="ration" data-rt-key="'+esc(key)+'" data-rt-saved="'+saved+'" data-hp="'+hp+'" data-boost="'+(boost ? 1 : 0)+'">'+
    '<div class="rt-hint" aria-live="polite">'+status.hint+'</div>'+
    '<div class="rt-items">'+item('water','水',waters,water)+item('food','粮食',foods,food)+'</div>'+
    '<output class="rt-preview" aria-live="polite" data-loss="'+(!water || !food)+'">'+preview(water,food,hp,boost)+'</output>'+
    '<button class="primary" type="submit"'+(status.sent?' disabled':'')+'>'+status.label+'</button></form>';
}

export function initRitual() {
  if (listening) return;
  listening = true;
  document.addEventListener('change', event=>{
    const form = event.target.form;
    if (form?.id!=='ration' || !form.dataset.rtKey || !['water','food'].includes(event.target.name)) return;
    const water = form.elements.namedItem('water').checked;
    const food = form.elements.namedItem('food').checked;
    draft = {key:form.dataset.rtKey, water, food};
    const status=rationStatus(form.dataset.rtSaved,water,food);
    const submit=form.querySelector('button[type=submit]');
    submit.disabled=status.sent;
    submit.textContent=status.label;
    form.querySelector('.rt-hint').textContent=status.hint;
    const output = form.querySelector('.rt-preview');
    output.dataset.loss = String(!water || !food);
    output.innerHTML = preview(water,food,Number(form.dataset.hp),form.dataset.boost==='1');
  });
}

// Keep the player's decision above the list of other seats on small screens.
export function phoneConfirmations(s,roster,confirmed,total) {
  if(s.players.length<2||!total)return '';
  // A fresh vote from another phone repaints the scene. Keep an expanded
  // roster open until the player closes it or the phase changes.
  const key=[s.code,s.round,s.phase].join('-');
  const shown=globalThis.document?.querySelector?.('.rt-confirmations[open]')?.dataset.stage===key;
  const progress=(s.phase==='rations'?'已提交':'已确认')+' <b>'+confirmed+'</b> / '+total;
  return '<details class="rt-confirmations" data-stage="'+esc(key)+'"'+(shown?' open':'')+'><summary class="rt-head"><span>'+progress+'</span>'+
    (confirmed===total?'<small>'+(s.autoAdvance?(s.remaining===null?'即将结算':'已暂停'):'等待房主继续')+'</small>':'')+icon('down')+'</summary>'+
    '<ul class="rt-roster">'+roster+'</ul></details>';
}

function rations(s, viewer) {
  const {required,confirmed} = s.checks.rations;
  const total = required.length;
  const count = confirmed.length;
  const pending = total-count;
  const roster = s.players.map(p=>{
    const status = !required.includes(p.seat) ? 'exempt' : confirmed.includes(p.seat) ? 'done' : 'pending';
    const label = {exempt:'免交',done:'已提交',pending:'待提交'}[status];
    return '<li class="rt-'+status+'"><b>'+num(p.seat)+'</b><span>'+esc(p.name)+'</span><em>'+label+'</em></li>';
  }).join('');
  let controls = '';
  if (viewer && s.sheet) {
    if (required.includes(viewer.seat)) controls = myRation(s);
    else {
      draft = null;
      controls = '<div class="rt-excused">'+icon('check')+'本轮免交</div>';
    }
    return controls+phoneConfirmations(s,roster,count,total);
  }
  return '<div class="rt-head"><div class="rt-supplies" aria-hidden="true">'+waterArt+foodArt+'</div>'+
    '<strong>水粮确认</strong><span>已提交 <b>'+count+'</b> / '+total+'</span></div>'+
    '<div class="rt-progress"><i style="width:'+(total ? count*100/total : 100)+'%"></i></div>'+
    '<ul class="rt-roster">'+roster+'</ul>'+
    (!viewer ? '<div class="rt-foot">'+(pending ? '还需 '+pending+' 人在手机确认' : s.autoAdvance?(s.remaining===null?'即将结算':'已暂停'):'等待房主结算')+'</div>' : '');
}

// Each pair of opposite faces adds to seven. The inverse face rotation
// places the authoritative result towards the viewer, even without motion.
const faces = [
  [0,0,[5]], [0,90,[1,9]], [90,0,[1,5,9]],
  [-90,0,[1,3,7,9]], [0,-90,[1,3,5,7,9]], [0,180,[1,3,4,6,7,9]]
];
const cube = faces.map(([x,y,pips],i)=>{
  const turn = 'rotateY('+y+'deg) rotateX('+x+'deg)';
  return '<span class="rt-core" style="--face:'+turn+'"></span>'+
    '<span class="rt-face rt-f'+(i+1)+'" style="--face:'+turn+'">'+pips.map(n=>
      '<i style="grid-area:'+Math.ceil(n/3)+' / '+((n-1)%3+1)+'"></i>').join('')+'</span>';
}).join('');
function dice(s, viewer) {
  const {seat,target,index,result} = s.checks.dice;
  const owner = s.players.find(p=>p.seat===seat);
  const mine = seat===viewer?.seat;
  const [x,y] = faces[(result || 1)-1];
  const recipient = target===seat ? '自用' : target===viewer?.seat ? '给你' : '给 '+num(target)+' 号';
  const roller='<b>'+num(seat)+' 号</b> <strong>'+esc(owner?.name)+'</strong>';
  return '<div class="rt-dice" data-rt-die="'+(result || 1)+'" style="--rx:'+(-x)+'deg;--ry:'+(-y)+'deg">'+
    '<div class="rt-bottle"><span>'+(viewer?'':'果汁 · ')+'第 '+Number(index)+' 瓶</span><span>'+recipient+'</span></div>'+
    (result?'<div class="rt-roller">'+roller+'</div>':'')+
    '<div class="rt-stage" aria-hidden="true"><div class="rt-orbit"></div><div class="rt-shadow"></div>'+
      '<div class="rt-pose"><div class="rt-cube">'+cube+(!result ? '<span class="rt-unknown">?</span>' : '')+'</div></div>'+
      (!result ? gesture : '')+'</div>'+
    (result ? '<div class="rt-result" role="status" data-face="'+result+'"><b>'+result+' 点</b><strong>'+juiceEffects[result-1]+'</strong>'+
      (result===6 ? '<span>上限 10 血</span>' : '')+'</div>'+(viewer&&!s.autoAdvance?'<div class="rt-hint">等待房主继续</div>':'') :
      owner?.bot ? '<div class="rt-roller">'+roller+'<span>'+(s.remaining===null?'自动投骰中':'继续后自动投骰')+'</span></div>' :
      mine ? btn('roll','投骰','primary jumbo') :
        '<div class="rt-roller"><span>等待</span>'+roller+'<span>投骰</span></div>')+
    '</div>';
}

export function ritual(s,phone=false) {
  if (s?.phase!=='rations') draft = null;
  if (!s?.checks?.interactive) return '';
  const viewer = phone && s.me && s.me!=='host' ? s.players.find(p=>p.id===s.me) : null;
  let body;
  if (s.phase==='rations' && s.checks.rations) body = rations(s,viewer);
  else if (s.phase==='dice' && s.checks.dice) body = dice(s,viewer);
  else return '';
  return '<section class="rt-scene '+(phone ? 'rt-phone' : 'rt-wide')+'">'+body+'</section>';
}

const rollKey = s=>JSON.stringify([s.code,s.round,s.checks.dice.id]);
const seen = new Set();
let active;
export function showRoll(s,old) {
  const die = s?.phase==='dice' && s.checks?.dice;
  if (s?.phase!=='rations') draft = null;
  if (!die?.result) { active = null; return; }
  const key = rollKey(s);
  const previous = old?.phase==='dice' && old.checks?.dice;
  if (!previous || rollKey(old)!==key) active = null;
  else if (previous.result===null && !seen.has(key)) active = {key, start:performance.now()};
  seen.add(key);
  if (seen.size>64) seen.delete(seen.values().next().value);
  if (active?.key!==key) return;
  const elapsed = performance.now()-active.start;
  if (elapsed>=1450) { active=null; return; }
  // Another paint may replace the entire DOM while the die is in the air.
  for (const scene of document.querySelectorAll('[data-rt-die]')) {
    if (scene.classList.contains('rt-rolling')) continue;
    scene.style.setProperty('--rt-delay', -elapsed+'ms');
    scene.classList.add('rt-rolling');
  }
}
