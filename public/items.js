import {btn,esc,num,icon} from './shared.js';
import {thumbnail,juiceMethod,lastRound} from './cards.js';
import {panes} from './play.js';
import {phoneConfirmations} from './ritual.js';

const copies=(a,item)=>a.filter(x=>x===item).length;
const held=(s,card)=>copies(s.sheet.bag,card);
let draft;
export function resetItems(){draft=null}
export function selection(s){
  const x=s.sheet, plan=x.plan, saved=plan.items;
  // Unrelated submissions replace the root. Keep edits until this seat's
  // choice or inventory changes, even while the map or notebook is open.
  const key=JSON.stringify([s.code,s.me,s.round,saved,x.bag]);
  if(draft?.key!==key){
    const use=plan.use, choices=plan.juice.slice(0,held(s,'果汁'));
    const preset={pills:Math.min(held(s,'药片'),copies(use,'药片')),
      adrenaline:!!held(s,'肾上腺素')&&use.includes('肾上腺素'),
      juice:x.job==='饮品师'?choices.length:Math.min(held(s,'果汁'),copies(use,'果汁')),choices};
    draft={key,data:JSON.parse(JSON.stringify(saved||preset))};
  }
  return draft.data;
}
export function stageDrinks(s){
  const plan={...s.sheet.plan,juice:selection(s).choices};
  return panes('juice',{...s,sheet:{...s.sheet,plan}})[1];
}
export function changeDrink(s,entry){
  const data=selection(s);
  if(entry)data.choices.push({to:entry.to,faces:entry.faces});
  else data.choices=[];
  data.juice=data.choices.length;
}
export function stepItem(s,id){
  const [key,delta]=id.split('|'), d=selection(s);
  if(key==='adrenaline')d.adrenaline=!d.adrenaline;
  else if(['pills','juice'].includes(key)){
    const limit=held(s,key==='pills'?'药片':'果汁');
    d[key]=Math.max(0,Math.min(limit,d[key]+Number(delta)));
  }
}
const picture=type=>thumbnail(({pills:'药片',adrenaline:'肾上腺素',juice:'果汁'})[type]).replace('fd-thumb ','fd-thumb item-drawing ');
// Compact only consecutive identical pours, preserving order if a roll discards the next bottle.
function drinkSummary(choices,seat){
  const groups=[];
  for(const {to,faces} of choices){
    const method=juiceMethod(faces);
    const last=groups.at(-1);
    if(last&&last.to===to&&last.method===method)last.count++;
    else groups.push({to,method,count:1});
  }
  const line=({to,method,count})=>'<span><b>'+(to===seat?'自己':num(to)+' 号')+' × '+count+' 瓶</b>'+method+'</span>';
  const list='<div class="drink-targets">'+groups.map(line).join('')+'</div>';
  return groups.length>3?'<details><summary>逐瓶安排 · '+choices.length+' 瓶</summary>'+list+'</details>':list;
}
function usePanel(s){
  const x=s.sheet, d=selection(s);
  const row=(key,label,summary)=>{
    const n=held(s,label);
    if(!n)return '';
    const add=(name,amount,disabled)=>btn('stepItem','','',name,'aria-label="'+(amount>0?'增加':'减少')+label+'" data-id="'+key+'|'+amount+'" '+(disabled?'disabled':''));
    const control=key==='adrenaline'?btn('stepItem',d.adrenaline?'取消':'选用','item-tap','','data-id="adrenaline" aria-label="选用肾上腺素" aria-pressed="'+d.adrenaline+'"'):
      key==='juice'&&x.job==='饮品师'?btn('stageDrinks',d.juice?'修改安排':'安排果汁','item-tap'):
        '<div class="item-step">'+add('minus',-1,!d[key])+'<b>'+d[key]+'</b>'+add('plus',1,d[key]>=n)+'</div>';
    return '<div class="supply'+(d[key]?' chosen':'')+'">'+picture(key)+'<div><b>'+label+' × '+n+'</b>'+(summary?'<small>'+summary+'</small>':'')+'</div>'+control+'</div>';
  };
  const cards=row('pills','药片','每张 +2 血')+row('adrenaline','肾上腺素',lastRound(s)?'末轮使用无效':'下轮速度 10，生命保底 1')+
    row('juice','果汁',x.job==='饮品师'?(d.juice?'':'投骰或选卡'):'每瓶投骰一次');
  const used=d.pills+d.juice+Number(d.adrenaline);
  const submitted=x.plan.items;
  const sent=submitted&&JSON.stringify(submitted)===JSON.stringify(d);
  const action=submitted?'重新确认':'确认';
  const label=sent?'已提交':!cards?'无可用道具 · 确认':used?action+' · 使用 '+used+(used===d.juice?' 瓶':' 张'):action+'不用道具';
  // Hypnosis resolves before this seat's own medication. Never predict dice.
  const recovery=x.plan.hypno&&x.plan.moved!==false&&x.hp<10?1:0;
  const limit=Math.min(10,x.hp+recovery+2*d.pills);
  const waste=x.hp+recovery+2*d.pills-limit;
  return '<div class="item-options"><div class="row"><b>生命 '+x.hp+' / 10</b>'+
    ((d.pills||recovery)&&limit!==x.hp?'<strong>'+(d.pills?'用药后 ':'催眠恢复后 ')+limit+' / 10</strong>':'')+'</div>'+
    (recovery&&d.pills?'<p class="small">催眠先回 1 血</p>':'')+
    (limit===0?'<p class="caution">结算后 0 血会变成暗影。</p>':'')+
    cards+
    (waste?'<p class="small">浪费 '+waste+' 点回复。</p>':'')+
    (d.choices.length?drinkSummary(d.choices,x.seat):'')+
    (submitted&&!sent?'<div class="rt-hint rt-modified" role="status">修改未提交</div>':'')+
    btn('itemsDone',label,'primary','check',sent?'disabled':'')+'</div>';
}
export function itemsView(s,phone=false){
  const {required,confirmed}=s.checks.items;
  const list=s.players.map(p=>{
    const status=!required.includes(p.seat)?'exempt':confirmed.includes(p.seat)?'done':'pending';
    return '<li class="rt-'+status+'"><b>'+num(p.seat)+'</b><span>'+esc(p.name)+'</span><em>'+
      ({exempt:'暗影',done:'已确认',pending:'待确认'})[status]+'</em></li>';
  }).join('');
  if(phone&&s.sheet)return '<section class="rt-scene rt-phone">'+
    (required.includes(s.sheet.seat)?usePanel(s):'<div class="rt-excused">暗影无需确认</div>')+
    phoneConfirmations(s,list,confirmed.length,required.length)+'</section>';
  return '<section class="rt-scene '+(phone?'rt-phone':'rt-wide')+'"><div class="rt-head">'+picture('pills')+
    '<strong>道具与回血</strong><span>已确认 <b>'+confirmed.length+'</b> / '+required.length+'</span></div>'+
    '<div class="rt-progress"><i style="width:'+(confirmed.length/Math.max(1,required.length)*100)+'%"></i></div>'+
    '<ul class="rt-roster">'+list+'</ul>'+(phone?'':'<div class="rt-foot">'+(confirmed.length===required.length?(s.autoAdvance?(s.remaining===null?'即将结算':'已暂停'):'等待房主结算'):'无道具也要确认')+'</div>')+'</section>';
}
