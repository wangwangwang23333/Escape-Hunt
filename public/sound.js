// A browser can suspend Web Audio until a user gesture. Keep the audio context
// alive across the screen password form and the first authenticated snapshot.
const tracks=['bell','talk','turn','done','review','time'];
const sounds=new Map(),sources=new Set();
let context,enabled=true,display=false,preference,notify,room='',generation=0,lastReminder='';
const ready=()=>enabled&&context?.state==='running';
const stage=s=>[s.round,s.phase,s.current,s.finished.length,s.swapPending,s.checks?.openingPending,s.initiative?.pending,s.checks?.dice?.id].join('-');

export function stageTrack(s,old){
  if(!old||stage(s)===stage(old)||s.phase==='lobby'||s.phase==='playback'||s.remaining!==null)return;
  if(s.initiative?.pending||['rations','dice','items'].includes(s.phase))return 'bell';
  if(s.phase==='talk'&&s.skipDiscussion)return s.checks?.openingPending?'bell':undefined;
  if(s.phase==='turn'){
    if(s.swapPending)return 'bell';
    if(s.finished.includes(s.current))return 'done';
    if(s.players.some(p=>p.bot&&p.seat===s.current))return;
    return 'turn';
  }
  return s.phase==='ended'?'review':s.phase;
}
function paint(){
  const b=document.querySelector('.sound');
  if(!b)return;
  b.textContent=ready()?'语音开':enabled?'开启语音':'语音关';
  b.setAttribute('aria-pressed',String(ready()));
  b.title=ready()?'关闭阶段和倒计时语音':'开启阶段和倒计时语音';
}
function loadTrack(track){
  if(!sounds.has(track)){
    const loading=fetch('/audio/'+track+'.wav',{signal:AbortSignal.timeout?.(8000)})
      .then(r=>{if(!r.ok)throw Error();return r.arrayBuffer()})
      .then(bytes=>context.decodeAudioData(bytes))
      .catch(()=>{sounds.delete(track);return null});
    sounds.set(track,loading);
  }
  return sounds.get(track);
}
export function prime(){
  if(!enabled||ready())return;
  try{
    if(!context){
      context=new (window.AudioContext||window.webkitAudioContext)();
      context.onstatechange=paint;
      for(const t of tracks)void loadTrack(t);
    }
    void context.resume().then(paint).catch(paint);
  }catch{paint()}
}
export function wireSound(isScreen,message){
  display=isScreen;
  notify=message;
  preference=display?'floorScreenVoice':'floorVoice';
  try{enabled=localStorage.getItem(preference)!=='off'}catch{}
  document.addEventListener('click',e=>{
    if(room&&!e.target.closest('[data-act=sound]'))prime();
  },{capture:true});
}
function stop(){
  generation++;
  for(const source of sources)source.stop();
  sources.clear();
}
export function detach(){
  stop();room='';lastReminder='';
}
export function toggle(){
  enabled=!ready();
  try{localStorage.setItem(preference,enabled?'on':'off')}catch{}
  if(enabled){
    prime();
    if(context)void context.resume().then(()=>play('bell')).catch(()=>notify('请点按页面后重试'));
    else notify('此浏览器无法播放语音');
  }else stop();
  paint();
}

// The projector has first choice of a shared cue. A muted, locked or closed
// screen never claims it. Store only an event stamp, never a private payload.
export async function claimCue(key,stamp,current,wait){
  if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
  if(!current())return false;
  const take=()=>{
    // A faster transition can replace this cue during either wait. Never
    // overwrite a newer stamp after the projector has already played it.
    if(!current())return false;
    try{
      if(localStorage.getItem(key)===stamp)return false;
      localStorage.setItem(key,stamp);
    }catch{}
    return true;
  };
  if(navigator.locks?.request){
    try{return await navigator.locks.request(key,take)}catch{}
  }
  return take();
}
async function play(track,stamp,withEffects=false){
  if(!ready()||!room)return;
  const code=room,serial=++generation;
  const list=track==='bell'?['bell']:withEffects?[track]:['bell',track];
  const buffers=await Promise.all(list.map(loadTrack));
  if(serial!==generation||!ready())return;
  // A bell alone cannot claim a spoken announcement from a working host.
  if(!buffers.at(-1)){notify((track==='bell'?'提示音':'语音')+'加载失败，下次将自动重试');return}
  // Timer ticks on the two tabs can be 250 ms apart.
  const current=()=>ready()&&room===code&&serial===generation;
  if(stamp&&!await claimCue('floor:cue:'+code,stamp,current,display?0:stamp.startsWith('t:')?480:160))return;
  if(serial!==generation||!ready())return;
  stop();
  let at=context.currentTime+(withEffects ? .38 : 0);
  for(const [i,buffer] of buffers.entries()){
    if(!buffer)continue;
    const source=context.createBufferSource();source.buffer=buffer;
    const gain=context.createGain();gain.gain.value=i||withEffects?0.95:0.55;
    source.connect(gain);gain.connect(context.destination);
    sources.add(source);source.onended=()=>sources.delete(source);
    source.start(at);at+=0.38;
  }
}
export function cue(s,old,withEffects=false){
  if(!room){
    room=s.code;
    if(display&&!context)prime();
  }
  paint();
  if(old&&stage(s)!==stage(old)){
    lastReminder='';
    stop();
  }
  const track=stageTrack(s,old);
  if(track&&!(withEffects&&track==='bell'))void play(track,'s:'+s.version+':'+stage(s),withEffects);
}
export function timeout(s,seconds){
  if(seconds>0){lastReminder='';return}
  if(s.autoAdvance&&['playback','review'].includes(s.phase))return;
  if(!ready()||!s.deadline||s.remaining!==null||s.phase==='turn'&&s.finished.includes(s.current)&&!s.swapPending)return;
  const key='t:'+s.deadline;
  if(lastReminder!==key){lastReminder=key;void play('time',key)}
}
