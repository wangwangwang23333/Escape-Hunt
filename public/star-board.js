import {coord,ITEMS} from './star-rules.js';
import {esc} from './shared.js';

export const markTypes={
  danger:{label:'疑似有雷',symbol:'!'},safe:{label:'安全',symbol:'✓'},plan:{label:'计划',symbol:'◆'},
  comment:{label:'备注',symbol:'✎'}
};
export function markIcon(kind){
  const key=Object.hasOwn(markTypes,kind)?kind:'comment';
  return '<em class="sb-flag sb-'+key+'" aria-hidden="true">'+markTypes[key].symbol+'</em>';
}

const palette=['#73e9d8','#ffa275','#9fbaff','#f6d869','#e6a0ee','#a7de75','#ff858f','#68cafa','#c0acff'];
export const seatColor=seat=>palette[seat-1]||'#a3b5cd';

export const mineName=kind=>kind==='normal'?'普通地雷':ITEMS[kind].name;
function describeMines(mines){
  if(!mines.length)return '';
  const groups=new Map();
  for(const {kind,target} of mines){
    const label=mineName(kind)+(kind==='chase'&&target!=null?' → '+coord(target):'');
    groups.set(label,(groups.get(label)||0)+1);
  }
  return '我的雷 '+mines.length+' 枚 · '+Array.from(groups,([label,n])=>label+(n>1?' ×'+n:'')).join('、');
}
export function mineDetail(g,i){
  if(i==null)return '';
  const info=describeMines(g.self.mines.filter(m=>m.cells.includes(i)));
  if(!info)return '';
  const total=g.self.radar?.[i]??(g.scan?.cell===i?g.scan.count:null);
  return coord(i)+' · '+info+(total!=null?' · 全格共 '+total+' 枚':'');
}

// The desk and spectators render only the public layer. Private marks are opt-in.
export function starBoard(s,{selectable=null,selected=[],markers={},radar=null,own=false,notes=false,memo=false,focus,placements}={}){
  const g=s.star, active=new Set(selectable), picks=new Set(selected);
  const mines=[];
  if(own)for(const m of g.self?.mines||[])for(const i of m.cells)(mines[i]??=[]).push(m);
  const axis='<span class="sb-origin" aria-hidden="true"></span>'+
    Array.from('ABCDEFGHIJKL',c=>'<span aria-hidden="true">'+c+'</span>').join('');
  const cells=g.board.map((seat,i)=>{
    const label=coord(i),pick=picks.has(i),enabled=active.has(i);
    const note=own&&g.self?.notebook?.cells?.[i];
    const flag=note&&markTypes[note.mark||'comment'];
    const blast=g.blast.includes(i), scanned=g.scan?.cell===i;
    const count=(own?radar?.[i]:null)??(scanned?g.scan.count:null);
    const mine=mines[i], path=g.path.includes(i), car=g.carPath.includes(i);
    const draft=own?(markers[i]||''):'';
    const letters=(mine?mine.map(m=>mineName(m.kind)[0]).join(''):'')+draft;
    const kinds=letters?[...new Set(letters)].join(''):'';
    const mark=kinds.length>2?'叠':kinds;
    // Radar and lens counts include other players' mines, never the unsubmitted draft.
    const stacked=letters.length>mark.length;
    const badge=mark?(count??(stacked?letters.length:null)):null;
    const placed=placements?.[i],lost=!seat&&g.beforeBlast?.[i];
    const marker=seat||placed?.mark||mark||(lost?lost+'×':(scanned||count)?count:car?'→':blast?'✸':'');
    const classes=['sb-cell',flag&&!marker&&'sb-note-only',seat&&'sb-held',enabled&&'sb-open',path&&'sb-path',car&&'sb-car',
      placed&&'sb-placed',placed?.active&&'sb-latest',g.sweep?.includes(i)&&'sb-sweep',lost&&'sb-lost',
      blast&&'sb-hit',mark&&'sb-own',draft&&'sb-draft',mark.length===2&&'sb-pair',
      count!==null&&(scanned||count>0||mark)&&'sb-scan',pick&&'sb-picked',
      (focus===i||focus===undefined&&i===(g.carPath.at(-1)??g.path.at(-1)))&&'sb-head'].filter(Boolean).join(' ');
    const hint=[label,seat?seat+' 号占领':'空格',path&&'当前路径',car&&'冲锋车',blast&&'爆炸',
      lost&&lost+' 号失守',placed?.hint,mine&&describeMines(mine),count!==null&&'地雷 '+count+' 枚',draft&&'待埋 '+draft,pick&&'已选',memo&&'记一笔',flag&&'私人标记 '+flag.label,note?.text].filter(Boolean).join('，');
    const attrs=' class="'+classes+'" aria-label="'+esc(hint)+'" title="'+esc(hint)+'"'+
      (mark?' data-mine="'+esc(kinds.length>1?'叠':mark)+'"':'')+
      (seat||placed?' style="--seat:'+seatColor(seat||placed.seat)+'"':'');
    const inside=(note?markIcon(note.mark):'')+esc(marker)+(badge!=null?'<small>'+esc(badge)+'</small>':'');
    const start=i%12?'':'<span aria-hidden="true">'+(1+i/12)+'</span>';
    if(placed)return start+'<button type="button" data-act="srInspect" data-id="'+i+'"'+attrs+'>'+inside+'</button>';
    if(memo)return start+'<button type="button" data-act="starNotes" data-id="'+i+'"'+attrs+'>'+inside+'</button>';
    return start+(selectable?'<button type="button" data-act="'+(notes?'snCell':'swCell')+'" data-id="'+i+'"'+attrs+
      (enabled?' aria-pressed="'+pick+'"':' disabled')+'>'+inside+'</button>':
      '<span role="img"'+attrs+'>'+inside+'</span>');
  }).join('');
  return '<div class="sb-grid'+(notes?' sb-notes':'')+'" role="group" aria-label="星图，12 行 12 列">'+axis+cells+'</div>';
}
