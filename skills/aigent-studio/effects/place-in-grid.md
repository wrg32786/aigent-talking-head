---
name: place-in-grid
kind: effect
moments: cta, proof
---
# Place in grid

You shrink into the centre tile of your 3x3 profile grid, then 8 reels pop in around you with view counts.

**Use it when:** The line sends people to the page ("eight more like this"). The speaker shrinks into their own grid of posts.
**Where:** The whole frame: the speaker ends up small in the middle tile. Captions and titles hide.
**Goes with:** The tap button right after it, for the follow. End it on a cut.
**Avoid:** View counts that are not real (it needs nine). No covers of their own. A line where people need to see the face. reel-frame in the same reel.
**Example:** On "there are eight more like this on my page", the shot shrinks into the middle tile on "more".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "place-in-grid", fields: { views: "..." } }] } }`.
It needs views: 9 counts joined with |, the 9th is yours. Use words the person says.
2 to 3.5 s, high energy. Captions: Captions would float over the grid.
