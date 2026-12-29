import {btn,esc,icon,num} from './shared.js';
import {sprite,seatFace} from './plaza-sprites.js';
import {avatarArt,avatarNames,tenthPortrait} from './avatar-art.js';

// A seat may be at zero HP while still able to heal. The server marks shadows
// after the death check and removes the mark at the start of a revival round.
export function isShadow(s,n) {
  if(!s||s.phase==='lobby'||s.guided===false)return false;
  const seats=s.checks?.shadows;
  return Array.isArray(seats)?seats.includes(n):s.sheet?.shadow===true&&s.sheet.seat===n;
}

// Badges reflect the latest public snapshot, never a sheet, note or past event.
function canShowEffects(s,n) {
  return s?.checks&&s.guided!==false&&s.phase!=='lobby'&&s.phase!=='ended'&&
    !s.checks.shadows?.includes(n);
}
export function infectionLayers(s,n) {
  const rows=s?.checks?.infected;
  if(!Array.isArray(rows)||!canShowEffects(s,n))return 0;
  const layers=rows.find(row=>Array.isArray(row)&&row[0]===n)?.[1];
  return Number.isSafeInteger(layers)&&layers>0?layers:0;
}
function infectionLabel(s,n) {
  const layers=infectionLayers(s,n);
  return layers?'感染 '+layers+' 层':'';
}
export function infectionBadge(s,n) {
  const label=infectionLabel(s,n);
  return label?'<span class="infection-badge">'+label+'</span>':'';
}

// One badge per effect, even if a second dose was consumed this round.
const doseLabels={active:'肾上腺素',pending:'肾上腺素·下轮',both:'肾上腺素·续至下轮'};
function dose(s,n){
  if(!canShowEffects(s,n)||s.checks.ended)return '';
  const drug=s.checks.adrenaline;
  const has=key=>Array.isArray(drug?.[key])&&drug[key].includes(n);
  return has('active')?(has('pending')?'both':'active'):has('pending')?'pending':'';
}
export function statusLabel(s,n){
  return [infectionLabel(s,n),doseLabels[dose(s,n)]].filter(Boolean).join('，');
}
export function statusBadges(s,n,jobTag=''){
  const kind=dose(s,n);
  const html=jobTag+infectionBadge(s,n)+(kind?
    '<span class="adrenaline-badge '+kind+'">'+doseLabels[kind]+'</span>':'');
  return html?'<span class="seat-badges">'+html+'</span>':'';
}

// A dark outline keeps the pale spirit distinct on both portraits and cards.
export const ghost='<svg class="sh-ghost" viewBox="0 0 32 32" aria-hidden="true" focusable="false">'+
  '<circle cx="16" cy="16" r="15" fill="#302050" stroke="#cfb9ff" stroke-width="1.6"/>'+
  '<path d="M4 16A12 12 0 0 1 22 5a13 13 0 0 0-16 16Z" fill="#956ad9"/>'+
  '<path d="M5.5 24.5c4.9-4.7 1-9.3 4.4-14.2a8.7 8.7 0 0 1 15.8 5c0 4.5-1.3 6.2.6 9.4-3.4.5-5.3-.6-6.3-2-2.1 3.4-4.2 4.3-6.4 4.5l-.8-3.5q-3.6 2.6-7.3.8" fill="#ae85ff" stroke="#20183c" stroke-width="1.25" stroke-linejoin="round"/>'+
  '<path d="M7.8 22.8c2.8-5.6-.4-9.7 4.1-13.5C17.3 4.8 25 8 25 15.4c0 3.8-1.3 5.6-.4 7.4-2.2 0-3.8-1.6-4.7-3q-1.6 3.5-5.3 5l-.7-3.8q-2.8 1.9-6.1 1.8" fill="#fcf7ff"/>'+
  '<path d="M14.7 13.3v2.3m6.1-2.3v2.3" stroke="#321c54" stroke-width="2.7" stroke-linecap="round"/>'+
  '<path d="M7.1 7.2 8.2 10l2.7 1.1-2.7 1-1.1 2.8L6 12l-2.7-1L6 10z" fill="#ffe3a6"/></svg>';

const categories=[['toon','搞笑卡通',12],['meme','表情包',12],['original','默认头像',10]];
export function faceId(id) {
  return typeof id==='string'&&/^(?:original-(?:[1-9]|10)|(?:toon|meme)-(?:[1-9]|1[0-2]))$/.test(id)?id:'default';
}
export function avatar(n,shadow=false,choice) {
  const id=faceId(choice);
  const face=id==='default'?seatFace(n):id;
  const portrait=face.startsWith('original-')?Number(face.slice(9)):0;
  const index=portrait>=1&&portrait<=9?portrait:1;
  const x=(index-1)%3*50, y=Math.floor((index-1)/3)*50;
  const attrs=shadow?'role="img" aria-label="暗影" title="暗影" class="avatar avatar-shadow"':'aria-hidden="true" class="avatar"';
  const art=portrait?(portrait===10?tenthPortrait:''):avatarArt(face);
  return '<span '+attrs+' data-face="'+id+'" style="--x:'+x+'%;--y:'+y+'%">'+art+(shadow?ghost:'')+'</span>';
}

export function faceTrigger(n,shadow,id) {
  return btn('avatar',avatar(n,shadow,id)+(shadow?'':icon('edit')),'face-trigger','','aria-label="更换我的头像"');
}

export function joinFace(choice){
  const id=faceId(choice);
  const art='<span class="face-pair">'+avatar(1,false,id)+sprite(1,id)+'</span>';
  return '<input type="hidden" name="avatar" value="'+id+'">'+
    btn('avatar',art+'<span>'+(id==='default'?'选头像':'换头像')+'</span>','join-face','','aria-label="选择头像和广场小人"');
}

export function facePicker(choice,tab){
  const selected=faceId(choice);
  const [active,label,count]=categories.find(([key])=>key===tab)
    ||categories.find(([key])=>selected.startsWith(key+'-'))||categories[0];
  const tabs=categories.map(([key,text])=>btn('faceTab',text,'','','data-id="'+key+'" aria-pressed="'+(key===active)+'"')).join('');
  const list=Array.from({length:count},(_,i)=>{
    const id=active+'-'+(i+1),name=avatarNames[id]||label+' '+(i+1),on=id===selected;
    return btn('pickFace',avatar(1,false,id)+sprite(1,id)+(on?icon('check'):''),'face-option','',
      'data-id="'+id+'" aria-label="'+esc(name)+'" aria-pressed="'+on+'"');
  }).join('');
  return '<div class="face-tabs" role="group" aria-label="头像风格">'+tabs+'</div>'+
    '<div class="face-grid" role="group" aria-label="'+label+'">'+list+'</div>'+
    btn('pickFace','跟随座位'+(selected==='default'?icon('check'):''),'face-reset','','data-id="default" aria-pressed="'+(selected==='default')+'"');
}

export function orderSeat(s,n,cls) {
  const active=isShadow(s,n);
  const state=active?'暗影':statusLabel(s,n);
  const details=num(n)+' 号 · '+state;
  const label=state?' title="'+details+'" aria-label="'+details+'"':'';
  return '<i class="'+cls+(active?' sh-seat':'')+'"'+label+'>'+num(n)+(active?ghost:'')+'</i>';
}
