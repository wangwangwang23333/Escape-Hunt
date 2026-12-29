'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {createForestAudio,forestAudioPanel}=require('../public/forest-audio.js');
const {header}=require('../public/views.js');

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const lobby={gameId:'forest',phase:'lobby',code:'6789',version:1,me:'a',players:[{id:'a',name:'小雪',seat:1}]};
const step=(version,stage,actor,events=[])=>({...lobby,version,phase:'forest',round:1,
  forest:{match:'session',n:2,step:version-1,stage,actor,events}});
const start=step(2,'free',null);
const turn=step(3,'hunt','a');
const clip=id=>'/audio/forest-'+id+(id==='theme'?'.mp3':'.wav');

function setup(t){
  let now=1;
  const requests=[],sources=[],storage=new Map();
  class AudioContext{
    createGain(){return {connect(){},gain:{setTargetAtTime(value){this.value=value}}}}
    createBufferSource(){
      return {playbackRate:{},connect(out){this.gain=out.gain},start(){sources.push(this)},stop(){this.stopped=true}};
    }
    async decodeAudioData(url){return url}
    async close(){}
  }
  const globals={
    window:{AudioContext},document:{querySelector(){},querySelectorAll:()=>[]},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    performance:{now:()=>now},fetch:async url=>{requests.push(url);return {ok:true,arrayBuffer:async()=>url}}
  };
  for(const [key,value] of Object.entries(globals)){
    const before=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>before?Object.defineProperty(globalThis,key,before):delete globalThis[key]);
  }
  return {audio:role=>createForestAudio(role,assert.fail),requests,sources,played:()=>sources.map(s=>s.buffer),
    advance:ms=>{now+=ms}};
}

test('森林大厅与对局共用音乐开关，手机独有提醒范围',()=>{
  for(const s of [lobby,turn]){
    for(const host of [true,false])assert.match(header(s,host,false),/data-act="frMusic".*data-act="frAudio"/);
    const phone=header(s,false,true);
    assert.match(phone,/data-act="frAudio".*aria-label="音乐与音效"/);
    assert.doesNotMatch(phone,/data-act="frMusic"/);
  }
  assert.match(forestAudioPanel('player'),/只提醒我行动.*全场音效/);
  assert.doesNotMatch(forestAudioPanel('host'),/frScope/);
  assert.doesNotMatch(header({...lobby,gameId:'sports'},true,false),/frAudio/);
});

test('森林循环配乐和试听音效均随本机包交付',()=>{
  const read=id=>readFileSync(join(__dirname,'../public',clip(id)));
  const music=read('theme');
  assert.ok(music[0]===0xff||music.toString('ascii',0,3)==='ID3');
  const ids=[...forestAudioPanel('host').matchAll(/data-id="(\w+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,6);
  for(const id of ids){
    const wav=read(id);
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.readUInt32LE(4),wav.length-8);
    assert.equal(wav.toString('ascii',8,12),'WAVE');
    const at=wav.indexOf('data',36);
    assert.ok(at>=36&&wav.subarray(at+8).some(byte=>byte));
  }
});

test('森林房主开局确认后播放一份循环配乐，返回大厅停止并记住静音设置',async t=>{
  const {audio,requests,sources,played}=setup(t);
  const host=audio('host');
  host.interact('fillBots',false);
  assert.deepEqual(requests,[]);
  host.interact('forestStart',false);
  assert.deepEqual(requests,['strike','win','loss','draw','turn','phase'].map(clip));
  assert.deepEqual(sources,[]);
  host.live(start,lobby);
  host.live(start,lobby);
  await tick();
  assert.deepEqual(played().sort(),['phase','theme'].map(clip));
  const theme=sources.find(node=>node.loop);
  assert.equal(theme.buffer,clip('theme'));
  host.live(lobby,start);
  assert.ok(theme.stopped);
  host.interact('forestStart',false);
  host.live(start,lobby);
  await tick();
  host.action('frMusic');
  host.action('frFx');
  host.dispose();
  const next=audio('host');
  next.interact('forestStart',false);
  next.live(start,lobby);
  await tick();
  assert.equal(sources.length,4);
  assert.ok(sources.filter(node=>node.loop).every(node=>node.stopped));
});

test('森林手机默认只响本人回合，重复推送、断线重连和后台不补播，投屏默认静音',async t=>{
  const {audio,requests,played}=setup(t);
  const phone=audio('player'),screen=audio('screen');
  screen.interact('full',true);
  screen.strike();
  screen.result('win');
  phone.interact('ready',false);
  phone.live(start,lobby);
  phone.live(turn,start);
  phone.live(turn,start);
  phone.live({...turn,version:4},turn);
  phone.live(turn);
  phone.strike();
  phone.result('loss');
  phone.live(step(9,'extra','a'),turn);
  document.hidden=true;
  phone.live(step(10,'tail','a'),step(9,'hunt','b'));
  document.hidden=false;
  phone.live(step(10,'tail','a'),step(9,'hunt','b'));
  await tick();
  assert.deepEqual(requests,[clip('turn')]);
  assert.deepEqual(played(),[clip('turn')]);
});

test('森林全场音效区分三种对决结果，忽略无效攻击、已取消动画和跨阶段重叠提示',async t=>{
  const {audio,played,sources,advance}=setup(t);
  const phone=audio('player');
  phone.action('frScope','all');
  phone.action('frMusic');
  phone.input({dataset:{volume:'fx'},value:'29'});
  await tick();
  phone.dispose();
  const next=audio('player');
  next.interact('ready',false);
  next.live(start,lobby);
  next.live(turn,start);
  next.strike();
  await tick();
  advance(710);
  next.live(step(4,'auction',null,[{hunt:{outcome:'win'}}]),turn);
  const controller=new AbortController();
  next.strike(controller.signal);
  controller.abort();
  next.strike();
  for(const outcome of ['win','draw','void','loss','spike','skip'])next.result(outcome);
  await tick();
  assert.deepEqual(played().slice(-4),['strike','win','draw','loss'].map(clip));
  assert.equal(sources.at(-1).gain.value,.29);
  assert.equal(played().filter(url=>url===clip('strike')).length,1);
  assert.equal(played().filter(url=>url===clip('phase')).length,1);
  assert.equal(played().filter(url=>url===clip('theme')).length,2);
});

test('替挡、反伤和其他技能使用不同的节奏，手机只提醒本人时保持静音',async t=>{
  const {audio,sources,played}=setup(t);
  const phone=audio('player');
  phone.interact('ready',false);
  phone.live(start,lobby);
  phone.skill(2);
  await tick();
  assert.deepEqual(played(),[]);
  phone.action('frScope','all');
  await tick();
  for(const id of [15,2,18])phone.skill(id);
  await tick();
  assert.deepEqual(played(),['phase','strike','phase'].map(clip));
  assert.deepEqual(sources.map(s=>s.playbackRate.value),[1.34,.79,.90]);
});

test('等待房主时不播放开场音，确认开始后只播放一次',async t=>{
  const {audio,played}=setup(t);
  const host=audio('host');
  host.interact('forestStart',false);
  host.live(start,lobby);
  const waiting=step(3,'waiting',null);
  host.live(waiting,start);
  await tick();
  const chimes=()=>played().filter(url=>url===clip('phase')).length;
  assert.equal(chimes(),1);
  const hunt=step(4,'hunt','a');
  host.live(hunt,waiting);
  host.live(hunt,waiting);
  await tick();
  assert.equal(chimes(),2);
});
