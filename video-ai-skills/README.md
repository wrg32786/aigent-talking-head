# Video AI skills

Skills for an AI agent that edits video, one for each book on editing, type, design or persuasion. Each one puts the ideas of a book in our own words and fits them to what Studio makes: 9:16 reels of one person talking to the camera. They are the reasons behind an edit (where to cut, how much, what to leave out), written so an agent can decide with them. No passage of a book is copied here; each book and its author are credited as the source of the ideas.

## The skills

| Skill | Book | Author | What it covers | Checks in the kit |
| --- | --- | --- | --- | --- |
| [in-the-blink-of-an-eye](in-the-blink-of-an-eye/SKILL.md) | In the Blink of an Eye (2nd ed.) | Walter Murch | What a cut gives up first, a cut where a thought ends, a clear change of framing or none, fewer and cleaner cuts, pace that follows how heated each line is | `kit/cut-sense` (`cut sense` in the judge) |
| [edit-better](edit-better/SKILL.md) | Edit Better | Jeff Bartsch | Decide the outcome first, enter late, contrast and simplicity, straight cuts over transitions, music that serves the line, the voice on top of the mix, titles and captions that never fight the speech, a grade that matches; the mix and the grade in more detail in [mix-and-grade.md](edit-better/mix-and-grade.md) | `kit/edit-sense` (`edit sense` in the judge) |
| [grammar-of-the-edit](grammar-of-the-edit/SKILL.md) | Grammar of the Edit (5th ed.) | Christopher J. Bowen | A reason for every cut, the six elements to check at a transition (not the same for every join), jump cuts used on purpose in talking-head work, J and L cuts, pacing, when a dissolve or fade is the right join, continuity and match on action, and the editor's mindset; where it overlaps with In the Blink of an Eye and Edit Better it points there and notes the differences | None of its own: pace, scale and mid-thought cuts show in `kit/cut-sense`; too many transitions and the mix in `kit/edit-sense` |
| [designing-with-type](designing-with-type/SKILL.md) | Designing with Type (5th ed.) | James Craig and Irene Korol Scala | A face for each job, two faces that clearly differ or one family, one word that clearly leads, big letters tight and small capitals open, the lines of a title as one block, short lines broken where the phrase breaks, words on a calm part of the picture or a plain panel; what the print numbers become on a phone in [on-a-phone.md](designing-with-type/on-a-phone.md) | `kit/type-sense` (`type sense` in the judge) |
| [typography-principle](typography-principle/SKILL.md) | Typography Principle | Majid Nawaz | A face that carries the feeling of the line, letters that hold up small on a phone, two or three levels and one lead on every frame, colour on the key word only, short centred lines with room round the key word, the same faces and colours through a series, no fake urgency; the rules it shares with Designing with Type point there | `kit/type-sense` (`type sense` in the judge: two leads, beside the checks it shares with Designing with Type) |
| [visual-design](visual-design/SKILL.md) | Visual Design (Creative Core series) | Jim Krause | A theme decided first, decisive placement inside the app's safe area, one lead each moment, room round what matters, a path for the eye from the face to the words, value before hue, one key colour and one accent among plain colours, no colours that almost match or buzz side by side, one style through the reel | `kit/type-sense` (`type sense` in the judge: two leads, near colours, many colours, same lightness) |
| [the-visual-story](the-visual-story/SKILL.md) | The Visual Story (3rd ed.) | Bruce Block | Contrast and affinity, the seven visual components, space (flat or deep, surface divisions in a vertical frame), line, shape, tone, colour, movement and point of attention, rhythm, the story intensity graph on a 30 to 60 s reel (hook spike, build, climax, resolution), visual economy, and a 26-item component list to walk before you render | None of its own: the agent walks the list before a render; pace and cuts show in `kit/cut-sense` and `kit/edit-sense`; the colours of the words in `kit/type-sense` |
| [graphic-design-bible](graphic-design-bible/SKILL.md) | The Graphic Design Bible | Theo Inglis | The look follows what the reel is for, stopping power in the first second, the title as the picture, one system of faces, colours and layout through a reel and a series, colours and signs read by what they mean, legibility broken only on purpose; ten named looks from design history (Swiss grid to retro digital), each in fonts, colours, title effects and layout Studio can draw, in [looks.md](graphic-design-bible/looks.md) | None of its own: what drifts inside a look shows in `kit/type-sense` (`type sense` in the judge: too many faces, near colours, many colours); [tests/graphic-design-bible.test.mjs](../tests/graphic-design-bible.test.mjs) holds every look to what Studio has |
| [cashvertising](cashvertising/SKILL.md) | Cashvertising | Drew Eric Whitman | A hook word in the first 1.5 seconds, the core desires a hook speaks to (eight people are born with, nine they learn), the viewer's gain before your story, specific over vague, one clear ask at the close with what they get, Comment and one word for the end card, and never a claim the person did not give (no made-up scarcity, deadline, result, guarantee, testimonial or number); what it shares with script-craft points there | `kit/script-sense` (`pitch.cjs`: `warnings` in `studio_plan_video`: hook word, two asks, vague ask, comment what, no benefit, no ask, unbacked claim; the hook's `desires`) |
| [made-to-stick](made-to-stick/SKILL.md) | Made to Stick | Chip Heath and Dan Heath | The SUCCESs checklist, the curse of knowledge, a one-line core (commander's intent), gap theory for hooks and open loops, concrete details over abstractions, the Sinatra test and human-scale statistics, self-interest and identity, three story plots, and a symptoms-and-solutions list; where it overlaps with Cashvertising it points there and notes the differences | `kit/script-sense` (`stick.cjs`: `warnings` in `studio_plan_video`: no concrete or gap) |
| [motion-design-toolkit](motion-design-toolkit/SKILL.md) | Motion Design Toolkit | Austin Shaw and John Colette | Easing and timing between keyframes, kinetic type and masking reveals, Z-space and virtual camera moves, stills in motion for B-roll cards, editing for motion, composition and colour in a composite, sound planned with the motion, and a short workflow brief; where it overlaps with Studio's motion and effects rules, the type skills, Visual Design, The Visual Story and the cutting skills it points there and notes the differences | None of its own: title and effect moves in the kit already ease; a reference's easing family in `kit/motion-match`; music under the voice in `kit/edit-sense` |

## How Studio's agent loads them

Studio finds every folder here by itself, each time it is asked; nothing lists them by hand.

- `kit/video-skills.cjs` reads each folder's `SKILL.md`: its `name` and its `description` (what it covers and when to use it).
- `studio_memory_index`, which the agent calls at the start of every video, lists them under "Editing skills from books", with the files to Read.
- `studio_memory_get { name }` returns a skill's `SKILL.md`, and `files` its other files.
- The chat agent's prompt (`skills/aigent-studio/chat-agent-prompt.md`) tells it to follow the one that fits when it plans or changes the edit, and the skill index (`skills/aigent-studio/SKILL-INDEX.md`) points from what people say ("it feels jumpy") to a skill.
- A book with rules that can be measured has a check in `kit/`. What a draft shows comes back from `studio_judge` as a note (`ok: null`); what the script says comes back from `studio_plan_video` as `warnings`, each also on its line (`sense.rules`, `result: "warning"`). Either way a warning the agent reads, never a flag, so no plan, storyboard or render waits on it.

## Using them in another agent

The skills stand alone: a folder is all an agent needs.

- **Claude Code:** copy a folder into `.claude/skills/` in your project, or into `~/.claude/skills/` for every project, for example `cp -r video-ai-skills/in-the-blink-of-an-eye ~/.claude/skills/`. Claude reads the description and loads the skill when an edit calls for it.
- **Cursor, Codex and other agents:** copy the folder into `.agents/skills/`, or wherever your agent keeps skills.
- **Any agent that reads files:** point it at the folder, for example "Read video-ai-skills/edit-better/SKILL.md before you set the titles and the music."

Outside Studio, skip what is Studio's own: the tool names (`studio_judge`, `set_word_edits`) and the checks in `kit/`. The rules and their reasons hold for any editor.

## Adding a new book

Adding a book needs no code: a folder with a `SKILL.md` is found the next time Studio lists its skills.

1. **Make the folder.** Its name is the book's title in kebab-case: a book called Type on a Small Screen goes in `video-ai-skills/type-on-a-small-screen/`.
2. **Write `SKILL.md`** with this frontmatter at the top. The name is the folder's name; the description, on one line, says what it covers, credits the book, and says when to use it:

   ```
   ---
   name: <the folder's name>
   description: "<What it covers on a 9:16 reel>, from ideas in <Author>'s <Book title>: <its main rules in a few words>. Use when <the moments to read it>."
   ---
   ```

3. **Fill it in.** Credit the book and its author at the top. Put the ideas in your own words (a short phrase is fine; no passages). Keep the rules that change a decision the agent makes on a talking-head reel, and leave out the rest (workflow, folders, mindset, clients). Give each rule its why, and say how it is checked: the check's name, or "None" when nothing measures it. Use plain words and no em dashes. When `SKILL.md` runs past about 300 lines, put the rest in other `.md` files in the folder and link them from `SKILL.md`.
4. **Add a row** for it to the table above.
5. **If the book has rules that can be measured** on data Studio already keeps (`cut.json`, `captions.js`, the words, the plan, or what a draft drew: `shown.json`, `lockups.json`), add a check in `kit/`. When an existing check already reads that data, add the rules to it as new kinds and say in both skills which book each comes from, never a second check of the same thing: Typography Principle and Visual Design added theirs to `kit/type-sense`, and Cashvertising its hook and ask to `kit/script-sense` (`pitch.cjs`). Otherwise make one like `kit/cut-sense/`: a folder with `index.cjs` whose `flags(dir)` returns `{ check, drift, at, end, words: [], what, fix, start }` for each warning and whose `row(dir)` returns one note for the judge with `ok: null`. Say what goes in and out at its top (`In:` and `Out:`), list it in `kit/modules.json`, keep each file under 400 lines, and add one call beside `CS.row` in `kit/studio/judge.mjs`. Its test goes in `tests/` and in the list in `kit/check.mjs`; test that it never holds up a draft.
6. **Run the tests:** `node tests/video-skills.test.mjs` (every folder is found, its name and description are right, it has no em dash and this table lists it), and for a new check its own test and `node tests/module-boundaries.test.mjs`.
