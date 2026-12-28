import {esc,icon,num} from './shared.js';
import {avatar,statusBadges} from './avatars.js';
import {miniMap} from './atlas.js';
import {effectHTML} from './effects.js';

// Four demonstration seats. Each scene illustrates one rule with a fresh,
// deterministic example. This module has no connection to a room.
export const phoneFirst=new Set(['order','trade','equip','gift','done','battle','gas','rations','items','juice','review','recovery']);
// Only show a host button for actions the host actually takes.
export const hostPrompts={
  lobby:['练习房已创建','打开投屏，邀请玩家扫码入座','投屏'],
  setup:['确认人员已到齐','练习局 4 人，开局准备 10 分钟','确认开始'],
  birth:['结算出生战斗','锁定初始加点和出生房？','结算并公示'],
  settle:['开始八步结算','先播放前 5 步，再开启手机操作。','开始结算'],
  rations:['确认水粮','按四位玩家提交的选择扣除水粮。','结算水粮'],
  items:['确认使用道具','按四位玩家提交的用量结算。','结算道具'],
  review:['确认本轮结算','进入第 3 轮，重新抽顺位卡？','确认进入第 3 轮']
};
const names=['青空','可可','北辰','松子'];
const examples={
  lobby:['准备建房','设置 4 个练习座位','房间 0486','3 / 4 就绪，等待 01 号','4 / 4 就绪，可以开始'],
  setup:['进入开局','先分配每人的职业','开局准备','3 / 4 已确认','4 / 4 已确认'],
  birth:['全员就绪','锁定出生房和基因','103 发生战斗','01 号生命 10 → 8，感染伤害从行动后算起'],
  order:['每人抽一张','抽完再开始讨论','抽卡进度','0 / 4 已抽','4 / 4 已抽，开始讨论'],
  trade:['自由讨论','顺位以双方确认后为准','本轮顺位','01 号排第 3 位','01 号与 02 号互换顺位'],
  equip:['负重检查','整理完背包后行动','等待玩家整理背包','还有 1 人待确认','全员就绪，轮到 01 号'],
  move:['第 1 位行动','01 号选择路线','01 号行动中','移动路线保密','移动完成，继续房间行动'],
  special:['通路图','查看楼层与通路','可跨层的装备','绳索可省去绕路，跨层仍计步'],
  room:['九层地图','每间功能房都有说明','201 基因库','武力、速度、负重各 +1'],
  draw:['01 号行动中','等待手机选牌','计时继续','等待 01 号选牌','已抽取物资，继续行动'],
  bag:['整理物资','回收装置每轮限一次','01 号行动中','超重时须先整理背包','回收完成，继续行动'],
  skill:['01 号行动中','留意技能发动时机','等待行动完成','等待 01 号安排技能','预选完成，第 7 步确认'],
  gift:['赠礼待确认','受赠者在手机上选择','核对转移进度','等待 02 号选择','02 号已选，结算时公开转移结果'],
  notes:['往轮记录','查看公开血量变化','第 1 轮回顾','02 号生命 10 → 8'],
  vote:['投票进行中','投票后还要点「我已完成」','01 号行动中','等待 01 号投票','本轮投票已提交，结算时公布毒区'],
  done:['01 号行动中','下一位是 03 号','本轮行动','等待 01 号完成','01 号完成，轮到 03 号'],
  settle:['全员已提交','核对完毕即可开始','第 1 步 · 房间','看完毒气结算，在手机确认水粮'],
  battle:['第 2 步 · 战斗','同房存活玩家比较战斗力','B107 发生战斗','01 号生命 8 → 3'],
  shadow:['第 3 步 · 暗影','同房吸取生命','B107 暗影吸血','两名存活玩家各失去 1 血'],
  rocket:['第 4 步 · 火箭筒','按行动时的选择结算','B204 受到袭击','01 号生命 8 → 4'],
  gas:['第 5 步 · 毒气','按得票数确定毒区','B3 新增毒气','第 2 轮基础伤害 2 点'],
  rations:['第 6 步 · 水粮','手机确认，房主结算','核对交付','等待 01 号确认','水粮交齐，免扣生命'],
  items:['第 7 步 · 道具','按本轮选择结算','道具确认','等待 01 号确认','01 号药片回血 6 → 8，02 号使用肾上腺素'],
  juice:['第 7 步 · 果汁','使用者在手机逐瓶投骰','投骰进度','等待 01 号投骰'],
  death:['第 8 步 · 生死','使用道具后再判定','04 号成为暗影','下一轮从 B701 出发'],
  revive:['第 8 步 · 复活','累计吸血达到 2 点','03 号在 B107 复活','恢复 2 血，下轮免毒气和水粮'],
  review:['本轮结算','检查八步报告','结算已确认','下一轮重抽顺位'],
  final:['终局','按名次分配积分','最终排名','01 号夺冠，获得 9 分。点地图回看行动。'],
  recovery:['回座申请','当面核验申请的座位','回座核验','等待 01 号申请','座位和笔记已恢复']
};
const hpStart={
  lobby:[10,10,10,10],setup:[10,10,10,10],birth:[10,10,10,10],
  notes:[8,8,7,6],shadow:[8,8,0,6],items:[6,8,7,6],death:[8,8,7,0],
  revive:[8,8,0,6],final:[9,8,0,6]
};
const hpNext={battle:[3,8,7,6],birth:[8,10,10,10],shadow:[7,7,0,6],rocket:[4,8,7,6],gas:[6,8,7,6],
  items:[8,8,7,6],revive:[8,8,2,6]};
const steps=['房间','战斗','暗影','火箭筒','毒气','水粮','道具','生死'];
const marks={settle:1,battle:2,shadow:3,rocket:4,gas:5,rations:6,items:7,juice:7,death:8,revive:8,review:8};
function rowStatus(id,n,pc,phone,choice){
  if(id==='final'&&pc)return [9,8,6,7][n-1]+' 分';
  if(id==='lobby'&&n===1&&!choice.joined&&!phone)return '空座';
  if(id==='setup'&&!pc)return '就绪';
  if(['lobby','setup','equip','rations','items'].includes(id))return n===1&&!phone?'待确认':id==='lobby'?'就绪':'已确认';
  if(['order','trade'].includes(id)){
    if(id==='order'&&!phone)return '待抽';
    const sequence=[2,3,4];
    sequence.splice((choice.rank||3)-1,0,1);
    const order=id==='trade'&&phone&&choice.accept?[1,3,2,4]:sequence;
    return '第 '+(order.indexOf(n)+1)+' 位';
  }
  if(id==='recovery'&&n===1)return pc&&phone?'已回座':'掉线';
  if(marks[id])return '';
  if(id==='birth')return n===1&&pc?'−2':'';
  if(id==='done'&&n===1&&phone)return '完成';
  if(['final','recovery','notes'].includes(id))return '';
  if(n===(id==='done'&&phone?3:1))return '行动中';
  return '';
}
function demoList(id,pc,phone,choice){
  const start=hpStart[id]||[8,8,7,6];
  const scores=pc&&(id!=='items'||phone)&&hpNext[id]?[...hpNext[id]]:[...start];
  if(phone&&pc){
    if(id==='battle')scores[0]=choice.gun?3:6;
    if(id==='gas')scores[0]=choice.mask?8:6;
    if(id==='items')scores[0]=choice.pills?8:6;
    if(id==='rations')scores[0]=8-Number(!choice.water)-Number(!choice.food);
  }
  if(id==='juice'&&phone&&choice.roll===6)scores[1]=Math.min(10,scores[1]+2);
  const rows=scores.map((hp,i)=>({hp,n:i+1})).sort((a,b)=>b.hp-a.hp||a.n-b.n);
  return '<div class="tour-scores">'+rows.map(({hp,n})=>{
    const shadow=hp===0&&(id!=='death'||pc);
    const state=rowStatus(id,n,pc,phone,choice);
    const mark=id==='birth'&&pc?statusBadges({phase:'talk',checks:{infected:[[1,1]]}},n):
      id==='items'&&pc&&phone?statusBadges({phase:'review',checks:{adrenaline:{pending:[2]}}},n):'';
    const who=id==='gift'?2:id==='death'?4:id==='shadow'||id==='revive'?3:1;
    const name=id==='lobby'&&n===1?(choice.joined?choice.nickname:''):names[n-1];
    return '<div class="tour-seat'+(who===n?' selected':'')+'">'+avatar(n,shadow)+
      '<strong>'+num(n)+' '+esc(name)+mark+'</strong><i style="--life:'+hp*10+'%"></i>'+
      '<b>'+(id==='lobby'?'':shadow?'暗影':hp+' 血')+'</b><small>'+state+'</small></div>';
  }).join('')+'</div>';
}
export function demoBoard(step,pc,phone,choice={}){
  const {id,group}=step;
  const [initial,lead,result,explain,both]=examples[id];
  const point=id==='juice'&&phone?choice.roll:0;
  const waiting=phoneFirst.has(id)&&!phone;
  const verify=id==='recovery'&&phone&&!pc;
  const missing=Number(!choice.water)+Number(!choice.food);
  let detail=point?'02 号 · '+point+' 点 · '+['','丢弃全部道具','无事发生','武力 +1','速度 +1','负重 +1','生命 +2'][point]:
    pc?(phone&&both||explain):phone&&id==='recovery'?'已收到 01 号申请，当面核对四位码':
      phone&&id==='items'?'4 / 4 已确认，可结算道具':
      phone&&id==='rations'?'4 / 4 已确认，可结算水粮':lead;
  if(phone){
    if(id==='order')detail=pc?'4 / 4 已抽，开始讨论':'4 / 4 已抽，可开始讨论';
    if(id==='trade')detail=choice.accept?'01 号与 02 号互换顺位':'01 号拒绝换位，顺序不变';
    if(id==='equip'&&!pc)detail='全员就绪，可以开始行动';
    if(id==='done'&&!pc)detail='01 号已完成';
    if(id==='gift'&&!pc)detail='受赠者已选择属性';
    if(id==='rations'&&pc&&missing)detail='缺 '+missing+' 项，01 号生命 8 → '+(8-missing);
    if(id==='items'&&pc&&!choice.pills)detail='01 号保留药片，02 号使用肾上腺素';
    if(id==='battle'&&pc)detail=choice.gun?'枪械压制，01 号生命 8 → 3':'扣除战力差，01 号生命 8 → 6';
    if(id==='gas'&&pc)detail=choice.mask?'面具挡住毒气，01 号保留 8 血':'01 号受到 2 点伤害，生命 8 → 6';
    if(id==='juice'&&!pc)detail='已投骰，'+detail;
  }
  const field=verify?'<label class="tour-verification">核验码<input aria-label="四位核验码" data-practice="code" maxlength="4" type="text" inputmode="numeric" autocomplete="off" placeholder="0000" value="'+esc(choice.code)+'"></label><small data-code-error role="status"></small>':'';
  const blocked=waiting||verify&&choice.code!=='6132';
  const prompt=!pc&&choice.prompt&&hostPrompts[id];
  const action=step.pc?'<div class="tour-prompt">'+(prompt&&id!=='lobby'?'<button data-dismiss-prompt type="button">取消</button>':'')+
    '<button type="button" class="primary" data-demo="pc"'+(blocked?' disabled':'')+'>'+esc(prompt?prompt[2]:step.pc)+icon('next')+'</button></div>':'';
  if(prompt)detail=prompt[1];
  const track=marks[id]?'<div class="tour-strip">'+steps.map((name,i)=>'<span class="'+(i+1===marks[id]?'picked':i<marks[id]?'past':'')+'">'+name+'</span>').join('')+'</div>':'';
  const fx=pc&&(id==='rocket'?effectHTML(3,'火箭筒袭击 · B204'):id==='gas'?effectHTML(4,'新增毒气楼层 · B3'):'');
  const clock=marks[id]&&marks[id]<=5?'':group==='开局'?'10:00':id==='order'||group==='结算'?'01:30':group==='讨论'?'05:00':group==='行动'?'01:00':'';
  return '<div class="tour-pc-top">'+icon('screen')+'电脑端 <span>4 人练习</span><strong>'+clock+'</strong></div>'+
    '<div class="tour-board-body">'+(pc&&['move','special','room'].includes(id)?miniMap({flags:[]}):demoList(id,pc,phone,choice))+
    '<div class="tour-card'+(pc?' done':'')+'" '+(pc?'data-demo-result="pc"':'')+'>'+
    '<h3>'+esc(prompt?prompt[0]:pc?result:initial)+'</h3><p>'+esc(detail)+'</p>'+
    field+(fx||(pc&&id==='final'?'<button data-tour="journey" class="tour-checked">'+icon('map')+'地图复盘</button>':
      pc?(['move','special','room'].includes(id)?'<button data-act="map" class="tour-checked">'+icon('map')+'放大查房</button>':''):action))+
    '</div></div>'+track;
}
