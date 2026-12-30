// Keep tower coordinates in saved games and moves. Number each floor left to right.
export function roomNumber(id){
  if(!/^[WE][1-8][1-3]$/.test(id))return id;
  return id[1]+'0'+(Number(id[2])+(id[0]==='E'?3:0));
}

// Reports can include several destinations, including in existing saves.
export function roomText(text){
  return text.replace(/^抵达 ([WE][1-8]2) 走廊$/, '抵达 $1 楼梯').replace(/\b[WE][1-8][1-3]?\b/g,id=>id.length===3?roomNumber(id):
    (id[0]==='W'?'西塔':'东塔')+id[1]+' 层');
}

// Group only public events, with no link between a seat and a location.
export function publicNews(lines){
  const groups=new Map(),gas=[],other=[];
  for(const text of lines){
    if(text.startsWith('新增污染 · ')){
      gas.push(text.replace('新增污染 · ','新增毒区 ').replaceAll(' 层两塔、','、'));
      continue;
    }
    const match=/^([WE]\d\d) (战斗|乱斗|暗影吸血)$|^(\d+) 号(成为暗影|复活)$/.exec(text);
    if(!match){other.push(text);continue}
    const kind=match[2]||match[4];
    if(!groups.has(kind))groups.set(kind,[]);
    groups.get(kind).push(match[1]||match[3]);
  }
  const ordered=Array.from(groups,([kind,places])=>
    places.join('、')+(kind==='成为暗影'||kind==='复活'?' 号':' ')+kind);
  return [...gas,...ordered,...other];
}
