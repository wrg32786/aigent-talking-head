// Estimate the stem width from the interior distance distribution of the glyphs.
// In: RGBA glyph pixels, width and height. Uses the same three-pixel chamfer
// distance and upper quartile as fontmatch.stroke_ratio on reference frames.
// Out: the representative stem width in pixels, or zero for an empty mask.
(function(root,make){if(typeof module==='object' && module.exports) module.exports=make(); else root.StemWeight=make();})(this,()=>{
  function pixels(data,w,h) {
    const d=new Float32Array(w*h), straight=.955, diagonal=1.3693;
    for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++){
      const i=y*w+x;
      if(data[i*4+3]>128) d[i]=Math.min(d[i-1]+straight,d[i-w]+straight,d[i-w-1]+diagonal,d[i-w+1]+diagonal);
    }
    const inside=[];
    for(let y=h-2;y>0;y--) for(let x=w-2;x>0;x--){
      const i=y*w+x;
      if(!d[i]) continue;
      d[i]=Math.min(d[i],d[i+1]+straight,d[i+w]+straight,d[i+w-1]+diagonal,d[i+w+1]+diagonal);
      inside.push(d[i]);
    }
    inside.sort((a,b)=>a-b);
    return inside.length ? 2*inside[Math.floor(.75*(inside.length-1))]/.75 : 0;
  }
  function ratio(brush,base){return brush>0 && base>0 ? brush/base : 1;}
  return {pixels,ratio};
});
