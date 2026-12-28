'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {setImmediate:flush}=require('node:timers/promises');
const {createReview,finalView}=require('../public/star-review.js');
const {publicReview,reviewPage}=require('../public/star-export.js');
const {readFile}=require('node:fs/promises');
const {join}=require('node:path');

function game(){
  const board=Array(144).fill(0);
  const events=['start','claim','blast','round','claim','round','blast','round','result'].map((type,i)=>{
    const round=1+Number(i>=3)+Number(i>=5)+Number(i>=7);
    const e={type,id:'event-'+i,text:'公开事件 '+i,round,seat:1,stage:type==='result'?'ended':'claim'};
    if(type==='claim'){e.cell=3;board[3]=1}
    if(type==='blast'){e.cell=4;e.blast=[4];board[3]=0}
    return {...e,board:board.slice()};
  });
  const achievements=[{seat:1,title:'险地探索者',index:6,text:'触雷两次',claims:2,hits:2,losses:2}];
  const ranks=[{seat:1,rank:1,land:0,largest:0,total:0,bonus:0,gold:86,points:9}];
  return {phase:'ended',code:'1000',me:'secret-player',players:[{seat:1,name:'</script>甲',id:'secret-player',pin:'secret-pin'}],
    star:{ranks,board,blast:[],path:[],carPath:[],self:{notebook:{text:'secret-note'}},review:{events,achievements}}};
}
function session(t,options={}){
  const sent=[],cues=[],errors=[];
  const ui=createReview({clock:()=>6000,root:{querySelector:()=>null},redraw:()=>{},
    sound:{cue:type=>cues.push(type)},send:async packet=>sent.push(packet),notify:e=>errors.push(e),...options});
  t.after(()=>ui.sync(null));
  return {ui,sent,cues,errors};
}

test('排名、成就、回放仅呈现公开数据，旧局保留排名，保存入口仅给房主',()=>{
  const s=game();
  const desktop=finalView(s,{host:true});
  assert.match(desktop,/srSave/);
  assert.match(desktop,/&lt;\/script&gt;甲/);
  assert.doesNotMatch(finalView(s,{}),/srSave/);
  for(const [tab,index,count] of [['awards',0,0],['replay',1,1],['replay',2,0]]){
    const html=finalView(s,{review:{tab,index,speed:1}},true);
    assert.doesNotMatch(html,/secret-|<\/script>|undefined|NaN/);
    assert.equal((html.match(/sb-held/g)||[]).length,count);
    if(tab==='awards')assert.match(html,/sr-me[\s\S]*srJump[^>]+data-id="6"/);
    else assert.equal((html.match(/class="sb-cell/g)||[]).length,144);
  }
  delete s.star.review;
  const legacy=finalView(s,{host:true});
  assert.match(legacy,/最终排名/);assert.doesNotMatch(legacy,/srSave|srTab|srPlay/);
});

test('回看跳转、轮次与触雷循环准确，滑动中静默，松手才给大屏发信号',async t=>{
  const {ui,sent,cues}=session(t,{host:true});
  const s=game(),r=ui.sync(s);
  ui.action('srTab','awards');ui.action('srJump','6');
  assert.deepEqual(r,{tab:'replay',index:6,playing:false,speed:1});
  ui.action('srBlast');assert.equal(r.index,2);
  ui.action('srRound','4');assert.equal(r.index,7);
  ui.action('srScrub','4');ui.action('srScrub','5');await flush();
  assert.equal(sent.length,4);assert.equal(cues.length,3);
  ui.action('srSeek','6');ui.action('srSpeed');await flush();
  assert.deepEqual(sent.at(-1),{match:'event-8',tab:'replay',index:6,speed:2,playing:false});
  assert.equal(cues.at(-1),'blast');
  ui.action('srNext');ui.action('srNext');ui.action('srNext');
  assert.equal(r.index,8);ui.action('srPlay');assert.ok(r.playing);assert.equal(r.index,0);
  assert.equal(ui.sync({...s}),r);
  ui.sync(null);assert.equal(ui.sync(s).tab,'rank');
});

test('大屏按服务端时间追帧，旧局跳转无效，手机的回看完全独立',async t=>{
  const {ui,sent}=session(t,{watching:true});
  const r=ui.sync(game());
  const packet={tab:'replay',index:1,at:4800,speed:2,playing:true,match:'event-8'};
  ui.receive({...packet,match:'old'});assert.equal(r.tab,'rank');
  ui.receive(packet);assert.equal(r.index,3);assert.ok(r.playing);
  ui.receive({...packet,at:0});assert.equal(r.index,8);assert.ok(!r.playing);
  const phone=session(t),personal=phone.ui.sync(game());
  phone.ui.receive(packet);assert.equal(personal.tab,'rank');
  phone.ui.action('srJump','2');assert.equal(r.index,8);
  await flush();assert.equal(sent.length+phone.sent.length,0);
});

test('单文件复盘只存公开数据，昵称无法闭合脚本，内嵌模块和声音可离线读取',async t=>{
  const files=[];
  const original=globalThis.FileReader;
  globalThis.FileReader=class {
    async readAsDataURL(blob){
      this.result='data:'+blob.type+';base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');
      this.onload();
    }
  };
  t.after(()=>{if(original)globalThis.FileReader=original;else delete globalThis.FileReader});
  t.mock.method(globalThis,'fetch',async path=>{
    assert.match(path,/^\/[a-z.\/-]+(?:3)?$/);files.push(path);
    return new Response(await readFile(join(__dirname,'../public',path)));
  });
  const s=game(),page=await reviewPage(s);
  assert.doesNotMatch(page,/secret-|<\/script>甲|notebook/);
  const json=JSON.parse(page.match(/id="record">(.+?)<\/script>/)[1]);
  assert.deepEqual(json.state,publicReview(s));
  assert.equal(json.state.players[0].name,'</script>甲');
  assert.deepEqual(Object.keys(json.audio),['orbit','tap','claim','blast']);
  const {imports}=JSON.parse(page.match(/<script type="importmap">(.+?)<\/script>/)[1]);
  for(const source of Object.values(imports)){
    const js=Buffer.from(source.split(',')[1],'base64').toString('utf8');
    for(const [,name] of js.matchAll(/from '([^']+)'/g))assert.ok(imports[name],name+' 未嵌入离线复盘');
  }
  assert.ok(files.includes('/star-offline.js'));
  assert.ok(!files.some(p=>p.includes('api/')));
});
