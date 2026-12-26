import {btn,esc,done} from './shared.js';
import {name} from './routes.mjs';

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
  if(s.phase!=='turn')return '';
  if(x.gift&&!x.gift.stat&&(s.current!==x.seat||done(s)))return bar(key('donate','收到赠礼 · 选择转移基因','people'));
  if(s.current!==x.seat||done(s))return '';
  if(l?.choose?.length||l?.gold)return bar(key('bag',l.gold?'金条兑换 · 选 1 张':'选留道具 · 最多 2 张','list'));
  if(x.over)return bar(key('bag','整理背包 · 超重 '+(x.weight-x.load)+' 点','list'));
  if(!p.moved){
    const spy=x.job==='私家侦探'&&!x.shadow&&!x.forced&&!p.track&&!(x.used?.track>=3)&&s.players.some(q=>q.seat!==x.seat&&!x.targeted?.includes(q.seat));
    return spy?key('skill','改用跟踪','skill','secondary spy-action'):'';
  }
  if(!x.shadow&&!p.vote&&c.hazards.length<9)return bar(key('vote','选择毒气楼层 · '+p.weight+' 票','notice'));
  return bar(key('done','我已完成','check'));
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
  const missed=l?.canDraw&&!x.shadow;
  return '<div class="turn-check">'+values.map(([k,v])=>'<div><span>'+k+'</span><b>'+esc(v)+'</b></div>').join('')+
    '</div>'+(missed?'<p class="caution">还可抽 '+l.limit+' 张，提交即放弃。</p>'+btn('bag','去抽卡','primary','list'):'')+
    '<div class="actions">'+btn('close','返回','secondary')+btn('doneOK',missed?'跳过抽卡并提交':'确认提交',missed?'secondary':'primary')+'</div>';
}
