// Script craft ships with the kit and is wired into the agent docs.
// Run: node tests/script-craft.test.mjs   (npm run check runs it)
import assert from 'assert';
import { existsSync, readFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { SCRIPT_CRAFT_RULES, SCRIPT_FORMAT } from '../kit/studio/scripts.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const skill = join(ROOT, 'skills', 'script-craft', 'SKILL.md');
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };

t('the script-craft skill is in the kit', () => {
  assert.ok(existsSync(skill), 'skills/script-craft/SKILL.md is missing');
  const text = readFileSync(skill, 'utf8').replace(/\r\n/g, '\n'); // a Windows checkout (core.autocrlf) reads as CRLF
  assert.ok(/^---\nname: script-craft\n/m.test(text), 'frontmatter name');
  assert.ok(!text.includes('\u2014'), 'skill has an em dash');
  assert.ok(/word-for-word recreate/i.test(text), 'must skip a word-for-word recreate');
  assert.ok(/Never invent/i.test(text) || /never invent/i.test(text), 'must not invent numbers');
  assert.ok(/\[hook\]/.test(text) && /\[body\]/.test(text) && /\[cta\]/.test(text), 'keeps Studio script format');
  assert.ok(/humanizer/i.test(text), 'runs the humanizer after the craft pass');
  assert.ok(/load_teleprompter/.test(text), 'loads the teleprompter before Record');
});

t('Studio agent docs and the skill list point at script-craft', () => {
  const files = [
    'skills/aigent-studio/SKILL.md',
    'skills/aigent-studio/CHAT-FIRST.md',
    'skills/aigent-studio/chat-agent-prompt.md',
    'AGENTS.md',
    'README.md',
    'kit/mcp.mjs',
  ];
  for (const f of files) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    assert.ok(text.includes('script-craft'), f + ' should mention script-craft');
    assert.ok(!text.includes('\u2014'), f + ' has an em dash');
  }
  const userDocs = readFileSync(join(ROOT, 'docs/chat-first.md'), 'utf8');
  assert.ok(userDocs.includes('check my script'), 'user docs say check my script');
  assert.ok(!userDocs.includes('\u2014'), 'docs/chat-first.md has an em dash');
  const names = readdirSync(join(ROOT, 'skills')).filter(d => existsSync(join(ROOT, 'skills', d, 'SKILL.md')));
  assert.ok(names.includes('script-craft'), 'skills/ contains script-craft');
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  const m = readme.match(/That installs (\w+) skills:/);
  assert.ok(m, 'README lists how many skills install');
  const words = { one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12 };
  assert.strictEqual(words[m[1]] ?? Number(m[1]), names.length, 'README skill count should match the skills/ folders that have SKILL.md');
});

t('the short craft rules used by the local model chat are present', () => {
  assert.ok(SCRIPT_CRAFT_RULES.length >= 4);
  const blob = SCRIPT_CRAFT_RULES.join(' ');
  assert.ok(/first 1 to 2 seconds/.test(blob) && /Never invent/.test(blob) && /word-for-word recreate/.test(blob));
  assert.ok(/first 1 to 2 seconds/.test(SCRIPT_FORMAT));
  assert.ok(!blob.includes('\u2014') && !SCRIPT_FORMAT.includes('\u2014'));
  for (const f of ['kit/studio/llm.mjs', 'kit/studio/server.mjs']) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    assert.ok(src.includes('SCRIPT_CRAFT_RULES'), f + ' should use SCRIPT_CRAFT_RULES');
  }
});

console.log(n + ' tests ok');
