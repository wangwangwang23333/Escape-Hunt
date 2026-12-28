import {btn,esc,icon} from './shared.js';
import {itemEntries,itemLabel} from './handbook.js';
import {ids,spawn,name} from './routes.mjs';
import {thumbnail} from './cards.js';

// Only index the reference tables. No seat, live stock, or closed rooms enter this module.
const rooms=new Map();
let air=[],entries=new Map();
function parseItems(line){
  return line.split(/、|\s*\+\s*/).flatMap(part=>{
    const m=part.match(/^(\d+)\s+(.+)$/);
    return m?[[itemLabel(m[2]),Number(m[1])]]:[];
  });
}
export function indexRooms(manual){
  rooms.clear();air=[];entries=itemEntries(manual);
  for(const sec of manual.flatMap(ch=>ch.sections)){
    if(!['14.1','14.2'].includes(sec.key))continue;
    for(const block of sec.body)for(const row of block.rows||[]){
      if(sec.key==='14.2'){
        const [round,content,weight]=row;
        air.push({round,items:parseItems(content),weight});
      }else{
        const [id,,effect,limit,source]=row;
        rooms.set(id,{effect:effect.replaceAll('抽取酒','抽取果汁'),limit,source,items:parseItems(source)});
      }
    }
  }
}
export function hasSupply(id,term){
  if(!term||!rooms.has(id))return false;
  const match=([item])=>item.includes(itemLabel(term));
  return rooms.get(id).items.some(match)||(id==='202'&&air.some(pack=>pack.items.some(match)));
}
function chip([item,qty]){
  const label=esc(item),content=thumbnail(item)+'<span>'+label+'</span><b>×'+qty+'</b>';
  if(!entries.has(item))return '<span class="rf-chip">'+content+'</span>';
  return btn('itemRule',content+icon('next'),'rf-chip','',
    'data-id="'+label+'" aria-haspopup="dialog" aria-label="查看'+label+'说明，数量 '+qty+'"');
}
// Keep the underlying dialog intact, including map zoom, pending moves and search history.
export function showItemRule(item){
  const content=entries.get(item);
  if(content)showRulePanel('道具说明',content);
}
export function showRulePanel(title,content,timed=false){
  const panel=document.getElementById('item-rule');
  panel.innerHTML='<div class="dialog-head"><h2 id="item-title">'+esc(title)+'</h2>'+
    (timed?'<span class="panel-time" data-panel-time></span>':'')+
    '<button type="button" class="square" aria-label="关闭" autofocus>'+icon('close')+'</button></div>'+
    '<div class="dialog-body">'+content+'</div>';
  panel.querySelector('button').onclick=()=>panel.close();
  panel.onclick=e=>{if(e.target===panel)panel.close()};
  panel.showModal();
  panel.scrollTop=0;
}
function airdrops(){
  return '<details class="rf-air"><summary>查看每轮空投清单</summary>'+air.map(a=>
    '<div><span>'+esc(a.round)+'</span><div class="rf-stock">'+a.items.map(chip).join('')+
    '</div><span>负重 '+esc(a.weight)+'</span></div>').join('')+
    '<p>遗落物品可直接捡，能带多少捡多少，不占空投名额。</p></details>';
}
export function priorSupply(id,stock){
  const count=stock?.counts[id];
  if(!Number.isInteger(count))return '';
  return id==='202'?'上轮空投 '+stock.air+' 份 · 遗落 '+count+' 张':'上轮剩余 '+count+' 张';
}
export function roomFacts(id,preview=false,stock){
  if(!ids.includes(id))return '';
  const info=rooms.get(id);
  if(!info&&name(id))return '';
  const title=preview?'<strong>'+esc(id)+' '+esc(name(id))+'</strong>':'';
  const badge=!info?(spawn.includes(id)?'出生点 · 普通房':'普通房'):
    id==='202'?'空投任选 1 份':info.limit==='0'?'功能房':'最多抽 '+esc(info.limit)+' 张';
  const description=id==='B701'?'抽取前几轮阵亡玩家的遗物。':
    id==='202'?'免疫毒气，下轮可乘直升机。未领的空投会保留。':
    id==='B503'?'禁用金条。非垃圾道具最多保留 2 张。':
    info?info.effect:'不可抽卡，可从传送室抵达。';
  const show=info?.items.length?'<div class="rf-label">初始物资</div><div class="rf-stock">'+info.items.map(chip).join('')+'</div>':
    id==='202'?airdrops():'';
  const prior=priorSupply(id,stock);
  return '<section class="room-facts" data-room-facts="'+id+'">'+
    (prior?'<div class="rf-prior">'+esc(prior)+'</div>':'')+
    '<div class="rf-summary">'+title+
    '<b>'+badge+'</b></div><p>'+esc(description)+'</p>'+show+'</section>';
}
