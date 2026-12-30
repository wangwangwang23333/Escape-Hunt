// One player per room in this browser. Game updates may replace the header, never the audio.
export function screenMusic(notify,build,room) {
  // A live home-6 server can serve WAV but cannot pick up a new MIME type until restart.
  const track=build==='home-6'?'/audio/night-lift-live.wav':'/audio/night-lift.mp3';
  const panel = document.createElement('div');
  panel.className = 'screen-music';
  panel.innerHTML = '<button type="button" class="nav" data-act="music" aria-label="背景音乐" aria-pressed="false">'+
    '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 14V5l10-2v9M7 8l10-2"/>'+
    '<ellipse cx="4.5" cy="14.5" rx="2.5" ry="2"/><ellipse cx="14.5" cy="12.5" rx="2.5" ry="2"/></svg>'+
    '<span>音乐</span></button>'+
    '<input id="music-volume" hidden type="range" min="1" max="100" value="28" aria-label="背景音乐音量">';
  const button=panel.querySelector('button'), slider=panel.querySelector('input');
  const key='floor:screen:volume';
  try {
    const saved=Number(localStorage.getItem(key));
    if(saved>=1&&saved<=100)slider.value=String(saved);
  } catch {}
  let ctx, gain, source, loading, requested=false, attempt=0;
  let suspendTimer, restoreTimer, softened=false, lastDeadline;

  // Only music controls cross tabs. No game state, room credentials or network messages.
  let channel, owner='';
  function send(type, id=owner) {
    channel?.postMessage({type,id,volume:Number(slider.value)});
  }
  function link() {
    if(!room||!window.BroadcastChannel)return;
    channel=new window.BroadcastChannel('floor:music:'+room);
    channel.onmessage=({data})=>{
      if(data?.type==='query') {
        if(requested)send('playing');
        return;
      }
      if(data?.type==='pause' && owner===data.id) {
        pause(false);
        return;
      }
      if(data?.type==='playing'&&typeof data.id==='string') {
        // Simultaneous clicks converge on the same owner, including during decode.
        if(owner>data.id)return;
        if(requested)pause(false);
        owner=data.id;
      } else if(data?.type!=='volume')return;
      if(Number.isInteger(data.volume)&&data.volume>=1&&data.volume<=100)slider.value=String(data.volume);
      paint();level();
    };
    send('query');
  }
  function paint() {
    button.setAttribute('aria-pressed',String(!!owner));
    button.setAttribute('aria-busy',String(requested&&!source));
    button.title=owner?'暂停《夜行电梯》':'播放《夜行电梯》';
    slider.hidden=!owner;
    slider.title='音量 '+slider.value+'%';
    slider.setAttribute('aria-valuetext',slider.value+'%');
  }
  function level(time=.04) {
    if(!gain)return;
    const value=requested ? Number(slider.value)/100*(softened ? .23 : 1) : 0;
    gain.gain.setTargetAtTime(value,ctx.currentTime,time);
  }
  slider.oninput=()=>{
    paint();level();send('volume');
    try { localStorage.setItem(key,slider.value); } catch {}
  };
  function pause(announce=true) {
    if(announce&&owner)send('pause');
    owner='';requested=false;attempt++;
    clearTimeout(restoreTimer);softened=false;
    paint();level(.012);
    clearTimeout(suspendTimer);
    suspendTimer=setTimeout(()=>{if(!requested&&ctx)void ctx.suspend().catch(()=>{});},130);
  }
  async function load(context) {
    const response=await fetch(track,{signal:AbortSignal.timeout?.(30000)});
    if(!response.ok)throw Error('配乐加载失败');
    return context.decodeAudioData(await response.arrayBuffer());
  }
  async function toggle() {
    if(owner)return pause();
    clearTimeout(suspendTimer);
    owner=Date.now()+'-'+Math.random().toString(36).slice(2);
    requested=true;paint();send('playing');
    const current=++attempt;
    try {
      if(!ctx) {
        ctx=new (window.AudioContext||window.webkitAudioContext)();
        gain=ctx.createGain();
        gain.gain.value=0;
        gain.connect(ctx.destination);
      }
      // Resume synchronously in the click handler, before waiting for the network.
      const ready=ctx.resume();
      if(!loading) {
        const active=ctx;
        loading=load(active).catch(error=>{if(ctx===active)loading=null;throw error});
      }
      const [,buffer]=await Promise.all([ready,loading]);
      if(!requested||attempt!==current)return;
      if(!source) {
        const loop=ctx.createBufferSource();
        loop.buffer=buffer;
        loop.loop=true;
        loop.connect(gain);
        loop.start();
        source=loop;
      }
      level(.16);paint();
    } catch {
      if(attempt!==current)return;
      pause();
      notify('音乐播放失败，请检查连接后重试。');
    }
  }
  // Both displays see the same public timer and stage, even on separate devices.
  function soften() {
    if(!requested||!source)return;
    softened=true;level(.035);
    clearTimeout(restoreTimer);
    restoreTimer=setTimeout(()=>{softened=false;level(.42)},3200);
  }
  function update(s,old) {
    if(old&&s.phase!=='lobby'&&(old.phase!==s.phase||old.current!==s.current||
       old.round!==s.round||old.twins?.step!==s.twins?.step||old.finished?.length!==s.finished?.length))soften();
  }
  function timer(s,left) {
    if(left>0||s.remaining!==null||!s.deadline||lastDeadline===s.deadline)return;
    lastDeadline=s.deadline;
    soften();
  }
  function close() {
    if(requested)send('pause');
    owner='';requested=false;attempt++;
    clearTimeout(suspendTimer);clearTimeout(restoreTimer);
    if(ctx)void ctx.close().catch(()=>{});
    ctx=gain=loading=source=null;softened=false;
    paint();
  }
  button.onclick=e=>{e.stopPropagation();void toggle()};
  const hide=()=>{close();channel?.close();channel=null};
  const show=e=>{if(e.persisted&&!channel)link()};
  window.addEventListener('pagehide',hide);
  window.addEventListener('pageshow',show);
  function dispose(){
    window.removeEventListener('pagehide',hide);
    window.removeEventListener('pageshow',show);
    hide();
  }
  link();paint();
  return {panel,update,timer,soften,close,dispose};
}
