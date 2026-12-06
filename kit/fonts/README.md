# Font pairings

| Pairing | Hero face | Partner face | Lockup | Stands in for |
|---|---|---|---|---|
| `theme` | the theme's display font, caps | the theme's caption font, small tracked caps | `stack`: partner line above/below, justified to the hero | (default) |
| `modern` | Archivo Black caps, white | Allura script, accent | `overlap`: a short script tail tucks under the hero's right corner, rotated -7° | a modern bold sans + Constane |
| `druk` | Unbounded 900 caps (wide), accent | Hanken Grotesk 600, small caps tracked out to the hero's width | `stack` | Druk Wide + Helvetica |
| `elegant` | Marcellus caps, white | Pinyon Script, accent | `overlap`: script centred across the hero's baseline | Optitimes + Sloop |
| `editorial` | Instrument Serif Italic, accent | Libre Caslon Text 500 roman | `inline` on one baseline when it fits, else stacked | Vanguard + Athelas |
| `literata` | Archivo Black caps, white | Literata 500, accent | `stack` | the real pair: Archivo Black + Literata |
| `bricolage` | Bricolage Grotesque 800, white | Gloock, accent | `stack` | the real pair: Bricolage Grotesque + Gloock |
| `pirata` | Pirata One (blackletter), accent | Nunito Sans 700, white | `stack` | the real pair: Pirata One + Nunito Sans |
| `michroma` | Michroma caps (wide), white | Cardo Italic, accent | `stack` | the real pair: Michroma + Cardo |
| `redhat` | Red Hat Display 900 caps, accent | Red Hat Mono 500, small caps tracked out | `stack` | the real pair: Red Hat Display + Red Hat Mono |
| `jakarta` | Plus Jakarta Sans 800 caps, white | Ribeye, accent | `overlap`: a script tail under the hero's right corner | the real pair: Plus Jakarta Sans + Ribeye |
| `grotesk-times` | Hanken Grotesk 800, white | Crimson Pro 500, accent | `inline` when it fits, else stacked | ID Grotesk + Times |
| `avantgarde` | League Spartan 800 caps, white | Caprasimo, accent | `stack` | Avant Garde + Cooper |
| `recoleta` | Fraunces 700, accent | Hanken Grotesk 600, small caps tracked out | `stack` | Recoleta + Berthold |
| `haas` | Inter Tight 800, white | Inter Tight 400, white | `stack` | Neue Haas Grotesk Display + Helvetica Neue |
| `wabbit` | Archivo Black caps, white | Chewy, accent | `overlap`: a brush tail under the hero's right corner | Archivo Black + Wascally Wabbit |
| `instrument` | Instrument Serif Italic, white | Inter Tight 600, white | `stack` | the real pair; the `--look oneword` default |
| `playfair` | Playfair Display 700, white | Inter Tight 500, white, with one word in Playfair Display Italic | `stack`, `accent: script` | the real pair; the `magazine` preset's pairing: a serif numeral, an italic serif word and sans in one phrase |
| `anton` | Anton caps (condensed), white | Inter Tight 600, white | `stack` | the real pair: Anton + Inter Tight; the condensed pairing a reference with tall narrow type is matched to |
| `dmserif` | DM Serif Display, white | Manrope 600, white, with one word in DM Serif Display Italic | `stack`, `accent: script` | the real pair: a high-contrast serif with a rounded sans |

## Title fonts: pairs, and why they work

`faces.json` is the library for titles: single faces and the pairs they make. A video has one pair, two fonts and one accent: the key words (`hero`), the word laid over them or set in script (`accent`), the line under that word (`sub`) and the words you read (`small`). `--font-roles hero=anton,accent=permanent-marker` sets them.

- **Faces** have their roles, moods, license, the faces they go with, and what their letters measure in capitals: `weight` and `width` against their height, `slant`, and how ragged the edges are (`rough`). `npm run fonts:library` measures them again.
- **Pairs** have a reason in one line, with when, where and what to avoid. The rules and all 14 pairs: [font-pairing.md](../../skills/aigent-studio/topics/font-pairing.md). Studio takes the pair from the reel that is copied, else from what is said and its mood (`kit/font-pairs.mjs`).
- **A draft holds to the rules**: the accent is 50 to 80 percent as tall as the key word, as wide as it where that fits, and crosses its middle, the line under it 25 to 35, a script is never more than three words, and a font too many gives way to one of the pair, which the log says.
- **More open fonts**: `node kit/font-fetch.mjs "Finger Paint"` takes one from Google Fonts with its license (SIL OFL 1.1 or Apache 2.0 only) into `kit/fonts/local/`, which is never committed. In Studio the agent does it with `studio_match_font { fetch }`.

A face can also say how the browser should draw its file: `width` (one point of a variable width), `lean` (slanted) and `size` (percent, for a face with small capitals). Two faces can share one file. No face is ever thickened: it has the weight of its file.

Letters have no outline and no glow, only a very soft shadow (`kit/text-ink.cjs`). An outline is drawn when the reference's own letters have one, thin. `kit/blob-check.cjs` draws every word at its final size and flags letters that are thicker than their font, run into each other or have their holes filled in.

`python kit/title_fonts.py --json items.json --pictures out/` puts the faces in order for words cut out of a reference's frames, reads the colors of their letters from top to foot, and draws the reel's words next to ours. With `--lockups` it draws the same title in several pairs. In Studio that is `studio_match_font`, and the agent does it by itself ([the steps](../../skills/aigent-studio/topics/fonts.md)). It compares stroke weight, width, x-height, slant, how ragged the edges are and how well one word covers the other, with the letters as big and as soft as the frame has them. Where a word is laid over another, only what shows of the lower one counts.

## Examples

One title and one caption line in each pairing. `npm run fonts:examples` rebuilds these from `pairings.json`.

| | | | | |
|:---:|:---:|:---:|:---:|:---:|
| ![literata](examples/literata.jpg) `literata` | ![bricolage](examples/bricolage.jpg) `bricolage` | ![pirata](examples/pirata.jpg) `pirata` | ![michroma](examples/michroma.jpg) `michroma` | ![redhat](examples/redhat.jpg) `redhat` |
| ![jakarta](examples/jakarta.jpg) `jakarta` | ![grotesk-times](examples/grotesk-times.jpg) `grotesk-times` | ![avantgarde](examples/avantgarde.jpg) `avantgarde` | ![recoleta](examples/recoleta.jpg) `recoleta` | ![haas](examples/haas.jpg) `haas` |
| ![wabbit](examples/wabbit.jpg) `wabbit` | ![modern](examples/modern.jpg) `modern` | ![druk](examples/druk.jpg) `druk` | ![elegant](examples/elegant.jpg) `elegant` | ![editorial](examples/editorial.jpg) `editorial` |
| ![instrument](examples/instrument.jpg) `instrument` | ![anton](examples/anton.jpg) `anton` | | | |

## Lockups: the two faces together

Every kinetic title and every kinetic caption line is set as one lockup, not one font per line. The hero word (the longest non-filler word, or a number) goes big in the hero face; the words before and after it go in the partner face at 36 to 70% of that size, placed by the pairing's `lockup` rule in `pairings.json`. Titles size the hero to about 90% of the safe width (880 px) up to 360 px tall, with the partner at the pairing's `scale`. Caption lines are read at speed, so there the partner runs 55 to 65% of the hero (`kineticScale`, default 0.6; a script gets `kineticScriptScale`, default 0.88 by font size, because its x-height is small), never below 46 px for sans or serif and 60 px for script at 1080 wide. The partner words always stay on one line: tracking gives way first, then size. An inline lockup that doesn't fit stacks.

Change it per phrase in `captions.js`:

```js
{"start": 4.0, "end": 6.0, "text": "Stop editing by hand", "mode": 7, "hero": "editing"}   // or "hero": [1], or [1, 2] for two words
{"start": 6.1, "end": 7.2, "text": "Ask for the reel", "mode": 0, "lockup": {"arrange": "stack"}}  // this one stacked
{"start": 7.3, "end": 9.0, "text": "THE REEL", "mode": 7, "lockup": false}                        // one font, as before
```

Or for the whole job: `"lockup": {...}` at the top of `captions.js`, or in `build/cut.json` (`"lockup": {...}` and `"hero": {"4.0": "editing"}`, keyed by the phrase's start time). `npm run check` flags a hero that isn't in the phrase. Lockup fields: `arrange` (stack, overlap, inline), `partner` (script, secondary), `accent` (`script`: one partner word, the longest that is not a small word, or the flip's `"accent"` word index, set in the pairing's script face at `accentScale`, default 1.3, so a phrase carries three faces), `scale`, `scriptBoost`, `kineticScale`, `kineticScriptScale`, `partnerUpper`, `partnerTracking` (em), `justify`, `heroUpper`, `anchor` (right, center), `rotate` (degrees), `drop`, `heroColor` and `partnerColor` (accent, text or a hex colour).

Use: `npm run reel -- inbox/take.mov --fonts druk`, or `FONTS=elegant node kit/render.mjs ...`, or `"fonts": "editorial"` in `captions.js`.

## Cycling pairings in one reel

List several, comma-separated, and the reel cycles them: `--fonts literata,bricolage,michroma`, or `"fonts": "literata,bricolage,michroma"` in `captions.js`.

- Each kinetic title takes the next pairing in turn, then the list starts again.
- Every caption line, sticker, spray word and pill takes the pairing of the title it sits under, so one combo is on screen at a time.
- A pairing is always applied whole (hero face, partner face, script, tracking and lockup rule together). A phrase never mixes faces from two combos.
- The first name is the base: it sets everything before the first title. A reel with no kinetic titles stays on it.
- `build/lockups.json` shows which pairing each phrase got (`fonts`, `faces`).

`--fonts literata,bricolage,michroma,redhat`:

![Four title beats, one pairing each](examples/cycle.gif)

![The same four beats as stills](examples/cycle.jpg)

All files here are fonts from Google Fonts (github.com/google/fonts, checked Nov 10, 2026), committed unmodified. All are SIL Open Font License 1.1, each with its `OFL-<name>.txt`, except Chewy, Permanent Marker and Rock Salt, which are Apache-2.0 (`LICENSE-<name>.txt`). Variable fonts are saved as `<Name>-VF.ttf`. The first six new pairings use the exact fonts from Will's list (Nov 10, 2026); the last five are free stand-ins for commercial pairs, and "The Editorial Method + Collidge" has no close free pair, so it isn't here. Marcellus has the Reserved Font Name "Marcellus": don't ship a modified copy under that name. Druk, Helvetica, Optitimes, Sloop, Vanguard and Athelas are commercial and are not included.

## Your own licensed fonts

Put the files in `kit/fonts/local/` (gitignored) and add `kit/fonts/local/pairings.json` in the same shape as `pairings.json`, for example:

```json
{ "pairings": { "druk-real": {
  "display":   { "family": "Druk Wide", "file": "DrukWide-Super.otf", "weight": 900, "upper": true },
  "secondary": { "family": "Helvetica Neue", "file": "HelveticaNeue-Medium.otf", "weight": 500 } } } }
```

`file` is relative to that pairings file, or an absolute path. Then `--fonts druk-real`. You can also pass a pairing file directly: `--fonts /path/to/my-pairing.json` (one pairing object at the top level). Never commit licensed font files.

## Matching the font in a reference

A teardown reads the font of the words on screen and matches it to this library (`kit/fontmatch.py`, run by `npm run teardown`). It cuts a few big words out of the frames, draws the same words in the hero face of every pairing here, and takes the face whose letters cover the crop best. Each pairing has a `category` in `pairings.json` (sans, serif, condensed or blackletter), which is the kind of face the match reports, with the weight (regular, bold, black), the case and the colour. The result is one of three words: **Matched** (the letters sit on ours), **Close** (the same kind of face) or **Guess** (nothing near, this is the nearest).

The match goes into the recipe as `- fonts: <pairing>` under Brand kit and `- font`, `- font-face` and `- font-match` under Style, so Recreate and Copy the look draw captions and titles with it. Your own `--fonts` still wins. A pairing that sets its titles in capitals is only picked for a reference that is in capitals.

Only fonts in this folder are ever used: every one is SIL OFL 1.1 from [Google Fonts](https://github.com/google/fonts), committed unmodified with its licence text beside it (`OFL-<name>.txt`). Nothing is downloaded and no font is identified by name from the reference; we only say which of ours is nearest. Your own licensed fonts in `kit/fonts/local/` take part in the match too.
