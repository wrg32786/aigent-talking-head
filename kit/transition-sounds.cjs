// Place only reference cut cues on final transitions.
// In: assembled seams and planned sound hits.
// Out: retimed cues.
const Rules = require('./rules.cjs');
function retime(cut) {
  const hits = cut.sfxHits || [];
  if (!hits.some(h => h.look && h.on === 'cuts')) return;
  const seams = Rules.timeline(cut).segs.slice(1).filter(x => x.s.transition && x.s.transition !== 'cut').map(x => x.start);
  for (const b of cut.inserts || []) if (!b.skip) {
    if (b.cutIn?.transition && b.cutIn.transition !== 'cut') seams.push(b.at);
    if (b.cutOut?.transition && b.cutOut.transition !== 'cut') seams.push(b.at+b.dur);
  }
  cut.sfxHits = hits.map(h => {
    if (!h.look || h.on !== 'cuts') return h;
    const at = h.original ?? h.t;
    const nearest = seams.length ? seams.reduce((a,b) => Math.abs(at-b) < Math.abs(at-a) ? b : a) : at;
    return {...h,original:at,t:nearest};
  });
}
module.exports = {retime};
