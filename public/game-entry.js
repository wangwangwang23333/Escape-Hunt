import {games,DEFAULT_GAME,ESCAPE_HUNT,STARWAR,SPORTS,FOREST,getGame} from './games.js';
import {btn,esc,icon} from './shared.js';

export const homePath=game=>game.id===DEFAULT_GAME?'/':'/?game='+encodeURIComponent(game.id);

// The static files can be updated while an old Node process still ignores gameId.
export function canCreate(game,config){
  return (config.gameIds||[DEFAULT_GAME]).includes(game.id)&&
    (game.lobbyOnly||(config.playableGames||[DEFAULT_GAME]).includes(game.id));
}

export function cover(game,intro=false){
  const hunt=game.id===ESCAPE_HUNT;
  const art=hunt?'<div class="art"></div><img class="party" src="/team.png" alt="">':'';
  const ribbon=game.id===FOREST?'6–14 人 · 4 轮生存竞逐':game.id===SPORTS?'2–6 人 · 组队开跑':game.id===STARWAR?'1–9 人 · 4 轮领地争夺':game.lobbyOnly?'1 名主持人 · '+game.maxSeats+' 个座位':'1–'+game.maxSeats+' 人 · 自动结算';
  return '<section class="hero box" data-game="'+game.id+'">'+art+'<div class="word">'+
    (intro?'<div class="comic-tag"><i></i>'+esc(game.label)+'</div>':'')+
    '<h1>'+esc(game.name.slice(0,2))+'<span>'+esc(game.name.slice(2))+'</span></h1>'+
    (intro?'<div class="ribbon">'+ribbon+'</div>':'')+'</div></section>';
}

function gamePicker(chosen){
  return '<div class="start-intro"><h2 id="game-label">选择游戏</h2></div>'+
    '<div class="game-picker" role="group" aria-labelledby="game-label">'+games.map(game=>
      btn('chooseGame','<strong>'+esc(game.name)+'</strong>'+(game.lobbyOnly?'<small>仅开放大厅</small>':'')+icon('check'),
        'game-choice','','data-id="'+game.id+'" aria-pressed="'+(game.id===chosen.id)+'"')
    ).join('')+'</div>';
}

export function home(recent,persistent,chosen=getGame(),available=true){
  const resume=recent?'<a class="text" href="/host/'+recent.code+'">'+icon('back')+'返回 '+esc(getGame(recent.gameId).name)+' '+recent.code+'</a>':'';
  const extra=!available?'<p class="game-note" role="status">当前服务不支持这款游戏，请重启主持台后刷新。</p>':chosen.lobbyOnly?
    '<p class="game-note">'+icon('people')+'可入座和换座，房主可开启语音广场。</p>':
    chosen.id===FOREST?btn('forestGuide','玩法与进化技能','text tutorial-entry','book'):
    chosen.id===SPORTS?btn('sportGuide','玩法与运动员','text tutorial-entry','book'):
    chosen.id===STARWAR?btn('starGuide','规则与道具','text tutorial-entry','book'):
    '<a class="text tutorial-entry" href="/tutorial.html">'+icon('book')+'规则与演示'+icon('next')+'</a>';
  return '<main class="home gate-home">'+cover(chosen,true)+'<section class="box startbox">'+
    gamePicker(chosen)+btn('create',icon('plus')+'创建房间'+icon('next'),'primary jumbo','',available?'':'disabled')+
    '<div class="gate-modes"><a class="secondary" href="/join">'+icon('phone')+'加入房间</a>'+
    '<a class="secondary gate-watch" href="/screen">'+icon('screen')+'大屏模式</a></div>'+extra+
    (recent||persistent?'<div class="start-history">'+resume+
    (persistent?btn('archives','本机存档','text','history'):'')+'</div>':'')+'</section></main>';
}
