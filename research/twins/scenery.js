// Inline pixel art, drawn in a 64 x 34 room. Every motif is reusable at phone size.
const TowerArt=(()=>{
'use strict';
const ink='#0d1227',white='#fff4d5',blue='#80e6ff',teal='#62ffd6',gold='#ffcb69',coral='#ff757f',pink='#ff85cf',steel='#557492',snow='#bddeed';
const box=(x,y,w,h,c,attr='')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'" '+attr+'/>';
const line=(d,c,w=1)=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+w+'"/>';
const shape=(d,c)=>'<path d="'+d+'" fill="'+c+'"/>';
const group=(xy,data)=>'<g transform="translate('+xy+')">'+data+'</g>';
const times=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
const cross=(x,y,c)=>box(x+3,y,4,10,c)+box(x,y+3,10,4,c);
const drop=(x,y)=>group(x+' '+y,shape('M4 0h2v3h2v3h2v6H8v2H2v-2H0V6h2V3h2Z',blue)+box(2,7,2,4,white));
const crate=(x,y,w=14,c='#cd7844')=>group(x+' '+y,
 box(0,0,w,12,ink)+box(1,1,w-2,10,c)+box(2,3,w-4,6,'#794334')+box(1,1,w-2,2,'#ffd08a')+
 shape('M2 3h3l7 6H9zM9 3h3L5 9H2z','#e99254')+box(1,9,w-2,1,'#f7ae5f'));
const unit=(x,y,c,lit)=>group(x+' '+y,box(0,0,11,22,ink)+box(1,1,9,20,c)+box(2,2,7,2,lit)+
 times(3,i=>box(2,6+4*i,7,3,'#172438')+box(3,6+4*i,2,1,lit)+box(7,7+4*i,2,1,teal)));
const screen=(x,y,c)=>group(x+' '+y,box(0,0,17,11,ink)+box(1,1,15,8,'#245574')+box(2,2,13,6,c)+
 box(5,11,7,2,'#263956')+box(3,13,11,1,steel));
const stand=(x,y,w,c)=>box(x,y,w,3,ink)+box(x+1,y,w-2,1,c)+box(x+2,y+3,w-4,31-y,'#273448')+
 box(x+4,y+3,w-8,2,'#141a32')+box(x+4,y+6,w-8,1,'#496179');
const bottle=(x,y,c)=>box(x+1,y,4,2,white)+box(x,y+2,6,7,c)+box(x,y+4,6,3,'#fbede2');
const art={
 depot:crate(10,19)+crate(24,19)+crate(17,7)+crate(39,19)+box(41,19,10,2,blue)+box(44,19,3,6,snow),
 pharmacy:stand(8,22,48,teal)+box(10,7,16,14,'#1f745f')+box(11,8,14,12,'#1dae85')+cross(13,9,white)+
  box(31,7,19,2,steel)+box(31,20,19,2,steel)+bottle(33,11,coral)+bottle(42,11,teal)+box(23,24,18,3,teal),
 surgery:box(23,4,18,14,'#8d283f')+box(24,5,16,12,'#ef5463')+cross(27,6,white)+
  box(10,16,3,15,steel)+box(12,21,34,5,snow)+box(13,18,10,4,white)+box(25,20,21,5,'#50d9c4')+box(22,26,3,5,steel)+box(42,26,3,5,steel)+
  box(49,18,2,13,snow)+box(48,10,9,9,ink)+box(49,11,7,6,teal)+line('M49 14h2v2h2v-4h1v2h2',ink),
 pilot:box(9,26,46,5,'#2f4c69')+box(11,27,42,2,blue)+times(3,i=>group((10+i*13)+' 6',
  shape('M0 0h7l10 9-10 9H0l9-9z',[blue,teal,white][i]))),
 sync:unit(6,9,steel,blue)+unit(47,9,steel,blue)+screen(24,7,teal)+line('M27 12h3v-2h2v4h2v-2h4',ink,1.5)+
  stand(19,22,27,blue)+box(24,25,3,2,coral)+box(29,25,9,2,teal),
 water:times(2,i=>group((13+24*i)+' 5',box(1,1,14,24,'#386a97')+box(2,3,12,18,'#19496c')+box(0,0,16,3,blue)+box(0,22,16,3,snow)+drop(3,5))),
 forge:shape('M18 31V14h4V8h20v6h4v17z','#6b4350')+box(23,3,6,7,steel)+box(36,2,5,7,steel)+
  box(23,13,18,16,ink)+box(25,15,14,12,'#cc4f27')+shape('M25 27v-7l4 3 2-9 4 8 4-5v10z',gold)+box(28,24,7,3,white)+
  times(3,i=>box(8,28-3*i,8,2,gold)+box(17,29,5,2,gold)+box(48,28-i*3,7,2,'#ffe087')),
 shelter:box(18,4,28,27,steel)+box(20,6,24,25,ink)+box(22,7,20,24,'#265468')+box(22,7,20,2,teal)+
  box(28,11,8,2,snow)+box(26,13,12,8,snow)+box(27,14,4,4,ink)+box(33,14,4,4,ink)+box(30,20,4,5,snow)+
  box(24,19,5,5,teal)+box(35,19,5,5,teal)+times(4,i=>box(23+i*5,28,3,2,teal)),
 market:box(10,9,44,22,'#833e62')+box(13,12,38,16,'#44274c')+stand(8,23,48,pink)+box(24,18,8,5,gold)+box(34,17,9,6,teal)+
  times(7,i=>box(11+i*6,5,6,7,i%2?white:'#fa5e9d')+box(12+i*6,12,4,2,i%2?'#ffc18c':'#da3e79'))+
  box(15,15,5,6,gold)+box(44,15,5,6,gold)+box(15,25,34,2,'#cd407e'),
 parcel:box(9,10,19,21,'#a34c37')+box(10,8,17,3,coral)+box(12,14,13,3,ink)+box(15,22,7,6,white)+
  box(30,12,24,17,ink)+box(31,13,22,14,'#f6ad56')+box(32,14,20,11,white)+line('M32 15l10 7 10-7','#c86843',2),
 armory:box(10,6,44,23,'#293c59')+times(4,i=>box(11,8+i*6,42,2,ink))+
  shape('M9 13h9v-2h18V8h4v3h6v2h10v3H40l-3 8h-5l2-7h-7l-3 6h-5l2-7h-5l-7 3z',snow)+
  box(18,12,16,4,'#ea8256')+box(28,6,10,3,gold)+box(30,9,4,2,snow),
 vault:box(17,5,29,26,ink)+box(18,6,27,24,'#7896ae')+box(20,8,23,20,'#3b526b')+box(40,11,2,14,snow)+
  box(25,11,10,14,gold)+box(23,13,14,10,gold)+box(26,14,8,8,'#815134')+box(29,13,2,10,white)+box(25,17,10,2,white)+
  box(42,27,14,4,'#ffb94e')+box(44,23,9,4,gold)+box(43,27,12,1,white),
 canteen:times(3,i=>line('M'+(24+i*7)+' 12v-2l3-3V4',white,2))+box(17,15,30,3,white)+box(19,18,26,4,coral)+
  box(22,22,20,3,'#de564f')+box(26,25,12,3,snow)+box(12,28,40,2,gold)+line('M40 15l9-11M43 15l11-8',gold,2),
 dock:box(27,2,2,10,snow)+box(29,3,9,4,coral)+box(19,11,23,8,white)+box(21,13,19,4,'#2a5971')+
  shape('M9 19h45l-8 8H17z','#259aa7')+box(10,19,42,2,teal)+times(3,i=>box(8+i*17,28,14,2,blue))+box(23,23,7,2,white),
 food:times(3,i=>group((10+i*15)+' '+(i===1?5:11),box(1,5,13,15,'#b46c39')+box(3,2,9,16,'#ed9d4c')+box(2,1,11,4,'#ffd47a')+
  box(3,8,6,2,white)+box(6,12,6,2,white)))+box(16,27,32,3,'#fecc72'),
 stairs:times(7,i=>box(13+i*5,28-4*i,6,3,'#628199')+box(13+i*5,28-4*i,6,1,'#b2c4d9')+box(15+i*5,31-4*i,4,1,'#2f4968'))+
  line('M12 23l23-19','#6889a4',1.4)+box(12,22,2,7,steel),
 hall:box(19,6,26,25,'#36506b')+box(21,8,22,23,ink)+box(23,9,18,22,'#22344c')+box(31,9,2,22,ink)+box(26,5,12,2,'#8aa0b9')+box(24,16,4,6,ink)+box(36,16,4,6,ink),
 morgue:box(9,6,46,24,ink)+times(3,i=>group((11+14*i)+' 8',
  box(0,0,13,20,'#686294')+box(1,1,11,18,'#393756')+box(2,3,8,2,'#b4a7df')+box(4,12,5,2,snow)))+
  box(24,3,16,3,'#d4adff')+box(17,15,1,4,pink),
 shadow:shape('M18 30V13h3V8h4V5h14v3h4v5h3v17h-5v-4h-5v5h-8v-5h-5v4Z','#cdadff')+
  shape('M21 25V13h3V9h16v4h3v12h-5v-3h-5v6h-3v-6h-5v3Z','#8959d3')+
  box(24,13,16,7,ink)+box(26,14,4,4,white)+box(34,14,4,4,white)+box(13,19,3,3,pink)+box(48,11,3,3,teal),
 hero:shape('M24 3h16v3h4v4h2v10h-4v4h-2v8H24v-8h-3v-4h-3V9h3V6h3Z',ink)+box(23,6,18,16,white)+box(21,9,22,9,white)+
  box(24,9,17,9,'#185571')+box(25,10,14,4,blue)+box(26,10,6,2,'white')+box(23,21,18,7,'#ff803e')+box(20,22,3,7,gold)+
  box(41,22,3,7,gold)+box(29,22,6,6,white)+box(24,28,6,3,white)+box(34,28,6,3,white)
};
const defs=Object.entries(art).map(([k,d])=>'<symbol id="art-'+k+'" viewBox="0 0 64 34">'+d+'</symbol>').join('');
function sprite(k,cls='fixture'){
 return '<svg viewBox="0 0 64 34" aria-hidden="true" class="'+cls+'" shape-rendering="crispEdges"><use href="#art-'+k+'"/></svg>';
}
function skyline(){
 let seed=59;
 const rand=n=>((seed=seed*16807%2147483647)%n);
 const sky=times(130,()=>box(rand(900),rand(436),1+rand(2),2,rand(2)?'#a0dfff':'#ffeaa8'));
 const city=(y,c,lc)=>times(34,i=>{
   const x=28*i-15,w=17+rand(19),height=15+rand(y===510?185:110),top=y-height;
   return box(x,top,w,height,c)+box(x+3,top-6,w-10,10,c)+box(x+6,top-12,1,10,c)+
    times(Math.floor(height/8),j=>times(3,k=>rand(3)?'':box(x+3+k*6,top+8*j+2,3,3,rand(4)?lc:'#ff9c69')));
 });
 return '<svg class="skyline" aria-hidden="true" viewBox="0 0 900 640" preserveAspectRatio="none" shape-rendering="crispEdges">'+
  '<defs>'+defs+'<linearGradient id="night" x2="0%" y2="100%"><stop stop-color="#111a3c"/><stop offset=".45" stop-color="#364476"/><stop offset=".73" stop-color="#c46d76"/><stop offset=".85" stop-color="#ffa86b"/></linearGradient></defs>'+
  box(0,0,900,640,'url(#night)')+sky+
  times(21,i=>box(367+rand(130),55+rand(310),13+rand(55),2+rand(4),'#f192ac','opacity=".21"'))+
  city(510,'#433965','#aa7994')+city(542,'#1a2447','#7194c7')+box(0,542,900,98,'#162d4d')+
  times(275,i=>box(rand(900),544+rand(89),3+rand(30),1+rand(2),rand(4)?'#2d5872':'#dd9471','opacity=".63"'))+
  times(36,i=>box(432+rand(25),543+rand(84),4+rand(17),2,'#ffba7b','opacity=".48"'))+'</svg>';
}
function roof(side){
 const c=side==='W'?blue:'#ffaf64',iron='#182c44';
 const small=box(3,20,26,11,iron)+box(3,19,26,2,steel)+times(4,i=>box(6+5*i,22,2,6,'#0b172e'));
 return '<svg class="antenna" aria-hidden="true" viewBox="0 0 132 32" shape-rendering="crispEdges">'+
  small+group('28 -5',small)+group('28 0',small)+box(59,21,15,10,iron)+box(64,9,3,18,steel)+
  box(60,10,10,1,snow)+box(60,14,10,1,snow)+line('M81 31l9-26 9 26M84 22l9-7m-5 0l8 7',steel,2)+box(89,1,2,13,snow)+
  box(88,1,4,3,coral)+box(100,17,30,14,iron)+box(104,14,20,4,steel)+box(105,21,18,2,c)+box(108,25,12,1,c)+'</svg>';
}
function span(){
 return '<svg aria-hidden="true" viewBox="0 0 100 18" preserveAspectRatio="none" class="truss">'+
   box(0,1,100,16,'#10253b')+box(0,3,100,12,'currentColor','opacity=".19"')+
   line('M0 16L10 2 20 16 30 2 40 16 50 2 60 16 70 2 80 16 90 2 100 16M0 2H100M0 16H100','currentColor',2)+
   box(0,6,100,4,'#0d2139')+box(0,7,100,2,'currentColor')+'</svg>';
}
return {skyline,roof,span,sprite};
})();
