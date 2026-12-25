let enabled=localStorage.floorVoice!=='off',permission=false;
const sounds=new Map();
let context,pending=0,lastReminder='';
const tracks=['bell','talk','turn','done','review','time'];
function paint(){const b=document.querySelector('.sound');if(b)b.textContent=enabled?(permission?'语音开':'开启语音'):'语音关'}
function unlock(){
 if(!enabled)return;
 if(!context){
  try{
   context=new (window.AudioContext||window.webkitAudioContext)();
   for(const t of tracks)sounds.set(t,fetch('/audio/'+t+'.wav').then(r=>r.arrayBuffer()).then(b=>context.decodeAudioData(b)).catch(()=>null));
  }catch{return}
 }
 context.resume().then(()=>{permission=context.state==='running';paint()}).catch(()=>{});
}
export function wireSound(){
 document.addEventListener('click',e=>{if(!e.target.closest('[data-act=sound],.screen-music'))unlock()},{capture:true});
}
export function toggle(){
 if(!enabled){enabled=true;unlock()}
 else if(!permission){unlock()}
 else enabled=!enabled;
 localStorage.floorVoice=enabled?'on':'off';paint();
 if(enabled)void play('bell');else if(context){permission=false;void context.suspend()};
}
async function play(track){
 if(!context||!enabled)return;
 const current=++pending;
 const list=track==='bell'?['bell']:['bell',track];
 const buffers=await Promise.all(list.map(t=>sounds.get(t)));
 if(current!==pending||!enabled)return;
 let at=context.currentTime;
 for(const [i,buffer] of buffers.entries()){
  if(!buffer)continue;
  const source=context.createBufferSource();source.buffer=buffer;
  const gain=context.createGain();gain.gain.value=i?0.95:0.55;source.connect(gain);gain.connect(context.destination);
  source.start(at);at+=0.38;
 }
}
export function cue(s,old){
 paint();
 const id=x=>[x.round,x.phase,x.current,x.finished.length,x.checks?.openingPending,x.initiative?.pending,x.checks?.dice?.id].join('-');
 if(!old||id(s)===id(old))return;
 lastReminder='';
 if(s.phase==='lobby'||s.phase==='playback'||s.remaining!==null)return;
 if(s.initiative?.pending||s.phase==='rations'||s.phase==='dice'||s.phase==='items')return void play('bell');
 if(s.phase==='turn'&&!s.finished.includes(s.current)&&s.players.some(p=>p.bot&&p.seat===s.current))return;
 void play(s.phase==='turn'?(s.finished.includes(s.current)?'done':'turn'):s.phase==='ended'?'review':s.phase);
}
export function timeout(s,seconds){
 if(seconds>0){lastReminder='';return}
 if(s.remaining!==null||(s.phase==='turn'&&s.finished.includes(s.current)))return;
 const key=String(s.deadline);
 if(lastReminder!==key){lastReminder=key;void play('time')}
}
