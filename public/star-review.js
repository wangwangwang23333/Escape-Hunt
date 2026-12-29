import {seatColor,starBoard,mineName} from './star-board.js';
import {starStage,coord} from './star-rules.js';
import {nextSpeed} from './star-auto.js';
import {esc,btn,num,icon,seat} from './shared.js';

export const badge=n=>'<b class="sd-number" style="--seat:'+seatColor(n)+'">'+num(n)+'</b>';
const pages={rank:'最终排名',awards:'成就总结',replay:'对局回放'};
const initial=()=>({tab:'rank',index:0,playing:false,speed:1});
const command=(act,id,text,attrs='')=>btn(act,text,'','','data-id="'+id+'" '+attrs);
const name=p=>esc(p.bot?p.name.replace(/^人机[·\s]+/,''):p.name);
const medal='<svg class="sr-medal" viewBox="0 0 80 80" fill="none" aria-hidden="true">'+
  '<path d="M40 4 70 22V57L40 76 10 57V22Z" fill="currentColor" fill-opacity=".09" stroke="currentColor" stroke-width="2"/>'+
  '<circle cx="40" cy="40" r="21" stroke="currentColor" stroke-opacity=".55"/>'+
  '<ellipse cx="40" cy="40" rx="37" ry="11" transform="rotate(-32 40 40)" stroke="currentColor" stroke-width="2"/>'+
  '<path d="M40 16 45 35 61 40 45 45 40 64 35 45 19 40 35 35Z" fill="currentColor"/><circle cx="40" cy="40" r="3" fill="#12243b"/></svg>';
// Keep the player's seat color while giving different achievements distinct silhouettes.
const insignia={
  星域之主:'M22 28l10 8 8-13 8 13 10-8-5 21H27zM29 55h22',
  探路先锋:'M25 54l9-20 21-9-9 20zM34 34l12 11',
  舰队指挥官:'M23 42l17-15 17 15-17-6zM23 55l17-12 17 12',
  深空侦察员:'M19 40q21-28 42 0-21 28-42 0M46 40a6 6 0 1 1-12 0 6 6 0 0 1 12 0',
  航线清障员:'M24 30l16-6 16 6v10q0 10-16 18-16-8-16-18zM32 40l6 6 11-12',
  长驱直入:'M44 21 25 43h13l-3 16 20-24H42z',
  连片高手:'M24 24h13v13H24zM43 43h13v13H43zM24 43h13v13H24zM43 24h13v13H43z',
  星际开拓者:'M27 56V25l28 4-6 7 6 8-28-3',
  持续远征:'M24 35a17 17 0 1 1 1 13M22 24v12h12M40 30v10l8 6',
  末轮冲刺:'M23 50l14-10-14-10m16 20 14-10-14-10',
  边境守卫:'M26 52l4-15h20l4 15zM30 37l-6-10m16 10V22m10 15 6-10',
  险地探索者:'M40 21l5 12 14-2-10 10 6 13-15-7-15 7 6-13-10-10 14 2z'
};
function emblem(title){
  if(!Object.hasOwn(insignia,title))return medal;
  return '<svg class="sr-medal" viewBox="0 0 80 80" fill="none" stroke="currentColor" aria-hidden="true">'+
    '<path d="M40 4 70 22V57L40 76 10 57V22Z" stroke-width="2" fill="currentColor" fill-opacity=".09"/>'+
    '<path d="M16 34v-9l8-5m32 0 8 5v9m0 12v8l-8 5m-32 0-8-5v-8" stroke-opacity=".65" stroke-width="2"/>'+
    '<path d="'+insignia[title]+'" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/></svg>';
}
function awards(s){
  const {achievements,events}=s.star.review;
  const first=a=>seat(s,a.seat).id===s.me?1:0;
  const cards=s.me?[...achievements].sort((a,b)=>first(b)-first(a)):achievements;
  return '<section class="sr-awards" aria-label="个人成就">'+cards.map(a=>{
    const p=seat(s,a.seat),e=events[a.index];
    return '<article class="box sr-award'+(s.me&&p.id===s.me?' sr-me':'')+'" style="--seat:'+seatColor(a.seat)+'">'+
      '<div>'+emblem(a.title)+'<div><strong>'+num(a.seat)+'　'+name(p)+(s.me&&p.id===s.me?' · 我':'')+'</strong><h2>'+esc(a.title)+'</h2></div></div>'+
      '<p>'+esc(a.text)+'</p><footer><span>占领 '+a.claims+'　失守 '+a.losses+'　触雷 '+a.hits+'</span>'+
      command('srJump',a.index,icon('play')+'回看','aria-label="回看 '+num(a.seat)+' 号第 '+e.round+' 轮的成就"')+'</footer></article>';
  }).join('')+'</section>';
}

export function flashBoard(root,type,event){
  if(!['claim','car','blast'].includes(type)||typeof matchMedia!=='function'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const grid=root.querySelector('.sb-grid');
  if(!grid)return;
  const cells=grid.querySelectorAll('.sb-cell');
  for(const i of type==='blast'?event.blast||[event.cell]:[event.cell]){
    cells[i]?.animate?.(type==='blast'?
      [{background:'#ffecc0',filter:'brightness(1.5)'},{background:'#ee6545',boxShadow:'0 0 24px #ff7345'},{}]:
      [{transform:'scale(.78)',filter:'brightness(1.9)'},{transform:'scale(1.06)'},{}],
      {duration:type==='blast'?720:330,easing:'ease-out'});
  }
}

const mineText=({kind,cells,target},short=false)=>
  (short?mineName(kind)[0]:mineName(kind).replace('地雷','雷'))+' '+cells.map(coord).join('、')+
  (target!=null?' → '+coord(target):'');
const mineLine=(e,short=false)=>e.placements?.length?e.placements.map(m=>mineText(m,short)).join(' · '):'未记录雷位';
function roundMines(events,round){
  const rows=[];
  events.forEach((e,index)=>{
    if(e.round===round&&e.type==='mine')rows.push({seat:e.seat,placements:e.placements,index});
  });
  return rows;
}
// Keep every surviving mine on the board. Highlight only this step's additions.
function placementLayer(e){
  const cells=[];
  const added=new Set(e.placements?.flatMap(m=>m.cells));
  for(const m of e.mines||[])for(const i of m.cells)(cells[i]??=[]).push(m);
  return cells.map((stack,i)=>{
    const first=stack[0],same=stack.every(m=>m.owner===first.owner);
    const mark=stack.length===1?first.owner+mineName(first.kind)[0]:'叠'+stack.length;
    const hint=stack.map(m=>m.owner+' 号 '+mineText(m)).join('，');
    return {seat:same?first.owner:0,mark,hint,active:added.has(i)};
  });
}
function frameMap(events,index){
  const e=events[index],path=[];
  for(let i=index;i>=0;i--){
    const step=events[i];
    if(step.seat!==e.seat||!['claim','lens'].includes(step.type))break;
    if(step.type==='claim')path.push(step.cell);
  }
  const sweep=e.type==='robot'?e.board.flatMap((_,i)=>(e.axis==='row'?Math.floor(i/12):i%12)===e.line?[i]:[]):null;
  const g={board:e.board,blast:e.blast||[],scan:e.type==='lens'?e:null,path,sweep,carPath:e.type==='car'?[e.cell]:[]};
  if(e.type==='blast')g.beforeBlast=events[index-1]?.board;
  const target=e.placements?.find(m=>m.target!=null)?.target;
  return starBoard({star:g},{focus:e.cell??target,placements:placementLayer(e)});
}
function mineSummary(mines){
  const groups=new Map();
  for(const m of mines){
    const label=m.owner+'号'+mineName(m.kind).slice(0,2)+'雷'+(m.target!=null?' → '+coord(m.target):'');
    groups.set(label,(groups.get(label)||0)+1);
  }
  return Array.from(groups,([label,n])=>label+(n>1?' ×'+n:'')).join('、');
}
function headline(s,index,rows){
  const {events}=s.star.review,e=events[index];
  const actor=e.seat?seat(s,e.seat):null;
  let title=e.text;
  if(e.type==='mine')title=mineLine(e);
  if(e.type==='discuss'&&rows.length){
    const recorded=rows.filter(row=>row.placements?.length);
    title=recorded.length?'本轮新埋 · '+recorded.length+' 人 · '+recorded.reduce((n,row)=>n+row.placements.length,0)+' 枚':'本轮未记录雷位';
    if(recorded.length&&recorded.length<rows.length)title+='（部分记录）';
  }
  const totals=Array.isArray(e.mines)?
    '在场 '+e.mines.length+' 枚 · 覆盖 '+new Set(e.mines.flatMap(m=>m.cells)).size+' 格':'雷位记录不全';
  const detail=[];
  if(e.detonated?.length)detail.push('引爆 '+mineSummary(e.detonated));
  if(e.removed?.length)detail.push((e.type==='claim'?'排雷手拆除':'清除')+' '+e.removed.length+' 枚');
  if(e.type==='blast'){
    const losses=new Map();
    events[index-1]?.board.forEach((n,i)=>{
      if(n&&!e.board[i])losses.set(n,(losses.get(n)||0)+1);
    });
    if(losses.size)detail.push(Array.from(losses,([n,count])=>n+'号失 '+count+' 格').join('、'));
  }
  if(e.type==='order'&&e.stage==='mine'&&e.mines&&events[index-1]?.mines?.some(m=>m.kind==='spore')){
    detail.push('孢子扩散 · 新增 '+(e.mines.length-events[index-1].mines.length)+' 枚普通雷');
  }
  if(e.type==='mine'&&e.placements?.length)detail.push('亮框为本次新埋，点雷格查看详情');
  if(e.type==='discuss')detail.push('「4普」为 4 号的普通雷，「叠3」为同格 3 枚');
  return '<div><b>第 '+e.round+' 轮 · '+(e.type==='blast'?'触雷':starStage(e))+'</b>'+
    (actor?'<strong style="color:'+seatColor(e.seat)+'">'+num(e.seat)+'　'+name(actor)+'</strong>':'')+
    '</div><h2>'+esc(title)+'</h2><p class="sr-totals">已占 '+e.board.filter(Boolean).length+' 格 · '+totals+'</p>'+
    '<p class="sr-effect">'+esc(detail.join(' · '))+'</p><p class="sr-inspect" role="status"></p>';
}
function moments(s,index,rows){
  const {events}=s.star.review;
  if(rows.length&&['mine','discuss'].includes(events[index].type)){
    return rows.map(e=>command('srJump',e.index,badge(e.seat)+'<span><strong>'+name(seat(s,e.seat))+'</strong>'+
      '<span>'+esc(e.index>index?'待埋雷':mineLine(e,true))+'</span></span>','data-kind="placement"'+
      (e.index===index?' aria-current="step"':''))).join('');
  }
  const start=Math.max(0,Math.min(events.length-6,index-2));
  return events.slice(start,start+6).map((e,i)=>command('srJump',start+i,
    '<b>'+num(start+i+1)+'</b><span>'+esc(start+i<=index&&e.placements?.length?e.seat+' 号 · '+mineLine(e,true):e.text)+'</span>',
    'data-kind="'+e.type+'"'+(start+i===index?' aria-current="step"':''))).join('');
}
const playLabel=(r,max)=>r.playing?icon('pause')+'暂停':icon('play')+(r.index===max?'重播':'播放');
const at=(r,max)=>'<b>'+(r.index+1)+'</b> / '+(max+1);
function timeline(s,r){
  const {events}=s.star.review,e=events[r.index],max=events.length-1;
  const blasts=events.filter(o=>o.type==='blast').length;
  const rows=roundMines(events,e.round);
  return '<div class="sd-area"><div class="sr-timeline">'+
    '<section class="sd-map" aria-label="回放星图">'+frameMap(events,r.index)+'</section>'+
    '<section class="sr-player box"><div class="sd-orbit sr-head" data-kind="'+e.type+'">'+headline(s,r.index,rows)+'</div>'+
    '<div class="sr-controls"><div class="sr-rounds">'+[...new Set(events.map(e=>e.round))].map(n=>command('srRound',n,'第 '+n+' 轮',e.round===n?'aria-current="step"':'')).join('')+
    (blasts?btn('srBlast','触雷 × '+blasts,'','alert','title="跳至下次触雷，末次后从头查找"'):'')+'</div>'+
    '<div class="sr-range"><input type="range" data-sr-range min="0" max="'+max+'" value="'+r.index+'" aria-label="回放进度"><span>'+at(r,max)+'</span></div>'+
    '<div class="sr-transport">'+btn('srPrev','上一步','','back',!r.index?'disabled':'')+
    btn('srPlay',playLabel(r,max),'primary')+btn('srNext','下一步','','next',r.index===max?'disabled':'')+
    btn('srSpeed',r.speed+'×','','','title="切换回放速度"')+'</div></div>'+
    '<div class="sr-list">'+moments(s,r.index,rows)+'</div></section>'+
    '</div></div>';
}

function results(s,phone=false){
  const own=s.me&&s.star.ranks.find(r=>seat(s,r.seat).id===s.me);
  const rows=s.star.ranks.map(r=>{
    const p=seat(s,r.seat);
    const tag=phone?'summary':'div';
    const breakdown='<span>'+r.land+'</span><span>'+r.largest+'</span><span>+'+r.bonus+'</span>';
    const row='<'+tag+' class="sd-rank'+(r===own?' sd-mine':'')+'"><b>'+r.rank+'</b><div>'+badge(r.seat)+'<strong>'+esc(p.name)+'</strong></div>'+
      (phone?'':breakdown)+'<b>'+r.total+'</b><span>'+r.gold+'</span><b>'+r.points+'</b></'+tag+'>';
    return phone?'<details data-seat="'+r.seat+'">'+row+'<p>占领 '+r.land+' 格 · 最大连片 '+r.largest+' 格 · 奖励 +'+r.bonus+' 格</p></details>':row;
  }).join('');
  if(phone){
    const mine=own?'第 '+own.rank+' 名 · '+own.total+' 格 · '+own.points+' 金魔方积分':'最终排名';
    return '<section class="box sd-result sr-standings" aria-label="最终排名"><div class="sd-orbit"><h2>'+mine+'</h2></div>'+
      '<div class="sd-rank sd-rank-key"><span>名次</span><span>玩家</span><span>总格</span><span>金币</span><span>积分</span></div>'+
      rows+'</section>';
  }
  return '<section class="box sd-result"><div class="sd-orbit"><h2>最终排名</h2><p>按总格数排名，同分比剩余金币</p></div>'+
    '<div class="sd-rank sd-rank-key"><span>名次</span><span>玩家</span><span>占领</span><span>连片</span><span>奖励</span><span>总格</span><span>金币</span><span>积分</span></div>'+
    rows+'<p>最大连片第一名 +3 格，第二名 +1 格。积分为金魔方积分。</p></section>';
}
export function finalView(s,{review:r=initial(),host},phone=false){
  const has=!!s.star.review;
  const tab=has?r.tab:'rank';
  const tabs=has?'<div class="sr-tabs">'+Object.entries(pages).map(([key,title])=>
    command('srTab',key,title,'aria-pressed="'+(tab===key)+'"')).join('')+'</div>':'';
  const winners=s.star.ranks.filter(p=>p.rank===1);
  const best=winners.length===1?name(seat(s,winners[0].seat))+' · '+winners[0].total+' 格':winners.length+' 人并列第一';
  const heading=tab==='rank'?'<strong>'+medal+best+'</strong>':tab==='awards'?'<strong>'+medal+'个人成就</strong>':'<strong>'+icon('history')+'对局时间线</strong>';
  const sub=has?(host?icon('screen')+'同步到大屏':phone?'':'终局回放'):'旧局仅保留排名和记录';
  const save=host&&has?btn('srSave','保存复盘','','','title="保存含公开昵称、星图、各轮雷位、事件和音乐的离线网页"'):'';
  const summary='<div class="sr-bar">'+(!phone||!has?heading:'')+tabs+(sub?'<small>'+sub+save+'</small>':'')+'</div>';
  const map=tab!=='rank'?'':'<section class="sd-map" aria-label="公开领地">'+starBoard(s)+'</section>';
  const rank=()=>phone?results(s,true)+map:'<div class="sd-area"><div class="sd-columns">'+map+results(s)+'</div></div>';
  const layout=phone?'phone has-dock sd-final':host===false&&tab==='rank'?'sd-desk sd-tv':'sd-desk';
  return '<main class="'+layout+' sr-final" data-phase="ended" data-view="'+tab+'">'+
    summary+(tab==='awards'?awards(s):tab==='replay'?timeline(s,r):rank())+'</main>';
}

// A seek only replaces the board and the captions. The range and transport
// retain touch capture and keyboard focus while a frame is being painted.
function refresh(root,s,r){
  const $=selector=>root.querySelector(selector);
  const input=$('[data-sr-range]');
  if(!input)return;
  const {events}=s.star.review,max=events.length-1,e=events[r.index];
  const rows=roundMines(events,e.round);
  $('.sr-timeline .sd-map').innerHTML=frameMap(events,r.index);
  $('.sr-head').innerHTML=headline(s,r.index,rows);
  $('.sr-head').dataset.kind=e.type;
  const list=$('.sr-list');
  list.innerHTML=moments(s,r.index,rows);
  const current=list.querySelector('[aria-current]');
  list.scrollTop=current?current.offsetTop-(list.clientHeight-current.offsetHeight)/2:0;
  input.value=r.index;
  $('.sr-range span').innerHTML=at(r,max);
  $('[data-act=srPlay]').innerHTML=playLabel(r,max);
  $('[data-act=srPrev]').disabled=!r.index;
  $('[data-act=srNext]').disabled=r.index===max;
  $('[data-act=srSpeed]').textContent=r.speed+'×';
  for(const button of root.querySelectorAll('[data-act=srRound]')){
    if(Number(button.dataset.id)===e.round)button.setAttribute('aria-current','step');
    else button.removeAttribute('aria-current');
  }
}

// The host only transmits transport changes. Screens run the same local clock
// and can catch up after a throttled tab or a reconnect without writing a turn.
export function createReview({root,host,watching,clock,notify,sound,redraw,send}){
  let s,match,r=initial(),timer,anchor,queue=Promise.resolve();
  const events=()=>s.star.review.events;
  const last=()=>events().length-1;
  function sync(state){
    const key=state?.phase==='ended'?state.star?.review?.events.at(-1)?.id:undefined;
    if(match!==key){sound.cancel?.();clearTimeout(timer);r=initial();match=key}
    s=key?state:null;
    return r;
  }
  function broadcast(){
    if(!host||!match)return;
    const packet={match,...r};
    queue=queue.then(()=>match===packet.match&&send(packet))
      .catch(()=>{if(match===packet.match)notify('大屏同步失败，本机可继续回看。')});
  }
  function show(oldTab,cue){
    if(!cue&&!r.playing)sound.cancel?.();
    if(oldTab!==r.tab){
      redraw();
      root.ownerDocument?.defaultView?.scrollTo(0,0);
    }else if(r.tab==='replay')refresh(root,s,r);
    if(cue&&r.tab==='replay'){
      const e=events()[r.index];
      sound.cue(e.type,e);flashBoard(root,e.type,e);
    }
  }
  function tick(){
    if(!s||!r.playing)return;
    const elapsed=Math.max(0,clock()-anchor.at);
    const count=Math.floor(elapsed*r.speed/1000);
    const i=Math.min(last(),anchor.index+count);
    if(i===last())r.playing=false;
    if(i!==r.index){r.index=i;show(r.tab,true)}
    if(r.playing)timer=setTimeout(tick,Math.max(10,(count+1)*1000/r.speed-elapsed));
  }
  function begin(at){
    clearTimeout(timer);
    if(r.tab!=='replay'||r.index===last())r.playing=false;
    if(r.playing){anchor={at,index:r.index};tick()}
  }
  function receive(packet){
    if(!watching||!s||packet.match!==match)return;
    const {index,tab,playing,speed,at}=packet,prev=r.tab;
    const jump=tab==='replay'&&!playing&&(index!==r.index||prev!==tab);
    Object.assign(r,{index,tab,playing,speed});
    show(prev,jump);
    begin(at);
  }
  function pause(){
    if(s&&r.playing){r.playing=false;clearTimeout(timer);show(r.tab,false);broadcast()}
  }
  function action(act,id){
    if(!s)return;
    const prev=r.tab;
    let i;
    switch(act){
      case 'srTab':
        if(!Object.hasOwn(pages,id))return;
        r.tab=id;r.playing=false;break;
      case 'srPlay':
        if(r.index===last())r.index=0;
        r.playing=!r.playing;break;
      case 'srSpeed':r.speed=nextSpeed(r.speed);break;
      case 'srPrev':i=r.index-1;break;
      case 'srNext':i=r.index+1;break;
      case 'srRound':i=events().findIndex(e=>e.round===Number(id));break;
      case 'srInspect':{
        if(r.tab!=='replay')return;
        const cell=Number(id),stack=events()[r.index].mines?.filter(m=>m.cells.includes(cell));
        if(!stack?.length)return;
        pause();
        const info=root.querySelector('.sr-inspect');
        const previous=root.querySelector('.sr-selected');
        const button=root.querySelector('[data-act="srInspect"][data-id="'+cell+'"]');
        previous?.classList.remove('sr-selected');
        if(button===previous)info.textContent='';
        else{
          button.classList.add('sr-selected');
          info.textContent=coord(cell)+' · '+stack.length+' 枚 · '+mineSummary(stack);
        }
        return;
      }
      case 'srBlast':{
        const blast=e=>e.type==='blast';
        i=events().findIndex((e,n)=>n>r.index&&blast(e));
        if(i<0)i=events().findIndex(blast);
        break;
      }
      case 'srJump':case 'srSeek':case 'srScrub':i=Number(id);break;
      default:return;
    }
    if(i!==undefined){
      if(!Number.isInteger(i)||i<0||i>last())return;
      r.index=i;r.tab='replay';r.playing=false;
    }
    begin(clock());
    show(prev,i!==undefined&&act!=='srScrub');
    if(act!=='srScrub')broadcast();
  }
  return {sync,receive,action,pause};
}
