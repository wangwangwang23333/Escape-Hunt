// Shared copy for the draw, the live track, the history and the rules.
const instant = (name,text) => ({name,text,ongoing:false});
const ongoing = (name,text) => ({name,text,ongoing:true});

export const twists = Object.freeze({
  ribbon: instant('抢跑头条','率先过线的选手拿 2 颗铜星。'),
  ambulance: instant('担架漂移','全体起身，最后一名若在过线者身后，前进 2 格。'),
  spring: instant('弹簧板','落后过线者至少 4 格的选手都前进 3 格。'),
  wave: instant('人浪来啦','过线者身后的选手都前进 1 格。'),
  relay: instant('后排发糖','垫底的选手各拿 2 颗铜星，并列都算。'),
  confetti: instant('彩炮打偏了','过线者拿 1 颗铜星，然后绊倒。'),
  podium: instant('安慰大奖','总分最低的队伍各拿 2 颗铜星。'),
  tailwind: ongoing('垫底喷气包','垫底时，主移动多走 2 格。并列也算。'),
  drafting: ongoing('蹭个顺风车','前面 2 格内有人，主移动多走 2 格。'),
  odd: ongoing('单号快车','从奇数格出发，主移动多走 2 格。'),
  tiny: ongoing('小点也疯狂','主移动掷出 1 或 2 点，多走 3 格。'),
  brakes: ongoing('冠军包袱','独自领跑时，主移动少走 2 格。'),
  turbo: ongoing('终点开饭','从第 20 格起，主移动多走 2 格。')
});

export function twistHint(key){
  const card=twists[key];
  return '<b>'+card.name+'</b><span>'+(card.ongoing?'本场持续':'已结算')+' · '+card.text+'</span>';
}
