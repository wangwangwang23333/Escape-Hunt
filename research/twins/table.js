'use strict';
(()=>{
const $=id=>document.getElementById(id),T=Twins;
document.querySelector('.panorama').innerHTML=TowerArt.skyline();
document.querySelectorAll('.roof .side').forEach((el,i)=>el.insertAdjacentHTML('beforeend',TowerArt.roof(i?'E':'W')));
const glyphs={
 wallet:'M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12a2 2 0 0 0 2 2h15v-4m0-8v4m1 0h-4a2 2 0 0 0 0 4h4z',
 market:'M3 11v10h18V11M4 3h16l2 6c0 3-5 4-5 0-1 3-5 3-5 0-1 3-5 3-5 0-1 3-5 3-5 0ZM8 21v-6h4v6',
 dock:'M3 12l9-4 9 4-3 6H6zM6 10V5h12v5M12 5V2m0 6v8M2 21l5-1 5 1 5-1 5 1',
 rope:'M12 3v12q0 6-6 6t-4-8l3 3M8 4h8m-8 4h8M12 20q8 1 9-9l-4 4',
 cloak:'M7 14q-6 3-4 7h18q2-7-6-7 0-5-5-4-3 0-3 4M8 6q-2-1 0-4m6 5q-4-2-1-5m6 8q3-2 1-5',
 flask:'M7 3h10v4H7zM8 7v3l-3 3v8h14v-8l-3-3V7M5 15h14',
 whistle:'M3 6h18v5l-8 2c0 10-12 9-11 1ZM7 15a1 1 0 1 0 2 0 1 1 0 1 0-2 0M8 3v-1m-5 1-1-1m11 1 1-1',
 help:'M12 22a10 10 0 1 1 0-20 10 10 0 1 1 0 20M9 9c0-4 6-4 6 0 0 3-3 2-3 5m0 3v.1',
 gear:'M3 7h6m4 0h8M3 17h10m4 0h4M9 5h4v4H9zm4 10h4v4h-4z',
 history:'M3 4v6h6M4 10a9 9 0 1 1 1.8 8M12 7v5l3.5 2.5',
 rank:'M3 20h18M5 16V9h4v7m1 0V4h4v12m1 0v-4h4v4',
 go:'M4 12h16m-7-7 7 7-7 7',play:'M6 3v18l14-9z',
 auto:'M9 18h6M12 6V3m-2 0h4M4 7h16v13H4zM2 11v5m20-5v5m-13-5v2m6-2v2',
 hp:'M12 21 3 12A5.9 5.9 0 0 1 12 5a5.9 5.9 0 0 1 9 7Z',
 feet:'M4 3v10h5V7q0-5-5-4Zm0 13h5v3H4ZM15 6l-1 10 5 .5.5-6c.5-3-1-5-4.5-4.5Zm-1 13 5 .5-.3 2-5-.5Z',
 strength:'M6 3h12v6c0 5-2 9-6 12-4-3-6-7-6-12zM9 10l3 3 4-5',
 bolt:'M14 2 4 14h7l-1 8 10-13h-7z',stairs:'M2 20h5v-5h5v-5h5V5h5',
 gas:'M7 20h10M5 15q-5-1-3-6 1-3 5-3c2-6 9-4 10 0q5-1 5 5 0 4-5 4M10 11v5m4-5v5',
 pharmacy:'M5 11 11 5a5.7 5.7 0 0 1 8 8l-6 6a5.7 5.7 0 0 1-8-8ZM8 8l8 8',
 sync:'M8 7h8l-3-3m3 13H8l3 3M5 5q-6 7 0 14M19 5q6 7 0 14',
 parcel:'m3 7 9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10m-4-18 9 5',
 surgery:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
 pilot:'m12 2 9 20-9-5-9 5zM12 17V8',
 water:'M12 2C8 8 5 11 5 15a7 7 0 0 0 14 0C19 11 16 8 12 2Zm-4 12q0 4 4 4',
 forge:'M10 2q2 7-3 11-2-1-2-3C-3 24 25 27 20 11q-1-4-4-5c1 2 0 5-1 5Q16 6 10 2Z',
 shelter:'M4 20V7l8-5 8 5v13H4Zm5 0V10h6v10',
 armory:'m3 21 5-5m-4-4 8 8M6 14 17 3l4-1-1 5L10 17',
 depot:'M3 4h18v16H3ZM3 9h18m-15 0 12 11M6 20 18 9M9 6h6',
 vault:'M4 4h16v16H4ZM8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0M12 10v4m-2-2h4',
 canteen:'M3 12h18q-2 7-9 7T3 12Zm6 9h6M7 9Q5 6 8 4m4 5q-2-4 1-6m5 6q-2-3 0-5',
 food:'M5 8q-4-6 7-6t7 6l-1 2v10H6V10zM9 9h6m-6 4h6',
 bag:'M4 20h16V9H4zM8 9V6a4 4 0 1 1 8 0v3M8 14h8',
 close:'m5 5 14 14M5 19 19 5',
 point:'M12 22C8 17 5 14 5 9a7 7 0 1 1 14 0c0 5-3 8-7 13Zm-2-13a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
 plus:'M12 4v16M4 12h16'
};
const ico=k=>'<svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+(glyphs[k]||glyphs.point)+'"/></svg>';
const br=(act,txt,svg='',cls='ghost',more='')=>'<button class="'+cls+'" data-act="'+act+'" '+more+'>'+(svg?ico(svg):'')+txt+'</button>';
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const option=(v,txt,sel)=>'<option value="'+v+'"'+(String(v)===String(sel)?' selected':'')+'>'+esc(txt)+'</option>';
const tower=t=>t==='W'?'西塔':'东塔';
const maskTip='前五轮在防毒室活到轮末，首次可领一个防毒口罩。随后两轮内自动挡一次毒气。';
const room=id=>{
 const r=g.board[id];
 if(r?.kind==='shelter'&&cfg.mask)return {...r,text:r.text+' '+maskTip};
 if(r?.kind==='sync')return {...r,text:T.duetText(id,cfg.power,cfg.ferry,{},cfg.heat===false)};
 if((r?.kind==='market'&&!cfg.gear)||(r?.kind==='dock'&&!cfg.ferry))return null;
 return r;
};
const label=id=>room(id)?.name||(+id[2]===2?'楼梯':'走廊');
const spot=id=>id+' '+label(id);
const steps=me=>me.boost?Math.max(10,me.speed):me.speed;
const bridgeList=now=>[...new Set([...now.bridges,...(now.extra?[now.extra]:[])])].sort((a,b)=>a-b);
const readable=lst=>lst.map(n=>n+'F').join(' · ');
const base={seed:9870,n:10,dynamic:true,power:true,gas:true,engineer:true,mask:true,oneCoin:true,auction:false,economy:true,scout:true,start:'W32',freeBuild:true,strength:4,speed:4,load:2,human:true,gear:true,ferry:true,item:'rope'};
let savedSetup=base,bid=0,level=0,service='',moneyNotice='';
let cfg,g,v,phase,chosen='',vote='',keep='',bridge=0,tape=0,focus=1,sub='',active=0,use=false,take='';
const item=()=>v.me.item&&cfg.gear?T.items[v.me.item]:null;
const canUse=k=>!!(k&&k!==v.me.loc&&item()&&T.usable(v,k));
const hook=k=>v.me.item==='rope'&&canUse(k);
const budget=k=>steps(v.me)+(use&&k===chosen&&hook(k)?3:0);
const offers=()=>chosen&&cfg.gear&&!v.me.shadow?T.offer(v,chosen):[];
const ferryText=day=>day.ferry?day.ferry+' → '+T.docks[day.ferry]:'';
const shortDock=k=>(k[0]==='W'?'西':'东')+k[1]+'楼';
const sailed=t=>t.sailed?' ⛴ '+t.sailed:t.morgue?' · 阵亡后转至 '+t.morgue:'';
const itemOptions=()=>Object.entries(T.items).map(([k,x])=>[k,x.name]);
const itemList=()=>Object.entries(T.items).map(([k,x])=>'<div><strong class="row">'+ico(k)+x.name+'</strong><p>'+x.text+'</p></div>').join('');
$('tools').innerHTML=[['rank','战况'],['history','记录'],['help','规则'],['gear','开局']].map(([act,name])=>br(act,'<span>'+name+'</span>',act,'bare','aria-label="'+name+'" title="'+name+'"')).join('');
function clearOrders(){
 chosen='';bridge=0;vote='';keep='';use=false;take='';level=0;bid=0;service='';moneyNotice='';
}
function fresh(settings,decisions=[]){
 // A recorded setup owns its rules, even after the defaults for new games change.
 g=T.replay(settings,decisions);cfg=g.cfg;v=T.view(g);phase='play';clearOrders();sub='';focus=1;tape=0;render();
}
function last(){return v.results[v.results.length-1]}
const isShade=s=>phase==='play'?v.me.shadow:phase==='report'?v.me.wasShadow:s.pick.wasShadow;
const walkingPath=to=>T.path(v.me.loc,to,bridgeList(v.now),v.me.shadow&&cfg.shadowPaths);
function scene(){
 if(phase==='replay'){
  const h=v.replay[tape],t=h.turns.find(t=>+t.id===focus)||h.turns[0];
  return {...h,from:t.from,end:t.loc,path:t.path,pick:t};
 }
 if(phase==='report'){
  const r=last();return {...r,end:r.loc};
 }
 return {round:v.round,now:v.now,gas:v.gas,from:v.me.loc,end:chosen,path:chosen?walkingPath(chosen):[]};
}
function reachable(id){if(!id)return false;const d=walkingPath(id).length;return d>0&&d<=budget(id)}
// Preview a rope-assisted crossing without committing the item.
function pathMode(s){
 if(phase!=='play'||s.path.length<=budget(chosen))return 'walk';
 return hook(chosen)?'preview':'blocked';
}
function cell(id,s){
 const r=room(id),stair=id[2]==='2',k=s.path.indexOf(id),on=s.now.power.includes(id),to=id===s.end,orig=id===s.from;
 const valid=phase==='play'&&reachable(id),bad=pathMode(s)==='blocked';
 const rope=phase==='play'&&!valid&&hook(id)&&T.path(s.from,id,bridgeList(s.now)).length<=steps(v.me)+3;
 const dock=s.now.ferry===id?'出发':s.now.ferry&&T.docks[s.now.ferry]===id?'靠岸':'';
 const toxic=s.gas.includes(id.slice(0,2));
 const bounty=s.now.bounties?.includes(id);
 const seats=s.turns?.filter(t=>t.loc===id).map(t=>t.id)||[];
 const flags=['room',!r&&'plain',stair&&'stair',valid&&'available',rope&&'hook',dock&&(dock==='出发'?'dockout':'dockin'),to&&(!bad?'sel':'far'),orig&&'current',on&&'powered',toxic&&'gassed',k!==-1&&!bad&&'route'].filter(Boolean).join(' ');
 let tag='';
 if(phase==='play'&&v.empty.includes(id))tag='<span class="tag seen">空</span>';
 if(orig)tag='<span class="tag">'+(phase==='play'?'我':'起')+'</span>';
 if(k!==-1&&!bad)tag='<span class="tag step">'+(to&&phase==='replay'?(seats.length>1?seats.length+'人':s.pick.id+'号'):k+1)+'</span>';
 if(seats.length&&!to)tag='<span class="tag seen">'+(seats.length>1?seats.length+'人':seats[0]+'号')+'</span>';
 const shared=phase==='play'&&s.round===1&&v.opening?.sites.includes(id);
 if(shared&&!tag)tag='<span class="tag shared">多人</span>';
 const note=[spot(id),shared&&'多人出生',k!==-1&&!bad&&'第 '+(k+1)+' 步',bounty&&'悬赏房',orig&&'出发点',dock,rope&&'需用飞钩',phase==='play'&&v.empty.includes(id)&&'本轮无库存',on&&'供电',toxic&&'毒区',valid&&'可达',seats.length&&seats.join('、')+'号在此'].filter(Boolean).join('，');
 if(dock&&!tag)tag='<span class="tag ferry">'+(dock==='出发'?'出':'到')+'</span>';
 if(bounty)tag+='<span aria-hidden="true" class="bounty">赏</span>';
 const short=label(id).replace(/^[东西]/,'');
 const kind=r?.kind||(stair?'stairs':'hall');
 const art=TowerArt.sprite(orig?(isShade(s)?'shadow':'hero'):kind);
 const icon=on?'<span class="dot">'+ico('bolt')+'</span>':'';
 const gas=toxic?'<span class="mist" aria-hidden="true"></span>':'';
 const pin=rope?'<span class="grapple">'+ico('rope')+'</span>':'';
 return '<button aria-label="'+esc(note)+'" title="'+esc(note)+'" class="'+flags+'" data-room="'+id+'" data-kind="'+kind+'" aria-pressed="'+to+'">'+gas+'<span class="code">'+id+'</span>'+art+'<span class="name">'+short+'</span>'+tag+icon+pin+'</button>';
}
function drawMap(){
 const s=scene(),bs=bridgeList(s.now),route=[s.from,...s.path];let h='';
 const wing=(t,n)=>'<div class="wing '+(t==='W'?'west':'east')+'">'+[1,2,3].map(j=>cell(t+n+j,s)).join('')+'</div>';
 for(let n=8;n>0;n--){
  const transit=route.some((a,i)=>i&&a[0]!==route[i-1][0]&&Number(a[1])===n);
  const cls=['bridge',bs.includes(n)&&'on',n!==1&&n!==8&&cfg.dynamic&&'var',s.now.extra===n&&'built',transit&&'transit'].filter(Boolean).join(' ');
  h+='<div class="twin storey">'+wing('W',n)+'<div class="'+cls+'" aria-label="'+n+' 层'+(bs.includes(n)?'有桥':'无桥')+'">'+(bs.includes(n)?TowerArt.span():'')+'<span>'+(s.now.extra===n?'+':'')+n+'F</span></div>'+wing('E',n)+'</div>';
 }
 $('board').className=(phase==='play'?'planning':'observing')+(isShade(s)&&cfg.shadowPaths?' shade':'')+(s.path.length?' tracing':'')+' '+pathMode(s);
 $('board').innerHTML=h+'<svg id="trail" aria-hidden="true"></svg>';
 $('legend').innerHTML=(phase==='play'?'<span><i></i>可达</span>':'')+($('board').querySelector('.hook')?'<span class="hook">'+ico('rope')+'需飞钩</span>':'')+
 (s.now.bounties?.length?'<span class="hot"><b class="bounty">赏</b>'+(phase==='play'&&v.me.earned.bounty?'已领赏':'悬赏')+'</span>':'')+
 '<span class="good"><i class="open"></i>通桥</span>'+(cfg.power?'<span class="hot">'+ico('bolt')+'供电</span>':'')+
 (s.gas.length?'<span class="danger">'+ico('gas')+'毒区</span>':'')+(s.now.ferry?'<span class="bay">'+ico('dock')+shortDock(s.now.ferry)+' → '+shortDock(T.docks[s.now.ferry])+'</span>':'');
 drawLinks();
}
function drawLinks(){
 const s=scene(),tr=$('trail');if(!tr)return;
 const route=[s.from,...s.path],rect=tr.getBoundingClientRect();
 let h='';
 for(let j=1;j<route.length;j++){
  const a=$('board').querySelector('[data-room="'+route[j-1]+'"]').getBoundingClientRect(),b=$('board').querySelector('[data-room="'+route[j]+'"]').getBoundingClientRect();
  const right=b.x>a.x+1,left=b.x<a.x-1,across=right||left;
  if(route[j-1][0]!==route[j][0])continue;
  const x1=(across?(right?a.right:a.left):a.x+a.width/2)-rect.x,y1=(across?a.y+a.height/2:b.y>a.y?a.bottom:a.top)-rect.y;
  const x2=(across?(right?b.left:b.right):b.x+b.width/2)-rect.x,y2=(across?b.y+b.height/2:b.y>a.y?b.top:b.bottom)-rect.y;
  h+='<path d="M'+x1+' '+y1+'L'+x2+' '+y2+'" stroke="var(--trace)" stroke-width="4" stroke-linecap="round"/>';
 }
 tr.innerHTML=h;
}
function drawState(){
 const m=v.me,s=scene(),r=s.round;
 const buffs=[m.forged?'纪念币 ×'+(v.oneCoin?1:2):'',m.boost?'针剂生效':m.speed>cfg.speed&&!m.shadow?'速度 +'+(m.speed-cfg.speed):'',m.parcel?'快递 → '+tower(m.parcel):'',m.revived?'复活保护':''];
 if(phase==='play'&&v.economy&&m.sponsored&&!m.earned.bridge)buffs.push(m.sponsored+' 层桥 · 他人过桥 +2 金币');
 if(m.maskUntil>=v.round)buffs.push('防毒口罩 ×1 · '+(m.maskUntil===r?'本轮到期':'至第 '+m.maskUntil+' 轮'));
 const loc=s.pick?s.pick.loc:phase==='play'?m.loc:s.sailed||s.morgue||s.end;
 const wallet=cfg.auction?br('wallet',(s.pick?s.pick.cash:m.cash)+' 金币'+((s.pick||m).shadow?' · 冻结':''),'wallet','chip wallet','title="查看金币收支"'):'';
 const tags=(phase!=='replay'&&!v.ended?buffs.filter(Boolean).map(t=>'<span class="chip">'+t+'</span>').join(''):'');
 const person=s.pick?s.pick.id:1;
 const extra=s.pick?s.pick.shadow?'暗影':'轮末 '+s.pick.hp+' 生命':m.shadow?(v.ended?'暗影':phase==='report'&&s.morgue?'下轮起点':'吸血 '+m.blood+'/2'):
   '<span class="carried">负重 '+m.bag.length+'/'+m.load+'</span>'+(m.bag.length?' · '+m.bag.map(esc).join('、'):'');
 const held=!s.pick&&!v.ended&&cfg.gear&&m.load>0&&!m.shadow?'<span class="slot">'+(item()?ico(m.item)+item().name:ico('bag')+'道具空')+'</span>':'';
 const heat=!s.pick&&!v.ended&&m.heat?'<span class="chip heat">'+(phase==='report'?'下轮':'本轮')+'降温 · '+['跨塔',cfg.power&&'进供电房',v.now.ferry&&'乘船'].filter(Boolean).join(' / ')+'，否则扣 1 血</span>':'';
 const state=['play','report','replay'].indexOf(phase);
 $('state').innerHTML='<div class="between"><div class="stage">'+('0'+r)+' <small>/ 06</small> <small>· '+['选房','结算','复盘'][state]+'</small></div><div class="ticks">'+Array.from({length:6},(_,i)=>'<i class="'+(i<r-1?'done':i===r-1?'active':'')+'"></i>').join('')+'</div></div>'+
 (s.pick?'':'<div class="stats">'+(m.shadow?'<span class="shadeTitle">'+(v.ended?'已阵亡':'暗影 · 还差 '+(2-m.blood)+' 点复活')+'</span>':'<span>'+ico('hp')+'生命 <b>'+m.hp+'</b></span><span>'+ico('strength')+'武力 <b>'+m.power+'</b></span>')+(v.ended?'':'<span>'+ico('feet')+(phase==='report'?'下轮':'移动')+' <b>'+budget(chosen)+'</b></span>')+'</div>')+
 '<div class="hr"></div><div class="line2 between wrap"><span class="tagline">'+person+' 号 · <b class="'+(loc[0]==='W'?'cyan':'warm')+'">'+spot(loc)+'</b></span><span class="minor">'+extra+'</span>'+held+wallet+'</div>'+
 (tags||heat?'<div class="row wrap">'+heat+tags+'</div>':'');
}
function itemControls(d,valid){
 const m=v.me;
 if(!cfg.gear||!m.load||m.shadow)return '';
 const owned=item(),ready=canUse(chosen),canReach=valid||(hook(chosen)&&d<=steps(m)+3);
 let line='';
 if(owned){
  const tip=owned.text;
  if(ready&&canReach){
   line='<label class="gearline'+(use?' used':'')+'"><input id="use" type="checkbox" '+(use?'checked':'')+'><b>'+(use?'已选':'用')+owned.name+'</b><small>'+tip+'</small></label>';
  }else if(chosen&&m.item!=='rope'){
   line='<div class="gearline locked">'+ico(m.item)+'<b>'+owned.name+'</b><small>'+tip+' · 当前不可用</small></div>';
  }
 }
 const available=valid?offers():[];
 if(available.length){
  const old=owned&&(!use||m.item!=='rope')?owned.name:'';
  line+='<div class="shop"><label>夜市 · 每局一次<select id="take">'+option('',old&&!use?'保留'+old:'不领取',take)+available.map(k=>option(k,T.items[k].name,take)).join('')+'</select></label>'+
   (take?'<small><span class="hot">'+(old?(use?'未触发也会替换':'替换')+old+'，':'')+'下轮可用。</span> '+T.items[take].text+'</small>':'')+'</div>';
 }
 return line;
}
function sailingHint(id,reverse=false){
 const dest=T.docks[id],m=v.me;
 let text=reverse?(service==='boat'?'已选叫船':'可花 3 金币叫船')+'，幸存后到 '+spot(dest)+'，水粮照交。':'先在此战斗，幸存后搭船到 '+spot(dest)+'。坐船少交一份水或粮。';
 if(m.parcel)text+='送件看上船前的位置。';
 if(!v.next)return text;
 const bridges=bridgeList({...v.next,extra:bridge});
 const nearby=T.ids.filter(k=>{
  const type=room(k)?.kind;
  return type==='shelter'||(type==='canteen'&&!m.meals.includes(k[0]));
 }).map(k=>({id:k,d:T.path(dest,k,bridges).length})).filter(x=>x.d<=m.base).sort((a,b)=>a.d-b.d);
 if(nearby.length)text+=' <span class="good">从对岸出发，下轮可达 '+nearby.map(x=>label(x.id)+' '+x.d+' 步'+(v.gas.includes(x.id.slice(0,2))&&room(x.id).kind!=='shelter'?'（有毒）':'')).join('、')+'。</span>';
 return text;
}
function bridgeHint(){
 if(!level||!chosen||!reachable(chosen))return '';
 const from=chosen===v.now.ferry||service==='boat'?T.docks[chosen]:chosen;
 const kind=room(chosen)?.kind;
 const speed=v.me.base+(kind==='pilot'?2:kind==='parcel'?1:0);
 const before=T.graph(v.next.bridges)[from];
 const after=T.graph([...v.next.bridges,level].sort((a,b)=>a-b))[from];
 const unlocked=T.ids.filter(k=>room(k)&&room(k).kind!=='morgue'&&before[k].length>speed&&after[k].length<=speed);
 const nearby=unlocked.slice(0,3).map(k=>label(k)+(v.gas.includes(k.slice(0,2))?'（毒）':'')).join('、');
 return '<small class="good">若开桥，按下轮 '+speed+' 步估算，'+(nearby?'新增可达 '+nearby+(unlocked.length>3?' 等 '+unlocked.length+' 间房':''):'没有新增可达的功能房')+'。</small>';
}
const services=()=>v.economy&&chosen&&reachable(chosen)?T.services(v,chosen):[];
const purchase=()=>services().find(x=>x.id===service);
const coinsLeft=()=>v.me.cash-(purchase()?.price||0);
function checkBudget(){
 const over=[];
 if(service&&(!purchase()||coinsLeft()<0)){over.push('消费');service=''}
 if(bid>coinsLeft()){over.push('出价');bid=level=0}
 moneyNotice=over.length?'余额不足，'+over.join('和')+'已清空。':'';
}
function serviceControls(){
 const choices=services();
 if(!choices.length)return '';
 const current=purchase();
 let detail=service==='boat'?'':current?.text||'';
 if(service.startsWith('order:')){
  const replace=item()&&(!use||v.me.item!=='rope');
  detail=detail.replace('替换旧道具，',replace?(use?'即使未触发，也会替换':'替换')+item().name+'，':'');
 }
 const rows=choices.map(x=>{
  const short=x.name+' · '+x.price+' 金币';
  return x.price<=v.me.cash?option(x.id,short,service):'<option disabled>'+esc(short+'（不足）')+'</option>';
 });
 return '<div class="shop service"><label><b class="hot">本轮消费</b><select id="service">'+option('','不消费',service)+rows.join('')+
  '</select></label>'+(detail?'<small>'+esc(detail)+'</small>':'')+'</div>';
}
function funding(){
 const reminder=moneyNotice?'<small class="danger">'+moneyNotice+'</small>':'';
 const cash=coinsLeft();
 if(!v.lots.length)return reminder;
 if(!cash)return reminder||'<small>本轮消费占用全部余额，无法同时出资。</small>';
 const warn=cfg.scout&&!v.me.scout&&cash>=3&&cash-bid<3;
 const floors=option(0,'不出资',level)+v.lots.map(n=>option(n,n+' 层',level)).join('');
 const prices=level?Array.from({length:cash},(_,i)=>option(i+1,i+1+' 金币',bid)).join(''):option(0,'0 金币',0);
 return '<div class="actions pledge"><b class="hot">集资开桥</b><select id="level" aria-label="下轮开桥楼层">'+floors+'</select>'+
  '<select id="bid" aria-label="集资金额" '+(level?'':'disabled')+'>'+prices+'</select></div>'+
  reminder+(warn?'<small class="hot">若全部扣款，余额不足 3 金币，无法查库存。</small>':
   level?'<small>总额最高的楼层下轮通桥，只有投中才扣款。</small>':'')+bridgeHint();
}
function scouting(){
 if(!cfg.auction||!cfg.scout)return '';
 const info=v.me.scout;
 if(info?.round===v.round)return '<div class="scouting"><b class="hot">'+spot(info.to)+' · '+info.cards.map(esc).join('、')+'</b><small>仅你可见，物资不预留。可改选其他房间。</small></div>';
 if(!v.canScout.includes(chosen))return '';
 return '<div class="scouting">'+br('scout','花 3 金币查库存')+
  '<small>立即扣款，查看前两张牌。每局限一次。</small></div>';
}
function openingHint(){
 if(!v.opening)return '';
 const sites=v.opening.sites;
 return (sites.includes(v.me.origin)?'你与其他人同房出生。':'你独自出生。')+
  (sites.length?'多人房 '+sites.join('、')+'。':'')+'移动后才会战斗。';
}
function shadowHint(){
 const need=2-v.me.blood;
 const hunt='再遇到 '+need+' 名活人就能在'+(chosen?' '+chosen+' ':'最后吸血的房间')+'复活。';
 const move=cfg.shadowPaths?'同列可穿楼，跨塔走桥。':'';
 return move+hunt+(chosen?'只吸血，不触发房间效果。':cfg.power?'试试通电房或餐厅。':'试试药房或餐厅。');
}
function drawDecision(){
 const m=v.me,s=scene(),r=room(chosen),d=s.path.length,valid=chosen&&d&&d<=budget(chosen);
 const needHook=!valid&&hook(chosen)&&d<=steps(m)+3;
 let head='选择目的地',summary='点房间预览路线，只在终点行动。'+($('board').querySelector('.room.hook')?'紫色边框表示需要飞钩。':''),price='';
 if(!chosen&&v.canScout.length)summary='可查库存 · '+v.canScout.map(label).join('、')+'。点选后可花 3 金币查看。';
 if(chosen){
  head=spot(chosen);price=!d?'当前位置':valid?d+' 步可达':needHook?d+' 步 · 需飞钩':'差 '+(d-steps(m))+' 步';
  summary=r?.text||(chosen[2]==='2'?'楼梯间连通上下层，可作为落脚点。':'普通走廊，可避开热门设施的争夺。');
  if(m.shadow)summary=valid?shadowHint():!d?'必须换房。暗影只能在终点吸血。':'每轮最多走 4 步。'+(cfg.shadowPaths?'可在任意一列上下穿楼，跨塔仍要走桥。':'');
  else{
   if(r?.kind==='shelter'&&cfg.mask){
    summary=T.rooms[chosen].text+' '+(m.maskTaken?'本局已领过口罩。':v.round===6?'末轮不再发口罩。':'存活可领防毒口罩，'+(v.round===5?'下轮':'随后两轮内')+'自动挡一次毒。');
   }
   if(r?.kind==='dock')summary=s.now.ferry===chosen?sailingHint(chosen):
    services().some(x=>x.id==='boat'&&x.price<=m.cash)?sailingHint(chosen,true):
    s.now.ferry?'本轮只靠岸。对塔的乘客结算后才会抵达。':'本轮停航。';
   if(r?.kind==='market')summary=!m.load?'负重为 0，无法携带随身道具。':offers().length?'本轮可选 '+offers().map(k=>T.items[k].name).join('、')+'。新道具替换旧道具，下轮可用。':v.round===6?'最后一轮，夜市停止发放道具。':'本局已在夜市领取过道具。';
   if(r?.kind==='canteen'&&(m.meals||[]).includes(chosen[0]))summary=m.revived||m.parcel===chosen[0]?'餐票已用完，本轮有其他水粮减免。':'<span class="danger">这座塔的餐票已用完，仍须交水粮。</span>';
   if(r?.kind==='sync'){
    summary=T.duetText(chosen,cfg.power,!!v.next?.ferry,m,v.round===6||cfg.heat===false);
    if(v.round===1||m.revived||m.parcel===chosen[0])summary+=' 本轮已有减免，不消耗奖励。';
   }
   if(r?.kind==='forge'&&m.forged)summary='你已经换过币了。';
   if(v.empty.includes(chosen))summary='<span class="danger">本轮库存已空，仍可避险或转场。</span>';
   else if(r?.take&&m.load===0)summary='<span class="hot">负重为 0，抽到的牌会立即丢弃，不能使用。</span>';
   if(r?.kind==='forge'&&!m.forged&&m.meals.includes(chosen[0]))summary='本塔餐票已用完，无法换币。';
   if(m.parcel&&chosen[0]===m.parcel)summary+=' <span class="good">本轮可签收快递。</span>';
   const dodge=T.dodge(m.base,m.loc[0]!==chosen[0],v.freeBuild);
   if(dodge&&(valid||needHook))summary+=' <span class="good">战伤减 '+dodge+'。</span>';
   if(valid&&r?.kind==='parcel'&&v.next){
    const dest=T.ids.filter(k=>room(k)&&room(k).kind!=='morgue'&&k[0]!==chosen[0]&&T.path(chosen,k,bridgeList({...v.next,extra:bridge})).length<=m.base+1);
    summary+=' <span class="good">下轮可送到另一座塔的 '+dest.length+' 间房。</span>';
   }
   if(s.now.power.includes(chosen)&&r?.powered)summary+=' <span class="hot">供电 · '+r.powered+'</span>';
   if(v.round===6&&r?.kind==='parcel')summary='最后一轮，停止发件。'+(m.parcel===chosen[0]?' 可在此签收。':'');
   if(s.gas.includes(chosen.slice(0,2))&&r?.kind!=='shelter'&&!m.revived){
    summary+=m.maskUntil>=v.round?' <span class="good">毒区 · 将消耗防毒口罩，免 '+v.gasDamage+' 点毒伤。</span>':' <span class="danger">毒区 · −'+v.gasDamage+' 血</span>';
   }
   if(v.round===6&&r?.kind==='pilot')summary=summary.replace('下轮速度 +2。','');
   if(v.economy&&v.round<6){
    if(s.now.bounties.includes(chosen))summary+=m.earned.bounty?' 本局已领过悬赏。':' <span class="hot">悬赏房 · 存活得 3 金币。</span>';
    if(!m.earned.delivery&&m.parcel===chosen[0])summary+=' <span class="hot">送达并存活得 2 金币。</span>';
   }
   if(m.heat)summary+=m.loc[0]!==chosen[0]||s.now.power.includes(chosen)||s.now.ferry===chosen?' <span class="good">可降温。</span>':' <span class="danger">未降温 −1 血。</span>';
  }
 }else if(m.shadow){head='暗影 · 选择埋伏点';summary=shadowHint()}
 else if(m.revived)summary='刚刚复活。离开 '+m.loc+'，本轮免毒气和水粮，仍会受战伤。';
 else if(v.round===1&&v.opening)summary=openingHint();
 const zones=[];
 for(let n=8;n>=1;n--)for(let t of cfg.gas?'WE':'W')if(!v.gas.includes(t+n))zones.push(t+n);
 const opts=zones.map(z=>option(z,(cfg.gas?tower(z[0])+' ':'')+z[1]+' 层',vote)).join('');
 const pack=valid&&!m.shadow&&m.load>0&&r?.take&&!v.empty.includes(chosen)&&m.bag.length+r.take>m.load;
 const prefs=(!m.shadow?'<label>毒气投票 · '+v.gasDamage+' 伤害<select id="vote">'+option('','自动投票',vote)+opts+'</select></label>':'')+(cfg.engineer&&!m.shadow&&v.slots>0&&v.options.length?'<label>下轮加桥 · 余 '+v.slots+' 次<select id="bridge">'+option(0,'不加桥',bridge)+v.options.map(n=>option(n,n+' 层加桥',bridge)).join('')+'</select></label>':'');
 $('action').innerHTML='<div class="choice between"><h2>'+(chosen?TowerArt.sprite(r?.kind||(chosen[2]==='2'?'stairs':'hall'),'thumb'):ico('point'))+head+'</h2><span class="'+(valid?'good':needHook?'hot':'danger')+'">'+price+'</span></div><div class="info">'+summary+'</div>'+scouting()+itemControls(d,valid)+serviceControls()+funding()+
 (prefs?'<div class="actions prefs">'+prefs+'</div>':'')+
 (pack?'<label>剩 '+(m.load-m.bag.length)+' 格，超重时优先保留<select id="keep">'+[['','自动整理'],['gold','金条'],['weapon','武器'],['ration','水和粮']].map(([val,txt])=>option(val,txt,keep)).join('')+'</select></label>':'')+
 '<div class="actions acts">'+br('act',valid?'前往'+label(chosen):chosen&&!d?'须离开原房':needHook?'先勾选飞钩':chosen?'超出步数':'先点地图选房','go','primary',valid?'':'disabled')+br('auto','托管一轮','auto')+'</div>';
}
function drawPeek(){
 const s=scene(),next=phase==='replay'?v.replay[tape+1]?.now:phase==='report'?(v.ended?null:v.now):v.next;
 const panels=now=>'<div class="row wrap"><span class="minor">桥</span><b class="good">'+readable(bridgeList(now))+'</b></div>'+
 (cfg.ferry?'<div class="row wrap"><span class="minor">渡轮</span><b class="bay">'+(ferryText(now)||'停航')+'</b></div>':'')+
 (now.bounties?.length?'<div class="row wrap"><span class="minor">悬赏</span><span class="hot">'+now.bounties.map(spot).join(' · ')+'</span></div>':'')+
 (now.power.length?'<div class="row wrap"><span class="minor">供电</span><span class="hot">'+now.power.map(spot).join(' · ')+'</span></div>':'');
 $('forecast').innerHTML='<div class="between"><h3>本轮设施</h3>'+(phase==='play'?br('demo','演示至终局','play','bare'):'')+'</div>'+panels(s.now)+
 (next?'<div class="hr"></div><h3>第 '+(s.round+1)+' 轮</h3>'+panels({...next,extra:phase==='play'&&bridge?bridge:next.extra}):'<div class="minor">本局已到最后一轮</div>');
 $('hint').innerHTML=phase==='play'?'你是 1 号'+(cfg.engineer?'工程师':'玩家')+'，与 '+(cfg.n-1)+' 名人机同场。六轮后按生命排名，同血比武力。':'';
}
const list=a=>'<ul>'+a.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';
const humanRank=()=>v.ranks.find(p=>+p.id===1)?.rank;
function report(){
 const r=last(),rank=humanRank();
 $('action').innerHTML='<div class="report"><div class="between"><h2>'+(v.ended?'终局 · 第 '+rank+' 名':'第 '+r.round+' 轮 · '+label(r.loc))+'</h2><small>'+r.hp+' 生命</small></div>'+
 list(r.log)+'<div class="hr"></div><h3>公开事件</h3>'+list(r.news)+'<div class="actions actgo">'+
 (v.ended?br('review','地图回放','history','primary')+br('rank','最终排名','rank'):br('next','进入第 '+(r.round+1)+' 轮','go','primary')+br('rank','战况','rank'))+'</div></div>';
}
function review(){
 const s=scene(),p=s.pick;
 const t=s.turns.slice().sort((a,b)=>a.id-b.id);
 $('action').innerHTML='<div class="between"><h2>'+cfg.seed+' 局 · 第 '+humanRank()+' 名</h2>'+br('rank','排名','rank','bare')+'</div>'+
 '<div class="timeline">'+v.replay.map((h,i)=>br('tick',h.round,'','ghost','aria-label="第 '+h.round+' 轮" data-i="'+i+'" aria-pressed="'+(i===tape)+'"')).join('')+'</div>'+
 '<select aria-label="回放座位" id="seat">'+t.map(w=>option(w.id,w.id+' 号'+(w.id===1?'（我）':'')+' · '+spot(w.loc)+' · '+(w.shadow?'暗影':w.hp+' 生命'),focus)).join('')+'</select>'+
 '<div class="routewords">'+[p.from,...p.path].join(' → ')+sailed(p)+'</div>'+
 (sub?'<div class="tagline">'+spot(sub)+' · '+(t.filter(w=>w.loc===sub).map(w=>w.id+' 号').join('、')||'无人停留')+'</div>':'')+
 '<div class="actions">'+br('back','上轮','','ghost',tape===0?'disabled':'')+br('forward','下轮','','ghost',tape===v.replay.length-1?'disabled':'')+br('gear','再来一局','gear','primary')+'</div>'+
 br('redo','从第 '+s.round+' 轮重新选房','history','ghost')+
 '<h3>'+p.id+' 号行动</h3>'+list(p.events)+'<h3>公开事件</h3>'+list(v.results[tape].news);
}
function render(){
 drawState();drawMap();drawPeek();
 if(phase==='play')drawDecision();else if(phase==='report')report();else review();
}
function modal(title,content){
 $('modalTitle').textContent=title;
 $('contents').innerHTML=content;
 if(!$('dialog').open)$('dialog').showModal();
 $('dialog').scrollTop=0;
}
const genes=[
 ['strength','武力','基础战力','strength',0],
 ['speed','速度','移动步数','feet',1],
 ['load','负重','背包容量','bag',0]
];
const builds=[['均衡','4-4-2'],['强攻','5-3-2'],['机动','3-5-2'],['补给','4-3-3']];
function dodgePreview(speed){
 const same=T.dodge(speed,false,true),across=T.dodge(speed,true,true);
 if(!across&&!same)return '不减战伤';
 if(!same)return '仅跨塔时战伤减 '+across;
 if(same===across)return '战伤减 '+same;
 return '同塔战伤减 '+same+'，跨塔减 '+across;
}
function dodgeRules(){
 const groups=[];
 for(let speed=1;speed<=10;speed++){
  const text=dodgePreview(speed),last=groups.at(-1);
  if(last?.text===text)last.to=speed;
  else groups.push({from:speed,to:speed,text});
 }
 return groups.map(({from,to,text})=>(from===to?from:from+'～'+to)+' 速，'+text+'。').join('');
}
function genePanel(setup){
 const presets=builds.map(([label,key])=>'<button type="button" data-build="'+key+'"><b>'+label+'</b><small>'+key.replaceAll('-',' / ')+'</small></button>').join('');
 const rows=genes.map(([key,name,hint,icon,min])=>{
  const step=(action,sign,title)=>br(action,sign,'','ghost','type="button" data-stat="'+key+'" aria-label="'+title+name+'"');
  return '<div class="gene-line"><label for="gene-'+key+'">'+ico(icon)+'<b>'+name+'</b><small>'+hint+'</small></label>'+
   step('minusGene','−','减少')+'<input type="number" id="gene-'+key+'" name="'+key+'" aria-label="'+name+'" required inputmode="numeric" step="1" min="'+min+'" max="'+(min?10:9)+'" value="'+setup[key]+'">'+
   step('plusGene','+','增加')+'</div>';
 }).join('');
 return '<section class="genes" aria-label="分配基因点"><div class="between"><h3>自由加点 · 10 点</h3><b id="gene-left" role="status"></b></div>'+
  '<div class="gene-presets" aria-label="武力、速度、负重预设">'+presets+'</div>'+rows+'<small id="gene-note" aria-live="polite"></small></section>';
}
function tallyGenes(form){
 const fields=genes.map(([key])=>form.elements.namedItem(key)),values=fields.map(el=>el.valueAsNumber);
 const complete=fields.every(el=>el.validity.valid),left=10-values.reduce((a,b)=>a+b,0);
 const valid=complete&&left===0;
 for(const el of fields){
  const n=el.valueAsNumber;
  el.previousElementSibling.disabled=!Number.isFinite(n)||n<=Number(el.min);
  el.nextElementSibling.disabled=n>=Number(el.max)||complete&&left<=0;
  el.setAttribute('aria-invalid',String(!el.validity.valid));
 }
 for(const button of form.querySelectorAll('[data-build]'))button.setAttribute('aria-pressed',String(valid&&values.join('-')===button.dataset.build));
 $('gene-left').textContent=!complete?'请检查数值':left>0?'剩余 '+left+' 点':left<0?'超出 '+(-left)+' 点':'已分完 · 先减再加';
 $('gene-left').className=valid?'good':left>0&&complete?'hot':'danger';
 $('loadout').hidden=!form.elements.gear.checked||values[2]===0;
 const note=$('gene-note');
 note.textContent=!complete?'请填整数，速度至少 1 点，武力和负重最低 0 点。':
  values[1]+' 速 · '+dodgePreview(values[1])+'。'+(values[2]?'可带 '+values[2]+' 张物资牌。':'负重为 0，不能带随身道具，抽到的牌会立即丢弃。');
 note.className=complete&&values[2]===0?'hot':'';
 form.querySelector('[type=submit]').disabled=!valid;
 return valid;
}
function spawnPanel(start){
 const side=key=>{
  const title=tower(key);
  const rooms=T.spawn.filter(id=>id[0]===key).sort().reverse().map(id=>
   '<button type="button" data-spawn="'+id+'"><b>'+id[1]+' 楼</b><small></small></button>'
  ).join('');
  return '<div class="spawn-side '+(key==='W'?'cyan':'warm')+'"><div class="between"><b>'+title+'</b><small>一步可达</small></div>'+rooms+'</div>';
 };
 return '<section class="spawn-panel" aria-label="选择出生房">'+
  '<input type="hidden" name="start" value="'+start+'">'+
  '<div class="between"><h3>选择出生房</h3><b id="spawn-picked" role="status"></b></div>'+
  '<div class="spawn-towers">'+side('W')+side('E')+'</div>'+
  '<small>可以同房。开局只公布有多人出生的房号，移动后才会战斗。</small></section>';
}
function refreshSpawns(form){
 const {start,gear,ferry}=form.elements;
 for(const button of form.querySelectorAll('[data-spawn]')){
  const id=button.dataset.spawn,picked=id===start.value;
  const label=tower(id[0])+' '+id[1]+' 楼 · '+id;
  const nearby=[1,3].map(col=>T.rooms[id.slice(0,2)+col])
   .filter(r=>r&&(r.kind!=='market'||gear.checked)&&(r.kind!=='dock'||ferry.checked))
   .map(r=>r.name.replace(/^[东西]/,'')).join('、');
  button.querySelector('small').textContent=nearby;
  button.setAttribute('aria-pressed',String(picked));
  button.setAttribute('aria-label',label+'，一步可达'+nearby);
  if(picked)$('spawn-picked').textContent=label;
 }
}
function setup(){
 const cfg=savedSetup;
 const toggle=(k,title,txt)=>'<label class="switch"><input type="checkbox" name="'+k+'" '+(cfg[k]?'checked':'')+'><span>'+title+'<small>'+txt+'</small></span></label>';
 const field=(k,title,t)=>'<label>'+title+'<select name="'+k+'">'+t.map(([val,txt])=>option(val,txt,cfg[k])).join('')+'</select></label>';
 modal('开局与加点','<form id="settings">'+spawnPanel(cfg.start)+genePanel(cfg)+
 '<div class="actions seed-picker">'+field('n','人数',[6,8,9,10,12,14].map(n=>[n,n+' 人']))+
 '<label>局号<input name="seed" type="number" required min="1" max="99999999" value="'+cfg.seed+'"></label>'+br('reroll','换局号','','ghost','type="button"')+'</div>'+
 '<div class="setup-modes">'+toggle('engineer','工程师','每局加桥两次')+toggle('auction','金币玩法','集资开桥')+'</div>'+
 '<details id="more-settings"><summary>地图、道具与其他设置</summary><div class="setup-options">'+
 '<div id="scout-option" '+(cfg.auction?'':'hidden')+'>'+
 toggle('economy','悬赏与消费','6 金币开局，做任务赚金币，可优先搜集、叫船或买道具。关闭后以 10 金币开局。')+
 toggle('scout','查库存','第 3 轮起可花 3 金币查看药房或仓库的前两张牌，每局一次。')+'</div>'+
 toggle('dynamic','活动桥','关闭后固定在 1、3、6、8 层。')+
 toggle('power','设施供电','每轮两塔各强化一间设施，下轮提前公示。')+
 toggle('gas','分区毒气','关闭后同一楼层的两塔同时受污染。')+
 toggle('mask','防毒口罩','在防毒室每局限领一个，随后两轮内自动挡一次毒。')+
 toggle('oneCoin','铸币厂只发 1 枚','用西塔餐票换 1 枚纪念币，末轮存活回 1 血。关闭时换 2 枚。')+
 toggle('ferry','跨塔渡轮','两边轮流发船。先战斗，存活后过河。')+
 toggle('gear','随身道具','负重至少 1 点时可免费选一件，夜市可换新。不占背包。')+
 '<div class="loadout" id="loadout" '+(cfg.gear?'':'hidden')+'>'+field('item','开局道具',itemOptions())+'<small id="loadout-note">'+T.items[cfg.item].text+'</small></div>'+
 '</div></details><h3>接手一局</h3>'+
 br('shade-demo','第 4 轮 · 体验暗影穿楼','history','ghost','type="button"')+
 '<h3>旧版示例回放</h3>'+
 br('wallet-demo','看金币玩法示例','wallet','ghost','type="button"')+
 br('funding-demo','看 903 局 · 集资过桥与防毒口罩','history','ghost','type="button"')+
 br('sample','看 '+T.example.config.seed+' 局盲测回放','history','ghost','type="button"')+
 '<div class="start-game"><small>新局或回放会替换当前进度</small><button class="primary" type="submit">开始新局</button></div></form>');
 refreshSpawns($('settings'));tallyGenes($('settings'));
}
function leaderboard(){
 const players=v.ended?v.ranks:v.players.slice().sort((a,b)=>b.hp-a.hp);
 const showBuild=v.ended&&v.freeBuild,wiped=v.ranks[0]?.lastHp!=null;
 const columns=v.ended?['名次','座位',wiped?'轮初血':'生命','武力',...(showBuild?['速度','负重']:[])]:['座位','生命','身份 / 风格'];
 const rows=players.map(p=>{
  const cells=[p.id+(p.id===1?' · 我':''),wiped?p.lastHp:p.shadow||p.hp===0?'暗影':p.hp];
  if(v.ended){
   cells.unshift(p.rank);cells.push(p.power);
   if(showBuild)cells.push(p.base,p.load);
  }else cells.push(p.id===1?(cfg.engineer?'工程师':'玩家'):p.style);
  return '<tr class="'+(p.id===1?'me':'')+'">'+cells.map(n=>'<td>'+esc(n)+'</td>').join('')+'</tr>';
 }).join('');
 modal(v.ended?'最终排名':'公开战况','<div class="paper"><table class="scores"><thead><tr>'+columns.map(name=>'<th>'+name+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table>'+
  (wiped?'<small>全员阵亡，按本轮开始时的生命排名。</small>':'')+(showBuild?'<small>武力、速度和负重显示开局加点。</small>':'')+(v.ended?br('review','查看地图回放','history','primary'):'')+'</div>');
}
function history(){
 modal('行动记录','<div class="paper">'+(v.opening?'<h3>出生房 · '+v.me.origin+'</h3><p>'+openingHint()+'</p>':'')+(!v.results.length?'第一轮尚未结算。':'')+v.results.slice().reverse().map(r=>'<div class="roundNotes"><h3>第 '+r.round+' 轮 · '+spot(r.loc)+' · '+r.hp+' 血</h3><div class="routewords">'+[r.from,...r.path].join(' → ')+sailed(r)+'</div>'+list(r.log)+'<small>公开事件</small>'+list(r.news)+'</div>').join('')+'</div>');
}
const startingCoins=()=>v.economy?6:10;
function earningRules(me){
 if(!v.economy)return '';
 const tasks=[
  ['bounty','停在标「赏」的房间',3],
  ['delivery','跨塔送达快递',2],
  ['bridge','有其他活人走你出资的桥',2]
 ];
 return '<h3>赚金币</h3><div class="moneyLog">'+tasks.map(([key,name,n])=>{
  const taken=me?.earned[key];
  return '<div class="between"><span>'+name+'</span><b class="'+(taken?'good':'hot')+'">'+(taken?'已领':'+'+n)+'</b></div>';
 }).join('')+'</div><small>前五轮活到轮末可领奖，每种限领一次，同轮可叠加。悬赏看落点，缺货也能领。不用亲自过桥，其他人也不用付过路费。</small>';
}
function spendingRules(){
 if(!v.economy)return '';
 return '<h3>花金币</h3><div class="moneyLog">'+
  '<p>优先搜集 · 2 金币。负重至少 1 点。多人争抢时先抽，付费者之间仍随机排序。独自到场或没抽到牌不扣钱。超重丢牌不退钱。</p>'+
  (cfg.ferry?'<p>叫船 · 3 金币。在靠岸码头叫船去对塔，水粮照交，存活才扣钱。</p>':'')+
  (cfg.gear?'<p>夜市送货 · 4 金币。负重至少 1 点。前五轮，在夜市以外的落点订购同塔道具。活到轮末才扣款，替换旧道具，下轮可用。每局限一次，保留夜市免费次数。</p>':'')+
  '</div><small>每轮只能选一项。可同时集资'+(cfg.scout?'、查库存':'')+'，合计金额不能超过现有余额。</small>';
}
function showWallet(){
 const pick=scene().pick,me=v.me;
 const rounds=pick?v.replay.slice(0,tape+1).map(h=>({round:h.round,...h.turns.find(t=>t.id===pick.id)})):v.results.slice();
 if(phase==='play'&&me.scout?.round===v.round)rounds.push({round:v.round,cash:me.cash,ledger:[{name:'查库存',delta:-3}]});
 const rows=rounds.reverse().map(({round,cash,ledger})=>'<div class="moneyLog">'+
  '<div class="between"><b>第 '+round+' 轮</b><small>余额 '+cash+'</small></div>'+
  (ledger.length?ledger.map(({name,delta})=>'<div class="between"><span>'+esc(name)+'</span><span class="mono '+(delta>0?'good':'warm')+'">'+(delta>0?'+':'')+delta+'</span></div>').join(''):'<small>本轮无收支</small>')+'</div>').join('');
 const pending=phase==='play'&&!!(service||bid);
 const detail=pending?'<small>本轮预选最多再花 '+((purchase()?.price||0)+bid)+' 金币，尚未扣款。</small>':'';
 const sponsor=!pick&&me.sponsored&&!me.earned.bridge?'<p class="hot">已出资 '+me.sponsored+' 层桥，其他活人过桥可得 2 金币。</p>':'';
 const status=!pick&&cfg.gear&&me.ordered?'<small>本局已使用夜市送货。</small>':'';
 modal((pick?pick.id+' 号':'我的')+'钱包 · '+(pick||me).cash+' 金币','<div class="paper">'+detail+
  (!pick&&!v.ended&&v.round<6?earningRules(me)+sponsor:'')+
  '<h3>金币收支</h3>'+rows+'<div class="between"><span>开局</span><span class="mono good">+'+startingCoins()+'</span></div>'+
  (pick||v.ended?'':spendingRules()+status)+'<small>余额不计分。金币与金条、纪念币分开结算。</small></div>');
}
function help(){
 const rooms=T.ids.filter(room).map(k=>[k,room(k)]);
 modal('六轮生存指南','<div class="paper">'+
 '<h3>活到最后，生命最高者获胜</h3><p>你是 1 号。按生命排名，同血比武力。点地图选房，查看路线后确认。每轮必须换房。只能看到对手的公开战况，终局可查看全员路线和每步得失。点「托管一轮」会把本轮全部选择交给人机。</p>'+
 (v.freeBuild?'<h3>出生与加点</h3><p>在「开局」中把 10 点分给武力、速度和负重。武力决定基础战力，速度决定每轮能走几步，至少 1 点。每点负重可带 1 张牌。负重为 0 时，抽到的牌立即丢弃，也不能带随身道具。纪念币和防毒口罩不占背包。六间出生房任选一间，只公布多人同房的房号，首次移动后才有战斗。</p>':'')+
 (cfg.shadowPaths?'<h3>暗影与复活</h3><p>阵亡后从同塔停尸间出发，西塔 W51，东塔 E53。暗影每轮走 4 步，每列都能上下穿楼，跨塔仍要走桥。只在终点吸血，不能搜集、登船、投票或花钱。</p><p>每遇到一名同房活人积 1 点，跨轮累计满 2 点就地复活，生命等于累计值，最多 10 血。下一轮恢复基础速度，必须换房，免毒气和水粮，战斗照常。末轮也先复活再排名。全员阵亡只比本轮开始时的生命。</p>':'')+
 (v.freeBuild?'<h3>闪避</h3><p>'+dodgeRules()+'</p>':'')+
 '<h3>楼梯与桥</h3><p>每层左右相邻房间相通，沿每座塔的中列上下楼。亮起的桥可以跨塔，每段消耗 1 步。1 层和 8 层始终相通。'+(cfg.dynamic?'2～4 层和 5～7 层各开一座活动桥，每三轮各层轮到一次。':'3 层和 6 层固定开桥。')+(cfg.engineer?'工程师全局可加桥两次，每次仅在下轮开放，全员通行。':'')+'</p>'+
 (cfg.auction?'<h3>集资开桥</h3><p>每人开局 '+startingCoins()+' 金币。点钱包可看每轮收支。第 2、4 轮选房时可暗投一个楼层和金额。出资总额最高的楼层下轮加开一座桥，所有人都能走。并列时抽签。只有选中这一层的人扣款，各付自己出的金额。无人出资就不开桥。金币与纪念币分开，余额不计分。暗影的余额冻结，复活后可继续用。开桥预览不计飞钩和未抽到的针剂。</p>':'')+
 earningRules()+spendingRules()+
 (cfg.auction&&cfg.scout?'<h3>查库存</h3><p>第 3 轮起，点选可达且有货的药房或仓库，可立即花 3 金币私下查看前两张牌，包括本轮通电补货。可换目标，物资仍可能被抢先拿走。每局限查一次。</p>':'')+
 (cfg.ferry?'<h3>渡轮</h3><p>「出」为本轮发船处，停在这里可少交一份水或粮。先在出发地完成战斗、毒气和快递签收，仍存活才会自动前往「到」标记的码头。</p>':'')+
 (cfg.gear?'<h3>随身道具</h3><p>负重至少 1 点时有一格，不占背包。选房后可勾选道具。烟雾弹默认勾选，未受战伤会保留，可手动取消。每局可以在夜市换一次道具，领到后下轮才能使用。</p>'+itemList():'')+
 (cfg.mask?'<h3>防毒口罩</h3><p>'+maskTip+' 口罩不占背包。停在防毒室、处于复活保护或路过毒区都不消耗。用完、到期或死亡后消失，每人每局限领一个。战斗和水粮照常结算。</p>':'')+
 '<h3>机房合作</h3><p>'+label('W73')+'、'+label('E21')+' 同一轮都有活人时，双方免交水粮。单独到场可少交一份水或粮。每人两种奖励各一次。'+
 (cfg.heat===false?'':'领到合作奖励后，下轮要'+T.cooling(cfg.power,cfg.ferry)+'降温，否则扣 1 血。第 6 轮合作不用再降温。')+'</p>'+
 '<h3>结算顺序</h3><ol><li>只有终点生效。每轮同时选房，'+(v.economy?'选了优先搜集的人先抽，同组随机排序。':'按随机顺位搜集。')+'标「空」的房间已耗尽，其他房间可能被同轮先到者拿空。超重时按预选顺序保留物资，超出的牌立即丢弃。供电时额外效果显示在房间说明里。</li><li>同房比较武力与最强武器之和，未达最高者扣差值。最高者持枪时，落后的无枪者扣对方全部战力。'+(v.freeBuild?'按基础速度闪避，过桥跨塔时看跨塔减伤。加速、针剂不会提高闪避，乘船在战斗后结算。':'基础 5 速可闪避，战伤减 1，当轮跨塔改为减 2。')+'暗影从每名同房活人吸 1 血。</li><li>毒区持续存在，经过无伤，停留按当前轮次扣 1、2、2、3、3、4 血。票数最高的'+(cfg.gas?'一区':'楼层两塔')+'当轮中毒，并列时随机选一区。留空自动投。</li><li>从第 2 轮起，水、粮各交 1 份，少一项扣 1 血。缺 2 血时自动用药，末轮缺 1 血也用药。针剂令下轮速度至少为 10，至少保留 1 血。</li><li>仍为 0 血会成为暗影，累计吸血 2 点可复活。复活后首轮免疫毒气与水粮消耗。第 6 轮结束时活着，纪念币、金条每枚换 1 血，上限 10 血。场上只剩一名或没有活人时提前结束。</li></ol>'+
 '<h3>复盘和重试</h3><p>右上角「开局」可看 '+T.example.config.seed+' 局盲测回放。选中任一轮就能接手 1 号，保留此前的决定，尝试另一条路线。重试会替换原回放。</p>'+
 '<h3>房间索引</h3>'+rooms.map(([id,r])=>'<div><strong class="'+(id[0]==='W'?'cyan':'warm')+'">'+spot(id)+'</strong><p>'+r.text+(cfg.power&&r.powered?' <span class="hot">供电 · '+r.powered+'</span>':'')+'</p></div>').join('')+'</div>');
}
function enterReplay(index=0){
 if(!v.ended)return;
 phase='replay';tape=index;focus=1;sub='';$('dialog').close();render();window.scrollTo(0,0);
}
function shadeDemo(){
 $('dialog').close();
 fresh({...base,auction:true,engineer:false,seed:2},[
  {to:'W31',vote:'W2'},
  {to:'E23',vote:'E8',use:true,bid:1,level:3,service:'rush'},
  {to:'E43',vote:'E2',service:'order:flask'}
 ]);
 window.scrollTo(0,0);
}
function walletDemo(){
 fresh(T.walletExample.config,T.walletExample.moves);
 enterReplay(0);
}
function fundingDemo(){
 fresh(T.fundingExample.config,T.fundingExample.moves);
 enterReplay(1);
}
function turn(auto){
 if(phase!=='play'||v.ended)return;
 if(!auto&&!reachable(chosen))return;
 if(auto)T.step(g);else T.step(g,{to:chosen,bridge,vote,keep,use,take,bid,level,service});
 v=T.view(g);phase='report';clearOrders();render();
}
function selectRoom(id){
 if(phase==='report'){modal(spot(id),'<div class="paper">'+(room(id)?.text||'普通通道')+'</div>');return}
 if(phase==='replay'){
  const t=scene().turns.filter(t=>t.loc===id);
  if(t.length)focus=t[(t.findIndex(p=>p.id===focus)+1)%t.length].id;
  sub=id;render();return;
 }
 chosen=chosen===id?'':id;keep='';use=v.me.item==='cloak'&&canUse(chosen)&&reachable(chosen);take='';service='';moneyNotice='';
 drawState();drawMap();drawDecision();
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(!b||b.disabled)return;
 if(b.dataset.room){
  const key=b.dataset.room;
  selectRoom(key);
  if(e.detail===0&&!$('dialog').open)$('board').querySelector('[data-room="'+key+'"]')?.focus({preventScroll:true});
  return;
 }
 const a=b.dataset.act;
 if(b.dataset.spawn){
  b.form.elements.start.value=b.dataset.spawn;
  refreshSpawns(b.form);
  return;
 }
 if(b.dataset.build){
  const values=b.dataset.build.split('-');
  genes.forEach(([key],i)=>b.form.elements.namedItem(key).value=values[i]);
  tallyGenes(b.form);
  return;
 }
 if(a==='plusGene'||a==='minusGene'){
  const input=b.form.elements.namedItem(b.dataset.stat);
  if(a==='plusGene')input.stepUp();else input.stepDown();
  tallyGenes(b.form);
  return;
 }
 if(a==='close')$('dialog').close();
 if(a==='help')help();
 if(a==='gear')setup();
 if(a==='rank')leaderboard();
 if(a==='history')history();
 if(a==='wallet')showWallet();
 if(a==='scout'&&phase==='play'&&v.canScout.includes(chosen)){
  T.scout(g,chosen);v=T.view(g);
  checkBudget();
  drawState();drawDecision();
 }
 if(a==='act'||a==='auto')turn(a==='auto');
 if(a==='next'&&!v.ended){phase='play';render();window.scrollTo(0,0)}
 if(a==='demo')modal('自动演示','<div class="paper"><p>交给人机走完剩余轮次，直接进入全员地图回放。</p><div class="actions">'+br('close','继续自己玩')+br('run','开始演示','play','primary')+'</div></div>');
 if(a==='run'){while(!v.ended){T.step(g);v=T.view(g)}enterReplay()}
 if(a==='sample'){
  fresh(T.example.config,T.example.moves);enterReplay();
 }
 if(a==='shade-demo')shadeDemo();
 if(a==='wallet-demo')walletDemo();
 if(a==='funding-demo')fundingDemo();
 if(a==='redo')modal('从第 '+(tape+1)+' 轮重试','<div class="paper"><p>保留前 '+tape+' 轮。你将接手 1 号，重新选房，当前回放会被替换。</p><div class="actions">'+br('close','继续看回放')+br('retry','开始重试','go','primary')+'</div></div>');
 if(a==='retry'){
  $('dialog').close();fresh(cfg,g.decisions.slice(0,tape));window.scrollTo(0,0);
 }
 if(a==='review')enterReplay();
 if(['back','forward','tick'].includes(a)){tape=a==='tick'?Number(b.dataset.i):tape+(a==='forward'?1:-1);sub='';render()}
 if(a==='reroll')$('settings').elements.seed.value=Math.floor(Math.random()*99999998)+1;
});
document.addEventListener('input',e=>{
 if(e.target.closest('.genes'))tallyGenes(e.target.form);
});
document.addEventListener('change',e=>{
 if(['engineer','auction'].includes(e.target.name)){
  const {auction,engineer}=e.target.form.elements;
  if(e.target.checked)(e.target===auction?engineer:auction).checked=false;
  $('scout-option').hidden=!auction.checked;
 }
 if(e.target.name==='gear')tallyGenes(e.target.form);
 if(['gear','ferry','start'].includes(e.target.name))refreshSpawns(e.target.form);
 if(e.target.name==='item')$('loadout-note').textContent=T.items[e.target.value].text;
 if(e.target.id==='use'){
  use=e.target.checked;
  if(!reachable(chosen)){keep='';take='';service=''}
  drawState();drawMap();drawDecision();$('use')?.focus({preventScroll:true});
 }
 if(e.target.id==='take'){take=e.target.value;drawDecision();$('take')?.focus({preventScroll:true})}
 if(e.target.id==='keep')keep=e.target.value;
 if(e.target.id==='vote')vote=e.target.value;
 if(e.target.id==='service'){
  service=e.target.value;checkBudget();
  drawDecision();$('service').focus({preventScroll:true});
 }
 if(e.target.id==='level'){
  level=Number(e.target.value);bid=level?bid||1:0;moneyNotice='';
  drawDecision();$('level').focus({preventScroll:true});
 }
 if(e.target.id==='bid'){
  bid=Number(e.target.value);
  drawDecision();$('bid').focus({preventScroll:true});
 }
 if(e.target.id==='bridge'){bridge=Number(e.target.value);drawPeek();drawDecision()}
 if(e.target.id==='seat'){focus=Number(e.target.value);sub='';render()}
});
document.addEventListener('submit',e=>{
 if(e.target.id!=='settings')return;
 e.preventDefault();
 if(!tallyGenes(e.target))return;
 const f=new FormData(e.target),next={...savedSetup,start:f.get('start'),item:f.get('item')};
 for(const k of ['seed','n','strength','speed','load'])next[k]=Number(f.get(k));
 for(const k of ['gas','power','dynamic','engineer','ferry','gear','mask','oneCoin','auction','economy','scout'])next[k]=f.has(k);
 savedSetup=next;$('dialog').close();fresh(next);window.scrollTo(0,0);
});
window.addEventListener('resize',()=>{cancelAnimationFrame(active);active=requestAnimationFrame(drawLinks)});
if(['#coins','#wallet','#balance','#build'].includes(location.hash))savedSetup={...base,auction:true,engineer:false};
if(location.hash==='#shadow')shadeDemo();else if(location.hash==='#wallet')walletDemo();else if(location.hash==='#903')fundingDemo();else fresh(savedSetup);
if(location.hash==='#build')setup();
})();
