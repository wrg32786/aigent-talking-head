// The teardown starts rea-video in a way Windows lets run (report 7 #10, Will's local patch): Smart App Control blocks the unsigned rea-video.exe
// launcher (spawn UNKNOWN), so on Windows the kit's own Python starts the same module (python -m rea_video). Elsewhere the rea-video command runs,
// and one that is refused falls back to the module. kit/rea-launch.cjs, used by kit/teardown.mjs. No rea-video needed.
// Run: node tests/rea-launch.test.mjs
import assert from 'assert';
import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), RL = require('../kit/rea-launch.cjs');
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok ' + name); };
ok('on Windows the kit\'s Python starts the module; elsewhere the rea-video command', () => {
  assert.deepStrictEqual(RL.launcher('win32', 'C:/kit/.venv/Scripts/rea-video.exe', 'C:/kit/.venv/Scripts/python.exe', ['in.mp4', '--out', 'x']), ['C:/kit/.venv/Scripts/python.exe', ['-m', 'rea_video', 'in.mp4', '--out', 'x']]);
  assert.deepStrictEqual(RL.launcher('linux', '/kit/.venv/bin/rea-video', '/kit/.venv/bin/python', ['in.mp4']), ['/kit/.venv/bin/rea-video', ['in.mp4']]);
  assert.deepStrictEqual(RL.launcher('darwin', '/x/rea-video', null, ['a']), ['/x/rea-video', ['a']]);
});
ok('a launcher that is refused falls back to the module; a run that fails does not', () => {
  for (const code of ['UNKNOWN', 'EACCES']) assert.deepStrictEqual(RL.fallback(Object.assign(new Error('spawn ' + code), { code }), '/py', ['a']), ['/py', ['-m', 'rea_video', 'a']]);
  assert.strictEqual(RL.fallback(new Error('rea-video exited with 1'), '/py', ['a']), null); assert.strictEqual(RL.fallback(Object.assign(new Error('x'), { code: 'UNKNOWN' }), null, ['a']), null);
});
ok('the teardown uses it', () => { const src = readFileSync(join(KIT, 'teardown.mjs'), 'utf8'); assert.ok(/RL\.launcher\(process\.platform, cmd, PY, args\)/.test(src) && /RL\.fallback\(/.test(src)); });
console.log(`\n${n} rea-video launch tests passed`);
