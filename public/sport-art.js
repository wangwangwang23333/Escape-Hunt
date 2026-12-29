// Small pixel symbols use the same silhouettes in the guide and on the field.
const star='<path fill="#552e41" d="M7 0h4v3h2v2h5v4h-2v2h-2v5h-3v-1H7v1H4v-5H2V9H0V5h5V3h2z"/><path fill="#ffb327" d="M8 2h2v3h2v2h4v1h-2v2h-2v4h-1v-1H7v1H6v-4H4V8H2V7h4V5h2z"/><path fill="#fff475" d="M8 2h2v3h2v2h2v1h-2v2H9v2H6v-2H4V8H2V7h4V5h2z"/><path fill="#502b47" d="M7 7h1v3H7zm3 0h1v3h-1z"/>';
const marks={
  star,
  double:'<g transform="translate(0 4) scale(.65)">'+star+'</g><g transform="translate(7 0) scale(.65)">'+star+'</g>',
  trip:'<path fill="#392e50" d="M6 2h7v2h2v3h2v4h1v4H0v-5h2V7h2V4h2z"/><path fill="#796990" d="M7 3h5v2h2v3h2v5H2v-3h2V7h1V5h2z"/><path fill="#bbb6d3" d="M7 3h4v2H8v2H6v2H4V7h1V5h2z"/><path fill="#322942" d="M6 8h2v2H6zm5 0h2v2h-2zm-3 3h3v1H8z"/>',
  swap:'<path fill="#342058" d="M4 0h10v2h3v2h1v3h-2v2h-3v2h-2v2H9v2H5v-3h1v-2H4V8H1V6H0V3h2V2h2z"/><path fill="#b78af8" d="M4 2h10v1h2v3h-2v2H9v1h3v1h-2v2H7v-2h1V8H5V6H2V4h2z"/><path fill="#fff5ff" d="M5 2h9v1H5zm-1 2h2v1H4zm3 2h7v1H7zm1 4h2v1H8z"/>',
  crown:'<path fill="#492747" d="M7 0h4v3h2v2h1V3h4v7h-2v5H2v-5H0V3h4v2h1V3h2z"/><path fill="#ffd34b" d="M8 1h2v3h2v2h3V4h2v4h-2v5H3V8H1V4h2v2h3V4h2z"/><path fill="#eb4960" d="M8 6h2v4H8z"/><path fill="#f18a23" d="M3 11h12v2H3z"/>',
  shoe:'<path fill="#372541" d="M0 2h5v2h2v2h5v2h4v2h2v5H0z"/><path fill="#fa5760" d="M1 4h3v2h3v2h5v2h4v2H1z"/><path fill="#fff" d="M1 12h16v2H1zm6-5h2v3H7zm3 1h2v2h-2z"/>',
  flag:'<path fill="#18233b" d="M2 1h15v9H4v6H2z"/><path fill="#fff" d="M4 2h3v3H4zm6 0h3v3h-3zM7 5h3v3H7zm6 0h3v3h-3z"/>'
};
const svg=path=>'<svg viewBox="0 0 18 16" class="sp-mark" shape-rendering="crispEdges" aria-hidden="true">'+path+'</svg>';
export function mark(key) {
  if(marks[key])return svg(marks[key]);
  if(typeof key!=='number')return '';
  const path='<path fill="#25304a" d="M6 0h6v2h2v2h2v2h2v5h-6v5H6v-5H0V6h2V4h2V2h2z"/>'+
    '<path fill="'+(key>0?'#72f38e':'#ff846b')+'" d="M7 2h4v2h2v2h2v1h1v2h-6v5H8V9H2V7h1V6h2V4h2z"/>';
  return svg(key>0?path:'<g transform="rotate(180 9 8)">'+path+'</g>')+Math.abs(key);
}

export function dice(n) {
  const dots=[[4,4],[12,12],[12,4],[4,12],[4,8],[12,8]];
  const points=dots.slice(0,n-n%2);
  if(n%2)points.push([8,8]);
  return '<svg class="sp-dice" viewBox="0 0 16 16" aria-label="'+n+' 点"><rect x=".6" y=".6" width="14.8" height="14.8" rx="3" fill="#fff8db" stroke="#121f43"/>'+
    points.map(([x,y])=>'<circle fill="'+(n===1?'#ed4256':'#15214a')+'" cx="'+x+'" cy="'+y+'" r="'+(n===1?2.9:1.45)+'"/>').join('')+'</svg>';
}

// Travel in steps around each bend, including on narrow portrait screens.
// Read the actual cells after layout so zoom, rotation and shared tiles agree.
export function showRun(root,prev,s) {
  if(!prev?.sport||prev.version===s.version||prev.round!==s.round||prev.sport.stage!=='race'||
     s.sport.stage!=='race'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const cells=root.querySelectorAll('.sp-tile');
  const centers=[...cells].map(cell=>{
    const {left,top,width,height}=cell.getBoundingClientRect();
    return [left+width/2,top+height*.60];
  });
  for(const r of s.sport.runners) {
    const before=prev.sport.runners.find(p=>p.id===r.id);
    const el=root.querySelector('[data-runner="'+r.id+'"]');
    if(!el||!before||before.pos===r.pos)continue;
    const [x,y]=centers[r.pos], frames=[];
    const length=Math.abs(before.pos-r.pos),dir=Math.sign(r.pos-before.pos);
    const step=length>8?length:1;
    for(let i=before.pos;i!==r.pos;i+=dir*step){
      const [a,b]=centers[i], [c,d]=centers[i+dir*step];
      frames.push({transform:'translate('+(a-x)+'px,'+(b-y)+'px)'});
      frames.push({transform:'translate('+((a+c)/2-x)+'px,'+((b+d)/2-y-9)+'px) rotate(-8deg)'});
    }
    frames.push({transform:'none'});
    const tile=el.closest('.sp-tile');
    tile.classList.add('moving');
    el.animate(frames,{duration:Math.min(680,180+length*72),easing:'ease-out'}).onfinish=()=>tile.classList.remove('moving');
  }
}
