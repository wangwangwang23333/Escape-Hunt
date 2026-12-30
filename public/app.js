import {twinPhone,refreshTwinPhone,twinAction,twinInput,twinSubmission,twinRoster} from './twin-ui.js';
import {twinDesk} from './twin-desk.js';
import {twinGuide} from './twin-guide.js';
import {roomText as twinRoomText} from './twin-rooms.js';
import {forestPhoneAction,concealForest} from './forest-phone.js';
import {forestGuide,forestStage,forestSkill,updatePair} from './forest-guide.js';
import {skillNames,forestAutoStage} from './forest-rules.js';
import {createForestAudio,forestAudioPanel} from './forest-audio.js';
import {createHuntMotion} from './forest-motion.js';
import {forestLog,bindForestLog,updateForestLog} from './forest-log.js';
import {clockState} from './match-clock.js';
import {starClockStatus} from './star-clock.js';
import {isStarDiscussion} from './star-rules.js';
import {createStarAudio,audioPanel} from './star-audio.js';
import {createReview,flashBoard} from './star-review.js';
import {starTask,botDelay,nextSpeed} from './star-auto.js';
import {createForestNotes} from './forest-notes.js';
import {createNotePanel} from './star-notes.js';
import {phoneAction,starBag} from './star-phone.js';
import {starGuide,starLog,skipWarning} from './star-desk.js';
import {itemGuide} from './star-item-guide.js';
import {getGame,ESCAPE_HUNT,STARWAR,SPORTS,FOREST} from './games.js';
import {readSportSettings,updateCircuit} from './sport-settings.js';
import {intermissionText,sportSetup,sportGuide,sportTrackGuide,bindSportGuide,sportLog,sportDetails,sportTile,sportPreview,botTask} from './sports.js';
import {createSportPlayback,animateSport,introduceRunners} from './sport-motion.js';
import {sportIntro} from './sport-intro.js';
import {createSportAudio,sportAudioPanel} from './sport-audio.js';
import {homePath,canCreate} from './game-entry.js';
import {restorePrefs,settings,bindSettings,readSettings,startOptions,startSummary} from './match-settings.js';
import {skills,skillReceipt} from './skill-card.js';
import {bindChoices} from './choice-menu.js';
import {endChoices,opportunity,skillCheck} from './player-turn.js';
import {paneMemory} from './pane-memory.js';
import {openJourney,syncJourney,closeJourney} from './journey.js';
import {createForm,screenForm,togglePassword} from './access.js';
import {turnAlert} from './turn-alert.js';
import {tradeResponse} from './trade.js';
import {createPlazaUI,plazaPanel} from './plaza.js';
import {myCard} from './initiative.js';
import {syncRecap} from './recap.js';
import {faceId,facePicker,joinFace} from './avatars.js';
import * as items from './items.js';
import {initNotebook,syncNotebook,restoreNotebook,focusPlayer,recordScan,noteStatus} from './notebook.js';
import {spawnChoice} from './atlas.js';
import {showItemRule,showRulePanel} from './room-info.js';
import {spawn} from './routes.mjs';
import * as ui from './handset.js';
import {reveal,initCards,pileLabel} from './cards.js';
import {initRitual,showRoll} from './ritual.js';
import * as play from './play.js';
import * as sound from './sound.js';
import {createEscapeAudio,escapeAudioPanel} from './escape-audio.js';
import {$,esc,num,time,stages,advanceText,locationFields,who,done,btn,icon,floors} from './shared.js';
import {guide,openingTips} from './handbook.js';
import * as view from './views.js';
import {recoveryUI} from './recovery.js';
let [path='',code='']=location.pathname.split('/').slice(1);
const host=path==='host', phone=path==='join', root=$('#root'), modal=$('#modal');
const pathKey=(device,id)=>'floor:'+device+':'+id;
let key=pathKey(path,code), api='/api/rooms/'+code;
let music;
const watching=path==='screen';
let chosen,recent; // Only the home page has a choice. Room URLs always follow the server.
let token=host||phone?localStorage.getItem(key)||'':watching&&code?sessionStorage.getItem(key)||'':'';
let guest=null,awaitingScreen=false;
let pendingMove;
let state,cfg,skew=0,busy=false,toastId,sequence=0,stream,retry,order,confirmPos;
let editVersion, noteTimer, noteQueue=Promise.resolve(), lastCommand=0;
const reference=$('#reference'),picker=$('#touch-picker'),jobInfo=$('#job-info');
const itemRule=$('#item-rule');
const drafts=paneMemory(modal);
const noteStorage={getItem:k=>sessionStorage.getItem(k),setItem:(k,v)=>sessionStorage.setItem(k,v),removeItem:k=>sessionStorage.removeItem(k)};
const forestNotes=phone&&createForestNotes({
  panel:reference,storage:noteStorage,
  save:async data=>(await request(api+'/action',data,token)).state.forest.self.notebook,
  refresh:async ()=>(await request(api,undefined,token)).forest?.self?.notebook,
  repaint:()=>{if(state?.forest)paint(state)}
});
const notes=phone&&createNotePanel({
  panel:reference,storage:noteStorage,
  save:async data=>(await request(api+'/action',data,token)).state.star.self.notebook,
  refresh:async ()=>(await request(api,undefined,token)).star?.self?.notebook,
  repaint:()=>{if(state?.star)paint(state)}
});
const topPanel=()=>reference.open?reference:modal;
const starUI={paused:false,speed:1};
const sportUI={paused:false,speed:1,chosen:[]};
let robotTimer,likeAfter=0,showFinalMap=location.hash==='#journey';
// Older builds only saved pre-game preferences in this host tab.
let tabPrefs;
if(host)try{tabPrefs=JSON.parse(sessionStorage.getItem(key+':settings'))}catch{}
const legacyPrefs=restorePrefs(tabPrefs);
let prefs=legacyPrefs,refreshSeats;
const now=()=>Date.now()+skew;
const invite=()=>cfg.base+'/join/'+code;
const me=()=>state?.players.find(p=>p.id===state.me);
function notify(text){
  const toast=$('#toast');toast.textContent=text;toast.className='show';
  clearTimeout(toastId);toastId=setTimeout(()=>toast.className='',3200);
}
const audioRole=phone?'player':host?'host':'screen';
const starSound=createStarAudio(audioRole,notify);
const sportSound=createSportAudio(audioRole,notify);
const escapeSound=createEscapeAudio(audioRole,notify,()=>music?.soften());
const forestSound=createForestAudio(audioRole,notify);
const huntMotion=createHuntMotion($('#forest-hit'),forestSound,now);
const playback=createReview({
  root,host,watching,clock:now,notify,sound:starSound,
  redraw:()=>{if(state?.star)paint(state)},
  send:data=>request(api+'/replay',data,token)
});
let plaza;
function dialog(title,body,kind='',hub=''){
  if(phone&&state?.star?.review&&kind!=='starAudio')playback.pause();
  const tools=phone&&state?.me&&['twinGuide','twinLog','twinMap','plaza','map','floor','public','personal','guide','book','history','starLog','starGuide','starNotes','sportLog','sportGuide','forestGuide','forestLog','forestNotes'].includes(kind);
  const el=tools?reference:modal;
  const hubs={twinGuide:'twinGuide',twinLog:'twinLog',twinMap:'twinMap',forestNotes:'forestNotes',forestLog:'forestLog',forestGuide:'forestGuide',sportLog:'sportLog',sportGuide:'sportGuide',starNotes:'starNotes',starLog:'starLog',starGuide:'starGuide',plaza:'plaza',map:'map',floor:'map',personal:'private',public:'public',guide:'guide',book:'guide'};
  const backToForm=tools&&modal.open&&!modal.dataset.hub;
  const active=phone&&state?.me&&!backToForm&&(hub||tools&&hubs[kind])||'';
  el.dataset.hub=active||'';
  const shortcuts=phone&&state?.me&&!active&&['sheet','map','floor','personal','public','guide','book','history','order','draw'].includes(kind);
  if(!tools)editVersion=state?.version;
  el.dataset.kind=kind;
  delete el.dataset.page;
  const timed=phone&&state?.me&&(active||['twinBuild','twinEnd','sheet','draw','order','confirm','starBag','forestSkill'].includes(kind)||kind==='records'&&state.phase!=='ended');
  const clock=timed?'<span class="panel-time" data-panel-time></span>':'';
  // Primary tabs already have a way out. A reference opened in a form must return to that form.
  const dismiss=body.includes('data-act="close"')||kind==='draw'&&body.includes('data-act="collect"');
  const exit=backToForm?btn('close','返回','text map-return','back'):active||dismiss?'':
    btn('close','','square','close','aria-label="关闭"');
  el.innerHTML='<div class="dialog-head"><h2 id="'+(tools?'reference':'dialog')+'-title" tabindex="-1"'+(phone?' autofocus':'')+'>'+esc(title)+'</h2>'+clock+
    (shortcuts?ui.shortcuts(kind):'')+exit+'</div><div class="dialog-body">'+body+'</div>';
  if(active)el.insertAdjacentHTML('beforeend',ui.dock(state,active));
  if(phone&&!tools){
    ui.touchFields(el,picker,state);
    if(matchMedia('(pointer:fine)').matches)bindChoices(el);
  }
  if(!el.open)el.showModal();
  if(kind==='sportGuide')bindSportGuide(el);
  if(kind==='forestLog')bindForestLog(el,()=>state);
  if(kind==='plaza')plaza.mount(el.querySelector('.pz'));
  el.scrollTop=0;
  if(tools||timed)tick();
}
// Players can be reading the handbook or writing a note when the host starts.
let pendingAdvice;
function showOpeningAdvice(){
  if(!pendingAdvice||document.hidden||reference.open||modal.open)return;
  const {job,me,code,tips}=pendingAdvice;
  pendingAdvice=null;
  if(state?.me===me&&state.code===code&&state.sheet?.job===job&&state.checks?.openingPending&&!state.sheet.ready)
    dialog(job+' · 职业技能',tips,'advice');
}
function closePrivate(){
  escapeSound.dispose();
  sportPlayback.cancel();sportSound.dispose();
  huntMotion.cancel();forestSound.dispose();
  playback.sync(null);starSound.dispose();
  pendingAdvice=null;
  if(phone){notes.reset();forestNotes.reset()}
  drafts.clear();
  clearTimeout(noteTimer);itemRule.close();jobInfo.close();picker.close();reference.close();modal.close();
}
function updateReference(s,old){
  if(!reference.open)return;
  if(reference.dataset.hub==='plaza'&&!s.plaza){reference.close();return}
  if(reference.dataset.hub&&(!!s.sheet!==!!old?.sheet||s.phase!==old?.phase||s.plaza!==old?.plaza)){
    const dock=reference.querySelector('.phone-dock');
    if(dock)dock.outerHTML=ui.dock(s,reference.dataset.hub);
  }
  const kind=reference.dataset.kind,body=reference.querySelector('.dialog-body');
  if(kind==='guide'&&(s.sheet?.job!==old?.sheet?.job||s.sheet?.shadow!==old?.sheet?.shadow)){
    const tab=Number(reference.querySelector('[data-act=guide].on')?.dataset.id||0);
    body.innerHTML=guide(tab,true,s);
  }
  if(kind==='starNotes')notes.draw(s);
  if(kind==='forestNotes')forestNotes.draw(s);
  if(kind==='starLog'){
    if(!s.star)return reference.close();
    body.innerHTML=starLog(s,!!body.querySelector('#sl-private:checked'));
  }
  if(kind==='public'){
    const open=[...body.querySelectorAll('details')].map(d=>d.open), offset=reference.scrollTop;
    body.innerHTML=view.publicInfo(s);
    body.querySelectorAll('details').forEach((d,i)=>{if(open[i]!==undefined)d.open=open[i]});
    reference.scrollTop=offset;
  }
  if(kind==='personal'){
    const f=$('#notes');
    if(!f)return;
    if(s.phase==='lobby'&&old?.phase!=='lobby'){
      clearTimeout(noteTimer);reference.close();forgetDraft(s);return;
    }
    if(!f.dataset.dirty&&s.private.notes!==old?.private?.notes){
      restoreNotebook(s.private.notes);
    }
    syncNotebook(s);
  }
  if(['map','floor'].includes(kind)&&s.sheet?.loot?.remaining!==old?.sheet?.loot?.remaining){
    const status=body.querySelector('.locate-me span');
    if(status)status.textContent=pileLabel(s)||'定位自己';
  }
  if(['map','floor'].includes(kind)&&(
    old?.sheet?.location!==s.sheet?.location||old?.sheet?.job!==s.sheet?.job||old?.sheet?.shadow!==s.sheet?.shadow||
    JSON.stringify(s.sheet?.loot?.lastStock)!==JSON.stringify(old?.sheet?.loot?.lastStock)||
    JSON.stringify([s.flags,s.checks?.hazards,s.sheet?.clearedGas])!==JSON.stringify([old?.flags,old?.checks?.hazards,old?.sheet?.clearedGas])
  ))dialog('九层剖面图',view.mapPage(s,phone),'map');
}
function confirm(title,msg,act,label,id=''){
  confirmPos=state&&locationFields(state);
  dialog(title,'<p>'+esc(msg)+'</p><div class="actions">'+btn('close','取消','secondary')+btn(act,label,'primary','','data-id="'+esc(id)+'"')+'</div>','confirm');
}
function erase(){
  plaza?.sync(null);
  closePrivate();forgetDraft(state);
  if(watching)sessionStorage.removeItem(key);
  else if(localStorage.getItem(key)===token)localStorage.removeItem(key);
  if(host&&localStorage.floorLast===code)localStorage.removeItem('floorLast');
  token='';
}
async function request(url,data,credential){
  const headers={};
  if(data)headers['Content-Type']='application/json';
  if(credential)headers.Authorization='Bearer '+credential;
  const controller=new AbortController(),t=setTimeout(()=>controller.abort(),url.endsWith('/local-https')?65000:12000);
  try{
    const r=await fetch(url,{headers,method:data?'POST':'GET',body:data&&JSON.stringify(data),signal:controller.signal});
    const result=await r.json();
    if(!r.ok)throw Object.assign(new Error(result.error||'操作未完成'),{status:r.status});
    return result;
  }catch(e){if(e.status)throw e;throw Error('连接失败，请检查网络后重试。')}
  finally{clearTimeout(t)}
}
function accept(room,result){
  if(!result.token||!result.state?.me)throw Error('未能恢复座位');
  localStorage.setItem(pathKey('join',room),result.token);
  localStorage.floorName=result.state.players.find(p=>p.id===result.state.me).name;
  location.replace('/join/'+room);
}
const expectedTypes=['twin','forest','sport','starBot','star','initiative','settings','addBot','fillBots','botAct','roll','start','demo','remove','order','advance','pause','resume','extend','publish','undo','redo','reset'];
async function perform(type,data={}){
  const used=token,before=state;
  if(type==='twin'){
    if(!state.twins)throw Error('当前对局已结束');
    data={expectedVersion:state.version,match:state.twins.match,step:state.twins.step,...data};
  }
  if(host&&type==='advance'&&state.guided&&!state.demo){
    data.showSteps=true;data.settlementMode='confirm';data.itemStage=true;data.initiative=true;data.waitForSettlement=true;
    if(data.force&&state.phase==='rations')data.fallbackRations='available';
  }
  if(document.body.classList.contains('offline'))throw Error('正在重连，请稍候。');
  const editing=modal.open&&!['starAudio','sportAudio','forestAudio','escapeAudio'].includes(modal.dataset.kind);
  const expected=expectedTypes.includes(type)&&host?{expectedVersion:editing?editVersion:state.version}:{};
  let r;
  try{r=await request(api+'/action',{type,...expected,...data},token)}
  catch(e){
    if(type==='twin')e.message=twinRoomText(e.message);
    if(e.status===409&&state?.twins)await connectSnapshot();
    if(!e.status){await connectSnapshot();throw Error('连接中断，请先确认刚才的操作是否生效。')}
    throw e;
  }
  if(!used||used!==token)return;
  if(type==='leave'){erase();location.replace('/join');return}
  if(modal.open&&!['starAudio','sportAudio','forestAudio','escapeAudio'].includes(modal.dataset.kind))modal.close();
  paint(r.state);
  if(phone&&before?.gameId===ESCAPE_HUNT&&before.map!=='twins')escapeSound.confirm(type,data,before,r.state);
}
// A temporary seat-picker grant cannot read a private hand or play a turn.
async function guestRequest(url,data){
  const room=url.split('/')[3];
  try{return await request(url,data,guest?.room===room?guest.token:null)}
  catch(e){
    if(e.status===401){
      guest=null;
      if(!$('#join')){modal.close();entry()}
      const input=$('#join [name=password]');
      if(input){
        input.closest('.gate-pass').hidden=false;
        input.required=true;
        input.placeholder='请输入房间密码';
      }
    }
    throw e;
  }
}
async function authorizeSeat(room,password){
  try{
    const result=await request('/api/rooms/'+room+'/access',{purpose:'seat',password});
    guest={room,token:result.token};
  }catch(e){
    const input=$('#join [name=password]');
    if(e.status===403&&input){
      guest=null;
      input.closest('.gate-pass').hidden=false;
      input.required=true;
      input.placeholder='请输入房间密码';
      input.focus();
    }
    throw e;
  }
}
const rec=recoveryUI({query:$,esc,number:num,dialog,modal,request:guestRequest,notify,perform,room:()=>state,clock:now,accept});
function render(html){
  // A note autosave or an unrelated seat update must not discard a route.
  // Changed player, turn, travel permissions, position or hazards invalidate it.
  const pending=phone&&root.querySelector('#move');
  const scroll=pending?.querySelector?.('.am-scroll');
  const offset=scroll&&[scroll.scrollLeft,scroll.scrollTop];
  const expanded=phone&&state?.star&&state.phase==='ended'&&root.querySelectorAll('.sr-standings details[open]');
  const rosters=phone&&state?.sport?[...root.querySelectorAll('[data-roster][open]')].map(d=>d.dataset.roster):[];
  root.innerHTML=view.header(state,host,phone,chosen)+html;
  if(state?.gameId===ESCAPE_HUNT)escapeSound.update();
  if(state?.gameId===SPORTS)sportSound.update();
  if(state?.gameId===FOREST)forestSound.update();
  for(const id of rosters)root.querySelector('[data-roster="'+id+'"]')?.setAttribute('open','');
  if(expanded?.length){
    const seats=new Set([...expanded].map(el=>el.dataset.seat));
    for(const el of root.querySelectorAll('.sr-standings details'))el.open=seats.has(el.dataset.seat);
  }
  if(music&&state)root.querySelector('[data-act=toggleCheers]')?.before(music.panel);
  const move=phone&&root.querySelector('#move');
  if(move){
    const owner=JSON.stringify([state.code,state.me,state.round,state.current,state.sheet.job]);
    move.dataset.owner=owner;
    if(pending&&pending.dataset.owner===owner&&pending.dataset.amOptions===move.dataset.amOptions){
      move.replaceWith(pending);
      if(offset)scroll.scrollTo(...offset);
      const trail=pending.querySelector('.am-itinerary');
      trail.scrollLeft=trail.scrollWidth;
    }
  }
  if(!cfg?.persistent){
    const preview=document.createElement('div');preview.className='preview';preview.textContent='预览模式 · 重启服务后进度会丢失';
    root.append(preview);
  }
  document.body.classList.toggle('mobile',phone);
  syncRecap(root,state,phone,host?act=>lock(()=>click({act})):null,
    phone?null:(index,frame,at)=>escapeSound.frame(state,index,frame,at));
  syncJourney(state);
  if(showFinalMap&&state?.phase==='ended'&&state.journeys?.length){showFinalMap=false;openJourney(state)}
}
function home(game){
  chosen=game;
  document.title=game.name+' · 客厅主持台';
  render(view.home(recent,cfg.persistent,game,canCreate(game,cfg)));
}
function entry(){
  alertTurn(null);
  state=null;
  document.title='加入房间 · 客厅主持台';
  render(view.entry(code,localStorage.floorName||'',localStorage.floorAvatar));
  if(code)rec.inspect(code,$('.launch')).catch(e=>{if(e.status!==401)notify(e.message)});
}
function screenEntry(){
  awaitingScreen=true;
  sequence++;stream?.abort();clearTimeout(retry);
  closeJourney();sound.detach();erase();status('');state=null;
  music?.dispose();music=null;
  document.title='大屏模式 · 客厅主持台';
  render(screenForm(code));
}
function fail(msg){
  sound.detach();music?.dispose();music=null;
  state=null;closePrivate();
  render('<main class="phone"><section class="box launch"><h2>'+esc(msg)+'</h2><p>检查房间号和网络，或重新开房。</p>'+btn('reload','重新连接','primary')+(phone?btn('changeRoom','换个房间','text'):'<a class="text" href="/">回到首页</a>')+'</section></main>');
}
const alertTurn=turnAlert();
const incoming=s=>s?.sheet?.trades?.filter(t=>t.to===s.sheet.seat)||[];
function refreshTrade(s,old){
  const next=s.sheet?.plan?.tradeReply;
  const added=incoming(s).find(t=>!incoming(old).some(q=>q.id===t.id&&q.from===t.from&&q.item===t.item&&q.want===t.want));
  if(modal.open&&modal.querySelector('.tr-panel')&&old?.sheet&&(
      JSON.stringify([s.sheet?.trades,next,s.order,s.sheet?.bag,s.sheet?.loot?.give])!==
      JSON.stringify([old.sheet.trades,old.sheet.plan.tradeReply,old.order,old.sheet.bag,old.sheet.loot?.give]))){
    const form=modal.querySelector('#offer');
    const draft=form?new FormData(form):null;
    picker.close();
    if(s.phase!=='talk'||!s.sheet||s.initiative?.pending||s.checks?.openingPending)modal.close();
    else{
      const [title,markup]=play.panes('trade',s);
      dialog(title,markup,'sheet');drafts.mark('trade');
      for(const [field,value] of draft||[]){
        const select=modal.querySelector('#offer')?.elements.namedItem(field);
        if(select&&[...select.options].some(opt=>opt.value===value)){
          select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));
        }
      }
    }
  }
  if(added)notify(num(added.from)+' 号'+(added.want?'想用'+added.item+'换你的'+added.want:'请求交易'+added.item+'，请确认'));
  else if(next&&next.id!==old?.sheet?.plan?.tradeReply?.id)notify(next.text);
}
const roomTitle=s=>code+' · '+getGame(s.gameId).name+' · '+ui.stage(s)+(phone?'':watching?' · 大屏':' · 主持台');
const sportPlayback=createSportPlayback({
  read:()=>state,commit:paintNow,
  enabled:()=>!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches,
  instant:after=>sportSound.brief(after.sport.events),
  present:async(before,after,signal,reveal,catchUp)=>{
    clearTimeout(robotTimer);
    if(reveal){
      if(modal.open&&['sportInfo','sportTile','sportPreview'].includes(modal.dataset.kind))modal.close();
      render(sportIntro(before,phone));
      window.scrollTo(0,0);
      await introduceRunners(root,signal,sportSound.cue,before.players.every(p=>p.bot)?after.sport.eventSpeed:1);
      if(!after.sport.events.length||signal.aborted)return;
    }
    const opts={...sportUI,presenting:true};
    render(phone?view.phoneView(before,opts):view.board(before,host,cfg,invite(),prefs,opts));
    if(phone&&!modal.open&&!reference.open)window.scrollTo(0,0);
    return animateSport(root,before,after,signal,sportSound.cue,catchUp);
  }
});
function paint(s,restoring=false){
  if(s.sport||sportPlayback.active)return sportPlayback.push(s);
  paintNow(s,restoring);
}
function sportRulebook(s){
  return sportGuide(s?.sport??s?.sportRules,s?.sport?s.rounds:s?.sportRules?.rounds);
}
function paintNow(s,restoring=false){
  if(state&&s.version<state.version)return;
  if(phone&&!s.me){erase();modal.close();entry();return}
  const old=state;
  // HTTP and the live feed can deliver the same action. Keep the existing
  // animation and any open roster, but still repaint local control changes.
  if((s.twins&&old?.twins||s.sport&&old?.sport||s.forest&&old?.forest)&&old!==s&&old.version===s.version&&JSON.stringify(old)===JSON.stringify(s)){
    if(s.forest?.result)huntMotion.sync(s,old);
    if(host)scheduleBot(old);
    return;
  }
  if(phone&&(s.star||old?.star))s=notes.sync(s);
  if(phone&&(s.forest||old?.forest))s=forestNotes.sync(s);
  // Profile updates don't invalidate a game action. An older HTTP response
  // can arrive after a newer portrait has already arrived on the event stream.
  if(old&&s.version===old.version&&(s.avatarRevision??0)<(old.avatarRevision??0)){
    const faces=new Map(old.players.map(p=>[p.id,p.avatar]));
    s={...s,avatarRevision:old.avatarRevision,players:s.players.map(p=>({...p,avatar:faces.get(p.id)}))};
  }
  const changed=old&&(s.twins?.step!==old.twins?.step||s.star?.stage!==old.star?.stage||s.star?.current!==old.star?.current||s.star?.bidRound!==old.star?.bidRound||s.swapPending!==old.swapPending||s.sheet?.swapUse!==old.sheet?.swapUse||(s.phase==='turn'&&done(s)!==done(old))||s.initiative?.pending!==old.initiative?.pending||s.checks?.openingPending!==old.checks?.openingPending||s.checks?.dice?.id!==old.checks?.dice?.id||s.phase!==old.phase||s.current!==old.current||s.round!==old.round);
  const review=JSON.stringify(old?.recoveryRequests)!==JSON.stringify(s.recoveryRequests);
  state=s;
  const pendingSwap=ui.needsSwapReply(s);
  if(phone&&old&&JSON.stringify(s.sheet?.gift)!==JSON.stringify(old.sheet?.gift)){
    if(modal.open&&modal.dataset.page==='donate')modal.close();
    if(pendingSwap)notify('收到强制交换，请选择交出的道具');
    else if(old.sheet?.gift&&/^收到强制交换/.test($('#toast').textContent))$('#toast').className='';
  }
  if(jobInfo.open&&(s.phase==='lobby'||!s.publicJobs?.includes(jobInfo.dataset.job)||s.me!==old?.me))jobInfo.close();
  if(host&&s.phase==='lobby'){
    prefs=s.prefs||(getGame(s.gameId).id!==ESCAPE_HUNT?{}:legacyPrefs);
    if(modal.open&&modal.dataset.kind==='settings'&&old){
      if(s.capacity!==old.capacity||s.passwordRequired!==old.passwordRequired||JSON.stringify(s.prefs)!==JSON.stringify(old.prefs)){
        modal.close();notify('设置已更改，请重新打开查看。');
      }else{
        // New arrivals may rule out a smaller capacity without changing the host's draft.
        refreshSeats?.(s.players.length);
        editVersion=s.version;
      }
    }
  }
  if(old?.phase==='lobby'&&s.phase!=='lobby')$('#toast').className='';
  if(phone)drafts.sync(s);
  if(phone&&modal.open&&modal.dataset.kind==='records'){
    if(!s.sheet||s.me!==old?.me||s.sheet.seat!==old?.sheet?.seat)modal.close();
    else if(s.phase!==old?.phase||JSON.stringify(s.sheet.records)!==JSON.stringify(old?.sheet?.records)){
      const body=modal.querySelector('.dialog-body'), selected=body.querySelector('.pr-log')?.dataset.round;
      const open=body.querySelector('details.pr-trip')?.open,offset=modal.scrollTop;
      body.innerHTML=play.panes('logs',s,selected)[1];
      const trip=body.querySelector('details.pr-trip');
      if(open&&trip)trip.open=true;
      modal.scrollTop=offset;
    }
  }
  if(s.phase!=='items')items.resetItems();
  if(phone&&old?.phase!=='lobby'&&s.phase==='lobby'&&old)forgetDraft(s);
  if(modal.open&&['sheet','draw'].includes(modal.dataset.kind)){
    if(changed||s.sheet?.job!==old?.sheet?.job||!s.sheet||
      (modal.dataset.kind==='draw'&&JSON.stringify(s.sheet?.lastDraw)!==JSON.stringify(old?.sheet?.lastDraw))){
      picker.close();modal.close();
    }
    else if(JSON.stringify(s.sheet)===JSON.stringify(old.sheet)&&JSON.stringify(s.order)===JSON.stringify(old.order)&&editVersion===old.version)editVersion=s.version;
  }
  if(modal.open&&s.phase==='dice'&&s.checks.dice.result&&modal.querySelector('[data-act=rollFor]'))modal.close();
  if(changed&&modal.open&&['confirm','order','publish','settings','floor'].includes(modal.dataset.kind))modal.close();
  if(phone&&modal.open&&modal.dataset.kind==='advice'&&
    (!s.checks?.openingPending||s.sheet?.ready||s.sheet?.job!==old?.sheet?.job))modal.close();
  if(host&&s.swapPending&&s.checks?.warning!==old?.checks?.warning&&modal.open&&modal.dataset.kind==='confirm')modal.close();
  if(old&&s.map!==old.map){
    reference.close();
    if(modal.open&&['map','guide','floor','twinGuide','confirm'].includes(modal.dataset.kind))modal.close();
  }
  if(phone)updateReference(s,old);
  if(s.gameId===SPORTS){
    if(!s.sport){sportUI.paused=false;if(old?.sport)sportSound.dispose()}
    if(s.sport?.stage!=='pick'||s.sport?.self?.picked.length||s.round!==old?.round||s.me!==old?.me)sportUI.chosen=[];
    for(const panel of [reference,modal]){
      if(panel.open&&panel.dataset.kind==='sportGuide'&&(s.sport?.circuit!==old?.sport?.circuit||s.rounds!==old?.rounds||JSON.stringify(s.sportRules)!==JSON.stringify(old?.sportRules))){
        panel.querySelector('.dialog-body').innerHTML=sportRulebook(s);
        bindSportGuide(panel);
      }else if(panel.open&&panel.dataset.kind==='sportGuide'&&(s.round!==old?.round||s.sport?.layout!==old?.sport?.layout)){
        const details=panel.querySelector('.sg-tracks');
        if(details)details.innerHTML=sportTrackGuide(s.sport);
      }
      if(panel.open&&panel.dataset.kind==='sportLog'){
        if(s.sport)panel.querySelector('.dialog-body').innerHTML=sportLog(s);
        else panel.close();
      }
    }
    if(modal.open&&editVersion!==s.version){
      if(modal.dataset.kind==='sportPreview'&&(!['draft','pick'].includes(s.sport?.stage)||s.round!==old?.round))modal.close();
      if(modal.dataset.kind==='sportLineup'){
        if(s.sport?.stage!=='race'||s.round!==old?.round)modal.close();
        else modal.querySelector('.dialog-body').innerHTML=sportIntro(s,phone,{static:true});
      }
      if(modal.dataset.kind==='sportTile'){
        if(s.sport?.stage===old?.sport?.stage&&['pick','race'].includes(s.sport?.stage)&&s.round===old?.round)modal.querySelector('.dialog-body').innerHTML=sportTile(s,+modal.dataset.pos);
        else modal.close();
      }
      if(modal.dataset.kind==='sportSetup'||modal.dataset.kind==='sportInfo'&&
        (s.sport?.stage!=='race'||old?.sport?.stage!=='race'))modal.close();
    }
  }
  const guide=topPanel();
  if(s.twins||old?.twins||s.twinRules){
    if(modal.open&&modal.dataset.kind==='twinEnd'&&editVersion!==s.version)modal.close();
    for(const panel of [modal,reference]){
      if(!panel.open||!panel.dataset.kind?.startsWith('twin'))continue;
      if(panel.dataset.kind==='twinGuide'&&s.map==='twins'){
        if(s.phase==='lobby')panel.querySelector('.dialog-body').innerHTML=twinGuide(s);
      }else if(changed||!s.twins)panel.close();
      else if(panel.dataset.kind==='twinLog'&&s.twins.ready.length!==old?.twins?.ready.length)
        panel.querySelector('.tw-log .hl-board').outerHTML=twinRoster(s.twins);
    }
  }
  if(guide.open&&guide.dataset.kind==='starGuide'&&JSON.stringify(s.starRules)!==JSON.stringify(old?.starRules)){
    guide.querySelector('.dialog-body').innerHTML=starGuide(s);
  }
  if(modal.open&&modal.dataset.kind==='starLog'){
    if(s.star)modal.querySelector('.dialog-body').innerHTML=starLog(s);
    else modal.close();
  }
  if(modal.open&&modal.dataset.kind==='starBag'){
    if(!s.star?.self||s.phase==='ended')modal.close();
    else if(s.version!==old?.version)modal.querySelector('.dialog-body').innerHTML=starBag(s);
  }
  if(phone&&(s.gameId===FOREST||s.map==='twins'||old?.map==='twins')&&s.phase==='lobby'&&old?.phase==='lobby'&&old.me===s.me){
    const seat=s.players.find(p=>p.id===s.me)?.seat;
    if(seat&&old.players.find(p=>p.id===s.me)?.seat!==seat)notify('你现在是 '+num(seat)+' 号');
  }
  if(s.forestRules&&guide.open&&guide.dataset.kind==='forestGuide'&&
    JSON.stringify(s.forestRules)!==JSON.stringify(old?.forestRules)){
    guide.querySelector('.dialog-body').innerHTML=forestGuide(s);
  }
  if(s.forest||old?.forest){
    if(host&&modal.open&&modal.querySelector('[data-act=forestConfirm]')&&editVersion!==s.version){
      modal.close();
    }
    if(s.forest?.stage!==old?.forest?.stage||s.forest?.n!==old?.forest?.n||s.round!==old?.round){
      for(const panel of [modal,reference])if(panel.open&&panel.dataset.kind==='forestGuide'){
        if(!!s.forest!==!!old?.forest)panel.querySelector('.dialog-body').innerHTML=forestGuide(s);
        else panel.querySelector('[data-fg-stage]').innerHTML=forestStage(s);
      }
    }
    for(const panel of [modal,reference])if(panel.open&&panel.dataset.kind==='forestLog'){
      if(!s.forest)panel.close();
      else if(!s.forest.result&&(old?.forest?.result||s.forest.events.length!==old?.forest?.events.length ||
        s.forest.self?.receipts.length!==old?.forest?.self?.receipts.length)){
        updateForestLog(panel,s);
      }
    }
    if(phone&&reference.open&&reference.dataset.hub==='plaza'&&!s.plaza)reference.close();
    if(phone&&s.forest?.stage==='auction'&&old?.forest?.step!==s.forest.step){
      if(old?.forest?.stage!=='auction')reference.close();
      if(modal.open&&modal.dataset.kind==='forestSkill')modal.close();
    }
    if(phone && s.forest && old?.forest && old.me===s.me){
      const current=s.players.find(p=>p.id===s.me),prev=old.players.find(p=>p.id===s.me);
      if(current&&prev&&current.seat!==prev.seat)notify('迁徙后你是 '+num(current.seat)+' 号');
    }
  }
  if(phone&&reference.open&&reference.dataset.hub==='plaza'&&
      (pendingSwap||s.sheet?.swapUse||s.autoAdvance&&s.phase==='playback'&&old?.phase==='turn'))reference.close();
  if(modal.open&&modal.dataset.kind==='confirm'&&['items','rations'].includes(s.phase)&&s.version!==editVersion)modal.close();
  if(phone)refreshTrade(s,old);
  if(phone&&s.twins&&changed&&$('#toast').textContent==='下一位是你，请准备')$('#toast').className='';
  if(phone&&alertTurn(s,navigator,!document.hidden)){
    itemRule.close();jobInfo.close();
    if(modal.open && !['personal','waiting','pin'].includes(modal.dataset.kind))modal.close();
    if(s.sport||s.forest){
      if(reference.open)reference.close();
    }else if(s.star){
      if(reference.open&&reference.dataset.hub&&reference.dataset.hub!=='starNotes')reference.close();
    }else if(reference.open?!reference.dataset.hub:modal.open)notify('轮到你行动');
  }
  if(s.gameId===STARWAR&&s.phase==='lobby')starUI.paused=false;
  starUI.review=playback.sync(s);
  const escape=getGame(s.gameId).id===ESCAPE_HUNT&&s.map!=='twins';
  const previousClassic=old?.map==='twins'?null:old;
  const withEffects=escape&&escapeSound.live(s,previousClassic,restoring);
  const options=s.sport?sportUI:starUI;
  if(s.twins){
    if(!phone)render(twinDesk(s,host));
    else if(!refreshTwinPhone(root,s,old))render(twinPhone(s));
  }else render(phone?view.phoneView(s,options):view.board(s,host,cfg,invite(),prefs,options));
  if(phone){
    if(s.plaza){
      plaza??=createPlazaUI({notify,reference});
      plaza.sync(s,token);
    }else if(old?.plaza)plaza?.sync(null);
    const tips=openingTips(s,old,play.row(s.sheet?.job)[2]);
    if(tips)pendingAdvice={job:s.sheet.job,me:s.me,code:s.code,tips};
    if(!s.checks?.openingPending||s.sheet?.ready||pendingAdvice?.job!==s.sheet?.job)pendingAdvice=null;
    showOpeningAdvice();
  }
  const flipped=phone&&old&&myCard(s)&&(!myCard(old)||s.round!==old.round);
  root.classList.toggle('ord-fresh',!!flipped);
  if(flipped&&!s.twins){
    notify('你抽到第 '+myCard(s).rank+' 位');
  }else if(phone&&s.phase==='talk'&&s.sheet&&old?.round===s.round&&!s.initiative?.pending&&
    !s.checks?.openingPending&&old.sheet&&!old.initiative?.pending&&!s.sheet.plan.tradeReply&&s.order.indexOf(s.sheet.seat)!==old.order.indexOf(s.sheet.seat)){
    notify('顺位已调整，你现在是第 '+(s.order.indexOf(s.sheet.seat)+1)+' 位');
  }else if(phone&&changed&&s.twins?.stage==='move'&&s.twins.turnOrder?.[s.twins.ready.length+1]===s.twins.self)notify('下一位是你，请准备');
  else if(phone&&changed&&!s.swapPending&&s.phase==='turn'&&s.sheet&&s.order[s.finished.length+1]===s.sheet.seat)notify('下一位是你，请准备');
  if(phone||host||path==='screen')showRoll(s,old);
  if(!phone)ui.showCheers();
  if((host||watching)&&escape)sound.cue(s,restoring?null:previousClassic,withEffects);
  if(s.gameId===FOREST){
    forestSound.live(s,old);
    huntMotion.sync(s,old);
  }
  if(s.gameId===STARWAR)flashBoard(root,starSound.live(s,old,restoring),s.star?.event);
  if(host)scheduleBot(s);
  music?.update(s,old);
  const sportTurn=s.sport&&(s.sport.stage!==old?.sport?.stage||
    s.sport.self?.prompt&&s.version!==old?.version||
    s.sport.stage==='draft'&&s.sport.current===me()?.seat&&s.sport.current!==old?.sport?.current);
  const forestTurn=s.forest && s.forest.step!==old?.forest?.step &&
    (s.forest.actor===s.me||s.forest.stage==='auction'||s.forest.stage==='free');
  if(phone&&(changed||sportTurn||forestTurn))window.scrollTo(0,0);
  if(review&&modal.open&&modal.dataset.kind==='review')rec.review();
  document.title=roomTitle(s);
  tick();
}
async function starStep(s){
  const task=starTask(s);
  if(!task||!host)return;
  const {type,...fields}=task;
  try{await perform(type,{...fields,expectedVersion:s.version})}
  catch(e){
    if(e.status!==409&&state===s){starUI.paused=true;paint(s)}
    throw e;
  }
}
function scheduleBot(s){
  clearTimeout(robotTimer);
  if(s.sport){
    const task=botTask(s);
    if(!task||sportUI.paused)return;
    robotTimer=setTimeout(()=>{
      if(state!==s||sportUI.paused||document.body.classList.contains('offline'))return;
      if(busy||modal.open&&modal.dataset.kind!=='sportAudio'){scheduleBot(s);return}
      lock(async()=>{
        try{await perform('sport',{...task,speed:sportUI.speed})}
        catch(e){
          if(e.status===409){await connectSnapshot();return}
          // A failed transport already requested a fresh snapshot. The next
          // automatic action must use that version, never replay a lost roll.
          if(!e.status)return;
          sportUI.paused=true;paint(state);throw e;
        }
      });
    },sportPlayback.delay+(s.sport.stage==='race'?620:650)/sportUI.speed);
    return;
  }
  if(s.star){
    if(starUI.paused||!starTask(s))return;
    robotTimer=setTimeout(()=>{
      if(state!==s||starUI.paused||document.body.classList.contains('offline'))return;
      if(busy||modal.open&&modal.dataset.kind!=='starAudio'){scheduleBot(s);return}
      lock(()=>starStep(s));
    },botDelay(s,starUI.speed));
    return;
  }
  if(s.autoAdvance||s.phase!=='turn'||s.remaining!==null||done(s)||!s.players.some(p=>p.bot&&p.seat===s.current))return;
  robotTimer=setTimeout(()=>{
    if(state!==s||document.body.classList.contains('offline'))return;
    if(busy||modal.open&&modal.dataset.kind!=='escapeAudio'){scheduleBot(s);return}
    lock(()=>click({act:'botAct'}));
  },1800);
}
let announcedDeadline;
function tick(){
  const face=$('[data-time]');
  const clock=face&&state&&clockState(state,now());
  if(!clock){
    const compact=phone&&$('[data-compact-clock]');
    if(compact)compact.hidden=true;
    if(phone&&state&&(state.star||(state.phase==='turn'&&done(state))||ui.prepOnly(state)))referenceAction(state);
    else reference.querySelector('.ref-turn')?.remove();
    for(const clock of document.querySelectorAll('dialog[open] [data-panel-time]'))clock.textContent='';
    return;
  }
  const s=state,{paused,left,expired,due}=clock;
  if(s.sport?.stage==='podium'){
    const text=intermissionText(clock);
    if(face.textContent!==text)face.textContent=text;
    return;
  }
  if(s.guided&&s.phase==='turn'&&done(s)&&!s.swapPending){
    referenceAction(s);
    return;
  }
  if(s.star){
    const discussing=isStarDiscussion(s.star.stage);
    const status=$('[data-star-clock-status]');
    const label=starClockStatus(discussing,clock);
    if(status&&status.textContent!==label)status.textContent=label;
    face.classList.toggle('due',due);
    if(!discussing&&expired&&announcedDeadline!==s.deadline){
      announcedDeadline=s.deadline;
      const g=s.star;
      const active=g.stage==='bid'?g.eligible.includes(me()?.seat)&&!g.submitted.includes(me()?.seat):g.current===me()?.seat;
      if(!phone||active)starSound.cue('timeout');
    }
  }else if(s.forest){
    face.classList.toggle('due',due);
    const action=host&&$('[data-after-clock]');
    if(action)action.disabled=!expired;
  }
  else if((host||watching)&&s.gameId===ESCAPE_HUNT&&s.map!=='twins'){
    escapeSound.timer(s,left);
    sound.timeout(s,left);
  }
  music?.timer(s,left);
  const hint=$('[data-hint]');
  const info=paused?'已暂停':!left?'时间到':'';
  const reading=expired&&s.forest&&!forestAutoStage(s)?'时间到':time(left);
  const compactText=paused?'已暂停':s.star&&expired?'时间到':reading;
  if(face.textContent!==reading)face.textContent=reading;
  const compact=phone&&$('[data-compact-clock]');
  if(compact){
    const scrolled=face.getBoundingClientRect().top<compact.closest('header').getBoundingClientRect().bottom;
    face.classList.toggle('in-header',scrolled);
    compact.hidden=!scrolled;
    if(scrolled){
      if(compact.textContent!==compactText)compact.textContent=compactText;
      compact.classList.toggle('due',due);
    }
  }
  if(phone&&(modal.open||reference.open||itemRule.open||s.twins&&root.querySelector('.tw-options[open]'))){
    for(const timer of document.querySelectorAll('dialog[open] [data-panel-time]')){
      if(timer.textContent!==compactText)timer.textContent=compactText;
      timer.classList.toggle('due',due);
    }
  }
  if(hint&&hint.textContent!==info)hint.textContent=info;
  const container=face.closest('.clockface,.phone-phase')||face.parentElement;
  container.classList.toggle('urgent',due);
  container.classList.toggle('expired',expired);
  referenceAction(s);
  const caption=(expired?'时间到 · ':'')+roomTitle(s);
  if(document.title!==caption)document.title=caption;
}
function referenceAction(s){
  if(reference.open){
    const mine=s.twins?s.twins.current===s.twins.self:s.phase==='turn'&&!done(s)&&me()?.seat===s.current;
    const ration=s.phase==='rations'&&s.checks.rations.required.includes(me()?.seat)&&!s.checks.rations.confirmed.includes(me()?.seat);
    const dice=s.phase==='dice'&&me()?.seat===s.current&&!s.checks.dice.result;
    const call=reference.querySelector('.ref-turn');
    const item=s.phase==='items'&&s.checks.items.required.includes(me()?.seat)&&!s.sheet?.plan.items;
    const trades=s.phase==='talk'&&incoming(s).length;
    const opening=s.checks?.openingPending&&s.sheet&&!s.sheet.ready;
    const gift=ui.needsSwapReply(s);
    const arranging=s.phase==='talk'&&!s.initiative?.pending&&!s.checks?.openingPending;
    const prep=arranging&&s.sheet&&(s.sheet.over?'整理背包':s.sheet.points?'分配奖励':
      s.sheet.job==='意见领袖'&&!s.sheet.shadow&&!s.sheet.plan.orderSet&&s.order.length>1?'排顺位':
      s.discussion&&!s.discussion.confirmed.includes(s.sheet.seat)?'结束讨论':'');
    const g=s.star;
    const starTurn=g&&(g.current===me()?.seat||g.stage==='bid'&&g.eligible.includes(me()?.seat)&&g.self?.bid===null);
    const auction=s.forest?.auction;
    const canBid=auction&&auction.leader!==s.me&&s.forest.self?.hp>auction.price+1&&!s.forest.people.find(p=>p.id===s.me)?.skills.includes(3);
    const forestTurn=s.forest?.actor===s.me?'轮到你':canBid?'去出价':'';
    const action=forestTurn|| (starTurn?(g.stage==='bid'?'去出价':'轮到你'):opening?'选出生地':gift?'选择交换道具':s.sheet?.swapUse?'使用新道具':trades?trades+' 条交易':
      s.initiative?.pending&&!myCard(s)?'抽顺位':item?'确认道具':mine?'轮到你':ration?'交水粮':dice?'投骰':prep);
    if(action&&reference.dataset.hub){
      const el=call||document.createElement('button');
      el.type='button';el.className='ref-turn';el.dataset.act='home';
      if(el.dataset.label!==action){
        el.dataset.label=action;
        el.innerHTML=esc(action)+icon('next');
        el.setAttribute('aria-label',action+'，回到行动页');
      }
      if(!call)reference.querySelector('.dialog-head').append(el);
    }else call?.remove();
  }
}
function status(text){
  const online=$('.online');if(online)online.textContent=text||'已连接';
  document.body.classList.toggle('offline',!!text);
}
// The shared entry and other games must work without the Escape Hunt manual.
let book;
function prepareEscapeHunt(){
  if(book)return book;
  if(phone){initCards();initRitual();initNotebook()}
  if(code)for(const src of ['/map.png','/supplies.png','/backs.png']){
    const image=new Image();
    image.fetchPriority='low';
    image.src=src;
  }
  book=play.loadBook().catch(error=>{book=null;throw error});
  return book;
}
async function connect(){
  if(!code||awaitingScreen||((host||phone)&&!token))return;
  const gen=++sequence;
  stream?.abort();clearTimeout(retry);stream=new AbortController();
  try{
    const r=await fetch(api+'/events',{headers:token?{Authorization:'Bearer '+token}:{},signal:stream.signal});
    if(gen!==sequence)return;
    if(!r.ok)throw Object.assign(new Error('房间已关闭或需要重新加入'),{status:r.status});
    const reader=r.body.getReader(),decoder=new TextDecoder();
    let buffer='',first=true;
    while(gen===sequence){
      const {value,done}=await reader.read();
      if(done)break;
      buffer+=decoder.decode(value,{stream:true});
      const lines=buffer.split('\n');buffer=lines.pop();
      for(const line of lines){
        if(gen!==sequence)return;
        if(line===':locked'){
          if(watching)return screenEntry();
          if(phone){sequence++;erase();entry();notify('请重新加入房间');return}
        }
        if(line.startsWith(':cheer ')&&!phone){ui.fly(JSON.parse(line.slice(7)));continue}
        if(watching&&line.startsWith(':starView ')){playback.receive(JSON.parse(line.slice(10)));continue}
        if(!line.startsWith('data:'))continue;
        const s=JSON.parse(line.slice(5));
        if(phone&&!s.me){sequence++;erase();modal.close();entry();notify('此座位已退出或已在其他设备登录');return}
        if(!state&&getGame(s.gameId).id===ESCAPE_HUNT){
          if(host||watching)await initMusic();
          await prepareEscapeHunt();
          if(gen!==sequence)return;
        }
        if(first&&s.forest)huntMotion.reconnect(s);
        status('');paint(s,first);
        first=false;
      }
    }
    throw Error('连接中断');
  }catch(e){
    if(gen!==sequence)return;
    if(watching&&e.status===401){
      if(token){sessionStorage.removeItem(key);token='';return connect()}
      return screenEntry();
    }
    if(e.status===401||e.status===404){
      erase();modal.close();
      if(phone&&e.status===401){entry();return}
      fail(e.message);return;
    }
    if(!state)fail('连接中断，正在重试');
    status('重连中');retry=setTimeout(connect,2100);
  }
}
async function lock(fn){
  if(busy)return;
  busy=true;
  try{await fn()}catch(e){
    if(e.status===409&&token&&state?.forest){
      await connectSnapshot();notify(e.message);return;
    }
    if(e.status===409&&token&&(e.message.includes('版本')||e.message.includes('进度')||e.message.includes('状态已')||e.message.includes('刷新')||e.message.includes('房间已更新'))){
      drafts.clear();picker.close();
      if(!['personal','claim'].includes(modal.dataset.kind))modal.close();
      await connectSnapshot();notify('进度已变化，请核对后再操作。');return;
    }
    if(e.status===401&&token){connect();return}
    if(topPanel().open){
      const target=topPanel().querySelector('.dialog-body')||topPanel();
      const el=target.querySelector('.err')||target.appendChild(document.createElement('p'));
      el.className='err';el.textContent=e.message;el.scrollIntoView({block:'nearest'});
    }else notify(e.message);
  }finally{busy=false}
}
async function saved(room){
  const prev=localStorage.getItem(pathKey('join',room));
  if(prev)try{
    const s=await request('/api/rooms/'+room,undefined,prev);
    if(s.me){location.replace('/join/'+room);return true}
  }catch(e){if(e.status!==401)throw e}
  return false;
}
async function connectSnapshot(){
  try{const next=await request(api,undefined,token);paint(next,true)}
  catch{connect()}
}
async function archives(){
  const keys=Object.keys(localStorage).filter(k=>/^floor:host:[0-9]{4}$/.test(k));
  const rooms=[];
  for(let i=0;i<keys.length;i+=8){
    await Promise.all(keys.slice(i,i+8).map(async k=>{
      try{
        const s=await request('/api/rooms/'+k.split(':')[2],undefined,localStorage.getItem(k));
        if(s.me==='host')rooms.push(s);
      }catch(e){if(![401,404].includes(e.status))throw e}
    }));
  }
  rooms.sort((a,b)=>(b.savedAt||0)-(a.savedAt||0));
  dialog('本机存档',
    (rooms.length?rooms.map(r=>'<a class="archive" href="/host/'+r.code+'"><span><b>'+r.code+'</b>　'+esc(getGame(r.gameId).name)+' · '+(r.demo?'演示 · ':'')+(r.round?'第 '+r.round+' 轮 · ':'')+stages[r.phase]+'<small>'+r.players.length+' 人　'+(r.savedAt?new Date(r.savedAt).toLocaleString('zh-CN'):'')+'</small></span>'+icon('next')+'</a>').join(''):'<p>暂无可继续的房间</p>'),'archives');
}
function draftKey(s){return key+':draft:'+s.me}
function forgetDraft(s){try{if(s?.me)sessionStorage.removeItem(draftKey(s))}catch{}}
function memo(){
  dialog('笔记',view.personal(state),'personal');
  const f=$('#notes');
  try{
    const draft=JSON.parse(sessionStorage.getItem(draftKey(state))||'null');
    if(draft&&draft.notes!==state.private.notes&&draft.base===state.private.notes){
      restoreNotebook(draft.notes);f.dataset.dirty='1';
      f.querySelector('.draft-hint').textContent='已恢复未保存的笔记';
    }
  }catch{}

}
function saveNotes(f,quiet=false){
  if(!f||!token||!me())return;
  const data=Object.fromEntries(new FormData(f));
  const id=me().id, used=token;
  const sameDraft=()=>used===token&&me()?.id===id&&f.elements.job?.value===data.job&&f.elements.notes?.value===data.notes;
  if((!('job' in data)||data.job===state.private?.job)&&data.notes===state.private?.notes&&!f.dataset.dirty)
    return noteStatus(f,'saved');
  noteStatus(f,'pending');
  noteQueue=noteQueue.catch(()=>{}).then(async()=>{
    if(!token||used!==token||me()?.id!==id)return;
    const result=await request(api+'/action',{type:'save',...data},used);
    if(used===token&&me()?.id===id&&result.state.version>=state.version)paint(result.state);
    if(sameDraft()){
      try{if(JSON.parse(sessionStorage.getItem(draftKey(state))||'null')?.notes===data.notes)forgetDraft(state)}catch{}
      delete f.dataset.dirty;noteStatus(f,'saved');
    }
  }).catch(e=>{
    if(sameDraft())noteStatus(f,'failed');
    if(!quiet)throw e;
    if(!f.isConnected)notify('笔记未保存，请重新检查网络');
  });
  return noteQueue;
}
async function sheet(d){
  const previous=JSON.stringify(state.sheet?.scan),usingSwap=state.sheet?.swapUse;
  const expectedVersion=modal.open?editVersion:state.version;
  await perform('sheet',{...d,expectedVersion});
  if(!state?.sheet)return;
  if(usingSwap&&['use','rocket','recycle','passSwapUse'].includes(d.op)){
    if(d.op==='passSwapUse')return notify('已跳过使用');
    if(d.op==='recycle')return notify(state.sheet.log.at(-1)||'已回收');
    return notify(d.op==='rocket'?'已锁定 '+d.room:'已安排使用'+usingSwap);
  }
  if(state.sheet.scan&&JSON.stringify(state.sheet.scan)!==previous){
    const [title,body]=play.panes('scan',state);
    dialog(title,body,'sheet');return;
  }
  if(d.op==='draw'&&state.sheet.lastDraw?.round===state.round){
    dialog('抽取结果',reveal(state),'draw');return;
  }
  if(['draw','keep','gold','pick','recycle','air','take','skill','effect','discard','juice','use','move'].includes(d.op)){
    if(state.sheet.over||state.sheet.loot.choose||state.sheet.loot.gold){
      const [title,body]=play.panes('bag',state);
      dialog(title,body,'sheet');drafts.mark('bag');return
    }
    if(['air','take','discard'].includes(d.op)&&play.padLoot(state))return click({act:'bag'});
    if(['discard','pick'].includes(d.op)&&state.sheet.loot.canDraw)return click({act:'bag'});
    if(d.op==='move'){window.scrollTo(0,0);return;}
    if(d.op==='juice'&&!d.cancel&&play.moreDrinks(state,state.sheet.plan.juice))return click({act:'juice'});
    if(d.op==='skill'){
      const x=state.sheet;
      const key=x.job==='黑客'?(d.mode==='block'?'block':'remote'):x.job==='化学家'?'chemical':skills[x.job]?.key;
      notify(skillReceipt(x,key)||(x.plan.gift?(x.plan.gift.locked?'已锁定交换':'已预留'+x.plan.gift.item):'已使用技能'));
    }else notify(d.op==='use'||d.op==='juice'?'已更新预选':state.sheet.log.at(-1)||'完成');
  }else if(d.op==='offer'){
    const sent=state.sheet.trades.find(t=>t.from===state.sheet.seat);
    notify(sent?'已发给 '+sent.to+' 号，等待对方确认':state.sheet.plan.tradeReply?.text||'请核对交易状态');
    window.scrollTo(0,0);
  }else if(['accept','reject'].includes(d.op))notify(state.sheet.plan.tradeReply?.text||'已更新交易');
  else if(d.op==='donate')notify('交换完成');
  else if(!['build','vote','ration','items'].includes(d.op))notify('已确认');
}
function swipeBy(direction){
  if($('#forest-hit').open)return;
  const panel=topPanel();
  if(!phone||!state?.me||picker.open||jobInfo.open||itemRule.open||(panel.open&&!panel.dataset.hub))return;
  const active=panel.open?panel.dataset.hub:'home';
  const pages=ui.phoneTabs(state).map(([act])=>act);
  const index=pages.indexOf(active==='guide'&&state.sheet?'skill':active);
  if(index===-1)return;
  const tab=pages[(index+direction+pages.length)%pages.length];
  lock(async()=>{
    await click({act:'tab',tab});
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const target=topPanel().open?topPanel().querySelector('.dialog-body'):$('.phone.has-dock');
      target?.animate([{opacity:.62,translate:(direction*35)+'px 0'},{opacity:1,translate:'0 0'}],{duration:180,easing:'ease-out'});
    }
  });
}
async function click(dataset){
  let {act,id,seat,tab,tradeId}=dataset;
  if(sportPlayback.active){
    if(['sportAuto','sportAutoOK','sportChoose','sportPick','sportDraft','sportNext','sportTile','sportInfo'].includes(act))return;
    if(['sportSpeed','sportPause','undo','redo','reset'].includes(act))sportPlayback.skip();
  }
  if(act==='tab'&&tab===topPanel().dataset.hub&&topPanel().open){
    if(!['book','floor'].includes(topPanel().dataset.kind)){
      topPanel().scrollTo(0,0);return;
    }
  }
  if(reference.open&&reference.dataset.kind==='personal'&&$('#notes')?.dataset.dirty){
    clearTimeout(noteTimer);await saveNotes($('#notes'));
  }
  if(['forestAdvance','forestConfirm','advance','done','force','advanceOK','applyUndo','applyRedo','extend','begin','reorder'].includes(act)){
    const key=act==='advance'&&['rations','items'].includes(state.phase)?act+':'+state.phase:act;
    if(Date.now()-lastCommand<450&&key===click.previous)return;
    lastCommand=Date.now();click.previous=key;
  }
  if(!state&&['guide','map'].includes(act))await prepareEscapeHunt();
  const s=state,pos=s&&locationFields(s);
  if(s?.gameId===ESCAPE_HUNT){
    if(act==='ehAudio'){dialog('游戏音效',escapeAudioPanel(audioRole),'escapeAudio');escapeSound.update();return}
    if(['ehFx','ehSample'].includes(act))return escapeSound.action(act,id);
  }
  if(s?.gameId===FOREST){
    forestSound.interact(act,!!s.forest);
    if(act==='frAudio'){dialog('音乐与音效',forestAudioPanel(audioRole),'forestAudio');forestSound.update();return}
    if(['frMusic','frFx','frSample','frScope'].includes(act))return forestSound.action(act,id);
  }
  if(s?.gameId===SPORTS){
    sportSound.interact(act,!!s.sport);
    if(act==='spAudio'){dialog('音乐与音效',sportAudioPanel(),'sportAudio');sportSound.update();return}
    if(['spMusic','spFx','spSample'].includes(act))return sportSound.action(act,id);
  }
  if(s?.gameId===STARWAR){
    starSound.interact(act);
    if(act==='stAudio'){dialog('音乐与音效',audioPanel(audioRole),'starAudio');starSound.update();return}
    if(['stMusic','stFx','stSample','stPrivate'].includes(act))return starSound.action(act,id);
    if(act==='srSave'&&host&&s.star?.review){
      playback.pause();
      const {saveReview}=await import('./star-export.js');
      return saveReview(s);
    }
    if(act.startsWith('sr'))return playback.action(act,id);
  }
  if(host&&s?.advanceBlocked&&['advance','force','advanceOK'].includes(act)){
    return dialog('请先处理背包','<p>'+esc(s.advanceBlocked)+'</p>'+btn('close','知道了','primary'),'blocked');
  }
  if(act==='tab'){
    if(tab==='skill'){
      reference.close();
      if(modal.open&&modal.dataset.hub==='skill')return;
    }
    act=tab;
  }
  if(phone&&s?.star&&act.startsWith('sn'))return notes.action(s,dataset);
  if(phone&&reference.open&&reference.dataset.kind==='starNotes'&&act!=='starNotes'){
    void notes.flush();
    if(state?.star)paint(state);
  }
  if(phone&&s?.forest&&act.startsWith('fn'))return forestNotes.action(s,dataset);
  if(phone&&reference.open&&reference.dataset.kind==='forestNotes'&&act!=='forestNotes'){
    void forestNotes.flush();
    if(state?.forest)paint(state);
  }
  if(phone&&act==='forestNotes'&&s?.forest?.self?.notebook){
    dialog('玩家笔记',forestNotes.open(id),'forestNotes');
    forestNotes.draw(s);
    return;
  }
  if(act==='twinGuide'&&s?.map==='twins')return dialog('双塔逃生 · 本局规则',twinGuide(s),'twinGuide');
  if(s?.twins&&act.startsWith('twin'))return twinAction(s,{...dataset,act},{root,modal,reference,phone,confirm,perform,dialog,notify,drafts});
  if(act==='forestGuide')return dialog('森林之战 · 规则',forestGuide(s),'forestGuide');
  if(act==='forestSkill'&&skillNames[+id])return dialog(skillNames[+id],forestSkill(+id),'forestSkill');
  if(act==='forestReplay'&&s?.forest)return huntMotion.replay(s,+id);
  if(act==='forestLog'&&s?.forest)return dialog('对局战报',forestLog(s,id),'forestLog');
  if(act==='forestStart')return perform('forest',{op:'start'});
  if(host&&s?.forest&&['forestAdvance','forestConfirm'].includes(act)){
    const {stage,step,match,auction,people,actor,n}=s.forest;
    if(step!==Number(dataset.step??id))return;
    const early=s.deadline!=null&&now()<s.deadline;
    if(act==='forestAdvance'){
      if(early&&stage==='auction')return confirm('提前结束本次竞拍？',
        auction.leader?'按当前最高价 '+auction.price+' 血成交。':'目前无人出价，结束后本项技能将流拍。',
        'forestConfirm',auction.leader?'确认成交':'确认流拍',step);
      if(early&&stage==='free')return confirm('提前结束自由交流？','未完成的交易将取消，随后开始捕食。',
        'forestConfirm','进入捕食',step);
      const p=people.find(q=>q.id===actor);
      if(stage==='retry'&&!p.defended)return confirm('确认放弃本次捕食？',
        num(p.seat)+' 号本段没有迎战过，将因饥饿失去 '+n+' 点生命。','forestConfirm','确认放弃',step);
    }
    return perform('forest',{op:'advance',match,step});
  }
  if(phone&&s?.forest&&act.startsWith('fp')){
    const {match,step}=s.forest;
    const send=(op,fields={})=>{
      if(!op)return paint(state);
      // A double tap on one reaction must not also answer the next hit.
      if(['react','skip','move'].includes(op)){
        const now=performance.now();
        if(now-click.lastForestSubmit<320)return;
        click.lastForestSubmit=now;
      }
      const nonce=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
      return perform('forest',{op,...fields,match,step,nonce});
    };
    return forestPhoneAction(s,dataset,send,notify);
  }
  if(phone&&s?.star&&act.startsWith('sw')){
    // Adding the last special mine can put the submit button under the same finger.
    if(act==='swAdd')click.mineAdded=Date.now();
    if(act==='swMine'&&Date.now()-click.mineAdded<350)return;
    const send=(op,fields={})=>op?perform('star',{op,...fields,expectedVersion:s.version}):paint(state);
    return phoneAction(notes.withNotes(s),dataset,send,notify);
  }
  if(['build','bonus','skill','bag','logs','effect','scan','trade','use','rocket','vote','donate','juice'].includes(act)){
    if(!s?.sheet)return;
    if(modal.open)drafts.hold();
    if(drafts.restore(act,act==='build'?'':id)){
      if(act==='build'&&id){spawnChoice(id);play.tally()}
      editVersion=s.version;tick();return;
    }
    const showBirthMap=act==='build'&&modal.open&&modal.dataset.kind==='advice';
    const [title,html,kind]=play.panes(act,s,id);
    dialog(title,html,kind||'sheet',act==='skill'?'skill':'');
    drafts.mark(act,act==='build'?'':id);
    if(act==='build'){
      if(showBirthMap)$('#build .birth-map').open=true;
      spawnChoice($('#build').elements.location.value);play.tally();
    }
    return;
  }
  switch(act){
    case 'avatar':case 'faceTab':{
      const current=me()?.avatar||$('#join [name=avatar]')?.value;
      dialog('选择头像',facePicker(current,id),'avatar');
      if(act==='faceTab')modal.querySelector('[data-act=faceTab][aria-pressed=true]')?.focus({preventScroll:true});
      return;
    }
    case 'pickFace':{
      const face=faceId(id);
      if(s?.me){
        if(face!==faceId(me()?.avatar))await perform('avatar',{avatar:face});
        else modal.close();
      }else{
        const box=$('#join .join-portrait');
        if(box)box.innerHTML=joinFace(face);
        modal.close();
      }
      localStorage.floorAvatar=face;
      return;
    }
    case 'plaza':
      if(!s?.plaza||!plaza||!me())return;
      if(modal.open){drafts.hold();modal.close()}
      return dialog('语音广场',plazaPanel(),'plaza');
    case 'journey':return openJourney(s);
    case 'home':{
      const wasHome=!reference.open&&!modal.open;
      reference.close();drafts.hold();modal.close();
      if(s.star?.review)playback.action('srTab','rank');
      if(wasHome)window.scrollTo(0,0);
    }
      return;
    case 'drawHistory':if(s.sheet?.lastDraw)return dialog('本轮抽取结果',reveal(s),'draw');return;
    case 'drawSeat':{
      if(!s.initiative?.pending||myCard(s))return;
      if(s.twins)return perform('twin',{op:'draw',back:Number(id)});
      return perform('initiative',{back:Number(id),round:s.round,expectedVersion:s.version});
    }
    case 'fillOrder':{
      const waiting=s.players.filter(p=>!p.bot&&!s.initiative.revealed.some(row=>row.seat===p.seat));
      return confirm('代抽剩余顺位卡',waiting.map(p=>num(p.seat)).join('、')+' 号还没抽，其他人的顺位不变。','fillOrderOK','代抽剩余顺位');
    }
    case 'fillOrderOK':return perform('initiative',{fill:true,round:s.round,expectedVersion:editVersion});
    case 'stepItem':items.stepItem(s,id);return paint(s);
    case 'itemsDone':{
      const draft=items.selection(s),choice=opportunity(s,'items',draft);
      if(choice)return dialog('确认道具',skillCheck(s,choice,'acceptItems','不安排果汁，提交'),'confirm');
      return perform('items',{...draft,expectedVersion:s.version});
    }
    case 'acceptItems':
      if(s.phase!=='items'||editVersion!==s.version)throw Error('道具已更新，请重新确认');
      return perform('items',{...items.selection(s),expectedVersion:editVersion});
    case 'acceptMove':{
      if(!pendingMove||s.phase!=='turn'||pendingMove.version!==s.version||editVersion!==s.version)
        throw Error('行动已更新，请重新选择路线');
      return sheet(pendingMove.data);
    }
    case 'stageDrinks':{
      if(drafts.restore('stageDrinks')){editVersion=s.version;tick();return}
      dialog('安排果汁',items.stageDrinks(s),'sheet');drafts.mark('stageDrinks');return;
    }
    case 'collect':{
      if(s.sheet?.over||s.sheet?.loot.choose||s.sheet?.loot.gold)return click({act:'bag'});
      return modal.close();
    }
    case 'addBot':case 'fillBots':return perform(act,{expectedVersion:s.version});
    case 'botAct':return perform('botAct',pos);
    case 'roll':{
      if(s.phase!=='dice'||s.checks.dice.result)return;
      if(host&&!s.players.find(p=>p.seat===s.current)?.bot)return confirm('由房主代投','请先确认 '+num(s.current)+' 号无法在手机投骰。本瓶只会结算一次。','rollFor','代为投骰',s.checks.dice.id);
      return perform('roll',{id:s.checks.dice.id,expectedVersion:s.version});
    }
    case 'rollFor':return perform('roll',{id,expectedVersion:editVersion});
    case 'toggleCheers':localStorage.floorCheers=ui.cheerOn()?'off':'on';ui.showCheers();return notify(ui.cheerOn()?'点赞弹幕已开启':'本屏已隐藏点赞弹幕');
    case 'cheer':{
      if(Date.now()<likeAfter)return;
      likeAfter=Date.now()+1500;
      await request(api+'/action',{type:'cheer'},token);
      const b=$('.like-key');if(b){b.classList.add('cheered');b.lastChild.textContent='已赞';setTimeout(()=>{b.classList.remove('cheered');b.lastChild.textContent='点赞'},1350)}
      return;
    }
    case 'sound':return sound.toggle();
    case 'itemRule':return showItemRule(id);
    case 'book':
      dialog('职业版规则手册',play.rulebook(id),'book');
      topPanel().dataset.section=id||'';
      return;
    case 'plusGene':case 'minusGene':{
      const el=modal.querySelector('.gene-set [name="'+id+'"]');
      if(act==='plusGene')el.stepUp();else el.stepDown();
      el.dispatchEvent(new Event('input',{bubbles:true}));return;
    }
    case 'cast':return sheet({op:'vote',level:id});
    case 'clearJuice':
      if(s.phase==='items'){drafts.clear();items.changeDrink(s);modal.close();return paint(s)}
      return sheet({op:'juice',cancel:true});
    case 'swapUse':{
      const action=play.swapUseAction(s);
      if(!action)return;
      return action.act?click(action):sheet(action);
    }
    case 'passSwapUse':case 'cancelGift':return sheet({op:act});
    case 'recycle':return confirm('回收 1 张道具？','从已消耗的道具中随机抽取。'+(s.sheet.weight>=s.sheet.load&&!s.sheet.bag.includes('次元口袋')?'装不下也会用掉本轮机会。':''),'recycleOK','确认回收');
    case 'recycleOK':return sheet({op:'recycle'});
    case 'dogOK':
      if(s.sheet?.job!=='驯兽师'||modal.dataset.kind!=='confirm'||editVersion!==s.version)
        throw Error('行动已更新，请重新选择猎犬目的地');
      return sheet({op:'skill',room:id});
    case 'accept':case 'reject':return sheet(tradeResponse(s,act,id,tradeId));
    case 'air':return sheet({op:act,round:+id});
    case 'ground':return sheet({op:'take',item:id});
    case 'discard':{
      const x=s.sheet;
      const consequence=x.location==='202'?'其他玩家可直接拾取。':
        x.loot.remaining!==undefined?'会混入本房牌堆。':'会留在当前房间。';
      return confirm('丢弃 1 张'+id+'？',consequence,'discardOK','丢弃',id);
    }
    case 'discardOK':return sheet({op:'discard',item:id});
    case 'gold':return confirm('使用 1 根金条？','查看全部道具，额外拿 1 张非金条牌。不占抽卡次数。','goldOK','使用金条');
    case 'goldOK':return sheet({op:'gold'});
    case 'reload':return location.reload();
    case 'chooseGame':{
      const game=getGame(id);
      if(!game||game===chosen)return;
      window.history.replaceState(null,'',homePath(game));
      home(game);
      $('.game-choice[aria-pressed=true]').focus({preventScroll:true});
      return;
    }
    case 'create':return dialog('创建房间 · '+chosen.name,createForm(chosen),'create');
    case 'revealPass':return togglePassword((topPanel().open?topPanel():root).querySelector('input[name=password]'));
    case 'leaveScreen':sessionStorage.removeItem(key);location.replace('/screen');return;
    case 'full':
      if(document.fullscreenElement)return document.exitFullscreen();
      if(document.documentElement.requestFullscreen)return document.documentElement.requestFullscreen();
      return notify('当前浏览器不支持全屏');
    case 'archives':return archives();
    case 'undo':case 'redo':{
      const label=act==='undo'?'撤销':'重做';
      const target=act==='undo'?s.undoLabel:s.redoLabel;
      if(!target)return;
      return confirm(label+'上一步',label+'「'+target+'」？全员进度都会改变'+(s.gameId!==ESCAPE_HUNT?'。':'，计时将暂停。'),act==='undo'?'applyUndo':'applyRedo','确认'+label);
    }
    case 'applyUndo':case 'applyRedo':{
      if(s.gameId===STARWAR)starUI.paused=true;
      if(s.gameId===SPORTS)sportUI.paused=true;
      await perform(act==='applyUndo'?'undo':'redo');
      return notify('已'+(act==='applyUndo'?'撤销':'重做')+'，请核对进度');
    }
    case 'close':{
      const el=topPanel();
      if(el===modal&&phone)drafts.hold();
      el.close();
      return;
    }
    case 'guide':return dialog(phone?'说明书':'主持台说明书',guide(Number(id)||0,phone,s),'guide');
    case 'map':{
      dialog('九层剖面图',view.mapPage(s,phone),'map');
      if(id)reference.querySelector('[data-map-room="'+id+'"]')?.click();
      return;
    }
    case 'floor':return dialog(id+' · 楼层详情',view.floorPage(id,s,host),'floor');
    case 'mark':{
      if(!floors.includes(id))return;
      const set=new Set(s.flags);if(!set.delete(id))set.add(id);
      await perform('publish',{...pos,flags:[...set]});return notify('已更新全场楼层标记');
    }
    case 'localVoice':{
      if(!host||!cfg.localVoice||!s.plaza)return;
      dialog('手机开麦','<p>正在准备开麦二维码…</p>','localVoice');
      try{
        cfg.voice=await request(api+'/local-https',{},token);
        if(modal.open&&modal.dataset.kind==='localVoice')dialog('手机开麦',view.voiceInvite(cfg.voice,code),'localVoice');
      }catch(e){
        if(modal.open&&modal.dataset.kind==='localVoice')dialog('手机开麦','<p>'+esc(e.message)+'</p>'+btn('localVoice','重试','secondary'),'localVoice');
      }
      return;
    }
    case 'voiceMode':
      if(host&&cfg.voice)return dialog('手机开麦',view.voiceInvite(cfg.voice,code,id==='test'),'localVoice');
      return;
    case 'qr':return dialog('扫码入座或回座',view.qrLarge(invite())+
      (host&&s.plaza&&cfg.localVoice?btn('localVoice','手机开麦','text','lock'):''),'qr');
    case 'copy':
      try{await navigator.clipboard.writeText(invite());notify('已复制入房链接');if(modal.open)modal.close()}
      catch{dialog('入房链接','<input readonly value="'+esc(invite())+'">');modal.querySelector('input').select()}
      return;
    case 'changeRoom':
      closePrivate();state=null;
      render(view.entry('',localStorage.floorName||'',localStorage.floorAvatar));
      $('#join [name=code]').focus();return;
    case 'recover':{
      const f=$('#join [name=code]');
      if(f&&!f.reportValidity())return;
      const room=f?.value||code;
      if(room&&!await saved(room)){
        const pass=$('#join [name=password]');
        if(pass&&!pass.reportValidity())return;
        if(pass||guest?.room!==room)await authorizeSeat(room,pass?.value);
        return rec.inspect(room,$('.launch'),true);
      }
      return;
    }
    case 'pin':return rec.secret();
    case 'claim':return rec.select(seat);
    case 'apply':return rec.apply(seat);
    case 'review':return rec.review();
    case 'deny':return perform('recovery',{id,approve:false});
    case 'seat':return perform('seat',{seat:Number(id)});
    case 'ready':return perform('ready',{ready:!me().ready});
    case 'remove':{
      const player=s.players.find(p=>p.id===id);
      if(!player)return;
      return confirm('移出 '+num(player.seat)+' 号 · '+player.name+'？',player.bot?'将空出这个座位。':getGame(s.gameId).id!==ESCAPE_HUNT?'原回座码将失效。':'该玩家的笔记会被删除，原回座码也会失效。','removeOK','确认移出',id);
    }
    case 'removeOK':return perform('remove',{id});
    case 'leave':return confirm('离开房间',getGame(s.gameId).id!==ESCAPE_HUNT?'离开后会释放你的座位。':'离开后会释放你的座位并删除你的私人笔记。','leaveOK','离开');
    case 'leaveOK':return perform('leave');
    case 'sortScan':{
      if(!s.sheet?.scan||!modal.querySelector('.gp-scan'))return;
      const el=modal.querySelector('.dialog-body');
      el.innerHTML=play.panes('scan',s,id)[1];return;
    }
    case 'saveScan':{
      if(!s.sheet?.scan||!modal.querySelector('.gp-scan'))return;
      memo();
      if(recordScan()){
        clearTimeout(noteTimer);
        await saveNotes($('#notes'));
        notify('已记入第 '+s.round+' 轮笔记');
      }
      return;
    }
    case 'noteSeat':memo();focusPlayer(Number(id));return;
    case 'jobInfo':{
      const card=phone&&s?.me&&play.publicSkill(s,id);
      if(!card)return;
      jobInfo.dataset.job=id;
      jobInfo.innerHTML='<div class="dialog-head"><h2 id="job-title">'+esc(id)+'</h2>'+
        '<button type="button" class="square" data-close-job aria-label="关闭" autofocus>'+icon('close')+'</button></div>'+
        '<div class="dialog-body">'+card+'</div>';
      jobInfo.showModal();
      jobInfo.scrollTop=0;
      return;
    }
    case 'private':return memo();
    case 'public':return dialog('公示',view.publicInfo(s),'public');
    case 'starNotes':{
      if(!s?.star?.self?.notebook)return notify('请重启主持台以启用星图笔记');
      dialog('星图笔记',notes.open(id),'starNotes');
      notes.draw(s);
      return;
    }
    case 'starItem':{
      if((s?.gameId??chosen?.id)!==STARWAR)return;
      const content=itemGuide(id);
      if(!content)return;
      showRulePanel('道具图解',content,phone&&!!s?.star);
      return tick();
    }
    case 'sportLineup':{
      const lineup=sportPlayback.lineup??s;
      if(lineup.sport?.runners?.length)return dialog('本场阵容',sportIntro(lineup,phone,{static:true}),'sportLineup');
      return;
    }
    case 'sportSkip':return sportPlayback.skip();
    case 'sportGuide':return dialog('胡闹运动会 · 规则',sportRulebook(s),'sportGuide');
    case 'sportLog':return dialog('赛况与记录',sportLog(s),'sportLog');
    case 'sportSetup':return dialog('比赛设置',sportSetup(s),'sportSetup');
    case 'sportInfo':return dialog('运动员',sportDetails(s,+id),'sportInfo');
    case 'sportPreview':return dialog('赛道预览',sportPreview(s),'sportPreview');
    case 'sportTile':{
      if(modal.open&&modal.dataset.kind==='sportPreview'){
        for(const tile of modal.querySelectorAll('[data-pos]'))tile.classList.toggle('sp-previewing',tile.dataset.pos===id||tile.dataset.tile==='portal:'+id);
        modal.querySelector('.sp-map-caption').innerHTML='<b>第 '+id+' 格</b>'+sportTile(s,+id);
        return;
      }
      dialog('第 '+id+' 格',sportTile(s,+id),'sportTile');
      modal.dataset.pos=id;
      return;
    }
    case 'sportDraft':return perform('sport',{op:'draft',id:+id,expectedVersion:editVersion});
    case 'sportSelect':{
      const list=sportUI.chosen,max=s.players.length===2?2:1;
      if(list.includes(+id))list.splice(list.indexOf(+id),1);
      else if(list.length===max&&max===2)return notify('先点选一位取消，再换人');
      else {if(max===1)list.length=0;list.push(+id)}
      return paint(s);
    }
    case 'sportPick':return perform('sport',{op:'pick',ids:sportUI.chosen,expectedVersion:s.version});
    case 'sportChoose':return perform('sport',{op:'choose',value:id,expectedVersion:s.version});
    case 'sportAuto':{
      const task=botTask(s);
      if(!task)return confirm('代行一步','主持台将替当前玩家做一次选择。','sportAutoOK','确认代行');
      sportUI.paused=true;
      return perform('sport',{...task,speed:sportUI.speed});
    }
    case 'sportAutoOK':return perform('sport',{op:'auto',speed:sportUI.speed});
    case 'sportNext':return perform('sport',{op:'next'});
    case 'sportPause':sportUI.paused=!sportUI.paused;return paint(s);
    case 'sportSpeed':sportUI.speed=nextSpeed(sportUI.speed);return paint(s);
    case 'starGuide':return dialog('星际之战 · 规则与道具',starGuide(s),'starGuide');
    case 'starLog':return dialog(phone?'战况':'对局记录',starLog(s),'starLog');
    case 'starBag':return phone&&s.star?.self&&dialog('我的背包',starBag(s),'starBag');
    case 'starMore':return dialog('更多','<div class="swp-more-actions">'+btn('stAudio','音乐与音效','secondary','settings')+
      btn('cheer','点赞','secondary like-key','like')+btn('pin','回座码','secondary','lock')+'</div>','starMore');
    case 'saPause':starUI.paused=!starUI.paused;return paint(s);
    case 'saSpeed':starUI.speed=nextSpeed(starUI.speed);return paint(s);
    case 'saStep':{
      clearTimeout(robotTimer);starUI.paused=true;
      if(!starTask(s))return paint(s);
      return starStep(s);
    }
    case 'starStart':{
      const {resources,discussion,actions}=view.starLobbySummary(s);
      const rules='最多 4 轮，'+resources+'。'+discussion+'。'+actions;
      if(s.players.every(p=>p.bot))return confirm('开始人机演示',s.players.length+' 位人机。'+rules+'主持台可暂停、单步或加速，请保持此页打开。','starBegin','开始演示');
      const waiting=s.players.filter(p=>!p.ready).length;
      return confirm('开始星际之战',s.players.length+' 人入座，'+(waiting?waiting+' 人还未准备。':'全员已准备。')+
        rules+'开局后无法新增玩家。'+(s.players.some(p=>p.bot)?'请保持主持台打开，人机会自动行动。':''),'starBegin','确认开局');
    }
    case 'starBegin':return perform('star',{op:'start'});
    case 'starAdvance':return perform('star',{op:'advance'});
    case 'starSkip':return confirm('由房主代行',skipWarning(s.star),'starSkipOK','确认代行');
    case 'starSkipOK':return perform('star',{op:'skip'});
    case 'history':return dialog('回合记录',view.history(s,true),'history');
    case 'settings':
      dialog('房间设置',settings(prefs,s),'settings');
      refreshSeats=bindSettings(modal.querySelector('#settings'));return;
    case 'start':case 'demo':{
      return dialog(act==='demo'?'体验主持流程':'确认开局',startSummary(prefs,s.players,act==='demo',s.capacity),'confirm');
    }
    case 'begin':return perform(id,startOptions(prefs,id==='demo',s.players.length));
    case 'publish':return dialog('编辑公示',view.publish(s),'publish');
    case 'order':order=s.order.slice();return dialog('调整本轮顺序',view.editOrder(s,order),'order');
    case 'up':case 'down':{
      const i=Number(id),j=i+(act==='up'?-1:1);
      if(j<0||j>=order.length)return;
      [order[i],order[j]]=[order[j],order[i]];
      modal.querySelector('.dialog-body').innerHTML=view.editOrder(s,order);return;
    }
    case 'reorder':if(phone)return sheet({op:'order',order});return perform('order',{...pos,order});
    case 'pause':case 'resume':case 'extend':return perform(act,pos);
    case 'discussion':
      if(!s.discussion)return;
      return perform('discussion',{...pos,expectedVersion:s.version,ready:!s.discussion.confirmed.includes(s.sheet.seat)});
    case 'done':
      if(s.guided){
        confirmPos=pos;
        return dialog('确认本轮行动',endChoices(s),'confirm');
      }
      return perform('done',pos);
    case 'doneOK':
      await perform('done',{...confirmPos,expectedVersion:editVersion});
      if(state?.plaza&&!state.swapPending&&!ui.needsSwapReply(state)&&state.phase==='turn'&&state.round===s.round&&state.sheet?.plan?.vote&&
         state.finished.includes(me()?.seat)&&!reference.open&&!modal.open)return click({act:'plaza'});
      return;
    case 'advance':
      if(s.phase==='playback'){
        if($('.rc-reader .rc-stage'))return confirm('提前结束本段播放？','手机操作将开始计时。已播结果可回看。','advanceOK',advanceText(s));
        return perform('advance',pos);
      }
      if(s.phase==='items'){
        const c=s.checks.items,missing=c.required.filter(n=>!c.confirmed.includes(n));
        return missing.length?confirm(missing.join('、')+' 号未确认道具','按预选结算，没选就不用。0 血玩家可能因此变成暗影。','force','按预选结算'):
          confirm('确认使用道具','按所选数量使用道具。果汁逐瓶投骰后判定生死。','advanceOK','结算道具');
      }
      if(s.phase==='rations'){
        const c=s.checks.rations,missing=c.required.filter(n=>!c.confirmed.includes(n));
        return missing.length?confirm(missing.join('、')+' 号未确认水粮','只代交未确认玩家的水粮，每人最多各 1 张。','force','代交并结算'):
          confirm('结算水粮？','将按每个人的选择扣除水粮。','advanceOK','结算水粮');
      }
      if(s.phase==='dice'){
        if($('.rt-rolling')?.getAnimations({subtree:true}).some(a=>a.playState==='running'&&a.effect.getTiming().iterations!==Infinity))return notify('请等骰子落定');
        return perform('advance',pos);
      }
      if(s.guided&&s.phase==='talk'&&s.checks.warning)return confirm('还有玩家未就绪',s.checks.warning+'继续后，未加点的玩家将从 103 出发，武力 3、速度 3、负重 4。超重仍需先整理背包。','force','仍要推进');
      if(s.checks?.openingPending)return confirm('锁定加点和出生房？','先结算同房战斗，再抽第 1 轮顺位卡。','advanceOK','结算并公示');
      if(s.swapPending){
        if(s.checks.warning?.includes('回牌'))return confirm('随机代交？','将从对方原背包随机交出 1 张非垃圾道具，交换后无法撤回。','force','随机代交');
        if(s.checks.warning?.includes('新道具'))return confirm('跳过使用？','玩家将保留新道具，放弃这次使用机会。','force','跳过使用');
        return notify('等待确认');
      }
      if(s.guided&&s.phase==='turn'&&done(s)){
        return confirm('开始八步结算',s.checks.interactive?'播放到需确认的步骤时，玩家在手机上选择。':'结果将在大屏公示。','advanceOK','开始结算');
      }
      if(s.discussion&&s.discussion.total>s.discussion.confirmed.length)
        return confirm('提前结束讨论？','还有 '+(s.discussion.total-s.discussion.confirmed.length)+' 人未结束，未确认的交易将取消。','advanceOK','进入行动');
      if(s.phase==='turn'&&!done(s)&&!s.demo)return confirm(num(s.current)+' 号尚未确认','代为确认会结束该玩家本次行动。请先与本人核对。','force','代为确认');
      if(s.phase==='review')return confirm('确认第 '+s.round+' 轮结算','请核对'+(s.guided?'全员血量和毒气楼层':'公示内容和分数')+'，确认后保存本轮记录。','advanceOK',advanceText(s));
      return perform('advance',{...pos,force:s.demo});
    case 'force':case 'advanceOK':return perform('advance',{...confirmPos,force:act==='force'});
    case 'reset':
      if(s.twins)return confirm('返回大厅','保留地图设置和真人座位。移除人机并清空本局进度和回放，返回后不能撤销。','resetOK','确认返回');
      if(s.forest){
        const seats=s.players.some(p=>p.bot)?'保留真人座位，移除所有人机。':'保留当前座位。';
        return confirm('返回大厅',seats+'本局身份、排名、笔记和战报将清空，返回后不能撤销。','resetOK','确认返回');
      }
      return confirm('返回大厅','真人座位会保留。换座、增删成员或开新局前，可撤销这次返回并恢复本局。','resetOK','确认返回');
    case 'resetOK':return perform('reset');
  }
}
document.addEventListener('click',e=>{
  if(state?.gameId===ESCAPE_HUNT)escapeSound.prime();
  if(state?.gameId===STARWAR&&!e.target.closest('[data-act]'))starSound.prime();
  const start=e.target.closest('[data-birth],[data-start-room]');
  if(start){
    const id=start.dataset.birth||start.dataset.startRoom;
    if(state?.twins)lock(()=>click({act:'twinRoom',room:id}));
    else if(start.closest('#build')&&spawn.includes(id)){spawnChoice(id);play.tally()}
    else lock(()=>click({act:!start.closest('#build')&&spawn.includes(id)?'build':'map',id}));
    return;
  }
  const b=e.target.closest('[data-act]');
  if(b&&!b.disabled)lock(()=>click(b.dataset));
});
// Scouting can reduce the budget after the player closes the options sheet.
document.addEventListener('invalid',e=>{
  const sheet=e.target.closest('.tw-options');
  if(sheet&&!sheet.open)sheet.showModal();
},true);
document.addEventListener('submit',e=>{
  e.preventDefault();const f=e.target,fd=new FormData(f),d=Object.fromEntries(fd);
  if(state?.gameId===ESCAPE_HUNT)escapeSound.prime();
  lock(async()=>{
    if(f.matches('[data-twin-form]')){
      if(!state?.twins||f.dataset.step!==String(state.twins.step)||f.querySelector('button.primary').disabled)return;
      const options=f.querySelector('.tw-options[open]');
      if(options){options.close();return}
      await perform('twin',twinSubmission(f,d));
      window.scrollTo(0,0);return;
    }
    if((f.dataset.sheet!==undefined||f.id==='move')&&f.querySelector('button.primary')?.disabled)return;
    if(f.id==='juice'&&state.phase==='items'){
      drafts.clear();items.changeDrink(state,play.sheetData(f,fd));modal.close();paint(state);
      if(play.moreDrinks(state,items.selection(state).choices))return click({act:'stageDrinks'});
      return;
    }
    if(f.id==='ration')return perform('ration',{water:fd.has('water'),food:fd.has('food'),expectedVersion:state.version});
    if(f.id==='skill'&&play.dogNeedsSpace(state.sheet)){
      if(editVersion!==state.version)throw Error('行动已更新，请重新选择猎犬目的地');
      return confirm('负重已满，仍派往 '+d.room+'？','普通物资装不下，空手返回也会消耗 1 次。','dogOK','仍要派出',d.room);
    }
    if(f.id==='move'){
      const data=play.sheetData(f,fd),choice=opportunity(state,'move');
      if(!choice)return sheet(data);
      pendingMove={version:state.version,data};
      const dest=data.path.at(-1)||state.sheet.location;
      return dialog('确认移动',skillCheck(state,choice,'acceptMove','按原路线到 '+dest),'confirm');
    }
    if(f.dataset.sheet!==undefined)return sheet(play.sheetData(f,fd));
    if(f.id==='claim'||f.classList.contains('approve-seat'))return rec.submit(f,d);
    if(f.id==='sport-start'){
      sportSound.begin();
      try{await perform('sport',{op:'start',...readSportSettings(f.elements)})}
      catch(error){if(!state?.sport)sportSound.dispose();throw error}
      return;
    }
    if(f.id==='new-room'){
      if(d.gameId!==chosen.id||!canCreate(chosen,cfg))throw Error('请刷新后重新选择游戏。');
      const room=await request('/api/rooms',{gameId:d.gameId,password:d.password});
      localStorage.setItem(pathKey('host',room.code),room.token);
      localStorage.floorLast=room.code;location.href='/host/'+room.code;return;
    }
    if(f.id==='watch'){
      // Unlock audio during the gesture. A full navigation would throw that
      // permission away before the projector received its first event.
      sound.prime();escapeSound.prime(false);
      const result=await request('/api/rooms/'+d.code+'/access',{purpose:'screen',password:d.password});
      if(!f.isConnected)return;
      code=d.code;key=pathKey('screen',code);api='/api/rooms/'+code;token=result.token;
      if(token)sessionStorage.setItem(key,token);
      else sessionStorage.removeItem(key);
      f.reset();
      window.history.replaceState(null,'','/screen/'+code);
      awaitingScreen=false;
      void connect();return;
    }
    if(f.id==='join'){
      if(await saved(d.code))return;
      await authorizeSeat(d.code,d.password);
      if(await rec.inspect(d.code,$('.launch')))return;
      accept(d.code,await guestRequest('/api/rooms/'+d.code+'/join',{name:d.name.trim(),avatar:faceId(d.avatar)}));
    }else if(f.id==='notes'){
      clearTimeout(noteTimer);await saveNotes(f,true);
    }else if(f.id==='settings'){
      const data=readSettings(f,state.players);
      if(data.capacity<state.players.length)throw Error('已有 '+state.players.length+' 人入座，请提高人数上限。');
      await perform('settings',data);
      notify('房间设置已保存');
    }else if(f.id==='publish'){
      await perform('publish',{...locationFields(state),notice:d.notice,flags:fd.getAll('flag'),scores:state.guided?[]:state.players.map(p=>({seat:p.seat,score:Number(d['score'+p.seat])}))});
      notify('已公示');
    }
  });
});
document.addEventListener('change',e=>{
  if(state?.twins&&e.target.form?.hasAttribute('data-twin-form')){
    if(e.target.form.id==='build')play.tally();
    twinInput(state,e.target);
  }
  if(e.target.matches('.fg-pair select'))updatePair(e.target.closest('.fg-pair'));
  if(e.target.matches('.sp-setup input:is([name=rounds],[name=circuit])'))updateCircuit(e.target.form);
  if(e.target.matches('[data-sr-range]'))playback.action('srSeek',e.target.value);
});
document.addEventListener('input',e=>{
  if(state?.twins&&e.target.name==='bid'&&e.target.form?.id==='tw-move')twinInput(state,e.target);
  if(e.target.dataset.volume)return (state?.gameId===ESCAPE_HUNT?escapeSound:state?.gameId===FOREST?forestSound:state?.gameId===SPORTS?sportSound:starSound).input(e.target);
  if(e.target.matches('[data-sr-range]'))return playback.action('srScrub',e.target.value);
  if(phone&&e.target.dataset.fn)return forestNotes.input(e.target);
  if(phone&&e.target.dataset.sn)return notes.input(e.target);
  if(e.target.closest('.gene-set')){
    play.tally();
    if(state?.twins)twinInput(state,e.target);
  }
  if(e.target.name==='code'&&['watch','join'].includes(e.target.form?.id)){
    const input=e.target.form.elements.password;
    if(input){
      input.required=false;
      input.placeholder='未设置可留空';
      input.value='';
    }
    guest=null;
  }
  if(e.target.name==='removePassword'){
    const input=e.target.form.elements.password;
    input.disabled=input.nextElementSibling.disabled=e.target.checked;
    if(input.disabled)input.value='';
  }
  if(e.target.id==='find-rule')play.findRule(e.target);
  const form=e.target.form;
  if(form?.id==='notes'&&['notes','job'].includes(e.target.name)){
    try{sessionStorage.setItem(draftKey(state),JSON.stringify({notes:form.elements.notes.value,base:state.private.notes}))}catch{}
    form.dataset.dirty='1';noteStatus(form,'dirty');
    clearTimeout(noteTimer);noteTimer=setTimeout(()=>saveNotes(form,true),650);
  }
});
modal.addEventListener('cancel',()=>{if(phone)drafts.hold()});
modal.addEventListener('close',()=>{if(!modal.open){refreshSeats=null;picker.close();showOpeningAdvice()}});
reference.addEventListener('close',()=>{
  if(reference.open)return;
  if(phone&&reference.dataset.kind==='starNotes')void notes.flush();
  if(phone&&reference.dataset.kind==='forestNotes')void forestNotes.flush();
  reference.replaceChildren();
  showOpeningAdvice();
});
picker.addEventListener('close',()=>{if(!picker.open){picker.replaceChildren();picker.onclick=null}});
jobInfo.addEventListener('click',e=>{
  if(e.target===jobInfo||e.target.closest('[data-close-job]'))jobInfo.close();
});
jobInfo.addEventListener('close',()=>{
  if(jobInfo.open)return;
  jobInfo.replaceChildren();
  delete jobInfo.dataset.job;
});
reference.addEventListener('cancel',e=>{
  if(reference.dataset.kind==='personal'&&$('#notes')?.dataset.dirty){
    e.preventDefault();lock(()=>click({act:'close'}));
  }
});
function shield(){
  escapeSound.cancel();
  starSound.cancel();
  huntMotion.cancel();
  sportPlayback.skip();
  if(phone)playback.pause();
  if(phone&&state?.star)void notes.flush();
  if(phone&&state?.forest)void forestNotes.flush();
  if(reference.open&&reference.dataset.kind==='personal'&&$('#notes')?.dataset.dirty){
    clearTimeout(noteTimer);void saveNotes($('#notes'),true);
  }
  itemRule.close();jobInfo.close();picker.close();reference.close();
  if(phone)drafts.hold();
  if(phone&&state?.forest){concealForest();paint(state)}
  if(['twinBuild','draw','sheet','order','confirm','starBag'].includes(modal.dataset.kind)&&phone){modal.replaceChildren();modal.close()}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)shield();else if(code)connect()});
window.addEventListener('pagehide',shield);
window.addEventListener('pageshow',e=>{if(e.persisted)connect()});
window.addEventListener('online',connect);
async function initMusic(){
  try { music=(await import('./screen-music.js')).screenMusic(notify,cfg.build,code); }
  catch { notify('音乐暂不可用，请刷新后重试。'); }
}
async function boot(){
  if(host||watching)sound.wireSound(watching,notify);
  if(phone)ui.wireSwipe(swipeBy);
  cfg=await request('/api/config');skew=cfg.serverTime-Date.now();
  if(!path||path==='index.html'){
    const last=localStorage.floorLast;
    if(last&&/^\d{4}$/.test(last)){
      try{const r=await request('/api/rooms/'+last,undefined,localStorage.getItem(pathKey('host',last)));if(r.me==='host')recent={code:last,gameId:r.gameId}}catch{}
    }
    return home(getGame(new URLSearchParams(location.search).get('game'))||getGame());
  }
  if(code||watching)setInterval(tick,250);
  if(watching&&!code)return screenEntry();
  if(host&&!token){location.replace('/screen/'+code);return}
  if(phone&&(!code||!token))return entry();
  await connect();
}
boot().catch(e=>fail(e.message));
