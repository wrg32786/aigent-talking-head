// The video AI skills: one folder for each book in video-ai-skills/ (in-the-blink-of-an-eye, edit-better, ...), each with a SKILL.md that says in its
// frontmatter what it is called and when to use it. Studio finds every folder there by itself, so a new book needs no code: studio_memory_index lists
// them (kit/studio/memory.mjs) and studio_memory_get with a name returns one (kit/studio/memory-tools.mjs). How to add a book: video-ai-skills/README.md.
// In:  the folder of the skills (video-ai-skills/ of this kit, or another one); a skill's name
// Out: list(root) [{ name, description, file, files }] sorted by folder, file and files (its other .md files) relative to the kit; a folder with no
//      SKILL.md, or one with no name or description in its frontmatter, is left out. get(name, root) { name, description, file, files, skill } or null
'use strict';
const fs = require('fs'), path = require('path');
const TOP = path.dirname(__dirname), ROOT = path.join(TOP, 'video-ai-skills'); // TOP: the kit's own folder
const rel = f => path.relative(TOP, f).split(path.sep).join('/');
// the frontmatter of a SKILL.md: one "key: value" a line between the two --- lines, a value in quotes or not
function front(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(String(text).replace(/\r\n/g, '\n')), o = {};
  for (const l of m ? m[1].split('\n') : []) { const k = /^([a-z][\w-]*):\s*(.*)$/.exec(l); if (k) o[k[1]] = k[2].trim().replace(/^"([\s\S]*)"$/, '$1'); }
  return o;
}
function list(root = ROOT) {
  let dirs = []; try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort(); } catch { return []; }
  return dirs.flatMap(d => {
    const file = path.join(root, d, 'SKILL.md'); let f; try { f = front(fs.readFileSync(file, 'utf8')); } catch { return []; }
    if (!f.name || !f.description) return [];
    return [{ name: f.name, description: f.description, file: rel(file), files: fs.readdirSync(path.join(root, d)).filter(x => x !== 'SKILL.md' && /\.md$/.test(x)).sort().map(x => rel(path.join(root, d, x))) }];
  });
}
function get(name, root = ROOT) {
  const s = list(root).find(x => x.name === name);
  return s ? { ...s, skill: fs.readFileSync(path.join(TOP, s.file), 'utf8') } : null;
}

module.exports = { list, get, ROOT };
