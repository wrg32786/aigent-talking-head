// Anchor a sharp landscape panel over a uniformly scaled background.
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
// A static alpha ramp inside each exposed edge of the foreground. The background
// comes from wholeFit's full-source cover. Both streams keep the source aspect ratio.
function feather(input,output,W,H,tag,p) {
  const {fw,fh,dy}=p;
  const edges=[...(fw<W ? ['X','W-1-X'] : []),...(dy>0 ? ['Y'] : []),...(dy+fh<H ? ['H-1-Y'] : [])];
  if(!edges.length)return [`[${input}]null[${output}]`];
  const distance=edges.reduce((a,b)=>`min(${a},${b})`);
  const width=Math.max(2,Math.round(Math.min(fw,fh)*.035));
  return [
    `nullsrc=s=${fw}x${fh}:r=24,trim=end_frame=1,format=gray,geq=lum='255*min(1,${distance}/${width})'[edge${tag}]`,
    `[${input}][edge${tag}]alphamerge[${output}]`
  ];
}
module.exports={layout,feather};
