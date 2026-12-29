import {btn,esc,icon,num} from './shared.js';
import {athletes} from './sport-rules.js';
import {sprite} from './sport-sprites.js';
import {mark} from './sport-art.js';

function card(id,index=0,select=false){
  const c=athletes[id];
  const label=c.name+'，'+c.cue+(index?'，第 '+index+' 位出战':'');
  const attrs='data-id="'+id+'" aria-label="'+esc(label)+'"'+(select?' aria-pressed="'+!!index+'"':'');
  return btn(select?'sportSelect':'sportInfo',
    '<i class="sp-portrait">'+sprite(id)+'</i>'+
    '<span class="sp-talent">'+c.name+'<small>'+esc(c.cue)+'</small></span>'+
    (index?'<b>'+index+'</b>':''),'sp-card','',attrs);
}

function profile(id,order=0){
  const c=athletes[id];
  return '<article class="sp-profile"><div>'+sprite(id)+'</div><section>'+
    '<h3>'+(order?'<b>'+order+'</b>':'')+c.name+'<small>'+c.when+'</small></h3>'+
    '<p>'+esc(c.summary)+'</p></section></article>';
}

export function sportDetails(s,id){
  const g=s.sport,me=s.players.find(p=>p.id===s.me);
  const pick=g.stage==='draft'&&me?.seat===g.current&&g.market.includes(id);
  const extra=g.stage==='race'&&g.self?.powers?.find(p=>p.id===id)?.abilities.filter(n=>n!==id);
  return '<div class="sp-inspect">'+profile(id)+'</div>'+
    (extra?.length?'<section class="sp-powers"><h3>当前技能</h3>'+extra.map(n=>profile(n)).join('')+'</section>':'')+
    (pick?btn('sportDraft','选入我的队伍','primary','plus','data-id="'+id+'"'):'');
}

function sequence(s){
  const {upcoming}=s.sport;
  return '<div class="sp-sequence" aria-label="轮抽顺序"><span>轮抽顺序</span>'+
    upcoming.map((seat,i)=>'<b class="sp-no" data-team="'+seat+'"'+
      (i===0?' aria-current="step"':'')+'>'+num(seat)+'</b>').join('')+'</div>';
}

export function draft(s,phone){
  const {market,self,rows}=s.sport,team=self?.team||[];
  const n=market.length,solo=s.players.length===2;
  const picked=rows.reduce((total,row)=>total+row.count,0);
  const progress=solo?'第 '+(picked<8?1:2)+' 批':'候选 '+n+' 人';
  const columns=n<=3?n:n===4?2:n<=12&&n!==8?3:4;
  const roster=phone&&team.length?
    '<details class="sp-bench" data-roster="team"><summary>我的队伍 · '+team.length+' / '+(solo?8:4)+
    '<i>'+team.map(id=>sprite(id)).join('')+'</i></summary>'+team.map(id=>profile(id)).join('')+'</details>':'';
  return '<div class="sp-draft sp-market" data-size="'+(n>12?'full':n>6?'medium':n>3?'small':'last')+'">'+
    '<div class="sp-draw-order">'+sequence(s)+'<strong>'+progress+'</strong></div>'+roster+
    '<div class="sp-grid" style="--columns:'+columns+'">'+market.map(id=>card(id)).join('')+'</div></div>';
}

function progress(s){
  const {ready}=s.sport;
  return '<div class="sp-ready" aria-label="已锁定 '+ready.length+' 队">'+
    s.players.map(p=>'<span class="sp-no" data-team="'+p.seat+'" data-locked="'+ready.includes(p.seat)+'">'+
      num(p.seat)+(ready.includes(p.seat)?icon('check'):'')+'</span>').join('')+'</div>';
}

export function picks(s,phone,chosen=[],preview=''){
  const {ready,self}=s.sport,required=s.players.length===2?2:1,count=ready.length+' / '+s.players.length;
  if(preview)return '<section class="sp-field sp-prestart">'+preview+'<div class="sp-prestart-info">'+
    '<b>'+mark('flag')+(s.sport.layout==='random'?'随机布局':'经典布局')+'</b><span>每队选 '+required+' 位，全员锁定后亮牌</span>'+progress(s)+'</div></section>';
  if(!phone)return '<section class="sp-secret sp-reveal"><div><h2>'+mark('flag')+'秘密选将</h2>'+
    '<strong>'+count+'</strong><span> 队已锁定</span>'+progress(s)+
    '<p>每队选 '+required+' 位，全员锁定后亮牌</p></div></section>';
  if(self.picked.length)return '<div class="sp-lock sp-locked">'+
    '<h2>'+icon('lock')+'阵容已锁定</h2><p>'+count+' 队已锁定，等大家一起亮牌</p>'+
    progress(s)+self.picked.map((id,i)=>profile(id,i+1)).join('')+'</div>';
  return '<div class="sp-lineup sp-choose"><div><h3>'+(required===2?'按出场顺序选 2 位':'选 1 位出战')+'</h3>'+
    '<small>再点可取消</small></div>'+
    '<div class="sp-grid">'+self.team.map(id=>card(id,chosen.indexOf(id)+1,true)).join('')+'</div>'+
    btn('sportPick','锁定阵容 · '+chosen.length+' / '+required,'primary','lock',chosen.length===required?'':'disabled')+
    '<div class="sp-preview" aria-live="polite">'+(chosen.length?chosen.map((id,i)=>profile(id,i+1)).join(''):'<p>选中后，这里会显示完整技能</p>')+'</div></div>';
}
