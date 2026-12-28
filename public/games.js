// Shared by the browser and room service. Older rooms have no gameId.
import {MAX_SEATS} from './seats.js';

export const ESCAPE_HUNT='escape-hunt';
export const STARWAR='starwar';
export const DEFAULT_GAME=ESCAPE_HUNT;
const catalog=[
  {id:ESCAPE_HUNT,name:'禁闭逃杀',label:'职业版',maxSeats:MAX_SEATS},
  {id:STARWAR,name:'星际之战',label:'StarWar',maxSeats:9}
];

// A new entry gets the common lobby.
export const games=Object.freeze(catalog.map(game=>Object.freeze({
  ...game,lobbyOnly:![ESCAPE_HUNT,STARWAR].includes(game.id)
})));

export function getGame(id=DEFAULT_GAME){
  return games.find(game=>game.id===id);
}
