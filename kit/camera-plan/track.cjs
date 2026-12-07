// Place title ink against the camera crop the effects renderer used on each frame.
// In: measured base-picture face/crown samples and sparse per-frame affine transforms.
// Out: face samples on the picture clock for all existing title-life and collision checks.
'use strict';
function project(track, camera) {
  if (!track?.zones?.length || !Object.keys(camera?.frames || {}).length) return track;
  const fps = camera.fps;
  const length = Math.max(Math.ceil(track.zones.length*fps/track.fps),Object.keys(camera.frames).reduce((end,i)=>Math.max(end,Number(i)+1),0));
  const zones = Array.from({length},(_,i)=>{
    const z = track.zones[Math.min(track.zones.length-1,Math.round(i*track.fps/fps))];
    const transform = camera.frames[i];
    if (!z || !transform) return z;
    const [scale,dx,dy] = transform;
    return z.map((v,j)=>j===4 && !(v>0) ? v : v*scale+(j===0 || j===2 ? dx*1080 : dy*1920));
  });
  return {fps,zones,...(track.hands ? {hands:zones.map((_,i)=>track.hands[Math.min(track.hands.length-1,Math.round(i*track.fps/fps))])} : {})};
}
module.exports = {project};
