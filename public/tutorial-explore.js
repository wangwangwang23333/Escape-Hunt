import {box,diagram} from './schematic.js';
import {pathTo} from './routes.mjs';
import {thumbnail} from './cards.js';

const example=(key,label,html,why)=>({key,label,html:'<div class="tex-example">'+html+'</div>',why});
const heading=(title,note)=>`<div class="tex-heading"><b>${title}</b><span>${note}</span></div>`;
const panels=(...cards)=>`<div class="tex-grid tex-cols-${cards.length}">${cards.join('')}</div>`;
const card=(tag,title,text,art='')=>`<div class="tex-card"><span class="tex-tag">${tag}</span>${art}<strong>${title}</strong><div class="tex-detail">${text}</div></div>`;
const items=(...names)=>`<div class="tex-items" role="img" aria-label="${names.join('、')}">${names.map(thumbnail).join('')}</div>`;

// Crop the same floor diagram used during play, keeping the room numbers legible.
function floorMap(route,at=route.length-1,interactive=false) {
  const rooms=route.map(box);
  const x=Math.min(...rooms.map(r=>r.x))-17, y=Math.min(...rooms.map(r=>r.t))-17;
  const w=Math.max(...rooms.map(r=>r.r))-x+17, h=Math.max(...rooms.map(r=>r.b))-y+17;
  const path=route.slice(0,at+1);
  // Keep the touch targets in SVG coordinates as the cropped map resizes.
  const hits=interactive?route.slice(at+1).map(id=>{
    const r=box(id);
    return `<foreignObject x="${r.x}" y="${r.t}" width="${r.w}" height="${r.h}"><button type="button" data-example="map-${id}" aria-label="地图上选 ${id}" style="width:100%;height:100%"></button></foreignObject>`;
  }).join(''):'';
  return `<div class="tex-map"><svg viewBox="${x} ${y} ${w} ${h}" role="${hits?'group':'img'}" aria-label="${path.join(' 到 ')}">${diagram({route:path,focus:path.at(-1)})}${hits}</svg></div>`;
}
function trail(route,lines) {
  const nodes=lines.map(([label,detail],i)=>
    `<div class="tex-stop"><span>${i||'起'}</span><div><strong>${route[i]} · ${label}</strong><div class="tex-detail">${detail}</div></div></div>`).join('');
  return `<div class="tex-trail">${floorMap(route)}<div class="tex-stops">${nodes}</div></div>`;
}

export const exploreLesson={
  id:'movement',title:'移动与房间',group:'行动',chapters:['4','7.2','7.3','7.4','14'],
  intro:'速度决定本轮最多走几步。相邻房间之间走一次花 1 步，通常靠楼梯上下楼、靠廊桥换楼栋。到达终点后使用房间功能和道具，再投毒气票。',
  cases:[
    example('steps','一步一房',
      heading('从 103 去武器库','速度 3 · 走 2 步')+
      trail(['103','B106','B107'],[
        ['出发','103 和 B107 之间没有直通楼梯。'],
        ['下楼','沿楼梯到 B1，还能走 2 步。'],
        ['武器库','向右走 1 步。停在这里最多抽 2 张牌。']
      ]),
      '还剩 1 步也能停下，余步不会留到下轮。通常每轮必须移动，终点不能是起点。'),
    example('arrival','路过与停留',
      heading('穿过激光室去基因库','生命 10 → 9')+
      trail(['B104','102','201'],[
        ['出发','武力 3，速度 3，负重 4。'],
        ['激光室','刚进入就扣 1 血。停留也扣，暗影免疫。'],
        ['基因库','在此结束移动，三项永久变为 4、4、5，还能查看全员属性。']
      ]),
      '多数房间只在终点生效。例如第 2 轮经过 B204 餐厅仍要交水粮，停在餐厅就能免交。'),
    example('shortcuts','特殊通路',
      heading('这四段路各花几步？','每段都只花 1 步')+
      panels(
        card('绳索','104 ↓ B107','上下房间要直接相接。暗影也可这样跨层。'),
        card('单向管道','B105 → B503','从回收站滑到垃圾场，不能原路滑回。'),
        card('传送室','B403 → B103','可去任意普通房，不能直达 B107 武器库。'),
        card('直升机','202 → 101','上轮停在停机坪，本轮第一步可飞到水塔。')
      ),
      '直升机只能飞往 B101、101、B103、201、B105。绳索每跨一层都要再花 1 步。'),
    example('surgery','同房人数',
      heading('B202 手术室','结算时只数存活者')+
      panels(
        card('1 人','不做手术','你有 5 血，独自留在手术室，生命仍为 5。'),
        card('2 人','各回 4 血','你从 5 回到 9，另一人从 8 回到上限 10。两人不战斗。'),
        card('3 人或更多','改为乱斗','第三人也停在这里，无人回血，按乱斗结算。')
      ),
      '经过的人不计入同房人数。决定能否手术的是结算时还留在房间里的存活者。')
  ]
};

export const gearLesson={
  id:'supplies',title:'抽卡与负重',group:'行动',chapters:['7.5','7.6','10','15'],
  intro:'停在抽卡房可按房间上限和剩余库存抽卡。通常每张道具占 1 点负重，抽卡或交易后超重都得立刻丢到不超重。持有次元口袋时容量无限，失去后重查。',
  cases:[
    example('weight','背包超重',
      heading('负重 4，在 B107 抽 2 张','普通背包 · 无减重技能')+
      panels(
        card('原有 3 张','占用 3 / 4','水、粮食、药片。',items('水','粮食','药片')),
        card('抽到 2 张','占用 5 / 4','刀和手枪各占 1 点，超出 1 点。',items('刀','手枪')),
        card('丢下 1 张','占用 4 / 4','丢下刀，手枪留在背包。刀回到武器库。',items('刀'))
      ),
      '也有两张只占 1 点的情况。第 3 轮停机坪空投的一水一粮算一包，领走后两张都能用。'),
    example('sorting','垃圾场',
      heading('B503 一次抽 5 张','空背包 · 负重 3')+
      panels(
        card('2 张垃圾','先占 2 点','垃圾没有效果，照样占负重。',items('垃圾','垃圾')),
        card('3 张非垃圾','最多留 2 张','选绳索和防毒面具，没选的火箭筒放回。',items('绳索','防毒面具','火箭筒')),
        card('合计 4 张','再丢 1 张','丢掉 1 张垃圾，剩下三张正好装满。',items('垃圾','绳索','防毒面具'))
      ),
      '除垃圾场和金库外，抽卡时可花 1 金条检视库存，额外挑 1 张非金条道具。'),
    example('disposal','物资去向',
      heading('同一张药片的三种去向','看它怎么离开背包')+
      panels(
        card('在 B301 丢下','留在药房','主动丢弃须在抽卡房。处理超重时，在哪儿都能丢。',items('药片')),
        card('用了药片','进入消耗堆','循环回收装置每轮行动可从中随机取 1 张，不能超重。',items('循环回收装置')),
        card('带着药片死亡','移入 B701','入殓师未取走的遗物进停尸间。在这里最多抽 3 张。',items('背包'))
      ),
      '丢在地上的牌留在当地，回收装置抽不到。它能抽到的是全场用掉的消耗品。'),
    example('timing','何时生效',
      heading('第 2 轮，手里有这些道具','按结算顺序看效果')+
      panels(
        card('行动时瞄准','火箭筒','第 4 步命中目标房间，存活者各扣 4 血。',items('火箭筒')),
        card('第 6 步','水和粮食','各交 1 张。只交水，少了粮食就扣 1 血。',items('水','粮食')),
        card('第 7 步','药片','用 1 张回 2 血。若原来有 9 血，只能回到 10。',items('药片')),
        card('第 7 步使用','肾上腺素','到第 3 轮才生效，速度变 10，生命最低为 1。',items('肾上腺素'))
      ),
      '武器和被动装备持有就生效。药片在本轮结算回血，肾上腺素的保护持续到下一轮结算结束。')
  ]
};

// Every example owns an isolated draft. No action here submits a real move.
function render(title,score,body,why) {
  return {html:'<div class="tex-example tex-live">'+heading(title,score)+body+'</div>',why};
}
const pick=(key,text,style='',disabled=false)=>
  `<button type="button" data-example="${key}" class="tex-pick ${style}"${disabled?' disabled':''}>${text}</button>`;
const row=(...parts)=>'<div class="tex-row">'+parts.join('')+'</div>';

function walk(route,labels,laser=false) {
  const id=i=>'room-'+route[i];
  return {
    init:()=>({at:0,stopped:false}),
    view({at,stopped}) {
      const last=at===2, room=route[at];
      let effect,why;
      if(laser) {
        effect=!at?'武力 3 · 速度 3 · 负重 4':stopped&&last?'基因强化后，武力 4 · 速度 4 · 负重 5':'经过 102 立即扣 1 血，继续走也不会返还。';
        why=!at?'试着直接点地图上的 201。自动补全的路线也会经过 102 激光室。':!last?'停在激光室和路过都扣 1 血。暗影不受影响。':
          stopped?'停在基因库，三项属性永久各加 1，还可查看全员属性。餐厅免水粮也要停留才生效。':'到达 201。选择在这里结束移动，才能使用基因库。';
      }else{
        effect=!at?'点地图上的 B107，自动经 B106 下楼。也可以逐步点选。':!last?'已经下到 B1。向右再走 1 步就是武器库。':
          stopped?'本轮走了 2 步，可在武器库抽最多 2 张牌。':'还剩 1 步。要在这里抽牌，就在这里停下。';
        why=stopped?'本轮没有用完的 '+(3-at)+' 步不会累积到下一轮。':'速度 3 最多走 3 步。通常每轮都要移动，终点不能是起点。';
      }
      const path=route.map((r,i)=>pick(id(i),'<b>'+r+'</b><span>'+labels[i]+'</span>',
        i===at?'tex-here':i<at?'tex-past':'',stopped||i!==at+1));
      const controls=row(pick('undo',stopped?'重新选路':'退一步','tex-quiet',!at),
        pick('stop',stopped?'已停在 '+room:'停在 '+room,'tex-hot',!at||stopped));
      return render(laser?'穿过激光室去基因库':'从 103 去武器库',
        (laser?'生命 '+(at?'10 → 9':'10'):'速度 3')+' · 剩 '+(3-at)+' 步',
        `<div class="tex-trail">${floorMap(route,at,!stopped)}<div class="tex-road">
          ${row(...path)}<div class="tex-detail">${effect}</div>${controls}
        </div></div>`,why);
    },
    act(s,key) {
      if(key==='undo'&&s.at) {if(s.stopped)s.stopped=false;else s.at--;}
      else if(!s.stopped&&key.startsWith('map-')) {
        const to=route.indexOf(key.slice(4));
        const leg=to>s.at && pathTo(route[s.at],route[to]);
        if(leg && leg.length===to-s.at && leg.every((room,i)=>room===route[s.at+i+1])) s.at=to;
      }
      else if(!s.stopped&&s.at<2&&key===id(s.at+1)) s.at++;
      else if(s.at&&key==='stop') s.stopped=true;
    },
    next({at,stopped}) {
      if(stopped) return at===2?null:['undo','继续走到'+labels[2]];
      return at===2?['stop','在'+labels[2]+'停下']:[id(at+1),'进入 '+route[at+1]];
    }
  };
}

// Reveal independent outcomes in any order. A manual selection counts towards playback.
function compare(title,options,conclusion) {
  return {
    init:()=>({seen:[],active:''}),
    view({seen,active}) {
      const current=options.find(o=>o[0]===active);
      const cards=options.map(([id,label,before,after,why,art])=>{
        const open=seen.includes(id);
        return pick(id,(art?thumbnail(art):'')+'<span class="tex-tag">'+label+'</span><strong>'+(open?after:before)+'</strong>',
          'tex-choice '+(active===id?'tex-here':open?'tex-past':''));
      });
      return render(title,current?current[1]:'选择一种情况',panels(...cards),
        current?current[4]:conclusion);
    },
    act(s,key) {
      if(!options.some(o=>o[0]===key)) return;
      if(!s.seen.includes(key)) s.seen.push(key);
      s.active=key;
    },
    next(s) {
      const option=options.find(o=>!s.seen.includes(o[0]));
      return option?[option[0],'试试'+option[1]]:null;
    }
  };
}

const shortcuts=compare('特殊通路 · 每例各有 3 步',[
  ['rope','用绳索','从 104 下楼','104 ↓ B107 · 剩 2 步','上下房间直接相接时可用绳索跨层，每层花 1 步。暗影也能这样走。'],
  ['chute','滑入管道','从 B105 滑下','B105 → B503 · 剩 2 步','经过回收站可花 1 步滑到垃圾场，不能从垃圾场反向滑回。'],
  ['portal','传送','从 B403 传送','B403 → B103 · 剩 2 步','经过传送室可花 1 步去任意普通房，不能直达 B107 武器库。'],
  ['flight','搭直升机','从 202 起飞','202 → 101 · 剩 2 步','上轮停在停机坪，本轮第一步可飞往 B101、101、B103、201 或 B105。']
],'点一个起点，比较绳索、管道、传送和飞行各要花几步。');

const surgery={
  init:()=>({count:1,seen:[1]}),
  view({count}) {
    const buttons=[1,2,3].map(n=>pick('people-'+n,n+' 人',n===count?'tex-here':''));
    const hp=[5,8,7].slice(0,count).map((before,i)=>{
      const after=count===2?Math.min(before+4,10):before;
      return `<div class="tex-health"><b>${i+1} 号</b><span><i style="width:${after*10}%"><i style="width:${before/after*100}%"></i></i></span><strong>${before}${before===after?' 血':' → '+after}</strong></div>`;
    }).join('');
    return render('B202 手术室',['','独自留在房内','两人各回 4 血','不手术，触发乱斗'][count],
      `<div class="tex-clinic"><div class="tex-tag">结算时房内有几名存活者？</div>${row(...buttons)}${hp}</div>`,
      ['','一人不能手术。让一名存活玩家也停在手术室，看看血量变化。',
        '两人免战，各回 4 血。生命上限为 10，所以 2 号实际只回 2 血。',
        '三人及以上不回血。图中是乱斗前的生命，接下来按战力结算。路过的人和暗影不计入人数。'][count]);
  },
  act(s,key) {
    const n=['people-1','people-2','people-3'].indexOf(key)+1;
    if(!n) return;
    s.count=n;
    if(!s.seen.includes(n)) s.seen.push(n);
  },
  next(s) {
    const n=[2,3].find(i=>!s.seen.includes(i));
    return n?['people-'+n,'对比 '+n+' 人留在手术室']:null;
  }
};

function inventory(junk) {
  const names=junk?['垃圾','垃圾','绳索','防毒面具','火箭筒']:['水','粮食','药片','刀','手枪'];
  const limit=junk?3:4, count=junk?5:2, room=junk?'B503 垃圾场':'B107 武器库';
  const full=s=>s.held.length>limit, before=junk?[]:[0,1,2];
  return {
    init:()=>({phase:'draw',held:[...before],chosen:[],dropped:null}),
    view(s) {
      const draw=s.phase==='draw', keep=s.phase==='keep', drop=full(s);
      const cards=names.map((name,i)=>{
        if(draw&&!before.includes(i)) return '<div class="tex-back">待抽</div>';
        const chosen=s.chosen.includes(i), offered=keep&&i>1;
        const active=offered||drop&&s.held.includes(i);
        const held=s.held.includes(i), gone=!held&&!offered;
        const label=offered?(chosen?'✓ 已选':'选留'):gone?'已放回':drop?'丢下':'在包中';
        const face=thumbnail(name)+'<b>'+name+'</b><span>'+label+'</span>';
        const css='tex-item '+(chosen?'tex-here':gone?'tex-gone':'');
        return active?pick((offered?'keep-':'drop-')+i,face,css,offered&&!chosen&&s.chosen.length>=2):
          '<div class="'+css+'">'+face+'</div>';
      });
      const action=draw?pick('draw','抽取 '+count+' 张','tex-hot'):
        keep?pick('confirm','确认选留 '+s.chosen.length+' 张','tex-hot'):'';
      const msg=draw?(junk?'空背包，最多抽 5 张':'已有 3 张，最多抽 2 张'):
        keep?'非垃圾最多留 2 张':drop?'超重 1 点，点任意一张丢下':
        s.dropped!=null?'已将'+names[s.dropped]+'留在'+room:'选留完成，没有超重';
      const why=draw?(junk?'除垃圾场和金库外，抽卡时可花 1 金条检视库存，额外挑 1 张非金条道具。':'本例没有职业减重。每张牌占 1 点，抽牌后立即核对总数。'):
        keep?'两张垃圾都进背包。其余三张选留至多两张，未选的放回垃圾场。':
        drop?'手中有 '+s.held.length+' 张牌，负重只有 '+limit+'。必须立刻丢到不超重，地点不限。':
        junk?'垃圾没有效果，但每张仍占 1 点。未选的物资和丢下的牌都回到垃圾场。':'丢下的牌留在武器库。第 3 轮停机坪空投的一水一粮则是两张合占 1 点。';
      return render(room,'负重 '+s.held.length+' / '+limit+(drop?' · 超重':''),
        '<div class="tex-hand">'+cards.join('')+'</div><div class="tex-message"><b>'+msg+'</b>'+action+'</div>',why);
    },
    act(s,key) {
      if(key==='draw'&&s.phase==='draw') {
        s.held=junk?[0,1]:[0,1,2,3,4];
        s.phase=junk?'keep':'discard';
      } else if(s.phase==='keep') {
        const i=names.findIndex((_,n)=>key==='keep-'+n);
        if(key==='confirm') {
          s.held.push(...s.chosen);
          s.phase=full(s)?'discard':'done';
        } else if(i>=2) {
          if(s.chosen.includes(i)) s.chosen=s.chosen.filter(n=>n!==i);
          else if(s.chosen.length<2) s.chosen.push(i);
        }
      } else if(s.phase==='discard') {
        const i=s.held.find(n=>key==='drop-'+n);
        if(i==null) return;
        s.dropped=i;
        s.held=s.held.filter(n=>n!==i);
        s.phase='done';
      }
    },
    next(s) {
      if(s.phase==='draw') return ['draw','抽取 '+count+' 张牌'];
      if(s.phase==='keep') {
        if(s.chosen.includes(4)) return ['keep-4','取消选留火箭筒'];
        const i=[2,3].find(n=>!s.chosen.includes(n));
        return i?['keep-'+i,'选留'+names[i]]:['confirm','确认选留两张'];
      }
      if(s.phase==='discard') return junk?['drop-0','丢下 1 张垃圾']:['drop-3','丢下刀，保留手枪'];
      return null;
    }
  };
}

const disposal=compare('同一张药片的三种去向',[
  ['drop','在 B301 丢下','主动丢弃','留在药房','主动丢弃要在抽卡房，处理超重则随处可丢。地上的牌不能用回收装置捡。','药片'],
  ['use','用药回血','吃下药片','进入消耗堆','循环回收装置每轮行动可从消耗堆随机取 1 张，拿到后不能超重。','循环回收装置'],
  ['death','带着药片死亡','留下遗物','移入 B701','入殓师没取走的遗物进停尸间。后来者可在这里最多抽 3 张。','背包']
],'分别试试丢弃、消耗和死亡。药片离开背包后，谁还能拿到它？');

const timeline=[
  ['aim','瞄准 B103','火箭筒','行动阶段','选择目标，暂不扣血。'],
  ['fire','结算火箭筒','火箭筒','第 4 步','B103 中的存活者各扣 4 血。'],
  ['both','上交水和粮食','水','第 6 步','选择上交的水粮，少一项扣 1 血。'],
  ['pill','吃 1 张药片','药片','第 7 步','回复 2 血，最多回到 10。'],
  ['boost','使用肾上腺素','肾上腺素','第 7 步','本轮速度和生命下限都不变。'],
  ['advance','进入第 3 轮','肾上腺素','下一轮','速度变成 10，生命最低为 1。']
];
const timing={
  init:()=>({step:0,hp:9,waterOnly:false}),
  view({step,hp,waterOnly}) {
    const done=step===timeline.length;
    const [id,label,name,when,description]=timeline[done?step-1:step];
    const actions=done?'':row(step===2?pick('water','只交水','tex-quiet'):'',pick(id,label,'tex-hot'));
    const left=items(...(step===2?['水','粮食']:[name]));
    const panel=`<div class="tex-time"><div class="tex-clock">
      <div class="tex-tag">${when}</div>${left}<strong>${description}</strong>${actions}</div>
      <div class="tex-record">
        <div>目标生命 <b>${step<2?'10':'10 → 6'}</b></div>
        <div>水粮 <b>${step<3?'待交':waterOnly?'只交水，−1 血':'已交齐'}</b></div>
        <div>药片 <b>${step<4?'未使用':waterOnly?'8 → 10 血':'9 → 10 血'}</b></div>
        <div>肾上腺素 <b>${done?'速度 10':step===5?'下轮生效':'未使用'}</b></div>
      </div></div>`;
    return render(done?'第 3 轮 · 强化生效':'第 2 轮 · 你在 103','你的生命 '+hp+' / 10',panel,
      ['行动时先选袭击房间。你和目标都没有额外减伤，目标独自停在 B103。',
        '瞄准不会立刻伤人。火箭筒到第 4 步才命中，暗影不受影响。',
        '本例双方都避开了毒气。第 2 轮起，通常要各交 1 张水和粮食。',
        waterOnly?'只交水，缺粮扣了 1 血。现在用药可以从 8 回到 10。':'水粮齐全不扣血。现在用药能从 9 回到上限 10。',
        '药片本轮已生效。肾上腺素也在第 7 步使用，但生效的时间不同。',
        '本轮仍可能受伤死亡。下一轮才会提升速度、保护生命。',
        '保护持续到第 3 轮结算结束，此后速度恢复原状。'][step]);
  },
  act(s,key) {
    if(s.step>=timeline.length || (key!==timeline[s.step][0]&&!(s.step===2&&key==='water'))) return;
    if(key==='water') {s.waterOnly=true;s.hp--;}
    if(key==='pill') s.hp=Math.min(10,s.hp+2);
    s.step++;
  },
  next(s) {return timeline[s.step]?.slice(0,2)??null;}
};

const activities={
  steps:walk(['103','B106','B107'],['出发','下楼','武器库']),
  arrival:walk(['B104','102','201'],['出发','激光室','基因库'],true),
  shortcuts,surgery,weight:inventory(false),sorting:inventory(true),disposal,timing
};
for(const lesson of [exploreLesson,gearLesson]) {
  for(const page of lesson.cases) page.activity=activities[page.key];
}
