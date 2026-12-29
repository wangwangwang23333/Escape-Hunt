import {audioButton,mixerPanel,createMixer} from './game-audio.js';

export const starAudioButton=compact=>audioButton(compact);
const cues={
  timeout:['claim',.67],
  blast:['blast',1],claim:['claim',1],car:['tap',.77],lens:['claim',1.45],robot:['tap',.54],
  control:['claim',1.23],ban:['tap',.65],mine:['tap',.87],shop:['tap',1.18],
  round:['claim',.82],result:['claim',1.38],order:['tap',1.08],bid:['claim',1.1]
};
const names={tap:'操作',claim:'占领',blast:'触雷'};
export const audioPanel=()=>mixerPanel('st','星轨','星际之战 · 循环配乐',names);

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
  const mixer=createMixer({ns:'st',prefs:'star-audio:'+role,notify,names,theme:'orbit',tap:'tap',duck:['blast'],
    pathFor:id=>assets[id]||'/audio/star-'+id+(id==='orbit'?'.mp3':'.wav')});
  const next=liveCues(),{prime,effect}=mixer;
  function cue(type){if(cues[type])void effect(...cues[type])}
  function interact(act){
    if(!prime())return;
    if(/^(?:sw(?:Cell|Row|Digit|Tool|Seat|Item|OrderBy|Precise|Col|Axis|Add|Cancel|Stop|Pass)|sn(?:Cell|Undo|Tool|Remove)|sa(?:Pause|Speed)|star(?:Start|Notes|Guide|Log)|addBot|fillBots|ready|srTab)$/.test(act))void effect('tap');
  }
  function live(s,old){
    mixer.update();
    const type=next(s,old);
    if(type)cue(type);
    return type;
  }
  return {...mixer,interact,live,cue};
}
