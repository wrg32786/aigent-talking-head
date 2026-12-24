# Studio

Studio is a local web page over the kit. Drop in your footage, say if a video you like should guide the edit, pick the picture, the text and the sound from visual menus, then draft, review and render. It runs on your computer, needs no account and no cloud, and drives the same engine as the CLI and the MCP server.

```
npm run studio
```

That starts Studio on http://127.0.0.1:4757 and opens your browser on its chat page, where you make the video by talking to your agent: see [chat-first.md](chat-first.md) (and [motion.md](motion.md) for animations). This guide covers the step-by-step page, which is still there at http://127.0.0.1:4757/classic with no link to it, and what both pages share. `--port <n>` picks another port, `--no-open` skips the browser. Never used a terminal? Run the one-line installer in [Setup](#setup-without-a-terminal) and double-click the "Talking Head Studio" icon it puts on your desktop.

![Studio on a laptop in dark: the step dots (six in this older picture, eight now) with Cut open, Your edit across the top, the Pieces sorted by what each line does, Ask my agent next to Look, and the chat with Claude Code](studio/desktop.png)

![The same Cut step in the light theme](studio/light.png)

**Three tabs** sit in the top bar (being built on the `studio-wizard` branch, see [specs/studio-builder.md](specs/studio-builder.md)):

| Tab | What it holds |
| --- | --- |
| **New video** | The steps below, for the video that is open. From another tab it takes you back to your video; clicked (or Enter or Space) while you are on your video it opens the same New video popover as the **+** |
| **Teardowns** | Break down a video you like (paste a link or upload a file), the **Look library** (the looks you saved, each with **Use in this video** and **Use for a new video**) and the **Template Library** (templates from the builder and the starters that ship with the kit). Teardowns stand alone: no video name is needed and the open video is not changed |
| **Recording** | Film yourself with **Record now**, your Scripts and teleprompter, and **Your recordings**: every take from every video, newest first, each with **Use in this video** and **Use in a new video** |

A take you film before any video is named waits in a holding folder (`inbox/studio/_recordings/`) and joins a video from **Your recordings**. **Use in a new video** starts a fresh video (keeping your look) with that take as its footage. A take from the holding folder moves into the video; a take from another video is copied, so that video keeps its footage. Links: `#tab=new`, `#tab=teardowns`, `#tab=recording`. API: `GET /api/recordings`, `POST /api/recordings/use { file, newVideo }`.

Eight steps under **New video** (1.28.0): **Start**, **Cut**, **Picture**, **Text and graphics**, **B-roll**, **Music and sounds**, **Review**, **Render**. The steps you see come first, sound has its own step, and the last two check the edit and make the video. A step in the bar shows a check only once you have been to it and it has something in it, so a look or a teardown never marks Picture or Text done before you have seen them. Each one is its own screen with Back and Next at the bottom, and a step shows a check when it is done.

| Step | What you do there |
| --- | --- |
| Start | Add your footage or use a recording, and say what should guide the edit: just your footage, a video to recreate, or a look to copy |
| Cut | Say what the video is for and what to make, then go from the raw take to the best lines to the clips you keep |
| Picture | Pick one Look, then color and finish, motion, transitions and layout |
| Text and graphics | Captions and titles, fonts, graphics, and your own words and logos |
| B-roll | Fill the spots of the draft with clips, cards and screen recordings |
| Music and sounds | The music, the sound effects and the pace |
| Review | Draft, then check what we picked and why |
| Render | Make the video, compare it with the original, and post it |

Two steps have a second view, behind a small switch above the step. **Start** has **Highlights** (for a long talk). **Render** has **Post** (Buffer drafts, see [posting.md](posting.md)).

**Old links still land.** Before 1.28.0 Studio had six: Footage, Cut, Look, B-roll, Finish and Post. A link or bookmark with an old name opens the step that holds the same thing now:

| Old link | Opens |
| --- | --- |
| `#step=footage` | Start |
| `#step=highlights` | Start, Highlights view |
| `#step=look`, `#step=style` | Picture |
| `#step=reference` | the Teardowns tab |
| `#record` | the Recording tab |
| `#step=finish` | Review |
| `#step=render` | Render |
| `#step=post` | Render, on Post |
| `#menu=<layer>` | the step that owns the layer, with that layer open (`#menu=music` opens Music and sounds, `#menu=captions` opens Text and graphics) |

**Your edit.** One quiet line above every step after Start says what you are making (one reel, clips, plain clips; the aspect), from what ("our N best lines" when they are our pick, "your N lines" when you chose them, or the whole take), the look and the b-roll spots, and the sound once you change it. The one Next button is in the bar at the bottom. Click a part to open its step: the look opens Picture and the sound opens Music and sounds. With a reference in use the look part says `Recreating <name>` or `The look of <name>, your words`. When you change your pieces after a draft it says so. Agents read the same thing with `get_edit` (`GET /api/edit`). The chat sits on the right (behind the chat button on a phone). Dark is the default; switch to light with the sun button or in Settings.

![Studio in the light theme, the AIgent cream with deep teal: the Cut step](studio/light.png)

## What you can do

1. **Start.** Drag clips onto the page or pick files (mp4, mov, m4v, webm, mkv), or paste a public Dropbox or Google Drive share link or a plain video URL (see [Footage from a link](#footage-from-a-link)). They go to `inbox/studio/<job>/`. An assistant can also point the session at a clips folder (`clips` in `studio_set_selections`, refused when it has no clips.json), reorder or drop files (`footage`: the paths from the session in the order to use; an unknown or repeated file is refused), and mark the files as already cut (`asIs`: each file is one clip, in order, never re-cut). Several different files keep the order you gave them; best-take picking only runs when the files are takes of the same lines. Or click **Use a recording** to open the Recording tab, where you film a take or pick one you made (see [Record now](#record-now)).
   - **One start screen.** Every way into a new video lands here: the **+** in the top bar, **Use for a new video** on a Look or a template, and the old `#build=start` and `#wizards` links. In order: your footage (drop a file, use a recording, or paste a link), then **What is this video about?** (**Me talking** or **A GitHub repo**, which shows the repo link boxes right there and switches the look to the **Repo feature (breakout)** starter unless you already picked a look or template (**Me talking** puts the old look back, unless you changed the look since, so your changes are never thrown away; a template or starter you apply later keeps the links you saved and keeps **A GitHub repo** on), plus the point of the video in one line), then **How should it look?** (your saved looks first, then **Templates and starters**, or a video you like). A Look or template you already chose shows as chosen, with **Change**; we do not ask again. **Fine-tune one choice at a time** at the bottom opens the builder; it is optional.
   - **A video you did not name** starts as `video-<date>`. Once you add a repo link or the point line we name it from that (`cool-tool`, or the first words of the point). This happens only while the video is new: after the Cut step has read your take, after a draft, or once the video has a reference file or breakdown, the name stays. A name you typed is never changed. A clip still uploading when the name changes lands in the renamed video, and a point you typed before the first clip stays with the video that clip starts.
   - **Or let a video you like guide it.** One row of four choices, the same words as on Teardowns and Picture: **Just my footage**, **Recreate it**, **Copy the look** and **Borrow a few parts**. See [Start: what guides the edit](#start-what-guides-the-edit-1280).
   - **Find highlights** appears when a clip is about 3 minutes or longer, and opens the Highlights view of Start (`#step=highlights`). We transcribe the talk on your computer, suggest up to 10 complete moments with a reason and a start time, and the ones you tick become the take for the reel (already cut, never mid-word or mid-sentence). Copy the brief for your agent, or use `find_highlights`, `get_highlights`, `score_highlights` and `pick_highlights`. The local scores are the fallback when no agent scores them.
   - **Scripts** live on the Recording tab, next to the recorder (see [Scripts](#scripts)).
2. **Reference.** Pick **Recreate it** or **Copy the look** on Start and paste a link or upload a file. To add more, open the **Teardowns** tab: paste one or more links (Enter adds them, Shift+Enter starts another line) or upload a file. Links can be YouTube (and Shorts), TikTok, X, Vimeo, a direct video file (.mp4, .mov, .m4v, .webm), or one public Instagram post. Studio downloads each into your download folder, breaks it down, and shows what it found: length, cut times and pace, music BPM, beats and energy, caption style, titles, transitions, finishes, graphics and effects, plus suggestions mapped to the effects menu that you can click to pick. The chat gets the same teardown. See [Reference links](#reference-links). One control says how the reference is used, with the same four words everywhere:
   - **Recreate:** same edit, your take. The draft uses the reference's Reel.md as the recipe (`--recipe --recut`). Your kept pieces (or your one take) are re-cut to the reference's shot plan, scaled to your length, every cut on a word boundary, in the quiet between words where there is one, and each shot gets the reference's framing as a punch in or out. Its sound effects play at its times (scaled), a quiet music stem means no bed, the boxes and stickers it drew become graphics slots, and your titles take the style of the reference title doing the same job (hook, number, timer, brand).
   - **Copy the look (1.28.0):** same style, your script. The reference gives its look and sound, and the timing comes from your own words.
   - **Borrow a few parts:** only the parts you switch on, as soft defaults on top of the pack you picked (the pack's locks stay). Saved as a local pack, `ref-<job>`.
   - **Just my footage:** the reference is kept and nothing from it is used.
3. **Picture.** One Look sets every layer; change any layer and a badge says where each choice came from. Picture holds the Looks row and four of the 9 layers: Color and finish, Motion, Transitions and Layout. See [The 9 layers and the steps that show them](#the-9-layers-and-the-steps-that-show-them-1280).
   - **Looks.** One row: the built-in packs and the Looks you saved. **Save as a new Look** writes `packs/local/<name>/pack.json` (validated, gitignored) so you can reuse it with `--pack <name>`; with a reference in use, its look is saved too.
   - **No reference, no saved look (1.32.1):** when you sit small and far off in your take (your face under a tenth of the frame height), the draft and the render move in on your face, with headroom. We decide it once for the whole edit, from the middle face of all the kept takes, so every cut has the same zoom and centre. The zoom punch on the cuts goes on top where your source has room, and titles and captions are placed around your head as it sits in the framed picture. A closer edit stays as filmed, and a reference or a saved look still sets its own framing.
   - **The reference card**, when a reference is broken down: its name, length and shots, one control (**Recreate it**, **Copy the look**, **Borrow a few parts**, **Just my footage**, the same words as in the Breakdown) with one line on what it does, and **More** (Save as a Look, Clear reference, Breakdown). On Recreate and Copy the look the card sits above the Looks row, which dims with "Set by your reference", and one row of chips says what it brings: shots, framing, cutaways, sounds, no music, and **N made for you**, which opens the layer with those scenes. On Copy the look the card reads `Your look from <name>`.
   - **The reference sets your Look.** Pick **Recreate** and we set every layer from the reference: its Look, captions, titles, transitions, grade, effects, music, beat sync and pace. **Borrow a few parts** sets the same picks as soft defaults and keeps your Look and sound. A short line says so, each built-in choice it set is badged **From reference**, a scene it made says **Made for you**, and its layers get an amber dot. The layer says why in one line ("From the reference: glitch, seen 3 times between shots"), and a tile shows its reason when you hover or focus it. Change anything you like; your change is yours. **Back to my look** (the same as Just my footage) takes out only what the reference set and gives back your own caption style, Look and music. A reference that is still being read says so and sets the Look when it is ready. With **Recreate** and **Copy the look** the reference is the whole look: what was on the board before it (the Look, picks, music, sounds and pace from your last video, or from earlier in this one) is put aside when you choose it, and only what you pick afterwards goes over the reference. Back to my look brings the earlier look back. When an earlier look is in use and the reference's is not (the reference is on Just my footage after Back to my look, or on Borrow a few parts over your own Look and picks), the reference card and the breakdown say "Your saved look is in use, not the reference's" with one button, **Use the reference's look**. It sets the board from the reference alone, in the mode you last copied it with (Copy the look if you never did), and **Undo** on the change note puts your look back. A reference's title entrances are a preference: they never narrow the entrances a draft can use.
   - **The Look library (Teardowns tab).** On Teardowns you can save a broken-down video as a look, combine parts from different videos or saved looks into a new look, and manage the library (rename, duplicate, delete; it asks first). Each look has a short playable sample, made on this computer and remade when the look changes. Combining looks lives here, not in the New video steps. Borrow a few parts on a single reference still works as before.

- **Borrow a few parts takes the parts you switch on.** On **Borrow a few parts** the reference card shows one switch per part: captions, titles, transitions, grade, effects, graphics, pace, music and sound, fonts and theme. Pace and sound start off, so they stay yours. Turn one off and its picks come out of your Look; turn it on and they come back (`reference.parts`).
   - **What we read.** The Breakdown (on the **Teardowns** tab) is short: the same mode control, a stack of six plates (Set, Person, Layout, B-roll, Type, Motion) that peel apart so you can read what we already measured, a row only when part of the reference was not read, the part switches, and **Details** (length, shots, pace, the shot timeline, the contact sheet) and **Pick parts by hand** closed until you open them. It lists which parts of the reference were read (the full read, speech, layers and grade, the contact sheet, sound effects, music). For any that did not run it names what reads it, with Install and Copy for my agent buttons, then Read it again.
   - **B-roll where the reference has it.** A Recreate draft keeps a B-roll slot at each moment the reference shows B-roll (a framed panel, a full cutaway, a split), on your edit's own clock and landed on your words. Copy the look keeps as many a minute, of the same kinds, on your lines that fit. A slot with no clip is not dropped: the B-roll step shows a card for it, "Needs B-roll" and what it should show, with Upload, Use stock (when a key is set), Send to my agent or Copy for my agent, and Skip. A clip on a slot sits, moves and arrives like the reference's. Where a slot is still empty at render, you stay on screen.
   - **How many are filled.** The B-roll step starts with one line: "6 of 19 B-roll spots filled", the slots your reference (or look) has on this edit and how many have a clip. The API has it as `slots: { total, filled, skipped, from }` on `/api/broll` and `list_broll`.
   - **Layers.** The effects the engine has for the picture, as looping previews. Click a tile to pick it; press F, right-click it, or use its forbid button to forbid it. Hover or focus a tile for its description. The **Zoom punch** switch sits on the Motion layer. Search looks across every layer in every step, and a result from another step offers **Open in** and the name of that step.
4. **Text and graphics.** Three layers: Text (captions, titles and kinetic words), Fonts and Graphics. **Your words and logos** sits in a fold at the bottom (see [Words and brands](#words-and-brands)).
5. **B-roll.** One card for each slot that needs a clip, then the spots of the draft: fill one from your library, an upload, stock, a card, a screen recording or a generate (behind **Choose something else**), and pick full cutaway, split top panel, picture in picture, framed cards or a panel under you. Keys, Add a spot and the auto tick are in **More**. See [B-roll](#b-roll).
6. **Music and sounds.** Three groups: **Music** (the bed, its energy, and a switch to land the cuts and sounds on the beat), **Sounds** (on or off, and fewer sounds) and **Pace** (how much of a pause inside a line we cut). Every bed and sound is in the fold **Every music bed and sound**. With a reference in use, one line says what it brought ("From your reference: no music, 4 sounds, fast tempo").
7. **Chat.** Type "calm and cinematic, no glitch, typewriter titles". See [Chat](#chat).
8. **Review and Render.** Draft on Review runs `npm run reel ... --draft` and shows the choices table: every transition, finish, title and graphic per beat, with why it was picked. Change any cell and apply; the change is pinned. Render builds the reel (and the export size you picked) with progress, then plays it with a download link. See [Review and Render](#review-and-render-1280).

![The Look step (now Picture): the built-in Looks as previews of your face, Save as a new Look, and the Layers panel on Text with caption previews](studio/look-layers.png)

![The same Look step (now Picture) in the light theme](studio/look-layers-light.png)

## Start: what guides the edit (1.28.0)

![The Start step in dark: the drop area and Record now, the footage, and one row of three choices with Recreate a video picked and the reference under it](studio/start.png)

Under **How should it look?**, after your saved looks and the templates, Start asks whether a video you like should guide the edit (**Or let a video you like guide it**). The answers:

| Choice | In short | What it means |
| --- | --- | --- |
| **Just my footage** (the default) | We edit it from your picks | No other video is involved. You pick a Look and anything else you want on the next steps. |
| **Recreate it** | Same edit, your take | You show us a video you like. We follow its cuts and timing on your take, with its look, titles, sounds and music. |
| **Copy the look** | Same style, your script | You show us a video you like. We copy its style, and your own words set the timing. |

Which one to pick:

- Pick **Recreate it** when you filmed your own version of a video and want the same edit: the same number of shots, cut at the same moments.
- Pick **Copy the look** when you like how a video looks and sounds, and you are saying something different. Your reel keeps its own length and its own cuts.
- Pick **Just my footage** when no video should guide the edit.

**Recreate it** and **Copy the look** open a box under the row. Paste the video's link and click **Add**, or click **Upload** and pick a file. While we read it, the box says so and you can record or add your footage. When it is ready the box shows the name, the length and the number of shots, and **See how it was made** opens the breakdown on Picture.

**Use a saved look.** On Copy the look, when you have saved a look before, the box also lists your saved looks under **Or use a saved look**. Click one and it is used with no reference at all (`Using your saved look <name>. No reference needed.`). Click it again to stop using it. You save a look on Picture: with a reference on Copy the look, its card has **Save as a look**. Saved looks are kept by the engine, and the page shows the list and the button when the engine provides them.

You can change your mind at any time. **Just my footage** turns a reference off (it is kept, and nothing from it is used) and stops using a saved look. The reference card on Picture has the same choice with one more, **Borrow a few parts**, which takes only the parts you switch on. When a reference is on Borrow a few parts, Start says so and offers **Change it on Picture**.

<a id="look-and-its-9-layers"></a>
## The 9 layers and the steps that show them (1.28.0)

The Text layer has one switch, **Make hard-to-read words easier to read**: when words are hard to read against the picture, the build darkens the picture a little behind them, in one soft patch. It is on until you turn it off (`boost` in `studio_set_selections`: `on`, `off` or null).

![The Picture step in dark: the reference card with Recreate, Copy the look, Borrow a few parts and Just my footage, then the row of Looks](studio/picture.png)

![The Music and sounds step in the light theme: one line for what the reference brought, then Music, Sounds and Pace](studio/music-light.png)

![The Look step (now Picture): the built-in Looks as previews of your face, Save as a new Look, and the Layers panel on Text](studio/look-layers.png)

Every option lives in exactly one of 9 layers (`layers` in `kit/studio/categories.json`, computed by `layersOf` in `kit/studio/core.mjs`). Before 1.28.0 one step, Look, showed all 9. Now three steps share most of them, visual steps first and sound on its own step, and B-roll keeps its own layer. The layers and `categories.json` are unchanged: each step shows its own subset (`STEP_LAYERS` in `kit/studio/web/src/steps.js`).

| Step | Its layers | What else is there |
| --- | --- | --- |
| **Picture** | Color and finish, Motion, Transitions, Layout | The Looks row and **Save as a new Look**, the reference card when a reference is in, and the **Zoom punch** switch on Motion |
| **Text and graphics** | Text, Fonts, Graphics | **Your words and logos** in a fold (see [Words and brands](#words-and-brands)) |
| **B-roll** | B-roll, in the fold **How b-roll sits** | The spots and what fills them (see [B-roll](#b-roll)) |
| **Music and sounds** | Music and sounds, in the fold **Every music bed and sound** | The Music, Sounds and Pace controls, and one line on what a reference brought |

| Layer | Step | What is in it |
| --- | --- | --- |
| Color and finish | Picture | grades and themes, grain, vignette, scan lines, noise, chroma and the glitches that are not seams |
| Motion | Picture | camera moves and zoom punch, speed and time, you and the room (spotlight, slow push, orbit) |
| Transitions | Picture | all the seams, the glitch, blur, pixelate, warp, zoom blur and light leak ones too |
| Layout | Picture | frames, split screens and grids around you |
| Text | Text and graphics | captions (styles, entrances, caption looks), titles and kinetic words (split-flap, keyword caption, LED sign, backdrop word...), the title layer behind your head |
| Fonts | Text and graphics | the font pairs. With Recreate or Copy the look the font comes from your reference, and one line here says so; pick a font and yours is used instead |
| Graphics | Text and graphics | lower thirds and name tags, stickers and callouts, data and info cards, intros, chapters and CTAs |
| B-roll | B-roll | how b-roll sits: split, match cut, phone fan, carousel, screen card |
| Music and sounds (Music and SFX in the catalog) | Music and sounds | beds, sound effects and beat sync as tiles |

**Picture.** Pick one Look, then change the color, motion, transitions or layout if you want to. With a reference in, its card sits here with one control: **Recreate it**, **Copy the look**, **Borrow a few parts**, **Just my footage**. On Copy the look the card reads `Your look from <name>` and has **Save as a look**, which keeps that look under a name so it works on a new video with no reference (it then shows on Start, under Copy the look). The page shows the button when the engine provides saved looks. A saved look in use shows as its own card, with **Stop using it**. The breakdown that the Reference view of Look held is on the **Teardowns** tab (`#step=reference` still opens it).

**Text and graphics.** Captions and titles, the type they use, and the graphics that sit over you. Scenes made from a reference show here in Graphics, or in Color and finish on Picture.

**Clear of the app's buttons.** Every draft and render keeps titles, captions, logos and cards out of the parts the app covers with its own bars and buttons: the top bar, the caption line, and the like and comment buttons down the right. The app is Instagram Reels until you name another (Facebook Reels, Stories, a 4:5 post, TikTok, YouTube Shorts, or everywhere at once) or say it runs as an ad, which needs more room at the bottom. There is nothing to switch on. On the chat page, **Show safe zones** on the storyboard draws the zones over the pictures so you can see them; they are never in a render. `npm run verify` fails a reel that still has something under a button and says which one. The numbers, their sources and how an agent sets the app: [skills/aigent-studio/safe-areas.md](../skills/aigent-studio/safe-areas.md).

**Music and sounds.** The music under your voice and the sounds on the cuts:

- **Music.** The bed (**Picked for you**, **No music**, your upload or a named bed, with a play button and **Your own** to upload one), **Energy** (Auto, Low, Mid, High) and the switch **Land the cuts and sounds on the beat**, which is off when there is no music to follow.
- **Sounds.** Sound effects **On** or **Off**, and the switch **Fewer sounds, only the strong moments**.
- **Pacing** is one line here that says what it is set to (Natural, Tight, Very tight, or set by your Look) with **Change it on Cut**. The control itself is on the Clips layer of the [Cut](#cut) step, so there is one place to set how much quiet comes out.
- **Every music bed and sound** is a fold with every bed and sound as tiles. A link with `#menu=music` or `#menu=audio` opens it.
- With a reference in use, one line at the top says what it brought, in plain words: "From your reference: no music, 4 sounds, fast tempo." When the reference has no music, Recreate and Copy the look both set **No music** for the draft. A track you picked yourself stays.

**Search.** The search box on Picture and on Text and graphics finds any option in any step. A group that lives on another step has **Open in** with that step's name, which takes you there with the layer open.

`layerOrder` says which layer claims an option first when two tabs share it, `owners` moves one to a named layer, and `hidden` drops a second name for the same thing (`oneword`, which is `one-word`). `tests/studio-look.test.mjs` (in `npm run check`) fails when an option lands in no layer or in two.

**Badges.** A tile says where its choice came from: **YOU** (your pick), **From reference** (a built-in option the reference picked, with the reason on hover or focus), **Made for you** (a scene made from a reference, or by your agent) or **LOOK** (the Look sets it). A tile wears one badge.

**Picks.** The Picks tray in the bar at the bottom shows a count on the four steps with layers: Picture, Text and graphics, B-roll, and Music and sounds. Open it for your picks by layer, one line a layer: up to three names and **+N**, which opens the step that owns that layer. Click a name to remove it. **Undo reference** takes out what the reference set (the same as Just my footage) and keeps the reference; **Clear all** removes every pick.

**Clear reference** takes the reference off and every pick added under Borrow a few parts with it, and puts back the Look or bed it changed. Your own picks stay. It is one undo: **Undo** under the Looks row puts it all back (`POST /api/reference/clear`, `{ undo: true }`; `clear_reference` for your agent). Nothing on disk is deleted: the reference stays in the list on the **Teardowns** tab.

**Save as a Look** under **More** on the reference card saves the reference's look as a Look of its own, beside the built-in ones (`POST /api/pack/save { fromReference }`; `save_look`). Save as a new Look keeps the reference's look too when one is in use. **Save as a look** on a Copy the look card (1.28.0) is a different save: it keeps the look for Copy the look on a later video (`POST /api/style-looks/save`; the page lists them from `GET /api/style-looks` and picks one with `POST /api/state { styleLook }`).

### Settings that rule out others (1.20.0)

Some picks only work with others. One file, `kit/studio/conflicts.mjs`, holds the rules for the page, the server, the render and your agent:

| You picked | What it rules out | One click switches to |
| --- | --- | --- |
| A caption style other than Kinetic (Single word, Oneword, Pill, Hormozi, Karaoke, Classic), yourself or through a Look, pack or reference | Caption entrances (they only move Kinetic captions) | Kinetic captions |
| The Classic look, or a Look with no titles (minimal-clean) | Title entrances and the title layer | Titles on, your captions kept |
| No music | Beat sync, and Energy | Auto music |
| Sound effects off | Sound map and Sparse sounds | Sound effects on |
| Keep pauses | Tighten pauses | Pace from the Look |
| Zoom punch off | Punch-in | Zoom punch on |
| A Look | Your earlier caption style (the Look brings its own) | |

A ruled out option is greyed with a short reason, and clicking it makes the switch. A pick that turns something off says so in one line with Undo. The draft never sends a ruled out pick to the reel. Effects, and titles behind your head, say "Needs setup" until the Effects pass is installed; hover or focus the tile and it says what is missing and where to install it (**More**, then **Setup check**). For agents, `studio_set_selections` refuses a ruled out pick with the reason, and takes `switchFor` and `undoChange`.

<img src="studio/look-conflicts.jpg" width="560" alt="Single word captions turned off the Typewriter caption entrance, with Undo; the caption entrances greyed with Not with Single word captions">

## Words and brands

On Text and graphics, the fold **Your words and logos** (called Words and brands before 1.28.0) has two lists:

- **Your words.** One per line, the way Whisper writes it, then `=`, then how you write it: `Agent Academy = AIgent Academy`, `chat GBT | chat GPT = ChatGPT`, `school = Skool after on, in` (only after those words). The draft fixes them in captions, titles and the clip list, and keeps their own capitals even in an all-caps caption style. AIgent Academy, Skool, claude.ai, ChatGPT and Claude Code are built in (`kit/glossary.json`, the aigent pack). The same text works as `npm run reel -- --glossary "..."`, a pack's `style.glossary`, or `glossary` in `studio_set_selections`.
- **Logos when you say a word.** Type the word, click **Add its logo** and pick an svg, png, webp or jpg. When the word is said, its logo shows on a small white plate for about a second, at most one every 4 s, never over a title or graphic. The marks are kept in `jobs/.studio/brands/`. **Use the kit's Skool mark** adds `kit/example/skool-logo.svg`. Studio never downloads a logo; use only marks you have the right to use. CLI: `--brands '[{"word":"Skool","logo":"path/to/mark.svg"}]'` or a JSON file.

A patch that changes nothing (the setting was already that way) returns `noChange` to the agent and shows "Studio: that change did nothing" in the chat, so an agent never reports a change that did not happen.

## Menu categories

The categories come from `kit/studio/categories.json`, which maps the engine's own catalogs (transitions, title and caption entrances, caption styles, graphics, effects, finishes, looks, themes, fonts, beds, sounds and editing options) into tabs. It only regroups; it never adds an effect the engine does not have, and `tests/studio.test.mjs` fails if it names one. An item can sit in more than one tab. Empty categories are hidden in the page.

Tiles are for picking. An option that only an agent can set (it has no preview: `accent-script`, the `place-*` title places, `title-places`) is not shown as a tile; it stays in the catalog and in `npm run list -- editing`. Sounds and the beat window stay as tiles, and search still finds them. The `face` title place always sits behind your head, never on your face.

| Category | Items | What is in it |
| --- | ---: | --- |
| Transitions | 63 | all 63 seams (51 stock, 12 drawn) |
| Kinetic text and title entrances | 42 | 9 title entrances, the font pairings, title placement (left, right, above, chest, face), text graphics and effects |
| Captions | 22 | caption entrances, 7 caption styles, 5 looks |
| Motion graphics | 30 | every graphic in `kit/graphics.json` |
| Lower thirds and name tags | 7 | lower third, news strap, logo bug, channel bug, ticker, app label, tape label |
| Stickers, emoji and callouts | 11 | sticker pop, ordinal sticker, highlight, icon badge, HUD callout, price tag, release pill, stamps and scribbles |
| Data and info graphics | 18 | 9 data graphics (chart, stat callout, checklist, step counter, split flap and more) and 9 data effects |
| Camera effects | 11 | the effects marked camera in `effects/catalog.json` (slow push, lean in, locked on, over-the-shoulder zoom and more) plus punch-ins |
| Speed and time | 3 | tighten, pause point, wave trim |
| Person and background | 16 | title layers (front, behind the head, auto) and effects that use the person mask |
| Color grades | 16 | looks, film finishes, themes |
| Overlays and textures | 7 | grain, vignette, scan lines, glass widgets, shortcut rain, noise, light leak |
| Glitch and distortion | 10 | glitch seams and effects |
| Shapes, frames and split screens | 10 | reel frame, split headline, B-roll split, grid, versus, screen card, colour and chapter cards |
| B-roll and media | 10 | screen card, profile wall, phone fan, carousel spin, headline wall, match cut and more |
| Audio | 54 | 11 music beds, 37 sound effects, beat sync, sound map and cap |
| Intros, outros and CTAs | 8 | CTA card and button, number pop, chapter card, tap, countdown flip, comment box, cards |

269 unique items in all. Counts are from this release; `node -e "import('./kit/studio/core.mjs').then(C=>console.table(C.catalog().categories.map(c=>({c:c.label,n:c.count}))))"` prints the current ones.

![The Captions tab of the effects menu](studio/menu-captions.png)

### Moving previews and sound tiles

Every effect, graphic, finish and title layer tile plays a short loop of what it does on our sample presenter (`docs/menu/<kind>/<id>.webp`, 270x480, 15 fps, 3 s). Finishes wipe in from left to right so you see the before and after; words behind the head use the presenter's person mask. `node kit/demos.mjs` makes them (`--missing` only the ones not there yet), and **Settings > Previews > Make missing previews** does the same from the page with a progress line. Effect previews need the effects add-on.

`tests/demos-visible.test.mjs` (in `npm run check`) fails if an option has no preview, a preview is over 128 KB, they add up to 8 MB or more, or a preview does not visibly change the picture: Chrome decodes each loop and compares it with the plain presenter, and at least 10% of the picture has to change by a visible amount at its clearest moment.

In Music and pace, **Hear the music** shows every bed as a tile with a play button, its waveform and **Use this**, and **Hear the sounds** lists the sound effects by kind so you can hear what Studio puts on the cuts. The waveforms come from `docs/menu/sounds.json` (`node kit/demos.mjs --sounds`); the audio loads only when you press play.

### Candidates to build next

No category is empty today, so none is hidden. These are thin, or are things people ask for that the engine does not do yet (listed in `categories.json` under `candidates`):

- **Speed ramps and slow motion.** Speed and time has 3 items; the engine cuts and freezes but does not change playback speed.
- **Emoji.** Stickers cover hearts, stars and fire; there is no emoji picker.
- **Intro stings and logo reveals.** Only the end card and number pop exist.
- **Light and lens effects.** Light leak is a transition; there is no lens flare or bokeh overlay.
- **Sound design: ducking controls.** Ducking is automatic; there is no per-clip control.
- Thin today: Lower thirds and name tags (7) and Overlays and textures (7).

## Cut

The Cut step comes right after Start. It takes you from your raw take, to the best lines, to the clips that move on. Our picks are a smart start, so you can just hit Next. Nothing renders here.

![The Cut step: the summary line and the Format, Length, Output and Goal cards](studio/cut-desktop.png)

The page uses three words, one per layer. Each layer is a numbered tab, and the player with your take stays next to all three.

| Layer | What it is |
|---|---|
| 1 **Raw take** | Your take in full, just as you filmed it. Play it, or click a word to jump there |
| 2 **Best lines** | Every line of the take, sorted by what it does. **Best** marks the ones we recommend |
| 3 **Clips** | Our best lines stitched into clips (the full edit and the short clips), with the quiet trimmed. Play each one as it will sound, and tick the ones to keep |

**What's the point of this video?** One optional line at the top of Cut, up to 200 characters, for example "Show beginners they can build an app with AI in a weekend". It is saved with the video and it steers what we pick: the score of every line, the Best marks, the full edit and the clips. A line or a clip that serves it says **Fits your point**. When you change it, the lines are scored again and the suggested clips are found again; what you kept or dropped and the clips you added stay. Your agent and a model get the same line with every ask. The same field is on Start when you pick Copy the look.

**What kind of video is this?** One row of chips on Start, under the point: Explainer, Entertainment, Story, How-to, Opinion, News, Promo, Vlog and GitHub repo. Our guess from your words and the point is picked until you choose one; **Guess for me** goes back to it. A GitHub repo video is always the repo kind, set by **A GitHub repo** above. The kind sets the B-roll mix and the pace of a draft the B-roll brain plans (on by default): a story stays on you, a promo shows more. It is saved with the video as `contentType` (a builder plan keeps a copy in `content.type`, so a template made from it brings the kind back), a new video starts from the guess again, and the B-roll step names the kind with **Change**. For agents: `studio_set_selections { contentType }`, or `null` for the guess.

**Your shots on the B-roll step (the B-roll plan is on by default).** When the plan placed shots, the step opens on "We added 7 shots to your video. Remove or swap any you do not like." and lists them in time order: a thumbnail, the time, your words, what it is, a Full screen badge on a takeover, and why. Remove takes a shot off in one click; it greys out with Put back and stays removed when you draft again. Swap shows up to three other choices (the clip that was on before, then the plan's other picks) with the source and license of a find, and "Something else" opens the usual sources. Change, under the header, opens the kind of video and the energy in place. The lines with no shot sit in a closed fold with Add a shot. More holds the "Search free libraries" and "Generate B-roll" switches and the credits for this video. The API: `shots` in `GET /api/broll`, and `POST /api/broll/shot { n, action: "remove" | "restore" | "swap", alt }`.

**What to make.** One line at the end of Clips, beside **Find clips again**, sums up the choice, for example "Both: 1 full edit (~10 min) + 5 short clips, for organic" (a take shorter than the target leaves the length out). Once the clips are found, the full edit's length in this line is the length of the clip we made, not the target. Change the choice and it shows the new target until the clips are found again. We set it from the take's length (up to 2 min: one full short; up to 10 min: clips; longer: a long form edit plus 5 clips). **Change** opens four rows of cards, and **Back to our pick** puts our defaults back. With more than one take, **Take** picks the one to cut.

| Row | Cards | Notes |
|---|---|---|
| Format | Short (Reels, Shorts, TikTok, 9:16), Long form (YouTube, 16:9), Square post (1:1) | A custom aspect (9:16, 16:9, 1:1, 4:5) is under More |
| Length | Short, Medium, Long | Relative to the format: 15-30 s, 30-60 s, 60-90 s for shorts; 3-5 min, 8-12 min, 15+ min for long form; 15-30 s, 30-60 s, 60-120 s for square. Exact seconds are under More |
| Output | Full edit, Clips, Both | Both is one best-version full edit plus N clips (the + and - buttons). "Split into parts of ~length" is a box under Full edit |
| Goal | Organic, Ad | Ad: a hook in the first 1 to 2 s, Very tight pacing unless you set another, a CTA end card with your text, captions kept inside the platform safe area, and an optional pair of 15 s and 30 s ad cuts. Organic: story pacing, and short clips that loop back to their first line score higher |

### Raw take

The full take in the player, with its words beside it once we have read them. Its length is on the Raw take tab.

### Best lines

![The Cut step with the take's lines sorted into Hook, Story, Tip, Proof or quote, List and CTA](studio/cut-pieces.png)

Every line of the take is sorted by what it does (`kit/studio/pieces.mjs`):

| Group | What lands there |
|---|---|
| Hook | the open: a claim, a question or "you", near the start |
| Story | sets up the payoff: "my first client", "I remember", "last year" |
| Tip | one actionable line: "open", "type", "how to", "make sure" |
| Proof or quote | a number, "doubled", "percent", or someone else's words ("said", "told me") |
| List | a run of short points: "first", "three rules", "next" |
| CTA | the ask: follow, comment, join, link in bio |
| Aside | off topic, apologies, filler talk. Hidden until **Show asides and retakes** |
| Retake or fragment | said again later, or cut off. Hidden too |

Each line shows its start time and length, and its play button plays just that line. The lines we would pick carry **Best** (hover for the reason), and a line that serves your point says **Fits your point**. The **...** on a line moves it to another group, and your choice wins over ours.

**Topics.** A row of up to 5 chips names the themes the take keeps coming back to, each a short phrase such as "starting with ChatGPT" or "building with AI". Click one to show only the lines about it; click it again to show them all. Your agent or a model names them when one is connected. With neither, we look for phrases of 2 to 4 words said in two or more lines (`kit/studio/topics.mjs`). When we find nothing good, the row is hidden.

**Your clip.** **Use our N best lines** stitches our picks: the strongest hook, then the best middle lines in the take's order up to the length you picked, then the CTA, never an aside or a retake. Or click lines to add them yourself. They land in **Your clip**, the strip at the bottom, in the order they play. Drag to reorder, or use the arrows; x takes a line out, and **Start over** empties it. **Play it stitched** plays the lines back to back, and **See it in Clips** opens the next layer. A badge says who built it: Our pick, Built by you, Our pick, changed by you, or Set by your agent.

A line is a whole transcript line with its edges in the quiet next to its words, so a clip never cuts a word or starts mid-word. Lines next to each other in the take that sit next to each other in your clip play as one stretch, with no second cut.

### Clips

Clips opens with our suggestions already there: the full edit (or its parts), the short clips, and ad cuts when the goal is an ad. Each clip shows how many lines are stitched, its length, how much quiet came out, why we picked it and its words. **Play** plays the stitched result on the take itself, so what you hear is what the draft does. Tick a clip to keep it. **Find clips again** looks again.

The full edit is made from the **Best** lines of the layer before, in the take's order, so the two always agree (move a line to Aside there and the full edit is found again without it). The first middle line always gets in, even when it runs over the length you picked. A line that is only a filler ("Uh...", "um") is never part of a clip, and a filler at the start or end of a line (um, uh, erm, hmm, ah) is trimmed off between words; a line that opens with "Um," is rated without it. A word or a sentence is never cut in the middle, and real words such as "ER" or "35mm" are never taken for a filler.

When you built your own on Best lines, **Your clip** is first in the list and it is what moves on. Untick it to use the clips below.

Under the list, one line says what moves on, for example "3 clips kept, 1:12. They move on to the next steps as one reel." With no clip kept, the whole take moves on.

A line under Pacing says who picked when it was not our rules:

- **Your terminal agent**, when it is the chat backend and connected: it gets a Studio message ("Pick the cuts for ...") and answers with `get_cuts` and `set_cuts`. Our picks show until it does.
- **An API or local model** (Settings): it scores our picks again and its name shows.
- **Our rules**, when there is neither: hooks (a question, a number, "here is", "the secret"), a clean start and end on a sentence, few fillers and pauses, a call to action for ads, a loop for organic shorts.

**Pacing.** One control on Clips says how much quiet comes out (`kit/studio/pacing.mjs`). It changes the stitched previews at once, and the draft uses the same choice.

| Pacing | What it does |
|---|---|
| **Natural** | Your pauses stay as you said them |
| **Tight** | Long pauses come out. A breath stays between lines (no pause longer than 0.45 s) |
| **Very tight** | Almost no quiet between words. Fast, for ads and short clips (no pause longer than 0.25 s) |

We only trim quiet between words, never a word. Pauses are read from the audio: a cut goes after the last sound and the clip comes back before the next one.

![Clips on the take's timeline as colored blocks, with filler words and pauses marked on the waveform](studio/cut-timeline.png)

**Trim on the timeline.** A fold under the list. It shows the take's waveform with filler words (red ticks) and long pauses (grey bands), and a row per kind with each clip as a colored block. Drag a block's edge to trim it. Drag on an empty part of a row, or select words under the player and press **Add as a clip**, to add your own. You can remove the ones you added.

**Cut points on the audio.** Transcript word times are often a little off, so every edge also looks at the audio. An end moves to the first quiet stretch after the last word, and a start moves to the quiet just before the first word. A cut never goes into the next word, and the breath after a line stays out. This holds for every clip: ours, your agent's, a model's, and the ones you add or trim (an edit with `snap: false` keeps your exact times). Without ffmpeg the edges stay on the transcript times.

![Show cut points: the transcript times as dashed ticks on each block and a table of every cut with the word, the transcript and audio times, the shift and why](studio/cut-points.png)

Tick **Show cut points** under the timeline to see where each edge landed: the word, the transcript time, the audio time, the cut (click to hear it), the shift and why.

**After Cut.** The kept clips move on. Draft on [Review](#review) makes the reel from them, already cut. On [Render](#render), **What to make** can also make every kept clip its own video in the same run, or a plain clip with no edit.

**Long form.** The engine renders 9:16, so a Long form output is a plain edit for now: the cut joined with short fades, centered over a blurred copy of itself at 1920x1080, loudness-normalized to -14 LUFS. No captions or graphics yet.

**Read as soon as it lands (1.32.1).** We start reading the words of your take when it arrives (an upload, a link, a recording or a take you pick), so you do not have to press anything on the Cut step. When the words are read we find our suggested clips, the same ones **Find the clips** gives with our own rules, and the reel uses them by default. One take is read at a time, and a read waits while a draft, a render or a reference is being worked on; the Cut step says so. If you press **Draft** before the clips are found, the draft waits and then starts by itself from our best lines, so it never quietly uses the whole take; Review says "Reading the words of your take first". We do not read footage marked **My clips are already trimmed**, and ticking it later takes our suggested clips away again (clips you made, trimmed, kept or dropped stay). With several takes we read the words of the longest take and leave the clips to you, because clips come from one take and the draft uses every take. If the read fails, a waiting draft goes ahead with the whole take and Review says so. A read never holds up **New video** or opening another video: it stops and picks up when you come back. Studio closed in the middle of a read starts it again when it opens. `STUDIO_AUTOREAD=0` switches this off.

**No speech dropped (1.32.1).** After each read we check the words against the speech we heard in the audio. When the words cover much less than the speech (a take once came back with its first 35 s missing), we listen again without skipping the quiet parts and keep the fuller result. References are read the same way (`kit/teardown.py`), and so is a draft that listens to clips itself (`kit/clip.py`). A transcript made by 1.32.0 is read again.

**Long takes.** We read the words 2 minutes at a time (`kit/studio/tx_chunks.py`, faster-whisper `small.en`, `TX_MODEL` picks another) with progress on the page, save after each part and pick up where we stopped. Transcripts, waveforms and preview copies are cached by file in `jobs/.studio/media/`.

### For agents

The page changed its words; the tools, the API and the saved state kept their names. Talk to the user in the page's words.

| The page says | Tools and API say | Tools |
|---|---|---|
| Line | piece (`get_pieces`), line (`get_lines`) | `get_pieces`, `get_lines` |
| Your clip | the Combo | `set_combo`, `choose_combo` |
| Clips (our suggestions) | candidates, cuts | `get_cuts`, `set_cuts`, `render_cuts` |
| Highlights (Start) | candidates | `find_highlights`, `get_highlights`, `score_highlights`, `pick_highlights` |
| A clip your agent stitched from lines | a bite | `set_bites`, `render_bites` |
| The point | `point` | read in `get_edit`, `get_cuts`, `get_pieces` and `studio_get_state`; set with `studio_set_selections` |
| Pacing | `pace.tighten` (`off`, 0.45, 0.25) | `get_cuts` returns `pacing`; set with `studio_set_selections` |
| Camera moves (Picture, Motion) | `pace.motion` (`subtle`, `medium`, `strong`; `null` is Medium) | set with `studio_set_selections`; shown when a reference or a saved look is in use |

`set_output` sets What to make. `get_cuts` reads the take, the point, the pacing, the transcript as numbered sentences and the candidates (`find: true` runs our rules first), and `set_cuts` sends your picks (time ranges, a score and a reason each). `get_pieces` returns every line with its group, score and topics, `fits: true` on lines that serve the point, `best` (the lines we would pick) and the Combo. `get_lines` lists every line with keep and a retake hint, and `set_bites` sends named clips as line numbers in play order (`clean: true` adds one clean take of every kept line); they show on Clips with **By** and your agent's name.

API: `GET /api/cut`, `GET /api/cut/preview?path=` (the stretches each clip plays with the Pacing choice), `POST /api/cut/output`, `/api/cut/find`, `/api/cut/edit`, `/api/cut/set`, `/api/cut/render` (`ids`, `only: "file"`), `POST /api/cut/transcribe`, `GET /api/cut/transcript?path=`, `GET` and `POST /api/pieces`, `GET /api/lines?path=`, `POST /api/lines` (`keep`, or `action`: add, update, remove, move, clean, set), `POST /api/lines/render` (`ids`, `only: "file"`). The point is `POST /api/state { point }`.

## Footage player

Click a clip in the Start step to play it above the list. With more than one clip, each shows its place in the order: drag a clip onto another, or use its arrows, to move it, and the x removes one while the rest stay in order. The draft uses that order (`POST /api/footage/move`).

![The footage player: the take, the waveform with the playhead, and the transcript with the current word lit](studio/player-desktop.png)

- Click the picture or the play button, or press Space, to play and pause. J and L jump 5 s back and forward, K pauses, the arrow keys move 1 s.
- Click or drag on the waveform to scrub. Drag further than a quarter second and it selects that stretch instead, snapped to whole words: the start moves to the start of the word it lands in (or the next word, in a pause), the end to the end of its word (or the word before). A selection never starts or ends mid-word. **Play it** plays just that stretch, **Add as a clip** makes it a cut on the Cut step, and **Note for my agent** sends it to the chat with the take, the from and to times and your words (`POST /api/comment { t, end, source }`).

<img src="studio/wave-select.png" width="620" alt="The footage player with a stretch selected on the waveform, from 0:01 to 0:03 on whole words, and Play it, Add as a clip and a note for the agent">
- **Show transcript** transcribes the clip; the current word lights up as it plays and a click on a word jumps there. Select a few words to make a clip from them on the Cut step.
- Files over 300 MB, and ones a browser cannot play (.mkv, .avi, HEVC and other codecs), play from a 540p H.264 preview copy made once in the background. The page says when it is playing one.

API: `GET /api/footage/info?path=` (length, size, codec, preview copy status), `/api/footage/proxy?path=`, `/api/footage/peaks?path=`.

## Record now

Film takes on the **Recording** tab with this computer's camera and mic (**Use a recording** on Start opens it). Click **Record now**, then **Turn on camera**; the browser asks once for the camera and mic.

<p>
<img src="studio/record-desktop.png" width="520" alt="Studio Record now: a 9:16 camera preview with head and caption guides, the record button and timer, camera and mic pickers with a level meter, the frame, mirror, guides, countdown and teleprompter switches, the script box, and a saved take marked In footage">
<img src="studio/record-phone.png" width="200" alt="Studio Record now on a phone: the 9:16 camera preview with framing guides, with the timer and record button below">
</p>

- **Camera and mic.** Pick either from the lists (they fill in after you allow access). The bar under them is a live mic level.
- **Frame.** 9:16 (default, for reels), 16:9 or 1:1. The preview shows the whole camera; the recording is cropped to the frame from the middle of the picture, at the camera's full resolution (up to 1920 px on the long side).
- **Mirror preview.** Flips only the preview, like a mirror. The take is saved the right way round.
- **Framing guides.** Rule-of-thirds lines, a head zone and the caption band. Keep your head in the zone: kinetic titles can then sit behind your head and captions sit below it, inside the reels safe area from `kit/exports.json`.
- **Countdown.** 3, 2, 1 before it records (a switch turns it off). Then pause, resume and stop, with a timer.
- **Teleprompter.** Pick a script from the Scripts area (or paste one). It sits in a band at the top of the preview, near the lens, so your eyes stay close to the camera, and it scrolls smoothly at your speed: each line takes as long as it takes to say at your words per minute, and a `[pause]` mark holds its line 1.5 s longer. It starts when recording starts, after the countdown, and stops when you pause. The current line is highlighted; set the text size and mirror the text for a beam-splitter rig. Voice-follow pacing is not used: Chrome's speech recognition sends the audio to a server, and Studio keeps everything on this computer.
- **Speed while it scrolls.** A speed bar sits right under the text: minus and plus (10 WPM a step), a slider, and the speed as WPM with a slow, normal or fast label (under 130 is slow, 130 to 175 normal, above that fast). The up and down arrow keys do the same. Changing it mid-take speeds up or slows down from where you are, with no jump. Studio remembers the speed in this browser.
- **Rehearse.** With the teleprompter on, **Rehearse** scrolls the script with nothing recorded, camera on or off. Pause, resume and stop it yourself (Space pauses it too). Starting a take ends a rehearsal.
- **Pop out.** The arrow button on the speed bar (or **Pop out the teleprompter** on the right) opens the teleprompter in its own small window that you can drag next to your camera and resize. In Chrome and Edge it is a Document Picture-in-Picture window, which stays on top of other apps; in other browsers it is a normal window (allow pop-ups for Studio if the browser blocks it). It is the same teleprompter, not a copy: the script, speed, current line, mirror and text size, rehearse, the countdown, recording, pause and stop are shared, and the controls in either window work. Close it, or click **Back to page**, and the teleprompter returns to the page.
- **Keys** while the recorder is on screen (in the pop-out too): Space records or stops (or pauses a rehearsal), P pauses or resumes, up and down change the speed, left and right move a line.

<p>
<img src="studio/teleprompter-speed.png" width="520" alt="Rehearsing in Record now: the teleprompter text scrolls at the top of the preview, with the speed bar under it showing minus, a slider, plus, 150 WPM and Normal, and the pop-out button; Rehearsing, not recording, next to the record button">
<img src="studio/teleprompter-popout.png" width="300" alt="The teleprompter pop-out window: Rehearsing, text size and Mirror at the top, the script in large type with the current line bright, and the speed bar with Stop at the bottom">
</p>

- **Takes remember their script.** A take filmed with the teleprompter on keeps a copy of the script text. `studio_takes` shows it, and the next draft passes it to Whisper as a hint (`TX_PROMPT`, read by `kit/tx.py` and `kit/clip.py`), so names and unusual words in your captions come out spelled the way the script has them.
- **Takes.** Each take is listed with a thumbnail and its length. A new take is kept and in the footage as soon as it is saved. **Keep take N** makes that take your footage: the other takes you filmed for this video leave the edit (their files stay under Your recordings, and clips you uploaded stay), and you land back on Start. **Retake** sits on the newest take in your footage: it throws that take away and records again, so the new take replaces it (for a take filmed before you opened the recorder it asks first), and the bin deletes a take's files. **Back to my video** at the top of the recorder takes you to Start with every take as it is.
- **Mic check.** We listen to the mic level while you film. If a take is silent, the recorder says so before you leave: "We couldn't hear you in this take. Check your mic is on and picked, then record again." Cut shows the same line when we read a take and find no words.

**How a take is saved.** The page records with MediaRecorder (webm in Chrome, Edge and Firefox, mp4 in Safari) and sends it to Studio in numbered pieces about once a second while you film, so a long take survives a slow request: a failed piece is retried, a repeated piece is ignored, and pieces arriving out of order are refused until the missing one comes. On stop, Studio converts the take with FFmpeg to an H.264 and AAC mp4 at 30 fps with a thumbnail, in `inbox/studio/<job>/takes/` (gitignored, next to uploaded footage), adds it to the footage and posts "New take recorded: 42 s (take 3)" in the Studio chat, which your agent reads with the session context. If you switch steps while filming the take keeps going and a red Recording badge in the top bar brings you back; when you are not recording, leaving the step turns the camera off.

**Agents.** `studio_takes` lists the takes (id, file, thumbnail, seconds, status, kept) and keeps, unkeeps or discards one, or with `only` makes one the video's footage and takes the other takes out. The page uses `POST /api/record/start`, `/api/record/chunk?id=&seq=`, `/api/record/finish`, `/api/record/abort`, `/api/record/take` and `GET /api/record/takes`.

**Where it works.** Browsers only allow the camera on a secure page, and `http://127.0.0.1` or `http://localhost` on the same computer count as secure. Studio listens on 127.0.0.1 only and never opens itself to your network, so to film on a phone, run Studio on the phone itself or put it behind your own https. If the camera is blocked, missing or busy in another app, the recorder says so in one line with a Try again button. Tested in Chrome with a fake camera and mic; see What is not tested in the changelog.

## Scripts

The Scripts area on the Recording tab holds what you will say on camera, per reel (job). It shows once a video is named. Scripts are files in `jobs/.studio/scripts/<job>/` (gitignored, next to the session).

<p>
<img src="studio/scripts-desktop.png" width="520" alt="Studio Scripts area: the script list, the editor with Hook, Body, CTA and Pause buttons and a WPM box, the stats line with section times, and Read it in Record">
<img src="studio/scripts-phone.png" width="200" alt="Studio Scripts area on a phone: the script list above the editor and its stats">
</p>
<p>
<img src="studio/teleprompter-desktop.png" width="520" alt="Studio Record now while recording: the teleprompter band at the top of the preview with the current line highlighted, and the script, pace, text size and mirror text controls">
<img src="studio/teleprompter-phone.png" width="200" alt="Studio teleprompter on a phone, the current line highlighted at the top of the preview">
</p>

- **Edit.** New, rename (the title box), duplicate and delete. The editor saves as you type and shows the word count and read time at the script's WPM (default 150).
- **Marks.** A line that is only `[hook]`, `[body]` or `[cta]` starts a section; the stats show when each starts. `[pause]` anywhere is a breath: it adds 1.5 s and the teleprompter holds there.
- **Ask for one.** Type a request under the editor ("write a 30 s script on cold showers", "rewrite this tighter") and it goes to whoever answers the chat. After a reference breakdown, **Write script from this reference** sends your agent a Studio message with the teardown, so the script follows the reference's hook, pacing and beat times.
- **Who writes.** Your terminal agent writes with `write_script`: it follows `skills/script-craft` first (a hook in the first 1 to 2 seconds, only details you actually gave it; skipped on a word-for-word recreate), then a humanizer skill: its own if it has one, otherwise the bundled `skills/humanizer` ([blader/humanizer](https://github.com/blader/humanizer), MIT, by Siqi Chen). You can also ask it to **check my script**. With an API key or a local model, the Studio chat writes the script itself and follows a short form of the same rules (`SCRIPT_CRAFT_RULES` and `HUMANIZER_RULES` in `kit/studio/scripts.mjs`); em dashes are removed either way. In keywords mode the page says in one line that writing scripts needs an agent, an API key or a local model.
- **From a reference.** **Pull script** on the **Teardowns** tab puts a reference's own words in Scripts: `[hook]` for its opening seconds, `[body]`, `[cta]` when it ends by asking for something, and `[pause]` at gaps over 1.2 s. The words come from its teardown, or Studio transcribes it. **Adapt to my topic** rewrites it for your topic in the same structure, with about the same lines, pauses and pacing: your agent gets the ask and saves it with `write_script` after script-craft and the humanizer, or the API or local model writes it with those short rules. The original stays next to it.
- **Read it.** **Read it in Record** opens the recorder with that script in the teleprompter (see [Record now](#record-now)).

API: `GET /api/scripts`, `GET /api/scripts/get?id=`, `POST /api/scripts` (create, or replace with `id`), `POST /api/scripts/action` (`delete`, `duplicate`, `rename`), `POST /api/reference/script` (pull), `POST /api/scripts/adapt` (`{ id, topic }`), `POST /api/scripts/from-reference`. MCP: `list_scripts`, `get_script`, `write_script`.

## Footage from a link

![A link box under the drop zone, a Google Drive file downloaded into the footage, and a private link that says it needs a login](studio/footage-link.png)

Paste a link in the box under **Drop video here** and click **Add**. Studio downloads it into `inbox/studio/<job>/` and adds it to the footage, the same as an upload, with its size and a progress bar while it comes in. No account sign-in is involved.

- **Dropbox.** A shared file link (`dropbox.com/s/...` or `dropbox.com/scl/fi/...?rlkey=...`). Studio asks Dropbox for the file itself with `dl=1`.
- **Google Drive.** A shared file link (`drive.google.com/file/d/<id>/view`, `open?id=` or `uc?id=`). Studio uses Drive's `uc?export=download` link. A file too big for Drive's virus scan answers with a "can't scan this file" page first; Studio reads its confirm form and goes on to the file (its own code, no extra library).
- **Plain video URLs** that answer with a video file (mp4, mov, m4v, webm, mkv).
- **What fails, and the line it shows.** A private, expired or sign-in link: "This link needs a login. Make it public or download it and drop the file in." A folder link, a link that opens a web page, or a file that is not a video each say so. Folder links are not supported yet: share the file itself.
- **Limits.** 20 GB per file (`STUDIO_FOOTAGE_MAX_BYTES`). A download can be cancelled; a failed one can be dismissed. A file never overwrites another with the same name.

The page uses `POST /api/footage/url { url }` and `POST /api/footage/import { id, action: cancel | dismiss }`; progress is in the session's `imports` list. Code: `kit/studio/cloud.mjs`, tested against a local mock of Dropbox and Drive in `tests/studio-connect.test.mjs` (no real Dropbox or Drive in CI).

## Reference links

![A YouTube link downloaded and broken down into length, shots, BPM and pace, a shot timeline with a beat grid, what was found as tags, and suggested picks](studio/ref-url-desktop.png)

The breakdown is visual: four numbers (length, shots, BPM and energy, average shot), a timeline of the shots with a beat grid at the measured BPM, tags for what was found, and suggested picks you click to add (or Pick all). It also says which teardown engine ran; the built-in fallback is rougher, so treat its finds as guesses.

- **Queue.** Paste several links at once; they download and tear down one at a time, in their own lane (a Draft or a Render can run meanwhile; a Draft on Recreate that needs a reference still being read says so), each with its status (waiting, downloading with a progress bar, breaking it down, ready, failed with the reason) and Stop, Try again, Remove and "Use this one" buttons. The newest ready one is used unless you pick another.
- **Title effect and exit (1.29.0).** On Text and graphics, the Text layer has a small group, Title effect and exit (one each): pick one effect (typed, slot roll, count up, stacked lines, decode, flap board) and one exit (blow up, polaroid, glitch slice, dip to black) for the titles of the reel. Picking another replaces the first. With a reference in use its titles keep the effects we read from it; your pick is for the titles that have none.
- **Read the titles with my agent (1.29.0).** The breakdown has one small card for titles. The text reader often misreads designed titles, so your agent can look at pictures of the reference instead: we make contact sheets of the stretches with big text, each frame labelled with its time. **Send to my agent** shows when your agent is connected and puts the request in the Studio chat; **Copy for my agent** copies the same instruction for any agent that can see pictures. Your agent sends back each title as it was designed (its lines, the key word and its look, how it builds, its effect and exit), and the card then says "Titles read by your agent" with how many. The recipe is made again with them, and reading the reference again keeps them. If your chat backend is Anthropic or OpenAI with a key, the card also has **Read them with** that provider: the pictures are sent to it only when you click that button, and the line beside it says so. For agents: `set_reference_titles`, and `studio_get_reference_teardown` returns the sheets and the instruction.
- **Where it is (1.28.0).** While a reference is read, one line under its progress bar names the stage in plain words: Downloading, Finding cuts, Reading captions, Reading camera moves, Transcribing, Reading music and sounds, Reading graphics, Reading framing, Reading colors, Putting it together. The bar follows the real stages, and a folded list under the line ("6 of 10 steps done") shows every stage with a check as each finishes. It shows on Start and in the reference view of Picture, and a reload shows the same line. When a stage stops, the line says which one ("We stopped while reading graphics. Nothing was changed.") with **Try again**. If something the breakdown runs on is missing on this computer (the Python tools or ffmpeg, or what a failed link needs), **Fix it** sits beside it and installs it for you. The time a stage has run shows next to its name, and after 45 s the line adds "Still working. This step can take a few minutes." Agents see the same on each queue item as `stages` (`stage`, `label`, `percent`, `list`) in `studio_get_reference_teardown` and the state.
- **Downloaders.** YouTube, TikTok, X, Vimeo and most video pages go through [yt-dlp](https://github.com/yt-dlp/yt-dlp), an optional free program. The one-line installers add it to the kit's venv; without it, the reference view shows **Install** and the agent buttons (or put its standalone program on your PATH, or set `YTDLP=/path/to/yt-dlp`). It runs as a separate program; none of its code is in the kit. A direct video link is downloaded by Studio itself. Instagram uses the kit's [instaloader](https://github.com/instaloader/instaloader) helper (MIT): one public post, anonymous, never a login. Without yt-dlp, the link fails with the reason in plain words and the fix buttons.
- **Where it goes.** By default `teardown-in/studio/<job>/` in the kit, which git ignores. Pick any folder in [Settings](#settings). Downloads never go into the repo's tracked files, and the teardown (`teardown/studio-<job>-r<id>/`: Reel.md, teardown.md, contact sheet) is gitignored too.
- **Long videos.** Studio keeps the first 90 seconds for the teardown (`STUDIO_REF_MAX_SECONDS` changes it); with ffmpeg present yt-dlp downloads only that part.
- **Teardown.** The same `npm run teardown` as the CLI (rea-video when installed, otherwise the built-in analyzer). `STUDIO_TEARDOWN_ARGS` adds flags, for example `--engine lite --no-asr` for speed.
- **Borrow a few parts and Recreate** work the same for links and files: Borrow a few parts makes `packs/local/ref-<job>/` from the teardown, Recreate drafts with its Reel.md. Borrow a few parts takes its picks (transitions, titles, pace) and leaves your Look as it is. Recreate takes the look along with the cuts and timing. Copy the look (1.28.0) takes the look and sound, and the timing comes from your own words.
- **Which engine read it.** When the built-in fallback read the reference, the reference view says so and offers **Install** for rea-video, plus Send or Copy for my agent (it is also an optional step in `npm run setup:all`). The fallback finds fewer shots and no titles. When rea-video is installed but does not start or stops part way, the breakdown no longer stops: the built-in reader takes over, the view says "rea-video did not start, so our built-in reader read this one", and **Fix it** there installs rea-video again. A finish is never taken from a black frame or a shot under 2 s.
- **Made for the menu (1.22.0).** When the reference has a graphic or effect the menu lacks, the teardown makes it as a small HTML and CSS scene (`kit/scenes.cjs`) and adds it to the menu with a **Made for you** badge, under "Made from your references" in Graphics on Text and graphics (stickers, styled text labels) or Color and finish on Picture (light leaks, flashes and other effects its description names). It is kept in `scenes/local/` (gitignored) for every later job, and the recipe carries it in `scenes.json` beside Reel.md. A scene draws the way a Make card does: headless Chrome with JavaScript off and every request blocked, each frame at its time, on a clear background over your video. A label scene shows a word you say at that moment, never the reference's word. Your agent can make one too (`studio_make_scene`, or `POST /api/scenes`); it shows up without a reload. The reference card says what was made and, on Recreate, what else it brings: its shots, framing, cutaway spots, sounds and no music bed.
- **Effects, camera and colours (1.24.0).** Recreate follows the reference's transitions (flash, whip, zoom, dissolve and the rest), its camera inside a shot (a slow push, pull or drift, a handheld shake) and its colours: the closest theme with its accent on titles, stickers and cards. With a Gemini or OpenAI key in Settings, Studio also asks a vision model to describe each shot, so effects it names (a light leak, confetti, a spin) are made for you as scenes. In Borrow a few parts, those effect scenes follow the **Effects** switch.
- **Rights.** Only download videos you have the rights to use as a reference, and follow each site's terms. Studio uses a reference to learn its style and structure; your reel is made from your own footage.

## Settings

![Settings in a side sheet: who answers the chat, the terminal note switch, a link to Connectors, and the folders with Browse](studio/settings.png)

The settings button (top right, the sliders) opens a side sheet and saves to `jobs/.studio/settings.json`, which git ignores. Environment variables win over it.

| Setting | Default | Environment |
|---|---|---|
| Who answers the Studio chat | your terminal agent | `STUDIO_CHAT` = `agent`, `local`, `anthropic`, `openai`, `auto` (a key if set, else keywords) or `keywords` |
| Local model server and model | Ollama at `http://127.0.0.1:11434/v1`, first model it lists | `STUDIO_LOCAL_URL`, `STUDIO_MODEL` |
| Reference downloads | `teardown-in/studio/<job>/` in the kit | `STUDIO_DOWNLOADS` |
| Also copy finished reels to | none (reels stay in `jobs/<job>/`) | `STUDIO_RENDERS` |
| Action notes from the terminal | on | |

### Picking a folder

![Settings folder fields with Browse, Folder list, Open folder and Reset to default](studio/folder-fields.png)

Each folder field (Reference downloads, Copy finished reels to, and the Vault folder under Connectors) takes a typed full path, or:

- **Browse** opens your computer's own folder dialog and fills in the full path: File Explorer's folder picker on Windows (PowerShell `FolderBrowserDialog`), Finder's "choose folder" on macOS (`osascript`), zenity or kdialog on Linux. A browser cannot hand a page a full path, so the local server opens the dialog.
- **Folder list** (and Browse when there is no dialog, for example Linux without zenity or kdialog, or a computer with no screen) opens Studio's own list: quick places (Home, Desktop, Downloads, Videos, Documents, the kit folder, drives and mounted volumes), a clickable path, Up, Home, **New folder** and **Use this folder**.
- **Open folder** shows the folder (or the default one) in Explorer, Finder or your file manager. **Reset to default** empties the field.

Click Save to keep a change.

![The folder list: quick places, the path, folders and Use this folder](studio/folder-browser.png)

What the folder list can see: folder names only, never files or what is in them, and only under your home folder, the kit, drives (Windows) and mounted volumes (`/Volumes`, `/media`, `/mnt`). Hidden folders (names starting with a dot), AppData, `~/Library` on macOS, the recycle bin and the Windows system folders are never listed or opened. The folder routes (`/api/folders`, `/api/folders/new`, `/api/folders/open`, `/api/folders/pick`) answer only on localhost and only to the Studio page itself (they need the `x-studio-page: 1` header and refuse cross-site requests). Your agent has no folder tools; it sets folders with `studio_settings`.

Theme (dark or light) and Glass panels (on, or solid panels for older computers) live under Look in Settings (a group in the sheet) and are saved in the browser, not in the file.

### Connectors

![Connectors: Pexels saved on this computer and tested, other providers not set, with Get a key and Docs links](studio/broll-keys.png)

**Connectors** (the button at the top of the chat page; in the classic page, More, Connectors, also linked from Settings and the B-roll step) has one entry per provider: Pexels and Pixabay (free stock), Higgsfield, OpenAI, Google, Replicate and fal (generate, paid on your account) and Anthropic (text: b-roll ideas and the chat). Each entry says Not connected, Key saved (until a Test passes), Connected or Needs attention, and where the key is from (the environment, or saved on this computer), never a character of it. Paste a key and **Connect**, then **Test** (one documented, free call: Pexels and Pixabay search one result, Higgsfield asks a free estimate, OpenAI, Anthropic and Google list models, Replicate reads the account; fal documents no check, so it says so), **Remove**, or follow **Get a key** and **Docs**.

Keys are saved in `jobs/.studio/keys.json` (next to the session, `STUDIO_DIR` moves it), written owner-only (chmod 600), in a folder git ignores. A key in the environment wins: `PEXELS_API_KEY`, `PIXABAY_API_KEY`, `HF_API_KEY_ID` and `HF_API_KEY_SECRET`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` or `GOOGLE_API_KEY`, `REPLICATE_API_TOKEN`, `FAL_KEY`. Keys are never logged, never sent to the page and never given to your agent: `broll_providers` says only set or not and where from. A saved OpenAI or Anthropic key also answers the Studio chat. The sheet also lists which b-roll sources are on, the **Allow generating** switch with a model per provider, and the b-roll library folder.

The Posting group holds your Buffer key and the keys for the video host (Cloudflare R2, Cloudinary) used by the [Post view](posting.md) of the Render step. Their environment names are `BUFFER_API_KEY`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`, and `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET`.

Folders must be full paths; Studio makes them if needed and checks it can write there before saving. The `studio_settings` MCP tool reads and changes the same file.

## Chat

The chat has a Close button at every width. On a wide screen it puts the chat away and the page takes the room; the chat button in the top bar brings it back, and a reload keeps it where you left it. On a phone it closes the chat sheet.

On a wide screen you can also change how wide the chat is: drag the bar on its left edge. It starts 340 px wide and goes from 300 px up to 480 px; in a smaller window it stops sooner, so the steps keep at least 560 px. Double-click the bar to go back to 340, and your browser remembers the size. With the keyboard, Tab to the bar and use the left and right arrows, Home and End, or Enter to reset. The chat page has the same bar between the chat and the storyboard: see [chat-first.md](chat-first.md).

The Studio chat is answered by one of these, picked in Settings:

- **Your terminal agent (default).** Claude Code, Codex, Cursor or any MCP client, running in your terminal. See the next section.
- **A local model.** Any OpenAI-compatible server on your computer: [Ollama](https://ollama.com) (`http://127.0.0.1:11434/v1`), LM Studio (`http://127.0.0.1:1234/v1`) or the llama.cpp server (`http://127.0.0.1:8080/v1`). "Find models" lists what the server has. No key needed (`LOCAL_LLM_API_KEY` if yours asks for one).
- **Claude or OpenAI API.** Set `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` before starting Studio (`STUDIO_MODEL` picks the model; `ANTHROPIC_BASE_URL` and `OPENAI_BASE_URL` point at compatible servers). Keys stay in your environment; nothing is saved.
- **Keywords only.** No model: vibe words (calm, calmer, cinematic, hype, fast, clean, magazine, techy, retro, silent and more, in `kit/studio/vibes.json`), pack and effect names, "no ..." to forbid, and "the transitions from the reference" (or titles, captions, grade, graphics, effects, music, beats, or everything).

Every backend gets the session and the reference teardown, so "use the transitions from this reference but calmer" works in each, and every change is checked against the engine's names before it is applied.

### Ask my agent and Apply (1.17.0)

**Ask my agent** sits in the bar at the bottom of every step, next to Next. It opens a few prompts for that step ("Pick the strongest hook" on Cut, "Make it calmer" on Picture, "Use fewer sounds" on Music and sounds, "Check the draft for me" on Review) and a box for your own words. The message goes to the Studio chat with the step in front ("(On the Cut step) Pick the strongest hook"), and the chat opens (`POST /api/chat { text, step }`).

When your agent answers with a change for you to decide on, the answer carries an **Apply** button (and **Show me**, which opens the step). Nothing changes until you click it; then it says Applied and the chat notes what changed. The agent sends it with `studio_reply { text, suggest: { patch, combo, step, label } }`: `patch` is any `studio_set_selections` change, `combo` a Combo of piece ids from `get_pieces`. A suggested patch with a bad name is refused before you see it. `POST /api/chat/apply { id }` applies one, once.

<img src="studio/apply.png" width="360" alt="The chat with an agent answer, The magazine Look fits this hook, and its Use magazine and Show me buttons">

## Your terminal agent in Studio

![Studio chat with Claude Code connected and listening: page messages marked answered, an action note for an edit made from the terminal](studio/chat-agent.png)

You tell your agent, in its terminal: **"Set up Studio from AGENTS.md and run the Studio chat loop."** It runs `npm run setup:all` (everything installs up front; it tells you only what it cannot do itself), registers the kit's MCP server in its own config (the [Connect agent](#connect-agent) sheet shows the same lines), asks you to restart it once so the tools load, starts Studio (`studio_start`), opens the page, and listens. The steps per agent are in [AGENTS.md](../AGENTS.md#studio-set-it-up-and-be-the-agent-in-it) and the loop is in [skills/aigent-studio/SKILL.md](../skills/aigent-studio/SKILL.md).

### Connect agent

<p>
<img src="studio/connect-desktop.png" width="520" alt="The Connect agent sheet: waiting for your agent, a grid of agents with Claude Code picked, and numbered steps with the claude mcp add command and the hook command filled in with this install's paths, each with a copy button">
<img src="studio/connect-phone.png" width="200" alt="Connect agent on a phone: the same agent grid and steps as a full-screen sheet">
</p>

**One line from scratch.** On a computer without the kit, paste this into any agent that runs commands. It follows [docs/install.md](install.md): finds the OS, reuses or clones the kit, runs the installer and `npm run setup:all`, connects itself with the steps below, starts Studio, checks `setup_status` and tells you only what it cannot do. The Connect agent sheet shows the same line at the top.

```
Read https://github.com/wrg32786/aigent-talking-head/blob/main/docs/install.md and follow it to install, set up and connect Talking Head Studio in this agent, then open Studio.
```

**Connect agent** in the top bar (also in the empty chat and in Settings) opens a sheet where you pick your agent: Claude Code, Codex CLI, Cursor (CLI and IDE), Gemini CLI, OpenCode, Windsurf or another MCP app, or Other / generic MCP. For the one you pick it shows exactly what to do, each with a copy button:

1. The one line that adds the Studio MCP server, or the config to paste, with the real absolute paths of this install filled in (Node, `kit/mcp.mjs` and the kit's Python). The server writes these itself, so they are right for your computer.
2. For Claude Code, the hook install (`node kit/studio/connect.mjs claude --user`).
3. Restart the agent once.
4. The one sentence to say to it: "Run the Studio chat loop".

**Let my agent set it up** gives one prompt to paste into any agent instead: it points the agent at AGENTS.md with the paths, and the agent registers itself and starts listening.

The sheet shows the connection live: "Waiting for your agent", then "Connected: Claude Code, busy in the terminal" or "Connected: Claude Code, listening" in green as soon as it connects. Studio remembers the agent you picked (`agent` in `jobs/.studio/settings.json`). The page reads `GET /api/connect`; the commands come from `kit/studio/agents.mjs`, which `npm run studio:connect` also uses.

<img src="studio/connect-connected.png" width="520" alt="Connect agent after the agent connected: a green check with Connected: Claude Code, listening, and the Let my agent set it up prompt">

**What each command is based on.** Checked against each agent's own docs on 2026-11-19:

| Agent | What Studio shows | Source | Checked |
|---|---|---|---|
| Claude Code | `claude mcp add --env PYTHON=... --transport stdio --scope user aigent-talking-head -- <node> <kit>/kit/mcp.mjs`, then the hook | [code.claude.com/docs/en/mcp](https://code.claude.com/docs/en/mcp) (`--env` before the name needs another option between, so `--transport stdio` sits there; `--` separates the server command), [hooks](https://code.claude.com/docs/en/hooks) | yes |
| Codex CLI | `codex mcp add aigent-talking-head --env PYTHON=... -- <node> <kit>/kit/mcp.mjs`, or `[mcp_servers.aigent-talking-head]` with `command`, `args`, `env`, `tool_timeout_sec = 3600` in `~/.codex/config.toml` | [developers.openai.com/codex/mcp](https://developers.openai.com/codex/mcp) | yes |
| Cursor (CLI and IDE) | `mcpServers` JSON in `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project); the `agent` CLI reads the same file (`agent mcp list`) | [cursor.com/docs/context/mcp](https://cursor.com/docs/context/mcp), [cursor.com/docs/cli/mcp](https://cursor.com/docs/cli/mcp) | yes |
| Gemini CLI | `gemini mcp add --scope user -e PYTHON=... aigent-talking-head <node> <kit>/kit/mcp.mjs`, or `mcpServers` in `~/.gemini/settings.json` | [gemini-cli docs/tools/mcp-server.md](https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md) | yes |
| OpenCode | `opencode mcp add aigent-talking-head --global --env PYTHON=... -- <node> <kit>/kit/mcp.mjs`, or `mcp.servers` with `type: "local"`, `command` as an array and `environment` in `opencode.jsonc` | [opencode.ai/docs/mcp-servers](https://opencode.ai/docs/mcp-servers/) | yes |
| Windsurf or another MCP app | the common `mcpServers` JSON | [docs.windsurf.com/windsurf/cascade/mcp](https://docs.windsurf.com/windsurf/cascade/mcp) now opens the Devin Local docs, which name `~/.config/devin/mcp_config.json` but do not show its format | **not verified**: marked in the sheet |
| Other / generic MCP | the stdio command and the `mcpServers` JSON | [modelcontextprotocol.io: connect local servers](https://modelcontextprotocol.io/docs/develop/connect-local-servers) | yes |

By hand, from the kit folder, `npm run studio:connect -- claude` (or `codex`, `cursor`, `print`) still writes the config for you.

**Two channels, one agent.** The Studio chat shows only the Studio conversation: what you type in the page, the agent's answers to it, and short action notes. Your terminal conversation stays in the terminal and is never copied into Studio. Edits are shared: whatever the agent changes, from either conversation, updates the page live. When it changes the edit because you asked in the terminal, Studio shows a one-line note such as "Claude Code: picked transition whip (from the terminal)." Turn those notes off in Settings.

**How a Studio message reaches the agent.** A terminal agent cannot be interrupted in the middle of a step, so:

- **Idle and listening:** it waits on `studio_wait_for_message` and answers within a second or two. The page shows "Claude Code connected, listening".
- **Busy in the terminal:** the message queues. The agent checks `studio_get_pending` at the start of each turn. In Claude Code, the Studio hook (`kit/studio/hooks/studio-pending.mjs`, installed by `npm run studio:connect -- claude`) adds "N Studio messages waiting" to its context after each tool call, when you send it a prompt, and when it finishes a turn, so it picks them up at its next step. Codex and Cursor have no equivalent hook here; they rely on the per-turn check in AGENTS.md. A long command (a render) still finishes first.
- **On the page:** each message you send shows Queued, then Seen, then Answered with a check. The badge at the top of the chat shows "Claude Code, listening" (green), "busy" (amber, messages wait for its next step) or "No agent" (red), and an empty chat shows the one line to say to your agent with a copy button.

**MCP tools for the channel:** `studio_start`, `studio_wait_for_message`, `studio_get_pending`, `studio_reply` (Studio channel only; `replyTo` marks messages answered), `studio_make_scene` (an effect or graphic the menu lacks, see [Reference links](#reference-links)), `studio_set_selections` with `origin: "terminal"` for terminal edits, plus `studio_add_reference_url`, `studio_get_reference_teardown`, `studio_settings`, `studio_takes`, `list_scripts`, `get_script`, `write_script`, `studio_get_state` and `studio_run`. Presence is in `jobs/.studio/agent.json`; the hook reads `GET /api/agent/pending` (localhost only).

`npm run studio:agent` starts Studio in the background and prints its URL as JSON (`--no-open`, `--port`, `--stop`), so an agent's terminal is not held by the server. `tests/studio-agent.test.mjs` runs the whole loop with a scripted MCP client acting as the agent.

![Studio on a tablet: the Style step (now Picture) with the chat beside it](studio/tablet.png)

## AG-UI

Studio also speaks [AG-UI](https://github.com/ag-ui-protocol/ag-ui) (MIT), the open event protocol between agents and user interfaces, so an AG-UI client can watch Studio or talk to it. `kit/studio/agui.mjs` maps the session onto AG-UI event shapes; it has no dependencies and copies no AG-UI code.

- `GET /api/agui/events` is an observer stream: `STATE_SNAPSHOT` and `MESSAGES_SNAPSHOT` first, then `STATE_DELTA` (RFC 6902 JSON Patch on the edit: job, footage, pack, picks, music, sound, pace, export, reference), `TEXT_MESSAGE_START`, `TEXT_MESSAGE_CONTENT` and `TEXT_MESSAGE_END` for each answer, `STEP_STARTED` and `STEP_FINISHED` for drafts, renders and reference downloads, and `CUSTOM` events `studio.message_status` (queued, seen, answered) and `studio.action_note`.
- `POST /api/agui` takes a `RunAgentInput` and streams a run: `RUN_STARTED`, the status of the message, the answer as text message events, a `STATE_SNAPSHOT`, then `RUN_FINISHED`. The last user message goes into the Studio chat, the same channel as the page, so whoever answers the Studio chat answers it (your terminal agent by default). `forwardedProps.timeout_s` (default 300) bounds the wait; if no answer comes in time the run finishes with `result.status` still queued or seen, and the message stays in the chat.

Like the rest of Studio, both endpoints answer on localhost only and refuse cross-site browser posts. Tool calls are not mapped: the agent's tools are its MCP tools, and AG-UI clients see their effect as state deltas.

## B-roll

![The B-roll step: four spots picked from what was said, a quote card on spot 1 as a full cutaway with How it sits, Timing and Why this, and a counter card picked by Studio on the last spot](studio/broll-spots.png)

The B-roll step sits between Text and graphics and Music and sounds. It needs a draft, and we make one for you: when you leave Cut with footage and clips, or open B-roll with no draft, a draft starts quietly in the background (the same draft as Review's button: a plan, no video). B-roll shows the progress in place and the spots appear when it is done. If the draft cannot start (no footage yet, or a repo link is missing), B-roll says so with **Make the draft** or **Go to Start**. Its **spots** come from the draft: every segment of `build/cut.json` is a spot, and a segment longer than 10 s splits at the end of a caption into spots of about 7 s (`spots` in `kit/studio/lane.mjs`), so a long take is no longer one beat holding every word. When the reference cuts to b-roll (its b-roll parts in What to swap), the spot at the same point of your reel splits there and says **REF**. **Add a spot** splits a spot at a time you type; the b-roll already placed stays on the words it was on. The voice keeps running under every insert; the insert's own sound is dropped.

A clip says where it came from in plain words: **Made in Studio** for a card made here, **Your library**, **Your upload**, **Stock**, **Screen recording**. While a card with its own text is on screen (a made quote, chart or code card, or a repo card), titles and stickers wait, so no word is laid over the card's text.

**B-roll picks itself.** After every draft (when **Picks itself after each draft** is on, the default), Studio reads each spot's words and keeps about one idea every 6 to 10 s, the first spot too (never in its first 1.2 s, so the hook shows your face first):

- A number said ("312 percent", "$5,000", "doubled") becomes a **counter card**, a quote ("she told me...") a **quote card**, anything else a search on the spot's strongest nouns (not verbs like follow or make).
- Your library comes first: a clip whose name or tags match, else an upload of the kind the spot likes (testimonials and product demos on proof spots, screen recordings on tips, lifestyle on stories).
- Studio puts on what it can place for free: a library clip, Pexels or Pixabay when you set a key, a card when Chrome is here. A spot with only a search waits for you. Generating never runs on its own.
- Each idea starts on the word it is about and says **why** ("You say "doubled". Show it as a number."). Placed spots say **picked**; the chat says how many were placed.

**How b-roll sits (1.28.0).** A fold under the spots holds the b-roll layer: split, match cut, phone fan, carousel and screen card, as tiles you pick or forbid like any other layer. `#menu=broll` opens it.

**Clear all B-roll** (when any spot is filled) takes every clip off the timeline. It asks first, then **Undo** puts them back. Library clips are unchanged.

**Suggest b-roll again** runs the same rules on the empty spots. Click a spot to see **How it sits**, **Timing** and **Why this**, **Use it** or **Keep empty** for an idea, and **Remove** for what is there. **Use it** tries the idea's clip, its card, a library match, then stock with a key; with none of those the spot stays empty and it says what to add. With no Chrome it says so and shows the Chrome fix button.

**Options for this spot:**

| Option | What it does |
|---|---|
| Library | Your b-roll folder, reused by every job. Search names and tags (orientation, dark or bright, colour, still or moving, short or long, the source's own tags, the kind). |
| Your uploads | A video (mp4, mov, webm, m4v, mkv) or a picture (jpg, png, webp), copied into the library. **It is** asks what it is: Testimonial, Product demo, Screen recording or Lifestyle. **It is raw: cut it into pieces first** (on for testimonials) cuts it before it lands, below. |
| Stock | Pexels or Pixabay with your own free key. Words, orientation and longest length; hover to preview; **Use** downloads the file nearest 1080p into the library with its license and credit. |
| Made card | A chart, counter, quote, code card, terminal card or your own HTML and CSS scene, rendered here with headless Chrome (JavaScript off, no network). An idea's card opens filled in. |
| Animated built-in | Nine more cards the B-roll brain and a connected agent can make, drawn the same way with nothing connected (see the table below). The page's own card form does not list them yet. |
| Screen | Your screen with `getDisplayMedia`, with an optional round webcam bubble, saved as a screen recording. |
| AI generate | A provider with your own key, off until you allow it (below). |

**Animated built-ins.** Each is a card spec for `add_broll` (`card: { kind, ... }`). All take `seconds` (1 to 8), `aspect`, `theme` (dark or light) and `accent`. A card has the colors and fonts of the reel it is made for, so leave `accent` out unless this one has to be different. Every word is escaped, no script runs and nothing is loaded from anywhere.

| Kind | Spec | Draws |
| --- | --- | --- |
| `kinetic` | `words` (1 to 4 key words), `emphasis` (which word takes the accent), `style`: `stack`, `slam` or `type` | Big key words, one after another |
| `list` | `items` (2 to 6), `title`, `at` (seconds per row), `numbered` | Rows build one by one |
| `icon` | `icon` (an id from `kit/icons/map.json`, or `lucide:<name>` for any [Lucide](https://lucide.dev) icon; `find_icon` searches them), `label`, `sub`, `strokeWidth` | The icon draws on, the label pops |
| `diagram` | `nodes` (2 to 4 labels), `shape`: `chain`, `cycle` or `fork`, `icons` (the same ids as the icon card) | Boxes appear, arrows join them |
| `versus` | `left` and `right` (`{ label, value }`), `win`: `left`, `right` or none | Two sides, a strike on the losing one |
| `mockup` | `frame`: `browser`, `phone`, `chat` or `search`, `lines` (1 to 6), `title`, `typed` | A drawn window with your lines |
| `emoji` | `emoji` (an id from `kit/emoji/map.json`), `count`: 1, 3 or `burst` | An emoji pops or bursts |
| `headline` | `text` (9 words or fewer, your own words, never a copied headline), `kicker`, `date` | A news-style card |
| `still` | `file` (a jpg, png or webp on this computer), `move`: `push`, `pull`, `pan-left` or `pan-right` | A slow move on a picture (ffmpeg, no Chrome needed) |

The bundled icons are a subset of Tabler Icons and the emoji are Fluent Emoji, both MIT (see `THIRD_PARTY.md`). The full Lucide library (ISC, about 2,180 icons) sits beside them: your agent searches it with `find_icon`, draws one with `make_icon` (any size, color and stroke width; plain, raised, extruded, glass or badge) and names it `lucide:<name>` in an icon or diagram card. Each use is credited on the storyboard as `Lucide: <name>`. With the brain on (the default since v2.0; `STUDIO_BRAIN=0` or Settings `brain.on: false` turn it off), it picks these by what the line says: a list line gets the list card, steps on a screen a mockup, "A versus B" the versus card, a word the kit has an icon for the icon card, and in entertainment a feeling line can get a short emoji burst.

### From a script to a finished reel

Start with a recording or ask a connected agent to use your approved avatar. Try “Use my usual presenter and voice. Let me hear the take. When I mention the product, show my photos, then bring me back for the last line. Add captions and make the result fit a phone.”

An agent signed in to your video provider can retrieve a completed take and use `studio_import_presenter` in a new Studio video. You can also drop in a local MP4. A key test in Connectors only checks account access. Generation may use provider credits and needs your go-ahead. [Agent setup and take checks](../skills/aigent-studio/topics/presenter.md)

For a fully animated edit, the agent can keep one voice running under a phone demo, a product montage and the return to the speaker. The agent can revise a single scene while preserving the timing of the rest. [How to assemble and check a cut](../skills/aigent-studio/topics/hyperframes.md#one-voice-across-several-scenes)

### Add animated B-roll while you edit

1. Open Studio with your agent connected. Add your talking-head video and any examples you want to show, such as ads or screenshots.
2. Click **Add animated B-roll** next to **Record**. Studio writes a request you can change. Click **Send** to give it to your agent. For just one moment, choose **Animate this line** on an unlocked storyboard card instead.
3. Watch the draft with your voice and the animations together. Tell your agent what to change in plain English. For example, “Keep the call transcript on screen a little longer. Highlight the Friday deadline first, then show who agreed to do it.”
4. Approve the storyboard when you like the cut. Studio renders the finished video with the animations in place.

Your agent uses the words in the edit to time each scene. You can ask for a specific result, like “When I mention ad research, show the ads I attached, narrow them down to two ideas and cut back to me.” You can also let the agent choose the moments. You don't need to export or upload an animation yourself.

**How it works.** The agent reads the draft with `get_animation_cues`, designs and checks the scene, then uses `place_animated_broll` to render it locally and put it over the right words. Existing shots and locked cards stay put. If an edit is already a full HyperFrames composition, the agent needs to add the animation inside the matching section of that composition.

**Standalone scenes (HyperFrames).** Beside the cards above, your agent can write a scene as an HTML page with CSS and GSAP, and the [HyperFrames](https://github.com/heygen-com/hyperframes) engine (HeyGen, Apache-2.0) renders it frame by frame: `hyperframes_guide` (contract, skeleton, docs), `hyperframes_compose` (store it), `hyperframes_read` (read it back, a window of lines at a time), `hyperframes_add` (a ready-made block from the official registry, its licences checked and recorded), `hyperframes_check` (lint and stills) and `hyperframes_render` (mp4, a see-through webm or mov, a gif, or a frame layer for a motion track). Renders run on Modal when the cloud is set up, else on this computer after `npm run hyperframes:setup`. The clip goes on a beat with `add_broll` like any file, and the storyboard credits it as `HyperFrames: <name>`. See [skills/aigent-studio/topics/hyperframes.md](../skills/aigent-studio/topics/hyperframes.md).

**Raw uploads are cut first.** A raw upload goes to `inbox/studio/<job>/raw/`, is transcribed, and is cut with the same cutter as your footage (`kit/studio/cut.mjs` lines: every edge in the quiet next to its words, never mid-word, retakes and fragments left out) into pieces of 3 to 12 s. Each piece lands in the library tagged with its words and its kind. A raw clip with no speech is split every 5 s.

**Testimonials keep their own sound.** Testimonial pieces show under **Testimonials**. **Play in my reel** puts one into your Combo between your pieces (before your last piece, or after the one you pick), so it plays with its own voice instead of over yours. Draft again to hear it; Your edit says "1 testimonial". Agents use `add_testimonial`.

**Placement:** **Full cutaway** covers the frame. **Split top panel** puts the clip in the top half and you in the bottom half, moved so the top of your head reaches a little into the panel: with the person mask your head draws over it, so the panel sits behind your head (without the mask your head stays just under the seam). A wide clip, such as a website, is shown whole in the panel, sharp and sitting on the seam, over a soft blurred copy of itself; a squarer clip fills the panel. **Picture in picture** puts a small framed 16:9 box at the top right. **Split top panel** is the default for split B-roll slots. A pack can select **Framed cards**, and a placement you pick on the slot takes precedence. **Framed cards** puts the clip in a rounded card up top and you smaller in a second card below, your head breaking out over its top edge, with a thin blue border and a soft glow on a cream backdrop. With `"frameStyle": "box"` on the insert, the lower card becomes the head-over-box look: your own picture, room and all, in a square box with a thin blue outline and eight small handles, and the cut-out you laid over it, so your head, hair and a raised hand spill over the top of the box. The sides of the box stay clean. On both the split and the framed cards your captions move to the line the layout leaves for them, off your face (dark on the cream backdrop). The preview next to the chips shows where the clip and you sit. **Starts** is seconds into the spot (a short lead in by default), **Length** is up to 3.5 s by default and never past the spot or the clip, **From** is the clip's in point.

![Split top panel with the top of the presenter's hair over the panel's lower edge, and Framed cards: the clip in a rounded card up top, the presenter smaller in a card below with the hair breaking out over its top edge, thin blue borders and a soft glow on a cream backdrop](studio/broll-split-framed.jpg)


**Fast run.** One of the sources under Choose something else. Pick 2 to 40 clips, pictures or captured sites from your library in the order they should play (each thumb shows its number), choose **Half beat** or **Beat**, and **Make the run**. We cut them one after another on the beat and put them on the spot as one piece of B-roll. Each one is shown whole: the picture sharp, over a blurred copy of itself, with a short push in, so a wide website stays a website. **Add a site** captures a public page into your library and adds it to the run. Wide pictures go in the top half with you below; upright ones cover the frame; change it with How it sits. Where the reference cuts fast (three or more cutaways under 0.6 s in a row), the slot's card says "Needs B-roll: a fast run of 5 clips or pictures" with **Pick clips for the run**. The run is a library clip (`source: run`, with the clips it was made from); at render its clips are cut again on the real beats of your music, starting on the beat nearest the spot (`kit/fastrun.cjs`). Agents: `add_broll` with `run: [ids or public links]`, `step: half | beat` and `beat`. Route: `POST /api/broll/run { clips, urls, step, beat, place }`.

**A wide clip in the split panel is shown whole.** The split panel is nearly square, so a 16:9 clip made to fill it lost its outer 37 percent. Now a clip that would lose more than a fifth of its picture is fitted whole, sharp over its own blurred copy. A clip close to the panel's shape still fills it.

**Ideas from your agent** (`suggest_broll`, with `why` and `offset`) wait on the spot the same way. The API still calls a spot a beat (`beat: n`), so agents that know `fill_slot` keep working.

**Render** puts the lane into `build/cut.json` as inserts (`kit/studio/broll-run.mjs apply`; inserts from a recipe or `--broll` stay) and writes `jobs/<job>/credits.txt`: each clip with its source, author, link and license, generated clips with the provider, model and prompt, and "Videos provided by Pexels" or "Videos from Pixabay" when used.

**Library:** since 1.29.0 the library is the Vault (next section). Every clip you upload on a slot, record, take from stock, capture or generate lands there, so the next reel can use it.

### The Vault (1.29.0)

One place for everything you own or may show: files, pictures and saved links. It lives on your computer and every reel picks from it. Open it with **Vault** in the top bar, from any step, or with **Open the Vault** on a slot card.

- **What you see.** A grid of thumbnails, each with a short name and one line ("Page, github.com", "Video, 0:12, used twice"). Four filters in one row: kind (video, image, page, screen), source (uploaded, links, stock, made), tag, and used or not used yet. Search takes plain words and looks in names, tags, brands, page titles and the text we read on a captured page.
- **Add.** Upload files (or drop them on the Vault), or paste a link. A link to a public page is opened in a fresh browser with no cookies and no sign in, and we keep its share image and title, the top of the page, the full page, a short scrolling recording and the words on it. The item shows at once with "Getting it ready". A page that needs a sign in keeps only the link and says so.
- **Rights.** Every item has a mark: Mine, Licensed, Public page or Reference only. A link to someone else's video or post is saved as Reference only: a still and the link, never placed in a reel. Tick **This is mine** for your own. A public page that is not yours keeps "Check that you may show it." You can change the mark on the item.
- **Brand.** One Vault for everything, with a brand tag on each item.
- **Duplicates.** The same file or the same link twice gives you the item you already have ("You already have this.").
- **Delete.** Delete from Vault, with Undo for 7 days. A slot that used the item reads "Needs B-roll" again. Agents cannot delete.
- **Limits.** 2 GB a file and 20 GB for the Vault, with a line when it is nearly full. A capture older than 30 days says when it was taken.
- **Your old library.** The first time Studio opens the Vault, `broll-library/` moves in: same clips, same credits, nothing lost.

**What each slot should show.** Every B-roll slot from a reference or a look has a brief, made from your words under it: the tools, sites, names and numbers you say, then plain nouns. The card reads "Show OmniRoute on screen. You name it in this line." What the reference showed is only a hint for the kind of shot. Your agent can rewrite a brief when it can say it better.

**Where a pick comes from, in this order.** Your Vault first: we match the brief's words to each item's name, tags, brand, page title and page text, and show the best one with its reason ("From your Vault: says "OmniRoute" on screen"). **Use it** places it, **Swap** shows the next ones, **Skip** leaves you on screen, and **More** has Upload, Open the Vault and the agent buttons. A strong match is placed for you after a draft and says "Picked for you"; a weak one is only shown as a suggestion. Then free stock, only with your own key, and only fetched when you press Use it. Generating always asks first, as before. No item is picked for two slots of one reel.

**For agents.** `add_to_vault` (a file or a link), `capture_link` (a public page the user confirmed; `slot` offers it on that slot), `search_vault` (words and filters; `slot` ranks for that slot's brief) and `set_broll_brief`. `list_broll` returns each slot's `brief` and `candidates` with a reason each. An agent gets words about each item; pictures stay on the computer unless you turn on **Let my agent see Vault pictures** in Settings.

**Free footage from free libraries (B-roll brain, on by default).** A story, claim, hook or question line that the brain gave a built-in card can get a real picture or clip instead. The order per shot is your Vault, then free libraries, then the built-in card, so a draft is never empty. With an agent connected, Studio asks it once and waits for nothing (`get_broll_research`, `search_free_library`, `use_found_asset`); with none, Studio searches by itself: Wikimedia Commons, National Park Service films, NASA and Openverse need no key, Pixabay and Pexels use your own. A real clip comes first, searched for the whole phrase and then for fewer of its words ("bull elk bugling", "elk bugling", "elk"); a photo only when no library has a clip. A find is placed only when two words of the search are in its title or tags (one in the title), it does not name people, and the library's own answer gives a license we use: CC0, public domain, CC BY, NASA, Pixabay or Pexels. BY-SA, NC, ND and unknown are refused. Studio's own search stops after 8 shots or 90 s a draft, and 20 s a shot. What leaves your computer is the search words (a few nouns from the line) to the library searched, nothing else. To turn Studio's own search off, set `brain.autoSearch` to false (`POST /api/settings { brain: { autoSearch: false } }`); offline it is skipped at once. `credits.txt` in the job folder has one line per find, and a "Credit required when you post" block for CC BY finds that the publish kit also puts in the post copy; `credits.json` has the same facts.

**Where it lives:** `vault/` in the kit by default (git ignores it), or **Vault folder** in Connectors, or `STUDIO_VAULT` (`STUDIO_BROLL_LIBRARY` still works). The index is `vault.json`; each item has its own folder under `items/` with `item.json` beside its files. A backup is a copy of the folder. Nothing in it is uploaded anywhere.

Not in this release: search by meaning with a local picture model, matching your own face, downloading videos from social sites, watched folders, Refresh for old captures, Capture with me for signed in pages, and generation in the picking order. They are planned in [docs/specs/broll-sourcing.md](specs/broll-sourcing.md).

### Generate

Off by default. Turn on **Allow generating** in Connectors and add a provider key. **Estimate cost** shows the price (from the provider when it says, else a stated rule), and the clip is only made after you click **Generate for $X**. It runs in the background and lands on the beat. Your agent can only ask: `fill_slot` with `generate` adds an ask to the step with the estimate, for you to approve or decline. Generated pictures become a short clip with a slow push in.

| Provider | Makes | Status |
|---|---|---|
| Higgsfield | video and images | Verified against [its API docs](https://docs.higgsfield.ai): `Authorization: Key <id>:<secret>`, the free `POST /estimate/<model>` for the price, a queued request polled on its `status_url` until completed (failed and nsfw are not charged; outputs keep 7 days). Default models: Kling 2.5 Turbo Pro text to video, Soul v2 for images. |
| Google (Gemini) | video | Gemini Omni Flash through `POST /v1beta/interactions`. Not verified: no live run; about $0.07 a second at 720p from Google's pricing page. |
| OpenAI | images | `gpt-image-2.5` images. Price not verified. The Sora video API closed on 2026-09-24. |
| Replicate | what the model makes | You name the model (owner/name). Cost per model. Not verified. |
| fal | what the model makes | You name the model. Cost per model. Not verified. |
| Runway, Veo, Kling, Sora | | Listed, not wired: Runway's API is documented but not in this version; Veo's preview ended 2026-10-22 (use Google); Kling runs through Higgsfield; Sora closed. |

<a id="finish"></a>
## What Studio remembers

Studio gets better with every video. Your agent keeps what it learned in one folder on this computer, `jobs/.studio/memory` (with the session, so `STUDIO_DIR` moves it), outside any one video. It reads the index at the start of every video and loads only what fits.

- **Lessons**: what you did not like, and what fell short in a render. The same point twice is one lesson with a count.
- **Styles**: say "keep this style" when you like a video. Your agent shows you the colors, fonts, pace and effects first, and saves only after your yes. Or make one from any reel with **Create from a reel** under Looks and templates. Each style is a skill of its own: when to use it, how to make it again, and what to avoid.
- **References**: each reel you sent, kept as its breakdown: every text on screen with its time, the list of effects, colors, a sheet of small pictures. Never the video.
- **Effects**: what your agent built for you, with when to use it. Every later video can use it.

Open it with **Memory** on the chat page (or `/memory`): read, change or delete anything, **Export** it as one file and **Import** it on another computer. Small on purpose: up to 1.5 MB an entry and 150 MB in all, and your agent asks before it keeps something bigger. What Studio keeps by itself from a reel counts toward the 150 MB too: when it would not fit, the oldest references go first, never what you kept.

**You never pick effects from a list.** Say what you want ("make it look like these"). Before a draft your agent tells you, part by part, what will happen and why. Say yes, or say what you want different.

**Sign off in the chat.** "Looks good" in the chat does the same as the boxes on the storyboard; "cards 1 to 3 are fine" does those. After a render your agent compares it with your references, scores it, and tells you what still falls short.

**Notes of each video** are in `jobs/<job>/NOTES.md`: what was asked, decided and signed off.

## Review and Render (1.28.0)

![The Finish step (now Review and Render): Draft, Check and Render in order, the Make card with Your 2 pieces or The whole take, the reel, clips and plain clips chips and the export size, then Redraft and Render v4](studio/finish.png)

Finish, the old last step before Post, is now two steps. **Review** drafts the reel and lets you check it. **Render** is the one place that makes videos. Both show only the current draft; earlier reels stay in the [Outputs library](#outputs). When a draft is refused (for example a repo video with no repo link yet), the reason stays beside the Draft button, and on B-roll, until you add what is missing or draft again.

### Review

![The Review step in dark: Redraft, the row of chips for how close the draft is to the reference, and the draft preview](studio/review.png)

Draft first, check what we picked, then render once.

- **Draft** (it reads **Draft again** once there is a draft) plans the reel; it makes no video. When it ends the step says "Draft ready. Check it below, then go to Render." With a draft that is up to date, **Looks good, make my video** beside it opens Render and starts the render. **Cancel** shows only while a draft runs.
- **Draft from.** When you kept clips on the Cut step: **Your N clips** (the default) or **The whole take**. Your clips are cut once, on their audio-checked edges, and handed to the reel as they are (`--as-is`, with a `clips.json` beside them carrying each one's words), so nothing is transcribed or cut a second time.
- **The draft preview.** A fast preview of the draft's cuts only, with no captions and no look. It is never a render from another draft or take.
- **Next to your reference.** One row of chips that says how close the draft is to the reference, one word per part: **Matched**, **Close** or **Off** for Framing, Color, Captions, Graphics, Sounds and Pace, and **Matched**, **Close** or **Guess** for Font (how sure we are of the font we read from the reference; Off when you picked your own). It shows only when the engine measured the draft against a reference, and only for the parts it measured.
- **The edit receipt** and **the clean-up pass**, described under [Review your edit](#review-your-edit).
- **Every pick and why.** A fold, closed until you open it, with each pick per beat and the reason. Change a cell and click **Apply my edits**; the change is pinned and shows in the next render. When the draft tightened pauses, **Pauses cut** lists each one with **Keep this pause** (`pace.keepPauses`, `--keep-pauses clip@seconds`).

When your clips changed after the draft, Review says "Your clips changed since the draft. Draft again first." (Your edit says so too.) If this job already has earlier reels, they stay in Outputs, and New video starts a new job if you want this take kept apart.

### Render

![The Render step in the light theme: the Render and Post switch, the Render button and the finished reels](studio/render-light.png)

Full quality, once. Each finished reel under the button says which version it is and when it was made ("Version 2, today 5:23 PM"), so two renders side by side are easy to tell apart.

- **Render vN** is the one Render button, with progress and **Cancel** while it runs. It stays off until the reel is drafted, and then offers **Draft it on Review first**. A cancel that lands after the render wrote its video keeps the video; the task ends done.
- **Sizes** is one small row under the Render button: **Reels and Stories 9:16** (always made, so its box stays ticked), **Instagram Feed 4:5** (1080x1350) and **Square 1:1**. Tick more than one and the same render makes them all. The Instagram Feed does not take a 9:16 video, so the 4:5 and the square are their own versions of the reel: the frame follows your face, and the captions, titles, graphics and b-roll are laid out again to fit, with all text kept off your face. No words are cut and the timing is the same. See [rendering.md](rendering.md#sizes-916-45-for-the-instagram-feed-11) for how the frame is found.
- **The finished reel.** Render builds the reel, applies your choices edits, and lists every file of this draft with a plain label and its name: **For Reels and Stories** (`reel-v1.mp4`), **For the Instagram Feed** (`reel-v1-feed-4x5.mp4`), **Square, for feeds** (`reel-v1-square-1x1.mp4`). Each has a player, **Edit this reel** and a download link. **Post it** opens the Post view. A note counts the earlier reels and links to Outputs and New video.
- **Publish kit.** After a reel is rendered, this card makes a cover still with the title kept off your face, post copy (title, description and hashtags) for each platform, and a ZIP with the reel, the `.srt`, the cover and the copy, all beside the reel. Nothing is posted for you. Copy the caption, or download the ZIP. Agents: `get_publish_kit`, `set_post_copy`, `make_publish_kit`. **Post it** still opens Buffer drafts only.
- **What to make** is a fold, with a one-line summary beside its name. Inside: **The reel**, **N clips on their own** (each clip as its own reel with the same look) and **Plain clips, no edit** (the words you kept, joined, no look, in seconds), plus **Keep text clear of the buttons on**, the app whose buttons and caption area the 9:16 reel leaves room for (Reels by default). Any mix; Render makes them all in one run. With only clips or plain clips ticked there is nothing to draft.
- **Compare with the original, or comment on a frame** is a fold that shows once this draft has a rendered reel. See [Review your edit](#review-your-edit).
- **Post** is the second view of Render (the switch above the step, or `#step=post`). It sends the reel to Buffer as a draft and says which file goes where: Reels and Stories get the 9:16 file, the Instagram Feed gets the 4:5 file. See [posting.md](posting.md).

Under both Review and Render, the log is folded, and **For your agent** copies this reel as an instruction for your agent. Agents start the same runs with `studio_run` (`from: pieces | take` for a draft, `exports: { reel, clips, plain }` for a render) or set them with `finish` in `studio_set_selections` (the setting keeps its old name). Sizes are `sizes` on both (`["4:5"]`, `["4:5", "1:1"]` or `[]`; the 9:16 is always made), and `get_edit` lists the sizes the next render makes with their file names.

The effects pass (camera moves, person-mask effects) runs when the effects venv is set up; without it, Studio says the picked effects need it, with **Install** and the agent buttons, and the reel renders without them.

![After a render: the reel and each clip as its own reel](studio/finish-rendered.png)

Every export saves the build behind it beside the video (`reel-vN.build/`). A later Draft replaces `build/`, so a finished reel shows **Edit this reel**: it brings that reel's build back (the draft it replaces is kept as `draft-<time>.build/`), then edit and Render. Agents use `reopen_reel` or `npm run reopen -- <job> v3`.

When the reel puts titles or captions behind you, Render first checks free memory against the person mask (the fast default, birefnet-lite, needs about 7.9 GB; best, birefnet-portrait, about 8.8 GB). If there is not enough, it says how much is free and offers **Titles in front** (no mask), **Lighter mask** (MediaPipe, about 0.5 GB, rougher edge) or **Try anyway**. Every caption and title is also kept off your face; the log shows `face check: N of M moments`. See docs/guide.md, Face keep-out and the person mask.

## Review your edit

Five tools on the Teardowns tab, Review and Render help you see what changed and say what to change next. They read files the kit already writes (the teardown's `Reel.md`, the draft's `clips.json` and `choices.json`), so nothing goes online.

**What to swap** (the Teardowns tab, under **Pick parts by hand**). The reference's parts in order with their times: the hook, every cut and how it moves, title moments, b-roll and cards, graphics and the call to action. Click a time to watch that moment in the reference. Each part lists the Studio picks that match it (transition, title entrance, finish, caption style, punch, graphic); click one chip to pick it, or **Use** to pick them all. Only items the menu has are offered.

<img src="studio/swap-desktop.png" width="620" alt="What to swap: the reference video next to a list of its parts, each with a time button, a kind such as Hook, Cut, Title or CTA, what happens there, chips for matching picks and a Use button">

**Show original** (Render step, in the fold **Compare with the original, or comment on a frame**). Your reel and the reference on one clock: side by side, or the reference laid over your reel with an opacity slider. It only plays a reel that was rendered from the current draft (matched on the build key saved in `reel-vN.settings.json` and `reel-vN.build/meta.json`). One play button and one scrubber drive both. If the reference starts earlier or later than your reel, set "Original starts at" in seconds. The reference plays muted unless you tick its sound.

<img src="studio/compare-desktop.png" width="620" alt="Show original: the reference and your reel side by side at the same moment, with one play button, one scrubber, a start offset and a sound checkbox">

**Comment on the preview** (the same fold on Render). Press **Comment on this frame**: the reel pauses and you click a spot or drag a box on it, then type what should change ("move this title up"). For a stretch rather than one frame, scrub or play on to where it should end and press **Mark the end here**: the note says "from 0:04 to 0:09" and the frame goes back to the start (**Just this frame** undoes it). It goes to the Studio chat as one message with the reel name, the time, the spot or box in percent of the frame, and a saved copy of the frame with your mark on it (`jobs/<job>/comments/comment-N.jpg`). Your terminal agent gets the frame path and the box in the message's `attach` field (`studio_wait_for_message`, `studio_get_pending`), so it can open the image and act on it. With a model or keywords answering the chat, the same line goes to them.

<img src="studio/comment-desktop.png" width="620" alt="Commenting: a red box drawn over the head in your reel, the time of the frame, and a text box with Move this title up a little">

**Clean-up pass** (Review step). After a draft, Studio lists what it could cut, from the Whisper word timings of your clips: pauses longer than 0.7 s (you can change that), filler words (um, uh, erm, ah, hmm) and the takes the take check flagged as retakes. Each row has a play button to hear it and Keep or Remove. Pauses and fillers start as Remove; retakes are already left out of the draft, and Keep brings one back. **Apply and redraft** writes `jobs/<job>/cleanup.json` and drafts again from the same clips (no new transcription) with `npm run reel -- --cleanup <file>`: each removed span becomes a jump cut, like `--tighten`, and the captions follow. Nothing is deleted, and **Turn off** goes back to the plain draft. When you change the footage, the clean-up stops applying until you review it again.

<img src="studio/cleanup-desktop.png" width="620" alt="Clean-up pass: filters for pauses, fillers and retakes, and rows for a filler um, a 0.9 s pause and a flagged retake, each with a play button and Keep or Remove">

**Plan check** (Review step, a video built with Build my own). **Check the plan** runs the measured checks (`kit/plan-check.mjs`, no model) on the draft against the builder plan: filters only in the sections you picked, only the transitions you picked and only where their timing keeps them, the key words level, titles, repo shots, a call to action to show, and after a render the render's own checks (words off your face, text not on text, easy to read). One row per selection with a check or a warning, the moment, and a still from the newest render. **Fix what we can** applies the fixes the check knows to `cut.json` and `captions.js` and checks again, up to 3 rounds; render again to see them. **Ask the agent to fix this** sends a plain request through the chat when your agent is connected, or copies it. Your agent can also look at each moment (`plan_checkpoints`) and add what it saw (`report_plan_check`); with no agent connected the panel says the looked-at checks need one. The report is `build/plan-check.json`, and `build/scene-plan.json` says where each choice lands. With the B-roll brain on (`STUDIO_BRAIN=1`), a draft it planned gets its own rows with no builder plan and no render, checked by themselves when the draft ends: your words untouched, enough B-roll, something changing on screen often enough, the B-roll share, full-screen moments, your face where it matters, no text that repeats the line, and a license we can use on every found asset. In repo mode the repo rule row also fails on a card that is only text, a takeover or a full-screen card. **Energy** on Edit (Auto, Calm, Standard, Punchy, beside Pacing) sets the pause trim, the music energy and the sound cap of the next draft, only where you have not chosen yourself.

**Edit receipt** (Review step). What we picked, in plain words: the style and your picks, captions and music, then every cut, title, graphic and card with its time and a short reason ("from your reference", "your pick", "our default"). The clean-up shows here too. **Copy** puts the detailed form on the clipboard as text, with the exact names and reasons from `choices.json`, for your agent. "Every pick and why" below it is still where you change a pick.

<img src="studio/receipt-desktop.png" width="620" alt="Edit receipt: the look, the clean-up, each beat with its time, transition, finish and reason, and each title with its entrance and reason">

API: `GET /api/reference/video` (the session's reference file, with range requests), `GET /api/cleanup?silence=`, `POST /api/cleanup` (`decisions`, `silence`, `redraft`, or `on: false`), `POST /api/comment` (`text`, `t`, `end` for a stretch, `region` as 0 to 1 fractions, `video` or `source` for a take, `image` as a data URL), and `GET /api/choices` now returns `receipt`. The state carries `swap` (the parts list) and `cleanupReady`. The logic lives in `kit/studio/review.mjs`.

On a phone the two videos stay side by side at half width and the lists stack: [screenshot](studio/review-phone.png).

## On a phone

<p>
<img src="studio/phone.png" width="260" alt="Studio on a phone in dark: the Cut step with Your edit wrapped on four lines and the step dots">
<img src="studio/menu-phone.png" width="260" alt="The effects menu at phone width: a category drop-down and three tiles per row with forbid buttons">
<img src="studio/settings-phone.png" width="260" alt="Settings as a full-screen sheet on a phone">
</p>

Studio is meant for a laptop, and it works at phone width: numbered steps in the header, a drop-down for the effect tabs, three tiles per row with the forbid button always shown, the chat as a full-screen sheet behind the chat button (its dot shows the agent status), and no sideways scrolling.

## Setup check

Everything the kit can use is installed up front by `npm run setup:all` (the one-line installers run it too, and your agent runs it during setup): Node packages, the Python venv and `requirements.txt`, yt-dlp and instaloader, ffmpeg and ffprobe, Chrome, the Whisper model (small.en, about 470 MB), the effects pass (MediaPipe, OpenCV, rembg; `npm run effects:setup`), the humanizer skill and the Studio page. It is safe to stop and run again: each step checks first and only does what is missing, and it ends with a summary of what was installed, already there, skipped, failed or needs you, plus a line to restart Studio if it is already running. `--skip model,effects` leaves out the big downloads; `--yes` lets it install ffmpeg and Chrome with Homebrew, winget, or apt, dnf or pacman when that needs no password (on Windows that also accepts winget's terms and the licenses of ffmpeg and Chrome for you). When it would need your password it does not ask; it prints the line for you to run ("Installing ffmpeg and ffprobe needs your password: run sudo apt-get install -y ffmpeg").

**Setup check** in Settings (and the amber "missing" pill in the top bar, when something Studio needs is missing) lists each one as ready or missing, missing ones first. `npm run setup:all -- --check` prints the same list, and agents get it from the MCP tool `setup_status`, which also returns `forUser`: the plain-words lines for what only you can do. A tool counts as ready only when it works: rea-video is started once to check, so one that is on the computer but broken shows as missing, and **Install** (or `npm run setup:all -- --only rea`) puts it in again. Features say what they need instead of failing later: Draft and Render refuse when ffmpeg, Python or Chrome is missing, Record now says when takes cannot be saved as mp4, reference links say when yt-dlp or instaloader is missing, and Cut says when transcribing cannot run.

### Fix buttons (1.10.2)

Studio never shows you a terminal command to install or fix something. Wherever something is missing (Setup check, the Render and Record notes, a reference link, a transcript, B-roll cards, an error message) it says in plain words what is missing and why, then offers buttons:

- **Install.** Studio installs it itself and shows the progress and the result. This covers the Python tools (faster-whisper and the rest of `requirements.txt`), the Whisper model, yt-dlp and instaloader, the effects pass, the person mask weights, rea-video, the Node packages and the Studio page. Behind the button Studio runs only the matching setup step (`kit/setup.mjs --only <step>`). When it cannot finish, the row says so and your agent can take over.
- **Send to my agent.** Shown when your terminal agent is connected. The steps go to it through the Studio chat, which shows your short ask ("Please install rea-video for Studio.") while the agent gets the full instruction. Its answer shows in the chat.
- **Copy for my agent.** Copies a plain instruction for any agent, for example: "In my aigent-talking-head folder (…), install rea-video for Studio by running … Then tell me when it is done." The command lives only inside that instruction.

Things only you can install (ffmpeg, Chrome, Node.js) also get a link to the official download page. The same holds for the reel itself: the **For your agent** fold under Review and Render copies this reel as an instruction instead of showing the command.

<p>
<img src="studio/render-needfix.png" width="560" alt="The Render step saying drafting and rendering need ffmpeg and Chrome, with Get ffmpeg, Get Chrome, Send to my agent and Copy for my agent buttons">
<img src="studio/setup-fixes.png" width="300" alt="Setup check with missing items first: ffmpeg and Chrome with download links, yt-dlp, the effects pass and rea-video with Install, Send to my agent and Copy for my agent">
</p>

## Setup without a terminal

The one-line installers check for Git, Node.js, ffmpeg, Python and Chrome, offer to install what is missing, set everything up with `npm run setup:all` (add `--minimal` or `-Minimal` to skip the Whisper model and the effects pass), and put a "Talking Head Studio" launcher on your desktop. Running them again updates the kit. Details and what to tell your AI assistant: [docs/setup-with-ai.md](setup-with-ai.md).

macOS or Linux (Terminal):

```
curl -fsSL https://raw.githubusercontent.com/wrg32786/aigent-talking-head/main/install/install.sh | bash
```

Windows (PowerShell):

```
irm https://raw.githubusercontent.com/wrg32786/aigent-talking-head/main/install/install.ps1 | iex
```

A double-click app with no installer at all is planned: [docs/desktop-app-plan.md](desktop-app-plan.md).

## Build it one choice at a time (the builder)

The New video tab has a step by step builder beside the classic steps. It is an optional path, not a second start: open it from **Fine-tune one choice at a time** at the bottom of the Start step, or with `#build=pace`. The old `#build=start` link opens the Start step, and so does Back from the builder's first screen.

- **No start screen of its own**: footage, what the video is about (the repo link too) and the look are all on the Start step. A template you pick there, or with **Use for a new video** on Teardowns, shows on Start as chosen.
- **Pacing** (`#build=pace`): Let the Look decide, Calm, Steady, Lively or High energy. Each card plays the cut speed on our sample presenter (`docs/menu/paces/`, made by `node kit/demos.mjs --only pace`). The frame shows which part of the video the step changes (Applies to, and a small map of the frame).
- Every choice is saved in the video plan (`POST /api/video-plan`) and turned into today's settings at once, so a draft from Review works at any point. Sections not built yet say Coming soon, and plan choices the engine cannot draw yet are listed under the step as Coming soon.
- **Words on screen** (`#build=captionType` and on): Caption type (Just captions or Kinetic words), the caption look, how words come in (kinetic only), big titles with how they come in, an effect and an exit (kinetic only), where words sit (a caption band and the places a title may take; never your face), text colors (a theme, then your own text, key word and outline colors with the contrast shown), the font pairing, key words (Off, Subtle, Strong or Dramatic, kinetic only), then **Preview and lock**. Steps that do not fit your caption type are skipped.
- **Live preview**: the words steps show a live preview beside the options that follows the option you point at or focus. It is the real caption renderer (`kit/overlay.html`) on a sample script over our sample presenter, served by `GET /api/preview/overlay/<key>/overlay.html` (`kit/studio/preview.mjs`) with the same theme, font and graphics files a render uses, and the presenter's face zone, so the layout keeps every word off the face as a render does. Replay and Pause sit under it; with previews paused it shows one settled moment.
- **Your video so far** (the live sample): every step from Start to Music and sounds shows a small player with a few seconds of your own video and your picks, and Review plays a short trailer (the hook, the best B-roll shot, the ending). The picture is a small file made by the real assembler on a clipped copy of the draft's `cut.json` (`kit/studio/step-sample.mjs`, `GET /api/sample?step=<id>`; 360x640, cached in `jobs/<job>/build/samples/`, the newest 12 kept), built beside the server with a 25 s limit. The words are the real caption renderer with the draft's own `captions.js`, drawn live in the page, so they cost nothing. A Look or music picked after the draft shows through its finish and its bed; other picks show after the next draft. Samples use no person mask. Before the words of the footage are read it shows the start of the raw take.
- **Between shots** (`#build=transitions`): let the look pick, or choose several transitions (None is straight cuts only), then how often they play: every cut, topic changes only (a new take or a new part), or the hook and call to action only. The rest of the joins are straight cuts (`reel.cjs --transitions-when`).
- **You on screen** (`#build=presenter`): Words behind your head, Zoom punch, Frame breakout and the camera and room effects, each with when it plays: the hook, key moments (the hook, the call to action and the big punches) or the whole video. The camera and room effects play at Render with the effects add-on; without it the step says so, with its Set up button. In repo mode, Frame breakout is on by default and shows on the repo split shots (the repo in a rounded card on about the top 45%, word-by-word captions in a middle band kept off your face, you in a rounded box on the bottom with your head over the edge). You can turn it off on this step. Outside repo mode it is kept in your plan and does not show yet.
- **Extras** (`#build=graphics`): Let the agent choose is on by default; switch it off to turn name tags, numbers and lists, stickers and callouts, the call to action, or colour and chapter cards on or off.
- Choices the render does not draw yet (where words sit, your own colors, key word color and count) show in the preview and are marked "Coming soon in your rendered video".
- **Look** (`#build=filters`, `#build=filterTiming`): let the look pick, choose one or more filters (None is no filter), then when they show: the whole video, the hook only, the call to action only, or both. A timed filter sits only on those pieces (`reel.cjs --finish-when`); the job-wide filter a recipe, preset or pack sets is set aside, and comes back when you pick the whole video again.
- **Content** (`#build=content`): **This video features a GitHub repo or tool**. When on: Frame breakout is on by default (turn it off on You on screen if you want), 1 to 3 repo links (a link that is not `https://github.com/owner/repo` is said when you leave the box and never saved; clearing every link keeps the mode on so you can add another; turn the toggle off to leave), the layout (Split: the repo on top, you below), **Full screen moments** (Automatic: you full screen on the hook, punch lines and the call to action; Off: the repo card on every line in the middle, you full screen on the hook and the call to action; the repo itself is never full screen), a note when Frame breakout is on (the repo sits in a card and your head breaks out over it), and an optional example video: **Break it down on Teardowns** opens Teardowns with the link waiting in the box. After the draft and again at render, `kit/repo-broll.mjs` takes the pictures and videos from each README (badges, SVGs, animated WebP and tiny logos left out; a GIF becomes a looping MP4; never a capture of the README or the page), caches a good fetch in `assets/web/<owner>--<repo>/` with `meta.json` (a failed one is not cached, so trying again online works), and places them in the repo card. When the README has few good pictures (`kit/repo-mockups.mjs` scores them: a video 3, a big picture 2, a small one 1; under 4 is weak), Studio animates what the repo does instead: a browser card with the repo's URL, About, topics and stars (once per reel), a terminal typing the README's real install or usage command and the lines from the same code block (or a real `git clone` and the repo's top-level files), the README's feature list as an icon wheel or tile grid, inputs to the repo to its output when the description says so, and the stars counting up over a dot grid (10 or more). Each is a 4 second window card with a selection box, a moving cursor and a slow punch-in, made on this computer with headless Chrome (no network, no scripts) and cached in the repo's folder. README pictures show inside a window card too. With under about 0.8 GB of memory free, without Chrome, or with `ATH_REPO_MOCKS=0`, the cards are skipped and the README's own pictures and videos go in the repo card as they are. A b-roll lane clip set to full screen goes into the repo card while repo mode is on, and back to full screen when it is off. All of it sits in the repo card (Split or Frame breakout, never full screen, never README or page text; Plan check's **Repo shots stay in their card** row checks it), holding over short gaps so you don't flash back; a spot the b-roll lane uses keeps its clip. The default layout is about 45% repo card, 10% caption band and 45% you, with a soft grey backdrop (not a blueprint grid). The pictures change every 2 to 4 seconds. Those times and the three shares live on the plan (`bands`, `swapSec`, `frameBg`) so a template can set them. A short headline with one highlighted word is an option on the plan (`headline`) and is listed as still to come when it is on. **Repo feature (breakout)** in the Template Library starts from this look; add a repo link before you make the video. Its own downloads are public only: an IP address in a link (IPv6 too) or every DNS answer must be public, on every redirect, and the connection uses the checked address; no cookies or logins; pictures and videos only, at most 25 MB each, 60 s each and 30 tries per repo. Captions sit in the middle band of the 45/10/45 split, kept off your face.
- **Sound** (`#build=music`, last of the style steps): We pick, No music, a track you heard here (play to listen, Use this to choose), or your own file; then how lively, Cut on the beat, and Sounds on the cuts.
- **Your notes** (`#build=notes`): "Anything else for the agent?" with four example lines to add, your plan so far with **Change** on each row (it opens only that step, and its button says Back to your notes), and **All options**, every layer's tiles with a tab per layer and a search box, so any pick is one click from here. Your notes reach the agent: `studio_get_state` has `notes`, and `get_video_plan` has them in the plan.
- **Make it** (`#build=make`): **Save as a template** (the name is optional; it is saved as `looks/local/<name>/template.json`, without your notes, and a name already used is never written over) and **Make a draft** (called Make my video before; it never made a video), which sets the plan, starts the draft (writing `jobs/<job>/build/video-plan.json` beside it) and opens Review.


**Your call to action.** The Make it step says so when we did not hear a call to action in your takes (like "follow for more") and your plan needs one: the call to action card is on, or a filter is timed for the call to action. It links to the filter timing or to Extras. It shows once your takes are transcribed (Cut or a draft does it) and is the same thing the Plan check's call to action row says after the draft (`GET /api/plan/cta`: `{ heard: true | false | null }`, null while we do not know).

**Which pace wins.** The last one you set. Picking a pace in the builder resets the pause length to that pace's. A change on the classic Cut step after that (how long a pause stays) is kept and wins over the pace. A goal sent with `run_wizard` sets the pace only when you have not picked one yourself, and the pace Make guesses is never taken as yours.

**Cut on the beat.** With No music, "off" is saved as it is. "On" waits in the plan and comes back when music does, from the builder's Sound step or a pick on the classic Music step.

**The step dots.** The builder is the default path and has no numbered step dots across the top. They show only on the classic steps (`#step=` links), which still work, as do saved sessions.

## Saved looks and stand-alone teardowns

**Teardowns stand alone.** Paste a link or upload a file on the Teardowns tab with no video named: the files go to a holding folder (`teardown-in/studio/_teardowns/`, breakdowns in `teardown/studio-_teardowns-r<n>/`), as takes use `_recordings`. An uploaded file is broken down by itself, in the same queue as links. A teardown started there never changes the open video: the reference is kept on **Just my footage** and no pick, Look or sound is set. **Use this look in my video** (on the Breakdown, on Picture's reference card and as a line on Start) is the step that applies it. A reference your video already uses is never replaced by a new teardown. While a Teardowns link or file is still being read it does not count as the open video's reference: the Look and picks stay, and a draft is not held up. A reference upload with a file name that is already there keeps its own file (`-2`, `-3`), from Start or Teardowns. Start's own box (**Recreate it**, **Copy the look**, **Borrow a few parts**) still applies the video you add there, because you asked for it. API: `POST /api/reference/url { urls, alone: true }` and `POST /api/upload?kind=reference&alone=1`; without `alone` both behave as before.

**One set of mode words.** Start, the Breakdown and Picture show the same four choices and the same current one: **Recreate it**, **Copy the look**, **Borrow a few parts**, **Just my footage**. The saved values are unchanged (`reference.mode`: `recreate`, `look`, `influence`, `off`), so old sessions, links and agents keep working.

**Use a saved look.** Every card in the Look library has **Use in this video** (the look becomes the look of the open video as one change; a reference in use steps back to Just my footage; Undo on Picture puts the earlier look and reference back) and **Use for a new video** (starts a new video with the look; the open one is saved first, as New video does). On Picture your saved looks and mixes come first on the Look row, with their sample or still as the tile, and are picked like the starters. API: `POST /api/style-looks/use { name, target: "this" | "new" }`.

**One name.** A look is called by the name you typed, everywhere: the library, Picture, Your edit, the draft log and the Combine a look menus. A reference is called by its own name, the video's title or the file you uploaded, never `studio-<video>`. Copy the look still keeps the reference's style in a file of its own for the draft (`look-<video>`, marked `internal`), but that file is in no library and its name is never shown.

**A saved look shows once.** **Save as a look** is the one save on Teardowns. The Template Library on Teardowns lists only templates from the builder and the starters; saved looks are in the Look library above it. New video's Use a template grid still lists them all, and `POST /api/templates/from-teardown` still works.

**Small things.** Notices show at the top middle of the page, clear of the chat panel. The plates of a breakdown take a click while they move, and the video we broke down plays in a small player beside them.

## Template Library

On the **Teardowns** tab, under the breakdown, and on New video's **Use a template**. A card for each template: its picture (the starters' moving previews; a template saved after a teardown keeps a still from that video, and one saved from the builder a still from your newest render, `looks/local/<name>/preview.jpg`, served by `GET /api/templates/preview/<name>`), name, where it came from (Built by you, From a link, From a file, Your copy, Starter), the date and the pace. **Repo feature (breakout)** is a shipped starter (`kit/studio/starters/repo-feature-breakout/`): repo mode and frame breakout on, word-by-word captions, the 45/10/45 layout. Duplicate it to make it yours. It asks for a GitHub link before you make the video.

- **Your templates**: the ones you saved at the end of the builder, and, in New video's Use a template grid, every look you saved from a teardown (they show as From a teardown, with their choices read from the look). On the Teardowns tab those looks show once, in the Look library.
- **Delete** asks first in a dialog (Keep it is picked, Escape keeps it too) and focus goes back to the card's menu, or to the Your templates heading after a delete. If the library does not load, it says so with **Try again**.
- **Starter templates**: the six packs that ship with the kit. Read only: Duplicate one to change it.
- Each card's menu: **Use for a new video** (sets the plan, opens Your notes), **Edit in builder** (a saved look's choices become your own, one step each, from Pace), **Rename** (the name you see; the folder keeps its name), **Duplicate** (`<name>-copy`), **Delete** (asks first; removes the folder in `looks/local/`, look and all).
- Files: `looks/local/<name>/template.json` next to an optional `look.json`, out of git. A template keeps no notes and no uploaded track. Routes: `GET /api/templates`, `POST /api/templates` (save the plan as it is now), `/api/templates/use|rename|duplicate|delete`, `/api/templates/from-teardown`. Agents: `list_templates`, `save_template` (see [mcp.md](mcp.md)).
- Not yet: a rendered `preview.webp` for your own templates (they show a placeholder; starters use their own preview).

## New video

<img src="studio/new-video.png" width="560" alt="The New video dialog: a name field showing it will be saved as next-reel, Keep my look switched on, and Open a past video, Cancel and Start fresh">

When a reel is done, **New video** clears the board for the next one. Open it with the **+** next to the reel name, or **More**, New video. Give the new reel a name (it is cleaned the same way as the name field: lowercase letters, numbers and dashes; leave it empty for `video-<date>`) and press **Start fresh**. You land on Start with an empty board: no footage, cuts, reference, b-roll, review notes, draft or chat.

**Keep my look** is on by default and keeps the pack, style picks, music, sound, pace, export size and brand logos for the new reel. After a Recreate, Copy the look or Borrow a few parts it is your own look, not the reference's; Save as a new Look keeps the reference's. Turn it off to go back to the defaults too. A kept look never goes over a reference: choosing Recreate or Copy the look sets the board from the reference alone. Your words (the glossary), API keys, settings and your agent's connection never change.

**Uploading a new talking-head file** on a board that already has an edit also starts a fresh edit for this video: cuts, pieces, B-roll spots and the timeline, and the draft are cleared. Your look, your reference with its mode (Recreate it, Copy the look or Borrow a few parts) and the point you typed stay, so recording another take or a retake never changes them. The first file you add to a clean board does not wipe a look you just picked. Files are never deleted. Earlier reels stay in Outputs, each with its player, date, source take and draft, **Edit this reel**, and **Download**. Use **New video** if you want the new take as its own job. **Open a past video** still opens your other jobs. A leftover draft on disk is ignored until you draft again, so the B-roll step no longer shows the last video's spots.

Nothing is deleted. The old reel's files stay where they were (`inbox/studio/<job>/`, `jobs/<job>/` with its renders and `reel-vN.build/` saves), and its whole session is saved to `jobs/.studio/videos/<job>.json`.

<img src="studio/new-video-open.png" width="560" alt="Open a past video: launch-teaser, Nov 20, 1 reel">

**More**, Open a past video (or the link at the bottom of New video) lists your past reels, newest first, with a frame of the newest render, the date and how many reels each has. Pick one and Studio puts you back where you left it. A job Studio never saved (made before 1.11.0, or with `npm run reel`) opens with its footage and its reels, so Outputs and **Edit this reel** work. The reel you leave is saved first, so you can switch back and forth.

Studio will not switch while a draft, render, download, take, transcript or b-roll generate is running: cancel it or let it finish. Your agent does the same with `new_video`, `open_video` and `list_videos` (see [mcp.md](mcp.md)); when it switches, the page follows to Start.

## Wizards (retired)

The Wizards dialog is gone: the builder asks one thing per screen instead, and an old `#wizards` link opens it. For agents, `POST /api/wizard` and MCP `run_wizard` still work (`{ wizard: reel, goal, look, choose }`, `{ wizard: clips, clips, ads }`, `{ wizard: reference, url }`). A goal now sets the builder plan too: its pace (Grow followers is Lively, Sell or sign up High energy, Teach one thing Steady, Full clean take Calm; a pace you chose yourself stays) and its line in Your notes, added once (`kit/studio/wizards.mjs`).

## Outputs

<img src="studio/outputs.png" width="720" alt="The Outputs library: v2 and v1 of this video with when each was rendered, its look, length and pieces, b-roll and files, and Re-open, Compare and Files">

**Outputs** in the top bar (or **More**, Outputs) lists every finished render of this video, newest first, with the settings that made it: when, the source take and draft, the look, the length and how many pieces, and the b-roll. Every Render writes them beside the reel as `jobs/<job>/reel-vN.settings.json` (and the build key in `reel-vN.build/meta.json`), so a version can say how it was made after the session has moved on. When the footage changes, earlier reels stay here instead of on Render.

- **Edit this reel** puts that version back in the editor exactly as it was (the same as Edit this reel on Render and `reopen_reel`) and opens Picture, the first step you would change; Render then makes the next version.
- **Download** saves the reel. **Files** lists every file of that version with what it is for (For Reels and Stories, For the Instagram Feed, Square, for feeds); it is open already when a version has more than one.
- **Compare** two versions to play them side by side, with what changed between them marked.
- **All videos** adds your other videos with how many versions each has and its latest look; pick one to open it.

Nothing is deleted from here.

## Files and safety

- The session lives in `jobs/.studio/state.json` (`STUDIO_DIR` moves it); each past video's session in `jobs/.studio/videos/<job>.json`. Uploads go to `inbox/studio/<job>/` (recorded takes in its `takes/` folder) and `teardown-in/studio/<job>/`, drafts to `jobs/<job>/`, teardowns to `teardown/studio-<job>/`. All gitignored.
- The server listens on 127.0.0.1 only, refuses other Host headers (so a web page can't reach it by DNS rebinding) and cross-site posts, and serves files only from the kit's media folders.
- API keys stay in `jobs/.studio/keys.json` (owner-only) or the environment and never leave the server: the page and the agent see set or not. B-roll stock and generated media go to the b-roll library, never the repo. Cards made in Studio render with JavaScript off and no network; web captures take public pages only.
- One task runs at a time; Cancel stops it.
- `STUDIO_REEL_ARGS` and `STUDIO_TEARDOWN_ARGS` add flags to every draft or teardown (for example `--engine lite --no-asr`). `STUDIO_TEARDOWN` and `STUDIO_SETUP` swap the teardown and setup scripts (the tests use stand-ins).

### The top bar

<img src="studio/more-menu.png" width="520" alt="The top bar with numbered steps, Outputs, Connect agent, theme, Settings and the More menu open with Past videos, Setup check and API keys">
<img src="studio/top-phone.png" width="260" alt="The top bar on a phone: the reel name and buttons on the first row and the steps (six in this older picture, eight now) on a second row">

The top bar always fits on one line. From 1280 px wide the step bar names every step in its short form (Start, Cut, Picture, Text, B-roll, Music, Review, Render); on a narrower window only the current step shows its name (the others show their number, and hovering a step still names it). The setup pill says how many things there are to fix, and Connect agent shrinks to its plug. **More** (the three dots) holds Past videos, Setup check, API keys and **Outputs** (the [Outputs library](#outputs)), each with its name, and works with the keyboard: Enter or Space opens it, the arrow keys move, Enter picks, Escape closes. On a phone the steps get their own row under the reel name, and the theme moves into More too.

Longer explanations sit behind a small **i** next to the thing they explain (Footage from a link, Clean-up pass, Record screen in B-roll); click it to read, Escape or a click elsewhere closes it.

<img src="studio/hint.png" width="420" alt="A hint opened next to the footage link box: Public share links only. Private links need a login, so download those and drop the file in.">

## Design

The page is React 19 with [Astryx](https://github.com/meta/astryx) components (MIT, Meta): buttons, badges, switches, segmented controls, progress bars, status dots, the keyboard hint and the settings drawer. Its theme (`kit/studio/web/src/theme.js`) extends Astryx Neutral with the AIgent palette: warm ink and paper neutrals, one cyan accent, Anton for headings, Hanken Grotesk and JetBrains Mono from the kit's fonts. Effect tiles, the shot timeline and the chat are drawn for Studio.

**Prebuilt, so installs stay one step.** The source is in `kit/studio/web`; the built page is committed in `kit/studio/public`, so the installers and `npm run studio` never run a build or download React. `npm run check` fails if the committed build is older than the source. After editing the page, run `npm run studio:build` (it installs the page's own dependencies in `kit/studio/web` and rebuilds) and commit both folders. License notices for everything bundled are in `kit/studio/public/THIRD_PARTY_LICENSES.txt`.

**Glass.** The floating layers are frosted glass: the header, the step bar, the chat panel, the settings drawer, the hover card, the toast and the save popover. Each is a translucent surface with a 20 px backdrop blur and a one-pixel top highlight, floating with a soft shadow over one faint ambient light. Cards are translucent but not blurred, so a page has at most a few blurred layers and stays smooth on older laptops and phones. Fallbacks:

- **Settings, Look, Glass panels** turns every panel solid (saved in the browser).
- `prefers-reduced-transparency` gets solid panels automatically, and so do browsers without `backdrop-filter`.
- `prefers-reduced-motion` stops transitions and the preview loops (or pause them with the button above the grid), and turns off the step entrance, the menu and hint fades, the theme icon turn and the hover lift; the spinner slows down instead of stopping, so you can still see something is loading.

**Contrast with glass.** Glass opacity is set so text clears 4.5:1 even in the worst case, with pure white footage right behind a dark panel or pure black behind a light one: body text 11.2:1 and secondary text 4.7:1 in dark, 14.5:1 and 5.6:1 in light. Accent text on light glass uses a deeper teal (5.5:1 on a picked chip). Cards over the ambient light measure 12.9:1 and 5.3:1 in dark, 17.0:1 and 6.6:1 in light.

Rules it keeps: the cyan accent marks only the primary action, the current step and what is picked; one dark fade sits under tile names so they read on any preview frame. Keyboard: Tab through everything, arrow keys move between effect tabs, F forbids a tile, / jumps to search, Escape closes the chat sheet and the drawer, and focus stays on the same tile when the page updates. Controls are at least 44 px on touch screens and text at least 12 px.

**Liquid glass (1.8.0).** The look is direction A of the Studio style gallery (`kit/studio/web/src/liquid.css`, tokens carried over with the gallery's names): frosted panels with a 22 px blur and a one-pixel border, a quiet mint glow on the primary button, switches and the picked segment, pill toggles and segmented controls, a glow slider whose track fills to the value, inputs and drop-downs on a dark well (Chrome 135 and later draws the open drop-down list as glass too), clip cards with a round play button, a ring loader and chat bubbles. The light theme uses the same recipe in ink and deep teal.

**The AIgent brand (1.8.0).** On top of the glass, Studio follows the AIgent brand kit. The header carries the AIgent wordmark, the brand's own SVG marks (`kit/studio/web/src/brand/`: the for-dark file on the dark ground, the for-white file on cream; never one colour, never below 24 px cap height). Dark is the brand's Plinth ground (#0b0907, bone #f1e8dc text, cyan #5cf9e2); light is its Paper ground, the cream #f1e8dc with ink #0b0907 text and deep teal #0b8168, because the bright cyan is 1.1:1 on cream. Step headlines are set in the display face, Sofia Sans Extra Condensed (OFL, `kit/fonts/SofiaSansExtraCondensed-VF.ttf`), uppercase at weight 820 with a 40 px one-pixel accent rule above; panel headings use its eyebrow caps (weight 600, .08em tracking); Hanken Grotesk is the UI face. The wordmark face (Space Grotesk) is not bundled: the marks are outlined vectors and the brand keeps that face for the name only. Ember (#d98a3d) appears only as one warm radial light behind the page. Panels and menus use the brand's card and smoke shadows with a 22 px blur at 1.35 saturation; buttons, chips and one-line fields are pills; motion uses the brand's ease-out and carve curves, and nothing moves on hover (only light and colour change). Panels keep Liquid glass's rounded corners rather than the brand's square cards, since the glass look stays. The brand tokens live under Studio's own names: `studio.css` (colours), `liquid.css` (fonts, ember, shadows, curves, radii, `--primary-text` and `--focus`) and `theme.js` (the same colours for Astryx parts).

Contrast (measured with every step, Settings and the More menu open, in both themes): text on cream is 16.4:1, muted text 5.1:1, white on the teal button 4.8:1 or more. Teal used as small text on cream switches to the brand's accent-hi #086553 (5.8:1 on cream, 5.0:1 on a picked chip), and the light theme's success, error and warning are darkened to #276a17, #b02e23 and #7a5600 (5.3:1 or more on cream). Focus rings are the accent in each theme (3:1 or more against the ground).

**Motion and accessible pieces (1.8.0).** [Headless UI](https://github.com/tailwindlabs/headlessui) (MIT) gives the More menu, the hints, the B-roll tabs, the Already cut switch, the Log and Command folds and the Save as pack popover their keyboard and focus behavior; the look is Studio's own CSS (`kit/studio/web/src/polish.css`, no Tailwind). [Open Props](https://github.com/argyleink/open-props) (MIT) supplies the easing curves, shadows and the fade keyframes, so every step, menu and fold moves with the same timing. A few component styles (the theme icon swap, the switch proportions, the spinner, the layered hover shadow and the ring on Next) are adapted from [Uiverse.io](https://uiverse.io) snippets (MIT), each credited by author in [THIRD_PARTY.md](../THIRD_PARTY.md).

Credits: Astryx and React are bundled (both MIT). Headless UI and Open Props are bundled too (both MIT). The token names and component shapes first followed [shadcn/ui](https://github.com/shadcn-ui/ui) (MIT) and the dismissal and focus behavior [vercel-labs/ui](https://github.com/vercel-labs/ui) (Apache-2.0), with no code copied from either. Checked against [ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) and [Anti-Slop](https://github.com/miqdadbadjuber/Anti-Slop) (both MIT), used as guidance only. See THIRD_PARTY.md.

## The default path and the brain bench

A new video starts with every default on (SPEC section 9): the B-roll brain plans graphics, B-roll and punch-ins from your words, the Look is Cinematic, and the Picture step says "We picked Cinematic. Change it if you like." The one decision is on Review: once the draft is there, **Looks good, make my video** opens Render and starts the render (a memory warning still waits for your click). A session saved before v2.0 keeps what it had, "No Look" included.

`npm run brain-bench` measures the v2.0 bar on the brain's plan for every fixture in `tests/fixtures/brain`, in both modes: offline with nothing connected, and with an AI agent connected (a stub agent that places a free-library find on every shot that wants footage). It writes `jobs/brain-bench/scorecard.md` and exits 1 while a measured row fails. A punch-in row also holds when the picture is already too busy to take one (no word gap on your face 1.5 s or more from every other change). Both modes have to hold (`kit/brain.json` `decisions.bar: "both"`).

The stub stands in for an agent so the bench is the same every run. To measure with your real agent: connect it on the Connect agent sheet, start a new video with every default, draft it, and let the agent answer "Find free footage" (it uses `get_broll_research`, `search_free_library` and `use_found_asset`). Then read `jobs/<job>/build/plan-check.json` (the `brain-` rows, written at the end of every draft), `jobs/<job>/build/plan.json` (`brain.stats`) and `jobs/<job>/credits.json` for the shots, the kinds and every find's license. The rated half of the bar (hook, fit, variety, rhythm, polish on the six retest videos) is done by a person on the rendered videos.

