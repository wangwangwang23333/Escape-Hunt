'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const file=name=>readFileSync(join(__dirname,'../public',name),'utf8');

test('规则讲解先讲目标和一轮流程，案例原文及前后翻页均可达',async()=>{
  const {topics,pages,pageFor,neighbor,classHTML}=await import('../public/tutorial-class.js');
  const {readManual}=await import('../public/handbook.js');
  const book=readManual(file('manual.txt'));
  const keys=new Set(book.flatMap(ch=>[ch.key,...ch.sections.map(sec=>sec.key)]));
  assert.deepEqual(topics.slice(0,3).map(t=>t.id),['goal','round','combat']);
  assert.equal(new Set(pages.map(p=>p.hash)).size,pages.length);
  const initial=p=>p.activity.view(p.activity.init()).html;
  assert.match(initial(pages[0]),/直接获胜/);
  assert.match(initial(pageFor('round/resolve')),/8 → 6 血/);
  assert.match(initial(pageFor('combat/suppression')),/无枪被压制/);
  for(const [i,p] of pages.entries()){
    assert.equal(pageFor(p.hash),p);
    for(const key of p.chapter.chapters)assert(keys.has(key),'手册中找不到 '+key);
    const next=pages[(i+1)%pages.length];
    assert.equal(neighbor(p,1),next);
    assert.equal(neighbor(p,-1),pages[i-1]||null);
    const html=classHTML(p);
    assert.doesNotMatch(html,/扫码入座|创建房间|找回原座|undefined/);
    for(const [,hash] of html.matchAll(/data-page="([^"]+)"/g))assert(pageFor(hash),hash);
    assert(html.includes('class="primary" data-page="'+next.hash+'"'),p.hash);
  }
  for(const f of ['tutorial-class.js','tutorial-live.js','tutorial-combat.js','tutorial-survival.js','tutorial-explore.js']){
    assert.doesNotMatch(file(f),/\/api\/|localStorage|sessionStorage|EventSource|WebSocket/);
  }
});

test('职业课介绍推荐配置的 9 个职业、十人增补职业及其余可选职业',async()=>{
  const {pages,classHTML}=await import('../public/tutorial-class.js');
  const {recommendedJobs}=await import('../public/match-settings.js');
  const views=pages.filter(p=>p.chapter.id==='jobs').map(p=>classHTML(p)).join('');
  assert.match(views,/默认按座位公开职业/);
  assert.match(views,/推荐配置包含 9 个职业，10 人时自动加入催眠师/);
  assert.doesNotMatch(views,/秘密职业|节目|调酒师|武器专家|霸道总裁|暗影猎人|github\.com/i);
  assert.equal((views.match(/<small>可选职业<\/small>/g)||[]).length,5);
  for(const job of recommendedJobs)assert.ok(views.includes('<b>'+job));
});

function assertPlayable(html,key,hash){
  const buttons=[...html.matchAll(/<button\b[^>]*\bdata-example="([^"]+)"[^>]*>/g)]
    .filter(m=>m[1]===key);
  assert.equal(buttons.length,1,hash+' 需要唯一的 '+key+' 按钮');
  assert.doesNotMatch(buttons[0][0],/\s(?:disabled|hidden)\b|aria-disabled="true"/,hash+' '+key);
}

test('各规则案例按建议逐步演示，规则、可点控件和解释始终同页，最后自动停止',async()=>{
  const {pages,classHTML}=await import('../public/tutorial-class.js');
  const {esc}=await import('../public/shared.js');
  for(const page of pages){
    const {activity,chapter,hash}=page;
    const state=activity.init();
    let steps=0;
    for(;;){
      const view=activity.view(state);
      const html=classHTML(page,view);
      assert(html.includes('<h1>'+esc(chapter.title)+'</h1>'),hash);
      assert(html.includes('<p class="how-intro">'+esc(chapter.intro)+'</p>'),hash);
      assert(view.html&&html.includes('<div class="how-example">'+view.html+'</div>'),hash);
      assert(view.why&&html.includes('<span>'+esc(view.why)+'</span>'),hash);
      assert.doesNotMatch(html,/undefined|NaN/,hash);
      const next=activity.next(state);
      if(next===null)break;
      const [key,hint]=next;
      assert(key&&hint.trim(),hash);
      assertPlayable(html,key,hash);
      assert(++steps<=20,hash+' 演示未停止');
      activity.act(state,key);
      assert.notDeepEqual(activity.view(state),view,hash+' 点击 '+key+' 后没有变化');
    }
    assert(steps>0,hash+' 没有演示动作');
  }
});

test('目录与房主工具覆盖全部练习，每项都能从链接打开大屏和手机面板',async()=>{
  const {topics,tasks,tasksFor,pageFor,classHTML}=await import('../public/tutorial-class.js');
  const {lessons}=await import('../public/tutorial-steps.js');
  const host=tasks.filter(t=>t.section<0);
  const entries=[...topics.flatMap(tasksFor),...host];
  assert.match(file('tutorial.html'),/data-tour="menu"/);
  assert.match(file('tutorial.html'),/data-tour="tools"/);
  assert.deepEqual(host.map(t=>t.hash).sort(),['lobby','recovery']);
  assert.deepEqual(entries.map(t=>t.hash).sort(),lessons.map(l=>l.id).sort());
  for(const task of entries){
    assert.equal(pageFor(task.hash),task);
    assert.equal(task.step.id,task.hash);
    const html=classHTML(task);
    if(task.section>=0){
      const chapter=pageFor(task.chapter.id);
      assert(classHTML(chapter).includes('data-page="'+task.hash+'"'),task.hash);
      assert(html.includes('data-page="'+chapter.hash+'"'),task.hash);
    }
    assert.match(html,/class="tutorial-pc"/,task.hash);
    assert.match(html,/class="tutorial-phone"/,task.hash);
    for(const [,hash] of html.matchAll(/data-page="([^"]+)"/g))assert(pageFor(hash),hash);
  }
});

test('北辰从刀换成手枪，战力仍为 7，扣血从全额 8 变成差值 1，换回时恢复原例',async()=>{
  const {pageFor}=await import('../public/tutorial-class.js');
  const {activity,hash}=pageFor('combat/suppression');
  const state=activity.init();
  const losses=html=>Array.from(html.matchAll(/class="tc-loss"><span>[^<]*<b>(\d+)<\/b>/g),m=>Number(m[1]));
  const before=activity.view(state);
  assert.deepEqual(losses(before.html),[0,2,8,8]);
  assertPlayable(before.html,'c-pistol',hash);
  activity.act(state,'c-pistol');
  const after=activity.view(state);
  assert.deepEqual(losses(after.html),[0,2,1,8]);
  assert.match(after.html,/8 − 7 = <b>1<\/b>/);
  assert.match(after.why,/北辰.*7.*8 → 1/);
  assertPlayable(after.html,'c-knife',hash);
  activity.act(state,'c-knife');
  assert.deepEqual(activity.view(state),before);
  assert.equal(activity.next(state),null);
});

test('秘密行动的移动、抽牌和毒气票带入八步结算，拿刀剩 1 血，默认手枪剩 6 血',async()=>{
  const {pageFor}=await import('../public/tutorial-class.js');
  const {activity:action,hash}=pageFor('round/action');
  const resolve=pageFor('round/resolve').activity;
  const state=action.init();
  for(const key of ['step-1','step-2','back-0','vote-B6']){
    assertPlayable(action.view(state).html,key,hash);
    action.act(state,key);
  }
  assert.equal(action.next(state),null);
  const context={back:state.back,vote:state.vote};
  assert.deepEqual(context,{back:0,vote:'B6'});
  assert.match(action.view(state).why,/刀.*B6/);
  const battle=ctx=>{
    const s=resolve.init(ctx);
    assertPlayable(resolve.view(s).html,'part-1','round/resolve');
    resolve.act(s,'part-1');
    return resolve.view(s);
  };
  const knife=battle(context);
  assert.match(knife.why,/刀.*压制.*7 血/);
  assert.match(knife.html,/8 → 1 血.*1 血存活/);
  const gun=battle();
  assert.match(gun.why,/手枪.*7 − 5 = 2 血/);
  assert.match(gun.html,/8 → 6 血.*6 血存活/);
  // B6 is also the default. Change the vote to check that the player's
  // choice stays separate from the winning floor in the example.
  assertPlayable(action.view(state).html,'vote-B3',hash);
  action.act(state,'vote-B3');
  const gas=resolve.init({back:state.back,vote:state.vote});
  resolve.act(gas,'part-4');
  assert.match(resolve.view(gas).why,/投给 B3.*B6 票数最高/);
});

async function complete(id){
  const {initPhone,nextAction,practiceAction,commitPhone,demoPhone}=await import('../public/tutorial-phone.js');
  const state=initPhone(id);
  const keys=[];
  for(let i=0;i<20;i++){
    const [key,text]=nextAction(id,state);
    assert(text,id);
    const html=demoPhone(id,false,false,state);
    const selector=key==='submit'?'data-demo="phone"':'data-practice="'+key+'"';
    const matches=html.match(new RegExp('<(?:input|button) [^>]*'+selector+'[^>]*>','g'))||[];
    assert.equal(matches.length,1,id+' missing '+key);
    assert.doesNotMatch(matches[0],/ disabled/,id+' disabled '+key);
    keys.push(key);
    if(key==='submit'){
      assert.equal(commitPhone(id,state),true,id);
      return {state,keys};
    }
    practiceAction(id,state,key,'5');
  }
  assert.fail('未能完成 '+id);
}

test('说明模式完整覆盖手册各章和小节，入口、两端动作及结果都存在',async()=>{
  const {lessons}=await import('../public/tutorial-steps.js');
  const {demoPhone}=await import('../public/tutorial-phone.js');
  const {demoBoard}=await import('../public/tutorial-board.js');
  const {readManual}=await import('../public/handbook.js');
  const {home}=await import('../public/views.js');
  const book=readManual(file('manual.txt'));
  const all=new Set(book.flatMap(ch=>[ch.key,...ch.sections.map(sec=>sec.key)]));
  const used=new Set(lessons.flatMap(l=>l.chapters));
  for(const key of used)assert(all.has(key),'手册中找不到 '+key);
  for(const ch of book){
    for(const sec of ch.sections)assert(used.has(ch.key)||used.has(sec.key),'教学缺少 '+(sec.key||ch.key));
  }
  assert.match(home('',false),/href="\/tutorial.html"/);
  assert.equal(new Set(lessons.map(l=>l.id)).size,lessons.length);
  for(const l of lessons){
    assert(l.title&&l.rule&&l.tip&&l.chapters.length);
    const pc=demoBoard(l,false,false),after=demoBoard(l,true,true,{roll:4});
    assert.equal(pc.includes('data-demo="pc"'),!!l.pc,l.id);
    assert.match(after,/data-demo-result="pc"/);
    assert.doesNotMatch(after,/data-demo="pc"/);
    assert.match(demoPhone(l.id),/data-practice="/);
    const {state,keys}=await complete(l.id);
    assert(keys.length>=2,'每步都要有具体操作 '+l.id);
    assert.match(demoPhone(l.id,true,true,state),/pf-success/);
    if(l.id==='rocket')assert.match(after,/fx-rocket/);
    if(l.id==='gas')assert.match(after,/fx-gas/);
    if(l.id==='birth')assert.match(after,/感染 1 层/);
    if(l.id==='items')assert.match(after,/肾上腺素·下轮/);
    if(l.id==='gift')assert.doesNotMatch(after,/手枪|垃圾|交出|回牌/);
  }
  for(const f of ['tutorial.js','tutorial-phone.js','tutorial-board.js','tutorial-steps.js','tutorial-supplies.js','tutorial-hand.js','tutorial-route.js'])assert.doesNotMatch(file(f),/\/api\/|localStorage|sessionStorage|EventSource|WebSocket/);
});
test('强制交换练习先回牌、确认后锁定，仅慈善家能处理新牌，完成后才轮到下一位',async()=>{
  const {initPhone,practiceAction,commitPhone,demoPhone}=await import('../public/tutorial-phone.js');
  const {demoBoard}=await import('../public/tutorial-board.js');
  const {lessons}=await import('../public/tutorial-steps.js');
  const lesson=lessons.find(l=>l.id==='gift');
  const choice=initPhone('gift');
  const act=key=>practiceAction('gift',choice,key);
  const phone=(done=false)=>demoPhone('gift',done,done,choice);
  const board=(done=false)=>demoBoard(lesson,done,done,choice);
  const waiting=board();
  assert.match(waiting,/等待确认/);
  assert.doesNotMatch(waiting,/03 号行动中|tour-seat selected|药片|垃圾|回牌/);
  assert.match(phone(),/给你水.*交出药片会取消用药预选/);
  assert.doesNotMatch(phone(),/data-practice="(?:reply-junk|skip|use)"/);
  act('reply-junk');
  act('confirm-reply');
  assert(!choice.exchanged);
  act('reply-adrenaline');
  assert.match(phone(),/确认交出肾上腺素/);
  act('reply-pill');
  act('confirm-reply');
  assert(choice.exchanged);
  act('reply-adrenaline');
  assert.match(phone(),/慈善家.*获得药片.*交出水.*使用药片/);
  assert.doesNotMatch(phone(),/data-practice="reply-/);
  assert.equal(board(),waiting);
  assert(!commitPhone('gift',choice));
  act('skip');
  assert(commitPhone('gift',choice));
  assert.match(phone(true),/跳过，药片留在背包/);
  assert.match(board(true),/03 号行动中/);
  assert.doesNotMatch(board(true),/垃圾|药片|回牌|交出|tour-seat selected/);
  const demo=await complete('gift');
  assert.match(demoPhone('gift',true,true,demo.state),/已预选药片，第 7 步确认使用/);
});
test('示例先提交、再由房主结算，未确认不能提前恢复',async()=>{
  const {demoPhone}=await import('../public/tutorial-phone.js');
  const items=(await complete('items')).state;
  const rations=(await complete('rations')).state;
  assert.match(demoPhone('items',true,false,items),/等待房主结算/);
  assert.doesNotMatch(demoPhone('items',true,false,items),/6 → 8/);
  assert.match(demoPhone('items',true,true,items),/6 → 8/);
  assert.match(demoPhone('rations',true,false,rations),/等待房主结算/);
  assert.match(demoPhone('rations',true,true,rations),/已交齐/);
  assert.match(demoPhone('recovery',true,false),/四位核验码/);
});
test('改选顺位、物资及果汁后按实际选择翻牌，练习重置不沿用前一次选择',async()=>{
  const {initPhone,practiceAction,commitPhone,demoPhone}=await import('../public/tutorial-phone.js');
  const {demoBoard}=await import('../public/tutorial-board.js');
  const rank=initPhone('order');
  practiceAction('order',rank,'order-2');
  assert.equal(rank.rank,0);
  assert(commitPhone('order',rank));
  assert.equal(rank.rank,1);
  assert.match(demoBoard({id:'order'},true,true,rank),/01 青空.*?第 1 位/);
  const draw=initPhone('draw');
  assert(!commitPhone('draw',draw));
  for(const n of [1,3,1,4])practiceAction('draw',draw,'draw-'+n);
  assert.deepEqual(draw.items,[]);
  assert(commitPhone('draw',draw));
  assert.deepEqual(draw.items,['刀','霰弹枪']);
  assert.deepEqual(initPhone('draw').indices,[]);
  assert.doesNotMatch(demoBoard({id:'draw'},true,true,draw),/霰弹枪|刀/);
  const juice=initPhone('juice');
  for(const n of [1,4,1,2])practiceAction('juice',juice,'face-'+n);
  assert(!commitPhone('juice',juice));
  practiceAction('juice',juice,'face-5');
  assert(commitPhone('juice',juice));
  assert([2,4,5].includes(juice.roll));
  assert.match(demoPhone('juice',true,true,juice),new RegExp(juice.roll+' 点'));
});

test('拒绝换位、缺粮、留药和输错核验码时，主持台按当前选择更新',async()=>{
  const {initPhone,practiceAction,commitPhone}=await import('../public/tutorial-phone.js');
  const {demoBoard}=await import('../public/tutorial-board.js');
  for(const [id,key,expected] of [['trade','trade-no',/顺序不变/],['rations','food',/8 → 7/],['items','',/保留药片/]]){
    const s=initPhone(id);
    if(key)practiceAction(id,s,key);
    assert(commitPhone(id,s));
    assert.match(demoBoard({id},true,true,s),expected);
  }
  const state=initPhone('recovery');
  const verify=()=>demoBoard({id:'recovery',pc:'确认回座'},false,true,state);
  practiceAction('recovery',state,'seat-1');
  assert(commitPhone('recovery',state));
  assert.doesNotMatch(verify(),/6132/);
  practiceAction('recovery',state,'code','0000');
  assert.match(verify(),/data-demo="pc" disabled/);
  practiceAction('recovery',state,'code','6132');
  assert.doesNotMatch(verify(),/data-demo="pc" disabled/);
});

test('分段结算只播当前已结算结果，水粮和道具从断点继续，仍可退回之前步骤',async()=>{
  const {recapData,recapHTML}=await import('../public/recap.js');
  const lines=['效果','战斗','吸血','火箭筒袭击 · B204','新增毒气楼层 · B2','1 号未交','药片','判定'];
  const s={guided:true,round:2,checks:{report:lines},phase:'playback',playback:{from:0,to:5,next:'rations'}};
  const a=recapData(s);
  assert.equal(a.start,0);
  assert.equal(a.frames.length,5);
  assert.equal(a.kind,'playback');
  assert.match(recapHTML(a,{index:3}),/fx-rocket/);
  assert.match(recapHTML(a,{index:4}),/rc-fumes.*rc-tile fresh" data-room="B204".*新增 <b>B2/);
  assert(!JSON.stringify(a).includes('药片'));
  s.playback={from:5,to:6,next:'items'};
  const b=recapData(s);
  assert.equal(b.frames[b.start].title,'水粮');
  assert.equal(b.frames.length,6);
  s.phase='review';s.playedThrough=6;
  const c=recapData(s);
  assert.equal(c.frames[c.start].title,'道具与状态');
  assert.match(recapHTML(c,{index:0}),/房间效果/);
  assert.equal(c.frames.length,8);
});
