import {coord} from './star-rules.js';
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

// The desk and spectators render only the public layer. Private marks are opt-in.
export function starBoard(s,{selectable=null,selected=[],markers={},radar=null,own=false,notes=false,memo=false,focus}={}){
  const g=s.star, active=new Set(selectable), picks=new Set(selected);
  const mines=Array(144).fill(0);
  if(own)for(const m of g.self?.mines||[])for(const i of m.cells)mines[i]++;
  const axis='<span class="sb-origin" aria-hidden="true"></span>'+
    Array.from('ABCDEFGHIJKL',c=>'<span aria-hidden="true">'+c+'</span>').join('');
  const cells=g.board.map((seat,i)=>{
    const label=coord(i),pick=picks.has(i),enabled=active.has(i);
    const note=own&&g.self?.notebook?.cells?.[i];
    const flag=note&&markTypes[note.mark||'comment'];
    const blast=g.blast.includes(i), scanned=g.scan?.cell===i;
    const count=radar?.[i]??(scanned?g.scan.count:null);
    const mine=mines[i], path=g.path.includes(i), car=g.carPath.includes(i);
    const marker=markers[i]??(seat||((scanned||count)?count:mine?'●':car?'→':blast?'✸':''));
    const classes=['sb-cell',flag&&!marker&&'sb-note-only',seat&&'sb-held',enabled&&'sb-open',path&&'sb-path',car&&'sb-car',
      blast&&'sb-hit',mine&&'sb-own',count!==null&&(scanned||count>0)&&'sb-scan',pick&&'sb-picked',
      (focus===i||focus===undefined&&i===(g.carPath.at(-1)??g.path.at(-1)))&&'sb-head'].filter(Boolean).join(' ');
    const hint=[label,seat?seat+' 号占领':'空格',path&&'当前路径',car&&'冲锋车',blast&&'爆炸',
      mine&&'我的雷 '+mine,count!==null&&'地雷 '+count,markers[i],pick&&'已选',memo&&'记一笔',flag&&'私人标记 '+flag.label,note?.text].filter(Boolean).join('，');
    const attrs=' class="'+classes+'" aria-label="'+esc(hint)+'" title="'+esc(hint)+'"'+
      (seat?' style="--seat:'+seatColor(seat)+'"':'');
    const inside=(note?markIcon(note.mark):'')+esc(marker)+(radar?.[i]&&markers[i]?'<small>'+radar[i]+'</small>':'')+(mine&&marker!=='●'&&!pick&&!radar?'<i></i>':'')+(mine>1&&marker==='●'?'<small>'+mine+'</small>':'');
    const start=i%12?'':'<span aria-hidden="true">'+(1+i/12)+'</span>';
    if(memo)return start+'<button type="button" data-act="starNotes" data-id="'+i+'"'+attrs+'>'+inside+'</button>';
    return start+(selectable?'<button type="button" data-act="'+(notes?'snCell':'swCell')+'" data-id="'+i+'"'+attrs+
      (enabled?' aria-pressed="'+pick+'"':' disabled')+'>'+inside+'</button>':
      '<span role="img"'+attrs+'>'+inside+'</span>');
  }).join('');
  return '<div class="sb-grid'+(notes?' sb-notes':'')+'" role="group" aria-label="星图，12 行 12 列">'+axis+cells+'</div>';
}
