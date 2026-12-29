'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createSportAudio} = require('../public/sport-audio.js');

const flush = () => new Promise(resolve=>setImmediate(resolve));
const theme = '/audio/sport-relay.mp3';
const clip = name => '/audio/sport-'+name+'.wav';

function setup(t) {
  const requests=[], sources=[], prefs=new Map();
  let now=0;
  class Context {
    createGain() {
      return {connect(){},gain:{setTargetAtTime(value){this.value=value}}};
    }
    createBufferSource() {
      return {playbackRate:{},connect(out){this.gain=out.gain},
        start(){sources.push(this)},stop(){this.stopped=true}};
    }
    async decodeAudioData(url){return url}
    async close(){}
  }
  const globals={
    window:{AudioContext:Context},
    document:{querySelector(){},querySelectorAll:()=>[]},
    localStorage:{getItem:k=>prefs.get(k),setItem:(k,v)=>prefs.set(k,v)},
    performance:{now:()=>now},
    fetch:async url=>{
      requests.push(url);
      return {ok:true,arrayBuffer:async()=>url};
    }
  };
  for(const [key,value] of Object.entries(globals)){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
  }
  return {requests,sources,advance:ms=>{now+=ms},audio:role=>createSportAudio(role,assert.fail)};
}

test('主持台开赛后只循环一份配乐，八种音效均有离线资源',async t=>{
  const {audio,requests,sources}=setup(t);
  const host=audio('host');
  assert.deepEqual(requests,[]);
  host.begin();
  host.begin();
  host.cue('roll');
  await flush();
  const clips=['enter','roll','step','skill','trip','star','swap','finish'].map(clip);
  assert.deepEqual(requests.sort(),[theme,...clips].sort());
  for(const url of requests){
    const bytes=readFileSync(join(__dirname,'../public',url));
    if(url===theme)assert.ok(bytes[0]===0xff||bytes.toString('ascii',0,3)==='ID3');
    else assert.equal(bytes.toString('ascii',0,4),'RIFF');
  }
  assert.deepEqual(sources.map(s=>[s.buffer,s.loop,s.gain.value]),[
    [theme,true,.21],[clip('roll'),false,.51]
  ]);
  host.action('spMusic');
  assert.ok(sources[0].stopped);
  host.action('spFx');
  host.cue('roll');
  audio('host').interact('sportDraft',true);
  await flush();
  assert.equal(sources.length,2);
});

test('手机和投屏默认静音，手机打开声音后仅恢复本端偏好',async t=>{
  const {audio,sources,requests}=setup(t);
  const player=audio('player');
  player.interact('sportDraft',true);
  audio('screen').begin();
  await flush();
  assert.deepEqual(requests,[]);
  player.action('spMusic');
  player.action('spFx');
  player.input({dataset:{volume:'music'},value:'36'});
  player.input({dataset:{volume:'fx'},value:'48'});
  await flush();
  assert.equal(sources.length,2);
  player.dispose();
  const next=audio('player');
  next.begin();
  next.cue('finish');
  audio('screen').interact('sportSelect',true);
  await flush();
  assert.deepEqual(sources.slice(2).map(s=>[s.buffer,s.gain.value]),[[theme,.36],[clip('finish'),.48]]);
});

test('跳过、延迟和离开房间时不补播，密集脚步不会叠加',async t=>{
  const {audio,sources,advance}=setup(t);
  const host=audio('host'),abort=new AbortController();
  host.begin();
  host.cue('skill',0,1,abort.signal);
  abort.abort();
  await flush();
  host.cue('trip');
  advance(1000);
  await flush();
  host.cue('step');
  host.cue('step');
  await flush();
  advance(100);
  host.cue('step');
  await flush();
  host.cue('finish');
  host.dispose();
  await flush();
  assert.deepEqual(sources.map(s=>s.buffer),[theme,clip('step'),clip('step')]);
  assert.ok(sources[0].stopped);
});
