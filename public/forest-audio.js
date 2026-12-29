import {audioButton,createMixer,mixerPanel} from './game-audio.js';
import {btn} from './shared.js';

const samples={strike:'出手',win:'捕食方胜',loss:'迎战方胜',draw:'战平',turn:'轮到我',phase:'阶段切换'};
const clips=Object.keys(samples);
const scopeKey='forest-audio:player:scope';
export const forestAudioButton=compact=>audioButton(compact,'fr');
export function forestAudioPanel(role){
  const phone=role==='player';
  const options=phone?'<div class="fr-scope" role="group" aria-label="音效范围">'+
    btn('frScope','只提醒我行动','','','data-id="turn"')+
    btn('frScope','全场音效','','','data-id="all"')+'</div>':'';
  return mixerPanel('fr','林间追迹','森林之战 · 循环配乐',samples,phone?
    '点击音效可试听。设置只影响这部手机。':'设置只影响本机。投屏时建议只在一台设备播放声音。',options);
}

export function createForestAudio(role,notify){
  const host=role==='host',phone=role==='player';
  const mixer=createMixer({
    ns:'fr',prefs:'forest-audio:'+role,notify,names:samples,theme:'theme',tap:'turn',
    music:20,fxVolume:phone?36:50,fxOn:host||phone,rememberMusic:true,
    duck:['win','loss','draw','turn','phase'],
    pathFor:id=>'/audio/forest-'+id+(id==='theme'?'.mp3':'.wav')
  });
  let personal=phone;
  if(phone)try{personal=localStorage.getItem(scopeKey)!=='all'}catch{}
  let armed=false,launching=false,started=false,mutedUntil=0,lastWindow='';
  function update(){
    mixer.update();
    if(phone)for(const button of document.querySelectorAll('[data-act=frScope]')){
      button.setAttribute('aria-pressed',String(button.dataset.id===(personal?'turn':'all')));
    }
  }
  function preload(){
    mixer.warm(personal?['turn']:clips);
  }
  function action(act,id){
    if(act==='frScope'){
      if(!phone||!['turn','all'].includes(id))return;
      mixer.prime();
      personal=id==='turn';
      try{localStorage.setItem(scopeKey,id)}catch{}
      update();
    }else mixer.action(act,id);
    if(act==='frFx'||act==='frScope')preload();
  }
  function start(auto){
    if(!armed||started)return;
    started=true;
    mixer.start(auto);
    preload();
  }
  function interact(act,inGame){
    if(['frMusic','frAudio','frFx','frSample','frScope'].includes(act))return;
    if(!inGame&&act!=='ready'&&act!=='forestStart')return;
    if(!mixer.prime())return;
    armed=true;
    if(inGame)start(false);
    else{
      // Unlock on the gesture, but wait for the accepted start to play music.
      launching=act==='forestStart'&&host;
      preload();
    }
  }
  function dispose(){
    armed=launching=started=false;
    mutedUntil=0;
    lastWindow='';
    mixer.dispose();
  }
  function live(s,old){
    const next=s?.forest,prev=old?.forest;
    if(!next){
      if(prev){dispose();update()}
      return;
    }
    if(!prev&&old?.phase==='lobby'){
      start(launching);
      launching=false;
    }
    // A response, the live stream and a notebook save can show the same turn.
    // Never sound a backlog after a reconnect or a backgrounded tab.
    const key=[s.code,next.match,next.step].join('/');
    if(lastWindow===key)return;
    lastWindow=key;
    if(!old||old.code!==s.code||s.version!==old.version+1||document.hidden)return;
    if(prev&&(next.match!==prev.match||next.step===prev.step))return;
    if(phone&&s.me&&next.actor===s.me){
      mutedUntil=performance.now()+700;
      void mixer.effect('turn');
      return;
    }
    if(personal||next.stage==='waiting')return;
    const phase=!prev||prev.stage==='waiting'||next.stage==='ended'||s.round!==old.round||next.n!==prev.n||
      ['auction','move'].includes(next.stage)&&next.stage!==prev.stage||
      prev.stage==='free'&&next.stage!=='free';
    // When a hit finishes the phase, let the result be the only cue.
    if(phase&&!next.events.slice(prev?.events.length??0).some(e=>e.hunt||e.cue))void mixer.effect('phase');
  }
  function cue(id,signal,rate=1){
    if(personal||signal?.aborted||document.hidden||performance.now()<mutedUntil)return;
    void mixer.effect(id,rate,false,signal);
  }
  function strike(signal){cue('strike',signal)}
  function result(outcome,signal){
    if(['win','loss','draw'].includes(outcome))cue(outcome,signal);
  }
  function skill(id,signal){
    if([2,5,16].includes(id))cue('strike',signal,.79);
    else if([9,15,17].includes(id))cue('phase',signal,1.34);
    else cue('phase',signal,.90);
  }
  return {update,input:mixer.input,action,interact,dispose,live,strike,result,skill};
}
