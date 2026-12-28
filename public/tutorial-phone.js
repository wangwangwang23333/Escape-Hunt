import {esc,icon,num} from './shared.js';
import {avatar} from './avatars.js';
import {thumbnail} from './cards.js';
import {routeScenes} from './tutorial-route.js';
import {handScenes} from './tutorial-hand.js';
import {supplyScenes} from './tutorial-supplies.js';

// Each lesson gets a fresh practice state. The presenter and the learner use the same controls.
const people=['','青空','可可','北辰','松子'];
const stats=(...pairs)=>'<div class="pf-stats">'+pairs.map(([name,value])=>
  '<span><small>'+name+'</small><b>'+value+'</b></span>').join('')+'</div>';
const row=(face,label,value,detail='',tone='')=>'<div class="pf-row '+tone+'">'+face+
  '<div><b>'+label+'</b>'+(detail?'<small>'+detail+'</small>':'')+'</div><strong>'+value+'</strong></div>';
const person=(seat,value,detail='',shadow=false)=>row(avatar(seat,shadow),num(seat)+' '+people[seat],value,detail,shadow?'pf-shadow':'');
const item=(label,value,detail='')=>row(thumbnail(label),label,value,detail);
const step=(n,label,value)=>row('<i class="pf-step">'+n+'</i>',label,value);
const tip=text=>'<div class="pf-tip">'+text+'</div>';
const life=(before,after)=>'<div class="pf-life"><span>生命 <b>'+before+' → '+after+'</b></span><div><i style="width:'+after*10+'%"></i></div></div>';
const pick=(key,label,on=false,locked=false)=>'<button class="pf-option" type="button" data-practice="'+key+
  '" aria-pressed="'+on+'"'+(locked?' disabled':'')+'>'+label+'</button>';
const grid=(list,cols=2)=>'<div class="pf-grid" style="--columns:'+cols+'">'+list.join('')+'</div>';
const seats=(chosen,locked,onlyFirst=false)=>grid([1,2,3,4].map(n=>pick('seat-'+n,
  avatar(n)+'<span>'+num(n)+' '+people[n]+'</span>',n===chosen,locked||onlyFirst&&n!==1)));
const chooseSeat=(s,key)=>{if(key==='seat-1')s.seat=1};
const lobby={
  init:()=>({nickname:'',joined:false}),
  act(s,key){if(key==='join'&&s.nickname.trim())s.joined=true},
  next:s=>s.joined?['submit','点「我准备好了」']:s.nickname.trim()?['join','加入房间，入座 01']:['nickname','扫码后填写昵称'],
  view:(s,d)=>({glyph:'people',title:s.joined?'入座名单':'手机入座',submit:'我准备好了',disabled:!s.joined,
    html:s.joined?grid([1,2,3,4].map(n=>pick('seat-'+n,
      avatar(n)+num(n)+' '+(n===1?'我':people[n]),n===1,true)))+
      row(avatar(1),esc(s.nickname),d?'已准备':'01 号'):
      '<div class="pf-note"><label>房间号<strong>0486</strong></label>'+
      '<label>昵称<input data-practice="nickname" maxlength="12" autocomplete="off" placeholder="怎么称呼你？" value="'+esc(s.nickname)+'"></label></div>'+
      '<button type="button" class="pf-option" data-practice="join"'+(s.nickname.trim()?'':' disabled')+'>加入房间</button>',
    result:'全员就绪，等待房主开局'})
};
const notes={
  init:()=>({seat:0,entries:{}}),
  act(s,key){if(/^seat-[234]$/.test(key))s.seat=Number(key.at(-1))},
  next:s=>!s.seat?['seat-2','点可可的昵称，打开笔记']:!s.entries[s.seat]?
    ['combat','填入推测战斗力 5']:['submit','保存这轮的推测'],
  view(s,d){
    const n=s.seat,val=s.entries[n]||'';
    return {glyph:'notes',title:'公示 · 记笔记',submit:'保存笔记',disabled:!val,
      html:grid([2,3,4].map(i=>pick('seat-'+i,avatar(i)+'<span>'+num(i)+' '+people[i]+'</span><small>'+(10-i)+' 血</small>',n===i,d)),3)+
        (n?'<div class="pf-note"><small>'+people[n]+' · 第 2 轮推测</small><label>战斗力'+
        (d?'<strong>'+esc(val)+'</strong>':'<input type="text" inputmode="numeric" maxlength="2" placeholder="—" aria-label="推测战斗力" value="'+esc(val)+'" data-practice="combat">')+
        '</label></div>'+stats(['上轮战力',[0,0,3,4,2][n]],['本轮战力','<span data-estimate>'+esc(val||'—')+'</span>']):tip('点昵称查看往轮记录。')),
      result:'已记入 '+num(n)+' 号第 2 轮推测'};
  }
};
const recovery={
  init:()=>({seat:0,code:''}),act:chooseSeat,
  next:s=>s.seat?['submit','没有回座码，申请房主核验']:['seat-1','选择原座 01 青空'],
  view(s,d,pc){
    return {glyph:'lock',title:'找回原座',submit:'忘记回座码？请房主核验',disabled:!s.seat,
      html:d?person(1,pc?'已连接':'等待房主')+(pc?stats(['回合','第 2 轮'],['生命',8],['顺位','第 1 位'])+item('背包','已恢复','保留笔记和已提交行动'):
        row(icon('lock'),'四位核验码','6132','90 秒内有效','pf-code')):
        seats(s.seat,false,true)+tip(s.seat?'没有回座码时，请房主核验。':'01 号掉线，其他玩家仍在线。'),
      result:pc?'已回座，继续原来的对局':'请当面向房主出示核验码'};
  }
};

// Only the host runs automatic settlement. The phone can inspect individual records.
function inspect(glyph,title,choices,content,submit,result,required=null){
  return {
    init:()=>({selected:-1}),
    act(s,key){
      const i=choices.findIndex((_,i)=>key==='inspect-'+i);
      if(i!==-1)s.selected=i;
    },
    next:s=>s.selected<0||required!==null&&s.selected!==required?
      ['inspect-'+(required??0),'点「'+choices[required??0]+'」']:['submit',submit],
    view:(s,d)=>({glyph,title,html:(d?'':grid(choices.map((label,i)=>pick('inspect-'+i,label,s.selected===i)),Math.min(3,choices.length)))+
      content(s.selected,d),submit,disabled:s.selected<0||required!==null&&s.selected!==required,result:typeof result==='function'?result(s.selected):result})
  };
}
const birth=inspect('swords','103 出生战斗',['01 青空','02 可可'],(i,d)=>
  person(1,'战力 3','无枪')+person(2,'战力 5','无枪')+
  (i<0?tip('选择参战者，查看伤害。'):d?life(10,i?10:8):tip(i?'可可战力最高，本次免伤。':'青空受到差值伤害，5 − 3 = 2。')),
  '查看战后生命',i=>i?'02 号未受伤':'01 号扣 2 血');
const room=inspect('skill','201 基因库',['查看基因强化'],(i,d)=>
  stats(['武力',i<0?3:'3 → 4'],['速度',i<0?3:'3 → 4'],['负重',i<0?4:'4 → 5'])+
  (d?person(2,'5 / 2 / 3')+person(3,'3 / 4 / 3')+person(4,'4 / 2 / 4'):
  tip(i<0?'本轮终点为 201。':'面板按武力、速度、负重排列。')),
  '打开全员基因面板','三项属性永久各加 1 点');
const bag=inspect('list','整理背包',['循环回收装置','刀','水'],(i,d)=>
  item('背包',d?'负重 4 / 4':'负重 3 / 4')+
  (i===0?item('循环回收装置',d?'已使用':'每轮一次','从消耗堆随机取回一张'):
   i===1?item('刀','战斗力 +2'):i===2?item('水','可上交'):tip('点道具查看用途。'))+
  (d?item('药片','× 1'):''),'回收 1 张消耗品','回收到 1 张药片',0);
const done=inspect('check','我的行动',['我已完成'],(i,d)=>
  step('1','移动','已抵达 B107')+step('2','房间物资','已抽卡')+step('3','毒气投票','B3 · 1 票')+
  tip(d?'请勿与尚未行动的玩家交换信息。':i<0?'核对终点、抽卡和投票。':'确认后不能修改本轮行动。'),
  '确认结束本次行动','轮到 03 号行动');
const settle=inspect('list','八步结算',['水粮','道具'],(i,d)=>
  '<div class="pf-steps">'+['房间','战斗','暗影','火箭筒','毒气','水粮','道具','生死'].map((name,j)=>
    '<div'+((d?[5,6].includes(j):i>=0&&j===5+i)?' class="pf-key"':'')+'><b>'+num(j+1)+'</b>'+name+'</div>').join('')+'</div>'+
  tip(i<0?'选一个需要手机确认的环节。':i?'选择用药数量，逐瓶投骰。':'第 2 轮起确认水和粮食。'),
  '标出手机操作步骤','第 6、7 步留意手机');
const shadow=inspect('people','暗影吸血',['01 青空','02 可可'],(i,d)=>
  person(3,d?'吸血 2 点':'B107 武器库','暗影',true)+
  (d?person(1,'8 → 7 血')+person(2,'8 → 7 血'):i<0?tip('选择同房玩家，查看吸血记录。'):person(i+1,'8 → 7 血','同房，吸取 1 点生命')),
  '查看全房间吸血记录','北辰累计吸血 2 点');
const rocket=inspect('act','火箭筒袭击',['B204 餐厅'],(i,d)=>
  item('火箭筒','已命中','行动时指定目标')+
  (i<0?tip('点目标房间查看命中名单。'):person(1,d?'8 → 4 血':'8 血','停留在餐厅')+(d?life(8,4):tip('命中存活者扣 4 血。'))),
  '核对袭击伤害','01 号被击中，失去 4 点生命');
const death=inspect('people','生死判定',['04 松子'],(i,d)=>
  person(4,'0 血',i<0?'回复道具已结算':'暗影',i>=0)+(i<0?'':item('背包',d?'已清空':'2 张道具')+
  (d?step('B7','B701 停尸间','遗物留在这里'):tip('变成暗影后只保留速度。'))),
  '查看遗物去向','下轮从 B701 停尸间出发');
const revive=inspect('people','暗影复活',['上次吸血记录'],(i,d)=>
  person(3,d?'2 血':'累计吸血 2 点',d?'已复活':'达到复活条件',!d)+
  (i<0?'':step('B1','上次吸血房间','B107')+tip('下一轮必须离开 B107，免交水粮，免疫毒气。')),
  '核对下轮起点','本轮第 8 步，北辰在 B107 以 2 血复活');
const final=inspect('sort','最终排名',people.slice(1),(i,d)=>
  [1,2,4,3].map((n,j)=>person(n,d?(9-j)+' 分':[9,8,6,0][j]+' 血','第 '+(j+1)+' 名',n===3)).join('')+
  (i<0||d?'':tip(people[i+1]+'的积分为 10 − '+[1,2,4,3][i]+' = '+[9,8,6,7][i]+' 分。')),
  '查看全员积分',i=>people[i+1]+'获得 '+[9,8,6,7][i]+' 分');

const scenes={...routeScenes,...handScenes,...supplyScenes,lobby,birth,room,bag,notes,done,settle,shadow,rocket,death,revive,final,recovery};
export const initPhone=id=>scenes[id].init();
export const nextAction=(id,state)=>scenes[id].next(state);
export function practiceAction(id,state,key,value){
  if(id==='lobby'&&key==='nickname')state.nickname=value.slice(0,12);
  else if(id==='notes'&&key==='combat'&&state.seat)state.entries[state.seat]=value.replace(/\D/g,'').slice(0,2);
  else if(id==='recovery'&&key==='code')state.code=value.replace(/\D/g,'').slice(0,4);
  else scenes[id].act(state,key);
}
export function commitPhone(id,state){
  const scene=scenes[id];
  if(scene.view(state,false,false).disabled)return false;
  scene.commit?.(state);
  return true;
}
export function demoPhone(id,finished=false,pc=false,state=initPhone(id)){
  const {glyph,title,submit,result,html,disabled}=scenes[id].view(state,finished,pc);
  return '<section class="pf-panel" data-pf-page="'+id+'"><div class="pf-head">'+icon(glyph)+'<strong>'+esc(title)+'</strong></div>'+
    html+(submit===null||(id==='lobby'&&!state.joined)?'':finished?'<div class="pf-success" role="status">'+icon('check')+'<b>'+esc(result)+'</b></div>':
      '<button class="pf-submit" type="button" data-demo="phone"'+(disabled?' disabled':'')+'><span>'+esc(submit)+'</span></button>')+'</section>';
}
