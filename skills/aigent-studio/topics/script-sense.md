# Script sense: what each line is doing, and what it gets

Read this when you plan a video (studio_plan_video), or they ask why a line got what it got.

Made by `npm run effects:skills` from kit/script-sense. Knowing when to do what, and which words to accent, comes from the script itself: read each line for what it is doing, pick its hero words, give it the treatment of its kind, then keep the rules across the whole edit. `studio_plan_video` does this by itself (each beat has `sense`: its kind, hero words, treatment and why); you read the script better, so send your own reading: `studio_plan_video { beats: [{ n, class, hero }] }` with a class from the table and the hero words as said. Tell the person the why in plain words, never the class id.

## Hero words

One line, one hero (two for a pair, one per item for a list): the word that still carries the claim if everything else is deleted. Numbers, prices and counts; a negation that turns the line (ISN'T); a verb that tells them to do it (TRY, ASK IT); the product or brand a line names (AIGENT-OS); each item of a list (its thing when every item does something to one: CONTENT / COURSES / REELS); the last word of a punchline (ONCE); else what the line is about (AVERAGE). Pronouns, articles, connectives, prepositions and fillers lead in, small; what trails the hero is its tail. One coloured group a shot: numbers, prices and "do this" words one color, the charged word the other, never the same twice in a row.

## The kinds of line

### Hook question: `hook`

The biggest word goes behind the head, with a flicker on it and a focus zoom.

- **When:** the first line, a question or a claim that makes them stay
- **Where:** above the head, the hero behind it, the person big in the middle
- **Avoid:** a greeting, a logo, more than one big word
- **Why:** the first seconds decide if people stay: one big word they cannot miss
- **Fires:** `titleStyle:hero-word`, `titleBuild:word`; scarce: flicker, focus-zoom

### Not this, that: `contrast-pair`

Two mirrored side shots joined by a whip: the words swap sides with the speaker.

- **When:** a "not this" line and the line that answers it ("It isn't the AI. It's how you ask it.")
- **Where:** a column beside the head, the other side for the second half
- **Avoid:** a versus card for one thought, a shake on every "but"
- **Why:** two halves of one thought: the eye follows them across
- **Fires:** `transition:whip-pan`, `titleBuild:word`. Still to come: the speaker moves side to side with the words (camera, run 2)

### Done on a screen: `screen-action`

A small mock of that screen doing the thing: the line types in as it is said.

- **When:** the line says what someone types, asks, clicks or searches
- **Where:** the lower middle, inside the safe area, never on the face
- **Avoid:** a whole app drawn from memory, more than ten words typed
- **Why:** they see the thing done, not a word about it
- **Fires:** `graphic:typed-chat`, `titleBuild:word`

### A bad consequence: `bad-consequence`

The colour drains over the phrase and comes back on the next cut.

- **When:** what goes wrong the usual way: the average answer, the soggy crust, the plateau
- **Where:** the whole picture, the words in front
- **Avoid:** a drain longer than the phrase, two in a row
- **Why:** the picture feels what the words say, and the turn after it lands brighter
- **Fires:** `effect:moody`, `titleBuild:word`

### A two-word turn: `turn`

A one-second tight punch-in on two big words.

- **When:** two or three words that turn the story: "Try this.", "Here's how."
- **Where:** close on the face, the words above the head
- **Avoid:** a long line, a turn every few seconds
- **Why:** a short turn needs a short hard hit, and the story changes gear there
- **Fires:** `effect:lean-in`, `titleStyle:hero-word`; scarce: shutter

### A list: `list`

A built list, each item joining under the last on its spoken word and staying up.

- **When:** two to four parallel items, or a count followed by its items
- **Where:** spaced rows above the head, in one ink
- **Avoid:** more than four items, a list with no words to light
- **Why:** they can follow along and count with you
- **Fires:** `titleBuild:built-list`, `graphic:checklist`; Studio's own (never put them in a plan): count frames. Still to come: the panels that light up on their items (run 2); until then each item comes up big as it is said

### Shows what it says: `broll-line`

The B-roll that shows it: full frame when it is a vertical layout, on a screen behind the speaker when it is landscape.

- **When:** the line names a thing that can be shown, and there is a clip of it
- **Where:** full frame or a screen inside the shot
- **Avoid:** a clip that only sounds like the line, a clip run past its own end
- **Why:** the picture says it better than the words
- **Fires:** `broll`

### A bridge: `bridge`

A full-colour takeover with the speaker in a window, once, between chapters.

- **When:** a line that links two parts and has nothing to show ("That habit runs everything we do now.")
- **Where:** the whole frame
- **Avoid:** more than one per chapter, a bridge in the first seconds
- **Why:** it marks the chapter break and rests the eye after the same room
- **Fires:** `graphic:chapter-card`. Still to come: the speaker in a window over the colour (run 2)

### A credential with a number: `credential`

A focus zoom on the number.

- **When:** what they did, with a number: years, clients, money spent
- **Where:** the number big beside or behind the head
- **Avoid:** a number they did not say, two counters in a row
- **Why:** the proof is the number: everything else goes soft round it
- **Fires:** `titleEffect:count-up`, `graphic:stat-callout`, `titleStyle:hero-word`; scarce: focus-zoom

### A word with a symbol: `symbol`

One small literal graphic and nothing else.

- **When:** a word everyone has a symbol for: live, love, fire, idea, done
- **Where:** beside the word, on its layer
- **Avoid:** a big effect on the same line, a symbol for a word that is not said
- **Why:** everyone knows that symbol, so one small mark says it, and the line stays quiet
- **Fires:** `graphic:icon-badge`

### The brand: `brand`

The room goes dark and the speaker stays lit for exactly that sentence, with the brand's real mark, or its name big when there is no mark yet.

- **When:** the line that says the video's own brand
- **Where:** the whole frame, the speaker untouched
- **Avoid:** a brand look on any other line, a mark drawn from memory
- **Why:** it feels like the brand's own moment without a cut
- **Fires:** `effect:spotlight`, `titleBuild:word`; Studio's own (never put them in a plan): brand logo; scarce: focus-zoom. Still to come: the brand's own type, each word on its word (run 2)

### A name: `name`

Its real logo on the name, small, for a second or two; with no real logo yet, the name as the big word.

- **When:** a product, app or company is named
- **Where:** beside the head at eye height, never on the mouth
- **Avoid:** a logo drawn from memory, a letter on a tile, two names at once
- **Why:** so they can find it
- **Fires:** `graphic:app-label`, `titleBuild:word`; Studio's own (never put them in a plan): brand logo

### A price: `price`

The big numeral behind the head.

- **When:** the line says a price
- **Where:** behind the head, the cap biting into its foot
- **Avoid:** a price they did not say, "free" on a paid product
- **Why:** the price is the one thing they must remember
- **Fires:** `titleStyle:hero-word`, `graphic:price-tag`

### A count: `count`

That many tiles, counting up.

- **When:** the line counts things: "all nine builds", "three things"
- **Where:** beside the head or under the chin
- **Avoid:** a count over twelve, a chart for one number
- **Why:** they see how many, not only hear it
- **Fires:** `titleEffect:count-up`, `graphic:number-pop`; Studio's own (never put them in a plan): count frames. Still to come: the tiles that count up (run 2)

### The tagline: `tagline`

A focus zoom, and a flicker on its last word.

- **When:** the claim near the end, before the call to action
- **Where:** above the head, the last word behind it
- **Avoid:** a second tagline
- **Why:** the line they should take away gets the last big moment before the ask
- **Fires:** `titleStyle:hero-word`, `titleBuild:word`; scarce: focus-zoom, flicker

### The call to action: `cta`

The end card, with the click on the last word.

- **When:** the ask at the end: comment a word, follow, the link, start, join
- **Where:** the end card, or the word big on the chest
- **Avoid:** a second ask, B-roll over it, a word nobody said
- **Why:** this is what they should do: it stays until the end
- **Fires:** `graphic:end-card`, `graphic:cta-card`, `titleStyle:hero-word`

### A plain line: `plain`

Plain: the words in a column beside the head, or the bold word behind it.

- **When:** a short reason, a people line, anything the table has no move for
- **Where:** beside or behind the head
- **Avoid:** an effect for the sake of one
- **Why:** a short reason or a people line carries itself, and the lines round it stand out
- **Fires:** `titleBuild:word`

## Across the whole edit

Use the following as editorial advice when choosing between treatments. The reference and each line’s visual purpose determine the executable plan.

- **each set piece once:** Panels, B-roll in full, a colour takeover, the brand moment and the end card each happen once, and no two work the same way.
- **one takeover a chapter:** A chapter ends at a turn or a bridge; a colour takeover marks that break, once.
- **quiet before loud:** The line before a set piece stays plain, so the set piece lands.
- **scarce effects:** A focus zoom or a flicker only on the strongest 4 words of the video: the hook first, then the brand, a credential and the tagline.
- **graphics have room:** A small graphic at most every 6 s, and none in the hook's first 1.2 s.
- **one coloured group a shot:** Only the hero words of a line take a color: the charged word one, numbers, prices and "do this" words the other; two lines in a row never share it.

## The hook, the ask and the claims on screen

`studio_plan_video` also reads how the script opens and how it asks, after Drew Eric Whitman's Cashvertising ([the skill](../../../video-ai-skills/cashvertising/SKILL.md)) and Chip Heath and Dan Heath's Made to Stick ([the skill](../../../video-ai-skills/made-to-stick/SKILL.md)). What it finds is a warning on its line, in `sense.rules` with `result: "warning"` and a `fix`, and all of them are in `warnings`: never a block, and Studio never changes the person's words. The first beat's `sense.desires` names the core desires the hook speaks to: say which one when you show the plan.

- **hook word:** The first 1.5 s of the first line say something that stops a thumb: a number, a question, a name, a strong opener (how, why, stop, free, new, if you) or a word for what the viewer wants. Studio picks the line and where the reel starts, never the words.
- **desires:** Each plan names the core desires its first line speaks to (to live long, food, safety, love, comfort, to win, family, approval; to know, curiosity, clean, time, ease, quality, looks, money, a bargain), so you can say which one the hook pulls on.
- **one ask:** The close asks for one thing, an action they can take now, and says what they get for it; comment or DM comes with one word to send, which the end card shows big. An ad ends on an ask.
- **unbacked claim:** Nothing on screen claims scarcity, a deadline, a guarantee, a result, praise or a number the person did not say. Studio never adds one, and never changes what they meant.
- **no concrete or gap:** The first line is a thing you can picture, a number or a name, or a question or gap that makes them want the answer, not abstract jargon alone (Made to Stick). Studio never rewrites their words.

At storyboard approval and final render, the book gates evaluate the current plan and draft. A failing hook, CTA or concreteness measurement stops both steps. Use the rule, location and revision in the gate result to correct the plan. Only the person's recorded waiver can accept that finding.

## A title keeps what its line does

Studio checks every title on a planned line, in `studio_plan_video` and in `set_word_edits`, changes what would lose what the line does, and says so (`changed`). A title the person asked for themselves stays as they asked: give it `asked` with the id of their message.

- **The hero stays the big word.** When the hero is sure (a name, a number, the ask, a "not", or your own reading), a title in the hero's part of the line (no comma or full stop between them) has it as its big word, and one that left the hero out takes it in, up to 7 words. When a brush word makes the hero hard to read, the brush goes on a word beside it or is left out: never move the gold off the hero. To change the hero, send your reading: `studio_plan_video { beats: [{ n, hero }] }`.
- **A list is a list.** Use `titleBuild:built-list` for a list. Each item joins a separate row on its spoken word, in the same title ink. They stay together until the title ends. With multiword items, separate the rows with `|`. Set a per-word color only when the user requests it.
- **Words round the head need company.** Words that each take a spot of their own round the head (a cluster) need 2 words besides the big ones that say something. With fewer the title is the big words alone, and the rest stays in the captions.
- **Avoid:** moving the gold off the hero to fix a hard-to-read brush, one big item of a list, lone small words round the head on a calm take.
