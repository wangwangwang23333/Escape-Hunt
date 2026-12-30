import {getGame,FOREST,ESCAPE_HUNT} from './games.js';
import {btn,esc,icon} from './shared.js';

export function passwordField(kind,locked=false){
  const editing=kind==='settings'&&locked;
  const write=editing||kind==='create'||kind==='settings';
  const placeholder=editing?'留空不改':write?'可选，4–64 个字符':locked?'请输入密码':'无密码可留空';
  const action=editing?'<label class="gate-clear"><input type="checkbox" name="removePassword">取消密码</label>':'';
  return '<div class="gate-pass"><div class="gate-label"><label for="room-pass">房间密码</label>'+action+'</div>'+
    '<div class="gate-input">'+icon('lock')+'<input name="password" id="room-pass" type="password" autocomplete="'+
    (write?'new-password':'current-password')+'" minlength="4" maxlength="64" autocapitalize="off" spellcheck="false" placeholder="'+placeholder+'"'+
    (!write&&locked?' required':'')+'>'+btn('revealPass','显示','text pass-eye','','aria-pressed="false" aria-label="显示房间密码"')+'</div></div>';
}
export function roomField(code=''){
  return '<label>房间号<input name="code" type="text" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="4 位数字" '+
    'autocomplete="off" required enterkeyhint="next" value="'+esc(code)+'"></label>';
}
export function createForm(game=getGame()){
  const note=game.id===ESCAPE_HUNT?'<p>默认使用经典地图。建房后可在「房间设置」切换到双塔逃生，支持 2～14 人。</p>':game.id===FOREST?'<p>默认 '+game.defaultCapacity+' 人，可在房间设置调为 '+game.minPlayers+'～'+game.maxSeats+' 人。人数不足时可添加人机，房主也能扫码入座。</p>':game.lobbyOnly?'<p>最多 '+game.maxSeats+' 人入座，目前仅开放大厅。</p>':'';
  return '<form id="new-room" method="post"><input type="hidden" name="gameId" value="'+game.id+'">'+note+passwordField('create')+
    '<button class="primary">创建房间'+icon('next')+'</button></form>';
}
export function screenForm(code=''){
  return '<main class="screen-gate"><section class="box screen-card"><div class="gate-brand">'+icon('screen')+'<h1>大屏模式</h1></div>'+
    '<form id="watch" method="post">'+roomField(code)+passwordField('screen',!!code)+
    '<button class="primary">进入大屏'+icon('next')+'</button></form>'+
    '<a class="text" href="/">返回首页</a></section></main>';
}
export function togglePassword(input){
  if(!input||input.disabled)return;
  const show=input.type==='password';
  input.type=show?'text':'password';
  const eye=input.nextElementSibling;
  eye.textContent=show?'隐藏':'显示';
  eye.setAttribute('aria-pressed',String(show));
  eye.setAttribute('aria-label',eye.textContent+'房间密码');
}
