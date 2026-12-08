// Type sense: how a reel sets its titles and captions, held to the ideas of James Craig and Irene Korol Scala's Designing with Type (5th ed.) that can be
// measured on a 9:16 talking-head reel. The agent's side, every rule with its why, is video-ai-skills/designing-with-type/SKILL.md; this measures the ones
// Studio keeps the data for. Two more books add rules about the same words, and they are measured here too rather than twice: one thing leads a moment
// (Jim Krause's Visual Design, Majid Nawaz's Typography Principle: video-ai-skills/visual-design, video-ai-skills/typography-principle) and the
// colours of the words keep one key colour and one accent, none that almost match and none of one lightness side by side (Visual Design). Whatever it
// finds is a warning: Studio's agent reads it in the judge (kit/studio/judge.mjs, a note with id "type sense", the same seam as kit/cut-sense and
// kit/edit-sense), and no storyboard or render waits on it.
// Looked for first (2026-12-06): Studio already picks a pair and says why (kit/font-pairs.mjs, kit/face-contrast.cjs), keeps two fonts and one accent
// (kit/rules.cjs fontRules), breaks captions where a phrase ends (kit/caption-breaks.cjs), darkens the picture behind words under 3:1 (kit/caption-contrast.cjs,
// kit/legibility.py) and holds up letters that touch or leave the frame (kit/text-check.cjs). None of it says when two faces are near twins, a title has
// no clear lead, big letters are spread or a stack falls apart, so this reads what those already measured and adds nothing to measure.
// Looked for again for Visual Design and Typography Principle (2026-12-06): the judge holds the colours of the words to the ones the person said yes to
// (kit/studio/judge.mjs colors), and the layout pass keeps words off each other, the face and the app's bars (kit/text-check.cjs, the face check,
// kit/head-front.cjs, kit/safe-areas). None says when two things lead at once, two colours almost match, a reel has more colours than a key and an
// accent, or two colours of one lightness touch. Balance, flow and the room round a word are not measured: on real drafts a title is centred on the
// frame or set against the head on purpose, and the layout pass already keeps every word clear of the next.
// This is the module's one open file; its parts are private: onscreen.cjs (shown.json as titles and captions in lines), pairing.cjs (the faces and their
// jobs), hierarchy.cjs (which word leads, and which thing leads a moment), spacing.cjs (tracking and leading), measure.cjs (line length), legible.cjs
// (words on a busy picture), palette.cjs (the colours of the words).
// In:  a build folder for flags() and row(): captions.js through kit/look.cjs (the face of each title role), shown.json and lockups.json (what the overlay
//      drew, kit/render.mjs), legibility.json (a render's contrast, kit/legibility.py) and kit/fonts/faces.json; or the parts of it for the others
// Out: flags(dir) [{ check: 'type-sense', drift, at, end, words, what, fix, start }] with drift role, near twins, close accent, too many faces, flat
//      title, small title, two leads, tight letters, open letters, tight small caps, loose lines, crowded lines, long line, hard to read, near colours,
//      many colours or same lightness, one each with every place in it; row(dir) the judge's row for them: a note (ok null) that is never a flag, none
//      when there is nothing or when the build cannot be read; NOTE; the parts: elementsOf, capPx, pairing, hierarchy, leads, tracking, leading,
//      lineLength, legible, palette, distance, LIMITS
'use strict';
const repairs = require('../book-gates/repairs.cjs');
const fs = require('fs'), path = require('path');
const LK = require('../look.cjs'), R = require('../rules.cjs'), CC = require('../caption-contrast.cjs');
const { elementsOf, capPx } = require('./onscreen.cjs'), { pairing, JOB } = require('./pairing.cjs'), { hierarchy, leads, LIMITS: HL } = require('./hierarchy.cjs');
const { palette, distance, LIMITS: PL } = require('./palette.cjs');
const { tracking, leading, LIMITS: SL } = require('./spacing.cjs'), { lineLength, LIMITS: ML } = require('./measure.cjs'), { legible } = require('./legible.cjs');
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }, mtime = f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const r2 = x => +(+x).toFixed(2), s1 = x => (+x).toFixed(1), n = (k, one, many) => (k === 1 ? one : many);
const q = s => { const w = String(s || '').split(/\s+/).filter(Boolean); return `"${w.slice(0, 7).join(' ')}${w.length > 7 ? ' ...' : ''}"`; };
const WAY = { weight: 'weight', posture: 'slant', texture: 'edge', width: 'width' };
const PAIRS = Object.values(require('../fonts/faces.json').pairs || {}); // the pairs Studio ships, each with its reason
const NEED = { hero: 'the big word needs letters drawn to lead a title', sub: 'small words need open letters that stay clear on a phone', small: 'the words people read need open letters that stay clear on a phone', accent: 'an accent needs letters that clearly differ from the big word' };
const NOTE = 'Warnings from the type rules of Designing with Type (video-ai-skills/designing-with-type/SKILL.md, after James Craig and Irene Korol Scala), with one lead at a time and the colours of the words from Visual Design (video-ai-skills/visual-design/SKILL.md, after Jim Krause) and Typography Principle (video-ai-skills/typography-principle/SKILL.md, after Majid Nawaz). These findings block storyboard approval and final render. Fix the ones that make the words read better in your next draft; what the person asked for, or a reference they copy, wins. Tell the person only what you change, in plain words.';

function flags(dir, o = {}) {
  if (!fs.existsSync(path.join(dir, 'cut.json'))) return [];
  const { look, cut } = LK.open(dir), total = R.timeline(cut).total, F = R.fontFaces(), roles = look.words.fontRoles || {}, out = [];
  const shownF = o.shownFile || path.join(dir, 'shown.json'), legF = path.join(dir, 'legibility.json'), shown = json(shownF) || {}, els = elementsOf(shown), lockups = json(path.join(dir, 'lockups.json'));
  const f = (at, drift, what, fix, end = at) => out.push({ check: 'type-sense', drift, at: r2(at), end: r2(end), words: [], what, fix, start: r2(at) });
  // one warning for each kind, with every place in it
  const each = (l, item) => l.slice(0, 6).map(item).join('; ') + (l.length > 6 ? '; ...' : '');
  const group = (l, kind, lead, item, fix) => { const g = l.filter(x => x.kind === kind); if (g.length) f(g[0].at, kind, `${lead(g.length)}: ${each(g, item)}`, fix, Math.max(...g.map(x => x.end))); };

  // the faces and their jobs
  const faces = Object.fromEntries(Object.entries(roles).filter(([, id]) => F[id]).map(([k, id]) => [k, F[id]]));
  const shipped = PAIRS.some(p => Object.entries(roles).every(([k, id]) => !JOB[k] || p[k] === id));
  for (const p of pairing(faces, lockups, { shipped })) {
    if (p.kind === 'role') f(0, 'role', `${p.face} is set for ${JOB[p.role]}, a job it is not drawn for (it is drawn for ${p.jobs.map(j => JOB[j]).join(' and ') || 'other jobs'}): ${NEED[p.role]}`, 'Give each face the job it is drawn for: studio_set_selections fontPair, or fontRoles (kit/fonts/faces.json lists the jobs of each face).', total);
    else if (p.kind === 'near twins') f(0, 'near twins', `${JOB[p.roles[0]]} is in ${p.a} and ${JOB[p.roles[1]]} in ${p.b}: two families that differ in none of weight, width, slant and edge, so the second face looks like a mistake, not a choice`, 'Use one family in two weights, or two faces that differ in at least two of weight, width, slant and edge: a pair of topics/font-pairing.md (studio_set_selections fontPair) says why it works.', total);
    else if (p.kind === 'close accent') f(0, 'close accent', `the accent word is in ${p.b} over the big word in ${p.a}: they differ ${p.ways.length ? `only in ${p.ways.map(w => WAY[w]).join(' and ')}` : 'in none of weight, width, slant and edge'}, and an accent stands 60 to 100 percent as tall as the big word, so its letters have to tell them apart`, 'Take an accent that differs from the big word in at least two of weight, width, slant and edge: a brush, a script or a serif italic over heavy upright letters.', total);
    else f(0, 'too many faces', `the titles and captions are set in ${p.families.length} faces (${p.families.join(', ')}): more than two fonts and one accent, so the reel has no one voice and nobody knows where to look first`, 'Keep one pair for the whole reel: one face for the big words, one for the words you read and one accent at most (one pairing, not a list that changes from title to title).', total);
  }
  // which word leads
  const H = hierarchy(els, capPx(els));
  group(H, 'flat title', k => `${k} ${n(k, 'title has', 'titles have')} a word almost as big as the big one and in its colour: it competes with the big word and reads as a mistake`, x => `${q(x.text)} at ${s1(x.at)} s (${x.near.map(w => `${w.w} at ${w.share}%`).join(', ')} of ${x.hero})`, 'Let one word lead: set the others at two thirds of its height or less (Studio sets the line under it at a quarter to a third), or in another colour, or as big on purpose.');
  group(H, 'small title', k => `${k} ${n(k, 'title is', 'titles are')} hardly bigger than the captions, so ${n(k, 'it reads', 'they read')} as one more caption`, x => `${q(x.text)} at ${s1(x.at)} s (${x.times} times as tall)`, `Give each one key word set big, at least ${HL.title} times as tall as the captions: fewer words on the title, so its key word has the room.`);
  // which thing leads a moment: a graphic's words count too
  group(leads(elementsOf(shown, ['title', 'caption', 'graphic']), capPx(els)), 'two leads', k => `${k} ${n(k, 'moment has', 'moments have')} two things up at once that both lead, one almost as big as the other, so the eye has a second to choose and takes neither`, x => `the ${x.kinds[0]} ${q(x.a)} and the ${x.kinds[1]} ${q(x.b)} at ${s1(x.at)} s (the second at ${x.share}% of the first's height, together for ${s1(x.end - x.at)} s)`, 'Let one thing lead at a time: bring the second in after the first has gone, set it at two thirds of the other\'s height or less (a label, a small line), or leave one out.');
  // the space between letters and between lines
  const T = [...tracking(lockups), ...leading(els)];
  group(T, 'tight letters', k => `the big letters of ${k} ${n(k, 'title are', 'titles are')} set tighter than ${SL.tight} em, so heavy letters run into one shape, round ones first`, x => `${q(x.text)} at ${s1(x.at)} s (${x.em} em)`, 'Set big letters at their font\'s own spacing, or up to 0.03 em tighter (the display tracking of the pairing).');
  group(T, 'open letters', k => `${k} ${n(k, 'line is', 'lines are')} spread wide`, x => `${q(x.text)} at ${s1(x.at)} s (${x.em} em: ${x.caps ? 'big capitals lose the shape of the word and get smaller to fit the 1080 px frame' : 'lowercase falls apart into letters'})`, `Set big capitals at their font's own spacing up to ${SL.open} em, and lowercase at its own spacing; spread only small capitals.`);
  group(T, 'tight small caps', k => `${k} small ${n(k, 'line', 'lines')} in capitals ${n(k, 'is', 'are')} set under ${SL.smallCaps} em apart, and small capitals run together on a phone`, x => `${q(x.text)} at ${s1(x.at)} s (${x.share}% of the big word, ${x.em} em)`, 'Open small capitals to about 0.1 to 0.2 em, as Studio\'s tracked lines are; a long line that lost its spacing to fit needs fewer words.');
  group(T, 'loose lines', k => `the lines of ${k} ${n(k, 'title stand', 'titles stand')} more than a line apart, so they stop reading as one title`, x => `${q(x.a)} over ${q(x.b)} at ${s1(x.at)} s (${x.gap} line heights)`, 'Set the lines of a title as one block, less than half a line apart (break it where the phrase breaks, in one place), or show them as two titles.');
  group(T, 'crowded lines', k => `the lines of ${k} ${n(k, 'title nearly touch', 'titles nearly touch')}, so the letters of one reach into the next`, x => `${q(x.a)} over ${q(x.b)} at ${s1(x.at)} s (${x.gap} line heights apart)`, 'Give the lines room, about a fifth of their height, or set them in capitals, which have no letters that reach up or down and stack evenly.');
  // how long a line is
  group(lineLength(els), 'long line', k => `${k} ${n(k, 'line', 'lines')} of words on screen ${n(k, 'is', 'are')} too long to read at a glance on a phone (a line of big letters holds ${ML.big.words} words or ${ML.big.chars} characters, any line ${ML.any.words} or ${ML.any.chars})`, x => `${x.big ? 'the big letters of the title line' : `the ${x.of} line`} ${q(x.text)} at ${s1(x.at)} s (${x.words} ${n(x.words, 'word', 'words')}, ${x.chars} characters)`, 'Break a title where the phrase breaks, one to three big words a line, and say less in it; split a caption where they pause or a phrase ends.');
  // words on a busy picture: a render's own reading, when it is of these words (a draft drawn again since has not been read)
  const spans = mtime(legF) && mtime(legF) >= mtime(shownF) ? ((json(legF) || {}).spans || []) : [], L = legible(spans, els, { title: faces.hero, caption: faces.small }), light = [...new Set(L.flatMap(x => x.light))];
  group(L, 'hard to read', k => `${k} ${n(k, 'moment reads', 'moments read')} under ${CC.LIMIT.floor}:1 against the picture behind, even after Studio darkened it there${light.length ? ` (set in ${light.join(' and ')}, a light face)` : ''}`, x => `${s1(x.at)} to ${s1(x.end)} s ${q(x.text)} (${x.ratio}:1)`, `Put the words on a calm part of the frame (sky, a wall, a shirt) or a plain panel, pick another shot there, or set them heavier and bigger${light.length ? `: a heavier face than ${light.join(' and ')} holds up on a busy picture` : ''}.`);
  // the colours of the words: one key colour and one accent, no two that almost match, no two of one lightness side by side
  const P = palette(els), on = l => q(l.join(' '));
  group(P, 'near colours', k => `the words are drawn in ${k} ${n(k, 'pair', 'pairs')} of colours that almost match, so the odd one looks like a slip, not a choice`, x => `${x.b} on ${on(x.wb)} next to ${x.a} on ${on(x.wa)} (${x.d} apart, where over ${PL.same} is another colour)`, 'Draw each pair in one colour, the one more words have (set_word_edits color on the others), or make the difference clear on purpose.');
  group(P, 'many colours', () => `the words are set in more colours with a hue than a key colour and one accent, so no colour stands out and the reel has no one look`, x => x.colors.map(c => `${c.c} on ${on(c.words)}`).join(', '), 'Keep one key colour for the big words and one accent for a single word or the ask, and set the rest in white, grey or black: an accent has punch because the words round it are plain.');
  group(P, 'same lightness', k => `${k} ${n(k, 'title sets', 'titles set')} two colours of about the same lightness side by side, and they blur and buzz where they touch`, x => `${q(x.a)} in ${x.ca} next to ${q(x.b)} in ${x.cb} at ${s1(x.at)} s (${x.ratio}:1 apart)`, 'Set one of the two much lighter or darker (white, or the key colour of the reel), or keep a plain word between them.');
  return out;
}
// the judge's row (kit/studio/judge.mjs): a note for the agent, never a flag. A build that cannot be read gives none, and the judge goes on
function row(dir) {
  let l = []; try { l = flags(dir); } catch { return []; }
  return l.length ? [{ id: 'type sense', ok: false, ours: `${l.length} warning${l.length === 1 ? '' : 's'}: ${[...new Set(l.map(x => x.drift))].join(', ')}`, note: NOTE, at: l.slice(0, 12).map(({ at, end, what, drift }) => ({ at, end, what, fix: repairs.hint('type-sense',drift) })) }] : [];
}

module.exports = { flags, row, NOTE, elementsOf, capPx, pairing, hierarchy, leads, tracking, leading, lineLength, legible, palette, distance, LIMITS: { hierarchy: HL, spacing: SL, measure: ML, palette: PL } };
