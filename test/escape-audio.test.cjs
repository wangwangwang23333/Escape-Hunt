'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {createEscapeAudio,phaseCue}=require('../public/escape-audio.js');

const room={code:'1234',gameId:'escape-hunt',phase:'lobby',version:1,round:0,finished:[],remaining:null,
  players:[{seat:1,id:'a'},{seat:2,bot:true}]};
const next=(s,phase,extra)=>({...s,phase,round:1,version:s.version+1,...extra});
const talk=next(room,'talk'),turn=next(talk,'turn',{current:1});
const playback=next(turn,'playback',{current:null});
const attack={text:'火箭筒袭击 · 104'};
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('阶段提示跟随公开进度，掷骰只在点数揭晓时响，重绘、暂停和跳过的讨论不补播',()=>{
  const opening={...talk,checks:{openingPending:true}};
  assert.equal(phaseCue(opening,room),'room');
  assert.equal(phaseCue(next(opening,'talk',{checks:{opening:{events:['104 战斗']}}}),opening),'battle');
  assert.equal(phaseCue({...talk,initiative:{pending:true}},room),'card');
  assert.equal(phaseCue({...talk,skipDiscussion:true},room),undefined);
  assert.equal(phaseCue(talk,room),'scan');
  assert.equal(phaseCue(turn,talk),'turn');
  assert.equal(phaseCue({...turn,current:2},talk),undefined);
  assert.equal(phaseCue(next(turn,'turn',{finished:[1]}),turn),'done');
  assert.equal(phaseCue(next(turn,'turn',{swapPending:true}),turn),'trade');
  for(const [phase,id] of Object.entries({rations:'rations',items:'gear',ended:'finish'}))
    assert.equal(phaseCue(next(playback,phase),playback),id);
  const die=result=>({checks:{dice:{id:'d1',result}}});
  const waiting=next(playback,'dice',die(null)),rolled=next(waiting,'dice',die(6));
  assert.equal(phaseCue(waiting,playback),'item');
  assert.equal(phaseCue(rolled,waiting),'dice');
  for(const s of [waiting,{...rolled,remaining:5},{...rolled,version:10}])assert.equal(phaseCue(s,waiting),undefined);
  assert.equal(phaseCue(next(rolled,'dice'),rolled),undefined);
});

function setup(t){
  const played=[],saved=new Map(),files=new Set();
  t.mock.timers.enable({apis:['setTimeout']});
  class AudioContext{
    state='running';
    createGain(){return {gain:{setTargetAtTime(){}},connect(){}}}
    createBufferSource(){
      return {playbackRate:{},connect(){},start(){played.push(this)},stop(){this.stopped=true}};
    }
    async decodeAudioData(url){return url}
    async close(){}
  }
  const globals={window:{AudioContext},navigator:{},document:{querySelector(){},querySelectorAll:()=>[]},
    localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},
    fetch:async url=>{files.add(url);return {ok:true,arrayBuffer:async()=>url}}};
  for(const [k,v] of Object.entries(globals)){
    const prev=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{value:v,configurable:true});
    t.after(()=>prev?Object.defineProperty(globalThis,k,prev):delete globalThis[k]);
  }
  return {played,files,saved,open:role=>createEscapeAudio(role,assert.fail)};
}

test('投屏优先，房主后备。暂停中断轰炸，初次加载不补播，剩五秒只提醒一次',async t=>{
  const {played,open,files}=setup(t);
  const host=open('host'),screen=open('screen'),controller=new AbortController();
  for(const device of [host,screen]){
    device.live(turn);
    device.live(playback,turn);
    device.frame(playback,3,attack,{signal:controller.signal});
  }
  await flush();t.mock.timers.tick(200);await flush();
  assert.deepEqual(played.map(s=>s.buffer),['/audio/escape-rocket.wav']);
  controller.abort();
  assert.ok(played[0].stopped);
  const late=open('screen');
  late.live(playback);
  late.frame(playback,4,{text:'新增毒气楼层 · B7',map:{added:['B7']}},{});
  screen.action('ehFx');
  host.live(next(playback,'items'),playback);
  await flush();t.mock.timers.tick(200);await flush();
  assert.deepEqual(played.slice(1).map(s=>s.buffer),['/audio/escape-gear.wav']);
  for(const left of [6,5,5,4])late.timer({...talk,deadline:2000},left);
  await flush();
  assert.deepEqual(played.slice(2).map(s=>s.buffer),['/audio/escape-tick.wav']);
  for(const url of files){
    const wav=readFileSync(join(__dirname,'../public',url));
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.readUInt32LE(4)+8,wav.length);
  }
});

test('手机默认静音，启用后只播本人行动与操作，私密目标不会写入共享存储',async t=>{
  const {played,open,files,saved}=setup(t);
  const phone=open('player'),mine={...turn,me:'a',sheet:{plan:{}}};
  phone.prime();phone.live(mine,talk);await flush();
  assert.equal(files.size,0);
  phone.action('ehFx');await flush();
  phone.live(mine,talk);await flush();
  phone.confirm('sheet',{op:'rocket'},mine,next(mine,'turn',{sheet:{plan:{rocket:'B204'}}}));
  await flush();
  phone.live(playback,mine);phone.frame(playback,3,attack,{});await flush();
  assert.deepEqual(played.map(s=>s.buffer),['done','turn','lock'].map(id=>'/audio/escape-'+id+'.wav'));
  assert.deepEqual([...saved.keys()],['escape-audio:player']);
  assert.ok(!JSON.stringify([...saved]).includes('B204'));
});
