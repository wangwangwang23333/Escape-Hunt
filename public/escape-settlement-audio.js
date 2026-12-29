import {targets} from './effects.js';
import {ids} from './routes.mjs';

// Use only the displayed step. In particular, the map's personal detail
// and a player's planned rocket target are never evidence of an attack.
export function settlementCue(index,frame){
  const {text,map,hp}=frame??{};
  if(typeof text!=='string'||!text)return;
  switch(index){
    case 0:
      if(hp?.some(row=>row.delta))return 'room';
      break;
    case 1:
      if(map?.duels?.length||map?.melees?.length)return 'battle';
      break;
    case 2:{
      const prefix='发生暗影吸血 · ';
      if(text.startsWith(prefix)&&text.slice(prefix.length).split('、').every(id=>ids.includes(id)))return 'shadow';
      break;
    }
    case 3:
      if(targets(index,text).length)return 'rocket';
      break;
    case 4:
      if(map?.added?.length||hp?.some(row=>row.delta<0))return 'gas';
      break;
    case 5:
      if(/(?:^|；)(?:[1-9]|10) 号(?:交水和粮食|交水|交粮食|未交)(?:；|$)/.test(text))return 'rations';
      break;
    case 6:
      if(/(?:^|；)(?:[1-9]|10) 号使用药片(?:；|$)/.test(text))return 'heal';
      if(/(?:^|；)(?:[1-9]|10) 号使用肾上腺素(?:；|$)/.test(text))return 'boost';
      if(/(?:^|；)(?:[1-9]|10) 号使用果汁（[1-6] 点）(?:；|$)/.test(text))return 'item';
      break;
    case 7:
      if(/(?:^|；|、)(?:[1-9]|10) 号复活(?:；|$)/.test(text))return 'revive';
      if(/(?:^|；|、)(?:[1-9]|10) 号成为暗影(?:；|$)/.test(text))return 'death';
  }
}
