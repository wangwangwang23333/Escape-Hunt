// A room's head count and the set of selectable seat numbers are independent.
// The original demonstration keeps the nine occupations in show order.
export const MAX_SEATS=10;
export const recommendedJobs=Object.freeze(['驯兽师','饮品师','化学家','雇佣兵','富豪','慈善家','入殓师','私家侦探','暗影使者']);
export const DEMO_SEATS=recommendedJobs.length;
export const extraJob='催眠师';
export const isProgram=pool=>pool?.length===DEMO_SEATS&&recommendedJobs.every(job=>pool.includes(job));

// The extra card is only dealt for a full table with the exact original preset.
// A custom shortlist must still be large enough to deal unique occupations.
export function jobsFor(prefs,seated){
  return prefs.guided===true&&seated===MAX_SEATS&&isProgram(prefs.jobs)
    ? [...prefs.jobs,extraJob] : prefs.jobs;
}
