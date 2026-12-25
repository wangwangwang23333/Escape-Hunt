import {num,floors} from './shared.js';
import {avatar} from './avatars.js';
import {thumbnail} from './cards.js';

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
        row(avatar(1),'01 青空','座号固定，每轮重新抽顺位','我的座位')+
        deck('order',s.back?[s.back-1]:[],4)+
        hint(s.back?'翻开后锁定本轮顺位。':'牌背数字是位置，翻开才知道顺位。'))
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
        row(thumbnail('果汁'),'果汁 × 2','饮品师免负重','占用 0'))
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
    const faces=s.items.map((item,i)=>`<div class="th-flip"><small>牌背 ${num(s.indices[i]+1)}</small>${thumbnail(item)}<b>${item}</b><small>${effects[item]}</small></div>`).join('');
    return {
      glyph:'act',title:'B107 武器库',disabled:!count,
      submit:count?'确认抽取 '+count+' 张':'请选择 1 至 2 张',result:'已将 '+count+' 张武器牌收入背包',
      html:body(done?`<div class="th-reveal">${faces}</div>`+row(thumbnail('背包'),'背包','两瓶果汁免负重','负重 '+count+' / 4'):
        caption('剩余 4 张武器牌','已选 '+count+' / 2')+deck('draw',s.indices,2)+
        hint(count===2?'已到上限。点已选的牌可取消。':'每轮只能抽一次，翻开后不能补抽。'))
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

const drinks=['','丢弃全部道具','无事发生','武力 +1','速度 +1','负重 +1','生命 +2'];
const sides=[1,2,3,4,5,6];
const skill={
  init:()=>({to:0,method:'die',chosenMethod:false,faces:[]}),
  view(s,done){
    const pick=s.method==='skill',count=s.faces.length;
    const targets=seats.map(n=>button('juice-to-'+n,avatar(n)+
      `<span>${num(n)} ${n===1?'我':people[n]}</span>`,n===s.to)).join('');
    const methods=button('juice-die','普通投骰',!pick)+button('juice-skill','自选三张',pick);
    const choices=sides.map(n=>{
      const on=s.faces.includes(n);
      return button('juice-face-'+n,`<b>${n}</b><small>${drinks[n]}</small>`,on,!on&&count===3);
    }).join('');
    const target=s.to?person(s.to):'请选择目标';
    const summary=pick?'从 '+s.faces.join('、')+' 中随机抽 1 张':'普通投骰，随机 1～6 点';
    return {
      glyph:'skill',title:'饮品师 · 安排果汁',disabled:!s.to||pick&&count!==3,
      submit:!s.to?'请选择目标玩家':pick&&count<3?'还需选 '+(3-count)+' 张效果卡':'给'+people[s.to]+'预选 1 瓶',
      result:'已预选，第 7 步仍需确认',
      html:body(done?row(avatar(s.to),target,'果汁目标','1 瓶')+row(thumbnail('果汁'),'结算方式',summary,'第 7 步')+
        hint('若再安排一瓶，须选择其他存活玩家。'):
        caption('第 1 瓶 · 选择目标',s.to?target:'可选自己')+
        `<div class="th-targets">${targets}</div><div class="th-pair">${methods}</div>`+
        (pick?caption('随机抽取其中一张','已选 '+count+' / 3')+`<div class="th-faces">${choices}</div>`:
          hint('普通投骰会随机出现 1～6 点。选择「自选三张」可缩小范围。')))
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
    if(!s.chosenMethod)return ['juice-skill','切换到「自选三张」'];
    if(s.method==='skill'&&s.faces.length<3){
      const n=[3,4,6].find(i=>!s.faces.includes(i));
      return ['juice-face-'+n,'选「'+drinks[n]+'」'];
    }
    return ['submit','确认预选这瓶果汁'];
  }
};

const genes=[['power','武力',5],['speed','速度',2],['load','负重',3]];
const gift={
  init:()=>({stat:''}),
  view(s,done){
    const name=genes.find(([id])=>id===s.stat)?.[1]||'';
    const options=genes.map(([id,label,n])=>button('gene-'+id,`<b>${label}</b><span>${n} → ${n-1}</span>`,s.stat===id,done)).join('');
    return {
      glyph:'skill',title:'收到慈善家赠礼',disabled:!name,submit:name?'转移 1 点'+name:'选择一项基因',
      result:'已选'+name+'，结算时转移',
      html:body(row(avatar(1),'01 青空','慈善家预留了 1 张牌','赠予你')+
        row(thumbnail('垃圾'),'垃圾 × 1','结算时交付','占 1 点负重')+
        caption('你的基因 · 转移后预览','速度至少留 1')+
        `<div class="th-genes">${options}</div>`+
        hint(name?'结算时，你的'+name+' −1，青空的'+name+' +1。':'由你选择转移哪一项，结算时公开。'))
    };
  },
  act(s,key){const gene=genes.find(([id])=>key==='gene-'+id);if(gene)s.stat=gene[0]},
  next:s=>s.stat?['submit','确认要转移的基因']:['gene-power','选择转移 1 点武力']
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
