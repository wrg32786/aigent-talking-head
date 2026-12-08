// Shared interfaces for the book scorecard (a), precedence/conflicts + B-roll hold (b) and calibration (c).
// Each piece lives in its own module; this file only fixes their shapes so the three can be built in parallel.
// In: nothing at load. Out: the shape docs below plus tiny helpers every module can use.
'use strict';
/**
 * Artifact: what a scorecard is measured from.
 * { stage: 'pre'|'post', job, plan, storyboard?: { frames:[path], eye?, findings? }, render?: { file, frames:[path], judge?, audio? }, refs?: [eyeStudy] }
 *
 * (a) kit/book-gates/score.cjs
 *   scoreBook(book, artifact, opts?) -> BookScore
 *     book = one entry of parser.load(): { id, version, rules:[...] }
 *     BookScore = { book, version, stage, score /0-10/, threshold, pass, hardFails:[ruleId], rules:[RuleScore] }
 *     RuleScore = { rule, weight, score /0-10/, kind:'measured'|'judged', evidence, cites, must:boolean }
 *   scoreCard(artifact, books?, opts?) -> Card = { stage, books:{[id]:BookScore}, overall, bar, pass, failing:[id] }
 *     pass = every book passes AND overall >= bar (no averaging away a failing book)
 *   opts.judge(rule, artifact) -> { score, evidence } for rules that cannot be measured (deterministic stub in tests)
 *   opts.adjust(book, rule, score, stage) -> score  (hook used by (c) to bias-correct pre-render predictions)
 * (a) kit/book-gates/self-review.mjs
 *   selfReview({ artifact, edit, score, revise, max=3 }) -> { pass, rounds:[{card, revised:[...] }], report }
 *
 * (b) kit/book-gates/precedence.cjs (+ PRECEDENCE.md, precedence.json, scope.cjs, broll-hold.cjs)
 *   scopeOf(rule) -> { beatTypes:[...], length:[minS, maxS] }
 *   activeRules(beat, rules, refs?) -> rules that apply to this beat after scoping + precedence + ref tie-break (deterministic)
 *   conflicts(rules) -> [{ a, b, target, scope, resolution }]   unresolved ones have resolution:null
 *   brollHold(shot, refs?) -> { min, payoffMin, need, ok }   rule ids 'broll-min-hold' and 'broll-payoff-hold'
 *
 * (c) kit/book-gates/calibration.cjs
 *   record(dir, { job, pre:Card, post:Card }) -> gap entry appended to <dir>/calibration.jsonl
 *   adjuster(dir) -> opts.adjust for scoreCard (bounded per-rule bias from history)
 *   gaps(dir) -> { [book]: { mean, n, rules:{[rule]:{mean,n}} } }
 */
const BEAT_TYPES = ['hook', 'talking-point', 'list', 'proof', 'name-drop', 'payoff', 'hero-broll', 'broll', 'seam', 'cta', 'reel'];
const clamp10 = x => Math.max(0, Math.min(10, Number.isFinite(+x) ? +x : 0));
module.exports = { BEAT_TYPES, clamp10, DEFAULTS: { threshold: 7, bar: 7.5, maxRevisions: 3 } };
