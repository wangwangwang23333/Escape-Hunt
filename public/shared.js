import {extensionSeconds} from './match-clock.js';

export const $=s=>document.querySelector(s);
export const esc=(s='')=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
export const num=n=>String(n).padStart(2,'0');
export const time=n=>num(Math.floor(n/60))+':'+num(n%60);
// Ranking explanations only use final public results. Weapon bonuses are for combat.
export function rankRule(ranks){
  const allShadows=ranks?.length&&ranks.every(p=>p.hp===0);
  return (allShadows?'全员暗影，按生前上一轮血量排':'同血比武力，不计武器')+' · 积分 = 10 − 名次';
}
export const hpTone=value=>value<=3?'danger':value<=6?'warn':'safe';
export const floors=['2F','1F','B1','B2','B3','B4','B5','B6','B7'];
export const stages={twins:'双塔逃生',forest:'森林之战',sports:'比赛中',starwar:'对局中',lobby:'等待入座',talk:'自由讨论',turn:'依次行动',playback:'结算播放',items:'道具确认',rations:'上交水粮',dice:'果汁投骰',review:'结算确认',ended:'本局结束'};
const paths={
  act:'M4 5h16v16H4zM8 3v4m8-4v4M8 14l3 3 5-6',
  skill:'m14 2-11 12h8l-1 8 11-13h-8z',
  notice:'M3 8h5l12-5v16L8 14H3zM8 8v6m-3 0 2 7h4l-2-6',
  notes:'M15 3H4v18h16v-9m-11 3 1-4 9-9 3 3-9 9-4 1Z',
  like:'M3 10h4v11H3zM7 11l4-5 1-4c3 0 4 2 3 7h5q2 0 1 4l-2 6q-.4 2-3 2l-9-1',
  swords:'M3 3l4 1 12 12-3 3L4 7 3 3Zm11 16 5-5m-2 5 3 3M14 7l3-3 4-1-1 4-3 3M9 15l-4 4m-2 2 2-2m-2-4 6 6',
  plus:'M5 12h14M12 5v14',close:'m5 5 14 14M5 19 19 5',minus:'M5 12h14',next:'M4 12h16m-6-6 6 6-6 6',
  up:'m6 14 6-6 6 6',down:'m6 10 6 6 6-6',check:'m4 12 5 5L20 6',full:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  qr:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM21 14v3m0 4h-4m-3 0h.2',
  screen:'M3 4h18v13H3zM8 21h8m-4 0v-4',book:'M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14',
  settings:'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',phone:'M6 2h12v20H6zM11 19h2',
  edit:'M4 20l1-5L17 3l4 4L9 19zM15 5l4 4',pause:'M8 5v14M16 5v14',play:'m6 4 13 8-13 8z',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3',
  alert:'M12 3 2 21h20ZM12 10v4m0 3v.4',map:'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15M15 6v15',
  people:'M9 4a4 4 0 1 1 0 8 4 4 0 1 1 0-8M2 21a7 6 0 0 1 14 0M16 4a4 4 0 0 1 0 8m2 3a5 5 0 0 1 4 6',
  open:'M10 5H4v15h15v-6M14 3h7v7m0-7L10 14',back:'M9 4 3 10l6 6M3 10h12a6 6 0 0 1 0 12h-2',
  copy:'M9 9h11v12H9zM5 15H3V3h11v2',clock:'M12 7v6l4 2m5-3a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  history:'M3 5v5h5M3 10a9 9 0 1 1 1 7m8-10v5l3 2',sort:'M4 8h16l-4-4M20 16H4l4 4',
  list:'M4 6h2m4 0h10M4 12h2m4 0h10M4 18h2m4 0h10'
};
export const icon=id=>'<svg class="ico" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[id]+'"/></svg>';
export const btn=(act,text,cls='subtle',ic='',attrs='')=>'<button type="button" data-act="'+act+'" class="'+cls+'" '+attrs+'>'+(ic?icon(ic):'')+text+'</button>';
export function clockControls(paused,{extend=true,suffix=''}={}){
  const toggle=btn(paused?'resume':'pause',(paused?'继续':'暂停')+suffix,'secondary',paused?'play':'pause');
  const label=extensionSeconds+' 秒';
  return toggle+(extend?btn('extend',label,'secondary','plus','aria-label="加时 '+label+'"'):'');
}
export const tag=txt=>'<span class="tag">'+txt+'</span>';
// Only public player data can link a profession to a seat. Never infer one
// from the position of a name in the separately sorted list.
export function seatJob(s,p){
  return s.phase!=='lobby'&&s.publicJobs?.length&&p?.job&&s.publicJobs.includes(p.job)?p.job:'';
}
export function publicJobTag(s,p,render){
  const name=seatJob(s,p);
  if(!name)return '';
  return render?.(name)||'<bdi class="seat-job" title="'+esc(name)+'">'+esc(name)+'</bdi>';
}
export function publicJobs(s,render){
  if(s.phase==='lobby'||!s.publicJobs?.length||s.players?.some(p=>seatJob(s,p)))return '';
  return '<section class="public-jobs" aria-label="本局职业"><strong>'+icon('skill')+'本局职业</strong><div>'+
    s.publicJobs.map(job=>render?.(job)||'<span>'+esc(job)+'</span>').join('')+'</div></section>';
}
export const seat=(s,n)=>s.players.find(p=>p.seat===n);
export const who=(s,n)=>num(n)+' 号 · '+esc(seat(s,n)?.name);
export const done=s=>s.finished.includes(s.current);
export const operationName=next=>({items:'确认道具',rations:'上交水粮',dice:'果汁投骰'}[next]||'下一步');
export const advanceText=s=>s.swapPending?(s.checks?.warning?.includes('回牌')?'代交道具':'跳过使用'):s.phase==='playback'?'开始'+operationName(s.playback.next):s.phase==='items'?'结算道具':s.checks?.openingPending?'结算出生战斗':s.phase==='rations'?'结算水粮':s.phase==='dice'?(s.checks.dice.result?'继续结算':'代为投骰'):s.guided&&s.phase==='turn'?(done(s)?'开始结算':s.demo?'模拟当前行动':'跳过当前玩家'):s.guided&&s.phase==='review'&&s.checks.ended?'查看最终排名':s.phase==='talk'?'开始依次行动':s.phase==='turn'?(s.current===s.order.at(-1)?'进入结算':'下一位 · '+num(s.order[s.order.indexOf(s.current)+1])+' 号'):s.round===s.rounds?'确认并结束本局':'确认进入第 '+(s.round+1)+' 轮';
export const locationFields=s=>({phase:s.phase,current:s.current,round:s.round});
export const steps=s=>s.guided&&s.phase==='turn'&&done(s)&&!s.swapPending?'<div class="steps"><span>依次行动</span><span class="on">等待结算</span><span>核对结果</span></div>':s.initiative?.pending?'<div class="steps"><span class="on">抽取顺位</span>'+(s.skipDiscussion?'':'<span>自由讨论</span>')+'<span>依次行动</span></div>':s.checks?.openingPending?'<div class="steps"><span class="on">加点与选房</span><span>出生战斗</span><span>第 1 轮</span></div>':'<div class="steps">'+['talk','turn','review'].map((v,i)=>'<span class="'+(s.phase===v||(v==='review'&&['playback','dice','rations','items'].includes(s.phase))?'on':'')+'"><b>'+num(i+1)+'</b>'+(s.skipDiscussion&&v==='talk'?'行动准备':stages[v])+'</span>').join('')+'</div>';
