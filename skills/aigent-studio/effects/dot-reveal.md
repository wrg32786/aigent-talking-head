---
name: dot-reveal
kind: effect
moments: hook, transition
---
# Dot reveal

Your shot builds itself out of glowing dots, then snaps into the full picture.

**Use it when:** The reel or a new part begins. The picture builds up out of dots with the first words.
**Where:** The whole frame, almost black at the start. Captions stay.
**Goes with:** locked-on right after it, or countdown-flip right before it.
**Avoid:** A cover picture taken from the first frame, which is black. The middle of a shot. More than twice a reel.
**Example:** On "imagine a studio in your pocket", the picture builds out of glowing dots from "imagine".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "dot-reveal" }] } }`.
1 to 2.5 s, medium energy. Captions: Works with no face. Best as the very first effect.
