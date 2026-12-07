// Resolve the flat interior paint of a reference title, including saved three-band matches.
// In: matched roles, title lockup colors, and the paint recorded with a render.
// Out: resolved role and lockup colors and a judge row for the baked title paint.
(function(root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.ReferenceInk = make(); })(this, () => {
'use strict';
const middle = colors => colors?.[Math.floor(colors.length / 2)];
function resolve(roles, lockup, caption, reference = false) {
  const small = reference && (caption || lockup.partnerColor);
  if (small) lockup = { ...lockup, partnerColor: roles?.sampledSmall || small };
  const captionInk = small ? { captionColor: small } : {};
  if (!roles) return { ...captionInk, lockup };
  const { fills = {}, ...titleRoles } = roles;
  const flat = c => middle(fills[c]) || c;
  if (roles.pair) titleRoles.pair = Object.fromEntries(Object.entries(roles.pair).map(([k,c]) => [k,flat(c)]));
  if (small && titleRoles.pair) titleRoles.pair.sub = roles.sampledSub || lockup.partnerColor;
  const key = titleRoles.pair?.key;
  const flatColors = Object.fromEntries(Object.keys(fills).map(c => [c.toLowerCase(), flat(c)]));
  return { ...captionInk, ...(Object.keys(flatColors).length ? { flatColors } : {}), titleRoles, lockup: { ...lockup, ...(key ? { heroColor: key } : {}) } };
}
// Canvas records every fill and shadow used on each word, including the heavier brush stroke.
function fault(word, boosted, explicit) {
  for (const draw of word.d || []) for (const [width, color, shadow, blur, dx, dy] of draw.ink || []) {
    if (!width && typeof color !== 'string') return 'banded title fill';
    const visible = shadow && !/^(transparent|rgba\([^)]*,\s*0(?:\.0+)?\)|#[0-9a-f]{6}00)$/i.test(shadow);
    if (!explicit && visible && (blur || dx || dy) && (!boosted || blur>2 || Math.abs(dx)>1 || Math.abs(dy)>1)) return 'title shadow exceeds the contrast repair';
  }
}
function row(paint) {
  const at = paint.flags || [];
  const ok = !at.length && !Object.values(paint.fills || {}).some(stops => new Set(stops).size > 1) && paint.defaultShadow === 'none';
  return { id: 'reference title paint', ok, ours: ok ? 'Flat letter interiors and no default shadow' : 'The render used banded ink or a default shadow',
    at, fix: 'Render with the interior reference sample and apply shadow only where contrast needs it.' };
}
return { middle, resolve, fault, row };
});
