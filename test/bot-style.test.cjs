'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {styleFor,configureBots,openingBuild}=require('../server/bot-style.cjs');
const {spawn,distance}=require('../public/routes.mjs');

test('同一职业和风格也有多种合法开局，雇佣兵的出生偏好不同且能到达补给点',()=>{
  const preferred={aggressive:'103',balanced:'B402',cautious:'B603'};
  for (const job of ['雇佣兵','化学家','私家侦探']) for (const style of Object.keys(preferred)) {
    const builds=new Set(),starts=new Map();
    // Enumerate each bin instead of depending on luck in a short sample.
    for (let a=0;a<10;a++) for (let b=0;b<60;b++) {
      const rolls=[a,b];
      const {power,speed,load,location}=openingBuild(job,style,n=>rolls.shift()%n);
      assert.equal(power+speed+load,10);
      assert.ok(power>=4 && speed>=2 && load>=1 && spawn.includes(location));
      builds.add([power,speed,load].join());
      starts.set(location,1+(starts.get(location)||0));
      if (job==='雇佣兵') {
        assert.ok(['B107','B501','B505','202'].some(target=>distance(location,target)<=speed));
      }
    }
    assert.ok(builds.size>=3 && starts.size>=4);
    if (job==='雇佣兵') assert.equal(starts.get(preferred[style]),Math.max(...starts.values()));
  }
});

test('混合风格按实际人机分组，不因空座重复，存档后分配不变',()=>{
  const seats=[10,3,9,5,2,4,6];
  const room={guided:true,game:{},examples:seats.map(seat=>({seat,bot:true}))};
  configureBots(room,{botStyle:'mixed',botOffers:false});
  const modes=seats.map(seat=>styleFor(room,seat));
  for(const i of [0,3])assert.deepEqual(modes.slice(i,i+3).sort(),['aggressive','balanced','cautious']);
  const copy=structuredClone(room);
  assert.deepEqual(seats.map(seat=>styleFor(copy,seat)),modes);
  assert.equal(copy.game.botOffers,false);
  assert.equal(styleFor(room,1),'balanced');
});

test('旧局保持均衡，开局可沿用房间偏好或指定全桌风格',()=>{
  const room={guided:true,game:{},examples:[{seat:8,bot:true}]};
  configureBots(room,{});
  assert.equal(styleFor(room,8),'balanced');
  room.prefs={botOffers:false,botStyle:'aggressive'};
  configureBots(room,{});
  assert.equal(styleFor(room,8),'aggressive');
  assert.equal(room.game.botOffers,false);
  configureBots(room,{botStyle:'cautious',botOffers:true});
  assert.equal(styleFor(room,8),'cautious');
  assert.equal(room.game.botOffers,true);
});
