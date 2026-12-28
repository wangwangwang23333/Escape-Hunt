import {ITEMS} from './star-rules.js';
import {glyph} from './star-icons.js';

// Each sketch is a pair of fictional 4 × 3 patches. No player or board data
// is read here, even when a guide is opened on the public screen.
const guides={
  matrix:{
    when:'埋雷时',
    select:'点选 2×2 区域的左上角。不能越界，至少要有一个空格。',
    effect:'只覆盖其中的空格。踩中任一格，整枚矩阵雷消失，雷主只得 10 金币。',
    note:'只引爆踩中格的叠雷。其余覆盖格的雷不会连爆。',
    view:'仅你可见覆盖范围。触雷点公开。',
    before:['选左上角','.af. .... ....',[1,2,5,6]],
    after:['跳过领地','.mf. .mm. ....',[1,5,6]]
  },
  chase:{
    when:'埋雷时',
    select:'先点空格埋雷，再点任意已占领格作为目标。',
    effect:'踩中追击雷时，目标格同时失去归属。目标上没有额外埋雷。',
    note:'追击雷被相邻的净化地雷清除时，追击不会发动。',
    view:'仅你可见埋雷点和目标。引爆后两处落点公开。',
    before:['锁定领地','...f .... c...',[8,3],'M20 55L74 17m-8 0h8v8'],
    after:['目标变空','.... .... x...',[8,3]]
  },
  spore:{
    when:'埋雷时',
    select:'点一个空格埋下孢子。尽量选周围空格多的位置。',
    effect:'若留到下一轮埋雷开始，周围八格中的每个空格各增加一枚你的普通雷，中心雷保留。',
    note:'只扩散一次。孢子也算普通雷，排雷手和扫雷机器人都能清除它。',
    view:'仅你可见自己的雷位，扩散过程不公开。',
    before:['埋下孢子','..f. .s.. ....',[5]],
    after:['下轮扩散','nnf. nnn. nnn.',[0,1,4,5,6,8,9,10]]
  },
  purge:{
    when:'埋雷时',
    select:'点一个空格埋下净化地雷，周围八格包含斜角。',
    effect:'中心格的雷一同引爆。周围八格恢复无主，普通雷和特殊雷一并清除，被清除的雷不发金币。',
    note:'波及矩阵雷就整枚移除，清掉追击雷不会触发追击。自己的雷和领地也会受影响。',
    view:'埋雷点仅你可见。爆炸范围公开，雷主收益保密。',
    before:['踩中中心雷','fn.f .pc. n.f.',[5]],
    after:['周围八格清空','...f .x.. ....',[0,1,2,4,6,8,9,10]]
  },
  defuse:{
    when:'格内仅有普通雷',
    select:'本人占领时，踩中格只有普通雷才会弹出提示。点「使用排雷手」，无需另选格。',
    effect:'消耗 1 名，清掉这一格的全部普通雷并占领，雷主不获金币。还有行动点和出路就能继续走。',
    note:'孢子算普通雷。混有矩阵、追击或净化雷时直接引爆。冲锋车不能用排雷手。',
    view:'排雷提示仅你可见，其他人只看到占领结果。',
    before:['两枚普通雷','.... f2.n ....',[5]],
    after:['拆雷并占领','.... ff.n ....',[5]]
  },
  car:{
    when:'占第一格前',
    select:'本轮占第一格前，点空格发车。上下左右相邻前进，不走回头路。遇死路可另选本车未探过的空格。',
    effect:'按当前行动点走完，空格不足就探完所有空格。遇雷会引爆，车损毁，雷主照常获奖，你仍能占领。',
    note:'每辆车每轮只能出发一次。幸存车辆下轮可用，多辆车可接连派出。',
    view:'探路路线和触雷点公开，雷主收益保密。',
    before:['逐格探路','.... ..vn ....',[4,5,6],'M12 36H48'],
    after:['遇雷损毁','.... ...x ....',[4,5,6,7],'M12 36H72']
  },
  lens:{
    when:'首格安全后',
    select:'本轮第一格没踩雷，下一步前点「透视仪」，选当前位置上、下、左、右的一格。',
    effect:'显示所选格的地雷总数。每步前可查一次，之后可以走向别处。透视仪不会消耗。',
    note:'第一格踩雷后即使用排雷手保住了领地，本轮也不能透视。',
    view:'所查位置和雷数全员可见，不显示雷种或雷主。',
    before:['四邻选一','.... .f.. ....',[1,4,6,9]],
    after:['公开两枚雷','.... .f2. ....',[6]]
  },
  robot:{
    when:'占第一格前',
    select:'本轮占第一格前，选「扫整行」或「扫整列」，再点该行或列中的任意一格确认。',
    effect:'消耗 1 台，清掉整行或整列的普通雷，包括孢子。雷主不获金币，已有领地不变。',
    note:'矩阵、追击和净化雷都不会被清除。扫过的格子仍可能有雷。',
    view:'公开所选行或列，清掉的雷数和位置保密。',
    before:['选中整行','.n.. nspn ..f.',[4,5,6,7]],
    after:['净化雷还在','.n.. ..p. ..f.',[4,5,6,7]]
  },
  radar:{
    when:'埋雷时',
    select:'轮到你埋雷时，点「探测雷达」并确认，无需选格。',
    effect:'消耗 1 台，查看当前全图各格的地雷数量，包括同格叠雷。',
    note:'无法区分雷种和雷主，也看不到之后其他人新埋的雷。',
    view:'仅你可见，本次埋雷结束后读数消失。',
    before:['开启探测','...f .r.. ..f.',[5]],
    after:['仅自己可见','1..f .21. ..f1',[0,5,6,11]]
  }
};

export function itemWhen(id){return Object.hasOwn(guides,id)?guides[id].when:''}
export function itemTip(id){return Object.hasOwn(ITEMS,id)?ITEMS[id].text:''}

const mine='<circle r="5"/><path d="M0-8v3m8 5H5M0 8V5m-8-5h3M-6-6l2.5 2.5m9.5 9.5L3.5 3.5M-6 6l2.5-2.5M6-6L3.5-3.5"/>';
const marks={
  n:mine,
  a:'<circle r="5"/><path d="M0-8v16M-8 0H8"/>',
  f:'<path d="M-5 7V-7M-5-6Q-2-8 1-6T7-6V1Q4 3 1 1T-5 1Z" fill="currentColor"/>',
  x:'<path d="M0-9 2-3 7-6 4 0 9 2 3 3 3 9-1 4-7 7-4 1-9-2-3-3Z" fill="currentColor"/>',
  1:'<text y="5">1</text>',2:'<text y="5">2</text>'
};
const symbols={m:'matrix',c:'chase',p:'purge',s:'spore',v:'car',r:'radar'};
const labels={f:'领地',n:'普通雷',m:'矩阵',c:'追击',s:'孢子',p:'净化',v:'冲锋车',x:'爆炸',r:'雷达'};
const symbol=token=>symbols[token]?glyph(symbols[token]):'<svg viewBox="-12 -12 24 24" aria-hidden="true">'+marks[token]+'</svg>';
function legend(before,after){
  const visible=before[1]+after[1];
  return '<div class="sig-key">'+Object.keys(labels).filter(key=>visible.includes(key)).map(key=>
    '<span class="sig-'+key+'">'+symbol(key)+labels[key]+'</span>').join('')+'</div>';
}
function patch([caption,rows,lit,route],offset){
  const cells=[...rows.replaceAll(' ','')].map((token,i)=>{
    const mark=symbols[token]?'<g transform="translate(-9 -9) scale(.75)">'+glyph(symbols[token]).replace('<svg ','<svg width="24" height="24" ')+'</g>':marks[token]||'';
    return '<g transform="translate('+(12+i%4*24)+' '+(12+Math.floor(i/4)*24)+')">'+
      '<rect class="sig-cell'+(lit.includes(i)?' sig-lit':'')+'" x="-10.5" y="-10.5" width="21" height="21" rx="4"/>'+
      (mark?'<g class="sig-mark sig-'+token+'">'+mark+'</g>':'')+'</g>';
  }).join('');
  return '<g transform="translate('+offset+' 3)">'+cells+(route?'<path class="sig-route" d="'+route+'"/>':'')+
    '<text class="sig-caption" x="48" y="90">'+caption+'</text></g>';
}

function sketch({before,after}){
  return '<div class="sig-figure"><svg class="sig-picture" role="img" aria-label="效果示意图，'+before[0]+'，'+after[0]+'" viewBox="0 0 252 100">'+
    patch(before,12)+'<path class="sig-arrow" d="M117 39h17m-6-6 6 6-6 6"/>'+patch(after,144)+'</svg>'+legend(before,after)+'</div>';
}

export function itemGuide(id){
  if(!Object.hasOwn(guides,id))return '';
  const g=guides[id],item=ITEMS[id];
  return '<article class="sig-guide"><div class="sig-head"><span class="sig-icon">'+glyph(id)+'</span><div><h3>'+item.name+'</h3>'+
    '<div class="sig-price">'+item.price+' 金币 · 全局限量 '+item.stock+'</div></div><span class="sig-when">'+g.when+'</span></div>'+
    sketch(g)+'<dl><dt>用法</dt><dd>'+g.select+'</dd><dt>效果</dt><dd>'+g.effect+'</dd><dt>可见</dt><dd>'+g.view+'</dd></dl>'+
    '<div class="sig-note"><b>注意</b>'+g.note+'</div></article>';
}
