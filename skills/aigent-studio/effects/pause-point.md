---
name: pause-point
kind: effect
moments: story, reveal
---
# Pause point

Freezes the frame and points at you with a hand-drawn arrow and label.

**Use it when:** The story stops to point at the speaker ("this is me, a week before it broke"). The freeze gives people time to look.
**Where:** The whole frame freezes. The label is at the top right and its arrow ends at the head. Set captions to on, or they jump up into it.
**Goes with:** A pause in the speech. scribble does the same job without the freeze.
**Avoid:** Close shots: the label is off the top. Long lines: the mouth stops while the voice goes on. Pointing at anything except the head.
**Example:** On "this is me, one day before launch", the frame freezes on "me" and an arrow marked BEFORE points at the head.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "pause-point" }] } }`.
1.5 to 3 s, medium energy. Captions: The picture freezes while captions keep moving; keep the window to one short phrase.
