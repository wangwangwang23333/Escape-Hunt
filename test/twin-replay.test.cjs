'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {defaultTwinRules} = require('../public/twin-rules.js');
const {project} = require('../server/twins.cjs');
const T = require('../public/twins/core.js');
globalThis.Twins = T;
const {twinReplay} = require('../public/twin-replay.js');
const {twinDesk} = require('../public/twin-desk.js');

// Player IDs 1–3 deliberately occupy nonconsecutive room seats 2, 8 and 14.
function replayFixture(n) {
  const engine = T.create({...defaultTwinRules, multiplayer:true, human:false, n, seed:89});
  const players = [2,8,14].slice(0,n).map((seat,i) => ({
    id:'player-'+seat, seat, name:['星星','月亮','<img onerror=alert(1)>'][i], bot:i===2
  }));
  for (let id=1; id<=n; id++) {
    T.configure(engine,id,{start:id===3?'W22':'W32',strength:id===1?9:0,speed:1,load:id===1?0:9,item:'rope'});
  }
  T.open(engine);
  const move = to => ({to, vote:'W4'});
  T.step(engine,null,{1:move('W42'),2:move('W42'),...(n===3?{3:move('W21')}:{})});
  while (!engine.ended) T.step(engine);
  const room = {phase:'ended',prefs:{twins:defaultTwinRules},game:{twins:{engine,stage:'ended',ready:[],engineer:0}}};
  return project(room,{players,me:null}).twins;
}

test('双塔终局公开事件使用实际座号，点击全员不再显示选中路线', () => {
  const v = replayFixture(3);
  for (const compact of [true,false]) {
    const all = twinReplay(v,0,0,compact);
    assert.match(all,/8 号成为暗影/);
    assert.match(all,/402 战斗/);
    assert.match(all,/data-place="402">402 楼梯/);
    assert.doesNotMatch(all,/2 号成为暗影|class="jr-route"|<img onerror=/);
    assert.match(all,/14 &lt;img onerror=alert\(1\)&gt;/);
    assert.match(all,/class="tw-rp-all"[^>]+data-id="0"[^>]+aria-pressed="true"/);
    assert.equal((all.match(/class="tw-rp-player"/g)||[]).length,3);
    const selected = twinReplay(v,0,2,compact);
    assert.match(selected,/class="tw-rp-player"[^>]+data-id="2"[^>]+aria-pressed="true"/);
    assert.match(selected,/08 月亮/);
    assert.match(selected,/同房 02 号/);
    assert.match(selected,/10 血 → 暗影/);
    assert.match(selected,/class="jr-route"[^]*?302[^]*?402[^]*?阵亡后转至 501 西停尸间/);
    assert.match(twinReplay(v,1,2,compact),/class="jr-route"><span>501<\/span>/);
    assert.doesNotMatch(selected.replace(/<[^>]+>/g,''),/[WE][1-8][1-3]/);
  }
});

test('双塔大屏和回放用三位房号，保留原始地图按键、战斗标记和玩家名', () => {
  const v = replayFixture(3);
  v.seats[0].name='W22';
  const report={...v,stage:'report',ended:false,results:v.results.slice(0,1),ranks:[]};
  const html=twinDesk({twins:report,round:1,rounds:6},false);
  assert.match(html,/<b>西塔<\/b><b>东塔<\/b>/);
  assert.match(html,/402 战斗/);
  assert.match(html,/data-room="W42"[^>]*aria-label="402，楼梯[^"]*战斗/);
  assert.match(html,/data-room="E22"[^>]*aria-label="205，楼梯/);
  const numbers=[...html.matchAll(/class="sm-number">(\d+)</g)].map(m=>+m[1]).sort((a,b)=>a-b);
  assert.deepEqual(numbers,Array.from({length:48},(_,i)=>100*(Math.floor(i/6)+1)+i%6+1));
  assert.match(twinReplay(v,0,1),/>02 W22</);
  const moving={...report,stage:'move',next:{power:['W53','E51'],bridges:[1,8]}};
  assert.match(twinDesk({twins:moving,round:2,rounds:6},true),/下轮通电 503、504/);
});

test('双塔提前结束只展示已结算回合，进行中的任何视角都不能打开复盘', () => {
  const v = replayFixture(2);
  assert.equal(v.replay.length,1);
  const page = twinReplay(v,5,1);
  assert.equal((page.match(/data-act="twinRound"/g)||[]).length,1);
  assert.match(page,/class="tw-rp-round"[^>]+data-id="0"[^>]+aria-pressed="true"/);
  assert.equal(twinReplay({...v,ended:false}),'');
  assert.equal(twinReplay({...v,replay:[]}),'');
});
