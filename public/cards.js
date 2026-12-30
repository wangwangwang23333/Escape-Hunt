import {esc,icon} from './shared.js';
import {name as roomName} from './routes.mjs';

// Each back is identical. Only an ordinal is shown before the server deals.
function back(index) {
  return '<span class="fd-back" aria-hidden="true"><b class="fd-serial">'+String(index+1).padStart(2,'0')+'</b></span>';
}

// The four rows in supplies.png, in atlas order. Only public artwork is
// preloaded. An unturned back never contains the associated item or offset.
const art=new Map([
  ['水','supply','消耗品'],['粮食','supply','消耗品'],['药片','supply','消耗品'],['肾上腺素','supply','消耗品'],
  ['果汁','supply','消耗品'],['金条','treasure','结算物'],['刀','weapon','武器'],['手枪','weapon','武器'],
  ['霰弹枪','weapon','武器'],['绳索','gear','装备'],['防毒面具','gear','装备'],['火箭筒','weapon','武器'],
  ['次元口袋','gear','装备'],['循环回收装置','gear','装备'],['垃圾','waste','杂物'],['背包','gear','背包']
].map(([item,tone,category],i)=>[item,{tone,category,i}]));
art.set('酒',art.get('果汁'));

export const lastRound=s=>Boolean(s?.round&&s.round===s.rounds);
export const juiceEffects=['丢弃所有道具','无事发生','武力永久 +1','速度永久 +1','负重永久 +1','生命 +2'];
export const juiceMethod=faces=>faces?faces.map(n=>juiceEffects[n-1]).join(' / '):'普通投骰';


const where = id => esc([id,roomName(id)].filter(Boolean).join(' · '));
const hidden = s => !s?.sheet || s.me===null || s.me==='host' || s.me==='screen';
const clamp = n => Math.max(0,Math.min(8,Math.trunc(Number(n))||0));

const supplies = new Map([
  ['水', ['水粮结算','第 2 轮起交 1 张，缺水扣 1 生命']],
  ['粮食', ['水粮结算','第 2 轮起交 1 张，缺粮扣 1 生命']],
  ['药片', ['道具结算','每张回复 2 生命，上限 10']],
  ['肾上腺素', ['道具结算','下轮速度 10，生命最低为 1']],
  ['果汁', ['道具结算','为自己投骰，1 点丢弃所有道具']],
  ['酒', ['道具结算','为自己投骰，1 点丢弃所有道具']],
  ['金条', ['行动或终局','从库存额外选 1 张非金条牌，金库、垃圾场禁用。末轮存活每根回 1 血，上限 10']],
  ['刀', ['','战斗力 +2']],
  ['手枪', ['','战斗力 +2，战力最高时压制无枪者（并列最高免伤）']],
  ['霰弹枪', ['','战斗力 +4，战力最高时压制无枪者（并列最高免伤）']],
  ['火箭筒', ['行动','第 4 步目标房内每名存活者扣 4 生命']],
  ['绳索', ['','上下相接的房间可直接跨层，每层 1 步']],
  ['防毒面具', ['','免疫毒气伤害']],
  ['次元口袋', ['','背包容量无限']],
  ['循环回收装置', ['移动后','每轮可随机取回 1 张已消耗的牌']],
  ['垃圾', ['','仅占 1 点负重']]
]);

const exemptItem=(job,item)=>(job==='雇佣兵'&&['刀','手枪','霰弹枪'].includes(item))||(job==='饮品师'&&item==='果汁');
// Loose cards must fit immediately. Airdrop packages allow discarding afterwards.
export function fitsGround(x,item){
  return item==='次元口袋'||x.bag.includes('次元口袋')||exemptItem(x.job,item)||x.weight<x.load;
}

function supply(item,state) {
  const x=state?.sheet||{};
  const job=x.job;
  const {tone:group,category,i}=art.get(item)||art.get('背包');
  let [when,effect]=supplies.get(item)||['',''];
  if (item==='肾上腺素' && lastRound(state)) effect='末轮使用无效';
  if (job==='饮品师' && item==='果汁') effect='每人每轮限 1 瓶，可投骰或选 3 种效果随机抽 1 种';
  if (job==='雇佣兵' && item==='刀') effect='战斗力 +2，按枪处理';
  if (item==='绳索') {
    if (x.shadow) effect='暗影可直接跨层，无需绳索';
    else if (x.forced) { when='本轮停用'; effect='催眠指定路线只能走普通通路'; }
  }
  if (item==='次元口袋' && x.bag?.includes(item)) effect='容量无限，失去后须丢弃超过负重的道具';
  const exempt=exemptItem(job,item);
  const tone=item==='水'||item==='粮食'?'ration':group;
  const illustration='<span class="fd-still" style="--art-x:'+(i%4*100/3)+'%;--art-y:'+(Math.floor(i/4)*100/3)+'%" aria-hidden="true"></span>';
  return {tone,category,illustration,when,effect,exempt};
}

export function thumbnail(item) {
  const gear=gearTiles.get(item);
  if(gear)return '<span class="fd-thumb fd-gear" aria-hidden="true"><span class="fd-still fd-gear-art" style="--art-x:'+gear[0]+'%;--art-y:'+gear[1]+'%"></span></span>';
  const {tone,illustration}=supply(item);
  return '<span class="fd-thumb fd-'+tone+'" aria-hidden="true">'+illustration+'</span>';
}

const gearTiles=new Map([['飞钩',[0,0]],['烟雾弹',[100,0]],['罐头',[0,100]],['吸血哨',[100,100]]]);

export function itemChoice(name,value,item,checked){
  return '<label><input type="radio" name="'+esc(name)+'" required value="'+esc(value)+'"'+
    (checked?' checked':'')+'><span>'+thumbnail(item)+'<b>'+esc(item)+'</b>'+icon('check')+'</span></label>';
}

export function inventoryRow(item,quantity,state,actions='',reserve='',planned='',status='') {
  const {when,effect,exempt}=supply(item,state);
  return '<article class="item-card fd-item">'+thumbnail(item)+
    '<div class="fd-copy"><div class="fd-title"><h3>'+esc(item)+(quantity>1?' <b>× '+quantity+'</b>':'')+'</h3>'+
    (when?'<span>'+when+'</span>':'')+'</div><div class="fd-desc">'+effect+(exempt?' · 免负重':'')+'</div>'+
    (status?'<div class="fd-status">'+esc(status)+'</div>':'')+
    (reserve?'<div class="fd-reserved">'+icon('lock')+esc(reserve)+'</div>':'')+
    (planned?'<div class="fd-planned">'+icon('check')+esc(planned)+'</div>':'')+'</div>'+
    (actions?'<div class="actions">'+actions+'</div>':'')+'</article>';
}

export function inventoryHeader(x) {
  if(x.shadow)return '';
  const infinite=x.bag.includes('次元口袋');
  const portion=Math.min(100,100*x.weight/Math.max(1,x.load));
  const meter=infinite?'':'<div class="fd-meter" aria-hidden="true"><i style="width:'+portion+'%"></i></div>';
  return '<div class="fd-pack'+(x.over?' fd-over':'')+'">'+thumbnail('背包')+
    '<strong>负重 '+x.weight+' / '+(infinite?'∞':x.load)+'</strong>'+meter+
    (x.over?'<b>超重 '+(x.weight-x.load)+' 点</b>':'')+'</div>';
}

// Only the server knows the pile size. Never infer it from the capped hand.
export function pileLabel(s) {
  const n=s.sheet?.loot?.remaining;
  return !hidden(s)&&Number.isInteger(n)&&n>=0?'库存 '+n+' 张':'';
}

export function deck(s) {
  if (hidden(s)) return '';
  const {location,loot} = s.sheet;
  const count = clamp(loot?.deckSize);
  const max = Math.min(count,clamp(loot?.limit));
  if (!max || loot?.canDraw===false) return '';
  const stock=pileLabel(s);
  const labels = Array.from({length:count},(_,i)=>
    '<label class="fd-pick"><input type="checkbox" name="indices" value="'+i+'" aria-label="第 '+(i+1)+' 张牌">'+
    back(i)+'<span class="fd-check" aria-hidden="true"></span></label>').join('');
  return '<form id="take" data-sheet class="fd-deal" data-fd-max="'+max+'">'+
    '<div class="fd-heading"><strong>'+where(location)+'</strong><output aria-live="polite">已选 0 / '+max+'</output></div>'+
    (stock?'<b class="fd-caption">'+stock+'</b>':'')+
    '<div class="fd-hand" style="--fd-cols:'+(count===5||count===6?3:Math.min(count,4))+'">'+labels+'</div>'+
    '<div class="fd-action"><button type="button" data-fd-clear disabled>清空</button>'+
    '<button type="submit" class="primary" disabled>确认抽取</button></div></form>';
}

function resultCard(item,index,n) {
  const {tone,category,illustration}=supply(item);
  return '<div class="fd-result" role="listitem" style="--fd-wait:'+(n*135+75)+'ms">'+
    '<div class="fd-turn">'+back(index)+'<div class="fd-front fd-'+tone+'">'+
    '<div class="fd-category"><b>'+String(index+1).padStart(2,'0')+'</b><span>'+category+'</span></div>'+
    '<div class="fd-object">'+illustration+'</div>'+
    '<strong class="fd-name">'+esc(item)+'</strong></div></div></div>';
}
export function reveal(s) {
  if (hidden(s)) return '';
  const draw=s.sheet.lastDraw;
  if (!Array.isArray(draw?.cards) || !draw.cards.length) return '';
  const {cards,indices,round,location}=draw;
  const hand=cards.map((item,n)=>{
    const index=indices?.[n];
    return resultCard(item,Number.isInteger(index)&&index>=0&&index<8?index:n,n);
  }).join('');
  const counts = new Map();
  for (const item of cards) counts.set(item,(counts.get(item)||0)+1);
  const summary=[...counts].map(([item,n])=>{
    const {effect,exempt}=supply(item,s);
    return '<div class="fd-effect"><b>'+esc(item)+(n>1?' × '+n:'')+'</b><span>'+effect+(exempt?' · 免负重':'')+'</span></div>';
  }).join('');
  const stock=location===s.sheet.location&&round===s.round?pileLabel(s):'';
  const choose=s.sheet.loot?.choose?.length;
  const note=choose?'非垃圾道具最多保留 2 张':s.sheet.over?'背包超重':'';
  return '<section class="fd-reveal" style="--fd-cols:'+(cards.length===4||cards.length===2?2:3)+';--fd-end:'+(cards.length*135+255)+'ms">'+
    '<div class="fd-heading"><strong>'+where(location)+'</strong><span>'+(stock||'第 '+esc(round)+' 轮')+'</span></div>'+
    '<div class="fd-results" role="list" aria-label="抽取结果">'+hand+'</div>'+
    '<div class="fd-summary">'+summary+(note?'<div class="fd-pending">'+note+'</div>':'')+'</div>'+
    '<button type="button" data-act="collect" class="primary">'+(choose?'挑选道具':s.sheet.over?'整理背包':'收下')+'</button></section>';
}

function update(form,changed) {
  const inputs=[...form.querySelectorAll('input[name="indices"]')];
  const limit=Number(form.dataset.fdMax);
  if (!changed) for (const input of inputs) input.checked=false;
  let count=inputs.filter(input=>input.checked).length;
  if (count>limit && changed?.checked) {
    changed.checked=false;
    count--;
  }
  for (const input of inputs) input.disabled=!input.checked && count>=limit;
  form.querySelector('output').textContent='已选 '+count+' / '+limit;
  form.querySelector('[data-fd-clear]').disabled=!count;
  const submit=form.querySelector('[type="submit"]');
  submit.disabled=!count || count>limit;
}

let attached=false;
export function initCards() {
  if (attached || typeof document==='undefined') return;
  attached=true;
  document.addEventListener('change',event=>{
    const input=event.target;
    if (input.matches?.('#take.fd-deal[data-sheet] input[type="checkbox"][name="indices"]')) {
      update(input.form,input);
    } else if(input.matches?.('#keep .fd-keep input[name="items"]')) {
      const choices=[...input.form.querySelectorAll('[name="items"]')];
      if(choices.filter(c=>c.checked).length>2) input.checked=false;
      const selected=choices.filter(c=>c.checked).length;
      for(const option of choices) option.disabled=selected===2&&!option.checked;
      input.form.querySelector('output').textContent='已选 '+selected+' / 2';
    }
  });
  document.addEventListener('click',event=>{
    const clear=event.target.closest?.('#take.fd-deal[data-sheet] [data-fd-clear]');
    if (clear && !clear.disabled) update(clear.form);
  });
}
