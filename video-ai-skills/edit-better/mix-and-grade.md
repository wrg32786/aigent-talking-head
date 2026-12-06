# Edit Better: the mix and the grade in more detail

From Jeff Bartsch's Edit Better (rules 37 and 47 to 53), in our own words. Read it when a person asks why their reel sounds or looks wrong, or before you change the music or a finish. The rules themselves are in [SKILL.md](SKILL.md).

What Studio already does by itself (kit/assemble.cjs): each piece of the voice is brought to an even loudness, the music and the sounds dip under the voice while it speaks, the whole reel is set to one loudness at the end (-14 LUFS), and the music sits 14 to 20 dB under the voice, by the pace's energy.

## The mix

- **Decide the end result first:** where it plays and how loud it needs to be. Find the loudest moment and set everything against it.
- **The voice is the backbone.** Set it to one steady level first, trust the meter over your ears (a room and its speakers lie), then hang everything else on it.
- **Mixing is relative levels.** When the voice is buried, bring the rest down before you push the voice up.
- **A compressor narrows the gap between soft and loud.** A whisper and a shout come out closer, consonants get crisper, and a light pass over the whole mix sounds fuller. Its threshold is where it starts, its ratio how hard it holds (at 3:1 the source must rise 3 dB for the output to rise 1), attack and release how fast it grabs and lets go, and make-up gain brings the level back (and the noise with it).
- **Own the details.** Nothing gets left for someone to fix later: if a cut in the sound bothers you, fix it now.

## EQ: where sounds live

- A graphic EQ moves fixed bands; a parametric one lets you pick the frequency and how wide a slice you change.
- A man's voice sits mostly around 200 to 500 Hz and a woman's higher; the hiss of an s and the snap of a t are up around 5 to 9 kHz. A gentle lift there is the best clarity a voice gets, and a harsh s is cut there, never in the lows.
- Mains hum: a narrow cut at 60 Hz (50 Hz outside North America).
- Wind and rumble: roll off the lows, below about 200 Hz under a man's voice (higher under a woman's), and never into the voice itself.
- A muddy voice: cut somewhere between about 500 Hz and 2 to 3 kHz. A phone voice: cut the lows and the highs and keep the middle.
- Music under a voice shares its range, so no EQ takes it out from under it: lower it instead.

## The grade

- **Correct, then grade.** Correction puts the light and colour where they belong; grading is the look. Light (luma) and colour (chroma) are separate controls.
- **Brighten with the middle.** Brightness lifts everything, the blacks too, and looks milky; raise gamma (the middle) instead, set the blacks with set-up and the highlights with gain. Too much contrast loses the mid greys, and highlights blown out by too much gain do not come back.
- **Fix the common faults.** Too dark: raise the middle and the highlights. Hazy: lower the blacks and set the middle again. Two shots that do not match: move the mid tones of the odd one toward the other (a blue shot toward yellow and red).
- **Looks people ask for.** A "film" look is usually deeper blacks, a little more saturation and a lifted middle; an old film look adds contrast and grain; a bleach bypass is more contrast with less saturation.
- **Steer the eye.** Blur or darken what does not matter, and keep the sharpest, brightest, most colourful spot on the face or the thing that matters.
