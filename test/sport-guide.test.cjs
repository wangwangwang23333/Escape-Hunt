'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {sportGuide,sportTrackGuide} = require('../public/sport-guide.js');
const {awards, trackName, tracks, athletes} = require('../public/sport-rules.js');
const {twists} = require('../public/sport-twists.js');
const {act} = require('../server/sports.cjs');

const guide = sportGuide();

test('快速开局示例与双人局每批、三人局每趟的实际轮抽顺序一致', () => {
  for(const [team,n] of [['duel',2], ['group',3]]){
    const players = new Map(Array.from({length:n},(_,i)=>['p'+i,{id:'p'+i,seat:i+1}]));
    const room = {game:{},phase:'lobby',players,version:1};
    act(room,'host',{op:'start'});
    const example = guide.split('data-sg-team="'+team+'"')[1].split('</ol>')[0];
    const seats = [...example.matchAll(/data-team="(\d+)"/g)].map(m=>Number(m[1]));
    assert.deepEqual([...seats,...seats],room.game.sport.draft);
  }
});

test('赛道计分按赛道组合展示标准和极速赛程，大厅默认巡回赛，旧存档保留一代赛程', () => {
  const base=['mild','wild'],wind=['twist','whirl'];
  for(const [g,first,last] of [[undefined,base,wind],[{circuit:'tour'},base,wind],
      [{circuit:'wind'},wind,wind],[{circuit:'base'},base,base],[{},base,base]]){
    const html=sportGuide(g);
    for(const rounds of [2,4]){
      const table = html.split('data-sg-races="'+rounds+'"')[1].split('</table>')[0];
      const rows = [...table.matchAll(/<td>([^<]+)<\/td>/g)].map(m=>m[1]);
      const expected = (rounds===2?last:[...first,...last]).flatMap((track,i)=>[
        trackName[track],
        ...awards(i+1,rounds).map(n=>'+'+n)
      ]);
      assert.deepEqual(rows,expected);
    }
  }
});

test('赛道说明列出的每个格号和效果都来自对局配置', () => {
  const boards = guide.split('class="sg-tracks"')[1].split('</details>')[0].split('<ol>').slice(1);
  assert.equal(boards.length,4);
  for(const [index,cells] of Object.values(tracks).entries()) {
    const html=boards[index];
    const positions = [...html.matchAll(/aria-label="第 (\d+) 格，([^"]+)"/g)];
    assert.deepEqual(positions.map(m=>m[1]), Object.keys(cells));
    for (const [,pos,label] of positions) {
      const effect= cells[pos];
      assert.equal(label,typeof effect==='number' ? (effect>0?'前进':'后退')+Math.abs(effect)+' 格'
        : effect.startsWith('portal:') ? '传送到第 '+effect.slice(7)+' 格'
        : {star:'铜星',double:'双星',trip:'绊倒',swap:'换位',twist:'抽牌'}[effect]);
    }
  }
});

test('随机赛道的说明只显示本场实际抽牌标记或传送门位置和方向', () => {
  const twist=sportTrackGuide({track:'twist',layout:'random',cells:{16:'twist'}});
  assert.match(twist,/第 16 格，抽牌/);
  assert.doesNotMatch(twist,/第 14 格，抽牌|传送到第|NaN/);
  const whirl=sportTrackGuide({track:'whirl',layout:'random',cells:{2:'portal:8',8:'portal:2'}});
  assert.match(whirl,/第 2 格，传送到第 8 格/);
  assert.match(whirl,/第 8 格，传送到第 2 格/);
  assert.doesNotMatch(whirl,/抽牌|NaN/);
});

test('规则中可展开全部事件牌，每张标明即时或持续以及效果', () => {
  const deck=guide.split('class="sg-events"')[1].split('</details>')[0];
  assert.match(deck,/13 张事件牌/);
  for(const {name,text,ongoing} of Object.values(twists)){
    assert.ok(deck.includes('<b>'+name+'</b><small>'+(ongoing?'持续':'即时')+'</small><p>'+text+'</p>'),name);
  }
});

test('小魔术师的短说明区分换位者和前进者，详细说明包含触发条件', () => {
  const card=athletes[79];
  assert.equal(card.name,'小魔术师');
  assert.match(card.cue,/前后两人换位，自己前进 1 格/);
  assert.match(card.summary,/前后都有人.*前方最近.*后方最近.*前进 1 格/);
});

test('图鉴用四个互斥的系列按钮，默认展示全部选手，不打开系统下拉框', () => {
  const series = guide.split('data-sg-series>')[1].split('</div>')[0];
  assert.doesNotMatch(guide, /<select\b/);
  const buttons = [...series.matchAll(/<button[^>]+value="([^"]+)"[^>]+aria-pressed="(true|false)"/g)];
  assert.deepEqual(buttons.map(m=>m[1]), ['全部','一代','二代','DIY']);
  assert.deepEqual(buttons.filter(m=>m[2]==='true').map(m=>m[1]), ['全部']);
});

test('选人卡和暗选卡都使用运动员的短摘要，86 位的时机和完整技能都保留', () => {
  const {roster} = require('../public/sport-rules.js');
  const {draft, picks} = require('../public/sport-draft.js');
  const {esc} = require('../public/shared.js');
  const ids = roster('all');
  const players = [{seat:1},{seat:2}];
  for(let i=0;i<ids.length;i+=8) {
    const market = ids.slice(i,i+8);
    const s = {players,sport:{market,rows:[],upcoming:[1,2],ready:[],self:{team:market,picked:[]}}};
    const panels = [draft(s,false),picks(s,true)];
    for(const id of market){
      const {name,cue,when,summary} = athletes[id];
      assert.ok(cue && when && summary,name);
      for(const html of panels)assert.ok(html.includes(name+'<small>'+esc(cue)+'</small>'), name);
      assert.ok(guide.includes(name+'<small>'+esc(when)+'</small></h3><p>'+esc(summary)+'</p>'),name);
    }
  }
});
