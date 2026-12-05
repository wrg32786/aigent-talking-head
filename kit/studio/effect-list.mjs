// The list of effects somebody picks from, short enough to read in a chat. A reel that was gone through frame by frame has 20 to 40 effects: the two reels
// of Loop 4c had 56 in one message ("thats a lot lol"). So a long list shows the 8 its reels do most, in groups, and more of them each time they say "more".
// Every effect has one number, the same in every message, because people answer with numbers.
// In: the effects of each reference as they were listed, the lead first: [{ key, title, effects: [{ id, kind, status, times, description, studio_effect }] }]
// Out: { items: [{ n, ref, id, status }] (all of them), text: the first message, more: [the messages that follow, one for each "more"] }
const TOP = 8, WHOLE = 10, PAGE = 24; // a list of up to WHOLE is shown whole, the way it was listed. PAGE: how many a "more" shows
// what they are, in the words of somebody who watches a reel
export const GROUPS = { text: 'Words on screen', kinetic: 'How things move', transition: 'Cuts', visual: 'Pictures and graphics', grade: 'Color and light', sound: 'Music and sound' };
// they say "more", and nothing else, to see the rest
export const MORE = /^(?:(?:show|see|say|give)\s+(?:me\s+)?)?(?:more|the rest)(?:\s+please)?[\s.!?]*$/i;

const groupOf = e => (e.kind in GROUPS ? e.kind : 'visual');
// seconds on screen: a cut or a flash lasts no time, so each one counts as 0.3 s
const seen = e => (e.times || []).reduce((n, t) => n + Math.max(0.3, t.end - t.start), 0);
// not among the first: what cannot be made yet, and what has a question of its own (the fonts, the music)
const later = e => e.status === 'missing' || e.kind === 'sound' || /^fontFace:/.test(e.studio_effect || '');
const state = e => (e.status === 'missing' ? 'not yet, I can try to build it' : e.status === 'partial' ? 'nearly' : null);

export function listOf(refs) {
  const all = refs.flatMap((t, r) => t.effects.map(e => ({ e, r, ref: t.key }))), many = refs.length > 1, does = many ? 'reels do' : 'reel does', item = (x, i) => ({ n: i + 1, ref: x.ref, id: x.e.id, status: x.e.status });
  const line = (x, n, reel) => { const tag = [reel && `reel ${x.r + 1}`, state(x.e)].filter(Boolean).join(', '); return `${n}. ${x.e.description.replace(/[.\s]+$/, '')}${tag ? ` (${tag})` : ''}`; };
  if (all.length <= WHOLE) {
    const out = refs.map((t, r) => [`${many ? `Reel ${r + 1}: ` : ''}${t.title}`, ...all.map((x, i) => x.r === r && line(x, i + 1)).filter(Boolean)].join('\n'));
    return { items: all.map(item), text: `Here is what your ${does}. Which of these do you want in yours? Say "all you can do", or the numbers.\n\n${out.join('\n\n')}`, more: [] };
  }
  // the 8 they do most: each reel in turn gives what it has on screen longest
  const by = refs.map((_, r) => all.filter(x => x.r === r).sort((a, b) => later(a.e) - later(b.e) || seen(b.e) - seen(a.e))), top = new Set();
  for (let k = 0; top.size < TOP && by.some(l => l[k]); k++) for (const l of by) if (l[k] && top.size < TOP) top.add(l[k]);
  // in groups, and inside a group as they were listed. The first 8 have the first numbers
  const grouped = l => Object.keys(GROUPS).flatMap(k => l.filter(x => groupOf(x.e) === k)), first = grouped(all.filter(x => top.has(x))), rest = grouped(all.filter(x => !top.has(x))), order = [...first, ...rest];
  const block = l => Object.keys(GROUPS).map(k => { const g = l.filter(x => groupOf(x.e) === k); return g.length ? [GROUPS[k], ...g.map(x => line(x, order.indexOf(x) + 1, many))].join('\n') : null; }).filter(Boolean).join('\n\n');
  const how = left => `Say "all you can do", or the numbers.${left ? ` Say "more" to see ${left > PAGE ? `the next ${PAGE} of the other ${left}` : `the other ${left}`}.` : ''}`, pages = []; for (let i = 0; i < rest.length; i += PAGE) pages.push(rest.slice(i, i + PAGE));
  const reels = many ? `${refs.map((t, r) => `${r ? 'reel' : 'Reel'} ${r + 1} is ${t.title}`).join(', ')}.\n\n` : '';
  return { items: order.map(item), text: `Here is what your ${does} most. Which of these do you want in yours? ${how(rest.length)}\n\n${reels}${block(first)}`,
    more: pages.map((l, k) => `More of what your ${does}, with the same numbers. ${how(rest.length - k * PAGE - l.length)}\n\n${block(l)}`) };
}
