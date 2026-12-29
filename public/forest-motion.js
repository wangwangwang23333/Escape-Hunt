import {avatar} from './avatars.js';
import {esc,icon,num} from './shared.js';
import {forestName} from './forest-cards.js';
import {huntReplay} from './forest-duels.js';
import {defaultForestRules,skillNames} from './forest-rules.js';
import {skillEmblem} from './forest-emblems.js';

const blade='<path d="M-6 23V-39L0-58 6-39V23Z" fill="#e7fff7"/><path d="M0-58 6-39V23H0Z" fill="#80c3bc"/>'+
  '<path d="M-18 19 0 24 18 19 16 27 5 30 3 48H-3L-5 30-16 27Z" fill="#ffca68"/>'+
  '<path d="M-5 33H5M-5 38H5M-5 43H5" stroke="#885831" stroke-width="3"/><circle cy="49" r="5" fill="#ffde86"/>';
const clash='<svg class="fd-clash" viewBox="-90 -90 180 180" aria-hidden="true">'+
  '<circle r="69" fill="#071f22" stroke="#90d6b8" stroke-opacity=".48"/>'+
  '<circle r="76" fill="none" stroke="#90d6b8" stroke-opacity=".48" stroke-dasharray="2 12.92" stroke-width="6"/>'+
  '<g class="fd-steel"><g transform="rotate(-46)">'+blade+'</g></g><g class="fd-steel fd-slash"><g transform="rotate(46)">'+blade+'</g></g>'+
  '<path class="fd-spark" fill="#fff8c2" d="M0-86 6-12 32-34 13-5 87 0 13 6 32 34 5 14 0 86-5 14-32 34-13 6-87 0-13-5-32-34-6-12Z"/></svg>';
const crown='<svg class="fd-crown" viewBox="0 0 80 42" aria-hidden="true"><path fill="currentColor" d="m6 8 19 11L40 2l15 17L74 8 64 33H16zM16 37h48v4H16z"/><path fill="#613919" d="m40 12 7 10-7 7-7-7z"/></svg>';
const noFight=['skip','void','spike'];
const titles={draw:'双方战平',void:'捕食作废',skip:'跳过此击',spike:'尖刺致死'};
const idLabel=p=>num(p.seat)+' 号';

function portrait(s,p,role,status){
  const who=s.players.find(q=>q.id===p.id);
  const mine=s.forest.self?.id===p.id;
  return '<div class="fd-fighter" data-status="'+status+'">'+
    '<div class="fd-role">'+role+(mine?'<b>我</b>':'')+'</div>'+
    '<div class="fd-portrait">'+avatar(p.seat,false,who?.avatar)+(status==='won'?crown:'')+'</div>'+
    '<div class="fd-number">'+num(p.seat)+'</div>'+forestName({...p,bot:who?.bot},true)+'</div>';
}

function skillDetail(c){
  const owner=idLabel(c.owner),other=idLabel(c.subject);
  const labels={
    2:other+' 受到 1 点反伤',
    3:owner+' · '+c.label,
    5:owner+' 额外吸取 2 点生命',
    6:'字母相同，'+owner+' 凭两栖获胜',
    7:owner+' 复制了 '+other+' 的收益',
    8:owner+' 发起额外捕食',
    9:c.label==='转移攻击'?owner+' 闪避，改由 '+other+' 迎战':owner+' 免受额外捕食',
    11:owner+(c.label==='减少损失'?' 少损失 2 点生命':' 额外吸取 2 点生命'),
    12:owner+(c.label==='两人出局获益'?' 因两人出局获得 10 点生命':' 因有人出局获得 5 点生命'),
    13:owner+' 依次攻击 '+c.total+' 个目标',
    14:c.label==='小狼跟随'?other+' 跟随狼王出击':owner+' 获得小狼的分成',
    15:owner+' 替 '+other+' 迎战',
    16:owner+' 和 '+other+' 同时出局',
    17:owner+' 弃两张牌，免受本次伤害',
    18:owner+' 本轮不再被选为目标',
    20:owner+' 无需打出号码卡'
  };
  return labels[c.skill]||owner+' · '+c.label;
}
function crest(id){
  return '<span class="fd-crest">'+skillEmblem(id)+'</span>';
}

function skillScene(s,c){
  const redirect=c.skill===15||c.skill===9&&c.label==='转移攻击';
  const owner=c.owner,subject=c.subject;
  const roles={
    2:['反伤','进攻'],3:['免疫','对手'],5:['吸取','落败'],6:['获胜','落败'],7:['寄生者','宿主'],
    8:['进攻','目标'],9:['免疫','进攻'],11:['巨大化','对手'],12:['食腐','出局'],13:['进攻','首个目标'],
    14:['狼王','小狼'],16:['剧毒','一同出局'],17:['断尾','进攻'],18:['冬眠','迎战'],20:['进攻','目标']
  }[c.skill]||['发动','目标'];
  // Keep the attacker on the left even when the defender triggers a skill.
  const reverse=!redirect&&subject.id===c.attacker.id;
  const left=redirect?c.attacker:reverse?subject:owner;
  const right=redirect?c.defender:reverse?owner:subject;
  const first=redirect?portrait(s,c.target,'原目标','before'):'';
  const badge='<div class="fd-middle">'+crest(c.skill)+'<span class="fd-trace"></span></div>';
  return '<div class="fd-match fd-cast'+(redirect?' fd-redirect':'')+'">'+
    portrait(s,left,redirect?'进攻':roles[reverse?1:0],!redirect&&!reverse?'caster':'even')+badge+
    '<div class="fd-receiver">'+first+portrait(s,right,redirect?'接替迎战':roles[reverse?0:1],redirect?'after':reverse?'caster':'even')+'</div></div>'+
    '<div class="fd-conclusion"><h1 id="fd-outcome">'+skillNames[c.skill]+'</h1>'+
    '<p class="fd-explain">'+esc(skillDetail(c))+'</p>'+
    (c.also.length?'<div class="fd-linked">'+c.also.map(q=>'<span>'+skillEmblem(q.skill)+
      '<b>'+skillNames[q.skill]+'</b> '+(q.owner.id!==owner.id?idLabel(q.owner)+' · ':'')+esc(q.label)+'</span>').join('')+'</div>':'')+'</div>';
}

function duelScene(s,h){
  const {attacker:a,defender:d,target,effects,outcome}=h;
  const winner=outcome==='win'?a:outcome==='loss'?d:null;
  const status=p=>winner?winner===p?'won':'lost':'even';
  const redirected=target&&target.id!==d.id;
  const subtitle=[h.wolf?'小狼跟随':h.extra?'额外捕食':'',h.total>1?'目标 '+(h.index+1)+' / '+h.total:'',
    redirected?'原目标 '+idLabel(target):''].filter(Boolean);
  const caption=winner?'<em>'+idLabel(winner)+'</em> 战胜 '+idLabel(winner===a?d:a):titles[outcome];
  const tags=effects.filter(t=>t!=='小狼跟随');
  return '<div class="fd-match">'+portrait(s,a,'进攻',status(a))+
    '<div class="fd-middle">'+(noFight.includes(outcome)?icon(outcome==='spike'?'alert':'close'):clash)+
    '<span class="fd-direction" aria-hidden="true"></span></div>'+
    portrait(s,d,noFight.includes(outcome)?'目标':'迎战',status(d))+'</div>'+
    '<div class="fd-conclusion"><h1 id="fd-outcome">'+caption+'</h1>'+
    '<div class="fd-public">'+[...subtitle,...tags].map(label=>'<span>'+esc(label)+'</span>').join('')+'</div></div>';
}

export function huntScene(s,{event,index,total},replay=false){
  const {cue,hunt,round}=event;
  const h=cue||hunt;
  const context='第 '+round+' 轮 · '+(h.n?h.n+' 点':'')+'捕食';
  const rules=s.forestRules??defaultForestRules;
  const instant=(cue?rules.cueMs:rules.resultMs)<1250;
  return '<div class="fd-stage" '+(instant?'data-quick ':'')+(cue?'data-skill="'+cue.skill+'"':'data-kind="'+hunt.outcome+'"')+'>'+
    '<div class="fd-forest"></div><div class="fd-motes" aria-hidden="true">'+
    Array.from({length:18},(_,i)=>'<i style="--left:'+(i*17%97)+'%;--top:'+(i*29%83+12)+'%;--lag:'+(i%7)*-350+'ms"></i>').join('')+'</div>'+
    '<div class="fd-banner"><strong>'+context+'</strong>'+
    (total>1?'<span>第 '+(index+1)+' / '+total+' 幕</span>':'')+'</div>'+
    (cue?skillScene(s,cue):duelScene(s,hunt))+
    '<div class="fd-hold"><div class="fd-rail"><i></i></div>'+
    (replay?'<button type="button" data-dismiss>'+icon('back')+'结束重看</button>':
      '<span data-wait>'+(index+1<total?'即将揭晓下一幕':'即将继续对局')+'</span>')+'</div>'+
    (replay?'<div class="fd-replay">重看 · 当时座号</div>':'')+'</div>';
}

// The server owns the live barrier. A replay is local only, and can never
// hold up a real turn. Reusing the dialog keeps notes and filters underneath.
export function createHuntMotion(panel,sound,now){
  let active=null,reconnecting;
  function cancel(){
    if(!active)return;
    active.abort.abort();
    clearTimeout(active.impact);
    clearTimeout(active.end);
    active=null;
    panel.close();panel.replaceChildren();
  }
  panel.addEventListener('cancel',e=>{
    e.preventDefault();
    if(active?.replay)cancel();
  });
  panel.addEventListener('click',e=>{if(active?.replay&&e.target.closest('[data-dismiss]'))cancel()});
  function show(s,result,key,sequence,quiet){
    const replay=!!sequence;
    const {hunt,cue}=result.event;
    const rules=s.forestRules??defaultForestRules;
    const duration=cue?rules.cueMs:rules.resultMs;
    const elapsed=replay?0:Math.max(0,Math.min(duration,duration-(s.deadline-now())));
    const remaining=duration-elapsed;
    const run=active={key,replay,step:s.forest.step,abort:new AbortController()};
    panel.style.setProperty('--duration',duration+'ms');
    panel.style.setProperty('--elapsed',-elapsed+'ms');
    panel.innerHTML=huntScene(s,result,replay);
    panel.showModal();
    if(!quiet&&remaining>250){
      if(cue)sound.skill(cue.skill,run.abort.signal);
      else{
        const impact=duration<1250?0:480;
        if(impact&&elapsed<180&&!noFight.includes(hunt.outcome))sound.strike(run.abort.signal);
        run.impact=setTimeout(()=>sound.result(hunt.outcome,run.abort.signal),Math.max(0,impact-elapsed));
      }
    }
    run.end=setTimeout(()=>{
      if(replay){
        const index=result.index+1;
        cancel();
        if(index<sequence.length&&!document.hidden)
          show(s,{event:sequence[index],index,total:sequence.length},key,sequence,false);
        return;
      }
      const wait=panel.querySelector('[data-wait]');
      if(wait)wait.textContent='等待同步…';
    },remaining+(replay?0:450));
  }
  function sync(s,old){
    const f=s.forest,result=f?.result;
    const quiet=reconnecting===s||!old?.forest||old.forest.match!==f?.match||s.version!==old.version+1;
    reconnecting=null;
    if(!f||document.hidden){cancel();return}
    if(!result){
      if(!active?.replay||active.step!==f.step||old?.forest?.match!==f.match)cancel();
      return;
    }
    const key=f.match+'/'+f.step+'/'+s.deadline;
    if(active?.key===key)return;
    cancel();
    show(s,result,key,false,quiet);
  }
  function replay(s,index){
    const sequence=huntReplay(s.forest,index);
    if(!sequence.length||s.forest.result||document.hidden)return;
    cancel();
    show(s,{event:sequence[0],index:0,total:sequence.length},'',sequence,false);
  }
  return {sync,replay,cancel,reconnect:s=>{reconnecting=s}};
}
