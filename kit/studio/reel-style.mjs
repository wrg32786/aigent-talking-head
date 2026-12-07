// "Create from a reel": the style of one reel under a name of its own, with nothing of the open video in it. Every frame is
// read (kit/frames_log.py); the style keeps its fonts, colors, how much text, pace, cuts, its effects with how to use each,
// and a contact sheet. It lands under My styles (styles/<name>/ in Studio's memory) as a skill any later video can use.
// Studio makes it by itself when the reel is broken down; what the agent adds later (its effects and fonts) is taken up.
import { existsSync, readFileSync } from 'fs';
import { basename, join } from 'path';
import { createRequire } from 'module';
import * as C from './core.mjs';
import * as MEM from './memory.mjs';
import * as RFX from './ref-effects.mjs';
import { fontsOf } from './font-match.mjs';
import * as SLK from './stylelooks.mjs';
import * as TASKS from './build-tasks.mjs';
import * as JUDGE from './judge.mjs';
import { skillOf } from './style-memory.mjs';

const require = createRequire(import.meta.url), USE = require('../effect-use.cjs'), R = require('../rules.cjs');
const bad = (m, code = 400) => Object.assign(new Error(m), { code }), read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } }, r1 = x => +(+x).toFixed(1);
const tally = l => Object.entries(l.reduce((a, x) => { a[x] = (a[x] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]);

export async function make(s, ref, name, { say = () => {} } = {}) {
  const t = RFX.target(s, ref), slug = MEM.slug(name || t.title || t.key), q = ((s.reference || {}).queue || []).find(x => x.out && t.dir.endsWith(x.out.replace(/^\.\//, ''))) || {}; if (!slug) throw bad('name: a few words you will know it by');
  const was = MEM.get('styles', slug); if (was && !(was.from && was.from.ref === t.key)) throw bad(`there is a style called ${was.title} already: choose another name`, 409);
  say('reading every frame'); const F = await JUDGE.frameRecord(t), m = F ? JUDGE.measures(F) : null, inv = RFX.get(t), fx = (inv && inv.effects) || [], tx = fx.filter(e => e.kind === 'transition').flatMap(e => e.times.map(() => e.type)), known = fontsOf(t.dir), faces = R.fontFaces(), famOf = f => (faces[f] || {}).family || f;
  const col = role => ((q.extracted || {}).colors || []).find(c => c.role === role), key = col('key words'), small = col('small words'), colors = key ? { key: key.hex.toLowerCase(), small: ((small || {}).hex || '#ffffff').toLowerCase() } : null, roles = Object.fromEntries(known.filter(f => f.match !== 'guess' && R.FONT_ROLES.includes(f.role)).map(f => [f.role, f.font]));
  const look = SLK.saveFrom(t.dir, SLK.slug('style ' + slug), { label: name || t.title, title: t.title, internal: true, colors }).name, L = require('../stylelook.cjs').load(look) || {}, font = Object.keys(roles).length ? Object.entries(roles).map(([k, f]) => `${k}: ${famOf(f)}`) : L.titles && L.titles.font && L.titles.font.face ? [L.titles.font.face] : [];
  const has = fx.filter(e => e.status !== 'missing' && e.studio_effect), miss = fx.filter(e => e.status !== 'has'), secs = m ? m.seconds : (L.from || {}).duration || 0, cuts = tx.length ? tx.length : m ? m.cuts.length : 0;
  const on = { colors, fonts: font, density: m ? `${m.newPerSecond} new pieces of text a second, ${m.onScreen} up at once, never ${r1(m.longestEmpty + 0.1)} s without` : 'not measured', pace: cuts && secs ? `a cut every ${r1(secs / (cuts + 1))} s` : 'not measured', effects: tally(has.filter(e => e.kind !== 'transition').flatMap(e => e.times.map(() => e.studio_effect))).map(([k, n]) => (n > 1 ? `${k} (${n} times)` : k)), transitions: tally(tx).map(([k, n]) => `${k} ${n}`), captions: (L.captions || {}).style || null, music: (L.music || {}).energy || null, references: [t.key] };
  const tell = [colors ? `Colors: key words ${colors.key}, the other words ${colors.small}.` : null, font.length ? `Fonts: ${font.join(', ')}.` : null, m ? `Text: ${on.density}.` : null, `Pace: ${on.pace}.`, tx.length ? `Cuts: ${on.transitions.slice(0, 5).join(', ')}.` : null, has.length ? `What fires: ${has.filter(e => e.kind !== 'transition').slice(0, 6).map(e => e.description).join('; ')}.` : null, miss.length ? `Not possible yet, on the build list: ${miss.map(e => e.description).join('; ')}.` : null].filter(Boolean);
  // how to use each effect of it, and the pictures of the reel
  const guide = fx.map(e => ({ what: e.description, at: e.times.map(x => x.start), studio: e.studio_effect, status: e.status, ...(e.studio_effect && USE.useOf(e.studio_effect) ? { use: USE.useOf(e.studio_effect) } : {}) })), mem = MEM.get('references', MEM.slug(t.key)), files = { 'effects.json': JSON.stringify(guide, null, 1) };
  for (const f of (mem ? mem.files : []).filter(f => /\.(jpg)$/.test(f))) files[basename(f)] = readFileSync(f); if (!files['sheet.jpg'] && existsSync(join(t.dir, 'contact.jpg'))) { const b = MEM.frame(join(t.dir, 'contact.jpg'), 0, 900); if (b) files['sheet.jpg'] = b; }
  const entry = { title: name || t.title || slug, when: (was && was.when) || `a video should look like ${name || t.title}`, tags: ['from-a-reel'], summary: tell, on, settings: { styleLook: look, ...(Object.keys(roles).length ? { fontRoles: roles } : {}) }, from: { ref: t.key, url: t.url, title: t.title, seconds: secs }, needs: [...(fx.length ? [] : ['effects']), ...(known.length ? [] : ['fonts'])] };
  // what studio_judge holds a video in this style to
  if (m) entry.measured = { seconds: m.seconds, m, wordsPerSecond: RFX.speech(t).words.length / m.seconds, cuts: tx.length >= 3 ? fx.filter(e => e.kind === 'transition').flatMap(e => e.times.map(x => x.start)).sort((a, b) => a - b) : m.cuts, types: tx.length >= 3 ? tx : null };
  files['SKILL.md'] = skillOf({ ...entry, name: slug }, guide);
  return { entry: MEM.put('styles', slug, entry, files, { auto: true }), tasks: TASKS.list({ ref: t.key }).map(TASKS.brief) };
}
// the agent saved the effects or fonts of a reel that became a style: the style takes them up
export async function refresh(s, ref) { let t; try { t = RFX.target(s, ref); } catch { return null; } const e = MEM.list('styles').find(x => x.from && x.from.ref === t.key); return e ? make(s, ref, e.title).catch(err => { console.error('style from a reel: ' + err.message); return null; }) : null; }
