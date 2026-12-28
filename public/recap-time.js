// Shared by the slideshow and the room clock. The room only uses public
// text. Allow for a private room result even when the board omits that frame.
export function frameTime(text,detail=null){
  if(detail!==null)return Math.min(12500,6000+(text.length+detail.length)*80);
  return Math.min(10500,2750+text.length*82);
}
export function segmentTime(lines,from){
  return lines.slice(from).reduce((ms,text,j)=>{
    const i=from+j;
    return ms+(i===1||i===4?frameTime(text,'')+1400:frameTime(text))+(i===0?1300:0);
  },1800);
}
