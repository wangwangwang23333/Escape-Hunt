import {esc,num,icon} from './shared.js';
import {parseMark} from './forest-mark.js';
import {suitNames} from './forest-rules.js';
import {glyph} from './star-icons.js';

// Draw each suit with the same view box so system emoji fonts can't change its size.
const paths={
  '♠':'M12 1C10 5 2 8 2 14a5 5 0 0 0 8.6 3.5Q10 21 7.5 23h9q-2.5-2-3.1-5.5A5 5 0 0 0 22 14C22 8 14 5 12 1Z',
  '♥':'M12 22C9 19 1 13 1 7.8 1 1.6 8.1-.3 12 5 15.9-.3 23 1.6 23 7.8 23 13 15 19 12 22Z',
  '♣':'M12 1a5.4 5.4 0 0 0-4 9 5.5 5.5 0 1 0 2.6 7.6Q10 21 7.5 23h9q-2.5-2-3.1-5.4A5.5 5.5 0 1 0 16 10a5.4 5.4 0 0 0-4-9Z',
  '♦':'M12 0 21.5 12 12 24 2.5 12Z'
};
export function suitMark(suit){
  if(!Object.hasOwn(paths,suit))return '';
  return '<svg class="fc-suit fc-'+(suit==='♥'||suit==='♦'?'red':'black')+
    '" viewBox="0 0 24 24" fill="currentColor" role="img" aria-label="'+suitNames[suit]+'"><path d="'+paths[suit]+'"/></svg>';
}
export function identityCard(x){
  const joker=x==='Joker';
  return '<span class="fc-id'+(joker?' fc-joker':x[0]==='♥'||x[0]==='♦'?' fc-red':' fc-black')+
    '" role="img" aria-label="'+esc(x)+'">'+(joker?'<i>✦</i>Joker':suitMark(x[0])+esc(x[1]||''))+'</span>';
}
export function numberCard(seat,copies=1){
  const extra=copies>1;
  return '<span class="fc-number'+(extra?' fc-stack':copies?'':' fc-missing')+'" role="img" aria-label="'+
    num(seat)+' 号卡，'+copies+' 张">'+num(seat)+(extra?'<sup>'+copies+'</sup>':'')+'</span>';
}

export const shield='<svg class="ft-shield" viewBox="0 0 24 24" aria-hidden="true">'+
  '<path d="M12 1 22 5v6q0 8-10 12Q2 19 2 11V5Z" fill="currentColor"/>'+
  '<path d="m7 12 3 3 7-7" fill="none" stroke="#063342" stroke-width="2.65" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export function noteTag(cell){
  if(!cell)return '';
  const {hp,identity}=parseMark(cell.mark);
  const sign=suitMark(identity[0]);
  const rank=sign?identity.slice(1):identity;
  const parts=[hp===null?'':hp,identity].filter(v=>v!=='');
  return '<span class="fn-tag" role="img" aria-label="笔记 '+esc(parts.join('，'))+'">'+icon('edit')+
    (hp===null?'':'<b>'+hp+'</b>')+sign+esc(rank)+'</span>';
}

const botMark='<span class="fc-bot" role="img" aria-label="人机" title="人机">'+glyph('robot')+'</span>';
export function forestName(p,tooltip=false){
  const text=p.bot?p.name.replace(/^人机[·・]/,''):p.name;
  return '<bdi'+(tooltip?' title="'+esc(p.name)+'"':'')+'>'+(p.bot?botMark:'')+esc(text)+'</bdi>';
}
