import {time} from './shared.js';
import {clockState} from './match-clock.js';
import {isStarDiscussion} from './star-rules.js';

export function starClockStatus(talk,{paused,expired}){
  if(paused)return '已暂停';
  if(expired)return talk?'时间到':'已超时';
  return talk?'讨论剩余':'行动剩余';
}

// The server controls deadlines. Full bot demos follow the host's playback
// speed, and the action clocks never disable moves when time runs out.
export function starClock(s){
  const stage=s.star?.stage;
  if(!stage||stage==='ended'||!s.players.some(p=>!p.bot))return null;
  const clock=clockState(s);
  if(!clock)return null;
  const {paused,expired,left}=clock;
  const talk=isStarDiscussion(stage);
  const label=talk?'讨论剩余':'行动剩余';
  const status=starClockStatus(talk,clock);
  const title='<span data-star-clock-status>'+status+'</span>';
  const face='<b data-time data-star-clock role="timer" aria-label="'+label+'时间">'+time(left)+'</b>';
  const next=stage==='free'?'到时自动开始竞拍':stage==='discuss'?'到时自动进入占领阶段':'超时可继续操作';
  return {paused,expired,talk,face,title,next};
}
