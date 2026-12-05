---
name: profile-wall
kind: effect
moments: proof, number
---
# Profile wall

Your reels grid fills the wall behind you while a view counter ticks up below your face.

**Use it when:** The line says how many views a post or a page got. The counter runs up to it in front of their reel covers.
**Where:** Covers on the wall behind the head, the counter on the chest in the caption band. Captions and titles hide.
**Goes with:** Place it on the number itself, because after a second the card only shows the word views.
**Avoid:** A number with K, $ or a comma: write plain digits. Views nobody can check. With no covers given it repeats this take. headline-wall in the same reel.
**Example:** On "it reached 197,000 people", the counter runs up on "197,000" and then turns into the word people.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "profile-wall", fields: { count: "...", name: "..." } }] } }`.
It needs count: the number, e.g. 197000; name: profile name (injected). Use words the person says.
2.5 to 4 s, medium energy. Captions: The counter card lands at chest height, in the caption band.
