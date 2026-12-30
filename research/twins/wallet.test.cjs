'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const T = require('./core.js');
const settings = {
  n:3, seed:963, start:'W32', speed:4, auction:true, economy:true,
  gear:true, scout:true, dynamic:false, power:false, item:'cloak'
};

// Isolate one round. Keep bounties off the routes unless a test places one.
function scene(round=2,options={}) {
  const g=T.create({...settings,...options});
  g.round=round;
  g.now.bounties=[];
  g.now.ferry=g.cfg.ferry&&round<6?'E41':'';
  if(round===6){g.next=null;g.now.market=[];}
  ['W32','E72','W72'].forEach((loc,i)=>{g.people[i].loc=loc;});
  return g;
}
const wallet=g=>g.people.map(p=>p.cash);
const menu=(g,to)=>T.services(T.view(g),to);
const ids=(g,to)=>menu(g,to).map(x=>x.id);
const price=(g,to,id)=>menu(g,to).find(x=>x.id===id)?.price;
function submit(g,a,b={to:'E62'},c={to:'W62'}) {
  const vote=['W8','E8','W1','E1','E3','W5'][g.round-1];
  T.step(g,{vote,...a},{2:{vote,...b},3:{vote,...c}});
}
function invalid(g,a,b,c) {
  const before=structuredClone(g);
  assert.throws(()=>submit(g,a,b,c));
  assert.deepEqual(g,before,'交易失败后不该改变库存、余额、提交记录或轮次');
}

test('新经济模式每人 6 金币，旧集资局 10 金币，关闭集资后禁用收费服务',()=>{
  const fresh=T.create(settings), v=T.view(fresh);
  assert.deepEqual(wallet(fresh),[6,6,6]);
  assert.deepEqual(v.me.earned,{bounty:false,delivery:false,bridge:false});
  assert.equal(v.me.sponsored,0);
  assert.equal(v.me.ordered,false);
  const legacy={...settings};
  delete legacy.economy;
  for(const [cfg,start] of [[legacy,10],[{...settings,auction:false},0]]){
    const g=T.create(cfg);
    assert.deepEqual(wallet(g),[start,start,start]);
    assert.deepEqual(menu(g,'W23'),[]);
    invalid(g,{to:'W23',service:'rush'});
  }
  const old=T.replay(T.fundingExample.config,T.fundingExample.moves);
  assert.ok(old.ended);
});

test('两塔悬赏提前预告，到第六轮停止，个人余额逐轮写入回放',()=>{
  const g=T.create(settings);
  const expected=[];
  for(let r=1;r<=6;r++){
    const v=T.view(g);
    assert.equal(v.round,r);
    if(r<6){
      assert.deepEqual(v.now.bounties.map(k=>k[0]).sort(),['E','W']);
      for(const k of v.now.bounties)assert.ok(g.board[k]);
    }else assert.deepEqual(v.now.bounties,[]);
    const cells=r%2?['W22','E62','W72']:['W32','E72','W62'];
    if(r===1){g.people[1].loc='E72';g.people[2].loc='W62';}
    submit(g,...cells.map(to=>({to})));
    expected.push(wallet(g));
    if(r<6)assert.deepEqual(T.view(g).now.bounties,v.next.bounties);
  }
  const end=T.view(g);
  assert.ok(end.ended);
  assert.deepEqual(end.results.map(t=>t.cash),expected.map(row=>row[0]));
  assert.deepEqual(end.replay.map(r=>r.turns.map(t=>t.cash)),expected);
});

test('悬赏、快递和桥费可叠加，每种只领一次，过桥人可以不是出资人',()=>{
  const g=scene();
  g.people[1].loc='E52';
  submit(g,{to:'W63',level:4,bid:2},{to:'E42'},{to:'W62',level:2,bid:1});
  assert.deepEqual(wallet(g),[4,6,6]);
  assert.equal(T.view(g).me.sponsored,4);
  assert.equal(g.people[2].sponsored,0);
  // Controlled delivery to the other tower while seat 2 crosses the paid bridge.
  g.people[0].loc='W43';
  g.now.bounties=['E43','W41'];
  submit(g,{to:'E43'},{to:'W43'},{to:'W72'});
  const v=T.view(g);
  assert.deepEqual(v.me.earned,{bounty:true,delivery:true,bridge:true});
  assert.equal(v.me.cash,11);
  assert.equal(v.me.sponsored,0);
  g.now.bounties=[];
  submit(g,{to:'E31',bid:1,level:4},{to:'W42'},{to:'W62'});
  assert.equal(T.view(g).me.cash,10);
  g.now.bounties=['W41','E43'];
  submit(g,{to:'W41'},{to:'E41'},{to:'W72'});
  assert.equal(T.view(g).me.cash,10);
});

test('桥费只认其他行动开始时的活人，出资者无需过桥但必须存活',()=>{
  for(const kind of ['alive','diesOnWay','shadow','selfOnly','sponsorDies']){
    const g=scene();
    g.people[1].loc='E52';
    submit(g,{to:'W43',level:4,bid:2},{to:'E42'});
    g.now.bounties=[];
    if(kind==='shadow')Object.assign(g.people[1],{shadow:true,hp:0});
    if(kind==='diesOnWay')g.people[1].hp=1;
    if(kind==='sponsorDies')g.people[0].hp=1;
    submit(g,{to:kind==='selfOnly'?'E41':'W42'},{to:kind==='selfOnly'?'E52':'W43'},{to:'W72'});
    const earned=kind==='alive'||kind==='diesOnWay';
    assert.equal(T.view(g).me.earned.bridge,earned,kind);
    if(kind!=='sponsorDies')assert.equal(T.view(g).me.cash,earned?6:4,kind);
    if(kind==='diesOnWay')assert.equal(g.people[1].shadow,true);
  }
});

test('悬赏要活到结算，末轮签收只免水粮，不再发金币',()=>{
  const g=scene();
  g.people[0].hp=1;
  g.now.bounties=['W43','E43'];
  submit(g,{to:'W43'});
  assert.equal(T.view(g).me.shadow,true);
  assert.equal(T.view(g).me.earned.bounty,false);
  const last=scene(6);
  last.people[0].parcel='E';
  submit(last,{to:'E31'});
  assert.ok(last.people[0].stats.delivery);
  assert.equal(T.view(last).me.cash,6);
  assert.equal(T.view(last).me.earned.delivery,false);
});

test('付费优先取物只在有人竞争且抽到牌时收 2 金币，同优先级仍有随机顺序',()=>{
  const winners=new Set();
  for(let seed=1;seed<=20;seed++){
    const g=scene(2,{seed});
    g.people[1].loc='W22';g.people[2].loc='W12';
    g.stock.W23=['药片'];
    assert.equal(price(g,'W23','rush'),2);
    const plain={to:'W23'},rush={...plain,service:'rush'};
    const alone=structuredClone(g);
    submit(alone,rush,{to:'W21'},{to:'W11'});
    assert.equal(wallet(alone)[0],6);
    const one=structuredClone(g);
    submit(one,plain,rush,plain);
    assert.deepEqual(wallet(one),[6,4,6]);
    assert.equal(one.people[0].stats.dry,true);
    submit(g,rush,rush,plain);
    const paid=wallet(g).indexOf(4);
    assert.ok(paid===0||paid===1);
    winners.add(paid);
    assert.equal(wallet(g).filter(n=>n===4).length,1);
    assert.equal(g.people[1-paid].stats.dry,true);
    assert.equal(g.people[2].stats.dry,true);
  }
  assert.equal(winners.size,2);
  const dry=scene();
  dry.stock.W23=[];
  assert.ok(!ids(dry,'W23').includes('rush'));
  invalid(dry,{to:'W23',service:'rush'});
  dry.now.power=['W23'];
  assert.equal(price(dry,'W23','rush'),2);
});

test('叫船只适用于当轮靠岸码头，收 3 金币，水粮照交，死亡不登船不扣款',()=>{
  const g=scene();
  assert.equal(price(g,'W53','boat'),3);
  assert.ok(!ids(g,'E41').includes('boat'));
  const dead=structuredClone(g);
  dead.people[0].hp=2;
  submit(dead,{to:'W53',service:'boat'});
  assert.equal(dead.log.at(-1).turns[0].loc,'W53');
  assert.equal(dead.people[0].loc,'W51');
  assert.equal(dead.people[0].sailed,'');
  assert.equal(dead.people[0].shadow,true);
  assert.equal(dead.people[0].cash,6);
  submit(g,{to:'W53',service:'boat'});
  assert.equal(g.people[0].hp,8);
  assert.equal(g.people[0].cash,3);
  assert.equal(g.people[0].loc,'E41');
  assert.equal(T.view(g).results.at(-1).sailed,'E41');
  for(const off of [scene(6),scene(2,{ferry:false})]){
    assert.ok(!ids(off,'W53').includes('boat'));
    invalid(off,{to:'W53',service:'boat'});
  }
});

test('夜市送货按目的地所在塔选货，旧道具当轮照用，限购一次，不影响免费领取',()=>{
  const g=scene();
  g.people[0].item='flask';
  g.now.market=['rope','cloak','flask','whistle'];
  const list=menu(g,'E31');
  assert.deepEqual(list.map(s=>s.id).sort(),['order:flask','order:whistle']);
  for(const s of list){
    assert.equal(s.price,4);
    for(const k of ['name','text'])assert.ok(typeof s[k]==='string'&&s[k].length);
  }
  invalid(g,{to:'E31',service:'order:rope'});
  invalid(g,{to:'W21',service:'order:rope',take:'cloak'});
  submit(g,{to:'E31',service:'order:whistle',use:true});
  const p=T.view(g).me;
  assert.equal(p.stats.item,'flask');
  assert.equal(p.item,'whistle');
  assert.equal(p.cash,2);
  assert.equal(p.ordered,true);
  assert.equal(p.traded,false);
  g.people[0].cash=6;
  g.now.bounties=[];
  assert.ok(!ids(g,'E32').some(id=>id.startsWith('order:')));
  invalid(g,{to:'E32',service:'order:'+g.now.market[2]},{to:'E72'},{to:'W72'});
  const free=T.offer(T.view(g),'E61')[0];
  submit(g,{to:'E61',take:free},{to:'E72'},{to:'W72'});
  assert.equal(g.people[0].item,free);
  assert.equal(g.people[0].traded,true);
  assert.equal(g.people[0].cash,6);
});

test('送货在死亡时不扣，禁用道具或末轮不能购买',()=>{
  const g=scene();
  g.people[0].hp=1;
  submit(g,{to:'W22',service:'order:'+g.now.market[0]});
  assert.ok(g.people[0].shadow);
  assert.equal(g.people[0].cash,6);
  assert.equal(g.people[0].ordered,false);
  for(const off of [scene(6),scene(2,{gear:false})]){
    assert.ok(!ids(off,'W22').some(id=>id.startsWith('order:')));
    invalid(off,{to:'W22',service:'order:rope'});
  }
});

test('查货、出资和服务共享余额，不能预支悬赏或依赖落选退款',()=>{
  for(const paid of [true,false]){
    const g=scene(4);
    g.people[1].loc='W22';
    g.now.bounties=['W23','E71'];
    if(paid)T.scout(g,'W23');
    const move={to:'W23',service:'rush',level:4,inspect:'W23'};
    const other={to:'W23',level:5,bid:6};
    invalid(g,{...move,bid:2},other);
    assert.equal(T.view(g).me.cash,paid?3:6);
    submit(g,{...move,bid:1},{to:'W23'});
    assert.equal(g.people[0].cash,3);
    assert.equal(g.people[0].sponsored,4);
    assert.ok(g.people[0].earned.bounty);
  }
  const g=scene();
  g.people[0].cash=1;
  g.now.bounties=['W23','E71'];
  assert.equal(price(g,'W23','rush'),2);
  assert.equal(price(g,'W53','boat'),3);
  assert.equal(price(g,'W22','order:'+g.now.market[0]),4);
  invalid(g,{to:'W23',service:'rush'});
  invalid(g,{to:'W53',service:'boat'});
  invalid(g,{to:'W22',service:'order:'+g.now.market[0]});
});

test('同一次提交仅允许一个匹配目的地的合法服务，其他座位也校验',()=>{
  const g=scene();
  for(const service of ['rush','boat','rush,boat','order:unknown','order:', 'constructor',
    ['order:'+g.now.market[0]],{id:'boat'},true,2]){
    invalid(g,{to:'W22',service});
  }
  invalid(g,{to:'W23',service:'rush'},{to:'E62',service:'boat'});
  Object.assign(g.people[0],{shadow:true,hp:0});
  assert.deepEqual(menu(g,'W23'),[]);
  invalid(g,{to:'W23',service:'rush'});
  submit(g,{to:'W23',service:''});
});

test('局中查不到对手的收入、消费和余额，终局能重放人机和本人每轮账目',()=>{
  const g=T.create(settings), other=g.people[1];
  const v=T.view(g), k=structuredClone(T.knowledge(g)), saved=structuredClone(other);
  Object.assign(other,{cash:0,ordered:true,sponsored:4,earned:{bounty:true,delivery:false,bridge:true}});
  assert.deepEqual(T.view(g),v);
  assert.deepEqual(T.knowledge(g),k);
  Object.assign(other,saved);
  const expected=[];
  const service='order:'+v.now.market[0];
  T.step(g,{to:'W22',service});
  expected.push(wallet(g));
  assert.equal(g.decisions[0].service,service);
  while(!g.ended){
    const state=T.view(g);
    assert.deepEqual(state.replay,[]);
    assert.ok(state.players.every(p=>!['cash','service','sponsored','earned','ordered'].some(key=>key in p)));
    T.step(g);
    expected.push(wallet(g));
  }
  const copy=T.replay(settings,JSON.parse(JSON.stringify(g.decisions)));
  assert.deepEqual(T.view(copy),T.view(g));
  assert.deepEqual(T.view(copy).replay.map(r=>r.turns.map(t=>t.cash)),expected);
  assert.deepEqual(copy.stock,g.stock);
  assert.deepEqual(menu(g,'W23'),[]);
});

test('第 26 局示例覆盖全部新增收支，每个座位的逐轮账目都与余额一致',()=>{
  const {config,moves}=T.walletExample,g=T.replay(config,moves);
  assert.deepEqual(g.results.map(x=>x.cash),[6,6,6,0,4,2]);
  assert.deepEqual(g.results.flatMap(x=>x.ledger.map(l=>l.delta)),[-3,3,-2,-4,2,2,-2]);
  for(let i=0;i<g.cfg.n;i++){
    let cash=6;
    for(const r of g.log){
      const t=r.turns[i];
      for(const line of t.ledger){
        cash+=line.delta;
        assert.ok(cash>=0);
      }
      assert.equal(cash,t.cash);
    }
  }
});
