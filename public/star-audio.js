import {audioButton,mixerPanel,createMixer} from './game-audio.js';
import {btn} from './shared.js';

export const starAudioButton=compact=>audioButton(compact);
const stages={mine:'deploy',claim:'advance',shop:'market'};
const cues={
  tap:'tap',claim:'claim',blast:'blast',car:'car',lens:'lens',robot:'robot',radar:'radar',defuse:'defuse',
  round:'round',bid:'bid',control:'control',arrange:'arrange',mine:'mine',discuss:'discuss',shop:'shop',
  result:'result',timeout:'timeout',start:'discuss',ban:'timeout',end:'tap',roundEnd:'shop'
};
export const starClips=[...new Set([...Object.values(cues),...Object.values(stages)])];
const names={bid:'竞拍',control:'成交',mine:'埋雷',claim:'占领',blast:'触雷',result:'终局',
  car:'冲锋车',lens:'透视仪',robot:'扫雷机器人'};
const privateKey='star-audio:player:private';
export function audioPanel(role){
  const phone=role==='player';
  const personal=phone?'<section><div><b>私密道具音效</b>'+
    btn('stPrivate','','','','aria-label="私密道具音效"')+'</div><small>雷达和排雷手仅在本机提示，建议戴耳机。</small></section>':'';
  return mixerPanel('st','星轨','星际之战 · 循环配乐',names,'点按可试听。音量只影响当前设备。',personal);
}

// One action may arrive via both HTTP and the event stream. Retain the
// visible effect ID when a last move also changes the stage.
export function liveCues(){
  let room,seen=new Set();
  return (s,old)=>{
    const e=s?.star?.event;
    if(!s?.star||s.code!==room){room=s?.code;seen=new Set()}
    if(!e)return;
    const id=e.effectId||e.id;
    if(seen.has(id))return;
    seen.add(id);
    if(!old||old.code!==s.code||old.version+1!==s.version||old.star?.event?.id===e.id)return;
    return e.effect||e.type;
  };
}

export function createStarAudio(role,notify,assets={}){
  const mixer=createMixer({ns:'st',prefs:'star-audio:'+role,notify,names,theme:'orbit',tap:'tap',duck:['blast','result','control'],
    pathFor:id=>assets[id]||'/audio/star-'+id+(id==='orbit'?'.mp3':'.wav')});
  const next=liveCues(),{prime,effect}=mixer;
  const player=role==='player';
  let personal=false,active,follow,lastRadar;
  if(player)try{personal=localStorage.getItem(privateKey)==='on'}catch{}
  function update(){
    mixer.update();
    const button=document.querySelector('[data-act=stPrivate]');
    if(button){
      button.textContent=personal?'已开启':'已关闭';
      button.setAttribute('aria-pressed',String(personal));
      button.disabled=!mixer.effectsOn();
    }
  }
  function cancel(){
    clearTimeout(follow);
    active?.abort();
    active=null;
  }
  function cue(type,event){
    const clip=type==='order'?stages[event?.stage]||'arrange':cues[type];
    if(!clip||document.hidden)return;
    cancel();
    active=new AbortController();
    void effect(clip,type==='ban' ? .76 : 1,false,active.signal,{interrupt:true});
  }
  function input(field){
    mixer.input(field);
    if(!mixer.effectsOn())cancel();
    update();
  }
  function action(act,id){
    if(act==='stPrivate'&&player){
      personal=!personal;
      try{localStorage.setItem(privateKey,personal?'on':'off')}catch{}
    }else{
      if(act==='stSample'||act==='stFx')cancel();
      if(act==='stSample')active=new AbortController();
      mixer.action(act,id,active?.signal);
    }
    update();
  }
  function interact(act){
    if(!prime())return;
    if(/^(?:sw(?:Cell|Row|Digit|Tool|Seat|Item|OrderBy|Precise|Col|Axis|Add|Cancel|Stop|Pass)|sn(?:Cell|Undo|Tool|Remove)|sa(?:Pause|Speed)|star(?:Start|Notes|Guide|Log)|addBot|fillBots|ready|srTab)$/.test(act))void effect('tap');
  }
  function live(s,old,restoring=false){
    update();
    const g=s.star,prev=old?.star,e=g?.event;
    const type=next(s,restoring?null:old);
    if(!g||restoring||s.remaining!=null||document.hidden){cancel();return}
    // Only the acting device receives a radar scan or the defuse prompt.
    // A successful defuse looks exactly like a claim on every other device.
    const own=personal&&g.self&&prev?.self&&s.me===old.me&&s.code===old.code&&s.version===old.version+1;
    if(!type){
      if(own&&!prev.self.radar&&g.self.radar&&g.self.bag.radar<prev.self.bag.radar&&lastRadar!==s.version){
        lastRadar=s.version;
        cue('radar');
      }
      return;
    }
    const disarmed=own&&type==='claim'&&prev.self.pending!=null&&g.self.bag.defuse<prev.self.bag.defuse;
    cue(disarmed?'defuse':type,e);
    // Resolve the action before announcing the next phase. A newer action
    // supersedes the delayed cue on fast bot turns.
    if(e.effect&&e.type!==type&&mixer.effectsOn()){
      const delay=type==='blast'?1200:type==='control'||disarmed?850:480;
      follow=setTimeout(()=>cue(e.type,e),delay);
    }
    return type;
  }
  function dispose(){cancel();lastRadar=undefined;mixer.dispose()}
  return {...mixer,interact,action,input,update,live,cue,cancel,dispose};
}
