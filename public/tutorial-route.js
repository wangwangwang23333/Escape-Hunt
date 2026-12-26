import {ids, spawn, name, neighbors, pathTo} from './routes.mjs';
import {W, H, diagram, box} from './schematic.js';

const stats = [
  {key:'power', label:'武力', min:0, target:3},
  {key:'speed', label:'速度', min:1, target:3},
  {key:'load', label:'负重', min:0, target:4}
];
const left = s => 10 - s.power - s.speed - s.load;
const button = (key, label, disabled, attrs='') =>
  `<button type="button" data-practice="${key}"${disabled?' disabled':''} ${attrs}>${label}</button>`;

const setup = {
  init:()=>({birth:'', power:2, speed:3, load:3}),
  view(s, done) {
    const available = left(s);
    const births = spawn.map(id=>button('birth-'+id, id, done,
      `aria-pressed="${s.birth===id}" aria-label="出生房 ${id}"`)).join('');
    const counters = stats.map(({key,label,min})=>
      `<div class="tr-counter"><b>${label}</b>` +
      button('minus-'+key, '−', done || s[key]<=min, `aria-label="减少${label}"`) +
      `<strong>${s[key]}</strong>` +
      button('plus-'+key, '+', done || !available, `aria-label="增加${label}"`) +
      '</div>').join('');
    return {
      glyph:'skill', title:'开局加点', submit:'确认加点和出生房',
      disabled:!s.birth || available!==0,
      result:`已选 ${s.birth}，等待出生战斗`,
      html:`<div class="tr-lab">
        <div class="tr-job"><b>饮品师</b>开局有 2 瓶果汁，不占负重。<br>可给他人使用，先选 3 张效果卡再抽。</div>
        <div class="tr-caption">出生房 <span>${s.birth?'已选 '+s.birth:'任选一间'}</span></div>
        <div class="tr-spawn">${births}</div>
        <div class="tr-caption">基因点 · 共 10 点 <span>剩余 ${available} 点</span></div>
        <div class="tr-stats">${counters}</div>
      </div>`
    };
  },
  act(s, key) {
    if (key.startsWith('birth-') && spawn.includes(key.slice(6))) s.birth=key.slice(6);
    for (const stat of stats) {
      if (key==='plus-'+stat.key && left(s)>0) s[stat.key]++;
      if (key==='minus-'+stat.key && s[stat.key]>stat.min) s[stat.key]--;
    }
  },
  next(s) {
    if (!s.birth) return ['birth-103','选 103 作为出生房'];
    if (left(s)>0) {
      const stat = stats.find(({key,target})=>s[key]<target);
      return ['plus-'+stat.key,'给'+stat.label+'加 1 点'];
    }
    return ['submit','确认加点和出生房'];
  }
};

function mapButton(id, done) {
  const {x,t,w,h}=box(id);
  return button('map-'+id, '', done, `class="tr-hit" aria-label="地图上选 ${id} ${name(id)}" style="left:${100*x/W}%;top:${100*t/H}%;width:${100*w/W}%;height:${100*h/H}%"`);
}

// Only map taps may extend a route by more than a single step.
function routeScene(start, example, budget, rope=false) {
  const target=example.at(-1);
  const adjacent=s=>s.path.length<budget ? neighbors(s.path.at(-1)||start,{rope}) : [];
  function leg(s,id) {
    if(s.path.length>=budget)return [];
    const steps=pathTo(s.path.at(-1)||start,id,{rope});
    return steps && steps.length<=budget-s.path.length ? steps : [];
  }
  return {
    init:()=>({path:[]}),
    view(s, done) {
      const route=[start,...s.path], focus=route.at(-1), options=adjacent(s);
      const arrived=focus===target, remaining=budget-s.path.length;
      const reachable=ids.filter(id=>leg(s,id).length);
      const map=diagram({route,focus,adjacent:options});
      const choices=options.map(id=>button('go-'+id, `<b>${id}</b><span>${name(id)||'普通房'}</span>`, done)).join('');
      const status=arrived?'已到武器库，可以确认':remaining?'点亮色房间或下方按钮':'步数已用完，退一步再试';
      return {
        glyph:'map', title:rope?'绳索跨层':'选择路线',
        submit:rope?'确认沿绳索下楼':'确认到 B107 武器库', disabled:!arrived,
        result:`已抵达 B107 武器库，用了 ${s.path.length} 步`,
        html:`<div class="tr-lab">
          <div class="tr-caption">${rope?'持绳下楼':'目的地'} · B107 武器库 <span>剩 ${remaining} 步</span></div>
          <div class="tr-chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${map}</svg>${reachable.map(id=>mapButton(id,done)).join('')}</div>
          <div class="tr-trail"><b>${route.join(' → ')}</b>${button('undo','退一步',done||!s.path.length)}</div>
          ${choices?`<div class="tr-choices">${choices}</div>`:`<div class="tr-status">${status}</div>`}
        </div>`
      };
    },
    act(s, key) {
      if (key==='undo') s.path.pop();
      else if(key.startsWith('map-')) s.path.push(...leg(s,key.slice(4)));
      else if(key.startsWith('go-') && adjacent(s).includes(key.slice(3))) s.path.push(key.slice(3));
    },
    next(s) {
      if (s.path.at(-1)===target) return ['submit','确认到达武器库'];
      if (s.path.some((id,i)=>id!==example[i])) return ['undo','退一步，回到示范路线'];
      const next=example[s.path.length];
      return ['go-'+next,rope?'用绳索下到 B107':'点选相邻房间 '+next];
    }
  };
}

export const routeScenes={setup, move:routeScene('103',['B106','B107'],3), special:routeScene('104',['B107'],1,true)};
