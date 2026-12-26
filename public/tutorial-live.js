import {avatar} from './avatars.js';
import {recommendedJobs,programNames} from './match-settings.js';
import {thumbnail} from './cards.js';

const btn=(key,body,on=false,lock=false,label='')=>'<button type="button" data-example="'+key+
  '" aria-pressed="'+on+'"'+(lock?' disabled':'')+(label?' aria-label="'+label+'"':'')+'>'+body+'</button>';
const strip=(...buttons)=>'<div class="tl-strip">'+buttons.join('')+'</div>';
const rows=(...items)=>'<div class="how-rows">'+items.map(([seat,name,detail,value,shadow])=>
  '<div>'+avatar(seat,shadow)+'<b>'+name+'</b><span>'+detail+'</span><strong>'+value+'</strong></div>').join('')+'</div>';
const counts=(labels,values,min,max)=>'<div class="tl-counts">'+labels.map((name,i)=>
  '<div><b>'+name+'</b>'+btn('sub-'+i,'−',false,values[i]<=min[i],'减少'+name)+
  '<strong>'+values[i]+'</strong>'+btn('add-'+i,'＋',false,values[i]>=max[i],'增加'+name)+'</div>').join('')+'</div>';
function adjust(values,key,min,max){
  const i=Number(key.slice(4));
  if(!Number.isInteger(i)||i<0||i>=values.length)return;
  if(key==='sub-'+i&&values[i]>min[i])values[i]--;
  if(key==='add-'+i&&values[i]<max[i])values[i]++;
}
function walkthrough(init,view,action,trail){
  return {init:context=>({...init(context||{}),step:0}),view,
    act(s,k){
      action(s,k);
      // A manual jump should continue from the selection, e.g. step 6 of settlement.
      const at=trail.findIndex(([key],i)=>i>=s.step&&key===k);
      s.step=at===-1?trail.length:at+1;
    },
    next:s=>trail[s.step]||null};
}

const win=c=>walkthrough(()=>({pick:''}),s=>({
  html:c.hero+strip(btn('qing','青空 · 5 血',s.pick==='qing'),btn('ke','可可 · 8 血',s.pick==='ke')),
  why:s.pick?(s.pick==='ke'?'可可排在前面。':'青空的名次更低。')+'末轮先比剩余生命，战胜对手的次数不计入排名。':
    '第 6 轮结算后，青空赢过两场战斗，可可没赢过。点选你认为排名更高的人。'
}),(s,k)=>s.pick=k,[['ke','比较末轮血量，选出排名更高的人']]);

const genes=c=>{
  const remaining=s=>10-s.values.reduce((a,b)=>a+b,0);
  const min=[0,1,0],max=s=>s.values.map(v=>v+remaining(s));
  return walkthrough(()=>({values:[3,3,4]}),s=>{
    const [power,speed,load]=s.values;
    return {html:'<div class="tl-genes">'+
      counts(['武力','速度','负重'],s.values,min,max(s))+
      '<div class="tl-result"><span>持刀战力 <b>'+power+' + 2 = '+(power+2)+'</b></span><span>每轮最多 <b>'+speed+' 步</b></span><span>通常能带 <b>'+load+' 张牌</b></span></div></div>',
      why:remaining(s)?'还剩 '+remaining(s)+' 点。选一项按 ＋ 分配，速度至少保留 1 点。':
        '10 点已分完。先减掉一点，再加到另一项。移动多走一步，就要少带一张牌或少一点武力。'};
  },(s,k)=>adjust(s.values,k,min,max(s)),[['sub-2','从负重匀出 1 点'],['add-1','把这点加给速度'],['sub-1','把速度调回 3'],['add-2','留 4 点负重装物资']]);
};
const spawn=c=>walkthrough(()=>({room:''}),s=>{
  const id=s.room,other=id==='103'?'可可':id==='B303'?'北辰':'';
  return {html:'<div class="how-spawn tl-select">'+['103','B103','B303','B307','B402','B603'].map(r=>btn('room-'+r,r,r===id)).join('')+'</div>'+
    rows([1,'青空 · '+(id||'待选'),'战力 3',id==='103'?'10 → 8 血':'10 血'],
      [2,'可可 · 103','战力 5','10 血'],[3,'北辰 · B303','战力 3','10 血']),
    why:!id?'替青空选出生房。多人可以选同一间，移动前就要先结算出生战斗。':!other?'青空单独出生，保留 10 血。再试试 103 或 B303。':
      id==='103'?'撞上可可，战力差 5 − 3 = 2。青空剩 8 血，接下来抽第 1 轮顺位。':'青空与北辰同为战力 3，并列最高，两人都不扣血。'};
},(s,k)=>s.room=k.slice(5),[['room-B303','先看两人战力相同的结果'],['room-103','改去 103，比较战力差']]);

function chooseCard(c,tips){
  const turn=c.key==='turn';
  return walkthrough(()=>({chosen:-1}),s=>{
    const html='<div class="'+(turn?'how-trio':'how-jobs')+'">'+c.cards.map(([title,copy],i)=>{
      const header=turn?'<strong class="how-num">0'+(i+1)+'</strong>':'';
      const body=turn?'<p>'+copy+'</p>':'<span>'+copy+'</span>';
      const note=turn?'':programNames[title]?'节目名 · '+programNames[title]:recommendedJobs.includes(title)?'':'可选职业';
      const meta=note?'<small>'+note+'</small>':'';
      return btn('pick-'+i,header+'<b>'+title+meta+'</b>'+body,s.chosen===i);
    }).join('')+'</div>';
    return {html,why:tips[s.chosen]||c.why};
  },(s,k)=>s.chosen=Number(k.slice(5)),c.cards.map(([title],i)=>['pick-'+i,title]));
}
const turn=c=>chooseCard(c,[
  '青空抽到第 3 位。他想先去拿枪，可以向第 1 位的可可提出换位。',
  '青空从 103 去 B107。移动和拿到的武器暂时保密，投毒气票后结束行动。',
  '所有人走完才比较同房战力。先行动能先拿牌，不能保证房间里最后只有自己。'
]);

const trade=c=>walkthrough(()=>({choice:''}),s=>{
  const yes=s.choice==='accept';
  return {html:rows([1,'01 青空','想先去武器库',yes?'第 3 → 第 1':'第 3 位'],
    [2,'02 可可','收到换位请求',yes?'第 1 → 第 3':'第 1 位'])+
    strip(btn('reject','拒绝',s.choice==='reject'),btn('accept','同意换位',yes)),
    why:yes?'双方同意，青空先行动。座号仍是 01，改变的只有行动顺位。':s.choice?'可可拒绝了请求，两人的顺位都不变。':c.why};
},(s,k)=>s.choice=k,[['reject','可可拒绝，观察顺位'],['accept','换成双方同意']]);

const weapons=['刀','手枪','霰弹枪','刀'];
const action=c=>({
  init:()=>({moved:0,back:-1,vote:''}),
  view(s){
    const weapon=weapons[s.back];
    const route=strip(btn('step-1','103 → B106',s.moved>0,s.moved>0),btn('step-2','B106 → B107',s.moved===2,s.moved!==1));
    const cards='<div class="tl-deck">'+weapons.map((w,i)=>btn('back-'+i,
      s.back===i?thumbnail(w)+'<b>'+w+'</b>':'<i>'+(i+1)+'</i>',s.back===i,s.moved!==2||!!weapon,'第 '+(i+1)+' 张武器牌')).join('')+'</div>';
    const vote=strip(...['B2','B3','B6'].map(n=>btn('vote-'+n,n,s.vote===n,!weapon)));
    return {html:'<div class="tl-trip"><div><b>① 逐间移动</b>'+route+'</div><div><b>② 抽一张武器</b>'+cards+'</div><div><b>③ 投一票</b>'+vote+'</div></div>',
      why:!s.moved?'青空从 103 出发。沿楼梯下到 B106，再走进 B107 武器库，共用 2 步。':s.moved===1?'已走 1 步。再向右走一步，就到武器库。':
        !weapon?'到达 B107。这里最多抽两张，本例只拿一张。任选一张牌背翻开。':
        '青空拿到'+weapon+'，战力变为 '+(weapon==='霰弹枪'?7:5)+'。'+(s.vote?'已投给 '+s.vote+'。结束行动后，不能再向还没行动的人交流线索。':'投给还没有毒气的楼层。')};
  },
  act(s,k){
    if(k==='step-1'&&!s.moved)s.moved=1;
    if(k==='step-2'&&s.moved===1)s.moved=2;
    if(k.startsWith('back-')&&s.moved===2&&s.back<0)s.back=Number(k.slice(5));
    if(k.startsWith('vote-')&&s.back>=0)s.vote=k.slice(5);
  },
  next:s=>s.moved===0?['step-1','沿楼梯下到 B106']:s.moved===1?['step-2','向右走到 B107']:s.back<0?
    ['back-1','翻开一张武器牌']:!s.vote?['vote-B6','选 B6 投票']:null
});
const resolve=c=>walkthrough(ctx=>({part:-1,weapon:weapons[ctx.back]||'手枪',vote:ctx.vote||'B6'}),s=>{
  const strength=s.weapon==='霰弹枪'?7:5;
  const damage=strength===7?0:s.weapon==='刀'?7:2;
  const life=8-damage;
  const hints=[
    '所有人都结束行动。青空停在 B107，已有 8 血，拿着'+s.weapon+'。武器库没有额外结算效果。',
    '青空拿'+s.weapon+'，战力 '+strength+'。对手持枪、战力 7。'+(damage===0?'并列最高都免伤。':damage===7?'青空无枪被压制，扣满 7 血。':'青空也持枪，只扣差值 7 − 5 = 2 血。'),
    '武器库没有暗影，青空不会被吸血。','本轮没有火箭筒命中武器库。',
    '青空投给 '+s.vote+'。全场合计 B6 票数最高。B107 在 B1，不扣毒气伤害。',
    '这是第 1 轮，不必上交水粮。第 2 轮起，每缺一种扣 1 血。','青空没用药，生命保持在 '+life+' 点。','结算结束还有 '+life+' 血，仍然存活。下轮从 B107 出发，重抽顺位。'
  ];
  const effects=['停在 B107','8 → '+life+' 血','没有暗影','未被击中','B6 中毒','首轮免交','没用药',life+' 血存活'];
  const html='<div class="how-order tl-select">'+['房间效果','战斗与乱斗','暗影吸血','火箭筒','毒气','水粮','道具与恢复','生死判定'].map((name,i)=>
    btn('part-'+i,'<b>0'+(i+1)+'</b>'+name+'<span>'+effects[i]+'</span>',i===s.part)).join('')+'</div>';
  return {html,why:hints[s.part]||'点任一步查看原因。青空带着'+s.weapon+'和 8 血参加结算，最终还剩 '+life+' 血。'};
},(s,k)=>s.part=Number(k.slice(5)),Array.from({length:8},(_,i)=>['part-'+i,'查看第 '+(i+1)+' 步']));

const jobTips={
  items:[
    '对手持枪战力 8。你武力 4，拿刀后战力 6。普通玩家扣 8 血，雇佣兵的刀算枪，只扣 2 血。',
    '负重 4，开局 3 根金条已占 3 点。再拿一瓶水就满了。',
    '选 3、4、5 三张果汁效果卡，只会随机增加武力、速度或负重，不会丢掉道具。',
    '负重 4 且已满，猎犬不能再带回一张牌。先腾出一个位置再派它出发。'],
  route:[
    '私家侦探速度只有 2，也可以直接跟踪远处玩家。确认移动后便错过发动时机。',
    '目标速度只有 2，但到指定房间的普通路径有 4 步，仍在催眠的 5 步限制内。',
    '黑客关闭 B204 后，其他人仍能走进餐厅，但不能靠餐厅免交水粮。'],
  influence:[
    '9 人局基础 1 票，加上 8 × 2 张额外票，意见领袖共 17 票。',
    '预言家同时选 3 人只算 1 次。若命中 2 人且自己仍活着，得到 4 点基因并最多回 2 血。',
    '第 4 轮毒伤为 3。加强新毒区就扣 5，改为保护旧毒区的一间房，那间房只扣 1。'],
  death:[
    '受赠者有 3 点武力、1 点速度和 6 点负重。只能选择转出 1 点武力或负重。',
    '携带者和另外两名存活者同房，常规结算时另外两人各额外扣 2 血、各叠 1 层感染。',
    '同房只有一名暗影和暗影使者，吸血量为 0。别处的暗影吸到血仍能让使者回血。',
    '本轮有两人变成暗影，存活的入殓师负重加 2，仍然最多拿 1 张遗物。']
};
const jobs=c=>chooseCard(c,jobTips[c.key]);
const rankings=c=>{
  const gold=c.key==='gold',all=c.key==='all';
  const names=['青空','可可',all?'北辰':gold?'北辰':'松子'];
  const defaultValues=gold?[0,2]:all?[3,5,7]:[5,5,3];
  const max=gold?[3,3]:[10,10,10],min=[0,0,0];
  return walkthrough(()=>({values:[...defaultValues]}),s=>{
    const values=s.values;
    const entries=names.map((name,i)=>{
      const shadow=all||gold&&i===2;
      const base=[9,8,0][i];
      const score=gold?Math.min(10,base+(values[i]||0)):values[i];
      const detail=all?'上轮 '+score+' 血':gold?shadow?'0 血，不能兑换':base+' 血 + '+values[i]+' 金条 → '+score+' 血':'8 血 · 武力 '+score;
      return {i,name,detail,score,shadow};
    }).sort((a,b)=>b.score-a.score);
    let position=1;
    const board=rows(...entries.map(({i,name,detail,score,shadow},j)=>{
      if(j&&entries[j-1].score!==score)position=j+1;
      return [!gold&&!all&&i===2?4:i+1,name,detail,'第 '+position+' · '+(10-position)+' 分',shadow];
    }));
    const first=entries.filter(p=>p.score===entries[0].score).map(p=>p.name);
    return {html:counts(names.slice(0,values.length).map(n=>n+(gold?'金条':all?'上轮血量':'武力')),values,min,max)+board,
      why:(!s.step?c.why:first.join('、')+(first.length>1?'并列第一。':'第一。')+
      (gold?'存活者末轮每根金条回 1 血，上限 10 血。同血量时本例假设武力相同。':all?'全员暗影只看上一轮生命。':'同血量比武力，完全相同就共享名次。'))};
  },(s,k)=>adjust(s.values,k,min,max),gold?[['sub-1','少留一根金条，比较名次'],['add-1','再兑换一根金条']]:
    all?[['add-1','增加可可上轮的血量'],['add-1','两人上轮血量相同'],['sub-1','比较排名变化'],['sub-1','还原原来的血量']]:
      [['sub-0','青空少 1 点武力'],['add-0','两人再次并列']]);
};
const base={goal:{win,genes,spawn},round:{turn,trade,action,resolve}};
export function activityFor(id,c){
  if(c.activity)return c.activity;
  if(id==='jobs')return jobs(c);
  if(id==='ranking')return rankings(c);
  return base[id][c.key](c);
}
