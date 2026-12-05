// The least room every app leaves on an upright video: nothing that is read starts higher than about 230 px from the top of a 1920 tall frame, or sits in the
// band at the foot where the app has its caption and buttons. In Loop 4c the titles stood where the app has its top bar. Until the safe areas of each app are
// in (kit/safe-areas, branch feat/platform-safe-areas, which takes the place of this file), this is the one rule: kit/exports.cjs asks it for every frame it
// hands out, so the layout pass, the storyboard, the render and npm run verify all hold text to it.
// In: the safe margins of a frame { top, bottom, left, right }, and how wide and tall the frame is
// Out: the same margins, the top and the foot no smaller than the floor, scaled to the height of the frame
'use strict';
const TALL = 1920, FLOOR = { top: 230, bottom: 420 };
// only a frame that fills the phone has the app's bars over it: a 4:5 or a square post has none
const upright = (w, h) => h / w >= 1.7;
const floor = (safe = {}, { w = 1080, h = TALL } = {}) => (upright(w, h) ? { ...safe, top: Math.max(+safe.top || 0, Math.round(FLOOR.top * h / TALL)), bottom: Math.max(+safe.bottom || 0, Math.round(FLOOR.bottom * h / TALL)) } : { ...safe });
module.exports = { FLOOR, floor };
