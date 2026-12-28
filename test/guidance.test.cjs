'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const play=require('../public/play.js');
const {reveal}=require('../public/cards.js');
const {guide}=require('../public/handbook.js');
const {header,entry,phoneView,publicInfo,board}=require('../public/views.js');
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
  if(job==='慈善家'){s.order=[2,1,3];s.finished=[2];}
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
    if(info.limit)assert.ok(card.includes('每局 '+info.limit+(job==='预言家'?' 人次':' 次')),job);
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
  果汁:/投骰/,金条:/库存额外选 1 张非金条牌.*每根回 1 血，上限 10/,
  刀:/战斗力 \+2/,手枪:/战斗力 \+2.*压制无枪者/,霰弹枪:/战斗力 \+4.*压制无枪者/,
  火箭筒:/第 4 步.*每名存活者.*4 生命/,绳索:/跨层.*每层 1 步/,防毒面具:/免疫毒气伤害/,
  次元口袋:/容量无限/,循环回收装置:/每轮.*随机.*1 张.*已消耗/,垃圾:/仅占 1 点负重/
};
test('十四职业 × 十五种道具，背包与翻牌说明一致，职业免重和专属效果与规则相符',()=>{
  for(const [job] of jobs)for(const [name] of items){
    const item=actualName(name),label=job+' · '+item;
    const s=player(job,[item]),x=s.sheet;
    x.lastDraw={round:s.round,location:x.location,indices:[0],cards:[item]};
    const bag=pane(s,'bag'),result=reveal(s);
    localOnly(bag+result,label);
    assert.doesNotMatch(bag+result,fallback,label);
    assert.ok(bag.includes('<h3>'+item+'</h3>'),label);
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
    assert.equal(desc.includes('每人每轮限 1 瓶，可投骰或选 3 种效果'),drink,label);
    if(item==='果汁'&&!drink)assert.match(desc,/为自己投骰.*1 点丢弃所有道具/,label);
    if(item==='次元口袋')assert.match(desc,/失去后.*负重/,label);
    const expected=({金条:'gold',循环回收装置:'recycle',火箭筒:'rocket',药片:'use',肾上腺素:'use',果汁:drink?'juice':'use'})[item];
    const actions=[...bag.matchAll(/data-act="(gold|recycle|rocket|use|juice)"/g)].map(m=>m[1]);
    assert.deepEqual(actions,expected?[expected]:[],label);
    if(item==='水'||item==='粮食')assert.equal(bag.match(/水粮结算/g)?.length,1,label);
    if(['药片','肾上腺素','果汁'].includes(item))assert.match(bag,/道具结算/,label);
  }
});

test('行动页末轮只推荐本轮能起效的道具',()=>{
  const s=player('意见领袖',['药片','肾上腺素']);
  assert.match(play.dashboard(s),/结算可用 · 药片、肾上腺素/);
  s.round=s.rounds;
  assert.match(play.dashboard(s),/结算可用 · 药片</);
  assert.doesNotMatch(play.dashboard(s),/结算可用[^<]*肾上腺素/);
});

const prompts={
  驯兽师:/派出猎犬/,催眠师:/尝试催眠/,黑客:/秘密关闭.*远程执行/,
  意见领袖:/本轮毒气票 · 5 票/,饮品师:/安排果汁/,
  私家侦探:/放弃移动并跟踪/,预言家:/提交死亡预告/,
  慈善家:/垃圾 × 1.*预留交换/,化学家:/新增毒气楼层伤害 \+2.*伤害 −2/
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
    assert.match(pane(s),/暗影期间不可用.*累计吸满 2 血.*复活/,job);
    assert.doesNotMatch(pane(s),/<form|data-act="order"/,job);
  }
});

test('技能次数、顺位调整时点与受限目标会影响按钮和提示',()=>{
  for(const [job,key,max] of [['驯兽师','dog',2],['私家侦探','track',3],['催眠师','hypnosis',4],['预言家','predict',3]]){
    const s=player(job,[],false);
    s.sheet.used[key]=1;
    assert.ok(pane(s).includes('剩 '+(max-1)+(key==='predict'?' 人次':' 次')),job);
    s.sheet.plan[key]=true;
    assert.doesNotMatch(pane(s),/<form/,job);
    s.sheet.plan[key]=false;s.sheet.used[key]=max;
    assert.match(pane(s),key==='predict'?/名额用完/:/次数用完/,job);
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
  assert.match(pane(hypno),/暂无可催眠目标/);
  const giver=player('慈善家',['垃圾','垃圾','垃圾']);
  giver.sheet.plan.gift={from:1,to:2,item:'垃圾',locked:false};
  assert.match(pane(giver),/已预留.*02 号 垃圾.*取消交换/);
  const bartender=player('饮品师',['果汁'],false);
  assert.match(pane(bartender),/确认移动后/);
  bartender.phase='items';
  assert.match(pane(bartender),/行动页.*道具确认.*果汁/);
});

test('背包可直接选垃圾交换，已预选的牌不可选，本人行动期间可撤销',()=>{
  const s=player('慈善家',['垃圾','防毒面具','药片']),x=s.sheet;
  x.plan.use=['药片'];x.loot=stock.view(s,x);
  const bag=()=>pane(s,'bag');
  assert.match(bag(),/data-act="skill"[^>]*data-id="防毒面具">交换/);
  assert.doesNotMatch(bag(),/data-act="skill"[^>]*data-id="药片"/);
  assert.match(pane(s,'skill','垃圾'),/value="垃圾" selected.*预留交换/);
  x.loot.choose=['绳索'];
  assert.doesNotMatch(bag(),/data-act="skill"/);
  x.loot.choose=null;
  x.plan.gift={from:1,to:2,item:'垃圾',locked:false};x.loot=stock.view(s,x);
  for(const html of [bag(),pane(s),play.dashboard(s)])assert.match(html,/data-act="cancelGift"/);
  s.finished=[2,1];s.swapPending=true;x.plan.gift.locked=true;
  assert.doesNotMatch(bag()+pane(s),/cancelGift|data-act="skill"|<form/);
  assert.match(pane(s),/已锁定.*02 号 垃圾/);
  assert.doesNotMatch(bag()+pane(s)+play.dashboard(s),/cancelGift|data-act="skill"|等对方选基因/);
});

test('慈善家只选顺位在前且已完成的存活玩家，首位或没人可换时说明原因',()=>{
  const s=player('慈善家',['垃圾','水']),x=s.sheet;
  s.publicJobs=['慈善家'];
  const card=play.publicSkill(s,'慈善家');
  assert.match(card,/排在你之前.*存活玩家.*非垃圾.*每轮 1 次/);
  assert.doesNotMatch(card+pane(s),/每局 3 次|剩 [0-9] 次|次数用完|补送|转移/);
  assert.deepEqual(play.skillOptions(s).people,[2]);
  s.finished=[2,3];assert.deepEqual(play.skillOptions(s).people,[2]);
  s.finished=[];assert.match(pane(s),/前面没有可交换/);
  s.finished=[2];x.eligible=[1,3];assert.match(play.dashboard(s),/前面没有可交换/);
  x.eligible=[1,2,3];s.order=[1,2,3];s.finished=[];
  assert.match(play.dashboard(s),/你是首位/);
  assert.doesNotMatch(pane(s)+phoneView(s)+pane(s,'bag'),/id="skill"|gift-item|结算前发起交换/);
  s.order=[2,3,1];s.finished=[2,3];x.targeted=[2,4,5];
  assert.deepEqual(play.skillOptions(s).people,[3]);
  s.finished.push(1);
  assert.doesNotMatch(pane(s)+phoneView(s)+pane(s,'bag'),/id="skill"|gift-item|结算前发起交换/);
  s.phase='talk';s.current=null;
  assert.doesNotMatch(pane(s)+play.dashboard(s)+pane(s,'bag'),/id="skill"|gift-item|补送/);
});

test('被选者只从可换牌里单选，允许原有同名牌，确认后立即完成，不把收到的牌加入选择',()=>{
  const s=player('富豪',['垃圾','水','水','粮食']),x=s.sheet;
  s.current=2;s.finished=[1,2];s.swapPending=true;
  x.gift={from:2,to:1,item:'防毒面具',choices:['水','粮食']};
  const form=()=>pane(s,'donate');
  assert.match(phoneView(s),/强制交换.*02 号给你 防毒面具.*data-act="donate"/);
  assert.match(form(),/02 号交给你 防毒面具.*id="donate".*原背包.*role="radiogroup"/);
  assert.equal(form().match(/type="radio"/g).length,2);
  assert.doesNotMatch(form(),/value="(?:垃圾|防毒面具)"| checked|name="stat"/);
  const fd=new FormData();fd.set('item','水');
  assert.deepEqual(play.sheetData({id:'donate'},fd),{op:'donate',item:'水'});
  x.gift.cancels=['水'];
  assert.match(form(),/交出水会取消对应的预选/);
  delete x.gift.cancels;
  x.gift.item='水';x.gift.choices=['水'];
  assert.match(form(),/value="水" checked.*立即交换，无法撤回/);
  delete x.gift;
  assert.doesNotMatch(phoneView(s)+form(),/data-act="donate"|id="donate"|已选交出/);
});

test('等待交换时保留倒计时，其他玩家和公屏不显示结算、交换内容或身份',()=>{
  const s=player('富豪',['水']);s.current=2;s.finished=[1,2];s.swapPending=true;
  const screen=board({...s,me:'screen',sheet:null},false);
  for(const html of [screen,phoneView(s)]){
    assert.match(html,/等待确认/);
    assert.match(html,/data-time/);
    assert.doesNotMatch(html,/全员行动结束|等待结算|开始结算|结算准备|强制交换|慈善家|data-act="donate"/);
  }
});

test('慈善家只能使用或跳过换到的新道具，不能改先前用量、果汁或其他行动',()=>{
  const s=player('慈善家',['药片','药片','水','果汁']),x=s.sheet;
  s.finished=[2,1];s.swapPending=true;x.plan.use=['药片'];x.swapUse='药片';
  assert.deepEqual(play.swapUseAction(s),{op:'use',item:'药片',count:2});
  assert.match(phoneView(s),/data-act="passSwapUse".*跳过.*data-act="swapUse".*使用药片/);
  assert.doesNotMatch(pane(s,'bag')+play.dashboard(s),/data-act="(?:use|discard|skill|juice|vote|done)"|使用水/);
  x.swapUse='果汁';
  assert.deepEqual(play.swapUseAction(s),{op:'use',item:'果汁',count:1});
  x.swapUse='循环回收装置';assert.deepEqual(play.swapUseAction(s),{act:'recycle'});
  x.swapUse='火箭筒';assert.deepEqual(play.swapUseAction(s),{act:'rocket'});
  assert.doesNotMatch(pane(s,'rocket'),/取消袭击/);
  delete x.swapUse;
  assert.doesNotMatch(phoneView(s),/data-act="(?:swapUse|passSwapUse)"/);
});

test('结算回执仅在当轮双方手机上显示，失败时不误报扣牌',()=>{
  const s=player('富豪'),x=s.sheet;s.phase='review';
  const r=x.swapResult={from:2,to:1,round:2,success:true,give:'水',receive:'垃圾'};
  assert.match(phoneView(s),/与 02 号交换 · 交出 水，获得 垃圾/);
  assert.doesNotMatch(publicInfo(s),/与 02 号交换|交出 水/);
  r.from=1;r.to=3;r.give='垃圾';r.receive='水';
  assert.match(phoneView(s),/与 03 号交换 · 交出 垃圾，获得 水/);
  r.success=false;delete r.give;delete r.receive;
  assert.match(phoneView(s),/交换失败，双方保留原牌/);
  r.from=2;
  assert.doesNotMatch(phoneView(s),/交换失败/);
  r.from=1;s.round++;
  assert.doesNotMatch(phoneView(s),/交换失败/);
});

test('满座时预言家可以多选，排除本人和暗影，不获得排顺位或额外票',()=>{
  const {MAX_SEATS:count}=require('../public/seats.js');
  const s=player('预言家',[],false);
  const all=Array.from({length:count},(_,i)=>i+1);
  s.players=all.map(seat=>({seat,id:'p'+seat,name:'测试'+seat,score:10}));
  s.order=all;s.sheet.eligible=all;
  const choices=()=>[...pane(s).matchAll(/<input\b[^>]*name="targets"[^>]*value="(\d+)"/g)].map(m=>+m[1]);
  assert.deepEqual(choices(),all.slice(1));
  const fd=new FormData();
  for(const n of [2,3,count])fd.append('targets',String(n));
  assert.deepEqual(play.sheetData({id:'skill'},fd).targets,[2,3,count]);
  s.sheet.eligible=all.slice(0,-1);s.checks.shadows=[count];
  assert.deepEqual(choices(),all.slice(1,-1));
  s.sheet.eligible=[1];
  assert.doesNotMatch(pane(s),/<form/);
  s.phase='talk';s.round=1;s.current=null;s.checks.openingPending=true;
  const desc=play.row('预言家')[2];
  assert.match(desc,/3 人次/);
  assert.doesNotMatch(desc,/任意数量|多人合计 1 次|6 次/);
  assert.doesNotMatch(desc+play.dashboard(s),/你决定顺位|可调整顺位|额外毒气票|额外 .*张票/);
  assert.match(play.row('意见领袖')[2],/决定顺位.*额外.*张票/);
});

test('预告目标显示公开血量，选满禁用其余席位，取消后可改选，回执显示剩余名额',()=>{
  const {touchFields}=require('../public/handset.js');
  const {skillReceipt}=require('../public/skill-card.js');
  const s=player('预言家');
  s.sheet.used.predict=2;
  s.players[1].score=3;
  s.checks.adrenaline={active:[3]};
  assert.match(pane(s),/剩 1 人次.*最多选 1 人.*3 血.*10 血 · 保底/);
  const {endChoices}=require('../public/player-turn.js');
  assert.match(endChoices(s),/剩 1 人次，可留到下轮/);
  assert.match(endChoices({...s,round:s.rounds}),/剩 1 人次，已是末轮/);
  const boxes=[{value:'2',checked:false},{value:'3',checked:false}];
  const button={textContent:'提交死亡预告'};
  let refresh;
  const form={id:'skill',elements:{namedItem:()=>null},
    querySelector:()=>button,querySelectorAll:key=>key==='[name=targets]'?boxes:[],
    addEventListener:(name,fn)=>{if(name==='change')refresh=fn}};
  touchFields({querySelectorAll:key=>key==='form[data-sheet]'?[form]:[],querySelector:()=>null},null,s);
  assert.ok(button.disabled);
  boxes[0].checked=true;refresh();
  assert.equal(button.disabled,false);
  assert.match(button.textContent,/02 号/);
  assert.deepEqual(boxes.map(b=>b.disabled),[false,true]);
  boxes[0].checked=false;refresh();
  assert.deepEqual(boxes.map(b=>b.disabled),[false,false]);
  assert.ok(button.disabled);
  s.sheet.plan.skillResults={predict:'已预告 02、03 号'};
  assert.equal(skillReceipt(s.sheet,'predict'),'已预告 02、03 号 · 剩 1 人次');
});

test('手机入座、行动页和说明书不含外链，速查涵盖流程、果汁与回座',()=>{
  const s=player('预言家');
  for(const html of [entry(s.code,''),header(null,false,true),header(s,false,true),phoneView(s),publicInfo(s),
    guide(0,true),guide(1,true),guide(2,true),play.rulebook()])localOnly(html);
  assert.match(guide(0,true),/抽取顺位.*水粮.*道具.*果汁.*生死/);
  assert.match(guide(1,true),/果汁.*普通玩家可自饮多瓶.*饮品师.*每人最多 1 瓶.*可选自己.*三张不同/);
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
  assert.match(opening,/skill-intro.*自己行动时 · 每局 2 次.*派猎犬/);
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

test('满载猎犬出发前提示，次元口袋免提醒，超重时只提供整理入口',()=>{
  const bag=['刀','金条','水','粮食'];
  const full=player('驯兽师',bag);
  assert.equal(play.dogNeedsSpace(full.sheet),true);
  assert.match(pane(full),/负重已满（4\/4）.*整理背包.*猎犬目的地/);
  const pocket=player('驯兽师',[...bag,'次元口袋']);
  assert.equal(play.dogNeedsSpace(pocket.sheet),false);
  assert.doesNotMatch(pane(pocket),/负重已满/);
  const over=pane(player('驯兽师',[...bag,'刀']));
  assert.match(over,/先整理背包/);
  assert.doesNotMatch(over,/猎犬目的地/);
});

test('持刀的雇佣兵能看到个人武力和持枪战力，公开页只用公开结果',()=>{
  const s=player('雇佣兵',['刀','刀']);
  const {strength,gun}=require('../server/settle.cjs').combatant(s.sheet);
  s.sheet.combat={strength,gun};
  assert.match(play.dashboard(s),/武力<b>3<.*持枪战力<b>7</);
  const birth='出生乱斗 · 武力 3 · 无枪 · 战力差 2 · 生命 -2，现为 8';
  s.sheet.log=[birth];s.checks.ready=[1,2,3];s.phase='talk';s.round=1;
  s.checks.opening={scores:[{seat:1,hp:8,loss:2}],events:['B402 乱斗']};
  assert.match(phoneView(s),/出生乱斗 · 你损失 2 血.*武力 3 · 无枪 · 战力差 2/);
  assert.doesNotMatch(publicInfo(s),/持枪战力|战力差 2|无枪/);
});

test('终榜说明同血比较与金魔方计分，暗影全灭时切换依据',()=>{
  const s=player('雇佣兵');
  s.checks.ranks=[{seat:1,hp:2,rank:3,score:7}];
  assert.match(play.ranking(s,true),/同血比武力，不计武器 · 积分 = 10 − 名次.*#3.*2 血.*7 分/);
  s.checks.ranks[0].hp=0;
  assert.match(play.ranking(s,true),/全员暗影.*上一轮血量/);
});

test('14 个职业按使用时机提醒，主动技能可直接打开，自动职业不拦截',()=>{
  const {opportunity,actionBar,endChoices}=require('../public/player-turn.js');
  const active=['驯兽师','催眠师','黑客','预言家','化学家','慈善家'];
  const passive=['暗影使者','富豪','雇佣兵','入殓师','病毒携带者'];
  assert.deepEqual([...active,...passive,'饮品师','私家侦探','意见领袖'].sort(),jobs.map(([j])=>j).sort());
  for(const job of [...active,...passive]){
    const s=player(job,['水']);s.sheet.plan.vote='B7';
    assert.equal(!!opportunity(s,'done'),active.includes(job),job);
    if(active.includes(job)){
      assert.match(actionBar(s),/data-act="skill".*我已完成/,job);
      assert.match(endChoices(s),/data-act="skill".*跳过技能并提交/,job);
      assert.match(pane(s),/id="skill"/,job);
    }else assert.doesNotMatch(endChoices(s),/跳过技能/,job);
    for(const me of [null,'screen','host'])assert.equal(opportunity({...s,me},'done'),undefined);
    assert.equal(opportunity({...s,current:2},'done'),undefined);
    assert.equal(opportunity({...s,finished:[1]},'done'),undefined);
    s.sheet.shadow=true;assert.equal(opportunity(s,'done'),undefined);
  }
  const order=player('意见领袖');order.phase='talk';
  assert.match(actionBar(order),/决定本轮顺位/);
  order.sheet.plan.orderSet=true;assert.equal(actionBar(order),'');
  assert.match(pane(order),/决定本轮顺位/);
  const spy=player('私家侦探',[],false);
  assert.equal(opportunity(spy,'move').label,'改用跟踪');
  spy.sheet.forced='101';assert.equal(opportunity(spy,'move'),undefined);
  const hyp=player('催眠师',[],false);
  hyp.finished=[2,3];assert.equal(opportunity(hyp,'move').label,'催眠自己');
  hyp.sheet.plan.moved=true;assert.equal(opportunity(hyp,'done'),undefined);
  const b=player('饮品师',['果汁','果汁']);
  assert.equal(opportunity(b,'done'),undefined);
  assert.equal(opportunity(b,'bar').act,'juice');
  b.checks.itemStage=false;assert.equal(opportunity(b,'done').act,'juice');
  b.phase='items';b.checks.items={required:[1]};
  assert.equal(opportunity(b,'items',{juice:0}).act,'stageDrinks');
  assert.equal(opportunity(b,'items',{juice:1}),undefined);
});

test('一次确认处理可抽卡和技能，次数耗尽、已预留、无目标和本轮已用时不误报',()=>{
  const {opportunity,actionBar,endChoices}=require('../public/player-turn.js');
  const s=player('慈善家',['水']),x=s.sheet;
  x.loot.canDraw=true;x.loot.limit=2;
  assert.match(endChoices(s),/去抽卡.*强制交换.*跳过两项并提交/);
  x.loot.give={水:0};assert.equal(opportunity(s,'done'),undefined);
  x.loot.give.水=1;x.targeted=[2,3];assert.equal(opportunity(s,'done'),undefined);
  x.targeted=[];x.plan.gift={to:2,item:'水'};
  assert.doesNotMatch(endChoices(s),/强制交换/);
  delete x.plan.gift;s.finished=[1,2,3];s.current=3;
  assert.equal(actionBar(s),'');
  assert.equal(opportunity(player('慈善家'),'done'),undefined);
  for(const [j,key] of [['催眠师','hypnosis'],['预言家','predict'],['驯兽师','dog']]){
    const a=player(j);a.sheet.plan[key]=true;
    assert.equal(opportunity(a,'done'),undefined);
    a.sheet.plan[key]=false;a.sheet.used[key]=6;
    assert.equal(opportunity(a,'done'),undefined);
  }
  const chem=player('化学家');chem.sheet.plan.chem='plus';
  assert.equal(opportunity(chem,'done'),undefined);
  const h=player('黑客');h.sheet.used.block=1;
  assert.equal(opportunity(h,'done').label,'远程执行');
  h.sheet.plan.block=true;assert.equal(opportunity(h,'done'),undefined);
  h.sheet.plan.block=false;h.sheet.used.remote=1;
  assert.equal(opportunity(h,'done'),undefined);
});
