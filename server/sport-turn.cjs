'use strict';

const {randomInt} = require('node:crypto');
const {portalTo} = require('../public/sport-rules.js');
const {twists} = require('../public/sport-twists.js');
const {twistBonus} = require('./sport-twists.cjs');
const {cellsFor} = require('./sport-tracks.cjs');
const {emit} = require('./sport-events.cjs');

const option = (value, label) => ({value:String(value), label});
const pass = option('pass','这次不用');
const faces = [1,2,3,4,5,6].map(n => option(n,n+' 点'));
const square = n => n ? '第 '+n+' 格' : '起点';
const active = p => p && !p.out && !p.rank;
const distance = (a,b) => Math.abs(a.pos-b.pos);
const foremost = runners => runners.filter(p => runners.every(q => p.pos>=q.pos));
const last = runners => runners.filter(p => runners.every(q => p.pos<=q.pos));

// Only plain data survives an interruption. A waiting step stays at the front
// of the queue, so resuming a prompt never rerolls dice or repeats earlier moves.
function turn(g,api,choice) {
  const {live,name,log,skill,move,warp,swap,trip,die} = api;
  const runner = id => g.runners.find(p => p.id===id);
  const r = runner(g.current);
  const other = () => live().filter(p => p!==r);
  const playing = p => g.stage==='race' && active(p);
  const has = (p,id) => playing(p) && api.has(p,id);
  const can = id => has(r,id);
  const t = g.turn ??= {
    from:r.pos, steps:['start',25,23,64,65,15,63,41,79,81,27,6,18,35,48,49,70,'main'],
    follow:[], rerolls:0, critics:[]
  };
  const queue = (...steps) => t.steps.unshift(...steps);
  const end = () => { t.steps=['after',69,71,45,16]; };
  function ask(title,options,auto=options[0].value,who=r,secret=false) {
    if (choice!=null || !playing(who)) return;
    g.prompt={runner:who.id,title,options,auto,...(secret?{secret:true}:{})};
  }
  const targets = list => list.map(p => option(p.id,name(p)+(p===r?'（自己）':'')+' · '+square(p.pos)));
  function select(title,list,optional=false) {
    if (!list.length || choice==='pass') return;
    if (choice!=null) return runner(Number(choice));
    if (!optional && list.length===1) return list[0];
    const options=targets(list);
    if (optional) options.push(pass);
    ask(title,options,optional?'pass':options[0].value);
  }
  function use(title,label,recommend=false) {
    ask(title,[option('use',label),pass],recommend?'use':'pass');
    return choice==='use';
  }
  // Suggestions use the visible track and this runner's own powers. A human
  // always receives every legal choice, even for an obvious finishing move.
  function clearRun(n) {
    const dest=r.pos+n, tile=cellsFor(g)[dest];
    const gate=portalTo(tile);
    return dest<=30 && tile!=='trip' && !(tile<0) && (!gate || gate>dest);
  }
  function extra(p) {
    if (playing(p) && !t.next) t.next=p.id;
  }

  function before(id) {
    if (!can(id)) return;
    const others=other();
    switch(id) {
      case 25:
        if (r.prediction || g.runners.some(p=>p.rank===1)) return;
        if (choice==null) return ask('幕后军师 · 暗选冠军，猜中拿银奖，押中自己拿双奖',targets(live()),String(r.id),r,true);
        r.prediction=Number(choice);
        skill(r,25,'已锁定冠军预言');
        break;
      case 23:
        if (others.length && others.every(p=>p.pos>r.pos)) {
          skill(r,23,'独自垫底，获得 1 枚铜星');
          if (playing(r)) api.stars(r,1);
        }
        break;
      case 64:
        if (others.length && others.every(p=>p.pos<=r.pos-4)) {
          skill(r,64,'领先至少 4 格，跑到冒烟，退赛！');
          if (playing(r)) api.eliminate(r);
        }
        break;
      case 65:
        if (others.length && others.every(p=>p.pos>=r.pos+5)) {
          skill(r,65,'落后所有人至少 5 格，掀桌取消本场！');
          if (playing(r)) api.cancel(r);
        }
        break;
      case 15:
        if (others.length && others.every(p=>p.pos<r.pos)) {
          skill(r,15,'独自领跑，偷个懒，跳过主移动');
          end();
        }
        break;
      case 63: {
        const p=runner(r.partner);
        if (playing(p) && distance(r,p)<=5 && r.pos!==p.pos) {
          skill(r,63,'相距不超过 5 格，瞬移到'+name(p)+'身边');
          if (playing(p)) warp(r,p.pos);
        }
        break;
      }
      case 41: {
        const bottom=others.every(p=>p.pos>=r.pos);
        const p=select('天后 · 与'+(bottom?'领跑者':'末位选手')+'换位',
          (bottom?foremost:last)(others).filter(p=>p.pos!==r.pos));
        if (p) {
          skill(r,41,'与'+name(p)+'换位');
          swap(r,p);
        }
        break;
      }
      case 79: {
        const front=last(others.filter(p=>p.pos>r.pos))[0];
        const back=foremost(others.filter(p=>p.pos<r.pos))[0];
        if (front && back) {
          skill(r,79,'让'+name(front)+'和'+name(back)+'换位，自己前进 1 格');
          swap(front,back);
          move(r,1);
        }
        break;
      }
      case 81: {
        const p=foremost(others)[0];
        if (!p || p.pos<=r.pos) return;
        const d=p.pos-r.pos, a=d>10?2:1, b=d>5?2:1;
        skill(r,81,'前进 '+a+' 格，将'+name(p)+'拉回 '+b+' 格');
        move(r,a);
        move(p,-b);
        break;
      }
      case 27:
        if (others.some(p=>p.pos!==r.pos)) {
          skill(r,27,'派对开场！其他选手各向这里靠近 1 格');
          for (const p of others) if (playing(r) && playing(p)) move(p,Math.sign(r.pos-p.pos));
        }
        break;
      case 6:
        if (use('啦啦队长 · 末位选手各走 2 格，你再走 1 格','给末位加油',
          others.every(p=>p.pos>=r.pos) && clearRun(3))) {
          const group=last(live());
          skill(r,6,'末位选手各前进 2 格，自己再前进 1 格');
          for (const p of group) move(p,2);
          move(r,1);
        }
        break;
      case 18: {
        const p=select('催眠师 · 你在'+square(r.pos)+'，把谁拉过来？',others.filter(p=>p.pos!==r.pos),true);
        if (p) {
          skill(r,18,'把'+name(p)+'拉到自己身边');
          if (playing(r)) warp(p,r.pos);
        }
        break;
      }
      case 35: {
        const cells=[...new Set(others.map(p=>p.pos))].filter(n=>n!==r.pos && others.filter(p=>p.pos===n).length===2);
        if (!cells.length || choice==='pass') return;
        if (choice==null) return ask('电灯泡 · 选个恰好有两人的格子瞬移过去',[...cells.map(n=>option(n,square(n))),pass],'pass');
        skill(r,35,'瞬移到'+square(Number(choice))+'，挤进两人中间');
        warp(r,Number(choice));
        break;
      }
      case 48: {
        const p=select('绊王者 · 想绊倒哪位领跑选手？',foremost(live()).filter(p=>!p.tripped),true);
        if (p) {
          skill(r,48,'绊倒'+name(p));
          trip(p);
        }
        break;
      }
      case 49:
        if (!r.krakenUsed && others.length && use('触手怪 · 拉来并绊倒其他所有选手，每场限一次','现在伸出触手')) {
          r.krakenUsed=true;
          skill(r,49,'伸出触手，拉来并绊倒其他所有选手');
          const pos=r.pos;
          for (const p of others) {
            warp(p,pos);
            trip(p);
          }
        }
        break;
      case 70: {
        const p=last(others.filter(p=>p.pos>r.pos))[0];
        if (p && p.pos>r.pos+1 && use('小尾巴 · 先跟到'+name(p)+'身后，再正常移动','瞬移到'+square(p.pos-1),clearRun(p.pos-r.pos-1))) {
          skill(r,70,'跟到'+name(p)+'身后，瞬移到'+square(p.pos-1));
          warp(r,p.pos-1);
        }
      }
    }
  }

  function main() {
    const others=other();
    if (can(39) && others.length) {
      if (choice==null) return ask('骗子豹 · 暗选步数，上家猜中就不能走',faces,String(randomInt(1,7)),r,true);
      t.hidden=Number(choice);
      t.guesser=others.at(-1).id;
      queue('guess');
    } else if (choice==null) {
      const list=[option('roll',can(53)?'掷 6 颗骰子':'掷骰')];
      const legs=can(22), mole=can(51) && others.every(p=>distance(p,r)>1);
      if (legs) list.push(option('legs','不掷骰 · 基础 5 格'));
      if (mole) list.push(option('mole','不掷骰 · 基础 6 格'));
      if (can(12)) for (const p of others) list.push(option('swap:'+p.id,'与'+name(p)+'换位 · '+square(p.pos)));
      if (can(83)) for (const p of others) list.push(option('pull:'+p.id,'与'+name(p)+'一起摔在'+square(Math.floor((r.pos+p.pos)/2))));
      return ask(name(r)+' · 主移动',list,mole && clearRun(6)?'mole':legs && clearRun(5)?'legs':'roll');
    } else if (choice==='roll') {
      queue('predict','roll');
    } else if (choice==='legs' || choice==='mole') {
      t.base=choice==='legs'?5:6;
      skill(r,t.base===5?22:51,'放弃掷骰，基础移动 '+t.base+' 格');
      queue('move');
    } else {
      const [op,id]=choice.split(':'), p=runner(+id);
      if (op==='swap') {
        skill(r,12,'与'+name(p)+'换位');
        swap(r,p);
      } else {
        const mid=Math.floor((r.pos+p.pos)/2);
        skill(r,83,'与'+name(p)+'在'+square(mid)+'碰头，双双绊倒');
        warp(r,mid);
        warp(p,mid);
        trip(r);
        trip(p);
      }
      end();
    }
    r.mainCount=(r.mainCount||0)+1;
  }

  function roll() {
    if (!can(53)) {
      t.face=die(r);
      if (!playing(r)) return;
      log(name(r)+' 掷出 '+t.face+' 点');
    } else {
      const dice=[];
      while (playing(r) && dice.length<6) dice.push(die(r));
      if (!playing(r)) return;
      skill(r,53,'六颗骰子掷出 '+dice.join('、')+' 点');
      const pairs=[...new Set(dice.filter((n,i)=>dice.indexOf(n)!==i))].sort();
      if (!playing(r)) return;
      if (!pairs.length) {
        log(name(r)+' 六颗骰子没一对，留在原地');
        return end();
      }
      if (pairs.length>1) {
        t.pairs=pairs;
        return queue('pairs');
      }
      t.face=pairs[0];
    }
    queue('reroll');
  }

  function reroll() {
    const dealers=live().filter(p=>has(p,9));
    const free=can(24)?2:0, limit=free+Number(dealers.length>0);
    if (choice==='again' || choice==='force') {
      if (choice==='force') {
        const critic=runner(t.critic);
        skill(critic,40,'不认这 '+t.face+' 点，要求'+name(r)+'重掷');
      } else {
        if (t.rerolls<free) skill(r,24,'放弃 '+t.face+' 点，免费重掷');
        else if (has(r,9)) skill(r,9,'放弃 '+t.face+' 点，再掷一次');
        t.rerolls++;
      }
      for (const p of dealers) if (playing(p) && p!==r) {
        skill(p,9,name(r)+'重掷，自己前进 1 格');
        move(p,1);
      }
      return queue('roll');
    }
    if (choice==null && t.rerolls<limit) {
      const danger=t.face===6 && (can(47)||can(31));
      const low=t.face<=2 && r.pos+t.face<30 && t.face!==t.guess && !can(1) && !can(52);
      return ask(name(r)+'掷出 '+t.face+' 点，还能重掷 '+(limit-t.rerolls)+' 次',
        [option('keep','保留 '+t.face+' 点'),option('again','重新掷骰')],danger||low?'again':'keep');
    }
    const critic=other().find(p=>p.pos<r.pos && has(p,40) && !t.critics.includes(p.id));
    if (critic) {
      t.critics.push(critic.id);
      t.critic=critic.id;
      // A decision to keep a die is independent of the next player's veto.
      choice=null;
      const veto=t.face>=5 && critic.seat!==r.seat;
      return ask('评论家 · '+name(r)+'掷出 '+t.face+' 点，接受吗？',[option('force','让对方重掷'),option('pass','接受 '+t.face+' 点')],veto?'force':'pass',critic);
    }
    queue('effective',1,28,62,82,52,'react','move');
  }

  function effective() {
    if (t.face===6 && can(80)) {
      t.face=1;
      skill(r,80,'将 6 点视作 1 点');
    }
    const n=t.base=t.face;
    if (t.guess===n && can(13)) {
      skill(r,13,'猜中 '+n+' 点，这回合结束后再行动一次');
      extra(r);
    }
    if (n===6 && can(47)) {
      skill(r,47,'掷出 6 点，翅膀融化，退赛！');
      if (playing(r)) api.eliminate(r);
      return;
    }
    if (n===6 && can(31)) {
      t.skip=true;
      skill(r,31,'掷出 6 点，滚回起点，有铜星就扣 1 枚');
      if (playing(r)) api.stars(r,-1);
      warp(r,0);
    }
    if (n<=2 && can(54)) {
      skill(r,54,'掷出 '+n+' 点，抽取一项新能力');
      if (playing(r)) api.draw(r);
    }
    if (n<=2 && can(37) && !r.wolf) {
      r.wolf=true;
      skill(r,37,'变身狼人！以后超车就能淘汰对手');
    }
    if (n<=2 && can(76)) {
      const nearby=other().filter(p=>distance(r,p)<=2);
      skill(r,76,'掷出 '+n+' 点，震倒 2 格内的其他选手');
      for (const p of nearby) trip(p);
    }
    if (can(77) && (r.mainCount-1)%6+1===n) {
      skill(r,77,'踩准节奏，获得 1 枚铜星');
      if (playing(r)) api.stars(r,1);
    }
    if (can(85)) {
      t.base=r.lastRoll===n?6:n+(n>=4?1:-1);
      r.lastRoll=n;
      skill(r,85,'掷出 '+n+' 点，基础步数变为 '+t.base+' 格');
    }
  }

  function afterRoll(id) {
    if (t.skip || !can(id)) return;
    const n=t.face;
    if (id===1 && n<=2 && use('炼金术士 · 掷出 '+n+' 点，要改成 4 格吗？','改成 4 格',clearRun(4))) {
      t.base=4;
      skill(r,1,'把 '+n+' 点炼成 4 格！');
    } else if (id===28 && use('火箭科学家 · 基础 '+t.base+' 格。步数翻倍，走完会绊倒','点火加速',r.pos+t.base*2===30)) {
      t.boost=true;
      skill(r,28,'点火！步数翻倍，走完会绊倒');
    } else if (id===62 && (t.last??n)<6) {
      const lastDie=t.last??n;
      if (choice==null) return ask('炫技者 · 再掷要超过 '+lastDie+' 点才能累加，否则归零',
        [option('stop','收手，走 '+t.base+' 格'),option('push','再掷一次')]);
      if (choice==='push') {
        const next=die(r);
        if (!playing(r)) return;
        t.last=next;
        t.skip=next<=lastDie;
        if (!t.skip) t.base+=next;
        skill(r,62,'又掷出 '+next+' 点，'+(t.skip?'没超过 '+lastDie+' 点，步数归零':'累计 '+t.base+' 格'));
        if (!t.skip) queue(62);
      }
    } else if (id===82 && !r.savedRoll && use('存钱罐 · 这次不走，下次主移动加 '+n+' 格','存下 '+n+' 点')) {
      r.savedRoll=n;
      t.skip=true;
      skill(r,82,'存下 '+n+' 点，这次不走，下次一起用');
    } else if (id===52) {
      if (n===2 || n===3 || n===5) {
        const list=n===2?last(live()):n===3?other():foremost(live());
        const p=select(['','','魔法运动员 · 把哪位末位选手拉到身边？','魔法运动员 · 瞬移到谁身边，绊倒对方？','','魔法运动员 · 让哪位领跑选手后退 5 格？'][n],list);
        if (!p) return;
        t.magic=p.id;
      } else if (n===1) t.base=7;
      else if (n===4) extra(r);
      else if (n===6) t.tripPassed=true;
      const target=t.magic ? name(runner(t.magic)) : '';
      skill(r,52,['','1 点变 7 格！','把'+target+'拉到身边','瞬移到'+target+'身边并绊倒对方',
        '基础 4 格，再行动一次','让'+target+'后退 5 格','基础 6 格，绊倒沿途超越的选手'][n]);
    }
  }

  function react(p) {
    if (!playing(p) || p===r) return;
    const n=t.face;
    if (n===1 && has(p,32) && !t.next) {
      skill(p,32,name(r)+'掷出 1 点，自己插队到下一回合');
      extra(p);
    }
    if (has(p,55)) {
      if (choice==null) return ask('复仇女神 · '+name(r)+'掷出 '+n+' 点，你也掷中就走 '+n+' 格',[option('match','跟着掷一次'),pass],'match',p);
      if (choice==='match') {
        const result=die(p);
        if (!playing(p)) return;
        skill(p,55,'跟掷 '+result+' 点，'+(result===n?'点数相同，稍后前进 '+n+' 格':'点数不同，留在原地'));
        if (result===n) t.follow.push(p.id);
      }
    }
    if (n===1 && has(p,19)) {
      t.skip=true;
      skill(p,19,'拦下'+name(r)+'，自己前进 1 格');
      move(p,1);
    }
    if (n===6 && has(p,20)) {
      skill(p,20,name(r)+'掷出 6 点，自己抢跑 2 格');
      move(p,2);
    }
    if (p.tripped && has(p,73)) {
      skill(p,73,'趁'+name(r)+'掷骰，趴着偷爬 1 格');
      move(p,1);
    }
  }

  function modifiedMove() {
    let steps=t.base, reverse=false;
    if (r.savedRoll && can(82)) {
      steps+=r.savedRoll;
      skill(r,82,'取出存下的 '+r.savedRoll+' 点，基础步数合计 '+steps+' 格');
      delete r.savedRoll;
    }
    if (t.slide) steps*=2;
    if (can(38)) {
      if (other().every(p=>p.pos>=r.pos)) {
        steps*=3;
        skill(r,38,'跑在末位，步数变成 3 倍');
      } else {
        reverse=true;
        skill(r,38,'没垫底，掉头往回跑');
      }
    }
    function adjust(p,id,n) {
      if (!n || !playing(p)) return;
      steps+=n;
      skill(p,id,(p===r?'本次':name(r)+'的')+'主移动 '+(n>0?'+':'')+n+' 格');
    }
    const participants=live();
    for (const p of participants) {
      if (!playing(r)) return;
      if (p===r) {
        if (can(4)) adjust(r,4,r.pos<15?3:-1);
        if (can(15)) adjust(r,15,2);
        if (can(27)) adjust(r,27,other().filter(q=>q.pos===r.pos).length);
        if (can(43)) adjust(r,43,-1);
        if (r.id===g.hog) adjust(r,44,2);
        if (can(47)) adjust(r,47,3);
        if (can(58)) adjust(r,58,other().filter(q=>q.pos>r.pos).length);
        if (can(64)) adjust(r,64,api.score(r));
        if (g.horse.includes(r.seat)) adjust(r,86,2);
      } else {
        if (has(p,14)) adjust(p,14,-1);
        if (has(p,57) && p.pos<r.pos) adjust(p,57,-1);
        if (p===participants.at(-1) && has(p,66)) adjust(p,66,2);
        if (t.face===3 && has(p,50)) {
          reverse=!reverse;
          skill(p,50,'让'+name(r)+'掉头，反向移动');
        }
      }
      if (has(p,7) && p.pos===r.pos) adjust(p,7,1);
    }
    if (!playing(r)) return;
    if (g.twist) {
      const {key}=g.twist, bonus=twistBonus(key,r,other(),t.face);
      if (bonus) {
        steps+=bonus;
        const text=twists[key].name+' · 主移动 '+(bonus>0?'+':'')+bonus+' 格';
        log(name(r)+' · '+text);
        emit(g,'bonus',r,{amount:bonus});
      }
    }
    steps=Math.max(0,steps)*(reverse?-1:1)*(t.boost?2:1);
    if (steps) move(r,steps,{main:true,tripPassed:!!t.tripPassed});
    else log(name(r)+' 本次留在原地');
    if (playing(r) && t.boost) trip(r);
  }

  function travel() {
    if (t.skip) return;
    if (t.magic) {
      const p=runner(t.magic);
      if (!playing(p)) return;
      if (t.face===2) warp(p,r.pos);
      if (t.face===3) {
        warp(r,p.pos);
        trip(p);
      }
      if (t.face===5) move(p,-5);
    } else modifiedMove();
    if (can(74) && r.mainCount===2 && r.pos<29) {
      const dest=r.pos+Math.floor((30-r.pos)/2);
      skill(r,74,'把剩下的路对折，瞬移到'+square(dest));
      warp(r,dest);
    }
    if (can(84) && !g.twist) {
      const n=[1,2].find(n=>cellsFor(g)[r.pos+n]);
      if (n) {
        skill(r,84,'前方有特殊格，再走 '+n+' 格看看');
        move(r,n);
      }
    }
  }

  function after(id) {
    if (id===16) {
      if (Math.abs(r.pos-t.from)<=1) for (const p of other()) if (playing(p) && has(p,16)) {
        skill(p,16,name(r)+'这回合净移动不超过 1 格，自己前进 2 格');
        move(p,2);
      }
    } else if (can(id)) {
      if (id===69) {
        const p=select('狸猫换太子 · 换人不换位，接下来你想控制谁？',other().filter(p=>p.seat!==r.seat && distance(p,r)<=1),true);
        if (p) {
          skill(r,69,'与'+name(p)+'交换队伍，位置不变');
          if (playing(p) && playing(r)) {
            [p.seat,r.seat]=[r.seat,p.seat];
            emit(g,'control',r,{other:p.id});
          }
        }
      } else if (id===71) {
        const n=die(r);
        if (!playing(r)) return;
        const group=other().filter(p=>p.pos>r.pos && p.pos-r.pos<=n);
        skill(r,71,'向前喷水 '+n+' 格，'+(group.length?'绊倒范围内的选手':'喷了个空！'));
        for (const p of group) trip(p);
      } else if (id===45 && other().some(p=>p.pos===r.pos+1)) {
        skill(r,45,'紧跟前方选手，再行动一次');
        extra(r);
      }
    }
  }

  function step(action) {
    if (typeof action==='number') {
      if ([16,45,69,71].includes(action)) return after(action);
      if ([1,28,52,62,82].includes(action)) return afterRoll(action);
      return before(action);
    }
    if (Array.isArray(action)) return react(runner(action[1]));
    switch (action) {
      case 'start':
        if (r.tripped && !can(60)) {
          r.tripped=false;
          emit(g,'stand',r,{pos:r.pos,skipped:true});
          log(name(r)+' 起身，跳过本次主移动');
          // Standing up is the entire turn. Other runners can still react.
          t.steps=[16];
        } else if (r.tripped) {
          t.slide=true;
          skill(r,60,'趴着也能滑！步数翻倍，滑完起身');
        }
        return;
      case 'main': return main();
      case 'guess': {
        const p=runner(t.guesser);
        if (choice==null) return ask('上家猜点 · '+name(r)+'暗选了几点？猜中就能拦住对方',faces,String(randomInt(1,7)),p,true);
        t.skip=Number(choice)===t.hidden;
        t.base=t.hidden;
        skill(r,39,'暗选 '+t.hidden+' 点，'+name(p)+'猜 '+choice+' 点，'+(t.skip?'猜中，原地不动':'猜错，按暗选点数移动'));
        return queue('move');
      }
      case 'predict':
        if (can(13)) {
          if (choice==null) return ask('天才少年 · 猜这次的点数，猜中再行动一次',faces,String(randomInt(1,7)));
          t.guess=Number(choice);
          log(name(r)+' 预言 '+t.guess+' 点');
        }
        return;
      case 'roll': return roll();
      case 'pairs':
        if (choice==null) return ask('骰子先生 · 选一个重复出现的点数来移动',t.pairs.map(n=>faces[n-1]),String(t.pairs.at(-1)));
        t.face=Number(choice);
        return queue('reroll');
      case 'reroll': return reroll();
      case 'effective': return effective();
      case 'react': {
        if (t.face===1 && can(32) && !t.next) {
          skill(r,32,'掷出 1 点，下回合又轮到自己！');
          extra(r);
        }
        return queue(...other().map(p=>['react',p.id]));
      }
      case 'move':
        if (playing(r)) travel();
        return end();
      case 'after':
        if (t.slide) {
          r.tripped=false;
          emit(g,'stand',r,{pos:r.pos});
        }
        for (const id of t.follow) move(runner(id),t.face);
        t.follow=[];
        return;
      default: throw new Error('未知的比赛步骤');
    }
  }

  while (g.stage==='race' && t.steps.length) {
    const action=t.steps.shift();
    // Losing the active runner to a six, for example, cancels that move but
    // does not cancel other runners' reactions to the die already on the table.
    if (!active(r) && !Array.isArray(action) && !['react','move','after',16].includes(action)) continue;
    step(action);
    if (g.stage!=='race') return;
    if (g.prompt) {
      queue(action);
      return;
    }
    choice=null;
  }
  if (g.stage==='race') api.endTurn(t.next);
}

module.exports={turn};
