'use strict';
const {randomInt} = require('node:crypto');

function check(condition,message,status=400) {
  if(!condition)throw Object.assign(Error(message),{status});
}
function shuffle(items){
  const a=items.slice();
  for(let i=a.length-1;i>0;i--){
    const j=randomInt(i+1);
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
const label=p=>String(p.seat).padStart(2,'0')+' 号';
// Keep the public name and seat at the time of the event, even after a move.
const snapshot=({id,name,seat})=>({id,name,seat});
function log(f,text,people=[],kind){
  const event={round:f.round,text,...(kind?{kind}:{}),people:people.map(snapshot)};
  f.events.push(event);
  return event;
}
module.exports={check,label,shuffle,log,snapshot};
