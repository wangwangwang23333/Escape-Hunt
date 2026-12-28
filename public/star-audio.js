import {btn,icon} from './shared.js';

const speaker='<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>';
const note='<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 17V5l11-2v12M9 9l11-2"/><ellipse cx="6" cy="17.5" rx="3" ry="2.5"/><ellipse cx="17" cy="15.5" rx="3" ry="2.5"/></svg>';
export function starAudioButton(compact=false){
  return compact?btn('stAudio',speaker,'nav sa-audio','','aria-label="音乐与音效"'):
    '<div class="sa-audio">'+btn('stMusic',note+'<span>音乐</span>','nav','','aria-pressed="false" title="播放或暂停背景音乐"')+
    btn('stAudio',icon('down'),'nav','','title="音乐与音效" aria-label="音乐与音效"')+'</div>';
}
const cues={
  timeout:['claim',.67],
  blast:['blast',1],claim:['claim',1],car:['tap',.77],lens:['claim',1.45],robot:['tap',.54],
  control:['claim',1.23],ban:['tap',.65],mine:['tap',.87],shop:['tap',1.18],
  round:['claim',.82],result:['claim',1.38],order:['tap',1.08],bid:['claim',1.1]
};
const names={tap:'操作',claim:'占领',blast:'触雷'};
export function audioPanel(){
  return '<div class="sa-mixer"><div class="sd-orbit">'+note+'<h3>星轨</h3><p>星际之战 · 循环配乐</p></div>'+
    [['music','背景音乐'],['fx','游戏音效']].map(([name,label])=>
      '<section><div><b>'+label+'</b>'+btn(name==='fx'?'stFx':'stMusic','','','','aria-label="'+label+'"')+'</div>'+
      '<div><input type="range" min="0" max="100" data-volume="'+name+'" aria-label="'+label+'音量"><output></output></div></section>'
    ).join('')+'<div class="sa-samples">'+Object.entries(names).map(([id,text])=>btn('stSample',text,'secondary','play','data-id="'+id+'"')).join('')+'</div>'+
    '<small>音量只影响当前设备。</small></div>';
}

// A single action may deliver both an HTTP response and an event-stream update.
// A blast that also ends a round has its own effectId on the final public event.
export function liveCues(){
  let room,seen=new Set();
  return (s,old)=>{
    const e=s?.star?.event;
    if(!s?.star||s.code!==room){room=s?.code;seen=new Set()}
    if(!e)return;
    const id=e.effectId||e.id;
    if(seen.has(id))return;
    seen.add(id);
    if(!old||old.code!==s.code||old.version>=s.version||old.star?.event?.id===e.id)return;
    return e.effect||e.type;
  };
}

export function createStarAudio(role,notify,assets={}){
  let ctx,track,bed,fx,play=false,enabled=true;
  const buffers=new Map(),prefs='star-audio:'+role;
  const level={music:40,fx:43},next=liveCues();
  try{
    const stored=JSON.parse(localStorage.getItem(prefs));
    if(stored){
      enabled=stored.enabled!==false;
      for(const k of ['music','fx'])if(Number.isFinite(stored[k]))level[k]=Math.max(0,Math.min(100,stored[k]));
    }
  }catch{}
  function update(){
    if(ctx){
      bed.gain.cancelScheduledValues?.(ctx.currentTime);
      bed.gain.setTargetAtTime(level.music/100,ctx.currentTime,.04);
      fx.gain.setTargetAtTime(enabled?level.fx/100:0,ctx.currentTime,.018);
    }
    paintControls();
  }
  function paintControls(){
    for(const k of ['music','fx']){
      const active=k==='music'?play:enabled;
      const input=document.querySelector('[data-volume='+k+']');
      if(input){input.value=level[k];input.nextElementSibling.textContent=level[k]+'%'}
      for(const button of document.querySelectorAll('[data-act='+(k==='music'?'stMusic':'stFx')+']')){
        button.setAttribute('aria-pressed',String(active));
        if(button.closest('.sa-mixer'))button.textContent=active?'已开启':'已关闭';
      }
    }
    document.querySelector('.pocket-bar .sa-audio')?.classList.toggle('sa-lit',play);
    for(const b of document.querySelectorAll('[data-act=stSample]'))b.disabled=!enabled||!level.fx;
  }
  function prime(){
    const Context=window.AudioContext||window.webkitAudioContext;
    if(!Context)return false;
    if(!ctx){
      try{ctx=new Context()}catch{return false}
      bed=ctx.createGain();fx=ctx.createGain();
      bed.connect(ctx.destination);fx.connect(ctx.destination);update();
    }
    if(ctx.state==='suspended'||ctx.state==='interrupted')ctx.resume().catch(()=>{});
    return true;
  }
  function load(id){
    if(!buffers.has(id)){
      const audio=ctx;
      const path=assets[id]||'/audio/star-'+id+(id==='orbit'?'.mp3':'.wav');
      const pending=fetch(path).then(r=>{if(!r.ok)throw Error('未找到音频');return r.arrayBuffer()})
        .then(data=>audio.decodeAudioData(data))
        .catch(e=>{buffers.delete(id);throw e});
      buffers.set(id,pending);
    }
    return buffers.get(id);
  }
  function source(buffer,out,rate,loop=false){
    const node=ctx.createBufferSource();
    node.buffer=buffer;node.playbackRate.value=rate;node.loop=loop;node.connect(out);
    node.onended=()=>node.disconnect();
    node.start();return node;
  }
  async function effect(id,rate=1,manual=false){
    if(!ctx||!enabled||!level.fx)return;
    const device=ctx,started=performance.now();
    try{
      const data=await load(id);
      if(device!==ctx||!enabled||!manual&&performance.now()-started>750)return;
      if(id==='blast'&&track){
        bed.gain.cancelScheduledValues?.(ctx.currentTime);
        bed.gain.setTargetAtTime(.14*level.music/100,ctx.currentTime,.03);
        bed.gain.setTargetAtTime(level.music/100,ctx.currentTime+.78,.25);
      }
      source(data,fx,rate);
    }catch{if(manual)notify('音效加载失败，请检查连接。')}
  }
  function cue(type){if(cues[type])void effect(...cues[type])}
  async function toggleMusic(){
    play=!play;
    if(!play){track?.stop();track=null;update();return}
    if(!level.music)level.music=40;
    update();
    try{
      const device=ctx;
      const data=await load('orbit');
      if(device===ctx&&play&&!track)track=source(data,bed,1,true);
    }catch{play=false;update();notify('配乐加载失败，请检查连接后重试。')}
  }
  function settings(){try{localStorage.setItem(prefs,JSON.stringify({...level,enabled}))}catch{}}
  function action(act,id){
    if(!prime()){notify('当前浏览器无法播放音频。');return}
    if(act==='stMusic')void toggleMusic();
    if(act==='stFx'){enabled=!enabled;if(enabled&&!level.fx)level.fx=43;update();if(enabled)void effect('tap')}
    if(act==='stSample'&&Object.hasOwn(names,id))void effect(id,1,true);
    settings();
  }
  function input(field){
    const k=field.dataset.volume;
    if(!['music','fx'].includes(k))return;
    level[k]=Number(field.value);
    update();settings();
  }
  function dispose(){
    track?.stop();track=null;play=false;buffers.clear();
    ctx?.close().catch(()=>{});ctx=null;
  }
  function interact(act){
    if(!prime())return;
    if(/^(?:sw(?:Cell|Row|Digit|Tool|Seat|Item|OrderBy|Precise|Col|Axis|Add|Cancel|Stop|Pass)|sn(?:Cell|Undo|Tool|Remove)|sa(?:Pause|Speed)|star(?:Start|Notes|Guide|Log)|addBot|fillBots|ready|srTab)$/.test(act))void effect('tap');
  }
  function live(s,old){
    paintControls();
    const type=next(s,old);
    if(type)cue(type);
    return type;
  }
  return {action,interact,input,update:paintControls,live,cue,dispose,prime};
}
