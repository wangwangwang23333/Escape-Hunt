import {audioButton,mixerPanel,createMixer} from './game-audio.js';

const samples={roll:'掷骰',skill:'技能',trip:'绊倒',finish:'冲线'};
const clips=['enter','roll','step','skill','trip','star','swap','finish'];
const effects={twist:'skill',bonus:'enter',roll:'roll',skill:'skill',trip:'trip',stand:'enter',swap:'swap',warp:'swap',
  stars:'star',out:'trip',control:'swap',finish:'finish',enter:'enter',step:'step',tile:'enter'};
export const sportAudioButton=compact=>audioButton(compact,'sp');
export const sportAudioPanel=()=>mixerPanel('sp','跑偏也算跑','胡闹运动会 · 赛场配乐',samples,
  '只调整本机声音。投屏时，建议只开一台设备的声音。');

export function createSportAudio(role,notify){
  const host=role==='host';
  const mixer=createMixer({
    ns:'sp',prefs:'sport-audio:'+role,notify,names:samples,theme:'relay',tap:'enter',
    music:21,fxVolume:51,fxOn:host,rememberMusic:true,duck:['finish','skill'],
    pathFor:id=>'/audio/sport-'+id+(id==='relay'?'.mp3':'.wav')
  });
  let started=false,lastStep=-Infinity;
  function begin(){
    if(!mixer.prime()||started)return;
    started=true;
    mixer.start(host);
    mixer.warm(clips);
  }
  function cue(type,index=0,speed=1,signal){
    if(!Object.hasOwn(effects,type)||signal?.aborted||document.hidden)return;
    // At 4× speed keep the footsteps distinct rather than stacking samples.
    if(type==='step'){
      if(performance.now()-lastStep<90)return;
      lastStep=performance.now();
    }
    const rate=type==='step'?(index%2?1.17:1):type==='enter' ? .93+index*.055 : 1;
    void mixer.effect(effects[type],rate*Math.min(1.55,Math.sqrt(speed)),false,signal);
  }
  // Reduced motion still gets a single cue, never the whole chain at once.
  function brief(events){
    const last=events?.findLast(e=>Object.hasOwn(effects,e.type));
    if(last)cue(last.type);
  }
  function interact(act,inGame){
    if(['spMusic','spAudio','spSample','spFx'].includes(act))return;
    if(inGame)begin();
    if(['sportSelect','sportDraft','sportPick'].includes(act))cue('enter');
  }
  return {...mixer,begin,cue,brief,interact,dispose(){started=false;mixer.dispose()}};
}
