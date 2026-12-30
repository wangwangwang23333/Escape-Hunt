import {getGame} from './games.js';
import {cover} from './game-entry.js';
import {avatar} from './avatars.js';
// The personal code, approval ticket and credential are never placed in a URL.
export function recoveryUI({query,esc,number,dialog,modal,request,notify,perform,room,clock,accept}){
  let current, pending, timer, revision=0;
  const path=code=>'/api/rooms/'+code+'/recover';
  const seatName=p=>number(p.seat)+' 号 · '+esc(p.name);
  const available=s=>s.demo?[]:s.players.filter(p=>!p.bot);
  const digits=(name,len,title)=>'<input name="'+name+'" type="password" aria-label="'+title+'" required inputmode="numeric" pattern="[0-9]{'+len+'}" maxlength="'+len+'" placeholder="'+title+'" autocomplete="off" spellcheck="false">';
  function seats(s){
    const players=available(s);
    if(!players.length)return '<p class="sub">没有可找回的座位。</p>';
    return '<div class="return-grid">'+players.map(p=>
      '<button data-act="claim" type="button" data-seat="'+p.seat+'">'+avatar(p.seat,false,p.avatar)+'<b>'+number(p.seat)+'</b><span>'+esc(p.name)+'</span></button>').join('')+'</div>';
  }
  // On an in-progress game the only possible action is to resume a seat.
  async function inspect(code,launch,show=false){
    const version=++revision;
    const s=await request('/api/rooms/'+code);
    if(version!==revision || !launch?.isConnected)return;
    current=s;
    const field=launch.querySelector('.gate-pass');
    const game=getGame(s.gameId);
    if(field&&launch.querySelector('[name=code]')?.type==='hidden'){
      field.hidden=!s.passwordRequired;
      const banner=launch.querySelector('[data-join-game]');
      if(banner)banner.innerHTML=cover(game)+(s.map==='twins'?'<div class="game-caption">双塔逃生 · 6 轮</div>':'');
    }
    if(show){
      dialog('找回原座',seats(s));modal.dataset.kind='choose-seat';
    }else if(s.phase!=='lobby'||s.players.length>=(s.capacity??game.defaultCapacity)){
      launch.innerHTML='<i class="corners"></i><div class="eyebrow">'+(s.map==='twins'?'双塔逃生':esc(game.name))+' · 房间 '+code+' · '+(s.phase==='lobby'?'已满座':s.phase==='ended'?'已结束':'进行中')+'</div><h1>找回原座</h1>'+
        seats(s)+'<button type="button" class="text-link" data-act="changeRoom">换个房间</button>';
      return true;
    }
  }
  function select(seat){
    const p=available(current).find(p=>p.seat===Number(seat));
    if(!p)return;
    dialog('找回原座','<div class="claim-name">'+seatName(p)+'</div><form id="claim" data-seat="'+seat+'"><label>个人回座码'+digits('code',6,'6 位数字')+
      '</label><button type="submit" class="primary">回到 '+number(seat)+' 号座</button></form>'+
      (current.phase==='forest'?'<p>请用原设备查看回座码，按现在的座号回座。</p>':
        '<button class="secondary" data-act="apply" data-seat="'+seat+'">忘记回座码？请房主核验</button>')+
      '<button class="flat wide" data-act="recover">重选座位</button>');
    modal.dataset.kind='claim';
  }
  function clear(){
    clearTimeout(timer);
    const item=pending;
    pending=null;
    if(item)void request(path(item.code),{ticket:item.ticket,cancel:true}).catch(()=>{});
  }
  function error(text){
    const el=modal.querySelector('.err')||modal.appendChild(document.createElement('p'));
    el.className='err';el.textContent=text;
  }
  async function poll(item){
    if(pending!==item)return;
    const time=Math.ceil((item.expires-clock())/1000);
    const count=query('#return-time');
    if(count)count.textContent=Math.max(0,time)+' 秒';
    try{
      const result=await request(path(item.code),{ticket:item.ticket});
      if(result.token){
        pending=null;
        return accept(item.code,result);
      }
      if(pending!==item)return;
      const err=modal.querySelector('.err');
      if(err)err.remove();
    }catch(e){
      if(pending!==item)return;
      if(e.status===410||e.status===404||time<=0){
        pending=null;
        dialog('申请未通过或已过期','<button class="secondary" data-act="recover">重新申请</button>');
        modal.dataset.kind='claim';
        return;
      }
      error('正在重新连接，请不要关闭页面。');
    }
    timer=setTimeout(()=>poll(item),1000);
  }
  async function apply(seat){
    const code=current.code;
    const item=await request(path(code),{seat:Number(seat),request:true});
    if(!modal.open){void request(path(code),{ticket:item.ticket,cancel:true}).catch(()=>{});return}
    pending={...item,code};
    dialog('请房主核验','<p>向房主出示下方数字，找回 '+number(seat)+' 号座位。</p><div class="return-code" id="verify-number">'+esc(item.verify)+'</div>'+
      '<p class="center">等待房主确认 · <span id="return-time"></span></p><button class="secondary" data-act="close">取消申请</button>');
    modal.dataset.kind='waiting';
    void poll(pending);
  }
  function review(){
    const s=room();
    const requests=s.recoveryRequests||[];
    if(!requests.length){
      if(modal.dataset.kind==='review')modal.close();
      return;
    }
    const active=modal.querySelector('form:focus-within')?.dataset.id;
    const value=active?modal.querySelector('form:focus-within input').value:'';
    dialog('回座申请','<p>当面核对玩家和座位，再输入对方手机上的 4 位数字。原设备将退出。</p>'+
      requests.map(r=>{
        const p=s.players.find(p=>p.seat===r.seat);
        return '<form class="approve-seat" data-id="'+esc(r.id)+'"><h3>'+(p?seatName(p):number(r.seat)+' 号')+'</h3>'+
          digits('verify',4,'手机上的 4 位数字')+'<div class="actions"><button type="button" class="secondary" data-act="deny" data-id="'+esc(r.id)+'">拒绝</button>'+
          '<button type="submit" class="primary">确认回座</button></div></form>';
      }).join(''));
    modal.dataset.kind='review';
    if(active)for(const form of modal.querySelectorAll('form'))if(form.dataset.id===active){
      form.elements.verify.value=value;form.elements.verify.focus();
    }
  }
  function secret(){
    const s=room();
    if(!s?.recoveryCode||!s.players.some(p=>p.id===s.me))return;
    dialog('个人回座码','<p>换设备时，扫码选回原座，输入下方数字。请勿分享回座码。</p>'+
      '<div class="return-code">'+esc(s.recoveryCode)+'</div><p>'+(s.gameId==='forest'?'请保存好回座码。对局中换设备只能凭码回座。':'忘记回座码？请房主当面核验。')+'</p><button class="secondary" data-act="close">收起</button>');
    modal.dataset.kind='pin';
  }
  async function submit(f,data){
    if(f.id==='claim'){
      const code=current.code;
      const result=await request(path(code),{seat:Number(f.dataset.seat),code:data.code});
      accept(code,result);
    }else if(f.classList.contains('approve-seat')){
      await perform('recovery',{id:f.dataset.id,approve:true,verify:data.verify});
      notify('已允许这台手机回座');
    }
  }
  modal.addEventListener('close',()=>{
    if(!modal.open){
      clear();
      modal.replaceChildren();
    }
  });
  const hide=()=>{
    if(['pin','review','claim'].includes(modal.dataset.kind)){
      modal.replaceChildren();
      modal.close();
    }
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)hide()});
  window.addEventListener('pagehide',hide);
  return {inspect,select,apply,secret,review,submit};
}
