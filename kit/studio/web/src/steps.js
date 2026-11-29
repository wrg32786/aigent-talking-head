// The Studio steps (1.28.0): the visual steps first, sound on its own, then Review and Render. Plain JS with no
// imports, so the unit tests read the same map the page uses (tests/studio-steps.test.mjs).
export const STEPS = ['start', 'cut', 'picture', 'text', 'broll', 'music', 'review', 'render'];
export const STEP_LABEL = { start: 'Start', cut: 'Cut', picture: 'Picture', text: 'Text and graphics', broll: 'B-roll', music: 'Music and sounds', review: 'Review', render: 'Render' };
// every step name from before 1.28.0, so old links and saved places still land: Footage is Start, Look (and its two
// older names Style and Reference) is Picture, Finish is Review and Post is a view of Render
export const STEP_ALIAS = { footage: 'start', highlights: 'start', look: 'picture', style: 'picture', reference: 'picture', finish: 'review', post: 'render' };
// the short name the step bar shows, so all eight fit on one line
export const STEP_SHORT = { text: 'Text', music: 'Music' };
export const stepOf = st => STEP_ALIAS[st] || st;
export const stepName = st => STEP_LABEL[stepOf(st)] || String(st || '');
export const stepShort = st => STEP_SHORT[stepOf(st)] || stepName(st);
// a step with a second view: Start has Highlights, Picture has the reference breakdown, Render has Post
export const viewOf = st => (st === 'highlights' ? 'highlights' : st === 'reference' ? 'reference' : st === 'post' ? 'post' : st === 'style' || st === 'look' || st === 'picture' ? 'main' : st === 'render' ? 'main' : st === 'start' || st === 'footage' ? 'main' : null);
// which step shows each of the 9 layers (kit/studio/categories.json layers), in the order the step shows them
export const STEP_LAYERS = { picture: ['color', 'motion', 'transitions', 'layout'], text: ['text', 'fonts', 'graphics'], broll: ['broll'], music: ['audio'] };
export const LAYER_STEP = Object.fromEntries(Object.entries(STEP_LAYERS).flatMap(([st, ls]) => ls.map(l => [l, st])));
// names a link may use for a layer that the catalog does not: #menu=music is the audio layer
export const LAYER_ALIAS = { music: 'audio', sound: 'audio', sounds: 'audio', sfx: 'audio', colour: 'color' };
// the layer a #menu= name means: a layer id, an alias, or an old tab name (a group inside a layer)
export function layerOf(name, layers) {
  const id = LAYER_ALIAS[name] || name;
  if (LAYER_STEP[id]) return id;
  const l = (layers || []).find(x => x.id === id || (x.groups || []).some(g => g.id === id));
  return l ? l.id : null;
}
// the step a #menu= name opens; a name nothing owns opens Picture, as the old Look step did
export const menuStep = (name, layers) => LAYER_STEP[layerOf(name, layers)] || 'picture';
// the layer names the page shows (the catalog said Music and SFX before 1.28.0; an older server may still send it)
export const LAYER_LABEL = { audio: 'Music and sounds' };
// where the Your edit line's next action goes: the server still says finish for both Draft it and Render
export const nextStep = next => (!next || !next.step ? null : next.step === 'finish' ? (/^render/i.test(next.label || '') ? 'render' : 'review') : stepOf(next.step));
// how close the draft is to the reference, one word per part. The engine writes build/match.json as
// { overall, parts: { framing: { score: 0 to 100, note }, ... } } (kit/fidelity.cjs); a flat { framing: 0 to 1 } reads too.
// A part with no score (n/a) is left out. A part may carry its own word: the font says Matched, Close or Guess (how sure
// the teardown was of the font it read), or Off when you picked your own
export const MATCH_PARTS = [['framing', 'Framing'], ['grade', 'Color'], ['captions', 'Captions'], ['font', 'Font'], ['stickers', 'Graphics'], ['sfx', 'Sounds'], ['pace', 'Pace']];
export const matchWord = v => (v >= 0.9 ? 'Matched' : v >= 0.7 ? 'Close' : 'Off');
const matchPart = (m, k) => { const p = m.parts && typeof m.parts[k] === 'object' ? m.parts[k] : null, raw = p ? p.score : m[k]; if (typeof raw !== 'number' || !isFinite(raw)) return null; return { v: p ? raw / 100 : raw, note: (p && p.note) || null, word: (p && typeof p.word === 'string' && p.word) || null }; };
export const matchChips = m => (m && typeof m === 'object' ? MATCH_PARTS.map(([k, label]) => { const x = matchPart(m, k); return x ? { id: k, label, word: x.word || matchWord(x.v), note: x.note } : null; }).filter(Boolean) : []);
// one start screen: the builder's old start (#build=start) and the older #wizards link land on the Start step
export const isOldStart = hash => /build=start\b|wizards/.test(hash || '') && !/build=(?!start\b)[A-Za-z]+/.test(hash || '');
// a step shows its check only once you have been to it (a look or a teardown can fill Picture and Text before you go)
export const checked = (done, visited) => Object.fromEntries(STEPS.map(st => [st, !!done[st] && visited.includes(st)]));
// A draft makes itself (a plan, no video) once the words of your footage are read and you are past Start and Cut, so every
// later step can show your own video (the live sample). Only the first one: a draft gone stale (you changed your clip) is
// made again when you leave Cut, never on each visit. Not on Start: a running draft would refuse a second take or a
// reference there. Without the words yet: when you leave Cut with clips, or open B-roll.
export const wantsDraft = ({ from, to, hasClips, hasFootage, hasWords, stale, job, drafted, running }) =>
  !!job && hasFootage && !drafted && !running && ((!!hasWords && !stale && to !== 'start' && to !== 'cut') || (from === 'cut' && to !== 'cut' && to !== 'start' && hasClips) || to === 'broll');
// the live sample plays its parts back to back: the reel time of a moment in the sample
export const reelTime = (parts, t) => { let off = 0; for (const p of parts || []) { if (t < off + p.dur) return p.t0 + t - off; off += p.dur; } const l = (parts || []).slice(-1)[0]; return l ? l.t0 + l.dur : t; };
