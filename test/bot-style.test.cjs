'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {styleFor,configureBots}=require('../server/bot-style.cjs');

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
