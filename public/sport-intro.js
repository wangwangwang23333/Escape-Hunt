import {btn,esc,num,seat} from './shared.js';
import {athletes,trackName} from './sport-rules.js';
import {mark} from './sport-art.js';
import {sprite} from './sport-sprites.js';

// Reveal the printed cards in turn order. Copied skills, private choices and
// the results of pre-race effects do not belong in this presentation.
function entrant(s,{id,seat:number},review){
  const player=seat(s,number),card=athletes[id];
  const nickname=esc(player?.name);
  const cue=esc(review?card.summary:card.cue||card.summary);
  const tag=review?'article':'button';
  const attrs=review?'class="is-shown"':'type="button" data-act="sportLineup" aria-haspopup="dialog"';
  return '<'+tag+' '+attrs+' data-entrant="'+id+'" data-team="'+number+'">'+
    '<span class="si-field">'+sprite(id)+'</span>'+
    '<span class="si-owner"><b class="sp-no">'+num(number)+'</b><span title="'+nickname+'">'+nickname+'</span>'+
      (s.me&&player?.id===s.me?'<em>我</em>':'')+'</span>'+
    '<span class="si-athlete"><strong>'+esc(card.name)+'</strong><small>'+esc(card.when)+'</small></span>'+
    '<span class="si-skill"'+(review?'':' title="'+esc(card.summary)+'"')+'>'+cue+'</span>'+
    '</'+tag+'>';
}

export function sportIntro(s,phone,opts={}){
  const {runners,track}=s.sport,review=!!opts.static;
  const count=runners.length;
  const classes=(phone?' si-pocket':'')+(review?' si-review':'');
  const action=review?btn('close','关闭','secondary','close'):btn('sportSkip','跳过','secondary','next');
  return '<main class="sp-intro'+classes+'" data-size="'+count+'">'+
    '<div class="si-banner"><h2>'+mark('flag')+(review?'本场阵容':'选手登场')+'</h2>'+
      '<span>第 '+s.round+' / '+s.rounds+' 场<b>'+trackName[track]+'</b></span>'+action+'</div>'+
    '<section class="si-entrants" aria-label="按行动顺序展示的参赛选手">'+
      runners.map(r=>entrant(s,r,review)).join('')+'</section></main>';
}
