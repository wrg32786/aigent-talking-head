---
name: code-body
kind: spoken effect
moments: claim, reveal
---
# Code body

You become code: a wall of characters in your shape over a green code field.

**Use it when:** The line says a machine did it ("an agent wrote all of this"). The speaker turns into a wall of code for a second.
**Where:** The whole screen turns into code, the face and the captions included.
**Goes with:** The real face in a plain shot right after it. layer-split next, when the line goes on about how it was made.
**Avoid:** Lines where people must see the face or read captions. A rough cut-out, where the shape breaks up. Once a reel.
**Example:** On "an agent wrote every line of this", the speaker turns into code on "agent".

When a line calls for this, call `set_spoken_effects { effects: [{ id: "code-body", start, end }] }, with times from get_spoken_words`.
0.7 to 1.2 s.
