import {num,floors} from './shared.js';
import {avatar} from './avatars.js';
import {thumbnail,juiceEffects,juiceMethod} from './cards.js';

// Only the local scene state changes during practice. The deck is fixed so a
// replay always reveals the same cards, regardless of the order of taps.
const people=['','青空','可可','北辰','松子'];
const seats=[1,2,3,4];
const button=(key,html,on,disabled=false,label='')=>
  `<button type="button" data-practice="${key}" aria-pressed="${on}"${disabled?' disabled':''}${label?' aria-label="'+label+'"':''}>${html}</button>`;
const body=html=>`<div class="th-hand">${html}</div>`;
const caption=(text,extra)=>`<div class="th-caption"><b>${text}</b><span>${extra}</span></div>`;
const hint=text=>`<div class="th-hint">${text}</div>`;
const row=(picture,name,text,value)=>`<div class="th-row">${picture}<div><b>${name}</b><small>${text}</small></div><strong>${value}</strong></div>`;
const person=n=>num(n)+' '+people[n];
function toggle(list,n,limit){
  const i=list.indexOf(n);
  if(i!==-1)list.splice(i,1);
  else if(list.length<limit){list.push(n);list.sort((a,b)=>a-b)}
}
function deck(type,indices,max){
  const noun=type==='order'?'顺位卡':'物资牌';
  return `<div class="th-deck th-${type}">`+seats.map(n=>{
    const on=indices.includes(n-1);
    const back=`<span class="fd-back" aria-hidden="true"><b class="fd-serial">${num(n)}</b></span>`;
    return button(type+'-'+n,back,on,!on&&indices.length>=max,'第 '+n+' 张'+noun);
  }).join('')+'</div>';
}
function sequence(order){
  return '<div class="th-sequence">'+order.map((n,i)=>
    `<div${n===1?' class="th-me"':''}>${avatar(n)}<b>${people[n]}</b><small>第 ${i+1} 位</small></div>`
  ).join('')+'</div>';
}

const ranks=[4,1,3,2];
const order={
  init:()=>({back:0,rank:0}),
  view(s,done){
    const queue=[2,3,4];
    queue.splice(s.rank-1,0,1);
    return {
      glyph:'sort',title:'抽取顺位',disabled:!s.back,submit:s.back?'翻开第 '+s.back+' 张':'选择一张牌背',
      result:`本轮第 ${s.rank} 位，座号仍是 01`,
      html:body(done?
        `<div class="th-rank th-flip"><small>我的顺位</small><b>${num(s.rank)}</b></div>`+sequence(queue):
        row(avatar(1),'01 青空','每轮重抽顺位','我的座位')+
        deck('order',s.back?[s.back-1]:[],4)+
        hint(s.back?'翻开后锁定本轮顺位。':'翻出几，就排第几位行动。'))
    };
  },
  act(s,key){const n=seats.find(i=>key==='order-'+i);if(n)s.back=n},
  next:s=>s.back?['submit','翻开顺位卡']:['order-3','选第 3 张牌背'],
  commit(s){s.rank=ranks[s.back-1]}
};

const trade={
  init:()=>({accept:null}),
  view(s,done){
    const yes=s.accept===true,no=s.accept===false;
    const preview=yes?[1,3,2,4]:[2,3,1,4];
    return {
      glyph:'sort',title:'交换顺位',disabled:!yes&&!no,
      submit:yes?'确认交换':no?'确认拒绝':'选择是否交换',
      result:yes?'交换成功，你第 1 位行动':'已拒绝，你仍排第 3 位',
      html:body(row(avatar(2),'02 可可','用第 1 位换你的第 3 位','换位请求')+
        caption(yes&&!done?'交换后预览':'本轮行动顺序',yes?'你排第 1 位':'你排第 3 位')+
        sequence(preview)+(done?'':'<div class="th-pair">'+
          button('trade-no','拒绝',no)+button('trade-yes','同意交换',yes)+'</div>'))
    };
  },
  act(s,key){if(['trade-yes','trade-no'].includes(key))s.accept=key==='trade-yes'},
  next:s=>s.accept===null?['trade-yes','同意可可的换位请求']:['submit',s.accept?'确认互换顺位':'确认保留原顺位']
};

const discards=[['junk','垃圾',2],['water','水',3]];
const equip={
  init:()=>({drop:''}),
  view(s,done){
    const stock=discards.map(([key,item,n])=>{
      const selected=s.drop===item;
      if(done)return row(thumbnail(item),item,'每张占 1 点负重','× '+(n-Number(selected)));
      return button('drop-'+key,thumbnail(item)+`<b>${item} × ${n}</b><span>${selected?'丢 1 张':'选择'}</span>`,selected);
    }).join('');
    return {
      glyph:'list',title:'整理负重',disabled:!s.drop,submit:s.drop?'丢弃 1 张'+s.drop:'选一张要丢弃的牌',
      result:'已丢弃 1 张'+s.drop+'，负重恢复正常',
      html:body(`<div class="th-load${done?'':' th-heavy'}">${caption('背包 · '+(done?4:5)+' / 4',done?'已满载':'超重 1 点')}<i></i></div>`+
        (done?stock:`<div class="th-discards">${stock}</div>`)+
        row(thumbnail('果汁'),'果汁 × 2','饮品师','免负重'))
    };
  },
  act(s,key){const found=discards.find(([k])=>key==='drop-'+k);if(found)s.drop=found[1]},
  next:s=>s.drop?['submit','确认丢弃 1 张'+s.drop]:['drop-junk','选择垃圾，保留水']
};

const weapons=['刀','手枪','刀','霰弹枪'];
const effects={'刀':'战斗力 +2','手枪':'战斗力 +2 · 枪','霰弹枪':'战斗力 +4 · 枪'};
const draw={
  init:()=>({indices:[],items:[]}),
  view(s,done){
    const count=s.indices.length;
    const faces=s.items.map((item,i)=>`<div class="th-flip"><small>${num(s.indices[i]+1)}</small>${thumbnail(item)}<b>${item}</b><small>${effects[item]}</small></div>`).join('');
    return {
      glyph:'act',title:'B107 武器库',disabled:!count,
      submit:count?'确认抽取':'请选择 1 至 2 张',result:'已将 '+count+' 张武器牌收入背包',
      html:body(done?`<div class="th-reveal">${faces}</div>`+row(thumbnail('背包'),'背包','两瓶果汁免负重','负重 '+count+' / 4'):
        caption('库存 4 张','已选 '+count+' / 2')+deck('draw',s.indices,2))
    };
  },
  act(s,key){const n=seats.find(i=>key==='draw-'+i);if(n)toggle(s.indices,n-1,2)},
  next(s){
    if(s.indices.length===2)return ['submit','确认抽取，翻开两张牌'];
    const n=s.indices.includes(1)?3:2;
    return ['draw-'+n,(s.indices.length?'还可选':'选')+'第 '+n+' 张牌背'];
  },
  commit(s){s.items=s.indices.map(i=>weapons[i])}
};

const sides=[1,2,3,4,5,6];
const skill={
  init:()=>({to:0,method:'die',chosenMethod:false,faces:[]}),
  view(s,done){
    const pick=s.method==='skill',count=s.faces.length;
    const targets=seats.map(n=>button('juice-to-'+n,avatar(n)+
      `<span>${num(n)} ${n===1?'我':people[n]}</span>`,n===s.to)).join('');
    const methods=button('juice-die','普通投骰',!pick)+button('juice-skill','选 3 张，抽 1 张',pick);
    const choices=sides.map(n=>{
      const on=s.faces.includes(n);
      return button('juice-face-'+n,`<b>${n}</b><small>${juiceEffects[n-1]}</small>`,on,!on&&count===3);
    }).join('');
    const target=s.to?person(s.to):'请选择目标';
    const summary=juiceMethod(pick?s.faces:null);
    return {
      glyph:'skill',title:'饮品师 · 安排果汁',disabled:!s.to||pick&&count!==3,
      submit:!s.to?'请选择目标玩家':pick&&count<3?'还需选 '+(3-count)+' 张效果卡':'给'+people[s.to]+'预选 1 瓶',
      result:'已预选，第 7 步仍需确认',
      html:body(done?row(avatar(s.to),target,'果汁目标','1 瓶')+row(thumbnail('果汁'),pick?'随机获得一项效果':'结算方式',summary,'第 7 步')+
        hint('同轮下一瓶要换一个人，也可留到下轮。'):
        caption('第 1 瓶 · 选择目标',s.to?target:'可选自己')+
        `<div class="th-targets">${targets}</div><div class="th-pair">${methods}</div>`+
        (pick?caption('随机抽取其中一张','已选 '+count+' / 3')+`<div class="th-faces">${choices}</div>`:
          hint('普通投骰有可能丢掉全部道具。')))
    };
  },
  act(s,key){
    const target=seats.find(n=>key==='juice-to-'+n);
    const face=sides.find(n=>key==='juice-face-'+n);
    if(target)s.to=target;
    if(key==='juice-die'){s.chosenMethod=true;s.method='die';s.faces=[]}
    if(key==='juice-skill'){s.chosenMethod=true;s.method='skill'}
    if(face&&s.method==='skill')toggle(s.faces,face,3);
  },
  next(s){
    if(!s.to)return ['juice-to-2','给 02 可可安排果汁'];
    if(!s.chosenMethod)return ['juice-skill','切换到「选 3 张，抽 1 张」'];
    if(s.method==='skill'&&s.faces.length<3){
      const n=[3,4,6].find(i=>!s.faces.includes(i));
      return ['juice-face-'+n,'选「'+juiceEffects[n-1]+'」'];
    }
    return ['submit','确认预选这瓶果汁'];
  }
};

const replies=[['pill','药片','已预选'],['adrenaline','肾上腺素','可交出']];
const gift={
  init:()=>({reply:'',exchanged:false,plan:''}),
  view(s,done){
    if(!s.exchanged){
      const options=replies.map(([id,item,note])=>button('reply-'+id,
        thumbnail(item)+'<b>'+item+'</b><span>'+note+'</span>',s.reply===item)).join('');
      return {
        glyph:'skill',title:'强制交换',disabled:true,submit:null,
        html:body(row(avatar(1),'01 青空','慈善家 · 第 2 位','给你水')+
          caption('你排第 1 位','选 1 张非垃圾道具')+
          `<div class="th-discards">${options}</div>`+
          hint('确认后立即换牌，不能改选。交出药片会取消用药预选。'))+
          '<button class="pf-submit" type="button" data-practice="confirm-reply"'+(s.reply?'':' disabled')+'>'+
          (s.reply?'确认交出'+s.reply:'选择交出的道具')+'</button>'
      };
    }
    const use=s.plan==='use';
    return {
      glyph:'skill',title:'慈善家 · 交换完成',disabled:!s.plan,
      submit:use?'确认预选':s.plan?'确认跳过':'选择是否使用',
      result:use?'已预选'+s.reply+'，第 7 步确认使用':'已跳过，'+s.reply+'留在背包',
      html:body(row(thumbnail(s.reply),'获得'+s.reply,'交出水','已入包')+
        (done?'':hint('现在轮到 01 号。只能安排刚换来的道具，其他行动已结束。')+
          '<div class="th-pair">'+button('skip','跳过',s.plan==='skip')+
          button('use','使用'+s.reply,use)+'</div>'))
    };
  },
  act(s,key){
    if(s.exchanged){
      if(key==='use'||key==='skip')s.plan=key;
      return;
    }
    const choice=replies.find(([id])=>key==='reply-'+id);
    if(choice)s.reply=choice[1];
    if(key==='confirm-reply'&&s.reply)s.exchanged=true;
  },
  next(s){
    if(!s.reply)return ['reply-pill','02 号选择交出药片'];
    if(!s.exchanged)return ['confirm-reply','确认交出'+s.reply+'，立即换牌'];
    if(!s.plan)return ['use','01 号使用刚换来的'+s.reply];
    return ['submit',s.plan==='use'?'确认预选'+s.reply:'确认跳过'];
  }
};

const locations=['基因库','水塔','武器库','餐厅','药房','传送室','粮仓','酒窖','已有毒气'];
const vote={
  init:()=>({level:''}),
  view(s,done){
    const levels=floors.map((level,i)=>button('vote-'+level,
      `<b>${level}</b><small>${locations[i]}</small>`,s.level===level,done||level==='B7')).join('');
    return {
      glyph:'notice',title:'毒气投票',disabled:!s.level,
      submit:s.level?'向 '+s.level+' 投 1 票':'选择一个楼层',result:'已投给 '+s.level+'，结算时计票',
      html:body(caption('选择楼层','本轮 1 票')+`<div class="th-levels">${levels}</div>`+
        hint(done?'回到行动页后还要点「我已完成」。':'已有毒气的楼层不能重复投票。'))
    };
  },
  act(s,key){const level=floors.find(f=>key==='vote-'+f);if(level&&level!=='B7')s.level=level},
  next:s=>s.level?['submit','确认投给 '+s.level]:['vote-B3','点选 B3 楼层']
};

export const handScenes={order,trade,equip,draw,skill,gift,vote};
