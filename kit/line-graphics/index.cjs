// Line graphics: what a line of the script asks to see, tied to the words that say it (brief26 group a). This is the module's one open file; its parts are
// one file each and private but the one the page draws with: brand-logo.cjs (a brand named gets its real mark, or nothing pretends to be one), typed-line.cjs
// (what a line says is typed), typed-chat.cjs (the chat box it types in, drawn by kit/overlay.html).
// In:  the job and the names said; a line as it is said
// Out: logoFor(job, name) { icon, from, why } or { missing }; typedOf(said) the words typed, or null
'use strict';
const { logoFor } = require('./brand-logo.cjs');
const { typedOf, tooLong } = require('./typed-line.cjs');
module.exports = { logoFor, typedOf, tooLong };
