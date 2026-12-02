// The B-roll brain bench (SPEC section 11): the v2.0 bar measured from the brain's plan, in BOTH modes Will asked
// for ("bar": "both" in kit/brain.json): offline with nothing connected, and with an AI agent connected. Each run
// plans every fixture (tests/fixtures/brain, one per content type, or your own transcripts with --words) and writes a
// scorecard of the measured rows. No render, no network: the "agent" mode uses a stub agent that places a free
// library find on every shot the brain marks for footage (kit/studio/brain-fill.mjs footageFor), the way a real
// agent does through use_found_asset.
//
//   npm run brain-bench                          both modes, every fixture, scorecard to jobs/brain-bench/scorecard.md
//   npm run brain-bench -- --mode offline        one mode (offline | agent)
//   npm run brain-bench -- --out <folder> --json
//
// With a real agent (docs/studio.md, "The default path and the brain bench"): connect it to Studio, start a new video
// with every default, draft it and let the agent answer "Find free footage". Then read build/plan-check.json (the
// brain rows), build/plan.json (brain.stats) and credits.json of that job. The rated half of section 11 (six rendered
// retest videos, rated by a person) is run by hand.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const B = require('./brain.cjs'), SEC = require('./sections.cjs'), CFG = require('./brain.json');
const FILL = await import('./studio/brain-fill.mjs');
export const MODES = { offline: { network: false, agent: false, keys: {}, gen: { on: false } }, agent: { network: true, agent: true, keys: {}, gen: { on: false } } };
const LOW = new Set(['story', 'opinion']); // story and opinion: 3 or more shots per 30 s is the bar

export function fixtures(dir = join(ROOT, 'tests', 'fixtures', 'brain')) {
  return readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'snapshots.json').map(f => { const x = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const words = x.words.map(([start, end, word]) => ({ start, end, word })); return { ...x, words, len: +(words[words.length - 1].end + 0.3).toFixed(3) }; });
}

// the stub agent: a found photo on every footage shot, with a license Studio accepts, the same every run
export function stubAgent(plan) {
  const found = [];
  for (const s of plan.slots) {
    const ft = FILL.footageFor({ ...s.extra, layout: s.extra.layout }, plan.beats[s.extra.beat - 1].text, t => String(t).toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3).slice(0, 3).join(' '));
    if (ft) found.push({ beat: s.extra.beat, at: s.start, kind: ft.kind, query: ft.query, src: { stage: 'research', source: 'commons', license: { id: 'cc-by', name: 'CC BY 4.0' }, author: { name: 'Stub' } } });
  }
  return found;
}

// one fixture in one mode: the measured rows of the scorecard. pass: every row that applies holds.
export function measure(f, mode = 'offline') {
  const can = MODES[mode], p = B.plan({ job: f.id, words: f.words, len: f.len, bounds: SEC.bounds(f.words, f.len), point: f.point, repo: { on: f.id === 'repo' }, can });
  const found = mode === 'agent' ? stubAgent(p) : [];
  // the brain rows on the plan itself; the license row also sees what the agent placed
  const red = B.check(p, null, null, { words: f.words }).filter(r => !r.ok).map(r => r.id);
  if (found.length) { const cut = { inserts: found.map(x => ({ file: 'found.jpg', at: x.at, dur: 2, place: 'full', src: x.src })) }; if (B.check(p, cut, null, { words: f.words }).some(r => r.id === 'brain-license' && !r.ok)) red.push('brain-license'); }
  const per30 = n => +(n * 30 / (p.len || 1)).toFixed(1), st = p.stats, kinds = new Set([...p.overs.map(o => o.type), ...p.slots.map(s => s.extra.type), ...found.map(x => x.kind)]).size;
  const rows = [];
  const row = (id, ok, value, bar) => rows.push({ id, ok, value, bar });
  if (!p.repo) {
    row('shots', per30(st.shots) >= (LOW.has(p.type) ? 3 : 5), per30(st.shots), LOW.has(p.type) ? '3 or more per 30 s' : '5 or more per 30 s');
    row('kinds', kinds >= 3, kinds, '3 or more');
    // the ceiling plus 1 s wherever a word gap exists: the brain's own brain-ceiling row measures exactly that
    row('still', !red.includes('brain-ceiling'), st.longestStill, `ceiling ${p.pace.ceiling} s plus 1 where a word gap exists`);
    // inside the energy's band: one every punchEvery seconds at the slowest (kit/brain.json energy rows), unless the
    // picture is already too busy to take one: no word gap on your face 1.5 s or more from every other change
    // shortcut: counted from the plan; on a real take kit/brain.cjs punchCut can drop one with no quiet to cut in
    const lo = Math.floor(30 / p.pace.punchEvery[1]), ch = [0, p.len, ...p.overs.map(o => o.start), ...p.slots.flatMap(s => [s.start, s.end]), ...p.punches.map(x => x.at)];
    const room = f.words.slice(1).map((w, i) => [f.words[i].end, w.start]).filter(([a, e]) => e - a >= B.MIN_QUIET).map(([a, e]) => (a + e) / 2)
      .filter(t => t > 1 && t < p.len - 1 && ch.every(c => Math.abs(c - t) >= 1.5) && !p.slots.some(s => s.kind === 'full' && t > s.start - 0.3 && t < s.end + 0.3)).length;
    const few = per30(st.punches) < lo && p.len >= 20;
    row('punches', !few || !room, per30(st.punches) + (few && !room ? ' (no room for more)' : ''), `${lo} or more per 30 s, or no still stretch left to take one`);
  }
  row('plan check', !red.length, red.join(', ') || 'all green', 'every brain row green');
  row('licenses', !red.includes('brain-license') && found.every(x => CFG.licenses.includes(x.src.license.id)), found.length, 'every find on the allow list');
  return { id: f.id, type: p.type, energy: p.energy, mode, len: p.len, found: found.length, rows, pass: rows.every(r => r.ok) };
}

export function bench({ modes = Object.keys(MODES), list = fixtures() } = {}) {
  const runs = []; for (const mode of modes) for (const f of list) runs.push(measure(f, mode));
  const by = m => runs.filter(r => r.mode === m);
  // kit/brain.json "bar": both modes must hold ("both"), or only the one it names; the other is still reported
  const gate = MODES[CFG.decisions.bar] ? [CFG.decisions.bar] : modes;
  return { runs, modes: Object.fromEntries(modes.map(m => [m, { pass: by(m).every(r => r.pass), failed: by(m).filter(r => !r.pass).map(r => r.id) }])), pass: gate.every(m => by(m).every(r => r.pass)) };
}

export function scorecard(b) {
  const L = ['# B-roll brain bench', '', `The bar is measured in both modes, and ${MODES[CFG.decisions.bar] ? 'the ' + CFG.decisions.bar + ' mode has to meet it' : 'both have to meet it'} (kit/brain.json "bar": "${CFG.decisions.bar}"). ${b.pass ? 'Every measured row holds.' : 'Some rows fail, listed below.'}`, ''];
  for (const [m, s] of Object.entries(b.modes)) L.push(`- ${m === 'offline' ? 'Offline, nothing connected' : 'With an AI agent connected (stub agent)'}: ${s.pass ? 'pass' : 'FAIL on ' + s.failed.join(', ')}`);
  for (const m of Object.keys(b.modes)) {
    L.push('', `## ${m}`, '', '| Video | Type | Shots per 30 s | Kinds | Longest still (s) | Punch-ins per 30 s | Plan check | Finds | Pass |', '|---|---|---|---|---|---|---|---|---|');
    for (const r of b.runs.filter(x => x.mode === m)) { const v = id => { const x = r.rows.find(y => y.id === id); return x ? `${x.value}${x.ok ? '' : ' (under the bar)'}` : 'n/a'; };
      L.push(`| ${r.id} | ${r.type}, ${r.energy} | ${v('shots')} | ${v('kinds')} | ${v('still')} | ${v('punches')} | ${v('plan check')} | ${r.found} | ${r.pass ? 'yes' : 'no'} |`); }
  }
  L.push('', 'Rated by a person (hook, fit, variety, rhythm, polish, 0 to 2 each) on the six rendered retest videos: run by hand, see SPEC section 11.');
  return L.join('\n') + '\n';
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const a = process.argv.slice(2), opt = k => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : null; };
  const mode = opt('mode'); if (mode && !MODES[mode]) { console.error(`--mode is ${Object.keys(MODES).join(' or ')}`); process.exit(2); }
  const b = bench({ modes: mode ? [mode] : undefined, list: opt('words') ? fixtures(resolve(opt('words'))) : fixtures() });
  const out = resolve(opt('out') || join(ROOT, 'jobs', 'brain-bench')); mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'scorecard.md'), scorecard(b)); writeFileSync(join(out, 'scorecard.json'), JSON.stringify(b, null, 1) + '\n');
  if (process.argv.includes('--json')) console.log(JSON.stringify(b.modes)); else console.log(`brain bench: ${Object.entries(b.modes).map(([m, s]) => `${m} ${s.pass ? 'pass' : 'FAIL (' + s.failed.join(', ') + ')'}`).join('; ')}. Scorecard: ${join(out, 'scorecard.md')}`);
  process.exit(b.pass ? 0 : 1);
}
