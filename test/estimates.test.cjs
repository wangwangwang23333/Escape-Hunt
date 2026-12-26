'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {currentRound,estimates,publicHP,readStats,trendTable,validStats,writeStat}=require('../public/estimates.js');
const {notebook}=require('../public/notebook.js');
const {leaderboard,standings}=require('../public/standings.js');
const {publicNow}=require('../public/handset.js');
const {board}=require('../public/views.js');
const players=[{id:'a',seat:1,name:'甲',score:10},{id:'b',seat:2,name:'乙',score:5},
  {id:'c',seat:3,name:'丙',score:0},{id:'d',seat:4,name:'<阁>',score:5}];
const state={me:'a',private:{notes:''},code:'8901',phase:'turn',guided:true,round:2,rounds:6,players,
  current:4,order:[2,4,1,3],finished:[2],flags:[],notice:'',
  checks:{opening:{scores:[{seat:2,hp:9,loss:1}]},ready:[1,2,3,4],shadows:[],news:[],hazards:[],infected:[]},
  history:[{round:1,scores:[{seat:2,score:6}]}]};

test('推测按座位和轮次分开记，零值、未知、补记与清空互不覆盖',()=>{
  let stats=writeStat([],2,1,'combat','８');
  stats=writeStat(stats,2,2,'hp','0');
  stats=writeStat(stats,1,2,'load','4');
  stats=writeStat(stats,2,1,'speed','3');
  assert.deepEqual(readStats(stats,2,1),[null,8,3,null]);
  assert.deepEqual(readStats(stats,2,2),[0,null,null,null]);
  assert.deepEqual(readStats(stats,1,2),[null,null,null,4]);
  assert.deepEqual(readStats(stats,4,2),[null,null,null,null]);
  assert.ok(validStats(stats));
  assert.equal(validStats([...stats,stats[0]]),false);
  assert.equal(validStats([[2,1,11,0,0,0]]),false);
  assert.equal(validStats([[2,1,null,null,null,null]]),false);
  for(const raw of ['-1','11','1.5','A','1e1'])assert.equal(writeStat(stats,2,2,'hp',raw),null);
  assert.deepEqual(readStats(writeStat(stats,10,1,'hp','9'),10,1),[9,null,null,null]);
  assert.equal(writeStat(stats,11,1,'hp','9'),null);
  assert.equal(writeStat(stats,1,13,'hp','9'),null);
  assert.equal(writeStat(stats,1,2,'secret','9'),null);
  stats=writeStat(stats,2,2,'hp','');
  assert.equal(stats.length,2);
  assert.deepEqual(readStats(stats,2,1),[null,8,3,null]);
});

test('自动对比只读公示，历史回退不覆盖估值，缺失轮次不计算差值',()=>{
  const s={...state,get sheet(){throw Error('private')}};
  const stats=[[2,1,8,5,null,3],[2,2,6,7,3,0]];
  assert.equal(publicHP(s,2,0),9);
  assert.equal(publicHP(s,2,1),6);
  assert.equal(publicHP(s,2),5);
  const table=trendTable(s,stats,2,2);
  assert.match(table,/公示血.*估血.*战力/);
  assert.match(table,/5<small class="loss">−1.*6<small class="loss">−2.*7<small class="gain">\+2.*<td>3<\/td>.*0<small class="loss">−3/);
  const back=Object.assign(Object.create(s),{round:1,players:[{seat:2,score:7}],history:[]});
  assert.equal(publicHP(back,2,1),7);
  assert.equal(publicHP(back,2,2),null);
  assert.doesNotMatch(trendTable(back,stats,2,1),/\+2/);
  assert.equal(trendTable(s,stats,2,2),table);
  const manual=Object.assign(Object.create(s),{guided:false});
  assert.equal(publicHP(manual,2),null);
  assert.doesNotMatch(trendTable(manual,stats,2,2),/公示血/);
  assert.equal(currentRound({...state,checks:{openingPending:true}}),0);
  assert.equal(estimates({...state,phase:'lobby'},stats,2,0,false),'');
});

test('旧笔记原样显示，纯数值笔记可重新打开，损坏的格式作普通文本处理',()=>{
  const view=notes=>notebook({...state,private:{notes}});
  const old=JSON.stringify({floorNotes:1,entries:[['旧线索',1,[2],0]]});
  assert.match(view(old),/旧线索/);
  assert.doesNotMatch(view(old),/仅自己可见|已同步|未记录/);
  const record=JSON.stringify({floorNotes:1,entries:[],stats:[[2,2,0,12,null,null]]});
  assert.match(view(record),/data-estimate="hp"[^>]*value="0"/);
  assert.match(view(record),/data-estimate="combat"[^>]*value="12"/);
  const bad=record.replace('12','999');
  assert.match(view(bad),/999/);
  assert.doesNotMatch(view(bad),/data-estimate="combat"/);
  assert.doesNotMatch(notebook({...state,me:'host',private:{notes:record}}),/12/);
});

test('十座十二轮连同开局全部录满，仍可保存文字笔记',()=>{
  const rows=[];
  for(let n=1;n<=10;n++)for(let r=0;r<=12;r++)rows.push([n,r,10,11,12,13]);
  assert.ok(validStats(rows));
  const full=JSON.stringify({floorNotes:1,entries:[['线索'.repeat(3000),0,[],0]],stats:rows});
  assert.ok(full.length<10000);
  assert.match(notebook({...state,private:{notes:full}}),/线索/);
});

test('公屏按公开血量排名，行动顺位、并列和零血暗影独立，不访问职业、位置或笔记',()=>{
  const s={...state,me:'screen',get private(){throw Error('notes')},get sheet(){throw Error('role')}};
  assert.deepEqual(standings(s).map(x=>[x.p.seat,x.rank,x.order,x.delta]),
    [[1,1,3,0],[2,2,1,-1],[4,2,2,0],[3,4,4,0]]);
  const html=board(s,false);
  assert.match(html,/生命排行.*排名.*顺位.*行动中/);
  assert.match(html,/data-seat="4" class="line-item lb-row acting now"/);
  assert.match(html,/&lt;阁&gt;/);
  assert.doesNotMatch(html,/全场可见|本轮暂无公示|<阁>|data-act="(?:advance|publish|reset|pause|order)"|暗影<|推测/);
  assert.match(board(s,true),/data-act="advance"/);
  assert.match(leaderboard(Object.assign(Object.create(s),{checks:{...s.checks,shadows:[3]}}),false),/avatar-shadow/);
  const phone=publicNow(state);
  assert.doesNotMatch(phone,/仅你可见|暂无公示|标记|毒气|公开生命值/);
  assert.equal((phone.match(/data-act="noteSeat"/g)||[]).length,4);
  assert.match(publicNow({...state,notice:'公告',flags:['B3']}),/公告.*标记.*B3/);
});
