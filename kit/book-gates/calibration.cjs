// Learns the difference between predicted book scores and scores on the rendered reel.
// In: Studio's state directory and paired scorecards, with the compiled book versions.
// Out: append-only calibration.jsonl, observed book/rule gaps and bounded pre-score adjustments.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { clamp10, DEFAULTS } = require('./contracts.cjs');

const CAP = 1.5;
const fileOf = dir => path.join(dir, 'calibration.jsonl');
const score = value => Number.isFinite(value) && value >= 0 && value <= 10;
const validPair = p => p && score(p.pre) && score(p.post);
const gap = p => p.post - p.pre;
const key = (...parts) => JSON.stringify(parts);
const round = n => +n.toFixed(4);
const idOf = row => key(row.job, row.render, row.revision, Object.keys(row.books).sort().map(id => [id, row.books[id].version]));

function history(dir) {
  let bytes;
  try { bytes = fs.readFileSync(fileOf(dir), 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return { entries: [], partial: false }; throw e; }
  const unique = new Map();
  for (const line of bytes.split('\n')) {
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    // Repeated or concurrently submitted reviews teach a render only once.
    if (row?.schema !== 1 || typeof row.job !== 'string' || !row.books || Array.isArray(row.books)) continue;
    if (!Object.values(row.books).every(b => validPair(b) && typeof b.version === 'string' && b.rules &&
        Object.values(b.rules).every(validPair))) continue;
    const id = idOf(row);
    if (!unique.has(id)) unique.set(id, row);
  }
  return { entries: [...unique.values()], partial: !!bytes && !bytes.endsWith('\n') };
}

function record(dir, { job, pre, post, render = null, revision = null }) {
  if (!job || pre?.stage !== 'pre' || post?.stage !== 'post') throw new Error('Calibration needs a job and paired pre/post scorecards.');
  const books = {};
  for (const [id, a] of Object.entries(pre.books)) {
    const b = post.books[id];
    if (!a.version || a.version !== b?.version || !score(a.score) || !score(b.score)) continue;
    const observed = new Map(b.rules.map(r => [r.rule, r]));
    const rules = {};
    for (const predicted of a.rules) {
      const actual = observed.get(predicted.rule);
      if (!score(predicted.score) || !score(actual?.score)) continue;
      rules[predicted.rule] = { pre: predicted.score, post: actual.score,
        ...(score(predicted.rawScore) ? { raw: predicted.rawScore } : {}), gap: round(actual.score - predicted.score) };
    }
    books[id] = { version: a.version, pre: a.score, post: b.score, gap: round(b.score - a.score), rules };
  }
  if (!Object.keys(books).length) throw new Error('No comparable book versions in these scorecards.');
  const { entries, partial } = history(dir);
  const entry = { schema: 1, job, render, revision, books };
  const id = idOf(entry);
  const prior = entries.find(row => idOf(row) === id);
  if (prior) return prior;
  fs.mkdirSync(dir, { recursive: true });
  // One O_APPEND write per observation. Quarantine an interrupted final line.
  fs.appendFileSync(fileOf(dir), (partial ? '\n' : '') + JSON.stringify(entry) + '\n');
  return entry;
}

function stats(entries) {
  const versions = new Map(), latest = new Map();
  for (const row of entries) for (const [id, b] of Object.entries(row.books)) {
    const k = key(id, b.version);
    const book = versions.get(k) || { sum: 0, n: 0, rules: new Map() };
    book.sum += gap(b);
    book.n++;
    for (const [rule, pair] of Object.entries(b.rules)) {
      const r = book.rules.get(rule) || { sum: 0, bias: 0, n: 0 };
      r.sum += gap(pair);
      // Learn from the uncorrected prediction. A successful correction has zero residual
      // but still needs the same bias on the next job.
      r.bias += pair.post - (score(pair.raw) ? pair.raw : pair.pre);
      r.n++;
      book.rules.set(rule, r);
    }
    versions.set(k, book);
    latest.set(id, book);
  }
  return { versions, latest };
}

function gaps(dir) {
  const { latest } = stats(history(dir).entries);
  const mean = s => ({ mean: round(s.sum / s.n), n: s.n });
  return Object.fromEntries([...latest].map(([id, b]) => [id, { ...mean(b),
    rules: Object.fromEntries([...b.rules].map(([name, r]) => [name, mean(r)])) }]));
}

function adjuster(dir) {
  const { versions } = stats(history(dir).entries);
  const forBook = b => versions.get(key(b.id, b.version));
  function adjust(book, rule, predicted, stage) {
    if (stage !== 'pre') return predicted;
    const r = forBook(book)?.rules.get(rule.rule);
    if (!r) return predicted;
    const bias = Math.max(-CAP, Math.min(CAP, r.bias / r.n));
    if (rule.must && predicted < (book.threshold ?? DEFAULTS.threshold) && bias > 0) return predicted;
    return round(clamp10(predicted + bias));
  }
  // A book whose predictions remain overoptimistic gets up to one point of extra
  // headroom at preflight. Its authored floor and the post-render bar stay absolute.
  adjust.threshold = (book, floor) => {
    const b = forBook(book);
    const margin = b ? Math.max(0, Math.min(1, -b.sum / b.n)) : 0;
    return Math.max(floor, round(Math.min(10, floor + margin)));
  };
  return adjust;
}
module.exports = { record, adjuster, gaps };
