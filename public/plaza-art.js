// One continuous cutaway. Coordinates are shared with movement, door
// hotspots and the speech radius. The artwork never depends on the seat.
export const boothNames = Object.freeze({a:'温室',b:'茶屋',c:'星舱'});

const palettes = {
  square: ['#72d7ef','#395274','#253954','#1d304b','#101e38'],
  a: ['#77f3bf','#347275','#224954','#193d4b','#102933'],
  b: ['#ffc080','#80505c','#513241','#412839','#271d32'],
  c: ['#c9afff','#554e82','#393962','#2a2a50','#181b38'],
  voted: ['#8cc8ff','#456396','#273f62','#223657','#122541']
};
const ink = '#0b1429', iron = '#364765', edge = '#6784ac';
const times = (n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
const rect = (x,y,w,h,c)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
const path = (d,c)=>`<path d="${d}" fill="${c}"/>`;
const line = (d,c,w=2)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
const at = (x,y,art,scale=1)=>`<g transform="translate(${x} ${y}) scale(${scale})">${art}</g>`;
const faint = (art,alpha)=>`<g opacity="${alpha}">${art}</g>`;
const both = art=>art+`<g transform="translate(480 0) scale(-1 1)">${art}</g>`;
const beam = (x,y,w,h,id)=>`<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="url(#${id})"/>`;
const icon = {
  a:'M11 2h9v8h-2v3h-4v-2h-2v4h-2v5H8v-5H4v-2H2V7h5v2h2v3h2V8H9V5h2z',
  b:'M3 7h16v7h-4v2H5v-2H3zM15 9v3h2V9zM1 18h18v2H1zM6 1h2v4H6zM11 1h2v4h-2z',
  c:'M8 1h4v4h2v2h5v4h-3v2h-2v2h2v4h-3v-2H7v2H4v-4h2v-2H4v-2H1V7h5V5h2z',
  voted:'M2 11h5v4h6v-4h5v8H2zM3 6h3v2h2v2h2V8h2V6h2V4h2V2h3v4h-2v2h-2v2h-2v2h-2v1H8v-1H6v-2H4V8H3z',
  square:'M2 4h3V2h4V1h9v15h-3v2h-4v1H2zM5 6v10h2V5h3V4H8v1H6v1zM10 6v10h2V5h-2zM14 5v10h1V5z'
};
const emblem = (id,c)=>`<path fill-rule="evenodd" d="${icon[id]}" fill="${c}"/>`;

// A handful of reusable pixel props, each on a two-unit grid.
const fern = path('M-14-25h28v13h-2v9H8v3H-8v-3h-4v-9h-2z',ink)+
  rect(-10,-18,20,12,'#ad6756')+rect(-6,-14,12,10,'#7e4550')+rect(-13,-22,26,6,'#d68859')+
  rect(-10,-22,12,3,'#ffd187')+rect(-6,-14,3,6,'#f8a35c')+
  path('M-20-32h5v-5h5v6h3v-12h6v-5h6v13h4v-5h8v8h-4v4h7v6h-6v4h-4v4H5v-7H1v-4h-5v5h-6v-3h-5v-5h-5z','#10303d')+
  path('M-3-42h3v-4h3v16h4v-5h5v-3h3v6h-5v4h-5v4h6v-2h7v3h-6v5H7v-3H4v-3H0v-4h-4v5h-5v-4h-4v-3h-5v-2h9v2h4v-4h2z','#208269')+
  path('M-4-42h3v8h-3zM0-46h3v6H0zM9-37h6v3H9v4H6v-4h3zM-16-34h6v3h-6zM-9-31h4v3h-4zM9-27h8v2H9zM4-24h5v3H4z','#68d684')+
  path('M0-46h3v3H0zM13-38h3v3h-3zM-17-34h3v3h-3zM15-27h3v3h-3z','#b8f37f');
const bench = rect(-36,-27,72,25,ink)+rect(-32,-30,64,4,ink)+
  rect(-32,-27,64,18,'#2e6880')+rect(-30,-27,60,3,'#64afbe')+
  line('M-10-24v9M10-24v9M-32-15h64','#13344b')+rect(-32,-13,64,4,'#508bae')+
  times(2,i=>rect(60*i-34,-16,8,9,'#674050')+rect(60*i-34,-16,8,3,'#f2aa71')+rect(60*i-33,-5,6,5,ink));
const terminal = rect(-16,-44,32,44,ink)+rect(-14,-42,28,34,iron)+rect(-14,-42,28,2,edge)+
  rect(-11,-38,22,17,ink)+rect(-9,-36,18,12,'#11516c')+
  path('M-7-34h11v2H-7zm0 4h5v2h-5zm9 0h5v2H2z','#52e4e8')+
  rect(-14,-19,28,6,'#486480')+rect(-11,-17,10,2,'#19253f')+rect(6,-17,4,2,'#ff9963')+
  rect(-9,-11,18,5,'#1e3049');
const spark = 'M-1-3h2v2h2v2H1v2h-2V1h-2v-2h2z';

const prefix='pz-map-';
const paint=name=>'url(#'+prefix+name+')';
const prop=(name,x,y,k=1)=>`<use href="#${prefix}${name}" transform="translate(${x} ${y}) scale(${k})"/>`;
const label=(x,y,txt,c,size)=>`<text x="${x}" y="${y}" fill="${c}" font-size="${size}" font-family="PingFang SC, Microsoft YaHei, sans-serif" font-weight="800" text-anchor="middle" letter-spacing="2">${txt}</text>`;

function tilePattern(zone) {
  const [,trim,tile,dark,seam]=palettes[zone];
  const size=zone==='square'?40:zone==='voted'?32:24;
  return `<pattern id="${prefix}tile-${zone}" patternUnits="userSpaceOnUse" width="${size*2}" height="${size*2}">`+
    rect(0,0,2*size,2*size,seam)+times(4,i=>at(i%2*size,Math.floor(i/2)*size,
      rect(0,0,size-1,size-1,i%3?tile:dark)+
      path(`M1 1h${size-4}v1H2v8H1zM4 4h2v2H4zM${size-6} ${size-6}h2v2h-2z`,trim)))+'</pattern>';
}

function defs(){
  const glows={amber:'#ff9a4d',ice:'#64dfff'};
  for (const [zone,[color]] of Object.entries(palettes)) glows[zone]=color;
  return '<defs>'+Object.entries(glows).map(([name,c])=>
    `<radialGradient id="${prefix}${name}"><stop stop-color="${c}" stop-opacity=".64"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('')+
    `<radialGradient id="${prefix}shade"><stop offset=".3" stop-color="${ink}" stop-opacity="0"/><stop offset="1" stop-color="${ink}" stop-opacity=".46"/></radialGradient>`+
    Object.keys(palettes).map(tilePattern).join('')+
    `<pattern id="${prefix}hatch" patternUnits="userSpaceOnUse" width="12" height="10">`+
    rect(0,0,12,10,ink)+path('M-5 10L3 0h5L0 10zm12 0 8-10h5l-8 10z','#d5814f')+'</pattern>'+
    Object.entries({fern,bench,terminal}).map(([name,art])=>`<g id="${prefix}${name}">${art}</g>`).join('')+'</defs>';
}

function floor(zone,x,y,w,h){
  return rect(x,y,w,h,paint('tile-'+zone))+rect(x,y,w,h,paint('shade'))+
    rect(x,y,w,15,'#07112644')+rect(x,y,w,7,'#08112755');
}
function crest(zone,x,y,k){
  const [accent,trim,,dark,seam]=palettes[zone];
  return at(x,y,path('M-28-56h56l36 36v40L28 56h-56l-36-36v-40z',seam)+
    line('M-26-52h52l34 34v36L26 52h-52l-34-34v-36z',trim,4)+
    path('M-24-44h48l28 28v32L24 44h-48l-28-28v-32z',dark)+
    at(-30,-30,emblem(zone,accent),3),k);
}

function bulkhead(y){
  return at(0,y,rect(0,0,480,38,ink)+rect(0,3,480,4,edge)+rect(0,7,480,22,iron)+
    rect(0,9,480,3,'#425a79')+rect(0,30,480,4,'#20304a')+
    times(12,i=>at(i*40,4,rect(0,0,2,26,ink)+rect(3,2,2,2,'#a3bbcd')+rect(36,20,2,2,edge))));
}

function boothSign(zone) {
  const [accent,trim,,dark]=palettes[zone];
  return rect(0,0,160,36,ink)+rect(0,8,160,6,iron)+rect(0,9,160,2,edge)+
    rect(0,20,160,4,'#895a57')+
    times(2,i=>at(i*122+12,5,rect(0,0,14,23,ink)+rect(2,0,10,20,iron)+rect(5,0,2,20,edge)))+
    rect(34,2,92,32,ink)+rect(36,4,88,28,trim)+rect(38,6,84,24,dark)+
    at(46,9,emblem(zone,accent),.9)+label(92,25,boothNames[zone],accent,20);
}
function glasshouse(){
  const vines=path('M0 0h42v4H33v7h-4V5H17v4h-5v6H8V7H4V4H0z','#1b7757')+
    path('M0 0h42v2H24v3H13v6H9V4H0z','#58c981')+
    rect(22,4,3,3,'#c4ef8c');
  return rect(10,34,140,26,'#214f60')+times(3,i=>at(13+i*46,35,
    rect(0,0,42,23,'#164256')+beam(20,19,32,17,prefix+'a')+
    faint(path('M28 0h5L18 22h-5zM35 0h2L22 22h-2z','#d4ffeb'),.4)+vines))+
    rect(9,58,142,4,ink)+rect(10,58,140,2,'#74c99a')+
    prop('fern',26,69,.84)+prop('fern',47,69,.58)+prop('fern',130,69,.8)+
    prop('bench',85,68,.65);
}
function teaShop(){
  const teacup=rect(-5,-7,10,5,'#fad899')+rect(-3,-2,6,2,'#b76c66')+
    rect(-3,-7,6,1,'#6f3846')+rect(-2,-5,4,2,'#80aabc');
  const lantern=rect(-1,0,2,6,ink)+beam(0,15,26,26,prefix+'amber')+
    path('M-4 4h8v3h3v12H4v3h-8v-3h-3V7h3z','#d44846')+
    rect(-5,7,10,12,'#ff844c')+rect(-2,7,4,12,'#ffbf62')+
    rect(-4,3,8,2,'#51283f')+rect(-4,21,8,2,'#51283f')+rect(-1,23,2,6,'#ff8d55');
  return rect(6,34,148,29,'#492235')+times(9,i=>rect(10+i*16,34,14,24,'#683944'))+
    rect(42,35,76,22,ink)+rect(45,38,70,16,'#553040')+
    times(5,i=>at(52+i*14,54,i%2?teacup:
      rect(-5,-12,10,12,i?'#a64248':'#357089')+rect(-5,-12,10,2,'#ffbd6d')+rect(-2,-8,4,4,'#ffc898')))+
    rect(18,56,124,11,'#532b39')+rect(16,56,128,4,'#c27050')+rect(16,56,128,2,'#ffbf75')+
    times(4,i=>rect(23+i*30,61,24,4,'#964538'))+at(25,34,lantern)+at(135,34,lantern);
}
function observatory(){
  const planet=path('M-9-6h3v-3H6v3h3V6H6v3H-6V6h-3z','#7b71da')+
    path('M-9-6h3v-3H6v3h-9v3h-3v6h-3z','#f3bffd')+
    path('M-16 6h6V4h6V2h6V0h6v-2h8v2h-5v2H5v2h-6v2h-6v2h-9z','#99e9ff');
  return rect(9,34,142,26,ink)+rect(12,36,136,22,'#20204f')+
    beam(80,58,68,24,prefix+'c')+beam(123,38,26,17,prefix+'ice')+
    times(24,i=>at(16+(i*71)%130,39+(i*61)%16,path(spark,i%2?'#ac9adb':'#b6f1ff'),i%7 ? .32 : .8))+
    at(80,46,planet)+rect(9,59,142,3,'#958ee3')+
    prop('terminal',23,69,.67)+prop('terminal',137,69,.67)+prop('bench',80,68,.6);
}
function booth(zone,interior) {
  const [accent,trim,,dark,seam]=palettes[zone];
  return floor(zone,0,58,160,96)+
    faint(rect(24,77,112,62,seam)+rect(26,79,108,58,dark)+line('M28 81H132V135H28z',trim)+
      at(68,96,emblem(zone,accent),1.2)+
      times(2,i=>at(35+90*i,108,path('M0-4l4 4-4 4-4-4z',trim))),.53)+
    boothSign(zone)+interior()+
    times(2,i=>at(i*152,0,rect(0,0,8,151,ink)+rect(2,3,4,144,iron)+rect(3,76,2,60,trim)+rect(3,91,2,28,accent)));
}
function gate(zone,x){
  const [accent,trim,tile,dark]=palettes[zone];
  return at(x,0,rect(-42,150,84,40,ink)+rect(-32,152,64,35,dark)+
    times(4,i=>rect(-30,155+i*8,60,7,tile)+rect(-30,155+i*8,60,2,trim))+
    times(2,i=>at(i?32:-40,0,rect(0,152,8,34,iron)+rect(2,153,4,32,accent)+
      rect(0,156,8,3,ink)+rect(0,180,8,3,ink)))+
    rect(-32,185,64,3,accent)+faint(beam(0,190,74,48,prefix+zone),.74)+
    faint(path('M-30 188h60l12 34h-84z',accent),.12)+
    path('M-9 204h3v-3h3v-3h6v3h3v3h3v4H4v-3h-8v3h-5z',accent));
}
function booths(){
  return booth('a',glasshouse)+at(160,0,booth('b',teaShop))+at(320,0,booth('c',observatory))+
    bulkhead(151)+times(4,i=>at(i*160,0,
      rect(-11,151,22,38,ink)+rect(-9,154,18,32,iron)+rect(-7,155,14,2,edge)+
      rect(-6,160,12,14,ink)+rect(-4,162,8,10,'#ffb277')+rect(-3,163,6,6,'#fff4b6')+
      beam(0,168,28,32,prefix+'amber')+rect(-5,179,10,3,ink)))+
    Object.keys(boothNames).map((id,i)=>gate(id,80+160*i)).join('')+
    prop('fern',158,198,.62)+prop('terminal',320,198,.63);
}

function rail(y,n,zone){
  const accent=palettes[zone][0],h=n*84;
  return at(0,y,rect(0,0,20,h,ink)+rect(2,0,14,h,'#253453')+
    rect(3,0,3,h,'#465779')+rect(15,0,2,h,'#526b8b')+
    times(n,i=>at(0,i*84,rect(2,0,16,14,ink)+rect(1,2,18,9,iron)+rect(1,2,18,2,edge)+
      rect(7,22,6,46,ink)+rect(9,24,2,42,accent)+
      faint(beam(13,44,34,46,prefix+zone),.4))));
}
function square(){
  const [accent,trim]=palettes.square;
  const marks=line('M86 238H394L420 264V374L394 400H86L60 374V264z',trim,3)+
    both(line('M60 280v18m0 42v18M118 238h44M118 400h44',accent,3)+
      path('M94 311h6v16h-6zM105 316h26v6h-26zM137 316h6v6h-6z',trim));
  return floor('square',0,188,480,252)+faint(marks,.46)+faint(crest('square',240,319,.92),.35)+
    both(rail(188,3,'square')+prop('fern',12,318,.64)+prop('terminal',14,430,.6));
}
function waiting(){
  const [accent,trim]=palettes.voted;
  const equalizer=rect(44,444,94,24,ink)+rect(46,446,90,20,'#143152')+
    times(16,i=>rect(50+i*5,463-(i*17)%14,3,2+(i*17)%14,i%4?'#327399':'#6edfe9'));
  const screen=rect(148,437,184,42,ink)+rect(151,440,178,35,edge)+rect(154,443,172,29,'#143152')+
    beam(224,462,95,34,prefix+'ice')+at(164,446,emblem('voted','#adf5ff'),1.1)+
    label(258,465,'行动后等候厅','#dbfaff',20);
  return floor('voted',0,478,480,151)+
    faint(line('M58 516H422L438 532V581L422 597H58L42 581V532z',trim,3)+
      both(line('M119 516h56M119 597h56',accent,3))+
      crest('voted',240,556,.56),.48)+
    both(rail(458,2,'voted'))+bulkhead(440)+screen+
    both(equalizer+prop('terminal',29,489,.81)+prop('bench',92,498,.86)+prop('fern',145,499,.83)+
      rect(164,477,38,4,accent))+
    rect(204,476,72,20,ink)+rect(208,477,30,16,iron)+rect(242,477,30,16,iron)+
    rect(233,480,3,10,accent)+rect(244,480,3,10,accent)+
    rect(208,494,64,4,paint('hatch'))+
    rect(0,612,480,18,ink)+rect(0,615,480,12,iron)+rect(0,615,480,2,edge)+
    rect(204,620,72,6,paint('hatch'))+
    both(rect(96,618,48,6,ink)+rect(98,619,44,3,'#ffbf79')+beam(120,619,55,25,prefix+'amber'));
}

let scene;
export function plazaArt(){
  return scene??='<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" pointer-events="none" width="100%" height="100%" viewBox="0 0 480 630" shape-rendering="crispEdges" style="display:block">'+
    defs()+rect(0,0,480,630,ink)+square()+booths()+waiting()+'</svg>';
}
