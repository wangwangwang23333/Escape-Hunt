import {MAX_SEATS} from './seats.js';
// Sparse rows in the seat's private notebook. Public HP is read from the
// current timeline, so undo/redo never leaves a stale copy in a player's notes.
export const metrics=[['hp','血量',10],['combat','战斗力',99],['speed','速度',99],['load','负重',99]];
const whole=(value,max)=>Number.isInteger(value)&&value>=0&&value<=max;
export function validStats(rows){
  if(!Array.isArray(rows)||rows.length>MAX_SEATS*13)return false;
  const seen=new Set();
  return rows.every(row=>{
    if(!Array.isArray(row)||row.length!==6)return false;
    const [seat,round,...data]=row, key=seat*13+round;
    if(!whole(seat,MAX_SEATS)||!seat||!whole(round,12)||seen.has(key))return false;
    seen.add(key);
    return data.some(n=>n!==null)&&data.every((n,i)=>n===null||whole(n,metrics[i][2]));
  });
}
export const currentRound=s=>s.checks?.openingPending?0:s.round||0;
export const readStats=(stats,seat,round)=>stats.find(r=>r[0]===seat&&r[1]===round)?.slice(2)??[null,null,null,null];
export function writeStat(stats,seat,round,key,raw){
  const i=metrics.findIndex(m=>m[0]===key);
  if(i<0||!whole(seat,MAX_SEATS)||!seat||!whole(round,12))return null;
  const field=raw.normalize('NFKC').trim();
  if(field&&(!/^\d{1,2}$/.test(field)||!whole(+field,metrics[i][2])))return null;
  const row=readStats(stats,seat,round);
  row[i]=field===''?null:+field;
  const next=stats.filter(r=>r[0]!==seat||r[1]!==round);
  if(row.some(n=>n!==null))next.push([seat,round,...row]);
  return next;
}
export function publicHP(s,seat,round=currentRound(s)){
  if(!s.guided||s.phase==='lobby'||round>currentRound(s))return null;
  const find=list=>list?.find(row=>row.seat===seat);
  const value=round===currentRound(s)?find(s.players)?.score:
    round===0?find(s.checks?.opening?.scores)?.hp:find(s.history?.find(h=>h.round===round)?.scores)?.score;
  return whole(value,10)?value:null;
}
function cell(n,prev){
  if(n==null)return '<td>—</td>';
  const diff=prev==null?0:n-prev;
  return '<td>'+n+(diff?'<small class="'+(diff>0?'gain':'loss')+'">'+(diff>0?'+':'−')+Math.abs(diff)+'</small>':'')+'</td>';
}
export function trendTable(s,stats,seat,selected){
  const all=[];
  for(let r=0;r<=currentRound(s);r++){
    const row=readStats(stats,seat,r);
    if(s.guided)row.unshift(publicHP(s,seat,r));
    all.push(row);
  }
  const rows=all.map((values,r)=>!r&&values.every(x=>x===null)&&all.length>1?'':'<tr'+(r===selected?' class="chosen"':'')+
    '><th scope="row">'+(r||'开局')+'</th>'+values.map((v,i)=>cell(v,all[r-1]?.[i])).join('')+'</tr>');
  return '<table aria-label="逐轮数值变化"><thead><tr><th>轮次</th>'+(s.guided?'<th>公示血</th>':'')+
    '<th>估血</th><th>战力</th><th>速度</th><th>负重</th></tr></thead><tbody>'+rows.reverse().join('')+'</tbody></table>';
}
export function estimates(s,stats,seat,round,open){
  if(!seat||s.phase==='lobby'||!s.players.some(p=>p.seat===seat))return '';
  const hp=publicHP(s,seat,round), values=readStats(stats,seat,round), now=currentRound(s);
  const rounds=Array.from({length:now+1},(_,i)=>now-i);
  return '<div class="nb-est-head"><select data-estimate-round aria-label="推测轮次">'+rounds.map(r=>
    '<option value="'+r+'"'+(r===round?' selected':'')+'>'+(r?'第 '+r+' 轮':'开局')+'推测</option>').join('')+'</select>'+
    (hp==null?'':'<span>公示 <b>'+hp+' 血</b></span>')+
    '<button type="button" data-nb="trend" aria-expanded="'+open+'">逐轮对比 '+(open?'▴':'▾')+'</button></div>'+
    '<div class="nb-fields">'+metrics.map(([key,label,max],i)=>
      '<label>'+label+'<input type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" data-estimate="'+key+
      '" data-seat="'+seat+'" data-round="'+round+'" aria-label="推测'+label+'" value="'+(values[i]??'')+'" placeholder="–" data-max="'+max+'"></label>').join('')+'</div>'+
    '<div class="nb-trends"'+(open?'':' hidden')+'>'+(open?trendTable(s,stats,seat,round):'')+'</div>';
}
