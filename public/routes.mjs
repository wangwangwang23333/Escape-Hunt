// Native coordinates of the supplied 1080 × 761 board. The rectangles also
// describe which rooms physically share a ceiling/floor for vertical travel.
const rows = [
  ['2F', 62,139, [['201',298,498,'基因库'],['202',728,983,'停机坪',76]]],
  ['1F',139,213, [['101',177,243,'水塔'],['102',298,498,'激光室'],['103',742,822],['104',822,983]]],
  ['B1',213,288, [['B101',98,177,'控制室'],['B102',177,243],['B103',243,298],['B104',298,498],
    ['B105',498,618,'回收站'],['B106',783,863],['B107',863,983,'武器库']]],
  ['B2',288,363, [['B201',98,217],['B202',217,298,'手术室'],['B203',298,418],
    ['B204',418,498,'餐厅'],['B205',498,582],['B206',742,983,'金库']]],
  ['B3',363,437, [['B301',98,177,'药房'],['B302',177,257],['B303',257,338],['B304',338,418,'操作室'],
    ['B305',418,582],['B306',742,795],['B307',795,903],['B308',903,983]]],
  ['B4',437,512, [['B401',338,498],['B402',498,582],['B403',742,822,'传送室'],['B404',822,903],['B405',903,983]]],
  ['B5',512,587, [['B501',98,338,'大仓库',437],['B502',338,458],['B503',458,618,'垃圾场'],
    ['B504',742,862],['B505',862,983,'粮仓']]],
  ['B6',587,661, [['B601',301,498,'酒窖'],['B602',498,618],['B603',618,742],['B604',742,862]]],
  ['B7',661,736, [['B701',502,618,'停尸间']]]
];
const rooms = new Map();
export const byFloor = {};
for (const [level,y,bottom,entries] of rows) {
  byFloor[level] = entries.map(([id])=>id);
  for (const [id,x,right,label='',top=y] of entries) {
    rooms.set(id,{level,label,x,right,top,bottom,same:[],up:[],down:[],bridge:[],vertical:[]});
  }
}
export const ids = [...rooms.keys()];
export const spawn = ['103','B103','B303','B307','B402','B603'];
export const air = ['B101','101','B103','201','B105'];
export const floor = id => rooms.get(String(id))?.level || '';
export const name = id => rooms.get(String(id))?.label || '';
export function bounds(id) {
  const r = rooms.get(String(id));
  return r && [r.x,r.top,r.right-r.x,r.bottom-r.top];
}

function connect(left,right,way,reverse=way) {
  rooms.get(left)[way].push(right);
  rooms.get(right)[reverse].push(left);
}
for (const [id,a] of rooms) {
  for (const [target,b] of rooms) {
    if (a.level===b.level && a.right===b.x) connect(id,target,'same');
    if (a.bottom===b.top && a.x < b.right && b.x < a.right) connect(id,target,'vertical');
  }
}
connect('B105','B106','bridge');
connect('B305','B306','bridge');
for (const step of [
  '201 102','202 104','101 B102','102 B104','103 B106',
  'B102 B201','B105 B205','B106 B206','B204 B304','B204 B305','B206 B308',
  'B304 B401','B307 B404','B402 B503','B405 B505',
  'B501 B601','B504 B604','B602 B701'
]) {
  const [upper,lower] = step.split(' ');
  connect(upper,lower,'down','up');
}

export function passages(id) {
  const r=rooms.get(String(id));
  return r && {same:r.same.slice(),up:r.up.slice(),down:r.down.slice(),bridge:r.bridge.slice()};
}

// Closing a function does not prevent a person walking into or through the room.
export function neighbors(id,{rope=false,shadow=false,helicopter=false,blocked=[],basic=false}={}) {
  id=String(id);
  const r=rooms.get(id);
  if (!r) return [];
  const next = new Set([...r.same,...r.up,...r.down,...r.bridge]);
  if (basic) return [...next];
  if (rope || shadow) for (const target of r.vertical) next.add(target);
  if (!shadow && !blocked.includes(id)) {
    if (id==='202' && helicopter) for (const target of air) next.add(target);
    if (id==='B105') next.add('B503');
    if (id==='B403') for (const target of ids) if (!name(target)) next.add(target);
  }
  return [...next];
}

// A flight is available only when leaving the helipad at the start of the turn.
export function pathTo(from,to,options={}) {
  from=String(from);
  to=String(to);
  if (!rooms.has(from) || !rooms.has(to)) return null;
  const paths = new Map([[from,[]]]);
  const later = {...options,helicopter:false};
  for (const [at,steps] of paths) {
    if (at===to) return steps;
    for (const next of neighbors(at,steps.length ? later : options)) {
      if (!paths.has(next)) paths.set(next,[...steps,next]);
    }
  }
  return null;
}

// Skill range is measured only along ordinary doors, stairways and bridges.
export function distance(from,to) {
  return pathTo(from,to,{basic:true})?.length ?? Infinity;
}
