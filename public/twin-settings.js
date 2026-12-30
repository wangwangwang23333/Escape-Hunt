import {defaultTwinRules,validTwinRules} from './twin-rules.js';
import {time} from './shared.js';

const features={
  dynamic:['活动桥','每轮换两座桥的位置。关闭后固定在 1、3、6、8 层。'],
  power:['设施供电','每轮两塔各强化一间设施，提前公布下一轮位置。'],
  gas:['分区毒气','默认按楼层投票，两塔同层一起中毒。开启后分东西塔投票。并列最高的区域都中毒。'],
  mask:['防毒口罩','防毒室每人限领一个，随后两轮内自动挡一次毒。'],
  ferry:['跨塔渡轮','两塔轮流发船，在出发码头活到轮末就能过塔。'],
  gear:['随身道具','负重至少 1 点可自选一件，夜市可换一次。'],
  heat:['机房降温','合作免交水粮后，下轮要跨塔、到通电房或赶上发船，否则扣 1 血。'],
  shadowPaths:['暗影穿楼','阵亡后从同塔停尸间出发，暗影能沿任意一列上下楼。'],
  oneCoin:['铸币厂只发 1 枚纪念币','关闭后改发 2 枚。末轮存活，每枚回 1 血。'],
  scout:['查库存','第 3 轮起可花 3 金币看药房或仓库的前两张牌，每局一次。'],
  economy:['悬赏与消费','开启后每人初始 6 金币，关闭时为 10 金币。'],
  bounty:['悬赏房','到达悬赏房，得 3 金币。'],
  delivery:['快递奖励','跨塔签收快递，得 2 金币。'],
  traffic:['过桥奖励','有人走了你出资的桥，得 2 金币。'],
  rush:['优先搜集','花 2 金币抢先抽牌，独自搜集或没抽到牌不扣款。'],
  boat:['叫船','花 3 金币从靠岸码头反向过塔。'],
  order:['夜市送货','花 4 金币送一件随身道具，下轮可用，每局一次。']
};
const bridges={
  none:['不加桥','只使用地图上的桥。'],
  engineer:['工程师','随机一人成为工程师，每局可加桥两次，下轮全员通行。'],
  auction:['金币集资','第 2、4 轮秘密出资，总额最高的楼层下轮加桥。']
};
const bridgeMode=r=>r.auction?'auction':r.engineer?'engineer':'none';
export function twinFlowHint(auto,skip){
  return (auto?(skip?'公示到时自动推进。':'讨论和公示到时自动推进。'):'房主手动推进。')+
    '抽顺位和行动超时仍等本人操作。';
}

function choices(name,options,selected){
  return '<div>'+Object.entries(options).map(([key,[title]])=>
    '<label><input type="radio" name="'+name+'" value="'+key+'"'+(selected===key?' checked':'')+'><span>'+title+'</span></label>').join('')+'</div>';
}
export function mapPicker(twins){
  return '<fieldset class="match-visibility escape-map"><legend>地图</legend>'+
    choices('map',{classic:['经典地图'],twins:['双塔逃生']},twins?'twins':'classic')+
    '<small data-map-limit hidden>经典地图最多 10 人，请先减少入座人数。</small></fieldset>';
}
export function twinSettings(rules=defaultTwinRules){
  const mode=bridgeMode(rules);
  const switches=(...keys)=>keys.map(key=>{
    const [title,detail]=features[key];
    return '<label><span>'+title+'<small>'+detail+'</small></span>'+
      '<input type="checkbox" role="switch" name="'+key+'"'+(rules[key]?' checked':'')+'></label>';
  }).join('');
  return '<section class="match-pool twin-settings" data-twin aria-label="双塔规则">'+
    '<fieldset class="match-visibility" aria-describedby="bridge-hint"><legend>额外开桥</legend>'+
    choices('extraBridge',bridges,mode)+'<small id="bridge-hint" aria-live="polite">'+bridges[mode][1]+'</small></fieldset>'+
    '<div class="plaza-setting twin-coins"'+(rules.auction?'':' hidden')+'>'+switches('scout','economy')+
    '<details'+(rules.economy?'':' hidden')+'><summary>金币奖励与服务</summary>'+
    '<small>前五轮存活到轮末可领奖，每种奖励限领一次。每轮最多使用一项服务。</small>'+
    switches('bounty','delivery','traffic','rush','boat','order')+'</details></div>'+
    '<h3>地图机制<button type="button" data-twin-reset>恢复双塔默认规则</button></h3>'+
    '<div class="plaza-setting">'+switches('dynamic','power','gas','mask','ferry','gear','shadowPaths','heat','oneCoin')+'</div></section>';
}

export function bindTwinSettings(form){
  const el=form.elements;
  const coins=form.querySelector('.twin-coins');
  function update(){
    const mode=el.extraBridge.value;
    form.querySelector('#bridge-hint').textContent=bridges[mode][1];
    coins.hidden=mode!=='auction';
    coins.querySelector('details').hidden=!el.economy.checked;
    el.boat.parentElement.hidden=!el.ferry.checked;
    el.order.parentElement.hidden=!el.gear.checked;
  }
  form.querySelector('[data-twin-reset]').onclick=()=>{
    el.extraBridge.value=bridgeMode(defaultTwinRules);
    for(const key in features)el[key].checked=defaultTwinRules[key];
    update();
  };
  return update;
}
export function readTwinSettings(el){
  const mode=el.extraBridge.value;
  const rules={engineer:mode==='engineer',auction:mode==='auction'};
  for(const key in features)rules[key]=el[key].checked;
  if(!Object.hasOwn(bridges,mode)||!validTwinRules(rules))throw Error('请检查双塔规则。');
  return rules;
}

export function twinSummary(p,n,bots,demo,row){
  const rules=p.twins??defaultTwinRules;
  const coins=rules.auction?' · 每人 '+(rules.economy?6:10)+' 金币':'';
  const roster=bots===n?n+' 个人机':bots?n-bots+' 名玩家 + '+bots+' 个人机':n+' 人';
  const talk=bots===n?'':p.skipDiscussion?' · 跳过讨论':' · 讨论 '+time(p.talk);
  return row((demo?'双塔逃生演示':'双塔逃生')+' · 6 轮',roster)+
    row('额外开桥',bridges[bridgeMode(rules)][0]+coins)+
    row('毒气投票',rules.gas?'分东西塔投票':'两塔同层一起中毒')+
    row('计时','准备 '+time(p.opening)+talk+' · 每人行动 '+time(p.turn)+' · '+(bots===n?'公示':'抽顺位与公示')+' '+time(p.review))+
    row('推进方式',p.autoAdvance===false?'房主推进':'自动推进');
}
