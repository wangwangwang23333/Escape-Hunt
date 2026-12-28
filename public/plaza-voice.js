import {rate,samples,bytes,packetizer} from './plaza-pcm.js';

const duration=samples/rate;
const maxDelay=.2, muteGrace=750;
export const micHelp='开麦请扫房主「手机开麦」里的入座码';
const paused='语音暂停，点「收听」恢复';
const messages={
  NotAllowedError:'麦克风未授权，请在浏览器中允许访问',
  NotFoundError:'未找到麦克风',
  NotReadableError:'请检查麦克风是否被其他应用占用',
  SecurityError:'当前页面无法使用麦克风'
};
const stopTracks=stream=>stream?.getTracks().forEach(track=>track.stop());

export function createVoice({send,change}){
  let audio=null, worklet=null, capture=null, audience=new Set(), epoch=0, revision=null, error='';
  const peers=new Map(), speaking=new Map();
  const playing=()=>audio?.state==='running';
  const active=seat=>playing() && performance.now()<(speaking.get(seat)||0);
  function notify(message=error){
    error=message;
    change({listening:playing(),mic:!!capture?.ready,busy:!!capture&&!capture.ready,error});
  }
  function forget(seat){
    speaking.delete(seat);
    const peer=peers.get(seat);
    if(!peer)return;
    peers.delete(seat);
    for(const node of peer.queue){
      node.onended=null;
      node.stop();
      node.disconnect();
    }
    peer.queue.clear();
  }
  function resetInput(){
    epoch++;
    capture?.reset?.(epoch);
  }
  function allow(seats,nextRevision=null){
    const next=new Set(seats);
    // A new browser may occupy the same seat. The server also changes
    // the audience revision when someone nearby starts listening.
    if(revision===nextRevision && next.size===audience.size && seats.every(seat=>audience.has(seat)))return;
    const listenersChanged=revision!==nextRevision || nextRevision===null;
    revision=nextRevision;
    audience=next;
    for(const seat of peers.keys())if(!next.has(seat))forget(seat);
    // Muting a remote speaker clears their playback. Only a change in
    // who can hear us needs to invalidate our own partially recorded frame.
    if(listenersChanged)resetInput();
  }
  function receive(seat,frame){
    if(!playing()||!audience.has(seat)||!(frame instanceof ArrayBuffer)||frame.byteLength!==bytes)return;
    const ctx=audio, now=ctx.currentTime;
    let peer=peers.get(seat);
    // Bound latency after a stalled tab or delivery burst. Removed seats
    // are purged immediately, including buffers already scheduled to play.
    if(peer && peer.end>now+.24){
      forget(seat);
      peer=null;
    }
    if(!peer){
      peer={queue:new Set(),end:0};
      peers.set(seat,peer);
    }
    const buffer=ctx.createBuffer(1,samples,rate);
    const channel=buffer.getChannelData(0), pcm=new DataView(frame);
    let energy=0;
    for(let i=0;i<samples;i++){
      channel[i]=pcm.getInt16(i*2,true)/32768;
      energy+=channel[i]*channel[i];
    }
    const start=peer.end<now+.003 ? now+.05 : peer.end;
    if(energy>samples*.006**2)speaking.set(seat,performance.now()+(start-now)*1000+195);
    const node=ctx.createBufferSource();
    node.buffer=buffer;
    node.connect(ctx.destination);
    node.onended=()=>{peer.queue.delete(node);node.disconnect()};
    peer.queue.add(node);
    node.start(start);
    peer.end=start+duration;
  }
  function release(){
    const old=capture;
    capture=null;
    speaking.delete(0);
    if(!old)return;
    clearTimeout(old.muteTimer);
    if(old.track)old.track.onended=old.track.onmute=old.track.onunmute=null;
    stopTracks(old.stream);
    old.source?.disconnect();
    if(old.node){
      if(old.node.port){
        old.node.port.onmessage=null;
        old.node.port.postMessage({stop:true});
        old.node.port.close();
      }else old.node.onaudioprocess=null;
      old.node.disconnect();
    }
  }
  function mute(){
    release();
    notify('');
  }
  function close(){
    const ctx=audio;
    audio=null;
    worklet=null;
    release();
    allow([]);
    if(ctx){
      ctx.onstatechange=null;
      ctx.close().catch(()=>{});
    }
    notify('');
  }
  async function listen(){
    let ctx;
    try{
      if(!audio){
        const Audio=window.AudioContext||window.webkitAudioContext;
        if(!Audio){notify('浏览器不支持语音，请换用新版浏览器');return false}
        audio=new Audio({latencyHint:'interactive'});
        audio.onstatechange=()=>{
          if(!audio||audio!==ctx)return;
          if(!playing()){
            release();
            for(const seat of peers.keys())forget(seat);
            notify(paused);
          }else notify(error===paused?'':error);
        };
      }
      ctx=audio;
      if(!playing())await ctx.resume();
      if(ctx!==audio)return false;
      if(!playing())throw Error();
      notify('');
      return true;
    }catch{
      if(ctx===audio || !audio)notify('请点按开启收听');
      return false;
    }
  }
  // Keep pipeline setup separate from permission. A late permission result
  // belongs only to its own attempt, even if another one has started since.
  async function unmute(){
    if(capture)return !!capture.ready;
    const session=capture={};
    notify('');
    const ready=await listen();
    if(session!==capture)return false;
    function fail(message){
      if(session===capture){release();notify(message)}
      return false;
    }
    if(!ready)return fail(error);
    if(!window.isSecureContext)return fail(micHelp);
    if(!navigator.mediaDevices?.getUserMedia)return fail('此浏览器无法访问麦克风');
    const ctx=audio;
    try{
      const stream=await navigator.mediaDevices.getUserMedia({
        audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},
        video:false
      });
      if(session!==capture){stopTracks(stream);return false}
      session.stream=stream;
      const track=stream.getAudioTracks()[0];
      if(!track || track.readyState==='ended')return fail('麦克风已断开');
      session.track=track;
      track.onended=()=>fail('麦克风已断开');
      // Some mobile audio interruptions mute the track without suspending
      // the context. Tolerate a brief device switch, but never reopen a mic
      // automatically after a call, even if the browser delayed the timer.
      const interrupted=()=>fail('麦克风已暂停，请重新开麦');
      track.onmute=()=>{
        if(session!==capture || session.mutedAt!=null)return;
        session.mutedAt=performance.now();
        speaking.delete(0);
        resetInput();
        session.muteTimer=setTimeout(interrupted,muteGrace);
      };
      track.onunmute=()=>{
        if(session!==capture || session.mutedAt==null)return;
        clearTimeout(session.muteTimer);
        if(performance.now()-session.mutedAt>=muteGrace)return interrupted();
        session.mutedAt=null;
        resetInput();
      };
      if(track.muted)track.onmute();
      if(!worklet && ctx.audioWorklet && window.AudioWorkletNode){
        worklet=ctx.audioWorklet.addModule('/plaza-pcm.js').then(()=>true,()=>false);
      }
      const useWorklet=await worklet;
      if(session!==capture)return false;
      if(!playing())return fail('请点按开启收听');
      function emit(revision,frame,volume){
        if(session!==capture || revision!==epoch || !session.ready || !playing() ||
            track.muted || session.mutedAt!=null)return;
        if(volume>.006)speaking.set(0,performance.now()+195);
        if(volume>.001 || active(0))send(frame);
      }
      session.source=ctx.createMediaStreamSource(stream);
      if(useWorklet){
        const node=session.node=new AudioWorkletNode(ctx,'plaza-capture',{
          channelCount:1,channelCountMode:'explicit',processorOptions:{epoch}
        });
        node.port.onmessage=({data})=>{
          // The worklet can keep recording while the page is busy. Use
          // the shared audio clock to discard queued speech on recovery.
          if(Number.isFinite(data.at) && ctx.currentTime-data.at<=maxDelay)
            emit(data.epoch,data.frame,data.volume);
        };
        node.onprocessorerror=()=>fail('语音中断，请重新开麦');
        session.reset=epoch=>node.port.postMessage({epoch});
      }else{
        const node=session.node=ctx.createScriptProcessor(1024,1,1);
        session.reset=(token,skip=true)=>{
          const create=()=>packetizer(ctx.sampleRate,(frame,volume)=>emit(token,frame,volume));
          let push=create(),last=ctx.currentTime;
          node.onaudioprocess=e=>{
            // A driver block may straddle a listener change or a stall.
            const now=ctx.currentTime;
            const stale=now-last>maxDelay || (e.playbackTime>0 && now-e.playbackTime>maxDelay);
            last=now;
            if(stale)push=create();
            if(skip || stale){skip=false;return}
            push(e.inputBuffer.getChannelData(0));
          };
        };
        session.reset(epoch,false);
      }
      session.source.connect(session.node);
      session.node.connect(ctx.destination);
      session.ready=true;
      notify('');
      return true;
    }catch(e){
      return fail(messages[e.name]||'麦克风启动失败，请重试');
    }
  }
  return {listen,unmute,mute,receive,allow,active,close};
}
