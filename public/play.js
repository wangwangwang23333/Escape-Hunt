import {roomLine} from './recap-map.js';
import {$,btn,esc,icon,num,floors,who,tag,done} from './shared.js';
import {ids,spawn,name,distance} from './routes.mjs';
import {moveForm,startMap} from './atlas.js';
import {deck,inventoryHeader,inventoryRow,thumbnail} from './cards.js';
import {avatar,isShadow} from './avatars.js';
import {highlightsHTML} from './highlights.js';
import {tradePanel} from './trade.js';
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
const can=s=>s.phase==='turn'&&s.current===s.sheet.seat&&!done(s);
function targets(s,except=true,excluded=[]){return s.sheet.eligible.filter(n=>(!except||n!==s.sheet.seat)&&!excluded.includes(n))}
const chooseTarget=(s,values,label='目标玩家')=>select('to',label,values,n=>num(n)+' 号 · '+(s.sheet.seat===n?'我':s.players.find(p=>p.seat===n).name));
function forecasts(s,seats){
 return '<div class="checks pa-forecasts" role="group" aria-label="预告目标，可多选">'+seats.map(n=>{
  const player=s.players.find(p=>p.seat===n);
  return '<label><input name="targets" type="checkbox" value="'+n+'">'+avatar(n)+
    '<span><b>'+num(n)+' 号</b><bdi>'+esc(player.name)+'</bdi></span></label>';
 }).join('')+'</div>';
}
const purposes={power:'战斗力',speed:'移动步数',load:'背包容量'};
function pointGrid(values,total,extra=false){
 const heading=extra?'奖励基因':'分配基因';
 return '<div class="gene-set" data-total="'+total+'">'+
  '<div class="pa-gene-head"><b>'+heading+' · '+total+' 点</b><span class="gene-left" role="status">已分完</span></div>'+
  Object.keys(attrs).map((k,i)=>{
   const min=k==='speed'&&!extra?1:0;
   const step=(action,sign,title,locked)=>btn(action,'','secondary',sign,
      'data-id="'+k+'" aria-label="'+title+attrs[k]+'"'+(locked?' disabled':''));
   return '<div class="gene-line"><span><b>'+attrs[k]+'</b><small>'+(min?'步数 ≥ 1':purposes[k])+'</small></span>'+
    step('minusGene','minus','减少',values[i]<=min)+
    '<input name="'+k+'" aria-label="'+attrs[k]+'" type="number" inputmode="numeric" min="'+min+'" max="'+total+'" required value="'+values[i]+'">'+
    step('plusGene','plus','增加',values[i]>=total)+'</div>';
  }).join('')+'</div>';
}
function sum(s){return s.power+s.speed+s.load}
function build(s,extra,from){
 const x=s.sheet,b=x.ready&&x.job==='驯兽师'?1:0;
 if(extra)return f('bonus',pointGrid([x.points,0,0],x.points,true)+hint('预告命中，分配结果向全场公开。'),'确认分配');
 const id=spawn.includes(from)?from:x.location||spawn[0];
 return f('build','<details class="birth-map"><summary>'+icon('map')+'出生房间<span>查看地图</span>'+icon('down')+'</summary>'+startMap(s,id,true)+'</details>'+hidden('location',id)+
 '<div class="birth-choices">'+spawn.map(n=>'<button type="button" data-birth="'+n+'" aria-pressed="'+(n===id)+'">'+n+'</button>').join('')+'</div>'+
 '<p class="spawn-info" aria-live="polite"></p>'+
 pointGrid([x.power-b,x.speed,x.load-b],10)+(x.job==='驯兽师'?hint('驯兽师额外获得武力 +1、负重 +1。'):'')+
 (x.weight&&!x.bag.includes('次元口袋')?'<p class="pa-load-warning" data-min-load="'+Math.max(0,x.weight-(x.job==='驯兽师'?1:0))+'" hidden></p>':''),
 '确认出生 · '+id);
}
export function tally(){
 const box=$('.gene-set');if(!box)return;
 const form=box.closest('form'),inputs=[...box.querySelectorAll('input')];
 const total=Number(box.dataset.total),left=total-inputs.reduce((v,el)=>v+Number(el.value),0);
 for(const el of inputs){
   el.previousElementSibling.disabled=el.value!==''&&Number(el.value)<=Number(el.min);
   el.nextElementSibling.disabled=Number(el.value)>=Number(el.max);
 }
 const status=box.querySelector('.gene-left'),submit=form.querySelector('.primary');
 const bad=inputs.find(el=>!el.validity.valid);
 const problem=bad?(bad.name==='speed'&&bad.validity.rangeUnderflow?'速度至少 1 点':attrs[bad.name]+'填 '+bad.min+'～'+bad.max+' 的整数'):
   left<0?'超出 '+(-left)+' 点':left>0?'剩余 '+left+' 点':'';
 status.textContent=problem||'已分完';
 status.classList.toggle('pa-error',!!bad||left<0);
 submit.disabled=!!problem;
 if(form.id==='build'){
   submit.textContent='确认出生 · '+form.elements.location.value;
   const warning=form.querySelector('[data-min-load]');
   if(warning){
     const over=Number(warning.dataset.minLoad)-Number(form.elements.load.value);
     warning.hidden=!!problem||over<=0;
     warning.textContent=warning.hidden?'':'开局会超重 '+over+' 点，行动前需整理背包。';
   }
 }
}
function effectForm(s,mode=''){
 const x=s.sheet,body=hidden('mode',mode),id=mode||x.location;
 if(id==='B101'&&x.plan.bonusVotes&&!x.gas.length)return hint('本轮已加票，暂无可解毒的房间。');
 return f(mode?'skill':'effect',body+(id==='B101'?select('room','控制室 · 选一项',[...(x.plan.bonusVotes?[]:['votes']),...x.gas],a=>a==='votes'?'本轮基础票变为 10 票':'秘密解除 '+roomText(a)+' 的毒气'):
 id==='B304'?pointGrid([x.power,x.speed,x.load],sum(x)):hint(row('201')[3])),mode?'远程执行 '+name(mode):'使用'+name(id));
}
const usageLimits={'驯兽师':['dog',4],'催眠师':['hypnosis',4],'私家侦探':['track',3],'预言家':['predict',6]};
function skill(s,mode){
 const x=s.sheet,j=x.job,p=x.plan;
 const info=esc(row(j)[2]||'本局没有自动分配职业。');
 const active=can(s)&&!x.shadow&&['驯兽师','催眠师','私家侦探','预言家','化学家','慈善家','黑客','饮品师'].includes(j);
 const [key,max]=usageLimits[j]||[];
 const remaining=max?max-(x.used?.[key]||0):null;
 const status=remaining===null?'':remaining>0?'剩 '+remaining+' 次':'次数已满';
 const limit=active&&status&&!p[key]?status:'';
 let h=active?'<details class="skill-blurb skill-fold"><summary>'+icon('skill')+esc(j)+'<small>'+(limit||'技能说明')+'</small>'+icon('down')+'</summary><p>'+info+'</p></details>':
   '<div class="skill-blurb"><h3>'+icon('skill')+esc(j)+'</h3><p>'+info+'</p></div>';
 if(x.shadow)return h+hint('暗影不能使用职业技能。跨层无需楼梯，累计吸取 2 点生命后下轮复活。');
 if(leader(x)&&!s.initiative?.pending&&!s.checks.openingPending&&s.phase==='talk')h+=short('order','决定本轮顺位');
 if(x.loot.choose||x.loot.gold)return h+short('bag','先选留道具');
 if(j==='慈善家'&&s.phase==='turn'&&p.gift)return h+giftHint(x)+(can(s)?short('cancelGift','取消本轮赠送'):'');
 if(leader(x))return h+tag('本轮毒气票 · '+p.weight+' 票');
 if(['暗影使者','富豪','雇佣兵','入殓师','病毒携带者'].includes(j))return h;
 if(key&&p[key]){
  if(key==='predict'&&p.forecast?.length)return h+tag('已预告 '+p.forecast.length+' 人 · '+status)+hint('本轮已用 · '+p.forecast.map(num).join('、')+' 号');
  return h+tag('本轮已用 · '+status);
 }
 if(remaining===0)return h+(limit?'':tag(status));
 if(!can(s)){
  if(j==='饮品师'&&s.phase==='items')return h+hint('在行动页的「道具确认」安排果汁。');
  return h+hint((status?status+' · ':'')+(j==='饮品师'?'确认移动后可用':j==='私家侦探'?'轮到你时，移动前可跟踪':'轮到你行动时可用'));
 }
 if(j==='驯兽师'){
  const nearby=ids.filter(id=>id!==x.location&&distance(x.location,id)<=5&&['202','101','B107','B206','B301','B501','B503','B505','B601','B701'].includes(id))
   .sort((a,b)=>distance(x.location,a)-distance(x.location,b));
  return h+(nearby.length?f('skill',select('room','猎犬目的地 · 5 步内',nearby,id=>roomText(id)+' · '+distance(x.location,id)+' 步')+
    hint('随机取 1 份。空房、功能关闭或超重也会扣次数。'),'派出猎犬'):hint('5 步内没有其他物资房。'));
 }
 if(j==='催眠师'){
  const people=targets(s,false,x.targeted).filter(n=>!s.finished.includes(n)&&!(n===x.seat&&(p.moved||x.hypnotized)));
  return h+(people.length?f('skill',chooseTarget(s,people,'催眠目标 · 每人限 1 次')+
    select('room','指定目的地',ids,roomText)+hint('沿普通通路超过 5 步，催眠失败也扣次数。'),'尝试催眠'):hint('没有尚未行动且可催眠的玩家。'));
 }
 if(j==='私家侦探'){
  const people=s.players.map(a=>a.seat).filter(n=>n!==x.seat&&!x.targeted.includes(n));
  if(p.moved||x.forced)return h+hint(x.forced?'被催眠，不能改为跟踪。':'本轮已移动，跟踪须在移动前使用。');
  return h+(people.length?f('skill',chooseTarget(s,people,'跟踪目标 · 每人限 1 次'),'放弃移动并跟踪'):hint('已跟踪过所有其他玩家。'));
 }
 if(j==='预言家'){
  const people=targets(s);
  return h+(people.length?f('skill',hint('可多选 · 多人算 1 次，每轮只提交一次')+forecasts(s,people),'提交死亡预告'):hint('没有其他存活玩家可预告。'));
 }
 if(j==='化学家')return h+(p.chem?tag('本轮已调节 · '+(p.chem==='plus'?'新毒区 +2':esc(p.chem)+' −2')):f('skill',select('room','调节毒气 · 仅本轮',['plus',...x.gas],a=>a==='plus'?'新增毒气楼层伤害 +2':roomText(a)+' 伤害 −2'),'确认调节'));
 if(j==='慈善家'){
  const people=targets(s,true,x.targeted),stock=unique(x.bag).filter(i=>(x.loot.give?.[i]??count(x.bag,i))>0);
  if(!people.length)return h+hint('没有可受赠的存活玩家。');
  return h+(stock.length?f('skill',chooseTarget(s,people,'受赠玩家 · 每人限 1 次')+select('item','赠送 1 张，对方选 1 点基因转给你',stock,item=>item+' · 可赠 '+(x.loot.give?.[item]??count(x.bag,item))+' 张'),'预订结算赠送'):hint(x.bag.length?'道具均已预选，先在背包取消使用。':'暂无可赠道具。'));
 }
 if(j==='黑客'){
  if(mode)return h+effectForm(s,mode);
  return h+(x.used.block?tag('关闭房间 · 已用'):f('skill',hidden('mode','block')+select('room','本轮关闭房间功能 · 每局 1 次',ids.filter(name),roomText),'秘密关闭'))+
    (x.used.remote?tag('远程执行 · 已用'):'<h3 class="pa-remote-title">远程执行 · 每局 1 次</h3><div class="pa-remote">'+['201','B101','B304'].map(id=>short('skill',name(id),id)).join('')+'</div>');
 }
 if(j==='饮品师')return h+(p.moved&&!x.over&&available(x,'果汁')?short('juice','安排果汁效果卡 · '+available(x,'果汁')+' 瓶','','primary'):
   hint(!p.moved?'确认移动后可安排果汁。':x.over?'请先处理超重。':'没有可用的果汁。'));
 return h;
}
function giftHint(x){
 const g=x.plan.gift;
 const left=count(x.bag,g.item)-1;
 return callout('待赠 '+num(g.to)+' 号 · '+g.item+' × 1'+(left>0?'（余 '+left+' 张）':'')+' · '+(g.stat?attrs[g.stat]+' +1':'等对方选基因'));
}
// A reserved copy is still carried, but cannot be discarded or spent.
const available=(x,item)=>x.loot?.free?.[item]??count(x.bag,item);
function chooseUse(s,item){
 const x=s.sheet,free=available(x,item),n=count(x.plan.use,item);
 const limit=['水','粮食','肾上腺素'].includes(item)?Math.min(1,free):free;
 return inventoryRow(item,count(x.bag,item),x,'',free<count(x.bag,item)?'可用 '+free+' 张':'')+
  f('useItem',hidden('item',item)+select('count',s.checks.itemStage?'预选数量 · 第 7 步确认':'结算使用数量',
   Array.from({length:limit+1},(_,i)=>i),i=>i?i+' 张':'取消使用',Math.min(limit,n||1)),'确认');
}
function lootActions(s) {
 const x=s.sheet,l=x.loot;
 if(l.choose?.length)return f('keep','<div class="fd-label">垃圾场 · 选留道具<output aria-live="polite">已选 0 / 2</output></div>'+
   '<div class="fd-keep">'+l.choose.map(item=>'<label><input name="items" type="checkbox" value="'+esc(item)+'">'+
     '<span>'+thumbnail(item)+esc(item)+icon('check')+'</span></label>').join('')+'</div>','确认保留');
 if(l.gold)return f('pick',select('item','金条兑换 · 选 1 张',unique(l.gold),n=>n+' × '+count(l.gold,n)),'取走道具');
 if(x.over)return '';
 let html='';
 if(l.canDraw)html+=l.deckSize?deck(s):f('take',select('count',name(x.location)+' · 每轮抽一次',Array.from({length:l.limit},(_,i)=>l.limit-i),i=>i+' 张'),'随机抽取');
 if(l.blocked)html+=warn('房间功能本轮已关闭。');
 const drop=(op,id,label,list)=>short(op,'<span>'+unique(list).map(thumbnail).join('')+'</span><b>'+esc(label)+'</b>'+icon('next'),id,'fd-loot');
 for(const d of l.drops||[])html+=drop('air',d.round,'取第 '+d.round+' 轮空投 · '+d.items.join('、'),d.items);
 for(const item of unique(l.ground||[]))html+=drop('ground',item,'拾取 '+item,[item]);
 return html;
}
function bagItem(s,item,active) {
 const x=s.sheet,l=x.loot,p=x.plan,n=count(p.use,item),free=available(x,item),qty=count(x.bag,item);
 const gift=s.phase==='turn'&&p.gift?.item===item?p.gift:null;
 const trade=s.phase==='talk'&&x.trades?.find(t=>t.from===x.seat&&t.item===item);
 const ration=['水','粮食'].includes(item),juice=item==='果汁'&&x.job==='饮品师';
 const reservedDevice=gift&&item==='循环回收装置'&&l.canRecycle;
 const reserve=free<qty?(gift?'待赠 '+num(gift.to)+' 号':trade?'交易给 '+num(trade.to)+' 号':'已预留')+
  ' '+(qty-free)+' 张 · '+(reservedDevice?'交付前仍可回收':'可用 '+free+' 张'):'';
 let actions='',planned='',status='';
 if(item==='循环回收装置'){
  status=l.recycleReason||(x.shadow?'暗影不能回收。':x.recycled?'本轮已尝试回收。':
    !can(s)?'轮到你时，确认移动后可回收。':!p.moved?'请先确认移动。':
    l.choose||l.gold?'请先完成抽卡选择。':x.over?'请先处理超重。':
    !l.canRecycle?'暂无已消耗的道具。':
    x.weight>=x.load&&!x.bag.includes('次元口袋')?'背包已满，放不下也会用掉本轮机会。':reservedDevice?'':'回收不消耗装置。');
 }
 if(active&&!x.over&&!l.choose&&!l.gold){
  if(free||n){
   if(['药片','肾上腺素'].includes(item)||(item==='果汁'&&!juice)||(ration&&s.round>=2&&!s.checks.interactive))
    actions+=short('use',n?'已选 '+n+' 张 · 修改':ration?'上交':s.checks.itemStage?'预选使用':'使用',item);
   if(juice)actions+=short('juice',n?'已安排 '+n+' / '+free+' 瓶 · 修改':'使用果汁');
   if(item==='火箭筒')actions+=short('rocket',p.rocket?'目标 '+p.rocket+' · 修改':'选择目标');
   if(item==='金条'&&l.canGold)actions+=short('gold','用 1 金条查看库存');
  }
  if(item==='循环回收装置'&&l.canRecycle)actions+=short('recycle','随机回收 1 张','','primary');
 }else if(s.phase==='turn'&&n)planned='已预选 '+n+' 张';
 if(gift&&can(s))actions+=short('cancelGift','取消赠送','','fd-release');
 if(trade)actions+=btn('reject','撤回交易','fd-release','','data-id="'+trade.from+'" data-trade-id="'+esc(trade.id||'')+'"');
 if(free&&l.canDiscard&&(s.phase==='talk'||can(s)))actions+=short('discard','丢弃',item,'text');
 return inventoryRow(item,qty,x,actions,reserve,planned,status);
}
function bag(s){
 if(!s.sheet||s.me===null||s.me==='host'||s.me==='screen')return '';
 const x=s.sheet,l=x.loot,active=can(s)&&x.plan.moved&&!x.shadow;
 let html=inventoryHeader(x);
 if(x.over)html+=warn(l.canDiscard?'请丢弃多余道具。':s.phase==='turn'?'轮到你时再整理。':'下轮讨论时再整理。');
 if(active)html+=lootActions(s);
 if(s.phase==='items'&&!x.shadow)html+=hint('回到行动页确认用量。');
 if(s.phase==='rations'&&!x.shadow)html+=hint(s.checks.rations?.required.includes(x.seat)?'在行动页确认水粮。':'本轮免交水粮。');
 const history=x.lastDraw?.round===s.round?short('drawHistory',icon('history')+'本轮翻牌','','fd-history'):'';
 if(history)html+='<div class="fd-label">'+(x.bag.length?'随身道具':'')+history+'</div>';
 if(x.bag.length){
  const held=unique(x.bag);
  if(l.canRecycle&&held.includes('循环回收装置'))held.unshift(...held.splice(held.indexOf('循环回收装置'),1));
  const rations=held.some(i=>i==='水'||i==='粮食');
  if(active&&s.round>=2&&rations)html+='<div class="fd-info">'+(x.revived||x.location==='B204'&&!l.blocked?'本轮免交水粮。':s.checks.interactive?'第 6 步确认水粮，各 1 张。':'分别选择上交水和粮食。')+'</div>';
  html+='<div class="fd-inventory">'+held.map(item=>bagItem(s,item,active)).join('')+'</div>';
 }else if(!l.canDraw&&!l.drops?.length&&!l.ground?.length&&!l.choose&&!l.gold)html+='<div class="fd-empty">'+(x.shadow?'暗影不能携带道具，可直接跨层。':'暂无道具')+'</div>';
 return '<section class="fd-bag">'+html+'</section>';
}
const leader=x=>x.job==='意见领袖';
function introduction(s){
 const x=s.sheet;
 const effect=row(x.job)[2]||'';
 const excerpts={
  '驯兽师':'武力和负重各 +1。行动时可派猎犬去 5 步内的其他物资房抽 1 张牌，每局最多 4 次。',
  '催眠师':'指定一人前往 5 步内的房间，成功后对方结算回 1 血。可选自己，每人限 1 次，每局 4 次。',
  '黑客':'可秘密关闭一个房间，也可以远程使用基因库、控制室或操作室。两种技能各限一次。',
  '私家侦探':'移动前可放弃移动，跟踪一名玩家到其所在房间。每人限跟踪一次，全局最多 3 次。',
  '预言家':'每轮可预告多人，合计 1 次，每局 6 次。结算时你仍存活，每命中一人得 2 点基因、回 1 血。',
  '饮品师':'开局有 2 瓶果汁，不占负重。可给自己或其他存活玩家，能从自选的 3 种效果中随机抽 1 种。',
  '病毒携带者':'同房的其他存活玩家叠加感染，出生战斗只叠标记。感染者变成暗影时，你存活就能按层数回血。',
  '慈善家':'可向一名存活玩家赠送道具，换取对方选择的 1 点基因。每人只能收到一次。',
  '化学家':'选择一个已有毒气的房间，伤害 −2，或让本轮新增毒气楼层伤害 +2。效果仅持续本轮。'
 };
 const excerpt=excerpts[x.job]||effect;
 return '<button type="button" class="skill-intro" data-act="skill"><span><b>'+icon('skill')+esc(x.job)+'</b>'+
  '<small>技能详情'+icon('next')+'</small></span><span>'+esc(excerpt)+'</span></button>';
}
function attributes(x){
 if(x.shadow)return '<div class="pa-shadow">'+avatar(x.seat,true)+'<b>暗影</b><span>速度 '+x.speed+'</span><span>累计吸血 '+x.blood+' 点</span></div>';
 const hp=x.boost?'生命 ≥ 1':x.revived?'复活保护':'生命';
 return '<div class="metrics"><span>'+hp+'<b data-hp>'+x.hp+'</b></span><span>武力<b>'+x.power+'</b></span>'+
   '<span>速度<b>'+(x.boost?10:x.speed)+'</b></span><span'+(x.over?' class="pa-over"':'')+'>负重<b>'+x.weight+'/'+(x.bag.includes('次元口袋')?'∞':x.load)+'</b></span></div>';
}
const itemSummary=items=>unique(items).map(item=>item+(count(items,item)>1?' × '+count(items,item):'')).join('、');
export function dashboard(s){
 const x=s.sheet;if(!x)return '';
 const p=x.plan,l=x.loot,canAct=can(s),talk=s.phase==='talk',active=canAct&&p.moved;
 const metrics=attributes(x);
 const picking=!!(l.choose?.length||l.gold),freeToUse=active&&!x.shadow&&!x.over&&!picking;
 const roomLoot=freeToUse&&(l.canDraw||l.drops?.length||l.ground?.length||l.canGold);
 let body=x.scan?short('scan',icon('list')+'基因库 · 查看全员属性'+icon('next'),'','gp-open'):'';
 const intro=talk&&s.round===1&&!s.checks.opening;
 if(intro)body+=(x.ready?short('build',icon('edit')+x.location+' · 修改出生与加点'):'')+startMap(s,x.location);
 if(p.gift&&s.phase==='turn')body+=giftHint(x);
 if(canAct&&!p.moved&&!x.over)body+=moveForm(s);
 if(canAct&&x.gift&&!x.gift.stat)body+=short('donate','收到赠礼 · 选择转移基因');
 if(x.gift?.stat&&s.phase==='turn')body+=short('donate','已选转移'+attrs[x.gift.stat]+' · 修改');
 if(x.over&&!l.canDiscard)body+=warn(s.phase==='turn'?'背包超重，轮到你时再整理。':'背包超重，下轮讨论时再整理。');
 if(freeToUse&&l.canRecycle){
  body+=short('recycle',icon('plus')+'随机回收 1 张','','secondary reclaim');
  if(x.weight>=x.load&&!x.bag.includes('次元口袋'))body+=hint('背包已满，回收失败也会用掉本轮机会。');
 }
 if(active&&!x.shadow){
  if(x.loot.blocked)body+=warn('房间功能本轮已关闭。');
  else if(['B304','B101'].includes(x.location)){
    const operation=x.location==='B304'?'重分基因':'加票或解毒';
    body+=p.effect?tag(name(x.location)+' · 已用'):short('effect',name(x.location)+' · '+operation,'','primary');
  }else if(['B204','B202','202','102'].includes(x.location)){
    const summary={B204:s.round===1?'':'免交水粮',B202:'恰有两名存活玩家时免战，各回 4 血','202':'免毒，下轮可搭直升机','102':'每次经过扣 1 血'};
    if(summary[x.location])body+='<div class="room-auto">'+icon('check')+summary[x.location]+'</div>';
  }
  if(roomLoot){
    const label=l.canDraw?'抽卡 · 最多 '+l.limit+' 张':l.drops?.length?'挑选空投':l.canGold?'金条换物':'拾取物资';
    body+=short('bag',icon('list')+label+'<small>背包 '+x.bag.length+'</small>'+icon('next'),'','room-loot');
  }
  if(freeToUse&&available(x,'火箭筒'))body+=short('rocket',p.rocket?'火箭筒 · '+p.rocket+' · 修改':'火箭筒 · 选择目标');
  if(p.vote)body+=short('vote','毒气票 · '+p.vote+' · 修改');
  if(p.use.length)body+=hint('已预选 · '+itemSummary(p.use));
  const supplies=['药片','肾上腺素','果汁'].filter(item=>available(x,item)>0);
  if(s.checks.itemStage&&supplies.length&&!p.use.length)body+=hint('第 7 步可用 · '+supplies.join('、'));
  if(s.round>=2&&(x.location!=='B204'||x.loot.blocked)){
   if(x.revived)body+=tag('本轮免毒气和水粮');
   else if(!s.checks.interactive)body+=hint('水粮请在背包选择上交。');
  }
 }
 if(active&&!x.shadow&&!x.loot.blocked&&row(x.location)[3]&&x.location!=='201')body+='<details class="room-details"><summary>房间说明</summary>'+roomFacts(x.location)+'</details>';
 if(talk&&!s.initiative?.pending&&!s.checks.openingPending&&x.ready&&!x.shadow&&targets(s).length)body+=short('trade',x.trades.length?'交易请求 · '+x.trades.length:'交易道具或顺位卡');
 // One bag entry. The draw, required pick or overload control opens the same pane.
 const bagShortcut=!roomLoot&&!(canAct&&(picking||x.over))&&!(talk&&x.over&&l.canDiscard&&x.ready&&!x.points&&!s.initiative?.pending);
 const actions='<div class="action-grid">'+(bagShortcut?short('bag',icon('list')+'背包 '+x.bag.length):'')+short('logs',icon('history')+'个人记录')+'</div>';
 // Resource confirmation already shows the player's HP and the selected cards.
 if(['rations','items'].includes(s.phase)&&s.checks?.[s.phase]?.required?.includes(x.seat))
  return '<section class="player-card">'+actions+'</section>';
 const bar='<div class="row"><h2>'+esc(x.job)+'</h2>'+short('map',icon('map')+(x.location?roomText(x.location):'查看地图'),'','text')+'</div>';
 return '<section class="player-card'+(intro?' is-opening':'')+'">'+
  (intro?introduction(s)+body+(x.ready?metrics:'')+actions:bar+metrics+body+actions)+'</section>';
}
export function report(lines,personal=null){
 return lines?.length?'<ol class="report">'+lines.map((l,i)=>'<li><b>'+num(i+1)+'</b>'+esc(i===0?roomLine(l,personal):l)+'</li>').join('')+'</ol>':'';
}
export function ranking(s){
 const rows=s.checks.ranks.map(a=>{
  const person=s.players.find(p=>p.seat===a.seat);
  const shadow=isShadow(s,a.seat);
  return '<div class="hl-rank" data-rank="'+a.rank+'"><strong>#'+a.rank+'</strong>'+avatar(a.seat,shadow)+
    '<span class="hl-who"><bdi>'+esc(person?.name)+'</bdi><small>'+num(a.seat)+' 号'+(shadow?' · 暗影':'')+'</small></span>'+
    '<span>'+a.hp+' 血</span><b>'+a.score+' 分</b></div>';
 }).join('');
 return '<div class="endrows hl-board">'+rows+highlightsHTML(s)+'</div>';
}
export function panes(act,s,id){
 const x=s.sheet;
 switch(act){
 case 'build':case 'bonus':return [act==='build'?'出生地与加点':'基因分配',build(s,act==='bonus',id)];
 case 'bag':return ['背包',bag(s)];
 case 'skill':return ['职业技能',skill(s,id)];
 case 'effect':return [roomText(x.location),effectForm(s)];
 case 'trade':return ['自由交易',tradePanel(s)];
 case 'logs':return ['个人记录',x.log.slice().reverse().map(t=>hint(t)).join('')];
 case 'scan':return ['201 基因库',genePanel(s,id)];
 case 'use':return ['使用'+id,chooseUse(s,id)];
 case 'rocket':return ['火箭筒',f('rocket',select('room','本轮要袭击的房间',['cancel',...ids],n=>n==='cancel'?'取消袭击':roomText(n),x.plan.rocket),'锁定目标')];
 case 'vote':return ['毒气投票',hint('你有 '+x.plan.weight+' 票。并列最高的楼层都会中毒。')+'<div class="vote-grid">'+floors.map(a=>s.checks.hazards.includes(a)?'<span>'+a+' · 有毒</span>':short('cast',a,a,x.plan.vote===a?'primary':'secondary')).join('')+'</div>'];
 case 'donate':return ['慈善家赠礼',hint('收到 '+x.gift.item+' 后须转移一点基因，结果将公开。')+f('donate',select('stat','转移属性',Object.keys(attrs).filter(a=>x[a]>(a==='speed'?1:0)),a=>attrs[a]),'确认选择')];
 case 'juice':{
  const faces=['丢弃所有道具','无事发生','武力永久 +1','速度永久 +1','负重永久 +1','生命 +2'];
  const a=x.plan.juice,total=available(x,'果汁'),choices=targets(s,false);
  const next=a.length+1,more=next<=total&&choices.length>0;
  const recipient=n=>num(n)+' 号'+(n===x.seat?'（我）':'');
  const rows=a.map((v,i)=>'<li><b>第 '+(i+1)+' 瓶 · '+recipient(v.to)+'</b><span>'+
   (v.faces?v.faces.map(n=>faces[n-1]).join(' / '):'普通投骰')+'</span></li>').join('');
  const details='<ol class="pa-bottles">'+rows+'</ol>';
  const selected=a.length?'<div class="pa-bottle-head"><b>已安排 '+a.length+' / '+total+' 瓶</b>'+short('close','完成','','secondary pa-finish')+'</div>'+
    (a.length<=2?details:'<details class="pa-bottle-list"><summary>查看逐瓶安排</summary>'+details+'</details>'):'';
  const mode='<div class="juice-mode" role="radiogroup" aria-label="果汁使用方式">'+
    '<label><input type="radio" name="method" value="die" checked>普通投骰 · 1～6</label>'+
    '<label><input type="radio" name="method" value="skill">技能 · 三选一</label></div>';
  const cards='<div class="juice-subset" hidden>'+hint('选 3 张不同的效果卡，结算时随机抽 1 张。')+'<div class="juice-cards">'+faces.map((label,i)=>
    '<label><input type="checkbox" name="faces" value="'+(i+1)+'"><b>'+String.fromCharCode(0x2680+i)+'</b><span>'+label+'</span></label>').join('')+
    '</div><small class="juice-count" role="status">已选 0 / 3</small></div>';
  const label=a.length?'第 '+next+' 瓶给谁 · 可选同一人':total>1?'第 1 瓶给谁 · 共 '+total+' 瓶':'给谁喝';
  const choice=more?f('juice',chooseTarget(s,choices,label)+mode+cards,
    a.length?'追加第 '+next+' 瓶':total>1?'安排第 1 瓶':'安排这一瓶'):'';
  return ['安排果汁',selected+choice+(a.length?short('clearJuice','撤销全部果汁安排','','text pa-revoke'):'')];
 }

 }
}
export function sheetData(form,fd){
 const d=Object.fromEntries(fd);
 for(const k of ['power','speed','load','to','count'])if(k in d)d[k]=Number(d[k]);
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
