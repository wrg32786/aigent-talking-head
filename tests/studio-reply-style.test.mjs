// The Studio chat agent is told to lead with the result and not restate or recap.
// Run: node tests/studio-reply-style.test.mjs   (npm run check runs it)
import assert from 'assert';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const read = rel => readFileSync(join(ROOT, rel), 'utf8');
const noEmDash = (rel, text) => assert.ok(!text.includes('\u2014'), rel + ' has an em dash');

t('the chat-agent prompt tells the agent how to write replies', () => {
  const text = read('skills/aigent-studio/chat-agent-prompt.md');
  noEmDash('skills/aigent-studio/chat-agent-prompt.md', text);
  assert.ok(/Lead with the answer or the result/i.test(text), 'lead with the answer or the result');
  assert.ok(/Do not restate or summarise their question/i.test(text), 'do not restate the question');
  assert.ok(/Do not recap/i.test(text), 'do not recap');
  assert.ok(/Do not open with filler/i.test(text), 'do not open with filler');
  assert.ok(/Never cut a needed caveat, an error, or a failed render reason/.test(text), 'never cut a needed caveat or error');
  assert.ok(/transcript review, storyboard walkthrough, teardown summary, script and cues/.test(text), 'required long replies stay in full');
});

t('CHAT-FIRST.md has the reply style rules and before/after examples', () => {
  const text = read('skills/aigent-studio/CHAT-FIRST.md');
  noEmDash('skills/aigent-studio/CHAT-FIRST.md', text);
  assert.ok(/follow Reply style under Rules/.test(text), 'opening points at Reply style');
  assert.ok(/### Reply style/.test(text), 'Reply style heading');
  assert.ok(/Lead with the answer or the result/i.test(text), 'lead with the answer or the result');
  assert.ok(/Restate or summarise their question/.test(text), 'do not restate the question');
  assert.ok(/Recap what you just said/.test(text), 'do not recap');
  assert.ok(/why is my caption early/.test(text) && /The caption at 0:09 is about 0\.25 s early/.test(text), 'caption example');
  assert.ok(/Your reel is ready: reel-v2\.mp4/.test(text) && /Files panel/.test(text), 'render example');
  assert.ok(/the bill counter is off/.test(text) && /Want me to set it to that number/.test(text), 'bill counter example');
  assert.ok(/Never cut a needed caveat, an error, or a failed render reason/.test(text), 'never cut a needed caveat or error');
  assert.ok(/transcript review, storyboard walkthrough, teardown summary, script and cues/.test(text), 'required long replies stay in full');
  assert.ok(/### Other rules/.test(text), 'existing rules are not part of the examples');
});

t('the Studio skill points at the reply style', () => {
  const text = read('skills/aigent-studio/SKILL.md');
  noEmDash('skills/aigent-studio/SKILL.md', text);
  assert.ok(/lead with the result, do not restate the question or recap/.test(text), 'one-line pointer');
  assert.ok(/CHAT-FIRST\.md, Reply style/.test(text), 'points at CHAT-FIRST.md');
});

t('studio_reply reminds the agent on every turn', () => {
  const text = read('kit/mcp.mjs');
  noEmDash('kit/mcp.mjs', text);
  const start = text.indexOf("{ name: 'studio_reply', description:");
  assert.ok(start >= 0, 'studio_reply tool is defined');
  const descStart = text.indexOf("description: '", start) + "description: '".length;
  const descEnd = text.indexOf("',", descStart);
  const desc = text.slice(descStart, descEnd);
  assert.ok(/Lead with the result or the answer/.test(desc), 'lead with the result');
  assert.ok(/Do not restate the question, recap, or open with filler/.test(desc), 'do not restate, recap or open with filler');
  assert.ok(/ask one question if you are blocked/.test(desc), 'one question when blocked');
  assert.ok(/Keep the details they need to act/.test(desc), 'keep the details they need to act');
});

t('the fallback LLM prompt does not restate or recap', () => {
  const text = read('kit/studio/llm.mjs');
  noEmDash('kit/studio/llm.mjs', text);
  const start = text.indexOf('export function systemPrompt');
  assert.ok(start >= 0, 'systemPrompt is defined');
  const fn = text.slice(start, text.indexOf('export function parseReply', start));
  assert.ok(/one or two plain sentences to the user, no em dashes/.test(fn), 'still caps reply length');
  assert.ok(/lead with the result, do not restate the question or recap/.test(fn), 'no restate or recap');
  assert.ok(/never leave out an error or needed warning/.test(fn), 'never leave out an error or warning');
});

console.log(n + ' tests ok');
