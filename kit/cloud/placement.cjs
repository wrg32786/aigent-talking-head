// Studio stage placement and the short-job cutoffs measured on an eight-core editing machine.
// In: selected backend and media duration or number of overlay frames.
// Out: a routing reason and the per-stage descriptions shown by Setup.
'use strict';
const os = require('node:os');
const stages = {
  teardown: { label: 'Reference teardown' },
  base: { label: 'Base grade' },
  picture: { label: 'Graded picture chunks', seconds: 20 },
  preview: { label: 'Preview picture', seconds: 20 },
  composite: { label: 'Quick preview composite', seconds: 24 },
  sound: { label: 'Final sound mix', seconds: 20 },
  capture: { label: 'Title and caption capture', frames: 144 },
  judge: { label: 'Word, face and cut measurements', seconds: 24 },
  frames: { label: 'Every-frame log', seconds: 24 },
  review: { label: 'Review JPEGs', where: 'with the frame judge, or locally on a cache miss' },
  brandmark: { label: 'Three-dimensional brand marks', where: 'on Modal when an editor requests a finish' },
  hyperframes: { label: 'HyperFrames composition renders', where: 'on Modal when it is set up, or on this computer with npm run hyperframes:setup' },
  page_motion: { label: 'Offer page scrolls and zooms', where: 'on the selected worker, or short clips locally with cloud off' },
  motion: { label: 'Storyboard motion loops', where: 'on the selected worker, with local fallback for up to two loops' },
  storyboard: { label: 'Single storyboard thumbnail', where: 'locally' },
  sheets: { label: 'Review contact sheets', where: 'locally from the selected JPEGs' }
};
function short(stage, amount, loadPerCore = os.loadavg()[0] / (os.availableParallelism?.() || os.cpus().length)) {
  const spec = stages[stage];
  const min = spec?.seconds || spec?.frames;
  return loadPerCore <= 1 && min && Number.isFinite(amount) && amount < min ?
    `Studio is making the ${spec.label.toLowerCase()} here because it is under ${min} ${spec.frames ? 'frames' : 'seconds'}.` : null;
}
function describe(backend) {
  return Object.entries(stages).map(([id, s]) => ({ id, label: s.label, where: s.where || (backend === 'local' ? 'locally' :
    backend + (s.seconds ? ` from ${s.seconds} seconds` : s.frames ? ` from ${s.frames} frames` : '') + (s.seconds || s.frames ? ', or at any size above one runnable task per core' : '')) }));
}
module.exports = { short, describe };
