// Dev tool, not part of Studio: look at how a drawn card moves before it ships. Writes one PNG.
//   node kit/card-sheet.mjs --kind list --out sheet.png                    the motion sheet: 12 frames across the card
//   node kit/card-sheet.mjs --kind list --times 0.5,1.0,1.4 --out s.png    the contact sheet: the frames at these seconds
//   node kit/card-sheet.mjs --kind list --spec '{"items":["a","b"],"at":[0.5,1.2]}' --theme light --energy punchy --out s.png
//   node kit/card-sheet.mjs --job <name> --slot 2 --out s.png   the card the brain planned for slot 2 of a drafted job,
//                                                              with the words you say under each frame, so you can see a
//                                                              row land on its word
//   node kit/card-sheet.mjs --all --out <folder>                one sheet per kind: dark and light, at calm, standard and punchy
// Needs Chrome. A still card is made by ffmpeg, not drawn here, so it has no sheet.
// Words under the frames and the sheet before the motion are general review techniques (ideas only, no code copied;
// the words idea came from reading hypit: idea only, no hypit code).
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { createRequire } from 'module';
import * as MAKE from './studio/broll-make.mjs';

const require = createRequire(import.meta.url), CM = require('./studio/card-motion.cjs');
const KIT = dirname(fileURLToPath(import.meta.url));
// one plain example of every kind the page draws (the tests use them too)
export const SAMPLES = {
  chart: { title: 'Hours a week', bars: [{ label: 'Before', value: 12 }, { label: 'After', value: 3 }], unit: ' h' }, counter: { to: 40, suffix: '%', label: 'faster edits' },
  quote: { text: 'Cut on the word, not after it.', author: 'An editor' }, code: { title: 'cut.js', code: 'const cut = words(take)\nrender(cut)\nship()' }, terminal: { lines: ['$ npm run reel', 'reel ready in 40 s'] },
  kinetic: { words: ['Stop', 'guessing'], emphasis: 1, style: 'stack' }, list: { title: 'Three habits', items: ['Block mornings', 'Write it down', 'Ship Friday'], numbered: true },
  icon: { icon: 'rocket', label: 'Launch day', sub: 'six weeks out' }, diagram: { nodes: ['Record', 'Caption', 'Post'], shape: 'chain' }, versus: { left: { label: 'Manual', value: '6 h' }, right: { label: 'Agent', value: '20 min' }, win: 'right' },
  mockup: { frame: 'chat', lines: ['Is it done?', 'Posted an hour ago'] }, emoji: { emoji: 'fire', count: 3 }, headline: { kicker: 'This week', text: 'Short videos now edit themselves', date: '28 Nov' },
};
// the words said in (t0, t1] on the reel clock
export const wordsIn = (words, t0, t1) => (words || []).filter(w => w.start > t0 && w.start <= t1).map(w => String(w.word).trim()).join(' ');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// rows: [{ label, spec, times, said: [text per frame] }] -> a PNG of every row's frames with the time (and words) under each
export async function sheet(rows, chrome) {
  let cells = '';
  for (const r of rows) {
    const shots = await MAKE.frames(r.spec, r.times, { chrome });
    cells += `<h2>${esc(r.label)}</h2><div class="row">${shots.map((b, i) => `<figure><img alt="" src="data:image/png;base64,${b.toString('base64')}"><figcaption>${r.times[i].toFixed(2)} s${r.said && r.said[i] ? `<b>${esc(r.said[i])}</b>` : ''}</figcaption></figure>`).join('')}</div>`;
  }
  const most = Math.max(...rows.map(r => r.times.length)), ctx = await chrome.newContext({ viewport: { width: 40 + most * 190, height: 600 }, javaScriptEnabled: false, offline: true });
  try {
    const page = await ctx.newPage();
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>body{margin:20px;background:#15171b;color:#e8e8e4;font:13px Inter,Arial,sans-serif}h2{font-size:14px;margin:14px 0 6px}.row{display:flex;gap:10px}figure{margin:0;width:180px}img{width:180px;display:block;border-radius:6px}figcaption{margin-top:4px;color:#9aa0a8}b{display:block;color:#ffcc33;min-height:1.2em}</style>${cells}`, { waitUntil: 'load' });
    return await page.screenshot({ type: 'png', fullPage: true });
  } finally { await ctx.close(); }
}
const spread = (secs, n) => Array.from({ length: n }, (_, i) => +((secs - 1 / 24) * i / (n - 1)).toFixed(3));

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = process.argv.slice(2), opt = k => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : null; }, die = m => { console.error(m); process.exit(2); };
  const out = opt('out'); if (!out) die('usage: node kit/card-sheet.mjs (--kind <kind> | --job <name> --slot <n> | --all) [--spec json] [--times a,b,c] [--theme dark|light] [--energy calm|standard|punchy] --out <file.png or folder>');
  const look = { ...(opt('theme') ? { theme: opt('theme') } : {}), ...(opt('energy') ? { energy: opt('energy') } : {}) };
  const chrome = await MAKE.launch();
  try {
    if (a.includes('--all')) {
      mkdirSync(out, { recursive: true });
      for (const k of Object.keys(SAMPLES)) {
        const rows = ['dark', 'light'].flatMap(theme => CM.ENERGIES.map(energy => ({ label: `${k}, ${theme}, ${energy}`, spec: { kind: k, ...SAMPLES[k], seconds: 3, theme, energy }, times: spread(3, 8) })));
        writeFileSync(join(out, `${k}.png`), await sheet(rows, chrome)); console.log(join(out, `${k}.png`));
      }
    } else {
      let spec, said = null, label, start = 0, words = [];
      if (opt('job')) {
        const build = join(KIT, '..', 'jobs', opt('job'), 'build'), plan = JSON.parse(readFileSync(join(build, 'plan.json'), 'utf8')), slot = (plan.broll || []).find(s => s.n === +opt('slot'));
        if (!slot || !slot.fill || !slot.fill.card) die(`no drawn card on slot ${opt('slot')} of ${opt('job')} (the slots with one: ${(plan.broll || []).filter(s => s.fill && s.fill.card).map(s => s.n).join(', ') || 'none'})`);
        spec = { ...slot.fill.card, ...look }; start = slot.start; label = `${opt('job')} slot ${slot.n}: ${MAKE.titleOf(spec)}, from ${start} s`;
        words = require('./spoken.cjs').timeline(JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')).segs, build);
      } else {
        const kind = opt('kind'); if (!SAMPLES[kind]) die(`--kind: ${Object.keys(SAMPLES).join(', ')}`);
        spec = { kind, ...SAMPLES[kind], ...(opt('spec') ? JSON.parse(opt('spec')) : {}), ...look }; label = `${MAKE.titleOf(spec)} (${spec.theme || 'dark'}, ${spec.energy || 'standard'})`;
      }
      const times = opt('times') ? opt('times').split(',').map(Number) : spread(CM.secsOf(spec), 12);
      if (words.length) said = times.map((t, i) => wordsIn(words, i ? start + times[i - 1] : start - 0.2, start + t));
      writeFileSync(out, await sheet([{ label, spec, times, said }], chrome)); console.log(out);
    }
  } finally { await chrome.close(); }
}
