// Plan check: lints a job's captions.js and cut.json against the edit rules before you render.
//   npm run check                       -> the shipped examples plus a self-test of the copy lint
//   npm run check -- <job>              -> jobs/<job>/build (or pass a build/ folder path)
//   node kit/check.mjs <build> --warn-only   (reel.cjs runs this; prints, never fails)
// Errors (exit 1): copy that breaks the humanizer standard (em dashes, "not X but Y", staged run-ups, dramatic closers,
// hype words) in captions, titles or the script; a repeated or unknown title entrance; more than 7 titles; an unknown
// transition, sound or film-finish name. Warnings: flicker on a middle title, a sound on every cut, more than 2 big punches, a possible
// forced triad, the script shape (40-55 words, 15-20 s; over 25 s cut a middle sentence), and beat-sync on with no bed.
import { execFileSync } from 'child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { coverage, loadMenu, showcaseHas, sourceCatalogIds } from './menu.mjs';
import { checkContract } from './contract.mjs';
import { join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const R = createRequire(import.meta.url)('./rules.cjs');
const SFXPLAN = createRequire(import.meta.url)('./sfx-plan.cjs');
const B = createRequire(import.meta.url)('./beats.cjs');
const SPLITL = createRequire(import.meta.url)('./split.cjs');
const KIT = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(KIT);
const argv = process.argv.slice(2), warnOnly = argv.includes('--warn-only');
const target = argv.find(a => !a.startsWith('--'));

function checkJob(captionsFile, cutFile, label) {
  const errs = [], warns = [];
  const CAP = captionsFile && existsSync(captionsFile) ? R.readCaptions(captionsFile) : { flips: [] };
  const flips = CAP.flips || [];
  for (const f of flips) {
    const { errs: e, warns: w } = R.lintCopy(f.text);
    e.forEach(x => errs.push(`caption ${f.start}s "${f.text}": ${x}`)); w.forEach(x => warns.push(`caption ${f.start}s: ${x}`));
  }
  for (const k of ['card', 'cta']) if (CAP[k]) for (const v of Object.values(CAP[k])) if (typeof v === 'string') R.lintCopy(v).errs.forEach(x => errs.push(`${k}: ${x}`));
  const raw = flips.filter(f => f.mode === R.TITLE_MODE);
  const plain = R.resolveTitles(CAP).filter(t => !t.effect && !R.FREE_BUILDS.includes(t.build)).length; // a title with an effect, or words that come in round you, uses no entrance
  if (plain > R.ENTRANCES.length && !CAP.entranceRepeat && !CAP.titleEntrance) errs.push(`${plain} titles; there are ${R.ENTRANCES.length} entrances and none repeats in one video`);
  for (const t of raw) { if (t.effect != null && t.effect !== false && !R.TITLE_EFFECTS.includes(t.effect)) errs.push(`title ${t.start}s: unknown effect "${t.effect}" (${R.TITLE_EFFECTS.join(', ')})`); if (t.exit != null && t.exit !== false && !R.TITLE_EXITS.includes(t.exit)) errs.push(`title ${t.start}s: unknown exit "${t.exit}" (${R.TITLE_EXITS.join(', ')})`); }
  const seen = {};
  for (const t of raw) if (t.entrance) {
    if (!R.ENTRANCES.includes(t.entrance)) errs.push(`title ${t.start}s: unknown entrance "${t.entrance}" (${R.ENTRANCES.join(', ')})`);
    // a repeat is allowed when you chose it (a titles lock with fewer entrances than titles, or npm run choices --apply)
    if (seen[t.entrance] && !CAP.entranceRepeat && !CAP.titleEntrance) errs.push(`title ${t.start}s: entrance "${t.entrance}" already used at ${seen[t.entrance]}s`);
    seen[t.entrance] = t.start;
  }
  const sorted = raw.slice().sort((a, b) => a.start - b.start);
  sorted.forEach((t, i) => { if (t.flicker && i > 0 && i < sorted.length - 1) warns.push(`title ${t.start}s: flicker is for the hook and payoff only; it is ignored on a middle title`); });
  const layerOk = (v, where) => {
    if (v == null || v === '') return;
    if (!R.TITLE_LAYERS.includes(String(v).toLowerCase())) errs.push(`${where}: unknown title layer "${v}" (front, behind, auto)`);
  };
  layerOk(CAP.titleLayer, 'titleLayer');
  if (CAP.panelLayer != null && !R.PANEL_LAYERS.includes(CAP.panelLayer)) errs.push(`panelLayer "${CAP.panelLayer}" (front, behind, auto)`);
  for (const t of raw) layerOk(t.layer, `title ${t.start}s`);
  // font lockups: "hero" must name words that are in the phrase; "lockup" must use a known arrangement
  const ARR = ['stack', 'overlap', 'inline'];
  const words = t => String(t).replace(/\|/g, ' ').split(/\s+/).filter(Boolean).map(w => w.toLowerCase().replace(/[^a-z0-9']/g, ''));
  const heroOk = (f, h) => { const ws = f.words && f.words.length && f.mode !== R.TITLE_MODE ? f.words.map(w => String(w[2]).toLowerCase().replace(/[^a-z0-9']/g, '')) : words(f.text);
    if (typeof h === 'string') { const want = words(h); return want.length && ws.some((_, i) => want.every((w, k) => ws[i + k] === w)); }
    return Array.isArray(h) && h.length && h.every(i => Number.isInteger(i) && i >= 0 && i < ws.length); };
  for (const f of flips) {
    if (f.hero !== undefined && !heroOk(f, f.hero)) errs.push(`flip ${f.start}s: hero ${JSON.stringify(f.hero)} is not in "${f.text}" (word indices from 0, or the words themselves)`);
    if (f.lockup && typeof f.lockup === 'object' && f.lockup.arrange && !ARR.includes(f.lockup.arrange)) errs.push(`flip ${f.start}s: lockup arrange "${f.lockup.arrange}" (${ARR.join(', ')})`);
  }
  if (CAP.lockup && CAP.lockup.arrange && !ARR.includes(CAP.lockup.arrange)) errs.push(`lockup arrange "${CAP.lockup.arrange}" (${ARR.join(', ')})`);
  if (CAP.captionPosition && !['top', 'middle', 'bottom'].includes(CAP.captionPosition)) errs.push(`captionPosition "${CAP.captionPosition}" (top, middle, bottom)`);
  for (const [k, vals] of [['captionWords', ['key', 'all', '1', '2', '3', '4', '5']], ['captionOutline', ['none', 'thin', 'thick']], ['titleOutline', ['none', 'thin']], ['captionShadow', ['none', 'soft']], ['captionCase', ['upper', 'lower', 'as-said']], ['captionLayer', ['front', 'behind', 'auto']], ['captionEntrance', ['pop', 'unfurl', 'cascade', 'orbit', 'warp', 'crystallize', 'compute', 'levitate', 'undulate', 'typewriter']]]) if (CAP[k] && !vals.includes(String(CAP[k]))) errs.push(`${k} "${CAP[k]}" (${vals.join(', ')})`); // captionWords: a number is the pill's words at once, key or all is key words only (kit/key-words-only.cjs)
  if (CAP.captionColor && !/^#[0-9a-f]{6}$/i.test(CAP.captionColor)) errs.push(`captionColor "${CAP.captionColor}" (a #rrggbb colour)`);
  for (const k of ['heroAlpha', 'partnerAlpha']) { const v = (CAP.lockup || {})[k]; if (v !== undefined && !(typeof v === 'number' && v >= 0.2 && v <= 1)) errs.push(`lockup ${k} ${JSON.stringify(v)} (a number from 0.2 to 1: how see-through that part of a lockup is)`); }
  if (CAP.serifI !== undefined && typeof CAP.serifI !== 'boolean') errs.push(`serifI ${JSON.stringify(CAP.serifI)} (true puts two short serifs on a capital I that is a plain bar; leave it out for the I as the font draws it)`);
  // graphics (kit/graphics.json): an icon or screen file that is named must exist; leaving it out draws the placeholder
  for (const f of flips.filter(x => x.mode >= 9 && x.mode <= 38)) {
    const file = f.mode === 10 || f.mode === 19 ? f.icon : f.mode === 11 ? f.src : null;
    if (file && !existsSync(resolve(dirname(captionsFile), file))) errs.push(`graphic ${f.start}s: no file at ${file}`);
    if (f.mode === 9 && f.layer && !['front', 'behind'].includes(f.layer)) errs.push(`graphic ${f.start}s: layer "${f.layer}" (front, behind)`);
    if (f.mode === 9 && f.shape && !['seal', 'starburst'].includes(f.shape)) errs.push(`graphic ${f.start}s: shape "${f.shape}" (seal, starburst)`);
    if (f.mode === 11 && f.layer && !R.PANEL_LAYERS.includes(f.layer)) errs.push(`screen card ${f.start}s: layer "${f.layer}" (front, behind, auto)`);
    if (f.mode >= 12 && f.layer && !R.PANEL_LAYERS.includes(f.layer)) errs.push(`graphic ${f.start}s: layer "${f.layer}" (front, behind, auto)`);
    for (const [m, nm] of [[14, 'checklist'], [30, 'ticker'], [32, 'feature cards']]) if (f.mode === m && !(Array.isArray(f.items) ? f.items.length : String(f.items || '').trim())) errs.push(`${nm} ${f.start}s: no items`);
    if (f.mode === 24 && !String(f.values || '').trim()) errs.push(`data chart ${f.start}s: no values`);
    // the worded fields of graphics 12 to 38 follow the copy rules too (a code card and a terminal session are code, so they are left alone)
    if (f.mode >= 12 && f.mode !== 23 && f.mode !== 28) for (const v of [f.text, f.sub, f.left, f.right, f.keyword, ...(Array.isArray(f.items) ? f.items : []), ...(Array.isArray(f.details) ? f.details : [])]) if (typeof v === 'string' && v) R.lintCopy(v).errs.forEach(x => errs.push(`graphic ${f.start}s: ${x}`));
  }
  if (CAP.captionStyle && !['kinetic', 'oneword', 'classic', 'pill', 'hormozi', 'karaoke', 'one-word'].includes(CAP.captionStyle)) errs.push(`captionStyle "${CAP.captionStyle}" (kinetic, oneword, classic, pill, hormozi, karaoke, one-word)`);
  if (cutFile && existsSync(cutFile)) {
    const C = JSON.parse(readFileSync(cutFile, 'utf8')), TL = R.timeline(C);
    layerOk(C.titleLayer, 'cut.json titleLayer');
    if (C.lockup && C.lockup.arrange && !ARR.includes(C.lockup.arrange)) errs.push(`cut.json lockup arrange "${C.lockup.arrange}" (${ARR.join(', ')})`);
    for (const [k, h] of Object.entries(C.hero || {})) { const f = flips.find(x => Math.abs(x.start - +k) < 0.006 && (x.mode === 0 || x.mode === R.TITLE_MODE)); if (!f) errs.push(`cut.json hero "${k}": no caption or title starts at ${k}s`); else if (!heroOk(f, h)) errs.push(`cut.json hero "${k}": ${JSON.stringify(h)} is not in "${f.text}"`); }
    (C.segs || []).forEach((s, i) => { if (s.transition && R.xfadeMode(s.transition) === undefined) errs.push(`seg ${i}: unknown transition "${s.transition}" (kit/transitions.json)`); });
    for (const k of Object.keys(C.sfx || {})) if (!R.SFX[k] && !(C.sounds || {})[k]) errs.push(`sfx "${k}": use ${Object.keys(R.SFX).join(', ')}, or add it to "sounds" in cut.json`);
    for (const h of C.sfxHits || []) if (!SFXPLAN.lookup(h.id)) errs.push(`sfxHits "${h.id}" is not in kit/sfx/sfx.json`);
    for (const [k, s] of Object.entries(C.sounds || {})) if (!s.file || !existsSync(resolve(dirname(cutFile), s.file))) errs.push(`sounds.${k}: no file at ${s.file}`);
    for (const [k, s] of (C.inserts || []).entries()) { if (s.place != null && !SPLITL.PLACES.includes(s.place)) errs.push(`inserts[${k}]: place "${s.place}" (${SPLITL.PLACES.join(', ')})`); if (Array.isArray(s.run) && !s.file) continue; /* a fast run before its first build: kit/reel.cjs makes its clip and sets file and dur */ if (!s.file || !existsSync(resolve(dirname(cutFile), s.file))) errs.push(`inserts[${k}]: no file at ${s.file}`); if (!(+s.dur > 0) || +s.at < 0 || +s.at + +s.dur > TL.total + 0.01) errs.push(`inserts[${k}]: at ${s.at} + dur ${s.dur} is outside the ${TL.total} s cut`); }
    if (C.bed) { const lib = R.isBed(C.bed);
      if (!existsSync(lib ? R.bedFile(C.bed) : resolve(dirname(cutFile), String(C.bed)))) errs.push(lib ? `bed "${C.bed}": kit/music/${R.BEDS[C.bed].file} is missing (beds.json lists it)` : `bed "${C.bed}": not a library bed (npm run music) and no such file`); }
    const seams = TL.seams.map(x => x.toFixed(2));
    if (seams.length >= 3) for (const k of R.CUT_SOUNDS) { const on = R.sfxHits((C.sfx || {})[k]).map(h => h.t.toFixed(2)); if (seams.every(x => on.includes(x))) warns.push(`sfx.${k} is on every cut. Fewer and deeper: keep it for the big cuts.`); }
    const n = Object.values(C.sfx || {}).reduce((a, l) => a + R.sfxHits(l).length, 0) + (C.sfxHits || []).length;
    if (n > Math.max(3, TL.total / 3)) warns.push(`${n} sounds in ${TL.total.toFixed(1)} s; fewer and deeper reads better`);
    const bp = (C.segs || []).filter(s => s.bigPunch).length;
    if (bp > 2) warns.push(`${bp} big punches; use them on the cut after the hook and the cut into the payoff`);
    const finishes = [{ where: 'cut.json', raw: C.finish }, ...(C.segs || []).map((s, i) => ({ where: `seg ${i}`, raw: s.finish }))];
    for (const { where, raw } of finishes) {
      if (raw == null || raw === false || raw === '') continue;
      try { B.parseFinish(raw); } catch (e) { errs.push(`${where}: ${e.message}`); }
    }
    if (C.beatWindow != null && !(C.beatWindow >= 0 && C.beatWindow <= 0.5)) errs.push(`beatWindow ${C.beatWindow} should be between 0 and 0.5 seconds`);
    if (C.beatSync && !C.bed) warns.push('beatSync is on but there is no bed to analyse; punches and SFX will not snap');
    if (C.dropHits && C.dropHits.length) {
      const TL = R.timeline(C), cap = {};
      for (const h of C.dropHits) {
        const t = Array.isArray(h) ? h[0] : h;
        const seg = TL.segs.find(s => t >= s.start - 0.001 && t < s.end + 0.001);
        const i = seg ? seg.i : -1;
        cap[i] = (cap[i] || 0) + 1;
      }
      for (const [i, n] of Object.entries(cap)) if (n > B.MAX_SHAKES_PER_SEG) warns.push(`seg ${i}: ${n} drop shakes; cap is ${B.MAX_SHAKES_PER_SEG} per shot`);
    }
    // script shape from the spoken captions (pills/captions only)
    const spoken = flips.filter(f => f.mode === 0 || f.mode === 1).map(f => f.text).join(' ').split(/\s+/).filter(Boolean).length;
    if (spoken) R.scriptShape(spoken, TL.total - (C.tail ?? 0.3)).forEach(x => warns.push(x));
  }
  return { label, errs, warns };
}

const results = [];
// one test file as one line of the report (the older runners below are written out by hand)
function runTest(file, label, env) {
  const errs = [];
  try { execFileSync(process.execPath, [join(ROOT, 'tests', file)], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, ...env } }); }
  catch (e) { errs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
  results.push({ label, errs, warns: [] });
}
{
  const v = SFXPLAN.validateManifest();
  results.push({ label: 'kit/sfx/sfx.json', errs: v.errs, warns: v.warns });
}
if (target) {
  let b = resolve(target);
  if (!existsSync(join(b, 'cut.json')) && existsSync(join(ROOT, 'jobs', target, 'build'))) b = join(ROOT, 'jobs', target, 'build');
  if (!existsSync(b) || !statSync(b).isDirectory()) { console.error('No build folder at ' + b); process.exit(1); }
  results.push(checkJob(join(b, 'captions.js'), join(b, 'cut.json'), b));
} else {
  const ex = join(KIT, 'example');
  results.push(checkJob(join(ex, 'captions.awakening-hero.js'), join(ex, 'cut.awakening-hero.json'), 'kit/example (awakening)'));
  results.push(checkJob(null, join(ex, 'cut.real-footage.json'), 'kit/example (real footage)'));
  // self-test: the lint must catch these and pass the clean line
  const bad = ['It is not a tool but a team', 'Here\u2019s the thing: it works', 'Here\'s the thing', 'This changes everything \u2014 fast', 'We delve into the landscape', 'Let that sink in.'];
  const miss = bad.filter(x => !R.lintCopy(x).errs.length);
  const self = { label: 'copy lint self-test', errs: miss.map(x => `lint missed: "${x}"`), warns: [] };
  if (R.lintCopy('Drop your clip in the inbox and ask for the reel.').errs.length) self.errs.push('lint flagged a clean line');
  results.push(self);

  // example Reel.md recipes: valid, and their title copy passes the lint
  {
    const RM = createRequire(import.meta.url)('./reelmd.cjs');
    const dir = join(ROOT, 'examples', 'recipes');
    const errs = [];
    for (const f of (existsSync(dir) ? readdirSync(dir) : []).filter(f => f.endsWith('.Reel.md'))) {
      try {
        const r = RM.load(join(dir, f)); const v = RM.validate(r);
        v.errs.forEach(e => errs.push(`${f}: ${e}`));
        r.titles.forEach(t => R.lintCopy(t.text || '').errs.forEach(e => errs.push(`${f} title #${t.n}: ${e}`)));
      } catch (e) { errs.push(`${f}: ${e.message}`); }
    }
    results.push({ label: 'example recipes (Reel.md)', errs, warns: [] });
  }

  // contract.json matches the real CLIs (kit/contract.mjs); the agent-facing files carry no em dashes
  results.push({ label: 'contract.json matches the CLIs', errs: checkContract(), warns: [] });
  {
    const errs = [];
    for (const f of ['contract.json', 'CONTRIBUTING.md']) if (existsSync(join(ROOT, f)) && readFileSync(join(ROOT, f), 'utf8').includes('\u2014')) errs.push(`${f} has an em dash`);
    const skillsDir = join(ROOT, 'skills');
    for (const name of existsSync(skillsDir) ? readdirSync(skillsDir) : []) {
      if (name === 'humanizer') continue; // vendored unchanged (MIT); it may keep its own punctuation
      const f = join('skills', name, 'SKILL.md');
      if (existsSync(join(ROOT, f)) && readFileSync(join(ROOT, f), 'utf8').includes('\u2014')) errs.push(`${f} has an em dash`);
    }
    results.push({ label: 'SKILL.md and contract.json copy', errs, warns: [] });
  }
  // the effect skills and the skill index follow the catalogs (kit/effect-skills.mjs)
  results.push({ label: 'effect skills and the skill index (skills/aigent-studio)', errs: (await import('./effect-skills.mjs')).checkSkills(), warns: [] });
  // releases: the package.json version has a CHANGELOG section and plain-words notes in docs/releases (kit/release-notes.mjs)
  {
    const errs = [];
    const { section, draft } = await import('./release-notes.mjs');
    const ver = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
    const log = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');
    const items = section(log, ver);
    if (!items || !items.length) errs.push(`CHANGELOG.md has no "## ${ver}" section with entries`);
    else if (!draft(log, ver, ['docs/x.png']).includes(`raw.githubusercontent.com/wrg32786/aigent-talking-head/v${ver}/docs/x.png`)) errs.push('release:notes draft does not link screenshots from the tag');
    const notes = join(ROOT, 'docs', 'releases', `v${ver}.md`);
    if (!existsSync(notes)) errs.push(`docs/releases/v${ver}.md is missing (npm run release:notes -- --write, then edit it)`);
    for (const f of existsSync(join(ROOT, 'docs', 'releases')) ? readdirSync(join(ROOT, 'docs', 'releases')) : []) if (readFileSync(join(ROOT, 'docs', 'releases', f), 'utf8').includes('\u2014')) errs.push(`docs/releases/${f} has an em dash`);
    results.push({ label: `release ${ver}: CHANGELOG section and docs/releases/v${ver}.md`, errs, warns: [] });
  }
  // style packs (packs/), locks and the choices table: shipped packs valid with previews, docs/packs.md lists each
  {
    const req = createRequire(import.meta.url);
    results.push({ label: 'locks self-test (kit/locks.cjs)', errs: req('./locks.cjs').selfTest(), warns: [] });
    results.push({ label: 'choices self-test (kit/choices.cjs)', errs: req('./choices.cjs').selfTest(), warns: [] });
    results.push({ label: 'glossary self-test (kit/glossary.cjs)', errs: req('./glossary.cjs').selfTest(), warns: [] });
    results.push({ label: 'keyword logos self-test (kit/brands.cjs)', errs: req('./brands.cjs').selfTest(), warns: [] });
    const K = req('./packs.cjs'), errs = K.selfTest(), doc = join(ROOT, 'docs', 'packs.md');
    if (!existsSync(doc)) errs.push('docs/packs.md is missing; run npm run pack:preview -- --docs-only');
    else { const md = readFileSync(doc, 'utf8'); for (const p of K.shipped()) { if (!md.includes(`### ${p.name} `)) errs.push(`docs/packs.md is missing pack ${p.name}`); if (md.includes('\u2014')) { errs.push('docs/packs.md has an em dash'); break; } } }
    results.push({ label: 'style packs (packs/)', errs, warns: [] });
    const tp = join(ROOT, 'tests', 'packs.test.cjs'), terrs = [];
    try { execFileSync(process.execPath, [tp], { cwd: ROOT, stdio: 'pipe' }); }
    catch (e) { terrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 6).join(' | ')); }
    results.push({ label: 'pack tests (tests/packs.test.cjs)', errs: terrs, warns: [] });
    const perrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'cut-points.test.cjs')], { cwd: ROOT, stdio: 'pipe' }); }
    catch (e) { perrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 6).join(' | ')); }
    results.push({ label: 'cut point tests (tests/cut-points.test.cjs: audio envelope, word ends, lead-ins, tighten, hidden pauses, noises)', errs: perrs, warns: [] });
    const pyerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'python-json-utf8.test.cjs')], { cwd: ROOT, stdio: 'pipe' }); }
    catch (e) { pyerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 6).join(' | ')); }
    results.push({ label: 'Python reads text files as UTF-8 (tests/python-json-utf8.test.cjs: no open() or read_text() in the platform encoding)', errs: pyerrs, warns: [] });
    const shperrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'recreate-shotplan.test.cjs')], { cwd: ROOT, stdio: 'pipe' }); }
    catch (e) { shperrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Recreate shot plan tests (tests/recreate-shotplan.test.cjs: a multi-shot reference to a recipe, one take re-cut on word boundaries with framing per shot, sounds, boxes, titles by role, transcript offset, an end in a pause)', errs: shperrs, warns: [] });
    const rperrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'recreate-plan.test.cjs')], { cwd: ROOT, stdio: 'pipe' }); }
    catch (e) { rperrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Recreate module and plan.json tests (tests/recreate-plan.test.cjs: one scale, per-shot settings, sounds, shakes, graphics, accent, a recipe draft writes build/plan.json, read first with cut.json refShots as the fallback)', errs: rperrs, warns: [] });
    const rgerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'reframe-grade.test.cjs')], { cwd: ROOT, stdio: 'pipe' }); }
    catch (e) { rgerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'reframe and grade match tests (tests/reframe-grade.test.cjs: the crop that puts your face on the reference face, the zoom limit of the source, the face box kept inside, the Reel.md face and lab keys, YuNet end to end, the skin-protected LUT, one LUT when the shots agree, the assembler applying both)', errs: rgerrs, warns: [] });
    const fwerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'facewindow.test.cjs')], { cwd: ROOT, stdio: 'pipe' }); }
    catch (e) { fwerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Instagram Feed 4:5 and square 1:1 tests (tests/facewindow.test.cjs: the face-tracked window stays inside the picture, follows the face, holds still on a still shot, eases at a cut; the ffmpeg formula matches; file names and plain labels; split and framed b-roll fitted to the frame; a short reel rendered to 1080x1350 with everything inside the safe area and off the face)', errs: fwerrs, warns: [] });
    // the app's bars and buttons (kit/safe-areas): the rule and its numbers, then the layout pass keeping to it in Chrome
    for (const [f, what] of [
      ['safe-areas.test.cjs', 'safe areas (tests/safe-areas.test.cjs: the margins of Instagram Reels, Stories and posts, Facebook Reels, TikTok and Shorts, the larger ones for a paid ad, the part every app leaves clear, the grid crops, one plain sentence for a box under a button, full-frame art allowed to bleed, the choice kept in cut.json, the plan check row, the differences from kit/exports.json, the sources, and the storyboard zones as boxes on the page that no render can read)'],
      ['safe-areas-layout.test.mjs', 'the layout pass keeps clear of the app\'s buttons (tests/safe-areas-layout.test.mjs: a title and a sticker low on the right end left of the button column, a logo leaves the top bar, a card that fills the frame is left alone, nothing moves and the frames are the same pixels when everything was inside, an export keeps its own margins, the opening title inside the grid crop)']]) {
      const e = [];
      try { execFileSync(process.execPath, [join(ROOT, 'tests', f)], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
      catch (x) { e.push(String(x.stderr || x.stdout || x.message).trim().split('\n').slice(0, 8).join(' | ')); }
      results.push({ label: what, errs: e, warns: [] });
    }
    const slerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'stylelook.test.cjs')], { cwd: ROOT, stdio: 'pipe' }); }
    catch (e) { slerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Copy the look tests (tests/stylelook.test.cjs: a style look from a teardown with none of its words or times, save, load and list, cuts only in your own pauses, stickers on your own words, the look\'s titles and sounds, build/match.json, --style-look refused with --recipe)', errs: slerrs, warns: [] });
    const scerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'ref-scenes.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { scerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'scenes made from a reference (tests/ref-scenes.test.mjs: safe scenes kept once, a teardown makes its sticker, labels and effects as REF menu items, --scenes, no bed, timer and number title slots)', errs: scerrs, warns: [] });
    const snerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'snapshots.test.cjs')], { cwd: ROOT, stdio: 'pipe' }); }
    catch (e) { snerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 6).join(' | ')); }
    results.push({ label: 'reel snapshot tests (tests/snapshots.test.cjs: the build behind each reel, reopen)', errs: snerrs, warns: [] });
    const mcerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'manual-cuts.test.cjs')], { cwd: ROOT, stdio: 'pipe' }); }
    catch (e) { mcerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 6).join(' | ')); }
    results.push({ label: 'cuts by hand (tests/manual-cuts.test.cjs: a stretch cut out of a clip, the noise finder)', errs: mcerrs, warns: [] });
    runTest('clip-sync.test.mjs', 'Lip sync in the clip cutter (tests/clip-sync.test.mjs: fleet 47, a clip of kit/clip.py starts its picture and its sound on one frame of the take\'s 24 fps grid, so a flash and a click cut from 30 and 29.97 fps takes off the grid stay within half a frame as assemble.cjs plays them, and the voice level is one gain per take, not a loudnorm per clip)');
    runTest('insert-gaps.test.cjs', 'Adjacent full-screen inserts leave no talking-head gap (tests/insert-gaps.test.cjs: times snap to the frame grid, tiny gaps close so the clips meet on the same frame, keepGap leaves a planned hole, two clips assembled back to back have no gap frames, flash_check flags a 1-frame dip that recovers)');
    runTest('studio-tab-setup.test.mjs', 'New video tab and Needs setup (tests/studio-tab-setup.test.mjs: the tab opens the New video popover, a Needs setup tile says what is missing and where)');
    runTest('cut-best-lines.test.mjs', 'Cut defaults (tests/cut-best-lines.test.mjs: lap4a and lap5c, a short whole ask is in the Best lines and the full edit ends on the last line said, and a planned line the kept part left out is added back to the pieces of a draft, a line set aside stays out; the full edit is the Best lines in order, no filler lines or edges, no real word taken for a filler, a long first line still gets in, the length shown matches the clip)');
    const serrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { serrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio tests (tests/studio.test.mjs: catalog, session, server, chat)', errs: serrs, warns: [] });
    const aerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-agent.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { aerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio agent tests (tests/studio-agent.test.mjs: reference links, settings, local model, agent channel over MCP, hook)', errs: aerrs, warns: [] });
    const fxerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-fixes.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { fxerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio fix tests (tests/studio-fixes.test.mjs: no terminal command on the page, Install, Send and Copy for my agent)', errs: fxerrs, warns: [] });
    const rerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-record.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { rerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio record tests (tests/studio-record.test.mjs: chunked take upload, mp4 conversion, takes over MCP)', errs: rerrs, warns: [] });
    const cerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-scripts.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { cerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio script tests (tests/studio-scripts.test.mjs: scripts API, MCP script tools, model-written scripts, takes with scripts)', errs: cerrs, warns: [] });
    const kerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-connect.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { kerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio connect tests (tests/studio-connect.test.mjs: Dropbox, Drive and direct footage links against a mock server, Connect agent commands, setup check)', errs: kerrs, warns: [] });
    const verrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-review.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { verrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio review tests (tests/studio-review.test.mjs: what to swap, clean-up pass, edit receipt, preview comments)', errs: verrs, warns: [] });
    const uerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-cut.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { uerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio cut tests (tests/studio-cut.test.mjs: output choice, candidates, chunked transcription, cut edits, MCP cut tools, model scoring, pull and adapt a script)', errs: uerrs, warns: [] });
    const hlerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-highlights.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { hlerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio highlight tests (tests/studio-highlights.test.mjs: sentence-safe windows, local scores, agent rescores, keep and the agent brief)', errs: hlerrs, warns: [] });
    const fderrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-folders.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { fderrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio folder tests (tests/studio-folders.test.mjs: folder list API, folders only, no secrets or escapes, page header, New folder, Open folder, native dialog hook, the one-line install)', errs: fderrs, warns: [] });
    const berrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-broll.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { berrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio b-roll tests (tests/studio-broll.test.mjs: API keys never shown, Pexels, Pixabay and Higgsfield against a mock, library, lane and placements, credits, generate approval, MCP b-roll tools)', errs: berrs, warns: [] });
    const posterrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-post.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { posterrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio post tests (tests/studio-post.test.mjs: Buffer, R2 and Cloudinary against a mock, links refused, per-channel limits, drafts by default, post now needs a confirm, H.264, MCP Buffer tools)', errs: posterrs, warns: [] });
    const szerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-sizes.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { szerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio sizes tests (tests/studio-sizes.test.mjs: 9:16 always, the Feed 4:5 and square as sizes, one --export list, plain file labels, the Feed file of a version, make a size, MCP sizes)', errs: szerrs, warns: [] });
    const ses = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-session.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { ses.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio session tests (tests/studio-session.test.mjs: footage patch, no-op replies, one bed, your words, keyword logos, Instagram by yt-dlp, Install, late cancel)', errs: ses, warns: [] });
    const nverrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-videos.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { nverrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio video tests (tests/studio-videos.test.mjs: New video keeps or resets the look, nothing deleted, per-job sessions, open a past video, refused while busy, MCP list_videos, new_video, open_video)', errs: nverrs, warns: [] });
    const rterrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-reset.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { rterrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio reset tests (tests/studio-reset.test.mjs: uploading new footage starts a fresh edit, leftover B-roll leaves the timeline, files stay, Clear all B-roll with undo, MCP clear_broll and fill_slot clear+all, Keep my look)', errs: rterrs, warns: [] });
    const fierrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-finish.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { fierrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio finish tests (tests/studio-finish.test.mjs: what the one Render makes, eight steps and their old names, one render path, Your edit, MCP get_edit and studio_run from and exports)', errs: fierrs, warns: [] });
    const puberrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-publish.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { puberrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio publish kit tests (tests/studio-publish.test.mjs: cover title off the face, post copy per platform, ZIP of the reel)', errs: puberrs, warns: [] });
    const sterrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-steps.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { sterrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio step map tests (tests/studio-steps.test.mjs: the 8 steps, old step names land, one step per layer, menu links, match chips)', errs: sterrs, warns: [] });
    for (const [f, what] of [
      ['wizard-steps.test.mjs', 'Studio builder step map (tests/wizard-steps.test.mjs: one decision per screen, every option owned by one step or All options, featured options real, plain copy)'],
      ['script-craft.test.mjs', 'Script craft skill (tests/script-craft.test.mjs: the skill ships, has no em dash, skips word-for-word recreates, does not invent numbers, and the Studio agent docs load it)'],
      ['reference-match.test.mjs', 'Reference match (tests/reference-match.test.mjs: title colours and front or behind are read from the frames, the person confirms the colours before a draft, and the confirmed colours and place reach the drawn titles; aigent-os keeps its case; clicks off keeps whooshes; text over a bright cutaway is caught)'],
      ['studio-script-engine.test.mjs', 'Studio script engine (tests/studio-script-engine.test.mjs: scripts for strangers use plain roles, a proof line, credit the people and end on the pitch and call to action; paste blocks hold only words to say; picks are kept; long chat messages are refused, not cut; a failed teardown names the missing Python tools, not a stack line)'],
      ['studio-reply-style.test.mjs', 'Studio chat reply style (tests/studio-reply-style.test.mjs: the chat agent prompt, CHAT-FIRST, the Studio skill, studio_reply and the fallback LLM all tell the agent to lead with the result and not restate or recap)'],
      ['studio-recordings.test.mjs', 'Studio recordings (tests/studio-recordings.test.mjs: takes from every video and the holding folder, Use in a video moves a held take and copies another video\'s, no clashing take numbers, plain refusals)'],
      ['studio-takes.test.mjs', 'Studio takes (tests/studio-takes.test.mjs: Keep take keeps only that take, a retake replaces it, new footage keeps the look, reference and point, Keep my look off, a silent take says so)'],
      ['demos-visible.test.mjs', 'Menu previews (tests/demos-visible.test.mjs: every effect, graphic, finish and title layer has a small moving preview that visibly changes the picture, every sound has a waveform)'],
      ['preview-face.test.mjs', 'Live text preview (tests/preview-face.test.mjs: the preview serves the render own overlay files, no sample word lands on the face in any combination, key words grow in turn and off changes nothing)'],
      ['face-sanity.test.mjs', 'the face track keeps no misread, and one cleaned by hand stays (tests/face-sanity.test.mjs: fleet 18, 21, brief26 C3, three chest-sized boxes are held to the last good face under both Pythons and the count is said, a closer shot that lasts stays; a facezone.json marked hand is used byte for byte while the picture is the same, and kept as facezone.hand.json when it changes)'],
      ['no-frozen-blend.test.mjs', 'blends at a cut are real frames (tests/no-frozen-blend.test.mjs: fleet 12, brief26 E1, a moving bar keeps moving through a crossfade, read past the out point of the shot before (kit/handles.cjs); a file with no room past it gives a hard cut and says so; a timing taken back brings every seam back and the log names the plain ones; Studio blends one take only at its hook and CTA unless the person picks every cut)'],
      ['sections.test.cjs', 'Reel sections (tests/sections.test.cjs: hook, body and CTA on each segment, transitions only on the seams a timing keeps)'],
      ['plan-check.test.mjs', 'Plan check (tests/plan-check.test.mjs: a Hook only filter over the whole video caught and fixed in round 2, transitions picked and timed, key words, titles, repo shots, call to action, moments to look at, the render checks, looked-at checks)'],
      ['repo-broll.test.mjs', 'Repo or tool feature mode (tests/repo-broll.test.mjs: README pictures in order with headings, no badges or tiny logos, every URL and redirect hop DNS checked and pinned, 25 MB cap, pictures and videos only, split and takeover plan)'],
      ['repo-mockups.test.mjs', 'Repo mode animated cards (tests/repo-mockups.test.mjs: the README score that decides the fallback, real commands and features read from the README, which scenes a weak and a good README get, every scene a window card with a selection box, nothing runs or loads, the cache)'],
      ['wizard-plan.test.mjs', 'Studio builder plan (tests/wizard-plan.test.mjs: defaults per pace, plain errors, a plan sets the same picks as the classic clicks, classic changes read back, no titles and no filters as locks, the route and MCP tools, the Template Library)'],
      ['studio-cut-server.test.mjs', 'Studio Cut server tests (tests/studio-cut-server.test.mjs: the Cut routes, the point, topics, Pacing and the stitched previews over HTTP)'],
      ['studio-stages.test.mjs', 'Studio stage status tests (tests/studio-stages.test.mjs: teardown log lines to the stage line, the list and the bar)'],
      ['studio-ref-clear.test.mjs', 'Studio reference clear tests (tests/studio-ref-clear.test.mjs: a stopped breakdown\'s line goes when the reference is cleared or replaced)'],
      ['py-utf8.test.mjs', 'Python reads and writes utf-8 (tests/py-utf8.test.mjs: every text open() names the encoding, so a breakdown works on Windows)'],
      ['label-check.test.cjs', 'app labels and check (tests/label-check.test.cjs: an app label carries its OCR confidence, a low one is a doubt, "check" in a Reel.md graphics line reaches the flip)'],
      ['fast-cutout.test.mjs', 'the fast cutout and head over box (tests/fast-cutout.test.mjs: fast and best mask names, fast the default and sized by the lite weights, the box layout with its outline and handles, with ffmpeg a render where the head covers the box edge)'],
      ['split-panel.test.mjs', 'the split panel (tests/split-panel.test.mjs: the head band covers the shadow under the seam in 9:16, 4:5 and 1:1; a wide clip is shown whole on its own blur, flush on the seam; with ffmpeg, a render with no shadow on the head)'],
      ['reference-reel.test.mjs', 'a reel from a reference (tests/reference-reel.test.mjs: titles read over fog B-roll, the closing title stays up 2 s, cuts at the reference\'s pace, B-roll of the exact subject in the right place and silent, word clusters round the head)'],
      ['effect-inventory.test.mjs', 'the effects of a reference (tests/effect-inventory.test.mjs: frames at the times asked, a checked list per reference, effects mixed from two references, missing ones said, no draft before the person chose, the italic word over the bold one is drawn in two layers)'],
      ['effect-list.test.mjs', 'a list of effects people can read (tests/effect-list.test.mjs: a long one is the 8 the reels do most, in groups, each reel in turn; "more" brings the next 24 at once, also by the agent; every effect has one number in every part, and they pick by it)'],
      ['reference-only.test.mjs', 'the reference alone sets the look, and every word shows (tests/reference-only.test.mjs: no glitch, intro, overlay, grade or color of ours under a reference, its own transitions and no tint, a bold and script font pair, every frame read before a draft and not again for the next video with the same reel, one clock for captions and titles, every word said drawn as it is said, each old default changed and the plan the same, a color the person left out is in no title, brush word or graphic)'],
      ['look-boundary.test.mjs', 'one place decides the look (tests/look-boundary.test.mjs: no renderer reads a style setting from anywhere but the resolved look, kit/look.cjs; the look is frozen and the edit it comes with has no style left in it)'],
      ['library-recipes.test.mjs', 'creator library recipes (tests/library-recipes.test.mjs: all 27 recipes pass the schema, the store loads them, every style skill ships, and the credit note says no media is included)'],
      ['library-retrieval.test.mjs', 'creator library retrieval (tests/library-retrieval.test.mjs: closest() is stable, explains itself, follows style and what the person asked for)'],
      ['library-boundaries.test.mjs', 'creator library boundaries (tests/library-boundaries.test.mjs: files at most 400 lines, kit/library stands alone, the engine files do not mention it, find_reference_recipes is registered)'],
      ['house-look.test.mjs', 'a reel with no reference is drawn as it always was (tests/house-look.test.mjs: the plan, every ffmpeg command and, with Chrome, every word drawn, for four house styles, against a snapshot)'],
      ['cloud.test.mjs', 'the cloud boost (tests/cloud.test.mjs: off unless asked, a malformed token never beats the Modal config file, no Modal set up runs everything here, the keyframes sent to the cloud are the ones the mask asks for, test shards balanced, thin hooks and short-lived containers)'],
      ['cloud-render.test.mjs', 'the final picture in time chunks (tests/cloud-render.test.mjs: a synthetic reel made whole and in 3 chunks by the code the cloud containers run matches frame for frame, PSNR and SSIM, no frame repeated or dropped at a seam, the clicks of its sound on their flashes and no gap or pop at a seam; seams clear of B-roll and shake hits, every time of a chunk moved, nothing assemble.cjs reads left unhandled, one thin hook; no network, the cloud run is tests/cloud-render-live.mjs)'],
      ['module-boundaries.test.mjs', 'new work is a module of its own (tests/module-boundaries.test.mjs: no module under kit/ uses a private part of another, reads the look by itself or has colors of its own; a new one is in kit/modules.json; what did so before is on a list that only gets shorter; long files are a note)'],
      ['cut-frame.test.mjs', 'a cut that moves them in the frame (tests/cut-frame.test.mjs: fleet 24, a word-pinned cut frames the shot after it by zoom, punchX and punchY, with or without a transition, the values held in range, taken back as it was)'],
      ['rea-launch.test.mjs', 'the teardown starts rea-video where Windows lets it run (tests/rea-launch.test.mjs: report 7 #10, the kit\'s Python runs the module on Windows, a refused launcher falls back to it, a failed run is not retried; the teardown uses it)'],
      ['render-priority.test.mjs', 'renders run below your own programs (tests/render-priority.test.mjs: fleet 15, a step Studio starts is lowered to below normal and never raised, STUDIO_PRIORITY=normal leaves it, the step runner uses it)'],
      ['local-pairs.test.mjs', 'a pairing of your own is in Studio\'s menu and can be picked (tests/local-pairs.test.mjs: fleet 13, kit/fonts/local/pairings.json is listed beside ours as yours, Studio takes the pick and drafts in it)'],
      ['finish-drain.test.mjs', 'the colour drains out of a moment under the titles (tests/finish-drain.test.mjs: fleet 54, the drain finish is built from numbers only, and in a real assemble the shot turns grey over its length while a title over it stays red)'],
      ['broll-replace.test.mjs', 'a fixed file for a clip keeps its id (tests/broll-replace.test.mjs: fleet 43, the same Vault item with the new file, one clip not two, the old file kept, a new thumbnail, what plays is the new file; the other kind or a missing id refused; the page route and the agent tool)'],
      ['broll-plain.test.mjs', 'a B-roll clip that cuts in and out plain (tests/broll-plain.test.mjs: fleet 50, plain on a slot leaves out the reference slot\'s effects, takeover, type and layer and keeps its border; without it nothing changes; fill_slot and the slot API take it)'],
      ['lockup-looks.test.mjs', 'see-through on the bold word only, and a script whose capital I is a loop (tests/lockup-looks.test.mjs: fleet 45, 29, heroAlpha draws the bold word at 0.85 and the small words whole; a partner line with a capital I leaves Mr Dafoe for the other face; faces.json marks the loop I faces)'],
      ['bed-start.test.mjs', 'music that starts late (tests/bed-start.test.mjs: fleet 52, a bed start below 0 is a lead, the track comes in that late in kit/assemble.cjs and the beat grid moves by it; 0 and later starts are as before)'],
      ['scene-hold.test.mjs', 'a scene that ends on a cut, and scenes that start together (tests/scene-hold.test.mjs: fleet 49, 53, hold kept with a scene and its flip and drawn whole on the last frame, two scenes at one start keep their own frames, a scene drawn as frames starts on the 24 fps grid)'],
      ['lockup-ink.test.mjs', 'a lockup\'s words keep their ink apart (tests/lockup-ink.test.mjs: fleet 56, 35, 57, kit/lockup-rules.cjs moves a script line off the caps by ink boxes with tilt and descenders, keeps 0.12 em between an inline script and its bold word, says what cannot get clear; drawn: no partner touches its bold word, Mr Dafoe spaces its words 0.36 em)'],
      ['layout-face-veto.test.mjs', 'a graphic is never slid onto the face (tests/layout-face-veto.test.mjs: fleet 30, kit/safe-fit.cjs offFace turns down a safe-area move onto the eyes for a smaller size, the other side or under the chin, else leaves it out; drawn: a sticker past the Reels safe edge lands off the eyes and the log says where)'],
      ['layout-honest.test.mjs', 'the layout says what it moved and hid (tests/layout-honest.test.mjs: fleet 41, one plain line per hide with its seconds, per move over 40 px with its way and why, per side line sent to the chest band; the render log prints each and its count is their number)'],
      ['place-side.test.mjs', 'a line beside the head is sized from the face then (tests/place-side.test.mjs: fleet 24, 40, a squeezed side line goes to the chest band and layout.json says so, a wide room is not capped at the old 1.7 times, the same line has less room beside the face before it moves)'],
      ['export-45-relayout.test.mjs', 'the 4:5 Feed version lays its words out again (tests/export-45-relayout.test.mjs: fleet 10, titles of every kind and place, a kinetic caption and a sticker drawn in the Feed frame: none is ever cut off by the frame, as it lands or after, each stands inside the safe rect once in place and off the face; a box past the frame edge is measured whole, a slam lands inside the frame)'],
      ['one-font-pair.test.mjs', 'one font pair per video (tests/one-font-pair.test.mjs: fleet 6, brief26 E3, a second font pick replaces the first and the draft carries one pair, a video saved with several drafts in the newest; the cycle of pairs only when a look asks for it)'],
      ['contrast-p20.test.mjs', 'a caption in the ink that reads, scene by scene (tests/contrast-p20.test.mjs: fleet 4, 19, 20, kit/band_ink.py reads the 20th percentile pixel by pixel, stripes pass on their average and fail; our own look turns to the dark ink on a light picture, a reference copy keeps its gold with the shadow and patch; a line over a cut from a light clip to a dark one is split at the cut; a bright split panel gets the dark ink; drawn in dark ink in its window)'],
      ['boost-windows.test.mjs', 'hard-to-read words, worked out again on every render (tests/boost-windows.test.mjs: fleet 3 and 16, kit/boost-windows.cjs clears the windows of an earlier build, pads a low moment 0.3 s but never across a seam or a B-roll edge, two renders of one picture give the same windows; boost off reaches the render as well as the draft through one boostArgs)'],
      ['caption-shadow-none.test.mjs', 'no shadow when they say no shadow (tests/caption-shadow-none.test.mjs: fleet 2, captionShadow none takes the shadow off kinetic captions and titles, not only the one-word style; a boosted moment and a title\'s own shadow keep theirs; one rule, kit/text-ink.cjs how())'],
      ['title-letters.test.mjs', 'every letter of a title (tests/title-letters.test.mjs: each font has the letters of an English title, a letter it lacks comes from the nearest font and the agent is told in plain words, no block over a capital I in any font, Red Hat Mono and Mr Dafoe included (fleet 1); the serifs on an I are off unless the person asks, and Studio sends their switch to the draft and the render (fleet 28))'],
      ['ref-motion.test.mjs', 'the motion of the references (tests/ref-motion.test.mjs: how their titles come in and where they stand is measured on their frames, ours get the same share in two ways and no more, a title across the chest takes its short caption along, a locked title and a brush word stay where they are, rings and circles of theirs are carried into a plan that has none, once each, and titles that all stand still are flagged before the storyboard is shown)'],
      ['title-moves-spread.test.mjs', 'titles that move when none can (tests/title-moves-spread.test.mjs: every title but the last already has an entrance, or there is room for one only, and the draft goes on with the titles as they were)'],
      ['clip-search.test.mjs', 'real footage first (tests/clip-search.test.mjs: every free library with video is asked for the whole phrase and then for fewer of its words, the right animal doing the right thing comes first, never a single picture or a license that cannot be used, a busy library is asked once more, a photo is taken only when no library has a clip, and fetch_clip says where it looked and hands over a sheet of frames with their times; no network, the download needs ffmpeg and says so without)'],
      ['clean-still.test.mjs', 'pictures over the video without strangers (tests/clean-still.test.mjs: a captured page loses its videos with a play button and the faces, closes up, and keeps its header, name and text, words nobody may see are left out, a headline on a picture stays readable, such a picture is not taken from the web, a README or a free library unless they asked to see it, and the storyboard flags one that is on a spot all the same; needs Chrome, ffmpeg and Python with OpenCV, and says so without)'],
      ['page-card.test.mjs', 'a page on screen is a page card (tests/page-card.test.mjs: the top of the page with its name and picture, with no picture its own bar and name cut over the first fine print, else its name in the colors and font of the reel; no body text and no fine print; the line of the captions free in every place, and out of the app\'s bars and buttons also when the still has grown; plain cuts where it covers the person; made by itself when a captured page goes on a spot; the storyboard says so for a wall of text, fine print, a caption on the page and a fade over the face; lap5c, the strip shows the page\'s name and rating by default and never its byline alone, a name read with l for I is still found, and page_region picks its bar, its name or a part of it)'],
      ['palettes.test.mjs', 'colors to pick from (tests/palettes.test.mjs: four named palettes or more as swatches in the chat, with the picture of the fonts in the same question, one from each reel with the way its color runs down the letters, some built from the reel and their own footage, none with a color they are over, which is remembered for every video, the pick sets the color of each title role, no draft before it)'],
      ['placing.test.mjs', 'the storyboard is what the render makes (tests/placing.test.mjs: every word is where the render draws it, in the safe area of the size you render; the face is read once; only the pieces that changed are made again)'],
      ['text-gate.test.mjs', 'no storyboard with text nobody can read (tests/text-gate.test.mjs: a card with any is never ready, the board says what, where and why, the sign-off and the render are refused until it is fixed or the person wants it like that)'],
      ['blob-check.test.mjs', 'the blob check (tests/blob-check.test.mjs: a made-up bold, a thick outline with closed letters, a tight heavy title and a heavy font too small fail, a clean gold title and a brush word pass, in the scenes of an agent too; a card with a blob is not ready; a reference with no outlines gives a draft with none)'],
      ['names.test.mjs', 'names as the person writes them and exact case across every word of an as-written title (tests/names.test.mjs: lap5e, under a caps style the word list sets the letters of a name in a title and the style its case (aigent-os is AIGENT-OS, eBay is EBAY, also in a title they asked for and with the name only in the glossary), capitals typed in a title stay, small letters only with asWritten, captions keep the spelling, on the frames too; lap5c, part of a name of several words as the big word of a caps style draws in capitals, all of it, and the check takes it as the name, asWritten keeps a title as typed, and stars may be the big word; found in the brief, the word list and the fixes of the transcript, a word they write in capitals too (Comment FREEDOM, also in a short message) but not one they only stress (TOO loud); written letter for letter in titles, captions and labels, also where the rest is in capitals; one that was changed is flagged on the frames, so the storyboard is not ready and the judge says so; one that was learned wrongly is taken back and stays out until they write it again)'],
      ['captions-empty.test.mjs', 'an empty entry in captions.js (tests/captions-empty.test.mjs: null, a hole and {} are left out by the one reader, every step of a draft and of a render has the same with it as without it, the page and the cutout leave it out too)'],
      ['caption-breaks.test.mjs', 'captions that end where you pause (tests/caption-breaks.test.mjs: no caption ends on a word that leans on the next one, in nine scripts; a title takes the words along that would be left hanging; no comma goes into the transcript for it; captions are whole at once, where the reference has them and in its size)'],
      ['arc-title.test.mjs', 'titles on a curve (tests/arc-title.test.mjs: centered over the head, the same on both sides, no steep letters; straight where there is no room for that; never picked by the plan itself; text turned by hand until it stands steep or hangs to one side is flagged)'],
      ['title-stack.test.mjs', 'lines of a title that stand over each other (tests/title-stack.test.mjs: three lines with no big word named are a stack in the heavy letters with the middle one in the accent color and a small line is clean capitals, as the reels of the look have them, never tiny plain text; a short word like AI is on the line of the big word it belongs to, as big as it is; the word laid over the big one is about as wide; a small piece on top of a big word, or one off to a side, is flagged)'],
      ['text-check.test.mjs', 'the text check (tests/text-check.test.mjs: the four frames the owner circled in Loop 3 are caught, letters on letters, a caption under a title, stretched letters, words in the wrong order, text on the face and cut off; the same words placed by Studio have none of it; a locked title stays where it was put)'],
      ['ref-match-tools.test.mjs', 'matching a reference (tests/ref-match-tools.test.mjs: titles curved round the head and behind the person, a font per title role, every kind of transition made and found again, titles and cuts on a word, the lead reference changed, storyboard previews)'],
      ['studio-learns.test.mjs', 'an editor that learns (tests/studio-learns.test.mjs: every effect says when and where to use it, a font that was fetched too; what the agent builds is saved, there after a restart and on the words of a new video; lessons merge; a chat that never names an effect gets a plan that fits; "looks good" in the chat signs off the cards; the look back at a render and its judge; the run report; the memory page)'],
      ['dense-style.test.mjs', 'a dense kinetic style (tests/dense-style.test.mjs: each word of a title with its own time, place, size, angle, curve, font, color and layer; word piles and rings round the head, off the face; the word of "Comment X" is the hero and stays 2 s; no long talk without text; titles over every overlay; glitch off draws no glitch; phone shaped pages; a draft checked against the reference before the person sees it)'],
      ['take-end.test.mjs', 'a reel ends on moving picture (tests/take-end.test.mjs: where a take really ends is found when it is probed, also a damaged file and one that stands still; the closing title stands over the take itself, never over a frozen frame; with no more picture the reel ends there)'],
      ['studio-task-failed.test.mjs', 'a failed draft or render reaches your agent by itself (tests/studio-task-failed.test.mjs: queued for the agent with the last lines of what ran, so it tells the user what happened and what it does next; nothing for a finished task, another kind, a draft nobody asked for or a chat that is not the agent\'s)'],
      ['chat-notes.test.mjs', 'the notes in the chat (tests/chat-notes.test.mjs: one for each thing that really changed, B-roll only when it is settled, what they picked in plain words and once, no names of settings or tools, also not in an answer; no note names the program the agent runs in; B-roll that picked itself is said once, also after a real draft; the agent answers what they wrote before it drafts)'],
      ['judge-picks.test.mjs', 'the judge asks for what was picked (tests/judge-picks.test.mjs: an effect of a reference nobody picked is never asked for, the pace between two references is right, every word on screen is seen, also a lone I, a curved title and two words side by side)'],
      ['judge.test.mjs', 'the strict judge (tests/judge.test.mjs: every word said, drawn and really on the frames, cuts matched to the reference, each flag with numbers, times and a fix, the label on a video, the effort switch; with ffmpeg and Chrome, a quick render of a draft is judged)'],
      ['board-shows-all.test.mjs', 'the storyboard shows everything (tests/board-shows-all.test.mjs: the B-roll a render adds is on the board and the draft stays as it was, full and split B-roll, scenes and drawn cuts in the pictures, how long a render takes and what it costs)'],
      ['skills-fire.test.mjs', 'skills fire on their own (tests/skills-fire.test.mjs: one short main file, topic files that say when to read them, each kind of line with when, where, avoid, effects and tools that exist, and a plan that picks them from plain words)'],
      ['style-from-reel.test.mjs', 'my styles (tests/style-from-reel.test.mjs: a reel becomes a style with its fonts, colors, text, pace, cuts and effects, kept as a skill a later video can use; what Studio cannot make yet goes on the build list with frames until it is built)'],
      ['versions.test.mjs', 'versions (tests/versions.test.mjs: every change is one, undo, redo, compare and going back, the answer says what changed and what was left alone, a locked card stays the person\'s)'],
      ['point-and-say.test.mjs', 'point and say (tests/point-and-say.test.mjs: a click on a picture is a time, a place and what is there, and the agent gets exactly that)'],
      ['preview-fails.test.mjs', 'a preview that fails stops nobody (tests/preview-fails.test.mjs: the quick preview has one size with an effect of the last pass under a title behind the person, the crash of Loop 4c; after two failures in a row Studio tells the person once and the agent\'s draft waits for their answer; what they picked from their references is not taken out without their yes)'],
      ['spoken-coverage.test.mjs', 'a nearby hero cannot claim another spoken word'],
      ['opening-line.test.mjs', 'the complete opening headline is legible in the first 0.3 seconds'],
      ['shot-title-end.test.mjs', 'titles hand over on the shot cut unless planned across it'],
      ['list-start.test.mjs', 'one built list from the first frame of its take'],
      ['planned-titles.test.mjs', 'only the titles of the plan, and brush words that leave room (tests/planned-titles.test.mjs: with a plan they said yes to the draft makes no title of its own, BACK HERE of Loop 4c is gone, a title on other words is named until they asked for it; a brush word lies over the lower four tenths of the bold word as measured on the reference, Loop 4c is flagged; on the head or cap it is flagged, and behind the head the whole title stands clear of it)'],
      ['caption-color.test.mjs', 'captions in the color of the reel\'s captions (tests/caption-color.test.mjs: gold captions under gold titles are not the small words of a title, they stay gold in the gold somebody picked and follow the big words under other colors, white ones stay white, and the look Studio saves for a draft has it)'],
      ['word-clusters.test.mjs', 'word clusters on several lines under a kinetic reel (tests/word-clusters.test.mjs: a reel is kinetic by the share of its titles that move, the plan of Loop 4c with one cluster needs three, gets them on free lines and is not saved with fewer, a draft with fewer has a flag, and the clusters they picked are not taken off the list by sending it again; where they were picked a draft\'s piles stand round the head and shoulders as clusters, but for a pile whose words were placed one by one)'],
      ['caption-flashes.test.mjs', 'no caption that flashes by, and dead air said once (tests/caption-flashes.test.mjs: in Loop 4c "I spent" and "with only a" are read with their titles as a small line, "Want" joins the caption after it, nothing stands over the word they are asked to write, kinetic captions are left as they are; pauses of a second or more are said once in plain words with an offer to trim them)'],
      ['head-front.test.mjs', 'the head is in front of the words (tests/head-front.test.mjs: a title on the head goes under the person while it can be read, a short word, a lost first letter or more than the reels hide moves it off, the cut-out is asked for at those times, the check of every frame names a word in front of the head, never under B-roll or without a cut-out, a close-up, and on a split screen in the quick preview the head stands over the page)'],
      ['safe-fit.test.mjs', 'the one frame of an export and its app (tests/safe-fit.test.mjs: Studio\'s layout for the Reels export leaves no less room than the app the video is posted on and has its button column, a 4:5 or square post is its own frame, the frame reaches the page through the look, and on drawn frames a stack, a brush title, a small line and a caption all stand inside the safe area; a title whose words found their own spots keeps its place)'],
      ['title-outline-boost.test.mjs', 'outlines, and the help for hard-to-read words (tests/title-outline-boost.test.mjs: no outline by itself, a thin one where the look has it and never round a brush word, the Studio switch and its default, --no-boost)'],
      ['brush-legibility.test.mjs', 'brush emphasis meets 80 percent cap height with readable strokes at phone size, spans the shorter bold row and keeps at least 65 percent of every crossed letter clear'],
      ['studio-chat-path.e2e.mjs', 'the whole chat path, end to end (tests/studio-chat-path.e2e.mjs: Studio on a free port, the agent\'s real tools over stdio and a scripted agent, on a take of the sample presenter: brief, transcript sign-off, plan, a real draft and its storyboard; it fails when a title on the storyboard is in the app\'s top bar or was set there and pushed out, when the storyboard they asked for is not shown at the end of the next draft, or when the agent can draft more than three times with no word to them; needs ffmpeg, Chrome and the kit\'s Python)'],
      ['chat-not-lost.e2e.mjs', 'the person\'s words are never lost (tests/chat-not-lost.e2e.mjs: Loop 4e on the real chat path, a state read of a 57 KB session stays under its budget with their new message on top word for word and read only then, a reply with no replyTo answers only what the agent was shown, every result and refusal carries what they wrote meanwhile, and "hold off" refuses the agent\'s drafts, renders and edits until they say go)'],
      ['page-split.e2e.mjs', 'a page on the talking take is a split screen (tests/page-split.e2e.mjs: Loop 4e on the real chat path, the agent puts the Skool page on full and it is the split, the page on the top half and the person below with the head in front, for every place asked and in the render, and the agent is told why)'],
      ['brush-thick.test.mjs', 'a thin brush word is as heavy as the reel it is from (tests/brush-thick.test.mjs: Loop 4e, the dry brush KEPT, MISSED and AWAY of 10 to 16 px strokes are drawn at 19 px or more like the second reel, in the face\'s own shape and color with no outline or glow, their letters do not run together, a heavy brush and a script stay as they are)'],
      ['head-top.test.mjs', 'the real top of the head (tests/head-top.test.mjs: Loop 4e, the brush word MISSED sat on a tall camp hat; the top of the person over the face is measured from the cut-out, a crown only goes up, a take with a tall hat drawn on gets its crown at the hat\'s top, and NEVER with MISSED under it stands above the hat or behind the person, never in front on it)'],
      ['brand-logo.test.mjs', 'real logos only (tests/brand-logo.test.mjs: Loop 4e, the plan promised the real Claude icon and the video drew a "C" on a tile; with no real logo no name label goes on and the plan says so plainly, with the logo fetched for the video or in their brand list the label carries it and says where it came from, and the agent\'s own plan with a name label and no logo is refused with the reason; A4: Studio fetches a named product\'s logo by itself with a stand-in fetcher, keeps where it came from, adds only one it is sure of, and the plate lands on "Meta ads" once per 4 s)'],
      ['spoken-title-entrances.test.mjs', 'anchored phrases keep every spoken onset and late title ink is flagged independently of captions'],
      ['word-onset.test.mjs', 'words on their onsets (tests/word-onset.test.mjs: a synthetic voice of tone bursts, speech islands with 70 ms gaps merged, a phrase\'s first word 0.18 or 0.57 s early starts on its island, a word inside a phrase on the rise after its dip held to 0.25 s, no sound no move, order kept 0.06 s apart, and through the one clock every caption, title and graphic comes on frame_snap(onset - 0.06) with the cut and the sound untouched)'],
      ['script-sense.test.mjs', 'script sense (tests/script-sense.test.mjs: a cooking tip and a gym coach pitch read line by line, hook, not this that, credential, consequence, turn, list, price, tagline and ask, with their hero words and treatments; each set piece once, quiet before loud, focus zoom on the strongest four, a graphic every 6 s; the agent\'s own class and hero win; the reasons in plain words on the storyboard cards; the Skool ad as a library reference example read as it was cut, and nothing of it in the rules)'],
      ['live-sense.test.mjs', 'script sense on the live path (tests/live-sense.test.mjs: lap1 through the planner and the agent\'s own title edits, on a bakery script: the product a line names stays the big word when the agent moves the gold off it, a list line is the stacked list with each item big, a cluster with one small word round the head is its big words alone, and every storyboard card says its line\'s kind, hero and why, also after a trim; a reel with a brush word over a bold one gives the plan its fonts also when it only guides the video)'],
      ['line-typed-chat.test.mjs', 'the typed chat line (tests/line-typed-chat.test.mjs: "you just type one line" gets a chat box on "one line" with why, it starts typing on the first word and the last letter lands on the last word\'s start, inside the safe area and off the face as it moves, drawn frames where the words grow and the box goes after the send, and no box for a line of fifteen words with the reason)'],
      ['line-onset-effects.test.mjs', 'effects on the voice (tests/line-onset-effects.test.mjs: on a voice of tone bursts whose transcript starts each phrase 0.3 s early, every planned effect, title and graphic on a said word starts one or two frames before the word is heard and never after, each fire says its word and snaps to its onset, and a reel with nothing on its words is not changed by a byte)'],
      ['built-list.test.mjs', 'built lists keep spoken lead-ins in captions and show the first opening row on frame zero, with later rows on their item onsets'],
      ['line-sticky-stack.test.mjs', 'sticky words stacked (tests/line-sticky-stack.test.mjs: a run of short beats gets one line a beat, each on its word\'s onset within 0.05 s, all of it held together at least 0.4 s after the last, drawn frames that grow beat by beat and stay whole while held, off the face and inside the safe area, the list\'s hero leading)'],
      ['hero-word.test.mjs', 'the bold word of a caption line (tests/hero-word.test.mjs: twenty lines of the two-doors take get the number, the ask, the name, the question word, the negation or the action, never a filler such as Then, Before or It\'s; a lone filler joins the line before; the person\'s own hero stays; autocaption uses it on every kinetic line)'],
      ['land-together.test.mjs', 'lockups that land at once (tests/land-together.test.mjs: "$9 a month" takes its hero\'s onset in every word and holds 0.45 s, the next caption waits or joins when it would flash by, order kept, a spoken line untouched, and autocaption does it on kinetic lines)'],
      ['key-words-only.test.mjs', 'key words only (tests/key-words-only.test.mjs: "what is the cost of two doors" keeps what, cost, two, doors, "I\'ve spent" keeps spent, a name stays, a line of small words keeps its longest, one word every 0.6 s at the least, what went is said, the .srt keeps every word, autocaption turns it on for fast speech on a kinetic reel and not for slow speech or "all")'],
      ['end-card.test.mjs', 'the end card (tests/end-card.test.mjs: an ad that ends on its ask gets a card of 2 to 4 s on it, its button pressed on the last word, an organic video none; the reel runs on by the card with the voice and its cuts untouched, and taking it off gives the tail back; the storyboard lists it last; drawn it fills the frame and in 4:5 its words and button stand in the 4:5 window; verify flags a render that cuts it off)'],
      ['broll-places.test.mjs', 'bands round you and a flicker in (tests/broll-places.test.mjs: fleet 7 and 44, kit/broll-places.cjs, the clip above and below a band that holds the face for the whole span, laid out again inside a 4:5 frame with none cut off; a flicker takes turns with the picture under it for five frames, then holds; both drawn by kit/assemble.cjs on a synthetic clip, in the B-roll menu and fill_slot, each with its use)'],
      ['broll-span.test.mjs', 'one clip over several spots (tests/broll-span.test.mjs: fleet 8 and 42, a slot with span runs on as one insert with no cut at the spot edges until the next filled slot, the end of its clip or the reel; without it nothing changes; the picker leaves its spots alone; it follows its words after a new cut; fill_slot and the slot API take it)'],
      ['broll-anchor.test.mjs', 'a B-roll shot stays on its words (tests/broll-anchor.test.mjs: Loop 4d, the elk and the Skool page keep "bow hunting elk" and "the AIgent Academy" when the pauses are trimmed, on the spots that hold them now, also when a trim numbers the spots up and a shot waits for the one on its new spot to move on; a shot whose words are gone or whose spot has a shot stays; on a draft folder with a pause trimmed, the elk, the Skool page card and a pinned title start on their words in the cut that is rendered; wired into placing and every draft)'],
      ['draft-loop.test.mjs', 'the storyboard when they ask, every draft shown and one draft for each go (tests/draft-loop.test.mjs: the chat of Loop 4d step by step: make it and show me the storyboard shows it when the draft ends and the next draft waits for their word; lap2: a redraft nobody saw waits, and a second draft for one go waits until they write; hold off and stop hold until a go)'],
      ['plan-drop.test.mjs', 'the plan the agent edits is the plan the check reads (tests/plan-drop.test.mjs: lap4a, a title dropped through studio_plan_video with the person\'s yes in the same call leaves the plan, the word edits and the planned lines, so the missing-hero flag clears; a line made plain loses its titles; an old yes is still refused)'],
      ['plan-waiver.test.mjs', 'a plan flag they chose is waived (tests/plan-waiver.test.mjs: lap4a and lap4d, "small letters for now" and "keep AWAY as is" waive that one flag through POST /api/storyboard/waive with their message and why, noted, shown on the card, kept through a later draft; the card signs off and the render gate clears; text nobody can read is never waived)'],
      ['mcp-http.test.mjs', 'the Studio MCP survives a dropped pipe (tests/mcp-http.test.mjs: fleet 9, Studio answers MCP at /mcp with the same tools as npm run mcp on stdio; a tool call reaches this Studio on the port it listens on, the page names the agent from its handshake, a call with no handshake is answered, and another host, a cross-site page and anything but a POST are refused)'],
      ['caption-caps.test.mjs', 'a caption keeps its own letters (tests/caption-caps.test.mjs: lap4d, "keep AWAY as is" quoted a title drawn in capitals and every caption said AWAY; a word in capitals a title already shows is no name, the ask word and one no title shows still are)'],
      ['plan-fidelity.test.mjs', 'the board and the render follow the plan (tests/plan-fidelity.test.mjs: lap2 and lap3 replayed on a bakery script must fail: the hero small and low on the chest, a list small in a corner or on one line with a lead-in over it, a line with no words on screen, the name hero in small letters under a caps style with a second copy, a big word with its full stop, a page on the split as a slice of its middle, a push-in nobody asked for, a planned element no still shows, a redraft nobody saw; the planner\'s own plan drawn by the render\'s page must pass, and Studio puts right the full stop, the push-in and the missing words after a draft)'],
      ['plan-rendered.test.mjs', 'the plan on the render\'s own frames (tests/plan-rendered.test.mjs: lap5c on a pottery script, the face under the page, a title half on the page and its stars after the page\'s cut are flags in plain words, and a title wholly on the page that reads under 3 to 1 against it; before anything is drawn a title of a page or a B-roll shot ends at its cut, in the draft, the render and the storyboard; Studio ends the title at the cut and takes the camera move off the page, then renders again once; with ffmpeg and Python, a real split render of the demo reel pushed in after the page was placed is flagged from its frames and the one as placed is not)'],
      ['read-cache.test.mjs', 'a reference reel is read once (tests/read-cache.test.mjs: laps 4 and 5 read the same two reels again on every job; the same bytes under another name reuse the reading, kept apart from the jobs\' folders: two jobs of the same name and a moved first folder still reuse it, an older reader reads again, a second job\'s teardown runs no reader and --fresh does, and the first job\'s frame by frame read and list of effects count for the second)'],
      ['plain-cuts.test.mjs', 'an unplanned transition never replaces a planned cut (tests/plain-cuts.test.mjs: lap5d on a pottery class, a yes to the plan switches on what its lines fire and the lead reference\'s fonts, grade and captions, never a reference\'s title exit or every effect of both reels; plain cuts heard in the chat; any effect switches off with nothing in its place and stays off; with plain cuts no title\'s exit owns a cut; the print\'s border is the look\'s paper, never green from RGB planes)'],
      ['render-cuts.test.mjs', 'the checks see what the render draws (tests/render-cuts.test.mjs: lap5d on a garden tour, the quick preview draws a title\'s exit that moves the picture at a cut in one piece as the render does and the board\'s still falls in the middle of it; the board and the judge name that cut by the exit; a cut planned plain that a title\'s exit took, or whose frames move on the render, is a flag in plain words, Studio takes the exit off before it hands over; a clean cut, a title\'s own exit and a glitch seam are no flag)'],
      ['hook-word.test.mjs', 'the reel opens on its big word (tests/hook-word.test.mjs: lap5d on a bakery script, a first title on a later word of the hook starts at 0 with its first word landed on the first frame and no flicker, the words after it as said and their times kept; a title locked, pinned or edited, hookWord false, one past the hook or already at 0 is left alone; the captions do not write the word again and the judge does not call it early; the overlay draws it on frame 0)'],
      ['caption-ink.test.mjs', 'captions take the look (tests/caption-ink.test.mjs: lap5d on a coffee reel with amber captions, the look Studio makes from a reference it borrows from carries its caption ink when its captions are borrowed, a look with a caption ink gives the captions that ink, the nearest of the title colors picked, a white one stays white and a color asked for wins; it reaches the look of the words the caption check reads)'],
      ['caption-hole.test.mjs', 'a caption never reads with a hole (tests/caption-hole.test.mjs: lap5d, "We this and more" with TEACH lifted; on a garden and a bakery script a word a title lifts goes back into the middle of a caption, when a blink is joined to its neighbour and when captions are grouped round a title that came up before them; at the edge it stays out, and a word left out for another reason never comes back)'],
      ['title-fragments.test.mjs', 'whole title words on every entrance frame and a judge flag for a single truncated word'],
      ['entrance.test.mjs', 'how a big word comes on (tests/entrance.test.mjs: Higgsfield 9 and 16: a slam is opaque from its first frame and settles from 1.16, never wider than the screen; every bounce is the gentle 1.22 curve, and a script word has none)'],
      ['matte-check.test.mjs', 'the person matte checked after it is made (tests/matte-check.test.mjs: Higgsfield 5.2 and 16 on a synthetic person that moves: a matte in TV range reads 0.92 and fails, one a frame late fails, one short of frames fails, a good one passes, and the head box on every frame comes from the matte)'],
      ['split-cards.test.mjs', 'a page on the split and the titles (tests/split-cards.test.mjs: lap4a, a title up before the page hands over to it, one that comes with it is drawn under the panel and never on it, a card over the whole frame still holds every title, and the same page on two spots one after the other is one shot that never blinks off; lap5c, a title set by hand across the page\'s top edge is moved wholly onto the page or off it, never onto the face; on the frames with Chrome)'],
      ['camera-title-track.test.mjs', 'a camera move inside a title lifetime is measured at every frame'],
      ['camera-plan.test.mjs', 'the camera leaves the planned title its room (tests/camera-plan.test.mjs: lap3b, the first shot pushed in to match the reference left a thin strip above the head and the titles shrank: a push-in under a big word above the head is held back until the head is low enough, never past the take itself; lap5c, no camera effect while a page is on the split, in the render\'s effects pass and in the storyboard: the longer part of its window keeps off the page, or it goes; lap5c d8, nor on a line whose planned big word stands above the head, and a held-back push-in is rounded down, never back up)'],
      ['caption-floor.test.mjs', 'small sentence captions keep a measured x-height on screen and the judge flags undersized words'],
      ['split-cards.test.mjs', 'a page on the split and the titles (tests/split-cards.test.mjs: lap4a, a title up before the page hands over to it, one that comes with it is drawn under the panel and never on it, a card over the whole frame still holds every title, and the same page on two spots one after the other is one shot that never blinks off; on the frames with Chrome)'],
      ['camera-plan.test.mjs', 'the camera leaves the planned title its room (tests/camera-plan.test.mjs: lap3b, the first shot pushed in to match the reference left a thin strip above the head and the titles shrank: a push-in under a big word above the head is held back until the head is low enough, never past the take itself)'],
      ['cut-sense.test.mjs', 'cut sense and the In the Blink of an Eye skill (tests/cut-sense.test.mjs: ideas from Walter Murch\'s In the Blink of an Eye: a time inside a thought moves to the nearest sentence or phrase end, never into a word or onto a stub; a cut between two framings 3% to 25% apart is a warning, a clear change or none is not; a busy calm line, a heated line where nothing moves and a reel over one change a second are warnings; the judge passes them on as a note that holds up nothing; a long storyboard line ends at a thought end; the skill ships and Studio\'s agent is pointed at it)'],
      ['video-skills.test.mjs', 'the video AI skills, one folder for each book (tests/video-skills.test.mjs: every folder of video-ai-skills/ is found with its name and when to use it, a new folder with a SKILL.md is found with no code change, studio_memory_index lists each one and studio_memory_get returns it, one copy of each, the README credits each book and says how to add one)'],
      ['edit-sense.test.mjs', 'edit sense and the Edit Better skill (tests/edit-sense.test.mjs: ideas from Jeff Bartsch\'s Edit Better: shots that all run as long, a reel that opens on quiet or a warm-up, cuts that march on the beat, music louder than Studio\'s punchiest pace, a title that goes out a moment before or after a cut, words on screen nobody says while they talk, a caption over two lines, transitions on more than one cut in ten or mid-line and a finish that changes mid-line are warnings; the judge passes them on as a note that holds up nothing; the skill ships with each rule, its why and its check, never splices words, and Studio\'s agent is pointed at it)'],
      ['type-sense.test.mjs', 'type sense and the Designing with Type skill (tests/type-sense.test.mjs: ideas from James Craig and Irene Korol Scala\'s Designing with Type, fitted to a 1080 x 1920 phone frame: two faces of different families that differ in nothing, an accent too close to the big word, a face set for a job it is not drawn for and more than two fonts and one accent are warnings, and every pair Studio ships passes; a word almost as big as the big one in its colour and a title hardly bigger than the captions are warnings; big letters set tight or spread, small capitals run together, title lines that drift apart or crowd, a line too long for a phone and a moment still under 3:1 after the legibility pass are warnings; the judge passes them on as a note that holds up nothing; the skill ships with each rule, its why and its check, and Studio\'s agent is pointed at it)'],
      ['design-books.test.mjs', 'the design books and what they add to type sense (tests/design-books.test.mjs: ideas from Majid Nawaz\'s Typography Principle and Jim Krause\'s Visual Design: a title and a graphic up together with big words a small step apart, two colours of the words that almost match, more colours with a hue than a key colour and one accent, and two colours of one lightness side by side are warnings in the judge\'s type sense note that hold up nothing; a clear step, a hand-over, one key colour and an accent and plain words are not; one colour scale with the judge)'],
      ['graphic-design-bible.test.mjs', 'the Graphic Design Bible skill and its named looks (tests/graphic-design-bible.test.mjs: ideas from Theo Inglis\'s The Graphic Design Bible: ten looks from design history, each with when, type, colour, layout, what Studio sets, why and what to avoid; each sets only font pairs, faces, picks and treatments Studio has, its fonts pass type sense and its colours never lime, two hues at most, none that almost match or buzz)'],
      ['cashvertising.test.mjs', 'the Cashvertising skill and what it adds to script sense (tests/cashvertising.test.mjs: ideas from Drew Eric Whitman\'s Cashvertising: a hook word in the first 1.5 s, the core desires a hook speaks to, one ask at the close with a word to comment and what they get, and no claim on screen the person did not say; warnings on their line, never a block, the plan saved and the storyboard ready)'],
      ['captions-shown.test.mjs', 'every caption line is drawn, in one color, and reads (tests/captions-shown.test.mjs: Loop 4d, a word in a hidden running caption and in the fill caption made for it keeps the fill and is drawn, so a draft with no running captions shows every line no title shows; a small light word gets a darker soft shadow; the draft measures the picture under each caption and a gold one on a beige shirt gets a soft dark shadow and patch, 3:1 or more on the frames, and a later regroup still groups that caption with no other running into it; a title\'s piled words stay off the caption line)'],
      ['logo-tile.test.mjs', 'a logo on a tile is always seen (tests/logo-tile.test.mjs: the white Starlink word mark of Loop 4d leaves its tile out and keeps its name, a white mark is drawn on a dark tile and a dark one on a white tile, an app icon fills its tile, an empty picture shows nothing; with Chrome, on the frames)'],
      ['grade-pick.test.mjs', 'the grade they pick goes on and reaches its look (tests/grade-pick.test.mjs: lap5e, a picked teal the copied look put on no shot goes on every shot, the look\'s own placing, a pack\'s lock and none left alone; on a bright office the colour match is held by blow-out, and by black only past the reference\'s own; the teal as strong as it needs to be reaches the reference\'s darkness with teal shadows and orange skin, and the judge measures the same on the video made; one plain line when it cannot, with what held it; lap5e\'s own frames read light with no teal)'],
      ['grade-darker.test.mjs', 'darker, stronger teal and orange changes the grade, never an effect over the picture (tests/grade-darker.test.mjs: lap5f, plain words set a level of darkness and strength that every draft and render passes on; the darkness is in each shot\'s own finish, so the plain reel and every copy have it; a bright take reaches the reference\'s darkness by itself with its teal and orange kept, where lap5f was left 5 lighter; darker when asked is darker again and a render with the same ask measures nothing again; set_grade is the tool for it and moody over most of the reel is refused; lap5f\'s own take where this computer has it)'],
      ['sound-rule.test.mjs', 'a sound ask covers every sound source and the render check reads the mix (tests/sound-rule.test.mjs: lap5f, no sounds keeps out the cues of the cuts, a copied look and the effects pass alike, heard as silence on the mix itself; sounds on cuts only keeps the whooshes; the effects pass hands its cues to the mix in their own file and never writes them into cut.json, and old ones left there stay out of the plain copy; every mix keeps a record beside the video and the judge\'s sounds row flags a cue the ask does not allow, with its time and source)'],
      ['one-reel.test.mjs', 'one right file (tests/one-reel.test.mjs: lap5f, the reel of a version is its effects copy when the render made one and the plain copy beside it is Without effects on the Render step, in the Outputs library and list_outputs and on Post; the effects copy takes the version of the reel it adds the effects to; a reply that names the plain copy beside its effects copy is refused with the one file to name, unless the person named it)'],
      ['caption-borrow.test.mjs', 'borrowed captions are the reference\'s captions, not its titles (tests/caption-borrow.test.mjs: lap5e, on a coffee reel of our own the caption-sized text on its frames gives classic, small and the case of its lines; a caption effect saved as karaoke and the breakdown\'s guess take the style its frames show, a reel with no such band keeps its own; the draft is sent classic and draws small mixed-case captions where karaoke drew big capitals; the second reel of lap5e where its breakdown is here)'],
      ['headline-leading.test.mjs', 'measured cap-height leading between bold rows and a separate band for the accent'],
      ['pile-coverage.test.mjs', 'the selected pile treatment covers long runs of speech between and across picture cuts'],
      ['pile-lead.test.mjs', 'the small words of a pile or cluster enter with company and share an exit with the hero, even with different word holds'],
      ['word-piles.test.mjs', 'word piles center the supporting lines on their hero and use the picked title partner ink (tests/word-piles.test.mjs: lap5e, "1 but only 2 or 3 words at a time" goes with that pick and allows three; on a pottery and a bakery script the plan asks for one line of three words at most that leads up to its big word, and no floor of two lines; on the frame the words before the big word are one line right on top of it, the words after it stand together, one big word)'],
      ['caption-names.test.mjs', 'a name in a caption takes the captions\' case (tests/caption-names.test.mjs: lap5e, "IN The AIgent Academy"; on a pottery reel with names of its own, under karaoke and hormozi the names and the glossary\'s own words in a caption are in capitals too, under classic and pill they keep their spelling and nothing changes; on the frame karaoke captions all in capitals, classic ones as said, no name flag)'],
      ['page-strip.test.mjs', 'split page crops fill the panel, captions stay beside the presenter, and the render judge checks for visible blur boxes, empty bands and heading size'],
      ['color-question.test.mjs', 'colour options are shown (tests/color-question.test.mjs: lap5d and lap5e, on a florist\'s two reels borrowed from, as a new video starts them, the one question has the swatches with the fonts, a palette for each reel; the pick is taken there and the next draft has those title colors; the agent is told the question asks them until they have picked)'],
      ['tx-ahead.test.mjs', 'a transcript change approved ahead is signed off (tests/tx-ahead.test.mjs: lap5e, "ok do 2, transcript change approved"; on a gardener\'s take with Studio on a free port, correct_transcript with that message signs the change off in one chat line with no second ok; a wait, an older message or one not theirs is refused and nothing changes; with no message it waits for their ok as before)'],
      ['studio-read-on-land.test.mjs', 'every take is read as it lands (tests/studio-read-on-land.test.mjs: a take is read with no click and our clips are found, a draft pressed before waits for them; every one of several takes is read, one at a time, also the three of Loop 4d that landed while a reference was read; a take is read while a reference is read (lap1), survives a restart and never blocks New video; already trimmed reads nothing)'],
      ['teardown-phrases.test.mjs', 'phrases on screen are not one-word captions (tests/teardown-phrases.test.mjs: a fixture breakdown whose text tracks show phrases gives kinetic with the reason, a one-word reel stays one-word, the vision pass off is said in the recipe, teardown.md and on the page)'],
      ['phrase-titles.test.mjs', 'phrase titles from the reference, on your words (tests/phrase-titles.test.mjs: text tracks grouped into one title per phrase with lines, key word, build, effect and exit; the recipe carries them and says no running captions; titles the agent read win and stay; mapped onto your words never before a word is said, never on the face, never a one-word caption)'],
      ['foldin.test.cjs', 'one effect table, look-ahead phrases, the .srt, measured picture checks and joins (tests/foldin.test.cjs: rules, the recipe reader and the overlay name the same entrances, effects and exits; a title exit gives the sound at its seam; an effect whose needs are not met is named in the log; no stranded last word; an .srt from captions.js; a frozen picture and black frames fail outside what the edit does on purpose; joins are notes with stills; Studio has one Effect and one Exit pick)']]) {
      const e2 = []; let out = '';
      try { out = execFileSync(process.execPath, [join(ROOT, 'tests', f)], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' }, encoding: 'utf8' }); }
      catch (e) { e2.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
      results.push({ label: what, errs: e2, warns: out.split('\n').filter(l => l.startsWith('note: ')).map(l => l.slice(6)) });
    }
    const sperrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-spots.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { sperrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio b-roll spots tests (tests/studio-spots.test.mjs: spots of 6 to 10 s from the captions, Add a spot, reference spots, counters, quotes and noun searches from the words, the first spot too, upload kinds, Approve with no key, MCP pick_broll, add_spot, add_testimonial)', errs: sperrs, warns: [] });
    // B-roll slots (1.28.0): detection, the planner keeps slots with no assets, effects into the plan, Studio's needs
    { const be = [];
      try { execFileSync(process.execPath, [join(ROOT, 'tests', 'broll-slots.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
      catch (e) { be.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
      results.push({ label: 'B-roll slots tests (tests/broll-slots.test.mjs: a speaker shot is not a cutaway, panels merge and keep their effects, the Reel.md B-roll block, Recreate and Copy the look keep every slot with no assets and land it on your words, effects in plan.json, a panel under the chin, Studio needs, Skip, a clip as a panel, slot states at render)', errs: be, warns: [] }); }
    // The B-roll brain (kit/brain.cjs): the pure planner, and that it stays out of repo mode
    for (const [file, label] of [['brain.test.mjs', 'B-roll brain tests (tests/brain.test.mjs: beats, classes, the content type guess, a plan snapshot per type, every guard, two runs byte equal, punch-ins as picture-only cuts, 200 seeded random transcripts, 3 kinds on every fixture, the drawnFirst choice)'], ['brain-pacing.test.mjs', 'B-roll brain pacing (tests/brain-pacing.test.mjs: for every content type in three energies no still stretch over the ceiling plus 1 s where a word gap exists, share, takeovers and punch-in spacing; a graphic before a punch-in; pattern interrupts, sound and music by energy; a reference Look; what Studio sets before a draft and never over your own settings)'], ['brain-repo.test.mjs', 'B-roll brain in repo mode (tests/brain-repo.test.mjs: no slots, no graphics, no takeover; --brain on by default, never in repo mode)'], ['brain-type.test.mjs', 'The kind of video (tests/brain-type.test.mjs: each fixture guesses its own kind, your pick beats the guess, repo mode forces repo, the mix follows the kind, a plan keeps a copy, a new kind marks a brain draft as out of date)'], ['freelib.test.mjs', 'Free-library sourcing (tests/freelib.test.mjs: recorded answers per library; CC0, PD and CC BY accepted, BY-SA, NC, ND and unknown refused; a file host that is not the library\'s refused; a 24 h disk cache; keys only to their own host; use_found_asset takes only ids from a search)'], ['brain-fill.test.mjs', 'B-roll brain sources (tests/brain-fill.test.mjs: Vault, free-library search, built-in in that order; offline with no wait; your agent asked without waiting; the strict match bar; a late find replaces the built-in and keeps it for Swap)'], ['credits.test.mjs', 'B-roll credits (tests/credits.test.mjs: one line per find with where it is used, the CC BY block, credits.json, the publish kit copy)'], ['brain-bench.test.mjs', 'B-roll brain bench (tests/brain-bench.test.mjs: the bar in both modes, offline and with a stub agent, the same every run, finds only on footage shots with a license we use, a scorecard)'], ['defaults-v2.test.mjs', 'v2.0 defaults (tests/defaults-v2.test.mjs: a new video on Cinematic with the brain on, a v1.32.0 session keeps No Look, STUDIO_BRAIN=0 and Settings turn it off, never in repo mode)'], ['broll-make.test.mjs', 'Animated built-in cards (tests/broll-make.test.mjs: the nine kinds draw from a good spec and refuse a bad one, no script and nothing loaded, words escaped, bundled icons and emoji with their licences, each renders to a clip that moves)'], ['broll-shots.test.mjs', 'B-roll shot list (tests/broll-shots.test.mjs: a removed shot stays removed by its time after a new draft, Swap offers the clip that was on and the plan\'s other picks with source and license, Swap and Remove on every row, Put back, no Use it, no terminal text; on a real server: remove, put back and swap, a removed shot survives a new draft, the panel Remove is the same removal)']]) {
      const be = [];
      try { execFileSync(process.execPath, [join(ROOT, 'tests', file)], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
      catch (e) { be.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
      results.push({ label, errs: be, warns: [] });
    }
    // The Asset Vault and the brief (1.29.0): what a slot should show, the Vault index, matching with reasons, the tools
    { const ve = [];
      try { execFileSync(process.execPath, [join(ROOT, 'tests', 'vault.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
      catch (e) { ve.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
      results.push({ label: 'Asset Vault tests (tests/vault.test.mjs: the brief rules and an agent rewrite, the old library moves in with its credits, add, the same file once, delete with Undo, rights and reference only never placed, links and captures, search and filters, limits, matching and ranking with reasons, the tool schemas, the Vault routes, MCP add_to_vault, capture_link, search_vault, set_broll_brief, a scratch STUDIO_DIR does not move the install library, a linked library keeps the vault on that drive unless a kit vault already exists)', errs: ve, warns: [] }); }
    { const xe = [];
      try { execFileSync(process.execPath, [join(ROOT, 'tests', 'teardown-extras.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
      catch (e) { xe.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
      results.push({ label: 'Teardown extras tests (tests/teardown-extras.test.mjs: a word box entirely on the person writes valid JSON, a corrupt extras.json drops layer hints, ig_fetch prints a plain refusal with no traceback)', errs: xe, warns: [] }); }
    runTest('teardown-fallback.test.mjs', 'Teardown engine tests (tests/teardown-fallback.test.mjs: a rea-video that does not start falls back to the built-in reader with one plain line and leaves no breakdown behind, the Setup check starts it, Fix it on the page)', { CI: '1' });
    { const errs = []; try { execFileSync(process.execPath, ['--test', ...readdirSync(join(ROOT, 'test')).filter(f => f.endsWith('.test.mjs')).map(f => join(ROOT, 'test', f))], { cwd: ROOT, stdio: 'pipe', timeout: 300000 }); } catch (e) { const raw = String(e.stdout || e.stderr || e.message); const lines = raw.split('\n'); const hit = lines.filter(l => /^(not ok|# fail|✖|\s+error:|AssertionError|Error:|  ')/.test(l) || /AssertionError|timed out|ffmpeg/.test(l)); errs.push((hit.length ? hit : lines).slice(0, 16).join(' | ') || 'test/ failed'); } results.push({ label: 'chat-first Studio tests (test/: transcript sign-off, storyboard stop, card edits, spoken effects, clean plate)', errs, warns: [] }); }
    { const se = [];
      try { execFileSync(process.execPath, [join(ROOT, 'tests', 'setup-all.test.mjs')], { cwd: ROOT, stdio: 'pipe' }); }
      catch (e) { se.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
      results.push({ label: 'Setup tests (tests/setup-all.test.mjs: setup:all does not pass args with shell:true, and ends with a line to restart Studio if it is already running)', errs: se, warns: [] }); }
    const rparts = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-recreate-parts.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { rparts.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio reference parts tests (tests/studio-recreate-parts.test.mjs: Influence takes the parts switched on, Recreate all, what the breakdown read with a fix for each part that did not)', errs: rparts, warns: [] });
    const lkerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-look.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { lkerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio Look tests (tests/studio-look.test.mjs: 9 layers with every option in exactly one, no duplicates, the badges, Clear reference as one undo, Save as a Look with the reference, MCP clear_reference and save_look)', errs: lkerrs, warns: [] });
    const cferrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-conflicts.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { cferrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio settings that rule out others (tests/studio-conflicts.test.mjs: the rules match the engine, a pick that rules something out turns it off with one line and Undo, a ruled out pick refused with the reason, the one click switch, compose drops ruled out picks, the page bundles the same rules, MCP studio_set_selections)', errs: cferrs, warns: [] });
    const rserrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-refstyle.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { rserrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio reference sets the Look (tests/studio-refstyle.test.mjs: Recreate sets every layer, Influence keeps your Look and sound, your changes stay, Back to my look gives your own picks back, a reference still being read sets it when ready, MCP studio_set_selections)', errs: rserrs, warns: [] });
    const slkerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-stylelook.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { slkerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio Copy the look (tests/studio-stylelook.test.mjs: reference mode look, a draft with --style-look and no recipe or re-cut, the look saved as look-<job>, a saved style look with no reference, Recreate wins, the list and save API, match passed through, MCP get_edit, studio_set_selections and save_look)', errs: slkerrs, warns: [] });
    const mixerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-mix-looks.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { mixerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio mix looks (tests/studio-mix-looks.test.mjs: captions from one look and grade from another, rename duplicate delete, sample plan and cache, a stale sample remade when the look changes)', errs: mixerrs, warns: [] });
    const ltderrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-looks-teardowns.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { ltderrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio looks you can use, teardowns that stand alone (tests/studio-looks-teardowns.test.mjs: a teardown with no video name in its own holding folder, the open video left as it was, a look under the name you typed, Use in this video with Undo, Use for a new video)', errs: ltderrs, warns: [] });
    const oserrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-one-start.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { oserrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio one start screen and steps in order (tests/studio-one-start.test.mjs: old start links land on Start, the repo on Start, a look already chosen, a date name becomes the repo or the point, a draft on its own for B-roll, a check only after a visit, Edit this reel lands on Picture)', errs: oserrs, warns: [] });
    const sserrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'step-sample.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { sserrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio live samples (tests/step-sample.test.mjs: the cut clipped and shifted to the window, the window per step, a signature of the picture only, a cached sample with no ffmpeg call, a hung build stopped at the timeout, the assembler unchanged with the sample options unset, a real 6 s sample)', errs: sserrs, warns: [] });
    const rlerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-repo-link.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { rlerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio repo links and the repo starter (tests/studio-repo-link.test.mjs: a template keeps the repo links, the point and the footage, A GitHub repo brings the Repo feature starter, Me talking puts the old look back, a picked template stays, messages name real places)', errs: rlerrs, warns: [] });
    const layererrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-teardown-layers.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { layererrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio teardown layers (tests/studio-teardown-layers.test.mjs: six plates from existing measurements, empty Type B-roll and Set on a bare recipe, no invented room or B-roll)', errs: layererrs, warns: [] });
    const auerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-agent-ux.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { auerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio agent and review tests (tests/studio-agent-ux.test.mjs: waveform select on whole words, notes on a stretch, Ask my agent with the step, Apply on a suggested change, the wizards, MCP run_wizard and studio_reply suggest)', errs: auerrs, warns: [] });
    const pcerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-pieces.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { pcerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio pieces and outputs tests (tests/studio-pieces.test.mjs: a category for every line, your category wins, topics, Let AI choose hook first and CTA last with reasons, neighbours join into one range, the Outputs library with each version\'s settings, MCP get_pieces, set_combo, choose_combo, list_outputs)', errs: pcerrs, warns: [] });
    const pterrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'studio-point.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { pterrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'Studio Cut step tests (tests/studio-point.test.mjs: the point of the video steers lines, Let AI choose, clips and the model prompt; topics are 3 to 5 themes of two or more words, never the old single words; pacing only removes quiet, never part of a word; the stitched previews; your own clip; MCP fields)', errs: pterrs, warns: [] });
    const ferrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'face-matte.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { ferrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'face and mask tests (tests/face-matte.test.mjs: BiRefNet tiers, memory check, Studio 409 when memory is short)', errs: ferrs, warns: [] });
    const toerrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'text-overlap.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { toerrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'words never overlap (tests/text-overlap.test.mjs: every text box on every frame for 9:16, 4:5 and 1:1; a said word leaves when a title enters, a title over a word, two titles, caption lines, an ordinal word)', errs: toerrs, warns: [] });
    for (const [f, what] of [['title-rules.test.mjs', 'titles and the caption bar (tests/title-rules.test.mjs: nothing in the bar while a title is up, the minimum never carries a word past a title, the title check fails on a word drawn under a title and passes with the rule on, beat snap lines and a title\'s own caption word, the partner line, glow and dim, a label that repeats the caption, the shadow on a low-contrast word)'],
      ['title-effects.test.mjs', 'title effects and exits (tests/title-effects.test.mjs: phrase titles with a key word and word times, glow and dim per title, type, slot-roll and the word swap, count-up, stack-fade, decode, split-flap, the four exits and the cut they replace, the same moment drawn twice is the same picture, running captions off)'],
      ['title-look.test.mjs', 'the look of a reference\'s titles (tests/title-look.test.mjs: two lines, an italic serif key word and a sans partner in capitals, their colours, glow and dim read from drawn frames; the pairing, the Style lines and blur-rise for an unread entrance in the recipe; title text we are not sure of is marked)'],
      ['title-fonts.test.mjs', 'the fonts and colors of a reel\'s titles (tests/title-fonts.test.mjs: a word drawn in a font of ours comes back as that font, a torn brush is never a smooth one, what another word hides does not count, colors run down the letters, every title of the draft has the reel\'s pair and the colors that were picked)'],
      ['font-pairs.test.mjs', 'font pairs (tests/font-pairs.test.mjs: measured fonts with their licenses, every pair with a reason, the pair comes from the reel or from what is said, the question in the chat with its picture and every pair by a name people can say, never an id, sizes by role, two fonts and one accent, three words of script at most, only open fonts are fetched, and kept with the reel they were fetched for)'],
      ['fontmatch.test.mjs', 'font match tests (tests/fontmatch.test.mjs: words drawn in blackletter, sans, serif and condensed faces come back as their own kind and pairing; weight, case, colour; faces we do not ship land in the right kind)'],
      ['studio-reflook.test.mjs', 'Studio reference look tests (tests/studio-reflook.test.mjs: a reference\'s entrances are a preference and never a lock, the saved look in use with a reference Off or on Influence is found and one switch sets the board from the reference, titles to check are listed and fixed in the reference\'s Reel.md)'],
      ['studio-ref-titles.test.mjs', 'Studio reference titles read by the agent (tests/studio-ref-titles.test.mjs: the text stretches for the title sheets and their cap, the ready instruction with every effect and exit, set_reference_titles keeps good titles as titles.agent.json and refuses bad ones with the reason, the route, Send to my agent, nothing to a model without the click)'],
      ['studio-fonts.test.mjs', 'Studio font tests (tests/studio-fonts.test.mjs: a reference clears an older font pick and its own font is used, a font picked after it holds, a new reference, a new video and new footage clear it, Font: Matched, Close or Guess)'],
      ['studio-leak.test.mjs', 'nothing from the last video in a draft that copies a reference (tests/studio-leak.test.mjs: a board with a previous video\'s Look, font, caption style, title entrances, effects, music and B-roll search words; none reaches a Recreate or Copy the look draft, a pick after the reference does, the page says when a saved look is in use)']]) {
      const e = [];
      try { execFileSync(process.execPath, [join(ROOT, 'tests', f)], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
      catch (x) { e.push(String(x.stderr || x.stdout || x.message).trim().split('\n').slice(0, 8).join(' | ')); }
      results.push({ label: what, errs: e, warns: [] });
    }
    const sberrs = [];
    try { execFileSync(process.execPath, [join(ROOT, 'tests', 'starburst.test.mjs')], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
    catch (e) { sberrs.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
    results.push({ label: 'starburst sticker tests (tests/starburst.test.mjs: a spiky star read as a starburst with its point count, a disc as a seal, shape and spikes through the teardown mapping, Reel.md and the flips, the overlay drawing path)', errs: sberrs, warns: [] });
    // Studio report 4 (camera moves, B-roll runs, the last piece, the breakdown's progress)
    for (const [f, what] of [
      ['motion.test.mjs', 'camera moves you can see (tests/motion.test.mjs: the move size measured per shot, carried in the recipe as move-size, sized by Subtle, Medium or Strong with Medium the default, sized again on a rebuild, the Studio control)'],
      ['fastrun.test.mjs', 'fast run and the whole fit (tests/fastrun.test.mjs: a run cuts on the beats or half beats of the bed, each picture whole and sharp over its own blur, a cut.json run made by the build as one insert, a wide clip whole in the split panel, a run of fast cuts in a reference as one B-roll slot, Studio run clips and their credits)'],
      ['piece-edges.test.mjs', 'the two ends of a piece (tests/piece-edges.test.mjs: the last piece ends with its closing sentence and a word said after it is left out, the cut clear of both words; a piece starts on the first frame at the lens inside the quiet before its first word, read with YuNet; a draft does both and --keep-ends does neither)'],
    ]) {
      const e2 = [];
      try { execFileSync(process.execPath, [join(ROOT, 'tests', f)], { cwd: ROOT, stdio: 'pipe', env: { ...process.env, CI: '1' } }); }
      catch (e) { e2.push(String(e.stderr || e.stdout || e.message).trim().split('\n').slice(0, 8).join(' | ')); }
      results.push({ label: what, errs: e2, warns: [] });
    }
  }
  {
    const star = createRequire(import.meta.url)('./star.cjs');
    results.push({ label: 'star reminder self-test', errs: star.selfTest(), warns: [] });
  }

  const menuCov = coverage();
  results.push({
    label: 'menu covers catalogs',
    errs: menuCov.missing.map(x => 'menu missing ' + x),
    warns: menuCov.extra.map(x => 'menu extra ' + x),
  });
  // docs/effects.md (npm run menu:render) must list every transition, title entrance, caption entrance and caption
  // style, each with its looping preview, and every graphic and effect by name
  {
    const errs = [], doc = join(ROOT, 'docs', 'effects.md');
    if (!existsSync(doc)) errs.push('docs/effects.md is missing; run npm run menu:render');
    else {
      const md = readFileSync(doc, 'utf8'), menu = loadMenu();
      const prev = { transitions: 'transitions', 'title-entrances': 'titles', 'title-effects': 'title-effects', 'caption-entrances': 'caption-entrances', 'caption-styles': 'caption-styles' };
      for (const s of menu.sections.filter(x => prev[x.id] || x.id === 'graphics' || x.id === 'effects')) {
        for (const it of s.items) {
          if (!md.includes('`' + it.id + '`')) errs.push(`docs/effects.md is missing ${s.id}:${it.id}`);
          if (prev[s.id]) {
            const rel = `menu/${prev[s.id]}/${it.id}.webp`;
            if (!md.includes(rel)) errs.push(`docs/effects.md has no preview for ${s.id}:${it.id}`);
            else if (!existsSync(join(ROOT, 'docs', rel))) errs.push(`preview missing: docs/${rel} (npm run menu:render)`);
          }
        }
      }
      if (md.includes('\u2014')) errs.push('docs/effects.md has an em dash');
    }
    results.push({ label: 'docs/effects.md covers transitions, entrances, caption styles, graphics and effects', errs, warns: [] });
  }
  const htmlPath = join(ROOT, 'showcase', 'index.html');
  if (!existsSync(htmlPath)) {
    results.push({ label: 'showcase/index.html covers catalogs', errs: ['showcase/index.html is missing; run npm run showcase'], warns: [] });
  } else {
    const html = readFileSync(htmlPath, 'utf8');
    const ids = sourceCatalogIds();
    const has = showcaseHas(html, ids);
    const errs = has.missing.map(x => 'showcase missing ' + x);
    // Visual kinds should also have a still under showcase/media so a new effect cannot hide.
    const visual = ['finish', 'effect', 'graphic', 'transition', 'font', 'theme', 'entrance', 'look', 'captionStyle', 'preset', 'titleLayer'];
    for (const kind of visual) {
      for (const id of ids[kind] || []) {
        const token = `data-id="${kind}:${id}"`;
        if (!html.includes(token)) continue;
        const base = join(ROOT, 'showcase', 'media');
        const dirs = {
          finish: 'finish', effect: 'effect', graphic: 'graphic', transition: 'transition', font: 'font',
          theme: 'theme', entrance: 'entrance', look: 'look', captionStyle: 'caption', preset: 'preset',
          titleLayer: 'titleLayer',
        };
        const img = join(base, dirs[kind], id + '.jpg');
        if (!existsSync(img) || !statSync(img).size) errs.push(`showcase still missing ${kind}:${id} (${img})`);
      }
    }
    results.push({ label: 'showcase/index.html covers catalogs', errs, warns: [] });
  }
}
if (!target) {
  // The Studio page is React + Astryx, built from kit/studio/web into kit/studio/public and committed, so installs never build it.
  const errs = [], pub = join(KIT, 'studio', 'public');
  try {
    const { webHash } = await import('./studio/web-hash.mjs');
    const stamp = JSON.parse(readFileSync(join(pub, 'build.json'), 'utf8'));
    if (stamp.source !== webHash()) errs.push('kit/studio/public is older than kit/studio/web; run npm run studio:build and commit kit/studio/public');
    const html = readFileSync(join(pub, 'index.html'), 'utf8');
    for (const m of html.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)) if (!existsSync(join(pub, m[1]))) errs.push('kit/studio/public/index.html points at a missing ' + m[1]);
    if (!/assets\/app\.js/.test(html)) errs.push('kit/studio/public/index.html does not load assets/app.js');
  } catch (e) { errs.push('Studio page build missing: ' + e.message + ' (npm run studio:build)'); }
  results.push({ label: 'Studio page build in kit/studio/public matches kit/studio/web', errs, warns: [] });
}
let bad = 0;
for (const r of results) {
  console.log(`${r.errs.length ? 'FAIL' : 'ok  '} ${r.label}`);
  r.errs.forEach(e => console.log('  error: ' + e)); r.warns.forEach(w => console.log('  note:  ' + w));
  bad += r.errs.length;
}
if (bad && !warnOnly) { console.log(`\n${bad} error(s). Fix the copy or plan, then run again.`); process.exit(1); }
console.log(bad ? `\n${bad} error(s) (warn-only)` : '\nCHECK PASS');
