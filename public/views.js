import {actionBar} from './player-turn.js';
import {stage,dock,playerTimer,publicNow} from './handset.js';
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
import {btn,icon,esc,num,time,ext,tag,advanceText,operationName,who,done,seat,floors} from './shared.js';
import {directory, floorRange, floorList} from './directory.js';
import {atlas as routeAtlas} from './atlas.js';
import {avatar,isShadow,orderSeat,statusBadges} from './avatars.js';

const brand='<a class="brand" href="/"><img src="/logo.svg" width="42" height="42" alt="">禁闭逃杀<span>主持台</span></a>';
const pin=(n)=>btn('pin','回座码','nav','lock');
export function header(s,host,phone){
  const playing=s&&s.phase!=='lobby';
  if(phone&&s){
    const p=s.players.find(x=>x.id===s.me);
    const shadow=isShadow(s,p.seat);
    return '<header class="pocket-bar"><div class="identity">'+avatar(p.seat,shadow)+'<div><small><span class="pocket-room">房间 '+s.code+'</span><span data-compact-clock hidden></span>'+(shadow?'<em class="sh-label">暗影</em>':'')+'</small>'+
      '<h2>'+num(p.seat)+' 号 · '+esc(p.name)+'</h2></div></div><nav>'+
      btn('cheer','点赞','like-key','like')+pin()+(s.sheet?btn('guide','说明书','nav'):'')+'</nav>'+statusBadges(s,p.seat)+'</header>';
  }
  const tape=host&&s&&'undoLabel' in s?
    (s.undoLabel?btn('undo','撤销','nav undo','back','title="撤销'+esc(s.undoLabel)+'"'):'')+
    (s.redoLabel?btn('redo','重做','nav redo','back','title="重做'+esc(s.redoLabel)+'"'):''):'';
  const help=btn('map','楼层图','nav','map')+btn('guide','说明书','nav edged','book');
  const group=content=>content?'<div class="df-group">'+content+'</div>':'';
  const request=host&&s?.recoveryRequests?.length?btn('review','回座申请 '+s.recoveryRequests.length,'nav df-request','phone'):'';
  const items=s?group(request+tape+
    (playing?btn('qr','回座','nav','qr')+btn('history','记录','nav','history')+(host&&s.phase!=='ended'?btn('publish','公示','nav','edit'):''):''))+
    group((host?'<a class="nav" href="/screen/'+s.code+'" target="_blank" rel="noopener">'+icon('screen')+'投屏</a>'+btn('sound','语音','nav sound'):'')+
      btn('toggleCheers','','nav square','like','aria-label="开关点赞弹幕" title="开关点赞弹幕"')+
      btn('full','','nav square','full','aria-label="切换全屏" title="切换全屏"'))+
    group(help)+(playing&&host?group(btn('reset','回大厅','nav df-return')):''):help;
  const logo=phone?'<span class="brand"><img src="/logo.svg" alt="">禁闭逃杀</span>':s?
    brand.replace('<span>主持台</span>',playing?'<span>房间 '+esc(s.code)+'</span>':''):brand;
  return '<header'+(s?' class="desk-tools"':'')+'>'+logo+'<nav>'+items+'</nav></header>';
}
const hero=(intro=false)=>'<section class="hero box"><div class="art"></div><img class="party" src="/team.png" alt=""><div class="word">'+
  (intro?'<div class="comic-tag"><i></i>职业版 · 客厅主持台</div>':'')+'<h1>禁闭<span>逃杀</span></h1>'+
  (intro?'<div class="ribbon">手机行动 · 自动结算</div>':'')+'</div></section>';
export function home(last,persistent){
  return '<main class="home">'+hero(true)+'<div class="box startbox"><h2>准备开局</h2>'+
    btn('create','创建房间'+icon('next'),'primary jumbo','screen')+'<a class="secondary" href="/join">'+icon('phone')+'手机加入</a>'+
    '<a class="secondary tutorial-entry" href="/tutorial.html">'+icon('book')+'说明模式'+icon('next')+'</a>'+
    (last?'<a class="text" href="/host/'+last+'">返回上次的房间 '+last+'</a>':'')+
    (persistent?btn('archives','本机存档','text','history'):'')+
    '<div class="muted">同一 Wi-Fi · 最多 9 人</div></div></main>';
}
export function entry(code,name){
  const room=code?'<div class="joined-room"><span>房间 <b>'+esc(code)+'</b></span>'+btn('changeRoom','换房间','text')+'</div>'+
    '<input type="hidden" name="code" value="'+esc(code)+'">':
    '<label>房间号<input type="text" inputmode="numeric" name="code" placeholder="4 位数字" minlength="4" maxlength="4" pattern="[0-9]{4}" enterkeyhint="next" required></label>';
  return '<main class="phone"><section class="box launch"><div class="join-art"><img src="/team.png" alt=""></div>'+
    (code?'':'<h1>手机入座</h1>')+'<form id="join">'+room+
    '<label>昵称<input name="name" maxlength="12" required placeholder="怎么称呼你？" enterkeyhint="go" autocomplete="nickname" value="'+esc(name)+'"></label>'+
    '<button class="primary">加入房间'+icon('next')+'</button></form>'+btn('recover','找回原座','secondary','back')+'</section></main>';
}
const qr=invite=>'<img class="qr" alt="扫码入座" src="/qr.svg?link='+encodeURIComponent(invite)+'">';
export const qrLarge=invite=>qr(invite)+'<p class="center">'+esc(invite)+'</p>'+btn('copy','复制链接','secondary','copy');
export function capacity(s){
  const min=Math.max(1,s.players.length);
  return '<form id="capacity"><p>真人和人机共用人数上限。正式局为 9 人，少人也能练习。当前共有 '+s.players.length+' 人。</p>'+
    '<div class="size-choices">'+Array.from({length:9},(_,i)=>'<label><input type="radio" name="capacity" value="'+(i+1)+'" '+(i+1<min?'disabled':'')+' '+(i+1===(s.capacity||9)?'checked':'')+'><span>'+(i+1)+' 人</span></label>').join('')+'</div>'+
    '<button class="primary">保存人数</button></form>';
}
function lobby(s,host,cfg,invite,prefs){
  const n=s.players.length,cap=s.capacity||9,waiting=s.players.filter(p=>!p.ready).length;
  // The capacity limits participants, not the seat numbers they can choose.
  const slots=Array.from({length:9},(_,i)=>{
    const p=seat(s,i+1),number=num(i+1);
    const name=p?.bot?p.name.replace(/^人机[·\s]+/,''):p?.name;
    const state=!p?'':p.bot?'人机':p.ready?'已准备':'待准备';
    const inside=avatar(i+1)+'<b>'+number+'</b><span class="df-name">'+esc(name)+'</span>'+
      (p?'<em class="'+(p.ready?'df-ready':'df-wait')+'">'+(p.ready?icon('check'):'')+state+'</em>':'');
    return p&&host?btn('remove',inside,'person filled','','data-id="'+p.id+'" title="管理 '+number+' 号座位"'):
      '<div class="person'+(p?' filled':'')+'"'+(p?'':' aria-label="'+number+' 号空座"')+'>'+inside+'</div>';
  }).join('');
  const tools=host?'<div class="bot-tools">'+btn('capacity','人数上限','secondary','settings')+
    (n&&n<cap&&prefs.guided?btn('addBot','添加人机','secondary','plus')+
    (n+1<cap?btn('fillBots','补满剩余 '+(cap-n)+' 席','secondary','people'):''):'')+'</div>':'';
  // The host's settings are local until the game starts. Do not display
  // unrelated defaults from the TV browser on the public screen.
  const settings=host?'<div class="settings-line"><span>'+icon('clock')+prefs.rounds+' 轮</span>'+
    (prefs.guided?'<span>开局 '+time(prefs.opening)+'</span>':'')+
    '<span>讨论 '+time(prefs.talk)+'</span><span>行动 '+time(prefs.turn)+'</span><span>结算 '+time(prefs.review)+'</span>'+
    btn('settings','流程设置','text','settings')+'</div>':'';
  const status=waiting?'<span class="df-wait">'+waiting+' 人待准备</span>':n?'<span class="df-ready">'+(n===cap?'全员就绪':n+' 人已准备')+'</span>':'';
  const full=n===cap;
  const mode=!host?'':prefs.guided?(n===9&&prefs.rounds===6?'职业版 · 自动结算':'练习局 · 正式局为 9 人 6 轮'):'手动计时与公示';
  return '<main class="lobby df-lobby"><div class="left">'+hero()+
    '<section class="box crew"><div class="row"><h2>'+icon('people')+'入座 <em>'+n+' / '+cap+'</em></h2>'+status+tools+'</div>'+
    '<div class="slots">'+slots+'</div>'+settings+'</section></div>'+
    '<aside class="box ticket"><div class="ticket-head">'+tag('房间号')+'<strong>'+s.code+'</strong></div>'+
    '<button class="qr-button" data-act="qr" aria-label="放大入座二维码">'+qr(invite)+'</button>'+
    '<h2>'+(full?'已满员 · 扫码回座':'手机扫码入座')+'</h2>'+
    (cfg.lan?'<p>连接同一 Wi-Fi</p>'+btn('copy',esc(cfg.base.replace(/^https?:\/\//,''))+'/join','address','copy','title="复制入座链接"'):'<p class="df-wait">未检测到局域网，请连接 Wi-Fi</p>')+
    '<div class="tear"></div>'+(host?
      (n?btn('start','开始游戏'+icon('next'),'primary jumbo')+'<small>'+mode+'</small>':
       btn('demo','体验 9 人演示','secondary jumbo','play')+'<a class="text solo-link" href="/join/'+s.code+'" target="_blank" rel="noopener">'+icon('phone')+'在本机打开玩家页</a>'+
       (prefs.guided?'<small>真人入座后可添加人机</small>':'')):
      '<p>'+(waiting?'入座后在手机点「我准备好了」':n?'等待房主开局':'扫码后输入昵称')+'</p>')+'</aside></main>';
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
    if(done(s))return host?'':'等待房主结算';
    const following=s.order[s.order.indexOf(s.current)+1];
    return following?'下一位 '+num(following)+' 号':'最后一位';
  }
  if(!host&&s.phase==='review')return s.checks?.ended||s.round>=s.rounds?'接下来公布排名':'接下来第 '+(s.round+1)+' 轮';
  return '';
}
function clockFace(s,host){
  if(s.phase==='playback'){
    const {from,to,next}=s.playback;
    const span=from+1===to?'第 '+to+' 步':'第 '+(from+1)+'–'+to+' 步';
    return '<section class="box clockface st-ready lb-playing"><div class="lb-clock"><div><strong>第 '+s.round+' / '+s.rounds+' 轮</strong>'+
      '<h2>结算 · '+span+'</h2></div>'+(host?btn('advance',advanceText(s)+icon('next'),'primary'):'<span>接下来 · '+operationName(next)+'</span>')+'</div></section>';
  }
  const turn=s.phase==='turn', waiting=turn&&done(s), locked=waitingForHost(s);
  const actor=turn&&!waiting?seat(s,s.current):null;
  const bot=actor?.bot;
  const throwDice=s.phase==='dice'&&!s.checks.dice.result;
  const confirm=['rations','items'].includes(s.phase)?s.checks[s.phase]:null;
  const pending=confirm&&confirm.required.length>confirm.confirmed.length;
  const caution=pending||s.guided&&turn&&!waiting&&!s.demo||s.guided&&s.checks?.warning;
  const next=s.initiative?.pending?btn('fillOrder','代抽剩余顺位','secondary','sort'):
    bot?btn('botAct','执行人机行动','primary','play'):throwDice?btn('roll','代 '+num(s.current)+' 号投骰','primary','play'):
    btn('advance',(pending?'提前结算'+(s.phase==='items'?'道具':'水粮'):advanceText(s))+icon('next'),caution?'secondary df-caution':'primary');
  const title=locked?'全员已提交':s.guided&&s.phase==='review'?'本轮回顾':
    turn?(waiting?'本轮完成':who(s,s.current)+' 行动中'):stage(s);
  const paused=s.remaining!==null;
  const control=paused?btn('resume','继续','secondary','play'):btn('pause','暂停','secondary','pause');
  const cue=deskCue(s,host);
  return '<section class="box clockface'+(locked?' st-ready':'')+(turn&&!waiting?' df-turn':'')+'"><div class="lb-clock">'+
    '<div><div class="df-round"><strong>'+(s.demo?'演示 · ':'')+'第 '+s.round+' / '+s.rounds+' 轮</strong>'+
    (cue?'<span>'+cue+'</span>':'')+(locked?'':'<div class="timing" data-hint role="status"></div>')+'</div>'+
    '<h2'+(actor?.name.length>6?' class="df-long-title"':'')+'>'+title+'</h2></div>'+
    (locked?'':'<div class="countdown" data-time>--:--</div>')+'</div>'+
    (host?'<div class="clockactions">'+(locked?(paused?control:''):control+btn('extend','30 秒','secondary','plus'))+next+'</div>':'')+'</section>';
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
  if(s.guided&&['playback','review'].includes(s.phase))return report(s.checks.report);
  if(!special)return miniMap(s);
  let panel='';
  if(s.phase==='dice')panel=ritual(s);
  else {
    const {required,confirmed}=s.checks[s.phase];
    const left=required.filter(n=>!confirmed.includes(n));
    const reminder=s.phase==='rations'?'缺水或缺粮各扣 1 血':'不用道具也要确认';
    panel='<div class="rt-foot'+(left.length?' df-pending':'')+'">'+(left.length?
      '<strong>请 '+left.map(num).join('、')+' 号在手机确认</strong><small>'+reminder+'</small>':
      icon('check')+'等待房主结算')+'</div>';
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
    '<div class="lb-final-title"><h1>最终排名</h1><span>第 '+s.round+' 轮 · 金魔方积分</span>'+journeyLink(s)+'</div>'+ranking(s)+'</section></main>';
  const ordered=[...s.players].sort((a,b)=>b.score-a.score);
  return '<main class="end"><section class="box end-left"><div class="finishpic"><img src="/team.png" alt=""></div><h1>本局结束！</h1><p>共完成 '+s.rounds+' 轮 · 以下为手动登记的公开数值</p><div class="endrows">'+
    ordered.map(p=>'<div>'+avatar(p.seat,isShadow(s,p.seat))+num(p.seat)+' 号　'+esc(p.name)+'<b>'+p.score+'</b></div>').join('')+'</div></section><section class="box finish">'+
    history(s)+(host?btn('publish','修正末轮公示','secondary','edit')+btn('reset','返回大厅','primary','back'):'')+'</section></main>';
}
export function board(s,host,cfg,invite,prefs){
  if(s.phase==='lobby')return lobby(s,host,cfg,invite,prefs);
  if(s.phase==='ended')return endPage(s,host);
  const map=!waitingForHost(s)&&(!s.guided||['talk','turn'].includes(s.phase));
  return '<main class="live board-view" data-phase="'+s.phase+'">'+leaderboard(s,host)+
    '<div class="lb-side">'+clockFace(s,host)+(s.phase==='playback'?'':liveFeed(s))+'<section class="box building '+(map?'lb-map':'lb-results')+'">'+
    stageContent(s)+'</section></div></main>';
}
export function phoneView(s){
  const p=s.players.find(x=>x.id===s.me);
  const current=s.phase==='turn'&&s.current===p.seat;
  let mid='';
  const news=s.phase!=='ended'&&(s.notice||s.checks?.news?.at(-1));
  const loss=s.checks?.opening?.scores?.find(r=>r.seat===p.seat)?.loss;
  if(s.phase==='lobby'){
    mid='<div class="row"><h2>点空座换位</h2><span class="pill">'+s.players.length+' / '+(s.capacity||9)+'</span></div><div class="chairs">'+Array.from({length:9},(_,j)=>{
      const old=seat(s,j+1);
      return btn('seat',avatar(j+1)+'<span>'+num(j+1)+(old?' · '+(old===p?'我':esc(old.name)):'')+'</span>'+(old?.ready?icon('check'):''),old===p?'mine':'','','data-id="'+(j+1)+'" aria-label="'+num(j+1)+' 号'+(old?(old===p?'我的座位':esc(old.name))+(old.ready?' 已准备':''):'空座')+'" '+(old?'disabled':''));
    }).join('')+'</div>'+btn('ready',p.ready?'取消准备':'我准备好了',p.ready?'secondary':'primary',p.ready?'':'check');
  }else if(s.phase==='ended'){
    mid='<div class="row"><h2>本局结束！</h2>'+journeyLink(s)+'</div>'+(s.guided?ranking(s):'')+history(s);
  }else if(s.phase==='playback'){
    mid=report(s.checks.report,personalRecap(s))+'<div class="rc-pending">等待房主开启'+operationName(s.playback.next)+'</div>';
  }else{
    const action=s.guided?actionBar(s):current&&!done(s)?btn('done','我已完成','primary jumbo','check'):'';
    const alternate=!!(action&&s.guided&&current&&s.sheet?.job==='私家侦探'&&!s.sheet.plan.moved&&!s.sheet.over);
    mid=playerTimer(s)+(waitingForHost(s)?'':turnBadge(s))+tradeBanner(s)+dealPanel(s)+settlement(s,true)+
      (s.phase==='talk'&&s.round===1&&s.checks?.opening?.events?.length?
        btn('public','出生战斗 · '+(loss?'你损失 '+loss+' 血':'你未受伤')+icon('next'),'spawn-link','swords'):'')+
      (s.phase==='items'?itemsView(s,true):s.phase==='rations'||s.phase==='dice'?ritual(s,true):'')+
      (alternate?action:'')+
      (s.sheet?(s.phase==='review'?report(s.checks.report,personalRecap(s))+publicChanges(s):'')+dashboard(s):'')+
      (alternate?'':action)+
      (s.initiative?.pending||s.guided&&['review','rations','items','dice'].includes(s.phase)?'':s.checks?.openingPending||(s.sheet&&['talk','turn'].includes(s.phase))?'':'<div class="turns">'+s.order.map(n=>orderSeat(s,n,s.finished.includes(n)?'ok':s.current===n?'now':'')).join('')+'</div>');
  }
  return '<main class="phone has-dock" data-phase="'+s.phase+'"><section class="box personal">'+mid+'</section>'+
    (s.phase==='lobby'?btn('leave','离开房间','text'):
      news?btn('public','<span>'+esc(news)+'</span>'+icon('next'),'news-bar','notice'):'')+
    '</main>'+dock(s);
}
export function publicInfo(s){
  return publicNow(s)+(!s.history.length?openingPanel(s,true):'')+(s.checks?.report.length?'<h3>本轮结算</h3>'+report(s.checks.report):'')+
    (s.history.length?history(s):'');
}
export function history(s,dialog=false){
  return (dialog?'':'<h2>回合记录</h2>')+(s.history.length?[...s.history].reverse().map(r=>'<details '+(s.phase!=='ended'&&r===s.history.at(-1)?'open':'')+'><summary>第 '+r.round+' 轮</summary>'+report(r.report)+(r.notice?'<p class="notice">'+esc(r.notice)+'</p>':'')+(r.flags.length?'<p>标记楼层　'+r.flags.join('、')+'</p>':'')+'<div class="scores">'+r.scores.map(x=>'<span>'+num(x.seat)+' 号 <b>'+x.score+'</b></span>').join('')+'</div></details>').join(''):'<p>房主确认结算后，这里会保存每轮的楼层标记、公开数值和文字。</p>')+
    (s.checks?.opening?'<details><summary>开局 · 出生战斗</summary>'+openingPanel(s,true)+'</details>':'');
}
export function personal(s){return notebook(s)}
export function settings(p){
  return '<form id="settings"><label>主持模式<select name="guided"><option value="1">职业版 · 手机操作与自动结算</option><option value="0" '+(!p.guided?'selected':'')+'>手动计时与公示</option></select></label><div class="settings-grid">'+[['rounds','总轮数',1,12],['opening','职业版开局准备（秒）',15,1800],['talk','讨论时长（秒）',15,1800],['turn','每人行动（秒）',15,1800],['review','每个结算阶段（秒）',15,1800]].map(([id,title,min,max])=>
    '<label>'+title+'<input type="number" required min="'+min+'" max="'+max+'" name="'+id+'" value="'+p[id]+'"></label>').join('')+'</div>'+
    '<p>选房结束后先结算出生战斗。每轮抽完顺位卡再计讨论时间。抽卡和各结算环节共用同一时长设置。</p><label>候选职业名（可选）<textarea name="jobs" rows="3" maxlength="1600" placeholder="每行一个职业名，留空从全部职业中随机抽取">'+esc(p.jobs.join('\n'))+'</textarea></label><p>正式对局使用 9 人、6 轮。其他人数或轮数用于练习。开局时随机分配，每人的结果只发到本人手机。</p><button class="primary">保存设置</button></form>';
}
export function publish(s){
  return '<form id="publish"><p>此处填写的内容全场可见，请勿填写私人身份、位置或手牌。</p><h3>标记楼层</h3><div class="floor-check">'+floors.map(f=>'<label><input name="flag" type="checkbox" value="'+f+'" '+(s.flags.includes(f)?'checked':'')+'><b>'+f+'</b></label>').join('')+'</div>'+
    '<label>本轮公示<textarea name="notice" rows="3" maxlength="240" placeholder="输入已共同确认的结果">'+esc(s.phase==='ended'?s.history.at(-1)?.notice:s.notice)+'</textarea></label>'+
    '<h3>公开数值</h3><div class="score-edit">'+s.players.map(p=>'<label><span>'+num(p.seat)+' '+esc(p.name)+'</span><input type="number" step="any" '+(s.guided?'readonly':'')+' name="score'+p.seat+'" required value="'+p.score+'"></label>').join('')+'</div><button class="primary">更新公示</button></form>';
}
export function editOrder(s,order){
  return '<div class="order-edit">'+order.map((n,i)=>'<div>'+avatar(n,isShadow(s,n))+'<b>'+who(s,n)+statusBadges(s,n)+'</b>'+btn('up','','secondary','up','aria-label="向前" data-id="'+i+'" '+(!i?'disabled':''))+btn('down','','secondary','down','aria-label="向后" data-id="'+i+'" '+(i===order.length-1?'disabled':''))+'</div>').join('')+'</div>'+btn('reorder','确认顺序','primary');
}
