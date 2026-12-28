'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {view}=require('../server/personal-records.cjs');
const {personalRecords}=require('../public/personal-records.js');

function old(round,hp,log) {
  const me={seat:1,hp,log,bag:[],location:'B204',plan:{}};
  return {round,phase:'review',guided:true,game:{},sheets:new Map([['me',me],['other',{...me,seat:2,log:['其他玩家的私密消息']}]]),report:[]};
}
const checkpoint=flow=>({type:'advance',flow});
const history=[3,7].map((score,i)=>({round:i+1,scores:[{seat:1,score}]}));

test('旧档按确认轮次找回路线和私有事件，轮末复活与下轮保护不重复',()=>{
  const a=old(1,3,['第 1 轮 · 0 生命','本轮吸取 3，累计 3','在 B204 复活，生命 3']);
  const b=old(2,7,[...a.sheets.get('me').log,'复活后首轮，免毒气和水粮，须离开原房间','第 2 轮 · 3 生命','抵达 B202 手术室','手术 · 生命 +4，现为 7']);
  const room={...b,phase:'ended',history,undo:[checkpoint(a),checkpoint(b)],
    game:{journeys:[{round:1,turns:[{seat:1,route:['B701','B204']}]}]}};
  const rows=view(room,'me');
  assert.deepEqual(rows.map(x=>[x.round,x.startHp,x.hp]),[[1,0,3],[2,3,7]]);
  assert.deepEqual(rows[0].route,['B701','B204']);
  assert.deepEqual(rows[0].logs,a.sheets.get('me').log.slice(1));
  assert.deepEqual(rows[1].logs,['复活后首轮，免毒气和水粮，须离开原房间','抵达 B202 手术室','手术 · 生命 +4，现为 7']);
  assert.ok(rows.every(r=>!r.partial));
});

test('旧档用同轮相邻快照还原超过 24 条的记录，缺失段保留提示，忽略撤回的分支',()=>{
  const logs=['第 1 轮 · 10 生命',...Array.from({length:52},(_,i)=>'事件 '+i)];
  const part=n=>checkpoint({...old(1,10,logs.slice(0,n).slice(-24)),phase:'turn'});
  const room={...old(1,10,logs.slice(-24)),history:[],undo:[part(19),part(36)],
    redo:[checkpoint(old(1,10,['第 1 轮 · 10 生命','已撤回事件']))]};
  const [row]=view(room,'me');
  assert.deepEqual(row.logs,logs.slice(1));
  assert.ok(!row.partial);
  room.undo=[];
  const [remaining]=view(room,'me');
  assert.ok(remaining.partial);
  assert.deepEqual(remaining.logs,logs.slice(-24));
});

test('历史快照已清理时只显示已知路线和血量，不能借用当前背包或其他人的明细',()=>{
  const room={...old(2,7,['第 2 轮 · 3 生命','药片 · 生命 +2，现为 5']),history,phase:'ended',undo:[]};
  room.sheets.get('me').bag=['刀'];
  room.game.journeys=[{round:1,turns:[{seat:1,route:['103','104']},{seat:2,route:['102','201']}]}];
  const rows=view(room,'me');
  assert.deepEqual(rows[0],{round:1,hp:3,shadow:false,route:['103','104'],logs:[],partial:true});
  const html=personalRecords({sheet:{records:rows},round:2,phase:'ended'},1);
  assert.match(html,/本轮记录不完整/);
  assert.doesNotMatch(html,/轮末背包|药片|其他玩家|201/);
});

test('手机默认看最新一轮，切换后只呈现当轮行动、票数、血量和背包',()=>{
  const records=[
    {round:1,startHp:10,hp:6,route:['103','104','202'],vote:'B7',weight:10,ration:'交水和粮食',
      inventory:['刀','刀'],logs:['战斗 · 遭枪械压制 · 生命 -4，现为 6','<未知事件>']},
    {round:2,startHp:6,hp:7,route:['202'],inventory:[],final:true,logs:['肾上腺素将在下一轮生效','金条兑换 · 生命 +1']}
  ];
  const state={sheet:{records},round:2,phase:'ended'};
  const latest=personalRecords(state);
  assert.match(latest,/data-round="2".*末轮使用无效.*金条兑换.*剩 7 血/s);
  assert.doesNotMatch(latest,/下轮速度|遭枪械压制/);
  const html=personalRecords(state,'1');
  assert.match(html,/data-round="1".*2 步.*B7 ×10.*交齐.*遭枪械压制.*−4.*剩 6 血.*&lt;未知事件&gt;.*刀 ×2/s);
  assert.doesNotMatch(html,/<未知事件>|金条兑换/);
});
