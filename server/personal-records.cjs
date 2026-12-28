'use strict';

// The active log belongs to one round. Finished records are immutable and
// shared by undo checkpoints, like journeys, but never sent to the board.
function append(p,text) {
  (p.log??=[]).push(text);
}

function begin(room) {
  for (const p of room.sheets.values()) {
    p.log=[];
    p.logRound=room.round;
  }
}

const heading=/^第 (\d+) 轮 · (\d+) 生命$/;
const opening=/^(?:肾上腺素生效，|复活后首轮，|在 B?\d+ 复活，生命 \d+，本轮免毒气和水粮)/;

// Older builds kept a sliding window of 24 strings across rounds. Match
// the owner, round and branch, and never use redo or another seat's log.
function lines(room,id,flow,p) {
  const round=flow.round;
  if (p.logRound===round) return {logs:p.log.slice()};
  const tail=p.log||[];
  const start=rows=>rows.findIndex(t=>Number(heading.exec(t)?.[1])===round);
  function fromStart(rows,i) {
    while (i && opening.test(rows[i-1])) i--;
    return rows.slice(i);
  }
  const i=start(tail);
  if (i>=0) return {logs:fromStart(tail,i)};
  let logs=[], partial=false;
  // A long round may have lost the header even from its review. Stitch
  // overlapping windows from the surviving timeline, if one still exists.
  for (const {flow:f} of [...(room.undo||[]),{flow}]) {
    if (f.round!==round || !f.guided) continue;
    const owner=f.sheets?.get(id);
    if (owner?.seat!==p.seat) continue;
    const rows=owner.log||[], index=start(rows);
    if (index>=0) logs=fromStart(rows,index);
    else {
      const last=rows.findLastIndex(t=>heading.test(t));
      if (last>=0) continue;
      let overlap=Math.min(rows.length,logs.length);
      while (overlap && !rows.slice(0,overlap).every((t,k)=>logs[logs.length-overlap+k]===t)) overlap--;
      if (!overlap && rows.length) partial=true;
      logs.push(...rows.slice(overlap));
    }
  }
  return {logs,partial:partial||!logs.length};
}

function snapshot(room,id,flow,turn) {
  const p=flow.sheets.get(id);
  const {round}=flow, plan=p.plan||{};
  const {logs,partial}=lines(room,id,flow,p);
  const marker=logs.map(t=>heading.exec(t)).find(Boolean);
  const prior=room.history?.find(h=>h.round===round-1)?.scores?.find(q=>q.seat===p.seat);
  const startHp=marker?Number(marker[2]):round===1?10:prior?.score;
  const live=flow.game.journey?.entries?.[p.seat];
  const route=turn?.route || live?.route || (live?.start?[live.start,...(plan.path||[])]:p.location?[p.location]:[]);
  const paid=flow.report?.[5]?.split('；').find(t=>t.startsWith(p.seat+' 号'));
  return {
    round,startHp,hp:p.hp,shadow:p.shadow,route:[...route],
    logs:logs.filter(t=>!heading.test(t)),inventory:[...p.bag],
    ...(partial && {partial:true}),
    ...(plan.vote && {vote:plan.vote,weight:plan.weight||1}),
    ...(plan.rocket && {rocket:plan.rocket}),
    ...(paid && {ration:paid.slice((p.seat+' 号').length)}),
    ...(plan.recap?.round===round && {gas:plan.recap.gas}),
    ...(flow.game.ended && {final:true})
  };
}

function previous(room,id) {
  const saved=room.game.personalRounds?.get(id);
  if (saved) return saved;
  const seat=room.sheets.get(id).seat;
  const rows=[];
  for (const h of room.history||[]) {
    const turn=room.game.journeys?.find(j=>j.round===h.round)?.turns?.find(t=>t.seat===seat);
    const end=h.scores?.find(q=>q.seat===seat)?.score;
    const step=room.undo?.findLast(({type,flow:f})=>type==='advance' && f.guided && f.round===h.round &&
      f.phase==='review' && f.sheets?.get(id)?.seat===seat && f.sheets.get(id).hp===end);
    if (step) rows.push(snapshot(room,id,step.flow,turn));
    else if (room.phase==='ended' && h.round===room.round) rows.push(snapshot(room,id,room,turn));
    else if (Number.isInteger(end)) {
      // A trimmed undo stack may still have the person's final route. Do
      // not infer inventory, decisions or damage sources from later rounds.
      rows.push({round:h.round,hp:end,shadow:end===0,route:turn?.route||[],logs:[],partial:true});
    }
  }
  return rows;
}

function view(room,id) {
  const rows=previous(room,id);
  if (rows.at(-1)?.round===room.round) return rows;
  return [...rows,snapshot(room,id,room)];
}

// Called before journey.finish clears the round's departure points.
function finish(room) {
  const archived=new Map();
  for (const id of room.players.keys()) {
    if (room.sheets.has(id)) archived.set(id,view(room,id));
  }
  room.game.personalRounds=archived;
}

module.exports={append,begin,view,finish};
