# Skill index

Made by `npm run effects:skills`. People never name effects, tools or skills. You know what fits from what they say and from what happens in the script, and you use it without being asked.

## What the person says, and what you do

- "make it look like these", a link, a saved reel: studio_add_reference_url, then EFFECT-INVENTORY.md, then studio_plan_video
- "make it good", "you decide", a take with no wishes: studio_memory_index, then studio_plan_video: you choose, they push back
- "like last time", "my usual style": studio_memory_get { kind: "styles" }, then studio_use_style
- "I like this, keep it", "use this look again": studio_save_style: show them the summary first, save after their yes
- "make a style from this reel", a link they want as a style: studio_create_style, then its effects and fonts, then save it
- "make it like <a style>": studio_use_style, then studio_plan_video
- "undo that", "go back to how it was", "which one was better?": studio_versions: undo, redo, compare, or go back to one
- a message that starts with [Point: the thing they clicked is in it: edit that and nothing else
- "quick", "rough", "best quality", "take your time": studio_set_selections effort: quick, normal or best
- "looks good" about the storyboard, all of it or some cards: approve_storyboard { message, cards }
- "keep it", "go with small letters for now" about a flag on a card: waive_flag { card, drift, why, message }: that one drift from the plan is kept and blocks nothing
- "too much", "too fast", "not that", any pushback: studio_job_notes (pushback), studio_memory_lesson, studio_plan_video again
- "too many cuts", "it feels jumpy", "it drags", a zoom that looks off: video-ai-skills/in-the-blink-of-an-eye/SKILL.md: a cut where a thought ends, a clear change of framing or none, calm lines hold and heated ones move; then studio_plan_video again
- "can it do that thing from the other video?": studio_memory_get { kind: "effects" }, then studio_use_library_item
- "what did you do and why?": studio_run_report
- "which font?", "that font is ugly", "other fonts", "other colors": topics/font-pairing.md: choose a pair and say why it works, then studio_color_pick shows it with others to swap it for
- "more text", "busy like those edits", a reference full of words: set_word_edits: density dense, whole sentences in titleBuild:pile
- a draft is ready: get_storyboard: Studio checked it against the plan and put right what it could; studio_judge, with a reference also studio_review_draft; then show them the draft with what is still off, and fix it on their go (one draft for each go)
- a reel just finished rendering: studio_judge; studio_review_render, read the sheets, studio_judge_render, then tell them what still falls short
- your Studio tools stop answering while Studio still runs (the MCP pipe dropped): connect to its /mcp over HTTP, the same tools (docs/mcp.md, "Over HTTP"), and go on where you were

## What fits each moment

Ids for `studio_plan_video` and `set_word_edits`; the `spoken:` ones go on after the draft, with `set_spoken_effects`. `studio_effect_catalog { moment }` gives each one's when, where, pairs, avoid and an example: read it before you choose.

- **hook** (the first 2 to 3 seconds): effect:noise, effect:lineup, effect:locked-on, effect:orbit, effect:lean-in, effect:backdrop-word, effect:shortcut-rain, effect:countdown-flip, effect:cover-star, effect:scribble, effect:red-collage, effect:split-headline, effect:headline-box, effect:phone-fan, effect:dot-reveal, effect:match-cut, effect:crayon-write, spoken:clone-line, titleStyle:italic-over, titleStyle:hero-word, titleBuild:arc, titleBuild:cluster, titleBuild:pile, titleBuild:ring, titleBuild:card, titleBuild:letter, titleEffect:type, titleEffect:slot-roll, titleEffect:decode, titleEffect:split-flap, titleLayer:behind, graphic:flash-card, graphic:split-flap, graphic:channel-bug, graphic:news-strap, graphic:release-pill, graphic:number-pop, graphic:iris, transition:glitch, transition:zoom-punch, transition:news-ribbon
- **claim** (the key promise or a bold statement): effect:locked-on, effect:lean-in, effect:backdrop-word, effect:red-collage, effect:split-headline, effect:timeline, effect:headline-box, effect:tier-list, effect:slow-push, effect:tape-label, effect:wave-trim, effect:crayon-write, spoken:cursor-grab, spoken:clone-line, spoken:halo-ring, spoken:code-body, spoken:blade-cut, spoken:focus-pull, titleStyle:italic-over, titleStyle:hero-word, titleBuild:cluster, titleBuild:pile, titleBuild:ring, titleBuild:card, titleBuild:word, titleLayer:behind, graphic:flash-card, graphic:keyword-caption, graphic:stat-callout, graphic:versus, graphic:icon-badge, graphic:news-strap, graphic:feature-cards, graphic:typed-chat
- **proof** (a result, or someone else's words): effect:noise, effect:orbit, effect:swipe, effect:glass-widgets, effect:profile-wall, effect:broll-split, effect:phone-fan, effect:headline-wall, effect:liquid-glass-graph, effect:carousel-spin, effect:over-the-shoulder-zoom, effect:messages, effect:place-in-grid, effect:select-resize, effect:fan-build, spoken:voice-bubble, titleBuild:word, titleEffect:count-up, titleLayer:front, graphic:screen-card, graphic:stat-callout, graphic:quote-card, graphic:highlight, graphic:sticker-pop, graphic:code-card, graphic:data-chart, graphic:terminal-session, graphic:hud-callout, graphic:typed-chat, transition:cut, transition:match-cut, transition:zoom-punch, transition:whip-pan, transition:swipe-up, transition:cover-left, transition:cover-right, transition:cover-up, transition:wipe, transition:flash
- **number** (a number is said): effect:the-bill, effect:glass-widgets, effect:profile-wall, effect:broll-split, effect:headline-wall, effect:liquid-glass-graph, effect:over-the-shoulder-zoom, effect:select-resize, effect:huge-strike, titleStyle:hero-word, titleEffect:slot-roll, titleEffect:count-up, titleLayer:front, graphic:keyword-caption, graphic:stat-callout, graphic:price-tag, graphic:data-chart
- **name** (a person, product or brand is named): effect:backdrop-word, effect:cover-star, effect:scribble, effect:pastel-word, effect:tier-list, effect:broll-split, effect:match-cut, effect:led-sign, effect:tape-label, titleEffect:split-flap, titleLayer:front, graphic:split-flap, graphic:app-label, graphic:lower-third, graphic:logo-bug, graphic:release-pill, graphic:hud-callout
- **list** (steps or points are counted off): effect:lineup, effect:the-bill, effect:todo, effect:shortcut-rain, effect:check-pills, effect:checklist, effect:apple-toggles, effect:wave-trim, spoken:color-flip, spoken:post-grid, spoken:pencil-words, spoken:dollar-portrait, spoken:front-page, titleBuild:pile, titleBuild:word, titleBuild:line, titleEffect:stack-fade, graphic:flash-card, graphic:ordinal-sticker, graphic:screen-card, graphic:checklist, graphic:highlight, graphic:step-counter, graphic:icon-badge, graphic:code-card, graphic:chapter-card, graphic:terminal-session, graphic:ticker, graphic:feature-cards, graphic:hud-callout, graphic:number-pop
- **reveal** (the turn, "here is the thing"): effect:lean-in, effect:backdrop-word, effect:spotlight, effect:swipe, effect:pause-point, effect:countdown-flip, effect:carousel-spin, effect:led-sign, spoken:code-body, spoken:room-drop, spoken:layer-split, spoken:focus-pull, spoken:comic-hit, spoken:vertigo-zoom, titleStyle:italic-over, titleStyle:slash, titleBuild:arc, titleBuild:ring, titleBuild:card, titleBuild:letter, titleEffect:slot-roll, titleEffect:decode, titleEffect:split-flap, titleLayer:behind, graphic:split-flap, graphic:versus, graphic:price-tag, graphic:news-strap, graphic:release-pill, graphic:drifting-light, graphic:iris, transition:match-cut, transition:zoom-punch, transition:shake, transition:glitch-slice, transition:whip-pan, transition:zoom-blur, transition:zoom, transition:swipe-down, transition:cover-up, transition:reveal-left, transition:reveal-right, transition:wipe, transition:dissolve, transition:film, transition:dip, transition:flash, transition:iris, transition:doorway, transition:barn-door, transition:slats, transition:checkerboard, transition:light-leak, transition:torn-paper, transition:film-burn
- **objection** ("but" or "no", what not to do): effect:lean-in, effect:moody, effect:uninstall, effect:reject-stamp, effect:messages, effect:huge-strike, spoken:blade-cut, spoken:paper-rip, titleStyle:slash, titleBuild:word, titleBuild:line, titleEffect:type, graphic:keyword-caption, graphic:highlight, graphic:versus, graphic:iris
- **story** (telling what happened): effect:spotlight, effect:moody, effect:pause-point, effect:reel-frame, effect:rabbit-hole, effect:scribble, effect:timeline, effect:slow-push, spoken:cursor-grab, spoken:room-drop, spoken:voice-bubble, spoken:comic-hit, spoken:vertigo-zoom, spoken:dust-away, titleBuild:arc, titleBuild:cluster, titleBuild:pile, titleBuild:letter, titleEffect:type, titleEffect:stack-fade, graphic:screen-card, graphic:quote-card, graphic:code-card, graphic:chapter-card, graphic:channel-bug, graphic:terminal-session, graphic:ticker, graphic:drifting-light, graphic:typed-chat, transition:film-burn
- **cta** (the ask at the end): effect:comment-box, effect:tap, effect:pastel-word, effect:apple-toggles, effect:led-sign, effect:slow-push, effect:place-in-grid, effect:tape-label, spoken:comment-rain, titleStyle:hero-word, titleLayer:front, graphic:checklist, graphic:sticker-pop, graphic:price-tag, graphic:cta-card, graphic:logo-bug, graphic:cta-button, graphic:end-card
- **transition** (the cut between two parts): effect:uninstall, effect:rabbit-hole, effect:dot-reveal, spoken:letter-window, spoken:paper-rip, spoken:dust-away, graphic:chapter-card, transition:glitch, transition:cut, transition:match-cut, transition:zoom-punch, transition:shake, transition:glitch-slice, transition:whip-pan, transition:zoom-blur, transition:zoom, transition:whip, transition:whip-right, transition:swipe-up, transition:swipe-down, transition:cover-left, transition:cover-right, transition:cover-up, transition:reveal-left, transition:reveal-right, transition:wipe, transition:wipe-right, transition:wipe-up, transition:wipe-down, transition:luma-wipe, transition:crossfade, transition:dissolve, transition:fade-fast, transition:fade-slow, transition:film, transition:dip, transition:flash, transition:iris, transition:iris-close, transition:circle-crop, transition:doorway, transition:barn-door, transition:pixelate, transition:blur, transition:radial, transition:squeeze, transition:slice, transition:slats, transition:checkerboard, transition:wind, transition:warp, transition:distance, transition:light-leak, transition:news-ribbon, transition:torn-paper, transition:film-burn

## One line per effect skill

The whole skill is `effects/<name>.md` in this folder.

- [noise](effects/noise.md): The line says how much there is of something, like 90 reels or a crowded feed. The growing pile shows the amount. Call: set_word_edits effects.
- [lineup](effects/lineup.md): The line promises six or more things ("seven tools I use"). Numbered tiles show how many are coming. Call: set_word_edits effects.
- [locked-on](effects/locked-on.md): The line is about being watched, targeted or picked out. Brackets lock onto the face and pull people's eyes there. Call: set_word_edits effects.
- [orbit](effects/orbit.md): The line says it all runs on one idea or one person. Reel covers circle the speaker, who stays at the centre. Call: set_word_edits effects.
- [lean-in](effects/lean-in.md): One word carries the line: the twist, the price, the no. The jump closer makes people hear it. Call: set_word_edits effects.
- [backdrop-word](effects/backdrop-word.md): The line is about one word, or names a product for the first time. That word stands behind the speaker like a sign. Call: set_word_edits effects.
- [spotlight](effects/spotlight.md): This is the line people must hear: a confession, the main idea. The room goes dark and only the speaker stays lit. Call: set_word_edits effects.
- [the-bill](effects/the-bill.md): The line adds up costs, hours or steps to a total. A receipt prints them, so people see what it comes to. Call: set_word_edits effects.
- [moody](effects/moody.md): The story reaches its low point: the mistake, the bad month, the doubt. The picture gets darker and colder with it. Call: set_word_edits effects.
- [swipe](effects/swipe.md): The line is about how the picture itself changed: light, colour, editing. A slider compares the shot with a recoloured copy. Call: set_word_edits effects.
- [todo](effects/todo.md): The speaker goes through tasks that get done one by one. Each line is ticked and crossed out as it is said. Call: set_word_edits effects.
- [comment-box](effects/comment-box.md): The line asks people to comment one word to get something. They see what to type and what comes back. Call: set_word_edits effects.
- [tap](effects/tap.md): The line asks people to follow. The button flips to Following, so they see what to press. Call: set_word_edits effects.
- [pause-point](effects/pause-point.md): The story stops to point at the speaker ("this is me, a week before it broke"). The freeze gives people time to look. Call: set_word_edits effects.
- [uninstall](effects/uninstall.md): The line says something was deleted or dropped. A bar fills up and the picture breaks apart with it. Call: set_word_edits effects.
- [reel-frame](effects/reel-frame.md): The line is about one of their posts ("the reel I put up on Monday"). The shot turns into that post. Call: set_word_edits effects.
- [shortcut-rain](effects/shortcut-rain.md): The line is about shortcuts, typing or too much clicking. Falling keys show the work. Call: set_word_edits effects.
- [reject-stamp](effects/reject-stamp.md): The line gives a verdict on a myth, a bad habit or a failed try. The stamp slams down and the frame shakes. Call: set_word_edits effects.
- [countdown-flip](effects/countdown-flip.md): The speaker counts down out loud, or makes people wait for what comes next. The clock flips with the numbers. Call: set_word_edits effects.
- [rabbit-hole](effects/rabbit-hole.md): The line is about getting lost or going too deep ("six hours later I was still there"). The room spins inward. Call: set_word_edits effects.
- [cover-star](effects/cover-star.md): The speaker says who they are or what the video is about. They become a magazine cover with that as the title. Call: set_word_edits effects.
- [scribble](effects/scribble.md): The speaker uses themselves as the example, or says their name. A marker circles the face and labels it. Call: set_word_edits effects.
- [glass-widgets](effects/glass-widgets.md): The line sums up their work in numbers. The figure pops in among phone widgets, like a home screen. Call: set_word_edits effects.
- [red-collage](effects/red-collage.md): The line is a blunt statement in three short punches ("one clip, no apps, done"). The picture goes black, white and red. Call: set_word_edits effects.
- [split-headline](effects/split-headline.md): The line is the promise of the whole video in one sentence. People can read it with the sound off. Call: set_word_edits effects.
- [pastel-word](effects/pastel-word.md): The line asks for a follow, and people should also learn who the speaker is. A cursor presses Follow on their profile card. Call: set_word_edits effects.
- [check-pills](effects/check-pills.md): The line runs through what is included ("hooks, captions, cuts"). Each point is clicked on as a blue pill. Call: set_word_edits effects.
- [timeline](effects/timeline.md): The line is about editing, filming or how fast a video was made. A timeline runs while it is said. Call: set_word_edits effects.
- [headline-box](effects/headline-box.md): The first line is the title of the video ("how I got X to do Y"). The second half stands out in a white box. Call: set_word_edits effects.
- [profile-wall](effects/profile-wall.md): The line says how many views a post or a page got. The counter runs up to it in front of their reel covers. Call: set_word_edits effects.
- [tier-list](effects/tier-list.md): The speaker ranks options and names a winner. The pick flies to the top row of the board. Call: set_word_edits effects.
- [broll-split](effects/broll-split.md): The line is about one thing people should see, with a price or a number on it. It fills the top half. Call: set_word_edits effects.
- [phone-fan](effects/phone-fan.md): The line promises several results from one thing ("four reels from one recording"). Four phones show them. Call: set_word_edits effects.
- [dot-reveal](effects/dot-reveal.md): The reel or a new part begins. The picture builds up out of dots with the first words. Call: set_word_edits effects.
- [headline-wall](effects/headline-wall.md): The speaker gives a track record in headlines that ends on a total. Posts pile up behind them, then the sum pops out. Call: set_word_edits effects.
- [checklist](effects/checklist.md): The line lists the steps a tool or a process works through. Each one spins, then ticks green, like a job in progress. Call: set_word_edits effects.
- [liquid-glass-graph](effects/liquid-glass-graph.md): The line has one number that went up: views, sales, retention. The count runs up while a line climbs. Call: set_word_edits effects.
- [carousel-spin](effects/carousel-spin.md): The line says many versions were tried and one won. Reel covers spin round the speaker, then slow down and stop. Call: set_word_edits effects.
- [match-cut](effects/match-cut.md): The line names something everyone talks about. Newspaper pages flash by with that one word boxed in red. Call: set_word_edits effects.
- [apple-toggles](effects/apple-toggles.md): The line is about things people turn on: settings, features, habits. A phone switch flips for each one. Call: set_word_edits effects.
- [led-sign](effects/led-sign.md): The line says something opens or goes live: a launch, a shop, a date. The lights drop and a glowing sign types the word. Call: set_word_edits effects.
- [slow-push](effects/slow-push.md): The speaker has a longer, serious stretch: a confession, an explanation, the ask. The camera creeps closer and the room blurs. Call: set_word_edits effects.
- [over-the-shoulder-zoom](effects/over-the-shoulder-zoom.md): The line has two numbers back to back: one post, then the total. Each gets its own graph beside the head. Call: set_word_edits effects.
- [messages](effects/messages.md): The line is about what people write to the speaker: questions, doubts, praise. Each one pops in like a phone notification. Call: set_word_edits effects.
- [place-in-grid](effects/place-in-grid.md): The line sends people to the page ("eight more like this"). The speaker shrinks into their own grid of posts. Call: set_word_edits effects.
- [tape-label](effects/tape-label.md): The line labels something in a few words: a person, a product, where the link is. A strip of yellow tape sticks the words on. Call: set_word_edits effects.
- [select-resize](effects/select-resize.md): The line has a short number that grew: 2x, 40%, ten times. A cursor grabs it and drags it bigger. Call: set_word_edits effects.
- [wave-trim](effects/wave-trim.md): The line is about cutting pauses or dead air out of a recording. The quiet ends of a sound wave shrink away. Call: set_word_edits effects.
- [huge-strike](effects/huge-strike.md): The line names the old way, the old price or a myth, right before the better one. The word goes up huge and is crossed out. Call: set_word_edits effects.
- [crayon-write](effects/crayon-write.md): The line turns on one playful or personal word ("nobody", "mine"). A red crayon writes it by hand. Call: set_word_edits effects.
- [fan-build](effects/fan-build.md): The line is about a batch made in one go ("a month of posts from one shoot"). Reel covers are dealt out one by one, like cards. Call: set_word_edits effects.
- [cursor-grab](effects/cursor-grab.md): The line is about growing, scaling up or picking something out. A box snaps round the speaker and a cursor drags them bigger. Call: set_spoken_effects.
- [clone-line](effects/clone-line.md): The speaker does several jobs at once, or wishes there were more of them. Copies slide out behind the shoulders. Call: set_spoken_effects.
- [color-flip](effects/color-flip.md): The speaker says color flip, or talks about changing a colour. Those two words turn over letter by letter, and they are fixed. Call: set_spoken_effects.
- [halo-ring](effects/halo-ring.md): The speaker says halo ring, or plays innocent ("I never skip a workout"). The words HALO RING circle the head. Call: set_spoken_effects.
- [code-body](effects/code-body.md): The line says a machine did it ("an agent wrote all of this"). The speaker turns into a wall of code for a second. Call: set_spoken_effects.
- [post-grid](effects/post-grid.md): The speaker says post grid. On another line it fits only when 1,711 posts is the true number, because the count always ends there. Call: set_spoken_effects.
- [letter-window](effects/letter-window.md): The line has the word window in it. The video plays inside that word, then the camera dives through it. Call: set_spoken_effects.
- [comment-rain](effects/comment-rain.md): The line asks people to comment BUILD. The word rains down letter by letter, fills the comment bar and gets posted. Call: set_spoken_effects.
- [room-drop](effects/room-drop.md): Everything around the speaker goes away: a studio they no longer need, the day it all fell apart. The room drops out. Call: set_spoken_effects.
- [layer-split](effects/layer-split.md): The line explains what a video is made of. The frame opens into a glass box of layers: room, speaker, list, text, sound. Call: set_spoken_effects.
- [pencil-words](effects/pencil-words.md): The speaker says pencil words, or talks about writing by hand. Those two words are drawn on a page behind them. Call: set_spoken_effects.
- [blade-cut](effects/blade-cut.md): The line cuts something: a price, a step, the waste. A white slash crosses the frame and the top half slides along it. Call: set_spoken_effects.
- [focus-pull](effects/focus-pull.md): The speaker wants full attention or shuts out the noise ("forget all that"). The room goes soft and they stay sharp. Call: set_spoken_effects.
- [dollar-portrait](effects/dollar-portrait.md): The speaker says dollar portrait in a reel about these effects. Their face is engraved on a banknote. Call: set_spoken_effects.
- [voice-bubble](effects/voice-bubble.md): The speaker quotes a voice note or a call ("she sent me this"). A voice message with a moving wave pops up. Call: set_spoken_effects.
- [comic-hit](effects/comic-hit.md): The line has a blow, a win or a sudden idea ("and then it hit me"). The speaker turns into comic art with a huge HIT! Call: set_spoken_effects.
- [vertigo-zoom](effects/vertigo-zoom.md): Someone realises that something is wrong or has changed. The room rushes in while they stay the same size. Call: set_spoken_effects.
- [front-page](effects/front-page.md): The speaker says front page in a reel about these 20 effects. They become the photo on a newspaper. Call: set_spoken_effects.
- [paper-rip](effects/paper-rip.md): An old plan is thrown out, or a new part starts. A newspaper page rips down the middle and the speaker is behind it. Call: set_spoken_effects.
- [dust-away](effects/dust-away.md): Something is over: a job, a habit, the video itself. The speaker crumbles into dust and blows away. Call: set_spoken_effects.
