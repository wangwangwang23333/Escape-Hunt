import {esc,icon,num,stages} from './shared.js';
import {isShadow} from './avatars.js';
import {sprite} from './plaza-sprites.js';
import {plazaArt,boothNames} from './plaza-art.js';
import {createVoice,micHelp} from './plaza-voice.js';

const title={square:'语音广场',voted:'行动后等候厅',solo:'独立等候区',...boothNames};
const micIcon='<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6"/></svg>';
const phones='<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 15v-3a9 9 0 0 1 18 0v3"/><rect x="3" y="12" width="5" height="9" rx="2"/><rect x="16" y="12" width="5" height="9" rx="2"/></svg>';
const action=(key,svg,label)=>'<button type="button" data-pz="'+key+'">'+svg+'<span>'+label+'</span></button>';
export function plazaPanel(){
  return '<section class="pz" aria-label="广场与语音">'+
    '<div class="pz-bar"><strong></strong><span class="pz-count"></span><div class="pz-rooms" hidden>'+
    action('lock',icon('lock'),'锁门')+action('exit',icon('open'),'出门')+'</div></div>'+
    '<div class="pz-stage" data-no-swipe tabindex="0" role="group" aria-label="点地面移动，点门进入私聊间，也可用方向键">'+
    '<div class="pz-art"></div><div class="pz-radius"></div><div class="pz-people"></div><div class="pz-doors"></div>'+
    '<div class="pz-target" hidden></div><div class="pz-inset" hidden></div></div>'+
    '<div class="pz-near"></div><div class="pz-audio">'+action('listen',phones,'收听')+action('mic',micIcon,'开麦')+'</div>'+
    '<p class="pz-hint" role="status"></p></section>';
}
const pct=n=>n/4.8+'%';
function place(el,x,y){
  el.style.left=pct(x);
  el.style.top=y/6.3+'%';
}
function text(el,t){if(el.textContent!==t)el.textContent=t}
const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1],
  a:[-1,0],d:[1,0],w:[0,-1],s:[0,1]};

export function createPlazaUI({notify,reference}){
  let game,key,ws,world,panel,retry,backoff=600,offline='',pause=false,voiceState={},lastVoice,notice='',noticeTime;
  const keys=new Set();
  let anim,watchdog,signature='';
  const voice=createVoice({
    send(frame){
      if(!world?.listeners.length || !voiceState.mic || ws?.readyState!==1 || ws.bufferedAmount>6400)return;
      const msg=new Uint8Array(4+frame.byteLength);
      new DataView(msg.buffer).setUint32(0,world.epoch,true);
      msg.set(new Uint8Array(frame),4);
      ws.send(msg);
    },
    change(state){voiceState=state; advertise();refresh()}
  });
  const shown=()=>panel?.isConnected && reference.open;
  const el=selector=>panel.querySelector(selector);
  const button=which=>el('[data-pz="'+which+'"]');
  const person=n=>game?.players.find(p=>p.seat===n);
  function command(t,content={}){
    if(ws?.readyState===1 && world)ws.send(JSON.stringify({t,z:world.z,...content}));
  }
  function advertise(){
    if(!world||world.zone==='solo')return;
    const {listening,mic}=voiceState;
    const value=[world.z,!!listening,!!mic].join('/');
    if(value!==lastVoice){
      lastVoice=value;
      command('voice',{listen:!!listening,mic:!!mic});
    }
  }
  function tell(message){
    if(!shown())return notify(message);
    notice=message;clearTimeout(noticeTime);noticeTime=setTimeout(()=>{notice='';refresh()},2600);
    refresh();
  }
  function updateGate(){
    const own=game?.players.find(p=>p.id===game.me);
    const voted=world?.zone==='voted'||(!world&&game?.sheet?.plan?.vote&&game.finished.includes(own?.seat)&&game.phase!=='ended');
    const label=voted?'等候厅':boothNames[world?.zone]||'广场';
    for(const b of document.querySelectorAll('.phone-dock [data-tab="plaza"]')){
      text(b.querySelector('span'),label);
      b.classList.toggle('pz-live',!!voiceState.mic);
      b.classList.toggle('pz-here',!!own&&!!voted);
      b.setAttribute('aria-label',label+(voiceState.mic?'，正在开麦':''));
    }
  }
  function onWorld(next){
    const old=world;
    const moved=old && old.z!==next.z;
    if(moved){
      // Stop the old microphone before enabling the new audience. In
      // particular, never carry an open private mic back into the square.
      world=null;
      const door=boothNames[next.zone]||boothNames[old.zone];
      const hadMic=voiceState.mic||voiceState.busy;
      if(door && old.booths && next.booths){
        voice.allow([]);
        voice.mute();
        if(hadMic)tell('已关麦，点「开麦」继续说话');
      }else voice.close();
      keys.clear();
      lastVoice=null;
      if(next.zone==='voted')tell('已进入行动后等候厅');
      else if(next.zone==='solo'&&hadMic)tell('已暂停语音');
      else if(old.zone==='voted'||old.zone==='solo')tell('已回到广场');
    }
    world=next;
    voice.allow(next.near.filter(n=>next.people.some(p=>p.seat===n && p.mic)),next.epoch);
    advertise();
    if(!old || moved || old.locked!==next.locked || old.seat!==next.seat ||
        JSON.stringify(old.booths)!==JSON.stringify(next.booths) ||
        old.people.length!==next.people.length || old.near.join()!==next.near.join() ||
        old.listeners.join()!==next.listeners.join())refresh();
    if(shown())draw();
  }
  function reset(){
    clearTimeout(retry);clearInterval(watchdog);clearTimeout(noticeTime);notice='';
    keys.clear();lastVoice=null;world=null;
    const previous=ws;ws=null;previous?.close();
    voice.close();
  }
  function connect(){
    if(pause||!game||!key||ws||document.hidden||navigator.onLine===false)return;
    clearTimeout(retry);offline='正在连接广场';refresh();
    const url=new URL('/api/rooms/'+game.code+'/plaza',location.origin);
    url.protocol=location.protocol==='https:'?'wss:':'ws:';
    let socket;
    try{socket=new WebSocket(url)}catch{offline='无法连接广场';refresh();return}
    ws=socket;socket.binaryType='arraybuffer';
    let seen=performance.now();
    // Mobile network changes may strand a socket without a close event.
    // WebSocket control pongs are not exposed by the browser API.
    watchdog=setInterval(()=>{
      if(ws!==socket)return;
      if(performance.now()-seen>9600){offline='广场连接超时';reset();connect();return}
      command('ping');
    },3400);
    socket.onopen=()=>{if(ws===socket)socket.send(JSON.stringify({token:key}))};
    socket.onmessage=({data})=>{
      if(ws!==socket)return;
      seen=performance.now();
      if(data instanceof ArrayBuffer){
        if(world&&data.byteLength===1281)voice.receive(new Uint8Array(data,0,1)[0],data.slice(1));
        return;
      }
      const msg=JSON.parse(data);
      if(msg.t==='world'){backoff=600;offline='';onWorld(msg)}
      if(msg.t==='locked')tell('门已锁，请等对方开门');
    };
    socket.onclose=({code})=>{
      if(ws!==socket)return;
      pause=code===4009 || code===4001;
      offline=code===4009?'已在其他页面连接':code===4001?'请重新入座':'广场已断线';
      reset();
      if(!pause){retry=setTimeout(connect,backoff);backoff=Math.min(10000,backoff*1.7)}
    };
  }

  function renderScene(){
    const zone=world?.zone||'square';
    if(panel.dataset.zone===zone && !!world?.booths===!!el('[data-door]'))return;
    panel.dataset.zone=zone;
    if(!el('.pz-art').firstChild)el('.pz-art').innerHTML=plazaArt();
    el('.pz-doors').innerHTML=!world?.booths?'':Object.entries(boothNames).map(([id,name])=>
      '<button type="button" data-door="'+id+'" aria-label="进入'+name+'"><span></span></button>').join('');
    if(!world)el('.pz-people').replaceChildren();
    el('.pz-target').hidden=true;
  }
  function refresh(){
    updateGate();
    if(!shown())return;
    renderScene();
    const zone=world?.zone||'square',priv=!!boothNames[zone],solo=zone==='solo';
    text(reference.querySelector('#reference-title'),title[zone]);
    const locked=world?.locked;
    const status=el('.pz-bar strong');
    text(status,priv?(locked?'已锁门':'门已开'):zone==='voted'?'仅已投票玩家':game?.round?'第 '+game.round+' 轮 · '+(game.skipDiscussion&&game.phase==='talk'?'行动准备':stages[game.phase]):'自由交流');
    el('.pz-rooms').hidden=!priv;
    text(el('.pz-count'),world&&!solo?world.people.filter(p=>p.zone===zone).length+' 人':'');
    if(priv){
      text(button('lock').querySelector('span'),locked?'开门':'锁门');
      button('lock').setAttribute('aria-pressed',!!locked);
    }
    for(const door of panel.querySelectorAll('[data-door]')){
      const info=world?.booths?.[door.dataset.door];
      const status=info?.locked?'已锁':info?.count?info.count+' 人':'空闲';
      text(door.firstChild,status);
      door.classList.toggle('locked',!!info?.locked);
      door.classList.toggle('inside',zone===door.dataset.door);
      door.disabled=priv&&zone!==door.dataset.door;
      door.setAttribute('aria-label',boothNames[door.dataset.door]+'，'+status);
    }
    const inset=el('.pz-inset');
    inset.hidden=!!world&&!solo;
    if(!world)inset.innerHTML='<b>'+esc(offline||'正在连接广场')+'</b>'+
      (offline==='正在连接广场'?'':action('retry',icon('back'),'重新连接'));
    if(solo){
      const acting=game.phase==='turn'&&game.current===world.seat&&!game.finished.includes(world.seat);
      inset.innerHTML='<b>'+ (acting?'轮到你单独行动':'本轮未投票')+'</b><span>'+
        (acting&&game.guided&&!game.sheet?.shadow?'投票并完成行动后进入等候厅':'下一轮回到广场')+'</span>'+
        '<button type="button" data-act="home" class="primary">返回行动页'+icon('next')+'</button>';
    }
    const {listening,mic,busy,error}=voiceState;
    const near=world?.near||[];
    text(el('.pz-near'),near.length?'附近 · '+near.map(n=>person(n)?.name||num(n)+' 号').join('、'):
      solo?'语音暂停':'附近无人');
    for(const [name,on,label] of [['listen',listening,listening?'收听中':'收听'],['mic',mic,busy?'取消授权':mic?'关麦':'开麦']]){
      const b=button(name);
      b.disabled=!world||solo;
      b.setAttribute('aria-pressed',!!on);
      text(b.querySelector('span'),label);
    }
    const hint=el('.pz-hint');
    const help=mic?(world?.listeners?.length?'能听见你 · '+world.listeners.map(n=>person(n)?.name||num(n)+' 号').join('、'):near.length?'附近无人收听':''):
      priv?'靠近对方交谈，点「出门」离开':zone==='voted'?'靠近已投票的玩家说话':'点地面移动，靠近交谈，点房间私聊';
    text(hint,notice||error||(solo?'':!window.isSecureContext?micHelp:help));
    hint.classList.toggle('warn',!!error||!!notice);
    if(world)draw();
    else {el('.pz-people').replaceChildren();el('.pz-radius').hidden=true}
  }
  function draw(){
    const group=el('.pz-people');
    const visible=new Set();
    for(const p of world.people){
      const me=p.seat===world.seat, seat=person(p.seat);
      const id=String(p.seat);
      visible.add(id);
      let node=group.querySelector('[data-person="'+id+'"]');
      const shadow=isShadow(game,p.seat);
      const mark=JSON.stringify([seat?.name,seat?.avatar,shadow,me]);
      if(!node){
        node=document.createElement('div');
        node.className='pz-person';
        node.dataset.person=id;
        group.append(node);
      }
      if(node.dataset.mark!==mark){
        node.dataset.mark=mark;
        node.innerHTML='<span class="pz-body">'+sprite(p.seat,seat?.avatar,shadow)+'</span><span class="pz-tag">'+
          '<i></i>'+esc(me?'我':seat?.name||num(p.seat)+' 号')+'</span>';
        node.classList.toggle('me',me);
      }
      place(node,p.x,p.y);
      node.style.zIndex=Math.round(p.y);
      for(const k of ['left','walking'])node.firstElementChild.classList.toggle(k,p[k]);
      for(const k of ['mic','listen'])node.classList.toggle(k,p[k]);
      node.classList.toggle('indoors',!!boothNames[p.zone]);
      node.classList.toggle('outside',p.zone!==world.zone);
      node.classList.toggle('nearby',world.near.includes(p.seat));
      node.classList.toggle('waiting',p.zone==='voted');
      node.classList.toggle('near-wall',p.zone==='square'&&p.y<261);
      node.classList.toggle('edge-l',p.x<62);
      node.classList.toggle('edge-r',p.x>418);
      if(me){
        const ring=el('.pz-radius');
        ring.hidden=world.zone==='solo';
        ring.style.width=pct(world.radius*2);
        const center={a:80,b:240,c:400}[p.zone],r=world.radius;
        const [left,top,right,bottom]=center?[center-79,0,center+79,171]:
          p.zone==='voted'?[0,478,480,630]:[0,189,480,438];
        const cuts=[top-p.y+r,p.x+r-right,p.y+r-bottom,left-p.x+r];
        ring.style.clipPath='inset('+cuts.map(n=>Math.max(0,n)*50/r+'%').join(' ')+')';
        place(ring,p.x,p.y);
        if(!p.walking)el('.pz-target').hidden=true;
      }
    }
    for(const child of [...group.children])if(!visible.has(child.dataset.person))child.remove();
  }
  function bounds(zone){
    const center={a:80,b:240,c:400}[zone];
    return center?[center-60,center+60,96,145]:zone==='voted'?[26,454,550,607]:[26,454,219,426];
  }
  function mount(root){
    panel=root;
    const stage=el('.pz-stage');
    let drag,last=0;
    function move(e,initial=false){
      const rect=stage.getBoundingClientRect();
      let x=(e.clientX-rect.left)*480/rect.width,y=(e.clientY-rect.top)*630/rect.height;
      const zone=world.zone;
      if(initial && zone==='square' && y<191){
        command('door',{door:x<160?'a':x<320?'b':'c'});drag=null;return;
      }
      if(initial && zone!=='voted' && y>440){tell(game.guided?'投票并完成行动后自动进入':'手动模式没有线上投票');drag=null;return}
      if(initial && zone==='voted' && y<440){tell('下一轮回到广场');drag=null;return}
      if(initial && boothNames[zone] && y>163){
        command('exit',{x,y});drag=null;return;
      }
      const target=world.people.find(p=>p.zone===zone&&p.seat!==world.seat&&Math.abs(x-p.x)<24&&y>=p.y-51&&y<=p.y+6);
      const center={a:80,b:240,c:400}[zone];
      if(target){
        x=target.x+(target.x>(center||240)?-57:57);y=target.y;
      }
      const [x1,x2,y1,y2]=bounds(zone);
      x=Math.max(x1,Math.min(x2,x));y=Math.max(y1,Math.min(y2,y));
      place(el('.pz-target'),x,y);el('.pz-target').hidden=false;
      command('go',{x,y});last=performance.now();
    }
    stage.onpointerdown=e=>{
      if(!world||world.zone==='solo'||!e.isPrimary||e.button!==0||e.target.closest('button'))return;
      stage.setPointerCapture(e.pointerId);drag=e.pointerId;move(e,true);
    };
    stage.onpointermove=e=>{
      if(world&&drag===e.pointerId&&performance.now()-last>65)move(e);
    };
    stage.onpointerup=e=>{if(drag===e.pointerId){drag=null;if(world)move(e)}};
    stage.onlostpointercapture=()=>drag=null;
    panel.onclick=e=>{
      const b=e.target.closest('button');
      if(!b||b.disabled)return;
      if(b.dataset.door){
        if(!world)return;
        if(world.zone===b.dataset.door)command('exit');
        else command('door',{door:b.dataset.door});
        return;
      }
      switch(b.dataset.pz){
        case 'listen':if(voiceState.listening)voice.close();else voice.listen();break;
        case 'mic':if(voiceState.mic||voiceState.busy)voice.mute();else voice.unmute();break;
        case 'exit':command('exit');break;
        case 'lock':command('lock',{locked:!world.locked});break;
        case 'retry':pause=false;reset();connect();break;
      }
    };
    refresh();
    clearInterval(anim);
    anim=setInterval(()=>{
      if(!shown()){clearInterval(anim);return}
      if(!world)return;
      for(const child of el('.pz-people').children)child.classList.toggle('speaking',voice.active(+child.dataset.person===world.seat?0:+child.dataset.person));
    },75);
  }
  function walk(){
    if(!shown()||!world||world.zone==='solo')return;
    const p=world.people.find(p=>p.seat===world.seat);
    let x=0,y=0;
    for(const key of keys){x+=dir[key][0];y+=dir[key][1]}
    if(!x&&!y)return command('stop');
    const [l,r,t,b]=bounds(p.zone);
    const reach=(d,at,min,max)=>d?(d>0?max-at:min-at)/d:Infinity;
    const step=Math.min(reach(x,p.x,l,r),reach(y,p.y,t,b));
    command('go',{x:p.x+step*x,y:p.y+step*y});
  }
  window.addEventListener('keydown',e=>{
    if(!shown()||e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key==='e'&&!e.repeat&&world){
      if(boothNames[world.zone])command('exit');
      if(world.zone==='square'){
        const me=world.people.find(p=>p.seat===world.seat);
        command('door',{door:me.x<160?'a':me.x<320?'b':'c'});
      }
      return;
    }
    if(!Object.hasOwn(dir,e.key))return;
    e.preventDefault();
    if(!keys.has(e.key)){keys.add(e.key);walk()}
  });
  window.addEventListener('keyup',e=>{if(keys.delete(e.key))walk()});
  function stop(){if(keys.size){keys.clear();command('stop')}}
  window.addEventListener('blur',stop);
  reference.addEventListener('close',stop);
  function resume(){if(!document.hidden)connect()}
  document.addEventListener('visibilitychange',()=>document.hidden?reset():resume());
  window.addEventListener('pagehide',reset);
  window.addEventListener('pageshow',resume);
  window.addEventListener('offline',()=>{offline='网络已断开';reset()});
  window.addEventListener('online',resume);
  return {
    mount,
    sync(s,token){
      const id=s?.me&&token?s.code+'-'+s.me:'';
      if(id!==signature||token!==key){reset();signature=id;pause=false}
      game=s;key=token;
      if(id&&!ws&&!pause)connect();
      refresh();
    }
  };
}
