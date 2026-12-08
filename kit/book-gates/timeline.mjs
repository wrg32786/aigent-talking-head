// Reads edit locations that become known when a draft is assembled.
// In: a job directory and its planned spoken beats
// Out: additional seams and moving elements on the output clock
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import LK from '../look.cjs';
import R from '../rules.cjs';
import CutSense from '../cut-sense/index.cjs';
import SP from '../spoken.cjs';
import WE from '../word-edits.cjs';
import {asRendered,ahead} from '../studio/as-rendered.mjs';
import Holds from './broll-hold.cjs';
const graphics = new Map(createRequire(import.meta.url)('../graphics.json').graphics.map(g => [g.mode,g]));
const read = f => fs.existsSync(f) ? JSON.parse(fs.readFileSync(f,'utf8')) : null;

function locations(job, beats) {
  const dir = path.join(job,'build'), seams = [], motion = [];
  if (!fs.existsSync(path.join(dir,'cut.json'))) return {seams,motion};
  const {look} = LK.open(dir);
  const {cut,caps} = asRendered(dir);
  const clock = R.timeline(cut), words = SP.timeline(cut.segs,dir), boundaries = CutSense.ends(words);
  const beatAt = t => beats.find(b => t < b.end) || beats.at(-1);
  function seam(t, kind) {
    const at = Number(t.toFixed(3)), b = beatAt(t);
    const before = words.filter(w => w.start < t).slice(-4).map(w => w.word).join(' ');
    const after = words.filter(w => w.end > t).slice(0,4).map(w => w.word).join(' ');
    const end = boundaries.reduce((a,x) => !a || Math.abs(x.at-t)<Math.abs(a.at-t) ? x : a,null);
    const key = 'cut/'+kind+'/'+at, index = counts.get(key) || 0;
    counts.set(key,index+1);
    seams.push({at:key+(index ? '/'+index : ''),time:at, before:before || b?.said || 'the outgoing picture',
      after:after || b?.said || 'the incoming picture',thought:end?.at ?? at,kind});
  }
  const counts = new Map();
  function move(t, id, say, layer) {
    const at = Number((+t || 0).toFixed(3));
    const key = 'move/'+at+'/'+id, index = counts.get(key) || 0;
    counts.set(key,index+1);
    motion.push({at:key+(index ? '/'+index : ''),time:at,move:id,fire:{say:say || beatAt(at)?.said || 'the picture',fields:{layer}}});
  }
  for (const shot of clock.segs) {
    if (shot.i) seam(shot.start,'shot');
    const transition = look.shots[shot.i]?.cut?.exit || look.shots[shot.i]?.transition;
    if (transition && transition !== 'cut') move(shot.start,'transition:'+transition);
    if (look.shots[shot.i]?.push || look.shots[shot.i]?.bigPunch) move(shot.start,'camera push');
  }
  for (const x of cut.inserts || []) if (!x.skip) {
    seam(+x.at,'insert-in'); seam(+x.at + +x.dur,'insert-out');
    for (const [part,value] of Object.entries(x.fx || {})) {
      if (!value || ['still','cut','none'].includes(value) || !['in','out','motion','shake','glitch'].includes(part)) continue;
      move(+x.at + (part === 'out' ? +x.dur : 0),'insert-'+part+':'+value,undefined,x.place);
    }
    if (x.cutIn?.transition) move(x.at,'transition:'+x.cutIn.transition);
    if (x.cutOut?.transition) move(+x.at + +x.dur,'transition:'+x.cutOut.transition);
  }
  const flips = (caps?.flips || []).filter(Boolean);
  const elements = [...flips.filter(f => f.mode !== R.TITLE_MODE),...R.resolveTitles({...caps,flips},cut)];
  for (const f of elements) {
    const graphic = graphics.get(f.mode);
    if (graphic) { move(f.start,graphic.id+'/'+graphic.entrance,f.text,f.layer); move(f.end,graphic.id+'/'+graphic.exit,f.text,f.layer); }
    for (const k of ['entrance','build','effect','exit','flicker']) {
      if (f[k] && f[k] !== 'none') move(k === 'exit' ? f.end : f.start,k+':'+f[k],f.text,f.layer);
    }
  }
  const fx = read(path.join(dir,'fx','plan.resolved.json')) || read(path.join(dir,'plan.resolved.json')) || read(path.join(job,'fx.json'));
  const seen = new Set();
  for (const f of [...(fx?.effects || []),...ahead(dir).effects,...(read(path.join(job,'spoken-fx.json'))?.effects || []),...WE.fxOf(WE.read(job),words,clock.total)]) {
    const key = [f.start,f.end,f.fx || f.id].join('/');
    if (!seen.has(key)) move(f.start,f.fx || f.id);
    seen.add(key);
  }
  const track = read(path.join(job,'motion.json'));
  if (track?.track && track.track !== 'none') move(0,'motion track '+track.track);
  return {seams,motion,broll:Holds.onTimeline(cut,caps,beats,clock.total)};
}
export default {locations};
