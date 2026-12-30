import {btn,esc,icon,num,done,seat,publicJobs,publicJobTag,hpTone} from './shared.js';
import {avatar,infectionLayers,statusBadges} from './avatars.js';

// Mid-game order is by the published score only. Never break ties with
// private combat stats. Official places are calculated at the end of play.
export function standings(s){
  const c=s.checks||{}, dead=new Set(c.shadows||[]);
  const last=s.history?.find(h=>h.round===s.round-1)?.scores||c.opening?.scores||[];
  const opening=s.round===1&&s.phase==='talk'&&c.opening;
  const bySeat=new Map(last.map(p=>[p.seat,p.score??(p.hp+(opening?p.loss||0:0))]));
  const sorted=s.players.slice().sort((a,b)=>Number(dead.has(a.seat))-Number(dead.has(b.seat))||
    b.score-a.score||a.seat-b.seat);
  let rank=1;
  return sorted.map((p,i)=>{
    const shadow=dead.has(p.seat), prev=sorted[i-1];
    if(prev&&(prev.score!==p.score||dead.has(prev.seat)!==shadow))rank=i+1;
    const old=bySeat.get(p.seat);
    return {p,rank,shadow,infected:infectionLayers(s,p.seat),
      delta:Number.isFinite(old)?p.score-old:0,order:s.order.indexOf(p.seat)+1};
  });
}
function stateFor(s,n,shadow){
  const {phase,checks:c}=s;
  const draws=s.initiative;
  if(draws?.pending){
    const card=draws.revealed.find(r=>r.seat===n);
    return card?['picked','第 '+card.rank+' 位']:['',seat(s,n).bot?'待补抽':'待抽'];
  }
  if(s.discussion&&c.ready.includes(n)){
    if(seat(s,n).bot)return ['',''];
    return s.discussion.confirmed.includes(n)?['ok','已结束']:['','讨论中'];
  }
  if(phase==='talk'&&s.guided)return c.ready.includes(n)?['ok','']:['wait','待确认'];
  if(phase==='turn')return s.finished.includes(n)?['ok','完成']:s.current===n?['acting','行动中']:
    s.order[s.order.indexOf(s.current)+1]===n?['next','下一位']:['',''];
  if(phase==='items'||phase==='rations'){
    const group=c[phase];
    if(!group.required.includes(n))return ['rt-exempt',shadow?'':phase==='rations'?'免交':'免确认'];
    return group.confirmed.includes(n)?['rt-done','已确认']:['rt-pending','待确认'];
  }
  if(phase==='dice'&&s.current===n)return ['acting',c.dice.result?c.dice.result+' 点':'投骰中'];
  return ['',''];
}
function progress(s){
  const all=s.players.length;
  if(s.initiative?.pending)return '已抽 '+s.initiative.revealed.length+' / '+all;
  if(s.discussion)return '已结束 '+s.discussion.confirmed.length+' / '+s.discussion.total;
  if(s.phase==='talk'&&s.guided)return '就绪 '+s.checks.ready.length+' / '+all;
  if(s.swapPending)return '等待确认';
  if(s.phase==='turn')return '已完成 '+s.finished.length+' / '+all;
  if(['items','rations'].includes(s.phase)){
    const {required,confirmed}=s.checks[s.phase];
    return '已确认 '+confirmed.length+' / '+required.length;
  }
  return s.guided?'存活 '+(all-(s.checks.shadows?.length||0))+' / '+all:all+' 人';
}
function life(p,shadow,delta,guided){
  const value=p.score;
  const color=shadow?'shade':hpTone(value);
  const meter=guided?'<span class="lb-track" aria-hidden="true"><i style="width:'+Math.min(100,Math.max(0,value*10))+'%"></i></span>':'';
  const change='<small class="lb-delta '+(delta>0?'gain':'loss')+'">'+(delta?(delta>0?'+':'−')+Math.abs(delta):'')+'</small>';
  return '<span class="lb-life '+color+'">'+meter+'<strong class="lb-hp" aria-label="'+value+(guided?' 血':' 分')+'">'+value+'</strong>'+change+'</span>';
}
// Replay a public boundary without changing the live state. In particular,
// hitting zero and becoming a shadow can be several frames apart.
function frameState(s,hp){
  const rows=new Map(hp.map(row=>[row.seat,row]));
  const seats=key=>hp.filter(row=>row[key]).map(row=>row.seat);
  const players=s.players.map(p=>({...p,score:rows.get(p.seat).hp}));
  const checks={...s.checks,shadows:seats('shadow'),
    infected:hp.filter(row=>row.infected).map(row=>[row.seat,row.infected]),
    adrenaline:{active:seats('active'),pending:seats('pending')},ended:false};
  return {players,checks,phase:s.phase,round:s.round,order:s.order,guided:s.guided,publicJobs:s.publicJobs};
}
// Twin engine IDs are contiguous even when lobby seats are not. Only the
// final server ranking can resolve equal HP or a round with no survivors.
export function twinState(s){
  const v=s.twins, shadows=[];
  const players=v.seats.map(p=>{
    const row=v.players.find(x=>x.id===p.id);
    const result=v.ranks.find(x=>x.id===p.id);
    if(row.shadow)shadows.push(p.seat);
    return {...p,score:result?.lastHp??row.hp,job:v.engineer===p.id?'工程师':'',result};
  });
  // Adapt the public turn state to the classic roster. Seats can have gaps.
  const number=id=>players.find(p=>p.id===id)?.seat;
  const order=(v.turnOrder??[]).map(number),ready=v.ready.map(number);
  const phase=v.stage==='talk'?'talk':v.stage==='move'?'turn':s.phase;
  const humans=players.filter(p=>!p.bot);
  const discussion=phase==='talk'?{total:humans.length,confirmed:humans.filter(p=>ready.includes(p.seat)).map(p=>p.seat)}:null;
  const sheet=v.self?{seat:number(v.self)}:null;
  return {...s,players,phase,discussion,sheet,checks:{shadows,ready:order},order,
    current:number(v.current),finished:ready,guided:true,publicJobs:v.engineer?['工程师']:[]};
}
export function leaderboard(s,host,frame){
  if(s.twins)s=twinState(s);
  if(frame?.hp)s=frameState(s,frame.hp);
  const rows=standings(s),card=s.initiative?.pending, prep=s.checks?.openingPending;
  const choosing=s.twins?.stage==='build',final=s.twins?.ended;
  if(final){
    for(const row of rows)row.rank=row.p.result.rank;
    rows.sort((a,b)=>a.rank-b.rank||a.p.seat-b.p.seat);
  }
  const ordered=!card&&!prep&&['talk','turn'].includes(s.phase);
  const confirm=['rations','items'].includes(s.phase);
  const rankColor=rows.at(-1)?.rank>1;
  const label=final?'最终排名':frame?.hp?esc(frame.title)+' · 生命':s.guided?'生命排行':'分数排行';
  const progressText=choosing?'已提交 '+s.twins.ready.length+' / '+s.players.length:progress(s);
  const valueLabel=final&&s.twins.ranks[0]?.lastHp!=null?'轮初生命':s.guided?'生命':'分数';
  const rowHTML=rows.map(({p,rank,order,shadow,delta})=>{
    const n=p.seat, current=s.phase==='turn'&&s.current===n&&!done(s);
    if(frame?.hp)delta=frame.hp.find(row=>row.seat===n).delta;
    const [state,status]=choosing?(s.twins.ready.includes(p.id)?['ok','已提交']:['wait','待提交']):
      final?['',p.result.power]:stateFor(s,n,shadow);
    const human=p.bot?p.name.replace(/^人机[·\s]+/,''):p.name;
    const bot=p.bot?'<small class="df-bot">人机</small>':'';
    const job=publicJobTag(s,p);
    const name='<b class="df-seat">'+num(n)+' 号</b> '+(job?'<bdi>'+esc(human)+'</bdi>':esc(human))+bot;
    const label='<span'+(job?' class="lb-named"':'')+'>'+name+'</span>'+statusBadges(s,n,job);
    return '<li data-seat="'+n+'" class="line-item lb-row '+state+(current?' now':'')+
      (s.phase==='turn'&&s.finished.includes(n)?' completed':'')+(shadow?' shadow':'')+'">'+
      '<span class="lb-rank'+(rankColor&&rank<=3?' place-'+rank:'')+'">'+rank+'</span>'+
      '<span class="lb-who'+(human.length>7?' df-long-name':'')+'">'+avatar(n,shadow,p.avatar)+'<span class="playername" title="'+esc(p.name)+'">'+
        label+'</span></span>'+
      life(p,shadow,delta,s.guided)+
      (ordered?'<span class="lb-order">'+num(order)+'</span>':'')+
      '<span class="lb-state">'+(shadow&&!final?'<span class="sh-label">暗影</span>':'')+status+'</span></li>';
  }).join('');
  const waiting=s.phase==='talk'&&s.guided&&(s.twins||s.checks.ready.length<s.players.length);
  const hideState=!choosing&&!final&&!card&&!waiting&&!['turn','items','rations','dice'].includes(s.phase)&&!rows.some(r=>r.shadow);
  return '<section class="box line-up lb-panel'+(ordered?' ordered':'')+(hideState?' df-no-state':'')+'">'+
    '<div class="lb-title"><h2>'+icon('people')+label+'</h2><span class="df-progress">'+progressText+'</span>'+
    (host&&!s.twins&&s.phase==='talk'&&!card&&!prep?btn('order','调整顺位','text','sort'):'')+'</div>'+
    '<div class="lb-columns"><span>排名</span><span>玩家</span><span>'+valueLabel+'</span>'+
    (ordered?'<span>顺位</span>':'')+'<span>'+(final?'基础武力':card?'抽卡':confirm?'确认':'状态')+'</span></div>'+
    '<ol class="line-items'+(confirm?' rt-roster':'')+'">'+rowHTML+'</ol>'+publicJobs(s)+'</section>';
}
