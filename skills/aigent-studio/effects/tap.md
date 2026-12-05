---
name: tap
kind: effect
moments: cta
---
# Tap

A Follow button pops up and flips to Following.

**Use it when:** The line asks people to follow. The button flips to Following, so they see what to press.
**Where:** Right of the chin or chest, partly outside the safe area, so move it nearer the middle. Captions move to the top.
**Goes with:** place-in-grid right before it, to show the page they would follow.
**Avoid:** A second ask at the same time (comment-box, pastel-word). Any line except the follow ask. More than once a reel.
**Example:** On "follow me for part two", the button pops up on "follow" and flips to Following a moment later.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "tap" }] } }`.
1.5 to 2.5 s, medium energy. Captions: Default spot is just under the face, near the top of the caption band; set y=0.45 or turn captions off.
