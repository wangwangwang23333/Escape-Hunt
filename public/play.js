import {skills,skillCard,jobButton,jobTarget} from './skill-card.js';
import {roomLine} from './recap-map.js';
import {personalRecords} from './personal-records.js';
import {hpGrid} from './settlement.js';
import {$,btn,esc,icon,num,floors,who,tag,done,publicJobTag,rankRule} from './shared.js';
import {forecastsLeft} from './role-limits.js';
import {ids,spawn,name,distance} from './routes.mjs';
import {moveForm,startMap} from './atlas.js';
import {deck,pileLabel,inventoryHeader,inventoryRow,thumbnail,fitsGround,juiceEffects,juiceMethod,lastRound} from './cards.js';
import {avatar,isShadow} from './avatars.js';
import {highlightsHTML} from './highlights.js';
import {tradePanel,offerChoice} from './trade.js';
import {indexRooms,roomFacts} from './room-info.js';
import {genePanel} from './gene-panel.js';
import {readManual,handbook,searchBook} from './handbook.js';
let manual=[],guideRows=new Map();
export function setManual(text){
 manual=readManual(text);
 indexRooms(manual);
 guideRows=new Map();
 // Names recur in the movement and damage tables. Use only the source of
 // each definition so e.g. 绳索, 刀, 药片 never resolve to the wrong column.
 for(const sec of manual.flatMap(ch=>ch.sections)){
  if(!['3.2','14.1','15.1'].includes(sec.key))continue;
  for(const b of sec.body)for(const row of b.rows||[])guideRows.set(row[0],{key:sec.key,cells:['',...row]});
 }
}
export async function loadBook(){setManual(await (await fetch('/manual.txt')).text())}
export function row(k){return guideRows.get(k==='果汁'?'酒':k)?.cells||[]}
export function knownJob(key){return guideRows.get(key)?.key==='3.2'}
// Public cards contain rule text and per-game limits only, never seat state.
export function publicSkill(s,job){
 if(s.phase==='lobby'||!s.publicJobs?.includes(job)||!knownJob(job)||!Object.hasOwn(skills,job))return '';
 return skillCard(job,row(job)[2],{opening:true});
}
const attrs={power:'武力',speed:'速度',load:'负重'};
const short=(act,text,id='',cls='secondary')=>btn(act,text,cls,'','data-id="'+esc(id)+'"');
const options=(list,label=x=>x,def)=>list.map(v=>'<option value="'+esc(v)+'" '+(def===v?'selected':'')+'>'+esc(label(v))+'</option>').join('');
function select(key,labelText,choices,desc,def){
 return '<label>'+labelText+'<select name="'+key+'" required>'+options(choices,desc,def)+'</select></label>';
}
const roomText=id=>[id,name(id)].filter(Boolean).join(' ');
const f=(op,inside,text)=>'<form id="'+op+'" data-sheet>'+inside+'<button class="primary">'+text+'</button></form>';
const hidden=(k,v)=>'<input type="hidden" name="'+k+'" value="'+esc(v)+'">';
const warn=t=>'<p class="caution">'+esc(t)+'</p>';
const callout=t=>'<p class="callout">'+esc(t)+'</p>';
const hint=t=>'<p class="small">'+esc(t)+'</p>';
const unique=a=>[...new Set(a)];
const count=(a,item)=>a.filter(x=>x===item).length;
const itemSummary=items=>unique(items).map(item=>item+(count(items,item)>1?' × '+count(items,item):'')).join('、');
const can=s=>s.phase==='turn'&&s.current===s.sheet.seat&&!done(s);
// The extra window only changes gifts. All other abilities stay turn-bound.
const canGift=s=>s.phase==='turn'&&s.sheet.job==='慈善家'&&!s.sheet.shadow&&
 (can(s)||(!s.demo&&s.finished.length===s.order?.length));
const makeup=s=>s.phase==='talk'&&!s.initiative?.pending&&!s.checks.openingPending&&!s.sheet.shadow?s.sheet.makeup:null;
function targets(s,except=true,excluded=[]){return (s.sheet.eligible||[]).filter(n=>(!except||n!==s.sheet.seat)&&!excluded.includes(n))}
const chooseTarget=(s,values,label='目标玩家')=>select('to',label,values,n=>num(n)+' 号 · '+(s.sheet.seat===n?'我':s.players.find(p=>p.seat===n).name));
function forecasts(s,seats){
 const max=forecastsLeft(s.sheet);
 return '<div class="checks pa-forecasts" role="group" aria-label="预告目标，最多选 '+max+' 人">'+seats.map(n=>{
  const player=s.players.find(p=>p.seat===n);
  const hp=esc(player.score)+' 血'+(s.checks.adrenaline?.active?.includes(n)?' · 保底':'');
  const label='<b>'+num(n)+' '+esc(player.name)+'</b><bdi>'+hp+'</bdi>';
  return jobTarget(s,player,'<label><input name="targets" type="checkbox" value="'+n+'">'+avatar(n,false,player?.avatar)+
    '<span>'+label+'</span></label>');
 }).join('')+'</div>';
}
const purposes={power:'战斗力',speed:'移动步数',load:'背包容量'};
function pointGrid(values,total,extra=false){
 const heading=extra?'奖励基因':'分配基因';
 const full=values.reduce((a,b)=>a+b,0)>=total;
 return '<div class="gene-set" data-total="'+total+'">'+
  '<div class="pa-gene-head"><b>'+heading+' · '+total+' 点</b><span class="gene-left" role="status">先减再加</span></div>'+
  Object.keys(attrs).map((k,i)=>{
   const min=k==='speed'&&!extra?1:0;
   const max=total-Number(!extra&&k!=='speed');
   const step=(action,sign,title,locked)=>btn(action,'','secondary',sign,
      'data-id="'+k+'" aria-label="'+title+attrs[k]+'"'+(locked?' disabled':''));
   return '<div class="gene-line"><span><b>'+attrs[k]+'</b><small>'+(min?'步数 ≥ 1':purposes[k])+'</small></span>'+
    step('minusGene','minus','减少',values[i]<=min)+
    '<input name="'+k+'" aria-label="'+attrs[k]+'" type="number" inputmode="numeric" min="'+min+'" max="'+max+'" required value="'+values[i]+'">'+
    step('plusGene','plus','增加',full||values[i]>=max)+'</div>';
  }).join('')+'</div>';
}
function sum(s){return s.power+s.speed+s.load}
function loadWarning(x,bonus=0){
 if(!x.weight||x.bag.includes('次元口袋'))return '';
 const min=Math.max(0,x.weight-bonus);
 return '<p class="pa-load-warning" role="status" data-min-load="'+min+'" hidden></p>';
}
function build(s,extra,from){
 const x=s.sheet,b=x.ready&&x.job==='驯兽师'?1:0;
 if(extra)return f('bonus',pointGrid([x.points,0,0],x.points,true)+hint('分配结果将公开。'),'确认分配');
 const id=spawn.includes(from)?from:x.location||spawn[0];
 return f('build','<details class="birth-map"><summary>'+icon('map')+'出生房间<span>查看地图</span>'+icon('down')+'</summary>'+startMap(s,id,true)+'</details>'+hidden('location',id)+
 '<div class="birth-choices">'+spawn.map(n=>'<button type="button" data-birth="'+n+'" aria-pressed="'+(n===id)+'">'+n+'</button>').join('')+'</div>'+
 '<p class="spawn-info" aria-live="polite"></p>'+
 pointGrid([x.power-b,x.speed,x.load-b],10)+(x.job==='驯兽师'?hint('驯兽师额外获得武力 +1、负重 +1。'):'')+
 loadWarning(x,x.job==='驯兽师'?1:0),
 '确认出生 · '+id);
}
export function tally(){
 const box=$('.gene-set');if(!box)return;
 const form=box.closest('form'),inputs=[...box.querySelectorAll('input')];
 const total=Number(box.dataset.total),left=total-inputs.reduce((v,el)=>v+Number(el.value),0);
 for(const el of inputs){
   el.previousElementSibling.disabled=el.value!==''&&Number(el.value)<=Number(el.min);
   el.nextElementSibling.disabled=left<=0||Number(el.value)>=Number(el.max);
 }
 const status=box.querySelector('.gene-left'),submit=form.querySelector('.primary');
 const bad=inputs.find(el=>!el.validity.valid);
 const problem=bad?(bad.name==='speed'&&bad.validity.rangeUnderflow?'速度至少 1 点':attrs[bad.name]+'填 '+bad.min+'～'+bad.max+' 的整数'):
   left<0?'超出 '+(-left)+' 点':left>0?'剩余 '+left+' 点':'';
 status.textContent=problem||'先减再加';
 status.classList.toggle('pa-error',!!bad||left<0);
 submit.disabled=!!problem;
 if(form.id==='build')submit.textContent='确认出生 · '+form.elements.location.value;
 const warning=form.querySelector('[data-min-load]');
 if(warning){
   const over=Number(warning.dataset.minLoad)-Number(form.elements.load.value);
   warning.hidden=!form.elements.load.validity.valid||over<=0;
   warning.textContent=warning.hidden?'':'确认后超重 '+over+' 点，需整理背包。';
 }
}
function effectForm(s,mode=''){
 const x=s.sheet,body=hidden('mode',mode),id=mode||x.location;
 if(id==='B101'&&!x.gas.length)return x.plan.bonusVotes?hint('已加票，暂无毒气房间。'):
  f(mode?'skill':'effect',body+hidden('room','votes'),(mode?'远程加票':'加票')+' · 基础票变为 10 票');
 return f(mode?'skill':'effect',body+(id==='B101'?select('room','控制室 · 选一项',[...(x.plan.bonusVotes?[]:['votes']),...x.gas],a=>a==='votes'?'本轮基础票变为 10 票':'秘密解除 '+roomText(a)+' 的毒气')+hint('解毒保密，重复解毒也会消耗次数。'):
 id==='B304'?pointGrid([x.power,x.speed,x.load],sum(x))+loadWarning(x):hint(row('201')[3])),mode?'远程执行 '+name(mode):'使用'+name(id));
}
export function dogNeedsSpace(x){
 return x?.job==='驯兽师'&&!x.bag.includes('次元口袋')&&x.weight>=x.load;
}
export function skillOptions(s){
 const x=s.sheet,j=x.job,p=x.plan,u=x.used||{},info=skills[j]||{};
 const {key,limit}=info;
 if(x.shadow)return {reason:'累计吸满 2 血，当轮结束时复活。'};
 if(!info.action)return {};
 if(j==='意见领袖')return {action:s.order?.length>1&&!s.initiative?.pending&&!s.checks.openingPending&&s.phase==='talk'?'order':''};
 if(key&&p[key]){
  const targets=key==='predict'&&p.forecast?.length?'已预告 '+p.forecast.map(num).join('、')+' 号':'本轮已用';
  return {result:p.skillResults?.[key]||targets};
 }
 if(limit&&u[key]>=limit)return {};
 if(j==='化学家'&&p.chem)return {result:p.skillResults?.chemical||(p.chem==='plus'?'新毒区伤害 +2':p.chem+' 伤害 −2')};
 if(j==='黑客'&&u.block&&u.remote)return {result:'两项技能次数已用完'};
 if(j==='慈善家'){
  if(p.gift||p.passGift||(!canGift(s)&&makeup(s)?.stage!=='available'))return {};
  if(x.loot.choose?.length||x.loot.gold)return {bag:'先选留道具'};
  const people=targets(s,true,x.targeted),stock=unique(x.bag).filter(i=>(x.loot.give?.[i]??count(x.bag,i))>0);
  if(!people.length)return {reason:'暂无赠送目标。'};
  return stock.length?{action:'skill',people,stock}:{reason:x.bag.length?'道具已预留，需取消预选或撤回交易。':'暂无可赠道具。'};
 }
 if(j==='私家侦探'&&x.forced)return {reason:'被催眠，不能改为跟踪。'};
 if(j==='私家侦探'&&p.moved)return {reason:'本轮已移动，无法跟踪。'};
 if(j==='饮品师'){
  if(!available(x,'果汁'))return {reason:'没有果汁。'};
  if(s.phase==='items'&&s.checks.items?.required.includes(x.seat))return {action:'stageDrinks'};
  if(s.phase==='items')return {reason:'行动页 → 道具确认 → 果汁'};
 }
 if(!can(s))return {};
 if(x.loot.choose?.length||x.loot.gold)return {bag:'先选留道具'};
 if(j==='饮品师'){
  if(!p.moved)return {reason:'确认移动后可安排果汁。'};
  if(x.over)return {bag:'先整理背包'};
  return {action:'juice'};
 }
 if(j==='私家侦探'){
  const people=s.players.map(a=>a.seat).filter(n=>n!==x.seat&&!x.targeted?.includes(n));
  return people.length?{action:'skill',people}:{reason:'已跟踪过所有其他玩家。'};
 }
 if(j==='催眠师'){
  const people=targets(s,false,x.targeted).filter(n=>!s.finished.includes(n)&&!(n===x.seat&&(p.moved||x.hypnotized)));
  return people.length?{action:'skill',people}:{reason:'暂无可催眠目标。'};
 }
 if(j==='预言家'){
  const people=targets(s);
  return people.length?{action:'skill',people}:{reason:'暂无预告目标。'};
 }
 if(j==='驯兽师'){
  if(x.over)return {bag:'先整理背包'};
  const nearby=ids.filter(id=>id!==x.location&&distance(x.location,id)<=5&&['202','101','B107','B206','B301','B501','B503','B505','B601','B701'].includes(id))
   .sort((a,b)=>distance(x.location,a)-distance(x.location,b));
  return nearby.length?{action:'skill',nearby}:{reason:'5 步内没有其他物资房。'};
 }
 return {action:'skill'};
}

function skill(s,mode){
 const x=s.sheet,j=x.job,p=x.plan,u=x.used||{};
 const {action,result,reason,bag,people,stock,nearby}=skillOptions(s);
 let h=skillCard(j,row(j)[2]||'暂无技能说明。',x);
 const request=makeup(s);
 if(j==='慈善家'&&request?.stage==='sent')return h+makeupPending(request);
 const extra=j==='慈善家'&&request?.stage==='available';
 if(extra)h='<section class="role-skill"><div class="role-when">'+icon('skill')+
   '<strong>慈善家 · 补送</strong><span>整局限一次</span></div>'+
   '<div class="role-effect">不占本轮赠送。对方选 1 点基因，房主确认后立即交付。</div>'+
   '<details class="role-rules"><summary>完整技能'+icon('down')+'</summary><p>'+esc(row(j)[2])+'</p></details></section>';
 if(reason)return h+hint(reason);
 if(bag)return h+short('bag',bag);
 if(leader(x))return h+tag('本轮毒气票 · '+p.weight+' 票')+(action?short('order','决定本轮顺位','','primary'):'');
 if(j==='慈善家'&&s.phase==='turn'&&p.gift)return h+giftHint(s);
 if(j==='黑客')for(const k of ['block','remote']){
   if(u[k])h+=callout(p.skillResults?.[k]||(k==='block'?'关闭房间':'远程执行')+' · 已用');
 }
 if(result)return h+(j==='黑客'?'':callout(result));
 if(!action)return h;
 if(j==='驯兽师'){
  if(dogNeedsSpace(x))h+=warn('负重已满（'+x.weight+'/'+x.load+'）')+short('bag','整理背包');
  return h+f('skill',select('room','猎犬目的地',nearby,id=>roomText(id)+' · '+distance(x.location,id)+' 步'),'派出猎犬');
 }
 if(j==='催眠师')return h+f('skill',chooseTarget(s,people,'催眠目标')+select('room','指定终点',ids,roomText),'尝试催眠');
 if(j==='私家侦探')return h+f('skill',chooseTarget(s,people,'跟踪目标'),'放弃移动并跟踪');
 if(j==='预言家')return h+f('skill',forecasts(s,people),'提交死亡预告');
 if(j==='化学家'&&!x.gas.length)return h+f('skill',hidden('room','plus'),'新毒区伤害 +2');
 if(j==='化学家')return h+f('skill',select('room','毒气调节',['plus',...x.gas],a=>a==='plus'?'新增毒气楼层伤害 +2':roomText(a)+' 伤害 −2'),'确认调节');
 if(j==='慈善家')return h+f(extra?'makeupGift':'skill',chooseTarget(s,people,'受赠玩家')+
   select('item',extra?'补送 1 张':'赠送 1 张',stock,item=>item+' · 可赠 '+(x.loot.give?.[item]??count(x.bag,item))+' 张',mode),
   extra?'申请补送':'安排赠送');
 if(j==='黑客'){
  const stations=['201','B101','B304'];
  if(mode&&stations.includes(mode)&&!u.remote)return h+short('skill','‹ 返回技能','','text skill-back')+effectForm(s,mode);
  return h+(u.block?'':f('skill',hidden('mode','block')+select('room','关闭房间功能',ids.filter(name),roomText),'秘密关闭'))+
    (u.remote?'':'<h3 class="pa-remote-title">远程执行 · 三选一</h3><div class="pa-remote">'+stations.map(id=>short('skill',name(id),id)).join('')+'</div>');
 }
 if(j==='饮品师'){
  const total=available(x,'果汁'),arranged=p.juice?.length||0;
  const label=action==='stageDrinks'?'安排结算果汁':arranged?'查看安排 · '+arranged+' / '+total+' 瓶':'安排果汁 · '+total+' 瓶';
  return h+short(action,label,'','primary');
 }
 return h;
}
function makeupPending(g){
 return callout('补送 '+num(g.to)+' 号 · '+g.item+' · '+(g.stat?attrs[g.stat]+' +1，待房主确认':'等对方选基因'))+
  short('cancelMakeup','撤回补送');
}
function giftHint(s){
 const x=s.sheet,g=x.plan.gift;
 const left=count(x.bag,g.item)-1;
 return callout('待赠 '+num(g.to)+' 号 · '+g.item+' × 1'+(left>0?'（余 '+left+' 张）':'')+' · '+(g.stat?attrs[g.stat]+' +1':'等对方选基因'))+
  (canGift(s)?short('cancelGift','取消本轮赠送'):'');
}
function giftStat(x,g,extra){
 if(!g)return hint('这份赠礼已处理或撤回。');
 const choices=Object.keys(attrs).filter(a=>x[a]>(a==='speed'?1:0));
 return hint(extra?num(g.from)+' 号补送 '+g.item+'。选 1 点基因，房主确认后公开转移。':'收到 '+g.item+' 后须转移一点基因，结果将公开。')+
   f(extra?'makeupStat':'donate',select('stat','转移属性',choices,a=>attrs[a],g.stat),extra?'确认转移':'确认选择');
}
// A reserved copy is still carried, but cannot be discarded or spent.
const available=(x,item)=>x.loot?.free?.[item]??count(x.bag,item);
const drinkTargets=(s,choices)=>targets(s,false,choices.map(c=>c.to));
export function moreDrinks(s,choices){
 return s.sheet.job==='饮品师'&&choices.length<available(s.sheet,'果汁')&&drinkTargets(s,choices).length>0;
}
function chooseUse(s,item){
 const x=s.sheet,free=available(x,item),n=count(x.plan.use,item);
 const limit=['水','粮食','肾上腺素'].includes(item)?Math.min(1,free):free;
 return inventoryRow(item,count(x.bag,item),s,'',free<count(x.bag,item)?'可用 '+free+' 张':'')+
  f('useItem',hidden('item',item)+select('count',s.checks.itemStage?'预选数量 · 结算时确认':'结算使用数量',
   Array.from({length:limit+1},(_,i)=>i),i=>i?i+' 张':'取消使用',Math.min(limit,n||1)),'确认');
}
// The helipad is the only room with a face-up pile. Use the acting player's
// private options for the shortcut, confirmation and bag, never the map stock.
export function padLoot(s){
 const x=s.sheet,l=x?.loot;
 if(!s.me||s.me==='host'||s.me==='screen'||!l||x.location!=='202'||!can(s)||!x.plan.moved||
    x.shadow||x.over||l.blocked||l.gold||l.choose?.length)return;
 const drops=l.drops||[],ground=l.ground||[];
 if(!drops.length&&!ground.length)return;
 const loose=unique(ground).map(item=>({item,qty:count(ground,item),fits:fitsGround(x,item)}));
 const airTitle=drops.length>1?'空投 '+drops.length+' 选 1':'空投 1 份';
 const groundTitle='遗落物品 '+ground.length+' 件';
 const title=drops.length?(ground.length?'空投 '+drops.length+' 份 · 遗落 '+ground.length+' 件':airTitle):groundTitle;
 const full=loose.length>0&&!loose.some(i=>i.fits);
 const hints=[];
 if(drops.length)hints.push([drops.length>1?airTitle:'空投',drops.map(d=>itemSummary(d.items)).join(' / ')]);
 if(ground.length){
  const preview=loose.slice(0,3).map(({item,qty})=>item+(qty>1?' × '+qty:'')).join('、');
  hints.push([(loose.length>3?groundTitle:'遗落物品')+(full?' · 空间不足':''),preview+(loose.length>3?' 等':'')]);
 }
 return {title,hints,drops,loose,full};
}
function padActions({drops,loose,full}){
 const heading=(title,rule,warning=false)=>'<div class="fd-label">'+title+
   (rule?'<span'+(warning?' class="fd-shortage"':'')+'>'+rule+'</span>':'')+'</div>';
 const row=(act,id,items,label,action,disabled=false)=>btn(act,
   '<span>'+unique(items).map(thumbnail).join('')+'</span><b>'+esc(label)+'</b>'+(action?'<em>'+action+'</em>':''),
   'fd-loot','','data-id="'+esc(id)+'"'+(disabled?' disabled':''));
 let html='';
 if(drops.length){
  html+=heading('空投',drops.length>1?'任选 1 份':'');
  for(const d of drops)html+=row('air',d.round,d.items,'第 '+d.round+' 轮 · '+itemSummary(d.items),'领取');
 }
 if(loose.length){
  html+=heading('遗落物品',full?'空间不足':loose.length>1||loose[0].qty>1?'可逐件拾取':'',full);
  for(const {item,qty,fits} of loose)html+=row('ground',item,[item],item+(qty>1?' × '+qty:''),fits?'拾取':full?'':'空间不足',!fits);
 }
 return html;
}
function lootActions(s,pad) {
 const x=s.sheet,l=x.loot;
 const stock=pileLabel(s);
 const inventory=stock?'<div class="fd-heading"><strong>'+esc(roomText(x.location))+'</strong><span>'+stock+'</span></div>':'';
 if(l.choose?.length)return inventory+f('keep','<div class="fd-label">选留道具<output aria-live="polite">已选 0 / 2</output></div>'+
   '<div class="fd-keep">'+l.choose.map(item=>'<label><input name="items" type="checkbox" value="'+esc(item)+'">'+
     '<span>'+thumbnail(item)+esc(item)+icon('check')+'</span></label>').join('')+'</div>','确认保留');
 if(l.gold){
  const cards=unique(l.gold).map(item=>'<label><input type="radio" name="item" required value="'+esc(item)+'">'+
    '<span>'+thumbnail(item)+'<b>'+esc(item)+'</b><small>× '+count(l.gold,item)+'</small></span></label>').join('');
  const locked=l.goldCount?'<div class="gold-locked">'+thumbnail('金条')+'<b>金条 × '+l.goldCount+'</b><small>不可选</small></div>':'';
  return f('pick','<div class="fd-heading"><strong>额外选 1 张</strong><span>'+(stock||esc(roomText(x.location)))+'</span></div>'+
    '<div class="fd-keep" role="radiogroup" aria-label="金条兑换">'+cards+locked+'</div>','取走道具');
 }
 if(x.over)return inventory;
 let html=l.canDraw?'':inventory;
 if(l.canGold)html+=short('gold',thumbnail('金条')+'用 1 金条额外选 1 张'+icon('next'),'','gold-search');
 if(l.canDraw)html+=l.deckSize?deck(s):f('take',select('count',name(x.location)+' · 每轮抽一次',Array.from({length:l.limit},(_,i)=>l.limit-i),i=>i+' 张'),'随机抽取');
 if(l.blocked)html+=warn('本轮房间功能关闭。');
 if(pad)html+=padActions(pad);
 return html;
}
function bagItem(s,item,active,giveable) {
 const x=s.sheet,l=x.loot,p=x.plan,n=count(p.use,item),free=available(x,item),qty=count(x.bag,item);
 const gift=s.phase==='turn'&&p.gift?.item===item?p.gift:null;
 const request=makeup(s),pending=request?.stage==='sent'&&request.item===item;
 const trade=s.phase==='talk'&&x.trades?.find(t=>t.from===x.seat&&t.item===item);
 const trading=trade?.want?'与 '+num(trade.to)+' 号换'+trade.want:trade?'交易给 '+num(trade.to)+' 号':'';
 const ration=['水','粮食'].includes(item),juice=item==='果汁'&&x.job==='饮品师';
 const reservedDevice=gift&&item==='循环回收装置'&&l.canRecycle;
 const reserved=pending?'待补送 '+num(request.to)+' 号 1 张'+(trade?' · '+trading+' 1 张':''):
   (gift?'待赠 '+num(gift.to)+' 号':trading||'已预留')+' '+(qty-free)+' 张';
 const reserve=free<qty?reserved+' · '+(reservedDevice?'交付前仍可回收':'可用 '+free+' 张'):'';
 let actions='',planned='',status='';
 if(item==='循环回收装置'){
  status=l.recycleReason||(x.shadow?'暗影不能回收。':x.recycled?'本轮已尝试回收。':
    !can(s)?'轮到你时，确认移动后可回收。':!p.moved?'请先确认移动。':
    l.choose||l.gold?'请先完成抽卡选择。':x.over?'请先处理超重。':
    !l.canRecycle?'暂无已消耗的道具。':
    x.weight>=x.load&&!x.bag.includes('次元口袋')?'背包已满，失败也消耗次数。':'');
 }
 if(active&&!x.over&&!l.choose&&!l.gold){
  if(free||n){
   if(['药片','肾上腺素'].includes(item)||(item==='果汁'&&!juice)||(ration&&s.round>=2&&!s.checks.interactive))
    actions+=short('use',n?'已选 '+n+' 张 · 修改':ration?'上交':s.checks.itemStage?'预选使用':'使用',item);
   if(juice)actions+=short('juice',n?'已安排 '+n+' / '+free+' 瓶 · 修改':'安排果汁');
   if(item==='火箭筒')actions+=short('rocket',p.rocket?'目标 '+p.rocket+' · 修改':'选择目标');
  }
  if(item==='循环回收装置'&&l.canRecycle)actions+=short('recycle','随机回收 1 张','','primary');
 }else if(s.phase==='turn'&&n)planned='已预选 '+n+' 张';
 if(giveable?.includes(item))actions+=short('skill',request?'补送':'赠送',item,'secondary gift-item');
 if(gift&&canGift(s))actions+=short('cancelGift','取消赠送','','fd-release');
 if(pending)actions+=short('cancelMakeup','撤回补送','','fd-release');
 if(trade)actions+=btn('reject','撤回交易','fd-release','','data-id="'+trade.from+'" data-trade-id="'+esc(trade.id||'')+'"');
 if(free&&l.canDiscard&&(s.phase==='talk'||can(s)))actions+=short('discard','丢弃',item,'text');
 return inventoryRow(item,qty,s,actions,reserve,planned,status);
}
function bag(s){
 if(!s.sheet||s.me===null||s.me==='host'||s.me==='screen')return '';
 const x=s.sheet,l=x.loot,active=can(s)&&x.plan.moved&&!x.shadow;
 const pad=active&&padLoot(s);
 let html=inventoryHeader(x);
 if(x.over&&!l.canDiscard)html+=warn(s.phase==='turn'?'轮到你时整理':'下轮准备时整理');
 if(active)html+=lootActions(s,pad);
 if(s.phase==='items'&&!x.shadow)html+=hint('回到行动页确认用量。');
 if(s.phase==='rations'&&!x.shadow)html+=hint(s.checks.rations?.required.includes(x.seat)?'在行动页确认水粮。':'本轮免交水粮。');
 const history=x.lastDraw?.round===s.round?short('drawHistory',icon('history')+'本轮翻牌','','fd-history'):'';
 if(history||x.bag.length&&pad)html+='<div class="fd-label">'+(x.bag.length?'随身道具':'')+history+'</div>';
 if(x.bag.length){
  const held=unique(x.bag);
  if(l.canRecycle&&held.includes('循环回收装置'))held.unshift(...held.splice(held.indexOf('循环回收装置'),1));
  const rations=held.some(i=>i==='水'||i==='粮食');
  if(active&&s.round>=2&&rations&&(x.revived||x.location==='B204'&&!l.blocked))html+='<div class="fd-info">本轮免交水粮</div>';
  const giveable=x.job==='慈善家'?skillOptions(s).stock:null;
  html+='<div class="fd-inventory">'+held.map(item=>bagItem(s,item,active,giveable)).join('')+'</div>';
 }else if(!l.canDraw&&!l.drops?.length&&!l.ground?.length&&!l.choose&&!l.gold)html+='<div class="fd-empty">'+(x.shadow?'暗影不能携带道具，可直接跨层。':'暂无道具')+'</div>';
 return '<section class="fd-bag">'+html+'</section>';
}
const leader=x=>x.job==='意见领袖';
function introduction(s){
 const x=s.sheet;
 const effect=row(x.job)[2]||'';
 const info=skills[x.job],excerpt=info?.effect||effect;
 const timing=info?(info.when+(info.limit?' · 每局 '+info.limit+' '+(info.unit||'次'):'')):'技能详情';
 return '<button type="button" class="skill-intro" data-act="skill"><span><b>'+icon('skill')+esc(x.job)+'</b>'+
  '<small>'+esc(timing)+icon('next')+'</small></span><span>'+esc(excerpt)+'</span></button>';
}
function attributes(x,s){
 if(x.shadow)return '<div class="pa-shadow">'+avatar(x.seat,true,s.players.find(p=>p.seat===x.seat)?.avatar)+'<b>暗影</b><span>速度 '+x.speed+'</span><span>累计吸血 '+x.blood+' 点</span></div>';
 const hp=x.boost?'保底 1 血':x.revived?'复活保护':'生命';
 const armed=x.combat?.strength>x.power;
 const fight=armed?'<span class="pa-fight">'+(x.combat.gun?'持枪战力':'战力')+'<b>'+x.combat.strength+'</b></span>':'';
 return '<div class="metrics'+(armed?' armed':'')+'"><span>'+hp+'<b data-hp>'+x.hp+'</b></span><span>武力<b>'+x.power+'</b></span>'+fight+
   '<span>速度<b>'+(x.boost?10:x.speed)+'</b></span><span'+(x.over?' class="pa-over"':'')+'>负重<b>'+x.weight+'/'+(x.bag.includes('次元口袋')?'∞':x.load)+'</b></span></div>';
}
export function dashboard(s){
 const x=s.sheet;if(!x)return '';
 const p=x.plan,l=x.loot,canAct=can(s),talk=s.phase==='talk',active=canAct&&p.moved;
 const metrics=attributes(x,s);
 const picking=!!(l.choose?.length||l.gold),freeToUse=active&&!x.shadow&&!x.over&&!picking;
 const pad=padLoot(s);
 const roomLoot=freeToUse&&(l.canDraw||pad||l.canGold);
 let roomEffect='';
 let body=x.scan?short('scan',icon('list')+'基因库 · 查看全员属性'+icon('next'),'','gp-open'):'';
 const intro=talk&&s.round===1&&!s.checks.opening;
 if(intro)body+=(x.ready?short('build',icon('edit')+x.location+' · 修改出生与加点'):'')+startMap(s,x.location);
 const request=makeup(s);
 if(p.gift&&s.phase==='turn')body+=giftHint(s);
 if(request?.stage==='sent')body+=makeupPending(request);
 if(request?.stage==='receive'&&request.stat)body+=short('makeupStat','补送 · 已选'+attrs[request.stat]+'，待房主确认 · 修改');
 if(canAct&&!p.moved&&!x.over)body+=moveForm(s);
 if(canAct&&x.gift&&!x.gift.stat)body+=short('donate','收到赠礼 · 选择转移基因');
 if(x.gift?.stat&&s.phase==='turn')body+=short('donate','已选转移'+attrs[x.gift.stat]+' · 修改');
 if(x.over&&!l.canDiscard)body+=warn(s.phase==='turn'?'背包超重，轮到你时再整理。':'背包超重，下轮准备时整理。');
 if(freeToUse&&l.canRecycle){
  body+=short('recycle',icon('plus')+'随机回收 1 张','','secondary reclaim');
  if(x.weight>=x.load&&!x.bag.includes('次元口袋'))body+=hint('背包已满，回收失败也消耗次数。');
 }
 if(active&&!x.shadow){
  if(x.loot.blocked)body+=warn('本轮房间功能关闭。');
  else if(['B304','B101'].includes(x.location)){
    const control=x.location==='B101';
    const operation=!control?'重分基因':!x.gas?.length?'加票':p.bonusVotes?'解毒':'加票或解毒';
    if(control&&p.control&&p.control!=='votes')body+=tag(esc(roomText(p.control))+' · 已解毒');
    else if(control&&(p.control==='votes'||p.bonusVotes&&!x.gas?.length))body+=tag('本轮毒气票 · '+p.weight+' 票');
    else if(p.effect)body+=tag(name(x.location)+' · 已用');
    else body+=short('effect',name(x.location)+' · '+operation,'','primary');
  }else if(['B204','B202','202','102'].includes(x.location)){
    roomEffect={B204:s.round===1?'':'免交水粮',B202:'同房存活者恰好 2 人，免战各回 4 血',
      '202':s.round===s.rounds?'免毒':'免毒，下轮可搭直升机','102':'每次经过扣 1 血'}[x.location];
  }
  const stock=pileLabel(s);
  if(roomLoot){
    const label=l.canDraw?'抽卡 · 最多 '+l.limit+' 张':pad?.title||'金条换物';
    const content=stock?'<span class="pile-action">'+label+'<small>'+stock+'</small></span>':label;
    body+=short('bag',icon('list')+content+'<small>背包</small>'+icon('next'),'','room-loot');
  }else if(stock)roomEffect=stock;
  if(freeToUse&&available(x,'火箭筒'))body+=short('rocket',p.rocket?'火箭筒 · '+p.rocket+' · 修改':'火箭筒 · 选择目标');
  if(p.vote)body+=short('vote','毒气票 · '+p.vote+' · 修改');
  if(p.use.length)body+=hint('已预选 · '+itemSummary(p.use));
  const supplies=['药片','肾上腺素','果汁'].filter(item=>available(x,item)>0&&
    !(item==='肾上腺素'&&lastRound(s)));
  if(s.checks.itemStage&&supplies.length&&!p.use.length)body+=hint('结算可用 · '+supplies.join('、'));
  if(s.round>=2&&(x.location!=='B204'||x.loot.blocked)){
   if(x.revived)body+=tag('本轮免毒气和水粮');
   else if(!s.checks.interactive&&['水','粮食'].some(i=>available(x,i)>count(p.use,i)))body+=hint('在背包上交水粮');
  }
 }
 if(active&&!x.shadow&&!l.blocked&&x.location!=='201'){
   const info=roomFacts(x.location);
   const effect=roomEffect?'<span class="room-auto">'+roomEffect+'</span>':'';
   if(row(x.location)[3]&&info)body+='<details class="room-details"><summary>房间说明'+effect+'</summary>'+info+'</details>';
   else body+=effect;
 }
 if(talk&&!s.skipDiscussion&&!s.initiative?.pending&&!s.checks.openingPending&&x.ready&&!x.shadow&&targets(s).length)body+=short('trade',x.trades.length?'交易请求 · '+x.trades.length:'交易道具或顺位卡');
 // One bag entry. The draw, required pick or overload control opens the same pane.
 const bagShortcut=!roomLoot&&!(canAct&&(picking||x.over))&&!(talk&&x.over&&l.canDiscard&&x.ready&&!x.points&&!s.initiative?.pending);
 const actions='<div class="action-grid">'+(bagShortcut?short('bag',icon('list')+'背包'):'')+short('logs',icon('history')+'个人记录')+'</div>';
 // Resource confirmation already shows the player's HP and the selected cards.
 if(['rations','items'].includes(s.phase)&&s.checks?.[s.phase]?.required?.includes(x.seat))
  return '<section class="player-card">'+actions+'</section>';
 // The same eligibility drives both the shortcut and the actual form.
 // Tracking already has a primary alternative next to the movement map.
 const quick=!intro&&x.job!=='私家侦探'&&(canAct||leader(x)&&talk||x.job==='慈善家')?skillOptions(s).action:'';
 const verb=request?.stage==='available'?'补送道具':x.job==='饮品师'&&p.juice?.length?'查看果汁':skills[x.job]?.action;
 const title=quick?short(quick,icon('skill')+'<b>'+esc(x.job)+'</b><span>'+esc(verb)+'</span>'+icon('next'),'','skill-action'):'<h2>'+esc(x.job)+'</h2>';
 const bar='<div class="row role-bar">'+title+short('map',icon('map')+(x.location?roomText(x.location):'查看地图'),'','text')+'</div>';
 return '<section class="player-card'+(intro?' is-opening':'')+'">'+
  (intro?introduction(s)+body+(x.ready?metrics:'')+actions:bar+metrics+body+actions)+'</section>';
}
export function report(lines,personal=null,hpSteps){
 if(!lines?.length)return '';
 return '<ol class="report">'+lines.map((l,i)=>{
  const text=esc(i===0?roomLine(l,personal,hpSteps?.[i]):l),hp=hpGrid(hpSteps?.[i]);
  const body=hp?'<details class="hp-record"><summary>'+text+'</summary>'+hp+'</details>':text;
  return '<li><b>'+num(i+1)+'</b>'+body+'</li>';
 }).join('')+'</ol>';
}
export function ranking(s,phone=false){
 const rows=s.checks.ranks.map(a=>{
  const person=s.players.find(p=>p.seat===a.seat);
  const shadow=isShadow(s,a.seat);
  const job=publicJobTag(s,person,phone?jobButton:null);
  return '<div class="hl-rank" data-rank="'+a.rank+'"><strong>#'+a.rank+'</strong>'+avatar(a.seat,shadow,person?.avatar)+
    '<span class="hl-who"><bdi>'+esc(person?.name)+'</bdi><small>'+num(a.seat)+' 号'+(phone?'':job)+(shadow?' · 暗影':'')+'</small></span>'+
    (phone?job:'')+'<span class="hl-hp">'+a.hp+' 血</span><b>'+a.score+' 分</b></div>';
 }).join('');
 return (phone?'<p class="hl-rule">'+rankRule(s.checks.ranks)+'</p>':'')+
  '<div class="endrows hl-board">'+rows+highlightsHTML(s)+'</div>';
}

export function panes(act,s,id){
 const x=s.sheet;
 switch(act){
 case 'build':case 'bonus':return [act==='build'?'出生地与加点':'基因分配',build(s,act==='bonus',id)];
 case 'bag':return ['背包',bag(s)];
 case 'skill':return ['职业技能',skill(s,id)];
 case 'effect':return [roomText(x.location),effectForm(s)];
 case 'trade':return ['自由交易',tradePanel(s)];
 case 'logs':return ['个人记录',personalRecords(s,id),'records'];
 case 'scan':return ['201 基因库',genePanel(s,id)];
 case 'use':return ['使用'+id,chooseUse(s,id)];
 case 'rocket':return ['火箭筒',f('rocket',select('room','袭击房间',[...(x.plan.rocket?['cancel']:[]),...ids],n=>n==='cancel'?'取消袭击':roomText(n),x.plan.rocket),'锁定目标')];
 case 'vote':return ['毒气投票',hint((x.plan.weight>1?x.plan.weight+' 票投给同一层。':'')+'并列最高的楼层都会放毒。')+'<div class="vote-grid">'+floors.map(a=>s.checks.hazards.includes(a)?'<span>'+a+' · 有毒</span>':short('cast',a,a,x.plan.vote===a?'primary':'secondary')).join('')+'</div>'];
 case 'donate':return ['慈善家赠礼',giftStat(x,x.gift,false)];
 case 'makeupStat':return ['慈善家补送',giftStat(x,makeup(s)?.stage==='receive'?x.makeup:null,true)];
 case 'juice':{
  const a=x.plan.juice,total=available(x,'果汁'),choices=drinkTargets(s,a);
  const next=a.length+1,more=next<=total&&choices.length>0;
  const recipient=n=>num(n)+' 号'+(n===x.seat?'（我）':'');
  const rows=a.map((v,i)=>'<li><b>第 '+(i+1)+' 瓶 · '+recipient(v.to)+'</b><span>'+
   juiceMethod(v.faces)+'</span></li>').join('');
  const details='<ol class="pa-bottles">'+rows+'</ol>';
  const selected=a.length?'<div class="pa-bottle-head"><b>已安排 '+a.length+' / '+total+' 瓶</b>'+short('close','完成','','secondary pa-finish')+'</div>'+
    (a.length<=2?details:'<details class="pa-bottle-list"><summary>查看逐瓶安排</summary>'+details+'</details>'):'';
  const mode='<div class="juice-mode" role="radiogroup" aria-label="果汁使用方式">'+
    '<label><input type="radio" name="method" value="die" checked>普通投骰</label>'+
    '<label><input type="radio" name="method" value="skill">选 3 张，抽 1 张</label></div>';
  const cards='<div class="juice-subset" hidden><div class="juice-cards">'+juiceEffects.map((label,i)=>
    '<label><input type="checkbox" name="faces" value="'+(i+1)+'"><b aria-hidden="true">'+String.fromCharCode(0x2680+i)+'</b><span>'+label+'</span></label>').join('')+
    '</div><small class="juice-count" role="status">已选 0 / 3</small></div>';
  const label=total>1?'第 '+next+' 瓶给谁 · 每人限 1 瓶':'给谁喝';
  const choice=more?f('juice',chooseTarget(s,choices,label)+mode+cards,
    a.length?'追加第 '+next+' 瓶':total>1?'安排第 1 瓶':'安排这一瓶'):next<=total?hint('本轮每人限 1 瓶，剩余果汁留在背包。'):'';
  return ['安排果汁',selected+choice+(a.length?short('clearJuice','撤销全部果汁安排','','text pa-revoke'):'')];
 }

 }
}
export function sheetData(form,fd){
 const d=Object.fromEntries(fd);
 for(const k of ['power','speed','load','to','count'])if(k in d)d[k]=Number(d[k]);
 if(form.id==='offer')return {op:'offer',to:d.to,...offerChoice(d.item)};
 if(form.id==='move'){
  if(!fd.has('path')||form.querySelector('[type="submit"]')?.disabled)throw Error('请重新选择可达房间');
  d.path=d.path.split(',').filter(Boolean);
 }
 if(form.id==='take'&&form.querySelector('[name=indices]')){
  d.indices=fd.getAll('indices').map(Number);d.count=d.indices.length;
  if(!d.count)throw Error('请先点选牌背。');
 }
 if(form.id==='keep')d.items=fd.getAll('items');
 if(form.id==='skill')d.targets=fd.getAll('targets').map(Number);
 if(form.id==='juice'){
  d.faces=d.method==='die'?null:fd.getAll('faces').map(Number);
  if(d.faces&&d.faces.length!==3)throw Error('请选 3 张效果卡。');
  delete d.method;
 }
 if(d.room==='cancel')d.room='';
 return {op:({take:'draw',useItem:'use'})[form.id]||form.id,...d};
}
export const rulebook=key=>handbook(manual,key);
export const findRule=input=>searchBook(manual,input);
