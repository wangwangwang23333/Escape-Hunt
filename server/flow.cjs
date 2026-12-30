'use strict';

const twins = require('./twins.cjs');
const {roster} = require('./roster.cjs');
const sheets = require('./sheets.cjs');
const forest = require('./forest.cjs');
const {remainingAt} = require('../public/match-clock.js');
const {isStarDiscussion} = require('../public/star-rules.js');

function options(source) {
  const out = {};
  for (const key of ['autoAdvance', 'skipDiscussion']) {
    if (source[key] === undefined) continue;
    if (typeof source[key] !== 'boolean') throw Object.assign(Error('请核对流程设置'), {status:400});
    out[key] = source[key];
  }
  return out;
}

function discussion(room) {
  const g = room.game;
  if (!g.autoAdvance || g.skipDiscussion || room.phase !== 'talk' ||
      g.openingPending || g.initiative?.pending) return null;
  const humans = [...room.players.keys()].map(id => room.sheets.get(id));
  return {total:humans.length, confirmed:humans.filter(s=>s.plan.discussionDone).map(s=>s.seat)};
}

// Each game defines its own timeout defaults.
function next(room, inventoryBlocker) {
  const {phase,game:g,deadline,current,round} = room;
  if (room.remaining!==null || deadline===null) return null;
  const ready = (key,delay=1200,type='advance') => ({key:[round,phase,current,key].join('/'),delay,type});
  const timed = (key=deadline,type='advance') => ready(key,remainingAt(room),type);
  if (phase==='twins') {
    if (!room.prefs.autoAdvance) return null;
    const {match, step, stage, ready:submitted, engine} = g.twins;
    const key = match + '/' + step;
    if (stage==='report') return timed(key+'/'+deadline,'twin');
    if (stage==='talk' && submitted.length<engine.people.length) return timed(key+'/'+deadline,'twin');
    if (stage==='move' && roster(room)[twins.current(g.twins)-1]?.bot) return ready(key,1800,'twin');
    // The action clock only reminds humans. Never replace an outstanding choice on timeout.
    return submitted.length===engine.people.length ? ready(key,1200,'twin') : null;
  }
  if (phase==='forest') {
    const job=timed(g.forest.match+'/'+g.forest.step+'/'+deadline,'forest');
    const automatic=forest.automatic(room), action=forest.botAction(room);
    if(!automatic&&!action)return null;
    if(action){
      // Leave room for the decision even on a one-second clock. Manual
      // timers are reminders, so a bot can still act after they expire.
      job.key+='/'+action.id+'/'+action.move.op;
      const delay=action.move.op==='done'?350:action.move.op==='bid'?1750:1450;
      job.delay=automatic?Math.min(Math.floor(job.delay*.8),delay):delay;
    }
    return job;
  }
  if (phase==='sports') {
    return g.sport?.stage==='podium' && g.sport.autoNext ? timed(deadline,'sport') : null;
  }
  if (phase==='starwar') {
    return isStarDiscussion(g.star?.stage) ? timed(g.star.stage+'/'+deadline,'star') : null;
  }
  if ((!g.autoAdvance && !g.skipDiscussion) || !room.guided || g.initiative?.pending) return null;
  if (phase==='talk' && !g.openingPending && g.skipDiscussion) {
    if (sheets.blockers(room) || inventoryBlocker(room)) return null;
    if (room.order.length>1 && [...room.sheets.values()].some(s=>
      s.job==='意见领袖' && !s.shadow && !s.plan.orderSet)) return null;
    return ready('skip');
  }
  if (!g.autoAdvance) return null;
  if (phase==='turn' && !room.finished.includes(current)) {
    return room.examples.some(p=>p.bot && p.seat===current) ? ready('bot',1800,'botAct') : null;
  }
  if (phase==='review' || phase==='playback') return timed();
  if (phase==='dice') return g.settlement?.dice?.result ? ready(g.settlement.dice.id,3600) : null;
  if (sheets.blockers(room) || inventoryBlocker(room)) return null;
  if (phase==='talk') {
    if (g.openingPending) return ready('opening');
    const d=discussion(room);
    return d.confirmed.length===d.total ? ready('discussed') : timed();
  }
  if (phase==='turn' && room.finished.length===room.order.length) {
    return ready('settle');
  }
  if (phase==='rations' || phase==='items') return ready('confirmed');
  return null;
}

// Timers never enter a checkpoint. Match the live object and the exact step
// again at execution, so stale callbacks can't advance a later turn.
function scheduler(inventoryBlocker,commit) {
  const timers=new Map();
  function cancel(room) {
    const job=timers.get(room);
    if (job) clearTimeout(job.timer);
    timers.delete(room);
  }
  function sync(room,retry=false) {
    const job=next(room,inventoryBlocker);
    const previous=timers.get(room);
    if (previous && previous.key===job?.key) return;
    cancel(room);
    if (!job) return;
    job.timer=setTimeout(()=>{
      if (timers.get(room)!==job) return;
      timers.delete(room);
      if (next(room,inventoryBlocker)?.key!==job.key) return sync(room);
      try { commit(room,job.type); }
      catch (error) {
        if (error.status===503) sync(room,true);
        else console.error('自动推进已停止',error.message);
      }
    },retry?Math.max(3000,job.delay):job.delay).unref();
    timers.set(room,job);
  }
  return {sync,cancel};
}

module.exports={options,discussion,scheduler};
