// Project hand rectangles with the existing face track through crops and splits.
// In: the projected face and its sampled hand rectangles relative to the face.
// Out: picture-coordinate obstacles for caption placement.
(function(root,make){if(typeof module==='object' && module.exports) module.exports=make(); else root.CaptionSubject=make();})(this,()=>{
  function zones(track,t){
    if(!track)return [];
    const i=Math.max(0,Math.min(track.zones.length-1,Math.round(t*track.fps)));
    const face=track.zones[i];
    if(!face)return [];
    const [x,y,r,b]=face;
    return [{x0:x,y0:y,x1:r,y1:b},...(track.hands?.[i]||[]).map(([l,top,right,foot])=>({
      x0:x+l*(r-x),y0:y+top*(b-y),x1:x+right*(r-x),y1:y+foot*(b-y)
    }))];
  }
  return {zones};
});
