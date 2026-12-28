import {$,esc,icon,num} from './shared.js';
import {openJourney,closeJourney} from './journey.js';
import {topics,tasks,tasksFor,pages,pageFor,neighbor,classHTML} from './tutorial-class.js';
import {demoBoard,phoneFirst,hostPrompts} from './tutorial-board.js';
import {demoPhone,initPhone,practiceAction,nextAction,commitPhone} from './tutorial-phone.js';
import {readManual,chapters} from './handbook.js';
import {atlas} from './atlas.js';
import {indexRooms,showItemRule} from './room-info.js';
import {byFloor} from './routes.mjs';

// The host never opens a real room here. Rules, examples and phone tasks
// all share one route, player, keyboard controls and pointer.
const control=key=>$('[data-tour="'+key+'"]');
let page,done,draft,touched,playing=false,timer,book,simulating=false;
const lesson=()=>page.step;
const pointer=$('#tour-pointer');
const roundExample={};
const examples=new Map();
function centerTopic(){
  for(const nav of document.querySelectorAll('.how-topics,.how-cases')){
    const active=nav.querySelector('[aria-current],[aria-pressed=true]');
    if(active&&nav.scrollWidth>nav.clientWidth)nav.scrollLeft=active.offsetLeft-(nav.clientWidth-active.offsetWidth)/2;
  }
}
function teach(next,auto=true,reset=false){
  if(!next)return;
  clearTimeout(timer);
  playing=false;
  pointer.classList.remove('visible','tap');
  const chain=$('#chain')?.checked||false;
  const focus=$('#classroom').contains(document.activeElement)?document.activeElement:null;
  page=next;
  const s=page.step;
  const retained=!reset&&!s&&examples.get(page);
  touched=!!retained;
  if(s){
    done={pc:!s.pc&&!phoneFirst.has(s.id),phone:false};
    draft=initPhone(s.id);
  }else{
    draft=retained||page.activity.init(roundExample);
    if(page.key==='action'&&reset){
      delete roundExample.back;
      delete roundExample.vote;
      examples.delete(pageFor('round/resolve'));
    }
    examples.set(page,draft);
  }
  const root=$('#tour');
  root.dataset.lesson=s?s.id:page.chapter.id;
  root.dataset.case=page.key;
  root.classList.toggle('hands-on',!!s);
  $('#classroom').innerHTML=classHTML(page,s?null:page.activity.view(draft),chain);
  if(s){paintBoard();paintPhone()}
  document.title=page.label+' · 禁闭逃杀';
  history.replaceState(null,'',location.pathname+location.search+(page===pages[0]?'':'#'+page.hash));
  if(focus){
    const key=focus.closest('.how-topics')?'.how-topics [aria-current]':
      focus.closest('.how-cases')?'.how-cases [aria-pressed=true]':
      focus.classList.contains('primary')?'.how-controls .primary':'[data-tour="'+focus.dataset.tour+'"]';
    $(key)?.focus({preventScroll:true});
  }
  centerTopic();
  window.scrollTo(0,0);
  play(auto&&(!retained||chain));
}
function advance(next){
  if(!next)return;
  if(next===pages[0]&&page===pages.at(-1)){
    examples.clear();
    delete roundExample.back;
    delete roundExample.vote;
  }
  teach(next);
}
function openLocation(){
  teach(pageFor(location.hash.slice(1))||pages[0]);
}
function handleExample(key){
  takeOver();
  const box=$('.how-example'),hadFocus=box.contains(document.activeElement);
  page.activity.act(draft,key);
  if(page.hash==='round/action'){
    Object.assign(roundExample,{back:draft.back,vote:draft.vote});
    examples.delete(pageFor('round/resolve'));
  }
  const {html,why}=page.activity.view(draft);
  box.innerHTML=html;
  $('.how-why span').textContent=why;
  if(hadFocus&&!simulating)box.querySelector('[data-example="'+CSS.escape(key)+'"]')?.focus({preventScroll:true});
  touched=true;
  guide();
  // On small phones keep the result in view without scrolling past the control just used.
  if(matchMedia('(max-width:900px)').matches){
    const result=$('.how-why').getBoundingClientRect();
    const lower=innerHeight-$('.how-controls').offsetHeight-8;
    const current=box.querySelector('[data-example="'+CSS.escape(key)+'"]');
    const top=(current||box).getBoundingClientRect().top;
    const dy=Math.min(result.bottom-lower,top-12);
    if(dy>1)window.scrollBy({top:dy,behavior:'instant'});
  }
}
function paintBoard(){
  const s=lesson();
  $('.tutorial-pc').innerHTML=demoBoard(s,done.pc,done.phone,draft);
}
function paintPhone(){
  const s=lesson();
  const seat=s.id==='lobby'?(draft.joined?'01 '+esc(draft.nickname):'扫码加入'):s.id==='gift'&&!draft.exchanged?'02 可可':['shadow','death','revive'].includes(s.id)?'03 北辰':'01 青空';
  const box=$('.tutorial-phone');
  const scroll=box.querySelector('.tour-sim')?.scrollTop||0;
  const focus=box.contains(document.activeElement)?document.activeElement.dataset.practice:null;
  box.innerHTML='<div class="tour-mobile-top">'+icon('phone')+'手机端<strong>'+seat+'</strong></div>'+
    '<div class="tour-sim"'+(done.phone?' data-demo-result="phone"':'')+'>'+
    demoPhone(s.id,done.phone,done.pc,draft)+'</div><div class="tour-mobile-base" aria-hidden="true"></div>';
  const pane=box.querySelector('.tour-sim');
  pane.scrollTop=done.phone?pane.scrollHeight:scroll;
  if(focus&&!simulating)box.querySelector('[data-practice="'+CSS.escape(focus)+'"]')?.focus({preventScroll:true});
}
function modal(id,title,body){
  const d=$(id);
  d.innerHTML='<div class="dialog-head"><h2>'+esc(title)+'</h2>'+
    '<button class="square" data-tour="close" aria-label="关闭">'+icon('close')+'</button></div>'+
    '<div class="dialog-body">'+body+'</div>';
  if(!d.open)d.showModal();
  d.scrollTop=0;
  return d;
}
function menu(admin=false){
  const entry=p=>'<button data-page="'+p.hash+'"'+(p===page?' aria-current="step"':'')+'>'+esc(p.label)+'</button>';
  const host=tasks.filter(t=>t.section<0);
  const body=admin?'<section><div>'+host.map(entry).join('')+'</div></section>':
    topics.map((t,i)=>'<section><h3>'+num(i+1)+' '+t.label+'</h3><div>'+
    pages.filter(p=>p.chapter===t).map(entry).join('')+'</div>'+
    '<div class="toc-extras">'+tasksFor(t).map(entry).join('')+'</div></section>').join('');
  const d=modal('#toc',admin?'房主工具':'讲解目录',body);
  d.classList.toggle('host-tools',admin);
  d.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'});
}
let loading;
async function loadRules(){
  if(book)return;
  if(!loading)loading=(async()=>{
    const response=await fetch('/manual.txt');
    if(!response.ok)throw Error();
    const content=readManual(await response.text());
    if(!content.length)throw Error();
    indexRooms(content);
    book=content;
  })().finally(()=>{loading=null});
  return loading;
}
async function map(level=''){
  try{await loadRules()}catch{/* The route graph is usable without item descriptions. */}
  const d=modal('#building','九层地图',atlas({flags:[]},level));
  if(level){
    const head=d.querySelector('.dialog-head h2');
    head.textContent=level+' · 楼层房间';
    head.insertAdjacentHTML('afterend','<button data-tour="map">返回全图</button>');
    d.querySelector('.am-info').innerHTML='<div class="am-related">'+byFloor[level].map(id=>'<button data-am-ref="'+id+'">'+id+'</button>').join('')+'</div>';
  }
}
function showRules(mode){
  if(!book)return;
  const panel=$('#rules'),query=$('#find-rule').value.trim();
  if(mode)panel.dataset.mode=mode;
  const related=panel.dataset.mode==='related'&&!query;
  const keys=(page.step||page.chapter).chapters;
  const subset=book.map(ch=>({...ch,sections:keys.includes(ch.key)?ch.sections:ch.sections.filter(sec=>keys.includes(sec.key))})).filter(ch=>ch.sections.length);
  const recovery=related&&page.step?.id==='recovery'?'<p>本机重扫可直接回座。换设备时用六位回座码，或把新手机显示的四位核验码当面交给房主。房主可在「本机存档」重新打开房间。</p>':'';
  panel.querySelector('.rule-content').innerHTML=recovery+(related?
    chapters(subset).replaceAll('<details class="rule"','<details open class="rule"'):chapters(book,'',query));
  for(const btn of panel.querySelectorAll('[data-book]'))btn.setAttribute('aria-pressed',btn.dataset.book===(related?'related':'all'));
  panel.scrollTop=0;
}
async function rules(mode){
  const d=modal('#rules','规则手册','<div class="rule-bar"><button class="rule-back" data-book="related">本节原文</button>'+
    '<input type="search" id="find-rule" maxlength="70" autocomplete="off" aria-label="搜索完整手册" placeholder="搜索职业、道具、房号">'+
    '<button class="rule-back" data-book="all">全部章节</button></div><div class="rule-content">正在打开手册…</div>');
  d.dataset.mode=mode;
  $('#find-rule').oninput=()=>showRules();
  try{
    await loadRules();
    d.querySelector('[data-book="all"]').textContent='全部 '+book.length+' 章';
    showRules();
  }catch{
    d.querySelector('.rule-content').innerHTML='<button class="secondary" data-tour="rules">手册未加载，点此重试</button>';
  }
}
const fieldKey=k=>k==='combat'||k==='code'||k==='nickname';
const fieldValue=k=>k==='nickname'?'青空':k==='combat'?'5':'6132';
function cue(){
  if(!page.step){
    const next=page.activity.next(draft);
    return next?{side:'example',key:next[0],text:next[1]}:null;
  }
  const {id,pc}=lesson();
  if(done.pc&&done.phone)return null;
  if(!done.pc&&(done.phone||!phoneFirst.has(id))){
    if(id==='recovery'&&draft.code!=='6132')return {side:'pc',key:'code',text:'输入手机显示的四位核验码'};
    return {side:'pc',key:'submit',text:draft.prompt?hostPrompts[id][2]:pc};
  }
  const [key,text]=nextAction(id,draft);
  return {side:'phone',key,text};
}
const target=c=>c.side==='example'?$('[data-example="'+CSS.escape(c.key)+'"]'):
  c.key==='submit'?$('[data-demo="'+c.side+'"]'):$('[data-practice="'+CSS.escape(c.key)+'"]');
function guide(){
  const c=cue();
  document.querySelectorAll('.tour-hot').forEach(el=>el.classList.remove('tour-hot'));
  if(c&&(playing||page.step))target(c)?.classList.add('tour-hot');
  const label=$('.tour-tip');
  if(label){
    const side=c?.side==='pc'?'电脑':'手机';
    label.innerHTML=c?'<b>'+icon(c.side==='pc'?'screen':'phone')+side+'</b><span>'+esc(c.text)+'</span>':
      icon('skill')+'<span>'+esc(lesson().tip)+'</span>';
  }
  const playButton=control('auto');
  playButton.innerHTML=icon(playing?'pause':'play')+(playing?'暂停':!c?'重演':touched?'继续':'演示');
  playButton.setAttribute('aria-pressed',String(playing));
  playButton.title=c?c.text:'从头演示当前例子';
}
function play(on){
  clearTimeout(timer);
  playing=on;
  if(!on)pointer.classList.remove('visible','tap');
  guide();
  if(on)schedule();
}
function frame(el){
  const pane=el.closest('.tour-sim');
  if(pane){
    const rect=el.getBoundingClientRect(),limit=pane.getBoundingClientRect();
    if(rect.bottom>limit.bottom-4)pane.scrollTop+=rect.bottom-limit.bottom+10;
    if(rect.top<limit.top+4)pane.scrollTop+=rect.top-limit.top-10;
  }
  const m=matchMedia('(max-width:900px)').matches;
  const bottom=innerHeight-(m?$('.how-controls').offsetHeight+12:5);
  const panel=el.closest('.tutorial-phone,.tutorial-pc,.how-example');
  const box=panel.getBoundingClientRect();
  if(m&&panel.classList.contains('how-example'))box.height=$('.how-why').getBoundingClientRect().bottom-box.top;
  const r=m&&box.height<bottom-20?box:el.getBoundingClientRect();
  if(r.top<6||r.bottom>bottom)window.scrollBy({top:r.top-(bottom-r.height)/2,behavior:'instant'});
}
function point(el){
  const r=el.getBoundingClientRect();
  const x=r.left+r.width*(r.width>120 ? .76 : .56);
  pointer.style.left=Math.min(innerWidth-32,x)+'px';
  pointer.style.top=(r.top+r.height*.55)+'px';
  pointer.classList.add('visible');
}
function autoType(el,key,i=1){
  if(!playing||!el.isConnected)return;
  const text=fieldValue(key);
  el.value=text.slice(0,i);
  simulating=true;
  try{el.dispatchEvent(new Event('input',{bubbles:true}))}finally{simulating=false}
  if(i<text.length)timer=setTimeout(()=>autoType(el,key,i+1),275);
  else schedule();
}
function schedule(){
  clearTimeout(timer);
  if(!playing||document.hidden)return;
  const c=cue();
  if(!c){
    pointer.classList.remove('visible','tap');
    const next=neighbor(page,1);
    if(!$('#chain').checked||next===pages[0]||page.section<0)return play(false);
    timer=setTimeout(()=>teach(next,true,true),page.step?3700:6100);
    return;
  }
  timer=setTimeout(()=>{
    const el=target(c);
    if(!el||el.disabled||document.hidden||$('dialog[open]'))return play(false);
    frame(el);
    point(el);
    timer=setTimeout(()=>{
      if(!el.isConnected||el.disabled)return play(false);
      pointer.classList.add('tap');
      timer=setTimeout(()=>{
        pointer.classList.remove('tap');
        if(c.side!=='example'&&fieldKey(c.key))return autoType(el,c.key);
        simulating=true;
        try{el.click()}finally{simulating=false}
        if(playing)schedule();
      },245);
    },780);
  },page.step?(touched?500:850):(touched?1600:2200));
}
function takeOver(){
  if(playing&&!simulating)play(false);
}
// A learner can start directly on the phone. In that case show the room as
// already opened, without making them go back to a host-only setup step.
function startOnPhone(){
  if(!done.pc&&!phoneFirst.has(lesson().id)){
    done.pc=true;
    paintBoard();
  }
}
function refresh(which){
  touched=true;
  if(which||lesson().id==='lobby')paintBoard();
  if(which!=='pc'||done.phone)paintPhone();
  guide();
  if(!playing&&which){
    const c=cue();
    if(c&&matchMedia('(max-width:900px)').matches)frame(target(c));
  }
}
// A self-contained teaching example. The final screen uses the very same
// controls for its own committed rounds, never this sample.
function practiceJourney(){
  const build=(power,speed,load)=>({power,speed,load});
  const first=build(3,4,3),second=build(2,5,3),third=build(2,4,4),fourth=build(3,3,4);
  const example=(seat,route,hp,startGenes,endGenes,bag,...actions)=>({
    seat,route,actions,hp,shadow:hp===0,startGenes,endGenes,inventory:bag.map(item=>({item,qty:1}))
  });
  openJourney({phase:'ended',guided:true,round:2,
    players:['青空','可可','北辰','松子'].map((name,i)=>({seat:i+1,name})),
    journeys:[
      {round:1,gas:['B6'],turns:[
        example(2,['B103','B102','101'],10,second,second,['水'],'抽取水','向 B6 投 1 票'),
        example(3,['B303','B302','B301'],10,third,third,['药片'],'抽取药片','向 B3 投 1 票'),
        example(1,['103','B106','B107'],10,first,first,['手枪','刀'],'抽取手枪、刀','向 B6 投 1 票'),
        example(4,['B402','B401','B304'],10,fourth,first,[],'重新分配基因','向 B6 投 1 票')
      ]},
      {round:2,gas:['B6','B3'],turns:[
        example(1,['B107','B106','B105','B205','B204'],10,first,first,['手枪','刀'],'餐厅免交水粮','向 B3 投 1 票'),
        example(4,['B304','B303','B302'],6,first,first,[],'参与战斗','向 B3 投 1 票','未交水粮'),
        example(3,['B301','B302'],5,third,third,['药片'],'参与战斗','向 B1 投 1 票','未交水粮'),
        example(2,['101','B102','B103','B104','102','201'],8,second,build(3,6,4),[],'经过激光室','三项基因各 +1','向 B3 投 1 票','上交水')
      ]}
    ]});
}
function navigate(key,b){
  if(key==='auto'){
    if(playing)return play(false);
    if(!cue())return teach(page,true,true);
    return play(true);
  }
  play(false);
  switch(key){
    case 'prev':return teach(neighbor(page,-1));
    case 'next':return advance(neighbor(page,1));
    case 'try':return teach(page,false,true);
    case 'journey':return practiceJourney();
    case 'menu':return menu();
    case 'tools':return menu(true);
    case 'map':return map();
    case 'rules':case 'related':return rules(key);
    case 'close':return b.closest('dialog').close();
    case 'full':{
      const action=document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
      return action.catch(()=>{control('full').textContent='全屏不可用'});
    }
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b){
    if(e.target.matches('dialog')&&e.target.id!=='journey'){
      const r=e.target.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();
    }
    return;
  }
  if(b.disabled)return;
  if(b.dataset.page){
    if($('#toc').open)$('#toc').close();
    const next=pageFor(b.dataset.page);
    return b.matches('.how-controls .primary')?advance(next):teach(next);
  }
  if(b.dataset.example&&!page.step)return handleExample(b.dataset.example);
  if(b.dataset.tour)return navigate(b.dataset.tour,b);
  if(b.dataset.book){$('#find-rule').value='';return showRules(b.dataset.book)}
  if(b.dataset.act==='itemRule')return showItemRule(b.dataset.id);
  if(b.dataset.act==='map')return navigate('map');
  if(b.dataset.act==='floor'&&byFloor[b.dataset.id])return map(b.dataset.id);
  if(!page.step)return;
  const id=lesson().id;
  if(b.hasAttribute('data-dismiss-prompt')){
    takeOver();
    draft.prompt=false;
    refresh('pc');
    return;
  }
  if(b.dataset.practice){
    if(done.phone)return;
    takeOver();
    startOnPhone();
    practiceAction(id,draft,b.dataset.practice);
    refresh();
    return;
  }
  const which=b.dataset.demo;
  if(!['phone','pc'].includes(which)||done[which])return;
  takeOver();
  if(which==='pc'&&hostPrompts[id]&&!draft.prompt){
    draft.prompt=true;
    refresh('pc');
    return;
  }
  if(which==='phone'){
    startOnPhone();
    if(!commitPhone(id,draft))return;
  }
  if(which==='phone'&&!lesson().pc)done.pc=true;
  done[which]=true;
  refresh(which);
});
document.addEventListener('pointerdown',e=>{
  if(e.target.closest('.how-stage'))takeOver();
});
document.addEventListener('focusin',e=>{
  if(e.target.closest('[data-practice],[data-demo],[data-example]'))takeOver();
});
document.addEventListener('input',e=>{
  const el=e.target;
  if(el.id==='chain'){
    if(!el.checked&&!cue())return play(false);
    if(el.checked&&!playing){
      if(!cue())return teach(neighbor(page,1),true,true);
      play(true);
    }
    return;
  }
  takeOver();
  const key=el.dataset.practice;
  if(!page.step||!fieldKey(key))return;
  touched=true;
  practiceAction(lesson().id,draft,key,el.value);
  if(key==='nickname'){
    startOnPhone();
    $('[data-practice="join"]').disabled=!draft.nickname.trim();
    guide();
    return;
  }
  const code=key==='code';
  const value=code?draft.code:draft.entries[draft.seat];
  if(value!==el.value)el.value=value;
  if(code){
    $('[data-code-error]').textContent=value.length===4&&value!=='6132'?'核验码不符，请核对手机':'';
    $('[data-demo="pc"]').disabled=value!=='6132';
  }else{
    $('[data-estimate]').textContent=value||'—';
    $('[data-demo="phone"]').disabled=!value;
  }
  guide();
});
window.addEventListener('resize',()=>{
  centerTopic();
  if(!playing)return;
  const c=cue();
  if(c&&pointer.classList.contains('visible')){
    const el=target(c);
    frame(el);
    point(el);
  }
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    clearTimeout(timer);
    pointer.classList.remove('visible','tap');
  }else if(playing)schedule();
});
document.addEventListener('fullscreenchange',()=>{control('full').textContent=document.fullscreenElement?'退出全屏':'全屏'});
document.addEventListener('keydown',e=>{
  if($('dialog[open]')||e.altKey||e.ctrlKey||e.metaKey||e.target.closest('input,select,textarea'))return;
  const key=e.key==='ArrowRight'?'next':e.key==='ArrowLeft'?'prev':e.key===' '&&!e.target.closest('button,a')?'auto':'';
  if(!key)return;
  e.preventDefault();
  navigate(key);
});
window.addEventListener('hashchange',()=>{
  closeJourney();
  document.querySelectorAll('dialog[open]').forEach(d=>d.close());
  openLocation();
});
if(!document.fullscreenEnabled)control('full').hidden=true;
openLocation();
loadRules().catch(()=>{});
