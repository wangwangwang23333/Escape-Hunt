import {btn,esc,icon,publicJobTag} from './shared.js';

// Short, seat-facing instructions. Keep the unabridged §3.2 text in the
// same card. Counters, targets and outcomes always come from the seat.
export const skills={
  '暗影使者':{when:'自动',effect:'免疫暗影吸血。暗影每吸走别人 1 血，你回 1 血。'},
  '富豪':{when:'开局',effect:'自带 3 根金条，占 3 点负重。',note:'可抽卡的房间用 1 根挑 1 张非金条道具，金库、垃圾场除外。末轮存活才兑换，每根回 1 血，最多 10 血。'},
  '雇佣兵':{when:'自动',effect:'刀、手枪、霰弹枪不占负重。刀算枪，每把加 2 战力。',note:'战力最高或并列最高时，可压制落后的无枪者。持枪落后只扣战力差。'},
  '驯兽师':{when:'自己行动时',action:'派猎犬',key:'dog',limit:4,effect:'武力、负重各 +1。派猎犬去 5 步内的其他物资房，随机取 1 张道具。',note:'空投按 1 份带回。猎犬不走捷径，空手也耗 1 次。'},
  '催眠师':{when:'自己行动时',action:'催眠',key:'hypnosis',limit:4,effect:'让尚未移动的玩家前往指定房间，也可选自己。目标抵达后，结算时回 1 血。',note:'无视速度，不走捷径。超出 5 步或让复活者留在原房，失败也计次。每人限被催眠 1 次。'},
  '黑客':{when:'自己行动时',action:'封房或远程',effect:'秘密关闭一间房的功能，本轮任何人都无法在该房抽卡或触发效果。可远程使用基因库、控制室或操作室。',note:'封房、远程各限 1 次，可以在同一轮使用。'},
  '意见领袖':{when:'讨论',action:'排顺位',effect:'抽卡后由你决定行动顺序。额外毒气票数为其他玩家人数 × 2。'},
  '饮品师':{when:'移动后或道具确认时',action:'安排果汁',effect:'自带 2 瓶果汁，果汁不占负重。每瓶可投骰，或选 3 张不同的效果卡随机抽 1 张。',note:'可给自己或其他存活玩家喝，同一人一轮能喝多瓶。'},
  '入殓师':{when:'自动',effect:'每有一人变成暗影，负重永久 +1。遗物入库前，你每轮最多随机拿 1 张。'},
  '私家侦探':{when:'移动前',action:'跟踪',key:'track',limit:3,effect:'用跟踪代替移动，直达另一名玩家所在的房间。照常抽卡、使用房间功能。',note:'同一人只能跟踪 1 次。被催眠时不能跟踪，复活当轮不能留在原房。'},
  '预言家':{when:'自己行动时',action:'死亡预告',key:'predict',limit:6,effect:'秘密预告本轮谁会变成暗影。若你存活，每猜中一人回 1 血，得 2 点基因。',note:'每轮 1 次，可多选。奖励点数公开分配。'},
  '病毒携带者':{when:'自动',effect:'同房还有几名存活玩家，他们就各扣几血，各叠 1 层感染。',note:'出生战斗只叠感染。感染者变成暗影时，若你存活，按其感染层数回血。'},
  '慈善家':{when:'自己行动时或全员完成后',action:'赠送道具',effect:'房主开始结算前，送出 1 张道具，对方选 1 点基因公开转给你。战斗前交付。',note:'每轮 1 张，同一人整局限收 1 次。收礼后可暂时超重。暗影期间不计漏送。'},
  '化学家':{when:'自己行动时',action:'调节毒气',effect:'本轮新毒区伤害 +2，或选一间已有毒气的房间，伤害 −2，最低为 0。'}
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
  const count=info.limit&&!shadow?'<em>'+(opening?'每局 '+info.limit+' 次':left?'剩 '+left+' 次':'次数用完')+'</em>':'';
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
