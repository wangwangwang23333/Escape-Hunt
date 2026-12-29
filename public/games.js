// Shared by the browser and room service. Older rooms have no gameId.
import {MAX_SEATS} from './seats.js';

export const ESCAPE_HUNT='escape-hunt';
export const STARWAR='starwar';
export const SPORTS='sports';
export const FOREST='forest';
export const DEFAULT_GAME=ESCAPE_HUNT;
// Independent bots can fill a room even before the first human joins.
const catalog=[
  {id:ESCAPE_HUNT,name:'禁闭逃杀',label:'职业版',maxSeats:MAX_SEATS},
  {id:STARWAR,name:'星际之战',label:'StarWar',maxSeats:9,independentBots:true},
  {id:SPORTS,name:'胡闹运动会',label:'欢乐竞速',minPlayers:2,maxSeats:6,independentBots:true},
  {id:FOREST,name:'森林之战',label:'森林进化论',minPlayers:6,maxSeats:14,defaultCapacity:10,independentBots:true}
];

// A new entry gets the common lobby.
export const games=Object.freeze(catalog.map(game=>Object.freeze({
  minPlayers:1,defaultCapacity:game.maxSeats,...game,lobbyOnly:![ESCAPE_HUNT,STARWAR,SPORTS,FOREST].includes(game.id)
})));

export function getGame(id=DEFAULT_GAME){
  return games.find(game=>game.id===id);
}
