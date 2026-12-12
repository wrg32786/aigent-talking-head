// What this public repository's history must not carry, checked on the commits a pull request adds: a Claude session
// line or link (it names a private workspace), private paths, board row ids, and the names in COMMIT_HYGIENE_NAMES (the
// AI seats that build the kit; CI fills it from a repository secret, so the names are in neither the code nor the log). Only the pull
// request's own commits are read; older history holds such lines and is not rewritten.
//   node kit/commit-hygiene.mjs <base>..<head>      (CI: origin/<base branch>..<head sha>)
// In:  a git revision range; COMMIT_HYGIENE_NAMES (comma-separated words, optional)
// Out: exit 0 when every message is clean; else each commit, the rule and the line, and exit 1
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RULES = [
  ['a Claude session line or link', /Claude-Session:|claude\.ai\/code\/session/i],
  ['a private path', /\b[A-Za-z]:[\\/](?:dev|Users)[\\/]|(?:^|[\s"'(=])\/[a-z]\/(?:dev|Users)\/|\/Users\/[^\s/]+|~[\\/]\.claude\b|\bvault[\\/](?:handoff|memory|research)\b/i],
  ['a board row id', /\b(?:row|board|card)\s+[0-9a-f]{8}\b/i],
];
const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const nameRule = (names = process.env.COMMIT_HYGIENE_NAMES || '') => {
  const words = String(names).split(',').map(w => w.trim()).filter(Boolean);
  return words.length ? ['a name kept out of the public history', new RegExp('\\b(?:' + words.map(esc).join('|') + ')(?:\\d+|_\\w*)?\\b', 'i')] : null;  // also Name2, Name_x
};

// [{ commit, subject, message }] -> [{ commit, subject, rule, line }], one per line a rule finds
export function findings(commits, names) {
  const rules = [...RULES, nameRule(names)].filter(Boolean), out = [];
  for (const c of commits) for (const line of c.message.split(/\r?\n/)) for (const [rule, re] of rules) if (re.test(line)) out.push({ commit: c.commit, subject: c.subject, rule, line: line.trim() });
  return out;
}

export function commitsIn(range, cwd = process.cwd()) {
  if (!/^(?!-)[\w./~^-]+\.\.(?!-)[\w./~^-]+$/.test(range)) throw new Error('range: <base>..<head>, such as origin/main..HEAD');  // never an option
  const text = execFileSync('git', ['log', '--format=%H%x1f%s%x1f%B%x1e', range, '--'], { cwd, encoding: 'utf8' });
  return text.split('\x1e').map(r => r.replace(/^\s+/, '')).filter(Boolean).map(r => { const [commit, subject, message] = r.split('\x1f'); return { commit: commit.slice(0, 12), subject, message }; });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const range = process.argv[2];
  if (!range) { console.error('usage: node kit/commit-hygiene.mjs <base>..<head>'); process.exit(2); }
  const commits = commitsIn(range), bad = findings(commits);
  if (!bad.length) { console.log(`commit messages clean (${commits.length} commit${commits.length === 1 ? '' : 's'} in ${range})`); process.exit(0); }
  for (const f of bad) console.log(`${f.commit} "${f.subject}": ${f.rule}: ${f.line}`);
  console.log('Write these commit messages again without them (a merge carries them into the public history).');
  process.exit(1);
}
