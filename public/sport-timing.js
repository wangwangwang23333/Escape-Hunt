import {athletes,portalTo} from './sport-rules.js';

// Use the same beats for the live board, the host's automatic actions and
// the server's podium clock. A hidden host has no DOM animation to wait for.
export const rollTimes=[620,410],landing=125,jump=570,exitTime=460;
export const stride=distance=>distance>8?185:245;
export const introEnd=1250;
export function entrantTime(id){
  const card=athletes[id];
  return Math.max(introEnd,(card.cue||card.summary).length*90);
}

function hold(e){
  if(e.type==='twist')return 3200;
  if(e.type==='tile'&&portalTo(e.effect))return 1100;
  if(e.type==='skill')return Math.max(950,e.text.length*78);
  if(e.type==='finish'||e.skipped)return 1200;
  return e.type==='tile'?600:720;
}
function length(e,duration,pause){
  if(e.type==='roll')return duration(rollTimes[0])+duration(rollTimes[1]);
  if(e.type==='swap'||e.type==='warp')return duration(jump)+duration(landing);
  if(e.type==='move'){
    const distance=Math.abs(e.to-e.from);
    return distance*duration(stride(distance))+duration(landing);
  }
  return pause(e)+(e.type==='out'?duration(exitTime):0);
}

export function eventTiming(g,catchUp=1){
  const raw=g.events.reduce((ms,e)=>ms+length(e,n=>n,hold),0);
  const speed=(g.eventSpeed||1)*Math.max(1,raw/8000)*catchUp;
  const duration=ms=>Math.max(38,Math.round(ms/speed));
  function pause(e){
    const min=e.type==='twist'?1500:e.type==='tile'&&portalTo(e.effect)?640:0;
    return Math.max(min,duration(hold(e)));
  }
  const total=g.events.reduce((ms,e)=>ms+length(e,duration,pause),0);
  return {speed,duration,pause,total};
}

export function playbackMs(g,reveal=false,allBots=false){
  const intro=reveal?g.runners.reduce((ms,r)=>ms+entrantTime(r.id),introEnd):0;
  return Math.ceil(intro/(allBots?g.eventSpeed||1:1))+eventTiming(g).total;
}
