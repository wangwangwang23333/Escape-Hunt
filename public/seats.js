// A room's head count and the set of selectable seat numbers are independent.
// The nine-seat demo and new games share the same recommended pool.
export const MAX_SEATS=10;
export const recommendedJobs=Object.freeze(['驯兽师','黑客','化学家','雇佣兵','富豪','意见领袖','入殓师','私家侦探','暗影使者']);
export const DEMO_SEATS=recommendedJobs.length;
export const extraJob='催眠师';
export const isProgram=pool=>pool?.length===DEMO_SEATS&&recommendedJobs.every(job=>pool.includes(job));

// The extra card is only dealt for a full table with the exact recommended preset.
// A custom shortlist must still be large enough to deal unique occupations.
export function jobsFor(prefs,seated){
  return prefs.guided===true&&seated===MAX_SEATS&&isProgram(prefs.jobs)
    ? [...prefs.jobs,extraJob] : prefs.jobs;
}

// The portrait sheet has nine faces plus one standalone illustration.
const extraFaces=['toon-3','toon-5','toon-6','toon-7'];
export function seatFace(seat){
  if(!Number.isInteger(seat)||seat<1)return 'original-1';
  return seat<=10?'original-'+seat:extraFaces[seat-11]??'original-1';
}
