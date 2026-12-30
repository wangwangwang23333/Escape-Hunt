import {stageNames as forestStages} from './forest-rules.js';
import {starStage} from './star-rules.js';
import {getGame,STARWAR,SPORTS,FOREST} from './games.js';
import {sportStages} from './sport-rules.js';
import {forecastsLeft} from './role-limits.js';
import {btn,icon,num,esc,stages,done,seat,publicJobs,publicJobTag,seatJob,hpTone} from './shared.js';
import {jobButton,jobTarget} from './skill-card.js';
import {floor,name} from './routes.mjs';
import {avatar,isShadow,statusBadges} from './avatars.js';
import {offerCaption} from './trade.js';

export function phoneTabs(s){
  const common=[
    ['home',s.phase==='lobby'?'座位':s.phase==='ended'?'排名':'行动','act'],
    ...(s.plaza?[['plaza','广场','people']]:[])
  ];
  if(s.map==='twins')return [...common,...(s.twins?[['twinMap','地图','map'],['twinLog','记录','list']]:[]),['twinGuide','规则','book']];
  if(s.gameId===FOREST)return [...common,...(s.forest?[['forestNotes','笔记','notes'],['forestLog','战报','list']]:[]),['forestGuide','规则','book']];
  if(s.gameId===STARWAR)return [...common,...(s.star?.self?.notebook?[['starNotes','笔记','notes']]:[]),...(s.star?[['starLog','战况','list','查看全桌公开战况和控制权成交价，也可切换到我的记录']]:[]),['starGuide','规则','book']];
  if(s.gameId===SPORTS)return [...common,...(s.sport?[['sportLog','赛况','list']]:[]),['sportGuide','规则','book']];
  if(getGame(s.gameId).lobbyOnly)return common;
  return [...common,
    ['map','地图','map'],
    s.sheet?['skill','技能','skill']:['guide','手册','book'],
    ['public','公示','notice'],['private','笔记','notes']
  ];
}
export function dock(s,active='home') {
  const actions=phoneTabs(s);
  if(actions.length===1)return '';
  return '<nav class="phone-dock" aria-label="玩家导航">'+actions.map(([act,title,svg,label])=>
    btn(active==='home'?act:'tab','<span>'+title+'</span>','dock-key',svg,'data-tab="'+act+'" '+(label?'aria-label="'+esc(label)+'" ':'')+(act===active?'aria-current="page"':''))).join('')+'</nav>';
}
export function shortcuts(kind) {
  const links=[['map','map','地图','map'],['public','public','公示','notice'],['personal','private','笔记','notes']];
  return '<div class="panel-tools">'+links.filter(([k])=>k!==kind).map(([,act,title,svg])=>
    btn(act,'','tool-key',svg,'title="'+title+'" aria-label="'+title+'"')).join('')+'</div>';
}
export const prepOnly=s=>s.phase==='talk'&&s.skipDiscussion&&!s.initiative?.pending&&!s.checks?.openingPending;
export function stage(s) {
  if(s.twins){
    const v=s.twins;
    if(v.stage==='move'){
      if(!v.current)return '等待结算';
      if(v.current===v.self&&v.plan)return !v.me.shadow&&globalThis.Twins.voteOptions(v).length?'毒气投票':'确认行动';
      return v.current===v.self?'选择目的地':num(v.seats.find(p=>p.id===v.current).seat)+' 号行动中';
    }
    return {build:'选择出生房',deal:'抽取顺位',talk:stages.talk,report:'本轮公示',ended:'终局回放'}[v.stage];
  }
  if(s.forest)return s.forest.result?'捕食结果':forestStages[s.forest.stage];
  if(s.sport)return sportStages[s.sport.stage];
  if(s.star)return starStage(s.star);
  if(s.initiative?.pending)return '抽取顺位';
  if(s.checks?.openingPending)return '出生准备';
  if(prepOnly(s))return '行动准备';
  if(s.phase==='talk'&&s.round===1&&s.guided&&!s.checks?.opening)return '首轮准备';
  if(s.swapPending)return '等待确认';
  if(s.phase==='turn'&&done(s))return '行动完成';
  return stages[s.phase];
}
export function needsSwapReply(s){
  const gift=s?.sheet?.gift;
  return s?.phase==='turn'&&!!gift?.choices?.length;
}
export function playerTimer(s) {
  if(s.guided&&s.phase==='turn'&&done(s)&&!s.swapPending){
    const next=s.autoAdvance&&s.remaining!==null?'已暂停':'等待结算';
    return '<div class="phone-phase"><div><b>第 '+s.round+' 轮</b><strong>'+next+'</strong></div></div>';
  }
  if(prepOnly(s))return '<div class="phone-phase"><div><b>第 '+s.round+' 轮</b><strong role="status">行动准备</strong></div>'+
    (s.remaining!=null?'<span>已暂停</span>':'')+'</div>';
  const acting=s.phase==='turn'&&!done(s);
  const mine=acting&&s.current===s.players.find(p=>p.id===s.me)?.seat;
  const title=needsSwapReply(s)?'选择交换道具':s.sheet?.swapUse?'使用新道具':acting?(mine?'轮到你行动':num(s.current)+' 号行动中'):
    s.checks?.openingPending?(s.sheet?.ready?'等待出生战斗':'开局准备'):stage(s);
  return '<div class="phone-phase"><div>'+(s.checks?.openingPending?'':'<b>第 '+s.round+' 轮</b>')+'<strong role="status">'+title+'</strong>'+
    (acting&&!mine?statusBadges(s,s.current):'')+
    '<div class="timing" data-hint role="status"></div></div><div class="countdown" data-time>--:--</div></div>';
}
function roster(s,annotate) {
  const inLobby=s.phase==='lobby', showRank=!inLobby&&!s.checks?.openingPending&&!s.initiative?.pending;
  const order=inLobby?s.players.map(p=>p.seat):s.order;
  const shadows=!inLobby&&s.guided!==false?s.checks?.shadows||[]:[];
  const portraits=annotate||shadows.length>0;
  const draw=s.initiative?.pending, c=s.checks;
  const title=showRank?'行动顺序':draw?'抽顺位':'玩家';
  const guide=annotate?'<small>'+icon('edit')+'点昵称记笔记</small>':'';
  const head='<div class="pi-heading"><strong>'+title+'</strong>'+guide+'</div>';
  return head+'<div class="public-list">'+order.map((n,i)=>{
    const p=seat(s,n);
    const shadow=shadows.includes(n);
    const live=s.phase==='turn'&&n===s.current&&!s.finished.includes(n);
    const rank=draw&&s.initiative.revealed.find(card=>card.seat===n)?.rank;
    const mine=annotate&&s.me===p.id;
    let status='';
    if(draw)status=rank?'第 '+rank+' 位':p.bot?'补抽':'待抽';
    else if(inLobby)status=p.ready?'就绪':'待准备';
    else if(s.phase==='talk'&&s.guided&&!c.ready.includes(n))status='准备中';
    else if(s.discussion&&!p.bot)status=s.discussion.confirmed.includes(n)?'已结束':'讨论中';
    else if(s.phase==='turn')status=live?'行动中':s.finished.includes(n)?'完成':order[order.indexOf(s.current)+1]===n?'下一位':'';
    else if(s.phase==='items'&&!shadow)status=!c.items.required.includes(n)?'免确认':c.items.confirmed.includes(n)?'已确认':'待确认';
    else if(s.phase==='rations'&&!shadow)status=!c.rations.required.includes(n)?'免交':c.rations.confirmed.includes(n)?'已提交':'待交水粮';
    else if(s.phase==='dice'&&c.dice.seat===n)status=c.dice.result?'已投骰':'待投骰';
    const name='<strong>'+num(n)+' 号 '+esc(p.name)+(mine?' <small>我</small>':'')+'</strong>';
    const nick=annotate?btn('noteSeat',name,'pi-note','','data-id="'+n+'" aria-label="给 '+num(n)+' 号 '+esc(p.name)+' 记笔记"'):name;
    const tone=s.guided?' data-hp-tone="'+hpTone(p.score)+'"':'';
    const score=inLobby?'':shadow?'<b class="sh-label">暗影</b>':'<b class="pi-score"'+tone+'>'+esc(p.score)+(s.guided?' 血':'')+'</b>';
    return '<div data-id="'+n+'" class="public-row'+(live?' is-active':'')+(mine?' pi-me':'')+'">'+
      (showRank?'<b class="pi-rank" aria-label="第 '+(i+1)+' 位">'+(i+1)+'</b>':'')+
      (portraits?avatar(n,shadow,p.avatar):'')+'<span class="pi-name">'+nick+
      publicJobTag(s,p,annotate?jobButton:null)+statusBadges(s,n)+'</span>'+
      (status?'<em>'+status+'</em>':'')+score+'</div>';
  }).join('')+'</div>';
}
// Only fields present on the spectator projection are used in this view.
export function publicNow(s) {
  const player=!!s.me&&s.me!=='host'&&s.me!=='screen'&&s.players.some(p=>p.id===s.me);
  const c=s.checks, l=s.phase==='lobby', gas=c?.hazards||[], text=s.phase==='ended'?s.history.at(-1)?.notice:s.notice;
  const news=c?.news||[], draw=s.initiative?.pending, opening=c?.openingPending;
  const tags=[s.guided&&gas.length?'<span class="pi-gas">毒气 <b>'+esc(gas.join(' · '))+'</b></span>':'',
    s.flags.length?'<span>标记 <b>'+esc(s.flags.join(' · '))+'</b></span>':''].join('');
  const check=['items','rations'].includes(s.phase)&&c?.[s.phase];
  const progress=l?s.players.length+' / '+(s.capacity??getGame(s.gameId).defaultCapacity)+' 已入座':draw?s.initiative.revealed.length+' / '+s.players.length+' 已抽':
    s.swapPending?'':s.phase==='turn'?s.finished.length+' / '+s.players.length+' 完成':opening?c.ready.length+' / '+s.players.length+' 就绪':
    s.discussion?s.discussion.confirmed.length+' / '+s.discussion.total+' 已结束':
    check?check.confirmed.length+' / '+check.required.length+' 已确认':'';
  return '<div class="public-now"><div class="row pi-top"><h3>'+(s.round&&!opening?'第 '+s.round+' 轮 · ':'')+stage(s)+'</h3>'+
    (progress?'<small>'+progress+'</small>':'')+'</div>'+
    (s.phase==='dice'?'<p class="callout">第 '+c.dice.index+' 瓶果汁 · '+num(c.dice.seat)+' 号'+(c.dice.result?'投出 '+c.dice.result+' 点':'等待投骰')+'</p>':'')+
    (text?'<section class="dispatch">'+icon('notice')+'<p aria-label="房主公示">'+esc(text)+'</p></section>':'')+
    (news.length?'<div class="pi-news" aria-label="本轮消息">'+news.map(v=>'<p>'+esc(v)+'</p>').join('')+'</div>':'')+
    (tags?'<div class="public-tags">'+tags+'</div>':'')+publicJobs(s,player?jobButton:null)+roster(s,player)+'</div>';
}
// Keep a single visible control for each field. The select remains the form value.
export function touchFields(panel,picker,s) {
  for(const el of panel.querySelectorAll('form[data-sheet] select')){
    const title=el.parentElement.firstChild.textContent.trim(),form=el.form;
    const options=[...el.options],target=el.name==='to',room=el.name==='room';
    const intent=['skill','effect'].includes(form.id)||
      form.id==='rocket'&&!s.sheet.plan.rocket||form.id==='offer'&&(target||options.length>1)||form.id==='juice'&&target&&options.length>1;
    const field=el.parentElement;
    const alternative=room&&options.find(o=>['votes','plus','cancel'].includes(o.value));
    const roomPrompt=alternative?.value==='votes'?'加票或选房解毒':
      alternative?.value==='plus'?'增强毒气或选房减伤':'选择房间';
    field.classList.add('field-native');
    const picked=el.name==='item'&&form.id==='skill'&&options.some(o=>o.defaultSelected);
    if(intent&&!picked||!options.length){
      const promptText={room:roomPrompt,to:'选择玩家',item:form.id==='offer'?'选择交易内容':'选择道具'}[el.name]||'请选择';
      const prompt=new Option(options.length?promptText:'暂无可选目标','',true,true);
      prompt.disabled=true;
      el.prepend(prompt);el.selectedIndex=0;
    }
    el.setAttribute('aria-label',title);
    let grid,find;
    if(target&&(options.length>1||options.length&&intent)&&['skill','juice','offer'].includes(form.id)){
      grid=document.createElement('div');grid.className='seat-picks';
      grid.setAttribute('role','group');grid.setAttribute('aria-label',title);
      grid.innerHTML=options.map(o=>{
        const n=+o.value,p=seat(s,n);
        const job=seatJob(s,p),name=esc(s.sheet.seat===n?'我':p?.name||'');
        const label=job?'<b>'+num(n)+' '+name+'</b>':'<b>'+num(n)+' 号</b><small>'+name+'</small>';
        return jobTarget(s,p,'<button type="button" data-target-seat="'+n+'" aria-label="'+esc(o.textContent+(job?' · '+job:''))+'">'+
          avatar(n,isShadow(s,n),p?.avatar)+'<span>'+label+'</span></button>');
      }).join('');
      grid.onclick=e=>{
        const b=e.target.closest('[data-target-seat]');
        if(!b)return;
        el.value=b.dataset.targetSeat;el.dispatchEvent(new Event('change',{bubbles:true}));
      };
      field.after(grid);
      field.classList.add('with-seats');
    }
    if(room&&options.length>5&&picker?.showModal){
      find=document.createElement('button');
      find.type='button';find.className='select-key';find.dataset.findRoom='';
      find.setAttribute('aria-haspopup','dialog');
      find.onclick=()=>choose(picker,el,title);
      field.after(find);
    }
    if(find||grid){el.hidden=true;el.required=false;}
    else el.classList.add('select-key');
    const sync=()=>{
      if(find){
        const text=el.value?el.selectedOptions[0].textContent:roomPrompt;
        find.innerHTML='<span>'+esc(text)+'</span>'+icon('down');
        find.setAttribute('aria-label',title+' '+text);
      }
      if(grid)for(const b of grid.querySelectorAll('[data-target-seat]'))b.setAttribute('aria-pressed',String(b.dataset.targetSeat===el.value));
      field.classList.toggle('is-blank',!el.value);
    };
    sync();el.addEventListener('change',sync);
  }
  for(const form of panel.querySelectorAll('form[data-sheet]')){
    const submit=form.querySelector('button.primary');
    if(form.id==='pick'||form.id==='donate'){
      const selected=()=>{
        const item=form.querySelector('[name=item]:checked')?.value;
        submit.disabled=!item;
        if(form.id==='donate')submit.textContent=item?'确认交出 · '+item:'确认交出';
        else submit.textContent=item?'取走'+item:'取走道具';
      };
      form.addEventListener('change',selected);selected();
      continue;
    }
    const fields=[...form.querySelectorAll('select')],multi=[...form.querySelectorAll('[name=targets]')];
    if(!submit||(!multi.length&&!fields.length))continue;
    const caption=submit.textContent,max=multi.length?forecastsLeft(s.sheet):0;
    const refresh=()=>{
      const selected=multi.filter(b=>b.checked);
      for(const box of multi)box.disabled=!box.checked&&selected.length>=max;
      submit.disabled=fields.some(el=>!el.value)||!!multi.length&&(!selected.length||selected.length>max);
      if(!['skill','rocket','effect','offer'].includes(form.id))return;
      const label=fields.map(el=>{
        if(!el.value)return '';
        if(el.name==='to')return num(el.value)+' 号';
        if(el.name==='room')return ({votes:'加票',plus:'毒气 +2',cancel:'取消袭击'})[el.value]||el.value;
        return el.value;
      }).filter(Boolean);
      if(multi.length&&selected.length)label.push(selected.length<=3?selected.map(el=>num(el.value)).join('、')+' 号':selected.length+' 人');
      const to=form.elements.namedItem('to')?.value,item=form.elements.namedItem('item')?.value;
      if(form.id==='offer')submit.textContent=offerCaption(to,item);
      else if(to&&item&&form.id==='skill')submit.textContent=caption+' · 给 '+num(to)+' 号'+item;
      else if(form.id==='rocket'&&fields[0].value==='cancel')submit.textContent='取消袭击';
      else submit.textContent=label.length?caption+' · '+label.join(' → '):caption;
    };
    form.addEventListener('change',refresh);refresh();
  }
  const juice=panel.querySelector('#juice');
  if(juice){
    const refresh=()=>{
      const inputs=[...juice.querySelectorAll('[name=faces]')];
      const n=inputs.filter(i=>i.checked).length;
      const skill=juice.elements.method.value==='skill';
      juice.querySelector('.juice-subset').hidden=!skill;
      for(const i of inputs)i.disabled=!skill||(n>=3&&!i.checked);
      juice.querySelector('.juice-count').textContent='已选 '+n+' / 3';
      juice.querySelector('.primary').disabled=(skill&&n!==3)||!juice.elements.to.value;
    };
    juice.addEventListener('change',refresh);refresh();
  }
}
function choose(picker,el,title){
  const options=[...el.options].filter(o=>o.value),many=options.length>5;
  const levels=[...new Set(options.map(o=>floor(o.value)).filter(Boolean))];
  const normalize=t=>t.normalize('NFKC').toUpperCase().replaceAll(/\s|号/g,'');
  const room=el.name==='room';
  picker.innerHTML='<div class="pick-top"><div class="row"><h2 id="pick-title">'+esc(title)+'</h2><span class="panel-time" data-panel-time></span>'+
    '<button type="button" class="text" data-cancel>取消</button></div>'+
    (many?'<input type="search" enterkeyhint="search" placeholder="'+(room?'搜房号或房名':'搜索选项')+'" aria-label="搜索选项">':'')+
    (levels.length>1?'<div class="pick-levels" data-no-swipe>'+['全部',...levels].map(l=>'<button type="button" data-pick-floor="'+l+'" aria-pressed="'+(l==='全部')+'">'+l+'</button>').join('')+'</div>':'')+
    '</div><div class="pick-list'+(many&&room?' room-pick':'')+'">'+
    options.map((o,i)=>'<button type="button" data-pick="'+i+'" aria-pressed="'+o.selected+'" '+
      (!floor(o.value)?'class="pick-special" ':'')+(o.disabled?'disabled':'')+'><span>'+
      esc(o.textContent)+'</span>'+icon('check')+'</button>').join('')+'</div><p class="pick-empty" hidden>没有符合的选项</p>';
  const accept=i=>{
    if(el.isConnected&&options[i]&&!options[i].disabled){
      el.value=options[i].value;
      el.dispatchEvent(new Event('change',{bubbles:true}));
    }
    picker.close();
  };
  picker.onclick=e=>{
    const b=e.target.closest('button');
    if(!b)return;
    if(b.dataset.pickFloor){level=b.dataset.pickFloor;search.value='';search.blur();filter();}
    else if(b.hasAttribute('data-pick'))accept(Number(b.dataset.pick));
    else if(b.hasAttribute('data-cancel'))picker.close();
  };
  const search=picker.querySelector('input');
  let level='全部';
  const filter=()=>{
    const q=normalize(search.value);
    for(const b of picker.querySelectorAll('[data-pick-floor]'))b.setAttribute('aria-pressed',String(b.dataset.pickFloor===level));
    for(const b of picker.querySelectorAll('[data-pick]')){
      b.hidden=!normalize(b.textContent).includes(q)||level!=='全部'&&floor(options[b.dataset.pick].value)!==level;
    }
    picker.querySelector('.pick-empty').hidden=!!picker.querySelector('[data-pick]:not([hidden])');
    picker.scrollTop=0;
  };
  if(search){
    search.oninput=()=>{level='全部';filter()};
    search.onkeydown=e=>{
      if(e.key!=='Enter'||e.isComposing)return;
      e.preventDefault();
      const choices=picker.querySelectorAll('[data-pick]:not([hidden]):enabled');
      if(normalize(search.value)&&choices.length===1)accept(Number(choices[0].dataset.pick));
      else search.blur();
    };
  }
  picker.querySelector('[data-panel-time]').textContent=document.querySelector('#modal [data-panel-time]')?.textContent||'';
  picker.querySelector('[data-cancel]').autofocus=true;
  picker.showModal();picker.scrollTop=0;
  picker.querySelector('[data-pick][aria-pressed=true]')?.scrollIntoView({block:'nearest'});
}

let lane=0;
export function cheerOn(){return localStorage.floorCheers!=='off'}
export function showCheers(){
  const toggle=document.querySelector('[data-act=toggleCheers]');
  if(toggle)toggle.setAttribute('aria-pressed',String(cheerOn()));
  if(!cheerOn())document.querySelector('#cheers').replaceChildren();
}
export function fly(data){
  if(!cheerOn())return;
  const rail=document.querySelector('#cheers'), msg=document.createElement('div');
  if(rail.children.length>=10)rail.firstElementChild.remove();
  msg.style.setProperty('--lane',String((lane++)%5));
  msg.innerHTML=icon('like')+'<b>'+num(data.seat)+' 号 · '+esc(data.name)+'</b> 赞了！';
  rail.append(msg);
  msg.onanimationend=()=>msg.remove();
  setTimeout(()=>msg.remove(),6800);
}

// Leave the system back gesture, text selection, native fields, and zoomed
// two-axis maps alone. The same swipe sequence works on the dock or a page.
export function wireSwipe(navigate) {
  let start, blockedUntil=0, wheelAt=0, aggregate=0;
  function available(el) {
    if(!document.querySelector('#root .phone-dock')||document.querySelector('#touch-picker[open]'))return false;
    const dialog=el.closest('dialog');
    if(dialog&&!dialog.dataset.hub)return false;
    if(el.closest('textarea,input,select,[contenteditable=true],[data-no-swipe]'))return false;
    const scroller=el.closest('.am-scroll');
    if(scroller&&scroller.scrollWidth>scroller.clientWidth+2)return false;
    for(let p=el;p&&p!==document.body;p=p.parentElement){
      if(p.clientWidth&&p.scrollWidth>p.clientWidth+3&&/(auto|scroll)/.test(getComputedStyle(p).overflowX))return false;
    }
    return true;
  }
  function begin(el,x,y) {
    start=null;
    if(x<18||x>innerWidth-18||!available(el))return;
    start={x,y,t:performance.now()};
  }
  function finish(e,x,y) {
    const saved=start;start=null;if(!saved)return;
    const dx=x-saved.x,dy=y-saved.y;
    if(performance.now()-saved.t>900||Math.abs(dx)<Math.min(82,innerWidth*.155)||Math.abs(dx)<1.65*Math.abs(dy))return;
    if(!window.getSelection()?.isCollapsed)return;
    if(e.cancelable)e.preventDefault();
    blockedUntil=performance.now()+260;
    navigate(dx<0?1:-1);
  }
  document.addEventListener('touchstart',e=>{
    start=null;
    if(e.touches.length===1)begin(e.target,e.touches[0].clientX,e.touches[0].clientY);
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if(start&&(e.touches.length!==1||Math.abs(e.touches[0].clientY-start.y)>55))start=null;
  },{passive:true});
  document.addEventListener('touchcancel',()=>{start=null});
  document.addEventListener('touchend',e=>{
    if(!e.touches.length&&e.changedTouches.length)finish(e,e.changedTouches[0].clientX,e.changedTouches[0].clientY);
  },{passive:false});
  document.addEventListener('mousedown',e=>{if(e.button===0)begin(e.target,e.clientX,e.clientY)});
  document.addEventListener('mouseup',e=>{if(e.button===0)finish(e,e.clientX,e.clientY)});
  document.addEventListener('click',e=>{
    if(e.detail&&performance.now()<blockedUntil){e.preventDefault();e.stopImmediatePropagation()}
  },true);
  document.addEventListener('wheel',e=>{
    if(e.ctrlKey||Math.abs(e.deltaX)<=Math.abs(e.deltaY)*2||!available(e.target))return;
    if(e.cancelable)e.preventDefault();
    const now=performance.now();
    if(now-wheelAt>210)aggregate=0;
    wheelAt=now;
    if(aggregate===null)return;
    aggregate+=e.deltaX;
    if(Math.abs(aggregate)>64){navigate(aggregate>0?1:-1);aggregate=null}
  },{passive:false});
}
