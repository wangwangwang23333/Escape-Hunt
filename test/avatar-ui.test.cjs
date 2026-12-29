'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');

test('头像选择器提供 24 张不同的内置插画和 10 张座位头像',async()=>{
  const {avatarArt,avatarNames}=await import('../public/avatar-art.js');
  const {facePicker,faceId,avatar}=await import('../public/avatars.js');
  const custom=new Set();
  for(const [tab,n] of [['toon',12],['meme',12],['original',10]]){
    const choices=facePicker(tab+'-1',tab);
    assert.equal((choices.match(/class="face-option"/g)||[]).length,n);
    assert.match(choices,/data-id="default"/);
    for(let i=1;i<=n;i++){
      const id=tab+'-'+i;
      assert.equal(faceId(id),id);
      assert.ok(choices.includes('data-id="'+id+'"'));
      if(tab==='original')continue;
      assert.ok(avatarNames[id]);
      const art=avatarArt(id);
      assert.match(art,/^<svg/);
      assert.doesNotMatch(art,/<script|\shref=|\sid=|url\(/i);
      custom.add(art);
    }
    assert.equal(faceId(tab+'-'+(n+1)),'default');
  }
  assert.equal(custom.size,24);
  assert.match(avatar(10),/class="seat-ten"/);
  assert.match(avatar(1,true,'original-10'),/class="seat-ten".*class="sh-ghost"/s);
  assert.doesNotMatch(avatar(10,false,'toon-1'),/seat-ten/);
  assert.match(avatar(10,false,'original-9'),/--x:100%;--y:100%/);
  assert.match(avatar(9,false,'original-8'),/--x:50%;--y:100%/);
  assert.match(avatar(2,true,'meme-1'),/data-face="meme-1".*class="sh-ghost"/s);
  assert.match(avatar(2,false,'<img>'),/data-face="default" style="--x:50%;--y:0%"/);
});

test('手机左上角和大厅座位均按玩家的自选头像展示，座号变动不影响选择',async()=>{
  const {header,phoneView}=await import('../public/views.js');
  const s={me:'a',phase:'lobby',code:'1234',players:[{id:'a',seat:1,name:'甲',avatar:'toon-2'},{id:'b',seat:3,name:'乙',avatar:'meme-3'}]};
  for(const seat of [1,8,10]){
    s.players[0].seat=seat;
    assert.match(header(s,false,true),/data-act="avatar".*data-face="toon-2"/s);
    const view=phoneView(s);
    assert.match(view,/data-face="toon-2"/);
    assert.match(view,/data-face="meme-3"/);
  }
});

test('14 个座位都有独立的默认头像和广场小人，玩家选图后优先使用自选头像',async()=>{
  const {avatar}=await import('../public/avatars.js');
  const {sprite,seatFace}=await import('../public/plaza-sprites.js');
  const seats=Array.from({length:14},(_,i)=>i+1);
  assert.equal(new Set(seats.map(n=>avatar(n))).size,14);
  assert.equal(new Set(seats.map(n=>sprite(n))).size,14);
  for(const n of seats.slice(10)){
    assert.match(avatar(n),/<svg/);
    assert.equal(avatar(n).replace('data-face="default"','data-face="'+seatFace(n)+'"'),avatar(1,false,seatFace(n)));
    assert.equal(sprite(n),sprite(1,seatFace(n)));
    assert.equal(avatar(n,false,'original-3'),avatar(3,false,'original-3'));
    assert.equal(sprite(n,'meme-1'),sprite(1,'meme-1'));
  }
});
