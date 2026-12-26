'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const play=require('../public/play.js');
const {reveal}=require('../public/cards.js');
const {guide}=require('../public/handbook.js');
const {header,entry,phoneView,publicInfo}=require('../public/views.js');
const stock=require('../server/stock.cjs');
const manual=readFileSync(join(__dirname,'../public/manual.txt'),'utf8');
play.setManual(manual);

// Compare with the two original tables independently of the app's parser.
// Several names also appear in the movement, combat and healing tables.
function rows(section){
  const part=manual.split('### '+section+' ')[1].split(/^##+ /m)[0];
  return part.split(/\r?\n/).filter(line=>line.startsWith('|')).slice(2)
    .map(line=>line.slice(1,-1).split('|').map(v=>v.trim().replaceAll('`','')));
}
const jobs=rows('3.2'),items=rows('15.1');
const actualName=item=>item==='酒'?'果汁':item;
const fallback=/依据职业卡|请按现场约定|本局没有自动分配职业|持有效果由系统自动处理|undefined|null|NaN/;
function localOnly(html,message){
  assert.doesNotMatch(html,/<a\b|\b(?:href|src|action)\s*=\s*["'](?:[a-z]+:|\/\/)|target=["']_blank|在线参考资料|github\.com|mgtv\.com/i,message);
}
function player(job,bag=[],moved=true){
  const players=[1,2,3].map(seat=>({id:'p'+seat,seat,name:'测试'+seat,score:10}));
  const s={
    me:'p1',players,code:'3456',phase:'turn',round:2,rounds:6,current:1,order:[1,2,3],
    guided:true,finished:[],flags:[],history:[],notice:'',
    checks:{hazards:['B1'],interactive:true,itemStage:true,infected:[],shadows:[],report:[],news:[]},
    game:{stock:{B501:['水','粮食']},blocked:[],spent:['药片'],drops:[],trades:[]},
    sheet:{
      seat:1,job,location:'B501',hp:10,speed:3,power:3,load:4,bag,bundle:[],drew:true,
      log:[],used:{},targeted:[],eligible:[1,2,3],trades:[],gas:['B101'],maxSteps:3,
      plan:{moved,use:[],juice:[],weight:job==='意见领袖'?5:1}
    }
  };
  const x=s.sheet;
  x.weight=stock.weight(x);
  x.over=stock.over(x);
  x.loot=stock.view(s,x);
  return s;
}
const pane=(s,key='skill',mode)=>play.panes(key,s,mode)[1];

test('手机公示可查看 14 个职业的技能与原文，只展示每局上限，不使用个人进度',()=>{
  const {skills}=require('../public/skill-card.js');
  const s=player('预言家');
  s.sheet.used={predict:4,hypnosis:3,track:2,dog:2};
  s.sheet.plan.skillResults={predict:'秘密目标'};
  s.sheet.shadow=true;
  for(const [job,description] of jobs){
    s.publicJobs=[job];
    const card=play.publicSkill(s,job),info=skills[job];
    assert.ok(card.includes(info.when)&&card.includes(info.effect),job);
    assert.ok(card.includes('<p>'+description+'</p>'),job);
    if(info.limit)assert.ok(card.includes('每局 '+info.limit+' 次'),job);
    assert.doesNotMatch(card,/秘密目标|剩 .*次|次数用完|暗影 · 暂停|<form|<button|data-act=/);
    assert.ok(publicInfo(s).includes('aria-label="查看'+job+'技能"'),job);
  }
  assert.equal(play.publicSkill({...s,phase:'lobby'},s.publicJobs[0]),'');
  assert.equal(play.publicSkill(s,'预言家'),'');
  assert.equal(play.publicSkill({...s,publicJobs:['constructor']},'constructor'),'');
});

test('昵称记笔记和职业查技能彼此独立，名单模式不关联座位，自填与隐藏职业没有入口',()=>{
  const s=player('预言家');
  s.players[1].job='黑客';
  s.players[2].job='自拟<甲>';
  assert.doesNotMatch(publicInfo(s),/jobInfo|黑客|自拟/);
  s.publicJobs=['自拟<甲>','黑客'];
  const html=publicInfo(s);
  assert.equal((html.match(/data-act="noteSeat"/g)||[]).length,3);
  assert.equal((html.match(/data-act="jobInfo"/g)||[]).length,1);
  assert.match(html,/测试2<\/strong><\/button><button type="button" data-act="jobInfo"[^>]+data-id="黑客"/);
  assert.match(html,/自拟&lt;甲&gt;/);
  assert.doesNotMatch(html,/自拟<甲>|本局职业/);
  assert.equal(play.publicSkill(s,'自拟<甲>'),'');
  const list=publicInfo({...s,players:s.players.map(({job,...rest})=>rest)});
  const [names,roster]=list.split('<div class="pi-heading">');
  assert.match(names,/data-act="jobInfo"[^>]+data-id="黑客"/);
  assert.doesNotMatch(names,/测试2|data-seat=|记笔记/);
  assert.doesNotMatch(roster,/jobInfo|黑客|自拟/);
});

test('预告选人时查技能的按钮在选择控件外，结局仅手机排名提供入口',()=>{
  const s=player('预言家',[],false);
  s.players[1].job='病毒携带者';
  assert.doesNotMatch(pane(s),/jobInfo|病毒携带者/);
  s.publicJobs=['病毒携带者'];
  assert.match(pane(s),/value="2"[^]*?<\/label><button type="button" data-act="jobInfo"[^>]+data-id="病毒携带者"/);
  s.phase='ended';
  s.checks.ranks=[{seat:2,hp:10,score:10,rank:1}];
  assert.match(phoneView(s),/data-act="jobInfo"[^>]+data-id="病毒携带者"/);
  assert.doesNotMatch(play.ranking(s),/data-act="jobInfo"/);
});

test('导读只采用手册 3.2 的职业定义和 15.1 的道具效果，果汁映射原表中的酒',()=>{
  assert.equal(jobs.length,14);
  assert.equal(items.length,15);
  for(const row of jobs){
    assert.equal(play.knownJob(row[0]),true,row[0]);
    assert.deepEqual(play.row(row[0]),['',...row]);
  }
  for(const row of items){
    assert.equal(play.knownJob(row[0]),false,row[0]);
    assert.deepEqual(play.row(actualName(row[0])),['',...row]);
  }
  assert.deepEqual(play.row('果汁'),play.row('酒'));
  for(const key of ['职业','技能描述','道具','果汁','武器','次元口袋','未知职业'])
    assert.equal(play.knownJob(key),false,key);
  assert.deepEqual(play.row('未知职业'),[]);
});

test('金条选择展示所有库存与数量，金条自身不可选，取牌后仍可普通抽卡',()=>{
  const s=player('富豪',['金条','金条','金条']);
  s.sheet.drew=false;
  s.game.stock.B501.push('金条','霰弹枪','水');
  s.sheet.loot=stock.view(s,s.sheet);
  const html=()=>pane(s,'bag');
  assert.match(html(),/data-act="gold"[^]*?id="take"/);
  assert.doesNotMatch(html(),/id="pick"|霰弹枪/);
  const act=(op,data={})=>{
    stock.action(s,s.sheet,{op,...data});
    s.sheet.loot=stock.view(s,s.sheet);
  };
  act('gold');
  const pick=html().match(/<form id="pick"[^]*?<\/form>/)[0];
  assert.match(pick,/class="gold-locked"[^]*?金条 × 1[^]*?不可选/);
  assert.match(pick,/水<\/b><small>× 2/);
  assert.equal((pick.match(/type="radio"/g)||[]).length,3);
  assert.doesNotMatch(pick,/value="金条"|<select/);
  act('pick',{item:'霰弹枪'});
  assert.doesNotMatch(html(),/id="pick"/);
  assert.match(html(),/id="take"[^>]+data-fd-max="3"/);
});

// Highlight the rule that matters when deciding whether to use each card.
const effects={
  水:/第 2 轮.*1 张.*缺水.*1 生命/,粮食:/第 2 轮.*1 张.*缺粮.*1 生命/,
  药片:/回复 2 生命.*上限 10/,肾上腺素:/下轮速度 10.*生命最低为 1/,
  果汁:/投骰/,金条:/检视库存.*兑换 1 生命/,
  刀:/战斗力 \+2/,手枪:/战斗力 \+2.*压制无枪者/,霰弹枪:/战斗力 \+4.*压制无枪者/,
  火箭筒:/第 4 步.*每名存活者.*4 生命/,绳索:/跨层.*每层 1 步/,防毒面具:/免疫毒气伤害/,
  次元口袋:/容量无限/,循环回收装置:/每轮.*随机.*1 张.*已消耗/,垃圾:/占用负重.*无额外效果/
};
test('十四职业 × 十五种道具，背包与翻牌说明一致，职业免重和专属效果与规则相符',()=>{
  let cases=0;
  for(const [job] of jobs)for(const [name] of items){
    const item=actualName(name),label=job+' · '+item;
    const s=player(job,[item]),x=s.sheet;
    x.lastDraw={round:s.round,location:x.location,indices:[0],cards:[item]};
    const bag=pane(s,'bag'),result=reveal(s);
    localOnly(bag+result,label);
    assert.doesNotMatch(bag+result,fallback,label);
    assert.ok(bag.includes(item+' <b>× 1'),label);
    assert.ok(result.includes('class="fd-name">'+item+'<'),label);
    const desc=bag.match(/class="fd-desc">([^<]+)</)?.[1];
    const recap=result.match(/class="fd-effect"><b>[^<]+<\/b><span>([^<]+)</)?.[1];
    assert.match(desc,effects[item],label);
    assert.equal(recap,desc,label);
    const mercenary=job==='雇佣兵',drink=job==='饮品师'&&item==='果汁';
    const exempt=drink||(mercenary&&['刀','手枪','霰弹枪'].includes(item));
    assert.equal(desc.includes('免负重'),exempt,label);
    assert.equal(x.weight,exempt?0:1,label);
    assert.equal(desc.includes('按枪处理'),mercenary&&item==='刀',label);
    assert.equal(desc.includes('选目标和 3 种效果'),drink,label);
    if(item==='果汁'&&!drink)assert.match(desc,/为自己投骰/,label);
    if(item==='次元口袋')assert.match(desc,/失去后.*负重/,label);
    const expected=({金条:'gold',循环回收装置:'recycle',火箭筒:'rocket',药片:'use',肾上腺素:'use',果汁:drink?'juice':'use'})[item];
    const actions=[...bag.matchAll(/data-act="(gold|recycle|rocket|use|juice)"/g)].map(m=>m[1]);
    assert.deepEqual(actions,expected?[expected]:[],label);
    if(item==='水'||item==='粮食')assert.match(bag,/第 6 步确认水粮/,label);
    if(['药片','肾上腺素','果汁'].includes(item))assert.match(bag,/第 7 步/,label);
    cases++;
  }
  assert.equal(cases,210);
});

const prompts={
  驯兽师:/派出猎犬/,催眠师:/尝试催眠/,黑客:/秘密关闭.*远程执行/,
  意见领袖:/本轮毒气票 · 5 票/,饮品师:/安排果汁/,
  私家侦探:/放弃移动并跟踪/,预言家:/提交死亡预告/,
  慈善家:/垃圾 · 可赠 1 张.*安排赠送/,化学家:/新增毒气楼层伤害 \+2.*伤害 −2/
};
test('开局展示每种职业简介，技能页保留原表完整说明，行动中明确主动入口或自动效果',()=>{
  for(const [job,description] of jobs){
    const s=player(job,['垃圾','果汁'],job==='饮品师');
    const skill=pane(s);
    assert.ok(skill.includes('<p>'+description+'</p>'),job);
    if(prompts[job])assert.match(skill,prompts[job],job);
    else {
      assert.ok(['暗影使者','富豪','雇佣兵','入殓师','病毒携带者'].includes(job));
      assert.equal((skill.match(/<p[ >]/g)||[]).length,1,'被动职业只保留一份完整技能描述');
    }
    s.phase='talk';s.round=1;s.current=null;s.checks.openingPending=true;
    const intro=play.dashboard(s).match(/class="skill-intro"[\s\S]*?<\/button>/)?.[0]||'';
    assert.ok(intro.includes(job),job);
    assert.match(intro,/data-act="skill"/,job);
    assert.match(intro,/<\/span><span>[^<]{10,}<\/span>/,job);
    assert.doesNotMatch(intro+skill,fallback,job);
    localOnly(intro+skill,job);
    s.sheet.shadow=true;
    assert.match(pane(s),/暗影.*不能使用职业技能.*2 点生命.*复活/,job);
    assert.doesNotMatch(pane(s),/<form|data-act="order"/,job);
  }
});

test('技能次数、顺位调整时点与受限目标会影响按钮和提示',()=>{
  for(const [job,key,max] of [['驯兽师','dog',4],['私家侦探','track',3],['催眠师','hypnosis',4],['预言家','predict',6]]){
    const s=player(job,[],false);
    s.sheet.used[key]=1;
    assert.ok(pane(s).includes('剩 '+(max-1)+' 次'),job);
    s.sheet.plan[key]=true;
    assert.doesNotMatch(pane(s),/<form/,job);
    s.sheet.plan[key]=false;s.sheet.used[key]=max;
    assert.match(pane(s),/次数用完/,job);
    assert.doesNotMatch(pane(s),/<form/,job);
  }
  for(const job of ['意见领袖','预言家']){
    const s=player(job);s.phase='talk';s.current=null;
    s.checks.openingPending=true;
    assert.doesNotMatch(pane(s),/data-act="order"/);
    s.checks.openingPending=false;s.initiative={pending:true};
    assert.doesNotMatch(pane(s),/data-act="order"/);
    s.initiative.pending=false;
    if(job==='意见领袖')assert.match(pane(s),/data-act="order"/);
    else {
      assert.doesNotMatch(pane(s),/data-act="order"|你决定顺位|可调整顺位|额外毒气票/);
      assert.doesNotMatch(play.dashboard(s),/data-act="order"/);
    }
  }
  const spy=player('私家侦探');
  assert.match(pane(spy),/本轮已移动/);
  spy.sheet.plan.moved=false;spy.sheet.forced='B105';
  assert.match(pane(spy),/被催眠，不能改为跟踪/);
  const hypno=player('催眠师');
  hypno.finished=[2];hypno.sheet.targeted=[3];
  assert.match(pane(hypno),/没有尚未行动且可催眠/);
  const giver=player('慈善家',['垃圾','垃圾','垃圾']);
  giver.sheet.plan.gift={to:2,item:'垃圾',stat:'power'};
  assert.match(pane(giver),/待赠 02 号.*余 2 张.*武力 \+1.*取消本轮赠送/);
  const bartender=player('饮品师',['果汁'],false);
  assert.match(pane(bartender),/确认移动后/);
  bartender.phase='items';
  assert.match(pane(bartender),/行动页.*道具确认.*果汁/);
});

test('九人局预言家可一次勾选另外八人，手机不列本人或已有暗影，手册与开局说明不再承诺顺位和额外票',()=>{
  const s=player('预言家',[],false);
  const all=Array.from({length:9},(_,i)=>i+1);
  s.players=all.map(seat=>({seat,id:'p'+seat,name:'测试'+seat,score:10}));
  s.order=all;s.sheet.eligible=all;
  const choices=()=>[...pane(s).matchAll(/<input\b[^>]*name="targets"[^>]*value="(\d+)"/g)].map(m=>+m[1]);
  assert.deepEqual(choices(),all.slice(1));
  const fd=new FormData();
  for(const n of choices())fd.append('targets',String(n));
  assert.deepEqual(play.sheetData({id:'skill'},fd).targets,all.slice(1));
  s.sheet.eligible=all.slice(0,-1);s.checks.shadows=[9];
  assert.deepEqual(choices(),all.slice(1,-1));
  s.sheet.eligible=[1];
  assert.doesNotMatch(pane(s),/<form/);
  s.phase='talk';s.round=1;s.current=null;s.checks.openingPending=true;
  const desc=play.row('预言家')[2];
  assert.match(desc,/任意数量的其他存活玩家/);
  assert.match(desc,/多人合计 1 次.*6 次/);
  assert.doesNotMatch(desc+play.dashboard(s),/你决定顺位|可调整顺位|额外毒气票|额外 .*张票/);
  assert.match(play.row('意见领袖')[2],/决定顺位.*额外.*张票/);
});

test('手机入座、行动页、三栏说明和本地手册没有外链，速查入口能打开完整规则表',()=>{
  const s=player('预言家');
  for(const html of [entry(s.code,''),header(null,false,true),header(s,false,true),phoneView(s),publicInfo(s),
    guide(0,true),guide(1,true),guide(2,true),play.rulebook()])localOnly(html);
  for(const key of ['3.2','15.1','15.2']){
    assert.ok(guide(1,true).includes('data-id="'+key+'"'));
    const html=play.rulebook(key);
    localOnly(html);
    assert.equal((html.match(/scope="row"/g)||[]).length,{'3.2':14,'15.1':15,'15.2':6}[key]);
  }
  assert.match(guide(0,true),/抽取顺位.*水粮.*道具.*果汁.*生死/);
  assert.match(guide(1,true),/果汁.*多瓶.*饮品师.*同一位存活玩家.*三张不同/);
  assert.match(guide(2,true),/回座码.*撤销.*重做/);
});

test('14 个职业发牌时先展示手册完整技能，可直接选出生地，三条建议折叠且只给本人',()=>{
  const {advice}=require('../public/role-advice.js');
  const {roleCard,openingTips}=require('../public/handbook.js');
  const before={code:'1234',me:'p1',phase:'lobby'};
  assert.deepEqual(Object.keys(advice).sort(),jobs.map(([j])=>j).sort());
  for(const [job,description] of jobs){
    const open=(s,prior)=>openingTips(s,prior,play.row(s.sheet.job)[2]);
    const seat={...before,players:[{id:'p1',seat:3}],phase:'talk',round:1,guided:true,
      sheet:{job,seat:3,ready:false},checks:{openingPending:true}};
    const snapshot=JSON.stringify(seat);
    const tips=open(seat,before),book=guide(0,true,seat);
    assert.match(tips,/class="tips-list"/);
    assert.equal((tips.match(/<dd>/g)||[]).length,3);
    const {skills}=require('../public/skill-card.js');
    assert.ok(tips.split('<details')[0].includes(skills[job].effect),job);
    assert.ok(tips.includes('<p>'+description+'</p>'),job);
    assert.ok(tips.indexOf('完整技能')<tips.indexOf('玩法建议'),job);
    assert.match(tips,/<details class="role-tips"><summary>.*玩法建议.*<\/details>.*data-act="build".*选出生地与加点/);
    assert.doesNotMatch(tips,/知道了|data-sheet|data-act="(?:skill|move)"|<form|href=/);
    assert.equal(openingTips(seat,before,''),'');
    assert.equal(openingTips({...seat,me:'host'},before,description),'');
    assert.ok(book.includes(job+' · 玩法建议'));
    for(const key of ['start','turn','watch']){
      const text=advice[job][key];
      assert.ok(text&&tips.includes(text)&&book.includes(text));
      assert.ok(!guide(0,false,seat).includes(text));
    }
    assert.equal(open(seat,seat),'');
    assert.equal(open(seat,null),'');
    assert.equal(open({...seat,phase:'turn'},before),'');
    assert.equal(open({...seat,sheet:{...seat.sheet,ready:true}},before),'');
    assert.equal(roleCard({...seat,guided:false}),'');
    assert.equal(roleCard({...seat,me:'p2'}),'');
    assert.ok(roleCard({...seat,sheet:{...seat.sheet,shadow:true}}).includes('职业技能暂时停用'));
    for(const me of ['host','screen',null]){
      const desk={...seat,me,get sheet(){throw Error('读取了身份')}};
      assert.equal(roleCard(desk),'');
      assert.doesNotMatch(guide(0,true,desk),/role-tips|tips-list/);
    }
    assert.equal(JSON.stringify(seat),snapshot);
  }
});

test('技能卡、快捷操作与剩余次数一致，已选目标、失败结果和双技能消耗只出现在本人界面',()=>{
  const {skills,skillReceipt}=require('../public/skill-card.js');
  assert.deepEqual(Object.keys(skills).sort(),jobs.map(([j])=>j).sort());
  for(const [job,text] of jobs){
    const s=player(job,['药片','果汁']);
    assert.ok(pane(s).includes(skills[job].effect));
    assert.ok(pane(s).includes('<p>'+text+'</p>'));
    if(!skills[job].action)assert.doesNotMatch(play.dashboard(s),/class="skill-action"/);
  }
  const s=player('催眠师');
  assert.match(play.dashboard(s),/class="skill-action"/);
  s.sheet.used.hypnosis=2;
  Object.assign(s.sheet.plan,{hypnosis:true,skillResults:{hypnosis:'超过 5 步，催眠失败'}});
  assert.match(pane(s),/剩 2 次.*超过 5 步，催眠失败/);
  assert.equal(skillReceipt(s.sheet,'hypnosis'),'超过 5 步，催眠失败 · 剩 2 次');
  assert.doesNotMatch(play.dashboard(s),/class="skill-action"/);
  assert.doesNotMatch(pane(s),/<form/);
  const h=player('黑客');
  assert.match(pane(h,'skill','B101'),/返回技能.*控制室/);
  h.sheet.used.remote=1;
  assert.doesNotMatch(pane(h,'skill','B101'),/返回技能|name="mode" value="B101"/);
  assert.match(pane(h),/秘密关闭/);
  h.sheet.used.block=1;
  h.sheet.plan.skillResults={block:'本轮已关闭 B105',remote:'三项属性各 +1'};
  assert.match(pane(h),/本轮已关闭 B105.*三项属性各 \+1/);
  assert.doesNotMatch(pane(h),/<form|data-act="skill"/);
  assert.doesNotMatch(play.dashboard(h),/class="skill-action"/);
});

test('技能可直接进入唯一可用的调节、加票与结算果汁选择，消耗限制依旧由服务端校验',()=>{
  const chem=player('化学家');
  chem.sheet.gas=[];
  assert.match(pane(chem),/name="room" value="plus".*新毒区伤害 \+2/);
  assert.doesNotMatch(pane(chem),/<select/);
  const hacker=player('黑客');
  hacker.sheet.gas=[];
  assert.match(pane(hacker,'skill','B101'),/name="room" value="votes"/);
  hacker.sheet.plan.bonusVotes=true;
  assert.doesNotMatch(pane(hacker,'skill','B101'),/<form/);
  const s=player('饮品师',['果汁','果汁']);
  s.sheet.plan.juice=[{to:1},{to:2}];
  assert.match(pane(s),/查看安排 · 2 \/ 2 瓶/);
  s.phase='items';s.checks.items={required:[1],confirmed:[]};
  assert.match(pane(s),/data-act="stageDrinks"/);
  s.sheet.shadow=true;
  assert.doesNotMatch(pane(s),/data-act="stageDrinks"/);
});

test('开局技能直接说明使用时机，控制室和火箭筒只提供当前可选的操作',()=>{
  const s=player('驯兽师');
  const x=s.sheet;
  const opening=play.dashboard({...s,phase:'talk',round:1});
  assert.match(opening,/skill-intro.*自己行动时 · 每局 4 次.*派猎犬/);
  assert.doesNotMatch(pane(s,'rocket'),/取消袭击/);
  x.plan.rocket='B103';
  assert.match(pane(s,'rocket'),/取消袭击.*value="B103" selected/);
  x.location='B101';x.gas=[];
  assert.match(play.dashboard(s),/控制室 · 加票</);
  x.plan.bonusVotes=true;x.plan.weight=10;
  assert.doesNotMatch(play.dashboard(s),/data-act="effect"/);
  assert.match(play.dashboard(s),/本轮毒气票 · 10 票/);
  x.gas=['B203'];
  assert.match(play.dashboard(s),/控制室 · 解毒</);
  x.plan.effect=true;x.plan.control='B203';x.gas=[];
  assert.match(play.dashboard(s),/B203 · 已解毒/);
});
