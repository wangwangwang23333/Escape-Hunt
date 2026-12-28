// Settings use whole seconds. Saved clocks and live deadlines use milliseconds.
export const discussionSeconds=300, actionSeconds=60, extensionSeconds=30;
export const escapeTimes=Object.freeze({talk:discussionSeconds,turn:actionSeconds,review:90});
export const openingSeconds=600;
export const escapeTimeRange=Object.freeze({min:15,max:1800});
export const inRange=(n,{min,max})=>Number.isInteger(n)&&n>=min&&n<=max;
export const durationLabel=(seconds,unit='分钟')=>seconds===0?'不限时':
  seconds%60?seconds+' 秒':seconds/60+' '+unit;

// Never use a truthiness test here. A paused clock at zero can still be extended.
export function remainingAt({deadline,remaining},now=Date.now()){
  return deadline==null?remaining??null:Math.max(0,deadline-now);
}
export function clockState(state,now){
  const ms=remainingAt(state,now);
  if(ms===null)return null;
  const left=Math.ceil(ms/1000),paused=state.remaining!=null;
  return {left,paused,due:!paused&&left<=10,expired:!paused&&left===0};
}
