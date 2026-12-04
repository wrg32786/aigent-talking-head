// The fonts and colors of titles as a reel is asked for them (--font-roles and --title-roles of kit/reel.cjs): checked, and kept in its captions.js.
// In: the two flags as they were typed
// Out: the fonts and colors by title role with what is wrong with them, or the same ones kept in a build through kit/look.cjs
'use strict';
const fs = require('fs'), path = require('path'), R = require('./rules.cjs'), LK = require('./look.cjs');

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
  const none = fonts && !Object.keys(fonts).length;
  LK.setWords(build, { ...(titles !== undefined ? { titleRoles: titles } : {}), ...(fonts ? { fontRoles: none ? null : fonts } : {}) });
  if (none) fs.rmSync(path.join(build, 'fonts.js'), { force: true });
}
module.exports = { read, into };
