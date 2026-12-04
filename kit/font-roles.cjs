// The fonts and colors of titles as a reel is asked for them (--font-roles and --title-roles of kit/reel.cjs): checked, and kept in its captions.js.
'use strict';
const fs = require('fs'), path = require('path'), R = require('./rules.cjs');

// fonts: "hero=anton,accent=caveat-brush" (kit/fonts/faces.json), "none" or nothing. titles: JSON (kit/rules.cjs titleRoleErrs), "none" or nothing.
// { fonts: ids by role, {} for none, null when not asked; titles: null for none, undefined when not asked; errs; said: what gave way to the rules of a pair }
function read(fonts, titles) {
  const errs = [], said = []; let f = null, t;
  if (fonts != null) {
    f = fonts === 'none' ? {} : Object.fromEntries(String(fonts).split(',').map(x => x.split('=').map(y => y.trim()))); errs.push(...R.fontRoleErrs(f).map(e => '--font-roles: ' + e));
    if (!errs.length) { const r = R.fontRules(f); said.push(...r.log); f = Object.fromEntries(R.FONT_ROLES.filter(k => r.roles[k]).map(k => [k, r.roles[k]])); }
  }
  if (titles != null) { t = null; if (titles !== 'none') { try { t = JSON.parse(titles); } catch { /* said below */ } errs.push(...R.titleRoleErrs(t).map(e => '--title-roles: ' + e)); } }
  return { fonts: f, titles: t, errs, said };
}
// into a build's captions.js: on a draft, and again before a render, so neither can lose them
function into(build, { fonts, titles }) {
  if (!fonts && titles === undefined) return;
  const file = path.join(build, 'captions.js'), caps = R.readCaptions(file);
  if (titles) caps.titleRoles = titles; else if (titles === null) delete caps.titleRoles;
  if (fonts && Object.keys(fonts).length) caps.fontRoles = fonts; else if (fonts) { delete caps.fontRoles; fs.rmSync(path.join(build, 'fonts.js'), { force: true }); }
  fs.writeFileSync(file, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
}
module.exports = { read, into };
