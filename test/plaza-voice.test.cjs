'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {packetizer,rate,samples,bytes}=require('../public/plaza-pcm.js');
const {createVoice}=require('../public/plaza-voice.js');

test('语音 · 44.1 / 48 kHz 跨音频块重采样，16 kHz 单声道每秒固定 25 帧小端 PCM',()=>{
  for(const inputRate of [44100,48000,16000]){
    const input=new Float32Array(inputRate).fill(.25);
    input.fill(-.5,inputRate/2);
    const packets=[];
    const push=packetizer(inputRate,(frame,rms)=>packets.push({frame,rms}));
    for(let i=0;i<input.length;i+=128)push(input.subarray(i,i+128));
    assert.equal(packets.length,25);
    assert.equal(rate,16000);
    assert.equal(samples,640);
    assert.equal(bytes,1280);
    for(const {frame} of packets)assert.equal(frame.byteLength,1280);
    const view=new DataView(packets[12].frame);
    assert.equal(view.getInt16(638,true),8192);
    assert.equal(view.getInt16(640,true),-16384);
    assert.equal(packets[0].rms,.25);
    assert.equal(packets[24].rms,.5);
  }
});

function harness(t,{worklet=false,secure=true}={}){
  const state={sent:[],played:[],contexts:[],streams:[],prompts:0};
  function node(props){
    return {connect(){},disconnect(){this.disconnected=true},...props};
  }
  class Audio {
    constructor(){
      state.contexts.push(this);
      this.state='running';
      this.currentTime=1;
      this.sampleRate=48000;
      if(worklet)this.audioWorklet={addModule:async()=>{}};
    }
    createMediaStreamSource(){return node()}
    createScriptProcessor(){return state.processor=node()}
    createBuffer(channels,length,hz){
      assert.deepEqual([channels,length,hz],[1,640,16000]);
      const data=new Float32Array(length);
      return {getChannelData:()=>data};
    }
    createBufferSource(){
      return node({
        start(at){this.at=at;state.played.push(this)},
        stop(){this.stopped=true}
      });
    }
    async close(){this.state='closed'}
    async resume(){this.state='running'}
  }
  class Worklet {
    constructor(ctx,id,opts){
      const port={postMessage(data){this.last=data},close(){this.closed=true}};
      state.worklet=node({id,port,epoch:opts.processorOptions.epoch});
      return state.worklet;
    }
  }
  const mediaDevices={
    async getUserMedia(opts){
      assert.equal(opts.video,false);
      state.prompts++;
      if(state.failure)throw state.failure;
      if(state.wait)await state.wait;
      const track={readyState:'live',stop(){this.readyState='ended'}};
      state.streams.push(track);
      return {getTracks:()=>[track],getAudioTracks:()=>[track]};
    }
  };
  for(const [key,value] of Object.entries({
    window:{AudioContext:Audio,AudioWorkletNode:Worklet,isSecureContext:secure},
    navigator:{mediaDevices},AudioWorkletNode:Worklet
  })){
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key]);
  }
  const voice=createVoice({send:frame=>state.sent.push(frame),change:next=>state.ui=next});
  t.after(()=>voice.close());
  return {voice,state};
}
function packet(){
  return new Int16Array(640).fill(8192).buffer;
}

test('语音 · 仅收听不请求麦克风，逐人缓冲，撤销权限立刻停止已排队的音频',async t=>{
  const {voice,state}=harness(t);
  voice.allow([2,3]);
  voice.receive(2,packet());
  assert.equal(await voice.listen(),true);
  assert.equal(state.prompts,0);
  voice.receive(7,packet());
  voice.receive(2,new ArrayBuffer(12));
  assert.equal(state.played.length,0);
  voice.receive(2,packet());voice.receive(2,packet());voice.receive(3,packet());
  const [first,next,other]=state.played;
  assert.equal(first.buffer.getChannelData(0)[0],.25);
  assert.equal(next.at,first.at+.04);
  assert.equal(first.at,other.at);
  assert.equal(voice.active(2),true);
  voice.allow([3]);
  assert.ok(first.stopped && next.stopped && first.disconnected && next.disconnected);
  assert.ok(!other.stopped && !voice.active(2));
  voice.receive(2,packet());
  assert.equal(state.played.length,3);
  voice.close();
  assert.ok(other.stopped && !voice.active(3));
  assert.equal(state.contexts[0].state,'closed');
  assert.equal(await voice.listen(),true);
  voice.receive(3,packet());
  assert.equal(state.played.length,3);
});

test('语音 · 设备权限迟到时关闭或重新开麦，旧授权只释放旧设备',async t=>{
  const {voice,state}=harness(t);
  let resolve;
  state.wait=new Promise(done=>{resolve=done});
  const pending=voice.unmute();
  await Promise.resolve();
  assert.equal(state.prompts,1);
  assert.equal(state.ui.busy,true);
  voice.close();
  state.wait=null;
  assert.equal(await voice.unmute(),true);
  resolve();
  assert.equal(await pending,false);
  assert.deepEqual(state.streams.map(s=>s.readyState),['live','ended']);
  assert.equal(state.ui.mic,true);
  voice.mute();
  assert.equal(state.streams[0].readyState,'ended');
  assert.deepEqual(state.ui,{mic:false,busy:false,listening:true,error:''});
});

test('语音 · 非安全页面可收听，拒绝授权后不发送，允许在同一页面重试',async t=>{
  const {voice,state}=harness(t,{secure:false});
  assert.equal(await voice.unmute(),false);
  assert.equal(state.prompts,0);
  assert.match(state.ui.error,/手机开麦.*入座码/);
  assert.doesNotMatch(state.ui.error,/localhost/);
  window.isSecureContext=true;
  state.failure={name:'NotAllowedError'};
  assert.equal(await voice.unmute(),false);
  assert.match(state.ui.error,/授权/);
  assert.ok(state.ui.listening&&!state.ui.mic&&!state.ui.busy);
  assert.equal(state.sent.length,0);
  state.failure=null;
  assert.equal(await voice.unmute(),true);
  state.streams[0].onended();
  assert.match(state.ui.error,/断开/);
  assert.equal(state.ui.mic,false);
});

test('语音 · 采集线程丢弃听众变更前的帧，静音后迟到的消息不能继续发送',async t=>{
  const {voice,state}=harness(t,{worklet:true});
  voice.allow([2]);
  assert.equal(await voice.unmute(),true);
  const {port,epoch}=state.worklet;
  const post=port.onmessage;
  const frame={epoch,frame:packet(),volume:.1,at:1};
  post({data:frame});
  assert.equal(state.sent.length,1);
  assert.ok(voice.active(0));
  voice.allow([2]);
  assert.equal(port.last,undefined);
  voice.allow([3]);
  post({data:frame});
  assert.equal(state.sent.length,1);
  const fresh={...frame,epoch:port.last.epoch};
  post({data:fresh});
  assert.equal(state.sent.length,2);
  voice.allow([3],17);
  post({data:fresh});
  assert.equal(state.sent.length,2);
  voice.mute();
  assert.ok(!voice.active(0)&&port.closed);
  post({data:fresh});
  assert.equal(state.sent.length,2);
});

test('语音 · 兼容路径不会跨房拼接半帧，音频中断时释放麦克风与待播放语音',async t=>{
  const {voice,state}=harness(t);
  voice.allow([2]);
  assert.equal(await voice.unmute(),true);
  const push=()=>state.processor.onaudioprocess({inputBuffer:{getChannelData:()=>new Float32Array(960).fill(.5)}});
  push();
  voice.allow([3]);
  push(); // discard the driver block spanning the room change
  push();
  assert.equal(state.sent.length,0);
  push();
  assert.equal(state.sent.length,1);
  voice.receive(3,packet());
  const ctx=state.contexts[0];
  ctx.state='suspended';
  ctx.onstatechange();
  assert.ok(state.played[0].stopped);
  assert.equal(state.streams[0].readyState,'ended');
  assert.ok(!state.ui.listening&&!state.ui.mic);
  assert.match(state.ui.error,/暂停/);
  ctx.state='running';
  ctx.onstatechange();
  assert.equal(state.ui.error,'');
  assert.equal(await voice.listen(),true);
  assert.equal(state.ui.mic,false);
});

test('语音 · 真实采集处理器携带音频时钟，主线程卡顿后跳过过期话音',async t=>{
  const {voice,state}=harness(t,{worklet:true});
  voice.allow([2],10);
  assert.equal(await voice.unmute(),true);
  let Processor;
  const {port,epoch}=state.worklet;
  const packets=[];
  class Base {
    port={postMessage(data){packets.push(data)}};
  }
  for(const [key,value] of Object.entries({
    AudioWorkletProcessor:Base,registerProcessor:(id,fn)=>{Processor=fn},
    sampleRate:48000,currentTime:1
  })){
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
    t.after(()=>descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key]);
  }
  await import('../public/plaza-pcm.js?test-clock');
  const processor=new Processor({processorOptions:{epoch}});
  const record=()=>processor.process([[new Float32Array(1920).fill(.25)]]);
  record();
  globalThis.currentTime=1.36;
  record();
  assert.deepEqual(packets.map(p=>p.at),[1,1.36]);
  state.contexts[0].currentTime=1.4;
  port.onmessage({data:packets[0]});
  assert.equal(state.sent.length,0);
  assert.equal(voice.active(0),false);
  port.onmessage({data:packets[1]});
  assert.equal(state.sent.length,1);
});

test('语音 · 对方关麦只清空该座位，听众版本改变才重置本机采集',async t=>{
  const {voice,state}=harness(t,{worklet:true});
  voice.allow([2,3],12);
  assert.equal(await voice.unmute(),true);
  const {port,epoch}=state.worklet;
  const data={epoch,frame:packet(),volume:.1,at:1};
  voice.receive(2,packet());
  voice.receive(3,packet());
  voice.allow([3],12);
  assert.equal(state.played[0].stopped,true);
  assert.ok(!state.played[1].stopped);
  assert.equal(port.last,undefined);
  port.onmessage({data});
  assert.equal(state.sent.length,1);
  voice.allow([3],13);
  assert.notEqual(port.last.epoch,epoch);
  port.onmessage({data});
  assert.equal(state.sent.length,1);
});

test('语音 · 系统短暂静音丢弃未完成帧，持续中断后释放麦克风并保留收听',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {voice,state}=harness(t,{worklet:true});
  assert.equal(await voice.unmute(),true);
  const track=state.streams[0],{port,epoch}=state.worklet;
  const post=port.onmessage;
  const emit=revision=>post({data:{epoch:revision,frame:packet(),volume:.1,at:1}});
  emit(epoch);
  assert.equal(voice.active(0),true);
  track.muted=true;track.onmute();
  assert.equal(voice.active(0),false);
  emit(port.last.epoch);
  assert.equal(state.sent.length,1);
  t.mock.timers.tick(80);
  track.muted=false;track.onunmute();
  t.mock.timers.tick(1000);
  emit(epoch);
  assert.equal(state.sent.length,1);
  emit(port.last.epoch);
  assert.equal(state.sent.length,2);
  track.muted=true;track.onmute();
  const late=track.onunmute;
  t.mock.timers.tick(1000);
  assert.equal(track.readyState,'ended');
  assert.ok(!state.ui.mic&&state.ui.listening);
  assert.match(state.ui.error,/重新开麦/);
  late();
  assert.equal(state.ui.mic,false);
  assert.equal(await voice.unmute(),true);
  assert.equal(state.streams.length,2);
});

test('语音 · 兼容路径主线程停顿时清掉半帧，恢复后不补发旧话音',async t=>{
  const {voice,state}=harness(t);
  assert.equal(await voice.unmute(),true);
  const push=playbackTime=>state.processor.onaudioprocess({
    playbackTime,inputBuffer:{getChannelData:()=>new Float32Array(960).fill(.5)}
  });
  push(1);
  state.contexts[0].currentTime=1.5;
  push(1.02);push(1.04);push(1.5);
  assert.equal(state.sent.length,0);
  push(1.52);
  assert.equal(state.sent.length,1);
});
