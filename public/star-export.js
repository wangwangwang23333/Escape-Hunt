import {starClips} from './star-audio.js';

// Include only the shared public timeline and the names shown at the table.
// No credentials, player identifiers, room settings, notes or raw room state.
export function publicReview(s){
  const {ranks,review}=s.star;
  const players=s.players.map(({seat,name,bot})=>({seat,name,bot:!!bot}));
  return {phase:'ended',players,star:{ranks,review,board:review.events.at(-1).board,blast:[],path:[],carPath:[]}};
}

async function resource(path){
  const result=await fetch('/'+path);
  if(!result.ok)throw Error('无法载入复盘资源，请检查连接后重试。');
  return result;
}
const text=async path=>(await resource(path)).text();
const encode=blob=>new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result);
  reader.onerror=()=>reject(Error('保存复盘失败，请重试。'));
  reader.readAsDataURL(blob);
});
const asset=async path=>encode(await (await resource(path)).blob());
const json=value=>JSON.stringify(value).replaceAll('<','\\u003c');

// A downloaded page must be usable via file:// after the room is reset.
// An import map lets the viewer reuse the actual replay, board and mixer.
export async function reviewPage(s){
  const modules=['match-clock','shared','star-auto','star-rules','star-board','star-review','game-audio','star-audio','star-offline'];
  const styles=['style','desk-focus','star-board','star-desk','star-theme'];
  const [js,css,planet,audio]=await Promise.all([
    Promise.all(modules.map(async name=>{
      const source=(await text(name+'.js')).replaceAll("from './","from '");
      return [name+'.js',await encode(new Blob([source],{type:'text/javascript'}))];
    })),
    Promise.all(styles.map(name=>text(name+'.css'))),
    asset('orbit.svg'),
    Promise.all(['orbit',...starClips].map(async id=>
      [id,await asset('audio/star-'+id+(id==='orbit'?'.mp3':'.wav'))]))
  ]);
  const sheet=css.join('\n').replaceAll('/orbit.svg',planet);
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\';script-src data: \'unsafe-inline\';style-src \'unsafe-inline\';connect-src data:;img-src data:">'+
    '<title>星际之战 · 离线复盘</title><style>'+sheet+'</style>'+
    '<script type="importmap">'+json({imports:Object.fromEntries(js)})+'</script>'+
    '<body><div id="root"></div><dialog id="modal" aria-label="音乐与音效"></dialog><div id="toast" role="status"></div>'+
    '<script type="application/json" id="record">'+json({state:publicReview(s),audio:Object.fromEntries(audio)})+'</script>'+
    '<script type="module">import "star-offline.js";</script></body></html>';
}
export async function saveReview(s){
  const content=await reviewPage(s);
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([content],{type:'text/html;charset=utf-8'}));
  link.download='星际之战-'+s.code+'-复盘.html';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
