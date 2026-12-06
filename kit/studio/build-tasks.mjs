// What the references do and Studio cannot make yet, as a list of things to build (MCP studio_build_tasks). Saving the effect
// list of a reference puts every missing or partial effect here, with frames of it copied out, so it can be built later,
// when the reference's video is gone too. Building it (studio_save_to_library) takes it off the list.
//   <STUDIO_DIR>/build-tasks.json       { seq, tasks: [{ id, ref, title, effect, what, missing, status, times, frames, made, why, at }] }
//   <STUDIO_DIR>/build-tasks/<id>/*.jpg
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import * as C from './core.mjs';
import * as RFX from './ref-effects.mjs';
import * as MEM from './memory.mjs';

const bad = (m, code = 400) => Object.assign(new Error(m), { code }), file = () => join(C.stateDir(), 'build-tasks.json'), dirOf = id => join(C.stateDir(), 'build-tasks', String(id)), OPEN = ['open', 'building'];
const read = () => { try { return JSON.parse(readFileSync(file(), 'utf8')); } catch { return { seq: 0, tasks: [] }; } };
const write = d => { mkdirSync(C.stateDir(), { recursive: true }); writeFileSync(file() + '.tmp', JSON.stringify(d, null, 1)); renameSync(file() + '.tmp', file()); return d; };
export const list = ({ all = false, ref } = {}) => read().tasks.filter(t => (all || OPEN.includes(t.status)) && (!ref || t.ref === ref));

// six moments at most: how it starts, stands and ends, twice when it shows more than once
export const momentsOf = times => [...new Set(times.slice(0, 2).flatMap(({ start, end }) => (end - start < 0.2 ? [start, start + 0.12] : [start + 0.04, (start + end) / 2, end - 0.05])).map(t => +Math.max(0, t).toFixed(2)))].slice(0, MEM.CAPS.frames);
// t: the reference (ref-effects.mjs target). effects: its saved list
export async function queue(t, effects) {
  const d = read(), want = effects.filter(e => e.status !== 'has'), added = [];
  // what is there now, or no longer in the list, is off the board
  for (const x of d.tasks) if (x.ref === t.key && OPEN.includes(x.status) && !want.some(e => e.id === x.effect)) Object.assign(x, { status: 'done', why: effects.some(e => e.id === x.effect) ? 'Studio has it now' : 'not in the list any more' });
  for (const e of want) { const old = d.tasks.find(x => x.ref === t.key && x.effect === e.id && x.status !== 'done'), row = { what: e.description, missing: e.missing_detail || null, kind: e.kind, partial: e.status === 'partial', times: e.times.slice(0, 6) };
    if (old) Object.assign(old, row); else { const x = { id: (d.seq = (d.seq || 0) + 1), ref: t.key, title: t.title || t.key, effect: e.id, status: 'open', at: new Date().toISOString(), ...row, frames: [] }; d.tasks.push(x); added.push(x); } }
  // the frames, small, kept apart from the reference
  for (const x of added) try { const got = (await RFX.frames(t, { times: momentsOf(x.times) })).frames; mkdirSync(dirOf(x.id), { recursive: true }); got.forEach((f, i) => { const b = MEM.frame(f.file); if (b) { const p = join(dirOf(x.id), `${i + 1}.jpg`); writeFileSync(p, b); x.frames.push({ t: f.t, file: p }); } }); } catch { /* no video or no ffmpeg: the words are there */ }
  for (const x of d.tasks.filter(x => x.status === 'done' && x.frames.length)) { rmSync(dirOf(x.id), { recursive: true, force: true }); x.frames = []; }
  d.tasks = d.tasks.slice(-300); write(d); return added;
}
export function take(id) { const d = read(), x = d.tasks.find(t => t.id === +id); if (!x) throw bad(`no build task ${id}`, 404); if (!OPEN.includes(x.status)) throw bad(`task ${id} is ${x.status}`); x.status = 'building'; write(d); return x; }
export function drop(id, why) { if (!String(why || '').trim()) throw bad('why: what stops it, in plain words (the person hears it)'); const d = read(), x = d.tasks.find(t => t.id === +id); if (!x) throw bad(`no build task ${id}`, 404); Object.assign(x, { status: 'dropped', why: String(why).slice(0, 200) }); write(d); return x; }
// built and saved to the library. hits: what RFX.nowBuilt marked, [{ ref, id }]
export function done(hits, made) { const d = read(), n = d.tasks.filter(x => OPEN.includes(x.status) && hits.some(h => h.ref === x.ref && h.id === x.effect)); for (const x of n) { Object.assign(x, { status: 'done', made, frames: [] }); rmSync(dirOf(x.id), { recursive: true, force: true }); } if (n.length) write(d); return n.map(x => x.id); }
export const brief = x => ({ id: x.id, reference: x.title, what: x.what, missing: x.missing, ...(x.partial ? { partial: true } : {}), at: x.times.map(t => t.start), status: x.status, frames: x.frames.map(f => f.file).filter(f => existsSync(f)), from: { ref: x.ref, id: x.effect } });
