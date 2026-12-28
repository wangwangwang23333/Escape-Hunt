import {padLoot,skillOptions} from './play.js';
import {pileLabel} from './cards.js';
import {btn,esc,done} from './shared.js';
import {name} from './routes.mjs';
import {forecastsLeft} from './role-limits.js';

// Only the player's own screen can offer a skill. Reuse the form's exact
// eligibility so hidden rooms, other inventories and hidden roles stay hidden.
export function opportunity(s,step,selection){
  const x=s.sheet;
  if(!s.guided||!s.me||s.me==='host'||s.me==='screen'||!x||x.shadow)return;
  const p=x.plan,j=x.job;
  const prompt=(label,tip,act='skill')=>({label,tip,act});
  if(step==='items'){
    if(s.phase==='items'&&j==='饮品师'&&!selection?.juice&&!selection?.choices?.length&&
        skillOptions(s).action==='stageDrinks')
      return prompt('安排果汁','这轮不喝果汁，留在背包里？','stageDrinks');
    return;
  }
  if(s.phase!=='turn'||s.current!==x.seat||done(s)||x.over||x.loot?.choose?.length||x.loot?.gold)return;
  if(step==='move'){
    if(p.moved)return;
    if(j==='私家侦探'&&skillOptions(s).action)return prompt('改用跟踪','确认移动后，本轮不能再跟踪。');
    if(j==='催眠师'){
      const {people}=skillOptions(s);
      if(people?.length===1&&people[0]===x.seat)return prompt('催眠自己','只剩自己可选，移动后本轮无法催眠。');
    }
    return;
  }
  if(!p.moved)return;
  const {action}=skillOptions(s);
  if(!action)return;
  switch(j){
    case '慈善家':return prompt('去赠送','可等全员行动后、结算前再送。');
    case '化学家':return prompt('调节毒气','本轮还没调节毒气。');
    case '催眠师':return prompt('去催眠','仍有玩家可以催眠。');
    case '预言家':return prompt('死亡预告','剩 '+forecastsLeft(x)+' 人次，'+(s.round===s.rounds?'已是末轮。':'可留到下轮。'));
    case '驯兽师':return prompt('派猎犬','本轮还没派出猎犬。');
    case '黑客':
      if(p.block||p.remote)return;
      return prompt(x.used?.block?'远程执行':x.used?.remote?'关闭房间':'使用技能',
        x.used?.block?'还可以远程执行。':x.used?.remote?'还可以关闭房间。':'还可以封房或远程执行。');
    case '饮品师':
      if(!p.juice?.length&&(step==='bar'||!s.checks.itemStage))
        return prompt('安排果汁','还没安排果汁。','juice');
  }
}
export function skillCheck(s,choice,skip,label){
  return '<div class="turn-skill-check"><b>'+esc(s.sheet.job)+'</b><span>'+esc(choice.tip)+'</span></div>'+
    btn(choice.act,choice.label,'primary','skill')+
    '<div class="actions">'+btn('close','返回','secondary')+btn(skip,label,'secondary')+'</div>';
}
// One required action at a time. Loot, abilities and room effects stay optional.
export function actionBar(s){
  const x=s.sheet;
  if(!x||!s.guided||s.me==='host'||s.me==='screen'||!s.me)return '';
  const c=s.checks, p=x.plan, l=x.loot;
  const key=(act,label,glyph,style='primary')=>btn(act,label,style,glyph);
  const bar=action=>'<div class="turn-action">'+action+'</div>';
  if(s.phase==='talk'&&!s.initiative?.pending){
    if(s.round===1&&!c.opening&&!x.ready)return bar(key('build','选出生地 · 分配 10 点','map'));
    if(x.points&&!x.shadow)return bar(key('bonus','分配 '+x.points+' 点奖励','plus'));
    if(x.over&&l?.canDiscard)return bar(key('bag','整理背包 · 超重 '+(x.weight-x.load)+' 点','list'));
    if(!x.shadow&&!c.openingPending&&x.makeup?.stage==='receive'&&!x.makeup.stat)
      return bar(key('makeupStat','收到补送 · 选择转移基因','people'));
  }
  // Preserve the leader's order decision even without a discussion window.
  if(s.phase==='talk'&&x.job==='意见领袖'&&!p.orderSet&&skillOptions(s).action==='order')
    return bar(key('order','决定本轮顺位','skill'));
  if(s.phase==='talk'&&s.discussion){
    const {confirmed,total}=s.discussion,ready=confirmed.includes(x.seat);
    const label=(ready?'撤回':'结束讨论')+' · '+confirmed.length+'/'+total;
    return bar(key('discussion',label,ready?'back':'check',ready?'secondary discussion-ready':'primary'));
  }
  if(s.phase!=='turn')return '';
  if(s.giftDecision)return bar(key('passGift','本轮不送','','secondary')+key('skill','赠送道具','skill'));
  if(x.job==='慈善家'&&done(s)&&!x.plan.passGift&&skillOptions(s).action)
    return bar(key('skill','结算前赠送道具','skill'));
  if(x.gift&&!x.gift.stat&&(s.current!==x.seat||done(s)))return bar(key('donate','收到赠礼 · 选择转移基因','people'));
  if(s.current!==x.seat||done(s))return '';
  if(l?.choose?.length||l?.gold)return bar(key('bag',l.gold?'金条兑换 · 选 1 张':'选留道具 · 最多 2 张','list'));
  if(x.over)return bar(key('bag','整理背包 · 超重 '+(x.weight-x.load)+' 点','list'));
  if(!p.moved){
    const choice=opportunity(s,'move');
    return choice?key('skill',choice.label,'skill','secondary spy-action'):'';
  }
  const choice=opportunity(s,'bar');
  const skill=choice?key(choice.act,choice.label,'skill','secondary turn-skill'):'';
  if(!x.shadow&&!p.vote&&c.hazards.length<9)return bar(skill+key('vote',(choice?'毒气票 · ':'选择毒气楼层 · ')+p.weight+' 票','notice'));
  return bar(skill+key('done','我已完成','check'));
}
export function endChoices(s){
  const x=s.sheet, p=x.plan, l=x.loot;
  const dest=[x.location,name(x.location)].filter(Boolean).join(' ');
  const values=[['终点',dest]];
  if(!x.shadow){
    values.push(['毒气票',p.vote?p.vote+' · '+p.weight+' 票':'无可投楼层']);
    if(p.rocket)values.push(['火箭筒',[p.rocket,name(p.rocket)].filter(Boolean).join(' ')]);
    if(p.gift)values.push(['赠送',p.gift.to+' 号 · '+p.gift.item]);
    if(p.juice?.length){
      const bySeat=new Map();
      for(const {to} of p.juice)bySeat.set(to,(bySeat.get(to)||0)+1);
      values.push(['果汁目标',[...bySeat].map(([seat,n])=>seat+' 号 × '+n+' 瓶').join('、')]);
    }
    if(p.forecast?.length)values.push(['死亡预告',p.forecast.length+' 人']);
    const items=p.use.filter(item=>item!=='果汁'||!p.juice?.length);
    if(items.length)values.push(['预选道具',[...new Set(items)].map(item=>{
      const n=items.filter(v=>v===item).length;
      return n>1?item+' × '+n:item;
    }).join('、')]);
  }
  const choice=opportunity(s,'done');
  const pad=padLoot(s);
  const draw=l?.canDraw&&!x.shadow;
  const stock=pileLabel(s);
  const full=pad?.full&&!pad.drops.length;
  const missed=draw||!!pad&&!full;
  const skip=choice?(missed?'跳过两项并提交':'跳过技能并提交'):
    draw?'跳过抽卡并提交':missed?'跳过物资并提交':'确认提交';
  const reminder=pad?'<div class="caution turn-loot'+(full?' is-full':'')+'">'+pad.hints.map(([label,items])=>
    '<div><b>'+esc(label)+'</b><span>'+esc(items)+'</span></div>').join('')+'</div>':
    draw?'<p class="caution">'+(stock?stock+'，':'')+'还可抽 '+l.limit+' 张。</p>':'';
  const inspect=full?btn('bag','整理背包','secondary','list'):
    missed?btn('bag',pad?'检查物资':'去抽卡','primary','list'):'';
  return '<div class="turn-check">'+values.map(([k,v])=>'<div><span>'+k+'</span><b>'+esc(v)+'</b></div>').join('')+
    '</div>'+(choice?'<div class="turn-skill-check"><b>'+esc(x.job)+'</b><span>'+esc(choice.tip)+'</span></div>':'')+
    reminder+
    (choice||inspect?'<div class="turn-optional">'+inspect+
      (choice?btn(choice.act,choice.label,'primary','skill'):'')+'</div>':'')+
    '<div class="actions">'+btn('close','返回','secondary')+btn('doneOK',skip,missed||choice?'secondary':'primary')+'</div>';
}
