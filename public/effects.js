import {MAX_SEATS} from './seats.js';
import {byFloor,ids,name,spawn} from './routes.mjs';

// The report is the sole input. Validate every destination before rendering
// any graphic, so a negative, unrelated or malformed line stays text-only.
const rooms=new Set(ids), floors=new Set(Object.keys(byFloor));
export function targets(index,text){
  if(typeof text!=='string'||(index!==3&&index!==4))return [];
  const prefix=index===3?'火箭筒袭击 · ':'新增毒气楼层 · ';
  if(!text.startsWith(prefix))return [];
  const list=text.slice(prefix.length).split('、');
  const known=index===3?rooms:floors;
  return list.length<=(index===3?MAX_SEATS:floors.size)&&list.every(id=>known.has(id))?list:[];
}

// A roof, parapet and two lit faces of a cutaway building. The orange
// reticle and the gas vent share the same projected point on its roof.
const platform=`
  <path fill="#080f22" d="M-90 110V86h92V66h16V55h8v-8h3v8h8v24h32V60h63V39h12v13h6v-3h18v22h12V60h19v23l46 32Z"/>
  <g fill="none" stroke="#567798" stroke-width="2" opacity=".65">
    <path d="M6 71h9m7-9h12M137 44h5m20 9h-9m9 5h-9m-140 20h-6"/>
    <path stroke-dasharray="4 2" d="M20 68h14m-14 6h14m145-5h17"/>
  </g>
  <path d="M13 102 105 60 208 102M45 111l80-43 95 40M-38 110 74 67m65 40L1 71m90 40L-42 76"
    stroke="#5a7497" stroke-width=".85" opacity=".53" fill="none"/>
  <g stroke="#071225" stroke-width="2.2" stroke-linejoin="round">
    <path fill="#2d4461" d="M29 69v30l73 25 68-32V64Z"/>
    <path fill="#15243f" d="m102 92 68-28v28l-68 32Z"/>
    <path fill="#476480" d="M28 68 93 40l78 23-69 31Z"/>
    <path fill="#243954" stroke="#94b2ce" stroke-width="1.3" d="m39 68 55-23 65 19-57 25Z"/>
    <path fill="#0f2136" d="m47 88 44 15v11L47 99Zm65 12 48-22v10l-48 22Z"/>
  </g>
  <path stroke="#93c7e6" stroke-width="2" d="m34 86 7 2m55 17 5 2m60-32 5-2"/>
  <path stroke="currentColor" stroke-width="4" stroke-dasharray="5 4" d="m50 94 39 13m26-4 44-20"/>
  <path stroke="#93c7e6" stroke-width="1.5" fill="none" d="M45 60V47l22-10v13M56 43v12M133 48V36l28 8v15m-15-19v14"/>
  <path fill="#e4f4ff" d="m28 67 74 24 69-29-69 33Z" opacity=".7"/>`;

const rocket=`
  <g transform="translate(100 65)">
    <g stroke="currentColor" stroke-width="2" fill="none">
      <ellipse rx="31" ry="12" stroke-dasharray="14 4"/>
      <ellipse rx="17" ry="6.5"/>
      <path d="M-39 0h19M20 0h19M0-18v12M0 6v12"/>
    </g>
    <ellipse class="fx-wave" rx="30" ry="13" stroke="#ffdb8a" stroke-width="3" fill="none"/>
    <g class="fx-plume">
      <path fill="#be3936" stroke="#2e1727" stroke-width="3" d="M-34-2q-16-1-17-14t14-17q-9-16 8-24 9-6 16 1 3-19 24-15 10 1 14 14 22-4 23 15 0 7-3 11 15 3 11 18-1 10-22 12Z"/>
      <path fill="#ff7729" d="M-33-2q-20-5-12-20 4-7 15-5-10-17 5-22 9-3 17 7 1-20 16-20t13 23q16-16 20 0 1 5-5 12 12-2 13 10T31-2Z"/>
      <path fill="#ffeb86" d="M-34-3q-5-15 11-13-9-17 12-15l9-18 9 22q24-11 18 11 12 1 11 13Z"/>
    </g>
    <g class="fx-burst">
      <path fill="#ff931d" d="m0 9-38 9 13-19-53-11 48-7-23-29 40 18L2-63l10 35 45-24-26 33 52 7L24 0l17 18Z"/>
      <path fill="#fff3ac" d="m0 7-70 1 50-16-34-8 41 1-13-23 23 19 9-26 4 26 25-12-15 19 47 1L14-4 37 8Z"/>
      <path fill="#fff" d="m-45 1 39-7-4-14L0-8l17-12-9 15 38 5Z"/>
    </g>
    <g class="fx-sparks" fill="#ffda6e" stroke="#ff923a" stroke-width=".7">
      <path d="m-65-26 4-4 14 15Zm-13 14 4-3 7 7Zm44-27-5-17 6-2Zm69 1 9-20 4 6Zm22 15 20-15 4 6Zm7 16 17-8-2 6Z"/>
      <path fill="#ff6e48" d="m-46-27-8-13 11 3Zm68-29 5-9 4 4Zm25 22 9-10 3 8Z"/>
    </g>
  </g>
  <g class="fx-flight">
    <g transform="rotate(29)">
      <path fill="#ff742e" d="m-8-6-42 4 14 2-23 3 49 3Z"/>
      <path fill="#fff3ad" d="m-12-3-26 4 27 2Z"/>
      <g stroke="#10162e" stroke-linejoin="round" stroke-width="1.6">
        <path fill="#ff5635" d="m-17-4-6-9 11 1 11 9v6l-11 9-11 1 6-9Z"/>
        <path fill="#c6d8eb" d="M-17-6H8L21 0 8 6h-25Z"/>
        <path fill="#ff5b35" d="M6-6Q16-5 21 0 16 5 6 6Z"/>
      </g>
      <path fill="#6281a3" d="M-16 1H5v4h-21Z"/>
      <path stroke="#fff" stroke-width="2" d="M-15-3H4"/>
      <path stroke="#243352" stroke-width="3" d="M-10-6V6"/>
    </g>
  </g>`;

const gas=`
  <g transform="translate(100 62)">
    <path fill="#0a1524" stroke="#68bdad" stroke-width="2" d="m-21-3 23-9 22 6v7L1 10l-22-7Z"/>
    <path fill="none" stroke="#c1fd90" stroke-width="2.5" d="M-12-5 5 1M-6-8l17 6M0-10l17 6"/>
    <g class="fx-cloud">
      <path fill="#176a62" stroke="#2aced0" stroke-width="2" d="M-55 2Q-69-20-45-23q-4-18 15-17 2-19 23-12Q6-72 23-51q21-5 22 17 18-1 17 17 22 6 13 21Z"/>
      <path fill="#42d9a3" d="M-46-3q-11-15 10-15-5-19 17-13-3-14 12-15 9 0 11 6 21-18 30 5l-3 10q19-8 24 18L50 2Z"/>
      <path d="M-37-22q7-9 16-4 1-9 10-11m19-1q10-8 17 3m13 14q8 0 10 9" fill="none" stroke="#d2ff93" stroke-width="3" stroke-linecap="round"/>
    </g>
    <g class="fx-mist">
      <path fill="#118879" stroke="#9df192" stroke-width="2" d="M-73 9q-2-18 19-11-5-24 17-16 10 3 9 14 10-9 20 4Q0-9 11-9q11 0 10 9 8-24 25-8 7-13 16-8 8 4 6 13 22 0 15 15L8 21Z"/>
      <path fill="#b6fa6f" d="M-74 10q5-9 23-3-3-18 12-15 5 1 8 9 7-5 17 5 13-5 27 3 10-18 30-7 10-14 20 1 15-2 20 8L3 22Z"/>
      <path stroke="#ecffc0" d="M-48 2q3-11 12-5m82 5q4-9 12-3M-19 10h23" stroke-width="2" stroke-linecap="round" fill="none"/>
    </g>
    <g class="fx-bubbles" stroke="#bdfa80" stroke-width="2" fill="#26b798">
      <circle cx="-64" cy="-19" r="3"/><circle cx="-46" cy="-38" r="4"/>
      <circle cx="64" cy="-34" r="4"/><circle cx="75" cy="-14" r="2"/>
    </g>
    <g class="fx-alert">
      <path d="M-4-44q4-7 8 0L24-9q3 7-4 7h-40q-7 0-4-7Z" fill="#152c39" stroke="#efffc0" stroke-width="2.5"/>
      <path d="M0-32v14" stroke="#d4ff7d" stroke-width="5" stroke-linecap="round"/>
      <circle cy="-10" r="2.9" fill="#d4ff7d"/>
    </g>
  </g>`;

export function effectHTML(index,text){
  const list=targets(index,text);
  if(!list.length)return '';
  const hit=index===3, id=list[0], n=list.length;
  const label=hit?name(id)||(spawn.includes(id)?'出生点':'普通房'):'新增毒区';
  const cols=n>4?3:n>2?2:1;
  return '<div class="fx-scene fx-'+(hit?'rocket':'gas')+'" aria-hidden="true">'+
    '<div class="fx-cut fx-cols-'+cols+'">'+
    '<svg class="fx-art" viewBox="0 0 190 110" focusable="false">'+platform+(hit?rocket:gas)+'</svg>'+
    '<div class="fx-targets">'+list.map(item=>'<b>'+item+'</b>').join('')+
      (n===1?'<span>'+label+'</span>':'')+'</div></div></div>';
}
