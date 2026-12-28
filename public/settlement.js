import {MAX_SEATS} from './seats.js';
import {done,esc,icon,num} from './shared.js';

export const stepNames=['房间','战斗','暗影','轰炸','毒气','水粮','道具','生死'];
export function hpGrid(rows,me,label='本步结算后生命'){
  if(!Array.isArray(rows)||!rows.length||!rows.every(r=>Number.isInteger(r?.seat)&&r.seat>=1&&r.seat<=MAX_SEATS&&
    Number.isInteger(r.hp)&&r.hp>=0&&r.hp<=10&&Number.isInteger(r.delta)))return '';
  return '<div class="step-hp" role="group" aria-label="'+esc(label)+'">'+rows.map(({seat,hp,delta,shadow})=>{
    const diff=delta?(delta>0?'+':'−')+Math.abs(delta):'';
    const tone=shadow?'ghost':hp<=3?'low':hp<=6?'mid':'';
    return '<div class="hp-seat '+tone+(seat===me?' mine':'')+'" data-seat="'+num(seat)+'"'+
      ' aria-label="'+num(seat)+' 号 '+esc(hp)+' 血 '+(shadow?'暗影':diff)+'">'+
      '<span>'+num(seat)+'号</span><strong>'+esc(hp)+'</strong>'+
      '<small class="'+(shadow?'shade':delta<0?'down':delta?'up':'')+'">'+(shadow?'暗影':diff||'血')+'</small></div>';
  }).join('')+'</div>';
}
export const waitingForHost=s=>s.guided&&s.phase==='turn'&&done(s)&&!s.swapPending;
const timeline=(current,completed)=>'<ol class="st-track" aria-label="本轮结算进度">'+
  stepNames.map((title,i)=>'<li'+(i+1===current?' aria-current="step"':i<completed?' class="checked"':'')+
    '><b>'+(i<completed?icon('check'):i+1)+'</b>'+title+'</li>').join('')+'</ol>';

// A projection of the server phase. Browsing public results is always read-only.
export function settlement(s,phone=false){
  if(!s.guided)return '';
  const c=s.checks||{};
  if(waitingForHost(s)){
    if(phone){
      const food=s.round===1?'首轮免交水粮':c.interactive?'第 6 步确认水粮':'按预选上交水粮';
      return '<section class="st-live" aria-label="结算准备">'+timeline(0,0)+
        '<div class="st-next">'+food+(c.itemStage?' · 第 7 步确认道具':'')+'</div>'+
        (c.warning?'<p class="caution">'+esc(c.warning)+'</p>':'')+'</section>';
    }
    const stage=(mark,title,desc)=>'<li><b>'+mark+'</b><div><strong>'+title+'</strong><p>'+desc+'</p></div></li>';
    const skip=s.round===1?'首轮免交水粮。':c.interactive?'手机确认，缺一项扣 1 血。':'按预选上交，每缺一项扣 1 血。';
    return '<section class="st-preview" aria-label="结算准备"><div class="st-title">'+icon('list')+'<h2>本轮结算顺序</h2></div>'+
      '<ol>'+stage('1–5','房间、战斗、暗影、火箭筒、毒气',s.autoAdvance?'完成选择后自动结算。':'房主开始后自动结算。')+
      stage('6','水粮',skip)+stage('7','道具与状态',c.itemStage?'手机确认，果汁逐瓶投骰。':'按预选使用道具。')+
      stage('8','生死判定','先判死亡，再复活累计吸血至少 2 点的暗影。')+'</ol>'+
      (c.warning?'<p class="caution">'+esc(c.warning)+'</p>':'')+'</section>';
  }
  const step={rations:6,items:7,dice:7,review:8}[s.phase];
  if(!step)return '';
  const isReview=s.phase==='review',dice=c.dice;
  // The phone already shows the current phase and clock. Keep the progress
  // strip and its recap anchor without repeating the heading above the form.
  if(phone&&!isReview)return '<section class="st-live" aria-label="结算第 '+step+' 步">'+timeline(step,step-1)+'</section>';
  const content=s.phase==='rations'?'确认水粮':s.phase==='items'?'确认道具':
    s.phase==='dice'?'第 '+Number(dice?.index||1)+' 瓶果汁':'核对结果';
  const next=s.phase==='rations'?(c.itemStage?'下一步确认道具':'下一步结算道具'):s.phase==='items'?'下一步投骰或判定生死':
    s.phase==='dice'?(dice?.result?(s.autoAdvance?(s.remaining==null?'即将继续':'已暂停'):'等待房主继续'):s.players?.find(p=>p.seat===s.current)?.bot?'人机自动投骰':'等待 '+num(s.current)+' 号投骰'):c.ended?'即将揭晓排名':'即将进入第 '+(s.round+1)+' 轮';
  return '<section class="st-live" aria-label="本轮结算进度"><div class="st-title"><strong>'+
    (isReview?'结算完成':'第 '+step+' 步')+'</strong>'+(phone?'':'<b>'+content+'</b>')+'<small>'+next+'</small></div>'+
    (isReview?'':timeline(step,step-1))+'</section>';
}
export function publicChanges(s){
  if(!s.guided||s.phase!=='review')return '';
  const old=s.history?.find(h=>h.round===s.round-1)?.scores||s.checks?.opening?.scores;
  if(!old)return '';
  const changes=[];
  for(const {seat,score} of s.players){
    const before=old.find(r=>r.seat===seat);
    const n=before?.score??before?.hp;
    if(!Number.isInteger(n)||!Number.isInteger(score)||n===score)continue;
    changes.push('<span class="'+(n<score?'up':'down')+'"><b>'+num(seat)+' 号</b> '+n+' → '+score+'</span>');
  }
  return '<section class="st-health"><h3>生命变化</h3>'+(changes.length?'<div>'+changes.join('')+'</div>':'<small>全员生命持平</small>')+'</section>';
}
