import {esc} from './shared.js';
import {ids,byFloor,name} from './routes.mjs';
import {diagram,W,H} from './schematic.js';

const floors=Object.keys(byFloor);
const noPublicRoom=new Set(['房间效果已结算','房间效果无公开项目']);
export function roomLine(line,personal,rows){
  if(!noPublicRoom.has(line))return line;
  if(personal?.room)return 'B202 手术室 · '+personal.room;
  if(!Array.isArray(rows))return '房间效果 · 手术结果仅通知当事人';
  const changes=rows.filter(r=>r?.delta).length;
  return '房间效果 · '+(changes?changes+' 人生命变化':'全员生命持平');
}

// The public board never calls this function. No location is stored by the
// reader. The server captures it before a new shadow moves to the morgue.
export function personalRecap(s){
  if(!s.me||s.me==='host'||!s.players?.some(p=>p.id===s.me))return null;
  const sheet=s.sheet, plan=sheet?.plan, saved=plan?.recap;
  if(!sheet)return null;
  const clearedGas=sheet.clearedGas?.filter(id=>ids.includes(id));
  if(saved)return saved.round===s.round&&ids.includes(saved.location)?{...saved,clearedGas}:null;
  // In older rooms the route is retained but the individual step deltas
  // weren't saved. Never infer them from final HP, equipment or earlier logs.
  const location=plan?.path?.at(-1)||(!sheet.shadow?sheet.location:'');
  return ids.includes(location)?{location,clearedGas}:null;
}

export function mapFrame(index,text,hazards,personal){
  if(index!==1&&index!==4)return null;
  const duels=[],melees=[],other=[];
  let gas=[],added=[];
  if(index===1){
    for(const line of text.split('；')){
      const hit=/^(B?\d{3}) (战斗|乱斗)$/.exec(line);
      if(hit&&ids.includes(hit[1]))(hit[2]==='战斗'?duels:melees).push(hit[1]);
      else other.push(line);
    }
  }else{
    const prefix='新增毒气楼层 · ';
    if(text.startsWith(prefix)){
      const list=text.slice(prefix.length).split('、');
      if(!list.every(f=>floors.includes(f)))return null;
      added=list;
    }else if(text!=='没有新增毒气楼层')return null;
    gas=floors.filter(f=>added.includes(f)||(Array.isArray(hazards)&&hazards.includes(f)));
  }
  const mine=personal?.location||'';
  return {duels,melees,other,gas,added,mine,detail:(index===1?personal?.combat:personal?.gas)||'',
    ...(index===4&&personal?.clearedGas?.length?{clearedGas:personal.clearedGas}:{})};
}

function key(kind,label,list){
  return list.length?'<span class="rc-key '+kind+'">'+label+' <b>'+list.join('、')+'</b></span>':'';
}
export function recapMap(frame,index,round,large=false){
  const map=frame.map;
  const {duels,melees,other,gas,added,mine,detail}=map;
  const battle=index===1;
  const previous=gas.filter(f=>!added.includes(f));
  const legend=battle?
    key('duel','战斗',duels)+key('melee','乱斗',melees)+other.map(l=>'<span>'+esc(l)+'</span>').join(''):
    (key('fresh','新增',added)||'<span>无新增毒区</span>')+key('prior','已有',previous)+key('cleared','已解毒',map.clearedGas||[]);
  const me=mine?'<div class="rc-mine"><b>我在 '+esc(mine)+' '+esc(name(mine))+'</b>'+
    (detail?'<span>'+esc(detail)+'</span>':'')+'</div>':'';
  const damage=[1,2,2,3,3,4][Math.min(5,Math.max(0,round-1))];
  const svg='<svg class="rc-plan" aria-hidden="true" viewBox="0 -9 '+(W+10)+' '+(H+10)+'">'+diagram({recap:map})+'</svg>';
  const art=large?'<div class="rc-pan">'+svg+'</div>':
    '<button type="button" class="rc-expand" data-recap="zoom" aria-label="放大'+frame.title+'地图">'+svg+
    '<svg aria-hidden="true" class="rc-enlarge" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 4h6v6M4 14v6h6M20 4l-6 6M4 20l6-6"/></svg></button>';
  return '<div class="rc-geo '+(battle?'rc-fights':'rc-fumes')+'">'+art+
    '<div class="rc-facts"><div class="rc-keys">'+legend+'</div>'+
    (!battle&&gas.length?'<small>本轮基础伤害 '+damage+' 血</small>':'')+me+'</div></div>';
}
