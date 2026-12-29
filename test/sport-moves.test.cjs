'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {motion} = require('../server/sport-moves.cjs');

function race(...entries) {
  const runners = entries.map(([id, pos, extra], i) => ({
    id, pos, seat:i + 1, out:false, tripped:false, rank:0, stars:0, ...extra
  }));
  const g = {runners, rows:[...new Set(runners.map(r => r.seat))], current:runners[0].id,
    track:'mild', stage:'race'};
  const dice = [], skills = [], logs = [];
  const live = () => {
    const i = runners.findIndex(r => r.id === g.current);
    return runners.slice(i).concat(runners.slice(0,i)).filter(p => !p.out && !p.rank);
  };
  const api = {
    live, has:(r,id) => (r.powers || [r.id]).includes(id), name:r => '#' + r.id,
    skill:(r,id,msg) => { skills.push(id); logs.push(msg); },
    log:msg => logs.push(msg),
    die:() => { assert.ok(dice.length, '意外的掷骰'); return dice.shift(); },
    stars:(r,n) => { r.stars += n; },
    transfer:(r,p) => {
      if (!r.stars) return false;
      r.stars--;
      p.stars++;
      return true;
    },
    eliminate:r => { r.out = true; },
    finish:r => {
      r.rank = 1 + runners.filter(p => p.rank).length;
      if (r.rank === 2) g.stage = 'podium';
    }
  };
  return {g, runners, dice, skills, logs, ...motion(g, api)};
}

test('赛道按落点连锁，箭头只结算实际停下的格子，倒退最低至起点', () => {
  const {g, runners:[a], move, warp} = race([1,0]);
  move(a,4,{main:true});
  assert.equal(a.pos,6);
  move(a,6);
  assert.equal(a.pos,11);
  assert.equal(a.stars,0);
  warp(a,16);
  warp(a,16);
  move(a,0);
  assert.equal(a.stars,1);
  warp(a,24);
  assert.equal(a.tripped,true);
  move(a,-99);
  assert.equal(a.pos,0);
  g.track = 'wild';
  move(a,2);
  assert.equal(a.pos,5);
  assert.equal(a.stars,2);
  move(a,2);
  assert.equal(a.pos,5);
  assert.equal(a.stars,3);
  warp(a,13);
  assert.equal(a.pos,15);
  assert.equal(a.stars,5);
});

test('旋风与最领先的可行动对手交换，双方结算新落点，不会原地循环', () => {
  const {g,runners:[a,b,c],move,warp} = race([1,10],[4,15],[7,9],[9,30,{rank:1}],[12,28,{out:true}]);
  g.track = 'wild';
  move(a,1);
  assert.deepEqual([a.pos,b.pos,a.stars],[15,11,2]);
  // Both swap tiles can trigger, each only once in a chain.
  warp(a,23);
  assert.deepEqual([a.pos,b.pos],[23,11]);
  b.out = true;
  warp(a,22);
  warp(a,23);
  assert.equal(a.pos,9);
  assert.equal(a.tripped,true);
  assert.equal(b.pos,11);
  assert.equal(c.pos,23);
});

test('瞬移和换位不触发经过，仍处理落点，起点和原地不触发同格或搭车', () => {
  const {runners:[a,b,c,d],swap,warp,move} = race([1,0],[2,0],[3,3],[34,0]);
  move(a,8);
  assert.equal(a.tripped,true);
  assert.equal(d.pos,0);
  swap(a,b);
  assert.equal(a.pos,0);
  assert.equal(b.stars,1);
  assert.equal(b.tripped,false);
  warp(d,8);
  assert.equal(d.tripped,true);
  warp(c,0);
  assert.equal(c.tripped,false);
  d.tripped = false;
  swap(d,b);
  warp(d,8);
  assert.equal(d.tripped,false);
});

test('规则怪拒绝超出终点的整步，恰好冲线或裁判自己冲线有效', () => {
  const {runners:[a,b,c],g,move,trip} = race([1,26],[33,29],[3,27],[12,28]);
  move(a,5);
  assert.deepEqual([a.pos,a.tripped],[26,false]);
  move(a,4);
  assert.deepEqual([a.rank,a.tripped],[1,true]);
  move(b,3);
  assert.equal(b.rank,2);
  assert.equal(g.stage,'podium');
  move(c,-2);
  trip(c);
  assert.equal(c.pos,27);
  assert.equal(c.tripped,false);
});

test('跳跳蛙只数空格，同格多人只跳一次，裁判按跳过后的真实距离判定', () => {
  const {runners:[frog,judge],move} = race([21,0],[33,2],[1,2],[3,1],[5,28],[7,29]);
  move(frog,1);
  assert.deepEqual([frog.pos,frog.tripped],[3,true]);
  move(frog,-1);
  assert.equal(frog.pos,0);
  frog.pos = 27;
  move(frog,2);
  assert.equal(frog.pos,27);
  move(frog,1);
  assert.equal(frog.rank,1);
  assert.equal(judge.rank,0);
});

test('经过与抵达分开，超车加星单次封顶，企鹅只因向前超过而绊倒', () => {
  const {runners:[a,b,c],move,skills} = race([67,0],[3,1],[60,2],[1,3]);
  move(a,1);
  assert.equal(a.tripped,false);
  move(a,-1);
  move(a,5);
  assert.equal(a.stars,1);
  assert.equal(a.tripped,true);
  assert.equal(c.tripped,true);
  assert.deepEqual(skills,[67,3,60]);
  a.tripped = c.tripped = false;
  move(a,-5);
  assert.equal(c.tripped,false);
  assert.equal(a.tripped,true);
  assert.equal(b.tripped,false);
  assert.equal(a.stars,1);
});

test('经过踢退、狼人变身和魔法运动员绊人只命中途中仍在赛场的选手', () => {
  const {runners:[a,b,c,d],move} = race([5,0],[1,2],[7,3],[9,1,{out:true}]);
  move(a,3,{tripPassed:true});
  assert.deepEqual([b.pos,b.tripped,c.pos,c.tripped,d.tripped],[0,true,3,false,false]);
  const wolves = race([37,0],[1,1],[4,3],[7,5]);
  const [wolf,one,two,three] = wolves.runners;
  wolves.move(wolf,2);
  assert.equal(one.out,false);
  wolf.wolf = true;
  wolves.move(wolf,3);
  assert.equal(two.out,true);
  assert.equal(three.out,false);
});

test('碰瓷按掷骰分界绊倒一方，火山群绊只在新绊倒时传递', () => {
  for (const roll of [4,5]) {
    const {runners:[a,p],dice,move} = race([1,1],[78,2]);
    dice.push(roll);
    move(a,2);
    assert.equal(a.tripped,roll === 4);
    assert.equal(p.tripped,roll === 5);
  }
  const {runners,skills,trip} = race([76,2],[72,4,{powers:[76]}],[3,6],[1,7],[5,3,{out:true}]);
  trip(runners[0]);
  trip(runners[0]);
  assert.deepEqual(runners.map(p => p.tripped),[true,true,true,false,false]);
  assert.deepEqual(skills,[76,76]);
});

test('巨型宝宝优先阻止同格，挤退的香蕉绊倒宝宝，被挤者仍获得落点星', () => {
  const {runners:[giant,banana,a],warp,move} = race([17,3],[3,9],[1,9]);
  warp(giant,9);
  assert.equal(giant.tripped,true);
  assert.deepEqual([banana.pos,banana.stars,a.pos,a.stars],[8,1,8,1]);
  move(a,1);
  assert.deepEqual([a.pos,a.stars],[8,2]);
});

test('决斗平局归决斗家，按当前回合开始的顺时针顺序先处理技能再处理格子', () => {
  const {g,runners:[a,b],skills,dice,move} = race([2,7],[10,8]);
  dice.push(3,3);
  move(a,1);
  assert.deepEqual(skills,[2,10]);
  assert.deepEqual([b.tripped,b.pos,a.stars],[true,10,1]);
  g.current = b.id;
  dice.push(2,5);
  move(b,-2);
  assert.equal(a.pos,10);
  assert.equal(b.stars,1);
});

test('大嘴怪主动停在唯一对手处才淘汰，浪漫主义者只响应恰好两人相遇', () => {
  const {runners:[a,b,c,d],warp} = race([26,0],[4,3],[6,3],[29,5]);
  warp(a,3);
  assert.deepEqual([b.out,c.out,d.pos],[false,false,5]);
  warp(b,6);
  warp(a,6);
  assert.equal(b.out,true);
  assert.equal(d.pos,7);
  warp(c,6);
  assert.equal(c.out,false);
  assert.equal(d.pos,9);
});

test('野猪可多次易主，旅馆只收来客的分，双人同队免收，无分则绊倒', () => {
  const {g,runners:[a,b,c,d],warp} = race([44,1],[46,2],[1,3,{stars:1}],[7,6]);
  g.hog = a.id;
  warp(b,1);
  assert.equal(g.hog,b.id);
  warp(c,1);
  assert.equal(g.hog,c.id);
  assert.deepEqual([c.stars,b.stars,c.tripped],[0,1,false]);
  warp(d,1);
  assert.equal(d.tripped,true);
  const same = race([46,5,{seat:1}],[1,0,{seat:1}],[7,0,{seat:2}]);
  same.move(same.runners[1],5);
  assert.equal(same.runners[1].tripped,false);
});

test('吸盘鱼仅随向前移动搭车，同格星分别获得，冲线按先后顺序结算', () => {
  const {runners:[a,b],move,g} = race([1,3],[34,3]);
  move(a,5);
  assert.deepEqual([a.pos,b.pos,a.stars,b.stars],[8,8,1,1]);
  move(a,-1);
  assert.equal(b.pos,8);
  a.pos = 8;
  move(a,22);
  assert.deepEqual([a.rank,b.rank,g.stage],[1,2,'podium']);
});

test('多米诺每次碰撞推动一次，移动和落点都能触发，倒退经过不触发', () => {
  const {runners:[a,b,d],move,skills} = race([1,0],[7,1],[75,17]);
  move(a,3);
  assert.deepEqual([b.pos,d.pos],[2,18]);
  move(a,-3);
  assert.deepEqual([b.pos,d.pos],[2,18]);
  move(a,2);
  assert.deepEqual([b.pos,d.pos],[3,19]);
  assert.deepEqual(skills,[75,75]);
});

test('多米诺推到原移动的落点时，不能与尚未抵达的选手发生二次碰撞', () => {
  const {runners:[a,b,d],move,skills} = race([1,0],[7,2],[75,17]);
  move(a,3);
  assert.deepEqual([a.pos,b.pos,d.pos],[3,3,18]);
  assert.deepEqual(skills,[75]);
});

test('多米诺连续撞向人群时每人只被推一次，不靠强制截断来解除循环', () => {
  const {g,runners,move,skills,logs} = race([46,1],[76,7],[60,13],[78,8],[33,9],[75,3]);
  g.track = 'wild';
  move(runners[0],7);
  assert.deepEqual(runners.map(r => r.pos),[8,8,13,9,10,9]);
  assert.equal(skills.filter(id => id === 75).length,5);
  assert.ok(!logs.some(line => line.includes('连锁过长')));
});

test('经过时的火山群绊以经过的位置生效，随后继续走余下步数', () => {
  const {runners:[a,b,c],move} = race([76,0],[3,1],[1,6]);
  move(a,6);
  assert.deepEqual([a.pos,a.tripped,b.tripped,c.tripped],[6,true,true,false]);
});
