// Portrait coordinates share a 100-unit square. All paint is local so the
// same portrait can appear several times on a single board, without SVG IDs.
const ink='#271d36', white='#fffdf1', pink='#ff6883', lemon='#ffe664', sky='#51daff';
const path=(d,color='none',w=4,stroke=ink)=>
  `<path d="${d}" fill="${color}" stroke="${w?stroke:'none'}" stroke-width="${w}"/>`;
const paint=(d,color=ink)=>path(d,color,0);
const line=(d,w=4,color=ink)=>path(d,'none',w,color);
const dot=(x,y,r,color=ink,ry=r,w=0)=>
  `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}" fill="${color}" stroke="${w?ink:'none'}" stroke-width="${w}"/>`;
const pair=art=>art+'<g transform="translate(100 0) scale(-1 1)">'+art+'</g>';
const blush=(y=63,x=23)=>pair(dot(x,y,8,'#ff9184',4.5));
const eye=(x,y,r=6)=>dot(x,y,r,ink,r*1.24)+dot(x-1.5,y-2,r*.33,white);
const eyes=(x=31,y=52,r=6)=>pair(eye(x,y,r));
const twinkle=(x,y,r,color=white)=>paint(`M${x} ${y-r}l${r*.32} ${r*.68} ${r*.68} ${r*.32} -${r*.68} ${r*.32} -${r*.32} ${r*.68} -${r*.32} -${r*.68} -${r*.68} -${r*.32} ${r*.68} -${r*.32}Z`,color);
const nose=paint('M42 59Q42 55 50 55T58 59Q50 72 42 59');
const chin=line('M50 62Q45 72 38 65M50 62Q55 72 62 65',3.5);
const head=(color,top=13)=>path(`M7 60Q7 ${top} 50 ${top}T93 60Q93 94 50 94T7 60Z`,color);
const face=(color,shadow)=>head(color)+paint('M10 66Q24 87 56 85Q80 84 90 66Q85 92 50 92Q15 92 10 66',shadow);
const star='M29 29L34 40L46 41L37 50L40 62L29 56L18 62L21 50L12 41L24 40Z';
const grin=path('M28 61Q50 66 72 61Q69 85 50 85T28 61Z',ink)+
  paint('M34 75Q50 66 66 75Q50 90 34 75',pink);
const tear=(x,y)=>path(`M${x} ${y}q-15 19 0 21q15-2 0-21Z`,sky,3)+dot(x-2,y+14,2,white);
const art=Object.create(null);
const names=Object.create(null);
function portrait(id,name,bg,drawing,tilt=0) {
  names[id]=name;
  const backdrop=paint('M0 0H100V100H0Z',bg)+
    '<g fill="#fff" opacity=".24"><circle cx="89" cy="12" r="28"/><circle cx="4" cy="90" r="34"/></g>';
  art[id]='<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 100 100" stroke-linecap="round" stroke-linejoin="round">'+
    backdrop+`<g transform="rotate(${tilt} 50 50)">${drawing}</g></svg>`;
}

portrait('toon-1','橘子警长','#39d7bf',
  path('M11 49Q5 30 14 10Q30 11 39 23Q50 20 61 23Q73 10 86 10Q95 30 89 49C104 73 85 93 50 93S-4 73 11 49Z','#ffac41')+
  pair(paint('M16 36Q13 26 18 18L30 28Z','#ff7360')+paint('M37 26L41 37L44 24','#b65226'))+
  paint('M46 24L51 41L55 24','#b65226')+
  paint('M10 70Q22 68 35 60Q50 52 65 60T90 70Q85 90 50 91T10 70',white)+
  eyes(31,51,7)+blush()+pair(line('M4 57L16 60M4 70L16 68',3))+
  path('M43 66V73Q50 87 57 73V66',pink,3)+nose+chin,-6);

portrait('toon-2','旺财队长','#78a8ff',
  path('M12 70L21 99L63 109L88 73','#f95056')+
  path('M12 42Q7 20 20 7Q32 8 40 21Q50 18 60 21Q68 8 80 7Q93 20 88 42C106 71 84 89 50 89S-6 71 12 42Z','#e98a34')+
  pair(paint('M18 33Q17 23 22 15L32 26Z','#9b4732')+dot(29,39,6,white,3.4))+
  paint('M9 59Q20 71 37 55Q50 43 63 55Q80 71 91 59Q92 86 50 87Q9 86 9 59',white)+
  pair(line('M21 53Q29 42 37 53',5))+
  path('M41 64V73C41 88 59 88 59 73V64',pink,3)+nose+chin+
  dot(49,95,7,'#ffd857',7,3),5);

portrait('toon-3','蜂蜜大盗','#f6b64e',
  pair(dot(19,26,15,'#a26140',15,4)+dot(19,26,8,'#5f3736'))+
  head('#ad6745',16)+dot(50,68,26,'#ffd79a',19)+
  pair(line('M17 47L36 42',5))+eyes(30,54,5)+dot(50,59,10,ink,6)+
  line('M50 63V70L43 75M50 70L57 75',3.5)+
  path('M64 82Q64 68 80 68Q95 68 95 82V101H64Z','#ff962a')+
  path('M67 72Q61 63 82 63Q95 63 94 72V79Q89 87 86 79V74Q80 70 78 82Q73 90 70 81V74Z',lemon,3)+
  twinkle(83,48,8),-4);

portrait('toon-4','鸭力山大','#ff738a',
  path('M10 64Q3 27 35 20Q18 4 44 11Q56-4 59 17Q94 22 90 64Q110 108 50 102Q-10 108 10 64Z',lemon)+
  path('M27 64Q50 52 73 64C95 83 5 83 27 64Z','#ff8b27',3.5)+line('M34 68Q50 72 66 68',3)+
  line('M7 43L93 43',6)+pair(path('M9 38H45Q45 61 27 59Q10 59 9 38Z',ink)+
  line('M17 49L24 42M24 53L35 42',3,'#a5ecff'))+twinkle(85,33,10),-7);

portrait('toon-5','气鼓鼓兔','#c498ff',
  pair(path('M21 44Q2-2 25 3Q37 3 43 37',white)+paint('M26 36Q14 8 26 11Q31 11 36 35',pink))+
  head(white,29)+blush(69,22)+eyes(32,60,5.5)+pair(line('M21 45L39 54',5))+
  dot(50,66,5,pink,3.5)+line('M50 70L43 76M50 70L57 76',3.5)+
  path('M10 101Q3 77 21 77Q38 78 35 101M90 101Q97 77 79 77Q62 78 65 101',white)+
  line('M14 88L14 93M23 87V92M86 88V93M77 87V92',2.5),5);

portrait('toon-6','竹林刺客','#6fda73',
  pair(dot(19,24,16))+head(white,15)+
  pair(paint('M17 50C22 28 46 33 43 51C40 67 11 73 17 50'))+
  dot(31,48,5,white)+dot(32,48,2.4)+line('M63 51L75 45M63 51L76 54',3,white)+blush(65)+nose+chin+
  line('M58 68L90 88',6)+line('M58 68L90 88',3,'#8be756')+
  path('M74 78Q77 57 96 62Q88 77 74 78', '#55c858',3)+dot(83,92,13),-6);

portrait('toon-7','弹舌小蛙','#388ddb',
  path('M14 46C12 9 42 5 50 26C58 5 88 9 86 46C108 82 75 93 50 93S-8 82 14 46Z','#80e74f')+
  paint('M10 68Q50 43 90 68Q85 91 50 91T10 68','#fff4bc')+
  pair(dot(30,35,15,white,16,3.5)+eye(34,35,7))+blush(57,20)+
  path('M27 64Q50 59 73 64Q69 84 50 83Q32 84 27 64',ink,3)+
  paint('M36 75Q50 65 64 75Q50 88 36 75',pink)+
  path('M45 75Q58 69 66 83Q76 93 87 86Q83 103 63 96Z',pink,3),6);

portrait('toon-8','桃桃六角龙','#71e1f6',
  pair(path('M23 41C0 10-6 29 9 44C-7 40-1 58 10 58C-7 72 10 80 23 67L30 52Z','#ff517d',3.5))+
  path('M14 57Q16 21 50 21T86 57C93 102 7 102 14 57Z','#ffb1ca')+
  paint('M19 68Q50 53 81 68Q77 86 50 86T19 68','#ffdee3')+
  eyes(31,49,7)+blush(62,26)+line('M38 60Q50 74 62 60',4)+
  pair(dot(41,40,2,'#ee6480')+dot(45,34,2,'#ee6480'))+twinkle(21,14,8)+twinkle(76,92,6),-4);

portrait('toon-9','猪事顺利','#ffd343',
  pair(path('M11 47Q-9 14 30 13L43 23Z','#fe8699'))+
  head('#ffa4ae',18)+blush(61,19)+eyes(29,49,6)+
  dot(50,64,22,'#fc7086',15,4)+pair(dot(42,64,4,'#8d294d',6))+
  path('M31 23L22 6L43 13L50 2L58 13L78 6L69 23Z','#ffc414',3)+dot(50,16,4,'#ff415a')+
  twinkle(14,77,8)+twinkle(88,32,7),-7);

portrait('toon-10','南极团子','#62dced',
  head('#334465',11)+paint('M14 67Q9 17 50 42Q91 17 86 67Q85 91 50 91T14 67',white)+
  pair(line('M22 50L37 54L24 58',4))+blush(67)+
  path('M36 61Q49 49 64 61L50 73Z','#ffb62f',3.5)+
  path('M15 79Q50 91 85 79Q97 93 81 97Q50 106 19 97Q3 93 15 79Z','#ff514b')+
  paint('M27 85L38 87L33 98L22 96ZM60 87L72 85L68 97L57 98Z',white)+
  pair(dot(11,52,9,'#ff584f',16,4)),7);

portrait('toon-11','鲨气腾腾','#ff9f56',
  path('M14 50Q28 22 44 21Q65-3 79 4Q62 13 70 29C101 52 101 89 50 94C3 89 1 76 14 50Z','#5499ed')+
  paint('M10 68Q50 33 90 68Q88 88 50 92Q13 88 10 68','#dbfbff')+
  eyes(29,46,5)+pair(line('M18 34L35 38',4))+
  path('M19 59Q50 72 81 59Q72 84 50 84T19 59Z',ink)+
  paint('M23 63L32 74L38 67L44 77L51 68L59 77L65 66L70 73L78 63Q50 72 23 63',white)+
  twinkle(76,62,8),-5);

portrait('toon-12','橘顶水豚','#a398ff',
  pair(dot(21,35,10,'#935037',11,3.5))+
  path('M8 102Q5 13 50 22Q95 13 92 102Z','#cb8451')+
  dot(50,70,27,'#91513b',22)+pair(line('M17 50Q26 53 35 50',5))+
  pair(dot(43,61,3.5,ink,5))+line('M50 69V77M42 77H58',3.5)+
  dot(48,19,17,'#ff9421',13,3)+path('M47 9Q54-4 69 4Q62 14 47 9Z','#69cb53',2.8)+
  dot(40,16,4,'#ffe275',2.5),3);

portrait('meme-1','笑到缺氧','#ff7252',
  face('#ffdb32','#f59f21')+pair(line('M19 28L38 40L17 46',6))+
  path('M20 55Q50 61 80 55Q77 85 50 85T20 55Z',ink)+
  paint('M24 58Q50 63 76 58L72 66Q50 69 28 66Z',white)+
  paint('M32 77Q50 65 68 77Q50 90 32 77',pink)+
  pair(path('M19 44Q-4 47 3 64Q14 73 19 44Z',sky,3)+dot(8,58,2.5,white)),-9);

portrait('meme-2','泪如瀑布','#8368e7',
  face('#fce9ff','#e1b7ff')+pair(line('M18 28Q33 29 39 19',4))+
  pair(path('M16 45L40 45L35 108H8Z','#36bfff',3)+
    line('M23 50L17 96',4,'#dffaff')+line('M14 45Q26 40 40 46',6))+
  path('M38 73Q50 42 62 73L62 85H38Z',ink,3)+
  paint('M40 80Q50 71 60 80V85H40Z',pink)+
  pair(dot(13,94,11,white,6)+dot(26,90,9,white,6)+dot(32,96,11,white,6)));

portrait('meme-3','一口老血','#ff5454',
  face(white,'#bcd1e5')+paint('M12 44Q20 14 52 15Q84 15 90 48L75 39L64 48L49 38L30 49L24 39Z','#abc1d0')+
  pair(path('M13 41L42 46Q34 64 13 41Z',white,3)+dot(33,48,3))+
  path('M27 66Q50 56 68 67L59 74H34Z',ink,3)+
  paint('M37 66Q57 61 69 68L98 79L80 82L108 103H71Q65 86 49 79Q39 77 37 66','#ee153d')+
  line('M48 69Q63 71 82 92',3,'#ff8c7b')+dot(52,86,4,'#ee153d')+dot(91,70,4,'#ee153d'),-7);

portrait('meme-4','大脑离线','#3ed4b2',
  path('M35 107V75Q3 64 13 34Q25 1 62 17Q97 30 85 64L88 103Z',white)+
  dot(30,42,15,white,16,3)+dot(68,36,14,white,14,3)+dot(26,39,3.5)+dot(72,39,3.5)+
  path('M8 63Q25 51 51 57Q66 62 44 68Q19 74 8 63Z','#ffb533',3)+
  line('M68 68Q60 83 44 78',3)+
  dot(50,90,3)+dot(60,90,3)+dot(70,90,3),4);

portrait('meme-5','火冒三丈','#4c2352',
  path('M7 65Q0 42 16 29L23 44Q21 21 43 1L58 25L68 5Q76 17 74 33L91 23Q110 59 87 83Q58 109 22 87Z','#ff6934',3.5)+
  paint('M17 63L16 48L36 53L49 22L65 50L85 44Q92 90 52 92Q19 92 17 63',lemon)+
  pair(path('M14 47L43 56Q27 70 14 47Z',white,3)+line('M12 40L44 54',6))+
  path('M30 79Q50 51 70 79Q50 74 30 79Z',ink,3)+
  line('M72 16L72 22L66 22M80 22H86V17M72 35V29H66M80 29H86V35',3,white),-5);

portrait('meme-6','已躺平','#56cc8c',
  path('M27 94V76C-5 70 1 11 50 11S105 70 73 76V94Q50 101 27 94Z',white)+
  paint('M30 90Q49 80 70 86V92Q50 98 30 92Z','#cac4e5')+
  pair(dot(30,47,16)+line('M24 41L36 53M24 53L36 41',4,pink))+
  paint('M43 70L50 59L57 70Z')+line('M28 80H72M39 81V95M51 81V96M63 81V95',3.5)+
  twinkle(11,23,8,lemon)+twinkle(92,79,8,lemon),8);

portrait('meme-7','暗中偷笑','#52d2ff',
  path('M17 44Q5 25 10 5L36 23Q50 16 64 23L90 5Q95 28 83 44C110 112-10 112 17 44Z','#a461e8')+
  pair(paint('M16 14L29 26L20 33Z','#ec83c3')+path('M16 40L42 49Q24 65 16 40Z',lemon,3))+
  path('M22 58Q50 73 78 58Q50 103 22 58Z',white,3.5)+
  line('M34 65L37 74M46 67L47 80M59 67L58 79M69 63L66 73',2.5)+
  twinkle(71,67,9),-7);

portrait('meme-8','当场石化','#ff9d6d',
  path('M18 19L34 10H74L87 32L77 86L65 97H28L12 71Z','#8daabc')+
  paint('M20 21L36 12H63L53 33H19ZM15 69L25 49L35 65L30 85Z','#d6e9ef')+
  paint('M75 16L85 32L75 84L64 95H48L57 83L68 75Z','#507087')+
  pair(path('M15 34L44 38L42 49H16Z',ink,3)+dot(31,43,3,white))+
  path('M45 35L34 65H54L50 43','#d6e9ef',3)+
  line('M26 77H61M29 81H59',3)+line('M61 13L54 21L63 26L57 34M20 57L27 64L22 70',3),4);

portrait('meme-9','眼冒金星','#ff6eac',
  face('#fff6bd','#ffca5a')+pair(path(star,'#ffb100',3.5)+twinkle(27,44,6))+
  grin+twinkle(15,18,9,lemon)+twinkle(89,72,10,white)+twinkle(74,12,5),6);

portrait('meme-10','汗流浃背','#ffd745',
  face('#8dd9ff','#6291e6')+paint('M10 54Q13 15 50 15T90 54Q67 42 50 53Q29 44 10 54','#5685d7')+
  pair(dot(31,43,16,white,17,3)+dot(34,46,5))+
  line('M24 69L34 64L43 71L52 64L61 71L72 66',5)+
  tear(86,7)+tear(10,60)+line('M21 20L30 15M61 22L75 25',4),-6);

portrait('meme-11','爱心发射','#ff7ebb',
  face(white,'#ffc0c7')+
  pair(path('M29 35C15 14-5 39 29 58C63 39 43 14 29 35Z','#ff1c59',3)+dot(19,36,3,white))+
  blush(65,22)+grin+path('M41 74Q50 70 59 74L58 87Q51 103 42 87Z',pink,3)+
  line('M50 75V84',2.5,'#bf3549')+twinkle(82,18,8),-4);

portrait('meme-12','彻底融化','#6d7be0',
  path('M7 61C17 3 85 10 86 56Q86 66 95 72Q105 88 81 87Q59 83 59 91Q57 101 35 95Q24 91 28 84C13 91-6 77 7 61Z','#ffe575')+
  paint('M6 70Q16 83 32 78Q26 95 55 90Q57 79 81 82Q91 84 97 77Q96 88 79 85Q56 82 57 91Q52 98 36 93Q25 90 31 81Q5 86 6 70','#f8a135')+
  line('M22 35Q31 27 39 30',4,white)+pair(line('M16 46Q24 53 37 48',5))+
  dot(49,60,10,ink,4)+path('M49 60Q36 80 48 81Q57 82 56 61','#95eaff',3)+dot(47,75,2,white)+
  line('M73 24L85 22L76 12L88 10',4,white),4);

export const avatarNames=Object.freeze(names);
export function avatarArt(id) {
  return typeof id==='string' ? art[id] || '' : '';
}

// The original portrait sheet is a 3 × 3 grid. Slot ten has its own local
// portrait so older avatar IDs, positions and per-player choices stay valid.
export const tenthPortrait=`<svg class="seat-ten" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">
  <path fill="#a65c48" d="M0 0H160V160H0Z"/>
  <path fill="#e3996d" d="M0 0H78L0 120Z"/>
  <path fill="#172535" d="M2 127C33 103-5 41 30 8Q63-26 109-4Q144 0 141 59Q132 100 152 118L131 112L145 137H22L31 114Z"/>
  <path fill="#ebba96" stroke="#22202a" d="M55 71L45 123L85 147L98 103L64 69Z"/>
  <path fill="#895e52" d="M57 77L94 115L85 132L54 97Z"/>
  <path fill="#f2c8ac" stroke="#201e29" d="M59 7Q104-13 124 28L124 49L130 59L128 69L120 94Q111 119 104 116L87 110Q52 96 50 78Q34 72 39 57Q43 51 51 56Z"/>
  <path fill="#bf8469" d="M42 61Q48 56 52 72L46 70L48 67ZM105 72L115 66L110 49L113 65ZM101 95L111 92L105 96Z"/>
  <path fill="#59382e" d="M102 73L109 71L106 73ZM89 86L106 84L114 86L99 86Z"/>
  <path fill="#281e29" d="M68 45Q79 39 97 46L94 49L79 45ZM115 42L125 39L125 42Z"/>
  <path fill="#f8e7d6" d="M68 55Q78 47 95 56Q84 65 68 55ZM116 54Q119 48 126 49Q125 58 116 54Z"/>
  <path fill="#27404a" d="M79 52Q77 62 88 59L90 53ZM119 49Q117 57 123 55L124 48Z"/>
  <path fill="#171625" d="M65 51L74 52Q83 47 96 57Q83 50 71 57ZM116 54Q120 45 128 47L125 51Q119 49 116 54Z"/>
  <path fill="#fff8df" d="M81 54h3v2h-3ZM120 51h2v1h-2Z"/>
  <path fill="#233744" stroke="#121f2e" d="M9 126Q24 84 17 64Q3-8 75-12Q142-19 143 45L136 100L147 117L123 107L129 85L127 53L115 23L117 40Q100 23 102 8Q92 37 62 61L73 38L60 56Q64 79 75 95L63 87L69 109L51 92L34 121L34 94Z"/>
  <path fill="#386269" d="M17 50Q9-9 86-5L68 9L81 7L41 38L50 16L27 49L29 25ZM29 91L31 58L42 44L36 67L42 62ZM57 49L93 1L86 24ZM110 1Q136 9 136 45Z"/>
  <path fill="#142633" d="M65 43L53 56L60 90L50 77L42 96L54 48L100 2ZM122 19L140 47L135 86Z"/>
  <path stroke="#eebb76" fill="none" stroke-width="3" d="M29 44L52 33M31 49L54 38"/>
  <path fill="none" stroke="#ffb064" stroke-width="3" d="M12 115Q23 84 15 46Q13 16 42 0"/>
  <path fill="#273649" stroke="#182031" stroke-width="2" d="M-7 159L18 131L19 103L48 92L90 134L99 114L120 104L128 122L170 149V169H-7Z"/>
  <path fill="#cc633b" d="M18 107L48 99L90 139L113 110L121 122L104 160H66Z"/>
  <path fill="#f29050" d="M20 106L46 99L81 130L40 110L73 140Z"/>
  <path fill="#506275" d="M-3 157L22 130L56 154L29 124L68 160ZM155 160L136 138L112 159L128 125L162 149Z"/>
  <path fill="none" stroke="#151f32" stroke-width="3" d="M51 127L59 160M113 131L103 158M87 137L84 160"/>
  <path fill="none" stroke="#ffb36d" stroke-width="3" d="M1 151L19 130L19 106L43 95"/>
</svg>`;
