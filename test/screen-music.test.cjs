'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {createServer}=require('../server.cjs');
const {screenMusic}=require('../public/screen-music.js');

test('内置音乐可离线获取，使用 MP3 响应类型',async t=>{
  const server=createServer({HOST:'127.0.0.1'});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const url='http://127.0.0.1:'+server.address().port+'/audio/night-lift.mp3';
  const response=await fetch(url);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('Content-Type'),'audio/mpeg');
  const bytes=new Uint8Array(await response.arrayBuffer());
  assert.ok(bytes.length>100000 && bytes.length<5000000);
  assert.ok(bytes[0]===0xff || Buffer.from(bytes.slice(0,3)).toString()==='ID3');
});

function setup(t,room) {
  t.mock.timers.enable({apis:['setTimeout']});
  const button={setAttribute(k,v){this[k]=v}},slider={value:'28',setAttribute(){}};
  const panel={querySelector:q=>q==='button'?button:slider};
  const sources=[],requests=[],errors=[],settings=new Map();
  let level=0, paused=false, next;
  class Context {
    createGain(){ return {connect(){},gain:{setTargetAtTime(v){level=v}}} }
    createBufferSource(){
      return {connect(){},start(){sources.push(this)}};
    }
    async decodeAudioData(){return {duration:102.4}}
    async resume(){paused=false}
    async suspend(){paused=true}
    async close(){paused=true}
  }
  const events=[];
  let channel;
  const globals={
    window:{AudioContext:Context,addEventListener(){},BroadcastChannel:class {
      constructor(name){this.name=name;channel=this}
      postMessage(data){events.push(data)}
    }},
    document:{createElement:()=>panel},
    localStorage:{getItem:k=>settings.get(k),setItem:(k,v)=>settings.set(k,v)},
    fetch:async url=>{
      requests.push(url);
      return next ? await next : {ok:true,arrayBuffer:async()=>new ArrayBuffer(4)};
    }
  };
  for(const [name,value] of Object.entries(globals)){
    const before=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>before?Object.defineProperty(globalThis,name,before):delete globalThis[name]);
  }
  const controls=screenMusic(msg=>errors.push(msg),'home-7',room);
  return {button,slider,controls,requests,sources,errors,channel,events,
    setResponse(value){next=value},
    get paused(){return paused},get volume(){return level},
    async toggle(){button.onclick({stopPropagation(){}});await new Promise(r=>setImmediate(r))}};
}

test('电脑端点播才加载，调音量、阶段更新、暂停与续播都复用单一循环',async t=>{
  const d=setup(t);
  assert.equal(d.button['aria-pressed'],'false');
  assert.deepEqual(d.requests,[]);
  await d.toggle();
  assert.equal(d.sources[0].loop,true);
  d.slider.value='48';d.slider.oninput();
  assert.equal(d.volume,.48);
  d.controls.update({phase:'turn',finished:[]},{phase:'talk',finished:[]});
  assert.ok(d.volume>0&&d.volume<.2);
  t.mock.timers.tick(3201);assert.equal(d.volume,.48);
  const ending={deadline:1234,remaining:null};
  d.controls.timer(ending,0);assert.ok(d.volume<.2);
  t.mock.timers.tick(3201);d.controls.timer(ending,0);assert.equal(d.volume,.48);
  await d.toggle();t.mock.timers.tick(150);
  assert.equal(d.volume,0);assert.ok(d.paused);
  await d.toggle();
  assert.equal(d.volume,.48);assert.equal(d.paused,false);
  assert.deepEqual(d.requests,['/audio/night-lift.mp3']);
  assert.equal(d.sources.length,1);
  d.controls.close();assert.equal(d.button['aria-pressed'],'false');
});

test('请求失败可重试，加载时关闭不误播，快速切换不叠播',async t=>{
  const d=setup(t);
  d.setResponse({ok:false});
  await d.toggle();assert.equal(d.errors.length,1);
  assert.equal(d.button['aria-pressed'],'false');
  let finish;
  d.setResponse(new Promise(resolve=>{finish=resolve}));
  await d.toggle();await d.toggle();
  finish({ok:true,arrayBuffer:async()=>new ArrayBuffer(4)});
  await new Promise(r=>setImmediate(r));assert.equal(d.sources.length,0);
  await d.toggle();await d.toggle();await d.toggle();
  t.mock.timers.tick(200);
  assert.equal(d.paused,false);assert.equal(d.sources.length,1);
  assert.equal(d.requests.length,2);
  d.controls.close();
});

test('房主页和投屏页同步音乐，另一页不重复播放或传输对局数据',async t=>{
  const d=setup(t,'4836');
  assert.equal(d.channel.name,'floor:music:4836');
  const receive=data=>d.channel.onmessage({data});
  assert.equal(d.events[0].type,'query');
  receive({type:'playing',id:'other',volume:55});
  assert.equal(d.button['aria-pressed'],'true');
  assert.equal(d.slider.value,'55');
  assert.equal(d.requests.length,0);
  d.slider.value='31';d.slider.oninput();
  assert.deepEqual(d.events.at(-1),{type:'volume',id:'other',volume:31});
  await d.toggle();
  assert.deepEqual(d.events.at(-1),{type:'pause',id:'other',volume:31});
  assert.equal(d.requests.length,0);
  await d.toggle();
  const active=d.events.at(-1);
  assert.equal(active.type,'playing');
  receive({type:'query'});assert.deepEqual(d.events.at(-1),active);
  receive({type:'volume',volume:49});assert.equal(d.volume,.49);
  receive({type:'pause',id:'other'});assert.equal(d.volume,.49);
  receive({type:'pause',id:active.id});
  t.mock.timers.tick(150);
  assert.equal(d.volume,0);assert.ok(d.paused);
  assert.equal(d.sources.length,1);
  d.controls.close();
});

test('双塔同阶段提交和暂停不用行动顺序，公示时才调低音乐',async t=>{
  const d=setup(t);
  await d.toggle();
  const level=d.volume;
  const choosing={phase:'twins',round:1,twins:{step:2,ready:[]}};
  d.controls.update({...choosing,twins:{step:2,ready:[1]}},choosing);
  d.controls.update({...choosing,remaining:1200},choosing);
  assert.equal(d.volume,level);
  d.controls.update({...choosing,twins:{step:3,ready:[]}},choosing);
  assert.ok(d.volume>0&&d.volume<level);
  d.controls.close();
});
