// Original 24 × 32 pixel companions. The only persistent value is the same
// face ID used for the portrait. Following the seat resolves it at render time.
const designs=new Map();
const cached=new Map();
const ink='#15162b';
const palette={
  '#':ink,'+':'#fff8e6',o:'#fb9d31',y:'#ffdb4b',r:'#e44c50',p:'#ff8593',
  k:'#e65780',d:'#883358',b:'#58dbff',c:'#3187e9',g:'#79e266',j:'#217770',
  t:'#785341',e:'#efc184',u:'#494b68',v:'#9e86f9',n:'#313557',
};

// Each stamp is drawn in pixel coordinates, from the outside in. A dot
// leaves the lower layer untouched. Faces and clothes use independent tints.
function paint(pal,draw) {
  const grid=Array.from({length:32},()=>Array(24).fill(''));
  function at(x,y,...rows){
    rows.forEach((row,dy)=>{
      for(let i=0;i<row.length;i++) if(row[i]!=='.') grid[y+dy][x+i]=pal[row[i]];
    });
  }
  function pair(x,y,...rows){
    at(x,y,...rows);
    rows.forEach((row,dy)=>at(24-x-row.length,y+dy,[...row].reverse().join('')));
  }
  draw(at,pair);
  // Group horizontal runs by colour. This keeps each companion to a few
  // local paths. No bitmap filtering, external files, SVG IDs or user HTML.
  const paths=new Map();
  for(let y=0;y<32;y++){
    const pixels=grid[y].map((p,x)=>p||(
      grid[y-1]?.[x]||grid[y+1]?.[x]||grid[y][x-1]||grid[y][x+1]?ink:''));
    for(let x=0;x<24;){
      const color=pixels[x];
      let end=x+1;
      while(end<24 && pixels[end]===color) end++;
      if(color) paths.set(color,(paths.get(color)||'')+'M'+x+' '+y+'h'+(end-x)+'v1H'+x+'Z');
      x=end;
    }
  }
  return [...paths].map(([color,d])=>'<path fill="'+color+'" d="'+d+'"/>').join('');
}

function tone(hex,amount){
  return '#'+hex.match(/../g).map(pair=>{
    const v=parseInt(pair,16);
    return Math.round(v+((amount<0?0:255)-v)*Math.abs(amount)).toString(16).padStart(2,'0');
  }).join('');
}

function design(id,colors,draw){
  // Head base, shadow, jacket, scarf, optional skin.
  const [head,shade,coat,scarf,skin='ffcf9e']=colors.split(' ');
  const pal={...palette,A:'#'+head,S:'#'+shade,H:tone(head,.35),
    C:'#'+coat,D:tone(coat,-.32),L:tone(coat,.42),
    F:'#'+scarf,R:tone(scarf,-.3),M:tone(scarf,.45),X:'#'+skin,Z:tone(skin,-.16)};
  designs.set(id,{pal,draw});
}

// The little travellers wear two-tone jackets. The scarf and shoulder
// stripe keep the owner easy to pick out even during a crowded conversation.
function render({pal,draw},shadow){
  const arm=paint(pal,at=>at(5,21,'.LCC','LCC','CCCD','FCD','DD#','XX','ZZ'));
  const sleeve=paint(pal,at=>at(16,21,'LC','CCC','CCD','CFD','DD#','.XX','.ZZ'));
  const leg=paint(pal,at=>at(8,26,'nnn','nun','nnn','DDD','FFFL'));
  const boot=paint(pal,at=>at(13,26,'nnn','nun','nnn','DDD','FFFL'));
  const coat=paint(pal,at=>at(7,18,
    '.LLLLLLLL.','CLCCCCCCCD','CCCLCCCCDD','DCCCD+CCDD','DC#CD+CFDD',
    'DC#CD+CCDD','DCCCD+CCDD','DDDDDDDDDD','##FF####RF'));
  const scarf=paint(pal,at=>at(6,17,
    '.RRRRRRRRRR.','RFFMMMMMMFFR','RFFFFFFFFFFR','.RRRRRRRRRR.','.FFR','.FFR','.MMR'));
  const head=paint(pal,draw);
  const spirit=shadow?paint(pal,at=>at(17,1,'.vvv','v+++v','v#+#v','v+++v','v+v+v')):'';
  const group=(part,art)=>'<g class="px-'+part+'">'+art+'</g>';
  return '<svg class="px-sprite'+(shadow?' px-spirit':'')+'" viewBox="0 0 24 32" shape-rendering="crispEdges" aria-hidden="true" focusable="false">'+
    group('leg-a',leg)+group('leg-b',boot)+group('upper',group('arm-b',sleeve)+coat+
    group('arm-a',arm)+scarf+head)+spirit+'</svg>';
}

// The portrait sheet has nine faces plus one standalone illustration.
const extraFaces=['toon-3','toon-5','toon-6','toon-7'];
export function seatFace(seat){
  if(!Number.isInteger(seat)||seat<1)return 'original-1';
  return seat<=10?'original-'+seat:extraFaces[seat-11]??'original-1';
}
export function sprite(seat,face,shadow=false){
  const id=designs.has(face)?face:seatFace(seat);
  const key=id+(shadow?'*':'');
  if(!cached.has(key)) cached.set(key,render(designs.get(id),shadow));
  return cached.get(key);
}

// Human portraits. The hair, accessories and cut of the fringe are drawn
// separately for each survivor. The soft light comes from the upper left.
function survivor(n,colors,details){
  design('original-'+n,colors,(at,pair)=>{
    pair(3,3,
      '.....AAAA','...AAAAAA','..AAAXXXX','.AAXXXXXX','AAZXXXXXX',
      'ASXXXXXXX','ASXXXXXXX','ASXXXXXXX','SZXXXXXXX','SZXXXXXXX',
      '.ZXXXXXXX','..ZXXXXXX','..ZZXXXXX','...ZZXXXX','.....ZZZZ');
    at(7,10,'###....###','.+#.....+#','.##.....##','.nn.....nn');
    at(7,14,'p........p');
    at(12,15,'tt');
    details(at,pair);
  });
}

survivor(1,'343653 20223b 354064 ff861c f5bf92',at=>{
  at(2,1,'.......SSS....SS','....SSAAAAASAAS','..SAHAAAAASAAAAA',
    '.AHHAAAHAASAAAAAAS','.HAAAHAHAASAAAAAAAS','AAHAAAAAASAAASASAAASS',
    '.AAAAAAASAAASXASAAAS','SAAASASAAAASXXXS.AASS','.ASASAAASAAXXXX..XSAS',
    'SAS.SAASXAXXXXXXXXSAS','.S..SAS..........XSA','.....S............S');
  at(7,9,'nn.....nnnn');
});
survivor(2,'b14c3c 753646 e2dac2 a75b35 ffcdab',at=>{
  at(2,2,'......AAASAAS','....HHAAASAASAA','..AHHAAASAASAAAA',
    '.AHHAAASAASAAAAAA','AHHAHASAASAA..AAAA','AHAHAAAAS..A...AASA',
    'AAAAAASA........ASA','AASAAS..........AASA','ASASA............ASA','ASAS.............ASA',
    'AS.S.............HAA','SAS..............yAA','SAA..............+AS','SASA............SASA',
    'SAASA..........SAAS','.SASA..........AASA','..SASA........SAS');
  at(11,15,'ppp');
});
survivor(3,'cac7cf 807889 2a6365 8fe6bf ffcfa8',(at,pair)=>{
  at(2,1,'........SS...AS','.....HAAHAAASAA','...HHAAAAHHAAAAS','..HAAHHAASAASAASA',
    '.HAAAHAASAASAAAASA','AHAHAAASAAAASAAASA','HAAAAASAAAAS.AAAASA',
    '.AASSAAAASS...AS.AAS','SAASAAAS.S.....S.AAS','.AA.AS..........XSA','AS..S............SA');
  pair(5,10,'n#####','n+b.#n','n..##n','n..nnn','.nnnn');
  at(11,11,'nn');
});
survivor(4,'694238 3e2b37 424354 ff8530 ffcca7',at=>{
  at(1,1,'....AAA......AA','..AHAAAAAAAASAAA','.AHAASAAHAAAAASAAA',
    '.HAASAHAHAAAASAAAAA','AHAASAAAAAAAS..AAAAA','AAASoAAAAAAS....AAAS','ASASoAAAASA......AASA',
    'ASA..ASSA........AASA','AS..SASA..........ASA','AS..SAS...........ASA',
    'AS..SA............ASA','A...S.............AS','S..................S');
  at(5,16,'.nuun.....nuun','nnoonn...nnoonn','nunnun...nunnun','.nunn.....nunn');
});
survivor(5,'4b4a59 302f3c 43698d d8af68 e4aa7b',(at,pair)=>{
  at(3,2,'....AAS..AAAAAS','..HAAAASAAAAAAAS','.HAAAHAASAAAHAASS',
    'AHAHAAAASASSSAASAS','AAAASSS..AS..SAASS','HHAS......S....SHH','AAS.............SA',
    'HS...............H');
  pair(5,10,'..###','...##','...nn');
  pair(5,14,'S....','SA..SSS','SAASA..','.AAAAAA','..SSSHH');
  at(10,15,'AAAA','....','.SS');
});
survivor(6,'443655 292340 39314e ff8641 ffceb0',(at,pair)=>{
  pair(2,2,'......AAAA','....AAAAAA','..AAHHAAAA','.AHHAAAHAA',
    '.AHAAAHAAS','AHAASAAAAS','AAAASAAAAS','ASAASAAASA','ASSASAASA.',
    'ASAAS','ASAAS','ASAAS','ASAAS','ASAAS','ASAAS','AASAS','AASAS','ASASA','AASSA','ASS','AS');
  pair(7,11,'n##','#v#','.n.');
  at(11,15,'ddd');
});
survivor(7,'36343e 232233 596942 99bd62 e7af85',at=>{
  at(2,1,'.....AS...AAS','...AAAAASAAAAASS','..AAHHAAAAASAAAAS..A',
    '.AHHAAAHASAAAAAAAAS','AAAAAHAAAAASASAAAAS','.AAAAAAAS.AA..SAAAAS',
    'AASAAAS...SA....AAS','.AAAAS....S......AS','SAAS.........d...SA',
    '.SA.........d....AS','..S........d......S');
  at(8,9,'nn........n');
});
survivor(8,'c37a44 89483d f5ebc9 f7933e ffd3a8',(at,pair)=>{
  pair(2,5,'..HHAAAAAA','.HAAHAAAHA','AHAAAAAAHS','AAHASAAAAS','AAHASSAASA',
    'AAHAS...AS','HAAAS....S','AHAAS','AHASA','AASAS','SASAS','AAHA',
    'ASAHAS','SAHAAS','AASAS','ASAAS','.SAAS');
  at(2,1,'.....nnnnnnnnn','...uuuuuuuuuuuu','.uuunununuunuuuun',
    'uuuunnnnuununnuunn','unnnnnnnnnnnnnnnnnn','nunununununununununn','nnnnnnnnnnnnnnnnnnnn');
  at(18,14,'y','y');
});
survivor(9,'3c3c4e 232538 52566b a1b0bd da986d',(at,pair)=>{
  at(2,1,'......AA..AAA.A','....HAHAAAHHAAASA','..AHAAHAASAASAAASA',
    '.AHAAAHAASAAAAAAASA','AHAAASAAASASAAASAAS','AAASAAASSAA..AA.SAA',
    '.AAAAHAA.SA..AS..AS','SAAS.ASA..S.AS...SA','.SHA.SAS..........A','..S...S...........S');
  pair(8,10,'###','##.','.n.');
  at(10,15,'.tttt','..tt','t....t','.tttt');
});
survivor(10,'36565e 1e364b 3d506f f07639 fed1a7',at=>{
  at(2,1,'.......AAASS..A','....HAAAAASAASAA','...HHAAHAASAAAAA',
    '..HHAAHAAAHAAAASA','.HAAHAAAHAAASAAAAA','AAAHAAAHAASA.XAAAA',
    'AHAAAAHAASA..X.SASA','AHAyyAASAS.....SASA','AAyAAASA........ASA',
    'AAAyyAS.........SAA','AAyASA...........SA','ASASA............SA',
    'ASA.S............SA','ASASA............AS','ASSAS............SA','ASAS............AAS',
    'ASAAA...........ASA','SASAA..........SAS','AASSAS........AASA','AS.AS..........SA');
  at(9,12,'j......j');
});

// Animal companions and emoji share a rounded shell. Ears, crests, masks,
// eyes, mouths and the distinctive trinkets sit on their own pixel layers.
function mascot(id,colors,details){
  design(id,colors,(at,pair)=>{
    pair(2,4,
      '......AAAA','....HHAAAA','...HAAAAAA','..HAAAAAAA','.HAAAAAAAA',
      '.AAAAAAAAA','AAAAAAAAAA','AAAAAAAAAA','AAAAAAAAAA','AAAAAAAAAA',
      '.SAAAAAAAA','.SSAAAAAAA','..SSAAAAAA','...SSSSSSS','.....SSSSS');
    details(at,pair);
  });
}
const eyes=pair=>pair(7,10,'+#','##','nn');
const cheeks=pair=>pair(5,13,'ppp');
const muzzle=pair=>pair(4,13,'.....+++','...+++++','..++++++','...+++++','.....+++');
const smile=at=>at(10,14,'#..#','.##');
const grin=at=>at(7,12,'##......##','#++####++#','.#++++++#','.##pppp##','..#kkkk#','...####');
const squint=pair=>pair(6,9,'##','..##','...#','..##','##');
const drop=(at,x,y)=>at(x,y,'.b','.bb','b+b','cbb','.c');
const ears=pair=>pair(3,2,'A','AA','AppA','ApppA','AApAA','AAAA');
const pads=pair=>pair(3,3,'.AAA','ASSSA','ASSSA','.ASA');

mascot('toon-1','ffac42 e27232 248f8a 68e9c5',(at,pair)=>{
  ears(pair);eyes(pair);muzzle(pair);
  at(9,4,'S.SS.S','S.SS.S','..SS');
  at(10,13,'####','.##','##p#','..k');
  pair(1,13,'###..','...##','###..');
});
mascot('toon-2','f59f41 cd6533 3e6cba f54546',(at,pair)=>{
  ears(pair);muzzle(pair);
  pair(6,9,'.++','...','.##.','#..#');
  at(10,13,'####','.##','#pp#','#kk#');
});
mascot('toon-3','c1814c 875039 f6a03a fce26c',(at,pair)=>{
  pads(pair);eyes(pair);
  pair(6,9,'##');
  at(8,13,'.eeeeee','ee####ee','eee##eee','.ee##ee','..e..e');
  at(17,14,'yyyyy','ooooo','yoyyy','oooyo','ooooo');
});
mascot('toon-4','ffe959 ffa836 3e879f fe5043',at=>{
  at(9,2,'.y.y','.yy','yy');
  at(2,9,'####################','..#b+nnn#..#b+nnn#','..#cnn###..#cnn###','...#####....#####');
  at(8,13,'..oooo','oooooooo','.SSSSSS');
});
mascot('toon-5','fffdfa ffc9db 9763e0 f5a9d1',(at,pair)=>{
  pair(5,1,'++','+p+','+p+','+p+','+p+','+++');
  pair(6,8,'#','+##');eyes(pair);cheeks(pair);
  at(10,14,'#pp#','.##','.#');
});
mascot('toon-6','fff8e6 d0d0f0 303446 71dd6e',(at,pair)=>{
  pair(3,3,'.###','#####','#####','.###');
  pair(5,8,'..###','.####','##+##','#####','####','n##');
  at(15,9,'++','#++','++');
  muzzle(pair);
  at(10,13,'####','.##','##.##');
  at(14,14,'......g','.....gg','g..ggg','.ggg','..g','...g');
});
mascot('toon-7','91e84d 45ae52 197d7e ffd16b',(at,pair)=>{
  pair(4,3,'..AAA','.AAHAA','A+++++','A++###','A++#+#','A++###','.A++++','..AAA');
  cheeks(pair);
  pair(3,12,'...++++++','.++++++++','+++++++++','.++++++++','..+++++++');
  at(8,13,'########','#kppppk#','.##kkkkpp','.......kppp','........kkk');
});
mascot('toon-8','ffbcd5 f77daa 4b96ce f76996',(at,pair)=>{
  pair(1,6,'kk','kpk','.kk','..k','kkk','kpk','.kk','kkk','kp','k');
  eyes(pair);cheeks(pair);smile(at);at(9,7,'..p','p...p');
});
mascot('toon-9','ffabb9 ef738c 9b65cb fdbe44',(at,pair)=>{
  ears(pair);eyes(pair);cheeks(pair);
  at(7,1,'y...yy...y','oy.yyyy.yo','oyyyyyyyyo','.yyykkyyy','.oyyyyyyo');
  at(8,13,'.kkkkkk','kp#pp#pk','kp#pp#pk','.kkkkkk');
});
mascot('toon-10','394b69 24344b 316c8f fb5549',(at,pair)=>{
  pair(4,8,'..+++++','.+++++++','++++++++','++++++++','++++++++',
    '++++++++','++++++++','.+++++++','..++++++');
  pair(2,9,'rr','rrr','rpr','rpr','rrr');
  squint(pair);cheeks(pair);at(10,13,'.oo','oyyo','.oo');
});
mascot('toon-11','62b7fa 3975cc 29569d 83eaff',(at,pair)=>{
  at(9,1,'......AAA','....AAA','..AAAAA','AAAAAAA');
  eyes(pair);pair(5,8,'##','..##');
  pair(3,12,'...++++++','.++++++++','+++++++++','.++++++++','..+++++++');
  at(6,13,'##........##','#++######++#','.+#++##++#+','..##++++##','....####');
});
mascot('toon-12','d68d53 925138 367768 fda22f',(at,pair)=>{
  pads(pair);pair(5,10,'....','####');
  at(7,12,'...SSSS','.SSSSSSSS','.SSS#SS#S','.SSSS#SSS','..SS###SS','...SSSSS');
  at(8,1,'....ggg','..ooog','.oyyooo','.oooooo','..oooo');
});

mascot('meme-1','ffdb32 f29a22 9650c7 fe7585',(at,pair)=>{
  squint(pair);grin(at);
  pair(1,11,'..b','.bb','b+b','cbb','.c');
});
mascot('meme-2','fce8ff e0abf5 677fd3 65ebff',(at,pair)=>{
  pair(4,8,'..##','##','#####','cbb+b','cbb+b','cbb+b','cbb+b','cbb+b',
    'cbb+b','cbb+b','+b+b+','+++++');
  at(10,13,'.##','####','#pp#');
});
mascot('meme-3','fff6ea bccce0 787f96 fd4443',(at,pair)=>{
  pair(3,7,'.SSSSSSSS','SSSSSSSSS','##SSSSSSS','..####SSS','.#++##','..####');
  at(9,14,'#####','.#rrrkr','..#krprrr','......krprrr','.......kkrr','........krrr');
});
mascot('meme-4','fff9df b5cfe1 398987 ffc240',(at,pair)=>{
  pair(5,7,'.####','#++++#','#++++#','#++++#','.####');
  at(7,9,'#.........#');
  at(4,12,'..ooooooo','oyyyyyyyy','..oooooo.','.......#..#','........##');
});
mascot('meme-5','ff6637 d63b4c a5334b ffd347',(at,pair)=>{
  at(7,1,'....A....A','...AAA..AA','..AHAASAAA','.AHAHAASAA');
  pair(2,6,'.A','.AH','.AAyy...yy','AAAyyy.yyy','A#yyyyyyyy',
    'Ayy####yyy','Ayyy++#yyy','Ayyyy#yyyy','Ayyyyyyyyy','.Ayyyyyyyy','..Ayyyyyyy');
  at(9,14,'..##','.####','#....#');
});
mascot('meme-6','fffaf1 bbaae5 455b7b ff6981',(at,pair)=>{
  pair(5,9,'.####','#p##p#','##pp##','##pp##','#p##p#','.####');
  at(11,14,'##');
  at(8,15,'########','+#++#++#','+#++#++#');
});
mascot('meme-7','ad6ded 6b419f 533484 ffc85f',(at,pair)=>{
  ears(pair);grin(at);
  pair(5,9,'##','#y##','.yyy#','..##');
});
mascot('meme-8','91b3c7 5b7492 334868 81bfcc',(at,pair)=>{
  at(4,4,'HHHHHHHHAAAAASS','HAAAAAAASAAAAASS','HHHAAAASAAAAAASS','HAAAAAAASAAAAASS','AAAAAAASAAAAAASS');
  pair(3,9,'#######','###H###','#######');
  at(10,10,'.HH','.HH','.HH','HHH','SSSS');
  at(6,15,'##########','.SSSSSSS');
  pair(4,16,'SAASS','SSAAS');
});
mascot('meme-9','fff9ba f9c742 e96969 ffd750',(at,pair)=>{
  grin(at);
  pair(4,7,'...y','..oyy','oyy+yyy','.oyyyo','..yyy','.yo.oy');
  at(18,3,'.+','+++','.+');
});
mascot('meme-10','92dafe 5485dc 3451b7 e3f4ff',(at,pair)=>{
  pair(5,8,'..##','.+##+','.++##+','.++##+','..+++');
  at(7,14,'..#..#..#','##.##.##');
  drop(at,18,5);drop(at,2,12);
});
mascot('meme-11','fff7ef fca4bc dc4f7f feaad9',(at,pair)=>{
  pair(4,8,'.rr.rr','r+rrrrr','rrrrrrr','.rrrrr','..rrr','...r');
  cheeks(pair);
  at(9,14,'######','#++++#','.#pp#','..kk');
});
mascot('meme-12','ffe87e f5a633 7067d1 99dcfa',(at,pair)=>{
  pair(4,10,'#...#','.###');
  at(10,13,'####','.bb','.bb','.+b','.cc');
  at(16,4,'++++','..+','.+','++++');
  pair(1,15,'.AA','AAAA','SSAAA','.SSSS');
});
