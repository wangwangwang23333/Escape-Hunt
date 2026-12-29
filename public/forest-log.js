import {esc,icon,num} from './shared.js';
import {huntResults} from './forest-duels.js';
import {involves,resultRow,recordFor} from './forest-results.js';

function records(f){
  const receipts=f.self?.receipts||[];
  const privateRows=receipts.length?'<details class="fr-private"><summary>我的记录 · 仅自己可见</summary>'+
    receipts.slice().reverse().map(line=>'<p>'+esc(line)+'</p>').join('')+'</details>':'';
  const rows=f.events.filter(e=>!e.cue).reverse().map(e=>{
    const who=(e.people||[]).filter(p=>!e.text.includes(num(p.seat)+' 号 '+p.name)).map(p=>num(p.seat)+' '+esc(p.name)).join('　');
    const prefix='第 '+e.round+' 轮';
    const text=e.text.startsWith(prefix)?e.text.slice(prefix.length).trim():e.text;
    return '<li><span>第 '+e.round+' 轮</span><div>'+esc(text)+(who?'<small>'+who+'</small>':'')+'</div></li>';
  });
  return privateRows+'<h3>公开战报 · 按当时座号显示</h3><ol>'+rows.join('')+'</ol>';
}

const people=f=>'<option value="">全部玩家</option>'+f.people.map(p=>
  '<option value="'+esc(p.id)+'">'+num(p.seat)+' '+esc(p.name)+(p.id===f.self?.id?'（我）':'')+'</option>').join('');

function filteredRows(s,hits,round,id,start=0){
  const rows=[];
  for(let i=hits.length-1;i>=start;i--){
    const e=hits[i];
    if((!round||e.round===round)&&(!id||involves(e.hunt,id)))rows.push(resultRow(s,e,i));
  }
  return rows;
}

function resultList(s,hits,round,id){
  const rows=filteredRows(s,hits,round,id);
  return '<div class="fh-count"><span>当时座号 · 点昵称筛选</span><strong>共 '+rows.length+' 击</strong></div>'+
    (id?recordFor(hits,id,round):'')+
    (rows.join('')||'<p class="fh-empty">暂时没有符合条件的捕食记录</p>');
}

export function forestLog(s,section){
  const f=s.forest,hits=huntResults(f),mine=section==='mine'&&f.self?.id;
  const all=section==='all'||!hits.length;
  const pick=(key,title,symbol,on)=>'<button type="button" data-fr="'+key+'" aria-pressed="'+on+'">'+icon(symbol)+title+'</button>';
  return '<div class="fr-history">'+
    '<div class="fh-tabs">'+pick('hunt','捕食结果','swords',!all)+pick('all','全部记录','list',all)+'</div>'+
    '<div class="fh-hunts"'+(all?' hidden':'')+'>'+
      '<div class="fh-filters"><select aria-label="筛选轮次" data-round><option value="0">全部轮次</option>'+
        [1,2,3,4].map(n=>'<option value="'+n+'">第 '+n+' 轮</option>').join('')+'</select>'+
      '<select aria-label="按当前座号和昵称筛选玩家" data-person>'+people(f)+'</select>'+
      (f.self?'<button type="button" data-own aria-pressed="'+!!mine+'">只看我</button>':'')+'</div>'+
      '<div class="fh-list" data-total="'+hits.length+'">'+resultList(s,hits,0,mine)+'</div></div>'+
    '<div class="fh-records"'+(all?'':' hidden')+'>'+records(f)+'</div></div>';
}

function showHunts(el,s,live){
  const list=el.querySelector('.fh-list'),person=el.querySelector('[data-person]'),mine=el.querySelector('[data-own]');
  const panel=el.closest('dialog');
  const id=person.value,round=+el.querySelector('[data-round]').value;
  const hits=huntResults(s.forest),last=+list.dataset.total;
  list.dataset.total=hits.length;
  // Rebuild the seat labels only after migration. Keep the player filter
  // keyed to the same ID, including when someone else takes that number.
  const moved=live&&s.forest.people.some((p,i)=>person.options[i+1].value!==p.id);
  if(moved){person.innerHTML=people(s.forest);person.value=id}
  if(mine)mine.setAttribute('aria-pressed',String(id===s.forest.self.id));
  if(!live||moved||last>hits.length){
    list.innerHTML=resultList(s,hits,round,id);
    if(!live)panel.scrollTop=0;
    return;
  }
  // New hits append to immutable public history. Replays, selections and
  // older rows stay mounted when a new result arrives.
  const rows=filteredRows(s,hits,round,id,last);
  if(!rows.length)return;
  const before=panel.scrollTop,old=list.offsetHeight;
  list.querySelector('.fh-empty')?.remove();
  const counts=list.querySelector('.fh-count');
  if(id)list.querySelector('.fh-stats').outerHTML=recordFor(hits,id,round);
  list.querySelector(id?'.fh-stats':'.fh-count').insertAdjacentHTML('afterend',rows.join(''));
  counts.querySelector('strong').textContent='共 '+list.querySelectorAll('.fh-row').length+' 击';
  if(before>0)panel.scrollTop=before+list.offsetHeight-old;
}

export function bindForestLog(panel,read){
  const el=panel.querySelector('.fr-history'),person=el.querySelector('[data-person]');
  const mine=el.querySelector('[data-own]');
  if(mine?.getAttribute('aria-pressed')==='true')person.value=read().forest.self.id;
  el.onchange=()=>showHunts(el,read(),false);
  el.onclick=e=>{
    const key=e.target.closest('[data-fr]')?.dataset.fr;
    if(key){
      for(const button of el.querySelectorAll('[data-fr]'))button.setAttribute('aria-pressed',String(button.dataset.fr===key));
      el.querySelector('.fh-hunts').hidden=key!=='hunt';
      el.querySelector('.fh-records').hidden=key!=='all';
      panel.scrollTop=0;
    }else if(e.target.closest('[data-own],[data-participant]')){
      const s=read();
      const id=e.target.closest('[data-participant]')?.dataset.participant??s.forest.self.id;
      person.value=person.value===id?'':id;
      showHunts(el,s,false);
    }
  };
}

export function updateForestLog(panel,s){
  const el=panel.querySelector('.fr-history');
  const all=el.querySelector('.fh-records'),expanded=all.querySelector('.fr-private')?.open;
  all.innerHTML=records(s.forest);
  if(expanded)all.querySelector('.fr-private')?.setAttribute('open','');
  showHunts(el,s,true);
}
