// Regression tests for decisions made on the rendered frame.
// In: the check runner's test list.
// Out: test file names and descriptions.
module.exports = [
  ['vertical-cover.test.mjs', 'Cover vertical frames around the tracked key region'],
  ['portrait-insert.test.mjs', 'Track portrait insert boundaries, caption room and blurred cover'],
  ['phrase-reading.test.mjs', 'Check opening ink, pinned payoffs, spoken list bands and short caption handoffs'],
  ['hero-edit.test.mjs', 'Replay planned hero moves, holds and safe title ink'],

  ['shot-reading.test.mjs', 'List glance order and caption ownership, placement and contrast at cuts'],
  ['hero-dominance.test.mjs', 'Opening hero reflow, brush payoff and final CTA hierarchy'],
  ['caption-handoff.test.mjs', 'Caption and headline handoffs, readable words and encoded coverage'],
  ['authored-layout.test.mjs', 'Authored card positions, sizes and title type survive layout'],
  ['caption-band.test.mjs', 'Keep automatic caption shadows within the glyph edge'],
  ['opening-headline.test.mjs', 'Reserve opening headline cap height before fitting its lines'],
  ['turn-framing.test.mjs', 'speech turns survive final worker encoding and lists stay wide'],
  ['reading-hierarchy.test.mjs', 'Stable quiet captions, joined payoffs and CTA hierarchy'],
  ['list-noun.test.mjs', 'List nouns land beside the counting gesture and clear together'],
  ['speech-layout.test.mjs', 'payoff ink hierarchy and spoken lists on a shared low-texture edge'],
  ['spatial-list.test.mjs', 'Place spoken list items around the head and clear outgoing lettering'],
  ["insert-cloud-framing.test.mjs", "Check ranked insert choices and subject height in the encoded worker frames"],
  ["steady-word-cadence.test.mjs", "Fit stressed title changes to the selected reference rate"],
  ["plain-cut-export.test.mjs", "Carry plain reference cuts through the export and check seam ink"],
  ['live-groups.test.mjs', 'Check group lifetimes, face clearance and concurrency'],
  ['reference-luma.test.mjs', 'Compare full-frame luma and shadow tint with the selected look'],
  ['caption-subject.test.mjs', 'Keep captions in the lowest clear band'],
  ['phrase-height.test.mjs', 'Verify headline phrase height and entrance frames'],
  ['opening-frames.test.mjs', 'Measure the complete opening claim at its deadline'],
  ['insert-subject-size.test.mjs', 'Check sharp foreground size and caption space'],
];
