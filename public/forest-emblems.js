// Forest skill badges share a 96-unit drawing area. No SVG IDs, since
// two players can trigger the same badge in a single animation.
const ink='#092a30',jade='#349e8b',mint='#aaf1c8',ice='#e5fff0';
const ochre='#b56731',amber='#f5ab4c',gold='#ffe18e',cream='#fff4cf';
const red='#b73748',coral='#ff7463',peach='#ffc39a',lilac='#cfacff';
const shape=(fill,d)=>'<path fill="'+fill+'" d="'+d+'"/>';
const line=(stroke,w,d)=>'<path fill="none" stroke="'+stroke+'" stroke-width="'+w+'" d="'+d+'"/>';
const dot=(fill,x,y,r)=>'<circle fill="'+fill+'" cx="'+x+'" cy="'+y+'" r="'+r+'"/>';
const pair=left=>left+'<g transform="translate(96 0) scale(-1 1)">'+left+'</g>';
const star=(x,y,r)=>'<g transform="translate('+x+' '+y+') scale('+r/10+')">'+
  shape(cream,'M0-10 2-2 9 0 2 2 0 10-2 2-9 0-2-2Z')+'</g>';
const hound=pair(shape(ink,'M48 25 37 27 16 9 15 47 25 65 35 69 36 77 48 88Z')+
  shape(coral,'M48 30 36 33 20 18 20 44 30 62 39 65 48 78Z')+
  shape(peach,'M48 30 36 33 20 18 35 46 48 53Z')+
  shape(ink,'M25 39 44 46 42 54 32 51Z')+
  shape(gold,'M31 45 41 48 39 51Z')+
  shape(cream,'M48 53 36 62 40 75 48 77Z'))+shape(ink,'M39 61H57L48 69Z');

const badges={
  // 鹰眼
  1:shape(ice,'M5 49Q48-4 91 49 48 91 5 49Z')+
    dot(ink,48,47,24)+dot(amber,48,47,20)+dot(gold,48,44,16)+dot(ink,48,46,11)+dot(cream,42,40,5)+
    pair(shape(mint,'M12 26 35 16 48 22Q27 24 9 43L23 28Z')+
      shape(jade,'M17 65 41 76 47 85Z')),

  // 尖刺
  2:pair(shape(red,'M48 82 27 71 9 48 27 53 20 22 40 44 48 7Z')+
    shape(coral,'M48 82 29 66 20 22 38 49 48 7Z')+
    shape(peach,'M9 48 29 60 33 67ZM20 22 38 49 36 61Z'))+
    shape(peach,'M48 5 34 59 48 79 62 59Z')+shape(cream,'M48 5 34 59 48 52Z')+
    shape(coral,'M48 52 62 59 48 79Z')+shape(red,'M48 52 34 59 48 79Z')+
    shape(gold,'M27 75 48 84 69 75 48 91Z'),

  // 百毒不侵
  3:shape(mint,'M48 6Q34 17 14 19C14 60 21 73 48 90 75 73 82 60 82 19Q62 17 48 6Z')+
    shape(jade,'M48 14Q33 23 21 24C22 54 24 67 48 82 72 67 74 54 75 24Q63 23 48 14Z')+
    shape('#176466','M48 14V82Q74 66 75 24Q63 23 48 14Z')+
    shape(ice,'M42 29H54V41H66V53H54V65H42V53H30V41H42Z')+star(77,24,12),

  // 基因突变
  4:line(cream,4,'M26 17 18 27M39 24 26 35M43 32 37 39M54 60 65 48M61 70 73 58M72 76 78 69')+
    line(mint,8,'M15 24C34 58 59 23 77 72')+
    line(ink,14,'M25 13C69 30 26 62 70 83')+line(gold,8,'M25 13C69 30 26 62 70 83')+
    star(66,24,12)+star(25,67,9),

  // 嗜血
  5:shape(red,'M48 7C42 22 19 41 19 59A29 29 0 0 0 77 59C77 41 54 22 48 7Z')+
    shape(coral,'M48 7C42 22 19 41 19 59Q21 76 40 79C58 80 66 59 61 44Z')+
    line(peach,5,'M38 39Q28 51 29 58')+
    pair(shape(gold,'M7 38Q23 8 39 23L31 33Q24 47 25 58 13 47 17 31Z')+
      shape(cream,'M17 31Q24 19 39 23L31 33Q24 47 25 58 20 43 24 32Z'))+star(49,63,12),

  // 两栖
  6:pair(dot(jade,30,30,16)+dot(mint,30,29,13)+dot(ink,30,29,8)+dot(cream,27,26,3))+
    shape(jade,'M48 30C31 30 9 39 9 49Q11 65 48 66 85 65 87 49C87 39 65 30 48 30Z')+
    shape(mint,'M48 30C31 30 9 39 9 49Q18 58 48 58 78 58 87 49C87 39 65 30 48 30Z')+
    pair(dot(ink,41,42,2.5))+line(ink,3.5,'M24 50Q48 61 72 50')+
    line('#74dcf4',5,'M14 68Q22 74 30 68T48 68T66 68T82 68M33 80Q40 85 48 80T63 80'),

  // 寄生
  7:shape(red,'M48 79C32 67 10 51 13 33S38 10 48 26C58 10 80 15 83 33S64 67 48 79Z')+
    shape(coral,'M48 26Q23 8 15 30 9 50 48 79Z')+
    line(ink,17,'M34 38C20 52 31 67 50 61S76 53 74 69Q72 80 51 84')+
    line(mint,11,'M34 38C20 52 31 67 50 61S76 53 74 69Q72 80 51 84')+
    line(jade,3.5,'M23 47 34 49M38 57 36 67M53 54 57 64M68 68 79 71')+
    dot(ink,38,37,12)+dot(mint,38,37,9)+dot(ink,40,35,3),

  // 大胃王
  8:shape(coral,'M8 30Q48 18 88 30C83 67 65 82 48 82S13 67 8 30Z')+
    shape('#45152a','M15 34Q48 25 81 34C73 66 63 76 48 76S23 66 15 34Z')+
    shape(red,'M29 66Q30 53 48 57 66 53 67 66Q47 88 29 66Z')+
    shape(coral,'M29 66Q30 53 46 57L48 63 50 57Q66 53 67 66L64 69Q46 62 32 69Z')+
    pair(shape(cream,'M16 34 32 31 26 56ZM33 31 46 30 41 43ZM26 63 31 51 37 73Z'))+
    line(gold,4,'M44 17 39 10M53 17 58 10'),

  // 闪避
  9:shape(jade,'M6 39 50 29 39 39ZM11 61 39 54 32 61ZM25 75 62 67 44 77Z')+
    shape(mint,'M11 69Q32 62 45 43L31 47 44 34Q52 27 65 34L75 42 90 34 77 51Q74 54 70 51L60 44 50 55 65 57Q74 59 70 66L54 86 59 68 39 67 24 70Z')+
    shape(ice,'M11 69Q32 62 45 43L31 47 44 34Q53 26 65 34L49 50 38 60Z')+
    dot(gold,70,23,9)+shape(ice,'M5 52 41 44 34 52Z')+star(38,19,11),

  // 物种消亡
  10:shape(jade,'M10 49 25 46 15 35 30 33Q30 15 47 8L39 36 48 49 38 67 24 59Z')+
    shape(mint,'M12 44 27 42 22 27 33 30Q32 15 48 8L36 34Z')+
    shape(coral,'M58 10 51 36 61 44 46 67 71 59 84 45 74 40 78 29 64 30Z')+
    shape(peach,'M58 10 52 33 62 37 78 29 64 30Z')+
    shape(amber,'M44 62 33 52 40 70 32 83 62 83 55 70 65 53 48 68Z')+
    shape(cream,'M55 5 41 35 52 45 43 63 59 44 48 34Z'),

  // 巨大化
  11:pair(shape(gold,'M12 40 15 19 36 16 29 23 35 29 26 37 20 32Z')+
    shape(amber,'M13 58 19 64 25 58 32 65 27 71 33 77 18 76Z'))+
    pair(dot(mint,26,48,7)+dot(ice,40,38,7))+
    shape(mint,'M48 49C41 49 30 60 31 68S43 73 48 73 64 77 65 68 55 49 48 49Z')+
    shape(jade,'M31 68Q47 60 65 68C64 77 53 73 48 73S32 77 31 68Z'),

  // 食腐
  12:shape('#728eb0','M12 67Q18 62 20 40 24 7 56 13L70 36Q56 49 58 63L71 78 45 74 39 87 27 73Z')+
    shape(ice,'M15 58Q24 49 24 35C24 13 62 0 73 35L52 35Q40 46 47 66L56 74 37 69 34 77Z')+
    shape(gold,'M51 30C81 29 92 43 80 63Q75 48 48 51Z')+
    shape(ochre,'M48 51Q74 38 80 63 72 54 57 59Z')+
    shape(ink,'M30 26 55 33Q39 49 30 26Z')+dot(amber,43,34,3)+
    shape(coral,'M63 58Q75 73 63 75 51 73 63 58Z'),

  // 三头犬
  13:pair('<g transform="translate(1 11) scale(.56) rotate(-13 48 48)">'+hound+'</g>')+
    '<g transform="translate(16 34) scale(.67)">'+hound+'</g>'+star(48,17,11),

  // 狼王号召
  14:pair(shape(jade,'M48 34 35 35 13 19 19 48 10 60 21 60 17 69 35 76 48 88Z')+
    shape(mint,'M48 35 36 35 13 19 19 48 10 60 25 55 19 66 33 64 48 88 39 59 43 48Z')+
    shape(ink,'M19 31 23 48 30 40ZM25 45 43 51 39 61 32 60Z')+
    shape(gold,'M30 50 40 53 38 57 34 56Z')+
    shape(ice,'M48 55 32 65 48 86Z'))+
    shape(ink,'M37 68Q48 64 59 68L48 78Z')+
    shape(gold,'M25 12 39 21 48 5 57 21 71 12 64 32H32Z')+
    shape(amber,'M31 26H65L64 32H32Z')+shape(ink,'M48 15 53 22 48 28 43 22Z'),

  // 替罪羊
  15:shape(amber,'M48 10 19 21Q12 68 48 90 84 68 77 21Z')+
    shape('#155550','M48 16 24 25Q20 65 48 83 76 65 72 25Z')+
    pair(shape(ochre,'M45 36C39 7 2 17 6 44 9 67 38 62 33 42L28 35 21 43 26 49C12 53 15 24 33 36Z')+
      shape(gold,'M46 35C40 7 3 12 6 40 8 62 37 60 32 41Q25 30 20 43 28 39 25 47C16 52 11 38 19 31Q27 25 35 38Z')+
      shape(cream,'M6 40C3 12 40 7 46 35 32 17 10 18 6 40Z')+
      line(ochre,2.4,'M11 22 17 30M22 16 24 24M9 44 15 42')+
      shape(mint,'M48 27 31 34 34 56 41 69 48 74Z')+
      shape(ice,'M48 27 31 34 34 51 42 58Z')+
      shape(ink,'M34 44 44 48 42 53 37 51Z'))+
    shape(ink,'M41 63 48 61 55 63 48 69Z')+shape(amber,'M48 30 53 37 48 47 43 37Z'),

  // 剧毒
  16:pair(line(lilac,7,'M23 78 72 51')+dot(cream,18,76,5)+dot(cream,23,82,5))+
    shape(lilac,'M48 10C14 10 12 51 29 56L32 68H64L67 56C84 51 82 10 48 10Z')+
    shape('#f2e2ff','M48 10C14 10 12 51 29 56L32 68H43L48 56Z')+
    pair(shape(ink,'M28 34Q24 54 41 50L46 42Z')+
      shape('#d1ff82','M32 40 40 44 36 47Z')+line(ink,3,'M41 63V69'))+
    shape(ink,'M48 48 42 57H54Z')+star(71,22,12),

  // 断尾
  17:shape(jade,'M11 26Q17 8 34 20L52 32 37 37 41 47 32 44 26 35Q7 46 11 26Z')+
    line(mint,5,'M35 24 45 20 43 12M27 33 18 43 22 51')+
    shape(mint,'M11 26Q17 8 34 20L52 32 37 37Q27 30 15 34 6 34 11 26Z')+
    dot(ink,24,22,4)+dot(cream,25,21,1.5)+
    shape(jade,'M49 54 61 49 56 41 68 41 64 34C103 56 64 106 18 65Q71 84 58 57Z')+
    shape(mint,'M64 34C103 56 64 106 18 65 62 91 88 54 64 34Z')+
    shape(gold,'M67 12 43 41 50 42 32 64 60 37 52 36Z')+star(78,29,8),

  // 冬眠
  18:shape(gold,'M54 8A39 39 0 1 0 87 54 34 34 0 0 1 54 8Z')+
    shape(amber,'M10 37Q14 86 76 69A39 39 0 0 1 10 37Z')+
    line(ink,4,'M21 54Q29 62 36 54')+
    line(ink,10,'M47 35H61L47 51H61M65 17H75L65 28H75')+
    line(ice,5,'M47 35H61L47 51H61M65 17H75L65 28H75')+star(79,42,9)+star(34,25,6),

  // 森林权杖
  19:line(ochre,10,'M48 45V85')+line(gold,4,'M46 45V84')+
    pair(shape(gold,'M48 55Q21 49 15 21L33 32 31 20Q44 30 48 55Z')+
      shape(amber,'M48 55Q28 50 18 32L36 45 35 31Z')+
      shape(mint,'M47 72Q20 69 19 48 42 51 47 72Z')+
      shape(jade,'M47 72Q20 69 19 48Z'))+
    shape(ink,'M48 2 30 24 48 49 66 24Z')+shape(mint,'M48 5 34 24 48 43 62 24Z')+
    shape(jade,'M48 5V43L62 24Z')+star(48,52,11),

  // 天敌血统
  20:pair(shape(coral,'M7 32 37 45 46 56 33 52Z')+
    shape(amber,'M9 39Q17 47 41 53 38 67 26 63 14 60 9 39Z')+
    shape(gold,'M10 40Q17 47 41 53 35 66 19 54Z')+
    shape(ink,'M23 43 29 60 33 47Z')+
    shape(cream,'M16 59 29 65 40 66 31 68Z'))+
    shape(coral,'M26 34 41 11 36 38ZM40 41 57 5 50 44ZM55 39 73 15 64 34Z')+
    shape(cream,'M26 34 41 11 32 31ZM40 41 57 5 47 35ZM55 39 73 15 62 33Z')+
    shape(red,'M37 72 48 68 59 72 48 83Z')+shape(coral,'M37 72 48 68 59 72 48 76Z')
};

export function skillEmblem(skillId){
  if(!Object.hasOwn(badges,skillId))return '';
  return '<svg class="fd-emblem" viewBox="0 0 96 96" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">'+badges[skillId]+'</svg>';
}
