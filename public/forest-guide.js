import {suitMark} from './forest-cards.js';
import {pairNotes} from './forest-pairs.js';
import {skillNames,skillPool,segments,defaultForestRules,forestNext,forestAutoStage,stageNames,suits} from './forest-rules.js';
import {durationLabel} from './match-clock.js';
import {icon,num,esc} from './shared.js';

// The private phone, public auction and rulebook use the same skill IDs.
const skills=[null,
  ['随时 · 整局一次','秘密查看一名其他存活玩家的身份。',
    '无法查验有百毒不侵的玩家。其他人只知道你用了鹰眼。对方换座后，查验结果会显示新座号。使用鹰眼不会暂停倒计时。'],
  ['防守时 · 自动','身份比较前，攻击者先失去 1 血。',
    '只有最后迎战的人能发动尖刺。百毒不侵可抵挡尖刺。如果攻击者因此出局，你不算迎战过，也不会触发剧毒或获得击杀奖励。'],
  ['成交后 · 常驻','抵挡针对你的部分技能，此后不能再竞拍。',
    '保留之前的技能。免受鹰眼、尖刺、物种消亡、剧毒和大胃王额外攻击。不受对手两栖、嗜血和巨大化影响。不能被绑定、被改向、被替挡或被小狼跟打。普通捕食、三头犬、饥饿仍有效，也不能攻击冬眠者。'],
  ['竞拍时 · 自动','之后拍到技能少付 3 血，至少付 1 血。',
    '买这项技能本身不打折。报价上限仍是当前生命减 1。例如你出价 4 血，成交后只扣 1 血。'],
  ['对决获胜 · 自动','每次打赢，多拿对手 2 血。',
    '攻守都适用。对手免疫时不加。若你同时拥有巨大化，获胜可多拿 4 血。'],
  ['比较身份 · 自动','字母相同、花色不同的普通牌对决时，你赢。',
    '攻击和防守都生效，包括原本会打平的花色。对手免疫时照常比花色。遇到 Joker 仍按 Joker 规则。'],
  ['自由阶段 · 绑定一次','宿主赢得对决时，你获得一份相同的收益。',
    '公开绑定一名其他存活且不免疫的玩家。宿主不损失收益。小狼先分成再复制，不复制上缴给狼王的收入、击杀奖励或食腐。宿主淘汰后不能再选。'],
  ['每段补问后','每段可额外捕食一次，放弃不会再扣血。',
    '照常支付卡牌，能搭配三头犬、天敌血统和狼王号召。目标有百毒不侵或闪避时，这一击作废且不退卡，即使对方已用过闪避。不能抵消之前的饥饿。'],
  ['防守时 · 每段一次','按座号顺序，让下一位能被攻击的人替你迎战。',
    '跳过攻击者、空位、保护区、冬眠者和免疫者。三头犬还要跳过其他原目标和本次已迎战的主目标。没有人能接手就不消耗次数。成功改向后不能再改。'],
  ['自由阶段 · 整局一次','指定一种花色，所有命中者同时失去 5 血。',
    '只公布命中者的现号。你自己也可能被命中。Joker 和免疫者不受影响。无人命中也会消耗次数。不会触发剧毒或击杀奖励。'],
  ['对决时 · 自动','赢时多拿 2 血，输时少付 2 血。',
    '最低为 0，对手免疫时不调整。能与嗜血叠加。只改变对决输赢值，不能减少尖刺、饥饿等其他损失。'],
  ['有人淘汰 · 自动','每淘汰一名其他玩家，你获得 5 血。',
    '任何原因的淘汰都算。先判定这一批谁出局，你还活着才能得血。例如剧毒造成两人同归于尽，存活的食腐者得 10 血。'],
  ['主动捕食时','一次选 1～3 名不同的目标，按顺序攻击。',
    '确认时一次支付所有卡，每一击单独结算。中途出局则停止攻击，已经交的卡不退。能选免疫者。每个有效主目标都可分别触发狼群。'],
  ['自由阶段 · 绑定一次','指定 1～2 名小狼，跟随你攻击实际对手。',
    '一次选定，不能选百毒不侵的玩家。小狼按现号从小到大跟打，不用卡，不占行动。小狼获胜分你最多 3 血，失败自己承担。小狼出局不补位，狼王出局则解除关系。'],
  ['他人对决前 · 整局一次','替别人迎战，用自己的身份决定输赢。',
    '你必须能被攻击，不能替有百毒不侵的人迎战。替人迎战后不能闪避，落败时仍可用断尾。'],
  ['出局时 · 自动','如果你因输掉对决而出局，对手也出局。',
    '进攻失利也触发，对手免疫则不会被带走。死于饥饿、物种消亡或尖刺都不触发。双方同时出局时，双方的牌都弃掉。'],
  ['防守落败后','随机弃两张卡，本次防守失败不扣血。',
    '手中至少要有两张。每张卡都有同样机会被弃掉，可以是同号卡。胜方仍获完整收益。每次使用都要重新弃牌，不能抵消进攻失败、尖刺或饥饿。'],
  ['主动捕食获胜 · 自动','主动打赢后，本轮别人不能再选你。',
    '本轮第二段也受保护。你仍能主动攻击和跟随，但不能替挡。防守赢或作为小狼跟随赢不会触发。冬眠本身不免饥饿。'],
  ['每段开始','指定一名存活玩家先手，可以选自己。',
    '每段单独指定，之后按当前号码递增行动。按超时规则处理时随机抽取。权杖不影响闪避方向或小狼跟随顺序。'],
  ['主动捕食时 · 自动','攻击不需要持有或支付目标号码卡。',
    '常规、补问、三头犬和大胃王都适用。仍不能选受保护或冬眠的目标，也不能免除尖刺伤害或断尾的弃牌。']
];

export const skillTips=skills.map(skill=>skill?.[1]??'');
const pool=round=>skillPool(round,14);
const roundOf=id=>[1,2,3].find(round=>pool(round).includes(id));
const limit=id=>[1,10].includes(id)?' · 9 人起':'';

function explanation(id){
  const [when,tip,more]=skills[id];
  return '<div class="fg-effect"><strong>'+when+limit(id)+'</strong><h3>'+tip+'</h3><p>'+more+'</p></div>';
}
function pairSelect(selected,tag){
  return '<select aria-label="'+tag+'">'+skillNames.map((title,id)=>id?
    '<option value="'+id+'"'+(id===selected?' selected':'')+'>'+num(id)+' '+title+'</option>':'').join('')+'</select>';
}
function pairResult(a,b){
  const key=[a,b].sort((x,y)=>x-y).join('-');
  return esc(pairNotes[key]||'请选择两项不同的技能。');
}
function pairLookup(a=8){
  const b=a===9?8:9;
  return '<section class="fg-pair"><h3>技能组合速查</h3><div>'+pairSelect(a,'第一项技能')+
    '<b>×</b>'+pairSelect(b,'第二项技能')+'</div><p role="status">'+pairResult(a,b)+'</p></section>';
}
export function updatePair(panel){
  const [a,b]=[...panel.querySelectorAll('select')].map(el=>Number(el.value));
  panel.querySelector('[role=status]').innerHTML=pairResult(a,b);
}
export function forestSkill(id){
  if(!Number.isInteger(id)||!skills[id])return '';
  return '<article class="fg-book fg-one"><div class="fg-intro"><span>第 '+roundOf(id)+' 轮竞拍</span>'+
    '<h3>'+skillNames[id]+'</h3></div>'+explanation(id)+pairLookup(id)+'</article>';
}

const group=(title,body,open=false)=>'<details'+(open?' open':'')+'><summary>'+title+icon('down')+'</summary>'+body+'</details>';
export function forestStage(s){
  const f=s?.forest;
  if(!f||f.stage==='ended')return '<strong>'+(f?'终局':'6～14 人 · 每人 20 血')+'</strong><span>四轮后，活着且血量最高的人获胜</span>';
  if(f.result)return '<strong>捕食结果</strong><span>每一击展示完毕后，再开始下一次选择。</span>';
  if(f.waiting)return '<strong>'+forestNext(f.waiting)+'</strong><span>等待房主开始，暂不计时。</span>';
  const {seconds}=s.forestRules??defaultForestRules,autoAdvance=forestAutoStage(s);
  const stage=f.stage,points=['hunt','retry','extra','goat','dodge','tail','first'].includes(stage)?f.n+' 点 · ':'';
  const action={
    free:'可交易生命和号码卡，全员确认可提前结束。',
    first:autoAdvance?'森林权杖决定谁先行动，超时随机抽取。':'森林权杖决定谁先行动。',
    hunt:'选人捕食，或先跳过，等一圈后再选。',
    retry:'本段还没迎战过的话，放弃就扣 '+f.n+' 血。',
    extra:'大胃王可再捕食一次，放弃不扣血。',
    goat:'决定是否替别人迎战。替挡后不能闪避。',
    dodge:'可把攻击转给下一位能被攻击的玩家。',
    tail:'可随机弃两张卡，免除本次损失。',
    auction:'只有出价最高的人付费。有人加价就重新计时。',
    move:autoAdvance?'可与其他存活玩家换座，超时留在原位。':'可与其他存活玩家换座。'
  };
  return '<strong>第 '+s.round+' 轮 · '+points+stageNames[stage]+'</strong><b>'+icon('clock')+(autoAdvance?'限时 ':'计时 ')+durationLabel(seconds[stage])+'</b><span>'+action[stage]+(autoAdvance?'':'到时仅提醒，仍可操作。')+'</span>';
}
function catalog(){
  return [1,2,3].map(round=>'<section class="fg-pool"><h3>第 '+round+' 轮竞拍</h3>'+
    pool(round).map(id=>group('<b>'+num(id)+'</b>'+skillNames[id],explanation(id))).join('')+'</section>').join('');
}

function visibility(){
  const row=(ico,title,tag,text)=>'<div>'+icon(ico)+'<div><h3>'+title+'<b>'+tag+'</b></h3><p>'+text+'</p></div></div>';
  return '<section class="fg-visibility" aria-label="谁能看到这些信息">'+
    row('lock','血量与身份','终局揭晓','对局中只有本人能看准确血量。身份保密，鹰眼可查一人。')+
    row('screen','技能与出价','全场公开','谁拍下了什么技能、每次出价、寄生关系和小狼名单都能看到。')+
    row('phone','手牌与笔记','仅自己可见','笔记里的血量和身份是你的推测。交易内容仅双方可见。')+
    '<div class="fg-exceptions">鹰眼和断尾会公开发动。只有使用者知道查了谁、查到什么，或弃了哪两张卡。</div></section>';
}

function schedule(){
  return '<div class="fg-path">'+segments.map((list,i)=>'<div><b>第 '+(i+1)+' 轮</b>自由'+icon('next')+
    '<strong>'+list.join(' → ')+' 点捕食</strong>'+icon('next')+
    (i===3?'终局':'竞拍'+icon('next')+'迁徙')+'</div>').join('')+'</div>';
}

function timing({seconds,autoAdvance,autoHunt}){
  const step=(id,title)=>'<div>'+title+'<b>'+durationLabel(seconds[id])+'</b></div>';
  const group=(ids,title)=>ids.every(id=>seconds[id]===seconds[ids[0]])?
    step(ids[0],title):ids.map(id=>step(id,stageNames[id])).join('');
  return '<div class="fg-times">'+step('free','自由交流')+step('hunt','常规捕食')+step('first','权杖选先手')+
    group(['retry','extra'],'补问或额外捕食')+group(['auction','move'],'竞拍或迁徙')+
    group(['goat','dodge','tail'],'每次技能回应')+'</div>'+
    '<p>'+(!autoAdvance?'到时仅提醒，玩家仍可操作。房主可以结束交流或结拍，其他选择到时后可由房主代选。阶段之间等房主继续。':
      autoHunt?'到时自动推进。捕食超时视为跳过或放弃，技能超时不发动，迁徙超时留在原位。':
      '捕食时，选先手、出牌、补问和技能回应到时仅提醒，仍可操作，房主也可代选。每段捕食结束后等房主继续。自由交流、竞拍和迁徙到时自动推进。全人机演示自动进行。')+
      '加价后重新计时。掉线不暂停，凭回座码继续。</p>';
}

function matchups(count){
  const ranges=['6～8 人','9～11 人','12～14 人'];
  return '<section class="fg-match"><h3>谁能打赢谁？</h3>'+
    '<div class="fg-vs"><b>K 胜 Q</b><b>Q 胜 J</b><b>J 胜 K</b></div>'+
    '<p>字母相同再比花色。箭头从赢家指向输家。</p>'+
    '<div class="fg-suits">'+ranges.map((range,i)=>{
      const ring=suits.slice(0,i+2);
      if(i)ring.push(ring[0]);
      const current=Math.floor(count/3)===i+2;
      return '<div'+(current?' aria-current="true"':'')+'>'+range+
        '<b>'+ring.map(suitMark).join(i?' → ':' 平局 ')+'</b></div>';
    }).join('')+'</div>'+
    '<p>四花色只比相邻两张。黑桃和梅花、红桃和方块打平。Joker 对普通牌时，进攻方赢。两张 Joker 打平。</p>'+
    '<p>没有技能影响时，2 点捕食的赢家拿走输家 2 血，其他点数同理。平局不转移血量，防守者仍算迎战。</p></section>';
}

function rules(count,config){
  const {resultMs,cueMs}=config;
  return visibility()+matchups(count)+
    group('四轮流程与时限',schedule()+timing(config))+
    group('开局与发牌',
      '<p>默认 10 席，可调为 6～14 席。想单人练习，自己先入座，再由房主补满人机。人机会自动准备。</p>'+
      '<p>至少 6 人且全员准备后，随机分座。每人 20 血、一张秘密身份牌，以及从 1 到总人数各一张号码卡。</p>'+
      '<p>每种花色各有 K、Q、J 一张，剩余名额由 Joker 补齐。14 人扩展使用四花色和两张 Joker。花色按开局人数决定，中途不变。</p>'+
      '<p>号码卡可重复持有，用过不补。自己的号码卡能卖，空位卡可交易或用来断尾。6～8 人局前两轮捕食免卡，整局移除鹰眼和物种消亡。</p>')+
    group('自由阶段怎么交易？',
      '<p>点「发起交易」选人，可交换或赠送生命和号码卡。每轮最多收 10 血，付出不会恢复额度。付完至少留 1 血，不能用对方同时转来的生命垫付。</p>'+
      '<p>双方确认同一份报价才成交。改价需重新确认。自由阶段结束时，未成交报价自动取消。寄生、狼王号召和物种消亡也在这里使用。</p>')+
    group('怎么看捕食结果？',
      '<p>左边进攻，右边迎战。金色皇冠标出赢家。每一击全屏展示 '+resultMs/1000+' 秒，触发技能时，每幕展示 '+cueMs/1000+' 秒。全部播完才开始下一次操作计时。</p>'+
      '<p>替罪羊和闪避会改变迎战者。看清实际交手的双方，再根据胜负推理。断尾只免除损失，不改变胜负。</p>'+
      '<p>在「战报」里按轮次或玩家筛选，点「重看」可再看一遍。重看只影响本机，不暂停对局。换座后，结果仍显示交手时的座号。</p>')+
    group('跳过捕食会扣血吗？',
      '<p>第一次跳过不扣血。等一圈结束，再按原顺序补问。再次放弃且本段没迎战过，就扣掉本段点数对应的血量。没卡或没有目标也一样。</p>'+
      '<p>每段先由森林权杖指定先手，否则随机抽取。按座号递增行动，花一张目标当前号码的卡攻击。前两轮输掉对决的存活者进入保护区，本轮不能被选中，仍可主动攻击。</p>'+
      '<p>所有补问结束后，大胃王可再捕食一次。第三、四轮连续捕食两段，中间不交易。每段重新决定先手，迎战记录、闪避和大胃王次数也会重置。</p>')+
    group('竞拍和换座',
      '<p>前三轮每轮随机抽 5 项技能。1 血起拍，每次至少加 1，最高出到当前血量减 1。不能给自己加价，成交后技能立即生效。</p>'+
      '<p>血量与他人相同就不能主动换座。其余人按血量从高到低各选一次，能与任意其他存活者换座。换座只换号码，手牌、技能、身份和行动顺序不变。</p>')+
    group('多人捕食时，谁先行动？',
      '<p>按选定顺序逐个攻击，一次交齐所有卡。先判大胃王能否生效，再问替罪羊，没人替挡才问闪避。每次攻击最多转移一次。</p>'+
      '<p>不能转给进攻者、空位、保护区、冬眠者或免疫者。三头犬的其他原目标和本次已迎战的主目标也不能接手。转移后重查大胃王，再判尖刺、身份和断尾。</p>'+
      '<p>狼王打完，只要双方存活且防守者不免疫，小狼就按座号依次跟打。每只狼单独判定，全部结束后才轮到下一个目标。狼王出局立即停止。</p>')+
    group('血量、淘汰与排名',
      '<p>输赢值从本段点数起算，胜方的嗜血、巨大化各加 2，败方的巨大化减 2，最低 0。即使败方血量不足，胜方也能拿足。小狼先分成，寄生再复制。</p>'+
      '<p>每场对决合并收支后，血量归零就出局。先判剧毒，仍活着的胜方再拿 3 血和对手余牌，最后算食腐。饥饿、尖刺和物种消亡不发击杀奖励。</p>'+
      '<p>只剩一人立即获胜，全灭平局。正常终局按存活者血量排名，同血比累计获得的技能数，仍相同则并列。</p>');
}

export function forestGuide(s){
  return '<article class="fg-book"><div class="fg-switch">'+
    '<label><input type="radio" name="fg-tab" value="rules" checked><span>对局规则</span></label>'+
    '<label><input type="radio" name="fg-tab" value="skills"><span>技能与组合</span></label></div>'+
    '<div class="fg-rules"><div class="fg-stage" data-fg-stage>'+forestStage(s)+'</div>'+rules(s?.forest?.people?.length,s?.forestRules??defaultForestRules)+'</div>'+
    '<div class="fg-skills">'+pairLookup()+catalog()+'</div></article>';
}
