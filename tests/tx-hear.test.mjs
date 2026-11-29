// A transcript must not drop speech (v1.32.0 retest, scenario A: a 49 s take came back with its first 35 s missing and
// every word bunched at the end, so captions said different words from the voice). kit/studio/tx_chunks.py hear()
// checks the words against the speech VAD found and listens once more without VAD when they cover much less; the
// reference teardown (kit/teardown.py) listens the same way. The decision is tested with a stand-in model.
// Run: node tests/tx-hear.test.mjs   (needs Python, no Whisper)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PY = process.env.PYTHON || [join(ROOT, '.venv', 'Scripts', 'python.exe'), join(ROOT, '.venv', 'bin', 'python')].find(f => existsSync(f)) || (process.platform === 'win32' ? 'py' : 'python3');
try { execFileSync(PY, ['--version'], { stdio: 'ignore' }); } catch { console.log('skip the transcript coverage test (needs Python)'); process.exit(0); }

const code = `
import sys, json
sys.path.insert(0, sys.argv[1])
from tx_chunks import thin, hear
class W:
    def __init__(s, a, b, w): s.start, s.end, s.word = a, b, w
class G:
    def __init__(s, ws): s.words = [W(*w) for w in ws]
class Info:
    def __init__(s, d): s.duration_after_vad = d
class M:
    def __init__(s, vad, plain, speech): s.vad, s.plain, s.speech, s.calls = vad, plain, speech, []
    def transcribe(s, path, vad_filter=False, **kw):
        s.calls.append(vad_filter)
        return [G(g) for g in (s.vad if vad_filter else s.plain)], Info(s.speech)
full = [[(7.4, 7.9, 'Every'), (7.9, 8.3, 'effect')], [(36.0, 36.4, 'fan,'), (44.6, 45.0, 'below.')]]
bunched = [[(35.6, 36.5, 'Every,'), (44.7, 45.0, 'below.')]]
out = {}
out['thin'] = [thin([[35.6, 36.5, 'a'], [44.7, 45.0, 'b']], 33.2), thin([[7.4, 7.9, 'a'], [44.8, 45.0, 'b']], 33.2), thin([], 33.2), thin([], 0.8), thin([[1.0, 1.3, 'Hi']], 2.0)]
# the limit, on purpose: only a gross loss (words under half the speech) is heard again; a smaller hole passes
out['limit'] = [thin([[15.0, 15.4, 'a'], [48.6, 49.0, 'b']], 40.0), thin([[30.0, 30.4, 'a'], [48.6, 49.0, 'b']], 40.0)]
m = M(full, full, 33.2); r = hear(m, 'x.wav', prob=True); out['prob'] = r[0][0]
out['clip'] = 'from tx_chunks import hear' in open(sys.argv[1] + '/../clip.py', encoding='utf-8').read() and 'vad_filter' not in open(sys.argv[1] + '/../clip.py', encoding='utf-8').read()
m = M(bunched, full, 33.2); r = hear(m, 'x.wav'); out['retry'] = {'calls': m.calls, 'words': [w[2] for g in r for w in g], 'first': r[0][0][0]}
m = M(full, full, 33.2); r = hear(m, 'x.wav', 120.0); out['ok'] = {'calls': m.calls, 'first': r[0][0][0]}
m = M(full, bunched, 90.0); r = hear(m, 'x.wav'); out['keepFuller'] = {'calls': m.calls, 'n': sum(len(g) for g in r)}
print(json.dumps(out))
`;
const out = JSON.parse(execFileSync(PY, ['-c', code, join(ROOT, 'kit', 'studio')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
t('words bunched at the end of the speech read as thin; full, silent and short ones do not', () => assert.deepEqual(out.thin, [true, false, true, false, false]));
t('a thin first listen is heard again without VAD, and speech from the start comes back', () => { assert.deepEqual(out.retry.calls, [true, false]); assert.equal(out.retry.first, 7.4); assert.deepEqual(out.retry.words, ['Every', 'effect', 'fan,', 'below.']); });
t('a good first listen is not repeated, and chunk times are offset', () => { assert.deepEqual(out.ok.calls, [true]); assert.equal(out.ok.first, 127.4); });
t('the second listen is kept only when it hears more', () => { assert.deepEqual(out.keepFuller.calls, [true, false]); assert.equal(out.keepFuller.n, 4); });
t('the limit is half the speech: a first 15 s lost of 49 s passes, a first 30 s does not', () => assert.deepEqual(out.limit, [false, true]));
t('clip.py listens through the same check, with how sure each word is', () => { assert.deepEqual(out.prob, [7.4, 7.9, 'Every', 0.9]); assert.strictEqual(out.clip, true); });
t('the reference teardown listens the same way', () => assert.match(readFileSync(join(ROOT, 'kit', 'teardown.py'), 'utf8'), /from tx_chunks import hear/));
console.log(`\n${n} transcript coverage tests passed`);
