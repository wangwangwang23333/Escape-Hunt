import {ESCAPE_HUNT} from './games.js';

// Called only for a successful local command. Never infer private actions
// from the shared stream or the public replay.
export function actionCue(type,data,before,after){
  if(before?.gameId!==ESCAPE_HUNT||after?.gameId!==ESCAPE_HUNT||
    !before.me||before.me==='host'||before.me!==after.me||
    before.code!==after.code||!(after.version>before.version))return;

  if(type==='done')return 'done';
  const prev=before.sheet,next=after.sheet;
  if(!prev?.plan||!next?.plan)return;
  const plan=next.plan;
  switch(type){
    case 'initiative':return 'card';
    case 'discussion':return data.ready&&!prev.plan.discussionDone?'done':undefined;
    case 'roll':return 'dice';
    case 'ration':{
      if(!plan.ration)return;
      const {water,food}=plan.ration;
      if(prev.plan.ration?.water===water&&prev.plan.ration?.food===food)return;
      return water||food?'rations':'done';
    }
    case 'items':{
      if(!plan.items||JSON.stringify(prev.plan.items)===JSON.stringify(plan.items))return;
      const {pills,adrenaline,juice}=plan.items;
      return pills?'heal':adrenaline?'boost':juice?'item':'done';
    }
    case 'sheet':break;
    default:return;
  }
  switch(data.op){
    case 'build':case 'bonus':return 'gear';
    case 'order':case 'draw':case 'discard':return 'card';
    case 'offer':case 'accept':case 'donate':return 'trade';
    case 'move':case 'skill':
      if(next.scan&&JSON.stringify(next.scan)!==JSON.stringify(prev.scan))return 'scan';
      if(data.op==='move')return 'move';
      if(next.job==='催眠师'&&!plan.hypnosisTarget)return;
      if(next.job==='驯兽师'&&next.bag.length===prev.bag.length)return;
      return 'skill';
    case 'effect':return 'room';
    case 'vote':return plan.vote&&plan.vote!==prev.plan.vote?'lock':undefined;
    // Locking a target never launches a rocket. Only settlement can do that.
    case 'rocket':return plan.rocket&&plan.rocket!==prev.plan.rocket?'lock':undefined;
    case 'keep':case 'air':case 'pick':case 'take':case 'recycle':
      // A recycler may spend its turn without finding space in the bag.
      return next.bag.length>prev.bag.length?'gear':undefined;
    case 'gold':return 'trade';
    case 'juice':case 'use':{
      // During the turn these are reservations, not resolved item effects.
      const item=data.op==='juice'?'果汁':data.item;
      const count=p=>p.use.filter(x=>x===item).length;
      return count(plan)>count(prev.plan)?'item':undefined;
    }
  }
}
