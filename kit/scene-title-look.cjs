// Apply the reel's type roles to attached title lettering in an HTML scene.
// In: a scene flip and the words look returned by look.open().
// Out: low-specificity CSS defaults, before the scene's authored declarations.
'use strict';
const {fontFaces} = require('./rules.cjs');

function lettering(f) {
  return f.mode === 39 && !!f.html && !/{{\s*text\s*}}/.test(f.html) &&
    (/<(?:h[1-6])\b|data-role=["'](?:hero|accent|brush)["']/i.test(f.html) ||
     /^\s*(?:<span\b[^>]*>[^<>]+<\/span>\s*)+$/i.test(f.html));
}
function css(f,look) {
  if (!lettering(f)) return '';
  const roles = look.titleRoles || {}, faces = fontFaces();
  const rule = (selector,role,ink) => {
    const face = faces[look.fontRoles?.[role]];
    const family = face ? JSON.stringify(face.family) : look.theme?.fonts?.display?.family;
    const declarations = [family && 'font-family:'+family,
      'font-weight:'+(face?.weight || look.theme?.fonts?.display?.hero || 'bold'),
      ink && 'color:'+ink, roles.caps?.includes(role) && 'text-transform:uppercase'];
    return selector+'{'+declarations.filter(Boolean).join(';')+'}';
  };
  // Use the same 1080-wide canvas units as the native headline. Inline and
  // stylesheet declarations on a saved scene retain normal CSS precedence.
  return '@layer studioTitle{' +
    rule(':where(span,h1,h2,h3,[data-role="hero"])','hero',roles.pair?.key || look.theme?.colors?.accent) +
    ':where(span,h1,h2,h3,[data-role="hero"]){font-size:clamp(1px,24vw,300px)}' +
    rule(':where(.brush,[data-role="brush"],[data-role="accent"])','accent',roles.pair?.over) + '}';
}
module.exports={lettering,css};
