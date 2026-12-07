// Fit the final, animated title ink inside the posting frame after all planner moves.
// In: transformed word boxes in 1080 by 1920 pixels, export safe area and tracked subject.
// Out: a single stable correction per title and a judge row from the drawn frames.
(function(root,make){if(typeof module==='object' && module.exports) module.exports=make(); else root.TitleSafe=make();})(this,()=>{
  const intersect = (a,b) => ({x0:Math.max(a.x0,b.x0),x1:Math.min(a.x1,b.x1),y0:Math.max(a.y0,b.y0),y1:Math.min(a.y1,b.y1)});
  const area = r=>Math.max(0,r.x1-r.x0)*Math.max(0,r.y1-r.y0);
  const union = (a,b)=>a?{x0:Math.min(a.x0,b.x0),y0:Math.min(a.y0,b.y0),x1:Math.max(a.x1,b.x1),y1:Math.max(a.y1,b.y1)}:b;
  const inside = (b,r,tol=0)=>b.x0>=r.x0-tol && b.x1<=r.x1+tol && b.y0>=r.y0-tol && b.y1<=r.y1+tol;
  const railHit = (b,c,tol)=>c && b.x1>c.x0+tol && b.y1>c.y0+tol;
  const bounds = (box,start,grid)=>start<1.5 && grid ? intersect(box,grid) : box;
  function fit(boxes, r, column, subject, clearHead=false) {
    if (!boxes.length || boxes.every(b=>inside(b,r) && !railHit(b,column,0) && !(clearHead && subject && area(intersect(b,subject))))) return null;
    const b=boxes.reduce(union,null), cx=(b.x0+b.x1)/2, cy=(b.y0+b.y1)/2;
    const rooms=column ? [r,{...r,x1:Math.min(r.x1,column.x0)},{...r,y1:Math.min(r.y1,column.y0)}] : [r];
    if(subject) for(const z of rooms.slice()) rooms.push({...z,y1:Math.min(z.y1,subject.y0)}, {...z,y0:Math.max(z.y0,subject.y1)}, {...z,x1:Math.min(z.x1,subject.x0)}, {...z,x0:Math.max(z.x0,subject.x1)});
    let best=null;
    for(const z of rooms){
      if(!area(z)) continue;
      const s=Math.min(1,(z.x1-z.x0)/(b.x1-b.x0),(z.y1-z.y0)/(b.y1-b.y0));
      const dx=Math.max(z.x0-(cx+(b.x0-cx)*s),Math.min(0,z.x1-(cx+(b.x1-cx)*s)));
      const dy=Math.max(z.y0-(cy+(b.y0-cy)*s),Math.min(0,z.y1-(cy+(b.y1-cy)*s)));
      const move=q=>({x0:cx+(q.x0-cx)*s+dx,x1:cx+(q.x1-cx)*s+dx,y0:cy+(q.y0-cy)*s+dy,y1:cy+(q.y1-cy)*s+dy});
      if(boxes.some(q=>railHit(move(q),column,.001) || clearHead && subject && area(intersect(move(q),subject))>.001)) continue;
      const newOverlap=subject && boxes.some(q=>area(intersect(move(q),subject))>area(intersect(q,subject))+1);
      const cost=(newOverlap?1e6:0)+(1-s)*1000+Math.hypot(dx,dy);
      if(!best || cost<best.cost) best={cx,cy,dx,dy,s,cost};
    }
    return best;
  }
  function room(rect,grid,start,shot) {
    const r=bounds(rect,start,grid);
    if(!shot) return r;
    const part=intersect(r,{x0:shot[0]*1080,y0:shot[1]*1920,x1:(shot[0]+shot[2])*1080,y1:(shot[1]+shot[3])*1920});
    return area(part)?part:r;
  }
  function entrance(rect,grid,start,shot,bottom,scale,pad,column) {
    const r=room(rect,grid,start,shot);
    const last=bottom>r.y0 ? Math.min(bottom,r.y1) : r.y1;
    return {x0:pad+r.x0*scale,x1:pad+r.x1*scale,y0:pad+r.y0*scale,y1:pad+last*scale,
      column:column && {x0:pad+column.x0*scale,y0:pad+column.y0*scale}};
  }
  function inkBox(q) {
    const {x,y,w,h}=q.box;
    let pad=0;
    for(const d of q.d || []) {
      const weight=Math.max(0,...(d.ink || []).map(layer=>layer[0] || 0));
      if(weight && d.m) pad=Math.max(pad,weight/2*Math.max(Math.hypot(d.m[0],d.m[1]),Math.hypot(d.m[2],d.m[3])));
    }
    return {x0:x-pad,x1:x+w+pad,y0:y-pad,y1:y+h+pad};
  }
  function correct(x,{rect,grid,column,face,measure,end,layout,xfBox}) {
    const shot=x.c[4].shotRoom, allowed=room(rect,grid,x.s,shot);
    layout.set(x.c,x);
    const boxes=[];
    for(let i=Math.ceil(x.s*24-1e-6);i/24<end;i++){
      for(const q of measure(x.c,i/24,1/255)){
        const b=inkBox(q);
        boxes.push({x0:b.x0-2,x1:b.x1+2,y0:b.y0-2,y1:b.y1+2});
      }
    }
    const k=fit(boxes,allowed,column,shot?null:face(x.s,end));
    if(!k) return;
    const prev=x.xf || {cx:k.cx,cy:k.cy,s:1,dx:0,dy:0};
    x.xf={...prev,s:prev.s*k.s,dx:(prev.cx+prev.dx-k.cx)*k.s+k.cx+k.dx-prev.cx,dy:(prev.cy+prev.dy-k.cy)*k.s+k.cy+k.dy-prev.cy};
    x.box=xfBox(x.raw,x.xf);
    x.action=x.action==='none'?'safe-area':x.action+'+safe-area';
  }
  function flags(words,rect,column,grid,tol=0) {
    return words.filter(q=>q.kind==='title' && q.box).flatMap(q=>{
      const [x,y,w,h]=q.box, b={x0:x*1080,y0:y*1920,x1:(x+w)*1080,y1:(y+h)*1920};
      return inside(b,bounds(rect,q.at,grid),tol) && !railHit(b,column,tol) ? [] : [{at:q.time??q.at,word:q.w,what:'“'+q.w+'” extends outside the safe title area'}];
    });
  }
  function judge(shown,rect,column,grid) {
    const at=shown.titleSafe ?? flags(shown.words,rect,column,grid,1.5);
    return {id:'title ink in safe area',ok:!at.length,ours:at.length?at.length+' title words outside the posting area':'Title ink inside the posting area',at,fix:'Fit the title after its last placement and entrance.'};
  }
  return {fit,room,entrance,inkBox,correct,flags,judge};
});
