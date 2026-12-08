// Exercise the calibration contract independently of the parallel scorecard implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import calibration from '../kit/book-gates/calibration.cjs';

const { record, adjuster, gaps } = calibration;
const jobs = fileURLToPath(new URL('../jobs/', import.meta.url));
function directory(t) {
  mkdirSync(jobs, { recursive: true });
  const dir = mkdtempSync(join(jobs, 'calibration-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const book = { id: 'edit-better', version: 'book-v1', threshold: 7.2 };
const rule = { rule: 'pace' };
function card(stage, score, rawScore = score, version = book.version) {
  return { stage, books: { [book.id]: { book: book.id, version, stage, score,
    threshold: book.threshold, pass: score >= book.threshold, hardFails: [],
    rules: [{ ...rule, score, rawScore, kind: 'measured', weight: 1, must: false }] } },
    overall: score, pass: score >= book.threshold };
}
function observe(dir, job, predicted, actual, rawScore = predicted, version = book.version) {
  return record(dir, { job, pre: card('pre', predicted, rawScore, version), post: card('post', actual, actual, version) });
}

test('a render corrects the next preflight in the observed direction; the post score stays measured', t => {
  const dir = directory(t);
  assert.deepEqual(gaps(dir), {});
  observe(dir, 'first', 8.5, 7.5);
  const adjust = adjuster(dir);
  assert.equal(adjust(book, rule, 8.5, 'pre'), 7.5);
  assert.equal(adjust(book, rule, 8.5, 'post'), 8.5);
  assert.equal(adjust.threshold(book, book.threshold), 8.2);
  observe(dir, 'second', 7.5, 7.5, 8.5);
  assert.equal(adjuster(dir)(book, rule, 8.5, 'pre'), 7.5, 'the successful correction persists');
  assert.deepEqual(gaps(dir)[book.id], { n: 2, mean: -0.5, rules: { pace: { n: 2, mean: -0.5 } } });
  assert.equal(adjuster(dir)(book, { rule: 'a-different-rule' }, 8, 'pre'), 8);
});

test('large gaps are bounded, respect the floor and cannot rescue a failed must rule', t => {
  const dir = directory(t);
  observe(dir, 'positive', 0, 10);
  const adjust = adjuster(dir);
  assert.equal(adjust(book, rule, 5, 'pre'), 6.5);
  assert.equal(adjust(book, rule, 9.5, 'pre'), 10);
  assert.equal(adjust(book, { ...rule, must: true }, 0, 'pre'), 0);
  assert.equal(adjust(book, { ...rule, must: true }, 8, 'pre'), 9.5, 'a passing must rule can learn in both directions');
  assert.equal(adjust.threshold(book, book.threshold), book.threshold);
  assert.equal(adjust({ ...book, version: 'revised' }, rule, 5, 'pre'), 5);
  observe(dir, 'positive', 10, 0, 10, 'revised');
  const revised = { ...book, version: 'revised' };
  assert.equal(adjuster(dir)(revised, rule, 5, 'pre'), 3.5);
  assert.equal(adjuster(dir)(revised, rule, 0.5, 'pre'), 0);
  assert.equal(adjuster(dir).threshold(revised, 9.9), 10);
  assert.equal(gaps(dir)[book.id].n, 1, 'new book hash starts a separate history');
});

test('reopening a render teaches it once; a corrupt or interrupted line survives the next append', t => {
  const dir = directory(t), file = join(dir, 'calibration.jsonl');
  const first = observe(dir, 'one', 8, 7);
  const before = readFileSync(file, 'utf8');
  assert.deepEqual(observe(dir, 'one', 8, 7), first);
  assert.equal(readFileSync(file, 'utf8'), before);
  appendFileSync(file, 'not json\n{"schema":1,"job":"junk","books":{"x":null}}\n{"partial":');
  record(dir, { job: 'one', render: 'reel-v2', pre: card('pre', 9), post: card('post', 6) });
  assert.equal(gaps(dir)[book.id].mean, -2);
  assert.equal(gaps(dir)[book.id].n, 2);
  assert.equal(adjuster(dir)(book, rule, 5, 'pre'), adjuster(dir)(book, rule, 5, 'pre'));
  const bytes = readFileSync(file, 'utf8');
  assert.ok(bytes.startsWith(before));
  assert.throws(() => record(dir, { job: 'x', pre: card('pre', 9), post: card('post', 9, 9, 'changed') }), /comparable/);
  assert.equal(readFileSync(file, 'utf8'), bytes);
});

test('calibration keeps numeric evidence and cannot transmit a removal instruction into the next edit', t => {
  const dir = directory(t), pre = card('pre', 8), post = card('post', 7);
  post.books[book.id].rules[0].fix = 'Remove the overlay.';
  const original = JSON.stringify({ pre, post });
  const entry = record(dir, { job: 'editor', pre, post });
  assert.doesNotMatch(JSON.stringify(entry), /overlay|remove|fix/i);
  assert.equal(typeof adjuster(dir)(Object.freeze(book), Object.freeze(rule), 8, 'pre'), 'number');
  assert.equal(JSON.stringify({ pre, post }), original);
});
