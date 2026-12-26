import {esc,num} from './shared.js';
import {thumbnail} from './cards.js';

// Only score completed public rows. Never read a private plan, a bag, a
// free-text bulletin, or the current report (which also exists in history).
const prizes=[
  ['果汁','果汁品鉴家','果汁',n=>'果汁 '+n+' 瓶'],
  ['药片','随身药箱','药片',n=>'药片 '+n+' 片'],
  ['肾上腺素','全速冲刺','肾上腺素',n=>'肾上腺素 '+n+' 支'],
  ['水粮','补给达人','粮食',n=>n+' 轮交齐水粮'],
  ['好运','六点魔法','果汁',n=>'掷出 '+n+' 次 6 点'],
  ['逆转','绝地反击','背包',n=>'单轮净增 '+n+' 血']
];
export function highlights(s) {
  if(s?.guided!==true||s.phase!=='ended'||!s.history?.length)return [];
  const roster=new Set(s.players.map(p=>p.seat));
  const totals=new Map(prizes.map(([key])=>[key,new Map()]));
  function add(key,n){
    if(!roster.has(n))return;
    const group=totals.get(key);
    group.set(n,(group.get(n)||0)+1);
  }
  const rounds=new Map(s.history.filter(h=>Number.isInteger(h.round)&&h.round>0).map(h=>[h.round,h]));
  for(const [round,h] of rounds){
    const report=h.report;
    if(!Array.isArray(report))continue;
    for(const line of String(report[6]||'').split('；')){
      const match=/^([1-9]|10) 号使用(药片|肾上腺素|果汁)(?:（([1-6]) 点）)?$/.exec(line.trim());
      if(!match)continue;
      const [,seat,key,roll]=match;
      add(key,+seat);
      if(key==='果汁'&&roll==='6')add('好运',+seat);
    }
    const fed=new Set();
    for(const line of String(report[5]||'').split('；')){
      const hit=/^([1-9]|10) 号交水和粮食$/.exec(line.trim());
      if(hit)fed.add(+hit[1]);
    }
    for(const seat of fed)add('水粮',seat);
    const before=round===1?s.checks?.opening?.scores:rounds.get(round-1)?.scores;
    if(!Array.isArray(before))continue;
    for(const {seat,score} of h.scores||[]){
      const previous=before.find(p=>p.seat===seat);
      const old=round===1?previous?.hp:previous?.score;
      if(!roster.has(seat)||![old,score].every(hp=>Number.isInteger(hp)&&hp>=0&&hp<=10))continue;
      const gain=score-old;
      if(gain>=2)totals.get('逆转').set(seat,Math.max(gain,totals.get('逆转').get(seat)||0));
    }
  }
  const result=[];
  for(const [key,title,item,line] of prizes){
    const entries=[...totals.get(key)];
    if(!entries.length)continue;
    const count=Math.max(...entries.map(([,n])=>n));
    const seats=entries.filter(([,n])=>n===count).map(([seat])=>seat).sort((a,b)=>a-b);
    result.push({key,title,item,seats,count,description:line(count),winners:seats.map(seat=>({
      seat,name:s.players.find(p=>p.seat===seat)?.name||''
    }))});
  }
  return result;
}
export function honorsHTML(awards){
  return '<div class="hl-grid">'+awards.map(a=>
    '<article class="hl-prize" data-honor="'+esc(a.key)+'">'+thumbnail(a.item)+
    '<div class="hl-copy"><h4>'+esc(a.title)+'</h4><p>'+esc(a.description)+(a.seats.length>1?' · 并列':'')+'</p>'+
    '<div class="hl-winners">'+a.winners.map(p=>'<span><i>'+num(p.seat)+'</i><bdi>'+esc(p.name)+'</bdi></span>').join('')+
    '</div></div></article>').join('')+'</div>';
}
export function highlightsHTML(s){
  const honors=highlights(s);
  if(!honors.length)return '';
  return '<section class="hl-section"><h3>本局荣誉</h3><small>各项最高纪录，不计入排名</small>'+honorsHTML(honors)+'</section>';
}
