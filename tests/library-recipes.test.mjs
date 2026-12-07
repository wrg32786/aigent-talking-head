// The creator library: every recipe in library/recipes passes the schema, the store loads them all, and the skills
// that go with them exist. Run: node tests/library-recipes.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { validate } from '../kit/library/schema.mjs';
import * as LIB from '../kit/library/index.mjs';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const t = (name, fn) => { fn(); console.log('ok ' + name); };
const files = readdirSync(join(ROOT, 'library/recipes')).flatMap(a => readdirSync(join(ROOT, 'library/recipes', a)).map(f => `${a}/${f}`));

t('there are 28 recipe files (27 reels and our own reference example) and each one passes the schema', () => {
  assert.strictEqual(files.length, 28);
  for (const f of files) {
    const r = JSON.parse(readFileSync(join(ROOT, 'library/recipes', f), 'utf8'));
    assert.deepStrictEqual(validate(r), [], f);
    assert.strictEqual(r.id + '.json', f, 'id matches the path: ' + f);
  }
});

t('the schema refuses a broken recipe', () => {
  const r = JSON.parse(readFileSync(join(ROOT, 'library/recipes', files[0]), 'utf8'));
  assert.ok(validate({ ...r, id: 'nope' }).length, 'bad id');
  assert.ok(validate({ ...r, summary: '' }).length, 'empty summary');
  assert.ok(validate({ ...r, summary: 'a \u2014 b' }).length, 'em dash');
  const { palette, ...rest } = r;
  assert.ok(validate(rest).length, 'missing palette');
});

t('the store loads every recipe and leaves none out', () => {
  LIB.reset();
  assert.strictEqual(LIB.list().length, 28);
  assert.deepStrictEqual(LIB.problems(), []);
  assert.strictEqual(LIB.get('kalylsfilms/DgX1p06g24W').id, 'kalylsfilms/DgX1p06g24W');
  assert.strictEqual(LIB.get('nobody/none'), null);
});

t('every creator has a style skill that ships, and the skills are free of em dashes', () => {
  const styles = LIB.styles();
  assert.strictEqual(styles.length, 7);
  assert.strictEqual(styles.reduce((n, s) => n + s.reels, 0), 28);
  for (const s of styles) assert.ok(existsSync(join(ROOT, 'skills', s.skill, 'SKILL.md')), s.skill);
  const names = readdirSync(join(ROOT, 'skills')).filter(d => /^(style|technique)-/.test(d));
  assert.strictEqual(names.length, 19);
  for (const n of names) {
    const text = readFileSync(join(ROOT, 'skills', n, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n'); // a Windows checkout (core.autocrlf) reads as CRLF
    assert.ok(text.startsWith('---\nname: ' + n + '\n'), n + ' frontmatter name matches the folder');
    assert.ok(/\ndescription: /.test(text) && /## When/.test(text) && /## Avoid/.test(text), n + ' has description, When and Avoid');
    assert.ok(!text.includes('\u2014'), n + ' has an em dash');
  }
});

t('the credit note ships and says no media is included', () => {
  const c = readFileSync(join(ROOT, 'library/CREDITS.md'), 'utf8');
  assert.ok(/No video/.test(c) && /study notes/.test(c));
  assert.ok(/library\/recipes/.test(readFileSync(join(ROOT, 'NOTICE'), 'utf8')));
  assert.ok(!files.some(f => !f.endsWith('.json')));
});
