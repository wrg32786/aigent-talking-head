// Compose a tracked landscape subject and find a quiet caption band inside the sharp crop.
// In: source dimensions, subject measurements and the portrait export dimensions.
// Out: a uniform source scale, crop, sharp foreground bounds and caption room.
'use strict';
const landscape=require('./landscape-panel.cjs');
const even=v=>Math.max(2,Math.floor(v/2)*2);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function compose(n,W,H){
  const {w,h,box,guard=box}=n,cover=Math.max(W/w,H/h);
  // At 360 viewing pixels wide, 3x export enlargement is native detail.
  // Low-detail subjects keep the existing conservative enlargement.
  const maxScale=n.focusDetail>=32 ? W/360 : 1.6;
  const [l,t,r,b]=guard.map(v=>clamp(v,0,1));
  const scale=Math.min(maxScale,cover,W*.97/((r-l)*w),H*.97/((b-t)*h));
  const sw=even(w*scale),sh=even(h*scale),fw=Math.min(W,sw),fh=Math.min(H,sh);
  const crop=(lo,hi,size,span)=>2*Math.round(clamp((lo+hi)*size/2-span/2,0,size-span)/2);
  const x=crop(l,r,sw,fw),y=crop(t,b,sh,fh);
  const placed=landscape.layout({sw,sh,fw,fh,x,y},W,H,n.edges);
  const {panel}=placed, height=(box[3]-box[1])*sh/H;
  const left=(W-fw)/2,top=panel.dy,grid=n.quiet;
  if(grid?.length && grid[0]?.length){
    const halfW=Math.min(.22*W,.42*fw),halfH=.035*H;
    let best=null;
    for(let cy=top+halfH+4;cy<top+fh-halfH;cy+=H/40){
      if(cy-halfH<.12*H || cy+halfH>.77*H)continue;
      for(let cx=left+halfW+8;cx<left+fw-halfW;cx+=W/40){
        if(cx-halfW<W*.06 || cx+halfW>W*.89)continue;
        const sx=(x+cx-left)/sw,sy=(y+cy-top)/sh;
        const x0=sx-halfW/sw,x1=sx+halfW/sw,y0=sy-halfH/sh,y1=sy+halfH/sh;
        let cost=0,count=0;
        for(const [iy,row] of grid.entries())for(const [ix,v] of row.entries()){
          if((ix+1)/row.length<x0 || ix/row.length>x1 || (iy+1)/grid.length<y0 || iy/grid.length>y1)continue;
          cost+=v;count++;
        }
        const overlap=Math.max(0,Math.min(x1,r)-Math.max(x0,l))*
          Math.max(0,Math.min(y1,b)-Math.max(y0,t));
        const score=cost/Math.max(1,count)+150*overlap/((x1-x0)*(y1-y0));
        if(!best || score<best.score)best={score,cx,cy};
      }
    }
    if(best)placed.room=[(best.cx-halfW)/W,(best.cy-halfH)/H,2*halfW/W,2*halfH/H];
  }
  return {...placed,contain:true,cover,scale,maxScale,subjectHeight:height,
    complete:guard.every((v,i)=>i<2?v>.003:v<.997),blurArea:1-fw*fh/(W*H)};
}
module.exports={compose};
