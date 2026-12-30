import {defaultForestRules} from './forest-rules.js';
import {durationLabel} from './match-clock.js';
import {forestScreen} from './forest-screen.js';
import {forestPhone} from './forest-phone.js';
import {defaultStarRules} from './star-rules.js';
import {starAudioButton} from './star-audio.js';
import {sportAudioButton} from './sport-audio.js';
import {escapeAudioButton} from './escape-audio.js';
import {forestAudioButton} from './forest-audio.js';
import {passwordField,roomField} from './access.js';
import {starDesk,starFinal} from './star-desk.js';
import {starPhone,starPocket} from './star-phone.js';
import {getGame,STARWAR,ESCAPE_HUNT,SPORTS,FOREST} from './games.js';
import {sportSummary} from './sport-settings.js';
import {sportsView} from './sports.js';
import {cover,homePath} from './game-entry.js';
export {home} from './game-entry.js';
import {DEMO_SEATS,MAX_SEATS,jobsFor} from './seats.js';
import {poolTitle,visibilityTitle} from './match-settings.js';
import {actionBar} from './player-turn.js';
import {stage,dock,playerTimer,publicNow,prepOnly} from './handset.js';
import {journeyLink} from './journey.js';
import {leaderboard} from './standings.js';
import {dealPanel,turnBadge} from './initiative.js';
import {settlement,waitingForHost,publicChanges} from './settlement.js';
import {tradeBanner} from './trade.js';
import {itemsView} from './items.js';
import {notebook} from './notebook.js';
import {ritual} from './ritual.js';
import {dashboard,report,ranking} from './play.js';
import {personalRecap} from './recap-map.js';
import {miniMap} from './atlas.js';
import {btn,icon,esc,num,time,tag,clockControls,rankRule,advanceText,operationName,who,done,seat,floors,publicJobTag,publicJobs} from './shared.js';
import {directory, floorRange, floorList} from './directory.js';
import {atlas as routeAtlas} from './atlas.js';
import {avatar,isShadow,orderSeat,statusBadges,faceTrigger,joinFace} from './avatars.js';

const pin=(n)=>btn('pin','回座码','nav','lock');
export function header(s,host,phone,selected){
  const game=s?getGame(s.gameId):selected;
  const playing=s&&s.phase!=='lobby', twins=s?.map==='twins';
  const audio=twins?null:game?.id===ESCAPE_HUNT?escapeAudioButton:game?.id===FOREST?forestAudioButton:game?.id===SPORTS?sportAudioButton:game?.id===STARWAR?starAudioButton:null;
  if(phone&&s){
    const p=s.players.find(x=>x.id===s.me);
    const shadow=twins?s.twins?.me?.shadow:isShadow(s,p.seat);
    const tools=twins?btn('cheer','点赞','like-key','like')+pin():s.star?.self&&s.phase!=='ended'?starPocket(s):
      (audio?audio(true):'')+btn('cheer','点赞','like-key','like')+pin()+(s.sheet?btn('guide','说明书','nav'):'');
    return '<header class="pocket-bar"><div class="identity">'+faceTrigger(p.seat,shadow,p.avatar)+'<div><small><span class="pocket-room">房间 '+s.code+'</span><span data-compact-clock hidden></span>'+(shadow?'<em class="sh-label">暗影</em>':'')+'</small>'+
      '<h2>'+num(p.seat)+' 号 · '+esc(p.name)+'</h2></div></div><nav>'+
      tools+'</nav>'+statusBadges(s,p.seat)+'</header>';
  }
  const tape=host&&s&&'undoLabel' in s?
    (s.undoLabel?btn('undo','撤销','nav undo','back','title="撤销'+esc(s.undoLabel)+'"'):'')+
    (s.redoLabel?btn('redo','重做','nav redo','back','title="重做'+esc(s.redoLabel)+'"'):''):'';
  const help=twins?btn('twinGuide','规则','nav edged','book'):game?.id===FOREST?btn('forestGuide','规则','nav edged','book'):game?.id===SPORTS?btn('sportGuide','规则','nav edged','book'):game?.id===STARWAR?btn('starGuide','规则','nav edged','book'):game?.id===ESCAPE_HUNT?btn('map','楼层图','nav','map')+btn('guide','说明书','nav edged','book'):'';
  const group=content=>content?'<div class="df-group">'+content+'</div>':'';
  const request=host&&s?.recoveryRequests?.length?btn('review','回座申请 '+s.recoveryRequests.length,'nav df-request','phone'):'';
  const items=s?group(request+tape+
    (playing?btn('qr','回座','nav','qr')+(twins?btn('twinLog','记录','nav','history'):btn(s.forest?'forestLog':s.sport?'sportLog':s.star?'starLog':'history','记录','nav','history'))+(host&&!twins&&game.id===ESCAPE_HUNT&&s.phase!=='ended'?btn('publish','公示','nav','edit'):''):''))+
    group((host?'<a class="nav" href="/screen/'+s.code+'" target="_blank" rel="noopener">'+icon('screen')+'投屏</a>':'')+(!twins&&game.id===ESCAPE_HUNT?btn('sound','开启语音','nav sound'):'')+(audio?audio():'')+
      btn('toggleCheers','','nav square','like','aria-label="开关点赞弹幕" title="开关点赞弹幕"')+
      btn('full','','nav square','full','aria-label="切换全屏" title="切换全屏"'))+
    group(help+(!host?btn('leaveScreen','','nav square','back','title="退出大屏" aria-label="退出大屏"') :''))+(playing&&host&&(!s.forest||s.phase==='ended')?group(btn('reset','回大厅','nav df-return')):''):help;
  const label=s?(twins?'双塔逃生':esc(game.name))+(playing?'<span>房间 '+esc(s.code)+'</span>':''):'客厅主持台';
  const brand='<img src="/logo.svg" width="42" height="42" alt="">'+label;
  const logo=phone?'<span class="brand">'+brand+'</span>':'<a class="brand" href="'+(s?homePath(game):'/')+'">'+brand+'</a>';
  return '<header'+(s?' class="desk-tools"':'')+'>'+logo+(items?'<nav>'+items+'</nav>':'')+'</header>';
}
export function entry(code,name,face){
  const room=code?'<div class="joined-room"><span>房间 <b>'+esc(code)+'</b></span>'+btn('changeRoom','换房间','text')+'</div>'+
    '<input type="hidden" name="code" value="'+esc(code)+'">':roomField();
  return '<main class="phone"><section class="box launch"><div data-join-game aria-live="polite"></div>'+
    (code?'':'<h1>加入房间</h1><p>输入房间号，自动识别游戏。</p>')+'<form id="join" method="post">'+room+passwordField('join')+
    '<div class="join-profile"><div class="join-portrait">'+joinFace(face)+'</div><label>昵称<input name="name" maxlength="12" required enterkeyhint="go" autocomplete="nickname" value="'+esc(name)+'"></label></div>'+
    '<button class="primary">加入房间'+icon('next')+'</button></form>'+btn('recover','找回原座','text gate-recover','back')+'</section></main>';
}
const qr=invite=>'<img class="qr" alt="扫码入座" src="/qr.svg?link='+encodeURIComponent(invite)+'">';
export const qrLarge=invite=>qr(invite)+'<p class="center">'+esc(invite)+'</p>'+btn('copy','复制链接','secondary','copy');
export function voiceInvite(info,room,test=false){
  const target=info.base+(test?'/mic':'/join/'+room);
  return '<section class="lan-guide"><div class="lan-trust"><b>1　首次开麦，在手机上安装证书</b>'+
    '<a class="secondary" download href="/api/voice-ca.cer">'+icon('lock')+'下载公开证书</a>'+
    '<p>用隔空投送或数据线传到手机。只信任这台电脑生成的证书，用完可移除。</p>'+
    '<details><summary>'+esc(info.name)+'</summary><small>SHA-256　'+esc(info.fingerprint)+'<br>有效期至 '+esc(new Date(info.expires).toLocaleDateString('zh-CN'))+'</small></details>'+
    '<details><summary>iPhone 安装与信任</summary><p>进入「设置 → 已下载描述文件」安装，再到「通用 → 关于本机 → 证书信任设置」信任上方证书。请用 Safari 扫码。</p></details>'+
    '<details><summary>安卓手机安装</summary><p>在系统设置中搜索「安装证书」，选「CA 证书」，选择刚传入的文件。用 Chrome 打开扫码地址。</p></details></div>'+
    '<div class="lan-code"><b>2　手机扫码'+(test?'试麦':'进入 '+esc(room))+'</b>'+
    qr(target)+'<small>'+esc(target)+'</small>'+
    btn('voiceMode',test?'显示入座二维码':'先试麦','text','phone','data-id="'+(test?'join':'test')+'"')+
    '</div></section><p class="lan-foot">已入座的玩家切换到 HTTPS 后，用回座码找回原座。</p>';
}
export function starLobbySummary(s){
  const {initialGold,actionPoints,freeSeconds,discussSeconds}=s.starRules??defaultStarRules;
  const resources='初始 '+initialGold+' 金币 · 每轮 '+actionPoints+' 行动点';
  const duration=n=>!n?'不限时':n%60===0?n/60+' 分钟':n<60?n+' 秒':time(n);
  const automatic=s.players.length>0&&s.players.every(p=>p.bot);
  const discussion=automatic?'全人机演示自动结束讨论':
    freeSeconds===discussSeconds?(freeSeconds?'两次讨论各 '+duration(freeSeconds):'两次讨论均不限时'):
    '自由讨论 '+duration(freeSeconds)+' · 埋雷后 '+duration(discussSeconds);
  const timed=['bid','order','mine','claim','shop'].some(key=>(s.starRules??defaultStarRules)[key+'Seconds']>0);
  return {resources,discussion,actions:automatic?'':timed?'行动超时只提醒，仍可继续操作。':'所有行动均不限时。'};
}

function lobbySeats(game,s,cap){
  const limit=game.id===FOREST||s.map==='twins'?cap:game.maxSeats;
  // Preserve occupied high numbers in older saves, then fill low vacancies.
  const seats=new Set(s.players.map(p=>p.seat));
  for(let i=1;seats.size<limit;i++)seats.add(i);
  return [...seats].sort((a,b)=>a-b);
}
const lobbyName=p=>esc(p.bot?p.name.replace(/^人机[·\s]+/,''):p.name);
function lobbyControls(game,s,host,prefs,waiting,cap,cfg){
  const n=s.players.length;
  const playerLink=host?'<a class="text solo-link" href="/join/'+s.code+'" target="_blank" rel="noopener">'+icon('phone')+'在本机打开玩家页</a>':'';
  const available=cfg.playableGames?.includes(game.id);
  const addBots=n<cap?btn('addBot','添加人机','secondary','plus')+
    (cap-n>1?btn('fillBots','补满 '+(cap-n)+' 席','secondary','people'):''):'';
  const roomTools=host?'<div class="bot-tools">'+
    (s.map==='twins'||game.independentBots&&(available||game.id===SPORTS)?addBots:'')+
    btn('settings','房间设置','secondary','settings')+'</div>':'';
  if(s.map==='twins'){
    const r=s.twinRules,bridge=r.auction?'金币集资':r.engineer?'工程师':'不加桥';
    const action=!host?'<p>等待房主开局</p>':n===0?btn('demo','体验 '+cap+' 人演示','secondary jumbo','play'):
      n===1?'<p>再加 1 人即可开始</p>':btn('start',s.players.every(p=>p.bot)?'开始人机演示':'开始游戏','primary jumbo','play');
    return {tools:roomTools,
      settings:'<div class="settings-line"><span>'+icon('map')+'双塔逃生 · 6 轮</span><span>'+bridge+'</span>'+
        (host?'<span>行动 '+time(prefs.turn)+'</span><span>'+(prefs.autoAdvance?'自动推进':'房主推进')+'</span>':'')+'</div>',
      action:action+(n<cap?playerLink:'')};
  }
  if(game.id===FOREST){
    const rules=s.forestRules??defaultForestRules;
    const need=game.minPlayers-n,auto=n>0&&s.players.every(p=>p.bot);
    const message=!available?'请重启主持台以启用对局':
      need>0?'再有 '+need+' 人就能开局':waiting?'等待 '+waiting+' 人准备':host?'':'等待房主开始';
    return {
      tools:roomTools,
      settings:'<div class="settings-line"><span>'+icon('clock')+'交流 '+durationLabel(rules.seconds.free,'分')+
        ' · 捕食 '+durationLabel(rules.seconds.hunt,'分')+'</span><span>'+(!rules.autoAdvance?'房主推进':rules.autoHunt||auto?'自动推进':'捕食由房主确认')+'</span></div>',
      action:(message?'<p>'+message+'</p>':btn('forestStart',auto?'开始人机演示'+icon('play'):'随机分座并开局'+icon('next'),'primary jumbo'))+
        (n<cap?playerLink:'')+(host&&!n&&available?'<small>补满人机后可观看'+(rules.autoAdvance?'自动':'')+'演示</small>':'')
    };
  }
  if(game.id===SPORTS){
    const enough=n>=game.minPlayers;
    return {
      tools:roomTools,
      settings:'<div class="settings-line"><span>'+icon('people')+'2–6 人 · '+(n===2?'双人双将':'轮抽组队')+'</span><span>'+icon('map')+sportSummary(s.sportRules)+'</span></div>',
      action:(host&&enough?btn('sportSetup','开始比赛'+icon('next'),'primary jumbo'):
        '<p>'+(enough?'等待房主开赛':'还需 '+(game.minPlayers-n)+' 人'+(host?'，可添加人机':''))+'</p>')+(n<cap?playerLink:'')
    };
  }
  if(game.id===STARWAR){
    const {resources,discussion}=starLobbySummary(s);
    const bots=s.players.filter(p=>p.bot).length;
    const auto=n>0&&n===bots;
    const launch=!available?'<p>请重启主持台以启用对局。</p>':n&&host?
      btn('starStart',auto?'开始人机演示'+icon('play'):n===1?'开始单人练习':'开始游戏'+icon('next'),'primary jumbo'):
      '<p>'+(n?'等待房主开局':'等待玩家入座')+'</p>';
    return {
      tools:roomTools,
      settings:'<div class="settings-line"><span>'+icon('map')+'12 × 12 星图 · 4 轮争夺</span><span>'+resources+'</span><span>'+icon('clock')+discussion+'</span>'+
        (bots?'<span>'+bots+' 位人机</span>':'')+'</div>',
      action:launch+(n<cap||!auto?playerLink:'')+(host&&!n&&available?'<small>可先补满人机，观看自动演示</small>':'')
    };
  }
  if(game.lobbyOnly)return {
    tools:roomTools,
    settings:'',
    action:'<p>仅开放大厅，暂不能开局。</p>'+(n<cap?playerLink:'')
  };
  if(!host)return {tools:'',settings:'',action:'<p>'+(waiting?'等待玩家准备':n?'等待房主开局':'等待玩家入座')+'</p>'};
  const tools='<div class="bot-tools">'+btn('settings','房间设置','secondary','settings')+
    (n&&prefs.guided?addBots:'')+'</div>';
  const settings='<div class="settings-line"><span>'+icon('map')+'经典地图</span><span>'+icon('clock')+prefs.rounds+' 轮</span>'+
    (prefs.guided?'<span>开局 '+time(prefs.opening)+'</span>':'')+
    (prefs.guided&&prefs.autoAdvance?'<span>自动推进</span>':'')+
    (prefs.guided&&prefs.skipDiscussion?'<span>跳过讨论</span>':'<span>讨论 '+time(prefs.talk)+'</span>')+
    '<span>行动 '+time(prefs.turn)+'</span><span>结算 '+time(prefs.review)+'</span>'+
    (prefs.guided||prefs.jobs?.length?'<span class="visibility-hint">'+poolTitle(prefs,n)+' · '+visibilityTitle(prefs)+'</span>':'')+'</div>';
  const shortfall=prefs.jobs?.length?n-jobsFor(prefs,n).length:0;
  const start=shortfall>0?btn('settings','还需选 '+shortfall+' 个职业','primary jumbo','settings'):
    btn('start','开始游戏'+icon('next'),'primary jumbo');
  const mode=!prefs.guided?'手动计时与公示':prefs.rounds!==6||n<DEMO_SEATS?'练习局':n===MAX_SEATS?'10 人扩展局':'';
  const action=n?start+playerLink+(mode?'<small>'+mode+'</small>':''):
    btn('demo','体验 9 人演示','secondary jumbo','play')+playerLink+(prefs.guided?'<small>入座后可添加人机</small>':'');
  return {tools,settings,action};
}
function lobby(s,host,cfg,invite,prefs){
  const game=getGame(s.gameId);
  const n=s.players.length,cap=s.capacity??game.defaultCapacity,waiting=s.players.filter(p=>!p.ready).length;
  const slots=lobbySeats(game,s,cap).map(id=>{
    const p=seat(s,id),number=num(id);
    const bot=p?.bot&&(s.map==='twins'||game.id===STARWAR||game.id===FOREST);
    const state=!p?'':p.bot?'人机':p.ready?'已准备':'待准备';
    const inside=(p?avatar(id,false,p.avatar):'')+'<b>'+number+'</b><span class="df-name">'+(p?lobbyName(p):'空座')+'</span>'+
      (p?'<em class="'+(bot?'sa-bot':p.ready?'df-ready':'df-wait')+'">'+(bot?icon('screen'):p.ready?icon('check'):'')+state+'</em>':'');
    return p&&host?btn('remove',inside,'person filled','','data-id="'+p.id+'" title="管理 '+number+' 号座位"'):
      '<div class="person'+(p?' filled':'')+'"'+(p?'':' aria-label="'+number+' 号空座"')+'>'+inside+'</div>';
  }).join('');
  const {tools,settings,action}=lobbyControls(game,s,host,prefs,waiting,cap,cfg);
  const status=waiting?'<span class="df-wait">'+waiting+' 人未准备</span>':n?'<span class="df-ready">全员就绪</span>':'';
  const full=n===cap;
  const columns=game.id===FOREST||s.map==='twins'?' style="--seat-columns:'+Math.ceil(cap/2)+'"':'';
  return '<main class="lobby df-lobby" data-game="'+game.id+'"'+(s.map==='twins'?' data-map="twins"':'')+'><div class="left">'+cover(game)+
    '<section class="box crew"><div class="row"><h2>'+icon('people')+'入座 <em>'+n+' / '+cap+'</em></h2>'+status+tools+'</div>'+
    '<div class="slots"'+columns+'>'+slots+'</div>'+settings+'</section></div>'+
    '<aside class="box ticket"><div class="ticket-head">'+tag('房间号')+'<strong>'+s.code+'</strong></div>'+
    '<button class="qr-button" data-act="qr" aria-label="放大入座二维码">'+qr(invite)+'</button>'+
    '<h2>'+(full?'已满员 · 扫码回座':'扫码入座')+'</h2>'+
    (s.passwordRequired?'<div class="ticket-lock">'+icon('lock')+'需房间密码</div>':'')+
    (cfg.lan?btn('copy',esc(cfg.base.replace(/^https?:\/\//,''))+'/join','address','copy','title="复制入座链接"'):'<p class="df-wait">仅本机可加入</p>')+
    (s.plaza&&host&&cfg.localVoice?btn('localVoice','手机开麦','secondary lan-open','lock'):'')+
    '<div class="tear"></div>'+action+'</aside></main>';
}
export function levels(flags=[],large=false){
  return '<div class="levels am-floors'+(large?' enlarged':'')+'">'+floors.map(f=>{
    const on=flags.includes(f), range=floorRange(f);
    return '<button type="button" class="floor'+(on?' flagged':'')+'" data-act="floor" data-id="'+f+'" aria-label="'+f+' '+range+(on?' 已标记':' 查看房间')+'"><b>'+f+'</b>'+
      '<strong class="dir-range">'+range+'</strong><span>'+(on?'标记':'›')+'</span></button>';
  }).join('')+'</div>';
}
export function floorPage(f,s,host){
  if(!floors.includes(f))return mapPage(s);
  const marked=s?.flags?.includes(f);
  return directory(routeAtlas(s,f)+
    floorList(f)+(host&&s&&s.phase!=='lobby'?btn('mark',marked?'取消 '+f+' 的公开标记':'向全场标记 '+f,'primary','map','data-id="'+f+'"'):
    marked?'<span class="dir-marked">已标记</span>':'')+btn('map','返回楼层图','secondary','back'),f);
}
export function mapPage(s,phone=false){
  return directory(routeAtlas(s)+'<div class="dir-label"><b>9 层 · 42 间</b><span>点楼层查看房间</span></div>'+
    levels(s?.flags,true)+(phone?'':'<a class="secondary" href="/guide-map.svg" download="禁闭逃杀-九层通路图.svg">保存高清通路图</a><a class="secondary" href="/map.png" download="禁闭逃杀-九层原图.webp">保存原图</a>'));
}
function deskCue(s,host){
  if(s.initiative?.pending)return '在手机翻牌';
  if(s.checks?.openingPending)return '加点并选出生房';
  if(s.phase==='talk')return s.order.length?'首位 '+num(s.order[0])+' 号':'';
  if(s.phase==='turn'){
    if(s.swapPending)return '';
    if(done(s))return host||s.autoAdvance?'':'等待房主结算';
    const following=s.order[s.order.indexOf(s.current)+1];
    return following?'下一位 '+num(following)+' 号':'最后一位';
  }
  if(!host&&s.phase==='review')return s.checks?.ended||s.round>=s.rounds?'接下来公布排名':'接下来第 '+(s.round+1)+' 轮';
  return '';
}
function clockFace(s,host){
  const paused=s.remaining!==null;
  const prep=prepOnly(s);
  const mode=s.autoAdvance?'<span class="df-auto">'+(paused?'推进已暂停':'自动推进')+'</span>':prep&&paused?'<span>已暂停</span>':'';
  if(s.phase==='playback'){
    const {from,to,next}=s.playback;
    const span=from+1===to?'第 '+to+' 步':'第 '+(from+1)+'–'+to+' 步';
    if(s.autoAdvance)return '<section class="box clockface lb-playing"><div class="lb-clock"><div>'+
      '<div class="df-round"><strong>第 '+s.round+' / '+s.rounds+' 轮</strong>'+mode+'</div>'+
      '<h2>结算 · '+span+'</h2></div><div class="countdown" data-time>--:--</div></div>'+
      (host?'<div class="clockactions">'+clockControls(paused,{extend:false})+btn('advance',advanceText(s)+icon('next'),'primary')+'</div>':
        '<span>接下来 · '+operationName(next)+'</span>')+'</section>';
    return '<section class="box clockface st-ready lb-playing"><div class="lb-clock"><div><strong>第 '+s.round+' / '+s.rounds+' 轮</strong>'+
      '<h2>结算 · '+span+'</h2></div>'+(host?btn('advance',advanceText(s)+icon('next'),'primary'):'<span>接下来 · '+operationName(next)+'</span>')+'</div></section>';
  }
  const turn=s.phase==='turn', waiting=turn&&done(s), locked=waitingForHost(s);
  const controls=locked&&!prep&&!paused&&!s.autoAdvance?'':clockControls(paused,{extend:!locked&&!prep});
  const actor=turn&&!waiting?seat(s,s.current):null;
  const bot=actor?.bot;
  const throwDice=s.phase==='dice'&&!s.checks.dice.result;
  const confirm=['rations','items'].includes(s.phase)?s.checks[s.phase]:null;
  const pending=confirm&&confirm.required.length>confirm.confirmed.length;
  const caution=pending||s.guided&&turn&&!waiting&&!s.demo||s.guided&&s.checks?.warning;
  const next=s.initiative?.pending?btn('fillOrder','代抽剩余顺位','secondary','sort'):
    host&&s.advanceBlocked?btn('advance','待处理背包','secondary df-caution','list'):
    bot?btn('botAct','让人机行动','primary','play'):throwDice?btn('roll',seat(s,s.current)?.bot?'立即投骰':'代 '+num(s.current)+' 号投骰','primary','play'):
    btn('advance',(pending?'提前结算'+(s.phase==='items'?'道具':'水粮'):advanceText(s))+icon('next'),caution?'secondary df-caution':'primary');
  const title=s.swapPending?'等待确认':locked?'全员行动结束':s.guided&&s.phase==='review'?'本轮回顾':
    turn?(waiting?'本轮完成':who(s,s.current)+' 行动中'):stage(s);
  const cue=deskCue(s,host);
  return '<section class="box clockface'+(locked?' st-ready':'')+(turn&&!waiting?' df-turn':'')+'"><div class="lb-clock">'+
    '<div><div class="df-round"><strong>'+(s.demo?'演示 · ':'')+'第 '+s.round+' / '+s.rounds+' 轮</strong>'+
    mode+(cue?'<span>'+cue+'</span>':'')+(locked||prep||s.autoAdvance&&paused?'':'<div class="timing" data-hint role="status"></div>')+'</div>'+
    '<h2'+(actor?.name.length>6?' class="df-long-title"':'')+'>'+title+'</h2></div>'+
    (locked||prep?'':'<div class="countdown" data-time>--:--</div>')+'</div>'+
    (host?'<div class="clockactions">'+controls+next+'</div>':'')+'</section>';
}
function liveFeed(s){
  const c=s.checks, info=[];
  if(c?.hazards?.length||s.flags.length)info.push('<p class="lb-zones">'+
    (c?.hazards?.length?'<span class="df-gas">毒气　'+esc(c.hazards.join(' · '))+'</span>':'')+
    (s.flags.length?'<span class="df-mark">标记　'+esc(s.flags.join(' · '))+'</span>':'')+'</p>');
  const events=s.phase==='talk'&&s.round===1?c?.opening?.events:[];
  if(events?.length)info.push('<p><b>出生战斗</b> '+events.map(esc).join('　')+'</p>');
  if(s.notice)info.push('<p class="notice">'+icon('notice')+esc(s.notice)+'</p>');
  for(const msg of [...(c?.news||[])].reverse())info.push('<p>'+esc(msg)+'</p>');
  return info.length?'<aside class="box lb-feed">'+info.join('')+'</aside>':'';
}
function stageContent(s){
  const special=['items','rations','dice'].includes(s.phase);
  if(waitingForHost(s))return settlement(s);
  if(s.guided&&['playback','review'].includes(s.phase))return report(s.checks.report,null,s.checks.hpSteps);
  if(!special)return miniMap(s);
  let panel='';
  if(s.phase==='dice')panel=ritual(s);
  else {
    const {required,confirmed}=s.checks[s.phase];
    const left=required.filter(n=>!confirmed.includes(n));
    const reminder=s.phase==='rations'?'缺水或缺粮各扣 1 血':'不用道具也要确认';
    panel='<div class="rt-foot'+(left.length?' df-pending':'')+'">'+(left.length?
      '<strong>请 '+left.map(num).join('、')+' 号在手机确认</strong><small>'+reminder+'</small>':
      icon('check')+(s.autoAdvance?(s.remaining===null?'即将结算':'已暂停'):'等待房主结算'))+'</div>';
  }
  return settlement(s,true)+panel+'<div class="bulletin"></div>';
}
function openingPanel(s,compact=false){
  const result=s.checks?.opening;
  if(!result)return '';
  return '<section class="spawn-result'+(compact?' compact':'')+'"><div class="row"><h2>'+icon('swords')+'出生战斗</h2>'+
    (compact?'':btn('map','查看地图','text','map'))+'</div>'+
    '<div class="clashes">'+(result.events.length?result.events:['未发生战斗']).map(ev=>'<span>'+esc(ev)+'</span>').join('')+'</div>'+
    '<div class="opening-hp">'+result.scores.map(({seat,hp,loss})=>'<div class="'+(loss?'lost':'')+'"><span>'+num(seat)+' 号</span><strong>'+hp+' 血</strong>'+
      '<em>'+(loss?'−'+loss:'')+'</em></div>').join('')+'</div></section>';
}
function endPage(s,host){
  if(s.guided)return '<main class="end final-board"><section class="box finish end-left">'+
    '<div class="lb-final-title"><h1>最终排名</h1><span>'+rankRule(s.checks.ranks)+'</span>'+journeyLink(s)+'</div>'+ranking(s)+'</section></main>';
  const ordered=[...s.players].sort((a,b)=>b.score-a.score);
  return '<main class="end"><section class="box end-left"><div class="finishpic"><img src="/team.png" alt=""></div><h1>本局结束！</h1><p>共完成 '+s.rounds+' 轮 · 房主登记的分数</p><div class="endrows">'+
    ordered.map(p=>'<div>'+avatar(p.seat,isShadow(s,p.seat),p.avatar)+num(p.seat)+' 号　'+esc(p.name)+publicJobTag(s,p)+'<b>'+p.score+'</b></div>').join('')+'</div></section><section class="box finish">'+
    publicJobs(s)+history(s)+(host?btn('publish','修正末轮公示','secondary','edit')+btn('reset','返回大厅','primary','back'):'')+'</section></main>';
}
export function board(s,host,cfg,invite,prefs,options={}){
  if(s.phase==='lobby')return lobby(s,host,cfg,invite,prefs);
  if(s.forest)return forestScreen(s,host);
  if(s.sport)return sportsView(s,host,false,options);
  if(s.star)return starDesk(s,host,options);
  if(s.phase==='ended')return endPage(s,host);
  const map=!waitingForHost(s)&&(!s.guided||['talk','turn'].includes(s.phase));
  return '<main class="live board-view" data-phase="'+s.phase+'">'+leaderboard(s,host)+
    '<div class="lb-side">'+clockFace(s,host)+(s.phase==='playback'?'':liveFeed(s))+'<section class="box building '+(map?'lb-map':'lb-results')+'">'+
    stageContent(s)+'</section></div></main>';
}
function swapReceipt(s){
  const x=s.sheet,r=x?.swapResult;
  if(!r||r.round!==s.round||![r.from,r.to].includes(x.seat))return '';
  const other=num(x.seat===r.from?r.to:r.from);
  const detail=r.success?'交换 · 交出 '+esc(r.give)+'，获得 '+esc(r.receive):'交换失败，双方保留原牌';
  return '<p class="callout" role="status">与 '+other+' 号'+detail+'</p>';
}
export function phoneView(s,options={}){
  if(s.forest)return forestPhone(s)+dock(s);
  if(s.sport)return sportsView(s,false,true,options)+dock(s);
  if(s.star)return (s.phase==='ended'?starFinal(s,options):starPhone(s))+dock(s);
  const p=s.players.find(x=>x.id===s.me);
  const current=s.phase==='turn'&&s.current===p.seat;
  let mid='';
  const news=s.phase!=='ended'&&(s.notice||s.checks?.news?.at(-1));
  const loss=s.checks?.opening?.scores?.find(r=>r.seat===p.seat)?.loss;
  const birth=s.phase==='talk'&&s.round===1&&s.sheet?.log?.find(t=>/^出生(战斗|乱斗) · 武力/.test(t));
  if(s.phase==='lobby'){
    const game=getGame(s.gameId),cap=s.capacity??game.defaultCapacity;
    const seats=lobbySeats(game,s,cap);
    const caption=p.ready?(game.lobbyOnly?'已准备':'等待开局'):s.players.length===seats.length?'全员已入座':'点空座换位';
    const star=s.gameId===STARWAR&&starLobbySummary(s);
    const forest=game.id===FOREST,twins=s.map==='twins';
    mid=(twins?'<div class="game-caption">双塔逃生 · 6 轮<small>开局后分配 10 点属性，选择出生房。</small></div>':forest?'<div class="game-caption">森林之战 · 开局随机分座<small>换设备前，先记下右上角的回座码。</small></div>':game.id===SPORTS?'<div class="game-caption">胡闹运动会 · 2–6 人竞速<small>'+sportSummary(s.sportRules)+'</small></div>':star?'<div class="game-caption">星际之战 · 4 轮领地争夺<small>'+star.resources+'<br>'+star.discussion+'</small></div>':game.lobbyOnly?'<div class="game-caption">'+esc(game.name)+' · 仅开放大厅</div>':'')+
      '<div class="row"><h2>'+caption+'</h2><span class="pill">'+s.players.length+' / '+cap+'</span></div><div class="chairs'+(star?' swp-chairs':forest||twins?' forest-chairs':'')+'">'+seats.map(id=>{
      const old=seat(s,id),bot=(forest||twins)&&old?.bot;
      const name=!old?'空座':old===p?'我':bot?lobbyName(old):esc(old.name);
      const status=bot?'<small>人机</small>':old?.ready?icon('check'):'';
      return btn('seat',(old?avatar(id,false,old.avatar):'<span class="vacant">'+icon('plus')+'</span>')+'<span>'+num(id)+' · '+name+'</span>'+status,old===p?'mine':'','','data-id="'+id+'" aria-label="'+num(id)+' 号'+(old?(old===p?'我的座位':esc(old.name))+(old.ready?' 已准备':''):'空座')+'" '+(old?'disabled':''));
    }).join('')+'</div>'+btn('ready',p.ready?'取消准备':'准备',p.ready?'secondary':'primary',p.ready?'':'check');
  }else if(s.phase==='ended'){
    mid='<div class="row"><h2>本局结束！</h2>'+journeyLink(s)+'</div>'+
      (s.sheet?btn('logs','个人记录'+icon('next'),'secondary pr-open','history'):'')+
      (s.guided?ranking(s,true):'')+history(s);
  }else if(s.phase==='playback'){
    mid=(s.sheet?btn('logs','个人记录'+icon('next'),'secondary pr-open','history'):'')+
      report(s.checks.report,personalRecap(s),s.checks.hpSteps)+'<div class="rc-pending">'+(s.autoAdvance?(s.remaining===null?'接下来 · ':'已暂停 · '):'等待房主开启')+operationName(s.playback.next)+'</div>';
  }else{
    const action=s.guided?actionBar(s):current&&!done(s)?btn('done','我已完成','primary jumbo','check'):'';
    const alternate=!!(action&&s.guided&&current&&s.sheet?.job==='私家侦探'&&!s.sheet.plan.moved&&!s.sheet.over);
    mid=playerTimer(s)+(s.swapPending||waitingForHost(s)?'':turnBadge(s))+tradeBanner(s)+dealPanel(s)+settlement(s,true)+
      (s.phase==='talk'&&s.round===1&&s.checks?.opening?.events?.length?
        btn('public',(birth?.startsWith('出生乱斗')?'出生乱斗':'出生战斗')+' · '+(loss?'你损失 '+loss+' 血':'你未受伤')+icon('next'),'spawn-link','swords')+
          (birth?btn('logs',esc(birth.slice('出生战斗 · '.length)),'spawn-detail',''):''):'')+
      (s.phase==='items'?itemsView(s,true):s.phase==='rations'||s.phase==='dice'?ritual(s,true):'')+
      (alternate?action:'')+
      (s.sheet?(s.phase==='review'?report(s.checks.report,personalRecap(s),s.checks.hpSteps)+(s.checks.hpSteps?.[0]?'':publicChanges(s)):'')+dashboard(s):'')+
      (alternate?'':action)+
      (s.initiative?.pending||s.guided&&['review','rations','items','dice'].includes(s.phase)?'':s.checks?.openingPending||(s.sheet&&['talk','turn'].includes(s.phase))?'':'<div class="turns">'+s.order.map(n=>orderSeat(s,n,s.finished.includes(n)?'ok':s.current===n?'now':'')).join('')+'</div>');
  }
  const tabs=dock(s);
  return '<main class="phone'+(tabs?' has-dock':'')+'" data-phase="'+s.phase+'"><section class="box personal">'+swapReceipt(s)+mid+'</section>'+
    (s.phase==='lobby'?btn('leave','离开房间','text'):
      news?btn('public','<span>'+esc(news)+'</span>'+icon('next'),'news-bar','notice'):'')+
    '</main>'+tabs;
}
export function publicInfo(s){
  return publicNow(s)+(!s.history.length?openingPanel(s,true):'')+(s.phase!=='ended'&&s.checks?.report.length?'<h3>本轮结算</h3>'+report(s.checks.report,null,s.checks.hpSteps):'')+
    (s.history.length?history(s):'');
}
export function history(s,dialog=false){
  return (dialog?publicJobs(s):'<h2>回合记录</h2>')+(s.history.length?[...s.history].reverse().map(r=>'<details '+(s.phase!=='ended'&&r===s.history.at(-1)?'open':'')+'><summary>第 '+r.round+' 轮</summary>'+report(r.report,null,r.hpSteps)+(r.notice?'<p class="notice">'+esc(r.notice)+'</p>':'')+(r.flags.length?'<p>标记楼层　'+r.flags.join('、')+'</p>':'')+'<div class="scores">'+r.scores.map(x=>'<span>'+num(x.seat)+' 号 <b>'+x.score+'</b></span>').join('')+'</div></details>').join(''):'<p>首轮结算后可查看记录。</p>')+
    (s.checks?.opening?'<details><summary>开局 · 出生战斗</summary>'+openingPanel(s,true)+'</details>':'');
}
export function personal(s){return notebook(s)}
export function publish(s){
  return '<form id="publish"><label>本轮公示<textarea name="notice" rows="3" maxlength="240" placeholder="全场可见，请勿填写私密信息">'+esc(s.phase==='ended'?s.history.at(-1)?.notice:s.notice)+'</textarea></label>'+
    '<h3>标记楼层</h3><div class="floor-check">'+floors.map(f=>'<label><input name="flag" type="checkbox" value="'+f+'" '+(s.flags.includes(f)?'checked':'')+'><b>'+f+'</b></label>').join('')+'</div>'+
    (s.guided?'':'<h3>公开数值</h3><div class="score-edit">'+s.players.map(p=>'<label><span>'+num(p.seat)+' '+esc(p.name)+'</span><input type="number" step="any" name="score'+p.seat+'" required value="'+p.score+'"></label>').join('')+'</div>')+
    '<button class="primary">更新公示</button></form>';
}
export function editOrder(s,order){
  return '<div class="order-edit">'+order.map((n,i)=>'<div>'+avatar(n,isShadow(s,n),seat(s,n)?.avatar)+'<b>'+who(s,n)+statusBadges(s,n)+'</b>'+btn('up','','secondary','up','aria-label="向前" data-id="'+i+'" '+(!i?'disabled':''))+btn('down','','secondary','down','aria-label="向后" data-id="'+i+'" '+(i===order.length-1?'disabled':''))+'</div>').join('')+'</div>'+btn('reorder','确认顺序','primary');
}
