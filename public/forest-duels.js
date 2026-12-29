// Older matches only recorded the winner first. A declaration (or a wolf
// follow-up) is needed to disambiguate who attacked. Never use today's seats.
export function huntResults(f){
  const rows=[];
  let n,attacker,wolf,extra,round;
  for(const e of f.events){
    if(e.cue)continue;
    if(e.hunt){rows.push(e);continue}
    const {text,people=[]}=e;
    if(e.round!==round){round=e.round;n=undefined;attacker=null}
    const opening=/^(\d+) 点捕食 · /.exec(text);
    if(opening){n=Number(opening[1]);attacker=null}
    if(/^\d+ 号 (?:额外)?捕食 \d+ 号/.test(text)){
      attacker=people[0];extra=text.includes('额外');wolf=null;
    }else if(/^小狼 \d+ 号 跟随攻击 /.test(text))wolf=people[0];
    else if(e.kind==='duel'&&people.length===2){
      const a=wolf||attacker;
      if(!a||!people.some(p=>p.id===a.id))continue;
      const defender=people.find(p=>p.id!==a.id);
      if(!defender)continue;
      const outcome=text.includes('战平')?'draw':people[0].id===a.id?'win':'loss';
      const effects=text.split(' · ')[1]?.split('、')||[];
      rows.push({...e,hunt:{n,attacker:a,defender,target:defender,outcome,effects,wolf:!!wolf,extra:!!extra}});
      wolf=null;
    }
  }
  return rows;
}

// One hit may straddle a response (e.g. a redirect, then a tail decision).
// Link by recorded hit, never by adjacent events or today's seats.
export function huntReplay(f,index){
  const hit=huntResults(f)[index],h=hit?.hunt;
  if(!h?.hitId)return hit?[hit]:[];
  const scenes=f.events.filter(e=>e===hit||e.cue&&(e.cue.hitId===h.hitId||
    e.cue.opening&&h.action!=null&&e.cue.action===h.action));
  const pos=scenes.indexOf(hit);
  if(pos<scenes.length-1)scenes[pos]={...hit,hunt:{...h,effects:[]}};
  return scenes;
}
