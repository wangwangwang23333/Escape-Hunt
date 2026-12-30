import {pileLabel} from './cards.js';
import {roomFacts,priorSupply} from './room-info.js';
import {esc, icon} from './shared.js';
import {ids, spawn, floor, name, bounds, passages, neighbors, pathTo, air} from './routes.mjs';

const label = id => id + (name(id) ? ' '+name(id) : '');
const hasRoom = id => ids.includes(id);
import {diagram as overlay,gasAt,box,W,H} from './schematic.js';
function legend(s={},clearedGas=[]) {
  return '<div class="am-key"><span>同层</span><span>楼梯</span><span>廊桥</span><span>单向管道</span><span class="am-spawn">出生点</span>'+
    (s?.flags?.length?'<span class="am-mark">公示</span>':'')+
    (s?.checks?.hazards?.length?'<span class="am-warning">毒气楼层</span>':'')+
    (clearedGas.length?'<span class="am-cleared">已解毒 '+esc(clearedGas.join('、'))+'</span>':'')+'</div>';
}

function hotSpots(lastStock) {
  const pct=(value,max)=>(100*value/max).toFixed(4)+'%';
  return ids.map(id=>{
    const {x,t,w,h}=box(id);
    const [rx,ry,rw,rh]=bounds(id);
    const title=esc([label(id),priorSupply(id,lastStock)].filter(Boolean).join(' · '));
    return '<button type="button" data-map-room="'+id+'" title="'+title+'" aria-label="'+title+
     '" style="--lx:'+pct(x,W)+';--ty:'+pct(t,H)+';--bw:'+pct(w,W)+';--bh:'+pct(h,H)+';--ox:'+pct(rx,1080)+';--oy:'+pct(ry,761)+';--ow:'+pct(rw,1080)+';--oh:'+pct(rh,761)+'"></button>';
  }).join('');
}
function picture(options, live) {
  return '<span class="am-picture"><img src="/map.png" width="1080" height="761" alt="禁闭逃杀九层原图" draggable="false">'+
    '<svg class="am-ink" aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 1080 894">'+overlay(options)+'</svg>'+
    (live?hotSpots(options.lastStock):'')+'</span>';
}
function publicOptions(s) {
  return {flags:s?.flags || [],hazards:s?.checks?.hazards || []};
}
function playerOptions(s){
  const options=publicOptions(s);
  if(s?.me&&s.me!=='host'&&s.me!=='screen'){
    if(s.sheet?.clearedGas?.length)options.clearedGas=s.sheet.clearedGas.filter(hasRoom);
    if(s.sheet?.job==='黑客'&&!s.sheet.shadow)options.lastStock=s.sheet.loot?.lastStock??null;
  }
  return options;
}

// The board exposes only public flags, even if called with a seat projection.
export function miniMap(s) {
  return '<div class="am-mini"><button data-act="map" type="button" aria-label="放大地图并查看房间通路">'+
    picture(publicOptions(s),false)+'</button>'+legend(s)+'</div>';
}
// Birth selection shares the same rectangles and paths as the movement map.
export function startMap(s,selected='',choosing=false) {
  const options={...publicOptions(s),focus:selected};
  const clicks=picture(options,true).replaceAll('data-map-room=','data-start-room=');
  return startChart(clicks,choosing,'九层通路','map',legend(s),publicOptions(s));
}
export function startChart(map,choosing,title,act,key='',options={}){
  return '<div class="start-chart" data-start-view="'+esc(JSON.stringify(options))+'">'+
    '<div class="row"><strong>'+icon('map')+(choosing?'选择出生房':title)+'</strong>'+
    (choosing?'<small>点红色房间或下方房号</small>':'<button type="button" data-act="'+act+'">'+icon('full')+' 放大查房</button>')+'</div>'+
    map+(choosing?'':key)+'</div>';
}
export function spawnChoice(id,custom){
  if(!(custom?.locations??spawn).includes(id))return;
  const form=document.querySelector('#build');
  if(!form)return;
  form.elements.location.value=id;
  const map=form.querySelector('.start-chart');
  if(custom)custom.draw(map,id);
  else map.querySelector('.am-ink').innerHTML=overlay({...JSON.parse(map.dataset.startView),focus:id});
  for(const b of form.querySelectorAll('[data-start-room],[data-birth]')){
    b.setAttribute('aria-pressed',String((b.dataset.startRoom||b.dataset.birth)===id));
  }
  form.querySelector('.primary').textContent='确认出生 · '+form.querySelector('[data-birth][aria-pressed=true]').textContent;
  form.querySelector('.spawn-info').textContent=custom?custom.hint(id):id+' 无固定物资，可直达 '+neighbors(id,{basic:true}).map(label).join('、');
}
function controls() {
  return '<div class="am-tools"><button type="button" data-am-zoom="out" aria-label="缩小地图">'+icon('minus')+'</button>'+
    '<button type="button" data-am-zoom="fit" title="显示全图">全图</button>'+
    '<button type="button" data-am-zoom="in" aria-label="放大地图">'+icon('plus')+'</button>'+
    '<button type="button" data-am-raw aria-pressed="false">原图</button></div>';
}
function browserMap(options) {
  let content=picture(options,true);
  if(options.me)content=content.replace('data-map-room="'+options.me+'"','data-map-room="'+options.me+'" class="am-me"');
  return '<div class="am-scroll">'+content+'</div>'+controls();
}
function attrs(values) {
  return ' data-am-options="'+esc(JSON.stringify(values))+'"';
}
function legendNote() {
  return '<details class="am-note"><summary>图例与特殊通路</summary>'+
    '<p>从 B204 下楼可到 B304 或 B305。暗影或携带绳索的玩家可在上下相接的房间跨层，例如从大仓库直达 B301、B302 或 B303。</p>'+
    '<p>回收站只能单向滑到垃圾场。传送室可到任意普通房（只有房号，含出生点）。停在停机坪，下轮可乘直升机。暗影不能使用房间功能。</p></details>';
}
function verticalExits(id,route){
  if(!route||route.basic||!(route.rope||route.shadow))return [];
  const ordinary=neighbors(id,{basic:true});
  return neighbors(id,{shadow:true}).filter(n=>!ordinary.includes(n));
}
function roomInfo(id,back,route,stock) {
  const refs=passages(id);
  if (!refs) return '';
  const rows=[['同层',refs.same],['上楼',refs.up],['下楼',refs.down],['廊桥',refs.bridge]];
  const extra=verticalExits(id,route);
  if(extra.length)rows.push([route.shadow?'暗影跨层':'绳索跨层',extra]);
  if (!route?.shadow && !route?.basic && id==='202') rows.push(['下轮直升机',air]);
  if (!route?.shadow && !route?.basic && id==='B105') rows.push(['单向管道',['B503']]);
  return '<div class="am-head"><strong>'+label(id)+'</strong>'+
    (back?'<button type="button" data-am-back>'+icon('back')+'返回</button>':'')+
    '<button type="button" data-act="floor" data-id="'+floor(id)+'">'+floor(id)+' 全层</button></div>'+
    roomFacts(id,false,stock)+rows.filter(([,targets])=>targets.length).map(([text,targets])=>'<div class="am-related"><small>'+text+'</small>'+
      targets.map(other=>'<button type="button" data-am-ref="'+other+'">'+label(other)+'</button>').join('')+'</div>').join('');
}
export function atlas(s,f='') {
  const me=s?.sheet && s.me && s.me!=='host' && s.me!=='screen' && hasRoom(s.sheet.location)?s.sheet.location:'';
  const focus=f?'':me;
  const route=me?planOptions(s.sheet).travel:null;
  const options={...playerOptions(s),level:f,me,focus,routeInfo:route,adjacent:focus?[...neighbors(me,{basic:true}),...verticalExits(me,route)]:[]};
  const locate=me?'<button type="button" class="locate-me" data-am-ref="'+me+'"><i></i>我在 '+label(me)+'<span>'+(pileLabel(s)||'定位自己')+'</span></button>':
    s?.sheet?'<span class="no-position">尚未选择出生房</span>':'';
  return '<div class="am-map" data-atlas'+attrs(options)+'>'+locate+browserMap(options)+legend(s,options.clearedGas)+
    '<div class="am-info" aria-live="polite">'+roomInfo(focus,false,route,options.lastStock)+'</div>'+legendNote()+'</div>';
}

function planState(options,steps) {
  const {start,max,forced,travel} = options;
  const end = steps.at(-1)||start;
  const route=[start,...steps];
  const left=max-steps.length;
  const adjacent=left>0 ? neighbors(end,{...travel,helicopter:!steps.length && travel.helicopter}) : [];
  const allowed=left>=0 && (forced?end===forced:end!==start);
  return {end,route,left,adjacent,allowed};
}
function choices(options,state) {
  const extra=verticalExits(state.end,options.travel);
  return state.adjacent.map(id=>{
    const hazard=gasAt(id,options.hazards,options.clearedGas);
    const special=extra.includes(id)?(options.travel.shadow?'暗影':'绳索'):
      state.end==='B403'&&!neighbors(state.end,{basic:true}).includes(id)?'传送':
      state.end==='202'&&air.includes(id)?'直升机':state.end==='B105'&&id==='B503'?'管道':'';
    const desc=[name(id),special,options.clearedGas?.includes(id)?'已解毒':''].filter(Boolean).join(' · ');
    return '<button type="button" data-dest="'+id+'"'+(hazard?' class="am-risk"':'')+'>'+
      '<b>'+id+'</b><span>'+desc+(hazard?' 毒区':'')+'</span></button>';
  }).join('');
}
function itinerary(state) {
  return state.route.map((id,i)=> (i?' <span>→</span> ':'')+'<b>'+id+'</b>').join('');
}
function routeTip(options,state) {
  const tips=[];
  if(options.forced&&!state.allowed)tips.push('需抵达 '+label(options.forced));
  else if(state.route.length>1&&!state.allowed)tips.push('不能停在起点');
  const hits=state.route.slice(1).filter(id=>id==='102').length;
  if(hits&&!options.travel.shadow&&!options.travel.blocked.includes('102')){
    // A room may be secretly disabled. Only show the risk before settlement.
    const risk=Math.min(hits,options.vulnerable??hits);
    if(risk)tips.push('经过激光室'+(hits>1?' × '+hits:'')+'，最多扣 '+risk+' 血');
  }
  return tips.join(' · ');
}
function caption(state,invalid=false){
  if(invalid)return '请重新选择';
  if(state.allowed)return '确认到 '+label(state.end);
  if(state.left===0)return '请退一步';
  return '点终点规划，或逐步点选';
}
function planOptions(p) {
  const forced=hasRoom(p.forced)?p.forced:'';
  const travel=p.travel || {};
  return {
    vulnerable:Number.isFinite(p.hp)?Math.max(0,p.hp-(p.boost?1:0)):null,
    start:p.location, max:forced?5:Math.max(0,Number(p.maxSteps ?? (p.boost?10:p.speed))||0), forced,
    travel:{rope:travel.rope??p.bag?.includes('绳索'),shadow:travel.shadow??p.shadow,helicopter:!!travel.helicopter,
      basic:!!(forced||travel.basic),blocked:travel.blocked||[]}
  };
}
export function moveForm(s) {
  const p=s?.sheet;
  if(!p||!s.me||!hasRoom(p.location)||s.me==='host'||s.me==='screen'||p.over)return '';
  const options={...planOptions(p),...playerOptions(s)};
  const state=planState(options,[]);
  const board={...options,me:p.location,focus:p.location,route:state.route,adjacent:state.adjacent};
  return '<form id="move" class="am-map am-move" data-atlas data-no-swipe'+attrs(options)+'>'+
    '<input type="hidden" name="path" value="">'+
    '<div class="am-scroll">'+picture(board,true).replace('data-map-room="'+p.location+'"','data-map-room="'+p.location+'" class="am-me"')+'</div>'+
    '<button type="button" data-am-zoom="fit" aria-label="还原地图">还原</button>'+
    '<div class="am-dests" role="group" aria-label="下一步能到的房间">'+choices(options,state)+'</div>'+
    '<div class="am-preview" aria-live="polite">'+roomFacts(p.location,true,options.lastStock)+'</div>'+
    '<div class="am-commit">'+
      '<div class="am-tips" role="status">'+routeTip(options,state)+'</div>'+
      '<div class="am-pathline"><div class="am-itinerary" aria-live="polite">'+itinerary(state)+'</div>'+
        '<span class="am-left">剩 '+state.left+' 步</span>'+
        '<button type="button" data-am-reset hidden>清空</button></div>'+
      '<div class="am-commands"><button type="button" data-am-undo disabled>'+icon('back')+'退一步</button>'+
      '<button class="primary" type="submit"'+(state.allowed?'':' disabled')+'>'+caption(state)+'</button></div>'+
    '</div></form>';
}

function updateMap(root,view) {
  root.querySelector('.am-ink').innerHTML=overlay(view);
  for (const hit of root.querySelectorAll('[data-map-room]')) {
    hit.setAttribute('aria-pressed',String(hit.dataset.mapRoom===view.focus));
  }
}
function panToRoom(root,id) {
  if (!id) return;
  const scroller=root.querySelector('.am-scroll');
  const canvas=root.querySelector('.am-picture');
  const raw=root.classList?.contains('am-raw');
  const [l,t,w,h]=bounds(id);
  const x=raw?(l+w/2)/1080:box(id).cx/W, y=raw?(t+h/2)/761:box(id).cy/H;
  scroller.scrollLeft=canvas.offsetWidth*x-scroller.clientWidth/2;
  scroller.scrollTop=canvas.offsetHeight*y-scroller.clientHeight/2;
}
function zoom(root,scale,anchor) {
  const scroller=root.querySelector('.am-scroll');
  const canvas=root.querySelector('.am-picture');
  const level=Math.min(5,Math.max(1,scale));
  const x=anchor?.x ?? scroller.clientWidth/2, y=anchor?.y ?? scroller.clientHeight/2;
  const fx=(scroller.scrollLeft+x)/canvas.offsetWidth, fy=(scroller.scrollTop+y)/canvas.offsetHeight;
  root.dataset.scale=String(level);
  canvas.style.width=(level*100)+'%';
  scroller.scrollLeft=fx*canvas.offsetWidth-x;
  scroller.scrollTop=fy*canvas.offsetHeight-y;
  root.querySelector('[data-am-zoom="fit"]').textContent=level===1?'全图':'还原';
}
const trails=new WeakMap();
// Keep as much of the map as possible on screen. On short phones the dock
// must not cover the selected room's supplies. Never pan the document itself.
export function revealFacts(root) {
  const dialog=root.closest?.('dialog');
  if(!dialog||!dialog.closest('.mobile'))return;
  const panel=root.querySelector('.room-facts');
  if(!panel)return;
  const bounds=panel.getBoundingClientRect();
  const obstacle=dialog.querySelector('.phone-dock')||root.querySelector('.am-commit');
  const bottom=Math.min(dialog.getBoundingClientRect().bottom,obstacle?.getBoundingClientRect().top??Infinity);
  const top=(dialog.querySelector('.ref-turn')||dialog.querySelector('.dialog-head')).getBoundingClientRect().bottom;
  const overflow=bounds.bottom+12-bottom;
  if(overflow>0)dialog.scrollTop+=Math.max(0,Math.min(overflow,bounds.top-top-54));
}
function browse(root,button,options) {
  const trail=trails.get(root)||[];
  if (button.hasAttribute('data-am-back')) trail.pop();
  else {
    const target=button.dataset.mapRoom||button.dataset.amRef;
    if (!hasRoom(target)) return;
    if (target===trail.at(-1)) { panToRoom(root,target); revealFacts(root); return; }
    trail.push(target);
  }
  trails.set(root,trail);
  const focus=trail.at(-1)||options.focus;
  const adjacent=focus?[...neighbors(focus,{basic:true}),...verticalExits(focus,options.routeInfo)]:[];
  if(focus==='B105'&&!options.routeInfo?.shadow&&!options.routeInfo?.basic)adjacent.push('B503');
  updateMap(root,{...options,focus,adjacent});
  root.querySelector('.am-info').innerHTML=roomInfo(focus,trail.length>0,options.routeInfo,options.lastStock);
  if (!button.dataset.mapRoom) panToRoom(root,focus);
  revealFacts(root);
}
function moveClick(root,button,options) {
  const input=root.elements.namedItem('path'),tips=root.querySelector('.am-tips');
  const submit=root.querySelector('[type="submit"]');
  const steps=input.value?input.value.split(','):[];
  const before=planState(options,steps);
  const target=button.dataset.dest||button.dataset.mapRoom;
  if(button.hasAttribute('data-am-reset'))steps.length=0;
  else if(button.hasAttribute('data-am-undo'))steps.pop();
  else if(target&&before.adjacent.includes(target))steps.push(target);
  else if(!target)return;
  else if(target!==before.end||!before.allowed){
    // Keep every chosen waypoint. Only the map can fill in a distant leg.
    // The helipad shortcut expires after the first step, even on a return.
    const leg=button.dataset.mapRoom&&pathTo(before.end,target,{
      ...options.travel,helicopter:!steps.length&&options.travel.helicopter
    });
    if(leg?.length&&leg.length<=before.left)steps.push(...leg);
    else{
      input.disabled=true;
      submit.disabled=true;
      submit.textContent=caption(before,true);
      const reason=before.left===0?'步数已用完，请退一步':
        leg?.length?'到 '+target+' 需 '+leg.length+' 步，还剩 '+before.left+' 步':
        target===options.start?'不能停在起点':'请重新选房';
      tips.textContent=reason+(before.allowed?'，点回 '+before.end+' 可恢复':'');
      return;
    }
  }
  const state=planState(options,steps);
  input.disabled=false;
  input.value=steps.join(',');
  root.querySelector('[data-am-undo]').disabled=!steps.length;
  root.querySelector('[data-am-reset]').hidden=steps.length<2;
  submit.disabled=!state.allowed;
  submit.textContent=caption(state);
  const trail=root.querySelector('.am-itinerary');
  trail.innerHTML=itinerary(state);
  trail.scrollLeft=trail.scrollWidth;
  root.querySelector('.am-left').textContent='剩 '+state.left+' 步';
  root.querySelector('.am-dests').innerHTML=choices(options,state);
  tips.textContent=routeTip(options,state);
  updateMap(root,{...options,me:options.start,focus:state.end,route:state.route,adjacent:state.adjacent});
  root.querySelector('.am-preview').innerHTML=roomFacts(state.end,true,options.lastStock);
  if(!button.dataset.mapRoom&&Number(root.dataset.scale)>1)panToRoom(root,state.end);
}

if (typeof document!=='undefined') {
  document.addEventListener('click',event=>{
    const button=event.target.closest('button');
    const root=button?.closest('[data-atlas]');
    if (!root || button.disabled || button.hasAttribute('data-act') || button.type==='submit') return;
    if (button.hasAttribute('data-am-raw')) {
      const raw=root.classList.toggle('am-raw');
      button.setAttribute('aria-pressed',String(raw));
      button.textContent=raw?'高清通路图':'原图';zoom(root,1);
      return;
    }
    const change=button.dataset.amZoom;
    if (change) {
      const previous=Number(root.dataset.scale)||1;
      zoom(root,change==='fit'?1:change==='in'?previous*1.55:previous/1.55);
      if (change==='in' && previous===1) {
        panToRoom(root,root.querySelector('[data-map-room][aria-pressed="true"]')?.dataset.mapRoom);
      }
      return;
    }
    const options=JSON.parse(root.dataset.amOptions);
    if (root.id==='move') moveClick(root,button,options);
    else browse(root,button,options);
  });
  // Let a single finger scroll the image natively. Two fingers resize the map
  // around their midpoint without rescaling the dialog and the submit controls.
  let pinch;
  function span(touches) {
    const [a,b]=touches;
    return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  }
  document.addEventListener('touchstart',event=>{
    const box=event.target.closest('.am-scroll');
    if (!box || event.touches.length!==2) return;
    const root=box.closest('[data-atlas]'), rect=box.getBoundingClientRect();
    const [a,b]=event.touches;
    pinch={root,span:Math.max(1,span(event.touches)),scale:Number(root.dataset.scale)||1,
      x:(a.clientX+b.clientX)/2-rect.left,y:(a.clientY+b.clientY)/2-rect.top};
  },{passive:true});
  document.addEventListener('touchmove',event=>{
    if (!pinch || event.touches.length!==2) return;
    if (event.cancelable) event.preventDefault();
    zoom(pinch.root,pinch.scale*span(event.touches)/pinch.span,pinch);
  },{passive:false});
  for (const type of ['touchend','touchcancel']) document.addEventListener(type,()=>{pinch=null},{passive:true});
}
