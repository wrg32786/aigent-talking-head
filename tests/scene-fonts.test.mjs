// A scene draws in our own fonts where its HTML names one (kit/scene-fonts.cjs): in Loop 4 the owner's Loop 3 frames wrapped differently on a computer without
// Inter Tight installed, and the text check named other words. The face now comes from kit/fonts, so a scene is the same on every computer.
// Run: node tests/scene-fonts.test.mjs   (part of npm run check)
import assert from 'assert';
import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), SF = require('../kit/scene-fonts.cjs'), SC = require('../kit/scenes.cjs');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
const fam = css => (css.match(/font-family:"([^"]+)"/g) || []).map(x => x.slice(13, -1)).sort();

t('a family of ours that a scene names is written into its page, from its own file', () => {
  assert.deepStrictEqual(fam(SF.css("font-family:'Inter Tight',Inter,Arial,sans-serif")), ['Inter Tight']);
  assert.ok(/src:url\(data:font\/ttf;base64,[A-Za-z0-9+/]{1000,}/.test(SF.css('font-family:Anton')), 'a data URL: a scene page loads nothing else');
});
t('the shorthand, a list, quotes and !important all count', () => {
  assert.deepStrictEqual(fam(SF.css('b{font:900 40px Anton}')), ['Anton']);
  assert.deepStrictEqual(fam(SF.css('b{font-family:Oswald,Anton,Impact,sans-serif!important}')), ['Anton', 'Oswald']);
  assert.deepStrictEqual(fam(SF.css('i{font:italic 700 150px "Georgia",serif}')), []);
});
t('a name we do not ship, or one that only sits in the text, adds nothing', () => {
  assert.strictEqual(SF.css('font-family:Arial,Helvetica'), '');
  assert.strictEqual(SF.css('<b>Anton and Inter Tight</b>'), '');
  assert.strictEqual(SF.css(''), '');
});
t('every scene page carries them, and keeps the rest of the page as it was', () => {
  const p = SC.page({ html: '<b>{{text}}</b>', css: "b{font:700 40px 'Inter Tight',Arial}" }, 'hi');
  assert.ok(p.includes('@font-face{font-family:"Inter Tight"') && p.includes('<b>hi</b>') && p.indexOf('@font-face') < p.indexOf('b{font:700'), 'the face first, then the scene');
  assert.ok(!SC.page({ html: '<b>x</b>', css: 'b{color:red}' }).includes('@font-face'), 'a scene that names none has no extra bytes');
});
t('it is a small module, and scenes.cjs only calls it', () => {
  assert.ok(readFileSync(join(ROOT, 'kit', 'scene-fonts.cjs'), 'utf8').split('\n').length <= 60);
  assert.strictEqual(readFileSync(join(ROOT, 'kit', 'scenes.cjs'), 'utf8').split('\n').filter(l => /\bSF\./.test(l)).length, 1);
  assert.ok(JSON.parse(readFileSync(join(ROOT, 'kit', 'modules.json'), 'utf8')).modules['kit/scene-fonts.cjs']);
});
console.log(`\n${n} scene font tests passed`);
