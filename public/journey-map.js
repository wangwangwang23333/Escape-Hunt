import {W,H,box,diagram} from './schematic.js';
import {ids,name,floor,neighbors} from './routes.mjs';
import {MAX_SEATS} from './seats.js';

const word=(x,y,s,k)=>'<text class="'+k+'" x="'+x+'" y="'+y+'" text-anchor="middle">'+s+'</text>';
const point=(x,y)=>x+' '+y;
const percent=(n,d)=>(100*n/d).toFixed(4)+'%';

// All endpoints, including animation endpoints, use the actual room centers.
// Only the intervening doors and stairs are waypoints, never additional stops.
const center=id=>point(box(id).cx,box(id).cy);
function passage(from,to){
  const a=box(from),b=box(to);
  if(from==='B105'&&to==='B503')return [[654,267],[683,267],[683,634],[654,634]];
  if(!neighbors(from,{rope:true,blocked:[from]}).includes(to))return null;
  if(floor(from)===floor(to)){
    const right=a.cx<b.cx,y=(Math.max(a.t,b.t)+Math.min(a.b,b.b))/2;
    return [[right?a.r:a.x,y],[right?b.x:b.r,y]];
  }
  // Follow the stair connectors in schematic.js even where a room spans
  // multiple columns or two floors (B501).
  const down=a.cy<b.cy,left=Math.max(a.x,b.x),right=Math.min(a.r,b.r);
  const x=(left+right)/2,slanted=right-left<18;
  const out=slanted?(a.cx<b.cx?a.r-12:a.x+12):x;
  const enter=slanted?(a.cx<b.cx?b.x+12:b.r-12):x;
  return [[out,down?a.b:a.t],[enter,down?b.t:b.b]];
}
function trail(route,seat,rooms){
  if(route.length<2)return {line:'',labels:'',mover:'',duration:0};
  let d='M'+center(route[0]),arrows='',jumps='',labels='';
  const arrow=(x,y,dx,dy)=>{
    const angle=Math.atan2(dy,dx)*180/Math.PI;
    return '<path class="jm-arrow" transform="translate('+point(x,y)+') rotate('+angle+')" d="M-6 -9L6 0L-6 9"/>';
  };
  for(let i=1;i<route.length;i++){
    const from=route[i-1],to=route[i];
    if(from===to)continue;
    const via=passage(from,to);
    if(via){
      d+=via.map(([x,y])=>' L'+point(x,y)).join('')+' L'+center(to);
      const mid=via.length/2,[x,y]=via[mid-1],[u,v]=via[mid];
      arrows+=arrow((x+u)/2,(y+v)/2,u-x,v-y);
    }else{
      // A flight or teleport skips intervening rooms. Bend across the short
      // axis so even a vertical jump never doubles back past its destination.
      const a=box(from),b=box(to);
      const dx=b.cx-a.cx,dy=b.cy-a.cy,mx=(a.cx+b.cx)/2,my=(a.cy+b.cy)/2;
      const side=Math.abs(dx)<Math.abs(dy);
      const x=side?mx+(mx>W/2?-130:130):mx,y=side?my:Math.max(4,Math.min(a.cy,b.cy)-115);
      const arc=' Q'+point(x,y)+' '+center(to);
      d+=arc;
      jumps+='<path class="jm-jump" d="M'+center(from)+arc+'"/>';
      arrows+=arrow((mx+x)/2,(my+y)/2,dx,dy);
    }
  }
  for(const id of new Set(route)){
    const {cx,cy,t,x}=box(id);
    if(!rooms.has(id)){
      labels+='<g class="jm-stop" data-jm-node="'+id+'" transform="translate('+point(cx,cy)+')">'+
        '<rect x="-43" y="-19" width="86" height="38" rx="10"/>'+word(0,0,id,'jm-number')+'</g>';
    }
    if(id===route[0]){
      const badgeX=rooms.has(id)?x-1:cx;
      labels+='<g class="jm-origin" transform="translate('+point(badgeX,t+3)+')">'+
        '<rect x="-13" y="-12" width="26" height="24" rx="7"/>'+word(0,0,'起','jm-start')+'</g>';
    }
  }
  const duration=Math.min(2900,650+route.length*275);
  const line='<g class="jm-trail"><path class="jm-track" d="'+d+'"/><path class="jm-line" d="'+d+'"/>'+jumps+arrows+'</g>';
  const mover='<g class="jm-move"><animateMotion path="'+d+'" dur="'+duration+'ms" fill="freeze"/>'+
    '<circle r="26"/>'+word(0,13,seat,'jm-digit')+'</g>';
  return {line,labels,mover,duration};
}

// In a small room a full party gets two staggered rows of up to five badges.
// Each occupied room is a single hit target, including the gaps between seats.
function room(id,players,seat,gas,visited){
  const {x,t,w,h,cx,cy}=box(id),count=players.length;
  const active=players.some(p=>p.seat===seat);
  const cols=Math.min(count,Math.max(Math.ceil(count/2),Math.floor((w+10)/35)));
  const rows=Math.ceil(count/cols),step=Math.min(rows===1?44:33,(w+8)/cols);
  const bh=rows===1?40:28,bw=Math.min(bh,step-3);
  const title=name(id)&&w>=182?id+' '+name(id):id;
  const top=cy-(rows===1?39:45),height=rows===1?78:90;
  const hazard=gas.includes(floor(id))&&(id!=='B501'||gas.includes('B4'));
  const card='<g class="jm-place'+(active?' is-current':visited?' is-via':'')+'" data-jm-node="'+id+'">'+
    '<rect class="jm-card" x="'+(x-4)+'" y="'+(t-(height-74)/2)+'" width="'+(w+8)+'" height="'+(h+height-74)+'" rx="12"/>'+
    (hazard?'<path class="jm-gas" d="M'+(x+w+3)+' '+(t-(height-74)/2)+'h-22l22 22Z"/>':'')+'</g>';
  let labels=word(cx,top+(rows===1?29:25),title,'jm-code');
  players.forEach((p,i)=>{
    const row=Math.floor(i/cols),n=Math.min(cols,count-row*cols);
    const px=cx+(i%cols-(n-1)/2)*step,py=top+(rows===1?54:45)+row*31;
    const size=rows===1?36:26;
    const width=p.seat>=10?' textLength="'+Math.min(size,bw-2)+'" lengthAdjust="spacingAndGlyphs"':'';
    labels+='<g class="jm-badge'+(p.shadow?' is-shadow':'')+(p.seat===seat?' is-picked':'')+'" transform="translate('+point(px,py)+')">'+
      '<rect x="'+(-bw/2)+'" y="'+(-bh/2)+'" width="'+bw+'" height="'+bh+'" rx="'+Math.min(bw/2,bh/2)+'"/>'+
      '<text class="jm-digit'+(rows===2?' compact':'')+'" x="0" y="'+size*.36+'" text-anchor="middle"'+width+'>'+p.seat+'</text></g>';
  });
  const style='left:'+percent(x-8,W)+';top:'+percent(t-10,H)+';width:'+percent(w+16,W)+';height:'+percent(h+20,H);
  const label=(id+' '+name(id)).trim()+'，'+players.map(p=>p.seat+' 号'+(p.shadow?'暗影':'')).join('、');
  const button='<button type="button" data-jm-room="'+id+'" aria-label="'+label+'" title="'+label+'" style="'+style+'"></button>';
  return {card,labels,button};
}

export function journeyMap(turns,selectedSeat=0,gas=[]){
  const rooms=new Map(),seats=new Set();
  let route=[],cards='',labels='',buttons='';
  for(const p of turns||[]){
    if(!Number.isInteger(p?.seat)||p.seat<1||p.seat>MAX_SEATS||seats.has(p.seat)||
       !Array.isArray(p.route)||!p.route.length||!p.route.every(id=>ids.includes(id)))continue;
    seats.add(p.seat);
    const end=p.route.at(-1);
    if(!rooms.has(end))rooms.set(end,[]);
    rooms.get(end).push(p);
    if(p.seat===selectedSeat)route=p.route;
  }
  for(const [id,group] of rooms){
    const mark=room(id,group,selectedSeat,gas,route.includes(id));
    cards+=mark.card;
    labels+=mark.labels;
    buttons+=mark.button;
  }
  const {line,labels:stops,mover,duration}=trail(route,selectedSeat,rooms);
  return '<div class="jm-map" role="group" aria-label="本轮落点'+(route.length?'与 '+selectedSeat+' 号路线':'')+'">'+
    '<div class="jm-canvas">'+
    '<svg class="jm-board" viewBox="0 0 '+W+' '+H+'" aria-hidden="true" style="--jm-flight:'+duration+'ms">'+
    diagram({hazards:gas,route})+line+cards+labels+stops+mover+'</svg>'+buttons+'</div></div>';
}
