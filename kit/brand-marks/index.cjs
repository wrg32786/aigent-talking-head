// Recognize spoken product names and their aliases.
// In: a transcript line or a product name.
// Out: spoken matches and their bundled mark or concept icon.
const path = require('path');
const files = require('./marks.json');
const aliases = { Claude: ['Claude Code'], Starlink: ['Starlink Mini'], ChatGPT: ['Chat GPT'], OpenAI: ['Open AI'], GitHub: ['Git Hub'] };
const names = new Map();
for (const [word, file] of Object.entries(files)) {
  const mark = { word, heard: aliases[word] || [], icon: path.join(__dirname, file), standIn: file.startsWith('kubai/') };
  for (const n of [word, ...mark.heard]) names.set(n.toLowerCase(), mark);
}
const pattern = [...names.keys()].sort((a, b) => b.length - a.length).map(n => n.replaceAll('.', '\\.')).join('|');
const mentioned = text => [...String(text).matchAll(new RegExp('\\b(' + pattern + ')\\b', 'gi'))].map(m => m[0]);
const lookup = name => names.get(String(name).toLowerCase());
module.exports = { lookup, mentioned };
