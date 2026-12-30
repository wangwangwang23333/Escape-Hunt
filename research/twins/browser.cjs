// Optional browser smoke test. Requires Playwright and a local Chromium.
const path=require('node:path'),url=require('node:url'),assert=require('node:assert/strict');
const {chromium}=require(require.resolve('playwright',{paths:[process.cwd()]}));
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
try{
const target=url.pathToFileURL(path.resolve(process.argv[2]||path.join(__dirname,'table.html'))).href;
const errors=[],page=await b.newPage();
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(4500);
for(const [width,height] of [[320,568],[390,844],[430,920],[768,1024],[851,768],[1366,768]]){
 await page.setViewportSize({width,height});await page.goto(target);
 const check=async s=>{assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,'overflow '+width+' '+s);};
 const room=id=>page.click('[data-room='+id+']'),act=a=>page.click('[data-act='+a+']');
 await check('open');await room('E61');
 assert.equal(await page.innerText('.carried'),'负重 0/2');
 assert.equal(await page.locator('#board .fixture use').count(),48);
 assert.equal(await page.locator('.bridge.on .truss').count(),4);
 assert.equal(await page.locator('#board.preview .route').count(),7);
 assert.equal(await page.locator('#board.preview .bridge.transit').count(),1);
 assert.equal(await page.locator('#board .tag.seen').count(),0);
 await page.evaluate(()=>{
  for(const node of document.querySelectorAll('.room')){
   const use=node.querySelector('use'),name=node.querySelector('.name');
   if(!document.getElementById(use.getAttribute('href').slice(1)))throw Error('unknown sprite');
   if(name.scrollWidth>name.clientWidth+1)throw Error('long label '+name.textContent);
   if(node.getBoundingClientRect().height<41)throw Error('short tap target');
  }
 });
 assert.equal(await page.isChecked('#use'),false);
 assert.equal(await page.isDisabled('[data-act=act]'),true);
 await page.check('#use');await page.selectOption('#take',{index:2});await check('gear');
 assert.equal(await page.locator('#board.walk .route').count(),7);
 if(process.env.CAPTURE_DIR&&[390,1366].includes(width))await page.screenshot({path:path.join(process.env.CAPTURE_DIR,'fog-'+width+'.png'),fullPage:true});
 assert.equal(await page.isDisabled('[data-act=act]'),false);
 await page.uncheck('#use');assert.equal(await page.locator('#take').count(),0);
 await page.check('#use');assert.equal(await page.inputValue('#take'),'');
 await room('W53');
 assert.match(await page.innerText('.info'),/先在此战斗，幸存后搭船到 E41/);
 assert.match(await page.innerText('.info'),/东餐厅/);
 await page.selectOption('#bridge','4');assert.match(await page.innerText('.info'),/西餐厅/);
 await act('act');assert.match(await page.innerText('#state'),/E41/);
 await act('next');assert.match(await page.innerText('#state'),/E41/);
 await act('demo');await act('run');assert.match(await page.innerText('.routewords'),/E41/);
 await check('review');
 await act('gear');
 assert.equal(await page.locator('[data-spawn]').count(),6);
 await page.click('[data-spawn=E62]');
 assert.equal(await page.inputValue('[name=start]'),'E62');
 assert.equal(await page.getAttribute('[data-spawn=E62]','aria-pressed'),'true');
 await page.click('[data-spawn=W32]');
 await page.click('#more-settings > summary');await page.uncheck('[name=gear]');assert.equal(await page.isVisible('#loadout'),false);
 await page.check('[name=gear]');await page.selectOption('[name=item]','cloak');assert.match(await page.innerText('#loadout-note'),/4 点/);
 await check('settings');
 assert.equal(await page.isChecked('[name=oneCoin]'),true);
 assert.equal(await page.evaluate(()=>{const dialog=document.querySelector('dialog');return dialog.scrollWidth<=dialog.clientWidth}),true);
 await page.click('[data-act=minusGene][data-stat=strength]');
 assert.equal(await page.isDisabled('#settings button[type=submit]'),true);
 assert.match(await page.innerText('#gene-left'),/剩余 1/);
 await page.click('[data-act=plusGene][data-stat=load]');
 assert.equal(await page.inputValue('[name=load]'),'3');
 await page.click('[data-build="3-5-2"]');
 assert.equal(await page.inputValue('[name=speed]'),'5');
 assert.equal(await page.isDisabled('#settings button[type=submit]'),false);
 await page.fill('#gene-speed','0');
 assert.ok(await page.isDisabled('#settings button[type=submit]'));
 await page.click('[data-build="4-4-2"]');
 await act('sample');await check('sample');
 const sample=await page.innerText('#action h2');assert.match(sample,/58362.*第 9 名/);console.log(width+'px',sample);
 await page.click('[data-i="3"]');assert.match(await page.innerText('#action'),/西码头/);
 await page.selectOption('#seat','2');assert.match(await page.innerText('#action'),/2 号行动/);
 // Play through a first-round gas vote and a private stock check with a pending bid.
 await page.evaluate(()=>{
  const q=s=>document.querySelector(s),check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const act=a=>q('[data-act='+a+']').click(),room=k=>q('[data-room='+k+']').click();
  const set=(id,n)=>{const el=q('#'+id);el.value=n;el.dispatchEvent(new Event('change',{bubbles:true}))};
  const advance=()=>{act('act');act('next')};
  act('gear');
  const form=q('#settings'),f=form.elements;
  check(f.mask.checked&&!f.auction.checked&&q('#scout-option').hidden,'sample must not replace setup');
  f.auction.click();
  check(!f.engineer.checked&&!q('#scout-option').hidden&&f.scout.checked&&f.economy.checked,'auction toggle');
  f.engineer.click();
  check(!f.auction.checked&&q('#scout-option').hidden,'engineer toggle');
  f.auction.click();
  // Find a deterministic run where W4 is gassed and the pharmacy has not run out by round four.
  const settings={n:6,start:'W32',speed:4,engineer:false,auction:true,economy:false,scout:true,mask:true,gear:false,power:false,dynamic:false,ferry:false,gas:true};
  let seed;
  for(let s=1;s<=100;s++){
   const g=Twins.create({...settings,seed:s});
   Twins.step(g,{to:'W43',vote:'W4'});
   if(g.ended||!Twins.view(g).gas.includes('W4')||!Twins.view(g).me.maskUntil)continue;
   Twins.step(g,{to:'W41'});
   if(g.ended)continue;
   Twins.step(g,{to:'W42'});
   if(Twins.view(g).canScout.includes('W23')){seed=s;break}
  }
  check(seed,'no available test seed');
  for(const [key,value] of Object.entries({...settings,seed})){
   if(typeof value==='boolean')f[key].checked=value;
   else f[key].value=value;
  }
  form.requestSubmit();
  room('W43');check(q('.info').textContent.includes('防毒口罩'),'shelter benefit');
  set('vote','W4');advance();
  check(q('#state').textContent.includes('防毒口罩 ×1'),'mask held');
  check(!q('#bridge')&&q('#level')&&q('#bid').disabled,'only pooled bidding');
  room('W41');check(q('.info').textContent.includes('将消耗防毒口罩'),'gas preview');advance();
  check(!q('#state').textContent.includes('防毒口罩')&&!q('#level'),'single charge');
  room('W42');check(q('.info').textContent.includes('−2 血'),'mask spent');advance();
  room('W23');const level=q('#level').options[1].value;
  set('level',level);set('bid',10);
  check(q('#bid').value==='10'&&q('#action').textContent.includes('无法查库存'),'max bid warns about stock check');
  act('scout');check(q('.wallet').textContent==='7 金币','stock check price');
  check(q('#level').value==='0'&&q('#bid').disabled&&q('#action').textContent.includes('出价已清空'),'invalid pledge cleared');
  const result=q('.scouting b').textContent;
  check(result.includes('西药房')&&!q('[data-act=scout]'),'visible scout result');
  set('level',level);set('bid',7);room('W43');
  check(q('.scouting b').textContent===result&&q('#bid').value==='7','scout and bid survive reselection');
  room('W23');act('act');
  check(!q('.scouting')&&!q('#bid'),'orders cleared');
  check(!document.querySelector('main').innerText.match(/undefined|NaN/),'invalid text');
 });
 await check('funding and scout');
 await page.evaluate(()=>{
  const q=s=>document.querySelector(s),check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const act=a=>q('[data-act='+a+']').click(),room=k=>q('[data-room='+k+']').click();
  const set=(id,n)=>{const el=q('#'+id);el.value=n;el.dispatchEvent(new Event('change',{bubbles:true}))};
  const advance=()=>{act('act');act('next')};
  const cfg={n:6,start:'W32',speed:4,engineer:false,auction:true,economy:true,scout:true,mask:true,gear:true,power:false,dynamic:false,ferry:true,gas:true};
  let seed;
  for(let s=1;s<=99;s+=2){
   const g=Twins.create({...cfg,seed:s});
   Twins.step(g,{to:'W22'});
   if(g.ended)continue;
   Twins.step(g,{to:'W32'});
   if(!g.ended&&Twins.view(g).canScout.includes('W23')){seed=s;break}
  }
  check(seed,'no scouting seed');
  const start=()=>{
   act('gear');const f=q('#settings');
   for(const [k,x] of Object.entries({...cfg,seed})){
    if(typeof x==='boolean')f.elements[k].checked=x;
    else f.elements[k].value=x;
   }
   f.requestSubmit();
  };
  start();check(q('.wallet').textContent==='6 金币'&&document.querySelectorAll('#board .bounty').length===2,'economy start');
  act('wallet');check(q('#contents').textContent.includes('赚金币')&&q('#contents').textContent.includes('叫船'),'wallet help');act('close');
  room('W53');set('service','boat');check(q('.info').textContent.includes('叫船'),'reverse ferry');
  room('W22');check(q('#service').value==='','clear on move');
  set('service',q('#service option[value^="order:"]').value);
  check(q('.service').textContent.includes('替换'),'replacement warning');advance();
  check(q('.wallet').textContent==='2 金币','order charged');
  act('wallet');check(q('#contents').textContent.includes('-4'),'wallet history');act('close');
  room('W23');set('level',4);set('bid',2);set('service','rush');
  check(!q('#bid')&&q('#action').textContent.includes('出价已清空'),'service clears high bid');
  act('act');
  start();room('W22');advance();room('W32');advance();room('W23');
  set('service',q('#service option[value^="order:"]').value);act('scout');
  check(q('#action').textContent.includes('消费已清空')&&q('#service').value==='','scout clears service');
  act('wallet');check(q('#contents').textContent.includes('查库存')&&q('#contents').textContent.includes('-3'),'instant scout payment');act('close');
  act('gear');act('wallet-demo');
  check(q('#seat')&&q('.wallet'),'wallet demo');
  set('seat',2);act('wallet');
  check(q('#modalTitle').textContent.includes('2 号')&&!q('#contents').textContent.includes('第 2 轮'),'replay wallet scoped to seat and round');
  act('close');
  check(!q('main').innerText.match(/undefined|NaN/),'wallet display');
 });
 await check('bounties and services');
}
await page.goto(target);
const stats=await page.evaluate(()=>{
const q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],click=s=>q(s).click(),act=a=>click('[data-act='+a+']'),pick=id=>click('[data-room='+id+']'),check=(a,b)=>{if(!a)throw Error(b)},txt=s=>q(s).textContent;
function set(el,value){el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))}
let results={games:0,actions:0,gears:0,markets:0,boats:0,replays:0};
for(let i=0;i<64;i++){
 act('gear');let f=q('#settings');for(let [j,k] of ['gas','dynamic','engineer','power','gear','ferry'].entries())f.elements[k].checked=!!(1<<j & i);
 f.elements.item.value=['rope','cloak','whistle','flask'][i%4];f.elements.seed.value=9870+i;f.elements.n.value=[14,8,10,6][i%4];f.elements.speed.value=3+i%3;f.elements.strength.value=5-i%3;f.elements.load.value=2;f.requestSubmit();
 check(all('.room').length===48,'room count');
 check(!!q('.slot')===!!(i&16),'slot '+i);
 check(!!q('.dockout')===!!(i&32),'ferry '+i);
 check(q('[data-room=W21]').classList.contains('plain')===!(i&16),'market '+i);
 for(let k=0;k<6;k++){
   const rooms=all('.room.available');
   const next= i%3===0&&q('.hook')||q('.dockout.available')||q('[data-room=W21].available')||rooms[(i+3*k)%rooms.length];
   if(next.matches('.dockout'))results.boats++;
   next.click();
   if(q('#use')){click('#use');results.gears++}
   if(q('#take')){set(q('#take'),q('#take').options[1].value);results.markets++}
   for(let id of ['#bridge','#vote','#keep'])if(q(id))set(q(id),q(id).options[1].value);
   check(!q('[data-act=act]').disabled,'invalid target '+next.dataset.room);
   act('act');results.actions++;if(q('[data-act=next]'))act('next');else break;
 }
 check(!!q('[data-act=review]'),'no report '+i);act('review');act('forward');results.replays++;
 check(!txt('main').match(/undefined|NaN|雾港|引潮哨|鸣钟楼|联调/),'bad text');results.games++;
}
act('gear');act('sample');click('[data-i="2"]');act('redo');act('retry');check(txt('#state').includes('03'),'wrong retry');results.retry='ok';return results;});console.log(stats);
await page.goto(target+'#903');
await page.reload();
assert.match(await page.innerText('#action'),/支持 7 层 7 金币/);
for(const action of ['redo','retry'])await page.click('[data-act='+action+']');
await page.click('[data-room=W63]');
await page.selectOption('#level','7');
assert.match(await page.innerText('#action'),/新增可达 .*东仓库/);
await page.check('#use');
await page.selectOption('#bid','7');
await page.selectOption('#vote','W1');
for(const action of ['act','next'])await page.click('[data-act='+action+']');
await page.click('[data-room=E71]');
assert.match(await page.innerText('.info'),/将消耗防毒口罩/);
await page.click('[data-act=scout]');
assert.match(await page.innerText('.scouting'),/水、粮/);
await page.goto(target+'#wallet');
await page.reload();
await page.click('[data-act=wallet]');
assert.match(await page.innerText('#contents'),/金币收支/);
await page.setViewportSize({width:390,height:844});
await page.goto(target+'#coins');
await page.reload();
assert.equal(await page.innerText('.wallet'),'6 金币');
assert.equal(await page.locator('#board .bounty').count(),2);
await page.click('[data-room=W23]');
await page.selectOption('#service','rush');
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
if(process.env.CAPTURE_DIR)await page.screenshot({path:path.join(process.env.CAPTURE_DIR,'coins-phone.png'),fullPage:true});
await page.goto(target+'#balance');
await page.reload();
await page.click('[data-room=W61]');
assert.match(await page.innerText('.info'),/1 枚纪念币.*1 血/);
await page.click('[data-room=E41]');
assert.match(await page.innerText('.info'),/可花 3 金币叫船.*西码头.*下轮可达/);
await page.selectOption('#service','boat');
assert.match(await page.innerText('.info'),/已选叫船.*水粮照交/);
await page.click('[data-room=E61]');
await page.check('#use');
await page.evaluate(()=>document.activeElement.blur());
for(const [width,height] of [[320,568],[390,844],[768,1024],[851,768],[1366,768],[1440,900]]){
 await page.setViewportSize({width,height});
 await page.waitForFunction(()=>document.querySelector('#trail').children.length===6);
 const bounds=await page.evaluate(()=>({
  width:document.documentElement.scrollWidth, bottom:document.querySelector('.map').getBoundingClientRect().bottom
 }));
 assert.equal(bounds.width,width);
 assert.ok(bounds.bottom<=height,'whole board '+width+'px, bottom '+bounds.bottom);
 if(process.env.CAPTURE_DIR)await page.screenshot({path:path.join(process.env.CAPTURE_DIR,'map-'+width+'.png'),animations:'disabled'});
}
await page.click('[data-act=gear]');
assert.equal(await page.isChecked('[name=oneCoin]'),true);
await page.click('#more-settings > summary');await page.uncheck('[name=oneCoin]');
await page.click('#settings button[type=submit]');
await page.click('[data-room=W61]');
assert.match(await page.innerText('.info'),/2 枚纪念币.*2 血/);
await page.goto(target+'#wallet');await page.reload();
await page.click('[data-i="4"]');
assert.ok(await page.locator('.gassed .mist').count()>0);
assert.ok(await page.locator('.room .tag.seen').count()>0);
assert.ok(await page.locator('.bridge.transit.built .truss').count()>0);
if(process.env.CAPTURE_DIR)await page.screenshot({path:path.join(process.env.CAPTURE_DIR,'map-replay.png'),animations:'disabled'});
await page.setViewportSize({width:390,height:844});
await page.goto(target+'#build');
await page.reload();
assert.ok(await page.isVisible('#settings'));
assert.ok(await page.isChecked('[name=auction]'));
assert.ok(await page.isChecked('[name=oneCoin]'));
if(process.env.CAPTURE_DIR)await page.screenshot({path:path.join(process.env.CAPTURE_DIR,'points.png'),animations:'disabled'});
await page.click('[data-build="4-3-3"]');
await page.click('#settings [type=submit]');
assert.equal(await page.innerText('.carried'),'负重 0/3');
assert.match(await page.innerText('.stats'),/武力\s*4\s*移动\s*3/);
await page.click('[data-act=gear]');
await page.fill('#gene-strength','0');
await page.fill('#gene-speed','10');
await page.fill('#gene-load','0');
assert.match(await page.innerText('#gene-note'),/负重为 0/);
await page.click('#settings [type=submit]');
await page.click('[data-room=W23]');
assert.match(await page.innerText('.info'),/立即丢弃/);
assert.equal(await page.locator('#keep').count(),0);
await page.click('[data-act=act]');
assert.equal(await page.innerText('.carried'),'负重 0/0');
await page.click('[data-act=next]');
await page.click('[data-act=demo]');await page.click('[data-act=run]');
await page.click('#action [data-act=rank]');
assert.deepEqual((await page.locator('.scores .me td').allTextContents()).slice(-3),['0','10','0']);
await page.click('[data-act=close]');
await page.click('[data-i="0"]');
await page.click('[data-act=redo]');await page.click('[data-act=retry]');
assert.equal(await page.innerText('.carried'),'负重 0/0');
assert.match(await page.innerText('.stats'),/武力\s*0\s*移动\s*10/);
// A real shadow turn. The path goes down the outer column, which a living player cannot take.
await page.goto(target+'#shadow');await page.reload();
assert.match(await page.innerText('#state'),/E53.*停尸间/s);
assert.equal(await page.locator('#vote,#take,#bridge,#service,#use').count(),0);
await page.click('[data-room=E23]');
assert.match(await page.innerText('#action'),/3 步可达/);
assert.equal(await page.locator('#board.shade .route').count(),3);
assert.match(await page.innerText('.info'),/复活/);
if(process.env.CAPTURE_DIR)await page.screenshot({path:path.join(process.env.CAPTURE_DIR,'shadow.png'),animations:'disabled'});
await page.click('[data-act=act]');
assert.match(await page.innerText('#action'),/在 E23 复活/);
await page.click('[data-act=next]');
assert.match(await page.innerText('#state'),/复活保护/);
await page.click('[data-room=E53]');
assert.equal(await page.isDisabled('[data-act=act]'),true);
await page.click('[data-act=demo]');await page.click('[data-act=run]');
await page.click('[data-i="2"]');
assert.match(await page.innerText('.routewords'),/E43.*E53/);
await page.click('[data-i="3"]');
assert.match(await page.innerText('.routewords'),/E53 → E43 → E33 → E23/);
await page.click('[data-act=redo]');await page.click('[data-act=retry]');
assert.match(await page.innerText('#state'),/暗影/);
await page.click('[data-act=gear]');
await page.click('[data-spawn=E22]');
await page.fill('[name=seed]','20261231');
await page.click('#more-settings > summary');
await page.selectOption('[name=item]','cloak');
await page.click('#settings [type=submit]');
assert.match(await page.innerText('.info'),/多人房 E22、W72/);
assert.equal(await page.innerText('[data-room=W72] .shared'),'多人');
await page.click('[data-room=E31]');
assert.equal(await page.isChecked('#use'),true);
await page.uncheck('#use');
assert.equal(await page.isChecked('#use'),false);
await page.click('[data-act=gear]');
await page.click('[data-act=shade-demo]');
assert.match(await page.innerText('#state'),/E53.*停尸间/s);
assert.deepEqual(errors,[]);console.log('Opening, builds, replay and shadow passed');
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
