// Worked examples only. No room, player sheet or live public report is read.
const names=['青空','可可','北辰','松子'];
const weapons={
  '无武器':{bonus:0,gun:false,art:'empty'},
  '刀':{bonus:2,gun:false,art:'knife'},
  '手枪':{bonus:2,gun:true,art:'pistol'},
  '霰弹枪':{bonus:4,gun:true,art:'shotgun'}
};

const options=Object.keys(weapons);
const control=(i,weapon)=>'abcd'[i]+'-'+weapons[weapon].art;

function calculate(rows,gear){
  const fighters=rows.map(([power],i)=>{
    const weapon=gear[i];
    const {bonus,gun}=weapons[weapon];
    return {power,weapon,bonus,gun,strength:power+bonus};
  });
  const best=Math.max(...fighters.map(f=>f.strength));
  const leaders=fighters.filter(f=>f.strength===best);
  const suppression=leaders.some(f=>f.gun);
  const suppressed=fighters.some(f=>f.strength<best&&!f.gun)&&suppression;
  return fighters.map(f=>{
    const top=f.strength===best;
    const full=!top&&suppression&&!f.gun;
    // All training fighters start at 10 HP. Power 7 + shotgun 4 can
    // deal 11 damage, but even a full-health fighter loses at most 10.
    const raw=top?0:full?best:best-f.strength;
    const damage=Math.min(10,raw);
    const reason=top?(leaders.length>1?'并列免伤':suppressed?'持枪压制':'战力领先'):
      full?'无枪被压制':suppression?'持枪免压制':'扣战力差';
    return {...f,top,full,raw,damage,reason,best};
  });
}

function choices(i,current){
  return '<div class="tc-choices" role="group" aria-label="'+names[i]+'的武器">'+options.map(weapon=>{
    const name=weapon==='无武器'?'徒手':weapon;
    return '<button type="button" data-example="'+control(i,weapon)+'" aria-label="'+names[i]+' · '+name+
      '" aria-pressed="'+(weapon===current)+'"><i class="tc-art tc-'+weapons[weapon].art+
      '" aria-hidden="true"></i><span>'+name+'</span></button>';
  }).join('')+'</div>';
}

function table(label,fighters){
  const body=fighters.map(({power,weapon,bonus,strength,top,full,raw,damage,reason,best},i)=>{
    const calculation=top?'':raw>damage?raw+' → ':full?'全额 ':best+' − '+strength+' = ';
    const mark=top?'<span class="tc-best">最高</span>':'';
    return '<tr class="'+(top?'tc-leader':full?'tc-full':'tc-normal')+'">'+
      '<th scope="row"><span class="tc-player"><i class="tc-face tc-seat-'+(i+1)+'" aria-hidden="true"></i>'+
        '<span>'+('ABCD'[i])+' '+names[i]+'</span></span></th>'+
      '<td class="tc-gear">'+choices(i,weapon)+'</td>'+
      '<td class="tc-math"><span>'+power+' + '+bonus+' = <b>'+strength+'</b>'+mark+'</span></td>'+
      '<td class="tc-reason">'+reason+'</td>'+
      '<td class="tc-loss"><span>'+calculation+'<b>'+damage+'</b></span></td></tr>';
  }).join('');
  return '<div class="tc-sheet"><table class="tc-table" aria-label="'+label+'，'+fighters.length+' 人同房">'+
    '<thead><tr><th scope="col">玩家</th><th scope="col">点选武器</th><th scope="col">武力 + 加成 = 战力</th>'+
    '<th scope="col">判定</th><th scope="col">扣血</th></tr></thead><tbody>'+body+'</tbody></table></div>';
}

// Compare against the immediately preceding choice. A change to the leader's
// weapon may affect another player's damage but leave the leader unhurt.
function explain(fighters,previous,i){
  const f=fighters[i],old=previous[i];
  const action=names[i]+(f.weapon==='无武器'?'放下武器':'换上'+f.weapon);
  const strength=f.strength===old.strength?'战力仍为 '+f.strength:'战力 '+old.strength+' → '+f.strength;
  const delta=j=>Math.abs(previous[j].damage-fighters[j].damage);
  let j=i;
  for(let k=0;k<fighters.length;k++)if(delta(k)>delta(j))j=k;
  const hit=fighters[j];
  const cause=hit.top?(delta(j)?'战力最高':'战力最高，免伤'):hit.full?'无枪被压制':hit.gun?'持枪只扣差值':'按战力差计算';
  const change=delta(j)?'，扣血 '+previous[j].damage+' → '+hit.damage:'';
  const cap=fighters.some(v=>v.raw>v.damage)?'满血最多扣 10。':'';
  return action+'，'+strength+'。'+(j===i?'':names[j])+cause+change+'。'+cap;
}

function example(key,label,rows,why,seat,weapon){
  const initial=rows.map(([,w])=>w||'无武器');
  const changed=s=>s.gear.findIndex((w,i)=>w!==initial[i]);
  const activity={
    init:()=>({gear:initial.slice(),last:null}),
    view(s){
      const fighters=calculate(rows,s.gear);
      return {html:table(label,fighters),why:s.last&&changed(s)!==-1?
        explain(fighters,calculate(rows,s.last.gear),s.last.i):why};
    },
    act(s,key){
      const i=s.gear.findIndex((_,i)=>options.some(w=>control(i,w)===key));
      if(i<0)return;
      const choice=options.find(w=>control(i,w)===key);
      if(s.gear[i]===choice)return;
      s.last={i,gear:s.gear.slice()};
      s.gear[i]=choice;
    },
    next(s){
      const i=changed(s);
      if(i!==-1)return [control(i,initial[i]),'让'+names[i]+(initial[i]==='无武器'?'放下武器':'换回'+initial[i])+'，对比扣血'];
      if(s.last)return null;
      return [control(seat,weapon),'让'+names[seat]+'换上'+weapon+'，看看谁的扣血会变'];
    }
  };
  return {key,label,rows,html:activity.view(activity.init()).html,why,activity};
}

export const combatLesson={
  id:'combat',title:'战斗怎么算伤害',group:'战斗',chapters:['9'],
  intro:'同房两人战斗，三人及以上乱斗。暗影不参战，手术室正常救治的两人免战。战力最高者免伤，其余通常扣差值。最高者中有人持枪，落后的无枪者就扣最高战力的全额伤害。',
  cases:[
    example('ordinary','普通战斗',[[3],[3,'刀']],
      '战力等于武力加上武器和其他加成。刀和手枪都加 2，霰弹枪加 4。只有雇佣兵的刀算枪。',1,'手枪'),
    example('suppression','枪械压制',[[4,'霰弹枪'],[4,'手枪'],[5,'刀'],[5]],
      '最高战力的 A 持枪，B 也有枪只扣差值，C 和 D 无枪都扣满 8 血。',2,'手枪'),
    example('unarmed','无枪者最高',[[6,'刀'],[4,'手枪'],[5]],
      '持枪的 B 战力低于 A，无法压制，B 和 C 都按与 A 的战力差扣血。',0,'手枪'),
    example('tied','并列最高',[[4,'霰弹枪'],[6,'刀'],[4,'手枪'],[7]],
      'A 和 B 并列最高都免伤，其中 A 持枪，落后的无枪玩家 D 仍扣满 8 血。',0,'刀')
  ]
};
