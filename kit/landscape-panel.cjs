// Extend the near edge of a landscape clip around its sharp foreground.
// In: the measured crop, edge detail and the vertical output dimensions.
// Out: panel placement, caption room and ffmpeg filters shared by local and worker assembly.
'use strict';
const even = n => 2*Math.floor(n/2);
function layout(panel,W,H,edges) {
  const spare = H-panel.fh;
  // Preserve the ground. When the lower edge is quieter, let a little more of
  // that edge continue down. Reserve enough room for small type above the app UI.
  const lowerQuiet = edges && edges.bottom < edges.top;
  const bottom = even(Math.min(spare*(lowerQuiet ? .28 : .15),H*(lowerQuiet ? .08 : .055)));
  const dy = spare-bottom;
  const band = Math.min(.09*H, panel.fh*.18);
  const center = Math.min(dy+panel.fh-band/2,Math.max(dy+panel.fh*2/3+band*.18,Math.min(H*.75,dy+panel.fh*.79)));
  return {panel:{...panel,dy,landscape:true},room:[(W-panel.fw*.85)/(2*W),(center-band/2)/H,panel.fw*.85/W,band/H]};
}
function filters(input,output,W,H,tag,p) {
  const {sw,sh,fw,fh,x,y,dy}=p, bottom=H-fh-dy;
  const left=even((W-fw)/2), right=W-fw-left;
  const sides=fw===W ? '' : `,pad=${W}:${fh}:${left}:0,fillborders=left=${left}:right=${right}:mode=smear`;
  const fg=`[${input}]format=yuv420p,scale=${sw}:${sh},crop=${fw}:${fh}:${x}:${y}${sides},setsar=1`;
  if(!dy && !bottom)return [fg+`[${output}]`];
  const bands=[],parts=[];
  if(dy)bands.push(['top',dy,0]);
  if(bottom)bands.push(['foot',bottom,fh-Math.max(2,even(fh*.075))]);
  parts.push(fg+`,split=${bands.length+1}[pic${tag}]`+bands.map(([id])=>`[${id}${tag}]`).join(''));
  for(const [id,h,y0] of bands){
    const shade=id==='foot' ? ",geq=lum='lum(X,Y)*(1-0.10*Y/H)':cb='cb(X,Y)':cr='cr(X,Y)'" : '';
    const edge=Math.max(2,even(fh*(id==='top' ? .15 : .075)));
    const strip=`[${id}${tag}]crop=${W}:${edge}:0:${y0},vflip,scale=${W}:${h},setsar=1`;
    if(id==='top'){
      // Diffuse the distant edge gradually and keep the join continuous.
      parts.push(strip+`,split[near${tag}][far${tag}]`,
        `[far${tag}]gblur=sigma=${Math.round(W*.045)}[soft${tag}]`,
        `[soft${tag}][near${tag}]blend=all_expr='A*(1-Y/H)+B*Y/H'[topout${tag}]`);
    }else parts.push(strip+`,format=yuv420p${shade}[footout${tag}]`);
  }
  parts.push((dy?`[topout${tag}]`:'')+`[pic${tag}]`+(bottom?`[footout${tag}]`:'')+`vstack=inputs=${bands.length+1},format=yuv420p,setsar=1[${output}]`);
  return parts;
}
module.exports={layout,filters};
