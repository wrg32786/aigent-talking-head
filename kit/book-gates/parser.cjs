// Compiles the rubric beside each book, including newly installed books.
// In: a video-ai-skills directory containing */SKILL.md
// Out: immutable book digests with full-source SHA-256 versions
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { ROOT } = require('../video-skills.cjs');
const cache = new Map();
const scopes = ['beat', 'seam', 'role', 'motion', 'hook', 'close', 'reel', 'insert'];
const measures = ['type-sense', 'edit-sense', 'craft-sense', 'cut-sense', 'script-sense', 'stick', 'pitch', 'eye', 'broll-hold'];

function compile(id, file) {
  const bytes = fs.readFileSync(file);
  const version = createHash('sha256').update(bytes).digest('hex');
  const previous = cache.get(file);
  if (previous?.version === version) return previous;
  const block = /^## Gate rules\s+```gates\n([^]*?)\n```/m.exec(bytes.toString().replace(/\r\n/g, '\n'));
  if (!block) throw new Error(id + ' needs a Gate rules section in SKILL.md');
  const seen = new Set();
  const rules = block[1].trim().split('\n').map(line => {
    const [rule, scope, check, requires, reason, choice, extra] = line.split(' | ');
    if (!/^[a-z][a-z0-9-]*$/.test(rule) || seen.has(rule) || !scopes.includes(scope) ||
        !measures.includes(check?.split(':')[0]) || !requires || !reason || extra !== undefined)
      throw new Error(id + ' has an invalid gate rule: ' + line);
    seen.add(rule);
    return Object.freeze({rule, scope, check, requires, reason,...(choice ? {choice} : {})});
  });
  const book = Object.freeze({id, version, rules: Object.freeze(rules)});
  cache.set(file, book);
  return book;
}
function load(root = ROOT) {
  const books = fs.readdirSync(root, {withFileTypes:true}).filter(d => d.isDirectory()).map(d => d.name).sort()
    .filter(id => fs.existsSync(path.join(root,id,'SKILL.md')))
    .map(id => compile(id,path.join(root,id,'SKILL.md')));
  if (!books.length) throw new Error('No book skills were found.');
  return books;
}
module.exports = {load};
