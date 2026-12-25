import {icon,num} from './shared.js';
import {avatar,statusBadges} from './avatars.js';
import {thumbnail} from './cards.js';

const names=['','青空','可可','北辰','松子'];
const panel=(glyph,title,html,submit,result,disabled=false)=>({
  glyph,title,html:'<div class="pf-sup">'+html+'</div>',submit,result,disabled
});
const button=(key,content,options={})=>{
  const {pressed,label,disabled}=options;
  return '<button type="button" data-practice="'+key+'"'+
    (pressed===undefined?'':' aria-pressed="'+pressed+'"')+
    (label?' aria-label="'+label+'"':'')+(disabled?' disabled':'')+'>'+content+'</button>';
};
const hint=text=>'<div class="pf-sup-hint">'+text+'</div>';
const pair=(a,b)=>'<div class="pf-sup-pair">'+a+b+'</div>';
const row=(art,label,detail,end)=>'<div class="pf-sup-row">'+art+
  '<div><b>'+label+'</b>'+(detail?'<small>'+detail+'</small>':'')+'</div><strong>'+end+'</strong></div>';
const player=(n,detail,end)=>row(avatar(n),num(n)+' '+names[n],detail,end);
function life(from,to,label){
  const cells=Array.from({length:10},(_,i)=>'<i class="'+
    (i<Math.min(from,to)?'kept':i<from?'lost':i<to?'healed':'')+'"></i>').join('');
  return '<div class="pf-sup-life" aria-live="polite"><div><b>'+label+'</b><strong>'+
    (from===to?'':from+' → ')+to+' 血</strong></div><div aria-hidden="true">'+cells+'</div></div>';
}

const rations={
  init:()=>({water:true,food:true,edited:false}),
  act(s,key){
    if(key==='water'||key==='food'){
      s[key]=!s[key];
      s.edited=true;
    }
  },
  next(s){
    if(!s.edited)return ['food','先不交粮食，看看会扣多少血'];
    if(!s.water)return ['water','勾选水'];
    if(!s.food)return ['food','勾回粮食，交齐水粮'];
    return ['submit','确认上交水粮'];
  },
  view(s,done,pc){
    const hp=8-Number(!s.water)-Number(!s.food);
    const item=(key,name)=>{
      const text=s[key]?(done&&pc?'已交 1 张':'交 1 张'):'不交';
      const content=thumbnail(name)+'<b>'+name+' × 1</b><small>'+text+'</small>';
      if(done)return '<div class="pf-sup-fixed" data-on="'+s[key]+'">'+content+'</div>';
      return button(key,content,{pressed:s[key],label:'上交 1 张'+name});
    };
    return panel('list','第 6 步 · 水粮',
      '<div class="pf-sup-rations">'+pair(item('water','水'),item('food','粮食'))+'</div>'+
      life(8,hp,hp===8?'不扣血':'缺'+(!s.water&&!s.food?'水和粮食':s.water?'粮食':'水'))+
      (done?'':hint('每缺一项扣 1 血')),
      '确认水粮',pc?(hp===8?'水粮已交齐，本轮不扣血':'水粮结算完成'):'已提交，等待房主结算');
  }
};

const items={
  init:()=>({pills:0}),
  act(s,key){
    if(key==='plus')s.pills=1;
    if(key==='minus')s.pills=0;
  },
  next:s=>s.pills?['submit','确认使用药片']:['plus','加一张药片，查看回血量'],
  view(s,done,pc){
    const applied=done&&pc;
    const amount=done?(s.pills?'使用 1 张':'保留'):'<span class="pf-sup-count">'+
      button('minus',icon('minus'),{disabled:!s.pills,label:'减少药片'})+
      '<b>'+s.pills+'</b>'+button('plus',icon('plus'),{disabled:!!s.pills,label:'增加药片'})+'</span>';
    const badge=applied?statusBadges({phase:'review',checks:{adrenaline:{pending:[2]}}},2):'';
    return panel('list','第 7 步 · 道具',
      row(thumbnail('药片'),'药片 × 1','每张 +2 血',amount)+
      life(6,done&&!pc?6:6+s.pills*2,applied?'结算后':done?'当前生命':s.pills?'预计用药后':'生命')+
      (applied?player(2,'',badge)+hint('下轮速度 10，生命保底 1') :
        hint('生命上限 10。即使降到 0 血，这一步也能用药。')),
      s.pills?'确认使用 1 张':'确认不用道具',pc?'道具结算完成':'已提交，等待房主结算');
  }
};

const effects=['','丢弃全部道具','无事发生','武力 +1','速度 +1','负重 +1','生命 +2'];
const pips=[[],[5],[1,9],[1,5,9],[1,3,7,9],[1,3,5,7,9],[1,3,4,6,7,9]];
const die=n=>'<span class="pf-sup-die" aria-hidden="true">'+pips[n].map(p=>
  '<i style="grid-area:'+Math.ceil(p/3)+' / '+((p-1)%3+1)+'"></i>').join('')+'</span>';
const juice={
  init:()=>({faces:[],roll:null}),
  act(s,key){
    if(s.roll||!/^face-[1-6]$/.test(key))return;
    const face=Number(key.slice(5)),i=s.faces.indexOf(face);
    if(i>=0)s.faces.splice(i,1);
    else if(s.faces.length<3)s.faces.push(face);
  },
  next(s){
    if(s.faces.length===3)return ['submit','投骰，从所选效果中随机抽 1 张'];
    const n=[3,4,6].find(n=>!s.faces.includes(n));
    return ['face-'+n,'选 '+n+' 点「'+effects[n]+'」'];
  },
  commit(s){
    if(s.faces.length===3&&!s.roll)s.roll=s.faces[Math.floor(Math.random()*3)];
  },
  view(s,done){
    const full=s.faces.length===3;
    const target=player(2,'果汁目标',done?thumbnail('果汁'):'已选 '+s.faces.length+' / 3');
    const faces=(done?s.faces:[1,2,3,4,5,6]).map(n=>{
      const active=s.faces.includes(n),label=effects[n];
      const face=die(n)+'<span>'+label+'</span>';
      if(done)return '<div class="pf-sup-fixed" data-on="'+(n===s.roll)+'">'+face+'</div>';
      return button('face-'+n,face,{pressed:active,disabled:full&&!active,label:n+' 点，'+label});
    }).join('');
    const rolled=done&&s.roll;
    return panel('skill','饮品师 · 果汁',
      target+'<div class="pf-sup-faces">'+faces+'</div>'+
      (rolled?'<div class="pf-sup-roll">'+die(s.roll)+'<strong>'+s.roll+' 点</strong></div>':
        hint('选 3 张不同的效果卡，随机抽 1 张')),
      '投骰',rolled?'02 可可 · '+effects[s.roll]:'',!full);
  }
};

// These switches compare two possible inventories. Neither is a mid-fight action.
function compare(first,second,selected,done){
  const option=([key,art,label],chosen)=>button(key,art+'<b>'+label+'</b>',{pressed:chosen});
  return done?'':'<div class="pf-sup-compare">'+pair(option(first,!selected),option(second,selected))+'</div>';
}
const battle={
  init:()=>({gun:false}),
  act(s,key){
    if(key==='knife'||key==='gun')s.gun=key==='gun';
  },
  next:s=>s.gun?['submit','核对枪械压制的伤害']:['gun','改看可可持手枪的情况'],
  view(s,done){
    const weapon=s.gun?'手枪':'刀';
    return panel('swords','第 2 步 · 战斗',
      player(1,'无枪','战力 3')+player(2,'武力 3 + '+weapon+' 2','战力 5')+
      (done?'':hint('对比可可的两种武器'))+
      compare(['knife',thumbnail('刀'),'刀'],['gun',thumbnail('手枪'),'手枪'],s.gun,done)+
      life(8,s.gun?3:6,s.gun?'青空 · 枪械压制':'青空 · 扣战力差'),
      '确认战斗结果',s.gun?'无枪遇压制，扣最高战力 5 血':'战力差 2，扣 2 血');
  }
};

const gas={
  init:()=>({mask:false}),
  act(s,key){
    if(key==='bare'||key==='mask')s.mask=key==='mask';
  },
  next:s=>s.mask?['submit','确认防护结果']:['mask','看看青空有面具时的伤害'],
  view(s,done){
    return panel('alert','第 5 步 · 毒气',
      '<div class="pf-sup-zone"><b>B3</b><span>第 2 轮毒气伤害</span><strong>2 点</strong></div>'+
      player(2,'防毒面具','8 血')+player(1,s.mask?'防毒面具':'无防护',s.mask?'8 血':'8 → 6 血')+
      (done?'':hint('对比青空的两种防护情况'))+
      compare(['bare',icon('alert'),'无防护'],['mask',thumbnail('防毒面具'),'防毒面具'],s.mask,done),
      '确认毒气结果',s.mask?'两人都免疫毒气':'青空扣 2 血，可可免伤');
  }
};

const report=[
  ['房间','B202 手术室 · 独自留守，未手术','手术结果只显示在当事人的手机上。'],
  ['战斗','B107 发生战斗','',3,'9 → 7 血'],
  ['暗影','未发生暗影吸血',''],
  ['火箭筒','无火箭筒袭击',''],
  ['毒气','B3 新增毒气','',1,'10 → 8 血'],
  ['水粮','4 人交齐水粮','',2,'8 血'],
  ['道具','04 号使用药片','',4,'4 → 6 血'],
  ['生死','没有新增暗影','4 人存活']
];
const review={
  init:()=>({step:1}),
  act(s,key){
    if(key==='prev')s.step=Math.max(1,s.step-1);
    if(key==='next')s.step=Math.min(8,s.step+1);
    if(/^step-[1-8]$/.test(key))s.step=Number(key.slice(5));
  },
  next:s=>s.step===8?['submit','核对生命变化']:['next','查看第 '+(s.step+1)+' 步「'+report[s.step][0]+'」'],
  view(s,done){
    const [title,summary,detail,seat,hp]=report[s.step-1];
    const steps=report.map(([label],i)=>button('step-'+(i+1),'<small>'+num(i+1)+'</small>'+label,
      {pressed:s.step===i+1})).join('');
    const step='<div class="pf-sup-steps">'+steps+'</div>'+
      '<div class="pf-sup-event" aria-live="polite"><b>'+summary+'</b>'+
      (seat?player(seat,title,hp):detail?'<small>'+detail+'</small>':'')+'</div>'+
      '<div class="pf-sup-scroll">'+pair(button('prev','上一步',{disabled:s.step===1}),
        button('next','下一步',{disabled:s.step===8}))+'</div>';
    const all=done?[1,2,3,4].map(n=>{
      const [label,,,,value]=report.find(r=>r[3]===n);
      return player(n,label,value);
    }).join(''):'';
    return panel('history',done?'本轮生命变化':'八步回顾',done?all:step,'查看生命变化','已核对本轮结果',s.step!==8);
  }
};

export const supplyScenes={rations,items,juice,battle,gas,review};
