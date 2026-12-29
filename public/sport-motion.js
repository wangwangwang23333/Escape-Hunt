import {dice,mark,nameplate,raceName} from './sport-art.js';
import {twists,twistHint} from './sport-twists.js';
import {athletes,portalTo} from './sport-rules.js';
import {playbackMs,entrantTime,introEnd,eventTiming,stride,jump,landing,rollTimes,exitTime} from './sport-timing.js';
import {sprite} from './sport-sprites.js';
import {esc,num} from './shared.js';

// Events belong to the command that created them. A reconnect, undo, reset
// or seat change is a snapshot, never a new roll.
function continuous(a,b){
  return a?.sport && b.sport && a.code===b.code && a.me===b.me && a.round===b.round &&
    ['pick','race'].includes(a.sport.stage) && ['race','podium','final'].includes(b.sport.stage) &&
    a.version+1===b.version && b.sport.eventVersion===b.version;
}
export function openingFrame(previous,next){
  if(previous.sport.stage==='race')return previous;
  // At the reveal, only the new public line-up is known. No results or
  // prompts should be visible until start-of-race abilities have played.
  const g=previous.sport;
  const runners=next.sport.runners.map(({id,seat})=>({id,seat,pos:0}));
  return {...previous,sport:{...g,stage:'race',runners,responding:null,current:null,lastDie:null,sprint:false,hog:null}};
}

export function createSportPlayback({read,present,commit,enabled,instant,now=()=>performance.now()}){
  let pending=[],controller,playUntil=0;
  const latest=()=>pending.at(-1)??read();
  function cancel(){
    playUntil=0;
    clear();
  }
  function clear(){
    controller?.abort();
    pending=[];
    controller=null;
  }
  function skip(){
    const end=pending.at(-1);
    clear();
    if(end)commit(end);
  }
  async function run(signal){
    let previous=read();
    while(pending.length){
      const next=pending[0];
      try{
        const reveal=previous.sport.stage==='pick';
        // Preserve every turn. Briefly speed up when several arrive together.
        const catchUp=Math.min(4,Math.max(1,pending.length-1));
        if(reveal||next.sport.events.length)await present(openingFrame(previous,next),next,signal,reveal,catchUp);
      }catch(error){
        if(signal.aborted)return;
        console.warn('运动会动画已跳至最新进度',error);
        skip();
        return;
      }
      if(signal.aborted)return;
      previous=pending.shift();
    }
    controller=null;
    commit(previous);
  }
  function push(next){
    const prev=latest();
    if(prev && prev.code===next.code && prev.me===next.me){
      if(next.version<prev.version)return;
      // A pause/resume on another device changes only the podium clock.
      // Merge it just like a duplicate HTTP/stream delivery during the finish.
      const sameFinish=prev.round===next.round&&prev.sport?.stage==='podium'&&next.sport?.stage==='podium'&&
        prev.sport.eventVersion===next.sport.eventVersion;
      if(controller && (next.version===prev.version||sameFinish)){
        if((next.avatarRevision??0)>=(prev.avatarRevision??0))pending[pending.length-1]=next;
        return;
      }
    }
    const live=continuous(prev,next),animate=live&&enabled();
    // A local skip (including a background host) must not fast-forward
    // the other screens. Start this budget once per command, before painting.
    if(live){
      playUntil=Math.max(playUntil,now())+playbackMs(next.sport,prev.sport.stage==='pick',next.players.every(p=>p.bot));
      if(!animate)instant?.(next);
    }else if(!prev||next.version!==prev.version||next.code!==prev.code||next.me!==prev.me)playUntil=0;
    if(!animate||(!controller&&prev.sport.stage!=='pick'&&!next.sport.events?.length)){
      clear();
      return commit(next);
    }
    pending.push(next);
    if(!controller){
      controller=new AbortController();
      void run(controller.signal);
    }
  }
  return {push,cancel,skip,get delay(){return Math.max(0,playUntil-now())},get active(){return !!controller},get lineup(){return pending[0]}};
}

export function steps(from,to){
  const dir=Math.sign(to-from);
  return Array.from({length:Math.abs(to-from)},(_,i)=>from+(i+1)*dir);
}

function wait(ms,signal){
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const stop=()=>{clearTimeout(timer);reject(signal.reason)};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve()},ms);
    signal.addEventListener('abort',stop,{once:true});
  });
}

export async function introduceRunners(root,signal,cue,speed=1){
  const cards=[...root.querySelectorAll('[data-entrant]')];
  // Leave the previous entries visible while the next runner takes the stage.
  for(const [index,card] of cards.entries()){
    cards[index-1]?.classList.remove('is-on');
    card.classList.add('is-on','is-shown');
    card.scrollIntoView({block:'nearest',behavior:'instant'});
    cue('enter',index,speed,signal);
    await wait(entrantTime(card.dataset.entrant)/speed,signal);
  }
  cards.at(-1)?.classList.remove('is-on');
  await wait(introEnd/speed,signal);
}

export async function animateSport(root,previous,next,signal,cue=()=>{},catchUp=1){
  const stage=root.querySelector('.sp-park');
  if(!stage)return;
  await sequence(stage,previous,next.sport,signal,cue,catchUp);
}

// Six physical faces, with opposite values summing to seven.
const rotations=['','rotateX(0deg)','rotateY(90deg)','rotateX(-90deg)','rotateX(90deg)','rotateY(-90deg)','rotateY(180deg)'];
const landings=[[0,0],[0,0],[0,-90],[90,0],[-90,0],[0,90],[0,180]];
function cube(){
  return '<div class="sp-toss" aria-hidden="true"><div class="sp-cube">'+rotations.slice(1).map((r,i)=>
    '<div style="transform:'+r+' translateZ(calc(var(--size) / 2))">'+dice(i+1)+'</div>').join('')+'</div></div>';
}

function notice(e,g){
  switch(e.type){
    case 'roll':return ['掷骰中','',cube()];
    case 'twist':{
      const card=twists[e.key];
      return [card.name,(card.ongoing?'本场持续 · ':'即时 · ')+card.text,mark('twist')];
    }
    case 'bonus':return [twists[g.twist.key].name,'主移动 '+(e.amount>0?'+':'')+e.amount+' 格',mark('twist')];
    case 'skill':return ['技能发动',e.text,''];
    case 'warp':return ['瞬移','到第 '+e.to+' 格',mark('swap')];
    case 'swap':return ['换位','与'+athletes[e.other].name+'互换',mark('swap')];
    case 'control':return ['交换操控权','与'+athletes[e.other].name+'交换队伍',''];
    case 'finish':return [e.rank===1?'拿下金奖！':'拿下银奖！','',mark('crown')];
    case 'trip':return ['绊倒！','',mark('trip')];
    case 'stand':return ['起身',e.skipped?'绊倒后起身，本回合不移动':'',mark('shoe')];
    case 'out':return ['退出比赛','',''];
    case 'stars':return ['铜星 '+(e.amount>0?'+':'')+e.amount,'',mark(e.amount===2?'double':'star')];
    case 'tile':{
      const n=e.effect, dest=portalTo(n);
      if(dest)return ['双向传送','第 '+e.pos+' 格 → 第 '+dest+' 格',mark('portal')];
      return ['第 '+e.pos+' 格',{trip:'石头',star:'铜星',double:'双星',swap:'旋风'}[n]||
        (n>0?'前进 ':'后退 ')+Math.abs(n)+' 格',mark(n)];
    }
    case 'move':return [e.to>e.from?'前进':'后退','',mark('shoe')];
  }
}

async function sequence(stage,previous,g,signal,cue,catchUp){
  const root=stage.closest('.sp-race');
  const tiles=[...stage.querySelectorAll('.sp-tile')];
  const token=id=>stage.querySelector('[data-runner="'+id+'"]');
  const card=id=>root.querySelector('.sp-runners [data-id="'+id+'"]');
  const seat=id=>+card(id).dataset.team;
  const name=id=>athletes[id].name;
  const owner=team=>previous.players.find(p=>p.seat===team)?.name||'';
  const focus=root.querySelector('.sp-focus');
  const live=root.querySelector('.sp-broadcast span');
  const cast=document.createElement('div');
  cast.className='sp-cast';
  cast.setAttribute('role','status');
  stage.querySelector('.sp-crowd')?.remove();
  stage.append(cast);
  for(const tile of tiles)tile.disabled=true;

  const {speed,duration,pause}=eventTiming(g,catchUp);
  function animate(el,frames,ms,easing='ease-out'){
    return el.animate(frames,{duration:duration(ms),easing});
  }
  const beat=ms=>wait(duration(ms),signal);
  function light(id){
    for(const el of stage.querySelectorAll('.active'))el.classList.remove('active');
    token(id)?.classList.add('active');
    for(const el of root.querySelectorAll('.sp-runners button'))el.classList.toggle('is-on',el===card(id));
    for(const row of root.querySelectorAll('[data-score]'))row.classList.toggle('is-on',+row.dataset.score===seat(id));
    if(focus){
      const team=seat(id);
      focus.querySelector('svg').outerHTML=sprite(id);
      focus.querySelector('span b').textContent=name(id);
      focus.querySelector('.sp-no').dataset.team=team;
      focus.querySelector('.sp-no').textContent=num(team);
      focus.querySelector('strong').textContent=owner(team);
      focus.querySelector('.sp-hint').textContent=previous.sport.sprint?'技能暂停':athletes[id].cue;
    }
  }
  function announce(e){
    const [title,detail,art]=notice(e,g);
    cast.dataset.event=e.type;
    cast.dataset.team=seat(e.id);
    cast.innerHTML='<div class="sp-call">'+sprite(e.id)+'<div><small>'+esc(raceName(owner(seat(e.id))))+' · '+name(e.id)+'</small><b>'+title+
      '</b></div>'+(detail?'<strong>'+esc(detail)+'</strong>':'')+(art?'<div class="sp-symbol">'+art+'</div>':'')+'</div>';
    animate(cast.firstChild,[{transform:'translateY(12%) scale(.91)',opacity:.6},{transform:'scale(1.04)'},{transform:'none'}],225);
    if(live)live.textContent=name(e.id)+' · '+(detail||title);
    if(e.type==='twist'){
      if(live)live.textContent=name(e.id)+' 抽到「'+title+'」';
      stage.querySelector('[data-tile=twist]')?.classList.add('sp-used');
      animate(cast.querySelector('.sp-symbol'),[{transform:'rotateY(-100deg)'},{transform:'rotateY(18deg) scale(1.25)'},{transform:'none'}],540);
    }
  }
  // Use actual cell centres on every beat, including row turns and resize.
  function center(pos){
    const box=tiles[pos].getBoundingClientRect(), origin=stage.getBoundingClientRect();
    return [box.left-origin.left+box.width*.5,box.top-origin.top+box.height*.54];
  }
  function burst(pos,large=false){
    const [x,y]=center(pos);
    const size=tiles[pos].offsetHeight*(large?1.05:.56);
    for(let i=0;i<(large?16:6);i++){
      const a=(i+.5)*2.4,d=size*(.72+i%4*.15);
      const dot=document.createElement('i');
      dot.className='sp-spark';
      dot.style.cssText='left:'+x+'px;top:'+y+'px;background:'+['#fff984','#ff6056','#fff','#75fff4'][i%4];
      stage.append(dot);
      const offset=n=>'translate('+Math.cos(a)*d*n+'px,'+(Math.sin(a)*d*n-size*.24)+'px) rotate('+i*39+'deg)';
      animate(dot,[{transform:offset(.22)},{transform:offset(1),opacity:1},{transform:offset(1.1)+' scale(0)',opacity:0}],large?680:340).onfinish=()=>dot.remove();
    }
  }
  function pack(pos){
    const tile=tiles[pos];
    let group=tile.querySelector('.sp-pack');
    if(!group){
      group=document.createElement('span');
      group.className='sp-pack';
      tile.append(group);
    }
    return group;
  }
  function recount(group){
    group.dataset.n=group.childElementCount;
    group.parentElement.classList.toggle('occupied',!!group.childElementCount);
    if(!group.childElementCount)group.remove();
  }
  function place(id,pos){
    const el=token(id),origin=el.parentElement,target=pack(pos);
    target.append(el);
    recount(origin);
    recount(target);
    const button=card(id);
    button.style.setProperty('--distance',pos/30*100+'%');
    button.querySelector('small').textContent=(el.classList.contains('fallen')?'绊倒 · ':'')+pos+' 格';
    animate(tiles[pos],[{filter:'brightness(1.55)'},{filter:'brightness(1)'}],360);
  }
  // Lift a single piece out of the packed tile. Other occupants stay still,
  // and the piece is re-parented to each square only once its feet land.
  async function travel(e){
    const walk=e.type==='move',path=walk?steps(e.from,e.to):[e.to];
    const ids=e.type==='swap'?[e.id,e.other]:[e.id];
    const pieces=ids.map(id=>{
      const el=token(id);
      const piece=document.createElement('div');
      piece.className='sp-fly';
      piece.classList.toggle('fallen',el.classList.contains('fallen'));
      piece.dataset.team=seat(id);
      piece.innerHTML=sprite(id)+nameplate(seat(id),owner(seat(id)));
      stage.append(piece);
      el.style.visibility='hidden';
      return piece;
    });
    const pace=walk?stride(path.length):jump;
    let start=e.from;
    for(const [i,dest] of path.entries()){
      if(walk){
        cast.querySelector('b').textContent=(dest>start?'前进 ':'后退 ')+(i+1)+' / '+path.length;
        if(live)live.textContent=name(e.id)+' · 第 '+dest+' 格';
      }
      const from=center(start),to=center(dest);
      pieces.forEach((piece,j)=>{
        const [x,y]=j?to:from,[u,v]=j?from:to;
        const arc=tiles[start].offsetHeight*(walk ? .37 : j ? -.57 : .8);
        const lean=Math.sign(u-x)*11;
        const at=(a,b)=>'translate3d('+a+'px,'+b+'px,0)';
        const a=at(x,y),b=at(u,v);
        piece.style.transform=b;
        animate(piece,e.type==='warp'?
          [{transform:a},{transform:a+' rotate(-80deg) scale(0)',offset:.45},{transform:b+' rotate(80deg) scale(0)',offset:.55},{transform:b}]:
          [{transform:a},{transform:at((x+u)*.5,(y+v)*.5-arc)+' rotate('+lean+'deg) scale(1.12)',offset:.41},
           {transform:b+' scale(1.12,.83)',offset:.8},{transform:b}],pace,'linear');
      });
      await beat(pace);
      if(walk)cue('step',i,speed,signal);
      place(e.id,dest);
      if(e.other)place(e.other,start);
      burst(dest);
      start=dest;
    }
    ids.forEach((id,i)=>{token(id).style.visibility='';pieces[i].remove()});
    await beat(landing);
  }
  async function roll(e){
    const [x,y]=landings[e.value],box=cast.querySelector('.sp-cube');
    const end='rotateX('+x+'deg) rotateY('+y+'deg)';
    box.style.transform=end;
    animate(box,[{transform:'rotateX('+(x+530)+'deg) rotateY('+(y+670)+'deg)'},
      {transform:'rotateX('+(x-12)+'deg) rotateY('+(y-15)+'deg)',offset:.87},{transform:end}],rollTimes[0]);
    animate(box.parentNode,[{transform:'translateY(14%) scale(.8)'},{transform:'translateY(-19%) scale(1.16)',offset:.4},
      {transform:'translateY(6%) scale(1.08,.91)',offset:.84},{transform:'none'}],rollTimes[0]);
    await beat(rollTimes[0]);
    cast.querySelector('b').textContent='掷出 '+e.value+' 点';
    if(live)live.textContent=name(e.id)+' · 掷出 '+e.value+' 点';
    await beat(rollTimes[1]);
  }
  function setSeat(id,team){
    const el=token(id),button=card(id);
    button.dataset.team=team;
    button.classList.toggle('sp-mine',previous.players.some(p=>p.id===previous.me&&p.seat===team));
    button.querySelector('b').dataset.team=team;
    button.querySelector('b').textContent=num(team);
    button.querySelector('em').textContent=raceName(owner(team));
    if(el){
      el.dataset.team=team;
      el.querySelector('.sp-tag').outerHTML=nameplate(team,owner(team));
      el.title=num(team)+' 号 '+owner(team)+' · '+name(id);
    }
  }
  async function effect(e){
    const el=token(e.id),pos=e.pos??+el?.closest('.sp-tile').dataset.pos;
    const label=card(e.id).querySelector('small');
    if(tiles[pos]){
      burst(pos,true);
      animate(tiles[pos],[{filter:'brightness(1.45)'},{filter:'brightness(1)'}],650);
    }
    if(e.type==='tile' && portalTo(e.effect)){
      const dest=portalTo(e.effect);
      for(const i of [e.pos,dest])animate(tiles[i],[{filter:'brightness(1.6)'},{filter:'brightness(.9)'},{filter:'brightness(1.5)'},{filter:'none'}],1150);
    }
    if(e.type==='control'){
      const team=seat(e.id);
      setSeat(e.id,seat(e.other));
      setSeat(e.other,team);
      light(e.id);
    }
    if(el){
      if(e.type==='trip'||e.type==='stand'){
        const trip=e.type==='trip';
        el.classList.toggle('fallen',trip);
        label.textContent=(trip?'绊倒 · ':'')+pos+' 格';
        animate(el.querySelector('svg'),[{transform:'rotate('+(trip?0:90)+'deg)'},{transform:'rotate('+(trip?100:-10)+'deg)'},{transform:'rotate('+(trip?90:0)+'deg)'}],510);
      }else if(e.type==='out'){
        animate(el,[{transform:'none'},{transform:'translateY(-70%) rotate(90deg) scale(.1)',opacity:0}],exitTime);
        label.textContent='淘汰';
        await beat(exitTime);
        const group=el.parentElement;
        el.remove();
        recount(group);
      }else{
        if(e.type==='finish')label.textContent=e.rank===1?'冠军':label.textContent==='冠军'?'金银双奖':'亚军';
        animate(el,[{transform:'none'},{transform:'translateY(-35%) scale(1.26) rotate(-9deg)'},{transform:'none'}],540);
      }
    }
    await wait(pause(e),signal);
    if(e.type==='twist'){
      const hint=root.querySelector('.sp-wind');
      if(hint)hint.innerHTML=mark('twist')+twistHint(e.key);
    }
  }
  for(const e of g.events){
    signal.throwIfAborted();
    light(e.id);
    announce(e);
    cue(e.type,0,speed,signal);
    if(e.type==='roll')await roll(e);
    else if(['move','swap','warp'].includes(e.type))await travel(e);
    else await effect(e);
  }
}
