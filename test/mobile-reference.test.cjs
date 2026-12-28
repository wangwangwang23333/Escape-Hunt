'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const stock=require('../server/stock.cjs');
const manual=fs.readFileSync(path.join(__dirname,'../public/manual.txt'),'utf8');
const play=require('../public/play.js');
const {roomFacts}=require('../public/room-info.js');
const {roomPage,searchRooms}=require('../public/directory.js');
const {atlas,moveForm}=require('../public/atlas.js');
const {ids,spawn,name}=require('../public/routes.mjs');
const {turnAlert}=require('../public/turn-alert.js');
const {tradeBanner,tradePanel}=require('../public/trade.js');
const {mapPage}=require('../public/views.js');
play.setManual(manual);

test('42 间房分别校验手机查房、目录与选路的功能、出生点和抽卡上限，物资与服务端初始牌堆逐张相同',()=>{
  const actor={seat:1,job:'黑客',plan:{moved:true},load:5};
  const room={sheets:new Map([['p',actor]]),game:{},phase:'turn',current:1,round:1};
  stock.init(room);
  stock.onRound(room);
  for(const id of ids){
    const info=roomFacts(id);
    assert.ok(info.includes('data-room-facts="'+id+'"'),id);
    assert.equal(info.includes('出生点'),spawn.includes(id),id);
    assert.equal(info.includes('普通房</b>'),!name(id),id);
    assert.ok(roomPage(id).includes(info));
    const s={me:'p',sheet:{location:id,bag:['私牌'],travel:{},speed:3}};
    assert.ok(atlas(s).includes(info));
    assert.ok(moveForm(s).includes(roomFacts(id,true)));
    const contents=room.game.stock[id];
    if(id==='202')continue;
    const icons=[...info.matchAll(/<span>([^<]+)<\/span><b>×(\d+)<\/b>/g)].flatMap(m=>Array(+m[2]).fill(m[1]));
    assert.deepEqual(icons.sort(),[...contents].sort(),id);
    actor.location=id;
    if(id==='B701')contents.push('垃圾','垃圾','垃圾','垃圾');
    const max=stock.view(room,actor).limit;
    if(max)assert.ok(info.includes('最多抽 '+max+' 张'),id);
    else assert.doesNotMatch(info,/最多抽/);
    contents.length=0;
    assert.equal(roomFacts(id),info);
  }
  assert.equal(roomFacts('B999'),'');
  assert.match(roomFacts('B701'),/前几轮阵亡玩家的遗物/);
  assert.match(roomFacts('B204'),/无需上交水粮/);
  assert.match(roomFacts('102'),/扣 1 点生命/);
  assert.doesNotMatch(mapPage({me:'p',sheet:{location:'101',bag:['私牌']}},true),/href=|私牌/);
});
test('空投按六轮列出，兼容酒、果汁与道具名称搜索',()=>{
  assert.equal((roomFacts('202').match(/第 \d 轮/g)||[]).length,6);
  assert.deepEqual(searchRooms('果汁'),['202','B501','B601']);
  assert.deepEqual(searchRooms('酒'),searchRooms('果汁'));
  assert.deepEqual(searchRooms('绳索'),['B503']);
  assert.deepEqual(searchRooms('霰弹枪'),['B107','B501']);
  assert.deepEqual(searchRooms('肾上腺素'),['202','B301','B501']);
  assert.ok(roomFacts('B601').includes('抽取果汁'));
});
test('轮到本人只短振一次，忽略其他座位、后台、暂停、已完成及状态重发，恢复后可正常提示',()=>{
  const calls=[],device={vibrate:v=>calls.push(v)};
  const send=turnAlert();
  const mine={code:'3210',me:'a',players:[{id:'a',seat:2}],round:1,phase:'turn',current:2,finished:[1]};
  for(const state of [{me:null},{me:'host'},{phase:'dice'},{phase:'talk'},{current:1},{finished:[1,2]},{remaining:10}])
    assert.equal(send({...mine,...state},device),false);
  assert.equal(send(mine,device,false),false);
  assert.equal(send(mine,device),true);
  for(const state of [{version:456},{remaining:2000},{remaining:null}])assert.equal(send({...mine,...state},device),false);
  assert.equal(send({...mine,round:2},device),true);
  assert.deepEqual(calls,[180,180]);
  assert.ok(turnAlert()(mine,{}));
  assert.ok(turnAlert()(mine,{vibrate(){throw Error('denied')}}));
  assert.ok(turnAlert()(mine,{...device,userActivation:{hasBeenActive:false}}));
  assert.deepEqual(calls,[180,180]);
});
test('交易请求仅对当事人显示，标明交换后的顺位，按钮绑定唯一请求并转义昵称',()=>{
  const s={me:'a',phase:'talk',players:[{seat:1,name:'甲'},{seat:2,name:'<b>乙</b>'}],order:[2,1],
    sheet:{eligible:[1,2],seat:1,bag:[],plan:{},trades:[{item:'顺位卡',from:2,to:1,id:'a45'}]}};
  for(const render of [tradeBanner,tradePanel]){
    const html=render(s);
    assert.match(html,/待你确认.*第 2 位.*第 1 位/);
    assert.match(html,/data-act="accept".*data-trade-id="a45"/);
    assert.doesNotMatch(html,/<b>乙/);
    for(const me of [null,'host','screen'])assert.equal(render({...s,me}),'');
  }
});
test('饮品师可以按普通方式投骰，切换方式后隐藏的候选牌不能改变概率',()=>{
  const make=(method,numbers)=>{
    const fd=new FormData();
    fd.append('to','3');fd.append('method',method);
    for(const n of numbers)fd.append('faces',''+n);
    return play.sheetData({id:'juice'},fd);
  };
  assert.deepEqual(make('die',[1,3,6]),{op:'juice',to:3,faces:null});
  assert.deepEqual(make('skill',[1,3,6]),{op:'juice',to:3,faces:[1,3,6]});
  assert.throws(()=>make('skill',[3,6]),/3 张/);
});

test('结算进度固定按八步展示，结束前不宣布死亡，不读取未公开字段',()=>{
  const {settlement,publicChanges}=require('../public/settlement.js');
  const base={guided:true,phase:'turn',current:2,players:[{seat:2,score:7}],round:1,finished:[],
    checks:{interactive:true,itemStage:true,opening:{scores:[{seat:2,hp:10}]}},
  };
  const state=patch=>Object.assign(Object.create(base),patch);
  Object.defineProperties(base,{sheet:{get(){throw Error('private')}},game:{get(){throw Error('private')}}});
  assert.equal(settlement(base),'');
  assert.match(settlement(state({finished:[2]})),/本轮结算顺序.*首轮免交水粮.*生死判定/);
  for(const [phase,step] of [['items',7],['dice',7],['rations',6]]){
    const page=state({phase,round:2});
    assert.match(settlement(page),new RegExp('第 '+step+' 步'));
    assert.equal((settlement(page).match(/<li/g)||[]).length,8);
    assert.equal((settlement(page).match(/aria-current="step"/g)||[]).length,1);
    assert.equal(publicChanges(page),'');
  }
  assert.match(publicChanges(state({phase:'review'})),/02 号.*10 → 7/);
});
test('暗影图标使用正式名单，临时为零血与复活后都不显示',()=>{
  const {isShadow,avatar}=require('../public/avatars.js');
  const s={guided:true,phase:'items',players:[{seat:1,score:0}],checks:{shadows:[]}};
  assert.equal(isShadow(s,1),false);
  s.phase='review';s.checks.shadows=[1];
  assert.match(avatar(1,isShadow(s,1)),/avatar-shadow.*sh-ghost/);
  assert.doesNotMatch(avatar(2,isShadow(s,2)),/avatar-shadow|sh-ghost/);
  s.phase='talk';s.checks.shadows=[];
  assert.equal(isShadow(s,1),false);
});

test('全楼物资和空投标签精确打开 §15.1 对应道具，在选路中不会提交表单',()=>{
  const {readManual,itemEntries}=require('../public/handbook.js');
  const raw=readManual(manual),entries=itemEntries(raw);
  const rows=raw.flatMap(c=>c.sections).find(s=>s.key==='15.1').body[0].rows;
  const seen=new Set();
  for(const id of ids){
    const html=roomFacts(id,true);
    const buttons=[...html.matchAll(/<button type="button" data-act="itemRule" class="rf-chip" data-id="([^"]+)"[^>]*>(.*?)<\/button>/g)];
    assert.equal(buttons.length,(html.match(/class="rf-chip"/g)||[]).length,id);
    if(id==='202')assert.equal(buttons.length,7);
    for(const [,name,body] of buttons){
      seen.add(name);
      assert.ok(body.includes('<span>'+name+'</span><b>×'));
      const entry=entries.get(name);
      const source=rows.find(([item])=>item===(name==='果汁'?'酒':name));
      assert.ok(source&&entry,name);
      assert.equal((entry.split('</table>')[0].match(/scope="row"/g)||[]).length,1,name);
      for(const cell of source.slice(1))assert.ok(entry.includes('>'+cell+'</td>'),name);
    }
  }
  assert.equal(seen.size,15);
  assert.match(entries.get('果汁'),/果汁（酒）.*15\.2 果汁点数.*丢弃所有道具卡.*生命值/);
  assert.doesNotMatch(entries.get('水'),/霰弹枪|<th scope="row">粮食/);
  assert.equal(itemEntries([]).size,0);
});
