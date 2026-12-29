import {discussionSeconds,inRange} from './match-clock.js';

export const suits=['♠','♥','♣','♦'];
export const suitNames={'♠':'黑桃','♥':'红桃','♣':'梅花','♦':'方块'};
export const skillNames=['','鹰眼','尖刺','百毒不侵','基因突变','嗜血','两栖','寄生','大胃王','闪避','物种消亡',
  '巨大化','食腐','三头犬','狼王号召','替罪羊','剧毒','断尾','冬眠','森林权杖','天敌血统'];
export const stageNames={free:'自由阶段',first:'指定先手',hunt:'捕食',retry:'补问',extra:'额外捕食',
  goat:'替罪羊',dodge:'闪避',tail:'断尾',waiting:'等待房主',auction:'进化竞拍',move:'迁徙',ended:'终局'};
export const seconds=Object.freeze({free:discussionSeconds,first:10,hunt:30,retry:15,extra:15,goat:8,dodge:8,tail:8,auction:10,move:30});
export const resultMs=3000;
export const cueMs=1800;
export const defaultForestRules=Object.freeze({autoAdvance:true,autoHunt:false,seconds,resultMs,cueMs});
// Captures and their skill decisions share the same timeout policy.
export function forestAutomatic(rules=defaultForestRules,stage,demo=false){
  if(stage==='result')return true;
  if(stage==='waiting'||stage==='ended')return false;
  return rules.autoAdvance&&(demo||rules.autoHunt||['free','auction','move'].includes(stage));
}
export function forestAutoStage(s){
  const {stage,people}=s.forest;
  return forestAutomatic(s.forestRules,stage,people.every(p=>p.bot));
}
export const timeRange=Object.freeze({min:1,max:3600});
export const animationRange=Object.freeze({min:500,max:10000});
const sameKeys=(obj,template)=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===Object.keys(template).length&&Object.keys(template).every(k=>Object.hasOwn(obj,k));
export function validForestRules(rules){
  return sameKeys(rules,defaultForestRules)&&typeof rules.autoAdvance==='boolean'&&typeof rules.autoHunt==='boolean'&&
    sameKeys(rules.seconds,seconds)&&Object.values(rules.seconds).every(n=>inRange(n,timeRange))&&
    [rules.resultMs,rules.cueMs].every(n=>inRange(n,animationRange)&&n%100===0);
}
export function validForestPrefs(prefs){
  return typeof prefs?.plaza==='boolean'&&Object.keys(prefs).every(k=>k==='plaza'||k==='forest')&&
    (!Object.hasOwn(prefs,'forest')||validForestRules(prefs.forest));
}
export const segments=[[2],[3],[4,5],[6,7]];
export function identities(count){
  const deck=suits.slice(0,Math.floor(count/3)).flatMap(s=>['K','Q','J'].map(rank=>s+rank));
  return deck.concat(Array(count-deck.length).fill('Joker'));
}
export function skillPool(round,count){
  const pools=[[1,2,3,4,5,16],[6,7,8,9,10,17,19],[11,12,13,14,15,18,20]];
  return pools[round-1].filter(id=>count>=9||![1,10].includes(id));
}

export function forestNext(waiting){
  const {stage,n,round}=waiting;
  const name=stage==='hunt'?n+' 点捕食':stageNames[stage];
  return '第 '+round+' 轮 · '+name;
}
