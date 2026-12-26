import {btn,esc,icon,publicJobTag} from './shared.js';

// Short, seat-facing instructions. Keep the unabridged §3.2 text in the
// same card. Counters, targets and outcomes always come from the seat.
export const skills={
  '暗影使者':{when:'自动',effect:'暗影吸不到你的血。暗影每吸走别人 1 血，你就回 1 血。'},
  '富豪':{when:'开局',effect:'自带 3 张金条，占 3 点负重。',note:'可用金条挑选道具，末轮存活时每张换 1 血。'},
  '雇佣兵':{when:'自动',effect:'刀、手枪和霰弹枪不占负重。你的刀视同手枪，可触发枪械压制。'},
  '驯兽师':{when:'自己行动时',action:'派猎犬',key:'dog',limit:4,effect:'武力、负重各 +1。派猎犬去 5 步内的其他物资房，随机取 1 份。',note:'不走捷径。空房、房间关闭或超重也会消耗次数。'},
  '催眠师':{when:'自己行动时',action:'催眠',key:'hypnosis',limit:4,effect:'指定一名尚未移动的玩家，强制其前往你选的房间。可选自己。抵达后，目标在结算时回 1 血。',note:'不看速度，不走捷径。超过 5 步会失败，仍计次。每人只能被催眠 1 次。'},
  '黑客':{when:'自己行动时',action:'使用技能',effect:'秘密关闭一间房，本轮不能抽卡或触发其功能。也可远程使用基因库、控制室或操作室。',note:'封房、远程各限 1 次，可以在同一轮使用。'},
  '意见领袖':{when:'讨论',action:'排顺位',effect:'抽卡后由你决定行动顺序。额外毒气票数为其他玩家人数 × 2。'},
  '饮品师':{when:'移动后或道具确认时',action:'安排果汁',effect:'开局有 2 瓶果汁，果汁不占负重。可给自己或其他存活玩家喝。',note:'每瓶可投骰，也可先选 3 张不同的效果卡，再随机抽 1 张。'},
  '入殓师':{when:'自动',effect:'每有一人变成暗影，你的负重上限就永久 +1。',note:'遗物送进停尸间前，你随机获得其中 1 张，每轮最多 1 张。'},
  '私家侦探':{when:'移动前',action:'跟踪',key:'track',limit:3,effect:'放弃本轮移动，直接跟到另一名玩家所在的房间。到达后可用房间功能和抽卡。',note:'每人限跟踪 1 次，被催眠时不能跟踪。'},
  '预言家':{when:'自己行动时',action:'死亡预告',key:'predict',limit:6,effect:'秘密预告谁会变成暗影。若你存活，每命中一人回 1 血，得 2 点基因。',note:'每轮 1 次，可多选。奖励点数公开分配。'},
  '病毒携带者':{when:'自动',effect:'同房还有几名存活玩家，他们就各扣几血，各叠 1 层感染。出生战斗只叠标记。',note:'感染者变成暗影时，若你存活，按他的感染层数回血。'},
  '慈善家':{when:'行动时预约',action:'赠送道具',effect:'结算时送出 1 张道具。对方必须选 1 点基因，公开转给你。',note:'每人限收 1 次。对方可以暂时超重。'},
  '化学家':{when:'自己行动时',action:'调节毒气',effect:'本轮可让新毒区伤害 +2，或让一间已有毒气的房间伤害 −2，最低为 0。'}
};

// A custom name in a manual game may have no matching rule.
export function jobButton(job){
  if(!Object.hasOwn(skills,job))return '';
  const title=esc(job);
  return btn('jobInfo',title+icon('next'),'seat-job','',
    'data-id="'+title+'" aria-label="查看'+title+'技能" aria-haspopup="dialog"');
}

// The target and the reference are siblings. Reading a rule must never
// toggle a checkbox, change the selected seat or submit the form.
export function jobTarget(s,player,control){
  const tag=publicJobTag(s,player,jobButton);
  return tag?'<div class="job-target">'+control+tag+'</div>':control;
}

export function skillCard(job,original,{opening=false,used={},shadow=false}={}){
  const info=skills[job];
  if(!info)return '<div class="skill-blurb">'+esc(original)+'</div>';
  const status=shadow?'暗影 · 暂停':info.when;
  const left=info.limit?Math.max(0,info.limit-(used[info.key]||0)):0;
  const count=info.limit&&!shadow?'<em>'+(opening?'每局 '+info.limit+' 次':left?'剩 '+left+' 次':'次数已满')+'</em>':'';
  return '<section class="role-skill'+(opening?' opening-skill':'')+'"><div class="role-when">'+icon('skill')+
    (opening?'':'<strong>'+esc(job)+'</strong>')+'<span>'+status+'</span>'+count+'</div>'+
    '<div class="role-effect">'+esc(info.effect)+'</div>'+
    (info.note?'<div class="role-limit">'+esc(info.note)+'</div>':'')+
    '<details class="role-rules"><summary>完整技能'+icon('down')+'</summary><p>'+esc(original)+'</p></details></section>';
}

export function skillReceipt(x,key){
  const text=x.plan.skillResults?.[key];
  if(!text)return '';
  const info=skills[x.job];
  if(!info?.limit)return text;
  const left=Math.max(0,info.limit-(x.used?.[key]||0));
  return text+' · '+(left?'剩 '+left+' 次':'次数用完');
}
