'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {settings,readSettings}=require('../public/match-settings.js');
const {defaultForestRules}=require('../public/forest-rules.js');

const room={gameId:'forest',players:[],capacity:10};
const custom={
  autoAdvance:false,autoHunt:false,
  seconds:{free:216,hunt:47,auction:38,move:16,first:9,retry:12,extra:21,goat:11,dodge:10,tail:8},
  resultMs:4200,cueMs:1300
};
function form(html){
  const elements={capacity:{value:'10'},plaza:{checked:html.includes('name="plaza" checked')},
    autoHunt:{checked:html.includes('name="autoHunt" checked')},
    autoAdvance:{checked:html.includes('name="autoAdvance" checked')}};
  for(const [,key,value] of html.matchAll(/name="(\w+Seconds)" type="number"[^>]*value="([\d.]+)"/g)){
    elements[key]={value};
  }
  return {elements};
}

test('森林房间默认自动推进，十项行动计时和两项动画可单独编辑',()=>{
  const html=settings({},room);
  assert.match(html,/自动进入下一阶段/);
  assert.match(html,/name="autoAdvance" checked/);
  assert.match(html,/捕食也自动推进/);
  assert.match(html,/捕食到时仅提醒，每段结束等房主确认/);
  assert.doesNotMatch(html,/name="autoHunt" checked/);
  assert.match(html,/name="moveSeconds"[^>]*value="30"/);
  assert.match(html,/type="button" data-fs-reset/);
  assert.match(html,/name="freeSeconds"[^>]*min="1" max="3600" step="1" value="300"/);
  assert.match(html,/name="cueSeconds"[^>]*min="0.5" max="10" step="0.1" value="1.8"/);
  assert.equal((html.match(/type="number"/g)||[]).length,12);
  assert.equal((html.match(/data-fs-delta=/g)||[]).length,24);
  assert.doesNotMatch(html,/name="(initialGold|circuit|guided|jobs|skipDiscussion)"/);
  assert.deepEqual(readSettings(form(html),[]),{capacity:10,prefs:{plaza:false,forest:defaultForestRules}});
});

test('捕食自动推进由总开关控制，关掉总开关时保留房主选择',()=>{
  for(const autoAdvance of [true,false])for(const autoHunt of [true,false]){
    const forest={...defaultForestRules,autoAdvance,autoHunt};
    const html=settings({forest},room);
    assert.equal(html.includes('class="fs-auto-hunt" hidden'),!autoAdvance);
    assert.equal(html.includes('name="autoHunt" checked'),autoHunt);
    assert.equal(html.includes('到时按规则处理'),autoHunt);
    assert.equal(html.includes('纯人机演示全程自动'),autoAdvance);
    assert.deepEqual(readSettings(form(html),[]).prefs.forest,forest);
  }
});

test('森林房间重开设置时优先读房间规则，保留手动推进和独立技能时长',()=>{
  for(const html of [settings({plaza:true,forest:custom},room),
    settings({plaza:true,forest:defaultForestRules},{...room,forestRules:custom})]){
    assert.match(html,/到时仍可操作/);
    assert.doesNotMatch(html,/name="autoAdvance" checked/);
    const edited=form(html);
    edited.elements.capacity.value='14';
    edited.elements.password={value:'1234'};
    assert.deepEqual(readSettings(edited,[]),{capacity:14,password:'1234',prefs:{plaza:true,forest:custom}});
    edited.elements.removePassword={checked:true};
    assert.equal(readSettings(edited,[]).password,'');
  }
});

test('独立时限均可设上下限，空值、超限、行动小数及精度超过 0.1 秒的动画不能提交',()=>{
  const html=settings({},room);
  for(const key of [...Object.keys(defaultForestRules.seconds),'result','cue']){
    const edited=form(html),field=edited.elements[key+'Seconds'];
    const read=()=>readSettings(edited,[]).prefs.forest;
    const motion=key==='result'||key==='cue';
    for(const n of motion?[0.5,0.6,9.9,10]:[1,2,3599,3600]){
      field.value=String(n);
      assert.equal(motion?read()[key+'Ms']:read().seconds[key],motion?n*1000:n);
    }
    for(const wrong of ['',0,-1,'NaN','Infinity',...(motion?[0.4,0.51,10.1]:[1.1,3601])]){
      field.value=String(wrong);
      assert.throws(read,/请核对各环节时长/);
    }
  }
});
