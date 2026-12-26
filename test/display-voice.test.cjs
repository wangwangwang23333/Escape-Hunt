'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {stageTrack}=require('../public/sound.js');
const {header}=require('../public/views.js');

const room={code:'1234',phase:'lobby',round:0,finished:[],checks:{},current:null,remaining:null,
  players:[{seat:1,id:'one',name:'晴空'},{seat:2,name:'阿乐',bot:true}]};
test('大屏能开启语音，不能推进游戏，手机没有公共语音开关',()=>{
  const display=header(room,false,false);
  assert.match(display,/data-act="sound".*开启语音/);
  assert.doesNotMatch(display,/data-act="(?:advance|pause|remove|settings|publish)"/);
  assert.match(header(room,true,false),/data-act="sound"/);
  assert.doesNotMatch(header({...room,me:'one'},false,true),/data-act="sound"/);
});

test('开局、真人行动与结算按阶段播报，重复同步、暂停以及等待人机移动时保持安静',()=>{
  const talk={...room,phase:'talk',round:1},turn={...talk,phase:'turn',current:1};
  assert.equal(stageTrack(talk),undefined);
  assert.equal(stageTrack(talk,room),'talk');
  assert.equal(stageTrack({...talk,initiative:{pending:true}},talk),'bell');
  assert.equal(stageTrack(turn,talk),'turn');
  assert.equal(stageTrack({...turn,version:4},turn),undefined);
  assert.equal(stageTrack({...turn,remaining:1000},talk),undefined);
  const bot={...turn,current:2,finished:[1]};
  assert.equal(stageTrack(bot,turn),undefined);
  assert.equal(stageTrack({...bot,finished:[1,2]},bot),'done');
  for(const phase of ['items','rations','dice'])assert.equal(stageTrack({...turn,phase},turn),'bell');
  for(const phase of ['ended','review'])assert.equal(stageTrack({...turn,phase},turn),'review');
  assert.equal(stageTrack({...talk,phase:'playback'},turn),undefined);
});

// Independent modules represent tabs, with a shared room stamp and clock.
let tabId=0;
async function audioTabs(t,locks){
  t.mock.timers.enable({apis:['setTimeout']});
  const starts=[],stops=[],notices=[],settings=new Map(),offline=new Set();
  class Audio {
    state='running';currentTime=0;
    async resume(){}
    async decodeAudioData(bytes){return this.role+':'+bytes}
    createBufferSource(){return {start(){starts.push(this.buffer)},stop(){stops.push(this.buffer)},connect(){}}}
    createGain(){return {gain:{},connect(){}}}
  }
  const globals={
    window:{},document:{addEventListener(){},querySelector(){return null}},navigator:{locks},
    localStorage:{getItem:k=>settings.get(k),setItem:(k,v)=>settings.set(k,v)},
    fetch:async path=>{
      if(offline.has(path))throw Error('断网');
      return {ok:true,arrayBuffer:async()=>path};
    }
  };
  for(const [name,value] of Object.entries(globals)){
    const prev=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true});
    t.after(()=>prev?Object.defineProperty(globalThis,name,prev):delete globalThis[name]);
  }
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  async function tick(ms=0){
    await flush();
    t.mock.timers.tick(ms);
    await flush();
  }
  async function open(role){
    const audio=await import('../public/sound.js?tab='+(++tabId));
    window.AudioContext=class extends Audio {role=role};
    audio.wireSound(role==='screen',text=>notices.push([role,text]));
    audio.cue(room);
    if(role==='host')audio.prime();
    await tick();
    return audio;
  }
  return {open,tick,starts,stops,notices,offline};
}
test('独立投屏加载语音，到时只提醒一次，离开房间后停止声音',async t=>{
  const {open,tick,starts,stops,notices}=await audioTabs(t);
  const a=await open('screen');
  const next={...room,version:2,phase:'talk',round:1,deadline:1000};
  a.cue(next,room);await tick();
  assert.deepEqual(starts,['screen:/audio/bell.wav','screen:/audio/talk.wav']);
  a.timeout(next,0);a.timeout(next,0);await tick();
  assert.equal(starts.filter(v=>v==='screen:/audio/time.wav').length,1);
  a.detach();assert.equal(stops.length,4);
  a.timeout({...next,deadline:2000},0);await tick();
  assert.equal(starts.length,4);
  assert.deepEqual(notices,[]);
});

const turn=current=>({...room,phase:'turn',round:1,current,version:current+1,players:[{seat:1},{seat:2}],deadline:1000});
for(const locked of [false,true]){
  test('连续推进时过期的主持台提醒不会覆盖投屏已播记录'+(locked?'（有 Web Locks）':'（无 Web Locks）'),async t=>{
    const locks=locked?{request:async(key,take)=>take()}:undefined;
    const {open,tick,starts}=await audioTabs(t,locks);
    const tabs=[await open('host'),await open('screen')];
    for(const a of tabs)a.cue(turn(1),room);
    await tick(90);
    for(const a of tabs)a.cue(turn(2),turn(1));
    await tick(80);await tick(110);
    assert.deepEqual(starts,Array(2).fill(['screen:/audio/bell.wav','screen:/audio/turn.wav']).flat());
    // A timeout has a longer host delay. Change stage just before it ends.
    for(const a of tabs)a.timeout(turn(2),0);
    await tick(400);
    for(const a of tabs)a.cue({...turn(2),phase:'review',version:4},turn(2));
    await tick(90);await tick(110);
    assert.deepEqual(starts.slice(4),['screen:/audio/bell.wav','screen:/audio/time.wav','screen:/audio/bell.wav','screen:/audio/review.wav']);
  });
}
test('大屏语音文件失败时不抢播，主持台接管，恢复后由大屏正常播放',async t=>{
  const {open,tick,starts,notices,offline}=await audioTabs(t);
  const host=await open('host');
  offline.add('/audio/turn.wav');
  const tabs=[host,await open('screen')];
  for(const a of tabs)a.cue(turn(1),room);
  await tick(250);
  assert.deepEqual(starts,['host:/audio/bell.wav','host:/audio/turn.wav']);
  assert.equal(notices.length,1);
  assert.equal(notices[0][0],'screen');
  offline.clear();
  for(const a of tabs)a.cue(turn(2),turn(1));
  await tick(250);
  assert.deepEqual(starts.slice(2),['screen:/audio/bell.wav','screen:/audio/turn.wav']);
  assert.equal(notices.length,1);
});
test('独立大屏断网提示重试，恢复后无需刷新即可播放',async t=>{
  const {open,tick,starts,notices,offline}=await audioTabs(t);
  offline.add('/audio/bell.wav').add('/audio/turn.wav');
  const screen=await open('screen');
  screen.cue(turn(1),room);await tick();
  assert.deepEqual(starts,[]);
  assert.match(notices[0][1],/语音加载失败.*重试/);
  offline.clear();
  screen.cue(turn(2),turn(1));await tick();
  assert.deepEqual(starts,['screen:/audio/bell.wav','screen:/audio/turn.wav']);
});
