import {esc} from './shared.js';
import {ids,spawn,name} from './routes.mjs';
import {thumbnail} from './cards.js';

// Only index the reference tables. No seat, live stock, or closed rooms enter this module.
const rooms=new Map();
let air=[];
const itemLabel=word=>({酒:'果汁',粮:'粮食'})[word]||word;
function parseItems(line){
  return line.split(/、|\s*\+\s*/).flatMap(part=>{
    const m=part.match(/^(\d+)\s+(.+)$/);
    return m?[[itemLabel(m[2]),Number(m[1])]]:[];
  });
}
export function indexRooms(manual){
  rooms.clear();air=[];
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
  return '<span class="rf-chip">'+thumbnail(item)+'<span>'+esc(item)+'</span><b>×'+qty+'</b></span>';
}
function airdrops(){
  return '<details class="rf-air"><summary>查看每轮空投清单</summary>'+air.map(a=>
    '<div><span>'+esc(a.round)+'</span><div class="rf-stock">'+a.items.map(chip).join('')+
    '</div><span>负重 '+esc(a.weight)+'</span></div>').join('')+
    '<p>还可以拾取这里被丢弃的道具，不能超过自身负重。</p></details>';
}
export function roomFacts(id,preview=false){
  if(!ids.includes(id))return '';
  const info=rooms.get(id);
  if(!info&&name(id))return '';
  const title=preview?'<strong>'+esc(id)+' '+esc(name(id))+'</strong>':'';
  const badge=!info?(spawn.includes(id)?'出生点 · 普通房':'普通房'):
    id==='202'?'空投任选 1 份':info.limit==='0'?'功能房':'最多抽 '+esc(info.limit)+' 张';
  const description=id==='B701'?'抽取此前各轮的死亡玩家遗物。':
    id==='B503'?'禁用金条。非垃圾道具最多保留 2 张。':
    info?info.effect:'不可抽卡，可从传送室抵达。';
  const show=info?.items.length?'<div class="rf-label">初始物资</div><div class="rf-stock">'+info.items.map(chip).join('')+'</div>':
    id==='202'?airdrops():'';
  return '<section class="room-facts" data-room-facts="'+id+'"><div class="rf-summary">'+title+
    '<b>'+badge+'</b></div><p>'+esc(description)+'</p>'+show+'</section>';
}
