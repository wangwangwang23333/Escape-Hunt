import {MAX_SEATS} from './seats.js';
import {esc, icon, num, stages} from './shared.js';
import {geneSnapshot} from './gene-panel.js';
import {name as roomName} from './routes.mjs';
import {currentRound,estimates,metrics,publicHP,readStats,trendTable,validStats,writeStat} from './estimates.js';
import {avatar,isShadow,statusBadges,statusLabel} from './avatars.js';

const LIMIT = 10000;
const PREFIX = '{"floorNotes":1,"entries":';
const blank = (text='')=>({text,round:0,seats:[],pin:false});
const filled = n=>n.text || n.round || n.seats.length || n.pin;
const bounded = (n,min,max)=>Number.isInteger(n) && n>=min && n<=max;

// Keep free text readable by older clients. A literal copy of the storage
// envelope must itself be wrapped so reopening it never interprets user text.
function decode(text) {
  if (text.startsWith(PREFIX)) {
    try {
      const {entries,stats} = JSON.parse(text);
      if (Array.isArray(entries) && (entries.length || stats?.length) && (stats===undefined||validStats(stats)) &&
          JSON.stringify({floorNotes:1,entries,stats})===text && entries.every(row=>
          Array.isArray(row) && row.length===4 && typeof row[0]==='string' &&
          bounded(row[1],0,12) && Array.isArray(row[2]) && row[2].length<=MAX_SEATS &&
          row[2].every(n=>bounded(n,1,MAX_SEATS)) && bounded(row[3],0,1))) {
        return {rows:entries.map(([text,round,seats,pin])=>({text,round,seats,pin:!!pin})),stats:stats||[]};
      }
    } catch { /* A malformed or unfamiliar envelope is still a readable note. */ }
  }
  return {rows:[blank(text)],stats:[]};
}
function encode(rows,stats) {
  const notes = rows.filter(filled);
  if (!notes.length&&!stats.length) return '';
  const [first] = notes;
  if (!stats.length&&notes.length===1 && !first.pin && !first.round && !first.seats.length &&
      !first.text.startsWith(PREFIX)) return first.text;
  return JSON.stringify({floorNotes:1,entries:notes.map(n=>[n.text,n.round,n.seats,+n.pin]),stats:stats.length?stats:undefined});
}

let book, serial=0, listening=false;
function openBook(s, text) {
  const {rows,stats} = decode(text);
  const last=stats.at(-1)?.[0];
  const emptyFor=!rows.length&&s.players.some(p=>p.seat===last)?last:0;
  if(!rows.length)rows.push(blank());
  return {s,rows,stats,trend:false,estimateRound:null,index:rows.length-1,emptyFor,drawer:'',remove:false,query:'',round:-1,seat:0,pinned:false};
}
function currentForm() {
  const form = globalThis.document?.getElementById('notes');
  return form?.dataset.nbRoot===String(serial) && book ? form : null;
}
const active = ()=>book.rows[book.index];
const textBox = f=>f.querySelector('[data-nb-text]');
const selected = flag=>' aria-pressed="'+!!flag+'"';
const button = (action,label,attrs='')=>'<button type="button" data-nb="'+action+'" '+attrs+'>'+label+'</button>';
const player = n=>num(n)+' 号 '+(book.s.players.find(p=>p.seat===n)?.name||'');
const roundLabel = n=>n>0 ? '第 '+n+' 轮' : '不限轮次';
const glyph = path=>'<svg aria-hidden="true" class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+path+'"/></svg>';
const pin = glyph('m14 3 7 7-3 1-4 5-1 4-9-9 4-1 5-4zM8 16l-5 5');
const trash = glyph('M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7');
const search = glyph('M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6');

// A player annotation is a normal single-seat note. Visiting a player without
// typing never creates a saved row or attaches that player to another note.
const marks=['可信','存疑'];
const markOf=text=>marks.find(label=>text.startsWith('【'+label+'】'));
const withoutMark=text=>text.replace(/^【(?:可信|存疑)】 ?/u,'');
const linked=()=>!filled(active())&&book.emptyFor?[book.emptyFor]:active().seats;
const placeholder=()=>subject()?'职业、位置、道具…':'写点什么，或点头像记一位玩家';
function subject(n=active()) {
  if(!filled(n))return book.emptyFor;
  return n.seats.length>1?null:n.seats[0]||0;
}
function latest(seat) {
  return book.rows.findLastIndex(n=>filled(n)&&subject(n)===seat);
}
function freeTab() {
  return button('player',icon('notes')+'随手记','data-id="0"'+selected(subject()===0));
}
function grid() {
  const {s,rows}=book;
  return [...s.players].sort((a,b)=>a.seat-b.seat).map(p=>{
    const n=p.seat, mine=p.id===s.me, chosen=subject()===n;
    const note=chosen?active():rows[latest(n)];
    const text=note?.text||'', mark=markOf(text);
    const hp=publicHP(s,n),combat=readStats(book.stats,n,currentRound(s))[1];
    const preview=[hp==null?'':hp+'血',combat==null?'':'战'+combat].filter(Boolean).join(' ')||mark||text.trim().split('\n',1)[0];
    const name=mine?'我':p.bot?p.name.replace(/^人机[·\s]+/,''):p.name;
    const flag=mark===marks[0]?' nb-good':mark?' nb-maybe':text?' nb-annotated':'';
    return button('player','<span class="nb-portrait'+flag+'">'+avatar(n,isShadow(s,n),p.avatar)+
      '<b>'+num(n)+'</b></span><span class="nb-preview"><strong>'+esc(name)+'</strong>'+
      (preview?'<small class="'+(mark===marks[0]?'nb-trust':mark?'nb-doubt':text?'nb-written':'')+'">'+
      esc(Array.from(preview).slice(0,12).join(''))+'</small>':'')+'</span>'+statusBadges(s,n),
      'data-id="'+n+'" aria-label="'+esc([player(n),statusLabel(s,n),mark||(text?'已记录':'添加笔记')].filter(Boolean).join('，'))+'"'+selected(chosen));
  }).join('');
}
function title() {
  const target=subject();
  if(target===0)return '';
  const label=target===null ? active().seats.map(num).join('、')+' 号' :
    num(target)+' 号 · '+(book.s.players.find(p=>p.seat===target)?.name||'玩家');
  let heading='<strong>'+esc(label)+'</strong>';
  if(target&&book.s.players.length>1) {
    const people=[...book.s.players].sort((a,b)=>a.seat-b.seat);
    const index=people.findIndex(p=>p.seat===target);
    const neighbor=(offset,action)=>{
      const n=people[(index+offset+people.length)%people.length].seat;
      return button('switch',glyph(offset<0?'M15 5l-7 7 7 7':'M9 5l7 7-7 7'),
        'data-id="'+n+'" aria-label="'+action+' · '+esc(player(n))+'"');
    };
    const options=people.map(p=>'<option value="'+p.seat+'"'+(p.seat===target?' selected=""':'')+'>'+
      esc(player(p.seat))+'</option>').join('');
    const name=people[index]?.name||'玩家';
    heading='<div class="nb-switch">'+neighbor(-1,'上一位')+
      '<label><strong>'+num(target)+' '+esc(name)+'</strong>'+icon('down')+
      '<select data-nb-seat="" aria-label="切换笔记玩家">'+options+'</select></label>'+neighbor(1,'下一位')+'</div>';
  }
  return heading+(target ? marks.map(m=>button('mark',m,
    'data-key="'+m+'"'+selected(markOf(active().text)===m))).join(''):'');
}
function refreshEstimates(f,force=false) {
  const n=subject(), round=book.estimateRound??currentRound(book.s), pane=f.querySelector('.nb-estimates');
  const html=estimates(book.s,book.stats,n,round,book.trend);
  if(!force&&book.rendered===html)return;
  // Never unmount the active keyboard on a background sync. Explicit
  // changes of seat, round or comparison view always win.
  const focused=globalThis.document?.activeElement;
  if(!force&&focused?.dataset?.estimate&&focused.form===f&&Number(focused.dataset.seat)===n&&
      Number(focused.dataset.round)===round&&html){
    const picker=pane.querySelector('select');
    if(Number(picker?.options[0]?.value)!==currentRound(book.s)&&picker){
      const fresh=document.createElement('div');
      fresh.innerHTML=html;
      picker.replaceChildren(...fresh.querySelector('select').children);
    }
    const hp=publicHP(book.s,n,round);
    const label=pane.querySelector('.nb-est-head span b');
    if(hp!==null&&label)label.textContent=hp+' 血';
    if(book.trend)paint(f,'trends',trendTable(book.s,book.stats,n,round));
    return;
  }
  pane.innerHTML=html;book.rendered=html;
}
function updatePlayers(f) {
  paint(f,'free',freeTab());
  paint(f,'grid',grid());
  paint(f,'title',title());
  refreshEstimates(f);
  const el=textBox(f);
  el.placeholder=placeholder();
  f.querySelector('.nb-total').textContent=book.rows.filter(filled).length+' 条';
}

// Scroll only the notebook, just enough to clear its sticky header, dock
// and the on-screen keyboard. Keep the portrait grid in view when it fits.
function revealEditor(f) {
  const dialog=f.closest('dialog');
  if(!dialog)return;
  const field=document.activeElement;
  const editing=field?.form===f&&field.matches('[data-nb-text],[data-estimate]');
  const viewport=window.visualViewport;
  const edge=viewport?viewport.offsetTop+viewport.height:innerHeight;
  const keyboard=editing&&viewport?.scale===1?Math.max(0,innerHeight-edge):0;
  f.style.paddingBottom=keyboard?keyboard+'px':'';
  const header=dialog.querySelector('.ref-turn')||dialog.querySelector('.dialog-head');
  const top=Math.max(header?.getBoundingClientRect().bottom||0,viewport?.offsetTop||0)+5;
  const dock=dialog.querySelector('.phone-dock');
  const bottom=Math.min(edge,dock?.getBoundingClientRect().top??dialog.getBoundingClientRect().bottom)-6;
  if(bottom<=top)return;
  let rect=f.querySelector('.nb-pad').getBoundingClientRect();
  if(rect.height>bottom-top)rect=(editing?field:f.querySelector('.nb-title:not(:empty)')||textBox(f)).getBoundingClientRect();
  if(rect.bottom>bottom)dialog.scrollTop+=rect.bottom-bottom;
  else if(rect.top<top)dialog.scrollTop+=rect.top-top;
}

export function focusPlayer(seat) {
  const f=currentForm(), n=Number(seat);
  if(!f||!bounded(n,0,MAX_SEATS)||(n&&!book.s.players.some(p=>p.seat===n)))return false;
  if(n!==subject()) {
    const editing=document.activeElement?.form===f&&document.activeElement.dataset.estimate;
    let index=latest(n);
    if(index===-1) {
      index=book.rows.findIndex(row=>!filled(row));
      if(index===-1)index=book.rows.push(blank())-1;
    }
    Object.assign(book,{emptyFor:n,index,drawer:'',remove:false,estimateRound:null});
    showText(f);
    refresh(f);
    if(editing)f.querySelector('[data-estimate="'+editing+'"]')?.focus({preventScroll:true});
  }
  revealEditor(f);
  return true;
}

function jobField(s) {
  return !s.guided && s.phase!=='lobby' ?
    '<label class="nb-job">我的职业<input name="job" value="'+esc(s.private.job)+'" maxlength="64" placeholder="选填"></label>' : '';
}
function snippets() {
  const {s}=book;
  const location=s.sheet?.location;
  const post=s.notice || s.checks?.news?.at(-1) || s.history?.slice().reverse().find(r=>r.notice)?.notice;
  const last=s.sheet?.log?.at(-1);
  const gas=s.checks?.hazards;
  return [
    ['post','最近公示','notice',post && '公示 · '+post],
    ['place','我的位置','map',location && ('我在 '+location+' '+roomName(location)).trim()],
    ['record','最近行动','act',last && '行动 · '+last],
    ['round','本轮','clock',s.round && roundLabel(s.round)+' · '+(stages[s.phase]||'')],
    ['gas','毒气楼层','alert',gas?.length && '毒气楼层 · '+gas.join('、')]
  ].filter(row=>row[3]);
}
function quickTools() {
  return snippets().map(([id,label,g])=>button('insert',icon(g)+label,'data-key="'+id+'"')).join('')+
    (book.s.players.length ? button('mentions',icon('people')+'玩家',selected(book.drawer==='mentions')) : '');
}
function drawerRow(id,label,isOn) {
  return button('choose',esc(label),'data-id="'+id+'" '+selected(isOn));
}
function drawer() {
  const {s,drawer:mode,rows,round,seat}=book;
  const note=active();
  if (!mode) return '';
  let list,caption;
  if (mode==='round' || mode==='filter-round') {
    const editing=mode==='round';
    const chosen=editing ? note.round : round;
    const total=Math.max(s.rounds||0,s.round||0,...rows.map(n=>n.round));
    caption=editing ? '关联轮次' : '按轮次筛选';
    list=(editing ? '' : drawerRow(-1,'全部轮次',round===-1))+
      drawerRow(0,editing?'不关联':'未关联',chosen===0)+
      Array.from({length:Math.min(12,total)},(_,i)=>
        drawerRow(i+1,i+1===s.round?'本轮 · '+(i+1):roundLabel(i+1),chosen===i+1)).join('');
  } else {
    const filtering=mode==='filter-seat';
    caption=filtering?'按玩家筛选':mode==='mentions'?'插入名字并关联玩家':'关联玩家 · 可多选';
    const seats=[...new Set([...s.players.map(p=>p.seat),...rows.flatMap(n=>n.seats)])].sort((a,b)=>a-b);
    list=(filtering ? drawerRow(0,'全部玩家',!seat) : '')+
      seats.map(n=>drawerRow(n,player(n),filtering ? seat===n : linked().includes(n))).join('');
  }
  return '<div class="nb-picker"><div><strong>'+caption+'</strong>'+button('close','完成')+'</div><div>'+list+'</div></div>';
}
function editorTools() {
  const n=active();
  const round=n.round ? roundLabel(n.round) : '关联轮次';
  const seats=linked().length ? linked().map(num).join('、')+' 号' : '关联玩家';
  return button('round',icon('clock')+round,selected(n.round || book.drawer==='round'))+
    button('seat',icon('people')+'<span>'+seats+'</span>',selected(linked().length || book.drawer==='seat'))+
    button('pin',pin+(n.pin?'已置顶':'置顶'),selected(n.pin));
}
function editorHead() {
  return '<strong>当前笔记</strong>'+
    (filled(active()) ? button('delete',trash+'删除','aria-expanded="'+book.remove+'"') : '');
}
function confirmation() {
  return book.remove ? '<div class="nb-confirm" role="alert"><strong>删除这条笔记？</strong>'+
    button('cancel','取消')+button('confirm','确认删除')+'</div>' : '';
}
function filters() {
  const {round,seat,pinned}=book;
  return button('filter-round',round===-1?'全部轮次':round===0?'未关联':roundLabel(round),selected(round!==-1))+
    button('filter-seat',seat ? num(seat)+' 号' : '全部玩家',selected(seat))+
    button('filter-pin',pin+'仅置顶',selected(pinned));
}
function list() {
  const {rows,round,seat,pinned,query}=book;
  const needle=query.trim().toLocaleLowerCase();
  const entries=[];
  for (let i=rows.length-1;i>=0;i--) {
    const n=rows[i];
    if (!filled(n) || (round!==-1 && round!==n.round) ||
        (seat && !n.seats.includes(seat)) || (pinned && !n.pin)) continue;
    const tags=[n.round ? roundLabel(n.round) : '',...n.seats.map(player)].filter(Boolean).join(' · ') || '随手记';
    if (needle && !(tags+' '+n.text).toLocaleLowerCase().includes(needle)) continue;
    entries.push({n,i,tags});
  }
  const total=rows.filter(filled).length;
  const filtered=!!(needle || pinned || seat || round!==-1);
  return '<div class="nb-count"><strong>我的记录</strong><span>'+(filtered ? entries.length+' / ' : '')+total+' 条</span>'+
    (filtered ? button('reset','清除筛选') : '')+'</div>'+
    (entries.sort((a,b)=>Number(b.n.pin)-Number(a.n.pin)).map(({n,i,tags})=>
      '<div class="nb-entry'+(i===book.index?' nb-editing':'')+'">'+
      button('edit','<span>'+esc(tags)+'</span><b>'+esc(n.text || '未填写正文')+'</b>',
        'data-id="'+i+'" title="编辑第 '+(i+1)+' 条笔记"')+
      button('pin',pin,'data-id="'+i+'" aria-label="'+(n.pin?'取消置顶':'置顶')+'第 '+(i+1)+' 条笔记"'+selected(n.pin))+'</div>').join('') ||
      '<div class="nb-empty">'+(filtered?'没有匹配的笔记':'还没有笔记')+'</div>');
}

export function notebook(s) {
  if (!s?.private||s.me===null||s.me==='host'||s.me==='screen') return '';
  const text=s.private.notes||'';
  book=openBook(s,text);
  // A leading newline after the opening textarea tag is consumed by the HTML parser.
  return '<form id="notes" data-nb-root="'+(++serial)+'">'+
    '<textarea name="notes" hidden maxlength="'+LIMIT+'">\n'+esc(text)+'</textarea>'+
    jobField(s)+
    '<div class="nb-players"><div class="nb-target"><div class="nb-free">'+freeTab()+'</div>'+
      button('add',icon('plus')+'新建','aria-label="新建笔记"')+
      '<span class="draft-hint" aria-live="polite"></span></div>'+
      '<div class="nb-grid">'+grid()+'</div></div>'+
    '<div class="nb-pad"><div class="nb-title">'+title()+'</div>'+
      '<div class="nb-estimates">'+estimates(s,book.stats,subject(),currentRound(s),false)+'</div>'+
      '<textarea data-nb-text aria-label="笔记正文" rows="3" placeholder="'+placeholder()+'">\n'+esc(active().text)+'</textarea></div>'+
    '<div class="nb-limit"><div class="nb-warning" role="alert"></div><span data-note-count'+(text.length<LIMIT*.9?' hidden':'')+'>'+text.length+' / '+LIMIT+'</span></div>'+
    '<div class="nb-save"><details class="nb-more"><summary>记录与工具<span class="nb-total">'+book.rows.filter(filled).length+' 条</span>'+icon('down')+'</summary>'+
    '<div class="nb-advanced"><div class="nb-pad"><div class="nb-head">'+editorHead()+'</div><div class="nb-prompt"></div>'+
      '<div class="nb-tags">'+editorTools()+'</div><div class="nb-drawer"></div>'+
      '<div class="nb-insert"><span>快捷插入</span><div class="nb-tools">'+quickTools()+'</div></div>'+
    '</div>'+
    '<div class="nb-search">'+search+'<input type="search" data-nb-find placeholder="搜笔记、玩家、轮次" aria-label="搜索笔记" enterkeyhint="search"></div>'+
    '<div class="nb-filters">'+filters()+'</div><div class="nb-filter-drawer"></div>'+
    '<div class="nb-list">'+list()+'</div></div></details>'+
    '<button type="submit" class="primary" aria-live="polite">保存</button></div></form>';
}

// The save button stays in view even when the player grid has scrolled away.
export function noteStatus(f,status){
  const button=f.querySelector('.nb-save button[type=submit]');
  const hint=f.querySelector('.draft-hint');
  button.textContent={dirty:'保存',pending:'保存中…',saved:'已保存',failed:'重新保存'}[status];
  hint.textContent=status==='failed'?'保存失败，请重试':status==='dirty'?'未保存':'';
}

function paint(f,area,html) {
  const target=f.querySelector('.nb-'+area);
  if (target.innerHTML!==html) target.innerHTML=html;
}
function refresh(f) {
  updatePlayers(f);
  paint(f,'head',editorHead());
  paint(f,'prompt',confirmation());
  paint(f,'tags',editorTools());
  paint(f,'tools',quickTools());
  paint(f,'filters',filters());
  const filtering=book.drawer.startsWith('filter-');
  paint(f,'drawer',filtering ? '' : drawer());
  paint(f,'filter-drawer',filtering ? drawer() : '');
  paint(f,'list',list());
}
export function syncNotebook(s) {
  const f=currentForm();
  if (!f) return;
  if (!s.private || s.code!==book.s.code || s.me!==book.s.me) {
    f.remove();
    book=null;
    return;
  }
  const activeField=globalThis.document?.activeElement;
  if(currentRound(s)!==currentRound(book.s)){
    // If the host advances while a player types, keep edits on the
    // indicated round and make the new round available in the picker.
    const editing=activeField?.form===f&&activeField.dataset?.estimate?Number(activeField.dataset.round):null;
    book.estimateRound=editing!==null&&editing<=currentRound(s)?editing:null;
  }
  book.s=s;
  const job=f.querySelector('.nb-job');
  if (s.guided || s.phase==='lobby') job?.remove();
  else if (!job) f.querySelector('.nb-players').insertAdjacentHTML('beforebegin',jobField(s));
  // Do not replace the editor, its selection, or a live search on other players' updates.
  refresh(f);
}
function showText(f,focus=false) {
  const el=textBox(f);
  el.value=active().text;
  el.setSelectionRange(el.value.length,el.value.length);
  el.scrollTop=el.scrollHeight;
  if (focus) {
    el.focus({preventScroll:true});
    f.querySelector('.nb-pad').scrollIntoView({block:'start'});
  }
}
function setStorage(f,text) {
  f.elements.notes.value=text;
  const count=f.querySelector('[data-note-count]');
  count.textContent=text.length+' / '+LIMIT;
  count.hidden=text.length<LIMIT*.9;
}
export function restoreNotebook(text) {
  const f=currentForm();
  if (!f || typeof text!=='string'||f.elements.notes.value===text) return;
  book=openBook(book.s,text);
  setStorage(f,text);
  f.querySelector('[data-nb-find]').value='';
  f.querySelector('.nb-warning').textContent='';
  showText(f);
  refresh(f);
}

function commit(f,rows,index=book.index,stats=book.stats) {
  const text=encode(rows,stats);
  const warning=f.querySelector('.nb-warning');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text)) {
    warning.textContent='这段文字含有无法保存的隐藏字符，请改用纯文本。';
    return false;
  }
  if (text.length>LIMIT && text.length>=f.elements.notes.value.length) {
    warning.textContent='超出容量 '+(text.length-LIMIT)+' 个字符，本次修改未加入。请先删减笔记。';
    return false;
  }
  warning.textContent='';
  book.rows=rows;
  book.stats=stats;
  book.index=index;
  if (text!==f.elements.notes.value) {
    setStorage(f,text);
    f.elements.notes.dispatchEvent(new Event('input',{bubbles:true}));
  }
  return true;
}
// A scan reports power, not total combat strength. Keep the distinction in
// the note and only fill missing cells with exactly matching meanings.
export function mergeScan(s,rows,stats){
  const snapshot=geneSnapshot(s);
  if(!snapshot)return null;
  const next=[...rows];
  let index=next.findIndex(n=>n.round===s.round&&n.text===snapshot.text);
  if(index<0)index=next.push(snapshot)-1;
  for(const [seat,,speed,load] of s.sheet.scan){
    const [, ,v,w]=readStats(stats,seat,s.round);
    if(v===null)stats=writeStat(stats,seat,s.round,'speed',String(speed))??stats;
    if(w===null)stats=writeStat(stats,seat,s.round,'load',String(load))??stats;
  }
  return {rows:next,stats,index};
}
export function recordScan(){
  const f=currentForm();
  const merge=f&&mergeScan(book.s,book.rows,book.stats);
  if(!merge||!commit(f,merge.rows,merge.index,merge.stats))return false;
  book.emptyFor=0;
  showText(f);textBox(f).scrollTop=0;refresh(f);
  return true;
}
function change(f,patch,index=book.index) {
  const rows=book.rows.slice();
  const prev=rows[index];
  const next={...prev,...patch};
  if(!filled(prev)&&book.emptyFor&&!patch.seats)next.seats=[book.emptyFor];
  // Clearing a simple annotation removes the note while keeping the same
  // player selected for the next keystroke. Preserve all legacy metadata.
  const clear=patch.text===''&&next.seats.length===1&&!next.pin&&!next.round;
  rows[index]=clear?blank():next;
  if(!commit(f,rows))return false;
  if(!filled(rows[index]))book.emptyFor=clear?next.seats[0]:0;
  return true;
}
function insert(f,snippet,seat) {
  const el=textBox(f);
  const start=el.dataset.touched ? el.selectionStart : el.value.length;
  const end=el.dataset.touched ? el.selectionEnd : start;
  const prefix=start && el.value[start-1]!=='\n' ? (seat ? ' ' : '\n') : '';
  const value=prefix+snippet;
  const patch={text:el.value.slice(0,start)+value+el.value.slice(end)};
  if (seat && !linked().includes(seat)) patch.seats=[...linked(),seat].sort((a,b)=>a-b);
  if (!change(f,patch)) return;
  el.setRangeText(value,start,end,'end');
  el.focus({preventScroll:true});
  if (el.selectionEnd===el.value.length) el.scrollTop=el.scrollHeight;
}
function choose(f,id) {
  const mode=book.drawer;
  if (mode==='seat') {
    const seats=linked();
    change(f,{seats:seats.includes(id) ? seats.filter(n=>n!==id) : [...seats,id].sort((a,b)=>a-b)});
    return;
  }
  if (mode==='round') change(f,{round:id});
  if (mode==='filter-round') book.round=id;
  if (mode==='filter-seat') book.seat=id;
  if (mode==='mentions') insert(f,player(id)+' ',id);
  book.drawer='';
}
function click(f,b) {
  const action=b.dataset.nb;
  const id=Number(b.dataset.id ?? book.index);
  if(action==='player'||action==='switch')return focusPlayer(id);
  if(action==='trend'){
    book.trend=!book.trend;
    refreshEstimates(f,true);
    return;
  }
  if (action==='confirm' && !book.remove) return;
  book.remove=action==='delete';
  if (['seat','round','mentions','filter-round','filter-seat'].includes(action)) {
    book.drawer=book.drawer===action ? '' : action;
  } else if (action==='choose') choose(f,id);
  else {
    book.drawer='';
    if(action==='mark'&&subject()&&marks.includes(b.dataset.key)) {
      const text=active().text, mark=b.dataset.key, rest=withoutMark(text);
      const value=markOf(text)===mark?rest:'【'+mark+'】 '+rest;
      if(change(f,{text:value}))showText(f);
    } else if (action==='add') {
      let index=book.rows.findIndex(n=>!filled(n));
      if (index===-1) index=book.rows.push(blank())-1;
      book.emptyFor=0;
      book.index=index;
      showText(f,true);
    } else if (action==='edit') {
      book.index=id;
      showText(f,true);
    } else if (action==='pin') change(f,{pin:!book.rows[id].pin},id);
    else if (action==='confirm') {
      const rows=book.rows.filter((_,i)=>i!==book.index);
      if (!rows.length) rows.push(blank());
      const next=rows.findLastIndex(filled);
      if (commit(f,rows,Math.max(0,next))) {book.emptyFor=0;showText(f)}
    } else if (action==='insert') {
      const snippet=snippets().find(row=>row[0]===b.dataset.key)?.[3];
      if (snippet) insert(f,snippet);
    } else if (action==='filter-pin') book.pinned=!book.pinned;
    else if (action==='reset') {
      Object.assign(book,{round:-1,seat:0,pinned:false,query:''});
      f.querySelector('[data-nb-find]').value='';
    }
  }
  refresh(f);
}
export function initNotebook() {
  if (listening) return;
  listening=true;
  document.addEventListener('mousedown',e=>{
    const b=e.target.closest?.('#notes button:is([data-nb=player],[data-nb=switch],[type=submit])');
    if(b&&document.activeElement?.form===b.form&&document.activeElement.matches('[data-nb-text],[data-estimate]'))
      e.preventDefault();
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('button[data-nb]');
    if (b && b.form && b.form===currentForm()) click(b.form,b);
  });
  document.addEventListener('focusin',e=>{
    if (e.target.hasAttribute?.('data-nb-text')) e.target.dataset.touched='1';
    if(e.target.form&&e.target.form===currentForm()&&e.target.matches('[data-nb-text],[data-estimate]'))
      revealEditor(e.target.form);
  });
  globalThis.visualViewport?.addEventListener('resize',()=>{
    const f=currentForm();
    if(!f)return;
    if(document.activeElement?.form===f&&document.activeElement.matches('[data-nb-text],[data-estimate]'))
      revealEditor(f);
    else f.style.paddingBottom='';
  });
  document.addEventListener('change',e=>{
    const el=e.target, f=el.form;
    if(!f||f!==currentForm())return;
    if(el.hasAttribute('data-nb-seat'))return focusPlayer(el.value);
    if(!el.hasAttribute('data-estimate-round'))return;
    const n=Number(el.value);
    if(bounded(n,0,currentRound(book.s))){book.estimateRound=n;refreshEstimates(f,true)}
  });
  document.addEventListener('keydown',e=>{
    if(e.target.dataset?.estimate&&e.key==='Enter'&&!e.isComposing){
      e.preventDefault();e.target.blur();return;
    }
    if (e.key==='Enter' && !e.isComposing && e.target.hasAttribute?.('data-nb-find')) {
      e.preventDefault();
      e.target.blur();
    }
  });
  document.addEventListener('input',e=>{
    const el=e.target, f=el.form;
    if (!f || f.id!=='notes' || el.name || f!==currentForm()) return;
    if (el.dataset?.estimate) {
      const {estimate:key,seat,round}=el.dataset, n=Number(seat), r=Number(round);
      if(n!==subject())return;
      const i=metrics.findIndex(m=>m[0]===key);
      if(i<0)return;
      const next=writeStat(book.stats,n,r,key,el.value);
      if(!next||!commit(f,book.rows,book.index,next)){
        el.value=readStats(book.stats,n,r)[i]??'';
        if(!next)f.querySelector('.nb-warning').textContent=metrics[i][1]+'请输入 0～'+metrics[i][2]+' 的整数。';
        return;
      }
      // The values changed in place. A subsequent round switch must
      // render its own values, even if equal to the first rendered frame.
      book.rendered=null;
      paint(f,'grid',grid());
      if(book.trend)paint(f,'trends',trendTable(book.s,next,n,r));
    } else if (el.hasAttribute('data-nb-find')) {
      book.query=el.value;
      paint(f,'list',list());
    } else if (el.hasAttribute('data-nb-text')) {
      el.dataset.touched='1';
      const empty=!filled(active());
      if (!change(f,{text:el.value})) {
        const offset=Math.max(0,el.selectionStart-el.value.length+active().text.length);
        el.value=active().text;
        el.setSelectionRange(offset,offset);
        return;
      }
      if (empty!==!filled(active()) || book.remove) {
        book.remove=false;
        paint(f,'head',editorHead());
        paint(f,'prompt','');
      }
      updatePlayers(f);
      paint(f,'list',list());
    }
  });
}
