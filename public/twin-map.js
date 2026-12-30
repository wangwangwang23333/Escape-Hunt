import {esc} from './shared.js';
import {roomNumber} from './twin-rooms.js';

// One coordinate system for the floor bands, links and the 48 room buttons.
// As in the classic schematic, links describe a route, never grant a move.
const floors=[8,7,6,5,4,3,2,1];
const towers=['W','E'];
const left=[60,207,354,558,705,852];
const tileWidth=132;
const column=id=>(id[0]==='W'?0:3)+Number(id[2])-1;
const height=floor=>(8-floor)*100;
const edge=(a,b)=>a<b?a+b:b+a;

function diagram(now,gas,vote,route,shadow){
  const walked=new Set(route.slice(1).map((id,i)=>edge(route[i],id)));
  function link(a,b,kind,d){
    const active=walked.has(edge(a,b));
    return '<path class="sm-link '+kind+(active?' active':'')+'" d="'+d+'"/>';
  }
  let bands='',links='';
  for(const n of floors){
    const y=height(n)+50;
    for(const side of towers){
      const zone=side+n,x=left[side==='W'?0:3];
      const status=gas.has(zone)?' danger':vote.has(zone)?' selected':'';
      bands+='<rect class="sm-band'+status+'" x="'+(x-8)+'" y="'+(y-44)+'" width="442" height="88" rx="12"/>';
      for(let i=1;i<=3;i++){
        const a=zone+i,cx=left[column(a)]+tileWidth/2;
        if(i<3)links+=link(a,zone+(i+1),'same','M'+(cx+60)+' '+y+'h27');
        if(n===1)continue;
        const b=side+(n-1)+i;
        if(i===2){
          links+=link(a,b,'stair','M'+(cx-8)+' '+(y+33)+'v34m16 0v-34m-16 13h16m-16 8h16');
        }else if(shadow||walked.has(edge(a,b))){
          links+=link(a,b,'tw-ghost','M'+cx+' '+(y+34)+'v32');
        }
      }
    }
    if(now.bridges.includes(n)){
      const track='M482 '+(y-10)+'h80m0 20h-80m14 0v-20m13 0v20m13 0v-20m13 0v20m13 0v-20';
      links+=link('W'+n+'3','E'+n+'1','bridge'+(now.extra===n?' tw-extra':''),track);
    }
  }
  return '<svg class="tw-links" viewBox="0 0 1000 800" preserveAspectRatio="none" aria-hidden="true">'+bands+links+'</svg>';
}

const bolt='<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M9 1H4L2 9h5l-1 6 8-10H8z"/></svg>';
const markers={
  power:['通电',bolt],bounty:['悬赏','赏'],out:['发船','出'],in:['靠岸','到'],
  empty:['库存已空','空'],fight:['战斗','战'],drain:['暗影吸血','吸']
};
const tag=key=>'<i class="tw-mark tw-'+key+'">'+markers[key][1]+'</i>';
function legend({gas,vote,near,shadow,extra,marks,rooms}){
  const item=(type,label)=>'<span class="'+type+'">'+label+'</span>';
  return '<div class="tw-key">'+
    item('tw-stair-key','楼梯')+item('tw-bridge-key','通桥')+
    (extra?item('tw-extra-key','加桥'):'')+(shadow?item('tw-shadow-key','穿楼'):'')+
    (near?item('tw-near-key','可达'):'')+(gas.size?item('tw-gas-key','毒区'):'')+
    (vote.size?item('tw-vote-key','已投'):'')+
    Object.keys(markers).filter(k=>k!=='in'&&marks.has(k)).map(k=>item('tw-icon-key',tag(k)+(k==='out'?tag('in')+'渡轮':markers[k][0]))).join('')+
    [...rooms].filter(([,list])=>list.length>6).map(([id,list])=>
      item('tw-overflow',esc(roomNumber(id))+' · '+esc(list.map(p=>p.seat).sort((a,b)=>a-b).join('、'))+' 号')).join('')+
    '</div>';
}

// A row (or half-row) is one target, including the space between the rooms.
// Use the same canonical W/E keys as the engine, including older mixed saves.
function ballotRows(v,votes){
  const available=new Set(globalThis.Twins.voteOptions(v)),split=v.rules.gas;
  return floors.map(n=>(split?towers:['W']).map(side=>{
    const zone=side+n,allowed=available.has(zone),chosen=votes.has(zone);
    const label=(split?(side==='W'?'西塔 ':'东塔 '):'')+n+' 层'+(allowed?'':' · 有毒');
    return '<button type="button" class="tw-zone'+(split?' tw-zone-'+side:'')+'" style="--y:'+height(n)/8+'%" '+
      (allowed?'data-act="twinCast" data-id="'+zone+'"':'disabled')+
      ' aria-pressed="'+chosen+'" aria-label="'+label+'">'+label+'</button>';
  }).join('')).join('');
}

// Engine ids are dense but the real table can be seated at 2, 5, 11, ...
function occupants(turns,seats,focus){
  const byRoom=new Map();
  for(const t of turns){
    const seat=seats.find(p=>p.id===t.id)?.seat;
    if(!seat)continue;
    if(!byRoom.has(t.loc))byRoom.set(t.loc,[]);
    const player={seat,shadow:t.shadow,picked:t.id===focus};
    if(player.picked)byRoom.get(t.loc).unshift(player);
    else byRoom.get(t.loc).push(player);
  }
  return byRoom;
}
function badges(people){
  if(!people.length)return '';
  const count=people.length,shown=count>6?people.slice(0,5):people;
  return '<span class="tw-badges">'+shown.map(p=>'<b class="'+(p.shadow?'is-shadow ':'')+
    (p.picked?'is-picked':'')+'">'+p.seat+'</b>').join('')+
    (count>6?'<b>+'+(count-shown.length)+'</b>':'')+'</span>';
}

export function twinMap(v,{compact=false,from='',to='',path=[],reachable=[],spawn=false,replay=-1,focus=0,vote='',ballot=false}={}){
  const T=globalThis.Twins,board=T.board(v.rules);
  // On the report screen the engine has already prepared tomorrow's map.
  // Positions stay private until the finished game supplies a replay.
  const frame=v.ended?v.replay?.[replay]??v.replay?.at(-1):null;
  const report=v.stage==='report'?v.results?.at(-1):null;
  const state=frame??report??v,now=state.now,gas=new Set(state.gas);
  const round=state.round,building=spawn||v.stage==='build';
  const turns=frame?.turns??[],rooms=occupants(turns,v.seats,focus);
  const selected=frame?turns.find(t=>t.id===focus):report;
  if(frame||report){
    from=selected?.from||'';
    to=selected?.loc||'';
    path=selected?.path||[];
  }
  const route=[from,...path].filter((id,i)=>id&&(!i||id!==from));
  const near=new Set(reachable);
  const shadow=v.rules?.shadowPaths&&(frame?selected?.wasShadow:!report&&!building&&v.me?.shadow);
  const sites=new Set(round===1&&!building&&!report&&!frame?v.opening?.sites:[]);
  const votes=new Set(!vote?[]:v.rules?.gas===false?towers.map(side=>side+vote[1]):[vote]);
  const empty=new Set(frame||report?[]:v.empty);
  const events=new Map(),marks=new Set();
  for(const text of report?.news??[]){
    const event=/^([WE][1-8][1-3]) (战斗|乱斗|暗影吸血)$/.exec(text);
    if(event)events.set(event[1],event[2]==='暗影吸血'?'drain':'fight');
  }
  const tiles=T.ids.map(id=>{
    const room=board[id],zone=id.slice(0,2),stair=id[2]==='2',danger=gas.has(zone);
    const start=building&&T.spawn.includes(id),shared=sites.has(id),people=rooms.get(id)??[];
    const step=route.indexOf(id),picked=id===to||(!to&&id===from);
    const status=picked?'focus':step>=0?'visited':near.has(id)?'near':'';
    const name=start?'出生点':shared?'多人出生':room?.name||'';
    const flags=[now.power?.includes(id)&&'power',id===now.ferry?'out':T.docks[now.ferry]===id?'in':'',
      now.bounties?.includes(id)&&'bounty',empty.has(id)&&'empty',events.get(id)].filter(Boolean);
    flags.forEach(k=>marks.add(k));
    const number=roomNumber(id);
    const title=[number,name|| (stair?'楼梯':'走廊'),danger&&(room?.kind==='shelter'?'毒区内免毒':'毒区'),
      votes.has(zone)&&'投毒选择',...flags.map(k=>markers[k][0]),near.has(id)&&'可达',
      step===0?'出发点':step>0?'第 '+step+' 步':'',id===to&&'已选',
      ...people.map(p=>p.seat+' 号'+(p.shadow?'暗影':''))].filter(Boolean).join('，');
    const classes=['tw-room','sm-node',room?'facility':'plain',start||shared?'start':'',
      danger?(room?.kind==='shelter'?'cleared':'gas'):'',votes.has(zone)?'tw-vote':'',status,
      people.length?'tw-occupied':'',people.length>3?'tw-crowd':''].filter(Boolean).join(' ');
    const style='--x:'+left[column(id)]/10+'%;--y:'+height(+id[1])/8+'%';
    const stop=step===0?'起':step>0?step:'';
    const tile=ballot?'span role="img"':'button type="button" data-act="twinRoom" data-room="'+id+'" aria-pressed="'+picked+'"';
    return '<'+tile+' class="'+classes+'" style="'+style+'" aria-label="'+esc(title)+'" title="'+esc(title)+'">'+
      '<span class="sm-face"><b class="sm-number">'+esc(number)+'</b>'+
      (name?'<span class="sm-name">'+esc(name)+'</span>':'')+badges(people)+
      (stop?'<i class="tw-stop">'+stop+'</i>':'')+
      (flags.length?'<span class="tw-marks">'+flags.map(tag).join('')+'</span>':'')+'</span>'+(ballot?'</span>':'</button>');
  }).join('');
  const labels=floors.map(n=>'<span class="sm-floor'+(towers.every(t=>gas.has(t+n))?' danger':'')+
    (towers.every(t=>votes.has(t+n))?' chosen':'')+'" style="--y:'+height(n)/8+'%">'+n+'F</span>').join('');
  return '<section class="tw-map'+(compact?' tw-compact':'')+(ballot?' tw-voting':'')+(near.size?' tw-moving':'')+'" aria-label="双塔地图">'+
    '<div class="tw-towers"><b>西塔</b><b>东塔</b></div>'+
    '<div class="tw-grid">'+diagram(now,gas,votes,route,shadow)+labels+tiles+(ballot?ballotRows(v,votes):'')+'</div>'+
    legend({gas,vote:votes,near:near.size,shadow,extra:now.extra,marks,rooms})+'</section>';
}
