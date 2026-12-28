// Each interval is an editable touch target. Connectivity comes only from
// routes.mjs, which is also the server's validator. This layout never adds a move.
import {ids,byFloor,floor,name,spawn,passages} from './routes.mjs';

export const W=1080,H=894;
const bands=Object.keys(byFloor);
const left=[[72,172],[193,293],[314,414],[435,535],[556,656]];
const right=[[710,815],[836,941],[962,1067]];
const spans=[
 [[333,656],[710,1067]],
 [[144,289],[333,656],[710,842],[863,1067]],
 [...left,[710,868],[889,1067]],
 [...left,[710,1067]],
 [...left,...right],
 [[314,535],[556,656],...right],
 [[72,293],[314,460],[481,656],[710,897],[918,1067]],
 [[269,460],[481,656],[677,820],[841,1030]],
 [[481,656]]
];
const rooms={};
bands.forEach((key,i)=>byFloor[key].forEach((id,j)=>{
 const [x,r]=spans[i][j],t=14+99*i-(id==='B501'?99:0),b=88+99*i;
 rooms[id]={x,r,t,b,w:r-x,h:b-t,cx:(x+r)/2,cy:(t+b)/2};
}));
export const box=id=>rooms[id];
const tools={
 '201':'M-13-17C-13-4 13 4 13 17M13-17C13-4-13 4-13 17M-11-13H11M-9-7H9M-9 7H9M-11 13H11',
 '202':'M-7-12V12M7-12V12M-7 0H7M-18 0A18 18 0 1 0 18 0A18 18 0 1 0-18 0',
 '102':'M-17 0H-7L0-15 6 13 11 0H18M-18-10V10M18-10V10',
 B501:'M-17-7L0-16 17-7V11L0 19-17 11ZM-17-7L0 1 17-7M0 1V19M-9-11L8-3V5',
 B206:'M-15 0A15 15 0 1 0 15 0A15 15 0 1 0-15 0M-5 0A5 5 0 1 0 5 0A5 5 0 1 0-5 0M0-5V-11M0 5V11M-5 0H-11M5 0H11',
 B601:'M-12-16H12L10 0Q9 7 0 7Q-9 7-10 0ZM-10-6H10M0 7V17M-8 17H8',
 B701:'M-17-5H-5V-17H5V-5H17V5H5V17H-5V5H-17Z'
};
const word=(x,y,t,style)=>'<text text-anchor="middle" x="'+x+'" y="'+y+'" class="'+style+'">'+t+'</text>';
const path=(type,d)=>'<path class="sm-link '+type+'" d="'+d+'"/>';
function edges(){
 const list=[];
 for(const id of ids){
  const ref=passages(id),a=box(id);
  for(const to of [...ref.same,...ref.bridge]){
   const b=box(to);if(a.cx>b.cx)continue;
   const y=b.cy,x=a.r-1,r=b.x+1;
   if(ref.bridge.includes(to)){
    let d='M'+x+' '+(y-8)+'H'+r+'M'+x+' '+(y+8)+'H'+r;
    for(let k=x+8;k<r;k+=10)d+='M'+k+' '+(y-8)+'v16';
    list.push({id,to,kind:'bridge',d});
   }else list.push({id,to,kind:'same',d:'M'+x+' '+y+'H'+r});
  }
  for(const to of ref.down){
   const b=box(to), lo=Math.max(a.x,b.x)+9,hi=Math.min(a.r,b.r)-9;
   let x=(lo+hi)/2,y=a.b,z=b.t,d;
   if(lo>hi){
    const sign=Math.sign(b.cx-a.cx), s=sign>0?a.r-12:a.x+12,e=sign>0?b.x+12:b.r-12;
    d='M'+(s-11)+' '+y+'L'+(e-11)+' '+z+'M'+(s+11)+' '+y+'L'+(e+11)+' '+z;
    for(const t of [.33,.67])d+='M'+(s+(e-s)*t-11)+' '+(y+(z-y)*t)+'h22';
   }else{
    d='M'+(x-8)+' '+y+'V'+z+'M'+(x+8)+' '+y+'V'+z+'M'+(x-8)+' '+(y+8)+'h16M'+(x-8)+' '+(z-8)+'h16';
   }
   list.push({id,to,kind:'stair',d});
  }
 }
 list.push({id:'B105',to:'B503',kind:'chute',d:'M654 267H683V634H654'});
 return list;
}
const links=edges();
function drawEdges(route,focus){
 const on=new Set(),other=[];
 for(let i=1;i<route.length;i++){
  const start=route[i-1],end=route[i];
  const link=links.find(e=>e.id===start&&e.to===end||e.id===end&&e.to===start);
  if(link)on.add(link);
  else{
   const a=box(start),b=box(end);
   other.push(path('special','M'+a.cx+' '+a.cy+'Q'+((a.cx+b.cx)/2)+' '+Math.max(4,Math.min(a.cy,b.cy)-85)+' '+b.cx+' '+b.cy));
  }
 }
 return links.map(e=>path(e.kind+(on.has(e)?' active':e.kind!=='chute'&&focus&&(e.id===focus||e.to===focus)?' lit':''),e.d)).join('')+
   path('arrows','M673 347l10 11 10-11M673 462l10 11 10-11M673 577l10 11 10-11')+other.join('');
}
// Only the operator's projection carries the rooms they cleared. Floor
// markers stay public, including B501's two-floor rule.
export function gasAt(id,hazards=[],clearedGas=[]){
 return hazards.includes(floor(id))&&(id!=='B501'||hazards.includes('B4'))&&!clearedGas.includes(id);
}
// Keep the room number and all exits visible, even on the narrow pharmacy tile.
const piles=new Set(['101','202','B107','B206','B301','B501','B503','B505','B601','B701']);
function stockTile(id,title,w,h,stock){
 const count=stock.counts[id],pad=id==='202',narrow=w<140;
 const badgeWidth=pad?218:narrow?(count<10?34:44):54;
 const center=narrow&&!title?w/2:w-badgeWidth/2-(narrow?4:12);
 const y=narrow?h-20:h/2;
 const cx=(w-badgeWidth)/2-(narrow?1:3);
 const badge=pad?'空投 '+stock.air+' · 遗落 '+count:count;
 return word(narrow?w/2:cx,h/2+(title||narrow?-5:11),id,'sm-number')+
   (title?word(cx,h/2+25,title,narrow?(title.length>2?'sm-stock-long':'sm-stock-name'):'sm-name'):'')+
   '<g class="sm-stock'+(!count&&!(pad&&stock.air)?' empty':'')+'">'+
   '<rect x="'+(center-badgeWidth/2)+'" y="'+(y-(narrow?16:20))+'" width="'+badgeWidth+'" height="'+(narrow?32:40)+'" rx="9"/>'+
   word(center,y+(narrow?9:10),badge,pad||narrow?'sm-stock-small':'sm-stock-count')+'</g>';
}
export function diagram({focus='',level='',route=[],adjacent=[],flags=[],hazards=[],clearedGas=[],recap=null,lastStock}={}){
 let art='';
 for(let i=0;i<9;i++){
  const f=bands[i],y=51+i*99;
  art+='<rect class="sm-band '+(hazards.includes(f)?'danger':level===f?'selected':'')+'" x="1" y="'+(y-43)+'" width="1078" height="86" rx="13"/>'+
   word(34,y+10,f,'sm-floor'+(hazards.includes(f)?' danger':flags.includes(f)?' flag':''));
 }
 if(lastStock!==undefined){
  art+='<g class="sm-stock"><rect x="86" y="27" width="218" height="48" rx="10"/>'+
    word(195,62,lastStock?'上轮库存':'上轮库存 —','sm-stock-key')+'</g>';
 }
 art+=drawEdges(route,focus);
 for(const id of ids){
  const {x,t,w,h}=box(id),f=floor(id),title=name(id);
  if(recap){
   // Same rectangles and doorways as the movement map. The room number
   // remains centered even when an event and the seat occupy the same tile.
   const affected=gasAt(id,recap.gas,recap.clearedGas);
   const fresh=recap.added.includes(f)||(id==='B501'&&recap.added.includes('B4'));
   const event=affected?(fresh?'fresh':'prior'):recap.duels.includes(id)?'duel':recap.melees.includes(id)?'melee':'';
   const mine=id===recap.mine;
   art+='<g class="rc-tile'+(event?' '+event:'')+(mine?' mine':'')+'" data-room="'+id+'" transform="translate('+x+' '+t+')">'+
    '<rect width="'+w+'" height="'+h+'" rx="10"/>'+word(w/2,h/2+13,id,'sm-number')+
    (mine?'<circle cx="'+(w-3)+'" cy="3" r="21"/>'+word(w-3,14,'我','rc-here'):'')+'</g>';
   continue;
  }
  const status=id===focus?'focus':route.includes(id)?'visited':adjacent.includes(id)?'near':level===f?'level':'';
  const danger=gasAt(id,hazards,clearedGas),cleared=clearedGas.includes(id);
  const klass=[title?'facility':'plain',spawn.includes(id)?'start':'',danger?'gas':cleared?'cleared':'',status].join(' ');
  const offset=tools[id]&&w>=185?22:0;
  const cx=w/2+offset,cy=h/2;
  const numbered=lastStock&&(piles.has(id)||lastStock.counts[id]>0);
  art+='<g class="am-id sm-node '+klass+'" data-room="'+id+'" transform="translate('+x+' '+t+')">'+
    '<rect class="sm-face" x="0" y="0" width="'+w+'" height="'+h+'" rx="10"/>'+
    (numbered?stockTile(id,title,w,h,lastStock):
      (offset?'<path class="sm-icon" transform="translate('+(w/2-55)+' '+cy+')" d="'+tools[id]+'"/>':'')+
      word(cx,cy+(title?-5:11),id,'sm-number')+(title?word(cx,cy+25,title,'sm-name'):''))+
    (flags.includes(f)?'<path fill="#c58aff" d="M0 0h24L0 24Z"/>':'')+
    (danger||cleared?'<path fill="'+(danger?'#ff5656':'#36dbab')+'" d="M'+w+' 0h-23l23 23Z"/>':'')+
    (route.length>1&&route.includes(id)?'<circle class="sm-stop" cx="5" cy="5" r="13"/>'+word(5,12,route.indexOf(id)||'起','sm-stop-number'):'')+'</g>';
 }
 return art;
}
