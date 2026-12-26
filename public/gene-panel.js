import {btn,esc,icon,num} from './shared.js';
import {avatar,isShadow} from './avatars.js';

function authorized(s){
  return !!(s?.me && !['host','screen'].includes(s.me) && s.sheet?.scan?.length &&
    s.players?.some(p=>p.id===s.me&&p.seat===s.sheet.seat));
}
const columns=['座号','武力','速度','负重'];
export function genePanel(s,key='0'){
  if(!authorized(s))return '';
  const slot=Number(key);
  const col=[0,1,2,3].includes(Math.abs(slot))?Math.abs(slot):0;
  const asc=slot<=0;
  const sorted=s.sheet.scan.slice().sort((a,b)=>(asc?1:-1)*(a[col]-b[col])||a[0]-b[0]);
  const header=columns.map((text,i)=>{
    const sort=i===col?(asc?'ascending':'descending'):'none';
    const next=col===i&&!asc?-i:i;
    return '<th scope="col" aria-sort="'+sort+'">'+btn('sortScan',text+(col===i?icon(asc?'up':'down'):''),'gp-sort','','data-id="'+next+'"')+'</th>';
  }).join('');
  const peak=columns.map((_,i)=>Math.max(...sorted.map(row=>row[i])));
  const rows=sorted.map(([n,...values])=>{
    const mine=s.sheet.seat===n, label=mine?'我':s.players.find(p=>p.seat===n)?.name||'';
    return '<tr data-scan-seat="'+n+'"'+(mine?' class="gp-me"':'')+'><th scope="row">'+
      btn('noteSeat',avatar(n,isShadow(s,n),s.players.find(p=>p.seat===n)?.avatar)+'<b>'+num(n)+'</b><span>'+esc(label)+'</span>','gp-player','','data-id="'+n+'" aria-label="'+esc(num(n)+' 号 '+label+' · 记笔记')+'"')+
      '</th>'+values.map((v,i)=>'<td><b'+(v>0&&v===peak[i+1]?' class="gp-high"':'')+'>'+v+'</b></td>').join('')+'</tr>';
  }).join('');
  return '<section class="gp-scan"><div class="gp-summary"><strong>第 '+s.round+' 轮 · 基因快照</strong><span>三项各 +1</span></div>'+
    '<table aria-label="基因库扫描结果"><thead><tr>'+header+'</tr></thead><tbody>'+rows+'</tbody></table>'+
    btn('saveScan','存入笔记 · 补全空白速度和负重','secondary gp-save','notes')+'</section>';
}
export function geneSnapshot(s){
  if(!authorized(s))return null;
  const data=s.sheet.scan.slice().sort((a,b)=>a[0]-b[0]);
  return {text:'第 '+s.round+' 轮 · 基因库\n'+data.map(([n,p,v,w])=>num(n)+' 号 · 武力 '+p+' / 速度 '+v+' / 负重 '+w).join('\n'),
    round:s.round,seats:data.map(([n])=>n),pin:false};
}
