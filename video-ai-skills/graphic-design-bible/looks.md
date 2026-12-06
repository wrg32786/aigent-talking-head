# The named looks

From Theo Inglis's The Graphic Design Bible, in our own words: ten looks from the history of graphic design, each fitted to a 9:16 talking-head reel and to what Studio can draw. The rules behind them are in [SKILL.md](SKILL.md).

Every look gives the same things:

- **When:** what the reel is for and how it should feel.
- **Type:** the faces and their jobs, and how big on a 1080 x 1920 frame (a caption's letters stand about 36 to 80 px tall; [on-a-phone.md](../designing-with-type/on-a-phone.md) has the numbers).
- **Colour:** the colour of each title role: `key` the big word, `small` the words people read, `accent` the one word that turns it, `ground` a flat colour behind words (a graphic or a card), never a third colour of words.
- **Layout:** where the words stand on the frame, inside the part the app does not cover (off the top 12 percent, the bottom 20 percent and the buttons on the right) and never on the face.
- **Studio sets:** what to set. `fontPair` is a pair of kit/fonts/faces.json and `fontRoles` its faces by job, both with `studio_set_selections`; picks are `studio_set_selections { picks: { "<kind>:<id>": "allow" } }`; colours go on each title with `set_word_edits` (`color`, and `words` for another word's colour) and on graphics in their `color` field; "in the plan" are the treatments of a line for `studio_plan_video`.
- **Why** it works, and what to **avoid**.

Outside Studio, take the faces, colours and layout and leave the ids.

## Swiss grid: `swiss-grid`

From the Swiss style and the International Typographic Style of the 1950s and 60s, and the New Typography of the 1920s before them.

- **When:** explainers, numbers and data, software, a calm expert; anything that should read as clear and objective.
- **Type:** one plain sans family in two weights, heavy for the big word and regular for the rest, set tight. No script and no serif accent: the accent is the colour. The big word about 150 to 200 px tall, three times the captions; one to three words a line.
- **Colour:** white words and one red key word on a black-and-white picture, nothing else.
- **Layout:** everything lined up on one edge: titles in a column beside the head, every line starting on the same x about 70 px in from the left, the other side of the frame left empty; steps one under the other.
- **Studio sets:** fontRoles `hero: inter-tight`, `sub: inter-tight-medium`, `small: inter-tight-medium`; picks `entrance:slide-left`, `finish:mono`, `transition:cut`, `editing:place-left`; colours `key #e3241b`, `small #ffffff`; in the plan `titleBuild:line` for steps.
- **Why:** a strict system of one face, one colour and one edge reads fastest. The eye never hunts for where a line starts, and the one red word is the only thing that pulls.
- **Avoid:** a brush or script word, centred stacks, a second colour with a hue, soft dissolves.

## Bauhaus primaries: `bauhaus-primaries`

From the Bauhaus school of the 1920s: form follows the job, flat primary colours and simple shapes, no ornament.

- **When:** design, how something is built, teaching in steps, a modern product.
- **Type:** a heavy geometric sans with round letters for the big word and a plain sans for the rest. Short words; all small letters suit it when the person likes that (a title's own text, set in small letters). The big word 150 to 220 px tall.
- **Colour:** a yellow key word with one red accent word, the rest white. Blue, the third primary, is only a ground: the seal of a numbered step or a card, never a third colour of words.
- **Layout:** off-centre and uneven: the big word on the empty side of the head, one small line under it, the rest of the frame left empty; numbered steps on round flat seals.
- **Studio sets:** fontRoles `hero: league-spartan`, `sub: inter-tight-medium`, `small: inter-tight-medium`; picks `entrance:pop-zoom`, `transition:cut`, `editing:place-right`; colours `key #ffd400`, `accent #e3241b`, `small #ffffff`, `ground #2f62ff`; in the plan `graphic:ordinal-sticker` for steps, its `color` the ground.
- **Why:** flat primaries and plain geometric letters with nothing added read in an instant and look built on purpose.
- **Avoid:** gradients, grain and texture, brush or script words, three colours on the words.

## Constructivist: `constructivist`

From Russian Constructivism and Suprematism of the 1910s to 1930s: photomontage, hard diagonals, huge sans capitals, red and black.

- **When:** a call to act, a strong opinion, a manifesto line, a launch.
- **Type:** heavy condensed capitals for the big word, as big as the frame allows (200 px tall and up), a plain sans for the rest. One big word a moment.
- **Colour:** a red key word on a black-and-white picture, white words to read.
- **Layout:** one big word tilted 8 to 15 degrees, rising to the right, behind the head with the head in front of it; a few short lines beside the person; hard cuts.
- **Studio sets:** fontRoles `hero: anton`, `sub: inter-tight-medium`, `small: inter-tight-medium`; picks `entrance:slam`, `finish:mono`, `transition:cut`, `titleLayer:auto`; colours `key #e3241b`, `small #ffffff`; the tilt with `set_word_edits` `words: [{ word, angle: -10 }]`; in the plan `effect:red-collage` on the strongest line (you in black and white, a giant red word behind, three lines slamming in beside you).
- **Why:** a diagonal reads as movement and a red word on black and white reads as a call to act; a giant crop says this is urgent.
- **Avoid:** soft entrances (blur, typing), pastel colours, two tilted words at once, a tilt on words people have to read.

## Protest placard: `protest-placard`

From protest and activist posters: the screen-printed posters of May 1968, the placards of the 1968 sanitation strike, the Guerrilla Girls.

- **When:** taking a stand, busting a myth, a hard truth, a number that shocks.
- **Type:** heavy condensed capitals stacked two or three lines and set tight, with one marker word written over them. The big words 150 to 200 px tall; one or two words a line.
- **Colour:** yellow key words, white words to read, and the marker word in red. Yellow with black is the loudest pair there is: keep the picture behind the yellow dark.
- **Layout:** two or three stacked lines, centred above the head and as wide as the safe area (about 900 px); one idea a line; a hard number big on its own.
- **Studio sets:** fontPair `marker`; picks `entrance:slam`, `entrance:drop`, `finish:grain`, `transition:cut`; colours `key #ffd400`, `small #ffffff`, `accent #e3241b`; in the plan `titleStyle:slash` for a myth, `effect:reject-stamp` for a no, `graphic:stat-callout` for a number they said.
- **Why:** a few huge words in yellow are the loudest thing in a feed and read in under a second; a stack of short lines says one idea a line.
- **Avoid:** more than three lines, a whole sentence in capitals, soft colours, a second marker word in a title.

## Statement bar: `statement-bar`

From text art of the 1980s (bold words on red bars over black-and-white photographs) and the direct address of poster slogans.

- **When:** a one-line truth, a reframe, a line they want shared.
- **Type:** bold italic sans capitals for the statement, a plain sans for the rest; the statement six words at most, its letters 80 to 100 px tall.
- **Colour:** white letters on a red block, over a black-and-white picture; no other colour.
- **Layout:** the statement on its block across the chest or the lower third (about three quarters of the way down the frame), inside the safe area, the face clear.
- **Studio sets:** fontRoles `hero: poppins-italic`, `sub: inter-tight-medium`, `small: inter-tight-medium`; picks `finish:mono`, `transition:cut`; colours `key #ffffff`, `small #ffffff`, `ground #e3241b`; in the plan `graphic:keyword-caption` for the statement, its `color` the ground (a solid block wipes in behind the key word).
- **Why:** on a grey picture the red block is the one colour in the frame, so the line on it is read first, and read as a statement rather than a caption.
- **Avoid:** more than one statement every ten seconds, the block over the face, long lines.

## Film poster: `film-poster`

From mid-century film titles and posters, and the big-type book covers where huge letters and one small motif do all the work.

- **When:** a story told slowly, travel, a reveal, a launch with a mood.
- **Type:** tall even capitals for the big word, with one soft serif italic word over it; the big word 180 to 240 px tall, alone in the frame.
- **Colour:** white big words and white words to read, the one word that turns it in orange; the picture graded teal with grain.
- **Layout:** one dominant word with room round it, above the head or on the empty side of the frame; a small line under it; never two titles up at once.
- **Studio sets:** fontPair `film-title`; picks `entrance:blur-rise`, `finish:teal`, `finish:grain`, `transition:film`, `transition:dissolve`, `titleLayer:auto`; colours `key #ffffff`, `small #ffffff`, `accent #ff8c1a`.
- **Why:** one huge word with room round it reads like a title card: it says this matters before a word is read.
- **Avoid:** busy footage behind the light capitals, fast talk, a slam entrance, two titles at once.

## Editorial cover: `editorial-cover`

From magazine covers and fashion type: a high-contrast serif masthead with the cover star in front of it.

- **When:** fashion, beauty, homes, food at its best, a premium product, a profile of a person.
- **Type:** a high-contrast serif for the big word with its own italic as the accent, and a plain sans for the rest. The serif only big, at least 120 px tall: its hairlines break up when it is small.
- **Colour:** cream big words, white words to read, nothing with a strong hue.
- **Layout:** the masthead word big across the top band, behind the head, as a cover star stands in front of the name of the magazine; short lines beside the person, like cover lines; calm footage with even light.
- **Studio sets:** fontPair `magazine`; picks `theme:magazine`, `titleLayer:behind`, `entrance:stagger-rise`, `finish:warm`, `transition:dissolve`, `editing:place-above`; colours `key #f4ead2`, `small #ffffff`.
- **Why:** a serif with thick and thin strokes reads as premium, and the head in front of the big word gives the depth of a printed cover.
- **Avoid:** small serif words, shaky or noisy footage, more than one word behind the head at a time.

## Mid-century pop: `mid-century-pop`

From mid-century modern design and illustrated pop of the 1950s and 60s: bright optimistic colour, hand lettering, wit.

- **When:** playful explainers, kids, pets, food, a friendly brand; anything that should feel warm and witty.
- **Type:** wide heavy letters with one hand-drawn word across them, a plain sans for the rest; big words of six letters or fewer, so the wide letters stay 150 to 200 px tall inside the 900 px between the margins.
- **Colour:** orange big words, white for the rest and for the hand-drawn word. Teal goes on stickers and seals, never next to the orange words: the two are of one lightness and buzz where they touch.
- **Layout:** loose and friendly: the big word above the head, the drawn word across it, small stickers springing in beside the face.
- **Studio sets:** fontPair `hand-drawn`; picks `entrance:elastic`, `entrance:pop-zoom`, `finish:warm`, `transition:cut`; colours `key #ff8c1a`, `small #ffffff`, `accent #ffffff`, `ground #13a89e`; in the plan `graphic:sticker-pop` beside the face.
- **Why:** round warm colour and a hand-drawn word feel human and hopeful, and wit lands better than a shout.
- **Avoid:** serious subjects, an expert's tone, a sticker burst every few seconds.

## Vernacular sign: `vernacular-sign`

From everyday hand-made design: painted shop signs and the wood-type posters of the 1800s, fat slabs and flowing scripts.

- **When:** food, coffee, barbers, a local shop; anything with a past and a warm voice.
- **Type:** a fat slab for the big word, 150 to 200 px tall, with a flowing script word over it at 60 to 100 percent of its height, and tracked narrow capitals for the line under them. The script one to three words, never in capitals.
- **Colour:** red-orange big words, a yellow script word, white for the rest.
- **Layout:** centred like a sign: the slab word above the head, the script across its lower part, one line under it.
- **Studio sets:** fontPair `shop-sign`; picks `entrance:drop`, `finish:warm`, `finish:grain`, `transition:cut`; colours `key #e8462a`, `accent #ffd400`, `small #ffffff`; in the plan `graphic:price-tag` for a price they said.
- **Why:** slab letters and a painted script are how signs were made by hand, so it feels local and warm before a word is read.
- **Avoid:** new technology, a script word in capitals, more than one script word a title.

## Retro digital: `retro-digital`

From early computer type: the machine-readable faces and grid alphabets of the 1960s and 70s, and the pixel fonts of the first home computers.

- **When:** tech, code, AI, games, a product demo with a wink.
- **Type:** wide square capitals for the big word, a plain sans for the rest; the big word 120 to 160 px tall (wide letters fill the frame fast), short words.
- **Colour:** amber big words and white for the rest. The book's terminal green is lime, which Studio keeps off unless the person asks for it.
- **Layout:** the title types itself out above the head, or a terminal card on the lower half shows the code; the picture gets scan lines.
- **Studio sets:** fontRoles `hero: michroma`, `sub: inter-tight-medium`, `small: inter-tight-medium`; picks `titleEffect:decode`, `finish:scan-lines`, `finish:chroma`, `transition:glitch`; colours `key #ffb000`, `small #ffffff`; in the plan `graphic:terminal-session` for code.
- **Why:** square wide letters on a scan-line picture read as a screen, and words that type themselves read as live.
- **Avoid:** lime or neon green unless asked, a glow on the letters, a glitch on every cut.
