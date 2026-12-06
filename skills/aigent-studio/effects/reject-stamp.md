---
name: reject-stamp
kind: effect
moments: objection
---
# Reject stamp

A big red stamp slams onto the screen.

**Use it when:** The line gives a verdict on a myth, a bad habit or a failed try. The stamp slams down and the frame shakes.
**Where:** Tilted and low on the chest, partly below the safe area, so raise it a little. Captions and titles hide.
**Goes with:** A plain shot right before it. backdrop-word on the next line, for what does work.
**Avoid:** More than once a reel. Soft or sad topics. Words over 8 letters, which come out small. huge-strike on the same word.
**Example:** On "that advice is simply wrong", a red WRONG slams down on "wrong".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "reject-stamp", fields: { text: "..." } }] } }`.
It needs text: stamp word, default REJECTED. Use words the person says.
1 to 2 s, high energy. Captions: Lands over the chest by default, on top of the caption band; hide captions or set y=0.3.
