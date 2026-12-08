// Measures a storyboard from the same saved layout and previews its cards show.
// In: a job directory with build/layout.json or build/storyboard/layout.json
// Out: build/storyboard/eye.json with timed reference differences
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { basename, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import Policy from '../book-gates/policy.cjs';
import Marks from '../brand-marks/index.cjs';
import HeadFront from '../head-front.cjs';
import WordEdits from '../word-edits.cjs';
import R from '../rules.cjs';
import LK from '../look.cjs';
import SP from '../spoken.cjs';
import { compare, eyeOf } from '../library/index.mjs';
import { selectEyes } from './eye-plan.mjs';
import * as C from './core.mjs';

function read(file) { return existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : null; }
const clean = s => String(s || '').replace(/[|\s]+/g,' ').trim().toLowerCase();

function placement(box, zone, behind) {
  if (behind) return 'behind';
  if (!zone || zone.length < 4) return 'no-head';
  if (!box) return null;
  const head = HeadFront.head(zone);
  if (box.y1 <= head.y0) return 'above';
  if (box.y0 >= head.y1) return 'below';
  if (box.x1 <= head.x0 || box.x0 >= head.x1) return 'beside';
  return 'in-front';
}

function transcript(build, segs) {
  const words = SP.wordsReader(build,{snap:false}), cuts = [], spokenWords = [];
  let duration = 0;
  const atEdge = (seg,t) => {
    if (!seg.file) return null;
    const ws = words(resolve(build,seg.file));
    if (!ws.length) return null;
    if (ws.some(([a,b])=>a+0.02<t && t<b-0.02)) return 'mid-word';
    return ws.some(([a,b])=>Math.min(Math.abs(a-t),Math.abs(b-t))<=0.02) ? 'on-boundary' : 'in-pause';
  };
  for (const [i,s] of segs.entries()) {
    if (i) {
      const prev = segs[i-1], edges = [atEdge(prev,prev.out),atEdge(s,s.in || 0)];
      const at = ['mid-word','on-boundary','in-pause'].find(k=>edges.includes(k));
      if (at) cuts.push({t:duration,at});
    }
    for (const [a,b,word] of s.file ? words(resolve(build,s.file)) : []) {
      const start = s.in || 0, middle = (a+b)/2;
      if (middle >= start && middle < s.out) spokenWords.push({word,start:duration+Math.max(0,a-start),end:duration+Math.min(b,s.out)-start});
    }
    duration += s.out-(s.in || 0)+(s.pad || 0);
  }
  return {cuts,duration,spokenWords};
}

export function check(jobDir,{source} = {}) {
  const build = join(jobDir,'build'), board = join(build,'storyboard');
  const artifact = f => source ? read(join(source,f)) : read(join(board,f)) ?? read(join(build,f));
  const layout = artifact('layout.json');
  if (!Array.isArray(layout?.elements)) throw new Error('A drafted layout is needed for the eye check.');
  const face = artifact('facezone.json'), shots = read(join(board,'previews.json'))?.shots || [];
  const shown = artifact('shown.json'), cut = read(join(build,'cut.json')) || {};
  const titles = [], captions = [];
  for (const el of layout.elements) {
    if (!['title','caption'].includes(el.kind)) continue;
    const box = el.final || el.box, t = el.start;
    const match = shots.filter(s=>s.t>=t && s.t<el.end).map(s=>({t:s.t,text:s.shows?.texts?.find(
      x=>!x.hidden && x.kind===el.kind && clean(x.text)===clean(el.text))})).find(s=>s.text);
    const px = match?.text.px || (box && (box.y1-box.y0)/String(el.text).split(/[|\n]/).length);
    const item = {t,text:el.text,cap_height_share:px>0 ? px/1920 : null};
    if (el.kind==='caption') { captions.push(item); continue; }
    const zone = face?.zones?.[Math.floor((match?.t ?? t)*face.fps)];
    titles.push({...item,box:box ? [box.x0/1080,box.y0/1920,(box.x1-box.x0)/1080,(box.y1-box.y0)/1920] : null,
      vs_head:placement(box,zone,match?.text.behind),fill:match?.text.fill || el.fill});
  }
  const firstFrame = shown?.on?.findIndex(count => count > 0);
  const times = [...titles,...captions].map(x=>x.t).filter(Number.isFinite);
  const effects = (read(join(build,'fx','plan.resolved.json')) ?? read(join(build,'plan.resolved.json')) ?? read(join(jobDir,'fx.json')))?.effects || [];
  const spoken = read(join(jobDir,'spoken-fx.json'))?.effects || [];
  const {cuts,duration,spokenWords} = transcript(build,cut.segs || []);
  const duration_s = duration + (cut.tail ?? 0.3);
  let pinned = []; try { pinned = WordEdits.fxOf(WordEdits.read(jobDir),spokenWords,duration_s); } catch {} // a word edit this build cannot read counts no effects
  const extra = pinned.filter(p => !effects.some(e => e.fx===p.fx && Math.abs(e.start-p.start)<0.1));
  const capFile = join(build,'captions.js');
  const caps = existsSync(capFile) ? R.readCaptions(capFile) : null;
  const visible = shown?.words?.filter(w => w.kind === 'title' || w.kind === 'caption');
  const families = visible?.map(w => w.font?.replace(/["']/g,'').trim().toLowerCase()).filter(Boolean);
  const onTitle = t => visible ? visible.some(w => w.kind === 'title' && Math.abs(w.at-t.start)<0.01)
    : titles.some(w => Math.abs(w.t-t.start)<0.02);
  const actual = caps ? R.resolveTitles(caps,cut).filter(onTitle) : null;
  const kinetic = actual?.filter(t => t.entrance && t.entrance !== 'none' || t.build && t.build !== 'word' || t.effect || t.flicker).length;
  const segMoves = LK.cutsOf(cut,caps || {}).filter(Boolean).length;
  const inserts = (cut.inserts || []).filter(x => !x.skip && (!x.place || x.place === 'full') && !x.frame);
  const insertMoves = inserts.flatMap(x => [x.cutIn,x.cutOut]).filter(x => x && R.xfadeMode(x.transition)).length;
  const flips = caps?.flips || [], brands = read(join(jobDir,'brands.json')) || [];
  const plan = read(join(jobDir,'notes.json'))?.plan;
  const names = [...new Set([...Marks.mentioned(spokenWords.map(w => w.word).join(' ')), ...brands.map(b=>b.word), ...(plan?.beats || []).flatMap(b =>
    (b.tools || []).filter(x=>x.tool === 'fetch_logo').map(x=>x.for))].filter(Boolean))];
  const missingMarks = names.flatMap(name => {
    const w = WordEdits.find(spokenWords,name); if (!w) return [];
    const has = flips.some(f => (f.icon || f.logo) && (clean(f.brand || f.text).includes(clean(name)) || (Marks.lookup(name) && Marks.lookup(f.brand || f.text) === Marks.lookup(name))) && f.start < w.end+0.25 && f.end > w.start);
    return has ? [] : [{name,t:w.start}];
  });
  const session = C.load(), state = session.job === basename(jobDir) ? session : C.savedVideo(basename(jobDir)) || {};
  const frontOnly = state.picks?.titleLayer?.allow?.includes('front');
  const draft = {cuts,duration_s,titles,captions, missingMarks,
    transitions:R.plainCuts(cut) ? null : segMoves + insertMoves,
    kinetic:caps?.flips && cut.locks?.maxTitles !== 0 ? kinetic : null,
    behind:caps && caps.personMask !== false && !frontOnly && cut.locks?.maxTitles !== 0
      ? (visible ? new Set(visible.filter(w=>w.kind === 'title' && w.behind).map(w=>w.at)).size : titles.filter(t=>t.vs_head === 'behind').length) : null,
    families:families?.length ? new Set(families).size : null,
    effects:effects.length+spoken.length+extra.length,
    titleColors:(shown?.words || []).filter(w=>w.kind==='title').map(w=>w.color).filter(Boolean),
    first_text_s:firstFrame >= 0 && shown.fps > 0 ? firstFrame / shown.fps : times.length ? Math.min(...times) : null};
  const saved = read(join(jobDir,'eye-refs.json'));
  let entries;
  if (saved) entries = saved.ids.map(eyeOf).filter(Boolean);
  else {
    const script = spokenWords.length ? spokenWords.map(w=>w.word) : layout.elements.map(e=>e.text);
    const beats = read(join(jobDir,'notes.json'))?.plan?.beats || [{said:script.join(' ')}];
    entries = selectEyes(state,beats).map(r=>r.eye);
  }
  const result = compare(draft,Policy.eyeTargets(draft,entries));
  mkdirSync(board,{recursive:true});
  const file = join(board,'eye.json'), temp = file+'.'+process.pid+'.tmp';
  writeFileSync(temp,JSON.stringify(result,null,2));
  renameSync(temp,file);
  return result;
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--job');
  if (i<0 || !process.argv[i+1]) throw new Error('Use --job <job directory>');
  console.log(JSON.stringify(check(resolve(process.argv[i+1])),null,2));
}
