import {esc,num} from './shared.js';

export function forestLog(s){
  const f=s.forest;
  const receipts=f.self?.receipts||[];
  const privateRows=receipts.length?'<details class="fr-private"><summary>我的记录 · 仅自己可见</summary>'+
    receipts.slice().reverse().map(line=>'<p>'+esc(line)+'</p>').join('')+'</details>':'';
  const rows=f.events.slice().reverse().map(e=>{
    const who=e.people.filter(p=>!e.text.includes(num(p.seat)+' 号 '+p.name)).map(p=>num(p.seat)+' '+esc(p.name)).join('　');
    const prefix='第 '+e.round+' 轮';
    const text=e.text.startsWith(prefix)?e.text.slice(prefix.length).trim():e.text;
    return '<li><span>第 '+e.round+' 轮</span><div>'+esc(text)+(who?'<small>'+who+'</small>':'')+'</div></li>';
  });
  return '<div class="fr-history">'+privateRows+'<h3>公开战报 · 按当时座号显示</h3><ol>'+rows.join('')+'</ol></div>';
}
