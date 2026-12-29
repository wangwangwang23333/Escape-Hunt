'use strict';

const {randomInt} = require('node:crypto');
const {tracks} = require('../public/sport-rules.js');

const option = (value, label) => ({value:String(value), label});
const pass = option('pass','跳过');
const faces = [1,2,3,4,5,6].map(n => option(n,n+' 点'));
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
  const targets = list => list.map(p => option(p.id,name(p)+' · '+p.pos+' 格'));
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
    const dest=r.pos+n, tile=tracks[g.track][dest];
    return dest<=30 && tile!=='trip' && !(tile<0);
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
        if (choice==null) return ask('幕后军师 · 秘密预言冠军',targets(live()),String(r.id),r,true);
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
          skill(r,64,'领先至少 4 格，过热退赛');
          if (playing(r)) api.eliminate(r);
        }
        break;
      case 65:
        if (others.length && others.every(p=>p.pos>=r.pos+5)) {
          skill(r,65,'落后全场至少 5 格');
          if (playing(r)) api.cancel(r);
        }
        break;
      case 15:
        if (others.length && others.every(p=>p.pos<r.pos)) {
          skill(r,15,'独自领先，跳过主移动');
          end();
        }
        break;
      case 63: {
        const p=runner(r.partner);
        if (playing(p) && distance(r,p)<=5 && r.pos!==p.pos) {
          skill(r,63,'追上'+name(p));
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
          skill(r,79,'交换前后最近的选手，自己前进 1 格');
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
          skill(r,27,'其他选手向自己靠近 1 格');
          for (const p of others) if (playing(r) && playing(p)) move(p,Math.sign(r.pos-p.pos));
        }
        break;
      case 6:
        if (use('啦啦队长 · 所有末位前进 2 格，自己再前进 1 格','加油',
          others.every(p=>p.pos>=r.pos) && clearRun(3))) {
          const group=last(live());
          skill(r,6,'为末位选手加油');
          for (const p of group) move(p,2);
          move(r,1);
        }
        break;
      case 18: {
        const p=select('催眠师 · 把谁拉到自己身边？',others.filter(p=>p.pos!==r.pos),true);
        if (p) {
          skill(r,18,'拉来'+name(p));
          if (playing(r)) warp(p,r.pos);
        }
        break;
      }
      case 35: {
        const cells=[...new Set(others.map(p=>p.pos))].filter(n=>n!==r.pos && others.filter(p=>p.pos===n).length===2);
        if (!cells.length || choice==='pass') return;
        if (choice==null) return ask('电灯泡 · 瞬移到两人同格处',[...cells.map(n=>option(n,'第 '+n+' 格')),pass],'pass');
        skill(r,35,'瞬移到第 '+choice+' 格');
        warp(r,Number(choice));
        break;
      }
      case 48: {
        const p=select('绊王者 · 绊倒一位领跑者',foremost(live()).filter(p=>!p.tripped),true);
        if (p) {
          skill(r,48,'绊倒'+name(p));
          trip(p);
        }
        break;
      }
      case 49:
        if (!r.krakenUsed && others.length && use('触手怪 · 拉来并绊倒其他所有选手，每场一次','伸出触手')) {
          r.krakenUsed=true;
          skill(r,49,'拉来并绊倒全场');
          const pos=r.pos;
          for (const p of others) {
            warp(p,pos);
            trip(p);
          }
        }
        break;
      case 70: {
        const p=last(others.filter(p=>p.pos>r.pos))[0];
        if (p && p.pos>r.pos+1 && use('小尾巴 · 追到'+name(p)+'身后，再正常移动','跟上',clearRun(p.pos-r.pos-1))) {
          skill(r,70,'跟到'+name(p)+'身后');
          warp(r,p.pos-1);
        }
      }
    }
  }

  function main() {
    const others=other();
    if (can(39) && others.length) {
      if (choice==null) return ask('骗子豹 · 秘密设置步数',faces,String(randomInt(1,7)),r,true);
      t.hidden=Number(choice);
      t.guesser=others.at(-1).id;
      queue('guess');
    } else if (choice==null) {
      const list=[option('roll',can(53)?'掷 6 颗骰子':'掷骰')];
      const legs=can(22), mole=can(51) && others.every(p=>distance(p,r)>1);
      if (legs) list.push(option('legs','不掷骰 · 基础 5 格'));
      if (mole) list.push(option('mole','不掷骰 · 基础 6 格'));
      if (can(12)) for (const p of others) list.push(option('swap:'+p.id,'与'+name(p)+'换位 · '+p.pos+' 格'));
      if (can(83)) for (const p of others) list.push(option('pull:'+p.id,'与'+name(p)+'相向靠拢并绊倒'));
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
        skill(r,83,'与'+name(p)+'在第 '+mid+' 格相遇并绊倒');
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
      skill(r,53,'掷出 '+dice.join('、'));
      const pairs=[...new Set(dice.filter((n,i)=>dice.indexOf(n)!==i))].sort();
      if (!playing(r)) return;
      if (!pairs.length) {
        log('六个点数各不相同，留在原地');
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
        skill(critic,40,'要求'+name(r)+'重掷');
      } else {
        if (t.rerolls<free) skill(r,24,'使用免费重掷');
        else if (has(r,9)) skill(r,9,'再次掷骰');
        t.rerolls++;
      }
      for (const p of dealers) if (playing(p) && p!==r) {
        skill(p,9,'有人重掷，前进 1 格');
        move(p,1);
      }
      return queue('roll');
    }
    if (choice==null && t.rerolls<limit) {
      const danger=t.face===6 && (can(47)||can(31));
      const low=t.face<=2 && r.pos+t.face<30 && t.face!==t.guess && !can(1) && !can(52);
      return ask('掷出 '+t.face+' 点 · 还可重掷 '+(limit-t.rerolls)+' 次',
        [option('keep','保留 '+t.face+' 点'),option('again','重掷')],danger||low?'again':'keep');
    }
    const critic=other().find(p=>p.pos<r.pos && has(p,40) && !t.critics.includes(p.id));
    if (critic) {
      t.critics.push(critic.id);
      t.critic=critic.id;
      // A decision to keep a die is independent of the next player's veto.
      choice=null;
      const veto=t.face>=5 && critic.seat!==r.seat;
      return ask('评论家 · '+name(r)+'掷出 '+t.face+' 点',[option('force','要求重掷'),pass],veto?'force':'pass',critic);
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
      skill(r,13,'预言命中，获得额外回合');
      extra(r);
    }
    if (n===6 && can(47)) {
      skill(r,47,'掷出 6 点，熔翼退赛');
      if (playing(r)) api.eliminate(r);
      return;
    }
    if (n===6 && can(31)) {
      t.skip=true;
      skill(r,31,'滚回起点，失去 1 枚铜星');
      if (playing(r)) api.stars(r,-1);
      warp(r,0);
    }
    if (n<=2 && can(54)) {
      skill(r,54,'抽取新能力');
      if (playing(r)) api.draw(r);
    }
    if (n<=2 && can(37) && !r.wolf) {
      r.wolf=true;
      skill(r,37,'变身狼人');
    }
    if (n<=2 && can(76)) {
      const nearby=other().filter(p=>distance(r,p)<=2);
      skill(r,76,'震倒周围 2 格的选手');
      for (const p of nearby) trip(p);
    }
    if (can(77) && (r.mainCount-1)%6+1===n) {
      skill(r,77,'踩准节奏，获得 1 枚铜星');
      if (playing(r)) api.stars(r,1);
    }
    if (can(85)) {
      t.base=r.lastRoll===n?6:n+(n>=4?1:-1);
      r.lastRoll=n;
      skill(r,85,'本次走 '+t.base+' 格');
    }
  }

  function afterRoll(id) {
    if (t.skip || !can(id)) return;
    const n=t.face;
    if (id===1 && n<=2 && use('炼金术士 · 掷出 '+n+' 点','改为 4 格',clearRun(4))) {
      t.base=4;
      skill(r,1,'改为前进 4 格');
    } else if (id===28 && use('火箭科学家 · 掷出 '+n+' 点','步数翻倍，移动后绊倒',r.pos+t.base*2===30)) {
      t.boost=true;
      skill(r,28,'引爆助推');
    } else if (id===62 && (t.last??n)<6) {
      const lastDie=t.last??n;
      if (choice==null) return ask('炫技者 · 大于 '+lastDie+' 点可累加，否则归零',
        [option('stop','走 '+t.base+' 格'),option('push','再掷一次')]);
      if (choice==='push') {
        const next=die(r);
        if (!playing(r)) return;
        t.last=next;
        t.skip=next<=lastDie;
        if (!t.skip) t.base+=next;
        skill(r,62,'加掷 '+next+' 点，'+(t.skip?'本次归零':'累计 '+t.base+' 格'));
        if (!t.skip) queue(62);
      }
    } else if (id===82 && !r.savedRoll && use('存钱罐 · 本次掷出 '+n+' 点','存到下次，本次不走')) {
      r.savedRoll=n;
      t.skip=true;
      skill(r,82,'存入 '+n+' 点');
    } else if (id===52) {
      if (n===2 || n===3 || n===5) {
        const list=n===2?last(live()):n===3?other():foremost(live());
        const p=select(['','','魔法运动员 · 拉来末位','魔法运动员 · 传送到对方并绊倒他','','魔法运动员 · 领跑者后退 5 格'][n],list);
        if (!p) return;
        t.magic=p.id;
      } else if (n===1) t.base=7;
      else if (n===4) extra(r);
      else if (n===6) t.tripPassed=true;
      skill(r,52,['','前进 7 格','拉来末位','传送并绊倒对手','前进 4 格并再行动','领跑者后退 5 格','绊倒超过的选手'][n]);
    }
  }

  function react(p) {
    if (!playing(p) || p===r) return;
    const n=t.face;
    if (n===1 && has(p,32) && !t.next) {
      skill(p,32,'下一回合插队');
      extra(p);
    }
    if (has(p,55)) {
      if (choice==null) return ask('复仇女神 · '+name(r)+'掷出 '+n+' 点',[option('match','跟掷'),pass],'match',p);
      if (choice==='match') {
        const result=die(p);
        if (!playing(p)) return;
        skill(p,55,'跟掷 '+result+' 点，'+(result===n?'稍后跟进':'未命中'));
        if (result===n) t.follow.push(p.id);
      }
    }
    if (n===1 && has(p,19)) {
      t.skip=true;
      skill(p,19,'拦下'+name(r)+'，自己前进 1 格');
      move(p,1);
    }
    if (n===6 && has(p,20)) {
      skill(p,20,'抢跑 2 格');
      move(p,2);
    }
    if (p.tripped && has(p,73)) {
      skill(p,73,'倒地偷爬 1 格');
      move(p,1);
    }
  }

  function modifiedMove() {
    let steps=t.base, reverse=false;
    if (r.savedRoll && can(82)) {
      steps+=r.savedRoll;
      skill(r,82,'释放储存的 '+r.savedRoll+' 点');
      delete r.savedRoll;
    }
    if (t.slide) steps*=2;
    if (can(38)) {
      if (other().every(p=>p.pos>=r.pos)) {
        steps*=3;
        skill(r,38,'垫底，步数乘 3');
      } else {
        reverse=true;
        skill(r,38,'反向移动');
      }
    }
    function adjust(p,id,n) {
      if (!n || !playing(p)) return;
      steps+=n;
      skill(p,id,'主移动 '+(n>0?'+':'')+n);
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
          skill(p,50,'令移动方向反转');
        }
      }
      if (has(p,7) && p.pos===r.pos) adjust(p,7,1);
    }
    if (!playing(r)) return;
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
      skill(r,74,'折叠剩余路程');
      warp(r,dest);
    }
    if (can(84)) {
      const n=[1,2].find(n=>tracks[g.track][r.pos+n]);
      if (n) {
        skill(r,84,'冲向前方特殊格');
        move(r,n);
      }
    }
  }

  function after(id) {
    if (id===16) {
      if (Math.abs(r.pos-t.from)<=1) for (const p of other()) if (playing(p) && has(p,16)) {
        skill(p,16,'对手移动不超过 1 格，前进 2 格');
        move(p,2);
      }
    } else if (can(id)) {
      if (id===69) {
        const p=select('狸猫换太子 · 互换操控权',other().filter(p=>p.seat!==r.seat && distance(p,r)<=1),true);
        if (p) {
          skill(r,69,'与'+name(p)+'互换操控权');
          if (playing(p) && playing(r)) [p.seat,r.seat]=[r.seat,p.seat];
        }
      } else if (id===71) {
        const n=die(r);
        if (!playing(r)) return;
        const group=other().filter(p=>p.pos>r.pos && p.pos-r.pos<=n);
        skill(r,71,'向前喷水 '+n+' 格');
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
          log(name(r)+' 起身，跳过本次主移动');
          // Standing up is the entire turn. Other runners can still react.
          t.steps=[16];
        } else if (r.tripped) {
          t.slide=true;
          skill(r,60,'倒地滑行，骰点翻倍');
        }
        return;
      case 'main': return main();
      case 'guess': {
        const p=runner(t.guesser);
        if (choice==null) return ask('上家猜点 · 猜中让骗子豹停下',faces,String(randomInt(1,7)),p,true);
        t.skip=Number(choice)===t.hidden;
        t.base=t.hidden;
        skill(r,39,'暗设 '+t.hidden+' 点，'+name(p)+'猜 '+choice+' 点，'+(t.skip?'猜中':'猜错'));
        return queue('move');
      }
      case 'predict':
        if (can(13)) {
          if (choice==null) return ask('天才少年 · 预言本次点数',faces,String(randomInt(1,7)));
          t.guess=Number(choice);
          log(name(r)+' 预言 '+t.guess+' 点');
        }
        return;
      case 'roll': return roll();
      case 'pairs':
        if (choice==null) return ask('骰子先生 · 选择重复的点数',t.pairs.map(n=>faces[n-1]),String(t.pairs.at(-1)));
        t.face=Number(choice);
        return queue('reroll');
      case 'reroll': return reroll();
      case 'effective': return effective();
      case 'react': {
        if (t.face===1 && can(32) && !t.next) {
          skill(r,32,'下一回合插队');
          extra(r);
        }
        return queue(...other().map(p=>['react',p.id]));
      }
      case 'move':
        if (playing(r)) travel();
        return end();
      case 'after':
        if (t.slide) r.tripped=false;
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
