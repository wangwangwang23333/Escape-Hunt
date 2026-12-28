import {createReview,finalView} from './star-review.js';
import {starAudioButton,createStarAudio,audioPanel} from './star-audio.js';
import {$,btn} from './shared.js';

const {state,audio}=JSON.parse($('#record').textContent);
const root=$('#root'),modal=$('#modal');
const sound=createStarAudio('offline',message=>{
  $('#toast').textContent=message;$('#toast').className='show';
  setTimeout(()=>$('#toast').className='',3000);
},audio);
const replay=createReview({root,sound,clock:Date.now,redraw});
function redraw(){
  root.innerHTML='<header class="desk-tools"><strong>星际之战 · 离线复盘</strong>'+starAudioButton()+'</header>'+
    finalView(state,{review:replay.sync(state)});
  sound.update();
}
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-act]');
  if(!button||button.disabled)return;
  const {act,id}=button.dataset;
  sound.interact(act);
  if(act==='stAudio'){
    modal.innerHTML='<div class="dialog-head"><h2>音乐与音效</h2>'+btn('close','关闭','text')+
      '</div><div class="dialog-body">'+audioPanel()+'</div>';
    modal.showModal();sound.update();
  }else if(act==='close')modal.close();
  else if(act.startsWith('sr'))replay.action(act,id);
  else sound.action(act,id);
});
document.addEventListener('input',e=>{
  if(e.target.dataset.volume)sound.input(e.target);
  if(e.target.matches('[data-sr-range]'))replay.action('srScrub',e.target.value);
});
document.addEventListener('change',e=>{
  if(e.target.matches('[data-sr-range]'))replay.action('srSeek',e.target.value);
});
redraw();
