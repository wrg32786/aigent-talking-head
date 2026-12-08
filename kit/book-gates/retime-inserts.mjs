// Applies the measured insert floor on the actual Studio lane and in bounded draft revisions.
// In: the assembled cut, placed cards and lane, spoken plan, locks and located book findings
// Out: retimed inserts in their original representation and a list of edits
import {basename,join,resolve} from 'node:path';
import {existsSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import Holds from './broll-hold.cjs';
import Pins from '../card-pins.cjs';
import Rules from '../rules.cjs';
import Beats from '../beats.cjs';
import {read as notes} from '../studio/notes.mjs';
import {laneFile} from '../studio/as-rendered.mjs';

const read = file => existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : null;
const image = s => s.image || /\.(jpe?g|png|webp)$/i.test(s.file || s.src);
const at = s => +(s.at ?? s.start);
const cards = caps => (caps?.flips || []).filter(f => f?.slot != null && f.src);
function options(job,plan) {
  const pins = Pins.read(job);
  return {
    locked:(a,b) => pins.locks.cards.some(p => p.start < b && p.end > a) || pins.overrides.broll.some(p => p.at >= a && p.at < b),
    context:s => plan?.beats?.find(b => b.start <= at(s) && b.end > at(s))
  };
}
function sourceRoom(build,s) {
  if (image(s)) return Infinity;
  if (!(s.file || s.src)) return 0;
  const file = resolve(build,s.file || s.src);
  if (!existsSync(file)) return 0;
  const result = spawnSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=duration','-of','csv=p=0',file],
    {encoding:'utf8',timeout:5000});
  return result.status === 0 && Number.isFinite(+result.stdout) ? +result.stdout-(+s.in || 0) : 0;
}
export function planLaneHolds(job,inserts,draft,clips) {
  if (!inserts.length) return [];
  const plan = notes(basename(job)).plan;
  const opts = options(job,plan);
  for (const s of inserts) {
    const spot = draft.beats?.find(b => b.n === s.beat);
    if ([spot,spot?.ref?.slot,opts.context(s)].some(b => b && Holds.annotate(s,b).beatType === 'hero-broll'))
      s.beatType = 'hero-broll';
  }
  const occupied = [...(draft.cut.inserts || []).filter(s => !s.studio && !inserts.some(i => i.slot != null && i.slot === s.slot)),
    ...cards(draft.caps).filter(c => !inserts.some(i => i.slot === c.slot || 100+i.beat === c.slot))];
  return Holds.retime(inserts,draft.len,{...opts,obstacles:occupied,
    limit:s => image(s) ? Infinity : Math.max(0,(clips[s.clip]?.seconds || 0)-s.in)});
}
export function repairHolds(job,plan,flags) {
  const failed = new Set(flags.filter(f => f.measurement === 'broll-min-hold' || f.measurement === 'broll-payoff-hold').map(f => f.at));
  if (!failed.size) return [];
  const build = join(job,'build'), cutFile = join(build,'cut.json'), capFile = join(build,'captions.js'), lanePath = laneFile(build);
  const cut = read(cutFile);
  if (!cut) return [];
  const lane = read(lanePath), caps = existsSync(capFile) ? Rules.readCaptions(capFile) : null;
  const placed = lane?.inserts || [];
  const own = s => !(lane && (s.studio || placed.some(p => p.slot != null && p.slot === s.slot)));
  const groups = [[cutFile,cut,(cut.inserts || []).filter(own)], [lanePath,lane,placed],
    [capFile,caps,cards(caps).filter(c => own(c) && !placed.some(p => c.slot === 100+p.beat))]];
  const shots = groups.flatMap(([, ,list]) => list), total = Rules.timeline(cut).total;
  const touched = new Set(), edits = [];
  const opts = options(job,plan);
  for (const [file, ,list] of groups) {
    const candidates = list.filter(s => failed.has(at(s)));
    const changes = Holds.retime(candidates,total,{...opts,limit:s => sourceRoom(build,s),obstacles:shots.filter(s => !candidates.includes(s))});
    if (changes.length) touched.add(file);
    edits.push(...changes);
  }
  for (const [file,data] of groups) if (touched.has(file)) {
    const tmp = file+'.'+process.pid+'.book-tmp';
    if (file === capFile) Beats.writeCaptions(tmp,data);
    else writeFileSync(tmp,JSON.stringify(data,null,2)+'\n');
    renameSync(tmp,file);
  }
  return edits;
}
