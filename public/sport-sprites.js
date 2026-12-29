// 24 × 24 running sprites. Each costume picks a jersey, face, headpiece,
// expression and prop. The oversized heads remain readable on the small board.
const kits = [
  // 第一代
  'jade peach spikes goggles potion', 'purple green witch grin broom',
  'red yellow banana gasp', 'red orange blimp smile propeller',
  'blue brown horse muzzle tail', 'pink cocoa puffs wink pompoms',
  'red peach cap shades whistle', 'teal orange cat whiskers tail',
  'green peach brim grin dice', 'red cocoa feather angry sword',
  'blue cream egg gasp', 'orange teal sandal grin',
  'blue peach spikes glasses gem', 'green green goo grin slime',
  'red white bunny smug', 'purple peach cap shout horn',
  'blue peach curl pacifier bottle', 'purple cocoa turban spiral watch',
  'jade green bug gasp tail', 'orange yellow chick beak',
  'blue green frog croak', 'orange peach band wink longlegs',
  'pink cream bow tears heart', 'purple peach tophat moustache wand',
  'blue pink brain glasses', 'red red horns chomp',
  'teal cocoa party shades confetti', 'blue peach spikes goggles rocket',
  'red cocoa curls hearts rose', 'orange purple horns grin paws',
  'orange peach laurel grimace boulder', 'blue cocoa captain beard anchor',
  'teal yellow ruler angry', 'blue teal fish lips fin',
  'orange yellow bulb wink rays', 'purple peach curls smile twin',
  // 第二代
  'purple slate wolf fangs tail', 'orange cream dog tongue',
  'green yellow leopard shades tail', 'red peach curls monocle',
  'pink cocoa crown lips mic', 'slate peach fedora mask',
  'jade brown snooze sloth', 'red cocoa helmet angry hog',
  'pink teal frog smirk crown', 'red cream roof grin doors',
  'blue peach laurel wink wings', 'purple cocoa crown smug',
  'pink purple octopus gasp tentacles', 'red peach helmet angry wrench',
  'orange brown miner snout claws', 'purple teal wizard grin rainbow',
  'red white die gasp', 'jade green bolts stitch',
  'red purple winghat angry sword', 'teal peach curls shades money',
  'purple slate glitch void glitch', 'green cocoa racer visor',
  'purple brown monkey grimace headphones', 'blue white penguin beak',
  'teal peach cap grin rewind', 'pink cocoa spikes star confetti',
  'purple cream bow hearts heart', 'red peach racer visor fire',
  'blue teal cloud tears rain', 'green cocoa curls moustache tie',
  'teal yellow banana shades speed', 'red peach puffs lips rose',
  'blue slate raccoon bandit tail', 'orange orange cat fox fluff',
  'blue green snake tongue water', 'purple peach band mask twin',
  // DIY
  'purple green goblin grimace', 'red white paper wink wings',
  'slate cream domino smile', 'red slate volcano angry fire',
  'teal cocoa spikes grin headphones', 'red peach bald beard cane',
  'blue cream wizard wink wand', 'slate peach night sleep',
  'pink teal spring gasp', 'red pink pig snout coin',
  'blue peach magnet mask', 'green peach curl wink question',
  'red cocoa brim shades dice', 'jade cream horse muzzle flag'
];

const colors = {
  peach:['#ffcd94','#e38a67'], cocoa:['#bc734f','#85444d'],
  cream:['#fff0c5','#e2ad70'], white:['#fffdf6','#afc0e4'],
  brown:['#be8051','#79434a'], slate:['#67719a','#363355'],
  red:['#ff4d54','#be264b'], orange:['#ff9543','#d94525'],
  yellow:['#ffe33e','#ed8c21'], green:['#a6e645','#41a13b'],
  jade:['#39ca86','#007d72'], teal:['#56ebdd','#088ca7'],
  blue:['#46baff','#2054cc'], purple:['#ac76ff','#6635b6'],
  pink:['#ff84b7','#e33776']
};
const ink = {
  '#':'#201934', w:'#fffdf4', k:'#453357', s:'#8296bf', l:'#cedcf7',
  r:'#ff404b', p:'#ff759a', o:'#ff8a30', y:'#ffe438', a:'#94ed56',
  g:'#0c9c72', t:'#3deee0', b:'#3188ed', v:'#a067ff', h:'#8b4436'
};

const caps = {
  cap:'..CCCCCCCC../.CDCCCCCCCC./DCCCCCCCCCCC/DDCCCCCCCCCCCCCC/####........####',
  spikes:'.......w....w./..w...ww..www./..ww.wwwwwwww./w.wwwwwwwwwl../wwwwwwwwwwwwlw/.llwlwlwllwlwl/..ll.l..l...l',
  curls:'...hh...hhh.../.hhhohhhhhohh./hohhhhhohhhhhh/hhhhhhhohhhhhh/khhkhhhkkhkhhk/.kk.k....k.kk',
  frog:'..FFFF....FFFF../.FwwwwF..FwwwwF./.Fw##wFFFFw##wF./.Fw##wFFFFw##wF./.SwwwwFFFFwwwwS./..FFFFFFFFFFFF',
  banana:'.........##/........oo#/.......yyyo/.......wyyyo/......wwyyyo/.....wyyyyyo/....wyyyyyyo',
  witch:'.....kkkkk../.......kvvk./......kvvvvk/.....kvvyvvk/....krrrrrrrk/.kkkkkkkkkkkkkk/kkkkkkkkkkkkkkkk',
  blimp:'....rrrrrrrrrr..../..rryywwyryyyrrr../.rooyyyyyryyyroor./ooooroooorooorooor/rroorooooroooroorr/..rrrrrrrrrrrrrr../....khhhkkkkhhk',
  horse:'..h.......h.../..hh.kk..hh.../..pohkkkhoh.../..hooohoohh.../.FFhhhhFFFFF../.FFFFhhFFFFF../.FFFFFhFFFFF',
  puffs:'..yyy........yyy../.yywoy..yy..yowyy./.yyyyppyyyyppyyyy./.ooopyyyyyooypooo./...yyyyyyyyoooo.../...oyyyyoyyoyyoo.../...ooooy...o..oo',
  cat:'..o..........o../..oo........oo../..opo......opo../..oppFFFFFFppo../..FFFFFFFFFFFF../..FSoFFFFoFSFF../..FSoFFFFoFSFF',
  brim:'...kkkkkkkk.../..kkhhhhhkkk../..kkhkkkkkkk../..kkkkkkkkkk../..CCCCCCCCCC../kkkkkkkkkkkkkk/..hh........hh',
  feather:'..............rr.../.....CCCC...rrwy.../....CwwCCCrrwyr..../...CCwwCCrryr....../..CCCCCrryrCC....../CCCCCCCCCCCCCCC..../.###DDDDDDDD##',
  egg:'.....wwww...../....wwwwww..../...wwFFFFww.../..wwFFFFFFww../.wwFFFFFFFFFw./.wFFFFFFFFFFw./.wFFFFFFFFFFw',
  sandal:'....oooooo..../..oowwwwwwoo../.owwFFFFFFwwo./.oFFFFooFFFFo./oFFFFooooFFFFo/oFFoooFFoooFFo/ooo##FFFF##ooo',
  goo:'......aa....../.....awaa...../..aa.aaaa.aa../.awaaaaaaawaa./.awaaaaaaaaaa./awaaaaaaaaaaaa/aaFFFFFaFFFFFa',
  bunny:'..ww......ww../..wpw....wpw../..wpw....wpw../..wpw....wpw../..www....www../.rrrrrrrrrrrr./.rwwrrrrrrwwr',
  curl:'......hhhhh.../.....hh...hh../.....hh..hh.../......hh....../.FFFFFhhFFFFF.',
  turban:'....CCCCCC..../..CCCwwCCCCC../.CCwwCCwwCCCC./CCwCCyyyywCCCD/CCCCCyrryCwCCD/DCCCCyyyyCCCDD/.DDDDDDDDDDD.',
  bug:'..yy......yy../..yy......yy../...#......#.../...#......#.../..FFFFFFFFFF../.FaFFFFFFaFFF.',
  chick:'.....oo......./.....oyyo.yy../......oyyyyo../..FFFFFFFFFF../.FFwFFFFFFFFF.',
  band:'...hhhhhhhhh../..hhhohhhhh.../.hhhohhhhhhhh./CCCCCCCCCCCCCC/CCCCwwwwCCCCCC/hh..........hh',
  bow:'.....pp..pp.../.....prpprp.../...vvprrrrpvv../..vvvppyyppvvv./.vvvvpp..ppvvv./.vvpv......vvv./.vv.........vv',
  tophat:'..kkkkkkkkkk../..klkkkkkkkk../..klkkkkkkkk../..kkkkkkkkkk../..rrrrryyrrr../..rrrrryyrrr../##############',
  brain:'...ppp..ppp.../..pwwprrpwwp../.pppprprppppp./pwrpprprpprpwp/pprprrprrprppp/rprrrrrrrrrrpr/.pp.FFFFFFFpp.',
  horns:'..yy......yy../.yy........yy./.yo........oy./.yooFFFFFFooy./..oFFFFFFFFo../.FFFFFFFFFFFF.',
  party:'.......yy...../......pyyp..../......ppyy..../.....tppppt.../.....tttppy.../..kkkkkkkkkk../.kkkkkkkkkkkk./kkkkkkkkkkkkkk',
  laurel:'..a........a../.agahhhhhhaha./.gaahhhhohaag./.hgaahhhhaagh./.hhgaahhaaghh./.hhhgaaaaghhh./.hh...gg...hh',
  captain:'...wwwwwwww.../.wwwwwwwwwwww./wwwwwkyykywwww/.wwwwkyykywww./.llllllllllll./.kkkkkkkkkkkk./.###########',
  ruler:'yyyyyyyyyyyyyy/yyoyyyyyyoyyyy/yyoyyoyoyoyoyy/yyooyoyoyoyoyo/##############',
  fish:'......tt..../.....ttt..../....ttbt..../...ttbbtt.../..FFFFFFFF../.FFFFFFFbbF.',
  bulb:'.....yyyy...../...yyyyyyyy.../..yywwyyyyyy../.yywwyyyyyyyy./.yywyyyyyyyyy./yyyyyyyyyyyyyy',
  wolf:'..k..........k../..ks........sk../..kps......spk../..kppFFFFFFppk../..ssskkkksssss../..ssskllksssss../..sskllllkssss',
  dog:'...hhh........hhh.../..hhoohFFFFFFhoohh../.hhooohFFFFFFhooohh./.hhooohFFFFhFhooohh./.hhooohFFFFhhhooohh./.hhhhohFFFFhhhohhhh./..hhhh........hhhh',
  leopard:'..ooo......ooo../.ohhho....ohhho./.ohFhFFFFFFhFho./..FFFhFFhFFFFF../..FhhFFFFFFhhF../..FFhFFFFFFhFF',
  crown:'...y....y....y.../...yy..yyy..yy.../...yoyyryryyoy.../...yyyyyyyyyyy.../...yytyrrrytyy.../...ooooooooooo.../..kkhhhhhhhhhkk..',
  fedora:'...kkkkkkkk.../..kkskkkkkkk../..kkkkkkkkkk../..rrrrrrrrrr../kkkkkkkkkkkkkk/##############',
  snooze:'....hhhhhh..../..hhhhhhhhhh../.hhhFFFFFFFFhh/hhFFFFFFFFFFhh/.hFFFFFFFFFFh',
  helmet:'.....ssls...../...ssslssss.../..sllslsssss../.sllsslssssss./.ssssslysssss./sssssslyssssss/##sssslyssss##',
  roof:'......rr....../....rrwwrr..../..rrwwwbwwrr../.rrwwwbbwwwrr./rrwwwwbbwwwwrr/rhhhhhhhhhhhhr/.FyFyFyFyFyFy',
  octopus:'....pppppp..../..ppwwpppppp../.ppwwpppppppp./pppppppppppppp/pvpvppppvpvpvp',
  miner:'....oooooo..../..oyyyyyyyyo../.oyyykwwkyyyo./.oyykwwwwkyyo./oyyykwwwlkyyyo/oooookllkooooo/hhhhhhhhhhhhhh',
  wizard:'........CC..../.......CwCC.../.......CCCyC../......CCyyCC../.....CyCCCCCC./....CCCyyCCCC./CCCCCCCCCCCCCC',
  die:'.FFFFFFFFFFFF./F##FFFFFFFF##F/F##FFFFFFFF##F/FFFFFFFFFFFFFF/FFFFFF##FFFFFF/FFFFFF##FFFFFF/FFFFFFFFFFFFFF',
  bolts:'..kkkkkkkkkk../.kkkkkkkkkkkk./.#k#k##kk#k#k./...#..#..#..../sskspspspspsks',
  winghat:'ww............ww/llww........wwll/.llww.yyyy.wwll./.wwlllyyyyllww../...wllryyrllw.../...hhhyyyyhhh.../...kkhhyyhhkk...',
  glitch:'..t.......r.../..ttr....rr.../....kk..kk..../..vkkkkkkkkkt./.rkkktkkkkkkkv/.kkkkkrtkkkkk./tkkkkkkkkkkkkr',
  racer:'...CCCCCCCC.../..CCwwCyyCCC../.CCwwCCyyCCCC./.CCwCCCyyCCCC./CCCCCCCyyCCCCC/CCCCCCCyyCCCCC/D############D',
  monkey:'..hhhhhhhhhh../.hhhhohhhhhhh./hhhhhhhhhhhhhh/hhhFFFFhhFFFhh/hhFFFFFFFFFFhh',
  penguin:'....kkkkkk..../..kkkkkkkkkk../.kkkwwkkwwkkk./kkkwwwwwwwwkkk/kkwwwwwwwwwwkk',
  cloud:'.....sssss..../..ssllssssss../.slllssssslls./llllllllllllll/.ssssssssssss.',
  raccoon:'..kk........kk../.kskk......kksk./.ksskksssskkssk./..ssssssssssss../..sssslssslsss../..sssllsllssss',
  snake:'..aa........aa../.awwFFFFFFFFwwa./.awFFFFFFFFFFwa./.FFFFFFaagFFFFF./..FFFFaaagFFFF..',
  goblin:'.....hhh..h.../....hhhhhh..../...hhhohhhhh../.FFhhhhhFhhFF./FFFFFFFFFFFFFF',
  paper:'.......ww...../......wwwll.../.....wwwwwwll./....wwwlllllll/...wlllwwwwwwl/..wlllwwwwllll/.llllwwwwlllll',
  domino:'..kkkkkkkkkk../..kwwkkkkwwk../..kwwkkkkwwk../..kkkkkkkkkk../..kwwkkkkwwk../..kwwkkkkwwk../..llllllllll..',
  volcano:'......yry...../..y..ryyry..y./..orroyyrooro./.....roory..../....kyrrok..../...ksyrrrok.../..kssroosrok..',
  bald:'...FFFFFFFF.../.llFFFFFFFFll./sllFFFFFFFFlls/llFFFFFFFFFFll',
  night:'...CCCCCCCC.../..CCwwCCCwwC../.CCCCwwCCCwwC./CCCCCCwwCCCCC./C.wwwwwwwwwww./wwwwwwwwwwwwww/ww..........ww',
  spring:'....kkkkkk..../...kttttttk.../.....kkk....../...kttttttk.../.....kkk....../...kttttttk.../.FFFFFFFFFFFF.',
  pig:'..rrr......rrr../..rprrFFFFrrpr../..rpFppppppFpr../..FFFF####FFFF../..FFFFFFFFFFFF',
  magnet:'..ll......ll../..ll......ll../..rr......bb../..rr......bb../..rr......bb../..rrroooobbb../...rrrrbbbb...'
};
const faces = {
  smile:'........../.##....##./.##....##./.##....##./p........p/...#ww#.../....##',
  wink:'........../.##....##./.##...#.../.##....##./p........p/...####.../....##',
  grin:'........../.##....##./.##....##./........../.########./p.#wwww#.p/...####',
  angry:'##......##/ww#....#ww/w##w..w##w/w##w..w##w/........../...####.../..#....#',
  gasp:'..#....#../.##....##./.##....##./....##..../p..####..p/...####.../....pp',
  shades:'##########/##w####w##/##w####w##/.###..###./........../....###.../....##',
  goggles:'####..####/#wt####wt#/#tt#..#tt#/####..####/....#...../...#ww#.../....##',
  muzzle:'.##....##./.##....##./...wwww.../..hhhhhh../..h#hh#h../..hhhhhh../...####...',
  whiskers:'.##....##./.##....##./.##....##./...wppw.../##ww##ww##/...#ww#.../##......##',
  glasses:'####..####/#ww####ww#/#w##..#w##/####..####/........../...####.../.....#',
  smug:'........../..#....#../###....###/........../.......#../....###.../..........',
  croak:'........../...#..#.../........../#........#/.########./..wppppw../...wwww...',
  smirk:'........../...#..#.../........../pp......pp/......##../..####..../...wwww...',
  shout:'.##....##./...#..#.../..#....#../...####.../..#wwww#../..######../...#pp#...',
  pacifier:'..#....#../.##....##./.##.pp.##./p.ppttpp.p/pppt##tppp/..pt##tp../...pttp...',
  spiral:'####..####/#ww####ww#/#kww..#kww/####..####/........../...#.#.#../....#.#...',
  beak:'........../.##....##./.##....##./...oooo.../..oyyyyo../...oooo.../..........',
  tears:'#........#/.##....##./.##....##./.tt....tt./.tt.##.tt./.tb#..#bt./.t......t.',
  moustache:'........../.##....##./.##....##./....oo..../..######../.###..###./##......##',
  chomp:'##......##/..#....#../.########./##wwwwww##/#w######w#/#ww#pp#ww#/.##pppp##./..######',
  hearts:'r.r....r.r/rrr....rrr/.r......r./........../p........p/...#ww#.../....##',
  grimace:'.##....##./...#..#.../.##....##./........../.########./.#w#ww#w#./..######..',
  beard:'.##....##./.##....##./l........l/wwwwhhwwww/wwwwwwwwww/.www##www./..wwwwww../...llll...',
  lips:'..#..#..#./.##....##./.##....##./........../p..prrp..p/..rrrrrr../...rppr...',
  fangs:'##......##/..y....y../.##....##./....##..../.########./..w####w../..w.rr.w..',
  tongue:'........../.##....##./.##....##./...w##w.../..ww##ww../...#pp#.../....pr..../....pr',
  monocle:'......####/.##..#wwww/.##..#w##w/.....#wwww/......####/..###...#./.........#',
  mask:'##########/#ww####ww#/##ww##ww##/##########/kkkkkkkkkk/kkkkksskkk/.kkkkkkkk.',
  sloth:'hhhh..hhhh/h##h..h##h/.hhFkkFhh./....##..../..#....#../...####...',
  snout:'........../.##....##./.##....##./...rrrr.../..pppppp../..p#pp#p../..pppppp../...rrrr...',
  void:'kkkkkkkkkk/tttkkkrrrk/kt#kkkr#rk/tttkkkrrrk/kkkkkkkkkk/..rttttrrr/kkkktkkkkk',
  visor:'tttttttttt/bbwwbbwwbb/bwwbbwwbbb/bwbbwbbbbb/##########/..DDD##DD./...DDDD...',
  stitch:'#..#...##./.##....##./#..#....../...#..#.../..######../...#..#...',
  star:'.y......y./yyy....yyy/.y......y./........../p..####..p/...#ww#.../....##',
  bandit:'kkk....kkk/kwwk..kwwk/kw#k..kw#k/.kkwwwwkk./...w##w.../...wwww.../....##',
  fox:'.##....##./.##....##./ww......ww/wwww##wwww/.www##www./..ww##ww../...wwww...',
  sleep:'........../........../###....###/........../.......tt./...###twtt/.......tt.'
};

const pair = (x,y,pattern) => [[x,y,pattern],[x,y,pattern,true]];
const props = {
  potion:[[18,6,'..a./...g./.www./..wl./..wl./.watl/watta/waatg/.ggg.']],
  broom:[[1,6,'...h/...h/...h/...h/...h/...h/...h/...h/...h/..rrr/.oyyy/oyoyo/yoyoo']],
  propeller:[[1,6,'.s./.l./.l./.h#/yy#/.h#/.l./.l./.s.'],[7,15,'hyhyyhyhh/hkhkkhkhh/hyhhhhyhh/hhhhhhhhh']],
  tail:[[1,8,'.SS./.FF./.F../.FF./..FF/..SS']],
  pompoms:pair(1,11,'..r.r./.ryyro/rrywyy/ywyror/ryryyr/.oryr.'),
  whistle:[[9,14,'w...w/.w.w./..y../.yyy#/.oy#']],
  dice:[[17,7,'.wwww./w#ww#w/wwwwww/wwwwww/w#ww#w/.llll.']],
  sword:[[18,3,'...ww/...lw/...lw/...lw/...lw/...lw/...lw/...lw/...ss/.yyyy/...h./...h.']],
  gem:[[17,8,'..tt../.twwt./twwwtv/ttttvv/.ttvv./..vv..']],
  slime:pair(2,10,'a/aa/a/aa/a'),
  horn:[[17,10,'....rr/...rrw/.wwrrw/llwrrw/.wwrrw/...rrw/....rr']],
  bottle:[[18,7,'..o../.ooo./.ttt./.www./wwwww/wllww/wwwww/wllww/.lll.']],
  watch:[[18,8,'..y../..y../..y../.yyy./ywwwy/yw#wy/yww#y/.yyy.']],
  longlegs:[[3,14,'...#DD##..##DD#.../...FFS.....#FFS.../...FFS......FFS.../..FFS.......SFF.../..FFS........SFF../..www........www../.CCCw........wCCCC/.CCCC........CCCCC/.wwww........wwwww']],
  heart:[[16,13,'.rr.rr./rprrrpr/rpprrrr/.rrrrr./..rrr../...r...']],
  wand:[[18,4,'..y../.yyy./yywyy/.yyy./..y../..w../..#../..#../..#../..#../..w..']],
  confetti:[[1,3,'o.../.o../..../..t./..../.r../r...'],[19,3,'..a./..../p.../.p../..../...y/..y.']],
  rocket:[[1,6,'..r./.rrr/wwwww/wwbww/wbtbw/wwbww/wwwww/rlslr/rsssr/.oyo./.ryr./..y.']],
  rose:[[17,6,'.rrrp./rprprr/rrprrr/.rrro./...g../...ga./..agg./..gg../...g../...g..']],
  paws:pair(1,12,'.F.F.F/FpFpFp/FFFFFF/FppppF/.FppF./..SS..'),
  boulder:[[1,7,'..sss./.slssl/sllssk/ssskkk/.skkk./..kkk.']],
  anchor:[[9,14,'..y../.y#y./..y../yyyyy/..y../y.y.y/.yyy.']],
  fin:[[1,8,'tt../tbt./.bbt/..bb/.bbt/tbt./tt..']],
  rays:pair(1,3,'.yy./..yy/..../..../yyy./..../..yy/.yy.'),
  twin:[[1,8,'.hhhh./hhohhh/hFFFhF/F#FF#F/FFFFFF/.S##S./#CCCC#/.DDDD./.#..#.']],
  mic:[[17,8,'.sss./slsls/lslss/skssk/.kkk./..##./..##./..##./..##.']],
  hog:[[5,14,'hh.....hh/hphhhhhph/.hwhhhwh./.hhppphh./.wprprpw./.wprprpw./..hrrrh..']],
  crown:[[8,1,'y...y...y/yy.yyy.yy/yyyyyyyyy/yyrtytryy/ooooooooo']],
  doors:[[7,14,'ykykykykyk/kkkkkkkkkk/ykyhllhyky/kkkhllhkkk/lllhllhlll']],
  wings:pair(1,7,'w..../ww.../lww../wlww./llwww/wllww/lwwlw/.llww/..lll'),
  tentacles:pair(1,11,'p..../p...p/p..pp/ppppp/.pvpv/..p.p/..p.p/p.ppp/pp..v'),
  wrench:[[18,5,'ss.ss/sl.ls/ss.ss/.sss./..s../..s../..s../..s../..s../..s..']],
  claws:pair(1,13,'w.w.w/w.w.w/wwwww/lllll'),
  rainbow:[[1,8,'....r/...ro/..roy/.roya/royat/oyatb/yatbv/atbv./tbv../bv...']],
  money:[[17,8,'.y.y./..y../.ggg./gayaa/agyaa/ayaya/aayaa/.ggg.']],
  glitch:[[1,6,'...tt/rr.../...rr/..t../..../t..tt/...r.'],[18,9,'....r/ttr../...tt/..r../kk.../..tt./....r']],
  headphones:pair(3,4,'..##./.##../.#.../##.../#CC#./#CD#./#CD#./#DD#./.##..'),
  rewind:[[7,14,'...w...w/..ww..ww/.wwwwwww/..ww..ww/...w...w']],
  fire:[[1,6,'...o/..or/..oy/oryr/oyyo/oyro/ryoy/.roo']],
  rain:pair(1,6,'..b/.../.t./.../.../..b/b../.../..t/..b'),
  tie:[[10,14,'wrrw/.rr./.rr./.rr./rrrr/.rr.']],
  speed:[[1,7,'yyy../....w/wwwww/...../..yy./...ww']],
  fluff:[[1,7,'ww.../www../wwo../ooo../oooo./.ooo./.oooo/..ooo/..hhh']],
  water:[[18,8,'...b./...tt/.tt../t...b/t.tt./tbb..']],
  cane:[[18,12,'.hhh./hyyhh/...hh/...hh/...hh/...hh/...hh/...hh/...hh/...kk']],
  coin:[[10,1,'.yy./ywwy/ywyy/ywyy/.oo.']],
  question:[[18,3,'.yyyy/yw..y/...yy/..yy./..y../...../..y..']],
  flag:[[1,5,'wwkkw/wkkww/kkwwk/kwwkk/wwkkw/h..../h..../h..../h..../h..../h..../h....']]
};
const cache = new Map();

function paint(id) {
  const [kit, skin, hat, face, prop] = kits[id-1].split(' ');
  const [C,D] = colors[kit], [F,S] = colors[skin];
  const palette = {...ink,C,D,F,S};
  const pixels = Array.from({length:24}, () => Array(24).fill(''));
  function draw(x,y,pattern,mirror=false) {
    pattern.split('/').forEach((line,dy) => {
      for (let i=0;i<line.length;i++) {
        const color = line[i], px = mirror ? 23-x-i : x+i;
        if (color !== '.' && px > 0 && px < 23 && y+dy > 0 && y+dy < 23) {
          pixels[y+dy][px] = palette[color];
        }
      }
    });
  }
  // Running shoes, sleeveless kit, trailing arm and raised fist.
  const lift = prop === 'longlegs' ? 3 : 0;
  if (!lift) draw(3,17,'...#####..#####/...#DD##..#DD##/..##DD#....##ww##/.Cwww#......#CCCCC/.CCCC#......#wwwww/wwww#');
  draw(7,13-lift,'#CCCCCCCC#/#CCwwwCCC#/#DCwCwCCC#/#DCwwwCCC#/#DCCCCCCD#/.#DDDDDD#');
  draw(1,14-lift,'.FF#CCC/FFF#CCC/SSS#DD./.##');
  draw(16,12-lift,'....FF/...#FFF/CC#FSS/CC#SS./DD##');
  draw(5,4-lift,'...FFFFFFFF.../.FFFFFFFFFFFF./.FFFFFFFFFFFF./FFFFFFFFFFFFFF/FFFFFFFFFFFFFS/FFFFFFFFFFFFFS/FFFFFFFFFFFFFS/FFFFFFFFFFFFFS/SFFFFFFFFFFFSS/.SSFFFFFFFFSS./..SSSSSSSSSS..');
  const cap = lift ? '.hhhohhhhhhhh./CCCCCCCCCCCCCC/CCCCwwwwCCCCCC/hh..........hh' : caps[hat];
  const rows = cap.split('/');
  draw(Math.floor((24-Math.max(...rows.map(line=>line.length)))/2),8-rows.length-lift,cap);
  if (['cocoa','brown','slate','purple'].includes(skin) && ['smile','grin','gasp','wink','lips'].includes(face)) {
    draw(8,9,'wwww..wwww/wwww..wwww/wwww..wwww');
  }
  draw(8,8-lift,faces[face]);
  if (prop) for (const [x,y,pattern,mirror] of props[prop]) draw(x,y,pattern,mirror);

  // Resolve occlusion first, then coalesce adjacent pixels of each colour
  // into solid runs. One path per colour, no font or external image needed.
  const paths = new Map();
  let previous = new Map();
  for (let y=0;y<24;y++) {
    const row = pixels[y];
    const current = new Map();
    const colorAt = x => row[x] || (row[x-1] || row[x+1] || pixels[y-1]?.[x] || pixels[y+1]?.[x] ? ink['#'] : '');
    for (let x=0;x<24;) {
      const color = colorAt(x);
      let end = x+1;
      while (end < 24 && colorAt(end) === color) end++;
      if (color) {
        let run = previous.get(x);
        if (run && run.color === color && run.end === end) {
          run.height++;
        } else {
          run = {color,x,y,end,height:1};
          if (!paths.has(color)) paths.set(color,[]);
          paths.get(color).push(run);
        }
        current.set(x,run);
      }
      x = end;
    }
    previous = current;
  }
  const rect = ({x,y,end,height}) => 'M'+x+' '+y+'h'+(end-x)+'v'+height+'H'+x+'Z';
  const body = [...paths].map(([fill,runs])=>'<path fill="'+fill+'" d="'+runs.map(rect).join('')+'"/>').join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" class="sport-sprite" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" shape-rendering="crispEdges">'+body+'</svg>';
}

export function sprite(id) {
  id = Number(id);
  if (!Number.isInteger(id) || !kits[id-1]) return '';
  if (!cache.has(id)) cache.set(id,paint(id));
  return cache.get(id);
}
