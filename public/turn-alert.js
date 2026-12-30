// One pulse per own action, even while the seat receives saves and SSE echoes.
// A hidden or paused turn can still be announced once on return or resume.
export function turnAlert() {
  let last='';
  return (s,device,visible=true)=>{
    const seat=s?.players?.find(p=>p.id===s.me)?.seat;
    const g=s?.star;
    const mine=s?.twins?s.twins.stage==='move'&&s.twins.current===s.twins.self:s?.forest?s.forest.actor===s.me:s?.sport?s.sport.current===seat||s.sport.stage==='pick'&&!s.sport.ready.includes(seat):
      g?g.current===seat||g.stage==='bid'&&g.eligible.includes(seat)&&g.self?.bid===null:
      s?.phase==='turn'&&seat===s.current&&!s.finished.includes(seat);
    if(!seat||!mine){
      last='';
      return false;
    }
    const key=[s.code,s.round,s.me,seat,g?.stage,g?.next,g?.bidRound,s.sport?.stage,s.forest?.match,s.forest?.step].join('/');
    if(last===key||s.remaining!=null||!visible)return false;
    last=key;
    try{
      if(device?.userActivation?.hasBeenActive!==false && typeof device?.vibrate==='function')device.vibrate(180);
    }catch{/* The timer, the action banner and the reference shortcut stay visible. */}
    return true;
  };
}
