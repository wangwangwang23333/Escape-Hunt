import {glyph} from './star-icons.js';
import {itemWhen,itemTip} from './star-item-guide.js';
import {btn,esc,icon,num,seat} from './shared.js';
import {starBoard,seatColor,markTypes,mineDetail,mineName} from './star-board.js';
import {starClock} from './star-clock.js';
import {ITEMS,coord,neighbors,square,starStage,carOptions,defaultStarRules} from './star-rules.js';

const tasks={mine:'埋雷',claim:'占领',shop:'购买'};
const specials=['matrix','chase','spore','purge'];
const mySeat=s=>s.players.find(p=>p.id===s.me)?.seat;
const key=(act,id,text,cls='swp-key',attrs='')=>btn('sw'+act,text,cls,'','data-id="'+esc(id)+'" '+attrs);
const pressed=active=>'aria-pressed="'+active+'"';
const chip=n=>'<b class="swp-seat" style="--seat:'+seatColor(n)+'">'+num(n)+'</b>';
const named=(s,n)=>chip(n)+'<bdi>'+esc(seat(s,n)?.name)+'</bdi>';
const message=(title,text='')=>'<div class="swp-message"><strong>'+title+'</strong>'+(text?'<p>'+text+'</p>':'')+'</div>';
const buttons=(act,label,enabled=true,back='',backLabel='返回')=>'<div class="swp-buttons">'+
  (back?key(back,'',backLabel,'secondary'):'')+key(act,'',label+(enabled?icon('next'):''),'primary',enabled?'':'disabled')+'</div>';
const prompt=(title,body,action,label)=>'<div class="swp-prompt" role="group" aria-label="确认操作">'+message(title,body)+buttons(action,label,true,'Cancel','取消')+'</div>';

// Keep pending choices on this device only. An unrelated bid, portrait update or
// reconnection can repaint the whole page before a player has finished choosing.
let draft;
function choices(s){
  const g=s.star, h=g.self;
  const turn=JSON.stringify([s.code,s.me,s.round,g.stage,g.next,g.bidRound,g.current,g.controller,h.bid]);
  const owner=g.stage==='claim'?JSON.stringify([turn,g.path,g.carPath,g.carLeft,h.pending,h.ap,h.carsLeft,h.canLens,h.bag]):turn;
  if(draft?.owner!==owner){
    // Recon and sweeping change the player's equipment but not the intended opening cell.
    const keep=turn===draft?.turn&&g.stage==='claim'&&!g.path.length&&h.pending==null;
    const opening=keep?draft.opening:null;
    draft={owner,turn,amount:0,order:s.players.length===1?[mySeat(s)]:[],specials:[],axis:'row',
      reminded:keep&&draft.reminded,opening,cell:g.carLeft?null:opening};
  }
  // A private note may change from another device while the warning is open.
  if(draft.ask==='risk'&&draft.warning!==stepRisk(g,draft))draft.ask='';
  return draft;
}
export function starPocket(s){
  const total=Object.values(s.star.self.bag).reduce((sum,n)=>sum+n,0);
  return btn('starBag',glyph('bag')+'背包'+(total?'<b>'+total+'</b>':''),'swp-pocket','','aria-haspopup="dialog"')+
    btn('starMore',glyph('more'),'swp-more','','aria-label="更多" aria-haspopup="dialog"');
}
function status(s,clock){
  const g=s.star,h=g.self,n=mySeat(s);
  const progress=g.stage==='bid'?'已出价 '+g.submitted.length+' / '+g.eligible.length:
    g.stage==='order'?'控制者 '+num(g.controller)+' 号':
    tasks[g.stage]?(g.current===n?'轮到你了':g.finished.includes(n)?'你已完成':g.order[g.order.indexOf(g.current)+1]===n?'下一位是你':'等待行动'):'';
  const detail=progress?'<em class="swp-timed-turn'+(g.current===n?' swp-current':'')+'">'+progress+'</em>':'';
  const clockClass=clock&&'swp-clock'+(clock.talk?'':' swp-action-clock')+
    (clock.paused?' swp-paused':clock.expired?' expired':'');
  const resource=['free','bid','shop'].includes(g.stage)?'<span class="swp-gold">'+glyph('coin')+h.gold+' 金币</span>':
    ['discuss','claim'].includes(g.stage)?'<span class="swp-ap">'+glyph('bolt')+h.ap+' 行动点</span>':'';
  return '<section class="swp-status box"><div class="swp-phase" role="status"><div>'+
    '<span>第 '+s.round+' / 4 轮 '+detail+'</span><strong>'+starStage(g)+resource+'</strong></div>'+
    (clock?'<small class="'+clockClass+'">'+clock.title+clock.face+'</small>':'')+'</div></section>';
}
function bid(s,d){
  const g=s.star, h=g.self;
  if(!g.eligible.includes(mySeat(s)))return message('你已失去竞拍资格','等其他玩家出价后，仍可正常埋雷、占领和购买。');
  if(h.bid!=null)return message(icon('lock')+' 已出价 '+h.bid+' 金币','等待其他玩家出价。');
  const risk=d.amount>h.gold;
  return '<section class="box swp-bid">'+
    '<div class="swp-amount"><b>'+icon('lock')+' 私密出价'+(g.bidRound>1?' · 重拍':'')+'</b><output>'+d.amount+'</output> 金币</div>'+
    (risk?'<p class="swp-risk">超出余额。若以此价中标，你将失去整场竞拍资格。':'<p>可出 0 金币。只公开中标者和成交价。')+'</p>'+
    '<div class="swp-keys">'+[1,2,3,4,5,6,7,8,9,'清空',0,'退格'].map(x=>key('Digit',x,x)).join('')+'</div>'+
    (d.ask==='over'?prompt('余额只有 '+h.gold+' 金币','若中标将重拍，你之后都无法竞拍。','Overbid','仍出 '+d.amount+' 金币'):
      buttons('Bid','确认出价 · '+d.amount+' 金币'))+'</section>';
}
function sortSeats(s,d){
  const seats=[...s.players].sort((a,b)=>a.seat-b.seat);
  const order=d.order, numLeft=seats.length-order.length;
  const slots=seats.map((_,i)=>order[i]?chip(order[i]):'<i aria-hidden="true">'+(i+1)+'</i>').join('');
  const again=s.star.lastOrder?.length?key('OrderBy','last',icon('history')+'沿用上次'):'';
  const quick=seats.length>1?'<div class="swp-quick">'+again+key('OrderBy','fill','按座号补齐'+
    (order.length&&numLeft?' '+numLeft+' 人':''),'swp-key',order.length&&numLeft?'':'disabled')+'</div>':'';
  return '<section class="box swp-sort">'+message(icon('list')+'按顺序点选，再点取消')+
    '<div class="swp-seats">'+seats.map(p=>{
      const rank=order.indexOf(p.seat)+1;
      return key('Seat',p.seat,chip(p.seat)+'<bdi>'+esc(p.name)+'</bdi><span>'+(rank?'第 '+rank+' 位':p.id===s.me?'我':'待选')+'</span>','swp-key',pressed(!!rank));
    }).join('')+'</div><div class="swp-presets">'+key('OrderBy','seat','按座号')+key('OrderBy','reverse',icon('sort')+'倒序')+key('OrderBy','clear',icon('back')+'重选')+'</div>'+quick+
    '<div class="swp-line" aria-live="polite">'+(order.length?slots:'请先选第一位')+'</div>'+
    buttons('Order',numLeft?'还有 '+numLeft+' 位待选':'确认'+tasks[s.star.next]+'顺序',!numLeft)+'</section>';
}
function tool(d,id,count,disabled=false){
  const title=ITEMS[id].name.replace('地雷','雷');
  return key('Tool',id,glyph(id)+title+' ×'+count,'swp-key',pressed(d.mode===id)+(disabled?' disabled':''));
}
function toolRow(markup){
  return markup?'<div class="swp-tools">'+markup+'</div>':'';
}
function clearTool(d){
  Object.assign(d,{mode:'',cell:null,origin:null,ask:'',precise:false,col:null});
}
function mineCells(kind,cell,board){
  return (kind==='matrix'?square(cell):[cell]).filter(i=>!board[i]);
}
function options(g,d){
  const {board,stage,path,carPath,self:h}=g;
  if(h.pending!=null)return [];
  if(stage==='mine'){
    if(d.mode==='chase'&&d.origin!=null)return board.flatMap((n,i)=>n?[i]:[]);
    return board.flatMap((_,i)=>mineCells(d.mode,i,board).length?[i]:[]);
  }
  if(d.mode==='robot')return board.map((_,i)=>i);
  if(d.mode==='lens')return neighbors(path.at(-1));
  if(g.carLeft)return carOptions(board,carPath);
  const route=path;
  return route.length?neighbors(route.at(-1)).filter(i=>!board[i]&&!route.includes(i)):board.flatMap((n,i)=>n?[]:[i]);
}

// A full board fits even on a narrow phone. Offer the same cells as larger
// column/row keys, and show direction shortcuts once a route has started.
function coordinateKeys(d,cells){
  const keys=(axis,chosen,title,valid,text)=>'<b>'+title+'</b><div>'+Array.from({length:12},(_,i)=>
    key(axis,i,text(i),'swp-key',pressed(i===chosen)+(valid(i)?'':' disabled'))).join('')+'</div>';
  return '<div class="swp-coords">'+keys('Col',d.col,'先选列',x=>cells.some(i=>i%12===x),x=>String.fromCharCode(65+x))+
    keys('Row',null,'再选行',y=>d.col!=null&&cells.includes(12*y+d.col),y=>y+1)+'</div>';
}
function cellNote(g,i){
  const note=g.self.notebook?.cells?.[i];
  if(!note)return '';
  const label=Object.hasOwn(markTypes,note.mark)?markTypes[note.mark].label+(note.mark==='safe'?'（个人判断）':''):'';
  if(!label&&!note.text)return '';
  return '<p class="swp-note" role="status">'+icon('notes')+'<span><strong>'+coord(i)+' 笔记'+(label?' · '+label:'')+
    '</strong>'+(note.text?'　'+esc(note.text):'')+'</span></p>';
}
function stepRisk(g,d){
  const i=d.cell;
  if(i==null||d.precise||(d.mode&&d.mode!=='car'))return '';
  if(g.self.mines.some(m=>m.cells.includes(i)))return 'own';
  if(g.scan?.cell===i&&g.scan.count>0)return 'scan';
  return g.self.notebook?.cells?.[i]?.mark==='danger'?'danger':'';
}
function aim(s,d,hint,focus,selected,markers={}){
  const g=s.star, h=g.self, cells=options(g,d);
  const from=g.carLeft?g.carPath.at(-1):g.path.at(-1);
  const nearby=g.stage==='claim'&&from!=null&&h.pending==null&&cells.every(i=>neighbors(from).includes(i));
  const arrows={'-12':'↑','-1':'←',1:'→',12:'↓'};
  const target=focus??d.origin;
  const detail=!d.precise&&mineDetail(g,target);
  const memo=!d.precise&&target!=null?btn('starNotes','','swp-pencil','notes',
    'data-id="'+target+'" aria-label="给 '+coord(target)+' 记一笔" title="给 '+coord(target)+' 记一笔"'):'';
  const shortcut=nearby?'<div class="swp-directions">'+cells.map(i=>key('Cell',i,arrows[i-from]+' '+coord(i),'swp-key',pressed(focus===i))).join('')+'</div>':'';
  return '<div class="swp-aim"><div><strong>'+icon(g.stage==='mine'?'lock':'map')+hint+'</strong><div class="swp-aim-tools">'+memo+
    (nearby||!cells.length?'':key('Precise','',d.precise?'返回地图':'按坐标选','swp-text'))+'</div></div>'+
    (d.precise?coordinateKeys(d,cells):starBoard(s,{selectable:cells,selected,markers,radar:h.radar,own:true,focus}))+shortcut+
    (detail?'<p class="sb-mine-info" role="status">'+esc(detail)+'</p>':'')+
    (!d.precise?cellNote(g,target):'')+'</div>';
}
const itemHelp=id=>btn('starItem','图解','swp-help','book','data-id="'+id+'" aria-label="'+ITEMS[id].name+'图解"');
function mineStock(g,d){
  const h=g.self;
  const stock=specials.map(id=>[id,h.bag[id]-d.specials.filter(p=>p.kind===id).length,id==='chase'&&!g.board.some(Boolean)]);
  if(!h.radar)stock.push(['radar',h.bag.radar,false]);
  return stock.filter(([,count])=>count>0);
}
// Use only the player's projected inventory. The reminder never tests a hidden cell.
function unused(g,d){
  const h=g.self;
  if(g.stage==='mine')return mineStock(g,d).filter(([,,blocked])=>!blocked).map(([id])=>id);
  if(g.stage!=='claim'||g.path.length||g.carLeft||h.pending!=null)return [];
  return [h.carsLeft>0&&'car',h.bag.robot&&'robot'].filter(Boolean);
}
function unusedText(s,d){
  const names=unused(s.star,d).map(id=>ITEMS[id].name).join('、');
  return names?names+'。'+(s.round===4?'现在跳过，本局就不能再用。':'本轮不用可留到下轮。'):'';
}
function reminder(s,d,risk){
  const mine=s.star.stage==='mine';
  const title=s.round===4?'最后一次使用机会':'还有道具可用';
  const extra=unusedText(s,d);
  const label=mine?'确认埋雷 · '+coord(d.normal):'占领 '+coord(d.cell);
  return '<div class="swp-prompt swp-unused" role="group" aria-label="道具提醒">'+
    (risk?risk+'<p>'+title+' · '+extra+'</p>':message(title,extra))+
    buttons(risk?'Risk':'Continue',risk?'仍要占领':label,true,'UseTools','返回使用')+'</div>';
}
function mining(s,d){
  const g=s.star,h=g.self,mode=d.mode;
  const extra=!!mode, chase=mode==='chase';
  const focus=extra?d.cell:d.normal;
  const markers={};
  const mark=(i,kind)=>{markers[i]=(markers[i]||'')+mineName(kind)[0]};
  if(d.normal!=null)mark(d.normal,'normal');
  for(const p of d.specials)mineCells(p.kind,p.cell,g.board).forEach(i=>mark(i,p.kind));
  if(d.origin!=null)mark(d.origin,'chase');
  const chosen=focus==null?[]:chase?[focus]:mineCells(mode,focus,g.board);
  const ready=!d.precise&&focus!=null&&(!chase||d.origin!=null);
  let hint=extra?ITEMS[mode].name+' · 选空格':'普通雷 · 选一个空格';
  if(mode==='matrix')hint='矩阵雷 · 选 2×2 左上角';
  if(chase)hint=d.origin==null?'追击雷 · 先选埋雷空格':coord(d.origin)+' → 再选已占目标';
  const stock=mineStock(g,d);
  const tools=stock.map(([id,count,blocked])=>tool(d,id,count,blocked)).join('');
  const mineTip=stock.some(([,,blocked])=>blocked)?'没有已占领地，暂不能用追击雷。':'';
  const staged=d.specials.map((p,i)=>key('Remove',i,ITEMS[p.kind].name.slice(0,2)+' '+coord(p.cell)+(p.target!=null?' → '+coord(p.target):'')+icon('close'),'swp-key','aria-label="移除'+ITEMS[p.kind].name+' '+coord(p.cell)+'"')).join('');
  const label=extra?'添加'+ITEMS[mode].name.slice(0,2)+'雷'+(ready?' · '+coord(focus):''):
    ready?'确认埋雷 · '+coord(focus)+(d.specials.length?' 等 '+(1+d.specials.length)+' 枚':''):'请选择普通雷位置';
  return (h.radar?'<p class="swp-private">'+icon('lock')+' 雷达已开启 · 蓝色数字为当前总雷数</p>':'')+
    toolRow(tools)+aim(s,d,hint,focus,chosen,markers)+toolRow(staged)+
    (d.ask==='radar'?prompt('使用探测雷达？'+itemHelp('radar'),'消耗 1 台，查看全图雷数，结束埋雷后关闭。','Radar','确认探测'):
    d.ask==='unused'?reminder(s,d):buttons(extra?'Add':'Mine',label,ready,extra?'Cancel':'','取消'))+
    (extra||mineTip?'<p class="swp-tip">'+(extra?itemHelp(mode)+esc(itemTip(mode)):mineTip)+'</p>':'');
}
function claiming(s,d){
  const g=s.star,h=g.self;
  if(h.pending!=null){
    return aim(s,d,coord(h.pending)+' 触雷',h.pending,[h.pending])+
      (d.ask==='explode'?prompt('确认引爆？','本轮已占的 '+g.path.length+' 格将全部失去，占领立即结束。','Explode','确认引爆'):
        '<div class="swp-prompt">'+message('可以使用排雷手 ×'+h.bag.defuse+itemHelp('defuse'),'此格只有普通雷。用 1 名排雷手即可占领，放弃将失去本轮新占的 '+g.path.length+' 格。')+buttons('Defuse','使用排雷手',true,'Decline','放弃')+'</div>');
  }
  const driving=g.carLeft>0, before=!g.path.length&&!driving, mode=driving?'car':d.mode;
  const tools=(before&&h.carsLeft?tool(d,'car',h.carsLeft):'')+(before&&h.bag.robot?tool(d,'robot',h.bag.robot):'')+
    (h.canLens&&h.bag.lens?tool(d,'lens',h.bag.lens):'');
  const i=d.cell, ready=!d.precise&&i!=null;
  let selected=ready?[i]:[], hint=g.path.length?'从 '+coord(g.path.at(-1))+' 走下一格':'选任意空格开始占领',label='占领',toggle='';
  if(mode==='robot'){
    const row=d.axis==='row';
    toggle=toolRow(key('Axis','row','扫整行','swp-key',pressed(row))+key('Axis','col','扫整列','swp-key',pressed(!row)));
    hint='点一格选择要清扫的'+(row?'行':'列');
    if(ready)selected=g.board.flatMap((_,j)=>(row?Math.floor(j/12)===Math.floor(i/12):j%12===i%12)?[j]:[]);
    label=ready?'清扫'+(row?'第 '+(Math.floor(i/12)+1)+' 行':String.fromCharCode(65+i%12)+' 列'):'清扫普通雷';
  }else if(mode==='lens'){
    hint='透视仪 · 选相邻一格';label='公开雷数';
  }else if(mode==='car'){
    const blocked=driving&&!neighbors(g.carPath.at(-1)).some(i=>!g.board[i]&&!g.carPath.includes(i));
    hint=blocked?'前方无路，另选空格 · 剩 '+g.carLeft+' 步':driving?'冲锋车 · 还需走 '+g.carLeft+' 步':'冲锋车 · 选起点，须走 '+Math.min(h.ap,g.board.filter(v=>!v).length)+' 步';label=driving?'行驶至':'派车至';
  }
  if(ready&&mode!=='robot')label+=' '+coord(i);
  const warning=stepRisk(g,d);
  if(warning)label+=warning==='danger'?' · 疑似有雷':' · 有雷';
  const scan=g.scan?'<p class="swp-scan">'+coord(g.scan.cell)+' 公开透视 · '+g.scan.count+' 枚地雷</p>':'';
  const note=mode?esc(itemTip(mode)):g.board.filter(v=>!v).length===1?'占领最后一个空格将立即结算。':s.round===4?'最后一轮，结束后剩余行动点作废。':'';
  let actions;
  if(d.ask==='end'){
    const unusedNow=d.reminded?'':unusedText(s,d);
    actions=prompt('结束本轮占领？','本轮已占 '+g.path.length+' 格，剩余 '+h.ap+' 点'+(s.round===4?'将作废。':'留到下一轮。')+
      (unusedNow?'还可用'+unusedNow:''),'End','确认结束');
  }
  else if(d.ask==='unused')actions=reminder(s,d);
  else if(d.ask==='risk'){
    const car=mode==='car';
    const reason=warning==='own'?'这里有你埋的地雷。':warning==='scan'?'公开透视显示这里有 '+g.scan.count+' 枚地雷。':
      '疑似有雷，'+(g.scan?.cell===i?'本次公开透视显示 0 枚。':'这是个人判断。');
    const consequence=car?'引爆后会损失这辆冲锋车。':(h.bag.defuse?'只有普通雷时可用排雷手。':'')+'引爆后将结束占领'+(g.path.length?'，并失去本轮新占的 '+g.path.length+' 格。':'。');
    actions=d.offerTools?reminder(s,d,message(coord(i)+' · '+reason,consequence)):
      prompt(coord(i)+' · '+reason,consequence,'Risk',car?(driving?'继续行驶':'仍派冲锋车'):'仍要占领');
  }else actions=buttons('Step',label,ready,driving?'':mode?'Cancel':'Stop',mode?'取消':'结束占领');
  const lens=h.canLens&&!mode&&!d.ask?'<p class="swp-equipment">可先用透视仪，公开相邻一格的雷数。</p>':'';
  const defuse=before&&h.bag.defuse&&!mode&&!d.ask?'<p class="swp-equipment">'+itemHelp('defuse')+'排雷手仅对纯普通雷有效，混合雷会直接引爆。</p>':'';
  return scan+toolRow(tools)+lens+toggle+aim(s,d,hint,i,selected)+actions+
    (note?'<p class="swp-tip">'+(mode?itemHelp(mode):'')+note+'</p>':'')+defuse;
}
function shop(s,d){
  const h=s.star.self,id=d.item,item=ITEMS[id];
  const sold=item&&h.stock[id]===0;
  const cost=item&&item.price>h.gold;
  const caution=id==='spore'&&s.round===3?'下一轮是末轮，孢子只能当普通雷用，无法扩散。':
    id==='lens'&&h.bag.lens?'你已有透视仪。再买一台也不能在同一步多查一次。':'';
  return '<section class="box swp-shop"><div class="swp-title"><strong>限购 1 件</strong><small>下轮可用</small></div>'+
    '<div class="swp-shelf">'+Object.entries(ITEMS).map(([k,it])=>{
      const stock=h.stock[k];
      return key('Item',k,glyph(k)+'<strong>'+it.name+'</strong><span>'+it.price+' 金币<small>'+(stock?'余 '+stock+' 件':'已售罄')+'</small></span>',
        'swp-key'+(specials.includes(k)?' mine':'')+(!stock?' sold':''),pressed(k===id));
    }).join('')+'</div>'+
    (item?'<div class="sl-preview"><div><strong>'+item.name+' · '+itemWhen(id)+'</strong>'+(h.bag[id]?'<small>已有 '+h.bag[id]+' 件</small>':'')+'</div>'+
      btn('starItem','看图解','sl-more','book','data-id="'+id+'" aria-haspopup="dialog"')+
      '<p>'+esc(itemTip(id))+'</p>'+(caution?'<p class="swp-risk">'+caution+'</p>':'')+'</div>':'')+
    (d.ask==='skip'?prompt('这轮不买道具？','离开后，本轮不能再次进入商店。','Skip','确认离开'):
      buttons('Buy',!item?'请选择道具':sold?'已售罄':cost?'还差 '+(item.price-h.gold)+' 金币':'购买 · '+item.price+' 金币',item&&!sold&&!cost,'Pass','不购买'))+'</section>';
}
function waiting(s,clock){
  const g=s.star;
  if(g.stage==='free')return message(icon('clock')+(clock?.next??'等待主持人开始竞拍'),
    '本轮获得 '+(s.starRules??defaultStarRules).actionPoints+' 行动点和 1 枚普通雷。');
  if(g.stage==='discuss')return message(icon('people')+'埋雷完成，'+(clock?.next??'等待主持人结束讨论'));
  if(g.stage==='order')return message(named(s,g.controller)+' 正在安排'+tasks[g.next]+'顺序','本轮控制权成交价为 '+g.winnerBid+' 金币。');
  return message(named(s,g.current)+' 正在'+tasks[g.stage]+(g.stage==='claim'&&g.path.length?' · 已占 '+g.path.length+' 格':''));
}
export function starBag(s){
  const g=s.star,h=g.self,own=g.stats.find(a=>a.seat===mySeat(s));
  const stats=[['coin','金币',h.gold],['bolt','行动点',h.ap],['flag','领地',own.land],['cluster','最大连片',own.largest]];
  const summary='<div class="swp-stats">'+stats.map(([id,label,value])=>'<span>'+glyph(id)+'<span>'+label+'</span><b>'+value+'</b></span>').join('')+'</div>';
  const items=Object.keys(ITEMS).filter(k=>h.bag[k]);
  if(!items.length)return summary+'<p class="swp-empty">暂无道具</p>';
  return summary+'<section class="sl-bag"><div>'+icon('lock')+'我的道具<small>点道具看图解</small></div>'+
    items.map(k=>btn('starItem',glyph(k)+'<strong>'+ITEMS[k].name+' ×'+h.bag[k]+'</strong><small>'+itemWhen(k)+'</small>'+icon('next'),
      'sl-held','','data-id="'+k+'" aria-haspopup="dialog"')).join('')+'</section>';
}
function mapLegend(g,memo=false){
  const kinds=new Set(g.self.mines.map(m=>m.kind));
  const names=['normal',...specials].filter(k=>kinds.has(k)).map(k=>mineName(k).slice(0,2));
  const mines=names.map(name=>'<b data-mine="'+name[0]+'">'+name+'</b>').join(' ');
  const items=[memo&&'点格记笔记',mines&&'我的雷 '+mines,g.blast.length&&'✸ 最近爆炸'].filter(Boolean);
  return items.length?'<small class="swp-legend">'+items.join(' · ')+'</small>':'';
}
function preview(s,d){
  const g=s.star, memo=!!g.self.notebook;
  // Keep the map directly accessible while waiting. Only fold it on compact
  // screens during a non-map task, and keep it mounted for notes and updates.
  const canFold=g.stage==='bid'?g.self.bid==null&&g.eligible.includes(mySeat(s)):g.current===mySeat(s);
  const folded=canFold&&!d.showMap;
  const count=g.board.filter(Boolean).length;
  const summary='<span>'+icon('map')+(folded?'查看星图':'收起星图')+'</span><small>已占 '+count+' / 144</small>'+icon(folded?'down':'up');
  const opener=canFold?key('Map','',summary,'swp-toggle','aria-expanded="'+!folded+'" aria-controls="swp-map"'):'';
  return '<div class="swp-field">'+opener+'<div id="swp-map"><div class="swp-caption">'+icon('map')+'星图<small>已占 '+count+' / 144</small></div>'+
    starBoard(s,{own:true,memo})+mapLegend(g,memo)+'</div></div>';
}
export function starPhone(s){
  const g=s.star,d=choices(s),active=g.current===mySeat(s);
  const clock=starClock(s);
  const interactive=active&&(g.stage==='mine'||g.stage==='claim');
  let html;
  if(g.stage==='bid')html=bid(s,d);
  else if(!active)html=waiting(s,clock);
  else if(g.stage==='order')html=sortSeats(s,d);
  else if(g.stage==='mine')html=mining(s,d);
  else if(g.stage==='claim')html=claiming(s,d);
  else html=shop(s,d);
  const view=interactive?mapLegend(g):preview(s,d);
  const recent=g.log.at(-1),blast=recent?.includes('触雷');
  return '<main class="phone has-dock swp" data-phase="starwar" data-stage="'+g.stage+'">'+status(s,clock)+
    (blast?'<p role="status" class="swp-risk">'+esc(recent)+'</p>':'')+html+view+'</main>';
}
function selectCell(s,d,i){
  if(!options(s.star,d).includes(i))return;
  d.precise=false;
  d.ask='';
  if(s.star.stage==='mine'&&!d.mode)d.normal=i;
  else if(d.mode==='chase'&&d.origin==null)d.origin=i;
  else d.cell=i;
}
// On short phones, reveal the confirmation after a complete selection. The
// scroll padding leaves room for both persistent bars.
function reveal(target){
  if(target&&typeof document!=='undefined')document.querySelector('.swp .swp-'+target)?.scrollIntoView({block:'nearest'});
}
const confirmations={swOverbid:'over',swRisk:'risk',swEnd:'end',swExplode:'explode',swRadar:'radar',swSkip:'skip',swContinue:'unused'};
export async function phoneAction(s,{act,id},send,notify){
  const g=s.star, h=g.self, d=choices(s), n=Number(id);
  if(confirmations[act]&&confirmations[act]!==d.ask)return;
  if(act==='swMap'){
    d.showMap=!d.showMap;
    await send();
    return reveal(d.showMap?'field':'toggle');
  }
  if(g.stage==='bid'){
    if(h.bid!=null||!g.eligible.includes(mySeat(s)))return;
    if(act==='swDigit'){
      d.ask='';
      if(id==='清空')d.amount=0;
      else if(id==='退格')d.amount=Math.floor(d.amount/10);
      else if(d.amount>=1000)return notify('最多输入 4 位数');
      else if(/^\d$/.test(id))d.amount=10*d.amount+n;
    }else if(act==='swBid'){
      if(d.amount>h.gold)d.ask='over';
      else return send('bid',{amount:d.amount});
    }else if(act==='swOverbid')return send('bid',{amount:d.amount});
    else d.ask='';
    await send();
    return reveal(d.ask&&'prompt');
  }
  if(g.current!==mySeat(s))return;
  if(act==='swUseTools'){
    if(d.ask!=='unused'&&!(d.ask==='risk'&&d.offerTools))return;
    d.ask='';
    await send();
    return reveal('tools');
  }
  // A repeated tap on the original action must not accept its replacement.
  if(d.ask&&(act==='swStep'||act==='swMine'))return;
  if(act==='swContinue')act=g.stage==='mine'?'swMine':'swStep';
  switch(act){
    case 'swSeat':
      d.order=d.order.includes(n)?d.order.filter(x=>x!==n):[...d.order,n];break;
    case 'swOrderBy':{
      const sorted=s.players.map(p=>p.seat).sort((a,b)=>a-b);
      if(id==='clear')d.order=[];
      if(id==='seat')d.order=sorted;
      if(id==='last'&&g.lastOrder?.length)d.order=[...g.lastOrder];
      if(id==='fill')d.order.push(...sorted.filter(x=>!d.order.includes(x)));
      if(id==='reverse')d.order=(d.order.length===sorted.length?d.order:sorted).reverse();
      break;
    }
    case 'swOrder':return send('order',{order:d.order});
    case 'swPrecise':d.precise=!d.precise;d.col=null;d.ask='';break;
    case 'swCol':d.col=n;d.ask='';break;
    case 'swRow':if(d.col!=null)selectCell(s,d,n*12+d.col);break;
    case 'swCell':selectCell(s,d,n);break;
    case 'swTool':{
      const cancel=d.mode===id;
      if(g.stage==='claim'&&!g.path.length&&!d.mode)d.opening=d.precise?null:d.cell;
      clearTool(d);
      if(id==='radar')d.ask='radar';
      else if(!cancel)d.mode=id;
      else if(g.stage==='claim')d.cell=d.opening;
      break;
    }
    case 'swRadar':d.ask='';return send('radar');
    case 'swAdd':
      if(d.cell==null)return;
      d.specials.push(d.mode==='chase'?{kind:d.mode,cell:d.origin,target:d.cell}:{kind:d.mode,cell:d.cell});
      clearTool(d);break;
    case 'swRemove':d.ask='';d.specials.splice(n,1);break;
    case 'swMine':
      if(g.stage!=='mine'||d.precise||d.mode||d.normal==null)return;
      if(!d.reminded&&unused(g,d).length){d.reminded=true;d.ask='unused';break}
      return send('mine',{cell:d.normal,specials:d.specials});
    case 'swAxis':d.axis=id;break;
    case 'swStep':case 'swRisk':{
      if(d.precise||d.cell==null||!options(g,d).includes(d.cell))return;
      const warning=stepRisk(g,d);
      if(act==='swStep'){
        d.offerTools=!d.mode&&!d.reminded&&unused(g,d).length>0;
        if(d.offerTools)d.reminded=true;
        if(warning){d.ask='risk';d.warning=warning;break}
        if(d.offerTools){d.ask='unused';break}
      }
      if(d.mode==='robot')return send('robot',{axis:d.axis,line:d.axis==='row'?Math.floor(d.cell/12):d.cell%12});
      await send(g.carLeft?'car':d.mode||'claim',{cell:d.cell});
      return reveal('prompt');
    }
    case 'swStop':d.ask='end';break;
    case 'swEnd':return send('end');
    case 'swDecline':d.ask='explode';break;
    case 'swDefuse':case 'swExplode':return send('defuse',{use:act==='swDefuse'});
    case 'swItem':d.item=id;d.ask='';break;
    case 'swBuy':return send('buy',{item:d.item});
    case 'swPass':d.ask='skip';break;
    case 'swSkip':return send('buy',{item:''});
    case 'swCancel':
      if(d.ask)d.ask='';
      else{
        clearTool(d);
        if(g.stage==='claim')d.cell=d.opening;
      }
      break;
    default:return;
  }
  const ordered=g.stage==='order'&&d.order.length===s.players.length;
  const picked=['swCell','swRow','swAdd'].includes(act)&&(d.cell!=null||!d.mode&&d.normal!=null);
  const target=d.ask?'prompt':d.precise?'coords':(ordered||picked||act==='swItem')?'buttons':null;
  await send();
  reveal(target);
}
