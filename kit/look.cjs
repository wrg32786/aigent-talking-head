// The look of a reel, decided in one place (LOOK-PATH.md is the map).
//   resolve()           a draft: what the person picked, what they said yes to, the reference, and our own style only when there is none
//   keep, adopt, seal   a draft that copies a reference: its look stays with the build, through hand edits and renders
//   open(build)         a render: { look, cut, caps }. look is everything that is a matter of style, resolved and frozen. cut and caps are
//                       the edit (what is said and shown, and when) with no style left in them: a shot or a B-roll clip has its part
//                       of the look as .look. tests/look-boundary.test.mjs fails when a renderer looks elsewhere
'use strict';
const fs = require('fs'), path = require('path');
const R = require('./rules.cjs'), P = require('./preset.cjs'), RM = require('./reelmd.cjs'), RL = require('./ref-look.cjs'), CL = require('./caption-look.cjs');

// the style settings of each file. Everything else in it is the edit
const PICTURE = ['grade', 'vignette', 'finish', 'punch', 'glitch', 'refGlitch', 'hits', 'dropHits', 'lockup', 'titleLayer']; // cut.json
const SHOT = ['transition', 'transitionDur', 'finish', 'lut', 'fadeIn', 'bigPunch', 'punchDelay', 'push']; // cut.json segs
const INSERT = ['fx', 'bw', 'cutIn', 'cutOut', 'frameColor', 'frameBg']; // cut.json inserts (B-roll)
const WORDS = ['captionWords', 'captionStyle', 'captionPosition', 'captionAt', 'captionSplitAt', 'captionY', 'kineticY', 'pillY', 'altY', 'captionColor', 'captionOutline', 'captionShadow', 'captionCase', 'captionSize', 'captionPlate', 'captionWords', 'captionFace', 'captionEntrance', 'captionLayer', 'panelLayer', 'runningCaptions', 'everyWord', 'keyWords',
  'titleEntrance', 'titleFlicker', 'titleEffect', 'titleExit', 'titleLockup', 'titleOutline', 'titleGlow', 'glowColor', 'titleDim', 'titleClear', 'titleRise', 'titleY', 'titleSlamY', 'titleLayer', 'lockup', 'fonts', 'fontRoles', 'titleRoles', 'theme', 'logo', 'glitchAt', 'bursts', 'safeFrame', 'headFront', 'serifI']; // captions.js. safeFrame: where words may stand, the frame of the app it is posted on (kit/safe-areas). headFront: false leaves a word that lies on the head in front of it (kit/head-front.cjs). serifI: true puts two short serifs on a capital I that is a plain bar (kit/overlay.html), off unless the person asks

const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const omit = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };

// ---------- a draft: who decides ----------
const STYLE_OF = { kinetic: 'kinetic', oneword: 'oneword', muse: 'pill', classic: 'classic', 'one-word': 'one-word' }; // the captions of each --look
const HEX = /^#[0-9a-f]{6}$/i, hex = (...l) => (l.find(x => HEX.test(x || '')) || '#ffffff').toLowerCase();
const OURS = path.join(path.dirname(__dirname), 'examples', 'recipes');
const one = (flag, v, list) => { if (v != null && !list.includes(String(v))) throw new Error(`--${flag} must be ${list.join(', ')}`); return v; };
// picks      what the person asked for in this run, by flag name (captions flags and look, style, titles, fonts, theme, punch,
//            'title-colors' as a list, 'font-roles' as an object)
// confirmed  jobs/<job>/look-choices.json: what they said yes to about a reference, and where; another reference's is not used
// reference  { look, recut } for a draft that copies a reel (look is a saved style look), else null. recipe is its Reel.md, or your own
// screen     what that reel had on screen (kit/ref-screen.cjs)
// house      our pack or preset with your own recipe on it. Never read under a reference: a neutral base fills what it leaves out
function resolve({ picks: p = {}, confirmed = null, reference = null, recipe = null, screen = null, house = null }) {
  const ref = reference && RL.breakdown({ recipe, ...reference }), base = ref ? ref.preset : house || {};
  const yes = (ref && ref.dir && confirmed && confirmed.reference && path.resolve(path.dirname(__dirname), confirmed.reference) === ref.dir && confirmed) || {};
  // an explicit --look wins over the style: its captions, its titles rule and (oneword) its fonts come with it
  const name = one('look', p.look || base.look || 'kinetic', P.LOOKS), style = p.look ? {} : base, read = (screen && screen.captions) || null;
  const plate = !!read && read.plate !== 'none', captionStyle = one('style', p.style || style.captionStyle || (plate && !p.look ? 'pill' : STYLE_OF[name]), P.STYLES);
  // the font a breakdown matched is part of what is copied, so it holds under an explicit --look too. Only your own --fonts goes over it
  const matched = recipe && recipe.style && recipe.style['font-match'] && base.fonts && base.fonts !== 'theme' ? base.fonts : null;
  // how the captions look: your flags, the style's lines, then what the reference had on screen on the style it belongs to
  const at = p['caption-position'] || base.captionPosition, color = p['caption-color'] || base.captionColor, captions = {};
  one('caption-position', at, RM.CAPTION_POSITIONS); if (color && !HEX.test(String(color))) throw new Error('--caption-color must be a #rrggbb colour');
  if (at) captions.captionPosition = String(at); if (color) captions.captionColor = String(color).toLowerCase();
  // a look's caption ink in the title colors somebody picked: the nearest of them, a white or grey one as it is (kit/caption-look.cjs; lap5d)
  if (!ref && captions.captionColor && !p['caption-color'] && p['title-colors']) captions.captionColor = CL.color({ 'caption-color': captions.captionColor }, p['title-colors']);
  const seen = read && captionStyle === 'pill' ? { ...(plate ? { captionPlate: read.plate } : {}), captionWords: String(Math.min(5, read.words)), ...(p['caption-position'] || RM.moved(base.captionPosition, read.y) ? {} : { captionAt: read.y.toFixed(2), ...(read.splitY ? { captionSplitAt: read.splitY.toFixed(2) } : {}) }) } : {};
  const cleared = p['caption-position'] ? ['captionAt', 'captionSplitAt'] : []; // a place asked for now goes over the recipe's measured height
  for (const [k, [key, vals]] of Object.entries(RM.CAPTION_LOOK)) { const v = p[k] || (!cleared.includes(key) && base[key]) || seen[key]; if (v != null && v !== false) captions[key] = String(one(k, v, vals)); }
  // the look of the titles (Reel.md Style title-*; kit/titlelook.py reads them in a teardown). --title-effect and --title-exit go over it
  const titleLook = base.titleLook && Object.keys(base.titleLook).length ? { ...base.titleLook } : null;
  if (titleLook) { if (p['title-effect']) delete titleLook.titleEffect; if (p['title-exit']) delete titleLook.titleExit; }
  const punches = p.punch !== false && base.punch !== false;
  const look = {
    from: ref ? 'reference' : 'house', name, captionStyle, titles: p.titles ?? (style.titles !== undefined ? !!style.titles : name !== 'classic'),
    matched, fonts: p.fonts || matched || style.fonts || (name === 'oneword' ? 'instrument,literata,bricolage' : undefined), captionWords: p['caption-words'] || base.captionWords || seen.captionWords,
    captions, cleared, titleLook, running: base.runningCaptions !== false,
    cards: one('cards', p.cards || base.cards || 'off', ['auto', 'off']), palette: base.cardPalette, places: base.titlePlaces || [], entrances: base.entranceOrder || [],
    theme: p.theme || base.theme || 'aigent', accent: p['title-colors'] ? p['title-colors'][0] : recipe && !p.theme ? require('./recreate.cjs').accentFor(base) : null,
    chosen: !!p['title-colors'] || !!recipe && path.dirname(path.resolve(recipe.file || '')) !== OURS, // somebody picked that accent, so cards and effects have it too
    // the picture. Ours opens on a fade and a glitch, with one on every cut, a bigger punch after the hook and into the payoff, a few
    // sounds and our grade. A reference has its own cuts, colours and sounds, so none of that goes on. refGlitch: it glitches itself, so
    // its own glitch on B-roll and scenes stays
    punches, punch: ref || !punches ? false : typeof base.punch === 'number' ? base.punch : 0.1, bigPunches: punches && !ref, fadeIn: ref ? 0 : 0.25, hits: ref ? null : { open: 14, cut: 24 },
    sounds: !ref, glitch: base.glitch !== false, off: ref ? { glitch: false, grade: false, ...(ref.absent.includes('glitch') ? {} : { refGlitch: true }) } : {}, finish: p.finish || (!base.finishPool && base.finish) || undefined, absent: ref ? ref.absent : [],
  };
  if (!ref) return freeze(structuredClone(look)); // a copy: the pack or preset it came from stays as it is
  const said = yes.colors || {}, [key0, small0, third] = p['title-colors'] || [], key = hex(key0, said.key, ref.colors.key), small = hex(small0, said.small, ref.colors.small);
  // the reference's third colour is drawn until the person says which colours to use. From then on only one they kept or picked is
  const chose = !!(key0 || said.key), accent = chose ? (key0 ? third : said.accent) : ref.colors.palette.find(x => HEX.test(x) && ![key, small].includes(x.toLowerCase())), colors = { key, small, ...(accent ? { accent: accent.toLowerCase() } : {}) };
  const preset = chose ? { ...RL.recolor(ref.preset, Object.values(colors), RL.ownColors((recipe || {}).style)), colors: Object.values(colors) } : ref.preset;
  if (chose && captions.captionColor && !p['caption-color']) captions.captionColor = CL.color({ 'caption-color': captions.captionColor }, Object.values(colors)); // the reel's caption color, in the colors they picked
  // a font pairing picked by name goes over the matched faces, unless faces were picked too
  const fonts = p.fonts && !p['font-roles'] ? {} : { ...ref.fonts, ...(p['font-roles'] || yes.fonts || {}) };
  return freeze(structuredClone({ version: 1, ...look, preset, reference: ref.reference, mode: ref.mode, signedOff: confirmed || {}, colors, fontRoles: fonts,
    log: ref.log, own: ref.own, refDur: ref.refDur, everyWord: ref.everyWord }));
}

// build/theme.js: the theme, in the reference's colours or with the accent of your recipe
const themeFile = build => path.join(build, 'theme.js'), readTheme = build => (fs.existsSync(themeFile(build)) ? fs.readFileSync(themeFile(build), 'utf8') : null);
const tint = (build, c) => fs.appendFileSync(themeFile(build), `\n// the reference's colours (kit/look.cjs)\nwindow.THEME.name = 'reference';\nObject.assign(window.THEME.colors, { accent: '${c.key}', text: '${c.small}' });\n`);
function writeTheme(build, look) {
  const th = path.join(__dirname, 'themes', look.theme + '.js'); if (!fs.existsSync(th)) throw new Error('No theme ' + th);
  fs.copyFileSync(th, themeFile(build)); if (look.colors) tint(build, look.colors); else if (look.accent) require('./recreate.cjs').writeAccent(build, look.accent, look.chosen);
}

// ---------- the look of a build ----------
// A draft that copies a reference keeps its look in build/look.json, and every render follows it. null for any other build
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const kept = build => readJson(path.join(build, 'look.json'));
const store = build => ({ look: kept(build), cut: readJson(path.join(build, 'cut.json')), caps: fs.existsSync(path.join(build, 'captions.js')) ? R.readCaptions(path.join(build, 'captions.js')) : null });
const save = (build, cut, caps) => { fs.writeFileSync(path.join(build, 'cut.json'), JSON.stringify(cut, null, 1)); fs.writeFileSync(path.join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n'); };
// --serif-i on|off (reel.cjs, Studio's serifI): the serifs on a capital I that is a plain bar. off takes the key out, so the I is drawn as the font has it
function serifInto(build, v) { if (v == null) return; if (!['on', 'off'].includes(v)) throw new Error('--serif-i must be on or off'); setWords(build, { serifI: v === 'on' || null }); }
// settings of the words somebody asked for, kept in a build (kit/font-roles.cjs). null takes one out
function setWords(build, settings) {
  const file = path.join(build, 'captions.js'), caps = R.readCaptions(file);
  for (const [k, v] of Object.entries(settings)) if (v == null) delete caps[k]; else caps[k] = v;
  fs.writeFileSync(file, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
}
const SEALED = PICTURE.filter(k => k !== 'vignette'); // --no-vignette is asked for when it renders
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null), r3 = x => +(+x).toFixed(3);
const starts = cut => { let t = 0; return (cut.segs || []).map(s => { const at = r3(t); t += s.out - s.in + (s.pad || 0); return { at, s }; }); };
// a transition the person or the agent put on a word, or one held back by "transitions on topic changes only"
const byHand = s => !!(s.wordWas || s.wordCut || 'heldTransition' in s);
const note = (build, look, cut, caps) => fs.writeFileSync(path.join(build, 'look.json'), JSON.stringify({ ...look, cut: pick(cut, SEALED), captions: pick(caps, WORDS), themeJs: readTheme(build), fadeIn: ((cut.segs || [])[0] || {}).fadeIn, transitions: starts(cut).slice(1).filter(x => !byHand(x.s)).map(x => ({ t: x.at, name: x.s.transition || 'cut' })) }, null, 1) + '\n');

// The end of a draft: what the reference does not set goes to the neutral base, and what is left is the look.
// shakes: the reference's own, on this edit
function keep(build, look, shakes = []) {
  if (look.from !== 'reference') return fs.rmSync(path.join(build, 'look.json'), { force: true });
  const { cut, caps } = store(build), hits = [...shakes, ...((cut.wordHits || {}).added || [])];
  Object.assign(cut, { glitch: false, grade: false, punch: false, hits: (cut.hits || []).filter(h => hits.some(x => Math.abs(x[0] - h[0]) < 0.15)) }); delete cut.dropHits;
  if ((cut.segs || [])[0]) cut.segs[0].fadeIn = 0;
  Object.assign(caps, { titleEntrance: caps.titleEntrance || 'none', titleFlicker: false, glitchAt: [], bursts: [], lockup: { ...(caps.lockup || {}), heroColor: look.colors.key, partnerColor: look.colors.small, accentColor: look.colors.accent } });
  if (Object.keys(look.fontRoles).length) caps.fontRoles = look.fontRoles;
  if (look.everyWord === false) caps.everyWord = false;
  save(build, cut, caps); writeTheme(build, look); note(build, look, cut, caps);
}
// A render starts: what was changed since the draft was changed by hand, so it is part of the look from here on
function adopt(build) {
  const { look, cut, caps } = store(build); if (!look || !cut || !caps) return;
  const lk = caps.lockup || {}, c = look.colors, colors = { key: lk.heroColor || c.key, small: lk.partnerColor || c.small, accent: lk.accentColor };
  if (!readTheme(build)) writeTheme(build, { ...look, colors }); else if (!same(colors, c)) tint(build, colors);
  note(build, { ...look, colors, fontRoles: caps.fontRoles || {}, signedOff: readJson(path.join(path.dirname(build), 'look-choices.json')) || look.signedOff }, cut, caps);
}
// Just before anything is drawn: what a step of ours changed since is taken back. Returns a line for each
function seal(build) {
  const { look, cut, caps } = store(build), said = []; if (!look || !look.captions || !cut || !caps) return said;
  const back = (o, k, v, what) => { if (same(o[k], v)) return; said.push(`WARNING: the reference sets the look, so this was taken back: ${what || k} ${JSON.stringify(o[k] ?? null)}`.slice(0, 220)); if (v === undefined) delete o[k]; else o[k] = v; };
  for (const k of WORDS) if (!['safeFrame', 'headFront', 'serifI'].includes(k)) back(caps, k, look.captions[k]); // the app is asked for when it renders, and no reference sets it, what stands behind a head or the serifs on an I
  for (const k of SEALED) back(cut, k, look.cut[k]);
  if ((cut.segs || [])[0]) back(cut.segs[0], 'fadeIn', look.fadeIn, 'a fade in of');
  for (const { at, s } of starts(cut).slice(1)) { const x = byHand(s) ? null : look.transitions.find(q => Math.abs(q.t - at) < 0.02); if (x) back(s, 'transition', x.name, `the cut at ${at}s by`); }
  if (said.length) save(build, cut, caps);
  if (look.themeJs && readTheme(build) !== look.themeJs) { said.push('WARNING: the reference sets the look, so this was taken back: the colors and fonts in theme.js'); fs.writeFileSync(themeFile(build), look.themeJs); }
  return said;
}

// ---------- a render: what is drawn ----------
// What happens at each cut, by shot: null for a plain hard cut, else { m, d, lead } for kit/xfx.cjs (m is null for a hard cut
// under a title's own flash, undefined for a name we do not know). A title that leaves on a cut is the transition there.
function cutsOf(cut, caps) {
  const exits = R.titleExitSeams(caps || {}, cut);
  return (cut.segs || []).map((s, i) => exits[i] || (i && s.transition && R.xfadeMode(s.transition) !== null ? { m: R.xfadeMode(s.transition), d: +(s.transitionDur || (R.xfadeMode(s.transition) || {}).seconds || 0.3), lead: 0, gl: R.glShader(s.transition) || null } : null));
}

// ---------- the words: captions.js on build/theme.js, on this when a build has no theme at all ----------
const PLAIN = { fontCss: null, colors: { accent: '#ffd400', text: '#ffffff', ink: '#111111', muted: '#bdbdbd', cardBg: 'rgba(17,17,17,.93)', cardStroke: 'rgba(255,255,255,.14)', plate: '#ffffff' },
  fonts: { caption: { family: '"Helvetica Neue", Arial, "Liberation Sans", sans-serif', weight: 700, size: 76 }, display: { family: '"Arial Narrow", "Liberation Sans Narrow", "Helvetica Neue", Arial, sans-serif', hero: 900, sticker: 800, kicker: 700, tracking: -0.01 } }, logo: null };
const plain = x => !!x && typeof x === 'object' && !Array.isArray(x);
const merge = (a, b) => (plain(b) ? Object.entries(b).reduce((o, [k, v]) => ({ ...o, [k]: plain(v) && plain(o[k]) ? merge(o[k], v) : v }), { ...a }) : a);
// theme.js is our own job file: window.THEME = {...}
const themeOf = src => { const g = {}; try { new Function('window', src)(g); } catch (e) { console.warn(`WARNING: theme.js does not run (${e.message}), so the words are in the neutral theme`); } return g.THEME || {}; };
// the colors of one of our themes by its name, for a picture made before there is a build
const themeColors = (name = 'aigent') => { const t = path.join(__dirname, 'themes', name + '.js'); return { ...PLAIN.colors, ...(fs.existsSync(t) ? themeOf(fs.readFileSync(t, 'utf8')).colors : {}) }; };
// build/theme.js when there is none yet: THEME=<name> from kit/themes/ (default aigent). After that, edit it, or delete it to switch
function themeInto(dir, name = process.env.THEME || 'aigent') {
  const f = path.join(dir, 'theme.js'), t = path.join(__dirname, 'themes', name + '.js'); if (fs.existsSync(f)) return;
  if (fs.existsSync(t)) { fs.copyFileSync(t, f); console.log('theme.js <-', t); } else console.warn(`no theme.js and no ${t}; using the built-in neutral look`);
}
const TITLE = ['entrance', 'effect', 'exit', 'flicker', 'layer']; // what is decided about each title (kit/rules.cjs), in order of their start
function wordsOf(caps, cut = {}, theme = {}) {
  const th = merge(merge(PLAIN, theme), caps.theme), fonts = process.env.FONTS || caps.fonts; // FONTS=<pairing or .json> for one run
  // no outline round letters but one the look has: the reference shows it in its frames, or the person asked for it (kit/text-ink.cjs)
  return { captionOutline: 'none', titleOutline: 'none', ...pick(caps, WORDS), ...(typeof cut.behindMax === 'number' ? { behindMax: cut.behindMax } : {}) /* the share of a word a head may hide (kit/head-front.cjs) */, titles: R.resolveTitles(caps, cut).map(t => pick(t, TITLE)), titleSizes: R.titleSizes(), ...(fonts ? { fonts } : {}), glitchAt: [].concat(caps.glitchAt || []).filter(t => R.glitchAt(cut, t)), theme: th, logo: caps.logo || (th.logo && th.logo.src) || null, lockup: { ...cut.lockup, ...caps.lockup }, titleLayer: caps.titleLayer ?? cut.titleLayer ?? 'front' };
}

// ---------- the paint: B-roll cards (studio/broll-make.mjs) and the effects pass (fx.cjs), drawn outside the overlay's page ----------
// They have the colours and fonts of the reference, or a colour you chose. With neither, a card is plain and an effect keeps its own look: no theme of
// ours is ever put on one
const CARD = { accent: '#ffcc33', lose: '#ff5a4d', dots: ['#ff5f56', '#ffbd2e', '#27c93f'], code: '#15181d', codeText: '#e6e6e6', nums: '#5c6370', term: '#0b0d10', termText: '#cfd3d8', font: "Inter,'Helvetica Neue',Arial,sans-serif", serif: "Georgia,'Times New Roman',serif" };
const DARK = { ...CARD, bg: '#0d0f12', fg: '#f5f5f2', muted: '#9aa0a8', track: '#1d2127', panel: '#171a1f', line: '#2a2f36', bar: '#1e2228', field: '#0d0f12', edge: '#3a4048', row: '#22262d', bubble: '#262b33' };
const LIGHT = { ...CARD, bg: '#f6f4ef', fg: '#111', muted: '#5a5f66', track: '#e4e1da', panel: '#ffffff', line: '#dcd8cf', bar: '#ece9e2', field: '#fff', edge: '#1b1d21', row: '#f1eee8', bubble: '#e7e3db' };
// how well one colour reads on another, 1 to 21 (WCAG)
const bright = h => { const x = h.slice(1), v = (x.length < 6 ? [...x].map(c => c + c) : x.match(/../g)).slice(0, 3).map(c => parseInt(c, 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const contrast = (a, b) => (Math.max(bright(a), bright(b)) + 0.05) / (Math.min(bright(a), bright(b)) + 0.05), inkOn = c => (contrast(c, '#111') >= contrast(c, '#fff') ? '#111' : '#fff');
// the font files of the reel's words: the face of each title role, else of the pairing. width and size: in percent, for a face that is one width of its
// file, or has small capitals
function facesOf({ fonts, fontRoles = {} }) {
  const dir = path.join(__dirname, 'fonts'), name = String(fonts || '').split(',')[0], pair = d => ((readJson(path.join(d, 'pairings.json')) || {}).pairings || {})[name], all = R.fontFaces();
  const home = [path.join(dir, 'local'), dir].find(pair) || dir, p = pair(home) || {}; // a pairing of your own goes before ours of the same name
  const of = (id, r) => (all[id] ? { file: path.join(dir, all[id].file), ...pick(all[id], ['weight', 'width', 'size']) } : r && r.file ? { file: path.resolve(home, r.file), weight: r.weight || 400 } : null);
  return { hero: of(fontRoles.hero, p.display), small: of(fontRoles.small, p.secondary), accent: of(fontRoles.accent, p.script) };
}
// colors: the key colour first, then the others of the reference. cards: the colours of a card on dark and on light ground
function paintOf(w) {
  const { name, chosen, colors: c } = w.theme, ref = name === 'reference', own = (on, v) => (on && HEX.test(v || '') ? v.toLowerCase() : null); // the colours a theme of ours came with were chosen by nobody
  const key = own(ref || chosen, c.accent), small = own(ref, c.text), colors = [key, own(ref, (w.lockup || {}).accentColor), small].filter(Boolean);
  const on = g => (key ? { ...g, accent: colors.find(x => contrast(x, g.bg) >= 3) || g.fg, fg: small && contrast(small, g.bg) >= 4.5 ? small : g.fg, lose: g.muted, dots: [g.line, g.line, g.line] } : g);
  return { colors, faces: ref ? facesOf(w) : null, cards: { dark: on(DARK), light: on(LIGHT) } };
}
// the frame round a B-roll clip (split.cjs) when there are colours: a plain backdrop, with the first of them that shows on it (also the lines between the bands of stacked-bands, kit/broll-places.cjs)
function frameOf(s, { colors }) {
  const frameBg = HEX.test((s.frameBg || [])[0]) ? s.frameBg : [LIGHT.bg, LIGHT.bg];
  return (s.place === 'frame' || s.place === 'stacked-bands') && colors.length ? { frameBg, frameColor: colors.find(c => contrast(c, frameBg[0]) >= 3) || (inkOn(frameBg[0]) === '#111' ? '#111111' : '#ffffff') } : {};
}
// of a build, or the plain one while there is no draft
const paint = build => (build && fs.existsSync(path.join(build, 'cut.json')) ? open(build).look.paint : paintOf(wordsOf({})));
// the plan of the effects pass in that paint. An effect takes the first colour of the reel that can be read where it draws, unless the plan names one: most draw
// on the picture or on something dark, these on white or under white words. effects/fx_runner.py does the rest of their colours, and the fonts
const ON_WHITE = ['tap', 'split-headline', 'match-cut', 'apple-toggles'];
function effectsIn({ colors, faces }, effects) {
  if (!colors.length) return { effects };
  const on = (ground, or) => colors.find(c => contrast(c, ground) >= 3) || or, light = on('#111', '#ffffff'), dark = on('#fff', '#111111');
  return { effects: effects.map(d => (d.look === 'editorial' ? { accent: dark, ...d } : { color: ON_WHITE.includes(d.fx) ? dark : light, ...d })), colors, faces };
}

// none: there are no captions yet, so an old captions.js is not read (kit/autocaption.mjs)
function open(dir = '.', none = false) {
  const cutF = path.join(dir, 'cut.json'), capF = path.join(dir, 'captions.js'), said = !none && fs.existsSync(capF), caps = said ? R.readCaptions(capF) : { flips: [] };
  const cut = said && !fs.existsSync(cutF) ? {} : JSON.parse(fs.readFileSync(cutF, 'utf8')); // captions alone are drawn too
  const cuts = cutsOf(cut, caps), segs = cut.segs || [], inserts = cut.inserts || [], hits = [...(cut.hits || []), ...(cut.dropHits || [])], th = path.join(dir, 'theme.js');
  const words = wordsOf(caps, cut, fs.existsSync(th) ? themeOf(fs.readFileSync(th, 'utf8')) : {}), paint = paintOf(words);
  const look = freeze({
    grade: cut.grade !== false, vignette: cut.vignette !== false, finish: cut.finish || null, punch: cut.punch === true ? R.PUNCH.zoom : +cut.punch || 0,
    // glitch: B-roll may. bars: the hits that split the colours; the others only move the picture
    glitch: cut.glitch !== false || !!cut.refGlitch, hits, bars: hits.filter(([t]) => R.glitchAt(cut, t)),
    // a move at a cut carries the look's paper: the border of a print (kit/xfx.cjs polaroid), never a color of its own (lap5d)
    shots: segs.map((s, i) => ({ ...pick(s, SHOT), cut: cuts[i] && { ...cuts[i], paper: paint.cards.light.bg }, fadeIn: i ? 0 : s.fadeIn ?? 0.25 })), inserts: inserts.map(s => ({ ...frameOf(s || {}, paint), ...pick(s || {}, INSERT) })),
    words, paint,
  });
  return { look, caps: omit(caps, WORDS), cut: { ...omit(cut, PICTURE), segs: segs.map((s, i) => ({ ...omit(s, SHOT), look: look.shots[i] })), ...(cut.inserts ? { inserts: inserts.map((s, i) => s && { ...omit(s, INSERT), look: look.inserts[i] }) } : {}) } };
}
// Raw assembly inputs for a second machine running this same resolver. Only LUT paths change.
function portableAssembly(dir, moveFile) {
  const { cut: resolved } = open(dir);
  const cut = JSON.parse(fs.readFileSync(path.join(dir, 'cut.json'), 'utf8'));
  for (const [i, shot] of resolved.segs.entries()) {
    const lut = shot.look.lut;
    if (lut && fs.existsSync(path.resolve(dir, lut))) cut.segs[i].lut = moveFile(lut);
  }
  return { cut, ...assemblyStyles(dir) };
}
function assemblyStyles(dir) {
  const c = path.join(dir, 'captions.js'), t = path.join(dir, 'theme.js');
  return { ...(fs.existsSync(c) ? { captions: R.readCaptions(c) } : {}), ...(fs.existsSync(t) ? { theme: themeOf(fs.readFileSync(t, 'utf8')) } : {}) };
}
// Fallback only when the Studio editor and the brief leave the look open.
const editorDefaults = {colors:'#fbc03d,#ffffff,#b7351e',fontRoles:'hero=anton,accent=caveat-brush'};
module.exports = { editorDefaults, portableAssembly, assemblyStyles, PICTURE, SHOT, INSERT, WORDS, resolve, writeTheme, kept, keep, adopt, seal, cutsOf, wordsOf, setWords, serifInto, themeOf, themeColors, themeInto, paint, frameOf, inkOn, effectsIn, open };
