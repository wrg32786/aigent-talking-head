import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const E = createRequire(import.meta.url)('../kit/motion/engine.cjs');
const W = [[0, .4, 'Four.'], [1, 1.5, 'ChatGPT'], [2, 2.4, 'chat'], [3, 3.6, 'expensive'], [4, 4.3, '7,']];
test('exact word wins over a prefix', () => assert.equal(E.cue('word:chat', W), 2));
test('prefix when the exact word is missing', () => { assert.equal(E.cue('word:exp', W), 3); assert.equal(E.cue('word:chatg', W), 1); });
test('numbers either way', () => { assert.equal(E.cue('word:4', W), 0); assert.equal(E.cue('word:seven-0.1', W), 3.9); });
test('short cues never prefix-match', () => assert.throws(() => E.cue('word:ex', W)));
