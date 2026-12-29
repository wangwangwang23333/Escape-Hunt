import {discussionSeconds} from './match-clock.js';

export const suits=['♠','♥','♣','♦'];
export const suitNames={'♠':'黑桃','♥':'红桃','♣':'梅花','♦':'方块'};
export const skillNames=['','鹰眼','尖刺','百毒不侵','基因突变','嗜血','两栖','寄生','大胃王','闪避','物种消亡',
  '巨大化','食腐','三头犬','狼王号召','替罪羊','剧毒','断尾','冬眠','森林权杖','天敌血统'];
export const stageNames={free:'自由阶段',first:'指定先手',hunt:'捕食',retry:'补问',extra:'额外捕食',
  goat:'替罪羊',dodge:'闪避',tail:'断尾',auction:'进化竞拍',move:'迁徙',ended:'终局'};
export const seconds={free:discussionSeconds,first:10,hunt:30,retry:15,extra:15,goat:8,dodge:8,tail:8,auction:10,move:10};
export const resultMs=3000;
export const cueMs=1800;
export const segments=[[2],[3],[4,5],[6,7]];
export function identities(count){
  const deck=suits.slice(0,Math.floor(count/3)).flatMap(s=>['K','Q','J'].map(rank=>s+rank));
  return deck.concat(Array(count-deck.length).fill('Joker'));
}
export function skillPool(round,count){
  const pools=[[1,2,3,4,5,16],[6,7,8,9,10,17,19],[11,12,13,14,15,18,20]];
  return pools[round-1].filter(id=>count>=9||![1,10].includes(id));
}
