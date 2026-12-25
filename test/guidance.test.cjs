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
  意见领袖:/本轮毒气票 · 5 票/,饮品师:/安排果汁效果卡/,
  私家侦探:/放弃移动并跟踪/,预言家:/提交死亡预告/,
  慈善家:/垃圾 · 可赠 1 张.*预订结算赠送/,化学家:/新增毒气楼层伤害 \+2.*伤害 −2/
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
    assert.match(pane(s),/次数已满/,job);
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

test('14 个职业各有三条可选建议，只在本人的开局和手机说明书里出现',()=>{
  const {advice}=require('../public/role-advice.js');
  const {roleCard,openingTips}=require('../public/handbook.js');
  const before={code:'1234',me:'p1',phase:'lobby'};
  assert.deepEqual(Object.keys(advice).sort(),jobs.map(([j])=>j).sort());
  for(const [job] of jobs){
    const seat={...before,players:[{id:'p1',seat:3}],phase:'talk',round:1,guided:true,
      sheet:{job,seat:3,ready:false},checks:{openingPending:true}};
    const snapshot=JSON.stringify(seat);
    const tips=openingTips(seat,before),book=guide(0,true,seat);
    assert.match(tips,/class="tips-list"/);
    assert.equal((tips.match(/<dd>/g)||[]).length,3);
    assert.match(tips,/data-act="close"/);
    assert.doesNotMatch(tips,/data-sheet|data-act="(?:build|skill|move)"|<form|href=/);
    assert.ok(book.includes(job+' · 玩法建议'));
    for(const key of ['start','turn','watch']){
      const text=advice[job][key];
      assert.ok(text&&tips.includes(text)&&book.includes(text));
      assert.ok(!guide(0,false,seat).includes(text));
    }
    assert.equal(openingTips(seat,seat),'');
    assert.equal(openingTips(seat,null),'');
    assert.equal(openingTips({...seat,phase:'turn'},before),'');
    assert.equal(openingTips({...seat,sheet:{...seat.sheet,ready:true}},before),'');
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
