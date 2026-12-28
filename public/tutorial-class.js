import {activityFor} from './tutorial-live.js';
import {lessons} from './tutorial-steps.js';
import {esc,icon,num} from './shared.js';
import {combatLesson} from './tutorial-combat.js';
import {exploreLesson,gearLesson} from './tutorial-explore.js';
import {gasLesson,shadowLesson} from './tutorial-survival.js';

const scene=(key,label,cards=[],why='')=>({key,label,cards,why});
const roles=(...rows)=>rows;
const goal={
  id:'goal',group:'开局',title:'怎样赢下这局？',chapters:['1','2','5','17'],
  intro:'每人从 10 血开始，在九层楼里秘密移动、搜集物资。结算第 8 步仍是 0 血就会变成暗影，还能靠吸血复活。',
  cases:[
    {key:'win',label:'胜利条件',hero:
      '<div class="how-hero"><div><h2>只剩你活着，直接获胜</h2><p>先检查死亡和复活，再统计存活人数。</p>'+
      '<h2>打满设定轮数，比剩余生命</h2><p>同血量比武力。全员变成暗影时，改比上一轮生命。</p></div><img alt="" src="/team.png"></div>'
    },
    scene('genes','基因分配'),
    scene('spawn','出生撞房')
  ]
};
const round={
  id:'round',group:'流程',title:'一轮游戏怎么走？',chapters:['5','6','7','8','16'],
  intro:'每轮先抽顺位卡，再讨论、秘密行动、统一结算。01 号青空在出生战斗中掉了 2 血，带着剩下的 8 血进入第 1 轮。',
  cases:[
    scene('turn','一轮全貌',[
      ['自由阶段','抽顺位、谈条件、交换道具或顺位，检查负重。'],
      ['行动阶段','轮到你时秘密移动，使用房间和技能，投票选毒气楼层。'],
      ['结算阶段','一起看伤害，按提示交水粮、用药，最后检查生死。']],
      '例如你先进入武器库，后面的人仍能来同一间房。等所有人行动完，才知道会不会交战。'),
    scene('trade','自由阶段',[],
      '可以交换顺位和道具，不能交易生命、基因或位置。口头线索可能是假的，交易要双方同意。'),
    scene('action','秘密行动'),
    scene('resolve','八步结算')
  ]
};
const jobs={
  id:'jobs',group:'职业',title:'职业改变了哪些规则？',chapters:['3','15.2'],
  intro:'点职业卡看技能示例。默认按座位公开职业。推荐配置包含 9 个职业，10 人时自动加入催眠师。房主可在「对局设置」中自选职业。',
  cases:[
    scene('items','装备与物资',roles(
      ['雇佣兵','刀、手枪和霰弹枪不占负重。刀按手枪判定，仍然只加 2 战力。'],
      ['富豪','开局就有 3 根金条，来自金库和大仓库。金条占用 3 点负重。'],
      ['饮品师','开局有 2 瓶果汁，果汁不占负重。每轮给每人最多 1 瓶，可选自己。每瓶能先选 3 种效果再随机抽 1 种。'],
      ['驯兽师','武力和负重各加 1。可派猎犬到普通通路 5 步内的其他有库存房间取 1 张牌，空投也只取 1 张。全局 2 次。']),
      '同样拿一把刀，普通玩家可能被枪械压制，雇佣兵却算持枪。战力落后时，雇佣兵只扣差值。'),
    scene('route','路线与房间',roles(
      ['私家侦探','移动前可放弃正常移动，跟踪一名玩家到其房间。每人限跟踪 1 次，全局 3 次，被催眠时不能用。'],
      ['催眠师','指定一名存活者走到目标房间。普通路径 5 步内可达才成功，成功者结算回 1 血。每人限 1 次，全局 4 次。'],
      ['黑客','第 2 轮起，地图显示各房上轮库存。能秘密封房或远程使用基因库、控制室、操作室之一。封房、远程各限 1 次，可同轮使用。']),
      '正常的餐厅可以免交水粮。黑客若关闭餐厅，仍能走进去，但本轮不能靠它免交。'),
    scene('influence','投票与预告',roles(
      ['意见领袖','能决定顺位。每有 1 名其他玩家就多 2 票。9 人局加上自己的 1 票，合计 17 票。'],
      ['预言家','整局 3 人次，每轮可一次预告多人。猜错也消耗名额。若你存活，每命中 1 人得 2 点基因并回 1 血。'],
      ['化学家','本轮可让一个已中毒房间少受 2 点毒伤，最低为 0。也可以让本轮新毒区多造成 2 点伤害。']),
      '一次选 2 人，整局还剩 1 个名额。若这 2 人都变成暗影且你仍活着，就获得 4 点基因，最多回 2 血。'),
    scene('death','交换与生死',roles(
      ['慈善家','每轮行动时，可选一名排在你之前且已完成行动的存活玩家。对方交 1 张原有的非垃圾牌。确认后立即换牌，只有你可额外使用新牌一次。无牌则失败，同一人整局限成功 1 次。'],
      ['病毒携带者','出生战斗不感染。首轮移动后只叠标记。第 2 轮起，同房另有几名存活者，他们就各扣几血、叠 1 层感染。感染者死亡时，若你存活则按层数回血。'],
      ['暗影使者','免疫吸血。本轮全场实际被吸走至少 2 血时回 1 血，每轮最多回 1 血。'],
      ['入殓师','每新增 1 名暗影，负重永久加 1。遗物入库前可随机取得 1 张，每轮最多 1 张。']),
      '同轮有 2 人变为暗影，存活的入殓师负重加 2，但这轮仍然最多拿 1 张遗物。')
  ]
};
const ranking={
  id:'ranking',group:'终局',title:'最后怎么排名？',chapters:['17'],
  intro:'末轮也先复活，再兑换金条。存活者排在暗影前，先比生命，再比武力。暗影之间比生前武力。所有人都变成暗影时，改比上一轮生命。',
  cases:[
    scene('gold','末轮兑金条',[],
      '第 6 轮先判死亡，再复活达标暗影。存活者每根金条补 1 血，最多补到 10 血。剩余金条不额外计分。'),
    scene('ties','同分排名',[],
      '金魔方积分等于 10 减名次。两人并列第一时，下一名是第三。比武力时不算武器加成。'),
    scene('all','全员暗影',[],
      '若本轮死亡和复活结算后无人存活，游戏结束。这时全员改比上一轮生命，不再比武力。')
  ]
};

const topic=(label,chapter)=>({...chapter,label});
export const topics=[
  topic('目标与开局',goal),topic('一轮流程',round),topic('战斗与乱斗',combatLesson),
  topic('移动与房间',exploreLesson),topic('抽卡与负重',gearLesson),topic('职业技能',jobs),
  topic('毒气与水粮',gasLesson),topic('暗影与复活',shadowLesson),topic('终局排名',ranking)
];
export const pages=topics.flatMap((chapter,section)=>chapter.cases.map((c,i)=>{
  const activity=activityFor(chapter.id,c);
  return {key:c.key,label:c.label,chapter,section,hash:chapter.id+(i?'/'+c.key:''),activity};
}));

// Keep links to individual hands-on tasks usable inside their own chapter.
// Room administration is outside the players' reading order.
const sections={
  goal:['setup','birth'],round:['order','trade','notes','done','settle','review'],
  combat:['battle','rocket'],movement:['move','special','room'],supplies:['draw','equip','bag','items'],
  jobs:['skill','gift','juice'],hazards:['vote','gas','rations'],shadows:['death','shadow','revive'],
  ranking:['final']
};
const tools={id:'host',label:'房主工具',cases:[]};
export const tasks=lessons.map(step=>{
  const chapter=topics.find(t=>sections[t.id].includes(step.id))||tools;
  return {chapter,section:topics.indexOf(chapter),hash:step.id,step,key:step.id,label:step.title,why:step.tip};
});
export const tasksFor=chapter=>tasks.filter(t=>t.chapter===chapter);
export const pageFor=hash=>pages.find(p=>p.hash===hash||p.chapter.id+'/'+p.key===hash)||tasks.find(t=>t.hash===hash);
export const siblings=p=>p.step?tasksFor(p.chapter):pages;
export function neighbor(p,delta){
  const list=siblings(p),adjacent=list[list.indexOf(p)+delta];
  if(adjacent)return adjacent;
  if(p.step){
    if(p.chapter===tools)return delta>0?pages[0]:null;
    return pages.find(q=>q.section===p.section+(delta>0?1:0))||pages[0];
  }
  return delta>0?pages[0]:null;
}
const link=(hash,text,cls='')=>'<button type="button" class="'+cls+'" data-page="'+hash+'">'+text+'</button>';
const topicNav=chapter=>'<nav class="how-topics" aria-label="规则主题">'+topics.map((t,i)=>
  '<button data-page="'+t.id+'"'+(chapter===t?' aria-current="step"':'')+'><span>'+num(i+1)+'</span>'+t.label+'</button>').join('')+'</nav>';

const titles={
  setup:'选出生地',birth:'出生战斗',order:'抽顺位',trade:'交易',notes:'笔记',done:'换人',settle:'结算',review:'复盘',
  battle:'比战力',rocket:'火箭筒',move:'选路线',special:'特殊通路',room:'用房间',equip:'查负重',draw:'翻牌',bag:'回收',
  items:'用道具',skill:'发动技能',gift:'强制交换',juice:'喝果汁',vote:'投票',gas:'查毒气',rations:'交水粮',
  shadow:'吸血',death:'遗物',revive:'复活',final:'看积分',lobby:'扫码入座',recovery:'回座与撤销'
};
function caseNav(page){
  const {chapter}=page;
  const tabs=[...pages.filter(p=>p.chapter===chapter),...tasksFor(chapter)];
  return '<div class="how-cases" role="group" aria-label="'+chapter.label+'案例">'+tabs.map(p=>
    '<button data-page="'+p.hash+'" aria-pressed="'+(p===page)+'"'+
    (p.step?' title="'+esc(p.label)+'" aria-label="'+esc(p.label)+'">'+icon('phone')+titles[p.hash]:'>'+esc(p.label))+'</button>'
  ).join('')+'</div>';
}
export function classHTML(page,view,chain=false){
  const {chapter,step}=page;
  const list=siblings(page),i=list.indexOf(page),next=neighbor(page,1);
  const nextName=next===pages[0]?'从头开始':next.chapter!==chapter?next.chapter.label:step?titles[next.hash]:next.label;
  const exercise='<section class="tutorial-pc" aria-label="大屏模拟"></section><section class="tutorial-phone" aria-label="手机模拟"></section>';
  const display=step?null:view||page.activity.view(page.activity.init());
  return topicNav(chapter)+'<article class="how-stage'+(step?' how-task':'')+'">'+
    '<div class="how-title"><h1>'+esc(step?step.title:chapter.title)+'</h1><button data-tour="related">'+icon('book')+'查原文</button></div>'+
    '<p class="how-intro">'+esc(step?step.rule:chapter.intro)+'</p>'+
    caseNav(page)+(step?'<div class="tour-tip" aria-live="polite"></div>':'')+
    (step?exercise:'<div class="how-example">'+display.html+'</div>'+
      '<div class="how-why" aria-live="polite">'+icon('skill')+'<span>'+esc(display.why)+'</span></div>')+'</article>'+
    '<footer class="how-controls">'+
      '<button data-tour="prev"'+(!neighbor(page,-1)?' disabled':'')+'>'+icon('back')+'上一页</button>'+
      '<button data-tour="try">重置</button>'+
      '<button data-tour="auto">'+icon('play')+'演示</button>'+
      '<label class="tour-chain"><input type="checkbox" id="chain"'+(chain?' checked':'')+'>连播</label>'+
      '<span class="how-progress">'+(step?chapter.label:(i+1)+' / '+list.length)+'</span>'+
      link(next.hash,esc(nextName)+icon('next'),'primary')+'</footer>';
}
