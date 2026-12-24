// Place an agent's animation on the edited words without changing the speaker's track.
// In: current draft, output-clock timings and a checked animation from the project's media.
// Out: a read-only cue sheet, or one word-anchored, full-length B-roll slot for the normal render.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import canvas from '../canvas.cjs';
import pins from '../card-pins.cjs';
import * as lane from './lane.mjs';
import { mark } from './broll-anchor.mjs';
import { touched } from './chat-notes.mjs';
import { ownCall, NOT_OWN } from './own-call.mjs';

export async function route(req, method, from, { readBody, update, load, ...deps }) {
  if (!ownCall(req)) fail(NOT_OWN, 403);
  if (method === 'GET') return cues(load(), deps, Number(from));
  if (method !== 'POST') fail('Use GET or POST.', 405);
  const a = await readBody(req);
  return a.clip ? update(st => placement(st, a, deps, true)) : placement(load(), a, deps);
}

const round = t => +t.toFixed(2);
const fail = (message, code = 409) => { throw Object.assign(new Error(message), { code }); };
const hit = (a, b, x, y) => a < y - .001 && x < b - .001;
const stamp = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24);

function current(s, d) {
  if (!s.job || !d.draftOf) fail('Make a draft of the talking-head video first.');
  const jobDir = join(d.ROOT, 'jobs', s.job);
  if (existsSync(join(jobDir, 'assets', 'hyperframes', 'cut.json')))
    fail('This video uses a full HyperFrames cut. Layer the animation over the speaker inside the matching part and render that part again. A normal B-roll slot would be skipped.');
  const draft = d.draftOf(s.job, s);
  if (!draft?.beats?.length) fail('Make a current talking-head draft first. Use its edited times, not the raw take.');
  const words = d.saidIn(s.job) || [];
  const b = s.broll?.[s.job] || {};
  const revision = stamp([s.job, draft.cut.segs, draft.cut.canvas, draft.beats, words, b.slots || {}, b.pins || []]);
  return { draft, words, jobDir, b, revision };
}

export function cues(s, d, from = 0) {
  const { draft, words, b, revision } = current(s, d);
  if (!Number.isFinite(from) || from < 0 || from >= draft.len) fail('Choose a start time inside this draft.', 400);
  const through = Math.min(draft.len, from + 60);
  return {
    job: s.job, revision, canvas: canvas.canvas(draft.cut), fps: 24, seconds: draft.len,
    clock: 'Seconds after edits. Use the first spoken word for at. Allow the result time to read and leave room for captions.',
    beats: draft.beats.filter(x => hit(from, through, x.start, x.end)).map(x => {
      const slot = b.slots?.[x.n];
      const timing = slot && lane.timing(slot, x, d.get(slot.clip), { slots: b.slots, beats: draft.beats });
      return { beat: x.n, start: x.start, end: x.end, line: x.text,
        ...(slot ? { occupied: { clip: slot.clip, animation: slot.animation, at: timing.at, seconds: timing.dur, ...(slot.cleanPicture ? { cleanPicture:true } : {}) } } : {}) };
    }),
    words: words.filter(w => w.start >= from && w.start < through).map(w => [w.start, w.end, w.word]),
    ...(through < draft.len ? { next: through } : {})
  };
}

// Compute on a detached copy. A changed edit, collision or lock never leaves a half-added pin.
export function placement(s, a, d, apply = false) {
  const { draft, words, jobDir, b, revision } = current(s, d);
  if (a.job !== s.job || a.revision !== revision) fail('The open edit changed. Read get_animation_cues again before placing the animation.');
  if (a.cleanPicture !== undefined && typeof a.cleanPicture !== 'boolean') fail('Use true or false for cleanPicture.', 400);
  if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(a.name || '') || typeof a.name !== 'string') fail('Choose a named animation from this video.', 400);
  if (![a.at, a.seconds].every(Number.isFinite) || a.at < 0 || a.seconds < .4) fail('Use a start in seconds and an animation of at least 0.4 seconds.', 400);
  const at = round(a.at), dur = round(a.seconds), end = round(at + dur);
  if (end > draft.len) fail('This animation runs past the end of the edit. Shorten the scene or start it earlier.');
  const [width, height] = canvas.canvas(draft.cut);
  if (a.w !== width || a.h !== height) fail('Build this animation at ' + width + 'x' + height + ' to fit this edit without cropping.');
  try { pins.guardRange(jobDir, at, end, 'Animated B-roll'); } catch (e) { fail(e.message, 423); }
  for (const x of draft.cut.inserts || []) {
    if (!x.studio && x.file && !x.skip && hit(at, end, +x.at, +x.at + +x.dur)) fail('This part of the take already has a cutaway. Choose an open range.');
  }
  const j = structuredClone(b);
  j.slots ||= {}; j.ideas ||= {}; j.pins ||= [];
  const before = draft.beats;
  const occupied = (slots, beats, all = slots) => Object.entries(slots).map(([n, sl]) => {
    const bt = beats.find(v => v.n === +n);
    if (!bt) fail('Refresh the draft before placing B-roll.');
    return [sl.clip, lane.timing(sl, bt, d.get(sl.clip), { slots: all, beats })];
  });
  let replacing = false;
  for (const [n, sl] of Object.entries(j.slots)) {
    const bt = before.find(v => v.n === +n);
    if (!bt) fail('Refresh the draft before placing B-roll.');
    const t = lane.timing(sl, bt, d.get(sl.clip), { slots: j.slots, beats: before });
    if (!hit(at, end, t.at, t.at + t.dur)) continue;
    if (a.replace && sl.clip === a.replace && sl.animation && t.at === at) { delete j.slots[n]; replacing = true; }
    else fail('An existing shot covers ' + t.at + 's. Keep it or choose a different range. To revise an animation use its exact clip id and start.');
  }
  if (a.replace && !replacing)
    fail('The requested animation has moved. Refresh the cue sheet.');
  const old = occupied(j.slots, before, b.slots);
  if (!j.pins.includes(at) && !before.some(x => x.start === at)) {
    if (j.pins.length >= 60) fail('This edit has no room for another time marker. Use an existing start.');
    j.pins.push(at); j.pins.sort((x,y) => x-y);
  }
  const after = d.draftOf(s.job, { ...s, broll: { ...s.broll, [s.job]: j } }).beats;
  j.slots = lane.remap(j.slots, before, after);
  j.ideas = lane.remap(j.ideas, before, after);
  const pos = lane.placeAt(after, at, dur);
  if (!pos || j.slots[pos.beat]) fail('Two shots would share this start. Move the animation to an empty spot.');
  const slot = { clip: a.clip || '', animation: a.name, at, offset: pos.offset, dur, in: 0, span: true, plain: true,
    ...(a.cleanPicture ? { cleanPicture:true } : {}),
    place: 'full', by: String(a.by || 'Studio').slice(0, 70), why: String(a.why || a.name).slice(0,300) };
  const clip = apply ? d.get(a.clip) : { kind:'video', seconds:dur, width, height };
  if (!clip || clip.kind !== 'video' || !Number.isFinite(clip.seconds) || Math.abs(clip.seconds - dur) > .05 || clip.width !== width || clip.height !== height)
    fail('The rendered clip does not match this scene. Check its duration and dimensions.');
  const slots = { ...j.slots, [pos.beat]: { ...slot, clip: slot.clip || 'pending' } };
  const t = lane.timing(slot, after.find(x => x.n === pos.beat), clip, { slots, beats: after });
  if (t.at !== at || Math.abs(t.dur - dur) > .045 || JSON.stringify(old) !== JSON.stringify(occupied(j.slots, after, slots)))
    fail('This placement would trim or move a shot. Choose a different range.');
  if (apply) {
    slot.anchor = mark(slot, words);
    touched(j, pos.beat, slot.by);
    delete j.ideas[pos.beat];
    j.slots[pos.beat] = slot;
    s.broll ||= {}; s.broll[s.job] = j;
  }
  return { job: s.job, beat: pos.beat, at, end, seconds: t.dur, source: 'hyperframes:' + a.name, ...(a.cleanPicture ? { cleanPicture:true } : {}), ...(apply ? { clip: a.clip } : {}) };
}
