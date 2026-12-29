import {esc, icon, num} from './shared.js';
import {athletes, awards, portalTo, roster, trackFor, trackName, tracks} from './sport-rules.js';
import {twists} from './sport-twists.js';
import {mark, dice} from './sport-art.js';
import {sprite} from './sport-sprites.js';

function switcher(group, label, options, selected=options[0][0]) {
  return '<div class="sg-switch" role="group" aria-label="'+label+'" data-sg-set="'+group+'">'+
    options.map(([key,text])=>'<button type="button" value="'+key+'" aria-pressed="'+(key===selected)+'">'+text+'</button>').join('')+
    '</div>';
}

function more(title,text) {
  return '<details><summary>'+title+icon('down')+'</summary><p>'+text+'</p></details>';
}

function steps(duel) {
  const picks=duel?[1,2,2,1,1,2,2,1]:[1,2,3,3,2,1];
  const order=picks.map(seat=>'<b data-team="'+seat+'">'+seat+'</b>').join('');
  const team=[21,11,28].map((id,i)=>'<span>'+sprite(id)+(i<(duel?2:1)?icon('check'):'')+'</span>').join('');
  const cards=[
    ['轮抽组队','<div class="sg-order" aria-label="'+(duel?'每批选人座号':'三人局一轮往返示例')+'">'+order+'</div>',
      duel?'每批亮出 8 位，照图中顺序选。选完两批，每队 8 位。':'按座号轮流选，再倒着选回来。图示 3 人局，来回两趟各选 4 位。'],
    ['暗选上场','<div class="sg-picks">'+team+'</div>',
      duel?'每队按出场顺序点 2 位，再锁定。一起亮牌后，双方交替行动。':'每场选 1 位，点「锁定阵容」。大家都选好后，一起亮牌。'],
    ['掷骰冲线','<div class="sg-dash">'+dice(4)+sprite(15)+mark('flag')+'</div>',
      '掷骰前进，看手机用技能。终点在第 30 格，通常前两名拿奖。']
  ];
  return '<ol class="sg-steps" data-sg-team="'+(duel?'duel':'group')+'"'+(duel?' hidden':'')+'>'+
    cards.map(([title,art,text],i)=>'<li><h3><span>'+num(i+1)+'</span>'+title+'</h3>'+art+'<p>'+text+'</p></li>').join('')+'</ol>';
}

function quickStart() {
  return '<div class="sg-cover"><span>2–6 人 · 2 或 4 场</span><h3>抢前二，攒铜星</h3><b><em>奖牌和铜星计分，</em><em>总分最高获胜</em></b></div>'+
    '<div class="sg-row"><h3>每队选几位？</h3>'+switcher('team','玩家人数',[['group','3–6 人'],['duel','2 人']])+'</div>'+
    steps(false)+steps(true)+
    more('怎样开房和入座？','电脑开房，手机连同一 Wi-Fi 扫码入座。房主可先在「房间设置」保存赛程、赛道和卡池。真人和人机凑够 2 位后点「开始比赛」。房主和投屏不占座，想参赛可另用手机加入。')+
    more('想玩事件牌和传送门？','默认「巡回赛」的第 3、4 场跑中场奇遇和双向传送。选「极速 2 场」直接跑这两场。想各跑两次，选「二代赛道」和「标准 4 场」。')+
    more('怎么把选手招进队？','点一位候选人就能看完整技能。轮到你时，点「选入我的队伍」。双人局分两批选，3 到 6 人局一次亮出所有候选人，人数是队伍数的 4 倍。')+
    more('每场谁先走？','第一场随机。之后总分最低的队伍先走，同分时上一场落后的先走。双人局看每队名次最好的那位。如果甲队先走，顺序就是甲一、乙一、甲二、乙二。')+
    more('下场还能派同一位吗？','通常不行，每场从剩下的队员里选。少数技能允许再次出战。极速赛程只跑两场，不必用完所有队员。')+
    more('掉线了怎么办？','用原浏览器回座，换设备时输入回座码。房主页开着时，连续离线 3 分钟后人机会接手，回座就能继续操作。房主也能点「代行一步」。');
}

function medals(rounds,selected,circuit) {
  const rows=Array.from({length:rounds},(_,i)=>{
    const [gold,silver]=awards(i+1,rounds);
    return '<tr><th scope="row">第 '+(i+1)+' 场</th><td>'+trackName[trackFor(i+1,rounds,circuit)]+'</td><td>+'+gold+'</td><td>+'+silver+'</td></tr>';
  });
  return '<table data-sg-races="'+rounds+'" aria-label="'+rounds+' 场赛程得分"'+(rounds===selected?'':' hidden')+'>'+
    '<thead><tr><th>场次</th><th>赛道</th><th>金奖</th><th>银奖</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>';
}

export function sportTrackGuide(g) {
  const names={star:'铜星',double:'双星',trip:'绊倒',swap:'换位',twist:'抽牌'};
  const random=g?.layout==='random'&&!!g.cells;
  const layouts=random?{[g.track]:g.cells}:tracks;
  return '<summary>赛道会随机变化吗？'+icon('down')+'</summary>'+
    '<p>默认使用经典布局。选「随机布局」后，每场重排特殊格，奇遇标记会在中段换位置，传送门也会重新配对。切换卡池只影响选人。</p>'+
    Object.entries(layouts).map(([key,cells])=>'<h3>'+(random?'本场随机 · ':'经典 · ')+trackName[key]+' · '+Object.keys(cells).length+' 个特殊格</h3>'+
      '<ol>'+Object.entries(cells).map(([pos,effect])=>{
        const dest=portalTo(effect);
        const label=dest?'传送到第 '+dest+' 格':names[effect]||(effect>0?'前进':'后退')+Math.abs(effect)+' 格';
        return '<li aria-label="第 '+pos+' 格，'+label+'"><b>'+pos+'</b>'+mark(effect)+(names[effect]||'')+'</li>';
      }).join('')+'</ol>').join('');
}

function events() {
  const cards=Object.values(twists);
  return '<details class="sg-events"><summary>中场奇遇 · '+cards.length+' 张事件牌'+icon('down')+'</summary>'+
    '<p>过线者是第一个跑到或越过奇遇标记的选手。即时事件只结算一次，持续事件会影响本场余下的主移动。</p>'+
    '<ul>'+cards.map(({name,text,ongoing})=>
      '<li><b>'+esc(name)+'</b><small>'+(ongoing?'持续':'即时')+'</small><p>'+esc(text)+'</p></li>'
    ).join('')+'</ul></details>';
}

function course(g,rounds) {
  const circuit=g?(g.circuit??'base'):'tour';
  const tiles=[
    ['twist','中场奇遇','首位跑到或越过标记的选手自动抽牌。每场只抽一次，换位和瞬移不算。'],
    ['portal','双向传送','停在门上就传到标出的格子，可能前进，也可能后退。路过不传送。'],
    ['star','铜星','每颗 1 分，下一场还在'],['double','双星','一次拿 2 颗铜星'],
    [2,'前进','箭头写几就多走几格'],[-1,'后退','按数字往回退，最多退到起点'],
    ['trip','绊倒','下回合通常只起身，被动技能照常生效'],['swap','旋风','和最靠前的其他选手换位。你领跑时就和第二名换']
  ];
  return '<h3>特殊格怎么用？</h3><div class="sg-tiles">'+tiles.map(([key,title,text])=>
    '<div><span aria-hidden="true">'+mark(key)+'</span><b>'+title+'</b><p>'+text+'</p></div>').join('')+'</div>'+
    events()+
    '<div class="sg-row"><h3>每场能拿几分？</h3>'+switcher('races','赛程',[[4,'标准 4 场'],[2,'极速 2 场']],rounds)+'</div>'+
    medals(4,rounds,circuit)+medals(2,rounds,circuit)+
    '<div class="sg-rank">'+mark('crown')+'<p>总分相同，依次比较<b>金奖、银奖、铜星</b>的数量。都相同就并列。</p></div>'+
    '<details class="sg-tracks">'+sportTrackGuide(g)+'</details>'+
    more('传送后会再传回来吗？','不会。比如第 3 格和第 9 格是一对门，停在第 3 格会传到第 9 格，出口仍能触发选手技能。之后再停到第 9 格，才会传回第 3 格。')+
    more('什么是主移动？','轮到自己时，通常掷骰决定步数，这次移动就是主移动。有的选手可以用技能代替掷骰。踩到箭头多走的几格属于额外移动。')+
    more('经过和停下有什么区别？','比如从第 4 格走到第 7 格，你经过第 5、6 格，停在第 7 格。路过大香蕉会滑倒，停在它那格却没事。赛道上的星星和箭头也要停下才生效。')+
    more('多个技能同时触发怎么办？','先看轮到谁行动，那位选手的技能优先。其他人按行动顺序接着用，最后才轮到赛道格。别人掷骰时，你的手机也可能弹出选择。')+
    more('比赛会提前结束吗？','通常第一位冲线拿金奖，第二位冲线拿银奖，本场就结束。双人局可以包揽两奖。也有技能能改变名次、淘汰选手，甚至取消本场。')+
    more('什么时候进入冲线加赛？','长时间没有进展或满 300 回合时加赛。保留当前位置和得分，停用赛中技能和特殊格，依次掷骰直至决出名次。');
}

const first = new Set(roster('first')), second = new Set(roster('second'));
const series=id=>first.has(id)?'一代':second.has(id)?'二代':'DIY';

function directory() {
  const cards=Object.values(athletes);
  return '<div class="sg-find"><input type="search" data-sport-search placeholder="搜名字、技能或编号" aria-label="查找运动员">'+
    '<div data-sg-series>'+switcher('series','按系列筛选',['全部','一代','二代','DIY'].map(s=>[s,s]))+'</div>'+
    '<output aria-live="polite">'+cards.length+' 位</output></div>'+
    '<div class="sg-empty" data-sport-empty hidden>没有匹配的选手<button type="button" data-sg-clear>清除筛选</button></div>'+
    '<div class="sg-cards">'+cards.map(({id,name,when,summary})=>
      '<article data-sg-id="'+id+'"><div>'+sprite(id)+'<small>'+series(id)+' '+num(id)+'</small></div>'+
      '<div><h3>'+esc(name)+'<small>'+esc(when)+'</small></h3><p>'+esc(summary)+'</p></div></article>').join('')+'</div>';
}

export function sportGuide(g,rounds=4) {
  return '<div class="sg">'+
    switcher('page','运动会规则',[['start',mark('shoe')+'快速开局'],['course',mark('star')+'赛道计分'],['cards',sprite(21)+'选手图鉴']])+
    '<section data-sg-page="start">'+quickStart()+'</section>'+
    '<section data-sg-page="course" hidden>'+course(g,rounds)+'</section>'+
    '<section data-sg-page="cards" hidden>'+directory()+'</section></div>';
}

export function bindSportGuide(panel) {
  const guide=panel.querySelector('.sg');
  if(!guide)return;
  for(const group of guide.querySelectorAll('[data-sg-set]')){
    const key=group.dataset.sgSet;
    group.onclick=e=>{
      const button=e.target.closest('button');
      if(!button)return;
      for(const tab of group.children)tab.setAttribute('aria-pressed',tab===button);
      if(key==='series')return update();
      for(const item of guide.querySelectorAll('[data-sg-'+key+']')){
        item.hidden=item.getAttribute('data-sg-'+key)!==button.value;
        if(key==='page'&&!item.hidden)item.scrollTop=0;
      }
    };
  }
  const page=guide.querySelector('[data-sg-page="cards"]');
  const search=page.querySelector('[data-sport-search]'), filter=page.querySelector('[data-sg-series]');
  const cards=[...page.querySelectorAll('article')];
  function update() {
    const terms=search.value.normalize('NFKC').trim().toLowerCase().split(/\s+/);
    const chosen=filter.querySelector('[aria-pressed=true]').value;
    let count=0;
    for(const card of cards){
      const {id,name,when,cue,summary}=athletes[card.dataset.sgId];
      const text=[name,when,cue,summary,series(id)].join(' ').toLowerCase();
      card.hidden=(chosen!=='全部'&&series(id)!==chosen)||!terms.every(term=>
        /^#?\d+$/.test(term) ? Number(term.replace('#',''))===id : text.includes(term));
      if(!card.hidden)count++;
    }
    page.querySelector('output').textContent=count+' 位';
    page.querySelector('[data-sport-empty]').hidden=count>0;
    page.scrollTop=0;
  }
  search.oninput=update;
  page.querySelector('[data-sg-clear]').onclick=()=>{
    search.value='';
    filter.querySelector('button').click();
    search.focus();
  };
}
