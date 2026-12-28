'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const script=readFileSync(require.resolve('../public/mic.js'),'utf8');

function page(secure=true){
  const state={prompts:0,tracks:[],timers:new Map()};
  const events={};
  function addEventListener(name,fn){events[name]=fn}
  const view=new Map();
  const document={addEventListener,getElementById:id=>{
    if(!view.has(id))view.set(id,{
      setAttribute(name,value){this[name]=value},removeAttribute(){},toggleAttribute(){},
      addEventListener,style:{setProperty(){}}
    });
    return view.get(id);
  }};
  class AudioContext {
    constructor(){this.state='running';state.ctx=this}
    async resume(){}
    async close(){this.state='closed'}
    createAnalyser(){
      return this.analyser={getFloatTimeDomainData:data=>data.fill(.07)};
    }
    createMediaStreamSource(){
      return {connect:target=>{state.connected=target},disconnect(){}};
    }
  }
  const mediaDevices={async getUserMedia(options){
    state.prompts++;
    assert.equal(options.video,false);
    if(state.fail)throw state.fail;
    if(state.delay)await state.delay;
    const track={readyState:'live',stop(){this.readyState='ended'}};
    state.tracks.push(track);
    return {getTracks:()=>[track],getAudioTracks:()=>[track]};
  }};
  runInNewContext(script,{
    window:{AudioContext,addEventListener,isSecureContext:secure},document,navigator:{mediaDevices},
    performance:{now:()=>0},requestAnimationFrame(){},cancelAnimationFrame(){},
    setTimeout(fn,ms){state.timers.set(ms,fn);return ms},
    clearTimeout(id){state.timers.delete(id)}
  });
  return Object.assign(state,{document,events,button:view.get('toggle'),status:view.get('status'),meter:view.get('level')});
}

test('试麦 · 打开页面不申请权限，点击后只连音量分析器，15 秒后释放设备',async()=>{
  const p=page();
  assert.equal(p.prompts,0);
  assert.equal(p.ctx,undefined);
  await p.button.onclick();
  assert.equal(p.prompts,1);
  assert.equal(p.connected,p.ctx.analyser);
  assert.ok(+p.meter['aria-valuenow']>0);
  p.timers.get(15000)();
  assert.equal(p.ctx.state,'closed');
  assert.equal(p.tracks[0].readyState,'ended');
  assert.equal(p.meter['aria-valuenow'],'0');
  assert.match(p.status.textContent,/检测到声音/);
});

test('试麦 · 不安全来源禁用按钮，权限被拒后允许重试，切后台或断开设备立即结束',async()=>{
  const insecure=page(false);
  assert.equal(insecure.button.disabled,true);
  assert.match(insecure.status.textContent,/手机开麦.*试麦码/);
  const p=page();
  p.fail={name:'NotAllowedError'};
  await p.button.onclick();
  assert.equal(p.ctx.state,'closed');
  assert.match(p.status.textContent,/未授权/);
  p.fail=null;
  await p.button.onclick();
  p.tracks[0].onended();
  assert.match(p.status.textContent,/断开/);
  await p.button.onclick();
  p.document.hidden=true;
  p.events.visibilitychange();
  assert.equal(p.tracks[1].readyState,'ended');
  assert.equal(p.timers.size,0);
});

test('试麦 · 旧授权晚到时只释放旧录音轨道，手动停止关闭新轨道',async()=>{
  const p=page();
  let allow;
  p.delay=new Promise(r=>allow=r);
  const late=p.button.onclick();
  await new Promise(setImmediate);
  assert.equal(p.prompts,1);
  p.events.pagehide();
  p.delay=null;
  await p.button.onclick();
  allow();
  await late;
  assert.deepEqual(p.tracks.map(t=>t.readyState),['live','ended']);
  p.button.onclick();
  assert.equal(p.tracks[0].readyState,'ended');
  assert.equal(p.ctx.state,'closed');
});
