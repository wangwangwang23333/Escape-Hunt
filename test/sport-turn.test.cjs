'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {turn} = require('../server/sport-turn.cjs');
const {motion} = require('../server/sport-moves.cjs');
const {athletes} = require('../public/sport-rules.js');

// Use the real tile/landing resolver with a deterministic supply of dice.
// Replay prompt boundaries through JSON, just as a restarted service would.
function race(...entries) {
  const runners=entries.map(([id,pos=0,extra],i)=>({
    id,seat:i+1,pos,tripped:false,out:false,rank:0,stars:0,abilities:[id],...extra
  }));
  const g={runners,current:runners[0].id,stage:'race',track:'mild',horse:[],rows:runners};
  const dice=[], skills=[], logs=[];
  const api={
    live:()=>runners.filter(p=>!p.out && !p.rank),
    name:p=>athletes[p.id].name, log:text=>logs.push(text),
    has:(p,id)=>!p.rank && !p.out && p.abilities.includes(id),
    skill:(p,id,text)=>{skills.push(id);logs.push(text);},
    die:()=>{assert.ok(dice.length,'不应额外掷骰');return dice.shift();},
    stars:(p,n)=>{p.stars+=n;}, score:p=>p.stars,
    eliminate:p=>{p.out=true;},
    cancel:p=>{p.stars+=3;g.stage='podium';},
    finish:p=>{p.rank=1+runners.filter(q=>q.rank).length;if(p.rank===2)g.stage='podium';},
    draw:p=>p.abilities.push(4),
    endTurn:id=>{assert.equal(g.stage,'race');g.turn=null;g.next=id;}
  };
  Object.assign(api,motion(g,api));
  function play(...choices) {
    if (!g.prompt) turn(g,api,null);
    for (const choice of choices) {
      assert.ok(g.prompt?.options.some(o=>o.value===choice),'不能选 '+choice+'，当前提示 '+JSON.stringify(g.prompt));
      g.turn=JSON.parse(JSON.stringify(g.turn));
      g.prompt=null;
      turn(g,api,choice);
    }
    if (g.prompt) assert.ok(g.prompt.options.some(o=>o.value===g.prompt.auto));
    return g.prompt;
  }
  return {g,runners,play,dice,skills,logs};
}

test('主移动前选目标、放弃技能、替代掷骰均能从各自的选择恢复',()=>{
  const {runners:[a,b,c],play}=race([6,0,{abilities:[6,18,22]}],[1,0],[4,9]);
  assert.match(play().title,/啦啦队长/);
  assert.match(play('use').title,/催眠师/);
  assert.deepEqual([a.pos,b.pos,c.pos],[3,2,9]);
  assert.equal(play('4').auto,'legs');
  play('legs');
  assert.deepEqual([a.pos,b.pos,c.pos],[8,2,3]);
  const one=race([18,1],[7,9]);
  one.play('pass');
  assert.equal(one.runners[1].pos,9);
});

test('绊倒只起身，仍触发他人回合末被动，企鹅能翻倍滑行',()=>{
  const fall=race([71,3,{tripped:true}],[76,5],[16,1]);
  fall.play();
  assert.equal(fall.g.prompt,undefined);
  assert.deepEqual(fall.runners.map(p=>[p.pos,p.tripped]),[[3,false],[5,false],[3,false]]);
  assert.deepEqual(fall.skills,[16]);
  const slide=race([60,0,{tripped:true}]);
  slide.dice.push(3);
  slide.play('roll');
  assert.equal(slide.runners[0].tripped,false);
  assert.equal(slide.runners[0].pos,6);
});

test('代行可利用固定移动、低点重掷和冲线助推，真人仍能选其他动作',()=>{
  const mole=race([51],[7,9]);
  assert.equal(mole.play().auto,'mole');
  mole.dice.push(3);
  mole.play('roll');
  assert.equal(mole.runners[0].pos,3);
  const danger=race([22,19]);
  assert.equal(danger.play().auto,'roll'); // 第 24 格会绊倒
  const mage=race([24]);
  mage.dice.push(1);
  assert.equal(mage.play('roll').auto,'again');
  mage.play('keep');
  assert.equal(mage.runners[0].pos,1);
  const rocket=race([28,20]);
  rocket.dice.push(5);
  assert.equal(rocket.play('roll').auto,'use');
  rocket.play('pass');
  assert.equal(rocket.runners[0].pos,25);
  assert.equal(rocket.runners[0].tripped,false);
});

test('主移固定值保留光环修正。鼹鼠检查相邻格，领先兔跳过，飞艇在第 15 格减速',()=>{
  const fixed=race([22],[7],[14,1],[66,3],[4,30,{rank:1}]);
  fixed.play('legs');
  assert.equal(fixed.runners[0].pos,7);
  const mole=race([51],[1,2]);
  mole.play('mole');
  assert.equal(mole.runners[0].pos,6);
  assert.deepEqual(race([51],[1,1]).play().options.map(o=>o.value),['roll']);
  const rabbit=race([15,2],[1]);
  rabbit.play();
  assert.equal(rabbit.g.prompt,undefined);
  assert.equal(rabbit.runners[0].pos,2);
  for (const [id,at,die,pos] of [[15,0,5,7],[4,14,2,19],[4,15,1,15],[43,0,1,0],[7,0,2,3]]) {
    const c=race([id,at],[1,18]);
    c.dice.push(die);
    c.play('roll');
    assert.equal(c.runners[0].pos,pos);
  }
});

test('天后垫底时选领跑者，否则换到末位。小魔术师、弹簧和灵魂伴侣在掷骰前生效',()=>{
  const diva=race([41,1],[1,7],[4,7]);
  assert.deepEqual(diva.play().options.map(o=>o.value),['1','4']);
  diva.play('4');
  assert.deepEqual(diva.runners.map(p=>p.pos),[7,7,1]);
  for (const [self,expected] of [
    [[41,5],[2,5,9]],[[79,5],[6,9,2]],[[81,5],[6,2,8]],
    [[81,2],[3,2,7]],[[63,5,{partner:4}],[9,2,9]],[[63,2,{partner:4}],[2,2,9]]
  ]) {
    const c=race(self,[1,2],[4,9]);
    assert.equal(c.play().auto,'roll');
    assert.deepEqual(c.runners.map(p=>p.pos),expected);
  }
});

test('电灯泡只选已有两人的格，小尾巴正常掷骰，触手怪限每场一次',()=>{
  const lamp=race([35],[1,3],[4,3],[23,7]);
  assert.deepEqual(lamp.play().options.map(o=>o.value),['3','pass']);
  lamp.play('3');
  assert.equal(lamp.runners[0].pos,3);
  const tail=race([70],[1,6],[4,9]);
  tail.dice.push(2);
  tail.play('use','roll');
  assert.equal(tail.runners[0].pos,7);
  const octopus=race([49,5],[1,7],[4,18]);
  octopus.dice.push(2);
  octopus.play('use','roll');
  assert.deepEqual(octopus.runners.map(p=>[p.pos,p.tripped]),[[7,false],[5,true],[5,true]]);
  assert.equal(octopus.play().auto,'roll');
});

test('派对达人按移动后的同格人数加速，绊王者只选择并列领先者',()=>{
  const party=race([27,6],[1,5],[4,7],[23,17]);
  party.dice.push(1);
  party.play('roll');
  assert.deepEqual(party.runners.map(p=>p.pos),[9,6,6,16]);
  const king=race([48],[1,9],[4,9],[23,1]);
  assert.deepEqual(king.play().options.map(o=>o.value),['1','4','pass']);
  king.play('1');
  assert.deepEqual(king.runners.map(p=>p.tripped),[false,true,false,false]);
});

test('可爱输家只奖独自垫底，扫兴退赛和飙车过热均不产生掷骰请求',()=>{
  const loser=race([23,3],[1,5]);
  loser.play();
  assert.equal(loser.runners[0].stars,1);
  const tied=race([23,3],[1,3]);
  tied.play();
  assert.equal(tied.runners[0].stars,0);
  const cancel=race([65,0],[1,5],[4,9]);
  cancel.play();
  assert.equal(cancel.g.stage,'podium');
  assert.equal(cancel.runners[0].stars,3);
  const heat=race([64,6],[1,2]);
  heat.play();
  assert.equal(heat.runners[0].out,true);
  const fast=race([64,0,{stars:3}],[1,2]);
  fast.dice.push(2);
  fast.play('roll');
  assert.equal(fast.runners[0].pos,5);
});

test('大拖鞋或引力侠可替代整次掷骰，换位与中点落地交给赛道结算',()=>{
  const flip=race([12,0],[1,8]);
  flip.play('swap:1');
  assert.deepEqual(flip.runners.map(p=>p.pos),[8,0]);
  assert.equal(flip.runners[0].stars,1);
  const pull=race([83,1],[1,10]);
  pull.play('pull:1');
  assert.deepEqual(pull.runners.map(p=>[p.pos,p.tripped]),[[5,true],[5,true]]);
});

test('幕后军师的预言不进日志，骗子豹锁定后交给上一名活跃选手猜，猜中停留',()=>{
  const prophet=race([25,0],[12,3]);
  assert.equal(prophet.play().secret,true);
  prophet.dice.push(5);
  prophet.play('12','roll');
  assert.equal(prophet.runners[0].prediction,12);
  assert.doesNotMatch(prophet.logs.join(' '),/大拖鞋|12/);
  assert.equal(prophet.play().auto,'roll');
  for (const guess of ['3','4']) {
    const c=race([39],[1],[4],[7,30,{rank:1}]);
    assert.equal(c.play().secret,true);
    assert.equal(c.play('3').runner,4);
    assert.equal(c.logs.length,0);
    c.play(guess);
    assert.equal(c.runners[0].pos,guess==='3'?0:3);
  }
});

test('魔术师与骰子贩子的次数分开，评论家只可强制重掷一次，按最终点数触发',()=>{
  const c=race([24,5],[9,0],[40,1],[19,13]);
  c.dice.push(1,2,3,4,5);
  assert.equal(c.play('roll','again','again','again').runner,40);
  c.play('force');
  assert.equal(c.g.prompt,null);
  assert.deepEqual(c.runners.map(p=>p.pos),[10,6,1,13]);
  assert.deepEqual(c.skills.filter(n=>n===24),[24,24]);
  assert.equal(c.dice.length,0);
});

test('天才少年预言、跟掷、老船长插队和抢跑按实际点数触发',()=>{
  const genius=race([13,0],[55,3],[20,1]);
  genius.dice.push(6,6);
  assert.equal(genius.play('roll','6').runner,55);
  genius.play('match');
  assert.equal(genius.g.next,13);
  assert.deepEqual(genius.runners.map(p=>p.pos),[6,9,3]);
  assert.ok(genius.logs.findIndex(s=>s.includes('主移动'))<genius.logs.findIndex(s=>s.includes('3 → 9')));
  const skipper=race([80],[32],[19],[73,1,{tripped:true}]);
  skipper.dice.push(6);
  skipper.play('roll');
  assert.equal(skipper.g.next,32);
  assert.deepEqual(skipper.runners.map(p=>p.pos),[0,0,1,2]);
});

test('炼金术士、火箭助推和咬痕变身只在有效移动时结算',()=>{
  const alchemist=race([1,1]);
  alchemist.dice.push(2);
  alchemist.play('roll','use');
  assert.equal(alchemist.runners[0].pos,5);
  const rocket=race([28,1]);
  rocket.dice.push(3);
  rocket.play('roll','use');
  assert.equal(rocket.runners[0].pos,7);
  assert.equal(rocket.runners[0].tripped,true);
  const wolf=race([37],[1,1]);
  wolf.dice.push(2);
  wolf.play('roll');
  assert.ok(wolf.runners[0].wolf && wolf.runners[1].out);
});

test('西西弗斯和伊卡洛斯的 6 点另行结算，缝合怪本次即可获得新修正',()=>{
  const sis=race([31,9,{stars:4}]);
  sis.dice.push(6);
  sis.play('roll');
  assert.deepEqual([sis.runners[0].pos,sis.runners[0].stars],[0,3]);
  const fly=race([47,1]);
  fly.dice.push(6);
  fly.play('roll');
  assert.ok(fly.runners[0].out);
  const others=race([47],[20,1],[55,3]);
  others.dice.push(6,6);
  assert.equal(others.play('roll').runner,55);
  others.play('match');
  assert.deepEqual(others.runners.map(p=>p.pos),[0,3,9]);
  const mush=race([54,0]);
  mush.dice.push(2);
  mush.play('roll');
  assert.deepEqual(mush.runners[0].abilities,[54,4]);
  assert.equal(mush.runners[0].pos,5);
});

test('魔法运动员六面分别处理移动、传送、连动与绊倒',()=>{
  for (const [n,a,b,trip,extra] of [
    [1,17,13,false,false],[2,10,10,false,false],[3,13,13,true,false],
    [4,14,13,false,true],[5,10,8,false,false],[6,16,13,true,false]
  ]) {
    const c=race([52,10],[1,n===2?2:13]);
    c.dice.push(n);
    c.play('roll');
    assert.deepEqual(c.runners.map(p=>p.pos),[a,b]);
    assert.equal(c.runners[1].tripped,trip);
    assert.equal(c.g.next===52,extra);
  }
});

test('骰子先生只选重复点，炫技者可提前停下或冒险清零，存钱罐必须释放',()=>{
  const dice=race([53,1]);
  dice.dice.push(3,1,3,4,4,6,1,2,3,4,5,6);
  assert.deepEqual(dice.play('roll').options.map(o=>o.value),['3','4']);
  dice.play('4');
  assert.equal(dice.runners[0].pos,5);
  dice.play('roll');
  assert.equal(dice.runners[0].pos,5);
  for(const [last,expected] of [['stop',5],['push',0]]) {
    const show=race([62]);
    show.dice.push(2,3,3);
    show.play('roll','push',last);
    assert.equal(show.runners[0].pos,expected);
  }
  const bank=race([82],[7]);
  bank.dice.push(3,5);
  bank.play('roll','use');
  assert.equal(bank.runners[0].pos,0);
  bank.play('roll');
  assert.equal(bank.runners[0].pos,9);
  assert.equal(bank.runners[0].savedRoll,undefined);
});

test('笨笨狗垫底翻三倍，破坏者与倒退抵消，野猪和马、前方人数可叠加',()=>{
  const dog=race([38],[1,1]);
  dog.dice.push(3);
  dog.play('roll');
  assert.equal(dog.runners[0].pos,9);
  const reverse=race([38,6],[50,1]);
  reverse.dice.push(3);
  reverse.play('roll');
  assert.equal(reverse.runners[0].pos,9);
  const bonus=race([58,1],[1,2],[4,3],[12,21,{out:true}]);
  bonus.g.hog=58;
  bonus.g.horse.push(1);
  bonus.dice.push(2);
  bonus.play('roll');
  assert.equal(bonus.runners[0].pos,9);
});

test('折纸人、火山、节奏大师、好奇宝宝和赌徒逐次更新状态',()=>{
  const fold=race([74]);
  fold.dice.push(3,3);
  fold.play('roll');
  assert.equal(fold.runners[0].pos,3);
  fold.play('roll');
  assert.equal(fold.runners[0].pos,18);
  const volcano=race([76,7],[1,5],[4,10]);
  volcano.dice.push(1);
  volcano.play('roll');
  assert.deepEqual(volcano.runners.map(p=>p.tripped),[false,true,false]);
  const rhythm=race([77,0,{mainCount:6}]);
  rhythm.dice.push(1);
  rhythm.play('roll');
  assert.equal(rhythm.runners[0].stars,1);
  const child=race([84,2]);
  child.dice.push(1);
  child.play('roll');
  assert.equal(child.runners[0].pos,6);
  const gambler=race([85,0]);
  gambler.dice.push(3,3);
  gambler.play('roll');
  assert.equal(gambler.runners[0].pos,2);
  gambler.play('roll');
  assert.equal(gambler.runners[0].pos,8);
});

test('回合末互换控制权、跃蛙加回合、水管蛇只绊倒射程内的前方选手',()=>{
  const swap=race([69],[1,6]);
  swap.dice.push(5);
  swap.play('roll','1');
  assert.deepEqual(swap.runners.map(p=>[p.seat,p.pos]),[[2,5],[1,6]]);
  const hopper=race([45],[1,6]);
  hopper.dice.push(5);
  hopper.play('roll');
  assert.equal(hopper.g.next,45);
  const hose=race([71],[1,5],[4,6],[23,9]);
  hose.dice.push(5,3);
  hose.play('roll');
  assert.deepEqual(hose.runners.map(p=>p.tripped),[false,false,true,false]);
});

test('抢跑或跟掷触发冲线时，第二人过线立即停止，不再开始下一段动作',()=>{
  const early=race([71,10],[20,29],[7,30,{rank:1}]);
  early.dice.push(6);
  early.play('roll');
  assert.equal(early.g.stage,'podium');
  assert.equal(early.runners[0].pos,10);
  const follow=race([71,29],[55,29]);
  follow.dice.push(2,2);
  follow.play('roll','match');
  assert.equal(follow.g.stage,'podium');
  assert.deepEqual(follow.runners.map(p=>p.rank),[1,2]);
});
