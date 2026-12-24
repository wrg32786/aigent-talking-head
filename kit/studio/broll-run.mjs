// Puts Studio's b-roll lane into a drafted job before the rebuild:
//   node kit/studio/broll-run.mjs apply --name <job> --plan <broll.json>
// broll.json is { inserts: [{ file (absolute), at, dur, in, place, image, beat, clip, studio: true }], credits: "..." }.
// Inserts Studio wrote before (studio: true) are replaced; inserts from a recipe (a slot it filled with its own file
// too) or --broll stay. Missing files are
// skipped with a note. credits.txt lands next to the reel, or goes when the lane is empty.
// applyLane does the same on objects, so the storyboard and the quick preview show what the render will make (as-rendered.mjs).
import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { basename, dirname, join, relative, resolve, isAbsolute, sep } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import * as PAGE from '../page-card.mjs';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url)))), ME = fileURLToPath(import.meta.url);
// B-roll slots (kit/broll-slots.cjs): the plan's slots and any clip placed as a panel are drawn as screen cards in the
// overlay (captions.js), not as cut.json inserts. A slot with a clip plays it with the reference's treatment; a slot
// you skipped, or one still waiting for a clip, leaves you on screen (a final reel never ships a "B-roll here" card).
// plan.json "broll" keeps every slot with its state: filled, skipped or needs.
const require = createRequire(import.meta.url);
const BS = require('../broll-slots.cjs'), R = require('../rules.cjs');

// the same picture on two spots one after the other is one shot (lap4a: the Skool page on spots 3 and 4 went off for 0.2 s between them, 0:08.6 to 0:08.8):
// the first runs on to the end of the second, coming in as the first does and going as the second does. BLINK: the longest gap that is a blink, not a cut back
const BLINK = 0.6;
export function joined(list) {
  const out = [];
  for (const x of [...list].sort((p, q) => p.at - q.at)) {
    const l = out[out.length - 1], gap = l ? +x.at - (+l.at + +l.dur) : Infinity;
    // A self-captioned animation has an exact window, even when the next spot reuses its file.
    if (l && !l.cleanPicture && !x.cleanPicture && l.file === x.file && l.place === x.place && gap > -0.05 && gap <= BLINK) { l.dur = +(Math.max(+l.at + +l.dur, +x.at + +x.dur) - +l.at).toFixed(3); l.fx = { ...(l.fx || {}), ...((x.fx || {}).out ? { out: x.fx.out } : {}) }; if (x.cutOut) l.cutOut = x.cutOut; else delete l.cutOut; continue; }
    out.push({ ...x });
  }
  return out;
}
// a placed clip whose file is gone (moved, renamed or deleted outside Studio) is left out of the board, the quick preview and
// the render alike, so the render says so first (take 2 card 7, 12-12: a renamed Vault item lost its B-roll everywhere, silently)
export const goneClips = plan => ((plan && plan.inserts) || []).filter(x => !x.file || !existsSync(x.file)).map(x => `The B-roll clip at ${(+x.at).toFixed(1)} s is missing: ${basename(String(x.file || 'no file'))}. Put the file back or pick another clip there.`);
// the lane's plan (kit/studio/broll-api.mjs plan) into cut, caps (or null) and rplan (plan.json, or null), in place
export function applyLane({ cut, caps, rplan, plan, build }, log = () => {}) {
  const slots = (rplan && Array.isArray(rplan.broll) ? rplan.broll : []), skipped = new Set((plan.skipped || []).map(Number)), cards = [], state = {};
  const add = [];
  for (let x of plan.inserts || []) {
    if (!x.file || !existsSync(x.file)) { log(`b-roll: beat ${x.beat}: no file ${x.file}, skipped`); continue; }
    x = PAGE.onLane(x, build); // a captured page is shown as its page card
    const sl = x.slot != null ? slots.find(q => q.n === +x.slot) : null;
    if (sl) state[sl.n] = { state: 'filled', file: x.file, clip: x.clip };
    if (x.place === 'card') {
      if (!caps) { log(`b-roll: beat ${x.beat}: no captions.js to draw the panel in, skipped`); continue; }
      const f = BS.flipOf({ ...(sl || { n: 100 + (+x.beat || 0), kind: 'panel', fx: BS.fxOf({ in: 'pop', out: 'fade' }) }), ...(x.border ? { border: x.border } : {}), ...(x.box ? { box: x.box } : {}), start: +x.at, end: +(+x.at + +x.dur).toFixed(3), file: x.file, in: x.image ? 0 : +x.in || 0 });
      // behind the head needs the title layer and the person mask of the draft; without them the panel goes in front
      if (f.layer === 'behind' && !(cut.titles && cut.mask)) f.layer = 'front';
      cards.push(f); continue;
    }
    const { box, ...y } = x, w = box && Math.round(box.w * 540) * 2, h = box && Math.round(w * 9 / 32) * 2; // where they put a picture in picture
    add.push({ ...y, ...(box && x.place === 'pip' ? { pipW: w, pipX: Math.round(box.x * 1080 - (w + 8) / 2), pipY: Math.round(box.y * 1920 - (h + 8) / 2) } : {}), file: relative(build, x.file).split(sep).join('/'), studio: true });
  }
  // a slot the recipe filled with its own file keeps its clip (a full, split or pip slot is a cut.json insert the draft
  // wrote with "slot": n), unless Studio placed another clip on that slot
  const ownSlot = n => slots.some(x => x.n === +n && x.by === 'recipe' && x.file && !state[x.n]);
  const keep = (cut.inserts || []).filter(x => !x.studio && (x.slot == null || ownSlot(x.slot))); let panels = false;
  if (caps) {
    const before = (caps.flips || []).length;
    const own = new Set(slots.filter(x => x.by === 'recipe' && x.file && !state[x.n]).map(x => x.n)); // a slot the recipe filled keeps its card
    caps.flips = [...(caps.flips || []).filter(f => f.slot == null || own.has(f.slot)), ...cards].sort((p, q) => p.start - q.start);
    panels = cards.length > 0 || before !== caps.flips.length;
  }
  if (rplan && slots.length) {
    for (const sl of slots) { const st = state[sl.n]; if (!st && sl.by === 'recipe' && sl.file) continue; delete sl.file; delete sl.clip; delete sl.by; Object.assign(sl, st || { state: skipped.has(sl.n) ? 'skipped' : 'needs' }); }
    const needs = slots.filter(x => x.state === 'needs');
    if (needs.length) log(`b-roll: ${needs.length} slot${needs.length === 1 ? '' : 's'} still need${needs.length === 1 ? 's' : ''} a clip (${needs.map(x => '#' + x.n + ' ' + BS.brief(x).what).join('; ')}); you stay on screen there`);
  }
  cut.inserts = [...keep, ...joined(add)].sort((p, q) => p.at - q.at);
  if (!cut.inserts.length) delete cut.inserts;
  return { cards, add, keep, panels, slots: !!(rplan && slots.length) };
}

if (process.argv[1] && resolve(process.argv[1]) === ME) {
  const a = process.argv.slice(2), opt = k => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : null; };
  if (a[0] !== 'apply' || !opt('name') || !opt('plan')) { console.error('usage: broll-run.mjs apply --name <job> --plan <broll.json>'); process.exit(2); }
  const job = join(ROOT, 'jobs', opt('name')), build = join(job, 'build'), cutF = join(build, 'cut.json');
  if (!existsSync(cutF)) { console.error('make a draft first: no build/cut.json'); process.exit(1); }
  const planF = isAbsolute(opt('plan')) ? opt('plan') : resolve(ROOT, opt('plan'));
  const plan = JSON.parse(readFileSync(planF, 'utf8')), cut = JSON.parse(readFileSync(cutF, 'utf8'));
  const capF = join(build, 'captions.js'), planJ = join(build, 'plan.json');
  let caps = null; try { caps = R.readCaptions(capF); } catch {}
  let rplan = null; try { rplan = JSON.parse(readFileSync(planJ, 'utf8')); } catch {}
  const { cards, add, keep, panels, slots } = applyLane({ cut, caps, rplan, plan, build }, x => console.log(x));
  if (panels) writeFileSync(capF, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
  if (slots) writeFileSync(planJ, JSON.stringify(rplan, null, 1) + '\n');
  writeFileSync(cutF, JSON.stringify(cut, null, 1));
  const cr = join(job, 'credits.txt');
  if ((add.length || cards.length) && plan.credits) writeFileSync(cr, plan.credits); else rmSync(cr, { force: true });
  // credits.json: the same credits, machine readable (the plan check's brain-license row and the publish kit read it)
  const crj = join(job, 'credits.json');
  if ((add.length || cards.length) && plan.creditsJson) writeFileSync(crj, JSON.stringify(plan.creditsJson, null, 1) + '\n'); else rmSync(crj, { force: true });
  console.log(JSON.stringify({ ok: true, inserts: add.length, panels: cards.length, kept: keep.length, credits: add.length ? relative(ROOT, cr).split(sep).join('/') : null }));
}
