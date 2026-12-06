---
name: wave-trim
kind: effect
moments: claim, list
---
# Wave trim

A dark panel above your head shows your voice; the silent ends collapse until only your words are left.

**Use it when:** The line is about cutting pauses or dead air out of a recording. The quiet ends of a sound wave shrink away.
**Where:** A dark panel just above the head. Captions stay.
**Goes with:** The timeline effect on the next line. No title at the same time.
**Avoid:** Videos that are not about sound or editing. Calling it their real voice: the wave is a drawing. the-bill, todo or another panel above the head.
**Example:** On "it cuts out every pause", the quiet ends of the wave shrink away on "cuts".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "wave-trim" }] } }`.
2.5 to 4 s, calm energy. Captions: Above the head. Works on any speech.
