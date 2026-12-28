'use strict';

const button=document.getElementById('toggle');
const statusLine=document.getElementById('status');
const meter=document.getElementById('level');
const time=document.getElementById('time');
const Audio=window.AudioContext||window.webkitAudioContext;
let session;

function show(text,error=false){
  statusLine.textContent=text;
  statusLine.toggleAttribute('data-error',error);
}
function level(value){
  meter.setAttribute('aria-valuenow',String(value));
  meter.style.setProperty('--rest',(100-value)+'%');
}
function stopStream(stream){
  for(const track of stream.getTracks())track.stop();
}
function finish(test,message,error=false){
  if(!test||session!==test)return;
  session=null;
  clearTimeout(test.end);
  clearTimeout(test.interruption);
  cancelAnimationFrame(test.frame);
  if(test.stream)stopStream(test.stream);
  test.source?.disconnect();
  test.ctx?.close().catch(()=>{});
  button.removeAttribute('data-active');
  button.textContent='开始测试';
  time.textContent='15 秒后自动停止';
  level(0);
  show(message||(test.heard?'测试结束，检测到声音':'测试结束，未检测到声音，请检查麦克风'),error);
}
function measure(test,analyser){
  const data=new Float32Array(analyser.fftSize);
  const deadline=performance.now()+15000;
  let peak=0;
  function read(){
    if(session!==test)return;
    const remaining=Math.ceil((deadline-performance.now())/1000);
    if(remaining<=0)return finish(test);
    time.textContent='剩余 '+remaining+' 秒';
    analyser.getFloatTimeDomainData(data);
    let energy=0;
    for(const sample of data)energy+=sample*sample;
    const rms=Math.sqrt(energy/data.length);
    if(!test.heard&&rms>.006){
      test.heard=true;
      show('检测到声音');
    }
    const db=20*Math.log10(rms||1e-5);
    peak=Math.max(peak*.88,Math.min(100,(db+60)*2));
    level(Math.round(peak));
    test.frame=requestAnimationFrame(read);
  }
  test.end=setTimeout(()=>finish(test),15000);
  read();
}

async function start(){
  const test=session={};
  button.setAttribute('data-active','');
  button.textContent='取消';
  show('请允许浏览器使用麦克风');
  try{
    // Start Web Audio inside the tap gesture, including on mobile Safari.
    const ctx=test.ctx=new Audio();
    await ctx.resume();
    if(session!==test)return;
    const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    // Permission may arrive after the user left or started another test.
    if(session!==test)return stopStream(stream);
    test.stream=stream;
    const track=stream.getAudioTracks()[0];
    const interrupted=()=>finish(test,'麦克风已断开，请重新测试',true);
    if(!track||track.readyState==='ended'||ctx.state!=='running')return interrupted();
    track.onended=interrupted;
    track.onmute=()=>{
      clearTimeout(test.interruption);
      test.interruption=setTimeout(interrupted,1000);
    };
    track.onunmute=()=>clearTimeout(test.interruption);
    if(track.muted)track.onmute();
    ctx.onstatechange=()=>{if(ctx.state!=='running')interrupted()};
    const analyser=ctx.createAnalyser();
    analyser.fftSize=1024;
    test.source=ctx.createMediaStreamSource(stream);
    // End the audio graph at the analyser. Never route input to speakers.
    test.source.connect(analyser);
    button.textContent='停止测试';
    show('请说话，观察音量条');
    measure(test,analyser);
  }catch(error){
    const messages={
      NotAllowedError:'麦克风未授权，请在浏览器的网站设置中允许访问',
      NotFoundError:'未找到麦克风，请检查设备',
      NotReadableError:'麦克风不可用，请检查是否被其他应用占用'
    };
    finish(test,messages[error.name]||'麦克风启动失败，请重新测试',true);
  }
}

if(!window.isSecureContext){
  button.disabled=true;
  show('请扫房主「手机开麦」里的试麦码',true);
}else if(!Audio||!navigator.mediaDevices?.getUserMedia){
  button.disabled=true;
  show('请用手机自带浏览器打开试麦页',true);
}
button.onclick=()=>session?finish(session,session.stream?'测试已停止':'已取消测试'):start();
function leave(){finish(session,'测试已停止')}
document.addEventListener('visibilitychange',()=>{if(document.hidden)leave()});
window.addEventListener('pagehide',leave);
document.getElementById('join').addEventListener('click',leave);
