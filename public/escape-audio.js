import {createMixer,effectButton,mixerPanel} from './game-audio.js';
import {claimCue,stageTrack} from './sound.js';
import {actionCue} from './escape-action-audio.js';
import {settlementCue} from './escape-settlement-audio.js';

const samples={battle:'战斗',rocket:'火箭筒',gas:'毒气',heal:'药片',boost:'肾上腺素',revive:'复活'};
const personal=['turn','trade','gear','card','item','boost','heal','move','lock','room','dice','done','scan','rations'];
const shared=['turn','trade','card','item','gear','dice','done','scan','rations','room','heal','boost','battle','shadow','rocket','gas','death','revive','finish','tick'];
export const escapeAudioButton=compact=>effectButton('eh',compact);
export function escapeAudioPanel(role){
  const phone=role==='player';
  return mixerPanel('eh','禁闭逃杀',phone?'轮到你行动和操作成功时提醒你':'阶段提醒与结算音效',samples,
    phone?'手机默认静音。戴上耳机再开启，以免其他人听出你的操作。':
      '点按可试听。语音和音乐可单独开关。同一浏览器优先由大屏播放。','',true);
}

// Stage announcements and effects share the same transition boundaries.
// A roll resolves within a stage. The throw starts on the new result only.
export function phaseCue(s,old){
  if(!old||s.code!==old.code||s.version!==old.version+1||s.remaining!=null||s.phase==='lobby')return;
  if(s.phase==='dice'&&old.phase==='dice'&&s.round===old.round&&s.checks.dice?.result&&
    old.checks.dice?.id===s.checks.dice.id&&old.checks.dice.result===null)return 'dice';
  if(old.checks?.openingPending&&s.checks?.opening?.events?.length)return 'battle';
  const track=stageTrack(s,old);
  if(!track)return;
  if(s.initiative?.pending)return 'card';
  if(s.checks?.openingPending)return 'room';
  if(s.swapPending)return 'trade';
  if(s.phase==='ended')return 'finish';
  if(s.phase==='review'&&!s.guided)return 'room';
  if(s.phase==='rations')return 'rations';
  if(s.phase==='items')return 'gear';
  if(s.phase==='dice')return 'item';
  if(track==='talk')return 'scan';
  if(track==='turn'||track==='done')return track;
}

export function createEscapeAudio(role,notify,soften){
  const phone=role==='player',screen=role==='screen';
  const mixer=createMixer({
    ns:'eh',prefs:'escape-audio:'+role,notify,names:samples,tap:'done',
    fxVolume:phone?32:48,fxOn:!phone,pathFor:id=>'/audio/escape-'+id+'.wav'
  });
  let active,segment='',deadline,lastLeft,armed=false;
  function preload(){
    if(armed||!mixer.effectsOn())return;
    mixer.warm(phone?personal:shared);
    armed=true;
  }
  function prime(warm=true){
    if(mixer.effectsOn()&&mixer.prime()&&warm)preload();
  }
  function cancel(){
    active?.abort();
    active=null;
  }
  function action(act,id){
    cancel();
    active=new AbortController();
    mixer.action(act,id,active.signal);
    if(act==='ehFx')preload();
  }
  function play(id,s,stamp,{signal,sync=false,rate=1,wait=100}={}){
    if(!id||document.hidden||signal?.aborted||!mixer.audible())return;
    cancel();
    active=new AbortController();
    const controller=active;
    if(signal){
      const stop=()=>controller.abort();
      signal.addEventListener('abort',stop,{once:true});
      controller.signal.addEventListener('abort',()=>signal.removeEventListener('abort',stop),{once:true});
    }
    // Keep player commands local. Shared stamps carry no hand or target data.
    const claim=phone?null:current=>claimCue('floor:fx:'+s.code,stamp,
      ()=>current()&&!document.hidden&&mixer.audible(),screen?0:wait);
    void mixer.effect(id,rate,false,controller.signal,{claim,sync,interrupt:true});
  }
  function live(s,old,restoring=false){
    if(!old&&!phone)prime();
    const fresh=!restoring&&old&&old.code===s.code&&s.version===old.version+1&&!document.hidden;
    if(s.phase==='lobby'||s.remaining!=null||restoring||old?.phase!==s.phase)cancel();
    if(!['review','playback'].includes(s.phase))segment='';
    else if(old?.phase!==s.phase||old?.round!==s.round)segment=fresh&&s.remaining==null?'r:'+s.version:'';
    if(!fresh||s.remaining!=null)return false;
    if(phone){
      const seat=s.players.find(p=>p.id===s.me)?.seat;
      if(s.phase==='turn'&&seat&&s.current===seat&&!s.finished.includes(s.current)&&
        (old.phase!=='turn'||s.current!==old.current||old.round!==s.round))play('turn',s);
      return false;
    }
    const id=phaseCue(s,old);
    if(id)play(id,s,'s:'+s.version,{sync:id==='dice'});
    return mixer.audible()&&!!(id||segment);
  }
  function frame(s,index,data,at){
    if(phone||at.paused||document.hidden||s.remaining!=null)return;
    if(at.action==='replay')segment='replay:'+s.version;
    if(!segment)return;
    const id=settlementCue(index,data);
    if(!id)return;
    if(mixer.effectsOn())soften?.();
    play(id,s,segment+':'+index,{signal:at.signal,sync:id==='rocket'});
  }
  function confirm(type,data,before,after){
    if(!phone)return;
    const id=actionCue(type,data,before,after);
    if(id==='skill')play('scan',after,null,{rate:.79});
    else play(id,after,null,{sync:id==='dice'});
  }
  function timer(s,left){
    if(phone||!s.deadline||s.remaining!=null||!['talk','turn','items','rations'].includes(s.phase))return;
    if(s.deadline===deadline&&lastLeft>5&&left===5)play('tick',s,'t:'+deadline,{wait:460});
    deadline=s.deadline;lastLeft=left;
  }
  function dispose(){
    cancel();mixer.dispose();armed=false;segment='';deadline=lastLeft=undefined;
  }
  return {prime,live,frame,confirm,timer,action,cancel,dispose,input:mixer.input,update:mixer.update};
}
