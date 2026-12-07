// The creator library stays small and stands alone: files under ~400 lines, kit/library imports only itself, the three big
// files know nothing about it, and the chat tool is registered once. Run: node tests/library-boundaries.test.mjs
import assert from 'assert';
import { readFileSync, readdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import * as T from '../kit/studio/library-tools.mjs';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const t = (name, fn) => { fn(); console.log('ok ' + name); };
const read = f => readFileSync(join(KIT, f), 'utf8');
const mine = [...readdirSync(join(KIT, 'library')).map(f => 'library/' + f), 'studio/library-tools.mjs', 'studio/eye-plan.mjs', 'studio/eye-check.mjs'];

t('each library file is at most 400 lines', () => {
  for (const f of mine) assert.ok(read(f).split('\n').length <= 400, f + ' is too long');
});

t('kit/library imports only its own files, and Studio uses its public door or cards', () => {
  for (const f of mine.filter(f => f.startsWith('library/'))) {
    for (const m of read(f).matchAll(/from\s+['"]([^'"]+)['"]/g)) assert.ok(/^\.\/[\w-]+\.mjs$|^(fs|path|url|os|node:\w+)$/.test(m[1]), `${f} imports ${m[1]}`);
  }
  const outside = readdirSync(join(KIT, 'studio')).filter(f => /\.mjs$/.test(f) && f !== 'library-tools.mjs').filter(f => /library\/(store|score|derive|schema|eye(?:-card|-compare|-schema)?\.mjs)/.test(read('studio/' + f)));
  assert.deepStrictEqual(outside, [], 'only index.mjs and card.mjs are the way in');
});

// smoke.mjs is not in this list: it names every MCP tool, find_reference_recipes included.
t('server.mjs, reel.cjs and core.mjs do not mention the library', () => {
  for (const f of ['studio/server.mjs', 'reel.cjs', 'studio/core.mjs']) {
    const text = read(f);
    assert.ok(!/find_reference_recipes|kit\/library|\.\/library\//.test(text), f);
  }
});

t('the chat tool is registered in kit/mcp.mjs once, and is described without an em dash', () => {
  const mcp = read('mcp.mjs');
  assert.strictEqual((mcp.match(/\.\.\.RefLib\.tools\(\)/g) || []).length, 1);
  assert.ok(/import \* as RefLib from '\.\/studio\/library-tools\.mjs'/.test(mcp));
  const [tool, ...more] = T.tools();
  assert.deepStrictEqual(more.map(t => t.name), ['studio_eye_check']);
  assert.strictEqual(tool.name, 'find_reference_recipes');
  assert.ok(typeof tool.direct === 'function' && tool.inputSchema.type === 'object');
  assert.ok(!(tool.description + JSON.stringify(tool.inputSchema)).includes('\u2014'));
});

t('the tool answers with cards, one recipe by id, the list, and refuses an empty ask', () => {
  const [tool] = T.tools();
  const r = tool.direct({ topics: 'gear review', n: 2 });
  assert.strictEqual(r.results.length, 2);
  for (const c of r.results) assert.ok(c.summary && c.skill && c.howToRead && c.id);
  assert.ok(JSON.stringify(r).length < 30000, 'two cards stay small');
  const one = tool.direct({ id: r.results[0].id });
  assert.ok(one.summary && JSON.stringify(one).length < 60000);
  assert.strictEqual(tool.direct({ list: true }).recipes.length, 28);
  assert.throws(() => tool.direct({}), /describe the video/);
  assert.throws(() => tool.direct({ id: 'x/y' }), /no recipe/);
});
