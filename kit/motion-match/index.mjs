// motion-match: the one door into this folder. Other code imports from here and from nowhere else in kit/motion-match/.
// In: a video and its reference, or the frames a reference was read into (frames.json)
// Out: when each piece of text comes in and goes out, how it moves, and what is off
//   compare   compareRegions, compareFiles, regionsFromFrames, activity, runsOf, alignOffset, rectOf, LIMITS   (compare.mjs)
//   easing    fit, compareSeries, EASINGS                                                                     (easing.mjs)
//   sheets    pickFrames, buildSheets                                                                         (sheets.mjs)
//   timeline  fromFrames, validate, summary, fillRecipe, fillFromFiles                                        (timeline.mjs)
//   manner    manner                                                                                    (manner.mjs)
//   judge     rows, describe                                                                                  (judge-rows.mjs)
//   frames    probe, decodeGray, grabRgb                                                                      (frames.mjs)
export { compareRegions, compareFiles, regionsFromFrames, activity, runsOf, alignOffset, rectOf, LIMITS } from './compare.mjs';
export { fit, compareSeries, EASINGS } from './easing.mjs';
export { pickFrames, buildSheets } from './sheets.mjs';
export { fromFrames, validate, summary, fillRecipe, fillFromFiles } from './timeline.mjs';
export { manner } from './manner.mjs';
export { rows, describe } from './judge-rows.mjs';
export { probe, decodeGray, grabRgb } from './frames.mjs';
