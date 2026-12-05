---
name: post-grid
kind: spoken effect
moments: list
---
# Post grid

A grid of post tiles fills in behind you while a post count ticks up.

**Use it when:** The speaker says post grid. On another line it fits only when 1,711 posts is the true number, because the count always ends there.
**Where:** Behind the speaker, from the top down to the captions, which stay. The count is at the very top, above the safe area.
**Goes with:** profile-wall instead, for their own covers and their own number.
**Avoid:** Lines about their own posting with another number. Close shots, where the body hides the tiles. A rough cut-out. Once a reel.
**Example:** On "post grid", tiny posts fill the wall behind the head while the count runs up to 1,711.

When a line calls for this, call `set_spoken_effects { effects: [{ id: "post-grid", start, end }] }, with times from get_spoken_words`.
0.7 to 1.2 s.
