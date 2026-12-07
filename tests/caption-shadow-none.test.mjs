// captionShadow "none" is honoured on every word, not only the one-word style (fleet 2: Will asked twice for no shadow or glow,
// and the kinetic lockups and titles kept theirs). The rule is one place, kit/text-ink.cjs how(): a colour card is flat, a
// moment the legibility pass boosted keeps a shadow, a title's own shadow (or a shade the person pinned to a word) wins, then
// the reel's captionShadow. Counted on drawn stills: dark pixels round light letters are the shadow.
// Run: node tests/caption-shadow-none.test.mjs   (the drawn part needs Chrome; it says so and skips without it)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), TI = createRequire(import.meta.url)('../kit/text-ink.cjs');
const d = mkdtempSync(join(tmpdir(), 'shadow-none-'));
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
try {
  await t('the rule: flat card, then a boost, then the title\'s own, then the reel\'s captionShadow', () => {
    assert.strictEqual(TI.how({ look: 'none' }), 'none');
    assert.strictEqual(TI.how({ look: 'soft' }), 'soft', 'soft is the default, with the darker one for a small light word');
    assert.strictEqual(TI.how({}), 'none');
    assert.strictEqual(TI.how({ look: 'none', boost: true }), 'minimal', 'a moment under 3:1 keeps a shadow');
    assert.strictEqual(TI.how({ look: 'none', own: 'strong' }), 'strong', 'a title\'s own shadow wins');
    assert.strictEqual(TI.how({ look: 'soft', own: 'none' }), 'none');
    assert.strictEqual(TI.how({ flat: true, boost: true, own: 'strong' }), 'none', 'flat ink on a colour card');
  });
  const { findChrome } = await import('../kit/chrome.mjs'); let chrome = null; try { chrome = findChrome(); } catch { /* no Chrome here */ }
  await t('as drawn: no shadow round kinetic captions or titles with captionShadow none; a boosted moment and a title\'s own shadow keep one', () => {
    if (!chrome) { console.log('skip: no Chrome for the drawn words'); return 'skip'; }
    const cap = (start, end, text, hero) => ({ start, end, mode: 0, text, hero, words: text.split(' ').map((w, i, a) => [+(start + i * (end - start) / a.length).toFixed(3), +(start + (i + 1) * (end - start) / a.length).toFixed(3), w]) });
    const title = (start, text, o = {}) => ({ start, end: start + 2, mode: 7, phrase: true, snap: false, text, key: text.split(' ').pop(), build: 'word', ...o });
    const flips = [cap(0, 2, 'record your first take today', 'first'), title(2.5, 'one big WIN'), title(5, 'still my SHADOW', { shadow: 'strong' }), cap(7.5, 9.5, 'the boost keeps this readable', 'readable')];
    const AT = [1.9, 4.3, 6.8, 9.4];
    const dark = png => { const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', png, '-vf', 'format=rgba', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 27 }); let k = 0; for (let i = 0; i < raw.length; i += 4) if (raw[i + 3] > 20 && raw[i] + raw[i + 1] + raw[i + 2] < 150) k++; return k; };
    const draw = (name, extra) => { const b = join(d, name); mkdirSync(b);
      writeFileSync(join(b, 'cut.json'), '{"segs":[]}');
      writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', fonts: 'theme', titleEntrance: 'none', titleFlicker: false, boost: [[7.5, 9.5]], lockup: { heroColor: '#ffffff', partnerColor: '#ffffff' }, flips, ...extra }) + ';\n');
      execFileSync(process.execPath, [join(KIT, 'render.mjs'), '10', AT.join(',')], { cwd: b, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', FONTS: 'theme', TEXTCHECK: '0', FACECHECK: '0' } });
      return AT.map(a => dark(join(b, 'stills', `t${a.toFixed(2)}.png`))); };
    const soft = draw('soft', { captionShadow: 'soft' }), none = draw('none', { captionShadow: 'none' });
    assert.ok(soft[0] > 400 && soft[1] > 400, `an explicit soft shadow draws dark pixels (dark pixels ${soft})`);
    assert.ok(none[0] < 40, `a kinetic caption with captionShadow none has no shadow (${none[0]} dark pixels)`);
    assert.ok(none[1] < 40, `a title with captionShadow none has no shadow (${none[1]} dark pixels)`);
    assert.ok(none[2] > 400, `a title's own shadow still wins (${none[2]} dark pixels)`);
    assert.ok(none[3] > 400, `a boosted moment keeps its shadow (${none[3]} dark pixels)`);
  });
  console.log(`\n${n} caption shadow tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
