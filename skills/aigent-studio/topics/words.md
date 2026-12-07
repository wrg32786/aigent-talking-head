# Words on screen

Read this when you type the text of a title, or when a word on screen looks wrong.

Each part below works by itself on every draft and render. You only need it to know what Studio already does, and what not to work round.

## Names, letter for letter

- **What happens:** a name is on screen the way they write it, with the same letters and the same dash. Captions and labels keep its capitals too, also in a style where everything else is in capitals; titles in a caps style set it in capitals with its own letters (below). `aigent-os` is never AIGENT–OS or AIGENT OS.
- **When:** on every draft and render. Names come from their messages ("words I use: ...", "X is always lowercase"), their word list and the fixes of the transcript. What they typed last counts.
- **Where:** titles, captions and labels. A B-roll card that sets its words in capitals (key words, the small line over a headline) leaves a name as it is written too. In a scene you build yourself, type it letter for letter.
- **If one is wrong:** `signoff.fixFirst` and the judge's row **names** say which one and how it is written. Type it letter for letter, or leave `text` out of that title. A name Studio did not catch goes in the word list: `studio_set_selections` with `glossary`.
- **If a word was taken for a name and is none:** an ordinary word that now keeps its own letters in every title, such as "Title" from a line about the video. `studio_names` with nothing lists the names of the video, and `studio_names { remove: "Title" }` takes that one back. It stays out, wherever it was learned (their messages, the word list, the fixes of the transcript, an earlier draft), until they write it again as a name. You put one back with `add`. Then draft again: captions and titles are written anew.
- **A title's capitals stay in the title:** a word in capitals that they quote from a title of the draft ("keep AWAY as is" about a brush word drawn in capitals) is no name, so the captions keep their own letters ("while you're away", lap4d). The ask word they set (Comment SUCCESS) and a word in capitals no title shows are still names. One learned before this rule stays in `studio_names` until you take it back with `remove`.
- **Avoid:** another dash, other capitals or a space to make a name "match" the other big words (capitals they ask for are below). When they say a name looks different, change its font or size, never its letters. Take a name back only when it is plainly no name. When it could be theirs, ask first.
- **The word list sets the letters, the caps style the case** (lap4a, lap5e; kit/names.cjs). What: when the reel's titles are in capitals (a caps hero style), a name in a title is drawn in capitals with the letters and the dash of the word list: aigent-os is AIGENT-OS there, eBay is EBAY, also in a title they asked for and where the glossary keeps its small letters everywhere else (lap5e: aigent-os stayed in small letters for four drafts, until the transcript was changed). How: by itself. When they ask for the name in capitals, put it in that title's `text` letter for letter with its dash (`AIGENT-OS`): it stays so in any style, and no small copy of it comes up over the title. When they ask for small letters there, put the name so in the title's `text` with `asWritten: true` in `set_word_edits` and their message as `asked`: only that keeps small letters under a caps style, and the plan check takes it as their answer. The word list's own small letters are no such ask. When: every draft and render. Where: titles; captions keep the name as it is said and written. Avoid: a space for the dash (`AIGENT OS`), capitals nobody asked for on a name in a style that is not in capitals, and taking the name out of the word list or changing the transcript to get capitals: neither is needed.
When someone asks to keep a title exactly as typed, set `asWritten: true`. This preserves case on every line, including ordinary words around a name. Other titles continue to use their look’s capitalization.

- **A name of several words is one name in capitals too** (lap5c d7 and d8; kit/names.cjs). What: part of a longer name that has letters of its own in it ("The AIgent Academy" of "The AIgent Academy on Skool") is that name; as a title's big word under a caps hero style all of it draws in capitals (THE AIGENT ACADEMY), whether the title was typed in capitals or in the name's own letters, and the names check takes it as the name. How: by itself. A title they ask to keep exactly as written gets `asWritten: true` in `set_word_edits` (their words, "keep it as I wrote it"): it is drawn as typed and nothing flags it; typed in small letters without it, it follows the caps style (lap5e). The big word (`hero`) may be any part of the title as written: a name, the stars of a rating (`★★★★★`), or a name with its stars; it need not be a word like 5.0. When: every draft and render. Avoid: picking an odd big word to get past a refusal; and `asWritten` without their word.

## Captions that end where they pause

- **What happens:** a caption ends at a pause or the end of a thought, never on a word that leans on the next one ("with", "with only a", "each one"), never inside a name, and it is there whole, not letter by letter. A title takes the small words along that would be left hanging: a title on "Wavelink Mini" becomes "with only a / Wavelink Mini". What a title says leaves the captions.
- **When:** on every draft. With a reference, the captions are where it has them, in its size and plain style: one caption style for the whole reel.
- **When they want it another way:** "keep these words together" is `set_word_edits` with `together: ["numerous AI agents"]`.
- **Avoid:** changing the transcript to move a break. No commas for that: they are never drawn, and the person would have to sign off again. Do not turn captions off by hand where a title says the same words, do not make captions out of titles, and pick a caption style only when they ask for one.

## Every caption line is drawn, in one color, and reads

- Studio captions the spoken words that titles leave out. It checks the caption ink against the picture and tries a clearer band first. A tight edge shadow helps when the contrast still falls below 3:1.
- **When:** every draft, storyboard and quick preview, by itself (kit/caption-breaks.cjs keeps the mark of a caption that must be drawn, kit/caption-contrast.cjs measures the picture under each caption, kit/text-ink.cjs draws the shadow). A render is measured again after it (kit/legibility.py).
- The edge shadow follows the caption letters.
- **Avoid:** setting captions in by hand as small titles to get them on screen (Loop 4d: 12 of 18 lines were never drawn, the agent placed them as titles with no shadow); a `shadow` or `contrast` of your own on a caption unless they ask, as it switches the measured one off and keeps that caption as it is when the others are grouped again. The measured one is marked `contrastRead` and is no hand edit: a later pass groups that caption with the rest and measures it again.

## A name in a caption takes the captions' case

- **What happens:** where the caption style sets every caption in capitals (karaoke, hormozi, one word unless its case is small letters or as said, kinetic on a pairing that sets its small words in capitals), a name of the word list in a caption is in capitals too, and so is a word the glossary keeps as written: the spelling sets the letters, the style the case (`kit/caption-case.cjs`). Where the style writes captions as said (classic, pill), the name keeps its spelling and the rest is as said. lap5e: "IN The AIgent Academy", every word in capitals but the name. Titles follow their own rule (above, Names, letter for letter).
- **When:** by itself, right after the names pass of every draft and render.
- **Where:** the running captions; the name check takes the capitals.
- **Avoid:** typing a name in capitals into the transcript to get capitals in the captions, and taking a name out of the word list for it.

## Words on a curve

- **What happens:** a curved title sits over the middle of the head, the same on both sides, and no letter stands steeper than 42 degrees. Where there is no room for that at a size people can read, Studio sets the same words straight.
- **When:** only when their reference bends words round the head, or they ask for it. The plan never picks it by itself.
- **Where:** over the head, two to four words.
- **Avoid:** a curve for a change of look, long sentences on it, and turning it by hand (`angle`). Words that stand steep, or a curve that hangs to one side, keep the storyboard from being ready.

## The big word without its full stop

- **What happens:** the big word of a title stands without the full stop, comma or exclamation mark of its sentence (SUCCESS, never SUCCESS.); a question mark stays. **How:** the title that puts the big word on its own line drops it, for Studio's titles, the word they are asked to write (also when that title is built on one that has it) and yours (kit/rules.cjs heroBare, kit/word-edits.cjs). **When:** every draft, by itself; the plan check flags one that is left (`check: plan`, `hero-punct`). **Where:** the big word only; the small words of the title keep theirs. **Avoid:** typing the stop into `text` or `hero`.

## Words that stand over each other

- **What happens:** a short word that says something of its own ("AI", "3", "24/7") is on the line of the big word it belongs to, as big as it is: AI AGENTS is one unit. A brush word is about as wide as the word it lies on. Two big lines are about as wide and share their middle. That is how the references stack: the narrow line is 75 to 100 percent of the wide one.
- **When:** on every title Studio lays out. Give `hero` both words ("AI agents") and no places.
- **Where:** above the head, or where you lock the whole title (`lock` with `at` and `width`).
- **Avoid:** setting `at` and `size` on single words to build a stack. A small piece on top of a big word, or a line off to one side, keeps the storyboard from being ready.

## A stack of three lines, and the small line

- **What happens:** three lines with no big word named are set as the reels stack them (ABSOLUTE / BIGGEST / GAME CHANGER): every line in the heavy letters of the big word, a shorter line bigger so all are about as wide, the middle one in the color of the brush word. A line beside a big word is a small clean line of capitals in the same family (MICROPHONE under GOOD), in the color the look has for it. No small plain lowercase text in a title.
- **When:** every draft that takes its look from a reel. A stack: `text` with two `|` and no `hero`, for three things that belong together, each line a word or two ("newsletter|never|missed a send"). A small line: `text` with one `|` and the big word as `hero` ("Wavelink Mini|for internet").
- **Where:** above the head, as wide as the frame lets it. The third line may stand behind the head when they picked that.
- **Avoid:** a size, place or font of your own on a word of a stack (it is then no stack, and a small word comes out small and plain), a `hero` on a stack, and more than five words to a line.

## A brush word over a bold word

Use `titleStyle:italic-over` for one or two titles where the word after the bold phrase carries the feeling. Put it above the head with enough room over the hair or cap. The head stays in front wherever it meets the title. On a tight close-up, choose a title without a brush word.

Studio chooses the first substantial word after the bold phrase. It includes a preceding small word if both fit across the bold line. The judge credits small words left out of that title. Let the layout fit the words together. A long bold phrase can wrap at a word boundary.

The measured references put CREATION across the foot of CONTENT and the thinner AFFORDABLE across GOOD with MICROPHONE below. Their brush reaches about 40% of the bold word’s height. The judge compares brush ink against the look’s reach or the share requested with `over`. It also checks each crossed letter. At least 65% of its height must remain clear, whatever brush size was requested.

When someone asks for a bigger or smaller brush word, set `over` on that title in `set_word_edits`. It takes a height from 0.3 to 0.9 of the bold word. The requested size still has to leave each crossed letter readable.

Studio targets 90% of the crossed line’s cap height for emphasis, measured with a capital H in each face. It aims to span the shorter bold line. An emphasis word that would shrink below 80% gets a line below the bold phrase. A secondary brush with a detail line can use the compact size from the look.

The judge flags emphasis below 80% cap height, strokes under 9 px at 1080 wide or under 12% of the emphasis capitals, and a brush colour too close to the bold word. It flags an overlaid line wider than 112% of the bold line, or narrower than 70% when its letters are also under 60% as tall. A tall, short word like NOW over SUCCESS can read well. Each flag must persist for a quarter second.

- **The last frame holds under the ask** (lap3c; kit/take-end.cjs). How: when the take ends right after the ask and they want it to stand (about 2 s), set `hold` (seconds, 0.5 to 6) on the ask's title in `set_word_edits`; the picture's last frame stands under it. Under an end card the last frame holds by itself. When: they ask, or the closing title gets cut short. Avoid: a hold with no title over it, which reads as a frozen video.

## Only the titles of the plan

- **What happens:** once they said yes to the plan, the titles of the video are the ones in it. The draft leaves out every title it would make by itself (in Loop 4c that was BACK HERE, from the look), and the words of such a line get a caption.
- **When:** every draft after their yes to `studio_plan_video`. A line the plan leaves plain has captions only.
- **Where:** a title they ask for later goes on its words with `set_word_edits` and `asked`: the id of their message. One you want yourself goes in the plan first: plan again, tell them, wait for the yes.
- **Avoid:** a title on words the plan has none on, without `asked`. The storyboard names it, "a title that is not in the plan they said yes to", and is not ready until it is out or asked for.

## Word clusters from a kinetic reel

- **What happens:** when most titles of a reel come in with a move (Studio measures it on the reel's frames) and they picked its word clusters, the plan has clusters by itself: a third as often as the reel, on one line at least. What they say after its number on the list goes with the pick (`kit/studio/pick-said.mjs`): "1 but only 2 or 3 words at a time" is one line, a phrase of 3 words at most that leads up to its big word, and the plan asks for no more (lap5e: Studio dropped those words and refused the plan until two lines had piles). Each is a short phrase whose words come on one by one, in mixed sizes, with one big word: the words before it stand as one line right on top of it, the words after it stack together round the head, never one small word alone in a spot of its own (lap5e: "set" and "the" each took a spot far apart round the head). It takes the place of the plain title of its line, so there is still one idea to a line.
- **When:** every plan and draft that copies such a reel. A plan with fewer is not saved, and a draft with fewer has a flag, "titles that stand still", with how many lines need one.
- **Where:** on lines of four words or more, spread over the video, never on the opening or the ask. `titleBuild:cluster` on the phrase, its big word as `hero`: each word on a spot of its own beside the head, above it or across the shoulders, off the face and inside the safe area. Where the reel's clusters were picked, a draft makes every `titleBuild:pile` a cluster too (kit/word-clusters.cjs), but for a pile whose words were placed one by one (`set_word_edits` words with `at` or `place`), which keeps those places: in Loop 4d the plan had piles and every title stood at the top, while the reel has 65 percent of its titles off the top (motion-match, `low`). Words said before the big word are one line right over it, a tight group up to three of them (`kit/overlay.html` cluster).
- **Avoid:** one cluster for the whole video, turning a cluster into a normal title to make it "cleaner", and sending the list of their picks again with the clusters left off: that is refused. When they find it too busy, they unpick it (`studio_effect_pick`).

## No caption that flashes by

- **What happens:** a word or two left over next to a title ("I spent" before TWO WEEKS), or the start of a phrase whose end is the title ("with only a" before WAVELINK MINI), is read with the title: it becomes its small line, also over B-roll. A one-word caption next to another caption joins it. Studio does this on every draft and render.
- **When:** you type the `text` of a title yourself and leave out words that are said right before or after it. You do not have to add them.
- **Where:** the small line stands over the big word when it is said first, else under it. The word they are asked to write (the call to action) takes no small line.
- **Avoid:** adding caption words by hand to cover them, and splitting a phrase so that three words stand alone over a cutaway.
- **No hole in a caption:** a word lifted into its own title stays out of a caption only at the caption's edge, where it still reads ("build our" before CONTENT). In the middle of a caption it stays in: "We teach this and more" under TEACH, never "We this and more" (lap5d; kit/caption-breaks.cjs keepWhole, by itself whenever captions are grouped round the titles or a blink is joined to its neighbour). Avoid taking the word out by hand with a card edit to make the caption shorter: say the shorter line, or let the title carry the phrase.

## Where text may stand

- **What happens:** titles, captions, logos and cards stay out of the bars and buttons the app draws over a video. On Instagram Reels, the app unless they name another, nothing starts higher than 250 px from the top of a 1920 tall frame or sits in the lowest 430 px, and nothing low on the right ends under the like and comment buttons. Studio moves or shrinks what would, on the storyboard, the quick preview and the render alike.
- **When:** every draft and render. The numbers of each app, how to name another app or a paid ad, and what the checks say are in [safe-areas.md](../safe-areas.md): that page is the rule, this is only where it meets the words.
- **Where:** nothing to set. A title you `lock` stays where you locked it, so lock it inside that room. A title whose words you placed one by one (`each`) keeps its places too.
- **Avoid:** a `lock` or a word's `at` above 0.13 or below 0.77 of the frame's height, and telling them a title is "at the very top": the top belongs to the app.

## The head is in front of the words

- **What happens:** whenever a word of a title lies on their head, the head and the hat are in front of it: Studio draws that title under the cut-out person, in the storyboard, the quick preview and the render alike. Legibility comes first. A title moves off the head instead, up over it, beside it or under the chin, when the head would hide a word of three letters or fewer, the whole first letter of a word, more than 12% of a small word (one under half as tall as the biggest of its title: MINI under WAVELINK in Loop 4d lost "ni" while the title lost 2%), or more of the title than the reels this is taken from hide (22%, `cut.json` `behindMax`). A big word may lose more, as the brush word HERE across a cap does in the reels. A caption never goes behind a head: it moves off it. On a split screen (`place: "top"` or `"frame"`) the head breaks out of the lower half and stands in front of the edge of the page or clip above it, in the previews too.
- **When:** by itself, on every draft, and only where a word meets the head: a title that is clear of it stays in front as it was. Never while B-roll covers them, because there is no head then. Nothing to pick and nothing to call. It needs the cut-out of the person (`npm run effects:setup`): without it nothing can go behind a head. A title that could not be read there still moves off the head, the rest stays in front of it, and Studio says so in the log.
- **A tall hat counts:** the top of the head is measured on the picture (`kit/head_top.py`, from the cut-out, twice a second), not guessed from the face, so a cap or a tall hat is part of the head. A brush word under a big word stands above the hat, or goes behind it. Loop 4e: at camp MISSED sat on a tall hat because the head was taken to end where a bare head does.
- **Where:** everything stays inside the safe area of the app ([safe-areas.md](../safe-areas.md)). On a close shot a title may reach down onto the hair and tuck behind the head instead of shrinking. Tall titles still have no room there: sit further back, or keep them to two lines.
- **Avoid:** a `lock` or places of your own (`each` with `at`) that put a title on the head: it goes behind the head where it is, and "a word that lies on the head, or is hidden behind it" keeps the storyboard from being ready when too much of it is gone. `layer: "front"` in `set_word_edits` puts a title in front of everything else, never of the head: the answer says so (`layer`), and the storyboard says where it ended up; check it there before you tell them it is fixed. Do not take a title's `layer: "behind"` off to "fix" a word on the head, and do not move a title on purpose to get it behind the head: that is theirs to pick from the reel ("the line behind the head"). `headFront: false` in `captions.js` switches it off for one video; do not set it to get round a flag.
- **How it is made, and why this way:** the rule is `kit/head-front.cjs`. The page (`kit/overlay.html`) asks it during the layout pass and reports the titles that went behind (`layout.json` `head`); `kit/reel.cjs` and `kit/studio/quick-render.mjs` add those times to the person mask; `kit/word-checks.mjs` runs its check on every frame. Looked at before it was built (2026-12-05): `cloofsiu/text-behind-subject` (MIT, but built on ultralytics, which is AGPL: SAM 2 every few frames with optical flow between them, the shape `kit/mask.py` already has), `jacob6re/text-behind-subject` (an agent skill with no license, Apple Vision only), `RexanWONG/text-behind-image` (AGPL, pictures only), RobustVideoMatting (GPL-3.0), MatAnyone (not for commercial use), MODNet and SAM 2 (Apache-2.0). None decides when a word goes behind a head or whether it can still be read, and the kit already cuts the person out: rembg with BiRefNet lite (MIT) for the render, the MediaPipe selfie segmenter (Apache-2.0) for the previews. So the cut-out is reused and only the rule is new.

## Titles that move like the reference

- **What happens:** Studio measures on the reference's own frames how many of its titles come in with a move, and where they stand. Yours get the same share: some rise or slide in, some stand across the chest with the rest of the phrase as a small line, the others stay above the head. Still one clear title at a time. What else moves there (a ring of words, a circle that closes, a curve) is in the plan, once each, and the draft has its flashes and zooms on the cuts.
- **When:** every draft that copies a look. The plan says what it took over in `carried`. A storyboard where every title stands still has a flag, "none of the titles moves", in `fixFirst`, and the judge has "title motion".
- **Where:** one title only: `effect` with `entrance:stagger-rise`, `entrance:slide-left` or `entrance:pop-zoom` in `set_word_edits`. `lock` keeps a title where it is.
- **Avoid:** taking all of it out for "less is more": that means fewer and cleaner, not still. When they do not want a ring or a flash, they unpick it (`studio_effect_pick`), and it stays out.

## An empty entry in the captions

- **What happens:** an entry that says nothing in the captions of a draft (`null`, `{}`, a gap between two commas) is left out wherever the captions are read. Every step of a draft and of a render, the storyboard and the page that draws the words work as if it were not there.
- **When:** by itself, on every read. The first step that writes the captions leaves it out of the file too.
- **Where:** the captions file of the draft. You never write that file: titles, graphics and cuts go on words with `set_word_edits`, and a card is changed with the card tools.
- **Avoid:** putting an empty entry in to hold a place, or to switch a title off. Leave the title out of the word edits and draft again.

## Words land on the voice

- **What happens:** every word on screen (captions, titles, graphics, B-roll on its words) comes on when the word is heard, measured on the audio (`kit/word-onset`): the first word of each phrase on the first sound after the pause (the transcript gives it the pause, up to half a second early), a word inside a phrase where the voice rises after a dip, held to 0.1 s earlier or 0.25 s later than the transcript, and each one 0.06 s before its sound, on a frame, because a word that starts on the very frame of the sound reads late.
- **When:** by itself, on every draft, quick preview and render. The transcript's own times stay in the transcript.
- **Where:** the one clock of the video (`kit/spoken.cjs`): captions, titles and graphics put on words, the storyboard and the B-roll that follows its words when pauses are trimmed all read it.
- **Avoid:** moving the voice to fit a word (it is never moved: the cuts keep their own rules), and timing a word by hand in seconds: put it on its words (`set_word_edits` with `say`), so it lands on the onset.

## The reel opens on its big word

- **What happens:** when the first title of the reel starts on a later word of the hook (lap5d: CONTENT COURSES REELS began on "content" at 0.7 s, so the first 0.7 s had only a small caption), it starts at 0 and its first word stands landed on the first frame, with no flicker; the words after it still come as they are said (`kit/word-onset/hook.cjs`). The word keeps the time it is said, so the captions do not write it again and the judge does not call it early.
- **When:** by itself, last of the passes of every draft and render, when the first title starts in the first 2 seconds and has the times of its words (a title put on its words always has them; one typed with no times would show all its words before they are said, so it is left alone).
- **Where:** the first title only. Left alone: a title the person locked, pinned or edited on a card, and a reel whose `captions.js` says `"hookWord": false` (set it when they ask for the first seconds without a big word).
- **Avoid:** putting the words said before the title into it to fill the start, and pulling a later line's title forward: a first title past the first 2 seconds is not the hook.

## The bold word of a caption line

- **What happens:** in kinetic captions each line has one bold word, set in the big face: a number or a price, the word they should comment ("Comment DOORS"), a name, the question word of a question ("WHAT does it cost"), a "not", the action (build, pay, spent), else the line's longest word that is no small word, and a word of the video's point before a plain long one (`kit/script-sense` caption-hero). Small words such as then, before, while, because, really are never the bold one. A line of one or two small words with nothing to stand out joins the line before it, so no filler gets a big line of its own.
- **When:** by itself on every draft with kinetic or one-word captions.
- **Where:** the caption lines. A title has its own big word: the line's hero (topics/script-sense.md).
- **Avoid:** making a title of a line only to bold another word: put the title on the words that carry it, with `set_word_edits`.

## A short lockup lands at once

- **What happens:** a caption line of two to four words that is a price or a number with its thing ("$9 a month"), an ask with its code word ("Comment DOORS") or a phrase in quotes comes on as one stamp on its bold word's onset and stays up at least 0.45 s, so it can be read. The next line waits for it, or joins it when waiting would leave it under 0.5 s (`kit/land-together.cjs`). Every other line comes on word by word, as said.
- **When:** by itself with kinetic and one-word captions.
- **Where:** caption lines. Titles keep their own timing.
- **Avoid:** quoting a long line to make it land at once: it only works for two to four words, a longer line keeps its words as said.

## Key words only in fast talk

- **What happens:** with kinetic captions and talk faster than about 3.3 words a second, each caption line shows its main words and leaves the small ones out (`kit/key-words-only.cjs`). Question words, numbers, names, a "not" and the bold word always stay, a line keeps at least one word for every 0.6 s it is up, and a line of only small words keeps its longest. The subtitle file (.srt) keeps every word, and the draft's log says what each line dropped.
- **When:** by itself on a draft with kinetic captions when the talk is that fast. A style or Reel.md that says `caption-words: key` turns it on at any speed, and `all` keeps every word.
- **Where:** the captions on screen only, never the .srt.
- **Avoid:** telling them words are missing from the subtitles: they are only left off the screen. When they want every word on screen, a caption style that is not kinetic shows all of them.

## No shadow when they say no shadow

- **What happens:** when the person asks for no shadow (Reel.md Style `caption-shadow: none`, the reel flag `--caption-shadow none`, captions.js `captionShadow: "none"`), no caption and no title has one: kinetic lockups, their small words, phrase titles and the one-word style alike (fleet 2: Will asked twice and the titles kept theirs). The rule is one place, `how()` in kit/text-ink.cjs.
- **When:** every draft, preview and render. Two things still win over it: a moment the legibility pass found under 3:1 (`boost` in captions.js) gets a minimal shadow so the words can be read, and a title's own `shadow` (or a shade pinned to a word with `set_word_edits`) is drawn as it says. Words on a colour card never have one.
- **Where:** every word of the reel. A graphic's own drop shadow (a card, a panel, a sticker plate) is part of the graphic and stays.
- **Avoid:** a glow or an outline to make up for it (they asked for clean letters). When a moment cannot be read without one, say so and offer the boost, or a calmer spot.

## Hard-to-read words: worked out again on every render

- After a render, Studio measures each caption word against the surrounding picture. It applies a tight edge shadow to low-contrast spans, padding their timing by up to 0.3 seconds within the shot. Each render measures its own spans.
- **When:** every render that is not a quick one, by itself. When the person turns it off (Text and graphics, "Make hard-to-read words easier to read", or `studio_set_selections` with `boost: "off"`), the draft and the render both get `--no-boost` and the moments are cleared (fleet 16: only the draft got it).
- **Where:** caption words over the picture. Words on a colour card are never measured.
- **Avoid:** writing `boost` into captions.js by hand or carrying it from another build: it is measured on this render's picture. When a moment still reads under 3:1 after the edge shadow, move the word, change its colour or pick another shot.

## A caption in the ink that reads, scene by scene

- **What happens:** every caption line is cut at each cut of the picture under it (a seam of the take, the edge of a B-roll insert) and each part is read pixel by pixel: the ink has to stand at 3:1 or more against four fifths of the picture behind the words (the 20th percentile, kit/band_ink.py), not against their average colour (fleet 19: an orange word passed on a red and orange painting and could not be read). Where the look's ink fails, our own look turns to the dark ink the overlay has for a light backdrop (captions.js `inkDark`); where no ink reads, Studio tries a clearer band, then a tight edge shadow. A line whose parts want different inks is split at that cut, each piece with its own bold word, when each keeps two words and 0.75 s; else its ink turns at the cut (fleet 4). On a split, the captions are read on the B-roll in the panel (fleet 20: a bright panel under the caption band).
- **When:** every draft, storyboard, quick preview and render, by itself (kit/caption-scene-color.cjs through kit/caption-contrast.cjs). The render check (kit/legibility.py) reads the finished frames the same way.
- **Where:** caption lines over the take, full B-roll and the split panel. A pill has its own plate. A reel that copies a reference keeps its own colours: a clearer band and a tight edge shadow preserve the palette.
- **Avoid:** setting a caption colour by hand to get it read on one shot: it holds for the whole reel. Do not join a split piece back to its neighbour across the cut.

## The 4:5 Feed version lays its words out again

- **What happens:** the 4:5 (and 1:1) version is laid out inside its own frame: every title, caption and sticker is moved (and shrunk to no less than 60%) to stand inside that frame's safe rect and off the face. Two things kept it from holding (fleet 10): a sticker or title that reached past the edge of the frame was measured by the part that showed, so it was moved in too little; the layout pass now measures on a canvas with a margin round the frame, so it is measured whole. And a slam title lands lower and then rises to its place: it now lands no lower than the frame's safe bottom (kit/safe-fit.cjs `land`), so in the Feed frame it never lands under the crop.
- **When:** every export with a frame of its own (`--export feed45`, `square`, Studio's 4:5 size), and every 9:16 render too (the same pass, the frame being the whole reel).
- **Where:** captions, titles and stickers. A takeover (a card that fills the frame) keeps its place; a title they locked stays where they put it, and `npm run verify -- --export` says in plain words what it covers.
- **Avoid:** placing a title by hand outside the frame to "slide in": it is moved in. Build anything for the Feed after the 9:16 is right, not before: the Feed version is laid out from it.

## A lockup's words keep their ink apart

- **What happens:** the small words of a lockup (a script line under or over the bold word, or beside it inline) never lie on the bold word. While the lockup is built, every word is measured as ink in its own font, with its descenders and the tilt it is drawn at, and a partner line that touches the bold word moves away a little at a time until it is clear: down for a line under it, up for one above, out to the side for an inline one, with at least 0.12 em between an inline script and its bold word (kit/lockup-rules.cjs; fleet 56: "and the answers" lay on STOP SOUNDING; fleet 35: "with youLIVE"). One that cannot get clear in the room it may move is counted by the text check (`textcheck.json`, `npm run verify`), so it is said, not hidden.
- **When:** every draft, preview and render, by itself, for kinetic caption lines and titles drawn as lockups.
- **Where:** the parts of one lockup against each other. Words of two different things on screen were already kept apart by the layout pass. A brush word laid over a bold one on purpose (`stack: "italic-over"`) is a design of its own and is checked by kit/brush-check.cjs.
- **Avoid:** fixing a touching pair by hand with a negative drop or a bigger tilt: give the line more room (a smaller partner, a stack) instead.

## See-through on the bold word only

- **What happens:** a lockup can draw its bold word a little see-through while its small words stay whole: captions.js `lockup.heroAlpha` (0.2 to 1; Will's two-doors ad used 0.9), and `lockup.partnerAlpha` for the small words if a look wants them lighter (fleet 45: "I don't notice the slightly opaque text, only the big bold should have it"). Both are 1 unless the look sets them (kit/lockup-rules.cjs `alpha`).
- **When:** every draft and render, for kinetic caption lines and titles drawn as lockups.
- **Where:** the bold word (or the small words) of the lockup; its shadow and glow fade with it.
- **Avoid:** below 0.8 on a busy picture: the words stop reading. Never on a word the person must read to act (the ask, a price).

## The face track keeps no misread, and one cleaned by hand stays

- **What happens:** the face keep-out is read off the picture eight times a second (kit/facezone.py). A box far bigger than the faces around it (more than 1.8 times as wide or as tall as the median of the recent good ones), or whose top is in the lowest third of the frame, is a misread when it lasts under a second: the face before it stands in, and the build log says how many were held (fleet 18: three chest-sized boxes pushed the captions up). One that lasts is a closer shot and stays. A track somebody cleaned by hand is theirs: put `"hand": true` at the top of build/facezone.json and no draft or render writes over it while the cut's picture is the same (fleet 21). When the picture changes it is read again, and the hand track is kept beside it as facezone.hand.json.
- **When:** every draft, quick preview and render that reads the face. A face read before this rule is kept until the picture changes.
- **Where:** the zone the layout pass keeps captions, titles and stickers off, and the face check.
- **Avoid:** cleaning the zones in captions.js (`faceTrack`): it is written from facezone.json on every build. Do not set `hand` and then change the cut expecting the old track to follow the new picture: it does not.

## A line beside the head, sized from the face then

- **What happens:** a caption or title placed left or right of the head is sized from the face over its own seconds (the face track), not one fixed head box for the whole reel, and a caption there may grow to three times the caption size where the room allows (kit/place-side.cjs; fleet 24: it was capped at about 99 px). A line that would be drawn under 60% of the size it has in its own place goes to the chest band instead (fleet 40: "LIVE CALLS every week" became a 320 px sliver), and layout.json says so for that line (`place`: asked, drawn, share).
- **When:** every draft, preview and render, by itself, for titles and kinetic caption lines with `place: "left"` or `"right"`.
- **Where:** beside the head, on the side that has the room then; else the chest band under the chin.
- **Avoid:** asking for a side with a long line: give the side a short line (one to three words) or let it sit on the chest. Do not shrink the words by hand to force it there.

## The layout says what it moved and hid

- **What happens:** every time the layout pass hides a line (with its seconds), moves a word or graphic more than 40 px or to under 85% of its size (how far, which way, why), or sends a side line to the chest band, the render log prints one plain line for it, and `npm run verify` lists the same lines (kit/layout-report.cjs; fleet 41: "people TYPE" was hidden for 1.3 s and a title jumped 290 px, and the log only gave counts).
- **When:** every render and verify, by itself. The count before the lines is their number.
- **Where:** the render log and the verify report; layout.json keeps the details.
- **Avoid:** reading a moved or hidden line as done: say it to the person in plain words, or fix the cause (move the graphic, shorten the line, pick another place).

## A graphic is never slid onto the face

- **What happens:** when the frame's safe area (an app's bars and buttons, a 4:5 crop) would slide a graphic onto the eyes, the layout pass turns that move down and finds another: the graphic shrinks where it stands, else goes to the other side of the face, else under the chin, no smaller than 60% (kit/safe-fit.cjs `offFace`; fleet 30: a scene past the Reels safe edge was slid 191 px left onto the face). When none fits it is left out for its seconds. The render log says which (see "The layout says what it moved and hid").
- **When:** every draft, preview and render with a safe frame, by itself.
- **Where:** stickers, cards, scenes and every other graphic; words have their own face keep-out.
- **Avoid:** placing a graphic at the frame's edge beside the face: size it inside the safe area to begin with.

### Timing a word pile

In a pile or cluster, a small opening word waits until another word can stand beside it. In “on the wheel,” *on the* can appear together before **WHEEL**. In “the wheel,” *the* appears with **WHEEL**. The big word keeps its spoken onset. This applies automatically in the preview and render, including when a word has its own delay.

The supporting words and the big word clear together at the longest hold in their group. In “shape the clay,” *shape the* stays together through **CLAY** even if *shape* has a shorter hold. Studio reserves room for that shared hold when it lays out the pile. A small word with its own position still shares the exit.

### Colour and placement in a word pile

A pile with one big word groups the opening and trailing words in short centred lines around it. Studio measures the full group against the face, the app’s safe area and other text before revealing the words on their own beats. For a reference look, small title words and running captions share the selected caption colour unless separate reference samples establish two colours. A colour assigned to an individual word takes precedence.

### Whole words during title entrances

Each title word arrives whole. A stagger or drop moves the word on its beat, and a typing title advances the caret by complete words. A slide fits the moving letters inside the frame. The text check compares each readable draw with the intended word before combining frames for the timing report. A fragment on even one frame appears in the storyboard and render judge with its time.

### Opening lists

A built list reserves one row for each named item. Studio shows the entire first item on frame zero when the list opens the reel. Later rows join on their spoken words and remain visible together. Spoken introductions and connectors use the small caption style. Lists later in the reel start on their first item’s spoken onset.

For a list that starts on the first frame of a take, put `fields.anchor: "take"` on the built list. Use `"cut"` for the start of its edit segment or a zero-based frame number for a specific frame. The first row appears there and the other rows join on their words. Keep the spoken introduction in the small captions. The plan and judge flag a first row repeated in nearby titles.

A title ends before the first frame of the next shot. To deliberately hold a title over that cut, set `fields.carryOver: true` on its plan fire. A list requested from the cut holds across edits within that take through its last planned row. The render judge reports even a single leftover title frame.

When a hero takes a word out of a caption, Studio matches its spelling and timing. A printed number can cover its spoken number. A different word on the adjacent frame still needs its own caption. Studio fills uncovered words again after title timing settles, before drawing the storyboard or render.

The whole opening headline should read by about 0.3 s, including a headline beneath a small lead-in. Studio brings those words forward together and keeps their spoken times for caption matching. Set `fields.hookWord: false` on the opening title when the person wants the later spoken entrance.

When a headline names a full spoken phrase but its cue names the emphasized word, Studio matches the phrase around that occurrence. Each timed word enters independently, including small words leading into a pile. The judge compares the title ink's first frame with each spoken onset and flags lateness over 0.05 s.

Named phrases keep the headlines chosen in the plan. Reel-wide headline fill defaults to off, including when copying a reference with steady headlines or word piles. To enable it explicitly use `studio_set_selections` with `pace: { headlineFill: true }` and draft again. Studio can enlarge a complete existing caption after checking its words against consecutive transcript occurrences. On each frame the full line must read in order, clear the tracked head and fit the export bounds. A title, insert, hidden interval or scene cut reserves that span. A failed check keeps the ordinary caption.

When bold headline words wrap onto multiple rows, Studio leaves at least 14% of the adjacent cap height between the ink boxes. A brush accent gets a separate band with at least 18% clearance from the adjacent row. Both gaps scale with the fitted type.

A camera effect can move the face after the base take has been framed. The preview and effects render use the crop actually applied on each frame, including the peak of a push during a title. The title layout uses the face and crown over its full hold when it chooses a band.

Spoken titles restart on the frame of a picture cut, including both ends of a full-screen insert. Each shot keeps its own words through their spoken ends. Studio samples the cropped insert for faces and foreground detail to place its title. A planned list or an explicitly requested carry can span a cut.

Consecutive titles in one spoken sentence share a placement family. The outgoing title holds until the first incoming word lands. Small lead-ins can overlap briefly, and the next headline replaces the previous one on its cue. Sentence punctuation, a pause or a picture cut starts a new placement.

If a small caption fails contrast, Studio tries nearby reading bands across the line. A tight edge shadow is the fallback. The judge flags broad caption backing.

The judge’s **caption word order and coverage** row matches drawn words to timed transcript occurrences, including those carried by authored headlines. It reports missing words, duplicates, reversed words and captions that cross a sentence boundary. The target is 100% coverage with each word visible once in order.

### Opening, payoff and CTA size

For a move off the speaker’s head, give the opening hero a position alone. Leave its width and word sizes automatic. Studio tries the opening cap height on two sky lines and checks the crown across the hold. A saved width or explicit word size remains an authored choice.

For a brush payoff, choose the brush role or face and give the words their spoken times. Studio fits the setup and accent together and clears the preceding setup at the payoff onset. Place the CTA key on its own line. Studio measures it against earlier headlines in the posting frame. The render judge reports the opening height, brush dominance, setup handoff and CTA rank, including disagreements with authored sizes.

### Spoken lists and captions at a cut

Place list items on their spoken nouns. Studio reserves the finished layout from the first noun, reading across a row or down to the next. The short lead-in sits near its noun with room between the two lines. Explicit item positions are kept and their reading order is checked on export.

A word crossing a shot change belongs to one shot. A short outgoing fragment can start on the incoming picture so the viewer reads it once. Captions absorbed by automatic headline placement return to their own mixed-case line. Over page and image inserts, the small caption gets a fitted contrast backing. The render judge checks the full list together, repeated words at cuts and a minimum 4.5:1 caption contrast on the encoded card.

For “move it off my cap” or “separate these rows”, send `geometry: "position"` with the new anchor. Studio refits the letters, wrapping an opening claim before shrinking it. Use `geometry: "exact"` when the editor specified a width or letter size on a planned title. Keep supporting words in reading order with their headline. A separated brush payoff can span a wider line than its setup. A short brush beat in a continuous phrase can borrow frames from the following title to hold for 0.45 seconds.

A multiword opening hook arrives complete on frame zero. A position-only move preserves the spoken word times and the hero’s target cap height. Studio reserves camera headroom for the stack. During a spoken list, each noun joins at its onset and holds until the shared exit. The lead-ins share a baseline outside the complete list, including rows still to come.

A pinned brush payoff keeps its anchors and uses measured letter height to distinguish emphasis from setup. If its ink crosses the tracked head, Studio moves the group together and fits it to the available space. A short caption starting on a cut can finish its eight-frame hold before the brush lands. The export judge checks the opening, list clearance, noun holds, payoff size, head clearance, spoken-word duration and the 4.5:1 caption contrast floor on cards.
