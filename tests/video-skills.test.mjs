// The video AI skills (video-ai-skills/, kit/video-skills.cjs): one folder for each book, each with a SKILL.md that names it and says when to use it.
// Studio finds every folder by itself, so a new book is a folder and nothing else: studio_memory_index lists it and studio_memory_get returns it.
// Every skill is one copy (nothing under skills/ repeats it), credits its book, has no em dash, and the collection's README lists it.
// Run: node tests/video-skills.test.mjs   (part of npm run check)
import assert from 'assert';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'video-skills-')); process.env.STUDIO_DIR = join(work, 'studio');
const VS = createRequire(import.meta.url)('../kit/video-skills.cjs'), read = f => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'); // a Windows checkout (core.autocrlf) reads as CRLF
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const BOOKS = [['in-the-blink-of-an-eye', 'In the Blink of an Eye', 'Walter Murch'], ['edit-better', 'Edit Better', 'Jeff Bartsch'], ['designing-with-type', 'Designing with Type', 'James Craig and Irene Korol Scala'], ['typography-principle', 'Typography Principle', 'Majid Nawaz'],
  ['visual-design', 'Visual Design', 'Jim Krause'], ['graphic-design-bible', 'The Graphic Design Bible', 'Theo Inglis'], ['cashvertising', 'Cashvertising', 'Drew Eric Whitman'], ['the-visual-story', 'The Visual Story', 'Bruce Block'], ['grammar-of-the-edit', 'Grammar of the Edit', 'Christopher J. Bowen'], ['made-to-stick', 'Made to Stick', 'Chip Heath and Dan Heath'], ['motion-design-toolkit', 'Motion Design Toolkit', 'Austin Shaw and John Colette']];
const DIR = join(ROOT, 'video-ai-skills'), folders = readdirSync(DIR, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();

try {
  await t('every folder of video-ai-skills/ is found, named as its folder, with a description that says when to use it', () => {
    const l = VS.list(); assert.deepStrictEqual(l.map(s => s.name), folders, 'one skill for each folder, in folder order');
    assert.ok(folders.includes('in-the-blink-of-an-eye'));
    for (const s of l) {
      const text = read(s.file); assert.strictEqual(s.file, `video-ai-skills/${s.name}/SKILL.md`);
      assert.ok(/^---\nname: [a-z0-9-]+\ndescription: "[^"\n]+"\n---\n/.test(text), `${s.file}: the frontmatter is a name and a description in quotes`);
      assert.ok(/\bUse when\b/.test(s.description) && s.description.length > 80, `${s.name}: the description says what it covers and when to use it`);
      for (const f of [s.file, ...s.files]) { assert.ok(!read(f).includes('\u2014'), `${f} has an em dash`); for (const m of read(f).matchAll(/\]\((?!https?:)([^)#]+)/g)) assert.ok(existsSync(join(ROOT, dirname(f), m[1])), `${f} links to ${m[1]}, which is not there`); }
    }
  });

  await t('a new folder with a SKILL.md is found with no code change; a folder without one, or without a name, is not', () => {
    const root = join(work, 'skills'), add = (d, files) => { mkdirSync(join(root, d), { recursive: true }); for (const [f, x] of Object.entries(files)) writeFileSync(join(root, d, f), x); };
    add('a-new-book', { 'SKILL.md': '---\nname: a-new-book\ndescription: "Type on a reel, from ideas in a new book. Use when you set titles."\n---\n\n# A new book\n', 'more.md': '# More\n' });
    add('notes-only', { 'notes.md': '# no skill here\n' }); add('no-front', { 'SKILL.md': '# A skill with no frontmatter\n' });
    const l = VS.list(root); assert.deepStrictEqual(l.map(s => [s.name, s.description, s.files.map(f => f.split('/').pop())]), [['a-new-book', 'Type on a reel, from ideas in a new book. Use when you set titles.', ['more.md']]]);
    assert.ok(VS.get('a-new-book', root).skill.includes('# A new book')); assert.strictEqual(VS.get('nothing', root), null); assert.deepStrictEqual(VS.list(join(work, 'none')), [], 'no folder, no skills');
  });

  await t('Studio\'s agent gets them: studio_memory_index lists each one with its files, and studio_memory_get returns its SKILL.md', async () => {
    const MEM = await import('../kit/studio/memory.mjs'), MT = await import('../kit/studio/memory-tools.mjs'), text = MEM.index().text;
    for (const s of VS.list()) assert.ok(text.includes(`- ${s.name} (video AI skill, Read ${s.file}`) && text.includes(s.description), `${s.name} is in the memory index`);
    const get = MT.tools({ seen: () => {} }).find(x => x.name === 'studio_memory_get').direct, s = VS.list()[0], r = get({ name: s.name });
    assert.ok(r.skill.replace(/\r\n/g, '\n') === read(s.file) && r.file === s.file && Array.isArray(r.files), JSON.stringify(Object.keys(r)));
    assert.ok(/editing skills from books \(video-ai-skills\//.test(read('skills/aigent-studio/chat-agent-prompt.md')), 'the chat prompt sends the agent to them');
  });

  await t('one copy of each skill, and the README credits each book and says how to add one', () => {
    const readme = read('video-ai-skills/README.md');
    for (const s of VS.list()) {
      assert.ok(readme.includes(`[${s.name}](${s.name}/SKILL.md)`), `the README lists ${s.name}`);
      const dup = readdirSync(join(ROOT, 'skills')).filter(d => existsSync(join(ROOT, 'skills', d, 'SKILL.md')) && new RegExp(`^name: ${s.name}$`, 'm').test(read(`skills/${d}/SKILL.md`)));
      assert.deepStrictEqual(dup, [], `${s.name} is also under skills/`);
    }
    // every book shipped so far is found by the loader and credited in its README row with its author (a new book needs no line here)
    for (const [name, book, author] of BOOKS) { assert.ok(VS.list().some(s => s.name === name), `the loader finds ${name}`); const row = readme.split('\n').find(l => l.startsWith(`| [${name}](`)) || ''; assert.ok(row.includes(`| ${book}`) && row.includes(`| ${author} |`), `the README credits ${book} by ${author}`); }
    assert.ok(/Walter Murch/.test(readme) && /## How Studio's agent loads them/.test(readme) && /## Using them in another agent/.test(readme) && /\.claude\/skills/.test(readme) && /## Adding a new book/.test(readme) && /kebab-case/.test(readme) && !readme.includes('\u2014'));
    assert.ok(JSON.parse(read('kit/modules.json')).modules['kit/video-skills.cjs'], 'the loader is a module of the kit');
  });
  console.log(`\nvideo AI skills: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
