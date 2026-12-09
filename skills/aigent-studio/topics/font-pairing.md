# Which fonts go together, and why

Read this whenever titles, fonts or title colors come up. The plan sends you here before every draft. The type rules behind it, each with its reason and the check that measures it (`type sense` in the judge), are in [Designing with Type](../../../video-ai-skills/designing-with-type/SKILL.md); how a face carries the feeling of a line is in [Typography Principle](../../../video-ai-skills/typography-principle/SKILL.md), the colours of the words in [Visual Design](../../../video-ai-skills/visual-design/SKILL.md), and whole looks (fonts, colours and layout together) in [The Graphic Design Bible](../../../video-ai-skills/graphic-design-bible/looks.md).

You choose. Nobody names a font. A video has **one pair: two fonts and one accent**, and you can say in one line why it works.

- **They gave a reel:** the pair comes from its letters. Match them first ([fonts.md](fonts.md)).
- **No reel:** Studio takes the pair below that fits what is said, what the video is for and its mood. `studio_plan_video` returns it in `fonts`. When another one fits better, set it: `studio_set_selections { fontPair: "rugged" }`.
- **Show it:** `studio_color_pick` puts the pair in the chat as a picture, with the reason, the colors, and other pairs to swap it for. They click, or they say it.

## Four jobs

| Job | How | When | Where | Avoid |
| --- | --- | --- | --- | --- |
| **Big word** (`hero`) | Heavy letters, capitals, tight, in the strongest color | The one word that carries the claim | The top band over the head, or a full card | Two big words at once, thin letters, stretching |
| **Accent** (`accent`) | A brush, script or serif italic, slanted, half to 80 percent as tall as the big word and about as wide | The word that turns it or adds the feeling: never, free, affordable | Over the lower four tenths of the big word, or thinner across its middle when a small line sits on its foot: never more of it covered | Sentences, the color of the big word |
| **Line under it** (`sub`) | Clean narrow letters, a quarter to 35 percent as tall | The detail after the hook: which one, how much | On the foot of the big word | More than one line |
| **Words you read** (`small`) | A plain bold sans, white | Captions and the small words of a title | The lower middle, or round the shoulders | Script, long lines in wide capitals |

## Ten rules

1. **One job for each font.** Two fonts that both shout look like two headlines, and nobody knows where to start.
2. **Differ in at least two things: weight, width, slant, edge.** That is how people tell fonts apart in half a second. A small difference looks like a mistake. Match one thing too, such as how heavy they feel, so they look like one team.
3. **Sizes say who comes first.** The overlap turns two words into one title. Studio sets the sizes of the table by itself, so leave `size` off those words.
4. **Two fonts and one accent.** Every font is a voice, and more than three is a crowd. Studio holds a draft to it and says what it changed.
5. **Script is for one to three words.** People read it slowly. It carries a mood, a name or one strong word.
6. **Narrow capitals are for short hooks.** They fill a tall frame with one word. In a long line all the letters look the same.
7. **A phone comes first.** Open letters, at least 45 pixels high, with lines of 3 pixels or more. Thinner ones break up when the app squeezes the video, and fat ones run together.
8. **Never stretch or squeeze letters.** Their thick and thin parts go wrong and everyone sees it. Take a font that has that width.
9. **Stay in the safe area.** Off the top 12 percent, the bottom 20 percent and the buttons on the right, and never on the face.
10. **Color follows the order.** The big word has the strongest color, the accent a hot one next to it, the words you read are white. Light at the top of the letters and deeper at their foot looks printed. A flat color looks typed.

## Clean letters

Good type on video has **no outline and no glow**. None of the 27 reels in the creator library has an outline on its letters. They stand on the picture by themselves, because of

1. their color against the picture,
2. their size and weight,
3. a calm or dark place: sky, a wall, a shirt.

When that is not enough, Studio darkens the picture a little behind the words. Do not add an outline to make words readable. Give them another color or another place.

**An outline is only for a reel that has one.** Studio reads that off the letters in its frames and draws a thin line. With no reel, or a reel without one, there is none.

### AVOID: what turns letters into blobs

| Avoid | What happens | Do this |
| --- | --- | --- |
| Bold on a font that has no bold | The browser swells the letters until their holes close | The font as it is, or one with a real bold |
| A thick outline, a glow, a blur, two shadows | The holes of a, e and o fill up | Nothing. At most one very soft shadow |
| Letters pushed together in a heavy font | They melt into one bar | The spacing the font has |
| A heavy font for small words | Their holes are under 3 pixels | A lighter font, or bigger words |
| Words drawn small and blown up, or a picture of words | Soft, fat edges | Live text at the size it is shown |
| An outline on a brush or a script | It hides the torn edge, which is the point of it | The brush alone |

Studio draws every word at its final size and measures this before you show the storyboard, in your own scenes too. A card with a blob says which word and what to change, and the storyboard is not ready until it is fixed.

## Colors they do not want

- **What happens:** "I'm kinda over lime" or "no red" is remembered for every video of theirs, and no palette has that color again. What is left of a reel's colors is still offered, and the rest is built from the reel and from their own footage, so there are four or more to choose from.
- **When:** as they write it. It is a lesson in `studio_memory_index`, and they can delete it on the Memory page. Asking for the color brings it back.
- **Where:** the swatches of `studio_color_pick`. Keep it out of graphics and cards you make, too.
- **Avoid:** offering a color from memory of another video, or saying colors as codes: say gold, not `#f3c45d`.

## Look before you show it

Read the storyboard picture as small as a phone shows it. Squint: the big word should still win. Cover the accent: the title should still make sense. If not, take another pair, a shorter word, or no accent.

Wide big words get low to fit the frame, so keep them under seven letters. A long accent makes the whole title smaller.

## The pairs

<!-- pairs -->
### Torn brush over bold: `torn-brush`

Alumni Sans with Protest Revolution over it, and TikTok Sans for the rest. Energetic, creator.

- **Why:** Heavy narrow letters stand still and a torn brush leans across them, so the fact lands first and the feeling right after.
- **When:** A claim with a twist: one word says it, the next one turns it. Creator tips, gear, launches.
- **Where:** Above the head. The brush lies over the lower part of the big word. With a detail line under them it crosses the middle, thinner, and the detail sits on the foot.
- **Avoid:** Calm or serious subjects, and two of these on screen at once.

### Marker over poster letters: `marker`

Anton with Permanent Marker over it, and Barlow Condensed for the rest. Energetic, direct.

- **Why:** Tall printed capitals with a fat marker over them look like someone wrote an opinion on a poster.
- **When:** Reviews, rankings, hot takes. Anything with a verdict.
- **Where:** Top band, with the marker on the lower half of the big word.
- **Avoid:** Marker words of more than seven letters: they run far past the big word.

### Loud hook, calm reader: `loud-and-clear`

Anton with Playfair Display Italic over it, and Inter Tight for the rest. Confident, clear.

- **Why:** One loud narrow font for the hook and one calm wide font for the rest, so nobody has to look for what to read first.
- **When:** Business tips, money, tutorials.
- **Where:** The hook on top, the calm words under it or in the captions.
- **Avoid:** Whole sentences in the loud font. The serif italic is for one word only.

### Film title: `film-title`

Bebas Neue with DM Serif Display Italic over it, and Inter Tight for the rest. Cinematic, calm.

- **Why:** Tall even capitals leave air like a film poster, and one soft serif word sounds as if it is spoken.
- **When:** Travel, landscapes, stories told slowly.
- **Where:** Alone in the frame, with room around it.
- **Avoid:** Busy footage behind it: this big word is lighter than the others. Fast talk.

### Printed wall, drawn word: `hand-drawn`

Archivo Black with Caveat Brush over it, and Inter Tight for the rest. Personal, creative.

- **Why:** Wide heavy letters are the wall and the hand-drawn word is you writing on it: printed against drawn, still against moving.
- **When:** Your own story, ideas, a change of mind.
- **Where:** The big word over the head, the drawn word across it or alone beside the face.
- **Avoid:** Big words of more than six letters: wide letters get low to fit the frame.

### Trail map: `rugged`

Oswald with Protest Revolution over it, and Oswald for the rest. Raw, adventurous.

- **Why:** A strong plain headline with a dry brush dragged over it, like a painted trail sign: the clean edges make the torn ones look rougher.
- **When:** Hunting, fishing, camping, anything with mud on it.
- **Where:** Top band, against sky or trees.
- **Avoid:** Small sizes, where the torn edges fill in.

### One family, two weights: `clean`

Inter Tight with DM Serif Display Italic over it, and Inter Tight for the rest. Minimal, modern.

- **Why:** The same letters in two weights always fit together, so size and weight do all the work and the words stay in front.
- **When:** Software, apps, anything quiet and modern. The safe choice when nothing else fits.
- **Where:** Anywhere off the face. It also works small.
- **Avoid:** A reference that is loud: it will look empty next to it.

### Magazine cover: `magazine`

Playfair Display with Playfair Display Italic over it, and Inter Tight for the rest. Elegant, premium.

- **Why:** The italic is drawn from the same letters, so the two belong together while the lean still marks the word that matters.
- **When:** Fashion, beauty, weddings, homes.
- **Where:** On calm footage with even light.
- **Avoid:** Small sizes and shaky footage: the thin parts of the letters break up.

### Team shirt: `team-shirt`

Big Shoulders Display with Knewave over it, and Barlow Condensed for the rest. Sporty, strong.

- **Why:** Block letters with a smooth brush across the chest are how team shirts are made: square and still against round and fast.
- **When:** Fitness, training, teams.
- **Where:** Top band, or across the chest of a wide shot.
- **Avoid:** A reference with a dry, torn brush: this one is smooth, and it shows.

### Tag on a poster: `street`

League Gothic with Sedgwick Ave Display over it, and Barlow Condensed for the rest. Urban, bold.

- **Why:** Narrow poster letters with a tag written over them: the hand looks quick because the letters under it are so still.
- **When:** Music, sneakers, the city.
- **Where:** Top band, or behind the head with the tag in front.
- **Avoid:** Formal subjects, and tags of more than two words.

### Painted shop sign: `shop-sign`

Alfa Slab One with Kaushan Script over it, and Barlow Condensed for the rest. Retro, warm.

- **Why:** Fat slab letters and a flowing script are how old shop signs were painted, so it feels warm before anyone reads it.
- **When:** Food, coffee, barbers, anything with a past.
- **Where:** Centered, like a sign.
- **Avoid:** Script in capitals, and new technology.

### Round and friendly: `playful`

Fredoka with Caveat Brush over it, and TikTok Sans for the rest. Playful, cheerful.

- **Why:** Round letters and a loose hand are both friendly, and the difference in weight keeps one of them on top.
- **When:** Children, pets, jokes.
- **Where:** Anywhere with a bright background.
- **Avoid:** Anything that should sound like an expert.

### Paint on a plain wall: `paint`

League Spartan with Protest Revolution over it, and TikTok Sans for the rest. Creative, hands-on.

- **Why:** Plain geometric letters hold still while a word in dry paint runs over them: the tool against the hand.
- **When:** Making things: paint, wood, crafts, gardens.
- **Where:** Over the work, off the hands.
- **Avoid:** Tiny sizes, where the rough edges fill in.

### Front page: `bulletin`

Sofia Sans Extra Condensed with DM Serif Display Italic over it, and TikTok Sans for the rest. Factual, serious.

- **Why:** A sober narrow headline with captions drawn for moving video: nothing is dressed up, so the facts come first.
- **When:** News, numbers, explainers.
- **Where:** Headline on top, facts in the captions.
- **Avoid:** Jokes, and more than one serif word a title.

### Editorial page: `editorial-page`

Instrument Serif with Instrument Serif Italic over it, and Inter Tight for the rest. Elegant, factual.

- **Why:** An upright serif carries the headline the way a newspaper page does, the italic of the same face marks one word, and Inter Tight keeps the supporting line easy to read over video.
- **When:** Tutorials, essays, building in public, anything that should feel printed rather than posted.
- **Where:** The big word in the upper third, the italic on one word only, the clean sans for the line under it or the captions.
- **Avoid:** A second serif family in the same title, and tiny thin strokes on shaky footage.

### Jakarta italic hook: `jakarta-italic`

Plus Jakarta Sans with Plus Jakarta Sans over it, and Plus Jakarta Sans for the rest. Confident, minimal.

- **Why:** One heavy slanted grotesk carries the stressed verb, and the same family upright and lighter carries the rest of the sentence, so the hook moves and the other words stay still.
- **When:** Product walkthroughs, tool lists, a hook that is a verb.
- **Where:** The italic word is the hook, large, usually across the middle or just above the head. The upright face is for the line under it and the captions.
- **Avoid:** A script or a brush on top of the italic hook, and more than one slanted word in a title.
<!-- /pairs -->

A reel with its own fonts needs none of these. Studio says why that pair works too, from what its letters measure.

For a behind title, inspect each word’s occlusion in the storyboard event. The report estimates cap or hair, face and body regions inside the sampled matte, including partner words drawn in front. Decide which overlaps read well.

A short cursive accent can give a secondary word its own voice. Search `studio_effect_index` for `script-accent` and compare the connected strokes, word height and placement with the reference’s timed title runs. Confirm an OCR guess on its frame. An explicit title word font applies the chosen face only to that word.
