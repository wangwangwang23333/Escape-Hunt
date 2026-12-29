import {discussionSeconds,actionSeconds,inRange} from './match-clock.js';

export const isStarDiscussion=stage=>stage==='free'||stage==='discuss';
export const starTimeRange=Object.freeze({min:0,max:3600});

// A zero duration disables that stage's clock. Only discussions can auto-advance.
export const defaultStarRules=Object.freeze({
  freeSeconds:discussionSeconds, discussSeconds:discussionSeconds, initialGold:100, actionPoints:4,
  bidSeconds:actionSeconds, orderSeconds:actionSeconds, mineSeconds:actionSeconds,
  claimSeconds:120, shopSeconds:actionSeconds
});
const ruleKeys=Object.keys(defaultStarRules);
const durations=ruleKeys.filter(key=>key.endsWith('Seconds'));
export const goldRange=Object.freeze({min:0,max:999});
export const actionPointRange=Object.freeze({min:1,max:8});
export function validStarRules(rules){
  return rules!==null&&typeof rules==='object'&&!Array.isArray(rules)&&
    Object.keys(rules).length===ruleKeys.length&&ruleKeys.every(key=>Object.hasOwn(rules,key))&&
    durations.every(key=>inRange(rules[key],starTimeRange))&&
    inRange(rules.initialGold,goldRange)&&inRange(rules.actionPoints,actionPointRange);
}

// Shared by the game engine, the shop and the rulebook.
export const ITEMS={
  matrix:{name:'矩阵地雷',price:20,stock:5,text:'圈出 2×2 区域，跳过已有领地，踩中任一覆盖格就引爆整枚。'},
  chase:{name:'追击地雷',price:30,stock:4,text:'先在空格埋雷，再锁定一格领地，踩中雷时目标也会变回无主格。'},
  spore:{name:'孢子地雷',price:40,stock:3,text:'孢子按普通雷处理，留到下一轮埋雷开始时向周围空格扩散一次。'},
  purge:{name:'净化地雷',price:50,stock:2,text:'踩中才会净化周围八格，普通雷、特殊雷和已占领地都会被清空。'},
  defuse:{name:'排雷手',price:30,stock:5,text:'本人踩到的格子里只有普通雷时，用一名排雷手拆掉全部雷并占格。'},
  car:{name:'冲锋车',price:40,stock:4,text:'从任意空格派车探路，不占格也不扣行动点。遇雷损失车辆，否则须走完。'},
  lens:{name:'透视仪',price:50,stock:3,text:'首格未踩雷，此后每走一步前可公开查看一个上下左右相邻格的雷数。'},
  robot:{name:'扫雷机器人',price:60,stock:2,text:'公开选一行或一列，清除普通雷和孢子，其他特殊雷仍留在原地。'},
  radar:{name:'探测雷达',price:70,stock:1,text:'在自己埋雷时私下查看全图雷数，不能分辨雷种和雷主，用后消耗。'}
};
export const coord=i=>String.fromCharCode(65+i%12)+(1+Math.floor(i/12));
export function neighbors(i){
  return [i-12,i+12,i-1,i+1].filter(j=>j>=0&&j<144&&Math.abs(j%12-i%12)<=1);
}
// Mine effects and the finalized replay must use the same eight neighbors.
export function around(i){
  return [i-13,i-12,i-11,i-1,i+1,i+11,i+12,i+13].filter(j=>j>=0&&j<144&&Math.abs(j%12-i%12)<=1);
}
export const ordinary=mine=>mine.kind==='normal'||mine.kind==='spore';
export const swept=(mine,axis,line)=>ordinary(mine)&&
  (axis==='row'?Math.floor(mine.cells[0]/12):mine.cells[0]%12)===line;
export function carOptions(board,path){
  const open=i=>!board[i]&&!path.includes(i);
  const adjacent=path.length?neighbors(path.at(-1)).filter(open):[];
  return adjacent.length?adjacent:board.flatMap((_,i)=>open(i)?[i]:[]);
}
export const square=i=>Number.isInteger(i)&&i>=0&&i<132&&i%12!==11?[i,i+1,i+12,i+13]:[];
export const stageNames={free:'自由交流',bid:'竞拍控制权',order:'安排行动顺序',mine:'秘密埋雷',discuss:'埋雷后讨论',claim:'公开占领',shop:'购买道具',ended:'最终结算'};
export const starStage=g=>g.stage==='order'?'安排'+({mine:'埋雷',claim:'占领',shop:'购买'})[g.next]+'顺序':stageNames[g.stage];
