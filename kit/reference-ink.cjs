// Resolve the flat interior paint of a reference title, including saved three-band matches.
// In: matched roles, title lockup colors, and the paint recorded with a render.
// Out: resolved role and lockup colors and a judge row for the baked title paint.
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
  return { ...captionInk, titleRoles, lockup: { ...lockup, ...(key ? { heroColor: key } : {}) } };
}
function row(paint) {
  const ok = !Object.values(paint.fills || {}).some(stops => new Set(stops).size > 1) && paint.defaultShadow === 'none';
  return { id: 'reference title paint', ok, ours: ok ? 'Flat letter interiors and no default shadow' : 'The render used banded ink or a default shadow',
    at: [], fix: 'Render with the interior reference sample and apply shadow only where contrast needs it.' };
}
module.exports = { middle, resolve, row };
