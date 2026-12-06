// Why two faces go together, or do not: how far apart they are to the eye, and the reason in one line. Moved here from kit/font-pairs.mjs (which still
// exports both) so the CommonJS checks use the same rule: kit/type-sense, after Craig and Scala's Designing with Type ("pick two with clear contrast").
// People tell two fonts apart by four things: how heavy, how wide, how slanted and how the edge feels. A pair works when it differs in at least two
// In:  two faces of kit/fonts/faces.json, each with its kind and its traits (weight, width, slant, rough)
// Out: differ(a, b) the ways they differ, of 'weight', 'posture', 'texture', 'width'; whyOf(a, b) the reason they go together, or that they are too close
'use strict';
const TOUCH = f => (/rough/.test(f.kind) ? 'torn' : /brush|script/.test(f.kind) ? 'handwritten' : /serif|slab|blackletter/.test(f.kind) ? 'classic' : 'clean');
function differ(a, b) {
  const t = a.traits, u = b.traits, far = (k, m) => Math.max(t[k], u[k]) / Math.max(0.01, Math.min(t[k], u[k])) >= m;
  return [far('weight', 1.3) && 'weight', Math.abs(t.slant - u.slant) >= 0.1 && 'posture', TOUCH(a) !== TOUCH(b) && 'texture', far('width', 1.25) && 'width'].filter(Boolean);
}
// the reason in one line, for two faces no named pair has
function whyOf(a, b) {
  const is = (f, o) => ({ weight: f.traits.weight > o.traits.weight ? 'heavy' : 'light', posture: f.traits.slant > o.traits.slant ? 'slanted' : 'straight', texture: TOUCH(f), width: f.traits.width > o.traits.width ? 'wide' : 'narrow' }), d = differ(a, b).slice(0, 3), x = d.map(k => is(a, b)[k]).join(', '), y = d.map(k => is(b, a)[k]).join(', ');
  return a.family === b.family ? 'Both come from one family of letters, so they belong together, and the slant marks the word that matters.' : d.length < 2 ? 'They are close to each other, so size and color have to tell the words apart.' : `${x[0].toUpperCase() + x.slice(1)} letters with a ${y} word across them: so different that the big word is read first and the other one adds the feeling.`;
}
module.exports = { differ, whyOf };
