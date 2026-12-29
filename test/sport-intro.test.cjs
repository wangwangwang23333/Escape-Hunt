'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {sportIntro}=require('../public/sport-intro.js');
const {athletes,trackName}=require('../public/sport-rules.js');
const {sprite}=require('../public/sport-sprites.js');
const {esc,num}=require('../public/shared.js');

function opening(seats) {
  const players=Array.from(new Set(seats),seat=>({seat,id:'p'+seat,name:'球员<'+seat+'>&"'}));
  const ids=[11,25,52,19,69,74,61,83];
  const runners=seats.map((seat,i)=>({seat,id:ids[i]}));
  return {round:2,rounds:4,players,sport:{track:'wild',stage:'race',runners}};
}

for(const seats of [[2,1,2,1],[4,5,6,1,2,3],[1,2,3,4,5,6,1,2]]) {
  test('登场顺序、队伍和公开技能一致 · '+seats.length+' 位选手',()=>{
    const s=opening(seats);
    for(const phone of [false,true]){
      const html=sportIntro(s,phone);
      assert.ok(html.startsWith('<main class="sp-intro'));
      assert.ok(html.includes(trackName.wild)&&html.includes('第 2 / 4 场'));
      assert.ok(html.includes('data-act="sportSkip"'));
      assert.ok(!html.includes('data-act="close"'));
      const cards=html.match(/<button\b[^>]*data-entrant="\d+"[^>]*>[\s\S]*?<\/button>/g);
      assert.equal(cards.length,seats.length);
      s.sport.runners.forEach(({seat,id},i)=>{
        const {name,cue,when,summary}=athletes[id];
        const player=s.players.find(p=>p.seat===seat);
        for(const value of ['data-entrant="'+id+'"','data-team="'+seat+'"',num(seat),esc(player.name),
          sprite(id),esc(name),esc(when),esc(cue||summary)])assert.ok(cards[i].includes(value),name);
        assert.ok(!cards[i].includes(player.name));
      });
    }
  });
}

test('重看阵容直接显示所有完整技能，关闭按钮不触发跳过',()=>{
  const s=opening([1,2,3]);
  const html=sportIntro(s,true,{static:true});
  assert.ok(html.includes('data-act="close"')&&html.includes('关闭'));
  assert.ok(!html.includes('sportSkip'));
  assert.equal(html.match(/is-shown/g).length,3);
  for(const {id} of s.sport.runners)assert.ok(html.includes(esc(athletes[id].summary)));
});

test('神秘蛋继承技能、暗猜冠军和比赛结果不影响公开亮相或重看阵容',()=>{
  const s=opening([1,2,3]);
  const secret=structuredClone(s);
  secret.sport.self={powers:[{id:11,abilities:[11,35]}],prompt:{title:'猜冠军'}};
  Object.assign(secret.sport.runners[0],{abilities:[11,35],rank:1});
  Object.assign(secret.sport.runners[1],{prediction:11});
  for(const review of [false,true]) {
    const options={static:review};
    assert.equal(sportIntro(secret,true,options),sportIntro(s,true,options));
  }
});
