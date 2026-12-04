---
name: cursor-grab
kind: spoken effect
moments: claim, story
---
# Cursor grab

A selection box with handles snaps round you, your size label above, and a cursor drags the corner so you grow.

**Use it when:** The line is about growing, scaling up or picking something out. A box snaps round the speaker and a cursor drags them bigger.
**Where:** Round the whole body, with its size in numbers above the hair. The cursor is at the bottom corner, below the safe area. Captions stay.
**Goes with:** focus-pull just before it, so the speaker already stands out. select-resize does this for a number.
**Avoid:** Close shots, where the box runs off the frame. Arms or objects across the body, which break the cut-out. Once a reel.
**Example:** On "so we had to scale up fast", the box snaps on at "scale" and the cursor drags the speaker bigger.

When a line calls for this, call `set_spoken_effects { effects: [{ id: "cursor-grab", start, end }] }, with times from get_spoken_words`.
0.8 to 1.6 s.
