// Classic and Twin Towers share the opening budget. Only the classic game can
// later redistribute permanent points or award a separate bonus.
(function(root){
  'use strict';
  const initial=Object.freeze({power:3,speed:3,load:4});
  const stats=Object.freeze(Object.keys(initial));
  const cn=Object.freeze({power:'武力',speed:'速度',load:'负重'});
  const points=stats.reduce((sum,k)=>sum+initial[k],0);

  // Validate the entire allocation before either engine changes a player.
  function allocationError(d,{total=points,extra=false,brief=false}={}){
    if(stats.some(k=>!Number.isSafeInteger(d[k])||d[k]<0||(brief&&d[k]>total))){
      return brief?'属性须为 0～'+total+' 的整数':'属性须为非负整数';
    }
    if(!extra&&d.speed<1)return brief?'速度至少 1 点':'每轮必须移动，请至少保留 1 点速度';
    if(!brief)for(const k of stats){
      const max=total-Number(!extra&&k!=='speed');
      if(d[k]>max)return cn[k]+'最多可分配 '+max+' 点';
    }
    if(stats.reduce((sum,k)=>sum+d[k],0)!==total)return '请分完 '+total+' 点';
    return '';
  }

  const api=Object.freeze({initial,stats,cn,points,allocationError});
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.EscapeGenes=api;
})(globalThis);
