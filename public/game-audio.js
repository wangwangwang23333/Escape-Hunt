import {btn,icon} from './shared.js';

const speaker='<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>';
const note='<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 17V5l11-2v12M9 9l11-2"/><ellipse cx="6" cy="17.5" rx="3" ry="2.5"/><ellipse cx="17" cy="15.5" rx="3" ry="2.5"/></svg>';
export function audioButton(compact=false,ns='st'){
  const cls='sa-audio '+ns+'-audio';
  return compact?btn(ns+'Audio',speaker,'nav '+cls,'','aria-label="音乐与音效"'):
    '<div class="'+cls+'">'+btn(ns+'Music',note+'<span>音乐</span>','nav','','aria-label="背景音乐" aria-pressed="false" title="播放或暂停背景音乐"')+
    btn(ns+'Audio',icon('down'),'nav','','title="音乐与音效" aria-label="音乐与音效"')+'</div>';
}
export function effectButton(ns,compact){
  return btn(ns+'Audio',compact?speaker:'音效','nav '+ns+'-audio'+(compact?' sa-audio':''),'','title="游戏音效" aria-label="游戏音效设置"');
}
export function mixerPanel(ns,title,subtitle,names,hint='音量只影响当前设备。',options='',fxOnly=false){
  const channels=fxOnly?[['fx','游戏音效']]:[['music','背景音乐'],['fx','游戏音效']];
  return '<div class="sa-mixer '+ns+'-mixer"><div class="sd-orbit">'+(fxOnly?speaker:note)+'<h3>'+title+'</h3><p>'+subtitle+'</p></div>'+
    channels.map(([name,label])=>
      '<section><div><b>'+label+'</b>'+btn(ns+(name==='fx'?'Fx':'Music'),'','','','aria-label="'+label+'"')+'</div>'+
      '<div><input type="range" min="0" max="100" data-volume="'+name+'" aria-label="'+label+'音量"><output></output></div></section>'
    ).join('')+options+'<div class="sa-samples">'+Object.entries(names).map(([id,text])=>btn(ns+'Sample',text,'secondary','play','data-id="'+id+'"')).join('')+'</div>'+
    '<small>'+hint+'</small></div>';
}

// Shared device-local Web Audio mixer. Each game supplies its own track,
// effects, volume defaults and storage key. Loading starts on a gesture.
export function createMixer({ns,prefs,notify,pathFor,names,theme,tap,duck=[],music=40,fxVolume=43,fxOn=true,rememberMusic=false}){
  let ctx,track,bed,fx,play=false,enabled=fxOn;
  const buffers=new Map(),level={music,fx:fxVolume};
  let preferred;
  try{
    const stored=JSON.parse(localStorage.getItem(prefs));
    if(stored){
      enabled=stored.enabled??fxOn;
      preferred=stored.musicOn;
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
      for(const button of document.querySelectorAll('[data-act='+(ns+(k==='music'?'Music':'Fx'))+']')){
        button.setAttribute('aria-pressed',String(active));
        if(button.closest('.sa-mixer'))button.textContent=active?'已开启':'已关闭';
      }
    }
    document.querySelector('.pocket-bar .'+ns+'-audio')?.classList.toggle('sa-lit',play||((rememberMusic||!theme)&&enabled&&level.fx>0));
    for(const b of document.querySelectorAll('[data-act='+ns+'Sample]'))b.disabled=!enabled||!level.fx;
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
      const path=pathFor(id);
      const pending=fetch(path).then(r=>{if(!r.ok)throw Error('未找到音频');return r.arrayBuffer()})
        .then(data=>audio.decodeAudioData(data))
        .catch(e=>{buffers.delete(id);throw e});
      buffers.set(id,pending);
    }
    return buffers.get(id);
  }
  function source(buffer,out,rate,loop=false,offset=0){
    const node=ctx.createBufferSource();
    node.buffer=buffer;node.playbackRate.value=rate;node.loop=loop;node.connect(out);
    node.onended=()=>node.disconnect();
    node.start(0,offset);return node;
  }
  async function effect(id,rate=1,manual=false,signal,{claim,sync=false,interrupt=false}={}){
    if(!ctx||!enabled||!level.fx||ctx.state==='suspended'&&!manual)return;
    const device=ctx,started=performance.now();
    try{
      const data=await load(id);
      const current=()=>!signal?.aborted&&device===ctx&&enabled&&level.fx>0&&
        (manual||performance.now()-started<750);
      if(!current())return;
      if(claim&&(!await claim(current)||!current()))return;
      if(duck.includes(id)&&track){
        bed.gain.cancelScheduledValues?.(ctx.currentTime);
        bed.gain.setTargetAtTime(.14*level.music/100,ctx.currentTime,.03);
        bed.gain.setTargetAtTime(level.music/100,ctx.currentTime+.78,.25);
      }
      // For a timed animation, compensate for decoding and projector arbitration.
      const offset=sync?(performance.now()-started)*rate/1000:0;
      if(sync&&offset>=data.duration)return;
      const node=source(data,fx,rate,false,offset);
      if(signal&&interrupt){
        const stop=()=>node.stop();
        signal.addEventListener('abort',stop,{once:true});
        node.onended=()=>{signal.removeEventListener('abort',stop);node.disconnect()};
      }
    }catch{if(manual)notify('音效加载失败，请检查连接。')}
  }
  async function setMusic(on){
    play=on;
    if(!play){track?.stop();track=null;update();return}
    if(!level.music)level.music=music;
    update();
    const device=ctx;
    try{
      const data=await load(theme);
      if(device===ctx&&play&&!track)track=source(data,bed,1,true);
    }catch{if(device===ctx){play=false;update();notify('配乐加载失败，请检查连接后重试。')}}
  }
  function settings(){
    try{localStorage.setItem(prefs,JSON.stringify({...level,enabled,musicOn:preferred}))}catch{}
  }
  function action(act,id,signal){
    if(!prime()){notify('当前浏览器无法播放音频。');return}
    if(act===ns+'Music'){
      if(rememberMusic)preferred=!play;
      void setMusic(!play);
    }
    if(act===ns+'Fx'){
      enabled=!enabled;
      if(enabled&&!level.fx)level.fx=fxVolume;
      update();
      if(enabled)void effect(tap,1,true,signal,{interrupt:true});
    }
    if(act===ns+'Sample'&&Object.hasOwn(names,id))void effect(id,1,true,signal,{interrupt:true});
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
  function start(auto){
    if(!ctx)return;
    if(!play&&(preferred??auto)&&level.music)void setMusic(true);
  }
  function warm(ids){
    if(ctx&&enabled&&level.fx)for(const id of ids)load(id).catch(()=>{});
  }
  const effectsOn=()=>enabled&&level.fx>0;
  const audible=()=>effectsOn()&&ctx?.state==='running';
  return {action,effect,input,update:paintControls,dispose,prime,warm,start,effectsOn,audible};
}
