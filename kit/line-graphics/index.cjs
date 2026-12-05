// Line graphics: what a line of the script asks to see, tied to the words that say it (brief26 group a). This is the module's one open file; its parts are
// one file each and private: brand-logo.cjs (a brand named gets its real mark, or nothing pretends to be one).
// In:  the job and the names said
// Out: logoFor(job, name) { icon, from, why } or { missing }
'use strict';
const { logoFor } = require('./brand-logo.cjs');
module.exports = { logoFor };
