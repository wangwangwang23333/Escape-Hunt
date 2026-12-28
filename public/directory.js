import {roomFacts,hasSupply} from './room-info.js';
import {icon, btn, esc} from './shared.js';

import {byFloor, ids as roomIds, name as roomName, floor, passages, air} from './routes.mjs';
export {roomIds, roomName};
export function floorRange(level) {
  const ids = byFloor[level];
  return ids.length === 1 ? ids[0] : ids[0] + '–' + ids.at(-1);
}

const special = {
  202:['停机坪 · 下一轮可达',air],
  B105:['单向管道 · 通往 B503',['B503']],
  B503:['单向管道 · 仅从 B105 进入',['B105']],
  B403:['传送室 · 任意普通房间',[]]
};

const normalize = text => text.normalize('NFKC').toUpperCase().replace(/[\s号层-]/gu,'');
export function searchRooms(text) {
  const q = normalize(text);
  if (!q) return [];
  const matches = roomIds.filter(id => id.includes(q) || roomName(id).includes(q) ||
    floor(id) === q || floor(id)+roomName(id) === q || hasSupply(id,q));
  if (matches.includes(q)) return [q,...matches.filter(id => id!==q)];
  return matches;
}
function cards(ids) {
  return '<div class="dir-cards">'+ids.map(id =>
    '<button type="button" data-dir-room="'+id+'"><b>'+id+'</b><span>'+roomName(id)+'</span>'+
    icon('next')+'</button>').join('')+'</div>';
}
export function floorList(floor) {
  return '<div class="dir-label"><b>本层 '+byFloor[floor].length+' 间</b><span>点房号查物资与通路</span></div>'+
    cards(byFloor[floor]);
}
export function directory(body, floor='') {
  return '<div data-directory="'+floor+'">'+
    '<div class="dir-search"><svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/></svg>'+
    '<input type="search" data-dir-search placeholder="搜房号、房名或道具" aria-label="搜索房号、房名或道具" autocomplete="off" spellcheck="false" maxlength="36" enterkeyhint="search">'+
    '<button type="button" data-dir-clear aria-label="清空搜索" hidden>'+icon('close')+'</button></div>'+
    '<div data-dir-home>'+body+'</div><div data-dir-results hidden></div></div>';
}
function searchPage(q) {
  const ids = searchRooms(q);
  if(!ids.length)return '<p class="dir-empty" role="status">未找到房间，试试 B105 或回收站。</p>';
  return '<div class="dir-label" role="status"><b>找到 '+ids.length+' 间</b></div>'+cards(ids);
}
export function roomPage(id, back='返回',stock) {
  const refs = passages(id);
  if (!refs) return '';
  const level = floor(id);
  const groups = [['same','同层相邻'],['up','楼梯上行'],['down','楼梯下行'],['bridge','廊桥']];
  const details = groups.filter(([k])=>refs[k].length).map(([k,label]) =>
    '<section class="dir-links"><h3>'+label+'</h3>'+cards(refs[k])+'</section>').join('');
  const extra = special[id];
  return '<div class="dir-nav"><button type="button" data-dir-back>'+icon('back')+esc(back)+'</button>'+
    btn('floor','查看 '+level+' 全层','text','','data-id="'+level+'"')+'</div>'+
    '<div class="dir-current" role="heading" aria-level="3" tabindex="-1"><b>'+id+'</b><strong>'+roomName(id)+'</strong><span>'+level+'</span></div>'+
    roomFacts(id,false,stock)+details+(extra ? '<section class="dir-links dir-special"><h3>有条件通路</h3><p>'+extra[0]+'</p>'+
    (extra[1].length ? cards(extra[1]) : '')+'</section>' : '');
}

// The trail belongs to this open dialog. Closing it drops all queries and history.
const histories = new WeakMap();
function session(root) {
  if (!histories.has(root)) histories.set(root, {
    title:root.closest('dialog')?.querySelector('#dialog-title, #reference-title')?.textContent, trail:[]
  });
  return histories.get(root);
}
function refresh(root) {
  const input = root.querySelector('[data-dir-search]');
  const q = input.value.trim();
  const {title,trail} = session(root);
  const id = trail.at(-1)?.id;
  const previous = trail.at(-2)?.id;
  const home = root.querySelector('[data-dir-home]');
  const results = root.querySelector('[data-dir-results]');
  const heading = root.closest('dialog')?.querySelector('#dialog-title, #reference-title');
  if (heading) heading.textContent = id ? '房间通路' : q ? '全楼搜索' : title;
  home.hidden = !!(id || q);
  input.parentElement.hidden = !!id;
  root.querySelector('[data-dir-clear]').hidden = !q;
  results.hidden = !home.hidden;
  const origin = root.dataset.directory;
  const back = previous || (q ? '搜索结果' : origin ? origin+' 房间' : '楼层图');
  const stock=id?JSON.parse(root.querySelector('[data-atlas]')?.dataset?.amOptions||'{}').lastStock:null;
  results.innerHTML = id ? roomPage(id,'返回 '+back,stock) : q ? searchPage(q) : '';
}
if (typeof document !== 'undefined') {
  document.addEventListener('keydown',event=>{
    if (event.key==='Enter' && !event.isComposing && event.target.matches?.('[data-dir-search]')) event.target.blur();
  });
  document.addEventListener('input',event=>{
    if (!event.target.matches('[data-dir-search]')) return;
    const root = event.target.closest('[data-directory]');
    session(root).trail.length = 0;
    refresh(root);
  });
  document.addEventListener('click',event=>{
    const button = event.target.closest('[data-dir-room],[data-dir-back],[data-dir-clear]');
    if (!button) return;
    const root = button.closest('[data-directory]');
    if (!root) return;
    const dialog = root.closest('dialog');
    const {trail} = session(root);
    const id = button.dataset.dirRoom;
    if (id && roomIds.includes(id)) {
      trail.push({id, scroll:dialog.scrollTop});
      refresh(root);
      dialog.scrollTop = 0;
      root.querySelector('.dir-current').focus({preventScroll:true});
    } else if (button.hasAttribute('data-dir-back')) {
      const entry = trail.pop();
      refresh(root);
      if (!entry) return;
      root.querySelector('[data-dir-room="'+entry.id+'"]')?.focus({preventScroll:true});
      dialog.scrollTop = entry.scroll;
    } else if (button.hasAttribute('data-dir-clear')) {
      const input = root.querySelector('[data-dir-search]');
      input.value = '';
      trail.length = 0;
      refresh(root);
      input.focus();
    }
  });
}
