import {isStarDiscussion} from './star-rules.js';
import {btn} from './shared.js';

// Only the host schedules steps. The server rechecks the actor and version.
export function starTask(s){
  const g=s.star;
  if(s.phase!=='starwar'||!g)return null;
  const bots=s.players.filter(p=>p.bot).map(p=>p.seat);
  if(!bots.length)return null;
  if(isStarDiscussion(g.stage)){
    return bots.length===s.players.length?{type:'star',op:'advance'}:null;
  }
  const ready=g.stage==='bid'?g.eligible.some(n=>bots.includes(n)&&!g.submitted.includes(n)):bots.includes(g.current);
  return ready?{type:'starBot'}:null;
}
export function botControls(s,{paused=false,speed=1}={}){
  const task=starTask(s);
  const count=s.players.filter(p=>p.bot).length;
  if(!count)return '';
  return '<div class="sa-buttons" aria-label="人机控制">'+
    btn('saPause',paused?'继续人机':'暂停人机','',paused?'play':'pause','aria-pressed="'+paused+'"')+
    btn('saStep','单步','','next',task?'title="执行一步并暂停"':'disabled title="等待真人操作"')+
    btn('saSpeed',speed+'×','','','aria-label="切换人机速度，当前 '+speed+' 倍"')+'</div>';
}
export const nextSpeed=value=>value===1?2:value===2?4:1;
export function botDelay(s,speed){
  const g=s.star;
  const time=isStarDiscussion(g.stage)?2800:
    (g.event?.effect||g.event?.type)==='blast'?2200:g.stage==='bid'?600:g.stage==='order'?1500:1100;
  return Math.max(180,Math.round(time/speed));
}
