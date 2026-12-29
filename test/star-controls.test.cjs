'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const engine = require('../server/starwar.cjs');
const {starTask, botControls, nextSpeed, botDelay} = require('../public/star-auto.js');
const {liveCues, createStarAudio, audioPanel, starAudioButton, starClips} = require('../public/star-audio.js');

const mixed = [{seat:2}, {seat:5,bot:true}, {seat:8,bot:true}];
const match = (stage, extra = {}, players = mixed) => ({
  phase:'starwar', players, star:{stage, current:0, ...extra}
});

test('人机调度只在全人机对局代为结束讨论，其他行动严格看当前席位和阶段', () => {
  assert.equal(starTask({phase:'lobby',players:mixed}), null);
  for (const stage of ['free','discuss']) {
    assert.equal(starTask(match(stage)), null);
    assert.deepEqual(starTask(match(stage, {}, mixed.slice(1))), {type:'star',op:'advance'});
    assert.equal(starTask(match(stage, {}, [])), null);
  }
  for (const stage of ['order','mine','claim','shop']) {
    const state = match(stage, {current:5});
    assert.deepEqual(starTask(state), {type:'starBot'});
    assert.equal(starTask(match(stage, {current:2})), null);
    assert.equal(starTask({...state, phase:'ended'}), null);
    assert.equal(starTask({...state, players:[mixed[0]]}), null);
  }
});

test('暗标仅调度仍有资格且尚未出价的人机，等待真人时单步按钮禁用', () => {
  const wait = match('bid', {eligible:[2,8],submitted:[8]});
  const active = match('bid', {eligible:[2,8],submitted:[2]});
  assert.equal(starTask(wait), null);
  assert.deepEqual(starTask(active), {type:'starBot'});
  assert.match(botControls(wait), /data-act="saStep"[^>]*disabled/);
  const controls = botControls(active, {paused:true,speed:4});
  assert.match(controls, /aria-pressed="true"/);
  assert.match(controls, /继续人机/);
  assert.match(controls, /4×/);
  assert.doesNotMatch(controls, /data-act="saStep"[^>]*disabled/);
  assert.equal(botControls(match('free', {}, [mixed[0]])), '');
});

test('人机速度按一、二、四倍循环，复合触雷事件保留展示时间，快进有最小间隔', () => {
  assert.deepEqual([1,2,4].map(nextSpeed), [2,4,1]);
  assert.equal(botDelay(match('free'), 2), 1400);
  assert.equal(botDelay(match('discuss'), 4), 700);
  assert.equal(botDelay(match('bid'), 4), 180);
  assert.equal(botDelay(match('claim'), 2), 550);
  assert.equal(botDelay(match('order'), 1), 1500);
  assert.equal(botDelay(match('claim', {event:{type:'blast'}}), 2), 1100);
  assert.equal(botDelay(match('order', {event:{type:'arrange',effect:'blast'}}), 1), 2200);
});

test('大屏从真实公开投影触发音效，暗标和雷达静默，末席触雷进入排序也只响一次', () => {
  const room = {phase:'lobby',players:new Map([['a',{seat:1}],['b',{seat:2}]]),game:{}};
  engine.start(room);
  const cue = liveCues();
  let version = 1;
  const screen = () => ({code:'2109',version,star:engine.project(room, null)});
  assert.equal(cue(screen()), undefined);
  function run(me, op, data) {
    const old = screen();
    engine.act(room, me, {op,...data});
    version++;
    const now = screen();
    assert.equal(now.star.self, undefined);
    const sound = cue(now,old);
    assert.equal(cue(structuredClone(now),old), undefined);
    return sound;
  }
  assert.equal(run('host','advance'), 'bid');
  assert.equal(run('a','bid',{amount:3}), undefined);
  assert.equal(run('b','bid',{amount:0}), 'control');
  assert.equal(run('a','order',{order:[1,2]}), 'order');
  room.game.star.people[1].bag.radar = 1;
  assert.equal(run('a','radar'), undefined);
  run('a','mine',{cell:14});
  run('b','mine',{cell:15});
  run('host','advance');
  run('a','order',{order:[1,2]});
  assert.equal(run('a','claim',{cell:0}), 'claim');
  run('a','end');
  assert.equal(run('b','claim',{cell:14}), 'blast');
  const event = screen().star.event;
  assert.equal(event.type, 'arrange');
  assert.deepEqual(event.blast, [14]);
  assert.ok(event.effectId && event.effectId !== event.id);
});

test('音效按房间与事件编号去重，同一爆炸跨帧、撤销重做、断线首帧都不补播', () => {
  const next = liveCues();
  const state = (version, event, code = '1100') => ({version,code,star:{event}});
  const first = state(1,{id:'a',type:'claim'});
  const hit = state(2,{id:'b',type:'blast'});
  assert.equal(next(first), undefined);
  assert.equal(next(hit,first), 'blast');
  assert.equal(next(state(3,{id:'c',type:'result',effectId:'b',effect:'blast'}), hit), undefined);
  assert.equal(next({...first,version:4}, hit), undefined);
  assert.equal(next({...hit,version:5}, first), undefined);
  assert.equal(next(state(2,{id:'stale',type:'car'}), hit), undefined);
  const other = state(1,first.star.event,'2200');
  assert.equal(next(other,hit), undefined);
  assert.equal(next(state(2,hit.star.event,'2200'),other), 'blast');
});

function soundDevice(t) {
  const requests = [], sources = [], channels = [], errors = [], store = new Map();
  class Context {
    currentTime = 10;
    createGain() {
      const values = [];
      channels.push(values);
      return {connect(){}, gain:{setTargetAtTime(value,time){values.push({value,time})}}};
    }
    createBufferSource() {
      return {playbackRate:{}, connect(){}, disconnect(){}, start(){sources.push(this)}, stop(){this.stopped=true}};
    }
    async decodeAudioData(id) { return {id}; }
    async close() {}
  }
  const globals = {
    window:{AudioContext:Context},
    document:{querySelector:()=>null,querySelectorAll:()=>[]},
    localStorage:{getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)},
    fetch:async url => { requests.push(url); return {ok:true,arrayBuffer:async()=>url}; }
  };
  for (const [name,value] of Object.entries(globals)) {
    const before = Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(() => before ? Object.defineProperty(globalThis,name,before) : delete globalThis[name]);
  }
  const audio = createStarAudio('screen',message=>errors.push(message));
  return {audio,requests,sources,channels,errors,store};
}
const flush = () => new Promise(resolve=>setImmediate(resolve));

test('设备首次交互才加载音频，重复事件不叠播，触雷时压低配乐并恢复，循环复用缓存', async t => {
  const {audio, requests, sources, channels, errors} = soundDevice(t);
  const first = {code:'9001',version:4,star:{event:{type:'claim',id:'claim'}}};
  const hit = {code:'9001',version:5,star:{event:{type:'blast',id:'blast'}}};
  audio.live(first);
  assert.deepEqual(requests, []);
  audio.action('stMusic');
  await flush();
  assert.equal(sources.length, 1);
  assert.equal(sources[0].loop, true);
  audio.live(hit, first);
  audio.live(hit, first);
  await flush();
  assert.equal(sources.length, 2);
  assert.equal(sources[1].buffer.id, '/audio/star-blast.wav');
  const [quiet, normal] = channels[0].slice(-2);
  assert.ok(quiet.value < normal.value && quiet.time < normal.time);
  assert.equal(normal.value, .4);
  audio.action('stMusic');
  assert.equal(sources[0].stopped, true);
  audio.action('stMusic');
  await flush();
  assert.equal(sources[2].loop, true);
  assert.deepEqual(requests, ['/audio/star-orbit.mp3','/audio/star-blast.wav']);
  audio.dispose();
  assert.equal(sources[2].stopped, true);
  assert.deepEqual(errors, []);
});

test('操作音与音量选项仅作用于当前设备，关闭音效时交互和试听均静默', async t => {
  const {audio, requests, store, sources} = soundDevice(t);
  assert.match(starAudioButton(true), /aria-label="音乐与音效"/);
  assert.match(audioPanel(), /data-volume="fx"/);
  audio.interact('swCell');
  await flush();
  audio.input({dataset:{volume:'fx'},value:'28'});
  audio.action('stFx');
  audio.interact('swCell');
  audio.action('stSample','blast');
  audio.cue('claim');
  await flush();
  assert.equal(sources.length, 1);
  assert.deepEqual(requests, ['/audio/star-tap.wav']);
  assert.deepEqual(JSON.parse(store.get('star-audio:screen')), {fx:28,music:40,enabled:false});
  assert.ok(!store.has('star-audio:phone'));
  audio.action('stFx');
  audio.action('stSample','claim');
  await flush();
  assert.deepEqual(requests, ['/audio/star-tap.wav','/audio/star-claim.wav']);
  assert.equal(sources.length, 3);
  audio.dispose();
});

test('本地星际配乐含连续 MPEG-1 Layer III 帧，音效为非静音 PCM WAV', () => {
  const read = name => readFileSync(join(__dirname,'../public/audio/star-' + name));
  const music = read('orbit.mp3');
  // ID3v2 uses a four-byte synchsafe length. Check real frames past the tag.
  let p = music.toString('ascii',0,3) === 'ID3' ?
    10 + music.subarray(6,10).reduce((n,byte)=>n*128+byte,0) : 0;
  for (let i=0; i<3; i++) {
    assert.equal(music.readUInt16BE(p) & 0xfffe, 0xfffa);
    const bitrate = [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320][music[p+2]>>4];
    const hz = [44100,48000,32000][(music[p+2]>>2)&3];
    assert.ok(bitrate && hz);
    p += Math.floor(144000*bitrate/hz) + ((music[p+2]>>1)&1);
  }
  assert.ok(music.length > p);
  for (const name of starClips) {
    const wav = read(name + '.wav');
    assert.equal(wav.toString('ascii',0,4), 'RIFF');
    assert.equal(wav.readUInt32LE(4), wav.length - 8);
    assert.equal(wav.toString('ascii',8,16), 'WAVEfmt ');
    assert.equal(wav.readUInt16LE(20), 1);
    assert.equal(wav.readUInt16LE(34), 16);
    const data = wav.indexOf('data',36);
    assert.ok(data >= 36);
    const size = wav.readUInt32LE(data+4);
    assert.ok(size <= wav.length-data-8 && size/wav.readUInt32LE(28) > .05);
    assert.ok(wav.subarray(data+8,data+8+size).some(byte=>byte));
  }
});

test('星际音效 · 排序后的三个阶段各有提示，最后一格先爆炸再揭晓名次',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {audio,sources}=soundDevice(t);
  const clips=()=>sources.map(s=>s.buffer.id.split('star-')[1].split('.')[0]);
  audio.prime();
  for(const stage of ['mine','claim','shop']){
    audio.cue('order',{stage});
    await flush();
  }
  assert.deepEqual(clips(),['deploy','advance','market']);
  const old={code:'3210',version:5,star:{event:{id:'one',type:'claim'}}};
  const result={...old,version:6,star:{event:{id:'two',type:'result',effect:'blast',effectId:'hit',blast:[12,13,14]}}};
  audio.live(old);
  assert.equal(audio.live(result,old),'blast');
  audio.live(result,result);
  await flush();
  assert.equal(clips().at(-1),'blast');
  t.mock.timers.tick(1300);await flush();
  assert.deepEqual(clips().slice(3),['blast','result']);
  audio.dispose();
});

test('星际音效 · 雷达和排雷手默认保密，开启后只在本人设备提示，A1 排雷保留占领动画',async t=>{
  const {audio:screen,sources}=soundDevice(t);
  const phone=createStarAudio('player',assert.fail);
  const clips=()=>sources.map(s=>s.buffer.id);
  assert.match(audioPanel('player'),/stPrivate/);
  assert.doesNotMatch(audioPanel('screen'),/stPrivate/);
  const state=(version,id,type,radar,defuse,pending=null)=>({code:'1234',me:'a',version,
    star:{event:{type,id},self:{radar:radar?null:[0,1],pending,bag:{radar,defuse}}}});
  const old=state(1,'m','mine',1,1),scan=state(2,'m','mine',0,1);
  const pending=state(3,'o','order',0,1,0),safe=state(4,'c','claim',0,0);
  phone.prime();phone.live(old);phone.live(scan,old);await flush();
  assert.deepEqual(clips(),[]);
  phone.live(pending,scan);phone.live(safe,pending);await flush();
  assert.deepEqual(clips(),['/audio/star-claim.wav']);
  phone.dispose();
  const personal=createStarAudio('player',assert.fail);
  personal.prime();personal.action('stPrivate');
  personal.live(old);personal.live(scan,old);personal.live(scan,old);await flush();
  assert.equal(clips().filter(id=>id.endsWith('radar.wav')).length,1);
  personal.live(pending,scan);
  assert.equal(personal.live(safe,pending),'claim');await flush();
  assert.equal(clips().at(-1),'/audio/star-defuse.wav');
  screen.prime();screen.live(old);screen.live(scan,old);screen.live(pending,scan);screen.live(safe,pending);
  await flush();
  assert.equal(clips().at(-1),'/audio/star-claim.wav');
  assert.equal(clips().filter(id=>id.endsWith('defuse.wav')).length,1);
  screen.dispose();personal.dispose();
});
