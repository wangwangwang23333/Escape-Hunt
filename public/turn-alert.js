// One pulse per own action, even while the seat receives saves and SSE echoes.
// A hidden or paused turn can still be announced once on return or resume.
export function turnAlert() {
  let last='';
  return (s,device,visible=true)=>{
    const seat=s?.players?.find(p=>p.id===s.me)?.seat;
    if(!seat||s.phase!=='turn'||seat!==s.current||s.finished.includes(seat)){
      last='';
      return false;
    }
    const key=[s.code,s.round,s.me,seat].join('/');
    if(last===key||s.remaining!=null||!visible)return false;
    last=key;
    try{
      if(device?.userActivation?.hasBeenActive!==false && typeof device?.vibrate==='function')device.vibrate(180);
    }catch{/* The timer, the action banner and the reference shortcut stay visible. */}
    return true;
  };
}
