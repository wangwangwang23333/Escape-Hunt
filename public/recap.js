import {MAX_SEATS} from './seats.js';
import {frameTime} from './recap-time.js';
import {esc,num} from './shared.js';
import {highlights,honorsHTML} from './highlights.js';
import {avatar} from './avatars.js';
import {effectHTML} from './effects.js';
import {roomLine,personalRecap,mapFrame,recapMap} from './recap-map.js';
import {hpGrid,stepNames} from './settlement.js';
import {leaderboard} from './standings.js';

const titles=['房间效果','战斗','暗影','火箭筒','毒气','水粮','道具与状态','死亡与复活'];
const colors=['ice','fire','iris','fire','mint','ice','iris','mint'];
const symbols=[
  'M3 21h18M5 21V5l12-2v18M17 6h3v15M13 13v1',
  'M3 3l4 1 12 12-3 3L4 7 3 3Zm11 16 5-5m-2 5 3 3M14 7l3-3 4-1-1 4-3 3M9 15l-4 4m-2 2 2-2m-2-4 6 6',
  'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11ZM17 3v7m-3.5-3.5h7',
  'M5 14l5 5C18 14 21 10 21 3 14 3 10 6 5 14ZM7 11H3l2-4 7-1M13 17v4l4-2 1-7M3 21l3-3M14 10a1 1 0 1 0 0-2 1 1 0 1 0 0 2',
  'M2 8h11a3 3 0 1 0-3-3M5 12h14a3 3 0 1 0-3-3M2 16h11a3 3 0 1 1-3 3',
  'M12 2C8 8 5 11 5 15a7 7 0 0 0 14 0c0-4-3-7-7-13ZM9 15q0 3 3 3',
  'M4 7h16a1 1 0 0 1 1 1v12H3V8a1 1 0 0 1 1-1ZM8 7V4h8v3M9 14h6M12 11v6',
  'M12 21 4 13C-2 6 7 0 12 7c5-7 14-1 8 6ZM5 14h4l2-4 2 6 2-3h5'
];
const trophy='M7 3h10v6a5 5 0 0 1-10 0ZM7 5H3q0 7 5 7m9-7h4q0 7-5 7m-4 2v6m-5 1h10';
const icon=d=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';

// Only the seat page opts into adding its own settlement result.
export function recapData(s,phone=false){
  if(!s?.guided)return null;
  const round=s.round;
  if(s.phase==='ended'){
    const ranks=s.checks?.ranks;
    if(!Array.isArray(ranks)||!ranks.length)return null;
    const groups=new Map();
    for(const {rank,seat,hp,score} of ranks){
      if(![rank,seat,hp,score].every(Number.isInteger)||rank<1||rank>MAX_SEATS||seat<1||seat>MAX_SEATS)return null;
      if(!groups.has(rank))groups.set(rank,[]);
      const person=s.players?.find(p=>p.seat===seat),name=person?.name||'';
      groups.get(rank).push({seat,name,hp,score,face:person?.avatar,shadow:!!s.checks.shadows?.includes(seat)});
    }
    const frames=[...groups].sort(([a],[b])=>b-a).map(([rank,rows])=>({
      title:(rows.length>1?'并列':'')+'第 '+rank+' 名',rank,rows
    }));
    const prizes=highlights(s);
    for(let i=0;i<prizes.length;i+=2)frames.push({title:'本局荣誉',awards:prizes.slice(i,i+2)});
    return {kind:'ended',round,frames};
  }
  const review=s.phase==='review',playing=s.phase==='playback';
  if(!review&&!playing&&!['rations','items','dice'].includes(s.phase))return null;
  const lines=s.checks?.report;
  if(!Array.isArray(lines)|| (review?lines.length!==8:lines.length<5))return null;
  const count=playing?s.playback?.to:review?8:Math.min(6,lines.length);
  if(playing&&(![5,6].includes(count)||count>lines.length))return null;
  const shown=lines.slice(0,count);
  if(shown.some(line=>typeof line!=='string'||!line.trim()))return null;
  // A water/food or item form appears only after the host closes this
  // segment. Keep earlier frames reachable but never auto-play them again.
  const from=playing?s.playback.from:review?s.playedThrough:0;
  const start=Number.isInteger(from)&&from>=0&&from<count?from:0;
  const personal=phone?personalRecap(s):null;
  const first=roomLine(shown[0],personal,s.checks.hpSteps?.[0]);
  const me=phone?s.players?.find(p=>p.id===s.me)?.seat:null;
  const frames=shown.map((text,i)=>{
    const frame={title:titles[i],text:i===0?first:text,
      map:mapFrame(i,text,i===4?s.checks.hazards:null,personal)};
    if(i===7&&s.round===s.rounds)frame.lastRound=true;
    const rows=s.checks.hpSteps?.[i];
    if(Array.isArray(rows)&&rows.length&&rows.length===s.players?.length&&
      s.players.every(p=>rows.some(r=>r?.seat===p.seat&&Number.isInteger(r.hp)&&r.hp>=0&&r.hp<=10&&Number.isInteger(r.delta)))){
      frame.hp=rows;
      if(phone)frame.me=me;
    }
    return frame;
  });
  // Room details stay personal. Don't skip the HP boundary if it changed.
  const skipRoom=first!==shown[0]&&!personal?.room&&!frames[0].hp?.some(row=>row.delta);
  const data={kind:playing?'playback':review?'review':'prior',round,start:start||Number(skipRoom),skipRoom,frames};
  if(me&&frames.at(-1).hp){
    const previous=s.history?.find(h=>h.round===round-1)?.scores||s.checks.opening?.scores||[];
    data.total=frames.at(-1).hp.map(row=>{
      const before=previous.find(r=>r.seat===row.seat);
      const start=before?.score??before?.hp;
      return {...row,delta:Number.isInteger(start)?row.hp-start:0};
    });
  }
  return data;
}

function publicResult(frame,i){
  const {text}=frame;
  if(frame.awards)return honorsHTML(frame.awards);
  if(frame.rows)return '<div class="rc-places">'+frame.rows.map(({seat,name,hp,score,face,shadow})=>
    '<div>'+avatar(seat,shadow,face)+'<b><span class="rc-seat">'+num(seat)+'</span> '+esc(name)+'</b><span>'+hp+' 血</span><strong>'+score+' 分</strong></div>').join('')+'</div>';
  const lines=compactLine(text).split('；');
  if(i===5){
    const groups={交水和粮食:[],交水:[],交粮食:[],免交:[],未交:[]};
    const parsed=lines.map(line=>/^([1-9]|10) 号(交水和粮食|交水|交粮食|免交|未交)$/.exec(line));
    if(parsed.every(Boolean)){
      for(const [,seat,choice] of parsed)groups[choice].push(num(seat));
      const labels=['交齐水粮','只交水','只交粮食','免交','未交'];
      return '<div class="rc-rations">'+Object.values(groups).map((seats,k)=>seats.length?
        '<div><b>'+labels[k]+'</b><span>'+seats.join('、')+' 号</span></div>':'').join('')+'</div>';
    }
  }
  return '<div class="rc-lines">'+lines.map(line=>'<span>'+esc(line).replace(/果汁（([1-6]) 点）/g,'果汁 <b class="rc-roll">$1 点</b>')+'</span>').join('')+'</div>';
}

function progressLabels(index,count){
  return '<div class="rc-labels">'+stepNames.map((name,i)=>i>=count?'<span class="pending">'+name+'</span>':
    '<button type="button" data-recap="step-'+i+'" class="'+(i===index?'current':i<index?'past':'ready')+'"'+
    (i===index?' aria-current="step"':'')+'>'+name+'</button>').join('')+'</div>';
}
function explanation(index,round,text,lastRound){
  const note=[
    '',
    '',
    text==='未发生暗影吸血'?'':'暗影每命中 1 人记 1 点，累计 2 点可复活。使者免疫，本轮全场实际被吸走至少 2 血时回 1 血。',
    text==='无火箭筒袭击'?'':'每次命中，同房存活者各扣 4 血。',
    '新旧毒区基础伤害均为 '+[1,2,2,3,3,4][Math.min(5,Math.max(0,round-1))]+' 血。',
    round===1||!/(未交|交水(?!和)|交粮食)/.test(text)?'':'每缺一项扣 1 血。',
    [text.includes('使用药片')?'药片每张 +2 血':'',text.includes('使用肾上腺素')?(lastRound?'肾上腺素末轮使用无效':'肾上腺素下轮速度 10，生命保底 1'):''].filter(Boolean).join(' · '),
    text.includes('成为暗影')&&!text.includes('本局结束')?'新增暗影下轮从 B701 出发。':''
  ][index];
  return note?'<div class="rc-explain">'+note+'</div>':'';
}
function duration(frame){
  if(frame.awards)return 3600+frame.awards.reduce((sum,a)=>sum+a.seats.length,0)*650;
  if(frame.rows)return 3000+frame.rows.length*650;
  return frameTime(frame.text,frame.map?.detail);
}

// The last position is the original full list, not an additional slide.
export function moveRecap(size,at,action){
  const {index,paused}=at;
  switch(action){
    case 'all':return {index:size,paused:true};
    case 'replay':return {index:0,paused:false};
    case 'prev':return {index:Math.max(0,index-1),paused:true};
    case 'next':return {index:Math.min(size,index+1),paused:true};
    case 'toggle':return index<size?{index,paused:!paused}:at;
    case 'auto':return !paused&&index<size?{index:index+1,paused:index+1===size}:at;
    default:return at;
  }
}

const control=(key,label,disabled=false)=>'<button type="button" data-recap="'+key+'"'+(disabled?' disabled':'')+'>'+label+'</button>';
const shortResults=new Map([
  ['未发生战斗','无战斗'],['未发生暗影吸血','无人被吸血'],
  ['无火箭筒袭击','无人发射'],['没有新增毒气楼层','无新增'],['首轮免交水粮','首轮免交'],['无需上交水粮','免交'],
  ['没有使用公开结算道具','无人使用结算道具']
]);
function compactLine(text){
  return shortResults.get(text)||text.replace(/^房间效果 · /,'').replace(/^发生暗影吸血 · /,'吸血房间 · ');
}
function priorLine(text){
  return compactLine(text).replace(/^火箭筒袭击 · /,'袭击 · ').replace(/^新增毒气楼层 · /,'新增 · ');
}
export function recapHTML(data,at,elapsed=0){
  const {kind,frames,round}=data;
  if(kind==='prior'){
    return '<summary>已结算 '+frames.length+' 步</summary>'+frames.map(({title,text})=>
      '<div><b>'+title+'</b><span>'+esc(priorLine(text))+'</span></div>').join('');
  }
  const {index,paused}=at;
  const frame=frames[index], n=frames.length;
  if(!frame){
    const heading=kind==='playback'?'截至第 '+n+' 步':'本轮结算';
    const grid=hpGrid(data.total,frames.at(-1)?.me,heading+'后的生命和本轮累计变化');
    const summary=grid?'<div class="rc-total">'+heading+'<span>本轮累计变化</span></div>'+grid:'';
    return summary+'<div class="rc-complete"><b>'+(kind==='ended'?'完整排名':kind==='playback'?'已结算 '+n+' 步':'八步明细')+'</b>'+
      control('prev','上一步')+control('replay','重播')+'</div>';
  }
  const tone=frame.awards?'mint':frame.rank?(frame.rank===1?'gold':'ice'):colors[index];
  const time=duration(frame);
  const settlement=kind==='playback'||kind==='review';
  const body=frame.map?recapMap(frame,index,round):
    '<div class="rc-title">'+icon(frame.rank||frame.awards?trophy:symbols[index])+'<strong>'+esc(frame.title)+'</strong></div>'+
    (settlement?effectHTML(index,frame.text):'')+publicResult(frame,index)+(settlement?explanation(index,round,frame.text,frames[7]?.lastRound):'');
  return '<div class="rc-stage rc-'+tone+(paused?' rc-held':'')+'" style="--rc-time:'+time+'ms;--rc-delay:-'+elapsed+'ms">'+
    '<div class="rc-meta">'+(settlement?'<b>第 '+esc(round)+(kind==='playback'?' 轮结算':' 轮回顾')+'</b>':'')+
    (paused?'<span>已暂停</span>':'<span role="status" aria-label="自动播放"></span>')+'<strong>'+num(index+1)+' / '+num(settlement?8:n)+'</strong></div>'+
    (settlement?progressLabels(index,n):'')+
    '<div class="rc-progress" aria-hidden="true">'+(settlement?stepNames:frames).map((_,i)=>'<i class="'+(i<index?'rc-past':i===index?'rc-active':'')+'"></i>').join('')+'</div>'+
    '<div class="rc-content" aria-live="polite" aria-atomic="true">'+body+
    (frame.lastRound?'<div class="rc-explain">先判死亡与复活。存活者每根金条补 1 血，上限 10 血。积分按名次计算。</div>':'')+'</div>'+
    (frame.me?hpGrid(frame.hp,frame.me):'')+
    '<div class="rc-nav">'+control('prev','上一步',index===0)+control('toggle',paused?'继续':'暂停')+
    (index+1<n?control('next','下一步'):'')+control('all','查看全部')+'</div></div>';
}

// Keep local reading progress through re-renders and reloads. No result text,
// participant data, tokens or server actions ever enter browser storage here.
const readers=new WeakMap();
function restore(key,version,data){
  try{
    const saved=JSON.parse(sessionStorage.getItem(key));
    if(saved?.kind===data.kind&&saved.round===data.round&&saved.version===version&&
      Number.isInteger(saved.index)&&saved.index>=0&&saved.index<=data.frames.length&&
      typeof saved.paused==='boolean'&&Number.isFinite(saved.elapsed)&&saved.elapsed>=0){
      return {index:saved.index,paused:saved.paused,elapsed:saved.elapsed};
    }
  }catch{}
}

export function syncRecap(root,state,phone=false,controlClock=null,onFrame=null){
  const old=readers.get(root);
  const data=recapData(state,phone);
  const key='floor:recap:'+state?.code;
  const version=state?.version;
  // Switching a portrait must not restart the ranking reveal on other screens.
  const signature=data&&JSON.stringify(data,(key,value)=>key==='face'?undefined:value);
  const same=old&&old.key===key&&old.signature===signature;
  if(old){
    clearTimeout(old.timer);
    old.shell.remove();
    old.links?.forEach(link=>link.remove());
    old.list?.classList.remove('rc-hidden');
    readers.delete(root);
    if(!same){
      old.frameController?.abort();
      try{sessionStorage.removeItem(old.key)}catch{}
    }
  }
  if(!data)return;
  const prior=data.kind==='prior';
  const list=root.querySelector(prior?'.live .bulletin, .personal > .st-live':data.kind==='ended'?
    '.end-left > .endrows, .personal > .endrows':'.building > .report, .personal > .report');
  if(!list){
    old?.frameController?.abort();
    return;
  }
  const shell=root.ownerDocument.createElement(prior?'details':'section');
  const reader={key,signature,shell,list,frameController:same?old.frameController:null};
  readers.set(root,reader);
  if(prior){
    shell.className='rc-prior';
    shell.open=same?old.shell.open:!list.classList.contains('st-live');
    shell.innerHTML=recapHTML(data);
    list.append(shell);
    return;
  }
  if(data.kind==='review')list.parentElement.querySelector(':scope > .player-card')?.before(list);
  list.before(shell);
  shell.className='rc-reader'+(data.kind==='playback'?' rc-segment':'');
  shell.setAttribute('aria-label',data.kind==='ended'?'名次揭晓':'本轮结算');
  const saved=same?old.position():restore(key,version,data);
  let at=saved||{index:data.start||0,paused:false,elapsed:0};
  let start,wasPaused=at.paused;
  const timed=state.autoAdvance&&['review','playback'].includes(state.phase);
  reader.held=timed&&state.remaining!=null;
  if(reader.held)at.paused=true;
  else if(timed&&same&&old.held)at.paused=false;
  const elapsed=()=>at.elapsed+(at.paused?0:Math.max(0,Date.now()-start));
  reader.position=()=>({...at,elapsed:elapsed()});
  function paint(action){
    clearTimeout(reader.timer);
    if(action||at.paused&&!wasPaused)reader.frameController?.abort();
    wasPaused=at.paused;
    const frame=data.frames[at.index];
    if(!frame)at={index:data.frames.length,paused:true,elapsed:0};
    else at.elapsed=Math.min(at.elapsed,duration(frame));
    start=Date.now();
    const focused=shell.contains(root.ownerDocument.activeElement);
    const focusKey=focused&&root.ownerDocument.activeElement.dataset.recap;
    list.classList.toggle('rc-hidden',!!frame);
    if(!phone&&data.frames.some(f=>f.hp)){
      const board=root.querySelector('.board-view > .lb-panel');
      if(board)board.outerHTML=leaderboard(state,state.me==='host',frame);
    }
    shell.innerHTML=recapHTML(data,at,at.elapsed);
    if(focusKey){
      const next=shell.querySelector('[data-recap="'+focusKey+'"]:not(:disabled)')||
        shell.querySelector('[data-recap="toggle"],[data-recap="replay"]');
      next?.focus({preventScroll:true});
    }
    try{sessionStorage.setItem(key,JSON.stringify({kind:data.kind,round:data.round,version,...at}))}catch{}
    if(frame&&!at.paused)reader.timer=setTimeout(()=>go('auto'),duration(frame)-at.elapsed);
    // One server update can contain several steps. Announce a step only
    // when it actually enters view, never on a redraw or restored position.
    if(action&&frame&&data.kind!=='ended'&&onFrame){
      reader.frameController=new AbortController();
      onFrame(at.index,frame,{...at,action,signal:reader.frameController.signal});
    }
  }
  function go(action){
    if(readers.get(root)!==reader)return;
    if(action==='zoom')return zoom(at.index);
    if(action==='toggle'&&timed&&controlClock&&(!at.paused||reader.held)){
      controlClock(reader.held?'resume':'pause');
      return;
    }
    const step=/^step-([0-7])$/.exec(action);
    const next=step&&Number(step[1])<data.frames.length?{index:Number(step[1]),paused:true}:moveRecap(data.frames.length,at,action);
    if(action==='replay'&&data.skipRoom)next.index=1;
    const changed=next.index!==at.index;
    at={...next,elapsed:action==='toggle'?elapsed():0};
    paint(changed?action:null);
  }
  function zoom(index){
    const frame=data.frames[index];
    if(!frame?.map||readers.get(root)!==reader)return;
    // Zoom belongs to this display. A room-wide pause would rebuild this
    // element on the server echo and immediately dismiss the map.
    if(!at.paused){
      at.elapsed=elapsed();
      at.paused=true;
      paint();
    }
    const popup=root.ownerDocument.createElement('dialog');
    popup.className='rc-zoom';
    popup.setAttribute('aria-label',frame.title+'地图');
    popup.innerHTML='<div class="dialog-head"><h2>第 '+esc(data.round)+' 轮 · '+frame.title+'</h2><button type="button">关闭</button></div>'+
      recapMap(frame,index,data.round,true);
    shell.append(popup);
    popup.querySelector('button').onclick=()=>popup.close();
    popup.addEventListener('close',()=>popup.remove(),{once:true});
    popup.showModal();
    const pan=popup.querySelector('.rc-pan');
    const here=pan.querySelector('.mine')||pan.querySelector('.duel,.melee,.fresh');
    if(here){
      const a=pan.getBoundingClientRect(),b=here.getBoundingClientRect();
      pan.scrollLeft=b.left-a.left+(b.width-a.width)/2;
      pan.scrollTop=b.top-a.top+(b.height-a.height)/2;
    }
  }
  // Open a map straight from the full record without replaying earlier steps.
  reader.links=[];
  for(const index of [1,4]){
    const row=list.children?.[index];
    if(!row||!data.frames[index]?.map)continue;
    const link=root.ownerDocument.createElement('button');
    link.type='button';
    link.className='rc-jump';
    link.textContent='地图';
    link.setAttribute('aria-label','查看'+titles[index]+'地图');
    link.onclick=()=>zoom(index);
    row.append(link);
    reader.links.push(link);
  }
  shell.addEventListener('click',e=>{
    const button=e.target.closest('button[data-recap]');
    if(button&&!button.disabled)go(button.dataset.recap);
  });
  paint(saved?null:'enter');
}
